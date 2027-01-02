// D1127: the home waits on a worker's long work for as long as it says it is getting somewhere; a
// worker from before says nothing and gets the wait it always had.
import { afterEach, expect, test } from "bun:test";
import { isGone } from "@ducter/protocol/src/internal.ts";
import { startCore } from "../src/core.ts";
import { tempDir } from "./helpers.ts";

const stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});

async function pair(answer: (f: any, send: (x: object) => void) => void) {
  const t = tempDir();
  const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, sweepMs: 50 });
  stops.push(t.cleanup, () => core.stop());
  const w = core.devices.redeem(core.devices.createCode({ kind: "worker" }).code, { name: "mac" }) as { token: string; device: { id: string } };
  const ws = new WebSocket(`ws://127.0.0.1:${core.port}/worker`, { headers: { "x-forwarded-for": "203.0.113.9", authorization: `Bearer ${w.token}` } } as any);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (m) => {
    const f = JSON.parse(String(m.data));
    if (f.t === "req") answer(f, (x) => ws.send(JSON.stringify(x)));
  };
  ws.send(JSON.stringify({ t: "hello", name: "mac", os: "darwin", harnesses: [] }));
  while (!core.workers.link(w.device.id)?.online()) await Bun.sleep(5);
  return core.workers.link(w.device.id)!;
}

// Over a second of real time: the socket, the worker's word and the deadline together; a deadline that word doesn't move fails it.
test("word that it is getting somewhere starts the wait again; no word ends it", async () => {
  const told = await pair(async (f, send) => {
    // Word every 50 ms for longer than the wait: a busy machine may hold any one of them back for most of it.
    for (const end = Date.now() + 1100; Date.now() < end; ) await Bun.sleep(50), send({ t: "going", id: f.id });
    send({ t: "res", id: f.id, ok: true, result: "made" });
  });
  expect(await told.call<string>("provision", {}, 800)).toBe("made");
  const quiet = await pair(() => {});
  await expect(quiet.call("provision", {}, 200)).rejects.toThrow("didn't answer provision");
});

test("D1155: a computer that has no such session is heard as that, not as any other refusal", async () => {
  const link = await pair((f, send) => send({ t: "res", id: f.id, ok: false, error: "x", ...(f.op === "send" ? { gone: true } : {}) }));
  const why = (op: string) => link.call(op, {}).then(() => undefined, (e: unknown) => isGone(e));
  expect(await why("send")).toBe(true);
  expect(await why("tune")).toBe(false);
});

test("D1163: a computer's reason comes back as its code, not only its sentence", async () => {
  const link = await pair((f, send) => send({ t: "res", id: f.id, ok: false, error: "a.txt: no such file", ...(f.op === "shown" ? { code: "missing" } : {}) }));
  const code = (op: string) => link.call(op, {}).then(() => undefined, (e: { code?: unknown; message: string }) => [e.code, e.message]);
  expect(await code("shown")).toEqual(["missing", "a.txt: no such file"]);
  expect(await code("other")).toEqual([undefined, "a.txt: no such file"]);
});
