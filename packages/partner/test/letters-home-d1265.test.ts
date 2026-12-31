// D1265 on a real home (its Log, its socket, its folder's states), with a fake Mem: what the partner knows of
// waiting letters reaches the clients' 撤回 / Take back, and a folder that let go and was taken over knows
// that its letters may have gone.
import { afterEach, expect, test } from "bun:test";
import type { Bodies, ServerFrame } from "@ducter/protocol";
import { startCore } from "../../core/src/core.ts";
import { hold, letGo, takeOver } from "../../core/src/move-state.ts";
import { tempDir } from "../../core/test/helpers.ts";
import { foldOut } from "../src/bridge-out.ts";
import { createPartner, type BridgeClient } from "../src/index.ts";
import { fakeMemory, fakeRunner } from "./fakes.ts";

const stops: (() => unknown)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});

test("a waiting letter is taken back from its row; after the folder was taken over, one that waited is unknown, never sent", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  let down = true;
  const arrived: string[] = [];
  const no = { ok: false as const, reason: "unavailable" as const, message: "500" };
  const bridge: BridgeClient = {
    check: async () => (down ? no : { ok: true, messages: [] }),
    outbox: async () => (down ? no : { ok: true, complete: true, ops: [] }),
    reply: async (_id, text) => (arrived.push(text), { ok: true, messageId: `m${arrived.length}` }),
    send: async (_c, text) => (arrived.push(text), { ok: true, messageId: `m${arrived.length}` }),
    contacts: async () => ({ ok: true, contacts: [], more: false }),
  };
  const start = async () => {
    const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, update: { autoEveryMs: 0 } });
    const partner = createPartner(core, fakeRunner((_i, s) => s.end()).runner, { persistState: false, settleMs: 0, onError: () => {}, memory: fakeMemory([]).memory, bridge, bridgeIntervalMs: 0, bridgeRecoverMs: 0, bridgeStartMark: false });
    core.setPartner(partner);
    const state = (id: string) => foldOut(core.log.read({ stream: "channel", kinds: ["bridge_msg"], limit: 500 })).get(id)?.state;
    return { core, partner, state, stop: async () => (await partner.close(), await core.stop()) };
  };
  let h = await start();
  const wait = (opId: string, text: string) => h.core.log.append({ stream: "channel", origin: "partner", kind: "bridge_msg", body: { direction: "out", messageId: "", to: "codex", agent: "codex", text, contact: "ct-codex", opId, request: `rq-${opId}`, state: "waiting" } as Bodies["bridge_msg"] });
  wait("bo_1", "one");
  wait("bo_2", "two");
  const frames: ServerFrame[] = [];
  const ws = new WebSocket(h.core.url);
  ws.onmessage = (m) => frames.push(JSON.parse(String(m.data)));
  await new Promise<void>((res, rej) => ((ws.onopen = () => res()), (ws.onerror = rej)));
  ws.send(JSON.stringify({ t: "hello" }));
  const answer = async (clientId: string) => {
    ws.send(JSON.stringify({ t: "letter_take_back", id: "bo_1", clientId }));
    for (let i = 0; i < 400; i++) {
      const hit = frames.find((f) => f.t === "action_result" && f.clientId === clientId);
      if (hit) return hit;
      await Bun.sleep(5);
    }
    throw new Error("no answer");
  };
  expect(await answer("c1")).toMatchObject({ ok: true, action: "take_back" });
  expect(h.state("bo_1")).toBe("failed");
  expect(await answer("c2")).toMatchObject({ ok: false });
  ws.close();
  await h.stop();

  hold(t.dir, 1);
  letGo(t.dir); // the one it moved to ran from here on
  takeOver(t.dir);
  down = false;
  h = await start();
  stops.push(h.stop);
  await h.partner.checkBridge();
  expect(h.state("bo_2")).toBe("unconfirmed");
  wait("bo_3", "three"); // written since: this home's own
  await h.partner.checkBridge();
  expect(h.state("bo_3")).toBe("sent");
  expect(arrived).toEqual(["three"]);
}, 20_000);
