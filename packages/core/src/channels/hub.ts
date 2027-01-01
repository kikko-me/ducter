// D276 (design/channels.md): 聊天软件 / Chat apps, the hub. A chat app is another window on the one
// conversation, never another conversation:
//  - Inbound: the linked account's words go through the same path the apps use (logUserMessage,
//    with via and the service's message id as clientId; a reply there is a D236 reply; pictures
//    and files are D206/D259 media); a button is decisions.decide. Anyone else gets silence.
//  - Outbound, by rule (never by the model): the partner's answers to a turn started in the chat
//    app go back there; turns started in an app are not mirrored. What Ducter starts itself (a
//    note of finds, a late result, a question) goes to the one place the person last spoke from,
//    once, under the quiet hours and the bar of push; the app's push is skipped for that item.
//  - Decisions: buttons only for reversible cards; anything that reaches people, devices or merges
//    is its one sentence plus 在 Ducter 里看看 / Open in Ducter; money, sign-ins and keys never go
//    to a chat app. A card answered anywhere is edited there to its end state.
//  - The living message: only a status line is edited in place; anything new is a new message.
//  - D301, WeChat (research/105): the scan is the pairing; it may write only inside the window
//    after the person's words (caps.replyWindowMs, caps.windowSends), with no buttons and no edits,
//    so a question asks for a typed 好 / 先等等 and there is no status line.
//  - D622, Feishu / Lark (design/channels.md §14): the person's own Custom App over the open
//    platform's long connection; a direct chat only, no buttons or files, a typed 好 / 先等等 for a
//    card, and an edit for the status line.
//  - D687, DingTalk and WeCom (research/252): the same "two pastes" shape — DingTalk's
//    internal-app bot over Stream, WeCom's smart bot over its long connection; direct chats only,
//    no buttons or edits, a typed 好 / 先等等 for a card.
//  - D516, several partners: one thread per chat app carries them all. The bot is the default
//    partner's; with several partners every partner's words lead with its name. The person's words
//    go to the partner whose message they reply to, else the one named at their start (an address,
//    like an @: the model still judges the rest and passes on, D486), else the one the thread is
//    with (chosen, and kept until they change it), else the default. Asking for one switches
//    (the partner tool, D649); every partner's asks and results reach the one place.
import { onlyAgrees, shortVerb } from "@ducter/protocol/src/ask-text.ts";
import { CHANNEL_KINDS } from "@ducter/protocol";
import type { Bodies, ChannelKind, ChannelView, ChatThread, LangTag, LogEvent, ReplyWant, ServerFrame } from "@ducter/protocol";
import { fill, THREAD_CHARS, THREAD_MESSAGES, words as wordsIn } from "@ducter/protocol";
import { formPlain } from "@ducter/protocol/src/form.ts";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { redact } from "@ducter/protocol/src/redact.ts";
import { cutAtWord } from "@ducter/protocol/src/names.ts";
import { memoryLineLink, notedLine, recallLineWords } from "@ducter/protocol/src/memory-line.ts";
import { unsaidScope } from "@ducter/protocol/src/write-told.ts";
import { DEFAULT_PARTNER, channelOf, partnerOfStream } from "@ducter/protocol/src/partners.ts";
import { wasThereBefore } from "../cause.ts";
import { realClock, type Clock } from "../clock.ts";
import type { MediaStore } from "../media.ts";
import { defaultLine, inQuiet, quietEndsAt, type Quiet } from "../push.ts";
import { logUserMessage, type ReplyDecisions } from "../reply.ts";
import { cutPoints, plainMarkdown } from "./format.ts";
import { createOutbox, type Outbox } from "./outbox.ts";
import { ChannelError, type BotInfo, type Channel, type ChatPick, type BoundEvent, type MissedSource, type InMessage, type InTap, type OutButton, type Trouble } from "./port.ts";
import { createDingtalk } from "./dingtalk.ts";
import { createWecom } from "./wecom.ts";
import { createFeishu, feishuAppLink, type FeishuDomain } from "./feishu.ts";
import { createSlack, faceUrl, isSlackAppToken, isSlackBotToken, slackAppLink, slackChannelLink, slackEventsFor, slackManifest } from "./slack.ts";
import { openChannelStore, THREADS_KEPT, type ChannelRec, type ChannelStore, type ChannelThread } from "./store.ts";
import { createTelegram, isTelegramToken } from "./telegram.ts";
import { createWechat, wechatLogin, WECHAT_API, type WechatLogin } from "./wechat.ts";
import { qrRows } from "../devices.ts";
import type { MentionRead } from "../mention-read.ts";
import { ROUTE_QUIET_MS, type RouteTo } from "../route-read.ts";

/** The chat apps' own names, for the mention read's prompt. */
const APP_LABEL: Partial<Record<ChannelKind, string>> = { slack: "Slack", feishu: "Feishu", telegram: "Telegram", dingtalk: "DingTalk", wecom: "WeCom", wechat: "WeChat" };

/** A turn started in a chat app is "now" for this long: its answers, asks and status go there at once. */
export const TURN_MS = 15 * 60_000;
/** A task's question waits this long for the partner's own words about it (D129) before its own. */
export const WORDS_MS = 20_000;
/** A job still running this long after its ack gets one status line, edited in place after. */
export const STATUS_AFTER_MS = 60_000;
/** D709: a memory line may edit the reply it belongs to this long after the reply was sent; later,
 *  the person may have read it, so the line is skipped rather than ring a second time. */
export const MEM_EDIT_WINDOW_MS = 2 * 60_000;
/** Telegram's typing lasts about 5 s: it is said again every 4 s, at most this long. */
export const TYPING_EVERY_MS = 4_000;
export const TYPING_MAX_MS = 120_000;
/** D580: how long the person's words wait for their thread to be read (Slack wants each event answered within 3 s). */
export const THREAD_WAIT_MS = 2_500;
/** A typed 好 / ok answers the one open card with buttons only while it is this fresh. */
export const GO_WORD_MS = 24 * 3600_000;
const DAY_MS = 24 * 3600_000;

const GO_WORDS = /^(好|好的|好啊|行|可以|嗯|ok|okay|go|yes|sure)[\s!！。.~～]*$/i;
const HOLD_WORDS = /^(先等等|等等|先别|先不|不用|hold|wait|not now|no)[\s!！。.~～]*$/i;

// The hub's own words in a chat app (D292: zh and en; any other language falls back, ko → en).
const HUB_WORDS = {
  zh: {
    linked: "连上了。以后在这儿跟我说就行。",
    open: "在 Ducter 里看看",
    never: "有个决定要你在 Ducter 里确认。",
    settled: "这个定了。",
    already: "这个已经定了",
    hold: "先等等",
    go: "好，{label}",
    does: "按「好」就是：{label}",
    goPlain: "就这样",
    said: "你说：{s}",
    byDefault: "你没回，我照原计划做了",
    still: "还在做：{t}…",
    done: "做完了：{t}",
    failed: "没做成：{t}",
    reply: "回「好」就{label}，回「先等等」就先放着。",
    openAt: "在 Ducter 里看看：{url}",
    as: "{name}：{text}",
    onBehalf: "{name}（{who} 的 Ducter）",
    onBehalfOwn: "{who} 的 Ducter",
    hint: "这里能跟 {names} 聊。想跟谁说，开头写它的名字，比如「{one}，…」，或者说「切到{one}」。",
    listSep: "、",
    always: "以后这类直接做",
    alwaysPost: "以后直接发",
    often: "这类你已经点过两次了，以后直接做？",
    alwaysSaid: "你点了「{label}」，以后这类直接做",
    takeFrom: "以后 {name} 交来的都接",
    scopes: "Slack 里的 App 少了这几项权限：{scopes}。连着 Auto 的频道里，有些帖子或表情回应会到不了它。在 api.slack.com/apps 打开这个 App，到 OAuth & Permissions 加上这几项，到 Event Subscriptions 加上 {events}，再按提示 Reinstall。设置 › 聊天软件 › Slack 里也写着这几步。",
    scopesNoEvents: "Slack 里的 App 少了这几项权限：{scopes}。连着 Auto 的频道里，有些帖子或文件会到不了它。在 api.slack.com/apps 打开这个 App，到 OAuth & Permissions 加上这几项，再按提示 Reinstall。设置 › 聊天软件 › Slack 里也写着这几步。",
    scopeSep: "、",
  },
  en: {
    linked: "Linked. Talk to me here any time.",
    open: "Open in Ducter",
    never: "Something needs you in Ducter.",
    settled: "That's settled.",
    already: "Already decided",
    hold: "Hold",
    go: "Go: {label}",
    does: "Go means: {label}",
    goPlain: "OK",
    said: "You said: {s}",
    byDefault: "No answer, so I went ahead",
    still: "Still on it: {t}…",
    done: "Done: {t}",
    failed: "Didn't work: {t}",
    reply: "Reply “ok” to {label}, or “wait” to hold it.",
    openAt: "Open in Ducter: {url}",
    as: "{name}: {text}",
    onBehalf: "{name} ({who}'s Ducter)",
    onBehalfOwn: "{who}'s Ducter",
    hint: "You can talk to {names} here. To talk to one, start with its name (“{one}, …”) or just say “switch to {one}”.",
    listSep: ", ",
    always: "Always do this",
    alwaysPost: "Always post",
    often: "You've said go to this twice. Do it without asking from now on?",
    alwaysSaid: "You tapped “{label}”: this kind goes without asking from now on",
    takeFrom: "Always take from {name}",
    scopes: "Your Slack app is missing these permissions: {scopes}. Some posts or reactions in channels connected to an Auto won't reach it. Open the app at api.slack.com/apps, add them under OAuth & Permissions, add {events} under Event Subscriptions, then Reinstall when Slack asks. The same steps are in Settings › Chat apps › Slack.",
    scopesNoEvents: "Your Slack app is missing these permissions: {scopes}. Some posts or files in channels connected to an Auto won't reach it. Open the app at api.slack.com/apps, add them under OAuth & Permissions, then Reinstall when Slack asks. The same steps are in Settings › Chat apps › Slack.",
    scopeSep: ", ",
  },
};

export interface ChannelDeps {
  dataDir: string;
  log: LogStore;
  decisions: ReplyDecisions;
  media?: Pick<MediaStore, "put" | "path">;
  clock?: Clock;
  /** The quiet hours in force (push.ts effectiveSettings), and whether notifications are off. */
  quiet: () => Quiet | null;
  notifyOff?: () => boolean;
  /** The conversation's language (D292); the hub's own words come through the fallback chain (ko → en). */
  lang: () => LangTag;
  personaName: () => string;
  /** D1266: the events that woke the turn a partner is in now; none: it is in no turn. */
  turn?: (persona: string) => readonly number[];
  /** D516: the home's partners, the default first; absent or one: nothing about partners shows. */
  partners?: () => { id: string; name: string }[];
  /** D531: a partner's name and look (the default's too, with one partner), for a chat app that shows each sender's own. */
  face?: (id: string) => { name: string; look: string } | undefined;
  /** The home's https address when it has one (D228), for 在 Ducter 里看看 / Open in Ducter. */
  openUrl?: () => string | undefined;
  /** D601: 以后这类直接做 / Always do this tapped in a chat app (core's always.tap). */
  always?: (decisionId: string) => { ok: boolean; error?: string };
  /** D969: a teammate's @, read through the decision port before a partner turn
   *  (core's mention-read.ts). Absent: every teammate's @ is the partner's to judge (D837). */
  teammate?: MentionRead;
  /** D1022: whom the person's own unaddressed words in a DM are for, read when a new conversation starts there. */
  route?: import("../route-read.ts").RouteRead;
  /** Tests: the adapters against fakes. */
  make?: (kind: ChannelKind, rec: ChannelRec, store: ChannelStore) => Channel;
  sleep?: (ms: number) => Promise<void>;
  gapMs?: number;
  /** D301, tests: WeChat's login against a fake, and the pause between scan polls. */
  wechat?: { login?: WechatLogin; api?: string; pollGapMs?: number };
  /** D622, tests: Feishu's open platform and long connection against a fake. */
  feishu?: { base?: string; fetch?: typeof fetch; WebSocket?: typeof WebSocket; backoffMs?: number; pingMs?: number };
  /** D687, tests: DingTalk's OpenAPI and stream against a fake. */
  dingtalk?: { base?: string; fetch?: typeof fetch; WebSocket?: typeof WebSocket; backoffMs?: number };
  /** D687, tests: WeCom's long connection against a fake. */
  wecom?: { url?: string; WebSocket?: typeof WebSocket; backoffMs?: number; pingMs?: number; sendWindowMs?: number; sendsPerWindow?: number };
}

export interface Channels {
  /** A link that opens the person's chat-app message at this seq (in its thread), where the app has one. */
  linkOf(seq: number): string | undefined;
  view(): ChannelView[];
  frame(): Extract<ServerFrame, { t: "channels" }>;
  connect(kind: ChannelKind, t: { token?: string; botToken?: string; appToken?: string; appId?: string; appSecret?: string; domain?: FeishuDomain; verifyCode?: string }): Promise<{ ok: boolean; reason?: "token" | "network" | "setup" }>;
  code(kind: ChannelKind): { ok: true; code: string; link?: string; expiresAt: number } | { ok: false; reason: "not_connected" | "busy" };
  unlink(kind: ChannelKind): boolean;
  forget(kind: ChannelKind): void;
  /** Push asks: did a chat app already carry this item (d:<decisionId>, n:<noteId>)? */
  claimed(key: string): boolean;
  /** Where the person last spoke to the partner. */
  lastRoute(): ChannelKind | "app";
  /** D837: Ducter's own line into a chat where a teammate wrote (the taken line): never a card,
   *  never a reply to the person. */
  post(kind: ChannelKind, chat: string, text: string, replyTo?: string): void;
  /** D856: the channel bindings (core's channel-bind.ts): what a bound channel's messages
   *  and reactions go to, and the lines Settings shows. */
  setBinding(d: ChannelBinding | undefined): void;
  /** D856: an Auto's reply into the thread it answers, under its own name; the message's ts. */
  /** `mentions`: user ids the text may mention for real (D979); others stay escaped. */
  postAs(kind: ChannelKind, chat: string, text: string, thread: string, as: { name: string; icon?: string }, mentions?: string[]): Promise<string | undefined>;
  /** D981: whether the chat app can edit a message Ducter posted (Slack, Feishu). */
  canEdit(kind: ChannelKind): boolean;
  /** D981: an Auto's own post edited in place (Slack chat.update, Feishu's PUT); true when it was. */
  editAs(kind: ChannelKind, chat: string, id: string, text: string, as: { name: string }): Promise<boolean>;
  /** D856: a channel's name without the #, when the chat app says. */
  chatName(kind: ChannelKind, chat: string): Promise<string | undefined>;
  /** D856: Settings' 解除 / Unbind on one bound channel's line. */
  unbind(kind: ChannelKind, id: string): boolean;
  /**
   * D893: the channels the picker on an Auto's page offers (Slack), with each one's link,
   * the app's name (for 「/invite @{app}」), the linked person's name there (the owner the notice
   * names), and `update` when the app lacks a scope a binding needs (D531's reinstall path).
   */
  chats(kind: ChannelKind): Promise<{ ok: true; list: (ChatPick & { url: string })[]; app: string; me?: string; update?: true } | { ok: false; reason: "not_connected" | "failed" }>;
  /** D893: whether a channel can be connected in this chat app now (off: not connected; update: a scope is missing). */
  bindable(kind: ChannelKind): "ready" | "update" | "off";
  /** D939 (G): the person's own account in this chat app (the one they linked), by its id there. */
  linkedId(kind: ChannelKind): string | undefined;
  onChange(fn: () => void): () => void;
  /** The partner's turn ended (core's activity went quiet): no more typing. */
  turnEnded(): void;
  /** Starts the chat apps that were connected before. */
  start(): Promise<void>;
  /** D627: a move pauses reading and writing without tearing the subscription down. */
  pause(): void;
  resume(): Promise<void>;
  stop(): void;
  /** Resolves when nothing is waiting to be sent (tests). */
  idle(): Promise<void>;
}

type Policy = "buttons" | "open" | "never";

/** D856: what the hub needs of the channel bindings. */
export interface ChannelBinding {
  incoming(e: BoundEvent): Promise<boolean>;
  /** `service` absent: Slack (D884: a Feishu group's line is on Feishu's card). */
  lines(): { id: string; channel: string; auto: string; every?: true; service?: ChannelKind }[];
  unbind(id: string): boolean;
  /** What a bound channel said while nobody read it (start, and every reconnect), for one chat app. */
  catchUp?(src: MissedSource, kind?: ChannelKind): Promise<void>;
}
/** D856 / D884: the chat apps a channel can be bound in. */
const BINDABLE = new Set<ChannelKind>(["slack", "feishu"]);

/** research/79 §6: which cards a chat app may answer with a button. */
export function cardPolicy(d: Bodies["decision"], o: { turn?: boolean } = {}): Policy {
  // D837: a teammate's ask to hand work to an Auto: Take it / Not now (and Always take from
  // {name}) are safe here — the record is one like any hand-off, bound by the Auto's own file.
  if (d.handFrom) return "buttons";
  if (d.form) return "open"; // D1077: sent from Ducter's form or answered in words, never by a bare Go
  if (d.pay || d.key || d.copyKey || d.fill || d.signIn || d.checkout) return "never"; // D436: paying is in the live view
  // D505 (rev.): where a sign-in happens widens access to their Chrome: answered in Ducter itself (and 我在这里登录 opens a live view).
  if (d.signInWhere || d.phone || d.computer || d.handset || d.call || d.cal || d.anywhere || d.memPlugin || d.asker || d.trust || d.findId) return "open";
  // D1033: a step that can't be undone, asked in a turn the person started in this chat, is
  // answered there: their tap is checked as theirs, as the app's is. Raised on its own: in Ducter.
  // What only Ducter's card shows (a draft, a file, a rule's change, a setting, a hand-over) is read there.
  const more = d.record || d.media || d.partnerDraft || d.write || d.rulePr || d.handover || d.keep || d.setting || d.finish || d.deploys || d.moveIn || d.bring;
  if (!d.reversible) return o.turn && !more ? "buttons" : "open";
  return "buttons";
}

interface Live {
  ch: Channel;
  bot?: BotInfo;
  up: boolean;
  trouble?: Trouble;
}
interface Card {
  kind: ChannelKind;
  chat: string;
  /** D1033: the thread of the @-mention whose turn asked it; the card is said and settled there. */
  thread?: string;
  ids: string[];
  words: string;
  policy: Policy;
  at: number;
}
interface Job {
  kind: ChannelKind;
  who: string;
  /** D531: the thread under a channel @-mention it answers in. */
  thread?: string;
  chat: string;
  title: string;
  replyTo?: number;
  started?: boolean;
  statusId?: string;
  timer?: unknown;
  done?: boolean;
  finalLine?: string;
}
/** D709: where one reply went, so its memory line can follow it there (the same chat or thread). */
interface SentTo {
  kind: ChannelKind;
  chat: string;
  thread?: string;
}
/** D709: the reply as it was sent: where, its last message (edits append there), its words, when. */
interface SentReply {
  to: SentTo;
  id: string;
  text: string;
  at: number;
}

export function createChannels(deps: ChannelDeps): Channels {
  const clock = deps.clock ?? realClock;
  const { log, decisions } = deps;
  const store = openChannelStore(deps.dataDir, { now: () => clock.now() });
  const live = new Map<ChannelKind, Live>();
  const listeners = new Set<() => void>();
  const changed = () => {
    scopesCheck();
    listeners.forEach((fn) => fn());
  };
  const outbox: Outbox = createOutbox({ sleep: deps.sleep, now: () => clock.now(), gapMs: deps.gapMs });
  const claims = new Set<string>();
  const seenIds = new Set<string>(); // clientIds already logged
  const seqOf = new Map<string, number>(); // "<kind>:<chat>:<service id>" → Log seq
  const svcOf = new Map<number, { kind: ChannelKind; chat: string; id: string }>(); // Log seq → the message there
  const accountGeneration = new Map<ChannelKind, number>();
  const bumpAccount = (kind: ChannelKind) => accountGeneration.set(kind, (accountGeneration.get(kind) ?? 0) + 1);
  // D709: the quiet memory line, one per reply, never ringing a second time:
  //  - a surface that can send silently (Telegram) gets the line as one silent message;
  //  - a surface that can edit (Slack, Feishu / Lark) gets it appended to the reply by an edit,
  //    while the reply is still fresh (MEM_EDIT_WINDOW_MS);
  //  - WeChat, DingTalk and WeCom can only fold it into the reply's words when the event is known
  //    before the reply starts: a recall arrives in the same synchronous batch, so the reply's
  //    send is deferred one microtask; a save at the turn's end arrives too late there and skips.
  // `replySends` lets an after-the-reply line wait for its send; `lastReply` is the reply a 记下了
  // line belongs under; `replyKind` says which surface each reply goes to before it starts.
  const replySends = new Map<number, Promise<SentReply | undefined>>();
  const lastReply = new Map<string, { seq: number; done: Promise<SentReply | undefined> }>(); // "<partner>:<person's seq>" → its last reply
  const sentTo = new Map<number, SentReply>();
  const memLineSent = new Set<number>();
  const memWait = new Map<number, (rec: SentReply) => void>(); // a line waiting for its reply's send
  const pendingLine = new Map<number, string>(); // seq → the line folded into a reply not yet started
  const replyKind = new Map<number, ChannelKind>();
  const deferredReplies: (() => void)[] = [];
  let deferScheduled = false;
  const keepFew = <K, V>(map: Map<K, V> | Set<K>, n = 500) => {
    if (map.size > n) map.delete(map.keys().next().value!);
  };
  for (const r of store.get("wechat")?.messageRefs ?? []) {
    seqOf.set(`wechat:${r.chat}:${r.id}`, r.seq);
    if (!svcOf.has(r.seq)) svcOf.set(r.seq, { kind: "wechat", chat: r.chat, id: r.id });
  }
  const accountKey = (kind: ChannelKind) => JSON.stringify([store.get(kind)?.bot?.id ?? "", store.get(kind)?.linked?.id ?? "", accountGeneration.get(kind) ?? 0]);
  const persistMessageRef = (kind: ChannelKind, chat: string, id: string, seq: number, account: string, canonical: boolean) => {
    if (kind !== "wechat" || !store.get(kind) || accountKey(kind) !== account) return;
    const key = `${kind}:${chat}:${id}`;
    seqOf.set(key, seq);
    if (canonical || !svcOf.has(seq)) svcOf.set(seq, { kind, chat, id });
    const before = store.get(kind)?.messageRefs ?? [];
    const refs = before.filter((r) => r.chat !== chat || r.id !== id);
    refs.push({ chat, id, seq });
    const kept = refs.slice(-500);
    const removed = refs.slice(0, Math.max(0, refs.length - 500));
    store.patch(kind, { messageRefs: kept });
    for (const old of removed) {
      seqOf.delete(`${kind}:${old.chat}:${old.id}`);
      const current = svcOf.get(old.seq);
      if (current?.kind === kind && current.chat === old.chat && current.id === old.id) {
        const replacement = kept.find((r) => r.seq === old.seq);
        if (replacement) svcOf.set(old.seq, { kind, chat: replacement.chat, id: replacement.id });
        else svcOf.delete(old.seq);
      }
    }
  };
  const mapMessageRef = (kind: ChannelKind, chat: string, id: string, seq: number, account: string, canonical = true) => {
    if (kind === "wechat") return persistMessageRef(kind, chat, id, seq, account, canonical);
    seqOf.set(`${kind}:${chat}:${id}`, seq);
    if (canonical || !svcOf.has(seq)) svcOf.set(seq, { kind, chat, id });
  };
  const clearMessageRefs = (kind: ChannelKind) => {
    for (const key of seqOf.keys()) if (key.startsWith(`${kind}:`)) seqOf.delete(key);
    for (const [seq, ref] of svcOf) if (ref.kind === kind) svcOf.delete(seq);
  };
  const replySeqOf = (kind: ChannelKind, chat: string, id: string) => {
    const key = `${kind}:${chat}:${id}`;
    const seq = seqOf.get(key);
    if (seq === undefined) return undefined;
    if (log.read({ fromSeq: seq, limit: 1 })[0]?.seq === seq) return seq;
    seqOf.delete(key);
    svcOf.delete(seq);
    if (kind === "wechat") store.patch(kind, { messageRefs: (store.get(kind)?.messageRefs ?? []).filter((r) => r.seq !== seq) });
    return undefined;
  };
  const cards = new Map<string, Card>();
  const words = new Map<string, { timer: unknown; send: (w: string) => void }>();
  const jobs = new Map<string, Job>();
  const typing = new Map<ChannelKind, { until: number; timer?: unknown }>();
  const held: { decisionId?: string; run: () => void }[] = [];
  let releaseTimer: unknown;
  /** D1076: the chat (and thread) of the person's message that started a task, from its job;
   *  only that task's questions go there, never another task's or an Auto's that asks meanwhile. */
  const taskTurn = new Map<string, Route>();
  /** D1298: a task that was there before the words it now answers → those words. It asks where they were said
   *  only until they are answered; its own work asks in the person's own place, before and after. */
  const guests = new Map<string, number>();
  const guestsGone = (seq: number) => {
    for (const [taskId, words] of guests) if (words === seq) guests.delete(taskId), taskTurn.delete(taskId);
  };
  let fromChat = 0; // >0 while the hub itself logs a message or a decision (synchronous appends)
  let paused = false;
  let binding: ChannelBinding | undefined; // D856
  const w = () => wordsIn(HUB_WORDS, deps.lang());
  const W = {
    linked: () => w().linked,
    open: () => w().open,
    never: () => w().never,
    settled: () => w().settled,
    already: () => w().already,
    hold: () => w().hold,
    go: (label: string) => fill(w().go, { label: label || w().goPlain }),
    does: (label: string) => fill(w().does, { label }),
    said: (s: string) => fill(w().said, { s }),
    byDefault: () => w().byDefault,
    still: (t: string) => fill(w().still, { t }),
    done: (t: string) => fill(w().done, { t }),
    failed: (t: string) => fill(w().failed, { t }),
    reply: (label: string) => fill(w().reply, { label: label || w().goPlain }),
    openAt: (url: string) => fill(w().openAt, { url }),
    always: (d: Bodies["decision"]) => (d.always?.action === "pr_review" ? w().alwaysPost : w().always),
    often: () => w().often,
    alwaysSaid: (label: string) => fill(w().alwaysSaid, { label }),
    takeFrom: (name: string) => fill(w().takeFrom, { name }),
    /** A partner's name where others read it: whose Ducter it is, never the person themselves. */
    onBehalf: (name: string, who: string) => (name.trim().toLowerCase() === "ducter" ? fill(w().onBehalfOwn, { who }) : fill(w().onBehalf, { name, who })),
  };

  // ---------- D516: several partners in one thread ----------

  const partnerList = () => deps.partners?.() ?? [];
  const many = () => partnerList().length > 1;
  /** The chat apps the person has written in this run (the one-line hint waits for their first words). */
  const heardIn = new Set<ChannelKind>();
  /** A partner that is still the home's (one removed falls back to the default). */
  const still = (id: string) => partnerList().some((p) => p.id === id);
  /** Whose conversation an event is in (a stream that is no conversation, or a partner gone: the default's). */
  const whoseOf = (stream: string): string => {
    const p = partnerOfStream(stream);
    return p && p !== DEFAULT_PARTNER && still(p) ? p : DEFAULT_PARTNER;
  };
  /** The partner each chat app's thread is with: the one the person last addressed, chose or was
   *  handed; it stays until they change it (D649), across a restart, never a quiet fall-back. */
  const withOf = new Map<ChannelKind, { id: string; at: number }>();
  /** D1022: a DM's partner being read now, for words that arrive meanwhile. */
  const routing = new Map<ChannelKind, Promise<RouteTo>>();
  // What the store kept from before this run: the thread is where the person left it.
  for (const kind of CHANNEL_KINDS) {
    const rec = store.get(kind)?.with;
    if (rec && still(rec.id)) withOf.set(kind, { id: rec.id, at: Date.parse(rec.at) || 0 });
  }
  /** The thread is with this partner from now on: the person's choice, or one handed the thread. */
  const setThread = (kind: ChannelKind, id: string) => {
    withOf.set(kind, { id, at: clock.now() });
    if (store.get(kind)) store.patch(kind, { with: { id, at: new Date(clock.now()).toISOString() } });
  };
  const holdThread = (kind: ChannelKind, id: string) => {
    const cur = withOf.get(kind);
    // A partner speaking never takes the thread from another the person is talking with, and a
    // thread already chosen never falls back on its own.
    if (!cur || cur.id === id || !still(cur.id)) setThread(kind, id);
  };
  /** The partner named at the start of the person's words ("小家，…", "@Home …"): an address, like an @. */
  const addressed = (text: string): string | undefined => {
    if (!many()) return undefined;
    const t = text.replace(/^[@＠]\s*/u, "");
    for (const p of [...partnerList()].sort((a, b) => b.name.length - a.name.length)) {
      if (!p.name || t.slice(0, p.name.length).toLowerCase() !== p.name.toLowerCase()) continue;
      const rest = t.slice(p.name.length);
      if (rest === "" || /^[\s,，、:：;；!！?？.。~～]/u.test(rest)) return p.id;
    }
    return undefined;
  };
  /** D531: the chat app shows each message's own sender (Slack with chat:write.customize): no name in front. */
  const shows = (kind: ChannelKind) => {
    const l = live.get(kind);
    return !!deps.face && !!l?.ch.caps.as && l.bot?.customize !== false;
  };
  /** Another partner's name, when the one thread carries more than one (the default's too: D649). */
  const nameOf = (id: string) => (many() ? partnerList().find((p) => p.id === id)?.name : undefined);
  /** A partner's words as they read in the one thread: with several partners, every one's lead with its name. */
  const labelled = (kind: ChannelKind, id: string, text: string, hold = true): string => {
    // D571: words in a channel thread hold that thread only, never the DM's.
    if (hold) holdThread(kind, id);
    const name = shows(kind) ? undefined : nameOf(id);
    return name ? fill(w().as, { name, text }) : text;
  };
  /** The first time the person writes with several partners here, one line lists them and how to switch. */
  const hintOf = (kind: ChannelKind): string => {
    if (!many() || !heardIn.has(kind)) return "";
    const rec = store.get(kind);
    // An old per-partner array counts as said once it has a partner in it; an empty one never said it.
    if (!rec || (Array.isArray(rec.hinted) ? rec.hinted.length > 0 : rec.hinted)) return "";
    store.patch(kind, { hinted: true });
    const names = partnerList().map((p) => p.name).filter(Boolean);
    if (!names.length) return "";
    const one = partnerList().find((p) => p.id !== DEFAULT_PARTNER)?.name ?? names[0]!;
    return `\n\n${fill(w().hint, { names: names.join(w().listSep), one })}`;
  };
  const voiced = (kind: ChannelKind, id: string, text: string, hold = true): string => labelled(kind, id, text, hold) + hintOf(kind);

  // ---------- D571: the channel threads a partner answers in ----------

  /** The thread, when a partner answers in it: the person's words there are for it, no @ needed. */
  const threadOf = (kind: ChannelKind, chat: string, ts: string): ChannelThread | undefined => store.get(kind)?.threads?.find((t) => t.chat === chat && t.ts === ts);
  /** Remembers the thread (newest last), with the partner it is with now. */
  const keepThread = (kind: ChannelKind, chat: string, ts: string, withId: string, o: { caught?: boolean } = {}) => {
    const all = store.get(kind)?.threads ?? [];
    const was = all.find((t) => t.chat === chat && t.ts === ts);
    const rest = all.filter((t) => t !== was);
    // D580: what it missed there stays to bring, until words it takes there brought it (caught).
    const missed = !o.caught && was?.missed ? { missed: was.missed } : {};
    store.patch(kind, { threads: [...rest, { chat, ts, with: withId, at: new Date(clock.now()).toISOString(), ...missed }].slice(-THREADS_KEPT) });
  };
  /** D580: a teammate's words in a thread a partner answers in are dropped unread; the thread only notes from when it missed something. */
  const missedIn = (kind: ChannelKind, chat: string, ts: string, at: string) => {
    const all = store.get(kind)?.threads ?? [];
    if (!all.some((t) => t.chat === chat && t.ts === ts && !t.missed)) return;
    store.patch(kind, { threads: all.map((t) => (t.chat === chat && t.ts === ts ? { ...t, missed: at } : t)) });
  };
  /**
   * D580: the thread the person's words were written in, as it stood before them, for the partner:
   * all of it (bounded) the first time it is in that thread, else only what it missed there. Outside
   * data, who said each part marked. Undefined: nothing to bring (or the chat app has no threads).
   */
  const readThread = async (kind: ChannelKind, chat: string, ts: string, before: string, person: string, known: ChannelThread | undefined): Promise<ChatThread | undefined> => {
    const ch = live.get(kind)?.ch;
    if (!ch?.thread || (known && !known.missed)) return undefined;
    const since = known?.missed;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<{ unread: "failed" }>((res) => (timer = setTimeout(() => res({ unread: "failed" }), THREAD_WAIT_MS)));
    const r = await Promise.race([ch.thread(chat, ts, { before, ...(since ? { after: since } : {}), max: THREAD_MESSAGES }), late]).catch(() => ({ unread: "failed" as const }));
    clearTimeout(timer);
    if ("unread" in r) return { app: kind, unread: r.unread, ...(since ? { since: true } : {}) };
    // What it missed: never its own words there, nor the person's it already took.
    const said = since ? r.said.filter((s) => !s.mine && s.from.id !== person) : r.said;
    if (!said.length) return undefined;
    // About THREAD_CHARS in all: the thread's first message (it says what the thread is about), then the newest.
    const head = !since && said[0]!.ts === ts ? [said[0]!] : [];
    const out: NonNullable<ChatThread["said"]> = [];
    let room = THREAD_CHARS;
    const one = (s: (typeof said)[number], max: number) => {
      const text = s.text.length > max ? `${s.text.slice(0, max - 1)}…` : s.text;
      room -= text.length;
      return { who: s.mine ? ("ducter" as const) : s.from.id === person ? ("user" as const) : ("other" as const), ...(s.from.name && s.from.id !== person ? { name: s.from.name } : {}), text };
    };
    const first = head.map((s) => one(s, 1_200));
    const rest = said.slice(head.length);
    let i = rest.length;
    while (i > 0 && room > 0) out.unshift(one(rest[--i]!, Math.min(600, Math.max(room, 80))));
    const more = r.more + i;
    return { app: kind, said: [...first, ...out], ...(more ? { more } : {}), ...(since ? { since: true } : {}) };
  };

  // ---------- what is up ----------

  const linkedOf = (kind: ChannelKind) => store.get(kind)?.linked;
  const ready = (kind: ChannelKind) => {
    const l = live.get(kind);
    return l?.up && !l.trouble && linkedOf(kind) ? l : undefined;
  };
  /** D301: until when an app that only answers may still write (undefined: any time; 0: not heard yet). */
  const openUntil = (kind: ChannelKind): number | undefined => {
    const caps = live.get(kind)?.ch.caps;
    if (!caps?.replyWindowMs) return undefined;
    const rec = store.get(kind);
    const heard = rec?.heardAt ? Date.parse(rec.heardAt) : 0;
    if (!heard) return 0;
    if ((rec?.sentSince ?? 0) >= (caps.windowSends ?? Infinity)) return heard; // used up: closed
    return heard + caps.replyWindowMs;
  };
  /** Ready, and allowed to write now (WeChat's window, D301). */
  const reach = (kind: ChannelKind) => {
    const l = ready(kind);
    if (!l) return undefined;
    const until = openUntil(kind);
    return until === undefined || clock.now() < until ? l : undefined;
  };
  /** One message of the window went out. */
  const spend = (kind: ChannelKind) => {
    if (!live.get(kind)?.ch.caps.replyWindowMs) return;
    store.patch(kind, { sentSince: (store.get(kind)?.sentSince ?? 0) + 1 });
    changed();
  };
  /** The app refused for the window: closed until the person writes again. */
  const spent = (kind: ChannelKind) => {
    const caps = live.get(kind)?.ch.caps;
    if (!caps?.replyWindowMs) return;
    store.patch(kind, { sentSince: caps.windowSends ?? 0 });
    changed();
  };

  // ---------- WeChat's scan (D301): the person's own WeChat scans a QR; that scan is the pairing ----------

  interface Scan {
    qrcode: string;
    text: string;
    rows: string[];
    base: string;
    step: "wait" | "scanned" | "verify";
    expiresAt: number;
    refreshes: number;
    verify?: string;
    stop: AbortController;
  }
  let scan: Scan | undefined;
  let scanFail: "expired" | "unavailable" | undefined;
  /** A QR is good for 5 minutes; an expired one is replaced at most 3 times (research/105 §2.2). */
  const SCAN_MS = 5 * 60_000;
  const login = () => deps.wechat?.login ?? wechatLogin(deps.wechat?.api ? { api: deps.wechat.api } : {});
  const loginApi = () => (deps.wechat?.api ?? WECHAT_API).replace(/\/$/, "");
  const endScan = (fail?: "expired" | "unavailable") => {
    scan?.stop.abort();
    scan = undefined;
    scanFail = fail;
    changed();
  };
  const freshQr = async (stop: AbortController, refreshes: number): Promise<Scan> => {
    const known = store.get("wechat")?.token;
    const q = await login().qr(known ? [known] : []);
    return { qrcode: q.qrcode, text: q.text, rows: qrRows(q.text), base: loginApi(), step: "wait", expiresAt: clock.now() + SCAN_MS, refreshes, stop };
  };
  const confirmed = async (r: { bot_token?: string; ilink_bot_id?: string; baseurl?: string; ilink_user_id?: string }) => {
    if (!r.bot_token || !r.ilink_bot_id || !r.ilink_user_id) return endScan("expired");
    const before = store.get("wechat");
    const same = before?.linked?.id === r.ilink_user_id && before?.bot?.id === r.ilink_bot_id;
    // The one who scanned is the one account: WeChat lets nobody else add this ClawBot.
    bumpAccount("wechat");
    if (!same) clearMessageRefs("wechat");
    const rec: ChannelRec = {
      token: r.bot_token,
      ...(r.baseurl ? { base: r.baseurl } : {}),
      bot: { id: r.ilink_bot_id, name: "ClawBot" },
      linked: { id: r.ilink_user_id, chat: r.ilink_user_id, name: "", at: same ? before!.linked!.at : new Date(clock.now()).toISOString() },
      ...(same && before?.buf ? { buf: before.buf } : {}),
      ...(same && before?.hinted ? { hinted: before.hinted } : {}),
      ...(same && before?.with ? { with: before.with } : {}),
      ...(same && before?.contexts ? { contexts: before.contexts } : {}),
      ...(same && before?.messageRefs ? { messageRefs: before.messageRefs } : {}),
      ...(same && before?.ctx ? { ctx: before.ctx } : {}),
      ...(same && before?.heardAt ? { heardAt: before.heardAt } : {}),
      ...(same ? { sentSince: before?.sentSince ?? 0 } : {}),
    };
    store.set("wechat", rec);
    if (!same) withOf.delete("wechat"), heardIn.delete("wechat");
    endScan();
    await bring("wechat", rec).catch((err) => console.warn(`[channels] wechat didn't start: ${(err as Error).message}`));
  };
  const watchScan = async (first: Scan) => {
    let s = first;
    const gap = deps.wechat?.pollGapMs ?? 1000;
    const again = async (fail: "expired" | "unavailable") => {
      if (s.refreshes >= 3) return endScan(fail);
      try {
        const next = await freshQr(s.stop, s.refreshes + 1);
        if (scan !== s) return;
        scan = s = next;
        changed();
      } catch {
        if (scan === s) endScan(fail);
      }
    };
    while (scan === s && !s.stop.signal.aborted) {
      const verify = s.verify;
      s.verify = undefined;
      const r = await login().status(s.base, s.qrcode, verify, s.stop.signal);
      if (scan !== s) return;
      switch (r.status) {
        case "scaned":
          if (s.step !== "scanned") (s.step = "scanned"), changed();
          break;
        case "need_verifycode":
          if (s.step !== "verify") (s.step = "verify"), changed();
          break;
        case "scaned_but_redirect":
          if (r.redirect_host) s.base = `${new URL(loginApi()).protocol}//${r.redirect_host}`;
          break;
        case "expired":
          await again("expired");
          break;
        case "verify_code_blocked":
          await again("unavailable");
          break;
        case "binded_redirect":
          // Already bound to this home: what is there stays.
          if (store.get("wechat")?.linked) return endScan();
          await again("expired");
          break;
        case "confirmed":
          return confirmed(r);
        default:
          break;
      }
      if (scan === s && clock.now() > s.expiresAt) await again("expired");
      if (scan === s) await new Promise((res) => setTimeout(res, gap));
    }
  };

  const view = (): ChannelView[] =>
    CHANNEL_KINDS.map((kind): ChannelView => {
      const rec = store.get(kind);
      if (kind === "wechat" && scan) return { kind, state: "scan", scan: { qr: scan.rows, link: scan.text, step: scan.step, expiresAt: new Date(scan.expiresAt).toISOString() } };
      if (!rec) return { kind, state: "off", ...(kind === "wechat" && scanFail ? { reason: scanFail } : {}) };
      const l = live.get(kind);
      const bot = rec.bot ? { name: rec.bot.name, ...(rec.bot.handle ? { handle: rec.bot.handle } : {}), ...(rec.bot.team ? { team: rec.bot.team } : {}) } : undefined;
      const base = { kind, ...(bot ? { bot } : {}), ...(rec.linked ? { linked: { name: rec.linked.name, at: rec.linked.at } } : {}), ...(rec.strangerAt ? { strangerAt: rec.strangerAt } : {}), ...(kind === "feishu" && rec.domain ? { domain: rec.domain } : {}) };
      if (l?.trouble) return { ...base, state: "cant_connect", reason: l.trouble };
      if (!l?.up) return { ...base, state: "starting" };
      const until = rec.linked ? openUntil(kind) : undefined;
      // D856: the channels bound to an Auto's inbox, one line each, on their own app's card.
      const bound = BINDABLE.has(kind) ? (binding?.lines() ?? []).filter((b) => (b.service ?? "slack") === kind).map(({ id, channel, auto, every }) => ({ id, channel, auto, ...(every ? { every } : {}) })) : [];
      // D531: a Slack app made before chat:write.customize: Settings asks for a reinstall.
      // D856: and one without reactions:read or channels:read, while a channel is bound.
      const reinstall = l.ch.caps.as && (l.bot?.customize === false || l.bot?.reinstall === true || (bound.length > 0 && l.bot?.bindScopes === false));
      // D933: the update line names what to add, when Slack said what is missing.
      const missing = reinstall ? (l.bot?.missing ?? []) : [];
      const scopes = missing.length ? { missing, events: slackEventsFor(missing) } : undefined;
      return { ...base, state: rec.linked ? "linked" : "unlinked", ...(until ? { openUntil: new Date(until).toISOString() } : {}), ...(reinstall ? { reinstall: true } : {}), ...(scopes ? { scopes } : {}), ...(bound.length ? { bound } : {}) };
    });

  /**
   * D933: while a channel is bound in Slack and the app lacks a scope the binding
   * needs (from Slack's scope list at start and on every answer, or a refusal's `needed`), the
   * partner says so once, naming the scopes, the events and the steps. Said again only when the
   * missing set changes; forgotten once nothing is missing, so a later loss is said again.
   */
  function scopesCheck() {
    const l = live.get("slack");
    const rec = store.get("slack");
    if (!l?.up || !l.bot || !rec) return;
    const missing = l.bot.missing ?? [];
    if (l.bot.bindScopes !== false || !missing.length) {
      if (rec.scopesSaid) store.patch("slack", { scopesSaid: undefined });
      return;
    }
    if (!(binding?.lines() ?? []).some((b) => (b.service ?? "slack") === "slack")) return;
    const key = [...missing].sort().join(",");
    if (rec.scopesSaid === key) return;
    store.patch("slack", { scopesSaid: key });
    const events = slackEventsFor(missing);
    const list = (xs: string[]) => xs.join(w().scopeSep);
    const text = events.length ? fill(w().scopes, { scopes: list(missing), events: list(events) }) : fill(w().scopesNoEvents, { scopes: list(missing) });
    console.info(`[channels] slack: the app lacks ${missing.join(", ")}; the partner said so once`);
    log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text } });
  }

  const setTrouble = (kind: ChannelKind, t: Trouble | undefined) => {
    const l = live.get(kind);
    if (!l || l.trouble === t) return;
    l.trouble = t;
    changed();
  };

  // ---------- sending ----------

  /** Says text in that chat, split to the app's length; buttons under the last part. Returns the ids. */
  const say = (kind: ChannelKind, text: string, o: { buttons?: OutButton[]; replyTo?: string; silent?: boolean; seq?: number; who?: string; chat?: string } = {}): Promise<string[]> => {
    const l = live.get(kind);
    const acc = linkedOf(kind);
    if (!l || !acc) return Promise.resolve([]);
    stopTyping(kind);
    // D152: every key in it hidden, exactly as a client sees the Log.
    text = redact(text);
    if (kind === "wechat") text = plainMarkdown(text);
    const account = accountKey(kind);
    const max = l.ch.caps.maxText - 64;
    const parts = cutPoints(text, max).map(([s, e]) => text.slice(s, e));
    const ids: string[] = [];
    const chat = o.chat ?? acc.chat;
    // D531: the partner's own name and face, where the app shows a sender per message.
    const face = l.ch.caps.as ? deps.face?.(o.who ?? DEFAULT_PARTNER) : undefined;
    // In a channel others read (not the person's DM), the name says whose Ducter it is: a teammate
    // never takes a partner's words for the person's own (D531's face, the stand-in's label).
    const shared = chat !== acc.chat && !!acc.name.trim();
    const as = face ? { name: shared ? W.onBehalf(face.name, acc.name.trim()) : face.name, icon: faceUrl(face.look) } : undefined;
    const run = async () => {
      for (let i = 0; i < parts.length; i++) {
        const last = i === parts.length - 1;
        try {
          const id = await outbox.run(`${kind}:${chat}`, async () => {
            // D301: an app that only answers: stop where its window ends (checked in the line, so
            // messages waiting their turn see the ones before them).
            if (l.ch.caps.replyWindowMs && !reach(kind)) return "";
            const id = await l.ch.send(chat, { text: parts[i]!, ...(last && o.buttons?.length && l.ch.caps.buttons ? { buttons: o.buttons } : {}), ...(i === 0 && o.replyTo ? { replyTo: o.replyTo } : {}), ...(o.silent && l.ch.caps.silent ? { silent: true } : {}), ...(as ? { as } : {}) });
            spend(kind);
            return id;
          });
          if (!id) return ids;
          ids.push(id);
          if (o.seq !== undefined) mapMessageRef(kind, chat, id, o.seq, account, i === 0);
        } catch (err) {
          troubled(kind, err);
          console.warn(`[channels] ${kind}: a message wasn't sent: ${(err as Error).message}`);
          return ids;
        }
      }
      return ids;
    };
    return run();
  };

  const troubled = (kind: ChannelKind, err: unknown) => {
    if (err instanceof ChannelError && (err.trouble === "token" || err.trouble === "blocked" || err.trouble === "setup")) setTrouble(kind, err.trouble);
    else if (err instanceof ChannelError && err.trouble === "refused") spent(kind);
  };

  const edit = (kind: ChannelKind, chat: string, id: string, text: string, buttons?: OutButton[]) => {
    const l = live.get(kind);
    if (!l || !l.ch.caps.edit) return Promise.resolve();
    return outbox
      .run(`${kind}:${chat}`, () => l.ch.edit(chat, id, { text: redact(text).slice(0, l.ch.caps.maxText - 64), ...(buttons?.length ? { buttons } : {}) }), { send: false })
      .catch((err) => (troubled(kind, err), console.warn(`[channels] ${kind}: an edit wasn't made: ${(err as Error).message}`)));
  };

  const sendMedia = (kind: ChannelKind, media: Bodies["ai_msg"]["media"], seq: number, afterText: Promise<void> = Promise.resolve()) => {
    void afterText.then(() => {
      const l = live.get(kind);
      const acc = linkedOf(kind);
      if (!l || !acc || !media?.length || !l.ch.caps.files || !deps.media) return;
      const account = accountKey(kind);
      for (const m of media.slice(0, 10)) {
        const path = deps.media.path(m.id);
        if (!path || m.bytes > l.ch.caps.maxUpload) continue;
        void outbox
          .run(`${kind}:${acc.chat}`, async () => {
            if (l.ch.caps.replyWindowMs && !reach(kind)) return "";
            const id = await l.ch.sendFile(acc.chat, { path, name: m.name ?? (m.type.startsWith("image/") ? `picture.${m.type.split("/")[1]}` : "file"), type: m.type });
            spend(kind);
            if (id) mapMessageRef(kind, acc.chat, id, seq, account, false);
            return id;
          })
          .catch((err) => (troubled(kind, err), console.warn(`[channels] ${kind}: a file wasn't sent: ${(err as Error).message}`)));
      }
    });
  };

  // Where an app shows no typing (Slack), a quiet 👀 on the person's message says it was heard; it
  // comes off when the answer is there. Still on means heard and not answered: true, never hidden.
  const heardOn = new Map<number, { kind: ChannelKind; chat: string; id: string }>();
  /** The person's message each taken seq was, this run (where a link to it opens). */
  const tookAt = new Map<number, { kind: ChannelKind; chat: string; id: string; thread?: string }>();
  const markHeard = (kind: ChannelKind, seq: number, chat: string, id: string) => {
    const l = live.get(kind);
    if (!l?.ch.heard) return;
    const h = { kind, chat, id };
    heardOn.set(seq, h);
    if (heardOn.size > 200) heardOn.delete(heardOn.keys().next().value!);
    void l.ch.heard(chat, id, true).catch((err) => console.warn(`[channels] ${kind}: no heard mark: ${(err as Error).message}`));
  };
  const clearHeard = (seq: number) => {
    const h = heardOn.get(seq);
    if (!h) return;
    for (const [k, v] of heardOn) if (v === h) heardOn.delete(k);
    void live.get(h.kind)?.ch.heard?.(h.chat, h.id, false).catch(() => {});
  };

  // Telegram's typing, while a turn started there waits for its first words.
  const stopTyping = (kind: ChannelKind) => {
    const t = typing.get(kind);
    if (t?.timer) clock.clearTimeout(t.timer);
    typing.delete(kind);
  };
  const startTyping = (kind: ChannelKind) => {
    const l = ready(kind);
    if (!l?.ch.caps.typing) return;
    stopTyping(kind);
    const chat = linkedOf(kind)!.chat;
    const t = { until: clock.now() + TYPING_MAX_MS, timer: undefined as unknown };
    const beat = () => {
      if (typing.get(kind) !== t || clock.now() > t.until) return void (typing.get(kind) === t && typing.delete(kind));
      void l.ch.typing(chat).catch(() => {});
      t.timer = clock.setTimeout(beat, TYPING_EVERY_MS);
    };
    typing.set(kind, t);
    beat();
  };

  // ---------- where things go ----------

  /** The chat app a turn's answer goes to now: the turn's own, while it is now; else the person's place. */
  /** chat, thread (D531): a turn started by an @-mention in a Slack channel answers in a thread under it. */
  type Route = { kind: ChannelKind; mode: "turn" | "own"; chat?: string; thread?: string };
  /** D531: the person's @-mentions in a shared channel this run (their seq → the channel and the thread to answer in). */
  const mentionOf = new Map<number, { chat: string; thread: string }>();
  /** D1298: the words in a thread that already have an answer there; what comes late after it is news, for the person's own place. */
  const answeredThere = new Set<number>();
  const placeNow = (): ChannelKind | undefined => {
    const r = store.lastRoute();
    return r !== "app" && reach(r) ? r : undefined;
  };
  const routeOf = (replyTo: number | undefined): Route | undefined => {
    if (replyTo === undefined) return undefined;
    const u = userAt(replyTo);
    const place = placeNow();
    // Words about something Ducter started (a report, a routine): its own, to the person's place.
    if (!u) return place ? { kind: place, mode: "own" } : undefined;
    // A turn that is still now answers where it started; an app's turn is not mirrored.
    if (clock.now() - u.at < TURN_MS) {
      const at = mentionOf.get(replyTo);
      return u.via && reach(u.via) ? { kind: u.via, mode: "turn", ...(at ? { chat: at.chat, thread: at.thread } : {}) } : undefined;
    }
    // A late result: to the person's place, once.
    return place ? { kind: place, mode: "own" } : undefined;
  };
  /** D709: the chat and thread a route really reaches (the linked chat unless a mention named one). */
  const whereOf = (r: Route): SentTo | undefined => {
    const chat = r.chat ?? linkedOf(r.kind)?.chat;
    return chat ? { kind: r.kind, chat, ...(r.thread ? { thread: r.thread } : {}) } : undefined;
  };
  /** D709: the line as that surface shows it: a whole-line link where the app opens links, else plain words. */
  const decorateLine = (kind: ChannelKind, text: string): string => {
    const base = deps.openUrl?.();
    const url = base ? `${base.replace(/\/?$/, "/")}#settings=memory` : undefined;
    return live.get(kind)?.ch.caps.links ? memoryLineLink(text, url) : text;
  };
  /** D709: a surface that must fold the line into the reply's own words (no silent send, no edit). */
  const folds = (replySeq: number, kind: ChannelKind): boolean => {
    const caps = live.get(kind)?.ch.caps;
    return !!caps && !caps.silent && !caps.edit;
  };
  /** D709: one line per reply; the first event wins (a recall, then a save). */
  const claimLine = (replySeq: number): boolean => {
    if (memLineSent.has(replySeq)) return false;
    memLineSent.add(replySeq);
    keepFew(memLineSent);
    return true;
  };
  /** D709: runs every reply whose send was deferred, now (idle() flushes it first, so no
   *  test ever stops the hub with a reply still scheduled one microtask ahead). */
  const flushDeferredReplies = () => {
    for (const run of deferredReplies.splice(0)) run();
  };
  /** D709: the reply's send is deferred one microtask, so a recall logged in the same synchronous
   *  batch is already known before the words leave — WeChat, DingTalk and WeCom fold it in. No
   *  timed delay is ever waited; a missing event never holds the reply. */
  const deferReply = (send: () => void) => {
    deferredReplies.push(send);
    if (deferScheduled) return;
    deferScheduled = true;
    queueMicrotask(() => {
      deferScheduled = false;
      flushDeferredReplies();
    });
  };
  /** D709: sends a reply on the next microtask (so a same-batch recall is folded in where the
   *  surface cannot edit or send silently), then remembers where and how it went. */
  const deferSay = (seq: number, kind: ChannelKind, replyTo: number | undefined, who: string, at: SentTo | undefined, text: string, options: { seq: number; who: string; chat?: string; replyTo?: string }): Promise<void> => {
    replyKind.set(seq, kind);
    keepFew(replyKind);
    let complete!: () => void;
    const done = new Promise<void>((resolve) => (complete = resolve));
    deferReply(() => {
      const line = pendingLine.get(seq);
      // Fold only when the whole reply plus the line fits in one message: a split would be a
      // second message (and on these surfaces a second ring), which is worse than no line.
      const max = (live.get(kind)?.ch.caps.maxText ?? Infinity) - 64;
      const fold = !!line && folds(seq, kind) && text.length + 2 + line!.length <= max;
      const final = fold ? `${text}\n\n${line}` : text;
      pendingLine.delete(seq);
      // The words as they leave: redacted, and the reply an edit may append to (Slack / Feishu).
      void sent(seq, replyTo, at, redact(final), say(kind, final, options), who).finally(complete);
    });
    return done;
  };
  /** D709: remembers where a reply went once its send finished, which reply answers which words,
   *  and lets a memory line that was waiting for it act (edit or silent follow-up). */
  const sent = (seq: number, replyTo: number | undefined, at: SentTo | undefined, text: string, sending: Promise<string[]>, who: string): Promise<SentReply | undefined> => {
    const done = sending.then((ids) => (ids.length && at ? { to: at, id: ids[ids.length - 1]!, text, at: clock.now() } : undefined));
    replySends.set(seq, done);
    keepFew(replySends);
    if (replyTo !== undefined && at) {
      lastReply.set(`${who}:${replyTo}`, { seq, done });
      keepFew(lastReply);
    }
    void done.then((rec) => {
      const wait = memWait.get(seq);
      memWait.delete(seq);
      if (!rec) return;
      sentTo.set(seq, rec);
      keepFew(sentTo);
      if (wait) wait(rec);
    });
    return done;
  };
  /** D709: appends the line to the reply's last message (Slack chat.update, Feishu's PUT), while
   *  the reply is still fresh; past the window, or when the line would overrun one message, skip. */
  const appendEdit = (rec: SentReply, line: string) => {
    const caps = live.get(rec.to.kind)?.ch.caps;
    if (!caps?.edit) return;
    if (clock.now() - rec.at > MEM_EDIT_WINDOW_MS) return;
    const max = caps.maxText - 64;
    const parts = cutPoints(rec.text, max);
    const added = `${parts.length > 1 ? parts.at(-1)! : rec.text}\n\n${line}`;
    if (added.length > max) return; // never cut the line off a long reply
    void edit(rec.to.kind, rec.to.chat, rec.id, added);
  };
  /** D709: one quiet line after the reply, by what the surface allows: a silent message, or an
   *  edit of the reply. A surface that can do neither was already folded or is skipped. */
  const afterReply = (rec: SentReply | undefined, lineText: string) => {
    if (!rec) return;
    const caps = live.get(rec.to.kind)?.ch.caps;
    const line = decorateLine(rec.to.kind, lineText);
    if (caps?.silent) return void say(rec.to.kind, line, { silent: true, chat: rec.to.chat, ...(rec.to.thread ? { replyTo: rec.to.thread } : {}) });
    if (caps?.edit) return void appendEdit(rec, line);
  };
  type UserAt = { seq: number; via?: ChannelKind; at: number };
  /** D277: iMessage is the Mac app's own bridge, not one of this hub's chat apps: for routing here it
   *  counts as the apps (the bridge answers its own turns; its push rule is core's channelUp). */
  // D537: a share came through the phone's app: it is answered there, like any app message.
  const hubVia = (v: Bodies["user_msg"]["via"]): ChannelKind | undefined => (v === "imessage" || v === "share" ? undefined : v);
  const users = new Map<number, UserAt>(); // the person's messages this run (seq → where, when)
  const userAt = (seq: number): UserAt | undefined => {
    const known = users.get(seq);
    if (known) return known;
    const e = log.read({ fromSeq: seq, limit: 1 })[0];
    if (!e || e.seq !== seq || e.kind !== "user_msg") return undefined;
    const b = e.body as Bodies["user_msg"];
    // From before a restart: its time in the Log.
    const via = hubVia(b.via);
    return { seq, ...(via ? { via } : {}), at: Date.parse(e.ts) || 0 };
  };

  /** What Ducter starts itself: never while notifications are off; held through quiet hours. */
  const own = (run: () => void, decisionId?: string): boolean => {
    if (deps.notifyOff?.()) return false;
    const now = clock.now();
    const q = deps.quiet();
    if (inQuiet(now, q)) {
      held.push({ ...(decisionId ? { decisionId } : {}), run });
      if (!releaseTimer) releaseTimer = clock.setTimeout(release, quietEndsAt(now, q) - now + 1000);
      return true;
    }
    run();
    return true;
  };
  const release = () => {
    releaseTimer = undefined;
    const q = deps.quiet();
    if (inQuiet(clock.now(), q)) return void (releaseTimer = clock.setTimeout(release, quietEndsAt(clock.now(), q) - clock.now() + 1000));
    for (const h of held.splice(0)) if (!h.decisionId || askable(h.decisionId)) h.run();
  };

  // ---------- decisions ----------
  /** D1292: no answer yet, and neither put off nor set aside with its task: only then is it sent, or answered by a typed word. */
  const askable = (id: string) => decisions.isPending(id) && !["later", "aside", "over"].includes(decisions.stands?.(id) ?? "");

  const tapData = (option: "go" | "hold" | "always", id: string) => `${option === "go" ? "g" : option === "always" ? "a" : "h"}:${id}`;
  const openButton = (decisionId?: string): OutButton[] => {
    const base = deps.openUrl?.();
    if (!base) return [];
    return [{ label: W.open(), url: `${base.replace(/\/?$/, "/")}app${decisionId ? `#d=${encodeURIComponent(decisionId)}` : ""}` }];
  };
  const openLine = (kind: ChannelKind, decisionId?: string) => {
    const b = openButton(decisionId)[0];
    if (b && live.get(kind)?.ch.caps.buttons) return "";
    // No buttons there (WeChat): the address written out, when the home has one.
    return b && "url" in b ? `\n\n${W.openAt(b.url)}` : `\n\n${W.open()}`;
  };

  const sendCard = (kind: ChannelKind, d: Bodies["decision"], said: string, seq: number, r: Route, who: string = DEFAULT_PARTNER) => {
    const policy = cardPolicy(d, { turn: r.mode === "turn" });
    const acc = linkedOf(kind);
    if (!acc || cards.has(d.decisionId)) return;
    const card: Card = { kind, chat: r.chat ?? acc.chat, ...(r.thread ? { thread: r.thread } : {}), ids: [], words: said, policy, at: clock.now() };
    cards.set(d.decisionId, card);
    let text: string;
    let buttons: OutButton[];
    // D516: another partner's question leads with its name (its content never, for the never kind).
    if (d.form && policy !== "never") {
      // D1077: a form is drawn only in Ducter; here its fields are numbered and answered in words
      // (the person's words go to the partner, who answers the card with them). No Go: Go alone
      // sends no values, and a typed 好 answers no form (its policy is "open").
      card.words = labelled(kind, who, `${said}\n\n${formPlain(d.form, deps.lang())}`);
      text = card.words + openLine(kind, d.decisionId);
      buttons = [...openButton(d.decisionId), { label: W.hold(), data: tapData("hold", d.decisionId) }];
    } else if (policy === "never") {
      card.words = labelled(kind, who, W.never());
      text = card.words + openLine(kind, d.decisionId);
      buttons = openButton(d.decisionId);
    } else if (policy === "open") {
      card.words = labelled(kind, who, said);
      text = card.words + openLine(kind, d.decisionId);
      buttons = openButton(d.decisionId);
    } else {
      // D493: the default quotes the Go button as it reads there; with no buttons (WeChat), the option.
      const buttoned = !!live.get(kind)?.ch.caps.buttons;
      card.words = labelled(kind, who, said);
      // D601 (GQ4): the offer leads the card, in one line, when this kind was said go to twice.
      if (d.always?.often) card.words = `${W.often()}\n\n${card.words}`;
      // D1292: a chat app cuts a long button, so what the Go does is said whole over it.
      const does = buttoned && !onlyAgrees(d.goLabel) && !shortVerb(d.goLabel.trim()) ? `\n\n${W.does(d.goLabel.trim())}` : "";
      // D1301: what Always do this would cover, before the press.
      const scope = deps.always ? unsaidScope(deps.lang(), d.always?.conn) : undefined;
      text = `${card.words}${does}${scope ? `\n\n${scope}` : ""}\n\n_${defaultLine(d, deps.lang(), clock.now(), buttoned && d.goLabel ? W.go(d.goLabel) : undefined)}_`;
      // No buttons there (WeChat): say which words answer it; the hub reads them (GO_WORDS).
      if (!buttoned) text += `\n\n${W.reply(d.goLabel)}`;
      // D837: a teammate's ask also offers 以后 {name} 交来的都接 / Always take from {name}
      // (the tap keeps the rule and takes this one; core's always dep carries it out).
      const second = d.always && deps.always ? { label: W.always(d), data: tapData("always", d.decisionId) } : d.handFrom && deps.always ? { label: W.takeFrom(d.handFrom.name), data: tapData("always", d.decisionId) } : undefined;
      buttons = [{ label: W.go(d.goLabel), data: tapData("go", d.decisionId), style: "primary" }, ...(second ? [second] : []), { label: holdWords(d), data: tapData("hold", d.decisionId) }];
    }
    text += hintOf(kind);
    void say(kind, text, { buttons, seq, who, ...(r.chat ? { chat: r.chat } : {}), ...(r.thread ? { replyTo: r.thread } : {}) }).then((ids) => {
      card.ids = ids;
      // Settled while it was on its way: show the end state at once.
      if (!decisions.isPending(d.decisionId)) settleCard(d.decisionId);
    });
  };

  /** D1301: a run's question is held in its own words (先停下 / Stop here). */
  const holdWords = (d: Bodies["decision"] | undefined) => (d?.write?.more && d.holdLabel ? d.holdLabel : W.hold());
  const endLine = (r: Bodies["decision_resolved"], d: Bodies["decision"] | undefined) => {
    if (r.by === "ended") return W.settled(); // D481: closed by what happened
    if (r.by === "default") return W.byDefault();
    if (r.option === "go" && r.always && d) return W.alwaysSaid(W.always(d));
    if (r.option === "go") return W.said(W.go(d?.goLabel ?? ""));
    if (r.option === "hold") return W.said(holdWords(d));
    return W.said((r.text ?? "").slice(0, 120));
  };
  const resolvedOf = new Map<string, Bodies["decision_resolved"]>();
  const settleCard = (decisionId: string) => {
    const c = cards.get(decisionId);
    const r = resolvedOf.get(decisionId);
    if (!c || !r || !c.ids.length) return;
    const text = c.policy === "never" ? `${c.words}\n\n${W.settled()}` : `${c.words}\n\n${endLine(r, decisions.get(decisionId))}`;
    void edit(c.kind, c.chat, c.ids[c.ids.length - 1]!, text);
  };

  /** The message of theirs the partner's turn answers now: the newest, when they were all said in one place. */
  const askedIn = (e: LogEvent): number | undefined => {
    const seqs = e.origin === "partner" ? (deps.turn?.(whoseOf(e.stream) ?? DEFAULT_PARTNER) ?? []).filter((s) => users.has(s)) : [];
    const spots = new Set(seqs.map((s) => ((at) => `${users.get(s)!.via ?? "app"}|${at?.chat ?? ""}|${at?.thread ?? ""}`)(mentionOf.get(s))));
    return spots.size === 1 ? seqs.at(-1) : undefined;
  };
  const onDecision = (e: LogEvent) => {
    const d = e.body as Bodies["decision"];
    if (d.findId) return; // a find's step rides in its note (D165)
    if (d.handset?.said) return; // D1189: their own words lent it: nothing to answer
    let route: Route | undefined;
    const place = placeNow();
    // D1076: a task's question goes where the person asked for that task (D1033), and only there:
    // a task (or an Auto) the person didn't ask for in this chat asks in their own place, never
    // in a thread that happens to be the latest, which may be a channel shared with others.
    const asked = d.taskId ? taskTurn.get(d.taskId) : undefined;
    if (asked) route = reach(asked.kind) ? asked : undefined;
    else if (d.taskId) route = place ? { kind: place, mode: "own" } : undefined;
    // D1266: the partner's own question goes where the message its turn answers was said (an app's turn: not
    // mirrored; D1033: in that @-mention's thread). A turn nothing of theirs woke asks in their own place,
    // never in the thread that happens to be the latest.
    else route = routeOf(askedIn(e)) ?? (askedIn(e) === undefined && place ? { kind: place, mode: "own" } : undefined);
    if (!route || (route.mode === "own" && deps.notifyOff?.())) return;
    const r = route;
    // The partner's own words about a task's question (D129), when they come in time.
    const go = (said: string) => {
      const w = words.get(d.decisionId);
      if (w) clock.clearTimeout(w.timer), words.delete(d.decisionId);
      if (!askable(d.decisionId)) return;
      const run = () => sendCard(r.kind, d, said, e.seq, r, whoseOf(e.stream));
      if (r.mode === "own") own(run, d.decisionId);
      else run();
    };
    claims.add(`d:${d.decisionId}`);
    if (d.taskId && !d.call) words.set(d.decisionId, { timer: clock.setTimeout(() => go(d.question), WORDS_MS), send: go });
    else go(d.question);
  };

  // ---------- jobs: one status line, edited in place ----------

  const onAck = (b: Bodies["ack"], seq: number, who: string) => {
    const r = routeOf(b.replyTo);
    if (!r) return;
    const acc = linkedOf(r.kind);
    if (!acc) return;
    const at = r.chat ? { chat: r.chat, ...(r.thread ? { replyTo: r.thread } : {}) } : {};
    const run = () => deferSay(seq, r.kind, b.replyTo, who, whereOf(r), voiced(r.kind, who, b.text, !r.thread), { seq, who, ...at });
    if (r.mode === "own") own(run);
    else run();
    const job: Job = { kind: r.kind, who, chat: r.chat ?? acc.chat, ...(r.thread ? { thread: r.thread } : {}), title: b.text, replyTo: b.replyTo };
    jobs.set(b.jobId, job);
    // D1298: a shared thread hears the answer, never a line about the work: 👀 on their message says it is under way.
    if (r.thread) return;
    // An app that can't edit gets no status line: one more message there, never brought up to date.
    if (!live.get(r.kind)?.ch.caps.edit) return void jobs.set(b.jobId, job);
    job.timer = clock.setTimeout(() => {
      job.timer = undefined;
      if (job.done || jobs.get(b.jobId) !== job || !ready(job.kind) || inQuiet(clock.now(), deps.quiet())) return;
      void say(job.kind, W.still(job.title), { silent: true, who: job.who, chat: job.chat, ...(job.thread ? { replyTo: job.thread } : {}) }).then((ids) => {
        job.statusId = ids[0];
        if (job.done && job.statusId) void edit(job.kind, job.chat, job.statusId, job.finalLine!);
      });
    }, STATUS_AFTER_MS);
  };
  const dropUnstartedJobs = (replyTo?: number) => {
    for (const [id, job] of jobs) {
      if (job.started) continue;
      if (replyTo !== undefined && job.replyTo !== replyTo) continue;
      if (job.timer) clock.clearTimeout(job.timer);
      jobs.delete(id);
    }
  };
  /** What they said, short enough for a line about it. */
  const theirWords = (seq: number): string | undefined => {
    const e = log.read({ fromSeq: seq, limit: 1 })[0];
    const text = e?.seq === seq && e.kind === "user_msg" ? String((e.body as Bodies["user_msg"]).text ?? "").replace(/\s+/g, " ").trim() : "";
    return text ? cutAtWord(text, 40) : undefined;
  };
  const onJob = (b: Bodies["job_status"]) => {
    const job = jobs.get(b.jobId);
    if (!job) return;
    // D1298: a task that was there before these words has its own work, its own name and its own questions.
    const guest = !!b.taskId && job.replyTo !== undefined && wasThereBefore(log, b.taskId, job.replyTo);
    if (b.taskId && guest && b.state === "running" && !taskTurn.has(b.taskId)) guests.set(b.taskId, job.replyTo!);
    if (b.taskId && !taskTurn.has(b.taskId) && (!guest || b.state === "running")) {
      taskTurn.set(b.taskId, { kind: job.kind, mode: "turn", chat: job.chat, ...(job.thread ? { thread: job.thread } : {}) });
      if (taskTurn.size > 500) taskTurn.delete(taskTurn.keys().next().value!);
    }
    if (guest) job.title = theirWords(job.replyTo!) ?? job.title;
    else if (b.text) job.title = b.text;
    if (b.state === "running") {
      job.started = true;
      if (job.statusId) void edit(job.kind, job.chat, job.statusId, W.still(job.title));
      return;
    }
    if (job.replyTo !== undefined) guestsGone(job.replyTo);
    job.done = true;
    job.finalLine = b.state === "done" ? W.done(job.title) : W.failed(job.title);
    if (job.timer) clock.clearTimeout(job.timer);
    if (job.statusId) void edit(job.kind, job.chat, job.statusId, job.finalLine);
    jobs.delete(b.jobId);
  };

  // ---------- the Log, followed ----------

  const off = log.subscribe((e) => {
    if (paused) return;
    try {
      switch (e.kind) {
        case "user_msg": {
          if (e.origin !== "user") return;
          const b = e.body as Bodies["user_msg"];
          // D516: words one partner passed on (D486) during a chat app's turn: the partner they went
          // to answers in that chat app too, and the person is talking with it there now.
          if (b.passed) {
            // D649, D1266: it carries the chat app and the message it was asked in; with none, it came from no chat.
            const via = b.passed.via && (CHANNEL_KINDS as readonly string[]).includes(b.passed.via) ? b.passed.via : undefined;
            const turnSeq = b.passed.seq;
            const at = turnSeq !== undefined ? mentionOf.get(turnSeq) : undefined;
            if (via) {
              users.set(e.seq, { seq: e.seq, via, at: clock.now() });
              // D571: passed during a turn in a channel thread: it answers in that thread, which is with it now.
              const id = whoseOf(e.stream);
              if (at) mentionOf.set(e.seq, at), keepThread(via, at.chat, at.thread, id, { caught: true });
              else setThread(via, id);
              // The heard mark on the person's message waits for the answer of the partner it went to.
              const h = turnSeq !== undefined ? heardOn.get(turnSeq) : undefined;
              if (h) heardOn.set(e.seq, h);
            }
            return;
          }
          const via = hubVia(b.via);
          users.set(e.seq, { seq: e.seq, ...(via ? { via } : {}), at: clock.now() });
          if (users.size > 500) users.delete(users.keys().next().value!);
          store.setLastRoute(via ?? "app");
          if (via) startTyping(via);
          return;
        }
        case "ack":
          return onAck(e.body as Bodies["ack"], e.seq, whoseOf(e.stream));
        case "job_status":
          return onJob(e.body as Bodies["job_status"]);
        case "ai_msg": {
          const b = e.body as Bodies["ai_msg"];
          if (b.decisionId) return void words.get(b.decisionId)?.send(b.text);
          if (!b.text.trim() && !b.media?.length) return;
          dropUnstartedJobs(b.replyTo);
          if (b.replyTo !== undefined) guestsGone(b.replyTo);
          // D1298: the first answer to words said in a thread lands there however late: it was promised there, and
          // whoever reads the thread waits for it.
          const u = b.replyTo !== undefined && b.text.trim() && !answeredThere.has(b.replyTo) ? userAt(b.replyTo) : undefined;
          const first = u?.via && reach(u.via) ? mentionOf.get(u.seq) : undefined;
          if (first) answeredThere.add(b.replyTo!), keepFew(answeredThere);
          const r: Route | undefined = first ? { kind: u!.via!, mode: "turn", chat: first.chat, thread: first.thread } : routeOf(b.replyTo);
          if (!r) return;
          // A late answer quotes the message it answers, so it never reads as about the last one.
          const quoted = r.mode === "own" && b.replyTo !== undefined ? svcOf.get(b.replyTo) : undefined;
          const run = () => {
            let textSent: Promise<void> | undefined;
            if (b.text.trim()) {
              const to = whereOf(r);
              const who = whoseOf(e.stream);
              const options = { seq: e.seq, who, ...(r.chat ? { chat: r.chat, ...(r.thread ? { replyTo: r.thread } : {}) } : quoted && quoted.kind === r.kind ? { replyTo: quoted.id } : {}) };
              textSent = deferSay(e.seq, r.kind, b.replyTo, who, to, voiced(r.kind, who, b.text, !r.thread), options);
              if (r.mode === "turn" && b.replyTo !== undefined) void textSent.then(() => clearHeard(b.replyTo!));
            }
            sendMedia(r.kind, b.media, e.seq, textSent);
          };
          if (r.mode === "own") own(run);
          else run();
          return;
        }
        // D709: the partner saved something or recalled one; one quiet line, once, never ringing
        // a second time. A save still waiting for Mem is not saved yet: no line.
        case "memory_noted": {
          const b = e.body as Bodies["memory_noted"];
          if (b.waiting || b.replyTo === undefined) return;
          const last = lastReply.get(`${whoseOf(e.stream)}:${b.replyTo}`);
          if (!last || !claimLine(last.seq)) return;
          // A surface that folds into the reply (WeChat, DingTalk, WeCom) can only take a line
          // known before the reply started; a save lands at the turn's end, after it, so skip.
          const kind = replyKind.get(last.seq);
          if (kind && folds(last.seq, kind)) return;
          void last.done.then((rec) => afterReply(rec, notedLine(deps.lang(), b.title)));
          return;
        }
        case "memory_recalled": {
          const b = e.body as Bodies["memory_recalled"];
          const seq = b.aboutSeq;
          if (!claimLine(seq)) return;
          const text = recallLineWords(b, deps.lang(), clock.now());
          const kind = replyKind.get(seq);
          if (kind && folds(seq, kind)) {
            // The reply has not started yet (its send is deferred one microtask): fold it in.
            pendingLine.set(seq, decorateLine(kind, text));
            return;
          }
          const rec = sentTo.get(seq);
          if (rec) return void afterReply(rec, text);
          const done = replySends.get(seq);
          if (done) return void done.then((r) => afterReply(r, text));
          memWait.set(seq, (r) => afterReply(r, text)); // the reply's send hasn't started yet
          return;
        }
        case "finds": {
          const b = e.body as Bodies["finds"];
          if (b.quiet || b.revises || !b.finds.length) return;
          const place = placeNow();
          if (!place) return;
          // Each find is a sentence of its own, a paragraph as a person writes it, not a bulleted list (D291).
          const text = [b.opening, ...b.finds.map((f) => f.text), ...(b.leftOut ? [b.leftOut] : [])].filter(Boolean).join("\n\n");
          if (own(() => void say(place, voiced(place, whoseOf(e.stream), text) + openLine(place), { seq: e.seq, buttons: openButton(), who: whoseOf(e.stream) }))) claims.add(`n:${b.noteId}`);
          return;
        }
        case "decision":
          if (!(e.body as Bodies["decision"]).taskId) ((seq) => seq !== undefined && dropUnstartedJobs(seq))(askedIn(e));
          return onDecision(e);
        case "decision_resolved": {
          const r = e.body as Bodies["decision_resolved"];
          resolvedOf.set(r.decisionId, r);
          if (resolvedOf.size > 500) resolvedOf.delete(resolvedOf.keys().next().value!);
          const w = words.get(r.decisionId);
          if (w) clock.clearTimeout(w.timer), words.delete(r.decisionId);
          // Answered in an app: that is where the person is now.
          if (e.origin === "user" && r.by === "user" && !fromChat) store.setLastRoute("app");
          settleCard(r.decisionId);
          return;
        }
      }
    } catch (err) {
      console.warn("[channels] following the Log:", (err as Error).message);
    }
  });

  // ---------- inbound ----------

  const remember = (clientId: string) => {
    seenIds.add(clientId);
    if (seenIds.size > 5000) seenIds.delete(seenIds.values().next().value!);
  };
  for (const e of log.read({ stream: "channel", kinds: ["user_msg"], limit: 500 })) {
    const body = e.body as Bodies["user_msg"];
    const id = body.clientId;
    if (id && /^(telegram|slack|feishu|dingtalk|wecom|wechat):/.test(id)) remember(id);
    const chat = store.get("wechat")?.linked?.chat;
    if (chat && body.via === "wechat" && id?.startsWith(`wechat:${chat}:`)) {
      const serviceId = id.slice(`wechat:${chat}:`.length);
      if (!seqOf.has(`wechat:${chat}:${serviceId}`)) mapMessageRef("wechat", chat, serviceId, e.seq, accountKey("wechat"));
    }
  }

  /** D531: why the person's words were taken or dropped, at info level (never the words or who). */
  const note = (kind: ChannelKind, what: string) => console.info(`[channels] ${kind}: ${what}`);
  const stranger = (kind: ChannelKind) => {
    const at = store.get(kind)?.strangerAt;
    if (at && clock.now() - Date.parse(at) < DAY_MS) return;
    store.patch(kind, { strangerAt: new Date(clock.now()).toISOString() });
    changed();
  };

  const inbound = async (kind: ChannelKind, m: InMessage) => {
    const rec = store.get(kind);
    if (!rec) return;
    const account = accountKey(kind);
    // Groups and channels are never the person's window: silence. D531: an @-mention of the bot
    // in a Slack channel it was added to is, for the linked person only. D571: so is a reply in a
    // thread a partner answers in, without an @ (a teammate's there: silence, no stranger line).
    const thread = !m.direct && !m.mention && m.replyTo ? threadOf(kind, m.chat, m.replyTo) : undefined;
    // D1298: a reply that opens by naming someone else is for them; the thread notes it missed it (D580).
    if (thread && m.toOthers) return missedIn(kind, m.chat, thread.ts, m.id), note(kind, "ignored: a thread reply to someone else");
    if (!m.direct && !m.mention && !thread) return note(kind, m.replyTo && !m.direct ? "ignored: a thread it doesn't answer in" : "ignored: not a direct message");
    const acc = rec.linked;
    // D580: dropped unread; the thread notes it missed something, so the person's next words there bring it.
    if (thread && (!acc || m.from.id !== acc.id)) return missedIn(kind, m.chat, thread.ts, m.id), note(kind, "ignored: a thread reply, not from the linked person");
    if (m.mention && (!acc || m.from.id !== acc.id)) {
      // D837: a teammate's @-mention is judged by the partner. A chat-app account is not a Space
      // member, so their ask to hand work to an Auto can only become one line to the person (the
      // card) — never a Go, and nothing is said back to the teammate. Other asks get nothing.
      if (!acc) return note(kind, "ignored: a mention before an account is linked");
      const t = m.replyTo ?? m.id; // Slack's own thread for the answer (D531: the thread it was in, else the mention)
      const text = m.text.trim();
      if (!text && !(m.files ?? []).length) return note(kind, "ignored: a mention from a teammate with no words");
      const body: Bodies["chat_other"] = { kind, chat: m.chat, thread: t, who: m.from.name || m.from.id, whoId: m.from.id, text, messageId: m.id };
      const toPartner = () => {
        const known = threadOf(kind, m.chat, t);
        // The partner is reading these words now, so the person's next words there need not bring them again (D580).
        if (known) keepThread(kind, m.chat, t, known.with, { caught: true });
        log.append({ stream: "channel", origin: "peer", kind: "chat_other", body });
        note(kind, "taken: a mention from a teammate, for the partner to judge");
      };
      if (!deps.teammate) return toPartner();
      // D969: read once before it costs a partner turn (mention-read.ts), off the
      // inbound path so the person's own words never wait behind it. Anything but a confident
      // "nothing for an Auto" or one Auto's name is the partner's turn, as before.
      const files = (m.files ?? []).map((f) => f.name).filter((n): n is string => !!n);
      void deps
        .teammate({ ...body, app: APP_LABEL[kind] ?? kind, partner: deps.personaName(), ...(files.length ? { files } : {}) })
        .catch(() => "partner" as const)
        .then((r) => {
          if (r === "partner") return toPartner();
          // Not read by the partner: a thread it answers in notes it missed something (D580).
          missedIn(kind, m.chat, t, m.id);
          note(kind, r === "handed" ? "taken: a mention from a teammate, handed to an Auto's ask (read)" : "ignored: a mention from a teammate with nothing for an Auto");
        });
      return;
    }
    if (!acc) {
      // Not linked yet: only a live code links, and a wrong one gets silence.
      if (m.forwarded || !store.redeem(kind, m.text, m.from.id)) return note(kind, "ignored: not linked yet, and no live code");
      // Feishu and WeCom carry no name in the message event (and no contact scope is asked for):
      // the card says 和你的飞书连着 / Linked to your WeCom instead of inventing one. DingTalk
      // gives the sender's name (senderNick), so its line is 和 {name} 连着 / Linked to {name}.
      store.patch(kind, { linked: { id: m.from.id, chat: m.chat, name: m.from.name || (kind === "feishu" || kind === "wecom" ? "" : m.from.id), at: new Date(clock.now()).toISOString() } });
      store.setLastRoute(kind);
      changed();
      note(kind, "linked");
      void say(kind, W.linked());
      return;
    }
    if (m.from.id !== acc.id) return note(kind, "ignored: not the linked person"), stranger(kind);
    const channel = !!m.mention || !!thread;
    if (!channel && m.chat !== acc.chat) store.patch(kind, { linked: { ...acc, chat: m.chat } });
    // D301: the person's words open the window again.
    if (live.get(kind)?.ch.caps.replyWindowMs) {
      store.patch(kind, { heardAt: new Date(clock.now()).toISOString(), sentSince: 0 });
      changed();
    }
    const clientId = `${kind}:${m.chat}:${m.id}`;
    if (seenIds.has(clientId)) return;
    remember(clientId);
    const text = m.text.trim();
    if (kind === "telegram" && /^\/start\b/.test(text)) return; // Telegram's own start, not words
    // A typed 好 / 先等等 answers the one open card with buttons, as its button would. With two or
    // more open it answers none: the words go to the partner, who asks which (D912).
    // D1033: in a thread, the card that thread holds (a reply there is not a quote of something else).
    const inThread = (c: Card) => (m.replyTo ? c.chat === m.chat && c.thread === m.replyTo : !c.thread);
    if (!m.forwarded && !m.files?.length && !m.externalQuote && (!m.replyTo || [...cards.values()].some(inThread))) {
      const goWord = GO_WORDS.test(text) ? "go" : HOLD_WORDS.test(text) ? "hold" : undefined;
      if (goWord) {
        const open = [...cards].filter(([id, c]) => c.kind === kind && inThread(c) && c.policy === "buttons" && clock.now() - c.at < GO_WORD_MS && askable(id));
        if (open.length === 1) return decideFromChat(kind, open[0]![0], goWord);
      }
    }
    const download = async (files: typeof m.files) => {
      const out = [];
      for (const f of files ?? []) {
        const max = live.get(kind)?.ch.caps.maxDownload ?? 20 * 1024 * 1024;
        if (!deps.media || (f.bytes !== undefined && f.bytes > max)) continue;
        try {
          out.push(deps.media.put(await f.fetch(), { ...(f.name ? { name: f.name } : {}), sent: true }));
        } catch (err) {
          console.warn(`[channels] ${kind}: a file wasn't kept: ${(err as Error).message}`);
        }
      }
      return out;
    };
    const media = await download(m.files);
    // D571: in a channel thread the words carry on the thread, not a reply to its first message.
    const replySeq = m.replyTo && !channel ? replySeqOf(kind, m.chat, m.replyTo) : undefined;
    const externalQuote = m.externalQuote && replySeq === undefined
      ? { ...(m.externalQuote.title ? { title: m.externalQuote.title } : {}), ...(m.externalQuote.text ? { text: m.externalQuote.text } : {}), media: await download(m.externalQuote.files) }
      : undefined;
    if (accountKey(kind) !== account) return void seenIds.delete(clientId);
    if (!text && !media.length && !externalQuote) return;
    const threadTs = channel ? (m.replyTo ?? m.id) : undefined;
    const known = threadTs ? (thread ?? threadOf(kind, m.chat, threadTs)) : undefined;
    const reply: ReplyWant | undefined = replySeq !== undefined ? { seq: replySeq } : undefined;
    // D516: which partner the words are for: the one whose message they reply to, else the one
    // named at their start, else the one the person is talking with here, else the default.
    let to = DEFAULT_PARTNER;
    let routed: Bodies["user_msg"]["routed"];
    if (many() && threadTs) {
      // D571: a channel thread is its own: a name at the start, else the partner it is with, else the default.
      to = (m.forwarded ? undefined : addressed(text)) ?? (known && partnerList().some((p) => p.id === known.with) ? known.with : DEFAULT_PARTNER);
    } else if (many()) {
      const replied = replySeq !== undefined ? log.read({ fromSeq: replySeq, limit: 1 })[0] : undefined;
      const cur = withOf.get(kind);
      const ruled = (replied?.seq === replySeq && replied ? whoseOf(replied.stream) : undefined) ?? (m.forwarded ? undefined : addressed(text));
      to = ruled ?? (cur && still(cur.id) ? cur.id : DEFAULT_PARTNER);
      // D1022: no reply and no name: when the DM has been quiet long enough for this to start a new
      // conversation, whom it is for is read (the partner it was with is the fallback). Within a
      // conversation the partner stays, and one given words meant for another passes them.
      // Words that arrive while it is read go where the read puts the first (one conversation).
      const quietMs = cur ? clock.now() - cur.at : undefined;
      const reading = routing.get(kind);
      if (!ruled && reading) {
        const r = await reading;
        if (accountKey(kind) !== account) return void seenIds.delete(clientId);
        if (still(r.to)) to = r.to;
      } else if (!ruled && deps.route && text && (quietMs === undefined || quietMs >= ROUTE_QUIET_MS)) {
        const was = to;
        const read = deps.route({ kind, text, current: was, ...(quietMs !== undefined ? { quietMs } : {}) }).catch(() => ({ to: was }) as RouteTo);
        routing.set(kind, read);
        const r = await read.finally(() => routing.get(kind) === read && routing.delete(kind));
        if (accountKey(kind) !== account) return void seenIds.delete(clientId);
        if (still(r.to) && (r.to !== was || r.auto)) {
          to = r.to;
          routed = { ...(r.to !== was ? { from: was } : {}), ...(r.auto ? { keep: r.auto } : {}) };
          note(kind, `read as for ${r.to}${r.auto ? ` (the Auto ${r.auto.id})` : ""}${r.to !== was ? `, not ${was}` : ""}`);
        }
      }
      // The person's words keep the thread where it is, or move it by name or by a reply (D649):
      // written down, so a restart doesn't hand them back to the default.
      setThread(kind, to);
    }
    // D649: the one line that lists the partners waits for their first words here.
    heardIn.add(kind);
    // D580: first in a thread someone else started (an @ in a reply), or back in one it missed words
    // in: the thread so far comes along, as outside data with who said each part.
    const before = threadTs && m.replyTo && !m.forwarded ? await readThread(kind, m.chat, threadTs, m.id.replace(/#\d+$/, ""), acc.id, known) : undefined;
    if (before) note(kind, before.unread ? `the thread couldn't be read (${before.unread})` : `read the thread: ${before.said?.length ?? 0} message(s)${before.since ? " it missed" : ""}`);
    if (accountKey(kind) !== account) return void seenIds.delete(clientId);
    fromChat++;
    try {
      const e = logUserMessage(log, decisions, { text, clientId, media, ...(externalQuote ? { externalQuote } : {}), ...(reply ? { reply } : {}), via: kind, ...(m.forwarded ? { forwarded: m.forwarded } : {}), ...(before ? { thread: before } : {}), ...(routed ? { routed } : {}), ...(to !== DEFAULT_PARTNER ? { stream: channelOf(to) } : {}) });
      mapMessageRef(kind, m.chat, m.id, e.seq, account);
      // D531: its answer goes in a thread under the mention (or in the thread it was made in).
      // D571: and the thread is one it answers in from now on: the person's replies there need no @.
      if (threadTs) mentionOf.set(e.seq, { chat: m.chat, thread: threadTs }), keepThread(kind, m.chat, threadTs, to, { caught: !m.forwarded });
      const said = m.id.replace(/#\d+$/, "");
      tookAt.set(e.seq, { kind, chat: m.chat, id: said, ...(threadTs ? { thread: threadTs } : {}) });
      if (tookAt.size > 500) tookAt.delete(tookAt.keys().next().value!);
      markHeard(kind, e.seq, m.chat, said);
      note(kind, m.mention ? "taken: a mention from the linked person" : thread ? "taken: a thread reply from the linked person" : "taken: a message from the linked person");
    } finally {
      fromChat--;
    }
  };

  const decideFromChat = (kind: ChannelKind, decisionId: string, option: "go" | "hold") => {
    fromChat++;
    try {
      decisions.decide(decisionId, option);
      store.setLastRoute(kind);
    } finally {
      fromChat--;
    }
  };

  const tap = async (kind: ChannelKind, t: InTap) => {
    const acc = store.get(kind)?.linked;
    const ch = live.get(kind)?.ch;
    if (!acc || t.from.id !== acc.id || !ch) return; // a tap from anyone else: nothing
    const m = /^([gha]):(.+)$/.exec(t.data);
    if (!m) return void ch.answerTap(t).catch(() => {});
    const id = m[2]!;
    const d = decisions.get(id);
    if (!d || (cards.get(id)?.policy ?? cardPolicy(d)) !== "buttons") return void ch.answerTap(t).catch(() => {});
    if (!decisions.isPending(id)) {
      await ch.answerTap(t, W.already()).catch(() => {});
      settleCard(id);
      return;
    }
    try {
      if (m[1] === "a") {
        // D601: Always do this, from the chat app: the same tap as on the card in Ducter.
        fromChat++;
        try {
          const r = deps.always?.(id) ?? { ok: false, error: "Open it in Ducter" };
          if (!r.ok) throw new Error(r.error ?? "Open it in Ducter");
          store.setLastRoute(kind);
        } finally {
          fromChat--;
        }
      } else decideFromChat(kind, id, m[1] === "g" ? "go" : "hold");
      await ch.answerTap(t).catch(() => {});
    } catch (err) {
      await ch.answerTap(t, (err as Error).message.slice(0, 180)).catch(() => {});
    }
  };

  // ---------- connecting ----------

  const make = (kind: ChannelKind, rec: ChannelRec): Channel =>
    deps.make
      ? deps.make(kind, rec, store)
      : kind === "telegram"
        ? createTelegram({ token: rec.token, offset: () => store.get("telegram")?.offset, setOffset: (n) => store.patch("telegram", { offset: n }) })
        : kind === "feishu"
          ? createFeishu({ appId: rec.appId ?? "", appSecret: rec.token, domain: rec.domain ?? "feishu", ...(deps.feishu ?? {}) })
          : kind === "dingtalk"
            ? createDingtalk({ clientId: rec.appId ?? "", clientSecret: rec.token, robotCode: rec.robotCode, onRobotCode: (code) => store.patch("dingtalk", { robotCode: code }), ...(deps.dingtalk ?? {}) })
            : kind === "wecom"
              ? createWecom({ botId: rec.appId ?? "", secret: rec.token, ...(deps.wecom ?? {}) })
              : kind === "wechat"
                ? createWechat({ token: rec.token, ...(rec.base ? { base: rec.base } : {}), botId: rec.bot?.id ?? "", chatId: rec.linked?.chat ?? "", state: () => wechatState(store), save: (p) => store.patch("wechat", p) })
                : createSlack({ botToken: rec.token, appToken: rec.appToken ?? "" });

  const bring = async (kind: ChannelKind, rec: ChannelRec): Promise<BotInfo> => {
    live.get(kind)?.ch.stop();
    const ch = make(kind, rec);
    const l: Live = { ch, up: false };
    live.set(kind, l);
    changed();
    try {
      const bot = await ch.start({
        message: async (m) => {
          if (live.get(kind) === l) await inbound(kind, m);
        },
        tap: async (t) => {
          if (live.get(kind) === l) await tap(kind, t);
        },
        trouble: (t) => live.get(kind) === l && setTrouble(kind, t),
        changed: () => live.get(kind) === l && changed(),
        // D856: a bound channel's messages and reactions go to the Auto, before the partner's rules.
        ...(BINDABLE.has(kind) ? { bound: (e: BoundEvent) => (binding && !paused ? binding.incoming(kind === "slack" ? e : { ...e, service: kind }) : Promise.resolve(false)) } : {}),
        ...(BINDABLE.has(kind)
          ? {
              connected: () => {
                if (binding?.catchUp && ch.missed && !paused) void (kind === "slack" ? binding.catchUp(ch.missed) : binding.catchUp(ch.missed, kind)).catch((err) => console.warn(`[channels] ${kind}: reading back a bound channel: ${(err as Error).message}`));
              },
            }
          : {}),
      });
      l.bot = bot;
      l.up = true;
      changed();
      return bot;
    } catch (err) {
      if (live.get(kind) === l) {
        l.trouble = err instanceof ChannelError && (err.trouble === "token" || err.trouble === "conflict" || err.trouble === "blocked" || err.trouble === "setup") ? err.trouble : "network";
        changed();
      }
      throw err;
    }
  };

  function forget(kind: ChannelKind) {
    if (kind === "wechat") scan?.stop.abort(), (scan = undefined), (scanFail = undefined);
    live.get(kind)?.ch.stop();
    live.delete(kind);
    bumpAccount(kind);
    clearMessageRefs(kind);
    store.set(kind, undefined);
    withOf.delete(kind), heardIn.delete(kind);
    if (store.lastRoute() === kind) store.setLastRoute("app");
    changed();
  }

  return {
    linkOf(seq) {
      const t = tookAt.get(seq);
      return t ? live.get(t.kind)?.ch.linkOf?.(t.chat, t.id, t.thread) : undefined;
    },
    view,
    frame: () => ({ t: "channels", channels: view(), slackManifest: slackManifest(deps.personaName()) }),
    async connect(kind, t) {
      // D687, one branch for the "two pastes" apps (Feishu D622, DingTalk, WeCom): what
      // differs is the validator, Feishu's console choice, and which fields survive a same-bot
      // reconnect (DingTalk also keeps its learnt robotCode).
      if (kind === "feishu" || kind === "dingtalk" || kind === "wecom") {
        const appId = t.appId?.trim() ?? "";
        const appSecret = t.appSecret?.trim() ?? "";
        const domain: FeishuDomain = t.domain === "lark" ? "lark" : "feishu";
        const valid =
          kind === "feishu"
            ? /^cli_[A-Za-z0-9]{6,}$/.test(appId) && appSecret.length >= 6
            : kind === "dingtalk"
              ? /^[A-Za-z0-9_-]{6,64}$/.test(appId) && appSecret.length >= 16
              : appId.length >= 6 && appSecret.length >= 6;
        if (!valid) return { ok: false, reason: "token" };
        const before = store.get(kind);
        const rec: ChannelRec = kind === "feishu" ? { token: appSecret, appId, domain } : { token: appSecret, appId };
        try {
          const bot = await bring(kind, rec);
          // The same app (or bot) again keeps its linked account and its place in the thread;
          // Feishu's console choice is part of the app, DingTalk's robotCode follows its bot.
          const same = before?.appId === appId && before?.bot?.id === bot.id && (kind !== "feishu" || before?.domain === domain);
          store.set(kind, {
            ...rec,
            bot: { id: bot.id, name: bot.name, ...(bot.appId ? { appId: bot.appId } : {}) },
            ...(same && before?.linked ? { linked: before.linked } : {}),
            ...(same && before?.strangerAt ? { strangerAt: before.strangerAt } : {}),
            ...(same && before?.hinted ? { hinted: before.hinted } : {}),
            ...(same && before?.with ? { with: before.with } : {}),
            ...(same && kind === "dingtalk" && before?.robotCode ? { robotCode: before.robotCode } : {}),
          });
          if (!same) withOf.delete(kind), heardIn.delete(kind);
          changed();
          return { ok: true };
        } catch (err) {
          live.get(kind)?.ch.stop();
          live.delete(kind);
          if (before) void bring(kind, before).catch(() => {});
          changed();
          return { ok: false, reason: err instanceof ChannelError && err.trouble === "token" ? "token" : err instanceof ChannelError && err.trouble === "setup" ? "setup" : "network" };
        }
      }
      if (kind === "wechat") {
        // WeChat's number for this scan (need_verifycode): the next poll carries it.
        if (t.verifyCode && scan?.step === "verify") {
          scan.verify = t.verifyCode.replace(/\s/g, "").slice(0, 12);
          return { ok: true };
        }
        endScan();
        try {
          const s = await freshQr(new AbortController(), 0);
          scan = s;
          scanFail = undefined;
          changed();
          void watchScan(s).catch((err) => (console.warn(`[channels] wechat scan: ${(err as Error).message}`), scan === s && endScan("expired")));
          return { ok: true };
        } catch (err) {
          changed();
          return { ok: false, reason: err instanceof ChannelError && err.trouble === "token" ? "token" : err instanceof ChannelError && err.trouble === "setup" ? "setup" : "network" };
        }
      }
      const token = (kind === "telegram" ? t.token : t.botToken)?.trim() ?? "";
      const appToken = t.appToken?.trim();
      if (kind === "telegram" ? !isTelegramToken(token) : !isSlackBotToken(token) || !isSlackAppToken(appToken ?? "")) return { ok: false, reason: "token" };
      const before = store.get(kind);
      const rec: ChannelRec = { token, ...(appToken ? { appToken } : {}) };
      try {
        const bot = await bring(kind, rec);
        // The same bot again keeps its linked account and its place in the updates.
        const same = before?.bot?.id === bot.id;
        store.set(kind, { ...rec, bot: { id: bot.id, name: bot.name, ...(bot.handle ? { handle: bot.handle } : {}), ...(bot.team ? { team: bot.team } : {}), ...(bot.teamId ? { teamId: bot.teamId } : {}), ...(bot.appId ? { appId: bot.appId } : {}) }, ...(same && before?.linked ? { linked: before.linked } : {}), ...(same && before?.offset ? { offset: before.offset } : {}), ...(same && before?.strangerAt ? { strangerAt: before.strangerAt } : {}), ...(same && before?.hinted ? { hinted: before.hinted } : {}), ...(same && before?.with ? { with: before.with } : {}) });
        if (!same) withOf.delete(kind), heardIn.delete(kind);
        changed();
        return { ok: true };
      } catch (err) {
        live.get(kind)?.ch.stop();
        live.delete(kind);
        // What was there before stays as it was.
        if (before) void bring(kind, before).catch(() => {});
        changed();
        return { ok: false, reason: err instanceof ChannelError && err.trouble === "token" ? "token" : err instanceof ChannelError && err.trouble === "setup" ? "setup" : "network" };
      }
    },
    code(kind) {
      const rec = store.get(kind);
      if (!rec || !live.get(kind)?.up) return { ok: false, reason: "not_connected" };
      if (rec.linked || kind === "wechat") return { ok: false, reason: "busy" }; // WeChat: the scan linked it
      const c = store.newCode(kind);
      // D531: Slack's link opens the app's messages, where the code goes (the bot as it is now, else as stored).
      const appId = live.get(kind)?.bot?.appId ?? rec.bot?.appId;
      const teamId = live.get(kind)?.bot?.teamId ?? rec.bot?.teamId;
      const link =
        kind === "telegram" && rec.bot?.handle
          ? `https://t.me/${rec.bot.handle}?start=${c.raw}`
          : kind === "slack" && appId
            ? slackAppLink(appId, teamId)
            : kind === "feishu" && rec.appId
              ? feishuAppLink(rec.appId, rec.domain ?? "feishu")
              : undefined;
      return { ok: true, code: c.code, expiresAt: c.expiresAt, ...(link ? { link } : {}) };
    },
    unlink(kind) {
      if (!store.get(kind)?.linked) return false;
      // WeChat's ClawBot is bound to the one who scanned: unlinking it is disconnecting it.
      if (kind === "wechat") return forget(kind), true;
      // A fresh account gets the default and the one line again, not the old person's thread.
      store.patch(kind, { linked: undefined, strangerAt: undefined, hinted: undefined, with: undefined });
      withOf.delete(kind), heardIn.delete(kind);
      if (store.lastRoute() === kind) store.setLastRoute("app");
      changed();
      return true;
    },
    forget,
    claimed: (key) => claims.has(key),
    lastRoute: () => store.lastRoute(),
    turnEnded() {
      for (const k of [...typing.keys()]) stopTyping(k);
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async start() {
      for (const kind of CHANNEL_KINDS) {
        const rec = store.get(kind);
        if (rec) await bring(kind, rec).catch((err) => console.warn(`[channels] ${kind} didn't start: ${(err as Error).message}`));
      }
    },
    pause() {
      paused = true;
      scan?.stop.abort();
      scan = undefined;
      for (const l of live.values()) l.ch.stop();
      live.clear();
      for (const w of words.values()) clock.clearTimeout(w.timer);
      words.clear();
      for (const j of jobs.values()) if (j.timer) clock.clearTimeout(j.timer);
      for (const k of [...typing.keys()]) stopTyping(k);
      if (releaseTimer) clock.clearTimeout(releaseTimer);
    },
    async resume() {
      paused = false;
      await this.start();
    },
    stop() {
      off();
      scan?.stop.abort();
      scan = undefined;
      outbox.stop();
      for (const l of live.values()) l.ch.stop();
      live.clear();
      for (const w of words.values()) clock.clearTimeout(w.timer);
      for (const j of jobs.values()) if (j.timer) clock.clearTimeout(j.timer);
      for (const k of [...typing.keys()]) stopTyping(k);
      if (releaseTimer) clock.clearTimeout(releaseTimer);
    },
    /** D837: a line from Ducter's code into a chat where a teammate wrote (the taken line). It is
     *  never a card, never a reply to the person, and answers nothing. */
    post(kind, chat, text, replyTo) {
      if (!live.get(kind)?.up) return;
      void say(kind, text, { chat, ...(replyTo ? { replyTo } : {}) });
    },
    setBinding(d) {
      binding = d;
      changed();
    },
    async postAs(kind, chat, text, thread, as, mentions) {
      const l = live.get(kind);
      if (!l?.up) return undefined;
      text = redact(text);
      // An app that shows only its own name on every message (Feishu): the Auto's name goes first, as {name}：.
      if (!l.ch.caps.as) text = fill(w().as, { name: as.name.slice(0, 80), text });
      const max = l.ch.caps.maxText - 64;
      let first: string | undefined;
      // One line per chat (Slack's Retry-After is the outbox's); the Auto's name on each part.
      for (const [s0, e0] of cutPoints(text, max)) {
        try {
          const id = await outbox.run(`${kind}:${chat}`, () => l.ch.send(chat, { text: text.slice(s0, e0), replyTo: thread, ...(l.ch.caps.as ? { as: { name: as.name.slice(0, 80), icon: as.icon ?? "" } } : {}), ...(mentions?.length ? { mentions } : {}) }));
          first ??= id;
        } catch (err) {
          troubled(kind, err);
          console.warn(`[channels] ${kind}: an Auto's reply wasn't sent: ${(err as Error).message}`);
          return first;
        }
      }
      return first;
    },
    canEdit: (kind) => !!live.get(kind)?.ch.caps.edit,
    async editAs(kind, chat, id, text, as) {
      const l = live.get(kind);
      if (!l?.up || !l.ch.caps.edit) return false;
      text = redact(text);
      // As postAs: an app that shows only its own name on every message gets the Auto's name first.
      if (!l.ch.caps.as) text = fill(w().as, { name: as.name.slice(0, 80), text });
      try {
        await outbox.run(`${kind}:${chat}`, () => l.ch.edit(chat, id, { text: text.slice(0, l.ch.caps.maxText - 64) }), { send: false });
        return true;
      } catch (err) {
        troubled(kind, err);
        console.warn(`[channels] ${kind}: an Auto's post wasn't edited: ${(err as Error).message}`);
        return false;
      }
    },
    async chatName(kind, chat) {
      const l = live.get(kind);
      return l?.up && l.ch.chatName ? l.ch.chatName(chat) : undefined;
    },
    unbind(kind, id) {
      if (!BINDABLE.has(kind) || !binding) return false;
      if (!binding.lines().some((b) => b.id === id && (b.service ?? "slack") === kind)) return false;
      const ok = binding.unbind(id);
      if (ok) changed();
      return ok;
    },
    async chats(kind) {
      const l = live.get(kind);
      if (!l?.up || !l.ch.chats) return { ok: false, reason: "not_connected" };
      let list: ChatPick[];
      try {
        list = await l.ch.chats();
      } catch (err) {
        // An app without channels:read can't list them: the same "needs an update" as a binding's.
        if (err instanceof ChannelError && /missing_scope/.test(err.message)) return { ok: true, list: [], app: l.bot?.name ?? "", update: true };
        console.warn(`[channels] ${kind}: the channels couldn't be listed: ${(err as Error).message}`);
        return { ok: false, reason: "failed" };
      }
      const me = store.get(kind)?.linked?.name;
      const team = l.bot?.teamId;
      list.sort((a, b) => a.name.localeCompare(b.name));
      return { ok: true, list: list.map((c) => ({ ...c, url: slackChannelLink(c.id, team) })), app: l.bot?.name ?? "", ...(me ? { me } : {}), ...(l.bot?.bindScopes === false ? { update: true as const } : {}) };
    },
    linkedId: (kind) => linkedOf(kind)?.id,
    bindable(kind) {
      const l = live.get(kind);
      if (!l?.up || !l.ch.chats) return "off";
      return l.bot?.bindScopes === false ? "update" : "ready";
    },
    idle: () => (flushDeferredReplies(), outbox.idle()),
  };
}

/** What WeChat's adapter keeps between runs: per-chat context tokens and getupdates' cursor. */
function wechatState(store: ChannelStore) {
  const r = store.get("wechat");
  return { ...(r?.ctx ? { ctx: r.ctx } : {}), ...(r?.contexts ? { contexts: r.contexts } : {}), ...(r?.buf ? { buf: r.buf } : {}) };
}
