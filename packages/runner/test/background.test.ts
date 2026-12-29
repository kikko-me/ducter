// D266: the harness's own background work (Claude Code background shells, Monitor, background
// subagents; Codex subagents) is seen: counted from OAR's task events, shown as a step, and it
// keeps the session open and the task working; the report nudge waits for it to end.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scriptedRuntime, type ScriptedTask } from "@botiverse/oar/testing";
import type { Bodies } from "@ducter/protocol";
import type { HarnessEvent, HarnessPort, HarnessSession, SessionSpec } from "@ducter/protocol/src/internal.ts";
import { backgroundEnded, createOarHarnessPort, createRunner, NUDGE, registerTaskTools } from "../src/index.ts";
import { ducterLinkLost } from "../src/runner.ts";
import { Normalizer } from "../src/normalize.ts";
import { createFakeCore, waitFor, type FakeCore } from "./fake-core.ts";

let dir: string;
let core: FakeCore;
let ids: string[];
const nextId = () => ids.shift()!;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ducter-bg-test-"));
  core = createFakeCore(join(dir, "data"));
  registerTaskTools(core);
  ids = ["tsk00001", "tsk00002"];
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const taskEvents = (id: string) => core.log.read({ stream: `task:${id}`, kinds: ["task_event"] }).map((e) => e.body as Bodies["task_event"]);
const turnEnd: HarnessEvent = { role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } };
const bgEv = (id: string, act: "started" | "ended" | "failed" | "stopped", what?: string): HarnessEvent => ({
  role: "system",
  text: `${act === "started" ? "running" : "finished"} in the background${what ? `: ${what}` : ""}`,
  raw: { kind: "background", background: { id, act, type: "shell", ...(what ? { what } : {}) } },
});

describe("normalize (D266)", () => {
  test("background work: flagged or still live at the turn's end; foreground, ambient and subagent-internal tasks are not", () => {
    const n = new Normalizer(() => undefined);
    const bg = (out: { raw?: unknown }[]) => out.map((e) => (e.raw as { background?: unknown } | undefined)?.background).filter(Boolean);
    // A background shell (Claude Code run_in_background), said by its own description's first line.
    expect(n.push({ kind: "task_started", taskId: "b1", taskType: "shell", description: "Run the WAL bench\nfor an hour", background: true })).toEqual([
      { role: "system", text: "running in the background: Run the WAL bench", raw: { kind: "background", background: { id: "b1", act: "started", type: "shell", what: "Run the WAL bench" } } },
    ]);
    // A foreground subagent that ends inside its turn: never a background step.
    expect(n.push({ kind: "task_started", taskId: "a1", taskType: "agent", description: "Find the flaky test" })).toEqual([]);
    expect(n.push({ kind: "task_ended", taskId: "a1", status: "completed" })).toEqual([]);
    // Ambient upkeep and a subagent's own tasks stay out.
    expect(n.push({ kind: "task_started", taskId: "x", taskType: "other", background: true, ambient: true })).toEqual([]);
    expect(n.push({ kind: "task_started", taskId: "y", taskType: "shell", background: true, agentPath: ["call-1"] })).toEqual([]);
    // Moved to the background after it started (Claude Code's patch is_backgrounded).
    expect(n.push({ kind: "task_started", taskId: "m1", taskType: "shell", description: "bun run dev" })).toEqual([]);
    expect(bg(n.push({ kind: "task_updated", taskId: "m1", background: true }))).toEqual([{ id: "m1", act: "started", type: "shell", what: "bun run dev" }]);
    expect(n.push({ kind: "task_updated", taskId: "m1", description: "still going" })).toEqual([]);
    // Unflagged but still running when its turn ended: in the background all the same.
    expect(n.push({ kind: "task_started", taskId: "w1", taskType: "agent" })).toEqual([]);
    const end = n.push({ kind: "turn_ended", outcome: { kind: "completed" } });
    expect(bg(end)).toEqual([{ id: "w1", act: "started", type: "agent" }]);
    expect(end.at(-1)).toMatchObject({ turnEnd: true });
    expect(n.backgroundLive()).toBe(3);
    // Ends: completed, failed, stopped; an end said twice counts once.
    expect(n.push({ kind: "task_ended", taskId: "b1", status: "completed" })).toEqual([
      { role: "system", text: "finished in the background: Run the WAL bench", raw: { kind: "background", background: { id: "b1", act: "ended", type: "shell", what: "Run the WAL bench" } } },
    ]);
    expect(n.push({ kind: "task_ended", taskId: "b1", status: "completed" })).toEqual([]);
    expect(bg(n.push({ kind: "task_ended", taskId: "w1", status: "failed" }))).toEqual([{ id: "w1", act: "failed", type: "agent" }]);
    expect(bg(n.push({ kind: "task_ended", taskId: "m1", status: "stopped" }))).toEqual([{ id: "m1", act: "stopped", type: "shell", what: "bun run dev" }]);
    expect(n.backgroundLive()).toBe(0);
    // A Codex subagent: always in the background, said by its path's last part; it can run again.
    expect(bg(n.push({ kind: "task_started", taskId: "th-2", taskType: "agent", nativeType: "subAgent", childSessionId: "th-2", background: true, description: "/root/explorer" }))).toEqual([{ id: "th-2", act: "started", type: "agent", what: "explorer" }]);
    n.push({ kind: "task_ended", taskId: "th-2", status: "completed" });
    expect(bg(n.push({ kind: "task_updated", taskId: "th-2", status: "running" }))).toEqual([{ id: "th-2", act: "started", type: "agent", what: "explorer" }]);
    expect(n.backgroundLive()).toBe(1);
  });
});

describe("normalize: a tool call that outlives its turn (D515, research/222)", () => {
  const bg = (out: { raw?: unknown }[]) => out.map((e) => (e.raw as { background?: unknown } | undefined)?.background).filter(Boolean);
  test("a Codex background terminal: open at a completed turn's end, said by its command; its late end carries the exit code and the output's tail", () => {
    const n = new Normalizer(() => undefined);
    n.push({ kind: "tool_call_started", callId: "exec-1", tool: "commandExecution", input: "/bin/zsh -lc 'cargo bench --bench wal; echo done'" });
    // An MCP call still open is never a terminal; a call that ended inside the turn isn't either.
    n.push({ kind: "tool_call_started", callId: "mcp-1", tool: "mcpToolCall", server: "ducter", toolName: "wait_for" });
    n.push({ kind: "tool_call_started", callId: "exec-0", tool: "commandExecution", input: "ls" });
    n.push({ kind: "tool_call_ended", callId: "exec-0", result: "ok", exitCode: 0, content: [{ type: "text", text: "a" }] });
    const end = n.push({ kind: "turn_ended", outcome: { kind: "completed" } });
    expect(bg(end)).toEqual([{ id: "exec-1", act: "started", type: "shell", what: "cargo bench --bench wal; echo done" }]);
    expect(end.at(-1)).toMatchObject({ turnEnd: true });
    expect(n.backgroundLive()).toBe(1);
    // The next turn's end doesn't say it again.
    expect(bg(n.push({ kind: "turn_ended", outcome: { kind: "completed" } }))).toEqual([]);
    const long = "x".repeat(3000) + "\nwal/append p99 4.1ms";
    const out = n.push({ kind: "tool_call_ended", callId: "exec-1", result: "ok", exitCode: 0, content: [{ type: "text", text: long }] });
    expect(out[0]).toMatchObject({ role: "tool", tool: { name: "commandExecution", ok: true } });
    const b = bg(out)[0] as { act: string; exitCode: number; output: string };
    expect(b).toMatchObject({ id: "exec-1", act: "ended", exitCode: 0, what: "cargo bench --bench wal; echo done" });
    expect(b.output.length).toBe(1500);
    expect(b.output.endsWith("wal/append p99 4.1ms")).toBe(true);
    expect(n.backgroundLive()).toBe(0);
  });
  test("a failed exit is a failed end; an aborted turn's open call is never counted", () => {
    const n = new Normalizer(() => undefined);
    n.push({ kind: "tool_call_started", callId: "e1", tool: "commandExecution", input: "make test" });
    n.push({ kind: "turn_ended", outcome: { kind: "completed" } });
    expect(bg(n.push({ kind: "tool_call_ended", callId: "e1", result: "error", exitCode: 2, content: [{ type: "text", text: "FAIL" }] }))).toEqual([{ id: "e1", act: "failed", type: "shell", what: "make test", exitCode: 2, output: "FAIL" }]);
    n.push({ kind: "tool_call_started", callId: "e2", tool: "commandExecution", input: "sleep 100" });
    expect(bg(n.push({ kind: "turn_ended", outcome: { kind: "aborted" } }))).toEqual([]);
    expect(bg(n.push({ kind: "turn_ended", outcome: { kind: "completed" } }))).toEqual([]);
    expect(n.backgroundLive()).toBe(0);
  });
  test("a Claude Code task's end keeps what the harness said of it (summary, output file)", () => {
    const n = new Normalizer(() => undefined);
    n.push({ kind: "task_started", taskId: "b1", taskType: "shell", description: "bench", background: true });
    expect(bg(n.push({ kind: "task_ended", taskId: "b1", status: "completed", summary: "Background command completed", outputFile: "/tmp/b1.output" }))).toEqual([
      { id: "b1", act: "ended", type: "shell", what: "bench", summary: "Background command completed", outputFile: "/tmp/b1.output" },
    ]);
  });
});

describe("the wake (D515)", () => {
  test("says each job that ended, how, and its output's tail", () => {
    expect(backgroundEnded([{ what: "cargo bench", act: "ended", exitCode: 0, output: "p99 4.1ms\nok" }, { what: "make test", act: "failed", exitCode: 2 }, { act: "ended", outputFile: "/tmp/x.output" }])).toBe(
      [
        "Background work you started in this task has ended:",
        "- `cargo bench` finished (exit code 0).",
        "  Its output ends:",
        "  > p99 4.1ms",
        "  > ok",
        "- `make test` failed (exit code 2).",
        "- A background job finished. Its output is in /tmp/x.output.",
        "",
        "Carry on from its result. Report via report_to_main when done, blocked, or needing a decision.",
      ].join("\n"),
    );
  });
});

describe("runner (D266)", () => {
  test("a turn that ends with background work running: no nudge, still working, never parked; the wake goes once it ends with no turn of its own", async () => {
    const fake = new FakePort();
    const runner = createRunner(core, { harness: fake, newId: nextId, parkIdleMs: 30, backgroundSettleMs: 40 });
    const card = await runner.openTask({ persona: "p1", title: "Soak the bench", brief: "b" });
    await runner.whenStarted(card.taskId);
    const s = fake.sessions[0]!;
    s.emit(bgEv("b1", "started", "Run the WAL bench"));
    s.emit(turnEnd);
    await waitFor(() => core.tasks.get(card.taskId)?.residency === "hot" && taskEvents(card.taskId).some((e) => e.raw && (e.raw as any).turnEnd), "turn end");
    await Bun.sleep(120); // well past parkIdleMs and backgroundSettleMs
    expect(s.sent.map((x) => x.text)).not.toContain(NUDGE);
    expect(s.closed).toBe(false);
    expect(core.tasks.get(card.taskId)).toMatchObject({ attention: "working", residency: "hot" });
    // Logged as a step the transcript shows.
    expect(taskEvents(card.taskId).find((e) => (e.raw as any)?.background)).toMatchObject({ role: "system", raw: { background: { act: "started", type: "shell", what: "Run the WAL bench" } } });
    // It ends and the harness takes no turn of its own: after the settle, D515's wake says what ended.
    s.emit(bgEv("b1", "ended", "Run the WAL bench"));
    await waitFor(() => s.sent.some((x) => x.text.startsWith("Background work you started")), "wake after the background work ended");
    expect(s.sent.filter((x) => x.text.startsWith("Background work you started"))).toHaveLength(1);
    expect(s.sent.at(-1)!.text).toContain("`Run the WAL bench` finished.");
    expect(s.sent.map((x) => x.text)).not.toContain(NUDGE);
    expect(currentStall(card.taskId)).toBe(false);
    await runner.dispose();
  });

  for (const kept of [false, true])
    test(`D-PENDING-UPDATER: what a restart cuts: a turn, a job running past it${kept ? "; in a session kept outside Ducter's process, only when every process here ends" : ""}`, async () => {
      const fake = new FakePort();
      const start = fake.start.bind(fake);
      if (kept) fake.start = async (spec) => Object.assign(await start(spec), { linkKey: "k" });
      let t = Date.now();
      const runner = createRunner(core, { harness: fake, newId: nextId, backgroundSettleMs: 60_000, backgroundCeilingMs: 3600_000, now: () => new Date(t) });
      const { taskId } = await runner.openTask({ persona: "p1", title: "t", brief: "b" });
      await runner.whenStarted(taskId);
      const plain = (cut: string[]) => (kept ? [] : cut);
      expect(runner.cut!(true)).toEqual({ turn: [taskId], background: [] });
      expect(runner.cut!(false)).toEqual({ turn: plain([taskId]), background: [] });
      const s = fake.sessions[0]!;
      const said = (e: HarnessEvent, at: number) => s.emit(kept ? { ...e, at } : e);
      said(bgEv("b1", "started"), 1);
      said(turnEnd, 2);
      await waitFor(() => runner.cut!(true).turn.length === 0, "the turn's end");
      expect(core.tasks.get(taskId)?.attention).toBe("working"); // its card says so for as long as the job runs
      expect(runner.cut!(true)).toEqual({ turn: [], background: [taskId] });
      expect(runner.cut!(false)).toEqual({ turn: [], background: plain([taskId]) });
      t += 3600_000; // nothing heard of it for that long: it holds nothing any more
      expect(runner.cut!(true)).toEqual({ turn: [], background: [] });
      await runner.dispose();
    });

  test("the harness's own turn after its background work ended reports: no nudge; then it parks as usual", async () => {
    const fake = new FakePort();
    const runner = createRunner(core, { harness: fake, newId: nextId, parkIdleMs: 60, backgroundSettleMs: 80 });
    const card = await runner.openTask({ persona: "p1", title: "t", brief: "b" });
    await runner.whenStarted(card.taskId);
    const s = fake.sessions[0]!;
    s.emit(bgEv("b1", "started"));
    s.emit(turnEnd);
    await waitFor(() => core.tasks.get(card.taskId)?.residency === "hot", "hot");
    s.emit(bgEv("b1", "ended"));
    // Claude Code's own turn on the task's end: it reports.
    await waitFor(() => core.tasks.get(card.taskId)?.residency === "warm", "warm after the background work");
    await core.call("report_to_main", { state: "done", summary: "p99 4.1ms", evidence: [{ kind: "log", label: "bench", ref: "bench.log" }] }, card.taskId);
    s.emit(turnEnd);
    await waitFor(() => core.tasks.get(card.taskId)?.residency === "parked", "parked");
    expect(s.sent.map((x) => x.text)).not.toContain(NUDGE);
    expect(s.closed).toBe(true);
    await runner.dispose();
  });

  test("D1213: a turn no send of ours began is work: the card leaves \"stopped\" with the agent's first step, and stops again at its end", async () => {
    const fake = new FakePort();
    const runner = createRunner(core, { harness: fake, newId: nextId, backgroundSettleMs: 20 });
    const card = await runner.openTask({ persona: "p1", title: "t", brief: "b" });
    await runner.whenStarted(card.taskId);
    const s = fake.sessions[0]!;
    const at = () => core.tasks.get(card.taskId)?.attention;
    // A resumed session ends the turn it was cut off in first (hel, 2026-12-28), then does what it was told.
    s.emit(turnEnd);
    await waitFor(() => s.sent.some((x) => x.text === NUDGE), "asked once for its report");
    s.emit(turnEnd);
    await waitFor(() => at() === "blocked", "stopped at that end");
    s.isBusy = true;
    s.emit({ role: "tool", tool: { name: "Bash", input: { command: "ls" }, output: "a", ok: true } } as HarnessEvent);
    await waitFor(() => at() === "working", "at work again");
    s.isBusy = false;
    s.emit(turnEnd);
    await waitFor(() => at() === "blocked", "stopped at its own end");
    // What it still says after the end is no turn.
    s.emit({ role: "assistant", text: "late words" } as HarnessEvent);
    await waitFor(() => taskEvents(card.taskId).some((e) => e.text === "late words"), "the late words");
    expect(at()).toBe("blocked");
    await runner.dispose();
  });

  test("the ceiling: a background job the harness says nothing of for that long stops holding the session", async () => {
    const fake = new FakePort();
    let t = Date.parse("2026-11-16T08:00:00Z");
    const runner = createRunner(core, { harness: fake, newId: nextId, parkIdleMs: 30, backgroundCeilingMs: 12 * 3600_000, now: () => new Date(t) });
    const card = await runner.openTask({ persona: "p1", title: "t", brief: "b" });
    await runner.whenStarted(card.taskId);
    const s = fake.sessions[0]!;
    await core.call("report_to_main", { state: "progress", summary: "bench running" }, card.taskId);
    s.emit(bgEv("b1", "started", "tail -f server.log"));
    s.emit(turnEnd);
    await waitFor(() => core.tasks.get(card.taskId)?.residency === "hot", "hot");
    await Bun.sleep(80);
    expect(s.closed).toBe(false);
    t += 12 * 3600_000; // twelve hours of nothing
    await waitFor(() => s.closed, "parked past the ceiling");
    expect(taskEvents(card.taskId).some((e) => (e.raw as any)?.backgroundCeiling && /tail -f server\.log/.test(e.text ?? ""))).toBe(true);
    await runner.dispose();
  });

  test("the archive horizon leaves a finished task alone while its background work runs", async () => {
    const fake = new FakePort();
    let t = Date.parse("2026-11-16T08:00:00Z");
    const runner = createRunner(core, { harness: fake, newId: nextId, parkIdleMs: 0, archiveIdleMs: 1000, now: () => new Date(t) });
    const card = await runner.openTask({ persona: "p1", title: "t", brief: "b" });
    await runner.whenStarted(card.taskId);
    const s = fake.sessions[0]!;
    await core.call("report_to_main", { state: "done", summary: "ok", evidence: [{ kind: "log", label: "l", ref: "r" }] }, card.taskId);
    s.emit(bgEv("b1", "started"));
    s.emit(turnEnd);
    await waitFor(() => core.tasks.get(card.taskId)?.residency === "hot", "hot");
    t += 3600_000;
    expect(await runner.sweepArchive()).toEqual([]);
    expect(s.closed).toBe(false);
    await runner.dispose();
  });

  test("D515: a Codex task's background terminal keeps it open; its end wakes the task at once with the result", async () => {
    const fake = new FakePort();
    const runner = createRunner(core, { harness: fake, newId: nextId, parkIdleMs: 30, backgroundSettleMs: 60_000 });
    const card = await runner.openTask({ persona: "p1", title: "Bench", brief: "b", harness: "codex" });
    await runner.whenStarted(card.taskId);
    const s = fake.sessions[0]!;
    s.emit(bgEv("exec-1", "started", "cargo bench"));
    s.emit(turnEnd);
    await waitFor(() => core.tasks.get(card.taskId)?.residency === "hot", "hot");
    await Bun.sleep(80);
    expect(s.closed).toBe(false);
    expect(s.sent.map((x) => x.text)).not.toContain(NUDGE);
    s.emit({ role: "system", text: "failed in the background: cargo bench", raw: { kind: "background", background: { id: "exec-1", act: "failed", type: "shell", what: "cargo bench", exitCode: 101, output: "error[E0425]: cannot find value" } } });
    // Codex takes no turn of its own (harness-facts background.ownTurn "no"): no 60 s settle.
    await waitFor(() => s.sent.some((x) => x.text.startsWith("Background work you started")), "wake", 4000);
    const wake = s.sent.find((x) => x.text.startsWith("Background work you started"))!.text;
    expect(wake).toContain("`cargo bench` failed (exit code 101).");
    expect(wake).toContain("> error[E0425]: cannot find value");
    expect(taskEvents(card.taskId).find((e) => (e.raw as any)?.background?.act === "failed")).toMatchObject({ raw: { background: { exitCode: 101 } } });
    await runner.dispose();
  });

  test("D515: a finished task isn't woken for a job it left running; a job that ends during a turn is said before the next input", async () => {
    const fake = new FakePort();
    const runner = createRunner(core, { harness: fake, newId: nextId, parkIdleMs: 0, backgroundSettleMs: 30 });
    const card = await runner.openTask({ persona: "p1", title: "t", brief: "b", harness: "codex" });
    await runner.whenStarted(card.taskId);
    const s = fake.sessions[0]!;
    await core.call("report_to_main", { state: "done", summary: "ok", evidence: [{ kind: "log", label: "l", ref: "r" }] }, card.taskId);
    s.emit(bgEv("exec-1", "started", "tail -f log"));
    s.emit(turnEnd);
    await waitFor(() => core.tasks.get(card.taskId)?.residency === "hot", "hot");
    s.emit(bgEv("exec-1", "ended", "tail -f log"));
    await Bun.sleep(1800);
    expect(s.sent.some((x) => x.text.startsWith("Background work you started"))).toBe(false);

    const card2 = await runner.openTask({ persona: "p1", title: "t2", brief: "b", harness: "codex" });
    await runner.whenStarted(card2.taskId);
    const s2 = fake.sessions[1]!;
    s2.emit(bgEv("exec-9", "started", "make"));
    s2.emit(turnEnd);
    await waitFor(() => core.tasks.get(card2.taskId)?.residency === "hot", "hot 2");
    // A turn runs; the job ends inside it; the turn ends with no report.
    s2.isBusy = true;
    s2.emit(bgEv("exec-9", "ended", "make"));
    await Bun.sleep(20);
    s2.isBusy = false;
    s2.emit(turnEnd);
    await waitFor(() => s2.sent.some((x) => x.text.includes("`make` finished.") && x.text.includes(NUDGE)), "said with the nudge");
    await runner.dispose();
  });

  test("end to end through OAR's scripted runtime: a background task started in a turn holds the nudge until it ends", async () => {
    const inputs: string[] = [];
    let task: ScriptedTask | undefined;
    const port = createOarHarnessPort({
      loadRuntime: async () =>
        scriptedRuntime({
          id: "claude",
          turn: (tt) => {
            inputs.push(tt.input);
            if (!task) task = tt.task({ taskType: "shell", description: "Run the WAL bench for an hour", background: true });
            tt.say("started the bench in the background");
          },
        }),
    });
    const runner = createRunner(core, { harness: port, newId: nextId, backgroundSettleMs: 30 });
    const card = await runner.openTask({ persona: "p1", title: "t", brief: "b" });
    await runner.whenStarted(card.taskId);
    await waitFor(() => taskEvents(card.taskId).some((e) => (e.raw as any)?.turnEnd), "turn end");
    await Bun.sleep(80);
    expect(inputs).toEqual([expect.stringContaining("Start the task")]);
    expect(core.tasks.get(card.taskId)).toMatchObject({ attention: "working", residency: "hot" });
    task!.end("completed");
    await waitFor(() => inputs.some((i) => i.startsWith("Background work you started")), "wake after the end");
    const acts = taskEvents(card.taskId).map((e) => (e.raw as any)?.background?.act).filter(Boolean);
    expect(acts).toEqual(["started", "ended"]);
    await runner.dispose();
  });
});

function currentStall(id: string): boolean {
  return taskEvents(id).some((e) => (e.raw as any)?.stall);
}

// ---------- a hand-written fake HarnessPort ----------

class FakeSession implements HarnessSession {
  sent: { text: string; mode: string }[] = [];
  canSteer = true;
  closed = false;
  private buf: HarnessEvent[] = [];
  private wake?: () => void;
  private done = false;
  constructor(readonly id: string) {}
  isBusy = false;
  busy() {
    return this.isBusy;
  }
  async send(text: string, mode: "turn" | "steer" | "queue" = "turn") {
    if (this.closed) throw new Error("forbidden: send after close");
    this.sent.push({ text, mode });
  }
  async interrupt() {}
  async close() {
    this.closed = true;
    this.done = true;
    this.wake?.();
  }
  emit(e: HarnessEvent) {
    this.buf.push(e);
    this.wake?.();
  }
  events(): AsyncIterable<HarnessEvent> {
    const self = this;
    return {
      async *[Symbol.asyncIterator]() {
        for (;;) {
          while (self.buf.length === 0 && !self.done) await new Promise<void>((r) => (self.wake = r));
          const v = self.buf.shift();
          if (!v) return;
          yield v;
        }
      },
    };
  }
}

class FakePort implements HarnessPort {
  sessions: FakeSession[] = [];
  specs: SessionSpec[] = [];
  async start(spec: SessionSpec) {
    this.specs.push(spec);
    const s = new FakeSession(spec.resumeSessionId ?? `fake-${this.sessions.length + 1}`);
    this.sessions.push(s);
    return s;
  }
  async available() {
    throw new Error("forbidden: available() during task flow");
  }
}

// D1040 (hel, 2026-12-15): the home restarted under a live Codex session on a worker; Codex's MCP
// client gave its Ducter link up ("Transport send error"), so report_to_main failed every turn and
// the runner nudged it again and again. A turn whose Ducter tool call failed in the link itself
// parks the session; the next input resumes the same session in a fresh process.
describe("a lost link to Ducter's tools (D1040)", () => {
  test("the turn's end parks it; the nudge resumes the same session in a fresh one", async () => {
    const fake = new FakePort();
    const runner = createRunner(core, { harness: fake, newId: nextId, parkIdleMs: 0 });
    const card = await runner.openTask({ persona: "p1", title: "Ship 0.10.137 GA", brief: "b" });
    await runner.whenStarted(card.taskId);
    const s = fake.sessions[0]!;
    s.emit({ role: "tool", tool: { name: "mcp__ducter__report_to_main", input: { state: "done" }, ok: false, output: "error: tool call error: tool call failed for `ducter/report_to_main`\n\nCaused by:\n    Transport send error: Transport [codex_rmcp_client::tool_list_changes::ToolListChanges] error" } });
    s.emit(turnEnd);
    await waitFor(() => s.closed, "parked after the lost link");
    expect(taskEvents(card.taskId).some((e) => (e.raw as { fresh?: string } | undefined)?.fresh === "tools")).toBe(true);
    // The nudge (no report this turn) resumes it: a new process on the same session id.
    await waitFor(() => fake.sessions.length === 2, "resumed");
    expect(fake.specs[1]!.resumeSessionId).toBe(s.id);
    await waitFor(() => fake.sessions[1]!.sent.some((x) => x.text === NUDGE), "the nudge in the fresh session");
    await runner.dispose();
  });

  test("a Ducter tool that answered no, or another tool's transport error, parks nothing", async () => {
    expect(ducterLinkLost({ name: "mcp__ducter__report_to_main", ok: false, output: "That task isn't yours." })).toBe(false);
    expect(ducterLinkLost({ name: "mcp__github__search", ok: false, output: "Transport send error" })).toBe(false);
    expect(ducterLinkLost({ name: "mcp__ducter__wait_for", ok: true, output: "Transport send error in your log line" })).toBe(false);
    expect(ducterLinkLost({ name: "ducter/report_to_main", ok: false, output: "Transport send error: closed" })).toBe(true);
  });
});

// D1203: a task resumed after a restart went on "waiting for the independent check" that had died with its
// process, until its own timer (4.5 min in an eval run); hel's Log had 38 such jobs over 62 resumes.
describe("jobs that went with the process (D1203)", () => {
  const LOST = "Your last process ended with this still running";
  const agent = (id: string, act: "started" | "ended", what: string): HarnessEvent => ({ role: "system", text: what, raw: { kind: "background", background: { id, act, type: "agent", what } } });

  test("a restart: the resumed turn says which jobs went, never the ended one, and only once", async () => {
    const fake = new FakePort();
    const card = await (async () => {
      const r = createRunner(core, { harness: fake, newId: nextId });
      const c = await r.openTask({ persona: "p1", title: "Hall page", brief: "b" });
      await r.whenStarted(c.taskId);
      return c; // the home dies here: no clean close
    })();
    const s = fake.sessions[0]!;
    s.emit(bgEv("b1", "started", "bun run build"));
    s.emit(agent("a1", "started", "Independent check of the page"));
    s.emit(bgEv("b1", "ended", "bun run build"));
    s.emit(turnEnd);
    await waitFor(() => taskEvents(card.taskId).some((e) => (e.raw as any)?.turnEnd), "turn end");
    await waitFor(() => core.tasks.get(card.taskId)?.residency === "hot", "hot");

    const second = new FakePort();
    const r2 = createRunner(core, { harness: second, newId: nextId });
    await r2.whenStarted(card.taskId);
    const said = second.sessions[0]!.sent[0]!.text;
    expect(said).toContain(LOST);
    expect(said).toContain("another agent's work: `Independent check of the page`");
    expect(said).not.toContain("bun run build");

    // Restarted again: it was told, and the Log has it closed.
    const third = new FakePort();
    const r3 = createRunner(core, { harness: third, newId: nextId });
    await r3.whenStarted(card.taskId);
    expect(third.sessions[0]!.sent[0]!.text).not.toContain(LOST);
    await r2.dispose();
    await r3.dispose();
  });

  test("its process dies under it: the one that takes its place is told too; a normal rest says nothing", async () => {
    const fake = new FakePort();
    const runner = createRunner(core, { harness: fake, newId: nextId, parkIdleMs: 0 });
    const card = await runner.openTask({ persona: "p1", title: "Hall page", brief: "b" });
    await runner.whenStarted(card.taskId);
    const s = fake.sessions[0]!;
    s.emit(bgEv("b1", "started", "make bench"));
    s.emit(turnEnd);
    await waitFor(() => core.tasks.get(card.taskId)?.residency === "hot" && taskEvents(card.taskId).some((e) => (e.raw as any)?.turnEnd), "at rest with a job");
    await s.close();
    await waitFor(() => core.tasks.get(card.taskId)?.residency === "parked", "its process is gone");
    await runner.send(card.taskId, "where are we?", undefined, "user");
    expect(fake.sessions[1]!.sent[0]!.text).toContain("a command: `make bench`");
    expect(fake.sessions[1]!.sent[0]!.text).toContain("where are we?");
    await runner.dispose();
  });
});
