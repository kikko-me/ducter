// D804: an agent slow to open a session it resumes. 2026-12-02/03, task 8dnq589f on a worker
// Mac: Claude Code didn't answer get_settings within OAR's fixed 30 s, seven times, every time on
// a resume of a session whose transcript was 68 MB; the card said 一开始就出了错 and the partner
// asked the person whether "Opus's settings" timing out meant switching to another agent.
//
// Here: a fake `claude` that answers its opening readbacks late on a resume, through OAR's own
// claude adapter (the wait Ducter passes is the one OAR keeps); then the runner's ladder (a resume
// waits longer, one retry waits longer still, then a new session of the same agent and model from
// the brief, its checkpoints and its last report; only then the person), and the words.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { claudeRuntime, codexRuntime } from "@botiverse/oar";
import type { Bodies, CantStart } from "@ducter/protocol";
import { noteOf } from "@ducter/protocol/src/transcript.ts";
import type { HarnessEvent, HarnessPort, HarnessSession, SessionSpec } from "@ducter/protocol/src/internal.ts";
import { renderMend } from "@ducter/partner/src/render.ts";
import { createRunner, registerTaskTools } from "../src/index.ts";
import { adaptSpec } from "../src/oar.ts";
import { RESUME_OPEN_MS, remoteStartMs } from "../src/open-wait.ts";
import { isSlowStart } from "@ducter/protocol/src/start-again.ts";
import { startProblem } from "../src/places.ts";
import { createFakeCore, waitFor, type FakeCore } from "./fake-core.ts";

const SLOW = "claude did not answer get_settings within 180000 ms, so effort high cannot be confirmed";

let dir: string;
let core: FakeCore;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ducter-slow-open-"));
  core = createFakeCore(join(dir, "data"));
  registerTaskTools(core);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("OAR's claude adapter keeps the wait Ducter asks for (openReadbackTimeoutMs)", () => {
  // OAR gives a closing agent 10 s; the fake has nothing to save.
  const grace = process.env.OAR_KILL_GRACE_MS;
  beforeAll(() => void (process.env.OAR_KILL_GRACE_MS = "200"));
  afterAll(() => void (grace === undefined ? delete process.env.OAR_KILL_GRACE_MS : (process.env.OAR_KILL_GRACE_MS = grace)));
  /** A `claude` on disk that runs the fake, as OAR spawns an executable installation. */
  function fakeClaude(): { command: string; cwd: string } {
    const cwd = mkdtempSync(join(dir, "w-"));
    const command = join(dir, "claude");
    writeFileSync(command, `#!/bin/sh\nexec "${process.execPath}" "${join(import.meta.dir, "fixtures/fake-claude.ts")}" "$@"\n`, { mode: 0o755 });
    return { command, cwd };
  }
  const RESUMED = "11111111-1111-4111-8111-111111111111";
  let openedMs = 0;
  async function open(extra: Record<string, unknown>, env: Record<string, string>) {
    const { command, cwd } = fakeClaude();
    const inst = { kind: "available", via: "executable", command, version: "2.1.331" };
    const t0 = performance.now();
    const s = await (claudeRuntime as unknown as { session(i: unknown, o: unknown): Promise<{ id: string; dispose(): Promise<void> }> }).session(inst, { cwd, effort: "high", env, ...extra }).catch((e: Error) => e);
    openedMs = performance.now() - t0;
    if (!(s instanceof Error)) await s.dispose();
    return s;
  }

  test("a resume that answers after the wait fails with OAR's words, read as slow, never as its settings", async () => {
    const s = await open({ resume: RESUMED, openReadbackTimeoutMs: 800 }, { FAKE_CLAUDE_RESUME_DELAY_MS: "2000" });
    expect(s).toBeInstanceOf(Error);
    const msg = (s as Error).message;
    expect(msg).toMatch(/^claude did not answer initialize within 800 ms/);
    expect(isSlowStart(s)).toBe(true);
  }, 20_000);

  test("the same resume opens when it may wait longer: the wait covers every readback (initialize, get_settings, get_status, get_usage)", async () => {
    const s = await open({ resume: RESUMED, openReadbackTimeoutMs: 5_000 }, { FAKE_CLAUDE_RESUME_DELAY_MS: "2000" });
    expect(s).not.toBeInstanceOf(Error);
    expect((s as { id: string }).id).toBe(RESUMED);
  }, 20_000);

  // What Ducter's own patch to OAR did for these two before 0.160.0 (D1255).
  for (const only of ["get_settings", "get_status"])
    test(`${only} alone answering late is held to the same wait`, async () => {
      const env = { FAKE_CLAUDE_RESUME_DELAY_MS: "1500", FAKE_CLAUDE_SLOW_ONLY: only };
      const s = await open({ resume: RESUMED, openReadbackTimeoutMs: 700 }, env);
      expect(s).toBeInstanceOf(Error);
      expect((s as Error).message).toMatch(new RegExp(`^claude did not answer ${only} within 700 ms`));
      expect(isSlowStart(s)).toBe(true);
      expect(await open({ resume: RESUMED, openReadbackTimeoutMs: 10_000 }, env)).not.toBeInstanceOf(Error);
    }, 20_000);

  test("get_usage answering late never fails the open: it is waited for that long, then left out", async () => {
    const s = await open({ resume: RESUMED, openReadbackTimeoutMs: 700 }, { FAKE_CLAUDE_RESUME_DELAY_MS: "12000", FAKE_CLAUDE_SLOW_ONLY: "get_usage" });
    expect(s).not.toBeInstanceOf(Error);
    expect(openedMs).toBeGreaterThan(690);
    expect(openedMs).toBeLessThan(10_000);
  }, 40_000);

  test("a fresh open keeps OAR's own wait when none is asked for", async () => {
    const s = await open({}, { FAKE_CLAUDE_FRESH_DELAY_MS: "300" });
    expect(s).not.toBeInstanceOf(Error);
  }, 20_000);
});

describe("the spec carries the wait to OAR", () => {
  const base: SessionSpec = { harness: "claude-code", cwd: "/w", mcp: [], permissionMode: "bypass", resumeSessionId: "s1", effort: "high" };
  test("Claude Code gets openReadbackTimeoutMs; others never see it", () => {
    expect((adaptSpec({ ...base, openWaitMs: RESUME_OPEN_MS }, { dataDir: dir }).options as { openReadbackTimeoutMs?: number }).openReadbackTimeoutMs).toBe(RESUME_OPEN_MS);
    expect("openReadbackTimeoutMs" in adaptSpec(base, { dataDir: dir }).options).toBe(false);
    expect("openReadbackTimeoutMs" in adaptSpec({ ...base, harness: "codex", openWaitMs: RESUME_OPEN_MS }, { dataDir: dir }).options).toBe(false);
  });
  test("the installed OAR takes it for Claude Code; an adapter that refuses it is never sent it", () => {
    const refusedBy = (rt: unknown) => (rt as { refusedSessionOptions?: Record<string, string> }).refusedSessionOptions ?? {};
    expect(refusedBy(claudeRuntime).openReadbackTimeoutMs).toBeUndefined();
    expect(refusedBy(codexRuntime).openReadbackTimeoutMs).toBeString();
    expect("openReadbackTimeoutMs" in adaptSpec({ ...base, openWaitMs: RESUME_OPEN_MS }, { dataDir: dir, refused: { openReadbackTimeoutMs: "no" } }).options).toBe(false);
  });
  test("a worker's start waits for every readback at that wait", () => {
    expect(remoteStartMs(undefined)).toBe(5 * 60_000);
    expect(remoteStartMs(RESUME_OPEN_MS)).toBeGreaterThan(3 * RESUME_OPEN_MS);
  });
});

class FakeSession implements HarnessSession {
  sent: string[] = [];
  canSteer = true;
  private done = false;
  private wake?: () => void;
  constructor(readonly id: string) {}
  busy() {
    return false;
  }
  async send(text: string) {
    this.sent.push(text);
  }
  async interrupt() {}
  async close() {
    this.end();
  }
  end() {
    this.done = true;
    this.wake?.();
  }
  events(): AsyncIterable<HarnessEvent> {
    const self = this;
    return {
      async *[Symbol.asyncIterator]() {
        while (!self.done) await new Promise<void>((r) => (self.wake = r));
      },
    };
  }
}

/** Opens as told: `slow` opens of each kind (resume, fresh) throw OAR's readback timeout first. */
class SlowPort implements HarnessPort {
  sessions: FakeSession[] = [];
  specs: SessionSpec[] = [];
  slow = { resume: 0, fresh: 0 };
  async start(spec: SessionSpec) {
    this.specs.push(spec);
    const kind = spec.resumeSessionId ? "resume" : "fresh";
    if (this.sessions.length && this.slow[kind] > 0) {
      this.slow[kind]--;
      throw new Error(SLOW.replace("180000", String(spec.openWaitMs ?? 30_000)));
    }
    const s = new FakeSession(spec.resumeSessionId ?? `claude-${this.sessions.length + 1}`);
    this.sessions.push(s);
    return s;
  }
  async available() {
    return [];
  }
}

const events = (id: string) => core.log.read({ stream: `task:${id}`, kinds: ["task_event"] }).map((e) => e.body as Bodies["task_event"]);

/** A task that ran on Claude Code (high effort), saved progress and reported, then parked. */
async function parked(port: SlowPort) {
  const runner = createRunner(core, { harness: port, newId: () => "8dnq589f" });
  const card = await runner.openTask({ persona: "p1", title: "Nowledge Mem 2026 Wrapped", brief: "Research and design the 2026 Wrapped.", harness: "claude-code", effort: "high" } as never);
  await runner.whenStarted(card.taskId);
  expect(port.specs[0]!.openWaitMs).toBeUndefined(); // a fresh open keeps the runtime's own wait
  for (const text of ["v2 prototype in docs/design/wrapped-2026", "share card shows only what the user picks"]) core.log.append({ stream: `task:${card.taskId}`, origin: "task", kind: "checkpoint", body: { taskId: card.taskId, text } });
  await core.call("report_to_main", { state: "done", summary: "The fifth version is done: an editorial diptych.", questions: [] }, card.taskId);
  port.sessions[0]!.end();
  await waitFor(() => core.tasks.get(card.taskId)?.residency === "parked", "parked");
  return { runner, id: card.taskId };
}

describe("the ladder: a resume that takes too long", () => {
  test("a resume waits RESUME_OPEN_MS and, when it opens in time, says nothing", async () => {
    const port = new SlowPort();
    const { runner, id } = await parked(port);
    expect(await runner.send(id, "Redo it for desktop")).toEqual({ delivered: "prompted" });
    expect(port.specs.filter((s) => s.resumeSessionId).map((s) => s.openWaitMs)).toEqual([RESUME_OPEN_MS]);
    expect(port.sessions.at(-1)!.sent.at(-1)).toBe("Redo it for desktop");
    expect(events(id).some((b) => (b.raw as { fresh?: string })?.fresh)).toBe(false);
    await runner.dispose();
  });

  test("a slow resume is not waited for again: a new session of the same agent, model and effort carries on from the brief, its checkpoints and its last report, at the resume's wait, said once", async () => {
    const port = new SlowPort();
    const { runner, id } = await parked(port);
    port.slow.resume = 1;
    expect(await runner.send(id, "Redo it for desktop")).toEqual({ delivered: "prompted" });
    expect(port.specs.filter((s) => s.resumeSessionId)).toHaveLength(1); // one resume, no retry
    const fresh = port.specs.at(-1)!;
    expect(fresh.resumeSessionId).toBeUndefined();
    expect(fresh).toMatchObject({ harness: "claude-code", openWaitMs: RESUME_OPEN_MS });
    expect([fresh.model, fresh.effort]).toEqual([port.specs[0]!.model, port.specs[0]!.effort]);
    const first = port.sessions.at(-1)!.sent[0]!;
    expect(first).toContain("- v2 prototype in docs/design/wrapped-2026\n- share card shows only what the user picks");
    expect(first).toContain("Your last report (done): The fifth version is done: an editorial diptych.");
    expect(first).toEndWith("Redo it for desktop");
    const said = events(id).filter((b) => (b.raw as { fresh?: string })?.fresh);
    expect(said).toHaveLength(1);
    expect(noteOf(said[0]!.text ?? "", said[0]!.raw)).toEqual({ say: "fresh_slow" });
    expect(core.tasks.get(id)).toMatchObject({ attention: "working", residency: "hot" });
    await runner.dispose();
  });

  test("the new session slow too: only then the card, 没能接着做 for being slow, with no model or settings words in it", async () => {
    const port = new SlowPort();
    const { runner, id } = await parked(port);
    port.slow = { resume: 1, fresh: 1 };
    await expect(runner.send(id, "Redo it for desktop")).rejects.toThrow(/did not answer get_settings/);
    const card = core.tasks.get(id)!;
    expect(card).toMatchObject({ attention: "failed", residency: "parked" });
    const state = core.log.read({ stream: `task:${id}`, kinds: ["task_state"] }).map((e) => e.body as Bodies["task_state"]).at(-1)!;
    const cant = state.cant as CantStart;
    expect(cant).toMatchObject({ why: "slow", resume: true, what: "Claude Code" });
    expect(cant.detail).toBeUndefined();
    expect(cant.more).toBeUndefined();
    // the old session is still the one to pick up once it opens (nothing it did is lost)
    expect(runner.sessionId(id)).toBe("claude-1");
    expect(events(id).some((b) => (b.raw as { fresh?: string })?.fresh)).toBe(false);
    expect(port.specs.slice(1).map((s) => [!!s.resumeSessionId, s.openWaitMs])).toEqual([[true, RESUME_OPEN_MS], [false, RESUME_OPEN_MS]]);
    await runner.dispose();
  });
});

describe("what the partner hears", () => {
  test("a carry-on that was slow says what Ducter already tried and never blames the model or its settings", () => {
    const m: Bodies["mend"] = { taskId: "8dnq589f", cls: "start", rung: "rethink", attempt: 1, tried: [], why: "slow", state: "going" };
    const said = renderMend(m, "Nowledge Mem 2026 Wrapped", { why: "slow", computer: "Macbook Pro M3", what: "Claude Code", harness: "claude-code", resume: true });
    expect(said).toContain("took too long to open its session");
    expect(said).toContain("a new session of the same agent and model");
    expect(said).not.toMatch(/get_settings|Opus/);
  });
});
