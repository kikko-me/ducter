// Worker enrollment and presence over a real socket. No tasks are placed (not built yet).
import { afterEach, expect, test } from "bun:test";
import { startCore, type Core } from "../src/core.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

function boot(): Core {
  const t = tempDir();
  const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, sweepMs: 50 });
  stops.push(t.cleanup, () => core.stop());
  return core;
}
const REMOTE = { "x-forwarded-for": "203.0.113.9" };

function open(url: string, headers: Record<string, string>): Promise<{ ws?: WebSocket; frames: any[]; ok: boolean }> {
  return new Promise((resolve) => {
    const frames: any[] = [];
    const ws = new WebSocket(url, { headers } as any);
    ws.onmessage = (m) => frames.push(JSON.parse(String(m.data)));
    ws.onopen = () => resolve({ ws, frames, ok: true });
    ws.onerror = () => resolve({ frames, ok: false });
  });
}
const until = async (cond: () => boolean, ms = 2000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("timeout");
    await Bun.sleep(10);
  }
};

test("a worker token opens /worker, says hello, shows online; client and worker tokens stay in their lanes", async () => {
  const core = boot();
  const base = `ws://127.0.0.1:${core.port}`;
  const worker = core.devices.redeem(core.devices.createCode({ kind: "worker" }).code, { name: "vps-2", platform: "linux" }) as { token: string; device: { id: string } };
  const client = core.devices.redeem(core.devices.createCode().code, { name: "mac" }) as { token: string };

  const w = await open(`${base}/worker`, { ...REMOTE, authorization: `Bearer ${worker.token}` });
  expect(w.ok).toBe(true);
  w.ws!.send(JSON.stringify({ t: "hello", name: "vps-2", os: "linux", arch: "arm64", harnesses: [{ id: "claude-code", installed: true, loggedIn: false }] }));
  await until(() => w.frames.some((f) => f.t === "welcome"));
  expect(w.frames[0]).toMatchObject({ t: "welcome", personaName: "Ducter", deviceId: worker.device.id });

  const online = await (await fetch(`http://127.0.0.1:${core.port}/devices/online`)).json();
  expect(online.workers).toHaveLength(1);
  expect(online.workers[0]).toMatchObject({ deviceId: worker.device.id, name: "vps-2", hello: { os: "linux", harnesses: [{ id: "claude-code" }] } });
  // Presence is local-only information.
  expect((await fetch(`http://127.0.0.1:${core.port}/devices/online`, { headers: { ...REMOTE, authorization: `Bearer ${client.token}` } })).status).toBe(404);

  // A client token can't open /worker; a worker token can't open /ws.
  expect((await fetch(`http://127.0.0.1:${core.port}/worker`, { headers: { ...REMOTE, upgrade: "websocket", authorization: `Bearer ${client.token}` } })).status).toBe(403);
  expect((await fetch(`http://127.0.0.1:${core.port}/ws`, { headers: { ...REMOTE, upgrade: "websocket", authorization: `Bearer ${worker.token}` } })).status).toBe(403);
  // Not even locally without a token: a worker is always a paired device.
  expect((await fetch(`http://127.0.0.1:${core.port}/worker`, { headers: { upgrade: "websocket" } })).status).toBe(403);

  // D1224 (#980): its plain GET says whether a connection with its identity is open (a replaced one stands by on it).
  const live = async () => (await fetch(`http://127.0.0.1:${core.port}/worker`, { headers: { ...REMOTE, authorization: `Bearer ${worker.token}` } })).headers.get("x-ducter-worker-live");
  expect(await live()).toBe("1");
  w.ws!.close();
  await until(() => core.workers.online().length === 0);
  expect(await live()).toBe("0");

  // Revoked: the worker can't come back.
  core.devices.revoke(worker.device.id);
  expect((await open(`${base}/worker`, { ...REMOTE, authorization: `Bearer ${worker.token}` })).ok).toBe(false);
});

test("a worker on this machine (loopback, or an SSH tunnel) joins with its token (soak regression)", async () => {
  // Soak 2026-11-09: a loopback request was "local" before its token was read, so /worker
  // answered 403 and a local or tunnelled worker reconnected forever.
  const core = boot();
  const worker = core.devices.redeem(core.devices.createCode({ kind: "worker" }).code, { name: "here", platform: "darwin" }) as { token: string; device: { id: string } };
  const w = await open(`ws://127.0.0.1:${core.port}/worker`, { authorization: `Bearer ${worker.token}` });
  expect(w.ok).toBe(true);
  w.ws!.send(JSON.stringify({ t: "hello", name: "here", os: "darwin", harnesses: [] }));
  await until(() => core.workers.online().length === 1);
  w.ws!.close();
  // A local caller with a bad token still can't open /worker.
  expect((await fetch(`http://127.0.0.1:${core.port}/worker`, { headers: { upgrade: "websocket", authorization: "Bearer nope" } })).status).toBe(403);
});

test("revoking a device (from another process, the CLI) closes its live sockets: client and worker", async () => {
  const core = boot();
  const base = `ws://127.0.0.1:${core.port}`;
  const pair = (kind: "client" | "worker") => core.devices.redeem(core.devices.createCode({ kind }).code, { name: kind }) as { token: string; device: { id: string } };
  const c = pair("client");
  const w = pair("worker");
  const closes: number[] = [];
  for (const [path, p] of [["/ws", c], ["/worker", w]] as const) {
    const s = await open(`${base}${path}`, { ...REMOTE, authorization: `Bearer ${p.token}` });
    expect(s.ok).toBe(true);
    s.ws!.onclose = (e) => closes.push(e.code);
  }
  const { openDeviceAuth } = await import("../src/auth.ts");
  const cli = openDeviceAuth(core.dataDir);
  cli.revoke(c.device.id);
  cli.revoke(w.device.id);
  cli.close();
  await until(() => closes.length === 2);
  expect(closes).toEqual([4401, 4401]);
});

test("WorkerLink over the real socket: requests, session frames, offline end on close, onOnline on reconnect", async () => {
  const core = boot();
  const base = `ws://127.0.0.1:${core.port}`;
  const w = core.devices.redeem(core.devices.createCode({ kind: "worker" }).code, { name: "vps-2" }) as { token: string; device: { id: string } };
  const connect = async () => {
    const s = await open(`${base}/worker`, { ...REMOTE, authorization: `Bearer ${w.token}` });
    s.ws!.onmessage = (m) => {
      const f = JSON.parse(String(m.data));
      s.frames.push(f);
      if (f.t === "req") {
        s.ws!.send(JSON.stringify({ t: "res", id: f.id, ok: true, result: { echo: f.op, key: f.args.key } }));
        s.ws!.send(JSON.stringify({ t: "ev", key: f.args.key, ev: { role: "assistant", text: "hi" }, busy: true, sessionId: "s1" }));
      }
    };
    s.ws!.send(JSON.stringify({ t: "hello", name: "vps-2", host: "box-2.local", scratch: "/d/scratch", harnesses: [{ id: "claude-code", installed: true, loggedIn: true }] }));
    return s;
  };
  const link = core.workers.link("vps-2")!;
  expect(link.online()).toBe(false);
  await expect(link.call("plan", {})).rejects.toThrow("vps-2 is not connected");

  let s = await connect();
  await until(() => link.online());
  expect(core.workers.list()).toEqual([{ id: w.device.id, name: "vps-2", online: true, host: "box-2.local", scratch: "/d/scratch", harnesses: [{ id: "claude-code", installed: true, loggedIn: true }] }]);
  const frames: any[] = [];
  link.onSession("k1", (f) => frames.push(f));
  expect(await link.call("start", { key: "k1" })).toEqual({ echo: "start", key: "k1" });
  await until(() => frames.length === 1);
  expect(frames[0]).toMatchObject({ t: "ev", key: "k1", busy: true, sessionId: "s1" });

  let back = 0;
  link.onOnline(() => back++);
  s.ws!.close();
  await until(() => frames.length === 2);
  // D293: held for the worker's grace first; a worker from before D293 says no held sessions in
  // its hello, so they end then.
  expect(frames[1]).toMatchObject({ t: "away", key: "k1" });
  expect(link.online()).toBe(false);
  s = await connect();
  await until(() => back === 1);
  await until(() => frames.length === 3);
  expect(frames[2]).toMatchObject({ t: "end", key: "k1", offline: true });
  s.ws!.close();
});

test("fencing: a worker back with a session no task here listens for (the task moved on while it was away) is told to close it; the one still listened for carries on", async () => {
  const core = boot();
  const w = core.devices.redeem(core.devices.createCode({ kind: "worker" }).code, { name: "vps-2" }) as { token: string };
  const connect = async (held?: string[]) => {
    const s = await open(`ws://127.0.0.1:${core.port}/worker`, { ...REMOTE, authorization: `Bearer ${w.token}` });
    s.ws!.onmessage = (m) => {
      const f = JSON.parse(String(m.data));
      s.frames.push(f);
      if (f.t === "req" && f.op === "start") s.ws!.send(JSON.stringify({ t: "res", id: f.id, ok: true, result: {} }));
      if (f.t === "req" && f.op === "close") s.ws!.send(JSON.stringify({ t: "res", id: f.id, ok: true, result: null }));
    };
    s.ws!.send(JSON.stringify({ t: "hello", name: "vps-2", harnesses: [], ...(held ? { held } : {}) }));
    return s;
  };
  const link = core.workers.link("vps-2")!;
  let s = await connect();
  await until(() => link.online());
  const frames: any[] = [];
  const offOld = link.onSession("old", (f) => frames.push(f));
  link.onSession("kept", (f) => frames.push(f));
  // The worker drops; meanwhile the task that ran "old" moved elsewhere and let it go (runner close: off()).
  s.ws!.close();
  await until(() => frames.filter((f) => f.t === "away").length === 2);
  offOld();
  s = await connect(["old", "kept"]);
  await until(() => s.frames.some((f) => f.t === "req" && f.op === "close"));
  await Bun.sleep(30);
  expect(s.frames.filter((f) => f.t === "req" && f.op === "close").map((f) => f.args.key)).toEqual(["old"]);
  expect(frames.at(-1)).toMatchObject({ t: "back", key: "kept" });
  s.ws!.close();
});

test("a worker's hello can't take another worker's name (and its tasks)", async () => {
  const core = boot();
  const pair = (name: string) => core.devices.redeem(core.devices.createCode({ kind: "worker" }).code, { name }) as { token: string; device: { id: string } };
  const a = pair("vps-a");
  const b = pair("vps-b");
  for (const [p, claim] of [[b, "vps-b"], [a, "vps-b"]] as const) {
    const s = await open(`ws://127.0.0.1:${core.port}/worker`, { ...REMOTE, authorization: `Bearer ${p.token}` });
    stops.push(() => s.ws!.close());
    s.ws!.send(JSON.stringify({ t: "hello", name: claim }));
    await until(() => s.frames.some((f) => f.t === "welcome"));
  }
  expect(core.workers.link("vps-b")!.id).toBe(b.device.id);
  expect(core.workers.link("vps-a")!.name).toBe("vps-a");
  expect(core.workers.list().map((w) => w.name).sort()).toEqual(["vps-a", "vps-b"]);
});

test("a disconnected (revoked) worker still resolves, never online: its tasks don't fall back to this machine", () => {
  const core = boot();
  const w = core.devices.redeem(core.devices.createCode({ kind: "worker" }).code, { name: "vps-2" }) as { device: { id: string } };
  core.devices.revoke(w.device.id);
  const link = core.workers.link("vps-2");
  expect(link?.id).toBe(w.device.id);
  expect(link!.online()).toBe(false);
  // A client device with that name is still not a worker.
  core.devices.redeem(core.devices.createCode().code, { name: "mac" });
  expect(core.workers.link("mac")).toBeUndefined();
});

// D227: the home tells a reconnect (the same worker process) from a restart (another one), so an
// agent update the restart cut off is judged at once instead of waiting 45 min.
test("a hello says whether the worker restarted since the last one: its boot id, or (before D227) another version", async () => {
  const { createWorkers } = await import("../src/workers.ts");
  const seen: { restarted: boolean; boot?: string }[] = [];
  const workers = createWorkers({ personaName: () => "Ducter", onHello: (_id, _name, h, o) => seen.push({ restarted: o.restarted, ...(h.boot ? { boot: h.boot } : {}) }) });
  const device = { id: "mac", name: "Macbook Pro M3", kind: "worker" } as any;
  const sock = () => ({ data: { worker: true, device, since: new Date().toISOString() }, send: () => {}, close: () => {} }) as any;
  const hello = (h: object) => {
    const ws = sock();
    workers.websocket.open(ws);
    workers.websocket.message(ws, JSON.stringify({ t: "hello", ...h }));
    workers.websocket.close(ws);
  };
  hello({ version: "0.0.32", boot: "b1" }); // first seen: nothing to compare with
  hello({ version: "0.0.32", boot: "b1" }); // the same process, back after a dropped socket
  hello({ version: "0.0.32", boot: "b2" }); // another process
  hello({ version: "0.0.32" }); // an older worker: no boot id, same version
  hello({ version: "0.0.33" }); // ...that restarted into another version
  hello({ version: "0.0.34", boot: "b3" }); // the first hello with a boot id after one without: its version says
  expect(seen.map((x) => x.restarted)).toEqual([false, false, true, false, true, true]);
});

test("D1100: the numbered link: a frame that comes twice is taken once, sessions go on past any cut, and a request with an effect is asked again under its id while a read fails at once", async () => {
  const core = boot();
  const w = core.devices.redeem(core.devices.createCode({ kind: "worker" }).code, { name: "vps-3" }) as { token: string; device: { id: string } };
  const connect = async (held: string[]) => {
    const s = await open(`ws://127.0.0.1:${core.port}/worker`, { ...REMOTE, authorization: `Bearer ${w.token}` });
    s.ws!.send(JSON.stringify({ t: "hello", name: "vps-3", link: 2, held, ...(held.length ? { life: true } : {}) }));
    return s;
  };
  const link = core.workers.link("vps-3")!;
  let s = await connect([]);
  await until(() => link.online());
  expect(link.numbered!()).toBe(true);
  expect(link.life!()).toBe(false); // D1253: one that doesn't say so passes no life on
  const got: any[] = [];
  link.onSession("k1", (f) => got.push(f), 4);
  await until(() => s.frames.some((f) => f.t === "from"));
  expect(s.frames.find((f) => f.t === "from")).toEqual({ t: "from", key: "k1", n: 4 });
  const say = (n: number) => s.ws!.send(JSON.stringify({ t: "ev", key: "k1", n, ev: { role: "assistant", text: String(n) }, busy: true }));
  for (const n of [4, 5, 5, 6]) say(n);
  await until(() => got.length === 2);
  expect(got.map((f) => f.n)).toEqual([5, 6]);
  link.ack!("k1", 6);
  await until(() => s.frames.some((f) => f.t === "ack"));
  expect(s.frames.find((f) => f.t === "ack")).toEqual({ t: "ack", key: "k1", n: 6 });

  const merge = link.call("merge", {});
  const read = link.call("shown", {}).catch((e) => e);
  await until(() => s.frames.filter((f) => f.t === "req").length === 2);
  const id = s.frames.find((f) => f.op === "merge").id;
  s.ws!.close();
  expect(await read).toMatchObject({ offline: true });
  await until(() => got.length === 3);
  expect(got[2]).toMatchObject({ t: "away" });
  s = await connect(["k1", "stranger"]);
  await until(() => s.frames.filter((f) => f.t === "req").length === 1);
  expect(s.frames.find((f) => f.t === "req")).toMatchObject({ id, op: "merge" }); // "stranger" waits: this home just started
  expect(s.frames.find((f) => f.t === "from")).toEqual({ t: "from", key: "k1", n: 6 });
  s.ws!.send(JSON.stringify({ t: "res", id, ok: true, result: "merged" }));
  expect(await merge).toBe("merged");
  await until(() => s.frames.some((f) => f.t === "got"));
  expect(got.map((f) => f.t)).toEqual(["ev", "ev", "away", "back"]);

  // Its computer restarted in the middle: said as it is, never "not connected" alone.
  const second = link.call("merge", {}).catch((e) => e);
  await until(() => s.frames.filter((f) => f.op === "merge").length === 2);
  s.ws!.send(JSON.stringify({ t: "res", id: s.frames.filter((f) => f.op === "merge")[1].id, ok: false, interrupted: true, error: "unknown" }));
  expect(await second).toMatchObject({ offline: true, interrupted: true });
  s.ws!.close();
});

test("D1100: a tool call from another computer asked again under its id gets the first answer, and runs once", async () => {
  const core = boot();
  let runs = 0;
  core.mcp.register("task", "count_me", "counts", { type: "object", properties: {} }, async () => {
    await Bun.sleep(50);
    return { runs: ++runs };
  });
  const c = core.mcp.configFor({ taskId: "tsk1" }) as { url: string; headers: Record<string, string> };
  const call = (id: string) =>
    fetch(`http://127.0.0.1:${core.port}/mcp`, { method: "POST", headers: { ...c.headers, "X-Ducter-Call": id, "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "count_me", arguments: {} } }) }).then((r) => r.json() as any);
  const both = await Promise.all([call("one"), call("one")]);
  const later = await call("one");
  for (const r of [...both, later]) expect(r.result.content[0].text).toBe('{"runs":1}');
  expect((await call("two")).result.content[0].text).toBe('{"runs":2}');
});
