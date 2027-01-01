// D1253: a background job holds its task at work only while it shows life. Found on a real home: three
// subagents, one never said to have ended; the turn had reported progress; the last two shells ended; then
// hours of silence behind "working". Time is faked from the moment the session is up.
import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies } from "@ducter/protocol";
import type { HarnessEvent, HarnessPort, SessionLinks, SessionSpec } from "@ducter/protocol/src/internal.ts";
import { createRunner, NUDGE, registerTaskTools, type RunnerOptions } from "../src/index.ts";
import { LIFE_EVERY_MS, Normalizer } from "../src/normalize.ts";
import { createFakeCore, waitFor, type FakeCore } from "./fake-core.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;
const QUIET = "Background work you started in this task has gone quiet";
const ID = "tsk00001";

let dir: string;
let core: FakeCore;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ducter-job-lives-"));
  core = createFakeCore(join(dir, "data"));
  registerTaskTools(core);
});
afterEach(() => {
  jest.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

class Session {
  sent: string[] = [];
  canSteer = true;
  closed = false;
  isBusy = false;
  linkKey?: string;
  private buf: HarnessEvent[] = [];
  private wake?: () => void;
  constructor(readonly id: string) {}
  busy = () => this.isBusy;
  async send(text: string) {
    this.sent.push(text);
  }
  async interrupt() {}
  async close() {
    this.closed = true;
    this.wake?.();
  }
  emit(...evs: HarnessEvent[]) {
    this.buf.push(...evs);
    this.wake?.();
  }
  async *events(): AsyncGenerator<HarnessEvent> {
    for (;;) {
      while (!this.buf.length && !this.closed) await new Promise<void>((r) => (this.wake = r));
      const v = this.buf.shift();
      if (!v) return;
      yield v;
    }
  }
}
class Port {
  sessions: Session[] = [];
  async start(spec: SessionSpec) {
    const s = new Session(spec.resumeSessionId ?? `s${this.sessions.length + 1}`);
    this.sessions.push(s);
    return s;
  }
}

const job = (id: string, act: "started" | "ended", type = "agent"): HarnessEvent => ({ role: "system", text: `${act}: ${id}`, raw: { kind: "background", background: { id, act, type, what: `job ${id}` } } });
const alive = (...jobs: string[]): HarnessEvent => ({ role: "system", raw: { kind: "job_alive", jobs } });
const turnEnd: HarnessEvent = { role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } };
const card = () => core.tasks.get(ID)!;
const stands = () => `${card().attention}/${card().residency}`;
const events = () => core.log.read({ stream: `task:${ID}`, kinds: ["task_event"], limit: 1000 }).map((e) => e.body as Bodies["task_event"]);
const settle = async () => {
  for (let i = 0; i < 60; i++) await Promise.resolve();
};
const pass = async (ms: number) => {
  for (let left = ms; left > 0; left -= MIN) jest.advanceTimersByTime(Math.min(left, MIN)), await settle();
};
const report = (state = "progress") => core.call("report_to_main", { state, summary: "Two of three parts are in.", ...(state === "done" ? { evidence: [{ kind: "log", label: "l", ref: "r" }] } : {}) }, ID);

async function open(o: Partial<RunnerOptions> & { harness?: "claude-code" | "codex"; port?: Port } = {}) {
  const { harness = "claude-code", port = new Port(), ...opts } = o;
  const runner = createRunner(core, { harness: port as unknown as HarnessPort, newId: () => ID, ...opts });
  await runner.openTask({ persona: "p1", title: "Three parts", brief: "b", harness });
  await runner.whenStarted(ID);
  jest.useFakeTimers({ now: Date.now() });
  const s = port.sessions[0]!;
  const asks = () => s.sent.filter((x) => x.includes(QUIET));
  return { runner, port, s, asks };
}
/** The shape found: three subagents, their two shells, a progress report, the turn's end. */
async function found(s: Session) {
  s.emit(job("a1", "started"), job("a2", "started"), job("a3", "started"));
  await settle();
  await report();
  s.emit(job("sh1", "started", "shell"), job("sh2", "started", "shell"), turnEnd);
  await settle();
  await pass(8 * MIN);
  s.emit(job("a1", "ended"), job("a2", "ended"), job("sh1", "ended", "shell"), job("sh2", "ended", "shell"));
  await settle();
}

test("one subagent never says it ended: after an hour one turn names it; after another it holds nothing, and nothing was closed", async () => {
  const { runner, s, asks } = await open();
  await found(s);
  expect(stands()).toBe("working/hot");
  await pass(51 * MIN); // 59 since the turn's end
  expect(asks()).toEqual([]);
  await pass(2 * MIN);
  expect(asks().length).toBe(1);
  expect(asks()[0]).toContain("`job a3`: nothing for 60 min");
  expect(asks()[0]).not.toContain("job a1");
  expect(asks()[0]).toContain("may still be running");
  // It says it still waits: another hour, and no second turn about the same quiet job.
  await report();
  s.emit(turnEnd);
  await settle();
  await pass(58 * MIN);
  expect(stands()).toBe("working/hot");
  await pass(3 * MIN);
  expect(stands()).toBe("blocked/warm");
  await pass(8 * HOUR);
  expect(asks().length).toBe(1);
  expect(s.sent).not.toContain(NUDGE);
  expect(s.closed).toBe(false);
  // Its end, hours later, is still news.
  s.emit(job("a3", "ended"));
  await settle();
  await pass(2 * MIN);
  expect(s.sent.at(-1)).toContain("`job a3` finished");
  await runner.dispose();
});

test("steps of its own keep it: no turn for as long as they come, none logged; quiet after that, it is asked again", async () => {
  const { runner, s, asks } = await open();
  await found(s);
  const n = events().length;
  for (let i = 0; i < 20; i++) await pass(30 * MIN), s.emit(alive("a3")), await settle();
  expect(asks()).toEqual([]);
  expect(stands()).toBe("working/hot");
  expect(events().length).toBe(n);
  await pass(61 * MIN);
  expect(asks().length).toBe(1);
  s.emit(turnEnd, alive("a3"));
  await settle();
  await pass(61 * MIN);
  expect(asks().length).toBe(2);
  await runner.dispose();
});

test("one that had gone quiet and takes a step again: its task is at work again", async () => {
  const { runner, s } = await open();
  await found(s);
  await pass(61 * MIN);
  await report();
  s.emit(turnEnd);
  await settle();
  await pass(61 * MIN);
  expect(stands()).toBe("blocked/warm");
  s.emit(alive("a3"));
  await settle();
  expect(stands()).toBe("working/hot");
  await runner.dispose();
});

test("it said itself that it is blocked: a late step doesn't put it back to work", async () => {
  const { runner, s } = await open();
  await found(s);
  await pass(61 * MIN);
  s.emit(turnEnd);
  await settle();
  await pass(61 * MIN);
  await runner.send(ID, "How is it?", undefined, "user");
  await report("blocked");
  s.emit(turnEnd);
  await settle();
  s.emit(alive("a3"));
  await settle();
  expect(card().attention).toBe("blocked");
  await runner.dispose();
});

test("after their Stop a late step changes nothing", async () => {
  const { runner, s, asks } = await open();
  await found(s);
  await pass(61 * MIN);
  s.emit(turnEnd);
  await settle();
  await pass(61 * MIN);
  expect(stands()).toBe("blocked/warm");
  await runner.interrupt(ID);
  await settle();
  core.tasks.stopOf = () => ({ why: "stop" }) as never;
  s.emit(alive("a3"));
  await settle();
  expect(stands()).toBe("blocked/warm");
  await pass(3 * HOUR);
  expect(stands()).toBe("blocked/warm");
  expect(asks().length).toBe(1);
  await runner.dispose();
});

test("while another job shows life nobody is asked about the quiet one", async () => {
  const { runner, s, asks } = await open();
  s.emit(job("a1", "started"), job("a2", "started"), turnEnd);
  await settle();
  for (let i = 0; i < 6; i++) await pass(30 * MIN), s.emit(alive("a1")), await settle();
  expect(asks()).toEqual([]);
  await runner.dispose();
});

test("a silent build of 50 minutes gets no turn but the one its end brings", async () => {
  const { runner, s, asks } = await open();
  s.emit(job("b1", "started", "shell"));
  await settle();
  await report();
  s.emit(turnEnd);
  await settle();
  const n = s.sent.length;
  await pass(50 * MIN);
  expect(s.sent.length).toBe(n);
  s.emit(job("b1", "ended", "shell"));
  await settle();
  await pass(2 * MIN);
  expect(s.sent.length).toBe(n + 1);
  expect(asks()).toEqual([]);
  await runner.dispose();
});

test("a turn since counts as much as a sign of its own: the hour is from the later", async () => {
  const { runner, s, asks } = await open();
  s.emit(job("b1", "started", "shell"));
  await settle();
  await pass(50 * MIN); // its turn goes on
  await report();
  s.emit(turnEnd);
  await settle();
  await pass(58 * MIN);
  expect(asks()).toEqual([]);
  await pass(3 * MIN);
  expect(asks().length).toBe(1);
  await runner.dispose();
});

test("Codex terminals that never end: one turn after an hour, not a rest that lasts till someone writes", async () => {
  const { runner, s, asks } = await open({ harness: "codex" });
  s.emit(job("exec-1", "started", "shell"), job("exec-2", "started", "shell"), turnEnd);
  await settle();
  await pass(61 * MIN);
  expect(asks().length).toBe(1);
  expect(asks()[0]).toContain("`job exec-1`: nothing for 60 min");
  expect(asks()[0]).toContain("`job exec-2`: nothing for 60 min");
  // It ended that turn without a word: no nudge about it while the terminals may run; then the partner has it.
  s.emit(turnEnd);
  await settle();
  await pass(61 * MIN);
  expect(asks().length).toBe(1);
  expect(stands()).toBe("blocked/warm");
  expect(events().some((e) => (e.raw as { stall?: true } | undefined)?.stall)).toBe(true);
  await runner.dispose();
});

test("a finished task, or one that asks the person, isn't woken for a quiet job", async () => {
  const { runner, s, asks } = await open();
  s.emit(job("b1", "started", "shell"));
  await settle();
  await report("done");
  s.emit(turnEnd);
  await settle();
  await pass(3 * HOUR);
  expect(asks()).toEqual([]);
  expect(stands()).toBe("done_claimed/warm");
  expect(s.closed).toBe(false);
  await runner.dispose();
});

test("the session is let go only at the ceiling", async () => {
  const { runner, s } = await open();
  s.emit(job("b1", "started", "shell"));
  await settle();
  await report("done");
  s.emit(turnEnd);
  await settle();
  await pass(11 * HOUR);
  expect(s.closed).toBe(false);
  await pass(2 * HOUR);
  expect(s.closed).toBe(true);
  await runner.dispose();
});

test("the follow-up names the waits that keep seeing the same", async () => {
  core.waitsStuck = (id, ms) => (id === ID && ms === HOUR ? [{ id: "w_1", reason: "the build finishes", saw: "[exited with code 144]", hours: 20 }] : []);
  const { runner, s, asks } = await open();
  await found(s);
  await pass(61 * MIN);
  expect(asks()[0]).toContain("- the build finishes (w_1): the same for 20 h, last saw `[exited with code 144]`");
  await runner.dispose();
});

/** The home's rows of the sessions it has open, as they outlast it. */
function keepsLinks() {
  const rows = new Map<string, any>();
  (core.log as { sessionLinks?: SessionLinks }).sessionLinks = {
    get: (id: string) => rows.get(id),
    put: (r: any) => void rows.set(r.taskId, structuredClone(r)),
    advance: (id: string, key: string, n: number, state: () => unknown, fn?: () => void) => {
      fn?.();
      const r = rows.get(id);
      if (r?.key === key) (r.n = n), (r.state = structuredClone(state()));
    },
    drop: (id: string, key: string) => void (rows.get(id)?.key === key && rows.delete(id)),
    list: () => [...rows.values()],
  } as unknown as SessionLinks;
  return rows;
}
/** A computer whose sessions outlast the home. */
class Lasting extends Port {
  n = 0;
  override async start(spec: SessionSpec) {
    const s = await super.start(spec);
    return (s.linkKey = "k1"), s;
  }
  async attach() {
    const s = new Session("s1");
    s.linkKey = "k1";
    return this.sessions.push(s), { session: s, more: false };
  }
}

test("a restart in the middle: the next home goes on counting, and asks no second time", async () => {
  const rows = keepsLinks();
  const at = (n: number, e: HarnessEvent): HarnessEvent => ({ ...e, at: n });
  const { runner, s } = await open({ port: new Lasting() });
  s.emit(at(1, job("a3", "started")));
  await settle();
  await report();
  s.emit(at(2, turnEnd));
  await settle();
  await pass(40 * MIN);
  await runner.dispose();

  const start = async () => {
    const port = new Lasting();
    const time = Date.now();
    jest.useRealTimers();
    jest.setSystemTime(time);
    const r = createRunner(core, { harness: port as unknown as HarnessPort, newId: () => "x" });
    await waitFor(() => port.sessions.length === 1, "taken up");
    await r.whenStarted(ID);
    jest.useFakeTimers({ now: time });
    return { r, s: port.sessions[0]! };
  };
  const two = await start();
  // The timers of the start were real ones: the turn's own end sets a faked one, as any end does.
  two.s.emit(at(3, turnEnd));
  await settle();
  await pass(61 * MIN);
  expect(two.s.sent.filter((x) => x.includes(QUIET)).length).toBe(1);
  expect(rows.get(ID).state.bg[0][1].asked).toBe(true); // kept with the turn the question opened
  await two.r.dispose();
  const three = await start();
  three.s.emit(at(4, turnEnd));
  await settle();
  await pass(3 * HOUR);
  expect(three.s.sent.filter((x) => x.includes(QUIET))).toEqual([]);
  expect(stands()).toBe("blocked/warm");
  expect(rows.get(ID).state.bg[0][1].quiet).toBe(true);
  await three.r.dispose();
});

test("D1309: a finished task's agent is closed after the quiet wait, also by a home that only took it up again; one at work is left alone", async () => {
  const rows = keepsLinks();
  const { runner, s } = await open({ port: new Lasting() });
  await report("done");
  s.emit({ ...turnEnd, at: 1 });
  await settle();
  jest.useRealTimers();
  await runner.dispose();
  expect([s.closed, rows.has(ID)]).toEqual([false, true]);
  const next = async (isBusy: boolean) => {
    const port = new Lasting();
    const attach = port.attach.bind(port);
    port.attach = async () => {
      const got = await attach();
      return (got.session.isBusy = isBusy), got;
    };
    const r = createRunner(core, { harness: port as unknown as HarnessPort, newId: () => "x", parkIdleMs: 40 });
    await waitFor(() => port.sessions.length === 1, "taken up");
    await r.whenStarted(ID);
    return { r, s: port.sessions[0]! };
  };
  const two = await next(true);
  await Bun.sleep(150);
  expect(two.s.closed).toBe(false);
  await two.r.dispose();
  const three = await next(false);
  await waitFor(() => three.s.closed, "closed");
  await waitFor(() => !rows.has(ID), "its row gone");
  expect([card().residency, three.s.sent]).toEqual(["parked", []]);
  await three.r.dispose();
});

test("whose step it was: by the path the harness gave its job, else every subagent it gave none for; at most every five minutes", () => {
  jest.useFakeTimers({ now: Date.parse("2027-01-01T08:00:00Z") });
  const n = new Normalizer(() => undefined);
  const lives = (ev: Parameters<Normalizer["push"]>[0]) => n.push(ev).flatMap((e) => ((e.raw as { kind?: string; jobs?: string[] } | undefined)?.kind === "job_alive" ? (e.raw as { jobs: string[] }).jobs : []));
  const step = (...agentPath: string[]) => lives({ kind: "tool_call_started", callId: "x", tool: "Bash", agentPath });
  n.push({ kind: "task_started", taskId: "a1", taskType: "agent", background: true, childAgentPath: ["call-1"] });
  n.push({ kind: "task_started", taskId: "a2", taskType: "agent", background: true });
  n.push({ kind: "task_started", taskId: "b1", taskType: "shell", background: true });
  expect(step("call-1")).toEqual(["a1"]);
  expect(step("call-1", "deeper")).toEqual([]); // just said
  expect(step("call-9")).toEqual(["a2"]);
  jest.advanceTimersByTime(LIFE_EVERY_MS);
  expect(step("call-1", "deeper")).toEqual(["a1"]);
  // Learned after a resume.
  n.push({ kind: "task_updated", taskId: "a2", childAgentPath: ["call-2"] });
  jest.advanceTimersByTime(LIFE_EVERY_MS);
  expect(step("call-2")).toEqual(["a2"]);
  expect(step("call-9")).toEqual(["a1"]); // every path known, none of them this one: any may be it
  n.push({ kind: "task_ended", taskId: "a1", status: "completed" });
  jest.advanceTimersByTime(LIFE_EVERY_MS);
  expect(step("call-1")).toEqual([]);
  // A Codex terminal still printing after its turn.
  n.push({ kind: "tool_call_started", callId: "exec-1", tool: "commandExecution", input: "make" });
  n.push({ kind: "turn_ended", outcome: { kind: "completed" } });
  expect(lives({ kind: "task_updated", taskId: "a2", description: "Reading the page" })).toEqual(["a2"]);
  expect(lives({ kind: "tool_call_progress", callId: "exec-1", outputDelta: "." })).toEqual(["exec-1"]);
});
