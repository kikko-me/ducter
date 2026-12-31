// D622: a local stand-in for Feishu / Lark's open API and long connection (only the calls the
// adapter makes), so the adapter and the hub are tested without a tenant or a real app.
import type { ServerWebSocket } from "bun";
import { decodeFeishuFrame, encodeFeishuFrame, feishuPing, type FeishuFrame } from "../src/channels/feishu.ts";

export function fakeFeishu(o: { appId?: string; appSecret?: string; name?: string; openId?: string; /** Group names by chat_id (im/v1/chats). */ chats?: Record<string, string>; /** Downloadable resources by file_key. */ files?: Record<string, Uint8Array> } = {}) {
  const appId = o.appId ?? "cli_fake1234567890";
  const appSecret = o.appSecret ?? "fake-secret-123456";
  const botName = o.name ?? "Ducter";
  const botOpenId = o.openId ?? "ou_bot";
  const token = "t-fake-tenant-token";
  const calls: { method: string; path: string; body: Record<string, any> }[] = [];
  const failures: { path: string; status: number; body: any }[] = [];
  const sockets = new Set<ServerWebSocket<unknown>>();
  const frames: FeishuFrame[] = [];
  const acks: { code?: number; bizRt?: string; frame: FeishuFrame }[] = [];
  const pings: FeishuFrame[] = [];
  let message = 0;
  let event = 0;
  let sent = 0;
  // Every message in a chat, as im/v1/messages lists them (a group's history, the bot's own included).
  type Stored = { message_id: string; root_id?: string; parent_id?: string; thread_id?: string; chat_id: string; msg_type: string; create_time: string; sender: { id: string; id_type: string; sender_type: string }; body: { content: string }; mentions?: { key: string; id: string; id_type: string; name: string }[] };
  const history: Stored[] = [];
  /** A message answered with reply_in_thread is a thread's root: its thread_id. */
  const threads = new Map<string, string>();
  /** Feishu's create_time is milliseconds; the fake's start after 1700000000 s so a binding's "now" there reads them back. */
  let clockMs = 1_700_000_000_000;
  const nextTime = () => String((clockMs += 1000));
  const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "content-type": "application/json" } });

  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1", // on all addresses, another program holding 127.0.0.1 on that port would answer instead
    async fetch(req, srv) {
      const url = new URL(req.url);
      if (url.pathname === "/socket") return srv.upgrade(req, { data: {} }) ? undefined : new Response("no", { status: 400 });
      const fail = failures.findIndex((f) => f.path === url.pathname);
      if (fail >= 0) {
        const f = failures.splice(fail, 1)[0]!;
        calls.push({ method: `${req.method}!`, path: url.pathname, body: {} });
        return json(f.body, f.status);
      }
      let body: Record<string, any> = {};
      if (req.method !== "GET") {
        try {
          body = (await req.json()) as Record<string, any>;
        } catch {
          body = {};
        }
      }
      calls.push({ method: req.method, path: url.pathname, body });

      if (url.pathname === "/open-apis/auth/v3/tenant_access_token/internal") {
        if (body.app_id !== appId || body.app_secret !== appSecret) return json({ code: 10003, msg: "invalid app_id or app_secret" });
        return json({ code: 0, msg: "ok", tenant_access_token: token, expire: 7200 });
      }
      if (url.pathname === "/callback/ws/endpoint") {
        if (body.AppID !== appId || body.AppSecret !== appSecret) return json({ code: 10003, msg: "invalid app_id or app_secret" });
        return json({ code: 0, msg: "ok", data: { URL: `ws://127.0.0.1:${server.port}/socket?service_id=7&device_id=d1`, ClientConfig: { PingInterval: 60 } } });
      }
      if (req.headers.get("authorization") !== `Bearer ${token}`) return json({ code: 99991663, msg: "invalid access token" });
      if (url.pathname === "/open-apis/bot/v3/info") return json({ code: 0, msg: "ok", bot: { activate_status: 2, app_name: botName, open_id: botOpenId } });
      if (url.pathname === "/open-apis/im/v1/messages" && req.method === "POST") {
        if (!body.receive_id) return json({ code: 230034, msg: "The receive_id is invalid." });
        sent++;
        const chat = url.searchParams.get("receive_id_type") === "chat_id" ? String(body.receive_id) : `oc_${body.receive_id}`;
        history.push({ message_id: `om_bot_${sent}`, chat_id: chat, msg_type: String(body.msg_type ?? "text"), create_time: nextTime(), sender: { id: appId, id_type: "app_id", sender_type: "app" }, body: { content: String(body.content ?? "") } });
        return json({ code: 0, msg: "success", data: { message_id: `om_bot_${sent}`, chat_id: chat } });
      }
      if (url.pathname === "/open-apis/im/v1/messages" && req.method === "GET") {
        // A chat's history (container_id_type=chat), oldest first from start_time (seconds), two a page so page_token is used.
        // A chat lists what is not in a thread (a thread's own messages are listed under it, its root first).
        const id = url.searchParams.get("container_id");
        const start = Number(url.searchParams.get("start_time") ?? 0) * 1000;
        const all = url.searchParams.get("container_id_type") === "thread" ? history.filter((m) => m.thread_id === id) : history.filter((m) => m.chat_id === id && !(m.thread_id && m.root_id) && Number(m.create_time) >= start);
        const from = Number(url.searchParams.get("page_token") ?? 0);
        const page = all.slice(from, from + 2);
        const more = from + 2 < all.length;
        return json({ code: 0, msg: "success", data: { items: page, has_more: more, ...(more ? { page_token: String(from + 2) } : {}) } });
      }
      const one = /^\/open-apis\/im\/v1\/messages\/([^/]+)$/.exec(url.pathname);
      if (one && req.method === "GET") {
        const m = history.find((x) => x.message_id === decodeURIComponent(one[1]!));
        return m ? json({ code: 0, msg: "success", data: { items: [m] } }) : json({ code: 230011, msg: "message not found" });
      }
      const chatInfo = /^\/open-apis\/im\/v1\/chats\/([^/]+)$/.exec(url.pathname);
      if (chatInfo && req.method === "GET") {
        const name = o.chats?.[decodeURIComponent(chatInfo[1]!)];
        return name ? json({ code: 0, msg: "success", data: { name, chat_mode: "group" } }) : json({ code: 232011, msg: "the bot is not in the chat" });
      }
      const resource = /^\/open-apis\/im\/v1\/messages\/([^/]+)\/resources\/([^/]+)$/.exec(url.pathname);
      if (resource && req.method === "GET") {
        const bytes = o.files?.[decodeURIComponent(resource[2]!)];
        return bytes ? new Response(bytes, { headers: { "content-type": "application/octet-stream" } }) : json({ code: 234003, msg: "file not found" });
      }
      const reply = /^\/open-apis\/im\/v1\/messages\/([^/]+)\/reply$/.exec(url.pathname);
      if (reply) {
        sent++;
        const parentId = decodeURIComponent(reply[1]!);
        const parent = history.find((m) => m.message_id === parentId);
        const root = parent?.root_id ?? parentId;
        if (body.reply_in_thread && !threads.has(root)) {
          threads.set(root, `omt_${root}`);
          const r = history.find((m) => m.message_id === root);
          if (r) r.thread_id = `omt_${root}`;
        }
        history.push({ message_id: `om_bot_${sent}`, root_id: root, parent_id: parentId, ...(threads.has(root) ? { thread_id: threads.get(root)! } : {}), chat_id: parent?.chat_id ?? "oc_reply", msg_type: String(body.msg_type ?? "text"), create_time: nextTime(), sender: { id: appId, id_type: "app_id", sender_type: "app" }, body: { content: String(body.content ?? "") } });
        return json({ code: 0, msg: "success", data: { message_id: `om_bot_${sent}`, root_id: root, parent_id: parentId, chat_id: parent?.chat_id ?? "oc_reply", ...(body.reply_in_thread ? { thread_id: `omt_${root}` } : {}) } });
      }
      const edit = /^\/open-apis\/im\/v1\/messages\/([^/]+)$/.exec(url.pathname);
      if (edit && req.method === "PUT") return json({ code: 0, msg: "success", data: { message_id: decodeURIComponent(edit[1]!) } });
      return json({ code: 230001, msg: `unscripted ${req.method} ${url.pathname}` });
    },
    websocket: {
      open(ws) {
        sockets.add(ws);
      },
      message(_ws, m) {
        const bytes = m instanceof Uint8Array ? m : new Uint8Array(m as ArrayBuffer);
        let frame: FeishuFrame;
        try {
          frame = decodeFeishuFrame(bytes);
        } catch {
          return;
        }
        frames.push(frame);
        const type = frame.headers.find(([k]) => k === "type")?.[1];
        if (frame.method === 0 && type === "ping") {
          pings.push(frame);
          // The server's pong, in the same control frame shape.
          _ws.send(encodeFeishuFrame({ seqId: frame.seqId, logId: frame.logId, service: frame.service, method: 0, headers: [["type", "pong"]], payload: new Uint8Array() }));
          return;
        }
        if (frame.method === 1) {
          let j: { code?: number } = {};
          try {
            j = JSON.parse(new TextDecoder().decode(frame.payload)) as { code?: number };
          } catch {
            /* not an ack */
          }
          acks.push({ ...(j.code !== undefined ? { code: j.code } : {}), ...(frame.headers.find(([k]) => k === "biz_rt") ? { bizRt: frame.headers.find(([k]) => k === "biz_rt")![1] } : {}), frame });
        }
      },
      close(ws) {
        sockets.delete(ws);
      },
    },
  });

  /**
   * One message from a person. extra: chat (a group's chat_id), parent / root (a reply in a thread),
   * mentions (as the event writes them), message_type and content, userId / unionId (the other ids
   * the event carries when the app may see them), quiet (said while nobody reads: history only).
   */
  const sendFrame = (chatType: "p2p" | "group", from: string, text: string, extra: Record<string, unknown> = {}) => {
    const id = `om_msg_${++message}`;
    const content = typeof extra.content === "string" ? extra.content : JSON.stringify({ text });
    const chat = String(extra.chat ?? (chatType === "p2p" ? `oc_${from}` : "oc_group"));
    const root = (extra.root ?? extra.parent) as string | undefined;
    const createTime = nextTime();
    const mentions = extra.mentions as { key: string; id: { open_id: string }; name: string }[] | undefined;
    const thread = root ? threads.get(root) : undefined;
    history.push({ message_id: id, ...(root ? { root_id: root, parent_id: String(extra.parent ?? root) } : {}), ...(thread ? { thread_id: thread } : {}), chat_id: chat, msg_type: String(extra.message_type ?? "text"), create_time: createTime, sender: { id: from, id_type: "open_id", sender_type: "user" }, body: { content }, ...(mentions ? { mentions: mentions.map((m) => ({ key: m.key, id: m.id.open_id, id_type: "open_id", name: m.name })) } : {}) });
    if (extra.quiet) return id;
    const payload = {
      schema: "2.0",
      header: { event_id: `ev_${++event}`, event_type: "im.message.receive_v1", create_time: createTime, app_id: appId, tenant_key: "t1" },
      event: {
        sender: { sender_id: { open_id: from, ...(extra.unionId ? { union_id: extra.unionId } : {}), ...(extra.userId ? { user_id: extra.userId } : {}) }, sender_type: "user", tenant_key: "t1" },
        message: {
          message_id: id,
          ...(root ? { root_id: root, parent_id: extra.parent ?? root } : {}),
          ...(thread ? { thread_id: thread } : {}),
          create_time: createTime,
          chat_id: chat,
          chat_type: chatType,
          message_type: extra.message_type ?? "text",
          content,
          ...(mentions ? { mentions } : {}),
        },
      },
    };
    const frame = encodeFeishuFrame({ seqId: 1, logId: (1n << 60n) + BigInt(event), service: 7, method: 1, headers: [["type", "event"], ["message_id", id], ["sum", "1"], ["seq", "0"]], payload: new TextEncoder().encode(JSON.stringify(payload)) });
    for (const ws of sockets) ws.send(frame);
    return id;
  };

  return {
    appId,
    appSecret,
    token,
    origin: `http://127.0.0.1:${server.port}`,
    calls,
    acks,
    pings,
    frames,
    connected: () => sockets.size > 0,
    sent: (path = "") => calls.filter((c) => c.method === "POST" && c.path.includes(path)).map((c) => c.body),
    sends: () => calls.filter((c) => c.method === "POST" && c.path === "/open-apis/im/v1/messages").map((c) => c.body),
    replies: () => calls.filter((c) => c.method === "POST" && c.path.endsWith("/reply")).map((c) => ({ path: c.path, ...c.body })),
    edits: () => calls.filter((c) => c.method === "PUT").map((c) => ({ path: c.path, ...c.body })),
    /** A direct message from a Feishu user. */
    says(from: string, text: string, extra: Record<string, unknown> = {}) {
      return sendFrame("p2p", from, text, extra);
    },
    /** A group message (never the person's window). */
    groupSays(from: string, text: string, extra: Record<string, unknown> = {}) {
      return sendFrame("group", from, text, extra);
    },
    /** The bot's @ as a message's mentions carry it (`@_user_1` in its text). */
    atBot: (key = "@_user_1") => ({ key, id: { open_id: botOpenId }, name: botName }),
    botOpenId,
    /** Every message in the fake's chats (the people's and the app's), oldest first. */
    history: () => history.slice(),
    /** Drops the long connection (the adapter dials again). */
    refresh() {
      for (const ws of sockets) ws.close();
    },
    opened: () => calls.filter((c) => c.path === "/callback/ws/endpoint").length,
    /** A frame the fake sends unchanged, for split packets and malformed data. */
    sendRaw(bytes: Uint8Array) {
      for (const ws of sockets) ws.send(bytes);
    },
    pingFrame: () => feishuPing(7),
    failNext(path: string, status: number, body: any) {
      failures.push({ path, status, body });
    },
    stop: () => server.stop(true),
  };
}
