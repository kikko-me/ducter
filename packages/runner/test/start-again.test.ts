// D1247 (#980): an agent too slow to start on a busy disk is started again at once: the same agent, the
// same open, its brief said once. The port here fails as OAR does, with its own sentence and nothing else.
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies, CantStart } from "@ducter/protocol";
import { noteOf } from "@ducter/protocol/src/transcript.ts";
import type { HarnessEvent, HarnessPort, HarnessSession, SessionSpec } from "@ducter/protocol/src/internal.ts";
import { until } from "../../../scripts/test/wait.ts";
import { createOarHarnessPort, createRunner, registerTaskTools } from "../src/index.ts";
import { acpStart } from "../src/acp.ts";
import { startProblem } from "../src/places.ts";
import { createFakeCore, type FakeCore } from "./fake-core.ts";

const DSH = "DSH did not load the OAR bridge within 60000 ms: [stderr] /home/me/x not connected";

let dir: string;
let core: FakeCore;
let lines: string[];
let log: ReturnType<typeof spyOn>;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ducter-start-again-"));
  core = createFakeCore(join(dir, "data"));
  registerTaskTools(core);
  lines = [];
  log = spyOn(console, "log").mockImplementation((s: unknown) => void lines.push(String(s)));
});
afterEach(() => {
  log.mockRestore();
  rmSync(dir, { recursive: true, force: true });
});

class Session implements HarnessSession {
  sent: string[] = [];
  closed = false;
  canSteer = true;
  private wake?: () => void;
  constructor(readonly id: string) {}
  busy = () => false;
  async send(text: string) {
    this.sent.push(text);
  }
  async interrupt() {}
  async close() {
    this.closed = true;
    this.wake?.();
  }
  events(): AsyncIterable<HarnessEvent> {
    const self = this;
    return {
      async *[Symbol.asyncIterator]() {
        while (!self.closed) await new Promise<void>((r) => (self.wake = r));
      },
    };
  }
}

/** Each start is answered by the next of `plan`: "slow" (OAR's words), "hang" (until `let go`), else it opens. */
function port(plan: ("slow" | "hang")[], words = DSH) {
  const specs: SessionSpec[] = [];
  const sessions: Session[] = [];
  const open: (() => void)[] = [];
  const p: HarnessPort = {
    async start(spec) {
      specs.push(spec);
      const now = plan.shift();
      if (now === "slow") throw new Error(words);
      if (now === "hang") await new Promise<void>((r) => open.push(r));
      const s = new Session(spec.resumeSessionId ?? `s-${sessions.length + 1}`);
      sessions.push(s);
      return s;
    },
    available: async () => [],
  };
  return { p, specs, sessions, open };
}
const events = (id: string) => core.log.read({ stream: `task:${id}`, kinds: ["task_event"] }).map((e) => e.body as Bodies["task_event"]);
const task = (runner: ReturnType<typeof createRunner>) => runner.openTask({ persona: "p1", title: "Look at it", brief: "Look at it well.", harness: "deepseek-harness" } as never);
const make = (h: ReturnType<typeof port>) => createRunner(core, { harness: h.p, newId: () => "tsk00001", pressure: () => "io 84.2%" });

test("a first open that ran out of time twice: the third takes the brief, once; its steps say it, and the log where it was stuck", async () => {
  const h = port(["slow", "slow"]);
  const runner = make(h);
  const { taskId } = await task(runner);
  await runner.whenStarted(taskId);
  expect(h.specs.map((s) => s.harness)).toEqual(["deepseek-harness", "deepseek-harness", "deepseek-harness"]);
  expect(h.sessions.map((s) => s.sent.length)).toEqual([1]);
  expect(core.tasks.get(taskId)).toMatchObject({ attention: "working" });
  const notes = events(taskId).map((b) => noteOf(b.text ?? "", b.raw)?.say).filter((s) => s === "mend_reopen");
  expect(notes).toHaveLength(1);
  const slow = lines.filter((l) => l.includes("didn't start in time"));
  expect(slow).toEqual([
    "[runner] tsk00001 DeepSeek Harness didn't start in time: 60 s, try 1 of 3, starting it again (io 84.2%)",
    "[runner] tsk00001 DeepSeek Harness didn't start in time: 60 s, try 2 of 3, starting it again (io 84.2%)",
  ]);
  expect(lines.join("\n")).not.toContain("/home/me");
  await runner.dispose();
});

test("three times and still not: the card says it was too slow to start, never that its agent failed", async () => {
  const h = port(["slow", "slow", "slow"]);
  const runner = make(h);
  const { taskId } = await task(runner);
  await runner.whenStarted(taskId).catch(() => {});
  expect(h.specs).toHaveLength(3);
  const cant = core.log.read({ stream: `task:${taskId}`, kinds: ["task_state"] }).map((e) => (e.body as Bodies["task_state"]).cant as CantStart | undefined).at(-1);
  expect(cant).toMatchObject({ why: "slow" });
  expect(cant!.detail).toBeUndefined();
  expect(lines.join("\n")).not.toContain("/home/me");
  await runner.dispose();
});

test("a resume: twice, then one new session, three starts in all", async () => {
  const h = port([]);
  const runner = make(h);
  const { taskId } = await task(runner);
  await runner.whenStarted(taskId);
  await core.call("report_to_main", { state: "done", summary: "Done.", questions: [] }, taskId);
  await h.sessions[0]!.close();
  await until("parked", () => core.tasks.get(taskId)?.residency === "parked");
  const from = h.specs.length;
  const again = port(["slow", "slow"]);
  h.p.start = (s) => (h.specs.push(s), again.p.start(s));
  await runner.send(taskId, "And the other one");
  expect(h.specs.slice(from).map((s) => !!s.resumeSessionId)).toEqual([true, true, false]);
  expect(again.sessions[0]!.sent.filter((t) => t.includes("And the other one"))).toHaveLength(1);
  await runner.dispose();
});

test("cancelled in the middle of a second start: at once, nothing said failed, and what opens after all is closed", async () => {
  const h = port(["slow", "hang"]);
  const runner = make(h);
  const { taskId } = await task(runner);
  await until("the second start", () => h.open.length === 1);
  await runner.drop(taskId);
  expect(core.tasks.get(taskId)).toMatchObject({ attention: "dropped" });
  h.open[0]!();
  await until("the late session closed", () => h.sessions[0]?.closed);
  expect([h.specs.length, h.sessions[0]!.sent]).toEqual([2, []]);
  expect(core.tasks.get(taskId)).toMatchObject({ attention: "dropped" });
  await runner.dispose();
});

test("stopped in the middle of a second start: it stands stopped, and their next words start it with its brief", async () => {
  const h = port(["slow", "hang"]);
  const runner = make(h);
  const { taskId } = await task(runner);
  await until("the second start", () => h.open.length === 1);
  await runner.interrupt(taskId);
  expect(core.tasks.get(taskId)?.attention).toBe("blocked");
  h.open[0]!();
  await until("the late session closed", () => h.sessions[0]?.closed);
  await runner.send(taskId, "Go on", "steer", "user");
  const s = h.sessions.at(-1)!;
  expect(h.specs.at(-1)!.appendSystemPrompt).toContain("Look at it well.");
  expect(s.sent.join("\n")).toContain("Go on");
  expect(s.closed).toBe(false);
  await runner.dispose();
});

test("another agent chosen in the middle of a second start: that one starts, at once, and the first is never told anything", async () => {
  const h = port(["slow", "hang"]);
  const runner = make(h);
  const { taskId } = await task(runner);
  await until("the second start", () => h.open.length === 1);
  expect(await runner.switchBody!(taskId, "codex")).toEqual({ ok: true });
  expect(h.specs.map((s) => s.harness)).toEqual(["deepseek-harness", "deepseek-harness", "codex"]);
  expect(h.sessions.at(-1)!.sent).toHaveLength(1);
  expect(core.tasks.get(taskId)).toMatchObject({ attention: "working" });
  h.open[0]!();
  await until("the late session closed", () => h.sessions.at(-1)?.closed);
  expect(h.sessions.filter((s) => s.sent.length)).toHaveLength(1);
  await runner.dispose();
});

test("a move that came to nothing: the start it had left goes on here", async () => {
  const h = port(["slow", "hang"]);
  const runner = make(h);
  const { taskId } = await task(runner);
  await until("the second start", () => h.open.length === 1);
  expect(await runner.switchBody!(taskId, "no-such-agent")).toMatchObject({ ok: false });
  await until("its brief said here", () => h.sessions.some((s) => s.sent.length));
  expect(h.specs.at(-1)!.harness).toBe("deepseek-harness");
  await runner.dispose();
});

test("the port marks it, whatever the runtime said, and only it", async () => {
  const failing = (err: unknown, at: "installation" | "session") =>
    createOarHarnessPort({
      dataDir: join(dir, "d"),
      loadRuntime: async () => ({ installation: async () => (at === "installation" ? Promise.reject(err) : { kind: "available", command: "x" }), session: async () => Promise.reject(err) }) as never,
    })
      .start({ harness: "pi", cwd: dir, mcp: [], permissionMode: "bypass" } as SessionSpec)
      .catch((e: Error & { code?: string }) => e.code);
  expect(await failing(new Error("Cannot read the Pi RPC executable version", { cause: { exitCode: null, timeoutMs: 15_000 } }), "installation")).toBe("slow_start");
  expect(await failing(new Error("Pi RPC get_state did not reply within 30 seconds: x"), "session")).toBe("slow_start");
  expect(await failing(new Error("Pi RPC exited with code 1"), "session")).toBeUndefined();
});

test("its own stderr after the words never makes it another failure", () => {
  expect(["No space left on device", "not logged in", "is offline", "is not installed"].map((s) => startProblem(`DSH did not load the OAR bridge within 60000 ms: ${s}`).why)).toEqual(["slow", "slow", "slow", "slow"]);
});

test("Ducter's own ACP agent that never answers session/new is ended, never left running", async () => {
  let killed = 0;
  let answer!: (s: string) => void;
  const lines: string[] = [];
  const stdout = {
    async *[Symbol.asyncIterator]() {
      while (!killed) {
        const next = lines.shift() ?? (await new Promise<string>((r) => (answer = r)));
        yield new TextEncoder().encode(next);
      }
    },
  };
  const child = {
    stdin: {
      write(s: string) {
        const m = JSON.parse(s) as { id: number; method: string };
        if (m.method !== "initialize") return;
        const said = `${JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: 1, agentCapabilities: {} } })}\n`;
        answer ? answer(said) : lines.push(said);
      },
      end() {},
    },
    stdout,
    stderr: { async *[Symbol.asyncIterator]() {} },
    exited: new Promise<number>(() => {}),
    kill: () => void killed++,
  };
  const err = await acpStart({ command: "x", args: [], cwd: dir, prefer: 1, env: {}, mcp: [], pluginName: "Mine", startTimeoutMs: 20, spawn: () => child as never } as never).catch((e) => e);
  expect([String(err.message), killed]).toEqual(["session/new timed out after 20 ms", 1]);
});
