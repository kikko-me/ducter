// D687 (research/252): a local stand-in for DingTalk's OpenAPI and Stream mode (only the
// calls the adapter makes), so the adapter and the hub are tested without an organization or a
// real app. Like fake-feishu: Bun.serve on port 0, HTTP for the OpenAPI, a WebSocket for the
// stream whose frames are JSON text, a ticket that is single-use.
import type { ServerWebSocket } from "bun";

export function fakeDingtalk(o: { clientId?: string; clientSecret?: string; robotCode?: string } = {}) {
  const clientId = o.clientId ?? "ding_fake12345678";
  const clientSecret = o.clientSecret ?? "secret-1234567890123456";
  const robotCode = o.robotCode ?? clientId;
  const token = "t-fake-dingtalk-token";
  const calls: { method: string; path: string; body: Record<string, any> }[] = [];
  const failures: { path: string; status: number; body: any }[] = [];
  const sockets = new Set<ServerWebSocket<unknown>>();
  const acks: { code?: number; messageId?: string; data?: string }[] = [];
  const raw: string[] = []; // the adapter's non-JSON answers (a ping's opaque)
  let message = 0;
  let sent = 0;
  let openCount = 0;
  const issued = new Set<string>();
  const used = new Set<string>();
  const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "content-type": "application/json" } });

  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1", // on all addresses, another program holding 127.0.0.1 on that port would answer instead
    async fetch(req, srv) {
      const url = new URL(req.url);
      if (url.pathname === "/connect") {
        // A ticket is good for one connection only (research/252 §1.2).
        const ticket = url.searchParams.get("ticket") ?? "";
        if (!issued.has(ticket) || used.has(ticket)) return new Response("no", { status: 400 });
        used.add(ticket);
        return srv.upgrade(req, { data: {} }) ? undefined : new Response("no", { status: 400 });
      }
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

      if (url.pathname === "/v1.0/oauth2/accessToken") {
        if (body.appKey !== clientId || body.appSecret !== clientSecret) return json({ code: "invalidClientIdOrSecret", message: "invalidClientIdOrSecret" }, 400);
        return json({ accessToken: token, expireIn: 7200 });
      }
      if (url.pathname === "/v1.0/gateway/connections/open") {
        const subs = (body.subscriptions ?? []) as { type?: string; topic?: string }[];
        const okSubs = subs.length === 1 && subs[0]!.type === "CALLBACK" && subs[0]!.topic === "/v1.0/im/bot/messages/get";
        if (body.clientId !== clientId || body.clientSecret !== clientSecret || !okSubs || typeof body.ua !== "string" || !body.ua) {
          return json({ code: "invalidClientIdOrSecret", message: "invalidClientIdOrSecret" }, 400);
        }
        // Registering again on an app that is already open in another connection is refused
        // (DingTalk gives no signal; the fake allows one more so a restart can reconnect).
        const ticket = `ticket-${++openCount}`;
        issued.add(ticket);
        return json({ endpoint: `ws://127.0.0.1:${server.port}/connect`, ticket });
      }
      if (req.headers.get("x-acs-dingtalk-access-token") !== token) return json({ code: "invalidAcsToken", message: "invalid token" }, 401);
      if (url.pathname === "/v1.0/robot/oToMessages/batchSend") {
        sent++;
        return json({ processQueryKey: `pqk_${sent}`, invalidStaffIdList: [] });
      }
      return json({ code: "unscripted", message: `unscripted ${req.method} ${url.pathname}` }, 404);
    },
    websocket: {
      open(ws) {
        sockets.add(ws);
      },
      message(ws, m) {
        let frame: Record<string, any>;
        try {
          frame = JSON.parse(String(m)) as Record<string, any>;
        } catch {
          raw.push(String(m)); // a ping's answer is the opaque itself, not JSON
          return;
        }
        const code = (frame as { code?: number }).code;
        if (code !== undefined) {
          const headers = (frame.headers as Record<string, any> | undefined) ?? {};
          acks.push({ ...(code !== undefined ? { code } : {}), ...(headers.messageId ? { messageId: String(headers.messageId) } : {}), ...(typeof frame.data === "string" ? { data: frame.data } : {}) });
        }
      },
      close(ws) {
        sockets.delete(ws);
      },
    },
  });

  const frame = (type: "CALLBACK" | "SYSTEM", headers: Record<string, string>, data: string) => JSON.stringify({ specVersion: "1.0", type, headers: { contentType: "application/json", time: String(Date.now()), ...headers }, data });

  /** A direct message from a DingTalk user, as the CALLBACK on the bot topic carries it. */
  const says = (from: string, text: string, extra: Record<string, unknown> = {}) => {
    const id = extra.msgId ? String(extra.msgId) : `dt_msg_${++message}`;
    const msg = {
      senderStaffId: from,
      senderNick: "小鸭",
      senderCorpId: "corp1",
      chatbotCorpId: "corp1",
      conversationType: "1",
      conversationId: `cid_${from}`,
      msgId: id,
      msgtype: "text",
      robotCode,
      text: { content: text },
      ...extra,
    };
    for (const ws of sockets) ws.send(frame("CALLBACK", { topic: "/v1.0/im/bot/messages/get", messageId: id }, JSON.stringify(msg)));
    return id;
  };

  return {
    clientId,
    clientSecret,
    token,
    robotCode,
    origin: `http://127.0.0.1:${server.port}`,
    calls,
    acks,
    raw,
    issued: () => [...issued],
    usedTickets: () => [...used],
    connected: () => sockets.size > 0,
    openCount: () => openCount,
    sends: () => calls.filter((c) => c.method === "POST" && c.path === "/v1.0/robot/oToMessages/batchSend").map((c) => c.body),
    says,
    /** A SYSTEM ping with an opaque; its answer comes back as the same opaque. */
    ping() {
      const opaque = `op-${++message}`;
      for (const ws of sockets) ws.send(frame("SYSTEM", { topic: "ping", messageId: `m_${message}` }, JSON.stringify({ opaque })));
      return opaque;
    },
    /** A SYSTEM disconnect: the server's way to ask for a fresh ticket, then a close. */
    disconnect() {
      for (const ws of sockets) ws.send(frame("SYSTEM", { topic: "disconnect", messageId: `m_${++message}` }, JSON.stringify({ reason: "load balancing" })));
      setTimeout(() => {
        for (const ws of [...sockets]) ws.close();
      }, 20);
    },
    /** A raw SYSTEM ping via the socket, so the adapter's answer is recorded. */
    failNext(path: string, status: number, body: any) {
      failures.push({ path, status, body });
    },
    flowNext(path: string) {
      failures.push({ path, status: 200, body: { processQueryKey: "", invalidStaffIdList: [], flowControlledStaffIdList: ["staff"] } });
    },
    stop: () => server.stop(true),
  };
}