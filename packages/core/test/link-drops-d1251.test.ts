// D1251: a computer that drops its link for seconds is no answer to anything a task waits for. hel, 2026-12-22..30:
// 22 of 25 waits that "couldn't look" had only lost their computer for a moment (it closed midway, wasn't connected
// yet after a start, or didn't answer in time); each ended for good, and most then asked the person, who
// could not tell why. On a fake clock with a fake worker: each way a link fails, the end that can't be told now,
// and what the update puts right by itself.
import { afterEach, expect, test } from "bun:test";
import type { Bodies, CheckSpec, TaskCard } from "@ducter/protocol";
import { UnansweredError, type Runner, type WorkerLink, type WorkerLinks } from "@ducter/protocol/src/internal.ts";
import { markNotTaken } from "@ducter/protocol/src/offer.ts";
import type { CheckResult } from "@ducter/protocol/src/checks-run.ts";
import { join } from "node:path";
import { FakeClock } from "../src/clock.ts";
import { openLog } from "../src/log.ts";
import { createMcpHub } from "../src/mcp.ts";
import { createRegistry } from "../src/registry.ts";
import { WorkerInterruptedError, WorkerOfflineError } from "../src/workers.ts";
import { createWork } from "../src/work.ts";
import { tempDir, tick } from "./helpers.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;
const START = Date.parse("2026-12-30T07:00:00Z");
const ID = "tide-kite-lantern";
const flush = async () => {
  for (let i = 0; i < 20; i++) await tick();
};

let stops: (() => void)[] = [];
afterEach(() => {
  for (const s of stops.reverse()) s();
  stops = [];
});

const looksFor: CheckSpec = { argv: ["test", "-f", "/srv/out/done"], succeedWhen: { exitCode: 0 } };
type Answer = CheckResult | Error;
const not: CheckResult = { ok: true, met: false, summary: "exit 1" };
const met: CheckResult = { ok: true, met: true, summary: "exit 0" };

function boot(o: { dir?: string; clock?: FakeClock; workersUp?: boolean; runnerUp?: boolean; exec?: () => Promise<{ exitCode: number; stdout: string }> } = {}) {
  const t = o.dir ? { dir: o.dir, cleanup: () => {} } : tempDir();
  const clock = o.clock ?? new FakeClock(START);
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock });
  const tasks = createRegistry(log, clock);
  const s = { online: true, answer: not as Answer | ((op: CheckSpec) => Answer), looks: 0, workersUp: o.workersUp ?? true, runnerUp: o.runnerUp ?? true, takes: true };
  const link = {
    id: "dev-book",
    name: "book",
    online: () => s.online,
    call: async (_op: string, a: { spec: CheckSpec }) => {
      s.looks++;
      const r = typeof s.answer === "function" ? s.answer(a.spec) : s.answer;
      if (r instanceof Error) throw r;
      return r;
    },
  } as unknown as WorkerLink;
  const workers = { link: (d: string) => (d === "book" || d === "dev-book" ? link : undefined), list: () => [{ id: "dev-book", name: "book", online: s.online }] } as unknown as WorkerLinks;
  const heard: string[] = [];
  const kept: string[] = [];
  const runner = {
    send: async (_id: string, text: string, _m: unknown, _f: unknown, _c: unknown, _x: unknown, opts: { keep?: boolean }) => {
      if (!s.takes && !opts.keep) throw markNotTaken(new WorkerOfflineError("book"), "away");
      (s.takes ? heard : kept).push(text);
      return { delivered: "prompted" as const };
    },
    interrupt: async () => {},
  } as unknown as Runner;
  const work = createWork({ log, tasks, mcp: createMcpHub({ secret: "s" }), runner: () => (s.runnerUp ? runner : undefined), workers: () => (s.workersUp ? workers : undefined), clock, persona: "default", minEveryMs: 1000, restartLookMs: 10, exec: o.exec ?? (async () => ({ exitCode: 1, stdout: "" })) } as never);
  const stop = () => {
    work.stop();
    log.close();
  };
  stops.push(t.cleanup, stop);
  return { dir: t.dir, clock, log, tasks, work, s, heard, kept, stop: () => (stops.splice(stops.indexOf(stop), 1), stop()) };
}
type Boot = ReturnType<typeof boot>;
const open = (b: Boot, id = ID) => {
  b.log.append({ stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title: "Watch the build", project: "", place: { kind: "none", device: "book" }, harness: "codex", brief: "Watch it." } });
  b.tasks.setState(id, "working", "hot");
};
const arm = (b: Boot, x: object = {}) => b.work.waiters.arm({ reason: "the build is out", taskId: ID, check: looksFor, everyMs: 5 * MIN, until: new Date(START + 20 * HOUR).toISOString(), ...x });
const armed = (b: Boot) => b.work.waiters.views().filter((w) => w.state === "armed" && w.taskId === ID);
const card = (b: Boot): TaskCard => b.tasks.get(ID)!;
const pass = async (b: Boot, ms: number, step = MIN) => {
  for (let t = 0; t < ms; t += step) {
    b.clock.advance(step);
    await flush();
  }
};

for (const [how, err] of [
  ["it closed in the middle of the look", new WorkerOfflineError("book")],
  ["its Ducter restarted in the middle of the look", new WorkerInterruptedError("book: it restarted")],
  ["it didn't answer in time", new UnansweredError("book didn't answer check in 30 s")],
] as const)
  test(`the computer dropped out for a moment (${how}): the wait looks on, and comes true`, async () => {
    const b = boot();
    open(b);
    arm(b);
    b.s.answer = err;
    await pass(b, 5 * MIN);
    expect(b.s.looks).toBe(1);
    expect(armed(b)).toHaveLength(1);
    expect(card(b).attention).toBe("blocked");
    b.s.answer = met;
    await pass(b, 15 * MIN);
    expect(armed(b)).toHaveLength(0);
    expect(b.heard).toHaveLength(1);
    expect(b.heard[0]).not.toContain("can't run");
  });

test("Ducter just started and no computer is connected yet: the wait looks on", async () => {
  const b = boot({ workersUp: false });
  open(b);
  arm(b);
  await pass(b, 5 * MIN);
  expect(armed(b)).toHaveLength(1);
  b.s.workersUp = true;
  b.s.answer = met;
  await pass(b, 15 * MIN);
  expect(b.heard).toHaveLength(1);
});

test("a GitHub look whose reader dropped out looks on; nobody is told that GitHub can't be seen", async () => {
  const b = boot({ exec: async () => Promise.reject(new Error("spawn gh ENOENT")) });
  open(b);
  arm(b, { check: { argv: ["gh", "pr", "view", "7", "--repo", "o/r", "--json", "state"], succeedWhen: { path: "state", equals: "MERGED" } } });
  b.s.answer = new WorkerOfflineError("book");
  await pass(b, 5 * MIN);
  expect(armed(b)).toHaveLength(1);
  b.s.answer = (c) => (c.argv[1] === "auth" ? met : { ...met, summary: "MERGED" });
  await pass(b, 15 * MIN);
  expect(b.heard).toHaveLength(1);
});

test("a look that truly can't run still ends, and the task is told", async () => {
  const b = boot();
  open(b);
  arm(b);
  b.s.answer = { ok: false, met: false, summary: "pgrep is not installed here", error: "pgrep is not installed here" };
  await pass(b, 5 * MIN);
  expect(armed(b)).toHaveLength(0);
  expect(b.heard).toHaveLength(1);
  expect(b.heard[0]).toContain("pgrep is not installed here");
});

test("a wait that ends while its computer is away is told once it is back, and the person isn't asked", async () => {
  const b = boot();
  open(b);
  arm(b, { until: new Date(START + 10 * MIN).toISOString() });
  b.s.takes = false;
  b.s.online = false;
  await pass(b, 11 * MIN);
  expect(armed(b)).toHaveLength(0);
  expect(b.kept).toHaveLength(1); // on the Log: the runner says it when that computer is back
  expect(card(b).attention).not.toBe("needs_you");
});

test("a wait that ends before the runner is up is told once it is", async () => {
  const b = boot({ runnerUp: false });
  open(b);
  arm(b);
  b.s.answer = met;
  await pass(b, 5 * MIN);
  expect(armed(b)).toHaveLength(0);
  expect(card(b).attention).toBe("blocked");
  b.s.runnerUp = true;
  b.work.runnerUp();
  await flush();
  expect(b.heard).toHaveLength(1);
  b.work.runnerUp();
  await flush();
  expect(b.heard).toHaveLength(1);
});

/** As a Ducter before D1251 left it: the wait ended with the link's words, and the person asked in the same second. */
function cut(b: Boot, words = "book is not connected", att: "needs_you" | "blocked" = "needs_you") {
  open(b);
  const w = arm(b, { everyMs: 45 * MIN });
  b.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: { ...w, state: "cancelled", cantTell: `the look can't run: ${words}` } as Bodies["waiter"] });
  b.heard.length = 0;
  b.tasks.setState(ID, att, "parked", "it can no longer come true");
}
/** The start after the update; `then`: what came after the wait ended. */
async function updated(words: string | undefined, then?: (b: Boot) => void, later = MIN) {
  const a = boot({ runnerUp: false });
  cut(a, words);
  then?.(a);
  a.stop();
  const b = boot({ dir: a.dir, clock: new FakeClock(START + later) });
  const from = b.log.head();
  b.work.runnerUp();
  await flush();
  return { b, from };
}

for (const words of ["book is not connected", "book didn't answer check in 30 s", "book can't be reached"])
  test(`the update puts it right by itself (${words}): the wait looks on, no turn starts, and the next start does nothing`, async () => {
    const { b } = await updated(words);
    expect(armed(b)).toHaveLength(1);
    expect(card(b).attention).toBe("blocked");
    expect(b.heard).toHaveLength(0);
    const head = b.log.head();
    b.stop();
    const c = boot({ dir: b.dir, clock: new FakeClock(START + 2 * MIN) });
    c.work.runnerUp();
    await flush();
    expect(armed(c)).toHaveLength(1);
    expect(c.log.read({ fromSeq: head + 1, kinds: ["waiter"], limit: 10 })).toHaveLength(0);
    c.s.answer = met;
    await pass(c, 2 * MIN);
    expect(c.heard).toHaveLength(1);
  });

const task = (kind: "task_event" | "report", body: object) => (b: Boot) => void b.log.append({ stream: `task:${ID}`, origin: "task", kind, body: { taskId: ID, ...body } } as never);
for (const [what, words, then, later] of [
  ["its time is past", undefined, undefined, 21 * HOUR],
  ["it couldn't run for another reason", "pgrep is not installed here", undefined, MIN],
  ["the task heard words since", undefined, task("task_event", { role: "user", from: "user", text: "Go on" }), MIN],
  ["it reported since", undefined, task("report", { state: "progress", summary: "Looked by hand.", questions: [], evidence: [] }), MIN],
  ["another wait took its place", undefined, (b: Boot) => void arm(b, { reason: "the other build" }), MIN],
  ["the task is finished", undefined, (b: Boot) => void b.tasks.setState(ID, "done", "parked"), MIN],
] as const)
  test(`the update leaves a wait alone: ${what}`, async () => {
    const { b, from } = await updated(words, then as (b: Boot) => void, later);
    expect(b.log.read({ fromSeq: from + 1, kinds: ["waiter"], limit: 10 }).filter((e) => (e.body as Bodies["waiter"]).state === "armed")).toHaveLength(0);
  });

// ---------- finished work a later turn left standing ----------

const line = (b: Boot, body: object) => void b.log.append({ stream: `task:${ID}`, origin: "task", kind: "task_event", body: { taskId: ID, ...body } } as never);
const done = (b: Boot, x: object = {}) => {
  open(b);
  b.log.append({ stream: `task:${ID}`, origin: "task", kind: "report", body: { taskId: ID, state: "done", summary: "It is in.", questions: [], evidence: [], ...x } });
  b.tasks.setState(ID, "done_claimed", "hot");
  b.tasks.setState(ID, "done", "warm");
};
const failedTurn = (b: Boot, failure: string) => {
  line(b, { role: "system", text: `turn failed (${failure})`, raw: { kind: "turn_ended", outcome: "failed", failure } });
  b.tasks.setState(ID, "blocked", "parked");
};
const limitWait = (b: Boot) => b.work.waiters.arm({ reason: "the limit resets", taskId: ID, at: new Date(START + 100 * HOUR).toISOString(), wakes: "task", limit: { harness: "codex", resetKnown: true } } as never);
const news = { role: "user", from: "partner", text: "News.", raw: { cause: "news", delivered: "turn" } };
/** Words from before there were causes: only who said them. */
const older = { role: "user", from: "partner", text: "One more thing.", conversation: true, raw: { delivered: "turn" } };

for (const [what, make, att] of [
  ["news, and its agent's plan had run out", (b: Boot) => (done(b), line(b, news), failedTurn(b, "quota"), limitWait(b)), "done"],
  ["older words of Ducter's, nobody asked", (b: Boot) => (done(b), line(b, older), line(b, { role: "tool", tool: { name: "Bash" } }), failedTurn(b, "unknown")), "done"],
  ["the person spoke before those older words", (b: Boot) => (done(b), b.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "Add the other one too" } } as never), line(b, older), failedTurn(b, "unknown")), "blocked"],
  ["the person asked for more", (b: Boot) => (done(b), line(b, { ...news, from: "user", raw: { cause: "person" } }), failedTurn(b, "quota"), limitWait(b)), "blocked"],
  ["its report asks something", (b: Boot) => (done(b, { questions: [{ text: "Which port?" }] }), line(b, news), failedTurn(b, "unknown")), "blocked"],
  ["it was in the middle of something when the plan ran out", (b: Boot) => (done(b), line(b, news), line(b, { role: "tool", tool: { name: "Bash" } }), failedTurn(b, "quota"), limitWait(b)), "blocked"],
  ["it rests on a wait of its own", (b: Boot) => (done(b), line(b, news), failedTurn(b, "unknown"), void arm(b)), "blocked"],
] as const)
  test(`finished, then a later turn failed (${what}): ${att === "done" ? "the update finishes it again, and no turn starts" : "it stands as it did"}`, async () => {
    const a = boot({ runnerUp: false });
    make(a);
    a.stop();
    const b = boot({ dir: a.dir, clock: new FakeClock(START + MIN) });
    const had = armed(b).length;
    b.work.runnerUp();
    await flush();
    expect(card(b).attention).toBe(att);
    expect(armed(b)).toHaveLength(att === "done" ? 0 : had);
    expect(b.heard).toHaveLength(0);
    const head = b.log.head();
    b.work.runnerUp();
    await flush();
    expect(b.log.head()).toBe(head);
  });

test("a goal whose check couldn't reach its computer isn't a try that got nowhere: it is judged when the check has run", async () => {
  const b = boot();
  open(b);
  b.work.untils.start({ taskId: ID, condition: "the build is out", check: looksFor });
  b.s.answer = new WorkerOfflineError("book");
  b.log.append({ stream: `task:${ID}`, origin: "task", kind: "report", body: { taskId: ID, state: "done", summary: "Should be out.", questions: [], evidence: [] } });
  await flush();
  const tries = () => b.log.read({ kinds: ["until_try"], limit: 10 }).map((e) => (e.body as Bodies["until_try"]).verdict);
  expect(tries()).toEqual([]);
  b.s.answer = met;
  await pass(b, 2 * MIN);
  expect(tries()).toEqual(["met"]);
});
