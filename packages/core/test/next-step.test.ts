// D1214: work that isn't finished never rests without a next step and someone who takes it. A real core,
// a fake reading, a fake clock, a fake runner; every name and pull request is made up.
import { afterEach, expect, test } from "bun:test";
import type { Bodies, OwnedSeen, Runner, TaskCard } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { startCore, triggersPartner } from "../src/core.ts";
import { nextAsk, nextPrompt, parseNext, prStands, type NextFacts, type NextRead } from "../src/next-ask.ts";
import { AGAIN_MS, DAY_TOLD_MAX, HEARD_FOR_MS, HOUR_MAX, READ_MAX_MS, READS_MAX, SETTLE_MS, TRIES_MAX } from "../src/next-step.ts";
import { openLog } from "../src/log.ts";
import { cardMark } from "../src/silent-go.ts";
import { join } from "node:path";
import type { Exec } from "@ducter/protocol/src/checks-run.ts";
import { tempDir, tick } from "./helpers.ts";

const stops: (() => unknown)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});
const flush = async () => {
  for (let i = 0; i < 25; i++) await tick();
};
const PR = "acme/app#42";
/** GitHub's side of it: what the pull request is now. */
const gh = { merge: "clean", draft: false, changes: false, head: "aaa", red: false, merged: false };
const exec: Exec = async (argv) => {
  const path = argv[2] ?? "";
  const out = (v: unknown) => ({ exitCode: 0, stdout: JSON.stringify(v) });
  if (/pulls\/\d+$/.test(path)) return out({ head: gh.head, ref: "fix", base: "main", state: gh.merged ? "closed" : "open", merged: gh.merged, merge: gh.merge, draft: gh.draft });
  if (/reviews/.test(path)) return out(gh.changes ? [{ id: 1, by: "reviewer", at: "2026-12-27T00:00:00Z", state: "CHANGES_REQUESTED", text: "fix it" }] : []);
  if (/check-runs/.test(path)) return out([{ name: "ci", status: "completed", conclusion: gh.red ? "failure" : "success" }]);
  if (/\/status$/.test(path)) return out({ state: "success", n: 0, failed: [], pending: [] });
  return out([]);
};
const seen = (over: Partial<NonNullable<OwnedSeen["standing"]>> = {}): OwnedSeen => ({ since: "2026-12-28T00:00:00Z", state: "open", head: "aaa", standing: { at: "2026-12-28T00:00:00Z", head: "aaa", merge: "clean", checks: { total: 2, passed: 2, failed: [], pending: [] }, ...over } });

function boot(answer: (f: NextFacts) => NextRead | Promise<NextRead>, o: { dir?: string; clock?: FakeClock; here?: { unpushed: number; dirty: number; commits?: string[] } } = {}) {
  const t = o.dir ? { dir: o.dir, cleanup: () => {} } : tempDir();
  const clock = o.clock ?? new FakeClock(Date.parse("2026-12-28T08:00:00Z"));
  const facts: NextFacts[] = [];
  const core = startCore({
    dataDir: t.dir,
    port: 0,
    batchMs: 5,
    clock,
    work: { exec, ownedEveryMs: 24 * 3_600_000 },
    nextAsk: async (f) => (facts.push(f), answer(f)),
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" },
  });
  core.setPartner({ onTrigger: () => {} });
  const sent: { taskId: string; text: string; from?: string; mode?: string }[] = [];
  core.setRunner({ async send(taskId: string, text: string, mode?: string, from?: string) { sent.push({ taskId, text, mode, from }); return { delivered: "prompted" as const }; }, async openTask() { return {} as TaskCard; }, async interrupt() {}, async onlyHere() { return o.here; } } as unknown as Runner);
  let stopped = false;
  const stop = async () => void (!stopped && ((stopped = true), await core.stop()));
  stops.push(t.cleanup, stop);
  const say = (kind: string, taskId: string, body: object) => core.log.append({ stream: `task:${taskId}`, origin: kind === "task_open" || kind === "owned_news" ? "system" : "task", kind, body: { taskId, ...body } } as never);
  return {
    core, clock, facts, sent, dir: t.dir, stop,
    steps: () => core.log.read({ kinds: ["next_step"], limit: 100 }).map((e) => e.body as Bodies["next_step"]),
    open: (id: string, brief = "Fix the login page and get it merged", more: object = {}) => {
      say("task_open", id, { title: `task ${id}`, brief, place: { kind: "none", device: "local" }, harness: "codex", ...more });
      say("checkpoint", id, { text: "opened the PR", owns: [PR] });
    },
    /** The first look at its pull request; what it hears of that is not what is tested here. */
    stands: async (now: Partial<typeof gh> = {}) => {
      Object.assign(gh, { merge: "clean", draft: false, changes: false, head: "aaa", red: false, merged: false }, now);
      await core.work.owned.sweep();
      sent.length = 0;
    },
    /** One turn that ends with a report. */
    turn: async (id: string, state: Bodies["report"]["state"], summary: string, wait = SETTLE_MS, evidence: Bodies["report"]["evidence"] = []) => {
      core.tasks.setState(id, "working", "hot");
      say("report", id, { state, summary, questions: [], evidence });
      core.tasks.setState(id, state === "done" ? "done" : "blocked", "warm");
      clock.advance(wait);
      await flush();
    },
  };
}
const own = (what: string, ready?: true): NextRead => ({ steps: [{ who: "own", what, ...(ready ? { ready } : {}) }] });
const person = (what: string): NextRead => ({ steps: [{ who: "person", what }] });
const agent: NextRead = { steps: [{ who: "agent", what: "the author reworks it", pr: PR }] };

test("said done with a pull request that only waits for the person: the task is told to ask them, once", async () => {
  const h = boot(() => person("your yes to merge #42"));
  h.open("t1");
  await h.stands();
  await h.turn("t1", "done", "Reviewed and green. Not merged.");
  expect(h.sent).toHaveLength(1);
  expect(h.sent[0]).toMatchObject({ taskId: "t1", from: "ducter", mode: "queue" });
  expect(h.sent[0]!.text).toContain("your yes to merge #42");
  expect(h.sent[0]!.text).toContain("needs_input");
  // What it read: the ask, the pull request as GitHub has it, the report.
  expect(h.facts[0]).toMatchObject({ asked: "Fix the login page and get it merged", prs: [{ ref: PR }], reports: [{ state: "done", text: "Reviewed and green. Not merged." }] });
  expect(h.facts[0]!.prs[0]!.stands).toContain("no conflict");
  // It stops again without asking: not told a second time, the partner looks, once.
  await h.turn("t1", "done", "Still not merged.", AGAIN_MS);
  await h.turn("t1", "done", "Nothing new.", AGAIN_MS);
  expect(h.sent).toHaveLength(1);
  expect(h.steps().map((s) => [s.said, !!s.stuck])).toEqual([["person", false], [undefined, true], [undefined, false]]);
  const e = h.core.log.read({ kinds: ["next_step"], limit: 10 });
  expect(e.map((x) => triggersPartner(x))).toEqual([false, true, false]);
});

test("D1260: a next step for the pull request with failed checks is on its card; without one nobody is on it", async () => {
  const next = async (read: NextRead) => {
    const h = boot(() => read);
    h.open("t1");
    await h.stands({ red: true });
    await h.turn("t1", "progress", "Pushed what I had.");
    const p = h.core.tasks.onHand().tasks.find((c) => c.taskId === "t1")!.prs![0]!;
    expect(p.standing!.checks!.failed).toEqual(["ci"]);
    return p.next;
  };
  expect(await next(own("mend the failing test"))).toBe("look"); // told to take it
  expect(await next(agent)).toBe("look"); // Ducter watches for what the other does
  expect(await next(person("say which version to keep"))).toBeUndefined();
  expect(await next({ steps: [] })).toBeUndefined();
});

test("a finished piece that isn't out goes first, also while something else is waited for", async () => {
  const h = boot(() => own("push the solved conflict of #42", true), { here: { unpushed: 1, dirty: 4, commits: ["08:50 merge main"] } });
  h.open("t1");
  await h.stands({ merge: "dirty" });
  h.core.work.waiters.arm({ taskId: "t1", wakes: "task", reason: "the browser tests end", at: new Date(h.clock.now() + 3_600_000).toISOString() } as never);
  await h.turn("t1", "progress", "Solved the conflict; tests are running.");
  expect(h.facts[0]!.local).toEqual({ unpushed: 1, dirty: 4, commits: ["08:50 merge main"] });
  expect(h.facts[0]!.prs[0]!.stands).toContain("in conflict");
  // (The conflict itself is news of its pull request, a message of its own.)
  const told = h.sent.filter((m) => /^Ducter (read the record|看了一遍)/.test(m.text));
  expect(told).toHaveLength(1);
  expect(told[0]!.text).toContain("on its own first");
  expect(told[0]!.text).toContain("ask the user where you may not"); // no permission comes with it
});

test("its own next step is said unless its timer comes at once, twice at most; then the partner looks", async () => {
  const h = boot(() => own("cover the empty list"));
  h.open("t1");
  await h.stands();
  // Its own two-minute timer comes too; only what Ducter read is counted.
  const told = () => h.sent.filter((m) => m.text.includes("cover the empty list")).length;
  const every = (min: number) => h.core.work.waiters.arm({ taskId: "t1", wakes: "task", reason: "look again", at: new Date(h.clock.now() + min * 60_000).toISOString() } as never);
  every(2);
  await h.turn("t1", "progress", "Half of it is done.");
  expect(told()).toBe(0);
  for (const s of ["a", "b", "c", "d"]) every(600), await h.turn("t1", "progress", s, AGAIN_MS);
  expect(told()).toBe(2);
  expect(h.steps().filter((s) => s.stuck)).toHaveLength(1);
  // The person's words are something new: it counts from there.
  h.core.log.append({ stream: "task:t1", origin: "user", kind: "task_event", body: { taskId: "t1", role: "user", from: "user", text: "go on" } });
  await h.turn("t1", "progress", "e", AGAIN_MS);
  expect(told()).toBe(3);
});

test("read only when work is open and nothing else holds it, and once for the same facts", async () => {
  const h = boot(() => ({ steps: [] }));
  // Finished, nothing open: never read.
  h.core.log.append({ stream: "task:t0", origin: "system", kind: "task_open", body: { taskId: "t0", title: "a question", brief: "What is 2+2?", place: { kind: "none", device: "local" }, harness: "codex" } } as never);
  await h.turn("t0", "done", "4");
  expect(h.facts).toHaveLength(0);
  h.open("t1");
  await h.stands();
  // A question of its own is open: the person has it already.
  h.core.tasks.setState("t1", "working", "hot");
  h.core.log.append({ stream: "task:t1", origin: "task", kind: "report", body: { taskId: "t1", state: "needs_input", summary: "Merge?", questions: [{ id: "q", text: "Merge #42?", blocking: true }], evidence: [] } } as never);
  h.clock.advance(SETTLE_MS);
  await flush();
  expect(h.facts).toHaveLength(0);
  h.open("t2");
  await h.stands();
  await h.turn("t2", "done", "Handed on.");
  expect(h.facts).toHaveLength(1);
  // A turn with no report and nothing moved is the same stop.
  h.core.tasks.setState("t2", "working", "hot");
  h.core.tasks.setState("t2", "done", "warm");
  h.clock.advance(AGAIN_MS);
  await flush();
  expect(h.facts).toHaveLength(1);
  // A new report is read at its own stop.
  await h.turn("t2", "done", "one");
  await h.turn("t2", "done", "two");
  expect(h.facts).toHaveLength(3);
  expect(h.facts[2]!.reports.at(-1)!.text).toBe("two");
  expect(h.sent).toHaveLength(0);
});

test("what changed while it was read wins", async () => {
  let answer: (r: NextRead) => void = () => {};
  const h = boot(() => new Promise((r) => (answer = r)));
  h.open("t1");
  await h.stands();
  await h.turn("t1", "done", "Done.");
  h.core.tasks.setState("t1", "working", "hot"); // the person wrote to it
  answer(own("carry on"));
  await flush();
  expect(h.sent).toHaveLength(0);
  expect(h.steps()).toHaveLength(0);
});

test("all that is left is another's on a watched pull request: its own timer is held; news of it lets go", async () => {
  const h = boot(() => agent);
  h.open("t1", "Review #42 until it merges");
  await h.stands({ changes: true });
  const at = new Date(h.clock.now() + 15 * 60_000).toISOString();
  h.core.work.waiters.arm({ taskId: "t1", wakes: "task", reason: "look at #42 again", at: at } as never);
  await h.turn("t1", "progress", "Sent back. Waiting for the author.");
  expect(h.sent).toHaveLength(0);
  h.clock.advance(16 * 60_000);
  await flush();
  expect(h.sent).toHaveLength(0); // it would only have looked again
  h.clock.advance(31 * 60_000); // the safety wake stays
  await flush();
  expect(h.sent).toHaveLength(1);
  expect(h.sent[0]!.text).toContain("look at #42 again");
});

test("a restart says nothing twice", async () => {
  const a = boot(() => person("your yes to merge #42"));
  a.open("t1");
  await a.stands();
  await a.turn("t1", "done", "Ready.");
  expect(a.sent).toHaveLength(1);
  await a.stop();
  const b = boot(() => person("your yes to merge #42"), { dir: a.dir, clock: new FakeClock(a.clock.now()) });
  b.core.tasks.setState("t1", "working", "hot");
  b.core.tasks.setState("t1", "done", "warm");
  b.clock.advance(AGAIN_MS);
  await flush();
  expect(b.facts).toHaveLength(0);
  expect(b.sent).toHaveLength(0);
});

test("the question holds for work in the middle of a turn too, and the answer keeps to the facts", async () => {
  const f: NextFacts = { title: "t", asked: "fix it", said: [{ at: "08:00", text: "all of it" }], reports: [{ at: "08:10", state: "progress", text: "on it" }], prs: [{ ref: PR, stands: prStands(seen({ draft: true, checks: { total: 3, passed: 2, failed: [], pending: ["queue"] } }).standing) }], local: { unpushed: 1, dirty: 0, commits: ["08:50 merge main"] }, others: [{ id: "t9", title: "review", state: "done", pr: PR }], waits: [], doing: ["Running the browser tests"] };
  const p = nextPrompt(f);
  for (const x of ["<doing_now>Running the browser tests</doing_now>", "08:50 merge main", "a draft", "every check passed but queue", '<other_task id="t9"']) expect(p).toContain(x);
  expect(p).not.toContain("has stopped");
  const r = await nextAsk(async () => ({ text: 'Here: {"steps":[{"who":"own","what":"push it.","ready":true},{"who":"agent","what":"look again","on":"t8","pr":"ACME/app#42"},{"who":"person","what":"say yes","ready":true},],"standing":false}' }))(f);
  expect(r).toEqual({ steps: [{ who: "own", what: "push it", ready: true }, { who: "agent", what: "look again", pr: PR }, { who: "person", what: "say yes" }] });
  // Two callers ask one thing more; the plain question is the same for all.
  expect(p).not.toContain('"over"');
  expect(nextPrompt({ ...f, when: "round" })).toContain("the person's words limit how much a round does or when it may work");
  expect(nextPrompt({ ...f, when: "over" })).toContain("asks for its wake-ups to stop");
  expect(parseNext('{"steps":[],"over":true}', { ...f, when: "over" })).toEqual({ steps: [], over: true });
  expect(parseNext('{"steps":[],"over":true}', f)).toEqual({ steps: [] });
  expect(() => parseNext('{"steps":[{"who":"boss","what":"x"}]}', f)).toThrow("no answer");
  expect(() => parseNext("{}", f)).toThrow("no answer");
});

// ---- What a second reader found (2026-12-28).
const MIN = 60_000;
const timer = (h: ReturnType<typeof boot>, id: string, reason: string, min: number) => h.core.work.waiters.arm({ taskId: id, wakes: "task", reason, at: new Date(h.clock.now() + min * MIN).toISOString() } as never);
const told = (h: ReturnType<typeof boot>) => h.sent.filter((m) => /^Ducter (read the record|看了一遍)/.test(m.text));
const stuck = (h: ReturnType<typeof boot>) => h.steps().filter((s) => s.stuck).length;
const trip = (h: ReturnType<typeof boot>, id = "t1") => h.core.log.append({ stream: `task:${id}`, origin: "system", kind: "task_open", body: { taskId: id, title: "trip", brief: "Plan it in ten parts", place: { kind: "none", device: "local" }, harness: "codex" } } as never);

test("a task in rounds that says done hears its next step as one that says progress does", async () => {
  for (const state of ["progress", "done"] as const) {
    const a = boot(() => person("your yes to merge #42"));
    a.open("t1");
    await a.stands();
    a.core.log.append({ stream: "task:t1", origin: "system", kind: "task_loop", body: { taskId: "t1", state: "on", reason: "watch #42", everyMs: 60 * MIN, rhythmBy: "task", since: new Date(a.clock.now()).toISOString(), by: "brief" } } as never);
    await flush();
    await a.stop();
    const b = boot(() => person("your yes to merge #42"), { dir: a.dir, clock: new FakeClock(a.clock.now()) });
    await flush();
    timer(b, "t1", "watch #42", 60);
    await b.turn("t1", state, "Reviewed and green. Not merged.", 0);
    b.clock.advance(SETTLE_MS);
    await flush();
    expect([state, told(b).length]).toEqual([state, 1]);
    // The Auto's own question of a done report: whether it is over (no answer to that, and it goes on).
    if (state === "done") expect(b.facts.map((f) => f.when)).toEqual(["over"]);
    expect(b.core.keeps.all().map((k) => k.life)).toEqual(["on"]);
  }
});

test("a question it asked in its chat thread is a question", async () => {
  const t = tempDir();
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default" });
  const mail = (origin: string, body: object) => log.append({ stream: "channel", origin, kind: "bridge_msg", body: { taskId: "t1", helper: "rel", ...body } } as never);
  mail("system", { direction: "in", messageId: "bound-slack:C1:1.1", from: "Ann", agent: "chat", text: "Ann in #release: ship it", state: "task" });
  mail("partner", { direction: "out", messageId: "m1", inReplyTo: "bound-slack:C1:1.1", to: "Ann", text: "Taken.", state: "sent" });
  mail("task", { direction: "out", messageId: "m2", inReplyTo: "bound-slack:C1:1.1", to: "Ann", text: "Merge #42?", by: "task", ask: true, state: "sent" });
  log.close?.();
  const h = boot(() => person("your yes to merge #42"), { dir: t.dir });
  stops.push(t.cleanup);
  h.open("t1");
  await h.stands();
  timer(h, "t1", "look again", 31);
  await h.turn("t1", "progress", "Asked in the thread whether to merge #42.");
  expect([h.facts.length, told(h).length]).toEqual([0, 0]);
});

test("what the person stopped or paused is not pushed, by nobody, until their next words", async () => {
  const h = boot(() => own("finish the tests"));
  for (const id of ["t1", "t2", "t3"]) h.open(id);
  await h.stands();
  h.core.log.append({ stream: "task:t1", origin: "system", kind: "task_event", body: { taskId: "t1", role: "system", from: "runner", raw: { stands: true } } } as never);
  h.core.log.append({ stream: "task:t2", origin: "system", kind: "task_loop", body: { taskId: "t2", state: "paused", reason: "watch #42", everyMs: 60 * MIN, rhythmBy: "task", since: "2026-12-28T08:00:00Z", by: "brief" } } as never);
  h.core.log.append({ stream: "channel", origin: "user", kind: "waiter", body: { waiterId: "w", taskId: "t3", reason: "watch #42", state: "cancelled", wakes: "task" } } as never);
  for (const id of ["t1", "t2", "t3"]) for (const s of ["a", "b", "c", "d"]) await h.turn(id, "progress", s, AGAIN_MS);
  expect([told(h).length, stuck(h)]).toEqual([0, 0]);
  h.core.log.append({ stream: "task:t1", origin: "user", kind: "task_event", body: { taskId: "t1", role: "user", from: "user", text: "go on" } });
  await h.turn("t1", "progress", "e", AGAIN_MS);
  expect(told(h).map((m) => m.taskId)).toEqual(["t1"]);
});

test("a timer set after the reading is held by nothing", async () => {
  const h = boot(() => agent);
  h.open("t1");
  await h.stands({ changes: true });
  await h.turn("t1", "progress", "Waiting for the author of #42.");
  timer(h, "t1", "start the deploy", 5);
  h.clock.advance(6 * MIN);
  await flush();
  expect(h.sent.filter((m) => m.text.includes("start the deploy"))).toHaveLength(1);
});

test("a reading that fails is tried again, three times at most", async () => {
  let n = 0;
  const h = boot(() => {
    n++;
    throw new Error("timeout");
  });
  h.open("t1");
  await h.stands();
  await h.turn("t1", "done", "Not merged.");
  expect(n).toBe(1);
  for (let i = 0; i < 12; i++) h.clock.advance(AGAIN_MS), await flush();
  expect(n).toBe(TRIES_MAX);
});

test("a stop nobody read before a restart is read after it, one after the other; an old one never", async () => {
  const a = boot(() => person("yes"));
  for (const id of ["old", "t1", "t2", "t3"]) a.open(id);
  await a.stands();
  await a.turn("old", "done", "Ready.", 1000);
  await a.stop();
  const clock = new FakeClock(a.clock.now() + 2 * 3_600_000);
  const m = boot(() => person("yes"), { dir: a.dir, clock });
  for (const id of ["t1", "t2", "t3"]) await m.turn(id, "done", "Ready.", 1000);
  await m.stop();
  const b = boot(() => person("yes"), { dir: a.dir, clock: new FakeClock(clock.now()) });
  b.clock.advance(SETTLE_MS);
  await flush();
  expect(b.facts.map((f) => f.title)).toHaveLength(1);
  b.clock.advance(5 * MIN);
  await flush();
  expect(b.facts.map((f) => f.title).sort()).toEqual(["task t1", "task t2", "task t3"]);
  expect(told(b).map((x) => x.taskId).sort()).toEqual(["t1", "t2", "t3"]);
});

test("work without a pull request moves too: a commit in its copy, a result in its report", async () => {
  const here = { unpushed: 1, dirty: 0, commits: ["c0"] };
  const a = boot(() => own("the next part"), { here });
  trip(a);
  for (let i = 1; i <= 6; i++) (here.commits = [`c${i}`]), await a.turn("t1", "progress", `part ${i}`, AGAIN_MS);
  expect([told(a).length, stuck(a)]).toEqual([6, 0]);
  const b = boot(() => own("the next part"));
  trip(b);
  for (let i = 1; i <= 6; i++) await b.turn("t1", "progress", `part ${i}`, AGAIN_MS, [{ kind: "file", label: "part", ref: `part-${i}.md` }] as never);
  expect([told(b).length, stuck(b)]).toEqual([6, 0]);
});

test("the same reports over again: twice, then the partner once a day; after some hours it counts again", async () => {
  const h = boot(() => own("the next part"));
  trip(h);
  const go = async (n: number) => {
    for (let i = 0; i < n; i++) await h.turn("t1", "progress", "still on it", AGAIN_MS);
  };
  await go(8);
  expect([told(h).length, stuck(h)]).toEqual([2, 1]);
  h.clock.advance(HEARD_FOR_MS);
  await flush();
  await go(8);
  expect([told(h).length, stuck(h)]).toEqual([4, 1]);
});

test("it can't be told: the partner has it, once", async () => {
  const h = boot(() => own("the next part"));
  trip(h);
  h.core.setRunner({ async send() { throw new Error("gone"); }, async openTask() { return {} as TaskCard; }, async interrupt() {} } as unknown as Runner);
  await h.turn("t1", "progress", "half");
  expect(stuck(h)).toBe(1);
  await h.turn("t1", "progress", "half", AGAIN_MS);
  expect(stuck(h)).toBe(1);
});

test("all that is left is someone else's and nothing would say it came: told once to set a wait or name who has it", async () => {
  const h = boot(() => ({ steps: [{ who: "outside", what: "a maintainer's approval" }] }));
  h.open("t1");
  await h.stands();
  await h.turn("t1", "done", "Waits for an approval.");
  expect(told(h)).toHaveLength(1);
  expect(told(h)[0]!.text).toContain("wait_for");
  expect(h.steps().at(-1)!.said).toBe("wait");
  // With a wait of its own, nothing is missing.
  const b = boot(() => ({ steps: [{ who: "outside", what: "a maintainer's approval" }] }));
  b.open("t1");
  await b.stands();
  timer(b, "t1", "look for the approval", 60);
  await b.turn("t1", "progress", "Waits for an approval.");
  expect(told(b)).toHaveLength(0);
});

test("the same step for the person is asked again for a new commit, never for a check or a conflict that comes and goes", async () => {
  const h = boot(() => person("your yes to merge #42"));
  h.open("t1");
  await h.stands();
  await h.turn("t1", "done", "Ready.");
  for (const merge of ["behind", "clean", "dirty", "clean", "dirty", "clean"]) {
    gh.merge = merge;
    await h.core.work.owned.sweep();
    await h.turn("t1", "done", `now ${merge}`, AGAIN_MS);
  }
  expect([told(h).length, stuck(h)]).toEqual([1, 1]);
  gh.head = "bbb";
  await h.core.work.owned.sweep();
  await h.turn("t1", "done", "New commit.", AGAIN_MS);
  expect(told(h)).toHaveLength(2);
});

test("a question that holds nothing else leaves the rest to go on with, and the reading knows of it", async () => {
  const h = boot(() => own("the other nine"));
  h.open("t1");
  await h.stands();
  h.core.tasks.setState("t1", "working", "hot");
  h.core.log.append({ stream: "task:t1", origin: "task", kind: "report", body: { taskId: "t1", state: "needs_input", summary: "one needs you", questions: [{ id: "q", text: "Which colour?", blocking: false }], evidence: [] } } as never);
  await flush();
  h.core.tasks.setState("t1", "blocked", "warm");
  h.clock.advance(SETTLE_MS);
  await flush();
  expect(h.facts[0]!.asking).toEqual(["Which colour?"]);
  expect(nextPrompt(h.facts[0]!)).toContain("<question_still_open>Which colour?");
  expect(told(h)).toHaveLength(1);
  expect(told(h)[0]!.text).not.toContain("report again"); // a turn that ends without a report is asked for one
});

test("readings side by side have a ceiling", async () => {
  let now = 0;
  let most = 0;
  const done: (() => void)[] = [];
  const h = boot(async () => {
    most = Math.max(most, ++now);
    await new Promise<void>((r) => done.push(r));
    now--;
    return { steps: [] };
  });
  for (let i = 0; i < 8; i++) trip(h, `t${i}`), await h.turn(`t${i}`, "progress", "half", 0);
  h.clock.advance(SETTLE_MS);
  await flush();
  expect(most).toBe(READS_MAX);
  while (done.length) done.splice(0).forEach((f) => f()), await flush();
  expect([most, h.facts.length]).toEqual([READS_MAX, 8]);
});

test("an Auto's round the person stopped starts no next one by itself; not stopped, it goes on at once", async () => {
  for (const stop of [false, true]) {
    const h = boot((f) => (f.when === "round" ? own("fix the next bug") : { steps: [] }));
    const sent: string[] = [];
    let n = 0;
    h.core.setRunner({
      async openTask(i: { title: string }) { const id = `r${++n}`; h.open(id); h.core.tasks.setState(id, "working", "hot"); return h.core.tasks.get(id) as TaskCard; },
      async send(id: string, text: string) { sent.push(text); return { delivered: "prompted" as const }; },
      async interrupt() {},
    } as unknown as Runner);
    h.core.keeps.setEndAsk((async () => ({ none: true, work: "every assigned bug fixed" })) as never);
    await h.core.work.routines.make({ name: "Bugs", trigger: { kind: "time", every: "hours", hours: 1, time: "10:00", zone: "world", tz: "UTC" }, brief: "Fix the assigned bugs.", reports: "on_change", effect: "local" });
    await flush();
    for (let i = 0; i < 30 && !n; i++) h.clock.advance(5 * MIN), await flush();
    expect(n).toBe(1);
    h.clock.advance(10 * MIN);
    await flush();
    if (stop) h.core.log.append({ stream: "task:r1", origin: "system", kind: "task_event", body: { taskId: "r1", role: "system", from: "runner", raw: { stands: true } } } as never);
    await h.turn("r1", "done", "Fixed one of the bugs.", 2 * MIN);
    expect([stop, sent.filter((x) => x.includes("go on now") || x.includes("接着做")).length]).toEqual([stop, stop ? 0 : 1]);
  }
});

test("Run now and How often on a task in rounds are no stop", async () => {
  for (const press of ["run now", "how often"] as const) {
    const a = boot(() => person("your yes to merge #42"));
    a.open("t1");
    await a.stands();
    a.core.log.append({ stream: "task:t1", origin: "system", kind: "task_loop", body: { taskId: "t1", state: "on", reason: "watch #42", everyMs: 60 * MIN, rhythmBy: "task", since: new Date(a.clock.now()).toISOString(), by: "brief" } } as never);
    await flush();
    await a.stop();
    const b = boot(() => person("your yes to merge #42"), { dir: a.dir, clock: new FakeClock(a.clock.now()) });
    b.core.tasks.setState("t1", "blocked", "warm");
    await flush();
    timer(b, "t1", "watch #42", 60);
    await flush();
    press === "run now" ? b.core.work.loops.runNow("t1") : b.core.work.loops.every("t1", 90, "user");
    await flush();
    expect(b.core.log.read({ kinds: ["waiter"], limit: 50 }).filter((e) => e.origin === "user" && (e.body as Bodies["waiter"]).replacedBy).length).toBeGreaterThan(0);
    b.clock.advance(3000);
    await flush();
    await b.turn("t1", "progress", "Ready, not merged.");
    expect([press, told(b).length]).toEqual([press, 1]);
  }
});

test("readings that never answer give their places back after two minutes, and a late answer counts for nothing", async () => {
  let hang = true;
  const late: ((r: NextRead) => void)[] = [];
  const h = boot(() => (hang ? new Promise<NextRead>((r) => late.push(r)) : own("go on")));
  const ids = ["t1", "t2", "t3", "t4"];
  for (const id of ids) h.open(id);
  await h.stands();
  for (const id of ids.slice(0, READS_MAX)) await h.turn(id, "progress", "x", id === "t3" ? SETTLE_MS : 0);
  h.clock.advance(SETTLE_MS);
  await flush();
  expect(late).toHaveLength(READS_MAX);
  hang = false;
  await h.turn("t4", "progress", "x");
  expect(told(h)).toHaveLength(0);
  h.clock.advance(READ_MAX_MS);
  await flush();
  expect(told(h).map((m) => m.taskId)).toEqual(["t4"]);
  for (const r of late) r(own("said too late"));
  await flush();
  h.clock.advance(AGAIN_MS);
  await flush();
  expect(told(h).map((m) => m.taskId).sort()).toEqual(ids);
  expect(told(h).some((m) => m.text.includes("said too late"))).toBe(false);
});

test("two days of rounds that move nothing: told less and less, the partner once a day", async () => {
  const h = boot(() => own("the rest"));
  h.open("t1");
  await h.stands();
  for (let i = 0; i < 48; i++) await h.turn("t1", "progress", "Still at it.", 60 * MIN);
  expect(told(h)).toHaveLength(8); // from hour 0, 4, 12 and 28: two each
  expect(stuck(h)).toBe(2);
  // A restart keeps the count.
  await h.stop();
  const b = boot(() => own("the rest"), { dir: h.dir, clock: new FakeClock(h.clock.now()) });
  await b.stands();
  await b.turn("t1", "progress", "Still at it.", 60 * MIN);
  expect(told(b)).toHaveLength(0);
});

// ---- The stop of 2026-12-28 12:03: work it could do, put off to its own ten-minute timer.
const check = (h: ReturnType<typeof boot>, id: string, reason: string) => h.core.work.waiters.arm({ taskId: id, wakes: "task", reason, check: { argv: ["gh", "run", "view", "1"], succeedWhen: { exitCode: 9 } }, everyMs: HEARD_FOR_MS } as never);

test("a timer it set for itself is no reason to rest: its own step goes on at that stop, not when the timer comes", async () => {
  const h = boot(() => own("find why the service answers 401"));
  h.open("t1");
  await h.stands();
  timer(h, "t1", "carry on finding why the service answers 401", 10);
  await h.turn("t1", "progress", "The service answers 401; still have to find why.");
  expect(told(h)).toHaveLength(1);
  expect(told(h)[0]!.text).toContain("find why the service answers 401");
  // A minute later it stops again with a new report: read at that stop, not ten minutes on.
  timer(h, "t1", "look again", 10);
  await h.turn("t1", "progress", "Found one cause; one more path to try.");
  expect(told(h)).toHaveLength(2);
});

test("a step that needs the check it set waits for it; work beside it doesn't", async () => {
  let r: NextRead = { steps: [{ who: "own", what: "push what the build tests", after: true }] };
  const h = boot(() => r);
  h.open("t1");
  await h.stands();
  check(h, "t1", "the build ends");
  await h.turn("t1", "progress", "The build runs.");
  expect(told(h)).toHaveLength(0);
  r = { steps: [...r.steps, { who: "own", what: "write the second page" }] };
  await h.turn("t1", "progress", "The build still runs; the second page is left.");
  expect(told(h)).toHaveLength(1);
  expect(told(h)[0]!.text).toContain("write the second page");
  expect(told(h)[0]!.text).not.toContain("push what the build tests");
  // A finished piece goes first, and what is left of its own is said with it.
  r = { steps: [{ who: "own", what: "push the first page", ready: true }, { who: "own", what: "write the third page" }] };
  await h.turn("t1", "progress", "The second page is written.");
  expect(told(h)[1]!.text).toMatch(/push the first page[\s\S]*write the third page/);
});

test("each stop with a new report is read, so many an hour; with nothing new, ten minutes apart", async () => {
  const h = boot(() => ({ steps: [] }));
  h.open("t1");
  await h.stands();
  for (let i = 0; i < HOUR_MAX + 6; i++) await h.turn("t1", "progress", `part ${i}`, MIN);
  expect(h.facts).toHaveLength(HOUR_MAX);
  // What it stopped with last is read once the hour lets it.
  h.clock.advance(60 * MIN);
  await flush();
  expect(h.facts).toHaveLength(HOUR_MAX + 1);
  expect(h.facts.at(-1)!.reports.at(-1)!.text).toBe(`part ${HOUR_MAX + 5}`);
  // It stops again with the same report and a new wait.
  h.core.tasks.setState("t1", "working", "hot");
  timer(h, "t1", "look again", 60);
  h.core.tasks.setState("t1", "blocked", "warm");
  h.clock.advance(MIN);
  await flush();
  expect(h.facts).toHaveLength(HOUR_MAX + 1);
  h.clock.advance(AGAIN_MS);
  await flush();
  expect(h.facts).toHaveLength(HOUR_MAX + 2);
});

test("the question says a timer holds nothing, and what a check holds", () => {
  const f: NextFacts = { title: "t", asked: "fix it", said: [], reports: [{ at: "08:10", state: "progress", text: "on it" }], prs: [], waits: ["timer: go on with it"] };
  const a = '{"steps":[{"who":"own","what":"go on","after":true}]}';
  expect(nextPrompt(f)).toContain("it holds nothing back");
  expect(parseNext(a, f).steps).toEqual([{ who: "own", what: "go on" }]);
  const g = { ...f, waits: ["check: the build ends"] };
  expect(nextPrompt(g)).toContain("holds only the step that needs it");
  expect(parseNext(a, g).steps).toEqual([{ who: "own", what: "go on", after: true }]);
});

const answerTo = (h: ReturnType<typeof boot>, id: string, by: string) => {
  h.core.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: id, taskId: "t1", question: "Which?", goLabel: "a", holdLabel: "b", defaultOption: "hold" } } as never);
  h.core.log.append({ stream: "channel", origin: "system", kind: "decision_resolved", body: { decisionId: id, option: "go", by } } as never);
};

test("ended by the person as done: nobody tells it to push, before a restart or after; their next words do count", async () => {
  const here = { unpushed: 2, dirty: 0, commits: ["08:00 x"] };
  const a = boot(() => own("push the two commits", true), { here });
  a.open("t1");
  await a.stands();
  await a.turn("t1", "done", "Done, two commits here.", 10_000);
  expect(await a.core.work.endTask("t1")).toBe("done");
  a.clock.advance(SETTLE_MS);
  await flush();
  expect(told(a)).toHaveLength(0);
  await a.stop();
  const b = boot(() => own("push the two commits", true), { here, dir: a.dir, clock: new FakeClock(a.clock.now() + 40 * MIN) });
  b.clock.advance(SETTLE_MS);
  await flush();
  expect(told(b)).toHaveLength(0);
  b.core.log.append({ stream: "task:t1", origin: "user", kind: "task_event", body: { taskId: "t1", role: "user", from: "user", text: "go on with the rest" } } as never);
  await b.turn("t1", "progress", "Half of the rest.");
  expect(told(b)).toHaveLength(1);
});

test("a new file in every report is no way to be told all day: so many, then the partner once; a pushed commit counts from the start", async () => {
  const h = boot(() => own("push it", true));
  h.open("t1");
  await h.stands();
  for (let i = 0; i < DAY_TOLD_MAX + 12; i++) await h.turn("t1", "progress", "Holding it until the tests end", AGAIN_MS, [{ kind: "file", label: "run", ref: `run-${i}.log` }] as never);
  expect([told(h).length, stuck(h)]).toEqual([DAY_TOLD_MAX, 1]);
  await h.stands({ head: "bbb" });
  await h.turn("t1", "progress", "Holding it", AGAIN_MS);
  expect(told(h)).toHaveLength(1);
});

test("two things left with others: it hears of the one nothing will bring", async () => {
  const h = boot(() => ({ steps: [{ who: "agent", what: "the reviewer looks at 42", pr: PR }, { who: "outside", what: "the store approves the app" }] }));
  h.open("t1");
  await h.stands();
  await h.turn("t1", "done", "Waits.");
  expect(told(h)[0]!.text).toContain("the store approves the app");
  expect(told(h)[0]!.text).not.toContain("the reviewer looks at 42");
});

test("their answer after a Stop still counts after three answers that weren't theirs", async () => {
  const h = boot(() => own("finish the tests"));
  h.open("t1");
  await h.stands();
  h.core.log.append({ stream: "task:t1", origin: "system", kind: "task_loop", body: { taskId: "t1", state: "ended", endedBy: "user", reason: "watch", everyMs: 60 * MIN, rhythmBy: "task", since: "2026-12-28T08:00:00Z", by: "brief" } } as never);
  answerTo(h, "d0", "user");
  await h.turn("t1", "progress", "a", AGAIN_MS);
  for (const i of [1, 2, 3]) answerTo(h, `d${i}`, "default");
  await h.turn("t1", "progress", "b", AGAIN_MS);
  expect(told(h)).toHaveLength(2);
});

test("a stop planned for later is still read after a restart", async () => {
  const a = boot(() => own("the rest"));
  a.open("t1");
  await a.stands();
  await a.turn("t1", "progress", "half");
  a.core.tasks.setState("t1", "working", "hot");
  timer(a, "t1", "look again", 24 * 60);
  a.core.tasks.setState("t1", "blocked", "parked");
  a.clock.advance(MIN);
  await flush();
  await a.stop();
  const b = boot(() => own("the rest"), { dir: a.dir, clock: new FakeClock(a.clock.now()) });
  for (let i = 0; i < 3; i++) b.clock.advance(AGAIN_MS), await flush();
  expect(told(b)).toHaveLength(1);
});

test("D1259: a report that waits for the person, who was never asked, is read as their step; left by them it stays, until they say more", async () => {
  let answer: NextRead = { steps: [{ who: "person", what: "which header to use" }] };
  const h = boot(() => answer);
  h.open("t1");
  await h.stands();
  const waits = async (what: string) => {
    const seq = h.core.log.read({ stream: "task:t1", kinds: ["report"], limit: 1 })[0]!.seq;
    h.core.log.append({ stream: "task:t1", origin: "system", kind: "task_gist", body: { taskId: "t1", reportSeq: seq, text: "Two headers are ready.", waits: what, person: true } });
    h.clock.advance(AGAIN_MS);
    await flush();
  };
  await h.turn("t1", "blocked", "Two headers are ready; waiting for the choice.", 0);
  await waits("which header to use");
  expect(h.facts.at(-1)).toMatchObject({ awaits: "which header to use" });
  expect(h.sent.at(-1)?.text).toContain("which header to use");
  // They said to leave it.
  h.core.log.append({ stream: "task:t1", origin: "user", kind: "task_event", body: { taskId: "t1", role: "user", from: "user", text: "Leave the headers for now." } } as never);
  answer = { steps: [], aside: true };
  const sent = h.sent.length;
  await h.turn("t1", "blocked", "Still waiting for the choice.", 0);
  await waits("which header to use");
  expect(h.steps().at(-1)?.aside).toBeGreaterThan(0);
  expect(h.sent).toHaveLength(sent);
  const card = () => h.core.tasks.onHand().things!.list.find((t) => t.id === "t1");
  expect(card()).toMatchObject({ state: "stopped", wait: { aside: true } });
  h.core.log.append({ stream: "task:t1", origin: "user", kind: "task_event", body: { taskId: "t1", role: "user", from: "user", text: "Now then: the blue one." } } as never);
  expect(card()?.wait?.aside).toBeUndefined();
});

test("D1259: a wait whose own words wait for the person makes the thing theirs, and is read as their step", async () => {
  const reason = "the yes to merge the header";
  const h = boot(() => ({ steps: [{ who: "person", what: "say yes to the header" }] }));
  h.open("t1");
  await h.stands();
  await h.turn("t1", "blocked", "The header is ready.", 0);
  timer(h, "t1", reason, 24 * 60);
  const card = () => h.core.tasks.onHand().things!.list.find((t) => t.id === "t1")!;
  expect(card()).toMatchObject({ state: "waiting", wait: { long: true } });
  h.core.log.append({ stream: "task:t1", origin: "system", kind: "wait_said", body: { taskId: "t1", of: cardMark(reason), what: "", person: true } } as never);
  expect(card()).toMatchObject({ state: "needs_you", asks: [{ taskId: "t1" }] });
  expect(card().wait).toBeUndefined();
  h.clock.advance(AGAIN_MS);
  await flush();
  expect(h.facts.at(-1)).toMatchObject({ awaits: reason });
});

test("D1259: the wait on the person goes with the prompt only when there is one, and only then may it be left", () => {
  const f = { title: "t", asked: "a", said: [], reports: [], prs: [], others: [], waits: [] } as unknown as NextFacts;
  expect(nextPrompt(f)).not.toContain("waits_for_the_person");
  expect(nextPrompt({ ...f, awaits: "a <b>" })).toContain("<waits_for_the_person>");
  expect(parseNext('{"steps":[],"aside":true}', { ...f, awaits: "x" }).aside).toBe(true);
  expect(parseNext('{"steps":[],"aside":true}', f).aside).toBeUndefined();
});

test("D1286: nothing is left and it rests without a word: Ducter asks it once, the person is asked nothing", async () => {
  const h = boot(() => ({ steps: [] }));
  h.core.log.append({ stream: "task:t1", origin: "system", kind: "task_open", body: { taskId: "t1", title: "Fix the login page", brief: "Fix the login page", place: { kind: "none", device: "local" }, harness: "codex" } } as never);
  const truth = () => h.core.tasks.onHand().tasks.find((c) => c.taskId === "t1")!.truth!;
  await h.turn("t1", "progress", "Saw that #42 merged.");
  expect(h.sent).toHaveLength(1);
  expect(h.sent[0]!.text).toContain("report done");
  expect(h.sent[0]!.text).toContain("needs_input");
  expect(h.steps().at(-1)).toMatchObject({ said: "rest" });
  h.clock.advance(3 * 3_600_000);
  expect(truth()).toMatchObject({ state: "stopped" });
  expect(h.core.tasks.onHand().counts!.needs_you).toBe(0);
  // It rests again just so: never asked twice, the partner looks, once.
  await h.turn("t1", "progress", "Nothing new.", AGAIN_MS);
  await h.turn("t1", "progress", "Still nothing new.", AGAIN_MS);
  expect(h.sent).toHaveLength(1);
  expect(h.steps().map((s) => !!s.stuck)).toEqual([false, true, false]);
  expect(truth().state).toBe("stopped");
});

test("D1286, D1259: asked once in all, whichever noticed: a quiet rest, or a wait for the person nobody asked them about", async () => {
  for (const first of ["rest", "person"] as const) {
    const ask = person("which header to use");
    const none: NextRead = { steps: [] };
    let answer = first === "rest" ? none : ask;
    const h = boot(() => answer);
    h.core.log.append({ stream: "task:t1", origin: "system", kind: "task_open", body: { taskId: "t1", title: "Two headers", brief: "Two headers", place: { kind: "none", device: "local" }, harness: "codex" } } as never);
    await h.turn("t1", "progress", "Two headers are ready.");
    expect([first, h.steps().at(-1)?.said, h.sent.length]).toEqual([first, first, 1]);
    // It rests again without asking them, and now the other one would have noticed: it isn't asked, the partner looks.
    answer = first === "rest" ? ask : none;
    await h.turn("t1", "progress", "Two headers are ready, as before.", AGAIN_MS);
    await h.turn("t1", "progress", "Still so.", AGAIN_MS);
    expect([first, h.sent.length, h.steps().filter((s) => s.stuck).length]).toEqual([first, 1, 1]);
    // Their next words open it again.
    h.core.log.append({ stream: "task:t1", origin: "user", kind: "task_event", body: { taskId: "t1", role: "user", from: "user", text: "Try a third one too." } } as never);
    await h.turn("t1", "progress", "Three headers are ready.", AGAIN_MS);
    expect([first, h.sent.length]).toEqual([first, 2]);
  }
});

test("D1286, D1259: what they said to leave is asked about by neither", async () => {
  const h = boot(() => ({ steps: [], aside: true }));
  h.core.log.append({ stream: "task:t1", origin: "system", kind: "task_open", body: { taskId: "t1", title: "Two headers", brief: "Two headers", place: { kind: "none", device: "local" }, harness: "codex" } } as never);
  h.core.log.append({ stream: "task:t1", origin: "user", kind: "task_event", body: { taskId: "t1", role: "user", from: "user", text: "Leave the headers for now." } } as never);
  await h.turn("t1", "blocked", "Waiting for the choice.");
  expect([h.sent.length, h.steps().some((s) => s.stuck)]).toEqual([0, false]);
});

test("D1286: everything it had is merged and it answers the one ask with another word of progress, or none: it is done", async () => {
  for (const answers of [true, false]) {
    const h = boot(() => ({ steps: [] }));
    h.open("t1");
    await h.stands();
    const task = () => h.core.tasks.onHand().tasks.find((c) => c.taskId === "t1");
    await h.turn("t1", "done", "Fixed; the pull request is ready.");
    h.clock.advance(60_000);
    await h.stands({ merged: true }); // the news of it wakes the task
    await flush();
    h.sent.length = 0;
    await h.turn("t1", "progress", "Saw that it merged with every check passed; nothing new here.");
    expect(h.sent.map((x) => x.text.includes("sees nothing left"))).toEqual([true]);
    expect(task()!.truth!.state).toBe("stopped");
    if (answers) await h.turn("t1", "progress", "Nothing new.", AGAIN_MS);
    else {
      h.core.tasks.setState("t1", "working", "hot");
      h.core.tasks.setState("t1", "blocked", "warm");
      h.clock.advance(SETTLE_MS);
      await flush();
      h.clock.advance(AGAIN_MS);
      await flush();
    }
    expect(h.core.tasks.get("t1")!.attention).toBe("done");
    expect(h.core.log.read({ stream: "task:t1", kinds: ["task_event"], limit: 20 }).map((e) => (e.body as Bodies["task_event"]).text)).toContain("#42 merged; this is done.");
    expect(h.sent).toHaveLength(1);
    expect(h.steps().some((s) => s.stuck)).toBe(false);
  }
});

/** Done, its pull request merged, woken by that news, "nothing new", and asked once what is left. */
const askedAfterMerge = async (read: (f: NextFacts) => NextRead = () => ({ steps: [] }), here?: { unpushed: number; dirty: number }) => {
  const h = boot(read, here ? { here } : {});
  h.open("t1");
  await h.stands();
  await h.turn("t1", "done", "Fixed; the pull request is ready.");
  h.clock.advance(60_000);
  await h.stands({ merged: true });
  await flush();
  h.sent.length = 0;
  await h.turn("t1", "progress", "Saw that it merged; nothing new here.");
  return h;
};
const says = (h: ReturnType<typeof boot>, kind: string, stream: string, origin: string, body: object) => h.core.log.append({ stream, origin, kind, body } as never);

test("D1286: merged isn't everything asked for: words nobody answered, a step left, a wait or a reminder keep it open", async () => {
  type H = ReturnType<typeof boot>;
  const again = (h: H) => h.turn("t1", "progress", "Nothing new.", AGAIN_MS);
  const cases: Record<string, () => Promise<H>> = {
    "they said something to it, and its next report was only to Ducter": async () => {
      const h = await askedAfterMerge();
      says(h, "task_event", "task:t1", "user", { taskId: "t1", role: "user", from: "user", text: "and the same on the sign-up page" });
      await again(h);
      await again(h);
      return h;
    },
    "they said something to it, and it stopped with no report": async () => {
      const h = await askedAfterMerge();
      says(h, "task_event", "task:t1", "user", { taskId: "t1", role: "user", from: "user", text: "and the same on the sign-up page" });
      for (let i = 0; i < 3; i++) {
        h.core.tasks.setState("t1", "working", "hot");
        h.core.tasks.setState("t1", "blocked", "warm");
        h.clock.advance(AGAIN_MS + SETTLE_MS);
        await flush();
      }
      return h;
    },
    "they said something to the partner that never reached it": async () => {
      const h = await askedAfterMerge();
      says(h, "user_msg", "channel", "user", { text: "the login page needs the same on sign-up" });
      await again(h);
      return h;
    },
    "its last report names a step left": async () => {
      let left = false;
      const h = await askedAfterMerge(() => (left ? own("move the old accounts over") : { steps: [] }));
      left = true;
      await again(h);
      await again(h);
      await again(h);
      return h;
    },
    "the line of its last report has something left": async () => {
      const h = await askedAfterMerge();
      h.core.tasks.setState("t1", "working", "hot");
      const e = says(h, "report", "task:t1", "task", { taskId: "t1", state: "progress", summary: "The old accounts are still to be moved.", questions: [], evidence: [] });
      says(h, "task_gist", "task:t1", "system", { taskId: "t1", reportSeq: e.seq, text: "The old accounts are still to be moved.", left: "move the old accounts" });
      h.core.tasks.setState("t1", "blocked", "warm");
      h.clock.advance(AGAIN_MS);
      await flush();
      return h;
    },
    "a wait of its own": async () => {
      const h = await askedAfterMerge();
      timer(h, "t1", "the numbers of the first day", 24 * 60);
      await again(h);
      return h;
    },
    "a reminder of theirs about it": async () => {
      const h = await askedAfterMerge();
      h.core.work.waiters.arm({ taskId: "t1", reason: "look at the login page again", at: new Date(h.clock.now() + 24 * 3_600_000).toISOString() } as never);
      await again(h);
      return h;
    },
    "files changed only in its own copy": async () => {
      const h = await askedAfterMerge(undefined, { unpushed: 0, dirty: 2 });
      await again(h);
      return h;
    },
  };
  const ended: string[] = [];
  for (const [name, run] of Object.entries(cases)) {
    const h = await run();
    if (h.core.tasks.get("t1")!.attention === "done") ended.push(name);
  }
  expect(ended).toEqual([]);
});

test("D1286: ended so, new words open it again as any finished task's do", async () => {
  const h = await askedAfterMerge();
  await h.turn("t1", "progress", "Nothing new.", AGAIN_MS);
  expect(h.core.tasks.get("t1")!.attention).toBe("done");
  const ws = new WebSocket(h.core.url);
  stops.push(() => ws.close());
  await new Promise((r) => (ws.onopen = r));
  ws.send(JSON.stringify({ t: "hello" }));
  ws.send(JSON.stringify({ t: "task_send", taskId: "t1", text: "and the same on the sign-up page", clientId: "c1" }));
  for (let i = 0; i < 100 && !h.sent.some((x) => x.from === "user"); i++) await Bun.sleep(10);
  says(h, "task_event", "task:t1", "user", { taskId: "t1", role: "user", from: "user", text: "and the same on the sign-up page" }); // as the runner notes it
  expect(h.sent.at(-1)!.text).toContain("and the same on the sign-up page");
  await h.turn("t1", "progress", "On the sign-up page now.", AGAIN_MS);
  await h.turn("t1", "progress", "Still on it.", AGAIN_MS);
  expect(h.core.tasks.get("t1")!.attention).not.toBe("done");
});

test("D1286: whose step it is decides who a stop is for", async () => {
  for (const [read, state] of [[person("say which version to keep"), "needs_you"], [agent, "stopped"], [{ steps: [{ who: "outside", what: "the build ends" }] } as NextRead, "stopped"]] as const) {
    const h = boot(() => read);
    h.open("t1");
    await h.stands();
    await h.turn("t1", "blocked", "I can't go on with this.");
    h.clock.advance(40 * 60_000);
    const t = h.core.tasks.onHand().tasks.find((c) => c.taskId === "t1")!.truth!;
    expect(t.state).toBe(state);
    expect(t.waitsFor).toBe(state === "needs_you" ? "say which version to keep" : undefined);
  }
  // Nobody could read it: its own words stand.
  const h = boot(() => Promise.reject(new Error("no answer")));
  h.open("t1");
  await h.stands();
  await h.turn("t1", "blocked", "I need the key for the test shop.");
  h.clock.advance(40 * 60_000);
  expect(h.core.tasks.onHand().tasks.find((c) => c.taskId === "t1")!.truth).toMatchObject({ state: "needs_you", waitsFor: "I need the key for the test shop." });
});
