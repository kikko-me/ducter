// D1280, hostile cases: what a shared wait and "waited since" must not get wrong.
import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Bodies, OnHand, TaskCard, WaiterView } from "@ducter/protocol";
import { redactDeep } from "@ducter/protocol/src/redact.ts";
import { FakeClock } from "../src/clock.ts";
import { openLog } from "../src/log.ts";
import type { NextStep } from "../src/next-ask.ts";
import { withSharedWaits } from "../src/shared-wait.ts";
import { createTasksOpened, OPENED_MAX, TASKS_OPENED } from "../src/tasks-opened.ts";
import { createWaitSince } from "../src/wait-since.ts";
import { createWaiters } from "../src/waiters.ts";
import { tempDir } from "./helpers.ts";

let cleanup = () => {};
afterEach(() => (cleanup(), (cleanup = () => {})));

const card = (taskId: string, more: object = {}): TaskCard =>
  ({ taskId, title: taskId, attention: "blocked", residency: "warm", place: { kind: "repo", device: "local" }, truth: { state: "waiting", wait: { name: `wait of ${taskId}` } }, ...more }) as unknown as TaskCard;
const pr = (ref: string, more: object = {}) => ({ pr: ref, url: "", state: "open", at: "", ...more }) as NonNullable<TaskCard["prs"]>[number];
const wait = (taskId: string, more: object): WaiterView => ({ waiterId: `w-${taskId}`, taskId, state: "armed", reason: "", ...more }) as WaiterView;
function run(tasks: TaskCard[], waits: WaiterView[] = [], steps: Record<string, NextStep> = {}) {
  const o = { tasks, counts: {}, waiters: waits, truth: { needsYou: [], working: [], waiting: [], stopped: [], done: [], failed: [], asOf: 0, at: "" } } as unknown as OnHand;
  const byTask = new Map(waits.map((w) => [w.taskId, w]));
  const out = withSharedWaits(o, { waiterOf: (id) => byTask.get(id), stepOf: (id) => steps[id] });
  const get = (id: string) => out.tasks.find((c) => c.taskId === id)!;
  return { out, causes: out.truth!.causes ?? [], wait: (id: string) => get(id).truth?.wait };
}
const three = ["a", "b", "c"];

const T0 = Date.parse("2026-12-29T08:00:00.000Z");
const at = (min: number) => new Date(T0 + min * 60_000).toISOString();
type W = Bodies["waiter"];
/** What the last wait says it waits since, in minutes. */
function since(...es: [number, string, W["state"], Partial<W>][]): number | undefined {
  const s = createWaitSince();
  for (const [m, id, state, more] of es) s.event({ waiterId: id, taskId: "t", reason: "", ...more, state }, at(m));
  const [, id, , more] = es.at(-1)!;
  const from = s.from({ waiterId: id, taskId: "t", reason: "", ...more, state: "armed" });
  return from === undefined ? undefined : (Date.parse(from) - T0) / 60_000;
}
function home() {
  const t = tempDir();
  cleanup = t.cleanup;
  const clock = new FakeClock();
  const path = join(t.dir, "ducter.db");
  const log = openLog({ path, persona: "default", clock });
  return { path, clock, log, waiters: createWaiters({ log, clock }) };
}

describe("a wrong shared cause", () => {
  test("the same relative file in three working copies is not one thing", () => {
    const check = { argv: ["test", "-f", "dist/done"], succeedWhen: { exitCode: 0 } };
    const cards = three.map((id) => card(id, { place: { kind: "repo", device: "local", repoPath: "/work/app", worktree: `/work/${id}` } }));
    expect(run(cards, three.map((id) => wait(id, { reason: `${id}'s build is done`, check }))).causes).toEqual([]);
  });
  test("the same check in three folders of its own (cwd) is not one thing", () => {
    const waits = three.map((id) => wait(id, { reason: `${id}'s build is done`, check: { argv: ["test", "-f", "done"], cwd: `/work/${id}`, succeedWhen: { exitCode: 0 } } }));
    expect(run(three.map((id) => card(id)), waits).causes).toEqual([]);
  });
  test("one status page read for three different answers is not one thing", () => {
    const waits = ["database", "cache", "mail"].map((part, i) => wait(three[i]!, { reason: `the ${part} is up`, check: { argv: ["curl", "-s", "https://status.example.com/all"], succeedWhen: { path: part, equals: "up" } } }));
    expect(run(three.map((id) => card(id)), waits).causes).toEqual([]);
  });
  test("one page judged for three different questions is not one thing", () => {
    const waits = ["red", "blue", "green"].map((c, i) => wait(three[i]!, { reason: `the ${c} coat is in stock`, kind: "judge", judge: `Is the ${c} coat in stock?`, check: { argv: ["curl", "-s", "https://shop.example.com/coats"], succeedWhen: { exitCode: 0 } } }));
    expect(run(three.map((id) => card(id)), waits).causes).toEqual([]);
  });
  test("the task that made a pull request and waits for somebody's answer does not wait for it", () => {
    const waits = ["a", "b"].map((id) => wait(id, { reason: "acme/app#71 merges" }));
    const maker = card("c", { prs: [pr("acme/app#71")], truth: { state: "waiting", wait: { name: "Waiting for Lin to answer" } } });
    expect(run([card("a"), card("b"), maker], waits).causes).toEqual([]);
  });
  test("nor does one whose question the person put off", () => {
    const waits = ["a", "b"].map((id) => wait(id, { reason: "acme/app#71 merges" }));
    const maker = card("c", { prs: [pr("acme/app#71")], pendingDecision: { decisionId: "d", question: "Blue or green?", later: at(600) }, truth: { state: "waiting", wait: { name: "Blue or green?", back: at(600) } } });
    expect(run([card("a"), card("b"), maker], waits).causes).toEqual([]);
  });
  test("a session that has not ended there and a computer that is asleep are two things", () => {
    const cards = [card("a", { reason: "device:closing:studio" }), card("b", { reason: "device:closing:studio" }), card("c", { reason: "device:asleep:studio" })];
    expect(run(cards).causes).toEqual([]);
  });
  test("a link to a place in a page is no pull request", () => {
    expect(run(three.map((id) => card(id)), three.map((id) => wait(id, { reason: "https://example.com/docs/prices#12 says the new price" }))).causes).toEqual([]);
  });
  test("a check of another repository's pull request with the same number is not its own", () => {
    const w = wait("a", { reason: "#71's checks pass", check: { argv: ["gh", "pr", "checks", "71", "--repo", "acme/site"], succeedWhen: { exitCode: 0 } } });
    expect(run([card("a", { prs: [pr("acme/app#71")] })], [w]).wait("a")?.key).not.toBe("pr:acme/app#71");
  });
  test("a check of another repository's issue with the same number is not its own pull request", () => {
    const w = wait("a", { reason: "#71 is closed", check: { argv: ["gh", "issue", "view", "71", "--repo", "acme/site", "--json", "state"], succeedWhen: { path: "state", equals: "CLOSED" } } });
    expect(run([card("a", { prs: [pr("acme/app#71")] })], [w]).wait("a")?.key).not.toBe("pr:acme/app#71");
  });
  test("a number that only counts is no pull request", () => {
    expect(run([card("a", { prs: [pr("acme/app#1")] })], [wait("a", { reason: "our #1 customer answers" })]).wait("a")?.key).toBeUndefined();
  });
});

describe("besides", () => {
  const step = { a: { who: "outside", what: "review", pr: "acme/app#9" } as NextStep };
  for (const [why, more] of [
    ["by its number alone", { reason: "#9 merges" }],
    ["by its link", { reason: "https://github.com/acme/app/pull/9 merges" }],
    ["by a look at its checks", { reason: "the checks pass", check: { argv: ["gh", "pr", "checks", "9", "--repo", "acme/app"], succeedWhen: { exitCode: 0 } } }],
  ] as const)
    test(`a wait that names the same pull request ${why} is not about something else`, () => {
      expect(run([card("a")], [wait("a", more)], step).wait("a")).toEqual({ name: "wait of a", key: "pr:acme/app#9" });
    });
});

describe("a longer wait than is true", () => {
  test("a reminder of the person's about it is not the task waiting", () => {
    const { clock, log, waiters } = home();
    waiters.arm({ taskId: "t", at: new Date(clock.now() + 9 * 86_400_000).toISOString(), reason: "acme/app#7: see how it went" });
    clock.advance(5 * 86_400_000); // it was at work for five days
    waiters.arm({ taskId: "t", wakes: "task", at: new Date(clock.now() + 3_600_000).toISOString(), reason: "acme/app#7 merges" });
    const own = waiters.views().find((w) => w.wakes === "task")!;
    waiters.stop();
    log.close();
    expect(own.waitedFrom).toBeUndefined();
  });
  test("the same number in two repositories is two things", () => {
    const look = (repo: string): Partial<W> => ({ reason: "#12's checks pass", check: { argv: ["gh", "pr", "checks", "12", "--repo", repo], succeedWhen: { exitCode: 0 } } });
    expect(since([0, "a", "armed", look("acme/app")], [600, "a", "expired", look("acme/app")], [605, "b", "armed", look("acme/site")])).toBe(605);
  });
  test("two waits that both count something are two things", () => {
    expect(since([0, "a", "armed", { reason: "our #1 customer answers" }], [600, "a", "fired", { reason: "our #1 customer answers" }], [605, "b", "armed", { reason: "step #1 of the move is over" }])).toBe(605);
  });
  test("a clock set back between two waits proves no short look", () => {
    // Ten hours' wait, then the clock goes back nine: how long it was at work in between is not known.
    expect(since([0, "a", "armed", { reason: "acme/app#7" }], [600, "a", "cancelled", { reason: "acme/app#7" }], [60, "b", "armed", { reason: "acme/app#7" }])).toBe(60);
  });
});

describe("what leaves the home, what is kept", () => {
  test("a key hidden in the check is hidden in the wait's key too", () => {
    const token = `ghp_${"a1B2c3D4".repeat(4)}`;
    const check = { argv: ["curl", "-H", `X-Note: hello\n${token}`, "https://example.com/up"], succeedWhen: { exitCode: 0 } };
    const waits = three.map((id) => wait(id, { reason: "the site is up", check }));
    expect(JSON.stringify(redactDeep(waits))).not.toContain(token);
    expect(JSON.stringify(redactDeep(run(three.map((id) => card(id)), waits).out.tasks))).not.toContain(token);
  });
  test("a line cut short by a crash takes no later one with it", () => {
    const t = tempDir();
    cleanup = t.cleanup;
    writeFileSync(join(t.dir, TASKS_OPENED), '{"at":"2026-12-30T08:00:00.000Z","face":"list"}\n{"at":"2026-12');
    createTasksOpened(t.dir)("list");
    const whole = readFileSync(join(t.dir, TASKS_OPENED), "utf8").split("\n").filter((l) => { try { return !!JSON.parse(l); } catch { return false; } });
    expect(whole.length).toBe(2);
  });
});

describe("the rest", () => {
  const on = (ref: string) => (id: string) => wait(id, { reason: `${ref} merges` });
  test("two repositories, one number; two spellings of one repository", () => {
    expect(run(three.map((id) => card(id)), [on("acme/app#7")("a"), on("acme/app#7")("b"), on("acme/site#7")("c")]).causes).toEqual([]);
    expect(run(three.map((id) => card(id)), [on("acme/app#7")("a"), on("ACME/App#7")("b"), on("Acme/app#7")("c")]).causes.length).toBe(1);
  });
  test("colours, right-to-left marks and the longest text a wait may have (160) give no key", () => {
    for (const reason of ["the button is #123456", "\u202e#7\u202c \u2067acme\u2069", "a/".repeat(80), `${"a.".repeat(79)}#`, "🧵".repeat(80)]) expect(run([card("a")], [wait("a", { reason })]).wait("a")?.key).toBeUndefined();
  });
  test("one pull request under two states: closed for one, nobody waits; let go still names it", () => {
    const waits = three.map(on("acme/app#7"));
    expect(run([...three.map((id) => card(id)), card("m", { prs: [pr("acme/app#7", { state: "closed" })] }), card("n", { prs: [pr("acme/app#7")] })], waits).causes).toEqual([]);
    expect(run([...three.map((id) => card(id)), card("m", { truth: { state: "working" }, prs: [pr("acme/app#7", { letGo: true })] })], waits).causes[0]!.mend).toBeUndefined();
  });
  test("limits of two accounts, or on two computers, stay apart", () => {
    const lim = (id: string, account?: number) => wait(id, { limit: { harness: "codex", resetKnown: true, ...(account ? { account } : {}) } });
    expect(run(three.map((id) => card(id)), [lim("a"), lim("b"), lim("c", 2)]).causes).toEqual([]);
    expect(run([card("a"), card("b"), card("c", { place: { kind: "repo", device: "studio" } })], three.map((id) => lim(id))).causes).toEqual([]);
  });
  test("two thousand tasks (time only said)", () => {
    const ids = Array.from({ length: 2000 }, (_, i) => `t${i}`);
    for (const [name, of] of [["one cause", () => 1], ["5 causes", (i: number) => i % 5], ["50 causes", (i: number) => i % 50], ["500 causes", (i: number) => i % 500]] as const) {
      const waits = ids.map((id, i) => wait(id, { reason: `acme/app#${of(i) + 1} merges` }));
      const cards = ids.map((id, i) => card(id, { prs: [pr(`acme/app#${of(i) + 1}`, { standing: { at: "", title: "x", checks: { total: 1, passed: 0, failed: ["unit"], pending: [] } } })] }));
      run(cards, waits);
      const t0 = performance.now();
      const r = run(cards, waits);
      console.log(`${name}: ${Math.round(performance.now() - t0)} ms, ${r.causes.length} causes`);
      expect(r.causes.length).toBeGreaterThan(0);
    }
  });
  test("a restart, a Stop and Continue, and a waiter ended twice change nothing", () => {
    const { path, clock, log, waiters } = home();
    const arm = () => waiters.arm({ taskId: "t", wakes: "task", at: new Date(clock.now() + 3_600_000).toISOString(), reason: "acme/app#7 merges" });
    arm();
    const t0 = new Date(clock.now()).toISOString();
    clock.advance(3_600_000);
    clock.advance(60_000);
    const w = arm();
    clock.advance(120_000);
    waiters.cancel(w.waiterId, { by: "user", stop: 1 });
    expect(waiters.cancel(w.waiterId)).toBe(false);
    clock.advance(60_000);
    log.append({ stream: "channel", origin: "user", kind: "waiter", body: { ...w, state: "armed", again: true } });
    const before = waiters.views().map((v) => [v.armedAt, v.waitedFrom]);
    expect(before[0]![1]).toBe(t0);
    waiters.stop();
    log.close();
    const log2 = openLog({ path, persona: "default", clock });
    const two = createWaiters({ log: log2, clock });
    expect(two.views().map((v) => [v.armedAt, v.waitedFrom])).toEqual(before);
    two.stop();
    log2.close();
  });
  test("a long Stop starts the wait anew", () => {
    const more = { reason: "acme/app#7" };
    expect(since([0, "a", "armed", more], [600, "a", "cancelled", more], [2000, "a", "armed", more])).toBe(2000);
  });
  test("times that are no time never throw", () => {
    const s = createWaitSince();
    const w: W = { waiterId: "a", taskId: "t", reason: "x", state: "armed" };
    s.event(w, "never");
    s.event({ ...w, state: "cancelled" }, "");
    s.event({ ...w, waiterId: "b" }, at(0));
    expect(() => s.from(w)).not.toThrow();
  });
  test("Tasks opened keeps the newest lines and only when and which face", () => {
    const t = tempDir();
    cleanup = t.cleanup;
    const file = join(t.dir, TASKS_OPENED);
    writeFileSync(file, `${Array.from({ length: OPENED_MAX }, (_, i) => `{"at":"${i}"}`).join("\n")}\n`);
    createTasksOpened(t.dir, { now: () => T0 })("list");
    const lines = readFileSync(file, "utf8").trim().split("\n");
    expect([lines.length, lines.at(-1)]).toEqual([OPENED_MAX / 2 + 1, JSON.stringify({ at: at(0), face: "list" })]);
    expect(() => createTasksOpened(t.dir, { now: () => NaN })("list")).not.toThrow();
  });
});
