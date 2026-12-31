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
  for (let i = 0; i < 8; i++) await tick();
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
  const s = { online: true, answer: not as Answer | ((op: CheckSpec) => Answer), looks: 0, workersUp: o.workersUp ?? true, runnerUp: o.runnerUp ?? true, takes: true, door: undefined as string | undefined };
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
  const runner = {
    send: async (_id: string, text: string, _m: unknown, _f: unknown, _c: unknown, _x: unknown, opts: { keep?: boolean }) => {
      if (!s.takes && !opts.keep) throw markNotTaken(new WorkerOfflineError("book"), "away");
      heard.push(text);
      return { delivered: "prompted" as const };
    },
    interrupt: async () => {},
    drop: async () => {},
    atDoor: () => s.door,
  } as unknown as Runner;
  const work = createWork({ log, tasks, mcp: createMcpHub({ secret: "s" }), runner: () => (s.runnerUp ? runner : undefined), workers: () => (s.workersUp ? workers : undefined), clock, persona: "default", minEveryMs: 1000, restartLookMs: 10, exec: o.exec ?? (async () => ({ exitCode: 1, stdout: "" })) } as never);
  const stop = () => {
    work.stop();
    log.close();
  };
  stops.push(t.cleanup, stop);
  return { dir: t.dir, clock, log, tasks, work, s, heard, stop: () => (stops.splice(stops.indexOf(stop), 1), stop()) };
}
type Boot = ReturnType<typeof boot>;
const open = (b: Boot, id = ID) => {
  b.log.append({ stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title: "Watch the build", project: "", place: { kind: "none", device: "book" }, harness: "codex", brief: "Watch it." } });
  b.tasks.setState(id, "working", "hot");
};
/** Its place is this computer now. */
const toHere = (b: Boot) => b.log.append({ stream: `task:${ID}`, origin: "partner", kind: "task_open", body: { taskId: ID, title: "Watch the build", project: "", place: { kind: "none" }, harness: "codex", brief: "Watch it." } });
const arm = (b: Boot, x: object = {}) => b.work.waiters.arm({ reason: "the build is out", taskId: ID, check: looksFor, everyMs: 5 * MIN, until: new Date(START + 20 * HOUR).toISOString(), ...x });
const armed = (b: Boot) => b.work.waiters.views().filter((w) => w.state === "armed" && w.taskId === ID);
const card = (b: Boot): TaskCard => b.tasks.get(ID)!;
const pass = async (b: Boot, ms: number, step = 5 * MIN) => {
  for (let t = 0; t < ms; t += step) {
    b.clock.advance(Math.min(step, ms - t));
    await flush();
  }
};

for (const [how, err] of [
  ["it closed in the middle of the look", new WorkerOfflineError("book")],
  ["its Ducter restarted in the middle of the look", new WorkerInterruptedError("book: it restarted")],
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

test("a computer that is connected and doesn't answer is asked once more; then the wait looks on (D1268)", async () => {
  const b = boot();
  open(b);
  arm(b);
  let n = 0;
  const silent = new UnansweredError("book didn't answer check in 30 s");
  b.s.answer = () => (n++ ? not : silent);
  await pass(b, 5 * MIN);
  expect(b.s.looks).toBe(2);
  expect(armed(b)).toHaveLength(1);
  b.s.answer = silent;
  await pass(b, 5 * MIN);
  expect(b.s.looks).toBe(4);
  expect(armed(b)).toHaveLength(1);
  expect(b.heard).toHaveLength(0);
});

// D1268: hel, 2026-12-31 04:46Z: the home's network stalled for a minute, 24 looks ran out of time in four seconds,
// and every one of those waits ended for good; tasks whose computer had dropped out with it asked the person.
const outOfTime: CheckResult = { ok: false, met: false, summary: "timed out after 20 s", error: "timed out after 20 s" }; // as an older worker says it
test("a look that ran out of time is no answer: the wait looks on, nobody is asked, and it comes true", async () => {
  const b = boot();
  open(b);
  arm(b);
  b.s.answer = outOfTime;
  await pass(b, 15 * MIN);
  expect(b.s.looks).toBeGreaterThan(1);
  expect(armed(b)).toHaveLength(1);
  expect(card(b).attention).toBe("blocked");
  expect(b.heard).toHaveLength(0);
  b.s.answer = met;
  await pass(b, 40 * MIN);
  expect(b.heard).toHaveLength(1);
  expect(b.heard[0]).not.toContain("timed out");
});

test("the same for a look at the home itself", async () => {
  let slow = true;
  const b = boot({ exec: async () => (slow ? Promise.reject(new Error("timed out after 20 s")) : { exitCode: 0, stdout: "" }) });
  open(b);
  toHere(b);
  arm(b);
  await pass(b, 15 * MIN);
  expect(armed(b)).toHaveLength(1);
  slow = false;
  await pass(b, 40 * MIN);
  expect(b.heard).toHaveLength(1);
});

test("a look that never answers in time is told to the task, once it has gone on for a while; one answer starts the count again", async () => {
  const b = boot();
  open(b);
  arm(b);
  b.s.answer = outOfTime;
  await pass(b, 60 * MIN);
  b.s.answer = not;
  await pass(b, 40 * MIN);
  expect(armed(b)).toHaveLength(1);
  b.s.answer = outOfTime;
  await pass(b, 60 * MIN);
  expect(armed(b)).toHaveLength(1);
  await pass(b, 4 * HOUR);
  expect(armed(b)).toHaveLength(0);
  expect(b.heard).toHaveLength(1);
  expect(b.heard[0]).toContain("looks in a row got no answer");
});

for (const what of ["stops the wait", "ends the task", "moves the task to another computer"])
  test(`the person ${what} while its computer is away: ${what.startsWith("moves") ? "it looks there" : "nothing looks or wakes it when that computer is back"}`, async () => {
    let here = 0;
    const b = boot({ exec: async () => (here++, { exitCode: 0, stdout: "" }) });
    open(b);
    arm(b);
    b.s.online = false;
    await pass(b, 6 * MIN);
    expect(armed(b)).toHaveLength(1);
    if (what.startsWith("stops")) b.work.waiters.cancel(armed(b)[0]!.waiterId, { by: "user" });
    else if (what.startsWith("ends")) await b.work.endTask(ID);
    else toHere(b);
    b.s.answer = met;
    b.s.online = !what.startsWith("moves");
    await pass(b, 60 * MIN);
    expect(b.s.looks).toBe(0);
    expect(armed(b)).toHaveLength(0);
    expect([here, b.heard.length]).toEqual(what.startsWith("moves") ? [1, 1] : [0, 0]);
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
  toHere(b); // only the reader is elsewhere
  arm(b, { check: { argv: ["gh", "pr", "view", "7", "--repo", "o/r", "--json", "state"], succeedWhen: { path: "state", equals: "MERGED" } } });
  b.s.answer = new WorkerOfflineError("book");
  await pass(b, 5 * MIN);
  expect(armed(b)).toHaveLength(1);
  b.s.answer = (c) => (c.argv[1] === "auth" ? met : { ...met, summary: "MERGED" });
  await pass(b, 15 * MIN);
  expect(b.heard).toHaveLength(1);
});

test("a GitHub look whose reader isn't connected waits for it only when it has read before", async () => {
  for (const known of [true, false]) {
    const b = boot({ exec: async () => Promise.reject(new Error("spawn gh ENOENT")) });
    open(b);
    b.s.answer = (c) => (c.argv[1] === "auth" ? met : { ...not, summary: "OPEN" });
    if (!known) b.s.online = false;
    arm(b, { check: { argv: ["gh", "pr", "view", "7", "--repo", "o/r", "--json", "state"], succeedWhen: { path: "state", equals: "MERGED" } } });
    toHere(b);
    await pass(b, 5 * MIN);
    b.s.online = false;
    await pass(b, 20 * MIN);
    expect(armed(b)).toHaveLength(known ? 1 : 0);
  }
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

/** As a Ducter before D1251 left it: the wait ended with the link's words, and the person asked in the same second. */
function cut(b: Boot, words = "book is not connected", att: "needs_you" | "blocked" = "needs_you") {
  open(b);
  const w = arm(b, { everyMs: 45 * MIN });
  b.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: { ...w, state: "cancelled", cantTell: `the look can't run: ${words}` } as Bodies["waiter"] });
  b.heard.length = 0;
  b.tasks.setState(ID, att, "parked", "it can no longer come true");
}
/** The start after the update; `then`: what came after the wait ended. */
async function updated(words: string | undefined, then?: ((b: Boot) => void) | "stop", later = MIN) {
  const a = boot({ runnerUp: false });
  cut(a, words);
  if (typeof then === "function") then(a);
  a.stop();
  const b = boot({ dir: a.dir, clock: new FakeClock(START + later) });
  const from = b.log.head();
  if (then === "stop") b.s.door = "stop";
  b.work.runnerUp();
  await flush();
  return { b, from };
}

for (const words of ["book is not connected", "book didn't answer check in 30 s", "book can't be reached", "timed out after 20 s"])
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
  ["it is in rounds, which bring their own", undefined, (b: Boot) => void b.work.loops.startFile(ID, { everyMs: HOUR }), MIN],
  ["the person was asked something", undefined, (b: Boot) => void b.log.append({ stream: "channel", origin: "task", kind: "decision", body: { decisionId: "d1", taskId: ID, kind: "question", title: "Which port?", options: [{ id: "a", label: "80" }], reversible: true } } as never), MIN],
  ["the person stopped it", undefined, "stop", MIN],
  ["the task is finished", undefined, (b: Boot) => void b.tasks.setState(ID, "done", "parked"), MIN],
] as const)
  test(`the update leaves a wait alone: ${what}`, async () => {
    const { b, from } = await updated(words, then as never, later);
    expect(b.log.read({ fromSeq: from + 1, kinds: ["waiter"], limit: 10 }).filter((e) => (e.body as Bodies["waiter"]).state === "armed")).toHaveLength(0);
  });

test("a reminder about the task, set or gone since, hides no wait that was cut short", async () => {
  for (const over of [true, false]) {
    const { b } = await updated(undefined, (a) => {
      const w = a.work.waiters.arm({ reason: "ask how it went", taskId: ID, at: new Date(START + 2 * HOUR).toISOString() });
      if (over) a.work.waiters.cancel(w.waiterId, { by: "user" });
    });
    expect(armed(b).filter((w) => w.reason === "the build is out")).toHaveLength(1);
  }
});

test("what the update brings back looks one after the other, not all at once", async () => {
  const a = boot({ runnerUp: false });
  for (const id of ["t-1", "t-2", "t-3"]) {
    open(a, id);
    const w = arm(a, { taskId: id });
    a.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: { ...w, state: "cancelled", cantTell: "the look can't run: book is not connected" } as Bodies["waiter"] });
    a.tasks.setState(id, "needs_you", "parked");
  }
  a.stop();
  const b = boot({ dir: a.dir, clock: new FakeClock(START + MIN) });
  b.work.runnerUp();
  const at: number[] = [];
  for (let i = 0; i < 4; i++) b.clock.advance(10), await flush(), at.push(b.s.looks);
  expect(at).toEqual([1, 2, 3, 3]);
});

// ---------- finished work a later turn left standing ----------

const line = (b: Boot, body: object) => void b.log.append({ stream: `task:${ID}`, origin: "task", kind: "task_event", body: { taskId: ID, ...body } } as never);
const done = (b: Boot, x: object = {}) => {
  open(b);
  b.log.append({ stream: `task:${ID}`, origin: "task", kind: "report", body: { taskId: ID, state: "done", summary: "It is in.", questions: [], evidence: [], ...x } });
  b.tasks.setState(ID, "done_claimed", "hot");
  b.tasks.setState(ID, "done", "warm");
};
const OUT = "You've hit your usage limit";
const failedTurn = (b: Boot, failure: string) => {
  line(b, { role: "system", text: `turn failed (${failure})`, raw: { kind: "turn_ended", outcome: "failed", failure, reason: OUT } });
  b.tasks.setState(ID, "blocked", "parked");
};
const limitWait = (b: Boot) => b.work.waiters.arm({ reason: "the limit resets", taskId: ID, at: new Date(START + 100 * HOUR).toISOString(), wakes: "task", limit: { harness: "codex", resetKnown: true } } as never);
const news = { role: "user", from: "partner", text: "News.", raw: { cause: "news", delivered: "turn" } };
/** Words from before there were causes: only who said them. */
const older = { role: "user", from: "partner", text: "One more thing.", conversation: true, raw: { delivered: "turn" } };

const words = (text: string) => (b: Boot) => line(b, { role: "assistant", text });
const tool = (b: Boot) => line(b, { role: "tool", tool: { name: "Bash" } });
const heardNews = (b: Boot) => (done(b), line(b, news));
const pr = (state: string) => (b: Boot) => b.log.append({ stream: `task:${ID}`, origin: "system", kind: "owned_news", body: { taskId: ID, pr: "o/r#7", seen: { state } } } as never);

for (const [what, make, att] of [
  ["news, and its agent's plan had run out", [heardNews, failedTurn, limitWait], "done"],
  ["the same, and the agent said the failure in words", [heardNews, words(`${OUT}.`), failedTurn], "done"],
  ["the turn it reported in had closing words", [done, tool, words("All in."), (b: Boot) => line(b, news), failedTurn], "done"],
  ["older words of Ducter's, nobody asked", [done, (b: Boot) => line(b, older), failedTurn], "done"],
  ["the person spoke before those older words", [done, (b: Boot) => b.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "Add the other one too" } } as never), (b: Boot) => line(b, older), failedTurn], "blocked"],
  ["somebody typed those older words in the task", [done, (b: Boot) => line(b, { ...older, from: "user" }), failedTurn], "blocked"],
  ["it reported again since, and not that it is done", [done, (b: Boot) => b.log.append({ stream: `task:${ID}`, origin: "task", kind: "report", body: { taskId: ID, state: "progress", summary: "One more thing.", questions: [], evidence: [] } }), (b: Boot) => b.tasks.setState(ID, "done", "warm"), (b: Boot) => line(b, news), failedTurn], "blocked"],
  ["it has things left on its list, which nothing but the list ends", [heardNews, failedTurn, limitWait, "unfinished"], "blocked"],
  ["those older words were an answer", [done, (b: Boot) => line(b, { ...older, raw: { delivered: "turn", answer: true } }), failedTurn], "blocked"],
  ["the person asked for more", [done, (b: Boot) => line(b, { ...news, from: "user", raw: { cause: "person" } }), failedTurn, limitWait], "blocked"],
  ["its report asks something", [(b: Boot) => done(b, { questions: [{ text: "Which port?" }] }), (b: Boot) => line(b, news), failedTurn], "blocked"],
  ["a card of it is open", [heardNews, (b: Boot) => b.log.append({ stream: "channel", origin: "task", kind: "decision", body: { decisionId: "d1", taskId: ID, kind: "question", title: "Which port?", options: [{ id: "a", label: "80" }], reversible: true } } as never), failedTurn], "blocked"],
  ["its done was never taken as done", [(b: Boot) => (open(b), b.log.append({ stream: `task:${ID}`, origin: "task", kind: "report", body: { taskId: ID, state: "done", summary: "It is in.", questions: [], evidence: [] } }), b.tasks.setState(ID, "working", "hot")), (b: Boot) => line(b, news), failedTurn], "blocked"],
  ["its pull request is open", [heardNews, pr("open"), failedTurn], "blocked"],
  ["its pull request is merged", [heardNews, pr("merged"), failedTurn], "done"],
  ["it was in the middle of something", [heardNews, tool, failedTurn, limitWait], "blocked"],
  ["it said something first", [heardNews, words("CI is red on it. Shall I fix that?"), failedTurn], "blocked"],
  ["the turn ended by itself, with a question in words", [heardNews, words("Shall I fix that?"), (b: Boot) => (line(b, { role: "system", raw: { kind: "turn_ended", outcome: "completed" } }), b.tasks.setState(ID, "blocked", "parked"))], "blocked"],
  ["the turn ended by itself and said nothing", [heardNews, (b: Boot) => (line(b, { role: "system", raw: { kind: "turn_ended", outcome: "completed" } }), b.tasks.setState(ID, "blocked", "parked"))], "blocked"],
  ["it rests on a wait of its own", [heardNews, failedTurn, (b: Boot) => void arm(b)], "blocked"],
  ["a reminder about it is set", [heardNews, failedTurn, (b: Boot) => void b.work.waiters.arm({ reason: "ask how it went", taskId: ID, at: new Date(START + 2 * HOUR).toISOString() })], "done"],
  ["it is in rounds", [heardNews, failedTurn, (b: Boot) => (b.work.loops.startFile(ID, { everyMs: HOUR }), b.tasks.setState(ID, "blocked", "parked"))], "blocked"],
  ["the person stopped it", [heardNews, failedTurn, "stop"], "blocked"],
] as [string, (((b: Boot) => unknown) | "stop" | "unfinished")[], string][])
  test(`finished, then a later turn (${what}): ${att === "done" ? "the update finishes it again, and no turn starts" : "it stands as it did"}`, async () => {
    const a = boot({ runnerUp: false });
    for (const f of make) if (typeof f === "function") f(a);
    a.stop();
    const b = boot({ dir: a.dir, clock: new FakeClock(START + MIN) });
    if (make.includes("stop")) b.s.door = "stop";
    const set = b.tasks.setState;
    if (make.includes("unfinished")) b.tasks.setState = (id, a, ...x) => (a === "done" ? undefined : set(id, a, ...x)); // as the registry has it
    const had = armed(b).length;
    b.work.runnerUp();
    await flush();
    expect(card(b).attention).toBe(att as never);
    expect(armed(b)).toHaveLength(att === "done" ? 0 : had);
    expect(b.heard).toHaveLength(0);
    const head = b.log.head();
    b.work.runnerUp();
    await flush();
    expect(b.log.head()).toBe(head);
  });

// ---------- a goal whose check can't reach its computer ----------

const goal = (b: Boot) => {
  open(b);
  b.work.untils.start({ taskId: ID, condition: "the build is out", check: looksFor });
  b.s.answer = new WorkerOfflineError("book");
  b.log.append({ stream: `task:${ID}`, origin: "task", kind: "report", body: { taskId: ID, state: "done", summary: "Should be out.", questions: [], evidence: [] } });
};
const tries = (b: Boot) => b.log.read({ kinds: ["until_try"], limit: 10 }).map((e) => (e.body as Bodies["until_try"]).verdict);

test("it isn't a try that got nowhere: judged when the check has run", async () => {
  const b = boot();
  goal(b);
  await flush();
  expect(tries(b)).toEqual([]);
  b.s.answer = met;
  await pass(b, 2 * MIN);
  expect(tries(b)).toEqual(["met"]);
});

test("a restart meanwhile: still judged, once the runner is up", async () => {
  const a = boot();
  goal(a);
  await flush();
  a.stop();
  const b = boot({ dir: a.dir, clock: new FakeClock(START + MIN), runnerUp: false });
  await pass(b, 3 * MIN);
  expect(tries(b)).toEqual([]);
  b.s.runnerUp = true;
  await pass(b, 2 * MIN);
  expect(tries(b)).toHaveLength(1);
  expect(b.heard).toHaveLength(1);
  b.stop();
  // Judged: the next start judges nothing.
  const c = boot({ dir: a.dir, clock: new FakeClock(START + 10 * MIN) });
  await pass(c, 3 * MIN);
  expect(tries(c)).toHaveLength(1);
});

test("a day of it, over a restart: it counts as a try that got nowhere, and the task is told", async () => {
  const a = boot();
  goal(a);
  await pass(a, 20 * HOUR, HOUR);
  expect(tries(a)).toEqual([]);
  a.stop();
  const b = boot({ dir: a.dir, clock: new FakeClock(START + 20 * HOUR) });
  b.s.answer = new WorkerOfflineError("book");
  await pass(b, 3 * HOUR, HOUR);
  expect(tries(b)).toEqual([]);
  await pass(b, 2 * HOUR, HOUR);
  expect(tries(b).length).toBe(1);
  expect(b.heard).toHaveLength(1);
});

test("the goal is ended while its check is on the way: nothing looks any more", async () => {
  const b = boot();
  goal(b);
  await flush();
  b.s.answer = () => (b.work.untils.stop(ID), new WorkerOfflineError("book"));
  await pass(b, 2 * MIN);
  const n = b.s.looks;
  expect(n).toBe(2);
  await pass(b, 10 * MIN);
  expect(b.s.looks).toBe(n);
});

for (const [what, check, state] of [["a goal with no check", undefined, "done"], ["a report that asks the person", looksFor, "needs_input"]] as const)
  test(`${what}: a restart judges nothing by itself`, async () => {
    const a = boot();
    open(a);
    a.log.append({ stream: `task:${ID}`, origin: "system", kind: "until", body: { taskId: ID, condition: "the build is out", maxTries: 5, state: "on", ...(check ? { check } : {}) } } as never);
    a.log.append({ stream: `task:${ID}`, origin: "task", kind: "report", body: { taskId: ID, state, summary: "So far.", questions: [], evidence: [] } } as never);
    a.stop();
    const b = boot({ dir: a.dir, clock: new FakeClock(START + MIN) });
    await pass(b, 5 * MIN);
    expect(tries(b)).toEqual([]);
  });
