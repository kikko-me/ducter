// D1232: a night's update with the real home, runner and worker socket: a turn going on anywhere holds
// it, on another computer or in a session of its own process no less (design/box.md).
import { afterEach, expect, test } from "bun:test";
import type { HarnessPort, Partner } from "@ducter/protocol/src/internal.ts";
import { createRunner } from "../../runner/src/index.ts";
import { startCore } from "../src/core.ts";
import { realSys } from "../src/update.ts";
import { fromNoon, tempDir } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

function boot(version: string, session?: object, restart?: () => void) {
  const t = tempDir();
  const core = startCore({
    dataDir: t.dir,
    port: 0,
    batchMs: 5,
    deviceProbes: { cua: async () => ({ missing: "test" }), native: async () => undefined, harnesses: async () => [], kind: async () => "server" },
    update: {
      sys: { ...realSys, now: fromNoon() },
      fetch: async () => new Response(JSON.stringify({ tag_name: "v0.0.32" })),
      how: "self", version, autoEveryMs: 0, graceMs: 20,
      run: async (i) => {
        const f = await i.settle?.();
        if (f) return f;
        restart?.();
        return { ok: true, restarting: true, target: "/x" };
      },
    },
    agents: { autoEveryMs: 0 },
    updateAll: { tickMs: 20, nightEveryMs: 40 },
  });
  stops.push(t.cleanup, () => core.stop());
  core.setPartner({ onTrigger: () => {} } as Partner);
  const start = async () => {
    if (!session) throw new Error("not here");
    return session;
  };
  const runner = createRunner(core, { harness: { start, available: async () => [] } as unknown as HarnessPort, parkIdleMs: 0 });
  core.setRunner(runner);
  stops.push(() => runner.dispose());
  const night = () => core.settings.set({ autoUpdate: true, quiet: { start: "00:00", end: "23:59", tz: "UTC" } } as never);
  return { core, runner, night };
}
const until = async (what: string, ok: () => unknown) => {
  for (let i = 0; i < 300 && !ok(); i++) await Bun.sleep(10);
  if (!ok()) throw new Error(`never: ${what}`);
};

test("a turn in a session of its own process holds the home's restart; when it is over the night goes on", async () => {
  let busy = false;
  let restarts = 0;
  let wake = () => {};
  const said: object[] = [];
  const session = {
    id: "s1", linkKey: "k1", canSteer: true, busy: () => busy,
    send: async () => void (busy = true),
    interrupt: async () => {}, close: async () => {},
    async *events() {
      for (;;) {
        while (said.length) yield said.shift();
        await new Promise<void>((r) => (wake = r));
      }
    },
  };
  const { core, runner, night } = boot("0.0.31", session, () => restarts++);
  const { taskId } = await runner.openTask({ persona: "default", title: "t", brief: "b", harness: "claude-code" });
  await runner.whenStarted(taskId);
  await core.release.check(true);
  night();
  await Bun.sleep(300);
  expect(busy).toBe(true);
  expect(core.updateAll.plan()).toBeUndefined();
  await runner.drop(taskId);
  await until("the night's update", () => restarts === 1);
});

test("a turn on another computer holds that computer's update, whoever's process it is in", async () => {
  const { core, runner, night } = boot("0.0.32"); // the home is new already
  const w = core.devices.redeem(core.devices.createCode({ kind: "worker" }).code, { name: "winbook", platform: "windows-x64" }) as { token: string };
  const ws = new WebSocket(`ws://127.0.0.1:${core.port}/worker`, { headers: { "x-forwarded-for": "203.0.113.9", authorization: `Bearer ${w.token}` } } as never);
  await new Promise<void>((r) => (ws.onopen = () => r()));
  const ops: { op: string; args?: { night?: boolean } }[] = [];
  const answers: Record<string, object> = { start: { canSteer: true }, send: { busy: true, since: 0 }, plan: { place: { kind: "none", device: "winbook" }, cwd: "C:/x" }, provision: { cwd: "C:/x" }, update: { ok: true } };
  ws.onmessage = (m) => {
    const f = JSON.parse(String(m.data));
    if (f.t !== "req") return;
    ops.push(f);
    ws.send(JSON.stringify({ t: "res", id: f.id, ok: true, result: answers[f.op] ?? {} }));
  };
  const did = (op: string) => ops.some((x) => x.op === op);
  ws.send(JSON.stringify({ t: "hello", name: "winbook", os: "win32", arch: "x64", version: "0.0.31", how: "self", boot: "b1", link: 2, held: [], harnesses: [{ id: "claude-code", installed: true, loggedIn: true }] }));
  await until("it is here", () => core.devices.list().some((d) => d.name === "winbook"));
  await Bun.sleep(100);
  await core.release.check(true);
  const { taskId } = await runner.openTask({ persona: "default", title: "t", brief: "b", harness: "claude-code", place: { kind: "none", device: "winbook" } });
  await until("its turn", () => did("send"));
  expect(core.tasks.get(taskId)!.attention).toBe("working");
  night();
  await Bun.sleep(300);
  expect(did("update")).toBe(false);
  await runner.drop(taskId);
  await until("its update", () => did("update"));
  expect(ops.find((x) => x.op === "update")!.args?.night).toBe(true); // it looks once more itself, before it restarts
});
