// D276: a local stand-in for Slack's Web API and Socket Mode (the methods and envelopes Ducter's
// adapter uses), so the adapter and the hub are tested without a workspace or a real token.
import type { ServerWebSocket } from "bun";

/**
 * scopes: the bot token's scopes as Slack lists them in x-oauth-scopes (D531; absent: no header).
 * A post with a username or icon_url without chat:write.customize answers missing_scope.
 * hideScopes: the scopes are still enforced, but never listed in x-oauth-scopes (only a refusal's `provided` says them).
 */
export function fakeSlack(o: { botToken?: string; appToken?: string; scopes?: string[]; /** D580: display names by user id (users.info); others are "Wey". */ names?: Record<string, string>; /** D1019: user ids users.info calls bots. */ bots?: string[]; /** D856: channel names by id (conversations.info). */ channels?: Record<string, string>; /** D893: the workspace's channels as conversations.list answers (member: the bot is in it). */ list?: { id: string; name: string; private?: boolean; member?: boolean }[]; hideScopes?: boolean } = {}) {
  const botToken = o.botToken ?? "xoxb-1111-2222-abcdefghijklmnopqrst";
  const appToken = o.appToken ?? "xapp-1-A111-2222-abcdefghijklmnopqrst";
  const calls: { method: string; body: Record<string, any>; ts?: string }[] = [];
  const failures: { method: string; status: number; headers?: Record<string, string>; answer: any }[] = [];
  const sockets = new Set<ServerWebSocket<unknown>>();
  const acks: string[] = [];
  let ts = 1_700_000_000;
  let env = 0;
  let opened = 0;
  const nextTs = () => `${ts++}.000100`;
  const files = new Map<string, Uint8Array>();
  /** D893: files.info by file id: the full object (a Slack Connect stub's), or access_denied. */
  const fileInfos = new Map<string, Record<string, unknown> | "denied">();
  let scopes = o.scopes;
  /** D580: every message in a channel (people's and the bot's), for conversations.replies. */
  const history: Record<string, any>[] = [];
  /** D856: the reactions standing on each message ("<channel>/<ts>" → name → users), for reactions.get. */
  const reactionsOn = new Map<string, Map<string, string[]>>();
  const react = (channel: string, on: string, user: string, name: string) => {
    const m = reactionsOn.get(`${channel}/${on}`) ?? new Map<string, string[]>();
    m.set(name, [...new Set([...(m.get(name) ?? []), user])]);
    reactionsOn.set(`${channel}/${on}`, m);
  };
  const keep = (m: Record<string, any>) => void (m.channel && !String(m.channel).startsWith("D") && !history.some((x) => x.channel === m.channel && x.ts === m.ts) && history.push(m));

  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1", // on all addresses, another program holding 127.0.0.1 on that port would answer instead
    async fetch(req, srv) {
      const url = new URL(req.url);
      if (url.pathname === "/socket") return srv.upgrade(req, { data: {} }) ? undefined : new Response("no", { status: 400 });
      if (url.pathname.startsWith("/files/")) {
        if (req.headers.get("authorization") !== `Bearer ${botToken}`) return new Response("no", { status: 403 });
        const b = files.get(decodeURIComponent(url.pathname));
        return b ? new Response(b) : new Response("no", { status: 404 });
      }
      if (url.pathname === "/upload") {
        calls.push({ method: "upload", body: { bytes: (await req.arrayBuffer()).byteLength } });
        return new Response("OK");
      }
      const m = /^\/api\/([\w.]+)$/.exec(url.pathname);
      if (!m) return new Response("no", { status: 404 });
      const method = m[1]!;
      const auth = req.headers.get("authorization");
      const body: Record<string, any> = {};
      for (const [k, v] of new URLSearchParams(await req.text())) {
        try {
          body[k] = /^[[{]/.test(v) ? JSON.parse(v) : v;
        } catch {
          body[k] = v;
        }
      }
      const fail = failures.findIndex((f) => f.method === method);
      if (fail >= 0) {
        const f = failures.splice(fail, 1)[0]!;
        calls.push({ method: `${method}!`, body });
        return Response.json(f.answer, { status: f.status, headers: f.headers });
      }
      const wantApp = method === "apps.connections.open";
      if (auth !== `Bearer ${wantApp ? appToken : botToken}`) return Response.json({ ok: false, error: "invalid_auth" });
      calls.push({ method, body });
      const headers = scopes && !o.hideScopes ? { "x-oauth-scopes": scopes.join(",") } : undefined;
      const ok = (x: Record<string, unknown> = {}) => Response.json({ ok: true, ...x }, { headers });
      switch (method) {
        case "auth.test":
          return ok({ user_id: "UBOT", user: "ducter", team: "Acme", team_id: "T0ACME", bot_id: "B1", url: "https://acme.slack.com/" });
        case "bots.info":
          return ok({ bot: { id: body.bot, app_id: "A0DUCTER", name: "ducter" } });
        case "apps.connections.open":
          opened++;
          return ok({ url: `ws://127.0.0.1:${server.port}/socket` });
        case "chat.postMessage":
          if ((body.username || body.icon_url) && scopes && !scopes.includes("chat:write.customize")) {
            calls.at(-1)!.method = "chat.postMessage!";
            return Response.json({ ok: false, error: "missing_scope", needed: "chat:write.customize", provided: scopes.join(",") }, { headers });
          }
          calls.at(-1)!.ts = nextTs();
          keep({ channel: body.channel, ts: calls.at(-1)!.ts, ...(body.thread_ts ? { thread_ts: body.thread_ts } : {}), text: body.text, user: "UBOT", bot_id: "B1", ...(body.username ? { username: body.username } : {}) });
          return ok({ ts: calls.at(-1)!.ts, channel: body.channel });
        case "conversations.replies": {
          // D580: a thread's messages, the parent first, then the replies, between oldest and latest.
          const need = String(body.channel).startsWith("G") ? "groups:history" : "channels:history";
          if (scopes && !scopes.includes(need)) return Response.json({ ok: false, error: "missing_scope", needed: need, provided: scopes.join(",") }, { headers });
          const n = (x: string) => Number(x);
          const inc = body.inclusive === "true";
          const all = history
            .filter((m) => m.channel === body.channel && (m.ts === body.ts || m.thread_ts === body.ts))
            .filter((m) => (!body.latest || (inc ? n(m.ts) <= n(body.latest) : n(m.ts) < n(body.latest))) && (!body.oldest || (inc ? n(m.ts) >= n(body.oldest) : n(m.ts) > n(body.oldest))))
            .sort((a, b) => n(a.ts) - n(b.ts));
          const from = Number(body.cursor ?? 0);
          const size = Number(body.limit ?? 100);
          const more = from + size < all.length;
          return ok({ messages: all.slice(from, from + size), has_more: more, ...(more ? { response_metadata: { next_cursor: String(from + size) } } : {}) });
        }
        case "chat.update":
          return ok({ ts: body.ts, channel: body.channel });
        case "conversations.history": {
          // D856: a channel's top-level messages after oldest, newest first, paged like Slack.
          const all = history.filter((m) => m.channel === body.channel && (!m.thread_ts || m.thread_ts === m.ts) && (!body.oldest || Number(m.ts) > Number(body.oldest))).sort((a, b) => Number(b.ts) - Number(a.ts));
          const from = Number(body.cursor ?? 0);
          const size = Number(body.limit ?? 100);
          const more = from + size < all.length;
          return ok({ messages: all.slice(from, from + size), has_more: more, ...(more ? { response_metadata: { next_cursor: String(from + size) } } : {}) });
        }
        case "reactions.add":
        case "reactions.remove": {
          if (scopes && !scopes.includes("reactions:write")) return Response.json({ ok: false, error: "missing_scope", needed: "reactions:write", provided: scopes.join(",") }, { headers });
          const m = reactionsOn.get(`${body.channel}/${body.timestamp}`) ?? new Map<string, string[]>();
          const users = m.get(String(body.name)) ?? [];
          if (method === "reactions.add") m.set(String(body.name), [...users.filter((u) => u !== "UBOT"), "UBOT"]);
          else if (users.includes("UBOT")) m.set(String(body.name), users.filter((u) => u !== "UBOT"));
          else return Response.json({ ok: false, error: "no_reaction" }, { headers });
          reactionsOn.set(`${body.channel}/${body.timestamp}`, m);
          return ok();
        }
        case "reactions.get": {
          if (scopes && !scopes.includes("reactions:read")) return Response.json({ ok: false, error: "missing_scope", needed: "reactions:read", provided: scopes.join(",") }, { headers });
          const m = reactionsOn.get(`${body.channel}/${body.timestamp}`);
          return ok({ type: "message", message: { ts: body.timestamp, reactions: m ? [...m].map(([name, users]) => ({ name, users, count: users.length })) : [] } });
        }
        case "conversations.list": {
          // D893: public channels (channels:read), and private ones the bot is in (groups:read), paged.
          if (scopes && !scopes.includes("channels:read")) return Response.json({ ok: false, error: "missing_scope", needed: "channels:read", provided: scopes.join(",") }, { headers });
          const types = String(body.types ?? "public_channel").split(",");
          const all = (o.list ?? []).filter((c) => (c.private ? types.includes("private_channel") && c.member : types.includes("public_channel"))).map((c) => ({ id: c.id, name: c.name, is_channel: !c.private, is_private: !!c.private, is_member: !!c.member, is_archived: false }));
          const from = Number(body.cursor || 0);
          const size = Number(body.limit ?? 100);
          const more = from + size < all.length;
          return ok({ channels: all.slice(from, from + size), response_metadata: { next_cursor: more ? String(from + size) : "" } });
        }
        case "files.info": {
          const f = fileInfos.get(String(body.file));
          if (!f) return Response.json({ ok: false, error: "file_not_found" }, { headers });
          if (f === "denied") return Response.json({ ok: false, error: "access_denied" }, { headers });
          return ok({ file: f });
        }
        case "conversations.info":
          return o.channels?.[body.channel] ? ok({ channel: { id: body.channel, name: o.channels[body.channel] } }) : Response.json({ ok: false, error: "channel_not_found" });
        case "users.info":
          return ok({ user: { id: body.user, name: "wey", ...(o.bots?.includes(body.user) || body.user === "UBOT" ? { is_bot: true } : {}), real_name: o.names?.[body.user] ?? "Wey Gu", profile: { display_name: o.names?.[body.user] ?? "Wey" } } });
        case "files.getUploadURLExternal":
          return ok({ upload_url: `http://127.0.0.1:${server.port}/upload`, file_id: "F1" });
        case "files.completeUploadExternal":
          return ok({ files: [{ id: "F1" }] });
        default:
          return Response.json({ ok: false, error: "unknown_method" });
      }
    },
    websocket: {
      open(ws) {
        sockets.add(ws);
        ws.send(JSON.stringify({ type: "hello", num_connections: 1 }));
      },
      message(_ws, m) {
        const j = JSON.parse(String(m));
        if (j.envelope_id) acks.push(j.envelope_id);
      },
      close(ws) {
        sockets.delete(ws);
      },
    },
  });

  const envelope = (type: string, payload: unknown) => {
    const id = `env${++env}`;
    for (const ws of sockets) ws.send(JSON.stringify({ envelope_id: id, type, payload, accepts_response_payload: false }));
    return id;
  };

  return {
    botToken,
    appToken,
    api: `http://127.0.0.1:${server.port}/api`,
    calls,
    acks,
    sent: (method: string) => calls.filter((c) => c.method === method).map((c) => c.body),
    opened: () => opened,
    /** The ts of the bot's last message. */
    lastTs: () => calls.filter((c) => c.method === "chat.postMessage").at(-1)!.ts!,
    connected: () => sockets.size > 0,
    /** A DM to the bot from user (its DM channel is D-<user>). */
    says(user: string, text: string, extra: Record<string, unknown> = {}) {
      const t = nextTs();
      envelope("events_api", { event: { type: "message", channel: `D${user}`, channel_type: "im", user, text, ts: t, ...extra } });
      return t;
    },
    sendsFile(user: string, bytes: Uint8Array, name: string) {
      const t = nextTs();
      const path = `/files/${name}`;
      files.set(path, bytes);
      envelope("events_api", { event: { type: "message", subtype: "file_share", channel: `D${user}`, channel_type: "im", user, text: "", ts: t, files: [{ id: "Fx", name, size: bytes.length, url_private_download: `http://127.0.0.1:${server.port}${path}` }] } });
      return t;
    },
    /** D531: user @-mentions the bot in a channel it was added to (Slack's app_mention event). */
    mentions(user: string, channel: string, text: string, extra: Record<string, unknown> = {}) {
      const t = nextTs();
      const ev = { type: "app_mention", channel, user, text: `<@UBOT> ${text}`, ts: t, event_ts: t, ...extra };
      keep(ev);
      envelope("events_api", { event: ev });
      return t;
    },
    /** A message in a channel the bot is in (message.channels); D571: with thread_ts, a reply in that thread. */
    inChannel(user: string, text: string, extra: Record<string, unknown> = {}, channel = "C1") {
      const t = nextTs();
      const ev = { type: "message", channel, channel_type: "channel", user, text, ts: t, ...extra };
      keep(ev);
      envelope("events_api", { event: ev });
      return t;
    },
    /**
     * D893 (research/297 A.1): a message with one file in a channel. `stub`: Slack Connect's
     * shape (file_access check_file_info, no url_private; files.info has the rest); `denied`: files.info
     * answers access_denied too.
     */
    fileInChannel(user: string, text: string, file: { id: string; name: string; bytes: Uint8Array; stub?: boolean; denied?: boolean }, channel = "C1", extra: Record<string, unknown> = {}) {
      const t = nextTs();
      const path = `/files/${file.id}-${file.name}`;
      files.set(path, file.bytes);
      const full = { id: file.id, name: file.name, size: file.bytes.length, url_private: `http://127.0.0.1:${server.port}${path}`, url_private_download: `http://127.0.0.1:${server.port}${path}` };
      fileInfos.set(file.id, file.denied ? "denied" : full);
      const shown = file.stub ? { id: file.id, mode: "file_access", file_access: "check_file_info" } : full;
      const ev = { type: "message", subtype: "file_share", channel, channel_type: "channel", user, text, ts: t, files: [shown], ...extra };
      keep(ev);
      envelope("events_api", { event: ev });
      return t;
    },
    /** D580: a message in a channel that sends the bot no event (an app's, or before the scopes). */
    posted(user: string, text: string, extra: Record<string, unknown> = {}, channel = "C1") {
      const t = nextTs();
      keep({ type: "message", channel, user, text, ts: t, ...extra });
      return t;
    },
    /** D856: user adds a reaction to a message in a channel (reaction_added). */
    reacts(user: string, channel: string, on: string, reaction: string) {
      const t = nextTs();
      react(channel, on, user, reaction);
      envelope("events_api", { event: { type: "reaction_added", user, reaction, item: { type: "message", channel, ts: on }, event_ts: t } });
      return t;
    },
    /** D933: user takes a reaction away (reaction_removed). */
    unreacts(user: string, channel: string, on: string, reaction: string) {
      const t = nextTs();
      const m = reactionsOn.get(`${channel}/${on}`);
      const left = (m?.get(reaction) ?? []).filter((u) => u !== user);
      if (m) left.length ? m.set(reaction, left) : m.delete(reaction);
      envelope("events_api", { event: { type: "reaction_removed", user, reaction, item: { type: "message", channel, ts: on }, event_ts: t } });
      return t;
    },
    /** The reactions the app itself has on a message (its heard mark). */
    botReactions: (channel: string, on: string) => [...(reactionsOn.get(`${channel}/${on}`) ?? new Map<string, string[]>())].filter(([, users]) => users.includes("UBOT")).map(([name]) => name),
    /** A reaction added while nobody read the socket (no event; reactions.get still shows it). */
    reactedQuietly: (user: string, channel: string, on: string, reaction: string) => react(channel, on, user, reaction),
    /** The same event again, as Slack resends one (after a restart, or an ack that didn't arrive). */
    event: (ev: Record<string, unknown>) => envelope("events_api", { event: ev }),
    taps(user: string, messageTs: string, value: string) {
      return envelope("interactive", { type: "block_actions", user: { id: user }, channel: { id: `D${user}` }, container: { message_ts: messageTs }, trigger_id: `tr${env}`, actions: [{ action_id: "ducter_0", value }] });
    },
    /** Slack's refresh: the socket is told to go, and a new one is opened. */
    refresh() {
      for (const ws of sockets) ws.send(JSON.stringify({ type: "disconnect", reason: "refresh_requested" }));
    },
    failNext(method: string, status: number, answer: any, headers?: Record<string, string>) {
      failures.push({ method, status, answer, headers });
    },
    /** D531: the app reinstalled with other scopes. */
    setScopes: (s: string[] | undefined) => void (scopes = s),
    stop: () => server.stop(true),
  };
}
