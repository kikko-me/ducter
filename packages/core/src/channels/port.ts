// D276: the Channel port. A chat app (Telegram, Slack, Feishu / Lark D622, WeChat D301) is a
// window on the one conversation, so an adapter only moves words: inbound messages and taps up,
// outbound parts down. What goes where, pairing, decisions and quiet hours live in hub.ts, once for
// every chat app.
import type { ChannelKind } from "@ducter/protocol";

/** What a chat app can do; the hub shapes what it sends by these, never by the app's name. */
export interface ChannelCaps {
  /** Native buttons under a message (Telegram inline keyboard, Slack Block Kit actions). */
  buttons: boolean;
  /** A sent message can be edited (status lines, a card's end state). */
  edit: boolean;
  /** D709: a message's words may carry a link (Telegram entities, Slack mrkdwn); false: plain text only. */
  links?: boolean;
  /** A typing indicator a bot may show. */
  typing: boolean;
  /** Pictures and files both ways. */
  files: boolean;
  /** The longest text one message may carry (UTF-16 units of the formatted words). */
  maxText: number;
  /** The largest file the bot may fetch from the app / send to it, in bytes. */
  maxDownload: number;
  maxUpload: number;
  /** A message may be sent without a sound (Telegram's disable_notification). */
  silent: boolean;
  /**
   * D301: the app only lets the bot answer: it may write for this long after the person's last
   * words there (WeChat's ClawBot, about 24 hours), and at most windowSends messages in that time.
   * Absent: it may write any time.
   */
  replyWindowMs?: number;
  windowSends?: number;
  /**
   * D531: each message may carry its own sender name and picture (Slack's username and icon_url
   * with chat:write.customize), so each partner speaks under its own name and face there.
   */
  as?: boolean;
}

export type OutButton = { label: string; data: string; style?: "primary" | "danger" } | { label: string; url: string };

/** One part of what the partner says. text is the partner's own (light Markdown) words. */
export interface OutPart {
  text: string;
  buttons?: OutButton[];
  /** The service's id of a message this part answers (shown as a reply there). */
  replyTo?: string;
  silent?: boolean;
  /** D531: the partner this part is from, its name and its face's public address (caps.as). */
  as?: { name: string; icon: string };
  /** D979: chat-app user ids whose `<@id>` in `text` is sent as a real mention
   *  (Slack); every other `<` is escaped as before. */
  mentions?: string[];
}

export interface InFile {
  name?: string;
  bytes?: number;
  /** Throws FileUnread when the service won't let the app read it (D893). */
  fetch(): Promise<Uint8Array>;
}

/**
 * D893 (research/297 A.1): a file the app can't read: `no_access` (Slack Connect's
 * access_denied, deleted, not visible to the bot, or the app lacks files:read), `external` (a link to
 * another host, which must never get the token). The one reading it is told it exists and why.
 */
export class FileUnread extends Error {
  constructor(public why: "no_access" | "external") {
    super(`the file can't be read (${why})`);
  }
}

/** D893: one channel the chat app can see, for the picker that connects it to an Auto. */
export interface ChatPick {
  id: string;
  /** Without the #. */
  name: string;
  private?: boolean;
  /** The bot is in it (only then do its posts reach Ducter). */
  member: boolean;
}

export interface InMessage {
  /** The service's own message id (Telegram message_id, Slack ts). */
  id: string;
  /**
   * Where to answer: the private chat (Telegram), the DM channel (Slack), or the person's open_id
   * (Feishu, whose send API takes a person's open_id).
   */
  chat: string;
  from: { id: string; name: string };
  /** A one-to-one chat with the bot (groups and channels are never the person's window). */
  direct: boolean;
  /**
   * D531, Slack: the bot was @-mentioned in a shared channel it was added to. Only the linked
   * person's mention is taken; its answer goes in a thread under it, never in the DM.
   */
  mention?: boolean;
  /** D1298, Slack: words in a channel that open by @-mentioning someone else, and not the bot: they are for them. */
  toOthers?: boolean;
  text: string;
  /**
   * The service's id of the message this one replies to. D571, Slack: in a channel (not direct, no
   * mention), the thread it was written in; the hub takes it only in a thread the partner answers in.
   */
  replyTo?: string;
  /** Forwarded or shared from someone else: outside data. */
  forwarded?: { from?: string };
  /** A quoted message that may not be in Ducter's Log: outside data, never a trusted reply. */
  externalQuote?: { title?: string; text?: string; files?: InFile[] };
  files?: InFile[];
}

export interface InTap {
  id: string;
  chat: string;
  /** The service's id of the message the button was under. */
  message: string;
  from: { id: string };
  data: string;
}

export interface BotInfo {
  id: string;
  name: string;
  handle?: string;
  team?: string;
  /** D531, Slack: the workspace's id and the app's id, for the link that opens the app's messages. */
  teamId?: string;
  appId?: string;
  /** D531, Slack: false when the app lacks chat:write.customize (made before it; reinstall to add it). */
  customize?: boolean;
  /** D531, Slack: the app lacks a scope the current manifest has (made before it): Settings asks for a reinstall. */
  reinstall?: boolean;
  /** D856, Slack: false when the app lacks a scope a channel binding needs (reactions:read, channels:read). */
  bindScopes?: boolean;
  /** D933, Slack: the scopes it lacks by name, the manifest's order first (absent: none known). */
  missing?: string[];
}

/**
 * D856: what happened in a channel the chat app reads, before the partner's own rules: a
 * message (a thread's first one, or a reply in it) or a reaction someone added. A channel bound to an
 * Auto's inbox takes it (true); anything else goes on as today (false).
 */
export interface BoundEvent {
  kind: "message" | "reaction";
  /** D884: the chat app it came from (the hub sets it; absent: Slack). */
  service?: ChannelKind;
  chat: string;
  /** The message's own ts; for a reaction, Slack's event time. Feishu: the message's id (om_…). */
  ts: string;
  /** When it was said, as Slack writes a ts ("seconds.micro"), for an app whose ids are not times
   *  (Feishu). Absent: `ts` is the time. */
  at?: string;
  /** The thread it is in (absent or equal to ts: it starts one). */
  thread?: string;
  /** `alt`: the person's other ids the app gave with it (Feishu's user_id and union_id; `id` is the open_id). */
  from: { id: string; name?: string; alt?: string[] };
  text?: string;
  files?: InFile[];
  /** A reaction: its name and the message it is on. */
  reaction?: string;
  on?: string;
  /** D933: the reaction was taken away (Slack's reaction_removed). */
  removed?: true;
  /** Who it is said to, as the chat app marks it (structure, never meaning). D930:
   *  "me": it @-mentions this app's bot (whatever else it mentions); "others": it @-mentions people (a
   *  person, a group, @here, @channel) and not the bot (D914). Absent: no @ at all. */
  addressed?: "me" | "others";
}

export type Trouble = "token" | "blocked" | "conflict" | "network" | "setup";

export interface ChannelEvents {
  message(m: InMessage): Promise<void>;
  tap(t: InTap): Promise<void>;
  /** The adapter can't go on (a refused token, another reader), or is back (undefined). */
  trouble(t: Trouble | undefined): void;
  /** D531: what the adapter knows of the bot changed (Slack: it can't post as each partner). */
  changed?(): void;
  /** D856: a channel's message or reaction, offered to a channel binding first (true: taken there). */
  bound?(e: BoundEvent): Promise<boolean>;
  /** D856: the socket is (re)connected: what a binding missed meanwhile is read back. */
  connected?(): void;
}

export interface Channel {
  kind: ChannelKind;
  caps: ChannelCaps;
  /** Checks the token(s) and starts reading. Throws ChannelError when the token is refused. */
  start(on: ChannelEvents): Promise<BotInfo>;
  stop(): void;
  /** One part, already short enough (caps.maxText). Returns the service's id of the message. */
  send(chat: string, part: OutPart): Promise<string>;
  edit(chat: string, id: string, part: OutPart): Promise<void>;
  typing(chat: string): Promise<void>;
  /**
   * The quiet sign on the person's own message that it was heard, where the app has one and no
   * typing (Slack: a reaction by the app). on=false takes it away once the answer is there.
   */
  heard?(chat: string, id: string, on: boolean): Promise<void>;
  /** A link that opens one message (in its thread) in the app, where the app has one. */
  linkOf?(chat: string, id: string, thread?: string): string | undefined;
  /** Telegram's small toast for a tap; Slack has none. */
  answerTap(t: InTap, text?: string): Promise<void>;
  sendFile(chat: string, f: { path: string; name: string; type: string; caption?: string }): Promise<string>;
  /**
   * D580, Slack: a channel thread's messages before `before` (and from `after` on, inclusive, when
   * given), oldest first: the thread's first message, then at most `max - 1` of the newest others
   * (`more` counts the rest left out). unread: it can't be read (the app lacks the scope, or the
   * service didn't answer). Absent: the chat app has no threads to read.
   */
  thread?(chat: string, ts: string, o: { before: string; after?: string; max: number }): Promise<{ said: ThreadSaid[]; more: number } | { unread: "scope" | "failed" }>;
  /** D856, Slack: a channel's name without the # (channels:read), for a binding that names it.
   *  Feishu: a group's name (im:chat:readonly). */
  chatName?(chat: string): Promise<string | undefined>;
  /** D856: what a bound channel said while nobody read it, as the binding reads it (Slack, Feishu). */
  missed?: MissedSource;
  /** D893, Slack: the channels it can see (public ones, and private ones the bot is in). */
  chats?(): Promise<ChatPick[]>;
}

/** D856: reading back what a bound channel missed (paged; Slack's 429 waits Retry-After). */
export interface MissedSource {
  /** The channel's top-level messages after `oldest` (conversations.history), oldest first. */
  history(chat: string, oldest: string): Promise<BoundEvent[]>;
  /** One thread's replies after `oldest` (conversations.replies), oldest first, without its first message. */
  replies(chat: string, thread: string, oldest: string): Promise<BoundEvent[]>;
  /** The reactions standing on one message (reactions.get), one event per person and name. */
  reactions(chat: string, ts: string): Promise<BoundEvent[]>;
}

/** D580: one message of a thread, as the service has it (Slack's own markup made plain). */
export interface ThreadSaid {
  ts: string;
  from: { id: string; name: string };
  /** Posted by this bot (any partner of it), or by another app. */
  mine?: boolean;
  bot?: boolean;
  text: string;
}

/** The service asked to wait (Telegram's retry_after, Slack's Retry-After). */
export class RetryAfter extends Error {
  constructor(public ms: number) {
    super(`rate limited for ${ms} ms`);
  }
}

/**
 * Something the service said that sending again won't fix (permanent), or that the network did
 * (not). Messages never carry a token or a URL holding one.
 */
export class ChannelError extends Error {
  constructor(
    public trouble: Trouble | "refused",
    message: string,
  ) {
    super(message);
  }
  get permanent() {
    return this.trouble !== "network";
  }
}
