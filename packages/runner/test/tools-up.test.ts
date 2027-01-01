// D985 (hel 2026-12-10, task ig2cumi2): the first Codex session the author's Mac
// started after its worker updated itself came up without Ducter's own MCP server. The model said
// it had no report_to_main and no thread reply, ended its turn, and the Auto's Slack thread heard
// nothing after 「这件我接了」. Codex starts a thread even when a server fails to start
// (`mcpServer/startupStatus/updated` "failed"), so the guard is Codex's own `required`: a task's
// session has Ducter's server up or its start fails; the runner starts it once more after a short
// wait, and a second refusal is the start's failure, said with `cant.tools` (never run blind).
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { scriptedRuntime } from "@botiverse/oar/testing";
import type { Bodies } from "@ducter/protocol";
import type { HarnessPort, SessionSpec } from "@ducter/protocol/src/internal.ts";
import { adaptSpec, CODEX_OWN_STARTUP_S, codexOwnServers, createOarHarnessPort, toolsDown } from "../src/oar.ts";
import { createRunner, registerTaskTools } from "../src/index.ts";
import { createFakeCore, type FakeCore } from "./fake-core.ts";

/** Codex 0.175's own refusal when a required server didn't come up (VERIFIED with a dead URL). */
const REFUSAL =
  "error creating thread: Fatal error: Failed to initialize session: required MCP servers failed to initialize: ducter: handshaking with MCP server failed: Send message error Transport [codex_rmcp_client] error: Client error: HTTP status client error (401 Unauthorized)";

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "ducter-tools-up-"));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const taskSpec = (over: Partial<SessionSpec> = {}): SessionSpec => ({
  harness: "codex",
  cwd: dir,
  mcp: [{ name: "ducter", url: "http://127.0.0.1:7/mcp", headers: { Authorization: "Bearer dtk.not-a-real-token" } }],
  permissionMode: "bypass",
  keepNativeTools: true,
  requireOwnTools: true,
  ...over,
});

describe("Ducter's own server is required in a task's Codex session", () => {
  test("through OAR's thread config: marked as the host's server, which OAR makes required, with the 120 s start our patch gives it", () => {
    const a = adaptSpec(taskSpec(), { dataDir: dir, env: { CODEX_HOME: join(dir, "none") } });
    const own = a.options.mcpServers!.find((m) => m.name === "ducter")!;
    expect(own).toMatchObject({ origin: "serveMcpTools" });
    // Not exported, so read where it is written; the live test below runs it through the real Codex.
    const open = readFileSync(join(dirname(Bun.resolveSync("@botiverse/oar", import.meta.dir)), "runtimes/codex/open.js"), "utf8");
    expect(open).toContain(`server.origin === "serveMcpTools" ? { required: true, startup_timeout_sec: ${CODEX_OWN_STARTUP_S} }`);
  });

  test("under the clean setup (D512's launch table): required = true there", () => {
    const a = adaptSpec(taskSpec({ isolateUserConfig: true }), { dataDir: dir, env: { CODEX_HOME: join(dir, "none") } });
    const table = a.options.launchArgs!.find((x) => x.startsWith("mcp_servers={"))!;
    expect(table).toContain("required = true");
    expect(table).toContain("startup_timeout_sec = 120");
    expect(codexOwnServers([{ name: "ducter", url: "http://x/mcp" }]).args.join(" ")).not.toContain("required");
  });

  test("a session that didn't ask for it (the partner, a one-shot) is left as it was", () => {
    const a = adaptSpec(taskSpec({ requireOwnTools: undefined }), { dataDir: dir, env: { CODEX_HOME: join(dir, "none") } });
    expect(a.options.mcpServers!.find((m) => m.name === "ducter")).not.toHaveProperty("origin");
  });

  test("Codex's refusal is read as that, and nothing else is", () => {
    expect(toolsDown(REFUSAL)).toBe(true);
    expect(toolsDown("harness codex is not installed")).toBe(false);
    expect(toolsDown("401 Unauthorized: invalid credentials")).toBe(false);
  });

  // The real Codex, on a scratch CODEX_HOME whose provider is a closed port (no model is ever
  // called): Ducter's server at a dead address. Before the fix the session started blind.
  const codex = Bun.which("codex");
  test.skipIf(!codex)(
    "with Codex installed: a dead Ducter server fails the start instead of a session without its tools",
    async () => {
      const home = join(dir, "codex-home");
      mkdirSync(home, { recursive: true });
      writeFileSync(join(home, "config.toml"), 'model = "gpt-5"\nmodel_provider = "fake"\n[model_providers.fake]\nname = "fake"\nbase_url = "http://127.0.0.1:9/v1"\nwire_api = "responses"\n');
      mkdirSync(join(dir, "cwd"), { recursive: true });
      const port = createOarHarnessPort({ dataDir: join(dir, "data"), env: { CODEX_HOME: home } });
      const err = await port.start(taskSpec({ cwd: join(dir, "cwd"), mcp: [{ name: "ducter", url: "http://127.0.0.1:1/mcp", headers: {} }] })).then(
        async (s) => (await s.close(), undefined),
        (e: Error) => e,
      );
      expect(err).toBeInstanceOf(Error);
      expect(toolsDown(err!.message)).toBe(true);
    },
    90_000,
  );
});

describe("the runner: once more, then the start's failure, never a blind run", () => {
  let core: FakeCore;
  beforeEach(() => {
    core = createFakeCore(join(dir, `data-${Math.random().toString(36).slice(2)}`));
    registerTaskTools(core);
  });
  afterEach(() => {});

  /** An OAR port whose first `refuse` starts are Codex's refusal, then a real (scripted) session. */
  function port(refuse: number): HarnessPort & { starts: SessionSpec[] } {
    const real = createOarHarnessPort({ loadRuntime: async () => scriptedRuntime({ id: "codex", turn: async () => {} }) });
    const starts: SessionSpec[] = [];
    return {
      ...real,
      starts,
      async start(spec) {
        starts.push(spec);
        if (starts.length <= refuse) throw new Error(REFUSAL);
        return real.start(spec);
      },
    };
  }
  const open = (runner: ReturnType<typeof createRunner>) =>
    runner.openTask({ persona: "p1", title: "Cut the Mem release", brief: "the brief", harness: "codex", place: { kind: "none", device: "local" } });
  const states = () => core.events.filter((e) => e.kind === "task_state").map((e) => e.body as Bodies["task_state"]);
  const said = () => core.events.filter((e) => e.kind === "task_event").map((e) => (e.body as Bodies["task_event"]).text ?? "");

  test("refused once: started once more after the wait, and the task works", async () => {
    const h = port(1);
    const runner = createRunner(core, { harness: h, toolsRetryMs: 5 });
    const card = await open(runner);
    await runner.whenStarted(card.taskId);
    expect(h.starts.length).toBe(2);
    expect(h.starts[0]!.requireOwnTools).toBe(true);
    expect(said()).toContain("Ducter's tools didn't come up in the session; starting it once more");
    expect(states().some((s) => s.attention === "failed")).toBe(false);
    await runner.dispose?.();
  });

  test("refused twice: the start fails with cant.tools, as its agent's failure (never 'signed out' for the 401 inside)", async () => {
    const h = port(2);
    const runner = createRunner(core, { harness: h, toolsRetryMs: 5 });
    const card = await open(runner);
    await runner.whenStarted(card.taskId).catch(() => {});
    await Bun.sleep(20);
    expect(h.starts.length).toBe(2);
    const failed = states().at(-1)!;
    expect(failed).toMatchObject({ attention: "failed", cant: { why: "agent", tools: true } });
    expect(failed.cant!.detail).toContain("without Ducter's tools");
    // Never a session: no turn was sent to an agent without its tools.
    expect(core.events.some((e) => e.kind === "task_event" && (e.body as Bodies["task_event"]).text === "session started")).toBe(false);
    await runner.dispose?.();
  });
});
