// D1247 (#980): an agent too slow to start on a busy disk is started again at once: the same agent, the
// same open, its brief said once. The port here fails as OAR does, with its own sentence and nothing else.
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies, CantStart, Place } from "@ducter/protocol";
import { noteOf } from "@ducter/protocol/src/transcript.ts";
import type { HarnessEvent, HarnessPort, HarnessSession, SessionSpec } from "@ducter/protocol/src/internal.ts";
import { until } from "../../../scripts/test/wait.ts";
import { createOarHarnessPort, createRunner, registerTaskTools } from "../src/index.ts";
import { acpStart } from "../src/acp.ts";
import { createFakeCore, type FakeCore } from "./fake-core.ts";

const DSH = "DSH did not load the OAR bridge within 60000 ms: [stderr] /home/me/x not connected";

let dir: string;
let core: FakeCore;
let lines: string[];
let log: ReturnType<typeof spyOn>;
const dirs: string[] = [];
const anew = () => {
  dirs.push((dir = mkdtempSync(join(tmpdir(), "ducter-start-again-"))));
  core = createFakeCore(join(dir, "data"));
  registerTaskTools(core);
};
beforeEach(() => {
  anew();
  lines = [];
  log = spyOn(console, "log").mockImplementation((s: unknown) => void lines.push(String(s)));
});
afterEach(() => {
  log.mockRestore();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

class Session implements HarnessSession {
  sent: string[] = [];
  closed = false;
  canSteer = true;
  refuses?: string;
  private wake?: () => void;
  constructor(
    readonly id: string,
    readonly spec: SessionSpec,
  ) {}
  busy = () => false;
  async send(text: string) {
    if (this.refuses) throw new Error(this.refuses);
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

type Step = "slow" | "hang" | "hang then slow" | { err: string };
/** Each start is answered by the next of `plan`: "slow" is OAR's words; one that hangs waits for `go()`; with none left it opens. */
function port(plan: Step[] = []) {
  const specs: SessionSpec[] = [];
  const sessions: Session[] = [];
  const hung: (() => void)[] = [];
  let live = 0;
  const h = { specs, sessions, hung, plan, most: 0, go: () => hung.splice(0).forEach((f) => f()), p: undefined as unknown as HarnessPort };
  h.p = {
    async start(spec) {
      specs.push(spec);
      const now = plan.shift();
      h.most = Math.max(h.most, ++live);
      try {
        if (now === "hang" || now === "hang then slow") await new Promise<void>((r) => hung.push(r));
        if (now === "slow" || now === "hang then slow") throw new Error(DSH);
        if (typeof now === "object") throw new Error(now.err);
      } finally {
        live--;
      }
      const s = new Session(spec.resumeSessionId ?? `s-${sessions.length + 1}`, spec);
      sessions.push(s);
      return s;
    },
    available: async () => [],
  };
  return h;
}
type Port = ReturnType<typeof port>;
const id = "tsk00001";
const events = (t = id) => core.log.read({ stream: `task:${t}`, kinds: ["task_event"] }).map((e) => e.body as Bodies["task_event"]);
const make = (h: Port, o: object = {}) => createRunner(core, { harness: h.p, newId: () => id, pressure: () => "io 84.2%", ...o });
const task = (runner: ReturnType<typeof createRunner>, o: object = {}) => runner.openTask({ persona: "p1", title: "Look at it", brief: "Look at it well.", harness: "deepseek-harness", ...o } as never);
const card = () => core.tasks.get(id)!;
const agents = (h: Port) => h.specs.map((s) => s.harness);
/** Everything the sessions were told, their instructions with it. */
const heard = (s: Session) => `${s.spec.appendSystemPrompt ?? ""}\n${s.sent.join("\n")}`;
const cantNow = () => core.log.read({ stream: `task:${id}`, kinds: ["task_state"] }).map((e) => (e.body as Bodies["task_state"]).cant as CantStart | undefined).at(-1);
/** It reported, and its session ended: its next words open it again. */
async function parked(h: Port, o: object = {}) {
  const runner = make(h, o);
  await task(runner);
  await runner.whenStarted(id);
  await core.call("report_to_main", { state: "done", summary: "Done.", questions: [] }, id);
  await h.sessions[0]!.close();
  await until("parked", () => card().residency === "parked");
  h.specs.splice(0);
  return runner;
}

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
  const cant = cantNow();
  expect(cant).toMatchObject({ why: "slow" });
  expect(cant!.detail).toBeUndefined();
  expect(lines.join("\n")).not.toContain("/home/me");
  await runner.dispose();
});

test("a resume twice, then one new session: three starts in all, whether the third opens or not", async () => {
  for (const last of [undefined, "slow"] as const) {
    const h = port();
    const runner = await parked(h);
    h.plan.push("slow", "slow", ...(last ? [last, "slow" as const, "slow" as const] : []));
    await runner.send(id, "And the other one", "steer", "user").catch(() => {});
    expect(h.specs.map((s) => !!s.resumeSessionId)).toEqual([true, true, false]);
    if (last) expect(card()).toMatchObject({ attention: "failed", cant: { why: "slow", resume: true } });
    else expect(h.sessions.at(-1)!.sent.filter((t) => t.includes("And the other one"))).toHaveLength(1);
    await runner.dispose();
    anew();
  }
});

test("a resume that waited three minutes by itself isn't waited for again: one new session, and no more", async () => {
  const h = port();
  const runner = await parked(h);
  const long = { err: "claude did not answer get_settings within 180000 ms" };
  h.plan.push(long, long, long);
  await runner.send(id, "And the other one", "steer", "user").catch(() => {});
  expect(h.specs.map((s) => !!s.resumeSessionId)).toEqual([true, false]);
  await runner.dispose();
});

test("the record opened as a session is one of the three too", async () => {
  const h = port();
  Object.assign(h.p, { nativeSessions: true });
  const homes = (x: string) => (mkdirSync(join(dir, x), { recursive: true }), join(dir, x));
  const runner = make(h, { accountHome: (x: string) => homes(x) });
  await task(runner, { harness: "pi" });
  await runner.whenStarted(id);
  core.log.append({ persona: "p1", stream: `task:${id}`, origin: "task", kind: "task_event", body: { taskId: id, role: "assistant", text: "Read the file." } as never });
  h.specs.splice(0);
  h.plan.push("slow", "slow", "slow", "slow");
  await runner.switchBody!(id, "codex");
  expect(h.specs.map((s) => !!s.resumeSessionId)).toEqual([true, true, false]);
  await runner.dispose();
});

test("a start refused for want of Ducter's tools is begun once more, and is never one more slow one after that", async () => {
  const down = { err: "required MCP servers failed to initialize: ducter: handshake" };
  for (const [plan, starts] of [[["slow", "slow", down, "slow", "slow"], 4], [["slow", down, "slow", "slow"], 3], [[{ err: "Pi RPC get_state did not reply within 160 seconds" }], 1]] as [Step[], number][]) {
    const h = port(plan);
    const runner = make(h, { toolsRetryMs: 1 });
    await task(runner, { harness: "codex" });
    await runner.whenStarted(id).catch(() => {});
    expect(h.specs).toHaveLength(starts);
    await runner.dispose();
    anew();
  }
});

// What a person does while it is slow. No other start is begun; the one under way ends as a start does, by
// opening or by running out of time too, and either way nothing they said or chose is lost.
for (const ends of ["hang", "hang then slow"] as const) {
  const how = ends === "hang" ? "that start opens after all" : "that start runs out of time too";
  const slowly = async (h: Port, runner: ReturnType<typeof createRunner>, act: () => Promise<unknown> | undefined) => {
    await until("the second start", () => h.hung.length === 1);
    const done = act();
    await Bun.sleep(5); // asked, and waiting for it
    h.go();
    return done;
  };

  test(`another agent chosen: it goes on there, with the brief, and never reads as failed on the way; ${how}`, async () => {
    const h = port(["slow", ends]);
    const runner = make(h);
    await task(runner);
    expect(await slowly(h, runner, () => runner.switchBody!(id, "codex"))).toEqual({ ok: true });
    expect(agents(h)).toEqual(["deepseek-harness", "deepseek-harness", "codex"]);
    expect(card()).toMatchObject({ attention: "working" });
    expect(heard(h.sessions.at(-1)!)).toContain("Look at it well.");
    expect(h.sessions.filter((s) => !s.closed).map((s) => s.spec.harness)).toEqual(["codex"]);
    expect(core.log.read({ stream: `task:${id}`, kinds: ["task_state"] }).map((e) => (e.body as Bodies["task_state"]).attention)).not.toContain("failed");
    await runner.dispose();
  });

  test(`stopped: nothing else is started, and their next words go with the brief; ${how}`, async () => {
    const h = port(["slow", ends]);
    const runner = make(h);
    await task(runner);
    await slowly(h, runner, () => runner.interrupt(id));
    expect(h.specs).toHaveLength(2);
    // Opened: it rests as stopped. Not: its card says it was too slow to start, with Try again.
    expect(card()).toMatchObject(ends === "hang" ? { attention: "blocked" } : { attention: "failed", cant: { why: "slow" } });
    await runner.send(id, "Go on", "steer", "user");
    expect(card()).toMatchObject({ attention: "working" });
    const s = h.sessions.at(-1)!;
    expect([heard(s).includes("Look at it well."), s.sent.join().includes("Go on"), s.closed]).toEqual([true, true, false]);
    await runner.dispose();
  });

  test(`cancelled, and Undo: cancelled is what it says, then it works with its brief, once; ${how}`, async () => {
    const h = port(["slow", ends]);
    const runner = make(h);
    await task(runner);
    await slowly(h, runner, () => runner.drop(id));
    expect(card()).toMatchObject({ attention: "dropped" });
    expect([h.specs.length, h.sessions.every((s) => s.closed && !s.sent.length)]).toEqual([2, true]);
    await runner.undrop!(id);
    await until("it works again", () => h.sessions.at(-1)?.sent.length);
    expect(card()).toMatchObject({ attention: "working" });
    expect(heard(h.sessions.at(-1)!)).toContain("Look at it well.");
    await runner.dispose();
  });

  test(`opened before its brief was written, another agent chosen, the brief after that: it has it; ${how}`, async () => {
    for (const when of ["before", "after"]) {
      const h = port(["slow", ends]);
      const runner = make(h);
      let brief!: (s: string) => void;
      await runner.openTaskEarly!({ persona: "p1", title: "Look at it", harness: "deepseek-harness" } as never, new Promise<string>((r) => (brief = r)));
      if (when === "before") brief("Look at it well.");
      const moved = slowly(h, runner, () => runner.switchBody!(id, "codex"));
      await until("that start to end", () => !h.hung.length && h.specs.length >= 2);
      await Bun.sleep(5);
      brief("Look at it well.");
      expect(await moved).toEqual({ ok: true });
      const s = h.sessions.at(-1)!;
      expect([when, s.spec.harness, s.sent.length, heard(s).includes("Look at it well.")]).toEqual([when, "codex", 1, true]);
      expect(core.log.read({ stream: `task:${id}`, kinds: ["task_open"] }).some((e) => (e.body as Bodies["task_open"]).brief === "Look at it well.")).toBe(true);
      await runner.dispose();
      anew();
    }
  });

  test(`opened before its brief was written, and stopped: the next words go with it; ${how}`, async () => {
    const h = port(["slow", ends]);
    const runner = make(h);
    let brief!: (s: string) => void;
    await runner.openTaskEarly!({ persona: "p1", title: "Look at it", harness: "deepseek-harness" } as never, new Promise<string>((r) => (brief = r)));
    const stopped = slowly(h, runner, () => runner.interrupt(id));
    brief("Look at it well.");
    await stopped;
    await until("its brief kept", () => core.log.read({ stream: `task:${id}`, kinds: ["task_open"] }).length > 1);
    await runner.send(id, "Go on", "steer", "user");
    const s = h.sessions.at(-1)!;
    expect([heard(s).includes("Look at it well."), s.sent.join().includes("Go on")]).toEqual([true, true]);
    await runner.dispose();
  });

  test(`a session begun outside Ducter, taken over: stopped or moved, no new session is begun in its place; ${how}`, async () => {
    for (const act of ["stop", "move"]) {
      const h = port(["slow", ends]);
      const runner = make(h);
      const folder = join(dir, "repo");
      mkdirSync(folder, { recursive: true });
      await task(runner, { harness: "claude-code", project: "x", place: { kind: "folder", device: "local", path: folder }, adopt: { agent: "claude-code", sessionId: "own-1", startedAt: "2026-11-12T09:00:00.000Z", turns: [{ role: "user", text: "why flaky?" }] } });
      await slowly(h, runner, () => (act === "stop" ? runner.interrupt(id) : runner.switchBody!(id, "codex")));
      expect(h.specs.slice(0, 2).map((s) => s.resumeSessionId)).toEqual(["own-1", "own-1"]);
      if (act === "move") expect([agents(h)[2], card().attention]).toEqual(["codex", "working"]);
      else {
        expect(h.specs).toHaveLength(2);
        expect(card()).toMatchObject(ends === "hang" ? { attention: "blocked" } : { attention: "failed", cant: { why: "slow" } });
        await runner.send(id, "Go on", "steer", "user");
        expect(h.sessions.at(-1)!.sent.join()).toContain("Go on");
        expect(h.sessions.at(-1)!.id).toBe("own-1");
      }
      await runner.dispose();
      anew();
    }
  });

  test(`words to a finished task, and another agent chosen: the words arrive there, once; ${how}`, async () => {
    const h = port();
    const runner = await parked(h);
    h.plan.push("slow", ends);
    const said = runner.send(id, "More please", "steer", "user").catch(() => {});
    await slowly(h, runner, () => runner.switchBody!(id, "codex"));
    await said;
    await until("the words there", () => h.sessions.some((s) => s.sent.join().includes("More please")));
    expect(h.sessions.filter((s) => s.sent.join().includes("More please")).map((s) => s.spec.harness)).toEqual(["codex"]);
    await runner.dispose();
  });

  test(`a move that came to nothing: it works here, or says it was too slow, never neither; ${how}`, async () => {
    for (const stop of [false, true]) {
      const h = port(["slow", ends]);
      const runner = make(h);
      await task(runner);
      await slowly(h, runner, () => Promise.all([runner.switchBody!(id, "no-such-agent"), stop ? runner.interrupt(id) : undefined]));
      await until("that start to end", () => card().attention !== "queued");
      // The move was over before that start was: with no Stop, the third start is begun as ever, and opens.
      expect(card()).toMatchObject(!stop ? { attention: "working" } : ends === "hang" ? { attention: "blocked" } : { attention: "failed", cant: { why: "slow" } });
      if (stop) await runner.send(id, "Go on", "steer", "user");
      if (stop) expect(h.sessions.at(-1)!.sent.join()).toContain("Go on");
      await runner.dispose();
      anew();
    }
  });
}

test("stopped in a second resume and told to go on: never two processes on one session", async () => {
  const h = port();
  const runner = await parked(h);
  h.most = 0;
  h.plan.push("slow", "hang", "hang");
  void runner.send(id, "One", "steer", "user").catch(() => {});
  await until("the second start", () => h.hung.length === 1);
  const stop = runner.interrupt(id);
  const go = runner.send(id, "Go on", "steer", "user").catch(() => {});
  await Bun.sleep(5);
  const live = h.most;
  h.go();
  await until("the next start or the words", () => (h.go(), h.sessions.some((s) => s.sent.join().includes("Go on"))));
  await Promise.all([stop, go]);
  expect([live, h.most]).toEqual([1, 1]);
  await runner.dispose();
});

test("moved twice, the first of the two too slow to start: it goes on with the last, and never reads as failed on the way", async () => {
  for (const ends of ["hang", "hang then slow"] as const) {
    const h = port();
    const runner = make(h);
    await task(runner);
    await runner.whenStarted(id);
    h.plan.push("slow", ends);
    const first = runner.switchBody!(id, "pi");
    await until("its second start", () => h.hung.length === 1);
    const last = runner.switchBody!(id, "codex");
    await Bun.sleep(5);
    h.go();
    expect([await last, (await first).ok]).toEqual([{ ok: true }, ends === "hang"]);
    expect([agents(h), card().attention]).toEqual([["deepseek-harness", "pi", "pi", "codex"], "working"]);
    expect(heard(h.sessions.at(-1)!)).toContain("Look at it well.");
    expect(core.log.read({ stream: `task:${id}`, kinds: ["task_state"] }).map((e) => (e.body as Bodies["task_state"]).attention)).not.toContain("failed");
    await runner.dispose();
    anew();
  }
});

test("moved to an agent that is too slow as well: the card says so, with a way to go on", async () => {
  const h = port();
  const runner = make(h);
  await task(runner);
  await runner.whenStarted(id);
  h.plan.push("slow", "slow", "slow");
  expect(await runner.switchBody!(id, "codex")).toMatchObject({ ok: false });
  expect(card()).toMatchObject({ attention: "failed", cant: { why: "slow", harness: "codex" } });
  await runner.dispose();
});

test("a first message that got no answer in time isn't a start too slow: the brief may have arrived", async () => {
  const h = port();
  const start = h.p.start;
  h.p.start = async (spec) => Object.assign(await start(spec), { refuses: "Pi RPC prompt did not reply within 30 seconds: " });
  const runner = make(h);
  await task(runner, { harness: "pi" });
  await runner.whenStarted(id).catch(() => {});
  expect(h.specs).toHaveLength(1);
  expect(cantNow()?.why).not.toBe("slow");
  await runner.dispose();
});

test("a computer that never answered the start: never begun a second time, and the home's log says it", async () => {
  const h = port([{ err: "hel didn't answer start in 300 s" }]);
  const runner = make(h);
  await task(runner);
  await runner.whenStarted(id).catch(() => {});
  expect(h.specs).toHaveLength(1);
  expect(cantNow()).toMatchObject({ why: "slow" });
  expect(lines.filter((l) => l.includes("session start failed after"))).toHaveLength(1);
  await runner.dispose();
});

test("an agent of the person's own, marked by its own client whatever its words: the same card", async () => {
  const h = port();
  h.p.start = async (s) => (h.specs.push(s), Promise.reject(Object.assign(new Error("initialize timed out after 30000 ms"), { code: "slow_start" })));
  const runner = make(h);
  await task(runner);
  await runner.whenStarted(id).catch(() => {});
  expect([h.specs.length, cantNow()?.why]).toEqual([3, "slow"]);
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

test("Ducter's own ACP agent that never answers session/new is marked too slow, and ended, never left running", async () => {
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
  expect([String(err.message), err.code, killed]).toEqual(["session/new timed out after 20 ms", "slow_start", 1]);
});

// D1266: a New task whose folder is still being read from the person's words.
const git = (cwd: string, ...a: string[]) => {
  const r = Bun.spawnSync(["git", "-C", cwd, "-c", "user.name=t", "-c", "user.email=t@t", ...a]);
  if (r.exitCode) throw new Error(r.stderr.toString());
  return r.stdout.toString().trim();
};
const repoAt = (name: string) => {
  const r = join(dir, name);
  mkdirSync(r);
  git(r, "init", "-q", "-b", "main");
  git(r, "commit", "-q", "--allow-empty", "-m", "first");
  return r;
};
const opensOf = () => core.log.read({ stream: `task:${id}`, kinds: ["task_open"] }).map((e) => e.body as Bodies["task_open"]);

test("D1266: a task started before its folder is known opens in it, with one session, there", async () => {
  const h = port();
  const runner = make(h);
  const garden = repoAt("garden");
  let say!: (f: { place: Place; project: string } | undefined) => void;
  const c = await task(runner, { origin: "you", own: "sort the garden notes", placing: new Promise((r) => (say = r)) });
  expect([c.attention, c.place.kind, opensOf()[0]!.placing, h.specs.length]).toEqual(["queued", "none", true, 0]);
  say({ place: { kind: "repo", device: "local", repoPath: garden }, project: "garden" });
  await until("its session", () => h.sessions.length);
  expect(h.specs).toHaveLength(1);
  const last = opensOf().at(-1)!;
  expect(last).toMatchObject({ placeBy: "words", project: "garden", place: { kind: "repo", repoPath: garden } });
  expect(last.placing).toBeUndefined();
  expect(h.specs[0]!.cwd).toBe((last.place as { worktree: string }).worktree);
  await runner.dispose();
});

test("D1266: no folder in the words, a failed read, or a drop meanwhile", async () => {
  for (const read of [async () => undefined, async () => Promise.reject(new Error("late"))]) {
    const h = port();
    const runner = make(h);
    await task(runner, { origin: "you", placing: read() });
    await until("its session", () => h.sessions.length);
    expect(h.specs).toHaveLength(1);
    expect(opensOf().at(-1)).toMatchObject({ place: { kind: "none" } });
    expect([opensOf().at(-1)!.placing, opensOf().at(-1)!.placeBy]).toEqual([undefined, undefined]);
    await runner.dispose();
    anew();
  }
  const h = port();
  const runner = make(h);
  let say!: (f: undefined) => void;
  await task(runner, { origin: "you", placing: new Promise((r) => (say = r)) });
  await runner.drop(id);
  say(undefined);
  await Bun.sleep(20);
  expect(h.specs).toHaveLength(0);
  await runner.dispose();
});

test("D1266: a folder chosen while their words are still read is the one, with one session; what the read says later changes nothing", async () => {
  for (const kind of ["repo", "none"] as const) {
    const h = port();
    const runner = make(h);
    const choir = kind === "repo" ? repoAt("choir") : "";
    let say!: (f: { place: Place; project: string }) => void;
    await task(runner, { origin: "you", placing: new Promise((r) => (say = r)) });
    expect(await runner.restartAt!(id, kind === "repo" ? { kind, device: "local", repoPath: choir } : { kind }, { over: { project: kind === "repo" ? "choir" : "" } })).toMatchObject({ ok: true });
    say({ place: { kind: "repo", device: "local", repoPath: "/nowhere/garden" }, project: "garden" });
    await until("its session", () => h.sessions.length);
    await Bun.sleep(30);
    expect(h.specs).toHaveLength(1);
    expect(opensOf().at(-1)!.place).toMatchObject(kind === "repo" ? { kind, repoPath: choir } : { kind });
    expect([opensOf().at(-1)!.placing, opensOf().at(-1)!.placeBy]).toEqual([undefined, undefined]);
    await runner.dispose();
    if (kind === "repo") anew();
  }
});

test("D1266: the folder their words mean is gone: it starts without one, and its record says which", async () => {
  const h = port();
  const runner = make(h);
  await task(runner, { origin: "you", placing: Promise.resolve({ place: { kind: "none" }, gone: "garden" }) });
  await until("its session", () => h.sessions.length);
  expect(opensOf().at(-1)).toMatchObject({ place: { kind: "none" }, placeGone: "garden" });
  await runner.dispose();
});

test("D1266: the folder changed on a running task: its session ends, it starts over there from its brief, and an untouched copy goes", async () => {
  const h = port();
  const runner = make(h);
  const [garden, choir] = [repoAt("garden"), repoAt("choir")];
  await task(runner, { origin: "you", place: { kind: "repo", device: "local", repoPath: garden }, placeBy: "words", project: "garden" });
  await runner.whenStarted(id);
  const was = (opensOf().at(-1)!.place as { worktree: string }).worktree;
  expect(await runner.restartAt!(id, { kind: "repo", device: "local", repoPath: choir }, { over: { project: "choir" } })).toMatchObject({ ok: true });
  await until("the second session", () => h.sessions.length === 2);
  await runner.whenStarted(id);
  expect(h.sessions[0]!.closed).toBe(true);
  expect(h.specs[1]!.resumeSessionId).toBeUndefined();
  const last = opensOf().at(-1)!;
  expect(last).toMatchObject({ project: "choir", place: { repoPath: choir }, brief: "Look at it well." });
  expect(last.placeBy).toBeUndefined();
  expect(heard(h.sessions[1]!)).toContain("Look at it well.");
  expect(existsSync(was)).toBe(false);
  // Without that, a started task keeps its folder.
  expect(await runner.restartAt!(id, { kind: "repo", device: "local", repoPath: garden })).toMatchObject({ ok: false });
  await runner.dispose();
});
