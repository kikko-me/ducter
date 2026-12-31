// D1281: a new session of the partner's doesn't wait for the old one's process to be gone, and the old one can do nothing any more.
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Bodies } from "../../protocol/src/index.ts";
import { startCore } from "../../core/src/index.ts";
import { createPartner } from "../src/partner.ts";
import { fakeRunner, type FakeSession } from "./fakes.ts";

const spoken = "Noted.";
const clientOf = async (s: FakeSession) => {
  const cfg = s.spec.mcp[0] as { url: string; headers: Record<string, string> };
  const c = new Client({ name: "agent", version: "0" });
  await c.connect(new StreamableHTTPClientTransport(new URL(cfg.url), { requestInit: { headers: cfg.headers } }));
  return c;
};

test("the next message goes to the new session at once; what the old one still asks for is refused, what it says is not read, its use is counted once", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ducter-let-go-"));
  const core = startCore({ dataDir: dir, port: 0, batchMs: 5, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "server" } });
  const used = { inputTokens: 10, contextTokens: 90_000, turn: { input: 10, output: 2 } };
  const fr = fakeRunner(async (_i, s) => {
    s.say(spoken);
    s.emit({ role: "system", turnEnd: true, usage: used });
  });
  const partner = createPartner(core, fr.runner, { harness: "claude-code", prewarm: false, bridge: null, spine: false, persistState: false, recutTokens: 1_000, onError: (e) => { throw e; } });
  core.setRunner(fr.runner);
  core.setPartner(partner);
  let gone = () => {};
  const say = async (text: string) => {
    partner.onTrigger(core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } }));
    await partner.idle();
  };
  try {
    await say("first");
    const old = fr.sessions[0]!;
    const dying = new Promise<void>((r) => (gone = r));
    old.close = () => dying; // its process takes its time
    const mid = await clientOf(old);
    const works = await mid.callTool({ name: "log_read", arguments: { stream: "channel" } });
    expect([works.isError ?? false, works.isError ? works.content : ""]).toEqual([false, ""]); // while it is the one, it works
    await say("second");
    expect(fr.sessions).toHaveLength(2);
    expect(fr.sessions[1]!.inputs[0]).toContain("second");

    const head = core.log.head();
    for (const c of [mid, await clientOf(old)])
      for (const [name, args] of [["log_read", { stream: "channel" }], ["task_open", { title: "Late", brief: "Something it had meant to do", project: "" }], ["memory_add", { title: "x", content: "y" }]] as const) {
        const r = await c.callTool({ name, arguments: args });
        expect(r.isError).toBe(true);
        expect(JSON.stringify(r.content)).toContain("goes on in another session");
      }
    old.say("Late words.");
    old.emit({ role: "system", turnEnd: true, usage: used });
    await Bun.sleep(20);
    expect(core.log.head()).toBe(head);
    expect(fr.opened).toEqual([]);
    expect((await (await clientOf(fr.sessions[1]!)).callTool({ name: "log_read", arguments: { stream: "channel" } })).isError).toBeFalsy();
    const events = core.log.read({ limit: 1_000 });
    expect(events.filter((e) => e.kind === "partner_session" && (e.body as Bodies["partner_session"]).event === "turn_used")).toHaveLength(2);
    expect(events.filter((e) => e.kind === "ai_msg").map((e) => (e.body as Bodies["ai_msg"]).text)).toEqual([spoken, spoken]);

    // Closing down (and an agent's update in place) does wait: no process of the partner's is left behind.
    const closing = partner.close().then(() => "closed");
    expect(await Promise.race([closing, Bun.sleep(100).then(() => "waits")])).toBe("waits");
    gone();
    expect(await closing).toBe("closed");
  } finally {
    gone();
    await core.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an agent just switched away from is updated in place only once its old process is gone (D1281)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ducter-d1281-"));
  const core = startCore({ dataDir: dir, port: 0, batchMs: 5, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "server" } });
  const fr = fakeRunner(async (_i, s) => (s.say("Noted."), s.end()));
  const opts: { harness: "codex" | "claude-code" } & Record<string, unknown> = { harness: "codex", prewarm: false, bridge: null, spine: false, persistState: false, onError: () => {} };
  const partner = createPartner(core, fr.runner, opts);
  core.setRunner(fr.runner);
  core.setPartner(partner);
  const say = async (text: string) => (partner.onTrigger(core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } })), await partner.idle());
  let gone = () => {};
  try {
    await say("first");
    fr.sessions[0]!.close = () => new Promise<void>((r) => (gone = r));
    opts.harness = "claude-code";
    await say("second");
    expect(fr.sessions.map((s) => s.spec.harness)).toEqual(["codex", "claude-code"]);
    const other = partner.dropIdleHarness!("pi").then(() => "nothing to wait for");
    const mine = partner.dropIdleHarness!("codex").then(() => "updated");
    expect(await other).toBe("nothing to wait for");
    expect(await Promise.race([mine, Bun.sleep(100).then(() => "waits")])).toBe("waits");
    gone();
    expect(await mine).toBe("updated");
  } finally {
    gone();
    await core.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});
