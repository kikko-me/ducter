// Regression tests for explicit send.persona routing and per-stream clientId deduplication
// in packages/core/src/ws.ts (isolated from core.ts so it exercises createWsHandler directly).
import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ServerWebSocket } from "bun";
import type { Bodies, ClientFrame, ServerFrame } from "@ducter/protocol";
import { createRegistry } from "../src/registry.ts";
import { FakeClock } from "../src/clock.ts";
import { openLog } from "../src/log.ts";
import { openPartners } from "../src/partners.ts";
import { createDecisions } from "../src/decisions.ts";
import { createWsHandler, type WsData } from "../src/ws.ts";

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const fn of cleanups.splice(0).reverse()) fn();
});

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "ducter-ws-partner-"));
  const log = openLog({ path: join(dir, "ducter.db"), persona: "default" });
  const partners = openPartners({ dataDir: dir, persona: { id: "default", name: "Default" }, log, on: true });
  const p2 = partners.add({ name: "Health" });
  const p3 = partners.add({ name: "Research" });
  if (!p2.ok || !p3.ok) throw new Error("failed to create test partners");
  const decisions = createDecisions({ log, tasks: createRegistry(log), clock: new FakeClock(Date.now()) });
  const tasks = {
    onHand: () => ({ tasks: [], counts: { needs_you: 0, working: 0, waiting: 0, done_today: 0 }, waiters: [], missed: [] }),
    get: () => undefined,
    list: () => [],
  };
  const core = {
    dataDir: dir,
    persona: { id: "default", name: "Default", identity: "" },
    log,
    tasks,
    decisions,
    media: {
      refs: (ids: string[]) => ids.map((id) => ({ id, mime: "image/jpeg", bytes: 42, w: 100, h: 100, k: "k" })),
      keys: () => ({}),
    },
    runner: { send: async () => ({ delivered: "turn" as const }) },
  };
  const wsHandler = createWsHandler({
    core: core as never,
    decisions,
    partners,
    batchMs: 1,
  });
  cleanups.push(() => {
    wsHandler.stop();
    log.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const frames: ServerFrame[] = [];
  const data: WsData = { live: false, buf: [], onHandDirty: false };
  const fakeWs = {
    data,
    send: (msg: string | Uint8Array) => {
      if (typeof msg === "string") frames.push(JSON.parse(msg) as ServerFrame);
    },
    close: () => {},
  } as unknown as ServerWebSocket<WsData>;
  wsHandler.websocket.open(fakeWs);
  const send = async (f: ClientFrame) => {
    await wsHandler.websocket.message(fakeWs, JSON.stringify(f));
  };
  return { log, partners, send, frames, p2: p2.partner.id, p3: p3.partner.id };
}

describe("ws send persona routing & per-stream clientId dedupe", () => {
  test("send with explicit persona routes to that partner even after socket switched elsewhere", async () => {
    const { log, send, frames, p2 } = setup();
    await send({ t: "hello", persona: p2, client: "web" });
    await send({ t: "hello", client: "web" }); // socket switched to default
    frames.length = 0;

    // Image-only send originally composed in p2 finishes uploading after switching to default.
    await send({ t: "send", persona: p2, text: "", clientId: "cid_img_1", media: ["m_head"] });
    await Bun.sleep(15);

    // Must land in channel:p2, never in default channel.
    const p2Msgs = log.read({ stream: `channel:${p2}`, kinds: ["user_msg"] });
    const defMsgs = log.read({ stream: "channel", kinds: ["user_msg"] });
    expect(p2Msgs).toHaveLength(1);
    expect((p2Msgs[0]!.body as Bodies["user_msg"]).clientId).toBe("cid_img_1");
    expect((p2Msgs[0]!.body as Bodies["user_msg"]).media?.[0]?.id).toBe("m_head");
    expect(defMsgs).toHaveLength(0);

    // Default socket must NOT have received p2's message.
    const echoedOnDefault = frames.filter((f) => f.t === "events" && f.events.some((e) => e.kind === "user_msg"));
    expect(echoedOnDefault).toHaveLength(0);

    // Switching back to p2 and resending the same clientId echoes once without duplicating.
    frames.length = 0;
    await send({ t: "hello", persona: p2, client: "web" });
    await send({ t: "send", persona: p2, text: "", clientId: "cid_img_1", media: ["m_head"] });
    expect(log.read({ stream: `channel:${p2}`, kinds: ["user_msg"] })).toHaveLength(1);
    const echoedOnP2 = frames.flatMap((f) => (f.t === "events" ? f.events : [])).filter((e) => e.kind === "user_msg");
    expect(echoedOnP2.length).toBeGreaterThanOrEqual(1);
    expect((echoedOnP2[0]!.body as Bodies["user_msg"]).clientId).toBe("cid_img_1");
  });

  test("clientId dedupe is scoped per partner stream so one partner never swallows another partner's send", async () => {
    const { log, send, frames, p2, p3 } = setup();
    await send({ t: "hello", persona: p3, client: "web" });
    await send({ t: "send", persona: p3, text: "in p3", clientId: "cid_shared" });
    await Bun.sleep(10);

    // Now on p2, sending the same clientId must NOT be swallowed as a duplicate of p3's seq.
    await send({ t: "hello", persona: p2, client: "web" });
    frames.length = 0;
    await send({ t: "send", persona: p2, text: "in p2", clientId: "cid_shared" });
    await Bun.sleep(15);

    const p2Msgs = log.read({ stream: `channel:${p2}`, kinds: ["user_msg"] });
    expect(p2Msgs).toHaveLength(1);
    expect((p2Msgs[0]!.body as Bodies["user_msg"]).text).toBe("in p2");
    const echoed = frames.flatMap((f) => (f.t === "events" ? f.events : [])).filter((e) => e.kind === "user_msg");
    expect(echoed).toHaveLength(1);
  });

  test("unknown explicit persona is rejected instead of falling back to default partner", async () => {
    const { log, send, frames } = setup();
    await send({ t: "hello", client: "web" });
    frames.length = 0;

    await send({ t: "send", persona: "p_deleted", text: "private note", clientId: "cid_unknown" });
    expect(log.read({ stream: "channel", kinds: ["user_msg"] })).toHaveLength(0);
    expect(frames.some((f) => f.t === "error")).toBe(true);
  });
});
