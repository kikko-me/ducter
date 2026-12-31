// D687 (research/252): a local stand-in for WeCom's smart-bot long connection (only the
// frames the adapter sends), so the adapter and the hub are tested without an enterprise or a
// real bot. WebSocket only: Bun.serve on port 0, JSON text frames, `aibot_subscribe` answered.
//
// The refusal code in `failSubscribe` (40001) is made up and named as such: research/252 §2.2
// could not read WeCom's real error codes beyond errcode 0.
import type { ServerWebSocket } from "bun";

export function fakeWecom(o: { botId?: string; secret?: string } = {}) {
  const botId = o.botId ?? "bot_fake_wecom_1";
  const secret = o.secret ?? "wecom-secret-123456";
  const sockets = new Set<ServerWebSocket<unknown>>();
  const sent: { req_id?: string; body: Record<string, any> }[] = [];
  let seq = 0;
  let pings = 0;
  let subscribes = 0;
  let sendFailure: { errcode: number; errmsg: string } | undefined;
  let subscribeFailure: { errcode: number; errmsg: string } | undefined;
  const json = (x: unknown) => JSON.stringify(x);

  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1", // on all addresses, another program holding 127.0.0.1 on that port would answer instead
    fetch(req, srv) {
      const url = new URL(req.url);
      if (url.pathname === "/connect") return srv.upgrade(req, { data: {} }) ? undefined : new Response("no", { status: 400 });
      return new Response("no", { status: 404 });
    },
    websocket: {
      open(ws) {
        sockets.add(ws);
      },
      message(ws, m) {
        let frame: { cmd?: string; headers?: { req_id?: string }; body?: Record<string, any> };
        try {
          frame = JSON.parse(String(m)) as typeof frame;
        } catch {
          return;
        }
        const req = frame.headers?.req_id;
        const reply = (errcode: number, errmsg: string) => ws.send(json({ headers: { req_id: req }, errcode, ...(errmsg ? { errmsg } : {}) }));
        if (frame.cmd === "aibot_subscribe") {
          subscribes++;
          const b = frame.body ?? {};
          if (subscribeFailure) return reply(subscribeFailure.errcode, subscribeFailure.errmsg);
          if (b.bot_id !== botId || b.secret !== secret) return reply(40001, "invalid bot_id or secret (made up)");
          return reply(0, "ok");
        }
        if (frame.cmd === "ping") {
          pings++;
          return reply(0, "ok");
        }
        if (frame.cmd === "aibot_send_msg") {
          sent.push({ ...(req ? { req_id: req } : {}), body: frame.body ?? {} });
          if (sendFailure) return reply(sendFailure.errcode, sendFailure.errmsg);
          return reply(0, "ok");
        }
        return reply(40004, `unknown cmd ${frame.cmd ?? ""} (made up)`);
      },
      close(ws) {
        sockets.delete(ws);
      },
    },
  });

  const frame = (cmd: string, body: Record<string, any>) => json({ cmd, headers: { req_id: `srv-${++seq}` }, body });

  return {
    botId,
    secret,
    url: `ws://127.0.0.1:${server.port}/connect`,
    connected: () => sockets.size > 0,
    sockets: () => sockets.size,
    subscribes: () => subscribes,
    pings: () => pings,
    sends: () => sent,
    lastSend: () => sent.at(-1)?.body,
    /** A direct message from a WeCom user, as aibot_msg_callback carries it (no sender name). */
    says(from: string, text: string, extra: Record<string, unknown> = {}) {
      const id = extra.msgid ? String(extra.msgid) : `wc_msg_${++seq}`;
      const body = {
        msgid: id,
        aibotid: botId,
        chattype: "single",
        from: { userid: from },
        msgtype: "text",
        text: { content: text },
        ...extra,
      };
      for (const ws of sockets) ws.send(frame("aibot_msg_callback", body));
      return id;
    },
    /** A raw push, for a mixed or voice body. */
    push(body: Record<string, any>) {
      const id = body.msgid ? String(body.msgid) : `wc_msg_${++seq}`;
      for (const ws of sockets) ws.send(frame("aibot_msg_callback", { msgid: id, aibotid: botId, chattype: "single", ...body }));
      return id;
    },
    /** An event callback (enter_chat, template_card_event, …). */
    event(type: string) {
      for (const ws of sockets) ws.send(frame("aibot_event_callback", { event: { eventtype: type } }));
    },
    /** Another connection subscribed: the server tells this one and closes it. */
    kick() {
      for (const ws of sockets) ws.send(frame("aibot_event_callback", { event: { eventtype: "disconnected_event" } }));
      setTimeout(() => {
        for (const ws of [...sockets]) ws.close();
      }, 20);
    },
    /** A plain close: no kick, so the adapter must reconnect and subscribe again. */
    drop() {
      for (const ws of [...sockets]) ws.close();
    },
    /** The next subscribe is refused (a made-up 40001, named as such). */
    failSubscribe(errcode = 40001, errmsg = "invalid bot_id or secret (made up)") {
      subscribeFailure = { errcode, errmsg };
    },
    /** The next send answers a non-zero errcode (made up). */
    failSend(errcode = 40009, errmsg = "send refused (made up)") {
      sendFailure = { errcode, errmsg };
    },
    stop: () => server.stop(true),
  };
}