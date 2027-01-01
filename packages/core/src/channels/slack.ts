// D276: Slack, through the person's own Slack app with a bot user (never a user token: the partner
// speaks as itself, never as the person). Socket Mode: the app-level token (xapp-) opens a
// WebSocket, so the home needs no public address. Every envelope is acknowledged by its
// envelope_id once it was handled (Slack resends one that wasn't; the hub drops repeats). The
// socket is refreshed by Slack every few hours: a disconnect opens a new one.
//
// Tokens ride only in the Authorization header; no error or log line here ever carries one.
import { readFileSync } from "node:fs";
import { parseMarkdown, slackEscape, splitParsed, toSlack } from "./format.ts";
import { ChannelError, FileUnread, RetryAfter, type BotInfo, type ChatPick, type Channel, type ChannelEvents, type BoundEvent, type MissedSource, type InFile, type InMessage, type OutPart, type ThreadSaid } from "./port.ts";

export const SLACK_API = "https://slack.com/api";
/** Slack keeps 40,000 characters of a message's text; a section block holds 3,000. */
export const SLACK_MAX_TEXT = 39_000;
export const SLACK_SECTION_MAX = 3_000;
export const SLACK_BUTTON_MAX = 75;

/**
 * D531: each partner's face, as a picture Slack can fetch (icon_url must be a public address; a
 * home is often on localhost or a private network). One PNG per look on the site.
 */
export const FACE_BASE = "https://ducter.ai/faces";
export const faceUrl = (look: string) => `${FACE_BASE}/${/^[a-z]+$/.test(look) ? look : "sand"}.png`;
/** D531: the scope that lets a message carry its own name and picture. */
export const SLACK_CUSTOMIZE = "chat:write.customize";
/** D531: what the current manifest adds to an older app; one missing means a reinstall. */
export const SLACK_NEWER_SCOPES = [SLACK_CUSTOMIZE, "app_mentions:read", "channels:history", "groups:history"];
/**
 * D856: what a channel bound to an Auto's inbox needs beyond D571's: the reactions people add
 * there (reaction_added), and a channel's name for a binding that names it (#claim). Asked for (the
 * "needs an update" line) only while this home has a binding, or while the person picks a channel.
 * D893: and its posts (channels:history, groups:history) and their files (files:read),
 * which an app made for the DM alone may lack. groups:read (private channels in the picker) is in
 * the manifest but never asked for: without it the picker lists public channels only.
 */
export const SLACK_BIND_SCOPES = ["reactions:read", "channels:read", "channels:history", "groups:history", "files:read"];
/** D571: what a thread it answers in needs: the channel's messages (public and private), read only there. */
export const SLACK_THREAD_SCOPES = ["channels:history", "groups:history"];
/**
 * D933: the bot scopes the manifest asks for, in its order (the pane and the
 * partner's line name the missing ones in this order). reactions:write is asked for, never used yet.
 */
export const SLACK_BOT_SCOPES = ["app_mentions:read", "channels:history", "channels:read", "chat:write", SLACK_CUSTOMIZE, "groups:history", "groups:read", "im:history", "im:read", "im:write", "reactions:read", "reactions:write", "users:read", "files:read", "files:write"];
/** D933: the events the manifest subscribes to. */
export const SLACK_BOT_EVENTS = ["app_mention", "message.channels", "message.groups", "message.im", "reaction_added", "reaction_removed"];
/**
 * D933: the events a scope brings. Slack never says which events an app is
 * subscribed to, so an app missing a scope is told to add that scope's events too.
 */
export const SLACK_SCOPE_EVENTS: Record<string, string[]> = {
  "app_mentions:read": ["app_mention"],
  "channels:history": ["message.channels"],
  "groups:history": ["message.groups"],
  "im:history": ["message.im"],
  "reactions:read": ["reaction_added", "reaction_removed"],
};
/** D933: the events to add along with these missing scopes, in the manifest's order. */
export const slackEventsFor = (missing: string[]) => SLACK_BOT_EVENTS.filter((ev) => missing.some((x) => SLACK_SCOPE_EVENTS[x]?.includes(ev)));
/** D531: opens the app's messages in Slack (the desktop app when there is one, else the browser). */
export const slackAppLink = (appId: string, teamId?: string) => `https://slack.com/app_redirect?app=${encodeURIComponent(appId)}${teamId ? `&team=${encodeURIComponent(teamId)}` : ""}`;
/** D893: opens one channel in Slack (where the person types /invite). */
export const slackChannelLink = (channel: string, teamId?: string) => `https://slack.com/app_redirect?channel=${encodeURIComponent(channel)}${teamId ? `&team=${encodeURIComponent(teamId)}` : ""}`;

export const isSlackBotToken = (t: string) => /^xoxb-[A-Za-z0-9-]{20,}$/.test(t.trim());
export const isSlackAppToken = (t: string) => /^xapp-[A-Za-z0-9-]{20,}$/.test(t.trim());

/**
 * The app the person creates at api.slack.com › Create New App › From a manifest: a bot user that
 * is the partner, the DM tab, Socket Mode, interactivity for buttons, and only the scopes a DM
 * with the partner needs (no channel reads, no user scopes). D531: chat:write.customize, so each
 * message carries its partner's own name and face; Socket Mode on and token rotation off, so the
 * person never has to touch either (rotation can't be turned off once on). app_mention with
 * app_mentions:read, so the person can @ the partner in a channel it was added to. D571:
 * message.channels / message.groups with channels:history / groups:history, so the person's replies
 * in a thread the partner answered in reach it without an @ (Slack sends a channel's messages only
 * with these; the hub takes only the linked person's, only in such a thread). D580: the same scopes
 * let it read a thread it is @-mentioned in (conversations.replies), on the person's words there only.
 * D856: reactions:read with reaction_added, and channels:read, for a channel bound to an
 * Auto's inbox (a reaction there is a follow-up; a binding may name the channel instead of its id).
 * D933: reaction_removed (a withdrawn reaction is a follow-up too) and
 * reactions:write (asked for now, so a later ack by reaction needs no second reinstall).
 */
export function slackManifest(name: string): string {
  const n = name.trim().slice(0, 35) || "Ducter";
  return JSON.stringify(
    {
      display_information: { name: n, description: `${n}, your partner in Ducter`, background_color: "#3d3a35" },
      features: {
        app_home: { home_tab_enabled: false, messages_tab_enabled: true, messages_tab_read_only_enabled: false },
        bot_user: { display_name: n, always_online: true },
      },
      oauth_config: { scopes: { bot: [...SLACK_BOT_SCOPES] } },
      settings: {
        event_subscriptions: { bot_events: [...SLACK_BOT_EVENTS] },
        interactivity: { is_enabled: true },
        org_deploy_enabled: false,
        socket_mode_enabled: true,
        token_rotation_enabled: false,
      },
    },
    null,
    2,
  );
}

export interface SlackOpts {
  botToken: string;
  appToken: string;
  api?: string;
  fetch?: typeof fetch;
  /** The WebSocket to open Socket Mode's URL with (tests pass Bun's; it is the default). */
  WebSocket?: typeof WebSocket;
  backoffMs?: number;
}

/** `file_access: "check_file_info"`: a Slack Connect stub (no url, files.info has the rest); `is_external`: a link to another host. */
type SlackFile = { id: string; name?: string; size?: number; url_private_download?: string; url_private?: string; file_access?: string; is_external?: boolean };
type SlackEvent = {
  type: string;
  channel?: string;
  channel_type?: string;
  user?: string;
  bot_id?: string;
  subtype?: string;
  text?: string;
  ts?: string;
  thread_ts?: string;
  files?: SlackFile[];
  attachments?: { is_share?: boolean; is_msg_unfurl?: boolean; text?: string; fallback?: string; author_name?: string; author_subname?: string }[];
  /** reaction_added / reaction_removed: its name, the message it is on, and when. */
  reaction?: string;
  item?: { type?: string; channel?: string; ts?: string };
  event_ts?: string;
};

export function createSlack(o: SlackOpts): Channel {
  const api = (o.api ?? SLACK_API).replace(/\/$/, "");
  const f = o.fetch ?? fetch;
  const WS = o.WebSocket ?? WebSocket;
  const bot = o.botToken.trim();
  const app = o.appToken.trim();
  let running = false;
  let sock: WebSocket | undefined;
  let me: BotInfo | undefined;
  /** The workspace's own address (auth.test's url), for links that open a message. */
  let teamUrl: string | undefined;
  /** reactions:write was refused once: the heard mark stays off until a restart after a reinstall. */
  let noReactions = false;
  let myBot: string | undefined;
  const names = new Map<string, string>();
  /** D1019: who is a person (users.info's is_bot false), learned with their name. */
  const people = new Set<string>();
  let scopes: string | null = null;
  /** D933: scopes a call was refused for (Slack's `needed`), until a listed scope set has them. */
  const learned = new Set<string>();
  let events: ChannelEvents | undefined;

  const call = async <T extends Record<string, unknown>>(method: string, body: Record<string, unknown>, token = bot): Promise<T> => {
    let res: Response;
    try {
      // Form-encoded, which every method takes (JSON bodies only the writing ones); lists and
      // objects (blocks, files) as JSON strings, as Slack documents them.
      const form = new URLSearchParams();
      for (const [k, v] of Object.entries(body)) if (v !== undefined) form.set(k, typeof v === "string" ? v : JSON.stringify(v));
      res = await f(`${api}/${method}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/x-www-form-urlencoded" }, body: form.toString() });
    } catch {
      throw new ChannelError("network", `Slack can't be reached (${method})`);
    }
    if (res.status === 429) throw new RetryAfter(Math.max(1, Number(res.headers.get("retry-after")) || 1) * 1000);
    if (res.status >= 500) throw new ChannelError("network", `Slack answered ${res.status} (${method})`);
    let j: { ok: boolean; error?: string } & T;
    try {
      j = (await res.json()) as typeof j;
    } catch {
      throw new ChannelError("network", `Slack answered ${res.status} (${method})`);
    }
    // D531: Slack lists the bot token's scopes on every answer: a reinstall that added
    // chat:write.customize is seen on the next call, and the partners' faces come back by themselves.
    const listed = token === bot ? res.headers.get("x-oauth-scopes") : null;
    if (listed !== null) {
      scopes = listed;
      if (me && fresh(me, listed, learned)) events?.changed?.();
    }
    if (j.ok) return j;
    const e = String(j.error ?? "error");
    // D933: a refusal names the scope it needed and the ones the token has: kept,
    // so Settings and the partner can name exactly what to add (with or without the header).
    if (e === "missing_scope" && token === bot) {
      const x = j as { needed?: string; provided?: string };
      for (const n of String(x.needed ?? "").split(",").map((v) => v.trim()).filter(Boolean)) learned.add(n);
      if (listed === null && typeof x.provided === "string") scopes = x.provided;
      if (me && fresh(me, scopes, learned)) events?.changed?.();
    }
    // D531: an app made before chat:write.customize: its own name and face can't be set; the hub
    // posts plainly and Settings asks once for a reinstall (never a refused token).
    if (e === "missing_scope" && String((j as { needed?: string }).needed ?? "").includes(SLACK_CUSTOMIZE)) throw new NoCustomize();
    if (e === "ratelimited") throw new RetryAfter(1000);
    if (/^(invalid_auth|not_authed|account_inactive|token_revoked|token_expired|missing_scope|not_allowed_token_type)$/.test(e)) throw new ChannelError("token", `Slack refused the token: ${e} (${method})`);
    if (/^(cannot_dm_bot|user_disabled|channel_not_found|is_archived)$/.test(e)) throw new ChannelError("blocked", `Slack: ${e} (${method})`);
    throw new ChannelError("refused", `Slack: ${e} (${method})`);
  };

  const nameOf = async (user: string): Promise<string> => {
    if (names.has(user)) return names.get(user)!;
    try {
      const r = await call<{ user?: { real_name?: string; name?: string; is_bot?: boolean; profile?: { display_name?: string } } }>("users.info", { user });
      const n = r.user?.profile?.display_name || r.user?.real_name || r.user?.name || user;
      if (r.user && !r.user.is_bot && user !== "USLACKBOT") people.add(user);
      names.set(user, n);
      return n;
    } catch {
      return user;
    }
  };

  const fileOf = (x: SlackFile): InFile => {
    const inf: InFile = {
    name: x.name,
    bytes: x.size,
    async fetch() {
      // D893 (research/297 A.1): a Slack Connect file comes as a stub; files.info has its
      // url, or says the host organization keeps it from this app (access_denied).
      let file = x;
      if (x.file_access === "check_file_info" || !(x.url_private_download ?? x.url_private)) {
        try {
          file = (await call<{ file?: SlackFile }>("files.info", { file: x.id })).file ?? x;
          // A stub has no name: the full object's is the one the Auto is told.
          inf.name ??= file.name;
          inf.bytes ??= file.size;
        } catch (err) {
          if (err instanceof ChannelError && /access_denied|not_visible|file_not_found|file_deleted|missing_scope|not_allowed/.test(err.message)) throw new FileUnread("no_access");
          throw err;
        }
      }
      // Another host's link must never get the token.
      if (file.is_external) throw new FileUnread("external");
      const url = file.url_private_download ?? file.url_private;
      if (!url) throw new FileUnread("no_access");
      let res: Response;
      try {
        res = await f(url, { headers: { authorization: `Bearer ${bot}` } });
      } catch {
        throw new ChannelError("network", "Slack's file can't be reached");
      }
      if (res.status === 403 || res.status === 404) throw new FileUnread("no_access");
      if (!res.ok) throw new ChannelError("refused", `Slack's file answered ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    },
    };
    return inf;
  };

  /** Slack's own markup in the person's words, back to what they typed (<@U…>, <url|label>, entities). */
  const plain = (s: string) =>
    s
      .replace(/<(https?:[^|>]+)\|([^>]+)>/g, "$2 ($1)")
      .replace(/<(https?:[^>]+)>/g, "$1")
      .replace(/<mailto:[^|>]+\|([^>]+)>/g, "$1")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&");

  /**
   * D1019: a message from a bot is dropped, but one Slack attributes to a person is theirs even
   * when another app posted it for them (a user token: `user` is the person, `bot_id` the app).
   * Ducter's own bot, a bot user, or someone not yet known to be a person stays dropped.
   */
  const fromBot = (ev: { bot_id?: string; user?: string }) => !!ev.bot_id && (ev.bot_id === myBot || !ev.user || !people.has(ev.user));

  /** D531: what came in and why it was dropped, at info level, so a silent bot can be diagnosed (never the words). */
  const note = (what: string) => console.info(`[slack] ${what}`);
  /**
   * D856: a channel's message or reaction as a channel binding reads it: people's own words
   * only (no bot, no edit, no deletion, nothing of its own). D930: a message that
   * @-mentions the bot comes too, marked `addressed: "me"` (the binding says whether it is the Auto's
   * or, for an Auto that watches every post, still the partner's); Slack's app_mention for the same
   * post is the same message (one ts, one key).
   */
  const boundOf = (ev: SlackEvent): BoundEvent | undefined => {
    if (!me) return undefined;
    // D933: a reaction taken away is a follow-up too (a withdrawn ok).
    if (ev.type === "reaction_added" || ev.type === "reaction_removed") {
      if (!ev.user || ev.user === me.id || ev.item?.type !== "message" || !ev.item.channel || !ev.item.ts || !ev.reaction) return undefined;
      return { kind: "reaction", chat: ev.item.channel, ts: ev.event_ts ?? ev.ts ?? ev.item.ts, from: { id: ev.user, ...(names.get(ev.user) ? { name: names.get(ev.user) } : {}) }, reaction: ev.reaction, on: ev.item.ts, ...(ev.type === "reaction_removed" ? { removed: true as const } : {}) };
    }
    const mention = ev.type === "app_mention" && /^[CG]/.test(ev.channel ?? "");
    if (!mention && (ev.type !== "message" || (ev.channel_type !== "channel" && ev.channel_type !== "group"))) return undefined;
    if (fromBot(ev) || !ev.user || ev.user === me.id || !ev.channel || !ev.ts) return undefined;
    if (ev.subtype && ev.subtype !== "file_share" && ev.subtype !== "thread_broadcast") return undefined;
    const raw = ev.text ?? "";
    const toMe = mention || raw.includes(`<@${me.id}`);
    const files = (ev.files ?? []).map(fileOf);
    // D914: an @ of a person or a group (<@U…>, <!subteam^…>, <!here>, <!channel>,
    // <!everyone>) and none of the bot: said to them. Structure, not meaning: the binding drops it.
    const others = !toMe && /<@[UW][A-Z0-9]+|<!(subteam\^|here|channel|everyone)/.test(raw);
    // The bot's own @ is taken out of the words: the Auto reads what was asked of it, not its handle.
    const text = toMe ? raw.split(new RegExp(`<@${me.id}(?:\\|[^>]*)?>\\s*`)).join("") : raw;
    return { kind: "message", chat: ev.channel, ts: ev.ts, ...(ev.thread_ts ? { thread: ev.thread_ts } : {}), from: { id: ev.user, ...(names.get(ev.user) ? { name: names.get(ev.user) } : {}) }, text: plain(text), ...(files.length ? { files } : {}), ...(toMe ? { addressed: "me" as const } : others ? { addressed: "others" as const } : {}) };
  };
  /** D856: one Web API read, waiting Slack's Retry-After on a 429 (a few times at most). */
  const read = async <T extends Record<string, unknown>>(method: string, body: Record<string, unknown>): Promise<T> => {
    for (let n = 1; ; n++) {
      try {
        return await call<T>(method, body);
      } catch (err) {
        if (!(err instanceof RetryAfter) || n >= 5) throw err;
        await new Promise((r) => setTimeout(r, Math.min(err.ms, 120_000)));
      }
    }
  };
  /** Every page of a cursor-paged read (at most MISSED_PAGES). */
  const paged = async (method: string, body: Record<string, unknown>): Promise<SlackEvent[]> => {
    const all: SlackEvent[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < MISSED_PAGES; page++) {
      const r = await read<{ messages?: SlackEvent[]; has_more?: boolean; response_metadata?: { next_cursor?: string } }>(method, { ...body, limit: "200", ...(cursor ? { cursor } : {}) });
      all.push(...(r.messages ?? []));
      cursor = r.response_metadata?.next_cursor || undefined;
      if (!r.has_more || !cursor) break;
    }
    return all;
  };
  const asBound = async (chat: string, ms: SlackEvent[]) => {
    // D1019: whether a message another app posted is a person's needs users.info first.
    await Promise.all([...new Set(ms.filter((m) => m.bot_id && m.user && !names.has(m.user)).map((m) => m.user!))].slice(0, 30).map(nameOf));
    return ms
      .map((m) => boundOf({ ...m, type: "message", channel: chat, channel_type: chat.startsWith("G") ? "group" : "channel" }))
      .filter((e): e is BoundEvent => !!e)
      .sort((a, b) => cmpTs(a.ts, b.ts));
  };
  const missed: MissedSource = {
    async history(chat, oldest) {
      return asBound(chat, (await paged("conversations.history", { channel: chat, oldest, inclusive: "false" })).filter((m) => !m.thread_ts || m.thread_ts === m.ts));
    },
    async replies(chat, thread, oldest) {
      return asBound(chat, (await paged("conversations.replies", { channel: chat, ts: thread, oldest, inclusive: "false" })).filter((m) => m.ts !== thread && cmpTs(m.ts ?? "0", oldest) > 0));
    },
    async reactions(chat, ts) {
      const r = await read<{ message?: { reactions?: { name: string; users?: string[] }[] } }>("reactions.get", { channel: chat, timestamp: ts, full: "true" });
      const out: BoundEvent[] = [];
      for (const x of r.message?.reactions ?? []) for (const u of x.users ?? []) if (u !== me?.id) out.push({ kind: "reaction", chat, ts, from: { id: u, ...(names.get(u) ? { name: names.get(u) } : {}) }, reaction: x.name, on: ts });
      return out;
    },
  };
  const onEvent = async (ev: SlackEvent, on: ChannelEvents) => {
    if (on.bound) {
      const d = boundOf(ev);
      if (d && (await on.bound(d))) return note(d.addressed === "others" ? "taken: a message that @-mentions someone else (a bound channel)" : `taken: a ${d.kind} in a bound channel`);
    }
    const mention = ev.type === "app_mention";
    const where = mention ? "a mention" : `a message (${ev.channel_type ?? "?"})`;
    if (ev.type !== "message" && !mention) return note(`ignored: event ${ev.type}`);
    // D571: a channel's own messages come only for threads. Its top-level talk (and its edits) is
    // none of the partner's and is dropped without a line: a busy channel would fill the journal.
    const shared = !mention && (ev.channel_type === "channel" || ev.channel_type === "group");
    const threaded = !!ev.thread_ts && ev.thread_ts !== ev.ts;
    if (shared && !threaded) return;
    if (fromBot(ev)) return note(`ignored: ${where} from a bot`);
    if (ev.subtype && ev.subtype !== "file_share" && ev.subtype !== "thread_broadcast") return note(`ignored: ${where} of subtype ${ev.subtype}`);
    if (!ev.user || !ev.channel || !ev.ts || ev.user === me?.id) return note(`ignored: ${where} with no sender, or its own`);
    // A mention in the DM also comes as message.im: the DM's own copy is the one taken.
    if (mention && ev.channel.startsWith("D")) return note("ignored: a mention in a DM (taken as the DM message)");
    // D571: a thread message that @-mentions the bot comes as app_mention too: that copy is the one taken.
    if (shared && me && (ev.text ?? "").includes(`<@${me.id}`)) return note(`ignored: ${where} in a thread with an @ (taken as the mention)`);
    note(`received: ${where}${shared ? " in a thread" : ""}`);
    const base: Omit<InMessage, "id" | "text"> = {
      chat: ev.channel,
      from: { id: ev.user, name: names.get(ev.user) ?? ev.user },
      direct: !mention && ev.channel_type === "im",
      ...(mention ? { mention: true } : {}),
      ...(shared && /^\s*<@[UW]/.test(ev.text ?? "") ? { toOthers: true } : {}),
      ...(ev.thread_ts && ev.thread_ts !== ev.ts ? { replyTo: ev.thread_ts } : {}),
    };
    // The person's own words first, then each message they shared from someone else, as outside data.
    // A mention's own @ of the bot is no part of what they said.
    const own = mention ? plain((ev.text ?? "").replace(new RegExp(`<@${me?.id ?? "\\w+"}(\\|[^>]*)?>`, "g"), "")).trim() : plain(ev.text ?? "");
    const files = (ev.files ?? []).map(fileOf);
    if (own.trim() || files.length) await on.message({ ...base, id: ev.ts, text: own, ...(files.length ? { files } : {}) });
    let n = 0;
    for (const a of ev.attachments ?? []) {
      if (!a.is_share && !a.is_msg_unfurl) continue;
      const text = plain(a.text ?? a.fallback ?? "");
      if (!text.trim()) continue;
      await on.message({ ...base, id: `${ev.ts}#${++n}`, text, forwarded: a.author_name ? { from: a.author_name } : {} });
    }
  };

  const connect = async (on: ChannelEvents) => {
    let pause = o.backoffMs ?? 2_000;
    while (running) {
      let url: string;
      try {
        url = (await call<{ url: string }>("apps.connections.open", {}, app)).url;
      } catch (err) {
        if (err instanceof ChannelError && err.trouble === "token") return on.trouble("token"), void (running = false);
        on.trouble("network");
        await new Promise((r) => setTimeout(r, err instanceof RetryAfter ? err.ms : pause));
        pause = Math.min(pause * 2, 60_000);
        continue;
      }
      const closed = new Promise<void>((resolve) => {
        const ws = new WS(url);
        sock = ws;
        ws.onopen = () => {
          pause = o.backoffMs ?? 2_000;
        };
        ws.onmessage = (m: MessageEvent) => {
          let env: { type?: string; envelope_id?: string; payload?: { event?: SlackEvent; type?: string; user?: { id: string }; channel?: { id: string }; container?: { message_ts?: string }; message?: { ts?: string }; actions?: { value?: string }[]; trigger_id?: string } };
          try {
            env = JSON.parse(String(m.data));
          } catch {
            return;
          }
          // D856: each (re)connect reads back what a bound channel said meanwhile.
          if (env.type === "hello") return on.trouble(undefined), on.connected?.();
          if (env.type === "disconnect") return ws.close();
          const ack = () => env.envelope_id && ws.readyState === 1 && ws.send(JSON.stringify({ envelope_id: env.envelope_id }));
          const p = env.payload;
          let work: Promise<void> = Promise.resolve();
          if (env.type === "events_api" && p?.event) {
            const user = p.event.user;
            // A name lookup never delays the ack beyond what it must (Slack wants it within 3 s).
            work = (user && !names.has(user) ? Promise.race([nameOf(user), new Promise((r) => setTimeout(r, 1500))]) : Promise.resolve()).then(() => onEvent(p.event!, on));
          } else if (env.type === "interactive" && p?.type === "block_actions" && p.user && p.channel) {
            const value = p.actions?.[0]?.value;
            const msg = p.container?.message_ts ?? p.message?.ts;
            if (value && msg) work = on.tap({ id: p.trigger_id ?? msg, chat: p.channel.id, message: msg, from: { id: p.user.id }, data: value });
          }
          void work.catch((err) => console.warn("[slack] an envelope:", (err as Error).message)).finally(ack);
        };
        ws.onclose = () => resolve();
        ws.onerror = () => {};
      });
      await closed;
      sock = undefined;
      if (running) await new Promise((r) => setTimeout(r, 250));
    }
  };

  const blocks = (p: OutPart, text: string) => {
    if (!p.buttons?.length) return undefined;
    return [
      { type: "section", text: { type: "mrkdwn", text: text.length > SLACK_SECTION_MAX ? text.slice(0, SLACK_SECTION_MAX - 1) + "…" : text } },
      {
        type: "actions",
        elements: p.buttons.slice(0, 5).map((b, i) =>
          "url" in b
            ? { type: "button", action_id: `ducter_link_${i}`, text: { type: "plain_text", text: b.label.slice(0, SLACK_BUTTON_MAX) }, url: b.url }
            : { type: "button", action_id: `ducter_${i}`, text: { type: "plain_text", text: b.label.slice(0, SLACK_BUTTON_MAX) }, value: b.data.slice(0, 2000), ...(b.style ? { style: b.style } : {}) },
        ),
      },
    ];
  };
  const textOf = (p: OutPart) => toSlack(splitParsed(parseMarkdown(p.text), SLACK_MAX_TEXT)[0]!, p.mentions?.length ? new Set(p.mentions) : undefined) || "…";

  return {
    kind: "slack",
    caps: { buttons: true, edit: true, links: true, typing: false, files: true, as: true, maxText: SLACK_MAX_TEXT, maxDownload: 50 * 1024 * 1024, maxUpload: 50 * 1024 * 1024, silent: false },
    async start(on) {
      events = on;
      const r = await call<{ user_id: string; user?: string; team?: string; team_id?: string; bot_id?: string; url?: string }>("auth.test", {});
      teamUrl = typeof r.url === "string" && /^https:\/\/[^/]+\/?$/.test(r.url) ? r.url.replace(/\/?$/, "/") : undefined;
      // The app token is checked by opening the socket once (a refusal throws here, in words).
      await call("apps.connections.open", {}, app).catch((err) => {
        if (err instanceof ChannelError && err.trouble === "token") throw new ChannelError("token", "Slack refused the app-level token");
        throw err;
      });
      // D531: the app's id, for the link that opens its messages (best effort: users:read covers it).
      const appId = r.bot_id ? await call<{ bot?: { app_id?: string } }>("bots.info", { bot: r.bot_id }).then((b) => b.bot?.app_id, () => undefined) : undefined;
      // Slack lists a token's scopes on every answer; absent (an older proxy), assume it can and learn on the first post.
      myBot = r.bot_id;
      me = { id: r.user_id, name: r.user ?? "Ducter", ...(r.team ? { team: r.team } : {}), ...(r.team_id ? { teamId: r.team_id } : {}), ...(appId ? { appId } : {}) };
      if (scopes !== null || learned.size) fresh(me, scopes, learned);
      running = true;
      void connect(on);
      return me;
    },
    stop() {
      running = false;
      sock?.close();
    },
    async send(chat, p) {
      const text = textOf(p);
      const body = { channel: chat, text, ...(blocks(p, text) ? { blocks: blocks(p, text) } : {}), ...(p.replyTo ? { thread_ts: p.replyTo } : {}), unfurl_links: false, unfurl_media: false };
      // D531: each partner under its own name and face, when the app may.
      if (p.as && me?.customize !== false) {
        try {
          return (await call<{ ts: string }>("chat.postMessage", { ...body, username: p.as.name.slice(0, 80), ...(p.as.icon ? { icon_url: p.as.icon } : {}) })).ts;
        } catch (err) {
          if (!(err instanceof NoCustomize)) throw err;
          if (me) (me.customize = false), (me.reinstall = true);
          events?.changed?.();
        }
      }
      return (await call<{ ts: string }>("chat.postMessage", body)).ts;
    },
    async edit(chat, id, p) {
      const text = textOf(p);
      await call("chat.update", { channel: chat, ts: id, text, blocks: blocks(p, text) ?? [] });
    },
    async typing() {},
    // Slack shows no typing to a bot: an 👀 from the app on the person's message says it was heard,
    // taken off once the answer is in the thread (reactions:write, in the manifest since D933).
    async heard(chat, id, on) {
      // An app installed before reactions:write: no mark (Settings already names the scope, D933), asked once.
      if (noReactions) return;
      await call(on ? "reactions.add" : "reactions.remove", { channel: chat, timestamp: id, name: "eyes" }).catch((err) => {
        const why = String((err as Error).message);
        if (/missing_scope/.test(why)) return void (noReactions = true);
        if (/already_reacted|no_reaction|message_not_found/.test(why)) return;
        throw err;
      });
    },
    linkOf(chat, id, thread) {
      if (!teamUrl) return undefined;
      return `${teamUrl}archives/${encodeURIComponent(chat)}/p${id.replace(".", "")}${thread && thread !== id ? `?thread_ts=${encodeURIComponent(thread)}&cid=${encodeURIComponent(chat)}` : ""}`;
    },
    async answerTap() {},
    async sendFile(chat, file) {
      const bytes = readFileSync(file.path);
      const up = await call<{ upload_url: string; file_id: string }>("files.getUploadURLExternal", { filename: file.name, length: bytes.length });
      let res: Response;
      try {
        res = await f(up.upload_url, { method: "POST", body: new Blob([bytes], { type: file.type }) });
      } catch {
        throw new ChannelError("network", "Slack's upload can't be reached");
      }
      if (!res.ok) throw new ChannelError("refused", `Slack's upload answered ${res.status}`);
      await call("files.completeUploadExternal", { files: [{ id: up.file_id, title: file.name }], channel_id: chat, ...(file.caption ? { initial_comment: slackEscape(file.caption) } : {}) });
      return up.file_id;
    },
    missed,
    // D893: the channels the picker offers: every public one (channels:read) with whether
    // the bot is in it, and the private ones it is in (groups:read, when the app has it). Paged.
    async chats() {
      const has = scopes === null ? undefined : new Set(scopes.split(",").map((x) => x.trim()));
      const types = !has || has.has("groups:read") ? "public_channel,private_channel" : "public_channel";
      const out: ChatPick[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < LIST_PAGES; page++) {
        const r = await read<{ channels?: { id: string; name?: string; is_private?: boolean; is_member?: boolean; is_archived?: boolean }[]; response_metadata?: { next_cursor?: string } }>("conversations.list", { types, exclude_archived: "true", limit: "200", ...(cursor ? { cursor } : {}) });
        for (const c of r.channels ?? []) if (c.id && c.name && !c.is_archived) out.push({ id: c.id, name: c.name, ...(c.is_private ? { private: true } : {}), member: !!c.is_member });
        cursor = r.response_metadata?.next_cursor || undefined;
        if (!cursor) break;
      }
      return out;
    },
    // D856: a channel's name, for a binding that names it (#claim) rather than its id.
    async chatName(chat) {
      try {
        const r = await call<{ channel?: { name?: string } }>("conversations.info", { channel: chat });
        return r.channel?.name;
      } catch {
        return undefined;
      }
    },
    // D580: the thread so far, when the partner is first @-mentioned in it (or what it missed since),
    // through conversations.replies (channels:history / groups:history). Read only on the linked
    // person's own words there; nothing of it is kept but what the hub logs with those words.
    async thread(chat, ts, o) {
      if (scopes !== null) {
        const has = new Set(scopes.split(",").map((x) => x.trim()));
        if (SLACK_THREAD_SCOPES.every((x) => !has.has(x))) return { unread: "scope" };
      }
      const all: SlackMsg[] = [];
      try {
        let cursor: string | undefined;
        for (let page = 0; page < THREAD_PAGES; page++) {
          const r = await call<{ messages?: SlackMsg[]; has_more?: boolean; response_metadata?: { next_cursor?: string } }>("conversations.replies", { channel: chat, ts, latest: o.before, ...(o.after ? { oldest: o.after } : {}), inclusive: "true", limit: "200", ...(cursor ? { cursor } : {}) });
          all.push(...(r.messages ?? []));
          cursor = r.response_metadata?.next_cursor || undefined;
          if (!r.has_more || !cursor) break;
        }
      } catch (err) {
        return { unread: err instanceof ChannelError && /missing_scope|not_allowed_token_type/.test(err.message) ? "scope" : "failed" };
      }
      const seen = new Set<string>();
      const kept = all
        .filter((m) => m.ts && !seen.has(m.ts) && (seen.add(m.ts), true))
        .filter((m) => cmpTs(m.ts!, o.before) < 0 && (!o.after || cmpTs(m.ts!, o.after) >= 0))
        .filter((m) => !m.subtype || THREAD_SUBTYPES.has(m.subtype))
        .sort((a, b) => cmpTs(a.ts!, b.ts!));
      const first = kept[0]?.ts === ts ? kept.slice(0, 1) : [];
      const rest = kept.slice(first.length);
      const shown = [...first, ...rest.slice(Math.max(0, rest.length - (o.max - first.length)))];
      // Who wrote each, and everyone @-mentioned in them, by name (users:read; cached, bounded).
      const ids = new Set<string>();
      for (const m of shown) {
        if (m.user && (!m.bot_id || m.bot_id !== myBot)) ids.add(m.user);
        for (const x of (m.text ?? "").matchAll(/<@([UW][A-Z0-9]+)(\|[^>]*)?>/g)) ids.add(x[1]!);
      }
      await Promise.all([...ids].slice(0, 30).map((id) => (id === me?.id ? Promise.resolve() : nameOf(id))));
      const said: ThreadSaid[] = shown.map((m) => {
        const mine = (!!myBot && m.bot_id === myBot) || (!!me && m.user === me.id);
        const bot = !mine && fromBot(m);
        const name = mine ? (m.username ?? me?.name ?? "Ducter") : bot ? (m.username ?? m.bot_profile?.name ?? "an app") : (names.get(m.user ?? "") ?? m.user ?? "someone");
        const text = [
          plain((m.text ?? "").replace(/<@([UW][A-Z0-9]+)(\|[^>]*)?>/g, (_, id: string) => `@${id === me?.id ? me.name : (names.get(id) ?? id)}`).replace(/<#C\w+\|([^>]+)>/g, "#$1").replace(/<!(here|channel|everyone)>/g, "@$1")),
          ...(m.files ?? []).map((x) => `[a file: ${x.name ?? "file"}]`),
          ...(m.attachments ?? []).filter((a) => a.is_share).map((a) => `[shared${a.author_name ? ` from ${a.author_name}` : ""}: ${plain(a.text ?? a.fallback ?? "").slice(0, 300)}]`),
        ]
          .filter((x) => x.trim())
          .join(" ");
        return { ts: m.ts!, from: { id: m.user ?? m.bot_id ?? "", name }, ...(mine ? { mine: true } : {}), ...(bot ? { bot: true } : {}), text };
      });
      return { said, more: kept.length - shown.length };
    },
  };
}

/** D893: at most this many pages (200 a page) of a workspace's channels. */
const LIST_PAGES = 25;
/** D856: at most this many pages (200 a page) read back for one channel or thread. */
const MISSED_PAGES = 10;
/** D580: at most this many pages of conversations.replies (200 a page) for one thread. */
const THREAD_PAGES = 5;
/** D580: the kinds of a thread's messages that are someone's words (joins, topic changes and the like are not). */
const THREAD_SUBTYPES = new Set(["file_share", "thread_broadcast", "bot_message", "me_message"]);
type SlackMsg = { ts?: string; user?: string; bot_id?: string; username?: string; bot_profile?: { name?: string }; subtype?: string; text?: string; files?: SlackFile[]; attachments?: { is_share?: boolean; text?: string; fallback?: string; author_name?: string }[] };
/** Slack's ts ("1700000000.000100") in order, exactly (a float would lose the last digits). */
export function cmpTs(a: string, b: string): number {
  const [ai = "", af = ""] = a.split(".");
  const [bi = "", bf = ""] = b.split(".");
  return ai.length !== bi.length ? ai.length - bi.length : ai !== bi ? (ai < bi ? -1 : 1) : af.padEnd(6, "0") < bf.padEnd(6, "0") ? -1 : af.padEnd(6, "0") > bf.padEnd(6, "0") ? 1 : 0;
}

/**
 * D531: what the bot token's listed scopes say it can do; true when that changed.
 * D933: and which scopes it lacks by name (`missing`: the manifest's it hasn't,
 * then any a call was refused for). `listed` null: Slack sent no list, so only refusals count.
 */
function fresh(me: BotInfo, listed: string | null, learned: Set<string>): boolean {
  const before = `${me.customize}|${me.reinstall}|${me.bindScopes}|${me.missing?.join(",")}`;
  const has = listed === null ? undefined : new Set(listed.split(",").map((x) => x.trim()));
  if (has) {
    for (const x of [...learned]) if (has.has(x)) learned.delete(x);
    if (has.has(SLACK_CUSTOMIZE)) delete me.customize;
    else me.customize = false;
    if (SLACK_NEWER_SCOPES.some((x) => !has.has(x))) me.reinstall = true;
    else delete me.reinstall;
  }
  const missing = [...new Set([...(has ? SLACK_BOT_SCOPES.filter((x) => !has.has(x)) : []), ...learned])];
  if (missing.some((x) => SLACK_BIND_SCOPES.includes(x))) me.bindScopes = false;
  else delete me.bindScopes;
  if (missing.length) me.missing = missing;
  else delete me.missing;
  return `${me.customize}|${me.reinstall}|${me.bindScopes}|${me.missing?.join(",")}` !== before;
}

/** D531: Slack refused a name and face for lack of chat:write.customize. */
class NoCustomize extends Error {
  constructor() {
    super("Slack: missing chat:write.customize");
  }
}
