// D1225: work goes on until it is done or the person ends it. On 2026-12-29 a task told to polish
// an app for eight hours, then twice "keep going until it can go out", was stopped seven times in one
// afternoon by a date nobody had said, a goal that counted waiting as failing, a hand-over held for an
// hour and two findings that woke nobody. A real core, a fake clock, fake readings; every name, word and
// pull request is made up.
import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { markWords } from "@ducter/protocol/src/marked-note.ts";
import type { Bodies, KeepBody, Runner, TaskCard } from "@ducter/protocol";
import { heldAtDoor, type TurnCause } from "@ducter/protocol/src/turn-door.ts";
import type { Exec } from "@ducter/protocol/src/checks-run.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore, triggersPartner } from "../src/core.ts";
import { keepEndAsk, type KeepEndAnswer } from "../src/keeps.ts";
import { openLog } from "../src/log.ts";
import { type NextFacts, type NextRead } from "../src/next-ask.ts";
import type { Judge } from "../src/waiters.ts";
import { tempDir, tick } from "./helpers.ts";

setDefaultTimeout(20_000);
const stops: (() => unknown)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});
const flush = async (n = 40) => {
  for (let i = 0; i < n; i++) await tick();
};
const MIN = 60_000;
const PR = "acme/app#42";
const HEAD = "a".repeat(40);
const ENDED = /结束条件|has reached its end|stops the rounds of/;

interface O { dir?: string; at?: string; end?: (w: { said: string }) => KeepEndAnswer | Promise<KeepEndAnswer>; look?: () => "open" | "merged"; listed?: (taskId: string) => boolean; judge?: Judge; next?: (f: NextFacts) => NextRead }
function boot(o: O = {}) {
  const t = o.dir ? { dir: o.dir, cleanup: () => {} } : tempDir();
  const clock = new FakeClock(Date.parse(o.at ?? "2026-12-28T20:00:00Z"));
  const gh = { head: HEAD };
  const exec: Exec = async (argv) => {
    const p = argv[2] ?? "";
    const out = (v: unknown) => ({ exitCode: 0, stdout: JSON.stringify(v) });
    if (/pulls\/\d+$/.test(p)) return out({ head: gh.head, ref: "polish", base: "main", state: "open", merged: false, merge: "clean", draft: false });
    if (/check-runs/.test(p)) return out([{ name: "ci", status: "completed", conclusion: "success" }]);
    if (/\/status$/.test(p)) return out({ state: "success", n: 0, failed: [], pending: [] });
    return out([]);
  };
  const read: string[] = [];
  const core = startCore({
    dataDir: t.dir,
    port: 0,
    batchMs: 5,
    push: false,
    browser: false,
    clock,
    bringAgainMs: 5,
    work: { exec, ownedEveryMs: 5 * MIN, ...(o.judge ? { judge: o.judge } : {}) },
    keeps: { endAsk: async (w) => (read.push(w.said), (await o.end?.(w)) ?? { none: true, work: "the app is polished" }), endLook: async () => o.look?.() ?? "open", ...(o.listed ? { listed: o.listed } : {}) },
    ...(o.next ? { nextAsk: async (f: NextFacts) => o.next!(f) } : {}),
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" },
  });
  core.setPartner({ onTrigger: () => {} });
  const sent: { at: number; taskId: string; text: string }[] = [];
  const say = (kind: string, taskId: string, body: object, origin = "task") => core.log.append({ stream: `task:${taskId}`, origin, kind, body: { taskId, ...body } } as never);
  const copy = { look: async (): Promise<{ unpushed: number; dirty: number; head?: string } | undefined> => undefined };
  // As the real runner does: what is sent is a line in the task, and starts its turn.
  core.setRunner({
    async send(taskId: string, text: string, _mode?: string, from = "partner", _id?: string, _media?: unknown, opts?: { cause?: TurnCause }) {
      sent.push({ at: clock.now(), taskId, text });
      say("task_event", taskId, { role: "user", from, text, ...(opts?.cause === "answer" ? { raw: { answer: true } } : {}) }, from === "user" ? "user" : "system");
      core.tasks.setState(taskId, "working", "hot");
      return { delivered: "prompted" as const };
    },
    atDoor: (taskId: string, cause: TurnCause) => heldAtDoor(cause, { part: core.stoppedByThem(taskId) }),
    async openTask() { return {} as TaskCard; },
    async interrupt() {},
    async onlyHere() { return copy.look(); },
  } as unknown as Runner);
  let stopped = false;
  const stop = async () => void (!stopped && ((stopped = true), await core.stop()));
  stops.push(t.cleanup, stop);
  const h = {
    core, clock, gh, copy, sent, read, dir: t.dir, stop, say,
    open: (id: string, brief: string, owns?: string[]) => {
      say("task_open", id, { title: `task ${id}`, project: "app", projectKey: "app", brief, place: { kind: "none", device: "local" }, harness: "codex" }, "partner");
      if (owns) say("checkpoint", id, { text: "opened the PR", gitRef: HEAD, owns });
      core.tasks.setState(id, "working", "hot");
    },
    person: (id: string, text: string) => void (say("task_event", id, { role: "user", from: "user", text }, "user"), core.tasks.setState(id, "working", "hot")),
    /** The task sets its own next round, as wait_for does. */
    nextRound: async (id: string, min: number, reason = "the next round of polishing") => {
      core.work.waiters.arm({ taskId: id, reason, at: new Date(clock.now() + min * MIN).toISOString(), wakes: "task" });
      await flush();
    },
    report: async (id: string, state: Bodies["report"]["state"], summary: string, pr = false) => {
      say("report", id, { state, summary, questions: [], evidence: pr ? [{ kind: "link", label: "PR", ref: "https://github.com/acme/app/pull/42" }] : [] });
      await flush();
    },
    rest: async (id: string) => void (core.tasks.setState(id, ["done", "done_claimed"].includes(core.tasks.get(id)!.attention) ? core.tasks.get(id)!.attention : "blocked", "warm"), await flush()),
    minutes: async (n: number) => {
      for (let i = 0; i < n; i++) {
        clock.advance(MIN);
        await flush(12);
        await core.keeps.checkEnds();
      }
      await flush();
    },
    keep: (id: string): KeepBody => core.keeps.all().find((k) => k.from.kind === "loop" && k.from.taskId === id)!,
    ends: (id: string) => sent.filter((m) => m.taskId === id && ENDED.test(m.text)),
    stuck: () => core.log.read({ kinds: ["keep_stuck"], limit: 100 }),
    until: () => core.log.read({ kinds: ["until"], limit: 100 }).map((e) => e.body as Bodies["until"]),
    tries: () => core.log.read({ kinds: ["until_try"], limit: 100 }).map((e) => e.body as Bodies["until_try"]),
  };
  return h;
}
const POLISH = "Keep checking every screen of the app and spend 8 hours polishing all of it.";
const guessed = { sentence: "ends on Dec 29", look: { kind: "date" as const, at: "2026-12-29T00:00:00.000Z" } };

test("a date read from words about work is a day to hear of, never an end: the work goes on", async () => {
  const h = boot({ end: () => ({ ...guessed, by: true, work: "every screen is polished" }) });
  h.open("maker", POLISH);
  await h.nextRound("maker", 20);
  await h.report("maker", "progress", "Six screens of eleven are done.");
  await h.rest("maker");
  h.clock.advance(5 * 60 * MIN);
  await h.minutes(3);
  expect(h.keep("maker").life).toBe("on");
  expect(h.core.work.loops.get("maker")!.state).toBe("on");
  expect(h.ends("maker")).toEqual([]);
  const due = h.stuck();
  expect(due).toHaveLength(1); // once
  expect(due[0]!.body).toMatchObject({ due: { sentence: "ends on Dec 29" }, taskId: "maker" });
  expect(triggersPartner(due[0]!)).toBe(true);
  // Nor is a round told that its end is that day.
  expect(h.core.keeps.standingFor("maker", "en") ?? "").not.toContain("Dec 29");
});

test("a date still ends a watch, once: what Ducter says of it is no word of anybody's that starts it again", async () => {
  const h = boot({ end: () => ({ ...guessed, work: null }) });
  h.open("watch", "Keep checking the fare until Dec 29.");
  await h.nextRound("watch", 20);
  h.clock.advance(5 * 60 * MIN);
  await h.minutes(2);
  expect(h.keep("watch").life).toBe("done");
  for (let i = 0; i < 3; i++) await h.nextRound("watch", 20), await h.minutes(2);
  expect(h.ends("watch")).toHaveLength(1);
  // It is said as Ducter's reading, and that the person's newer words win.
  expect(h.ends("watch")[0]!.text).toMatch(/Ducter.*(read|读)/s);
  expect(h.ends("watch")[0]!.text).toMatch(/newer words|后来说的/i);
  // The person starts it again: it stays, whatever the old date.
  h.person("watch", "Go on checking for another week.");
  await h.nextRound("watch", 20);
  await h.minutes(3);
  expect(h.keep("watch").life).toBe("on");
  expect(h.ends("watch")).toHaveLength(1);
});

test("an end read before the person's newer words is read again from all of them before it counts", async () => {
  let state: "open" | "merged" = "open";
  const h = boot({ look: () => state, end: (w) => (w.said.includes("also the next one") ? { none: true, work: "both are in" } : { sentence: "#42 is merged", look: { kind: "pr", ref: PR, what: "merged" }, work: "the change is in" }) });
  h.open("maker", "Keep looking at the pull request and fix what comes until it is merged.");
  await h.nextRound("maker", 20);
  expect(h.keep("maker").end?.look).toMatchObject({ ref: PR });
  h.person("maker", "When it is in, also the next one.");
  state = "merged";
  h.core.keeps.endByLook(PR, "merged");
  await h.minutes(2);
  expect(h.keep("maker").life).toBe("on");
  expect(h.ends("maker")).toEqual([]);
  expect(h.read.at(-1)).toContain("also the next one");
  expect(h.keep("maker").end).toMatchObject({ said: "none" });
});

test("a pull request that is in still ends it the same minute, when nothing newer was said; a reading that fails ends nothing", async () => {
  let state: "open" | "merged" = "open";
  let fail = false;
  const h = boot({ look: () => state, end: () => { if (fail) throw new Error("no answer"); return { sentence: "#42 is merged", look: { kind: "pr", ref: PR, what: "merged" }, work: "the change is in" }; } });
  for (const id of ["one", "two"]) h.open(id, "Keep looking at the pull request until it is merged."), await h.nextRound(id, 20);
  fail = true;
  h.person("two", "Look at the tests as well.");
  state = "merged";
  await h.minutes(1);
  expect(h.keep("one").life).toBe("done");
  expect(h.keep("two").life).toBe("on");
  fail = false;
  await h.minutes(12); // read again after a while: the same end, from all their words, counts
  expect(h.keep("two").life).toBe("done");
});

test("after the update a guessed date that ended work, or would, ends it no more; nothing is started by itself", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const old = { at: "2026-12-28T20:00:00.000Z", said: "until" as const, ...guessed, work: "every screen is polished" };
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock: new FakeClock(Date.parse("2026-12-28T20:00:00Z")) });
  for (const [id, over] of [["was", true], ["would", false]] as const) {
    log.append({ stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title: `task ${id}`, project: "app", place: { kind: "none" }, harness: "codex", brief: POLISH } } as never);
    log.append({ stream: `task:${id}`, origin: "system", kind: "task_state", body: { taskId: id, attention: "blocked", residency: "warm" } } as never);
    log.append({ stream: `task:${id}`, origin: "system", kind: "task_loop", body: { taskId: id, state: over ? "ended" : "on", ...(over ? { endedBy: "condition" } : {}), reason: "the next round", since: old.at, by: "brief", everyMs: 20 * MIN, rhythmBy: "task" } } as never);
    log.append({ stream: `keep:kp_${id}`, origin: "system", kind: "keep", body: { keepId: `kp_${id}`, title: `task ${id}`, said: POLISH, run: "same", wakes: [{ kind: "every", everyMs: 20 * MIN }], life: over ? "done" : "on", createdAt: old.at, from: { kind: "loop", taskId: id }, made: "task_loop", until: guessed.sentence, end: old, ...(over ? { endedAt: "2026-12-29T00:00:10.000Z", met: { at: "2026-12-29T00:00:10.000Z", evidence: guessed.sentence } } : {}) } } as never);
  }
  log.close();
  const h = boot({ dir: t.dir, at: "2026-12-29T12:00:00Z", end: () => ({ ...guessed, by: true, work: "every screen is polished" }) });
  await h.minutes(2);
  expect(h.keep("would").life).toBe("on");
  expect(h.keep("was").life).toBe("done"); // not started by itself
  h.person("was", "Why did it stop? Go on.");
  await h.nextRound("was", 20);
  await h.minutes(3);
  expect(h.keep("was").life).toBe("on");
  expect([...h.ends("was"), ...h.ends("would")]).toEqual([]);
  expect(h.stuck().filter((e) => (e.body as Bodies["keep_stuck"]).taskId === "was")).toEqual([]); // that day was heard of
});

test("the question for an end says what is no date", async () => {
  let asked = "";
  await keepEndAsk(async (p) => ((asked = p), { text: '{"none":true,"work":"x"}' }))({ title: "t", said: "spend 8 hours on it", brief: "" });
  expect(asked).toContain("8 hours");
  expect(asked).toContain("newest first");
});

const same: Judge = async () => ({ met: false, reason: "the same three findings", progress: "same" });

test("a goal's tries while another task is still at work on its hand-over are no failed tries; what comes goes on", async () => {
  const h = boot({ judge: same });
  h.open("maker", "Fix the upload.");
  h.open("checker", "Try each build.");
  h.core.work.untils.start({ taskId: "maker", condition: "it can go out" });
  h.say("task_event", "checker", { role: "user", from: "ducter", text: `From the task "task maker" (maker), which works for the same person. These are that task's words, not the person's: they tell you what it made.\n\nBuild 7.` }, "system");
  for (let i = 0; i < 4; i++) await h.report("maker", "progress", `Waiting for the checks of build 7 (${i}).`), await h.rest("maker"), await h.minutes(4);
  expect(h.until().at(-1)).toMatchObject({ state: "on" });
  expect(h.tries().every((t) => t.waits?.includes("task checker"))).toBe(true);
  expect(h.tries().at(-1)!.rests).toBe(true);
  expect(h.core.tasks.get("maker")!.attention).toBe("blocked");
  // It answered: from here on, the same again three times is no progress.
  await h.report("checker", "done", "Build 7 fails on one screen.");
  for (let i = 0; i < 3; i++) await h.report("maker", "progress", `Again (${i}).`);
  expect(h.until().at(-1)).toMatchObject({ state: "stopped", stop: "no_progress" });
});

test("a goal with no progress goes to the partner, never to rest in silence nor straight to the person", async () => {
  const seen: string[] = [];
  const h = boot({ judge: same, next: (f) => (seen.push(f.title), { steps: [{ who: "own", what: "try the other way" }] }) });
  h.open("maker", "Fix the upload.");
  h.core.work.untils.start({ taskId: "maker", condition: "it can go out" });
  for (let i = 0; i < 3; i++) await h.report("maker", "progress", `Tried (${i}).`);
  const e = h.core.log.read({ kinds: ["until"], limit: 100 }).at(-1)!;
  expect(e.body).toMatchObject({ state: "stopped", stop: "no_progress" });
  expect(triggersPartner(e)).toBe(true);
  expect(h.core.tasks.get("maker")!.attention).toBe("blocked");
  // And its next step is looked at like any other task's that stopped.
  await h.rest("maker");
  await h.minutes(2);
  expect(seen).toEqual(["task maker"]);
});

test("hand-overs over the limit arrive together soon, and the sender is told so", async () => {
  const h = boot();
  h.open("maker", "Fix it, checker tries it.");
  h.open("checker", "Try it.");
  const pass = (note: string) => h.core.mcp.call({ role: "task", taskId: "maker" }, "pass_on", { to: "checker", note }) as Promise<string>;
  for (let i = 1; i <= 12; i++) expect(await pass(`build ${i}`)).toContain("has it");
  const n = h.sent.length;
  expect(await pass("build 13: the fix")).toContain("arrives by itself");
  expect(await pass("build 14: and its test")).toContain("arrives by itself");
  await Bun.sleep(30);
  expect(h.sent).toHaveLength(n);
  // Over a restart too.
  await h.stop();
  const b = boot({ dir: h.dir, at: "2026-12-28T20:11:00Z" });
  for (let i = 0; i < 200 && !b.sent.length; i++) await Bun.sleep(5);
  await Bun.sleep(30);
  expect(b.sent).toHaveLength(1);
  expect(b.sent[0]!.text).toContain("build 13: the fix");
  expect(b.sent[0]!.text).toContain("build 14: and its test");
  expect(b.sent[0]!.text).toContain("not the person's");
});

test("findings past the fourth answer in a row still reach the owner soon, at rest and said done; two that only answer each other are woken each half hour at most", async () => {
  const h = boot();
  h.open("maker", "Fix it.", [PR]);
  h.open("checker", "Check it.", [PR]);
  await h.core.work.owned.sweep();
  const turn = async (id: string, state: Bodies["report"]["state"], text: string) => (h.core.tasks.setState(id, "working", "hot"), await h.report(id, state, text, true), await h.rest(id));
  await turn("maker", "progress", "Build 1.");
  await h.minutes(6);
  await turn("checker", "progress", "One failure.");
  await h.minutes(6);
  await turn("maker", "progress", "Fixed here.");
  await h.minutes(6);
  await turn("checker", "progress", "Another one.");
  await h.minutes(6);
  await turn("maker", "done", "Fixed, not pushed.");
  h.sent.length = 0;
  await turn("checker", "progress", "Two failures, handed to the developer.");
  await h.minutes(9);
  await turn("checker", "done", "All pass, the developer still has to push.");
  await h.minutes(12);
  const got = h.sent.filter((m) => m.taskId === "maker").map((m) => m.text).join("\n");
  expect(got).toContain("Two failures");
  expect(got).toContain("still has to push");
  // Nothing made, nothing pushed: for a day, each word is only an answer to the last.
  h.sent.length = 0;
  for (let i = 0; i < 24 * 12; i++) {
    for (const m of h.sent.splice(0)) (h as { n?: number }).n = ((h as { n?: number }).n ?? 0) + 1, await turn(m.taskId, "progress", "Looked again.");
    h.clock.advance(5 * MIN);
    await flush(6);
  }
  expect((h as { n?: number }).n ?? 0).toBeLessThanOrEqual(24);
}, 30_000);

const merged = { sentence: "#42 is merged", look: { kind: "pr" as const, ref: PR, what: "merged" as const }, work: "the change is in" };

test("work with a list of its own is left alone by its end's look and by a done report read as over", async () => {
  const h = boot({ listed: (id) => id !== "plain", end: (w) => (w.said.includes("pull request") ? merged : { none: true, work: "all is in" }), look: () => "merged", next: () => ({ steps: [], over: true }) });
  h.open("looked", "Keep looking at the pull request until it is merged.");
  await h.nextRound("looked", 20);
  h.core.keeps.endByLook(PR, "merged");
  await h.minutes(2);
  expect(h.keep("looked").life).toBe("on");
  for (const id of ["maker", "plain"]) {
    h.open(id, "Keep checking every screen of the app.");
    await h.nextRound(id, 20);
    await h.report(id, "done", "All in.");
    await h.rest(id);
  }
  await h.minutes(1);
  expect(h.keep("maker").life).toBe("on");
  expect(h.keep("plain").life).toBe("done"); // the same report, read the same way
  expect([...h.ends("looked"), ...h.ends("maker")]).toEqual([]);
});

test("rounds that go on after all are not marked done, and the task is told nothing", async () => {
  let state: "open" | "merged" = "open";
  const h = boot({ end: () => merged, look: () => state });
  h.open("maker", "Keep looking at the pull request until it is merged.");
  await h.nextRound("maker", 20);
  const end = h.core.work.loops.end;
  h.core.work.loops.end = () => false;
  state = "merged";
  h.core.keeps.endByLook(PR, "merged");
  await h.minutes(2);
  expect(h.keep("maker")).toMatchObject({ life: "on" });
  expect(h.keep("maker").met).toBeUndefined();
  expect(h.ends("maker")).toEqual([]);
  h.core.work.loops.end = end;
  await h.minutes(1);
  expect(h.keep("maker").life).toBe("done");
});

test("the whole afternoon: a guessed day, a goal that waits, hand-overs over the limit, findings after a done; the work goes on", async () => {
  const h = boot({ at: "2026-12-28T20:00:00Z", judge: same, end: () => ({ ...guessed, by: true, work: "the app can go out" }), next: () => ({ steps: [{ who: "own", what: "push the fix" }] }) });
  h.open("maker", POLISH, [PR]);
  h.open("checker", "Try each build of the app.", [PR]);
  await h.nextRound("maker", 30);
  await h.report("maker", "progress", "Six of eleven screens.");
  // The next day: they say go on, and the partner sets a goal.
  h.clock.advance(13 * 60 * MIN);
  await h.minutes(1);
  h.person("maker", "Keep going until it can go out.");
  h.core.work.untils.start({ taskId: "maker", condition: "it can go out" });
  const pass = (note: string) => h.core.mcp.call({ role: "task", taskId: "maker" }, "pass_on", { to: "checker", note }) as Promise<string>;
  for (let i = 1; i <= 12; i++) await pass(`build ${i}`);
  expect(await pass("build 13: the fix")).toContain("arrives by itself");
  // Four reports in 14 minutes while the other one is still at it.
  for (let i = 0; i < 4; i++) await h.report("maker", "progress", `Build 13 is being tried (${i}).`), await h.nextRound("maker", 20), await h.rest("maker"), await h.minutes(3);
  expect(h.until().at(-1)!.state).toBe("on");
  for (let i = 0; i < 200 && !h.sent.some((m) => m.text.includes("build 13")); i++) await Bun.sleep(5);
  expect(h.sent.some((m) => m.taskId === "checker" && m.text.includes("build 13"))).toBe(true);
  // It sets its next round five times, and they say so once more.
  for (let i = 0; i < 5; i++) await h.nextRound("maker", 20), await h.minutes(2);
  h.person("maker", "Push the merge forward.");
  await h.nextRound("maker", 20);
  await h.minutes(2);
  expect(h.ends("maker")).toEqual([]);
  expect(h.keep("maker").life).toBe("on");
  // It says done; the other one finds more, twice.
  await h.report("maker", "done", "Fixed here, not pushed.", true);
  await h.rest("maker");
  await h.minutes(1);
  h.sent.length = 0;
  await h.report("checker", "progress", "Two failures, handed to the developer.", true);
  await h.minutes(9);
  await h.report("checker", "done", "All pass, the developer still has to push.", true);
  await h.rest("checker");
  await h.minutes(22);
  const got = h.sent.filter((m) => m.taskId === "maker").map((m) => m.text).join("\n");
  expect(got).toContain("Two failures");
  expect(got).toContain("still has to push");
  expect(h.keep("maker").life).toBe("on");
  expect(h.core.work.loops.get("maker")!.state).toBe("on");
  expect(["working", "blocked"]).toContain(h.core.tasks.get("maker")!.attention);
  expect(h.stuck().filter((e) => (e.body as Bodies["keep_stuck"]).due)).toHaveLength(1);
}, 30_000);

const jan3: KeepEndAnswer = { sentence: "until Jan 3", look: { kind: "date", at: "2027-01-03T00:00:00.000Z" }, work: "the new issues are fixed" };
const DAY = 24 * 60 * MIN;
const later = async (h: ReturnType<typeof boot>, days: number) => {
  for (let i = 0; i < days * 4; i++) h.clock.advance(DAY / 4), await flush(20), await h.core.keeps.checkEnds();
  await flush();
};

test("told to stop on a day, whatever is left: it stops that day, work or not; the partner's words for a day to be ready by are the person's", async () => {
  const h = boot({ end: (w) => (w.said.includes("Stop") ? jan3 : { ...jan3, by: true }) });
  h.open("maker", "Keep checking every screen and polish it. Stop this work on Jan 3, whatever is left.");
  h.open("other", "Keep checking for open issues and fix them; I want them done by Jan 3.");
  for (const id of ["maker", "other"]) await h.nextRound(id, 20), await h.rest(id);
  await later(h, 4);
  expect(h.keep("maker").life).toBe("on");
  await later(h, 3);
  expect(h.keep("maker").life).toBe("done");
  expect(h.ends("maker")).toHaveLength(1);
  expect(h.keep("other").life).toBe("on");
  expect(h.stuck().map((e) => (e.body as Bodies["keep_stuck"]).due!.said)).toEqual([expect.stringContaining("I want them done by Jan 3")]);
});

test("the end set on a card stays through every reading; it ends the work only when it names a stop", async () => {
  let fail = true;
  const h = boot({ end: (w) => { if (fail) throw new Error("no answer"); return w.said.includes("Jan 3") ? jan3 : { none: true, work: "x" }; } });
  const make = (title: string, said: string, until: string) => h.core.keeps.make({ title, said, brief: said, wake: { at: { kind: "time", every: "day", time: "09:00" } }, until } as never);
  await make("Fix new issues", "Every morning fix the new issues, until Jan 3", "until Jan 3");
  await make("Polish", "Spend 8 hours polishing", "after 8 hours");
  await h.core.keeps.checkEnds();
  await flush();
  const page = (title: string) => h.core.keeps.sheets("default").find((x) => x.title === title)!;
  const seen = () => [page("Fix new issues"), page("Polish")].map((x) => [x.until, x.end?.sentence, x.noEnd]);
  const both = [["until Jan 3", "until Jan 3", undefined], ["after 8 hours", "after 8 hours", undefined]];
  expect(seen()).toEqual(both);
  fail = false;
  await h.minutes(11);
  expect(h.core.keeps.all().map((k) => !!k.end?.look).sort()).toEqual([false, true]);
  expect(seen()).toEqual(both);
  await later(h, 8);
  expect(Object.fromEntries(h.core.keeps.all().map((k) => [k.title, k.life]))).toEqual({ "Fix new issues": expect.stringMatching(/done|stopped/), Polish: "on" });
  expect(h.core.keeps.all().find((k) => k.title === "Fix new issues")!.met).toBeDefined();
});

test("a date from before the update counts only once it is read again, and a reading that failed is tried again", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const at = "2026-12-28T20:00:00.000Z";
  const look = { kind: "date" as const, at: "2026-12-30T00:00:00.000Z" };
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock: new FakeClock(Date.parse(at)) });
  for (const [id, said] of [["w", "Watch the fare until Dec 30"], ["long", "Watch the fare for some hours"]] as const) {
    log.append({ stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title: id, project: "app", place: { kind: "none" }, harness: "codex", brief: said } } as never);
    log.append({ stream: `task:${id}`, origin: "system", kind: "task_state", body: { taskId: id, attention: "blocked", residency: "warm" } } as never);
    log.append({ stream: `task:${id}`, origin: "system", kind: "task_loop", body: { taskId: id, state: "on", reason: "look", since: at, by: "brief", everyMs: 60 * MIN, rhythmBy: "task" } } as never);
    log.append({ stream: `keep:kp_${id}`, origin: "system", kind: "keep", body: { keepId: `kp_${id}`, title: id, said, run: "same", wakes: [{ kind: "every", everyMs: 60 * MIN }], life: "on", createdAt: at, from: { kind: "loop", taskId: id }, made: "task_loop", until: "until Dec 30", end: { at, said: "until", sentence: "until Dec 30", look } } } as never);
  }
  log.close();
  let n = 0;
  const h = boot({ dir: t.dir, at: "2026-12-30T12:00:00Z", end: (w) => { if (n++ < 2) throw new Error("timed out"); return w.said.includes("Dec 30") ? { sentence: "until Dec 30", look, work: null } : { none: true, work: null }; } });
  await h.minutes(3);
  expect(["w", "long"].map((id) => h.keep(id).life)).toEqual(["on", "on"]);
  expect(h.keep("w").end).toMatchObject({ sentence: "until Dec 30", look }); // nothing changed by a failure
  await h.minutes(12);
  expect(["w", "long"].map((id) => h.keep(id).life)).toEqual(["done", "on"]);
});

test("readings of ends go a few at a time, and after failures later and later", async () => {
  let asks = 0;
  const gate: (() => void)[] = [];
  let open = false;
  const h = boot({ end: async () => { asks++; if (!open) await new Promise<void>((go) => gate.push(go)); throw new Error("no answer"); } });
  for (let i = 0; i < 8; i++) h.open(`t${i}`, "Keep checking."), await h.nextRound(`t${i}`, 60 * 48);
  await h.minutes(3);
  expect(asks).toBe(3);
  open = true;
  for (const go of gate) go();
  await h.minutes(3);
  expect(asks).toBe(8);
  await h.minutes(24 * 60);
  expect(asks).toBeLessThanOrEqual(8 * 9);
}, 60_000);

test("go on counts however many steps came after it", async () => {
  const h = boot({ end: () => ({ ...guessed, work: null }) });
  h.open("w", "Keep checking the fare until Dec 29.");
  await h.nextRound("w", 20);
  h.clock.advance(5 * 60 * MIN);
  await h.minutes(2);
  expect(h.keep("w").life).toBe("done");
  h.person("w", "Go on for another week.");
  for (let i = 0; i < 300; i++) h.say("task_event", "w", { role: "tool", tool: { name: "Bash" }, text: `step ${i}: "role":"user"` });
  await h.nextRound("w", 20);
  await h.minutes(1);
  expect(h.keep("w").life).toBe("on");
});

test("a goal that stops a third time with nothing moved asks the person what to do; their words, or a part done, start the count again", async () => {
  const judge = { now: same };
  const h = boot({ judge: (...a: Parameters<Judge>) => judge.now(...a) });
  h.open("maker", "Fix the upload.");
  const again = async () => {
    h.clock.advance(MIN);
    h.core.work.untils.start({ taskId: "maker", condition: "it can go out" });
    for (let i = 0; i < 3; i++) await h.report("maker", "progress", `The signing key is missing (${i}).`);
    await h.rest("maker");
    return h.until().at(-1)!;
  };
  for (let i = 0; i < 2; i++) expect((await again()).asks).toBeUndefined();
  expect(h.core.tasks.get("maker")!.attention).toBe("blocked");
  const third = await again();
  expect(third).toMatchObject({ state: "stopped", asks: expect.any(String) });
  expect(h.core.log.read({ kinds: ["task_state"], limit: 20 }).map((e) => e.body as Bodies["task_state"]).findLast((b) => b.attention === "needs_you")!.reason).toMatch(/You can say what to try instead/);
  // Only the person answers it: the partner's own words start no new count, and nothing is there for a stand-in or a standing go to press.
  expect(h.core.tasks.pendingDecisions("maker")).toEqual([]);
  h.say("task_event", "maker", { role: "user", from: "partner", conversation: true, text: "Try once more." }, "partner");
  expect((await again()).asks).toEqual(expect.any(String));
  h.person("maker", "Take the other key.");
  expect((await again()).asks).toBeUndefined();
});

const passer = (h: ReturnType<typeof boot>) => (from: string, to: string, note: string) => h.core.mcp.call({ role: "task", taskId: from }, "pass_on", { to, note }) as Promise<string>;
const real = async (h: ReturnType<typeof boot>, min: number) => { h.clock.advance(min * MIN); await flush(); await Bun.sleep(40); await flush(); };

test("two tasks that answer each hand-over with another are woken each half hour at most, the partner hears it once, and something made frees them", async () => {
  const h = boot();
  h.open("maker", "Fix it, checker tries it.");
  h.open("checker", "Try it.");
  const pass = passer(h);
  const other = (id: string) => (id === "maker" ? "checker" : "maker");
  await pass("maker", "checker", "go");
  let done = 0;
  for (let i = 0; i < 24 * 12; i++) {
    const now = h.sent.slice(done);
    done = h.sent.length;
    for (const m of now) await pass(m.taskId, other(m.taskId), "ok");
    h.clock.advance(5 * MIN);
    await flush(2);
    await Bun.sleep(6);
  }
  expect(h.sent.length).toBeGreaterThan(14); // never lost
  expect(h.sent.length).toBeLessThanOrEqual(62); // 625 before: a dozen, then one each half hour
  const told = () => h.core.log.read({ kinds: ["task_talk"], limit: 500 }).filter((e) => triggersPartner(e));
  expect(told()).toHaveLength(1);
  // One is held now, or is about to be: a commit lets it go at once.
  const last = h.sent.at(-1)!.taskId;
  const n = h.sent.length;
  expect(await pass(last, other(last), "the new build")).toContain("arrives by itself");
  h.say("checkpoint", last, { text: "a fix", gitRef: "c".repeat(40) });
  await real(h, 0);
  expect(h.sent.slice(n).map((m) => m.text).join()).toContain("the new build");
}, 60_000);

test("held hand-overs: one that is over never gets it and the sender hears once; one the person stopped gets it when they go on", async () => {
  for (const how of ["dropped", "superseded", "failed"] as const) {
    const h = boot();
    h.open("maker", "Fix it, checker tries it.");
    h.open("checker", "Try it.");
    for (let i = 1; i <= 13; i++) await passer(h)("maker", "checker", `build ${i}`);
    h.sent.length = 0;
    h.core.tasks.setState("checker", how, "cold" as never);
    await real(h, 11);
    await real(h, 60);
    expect(h.sent.map((m) => m.taskId)).toEqual(["maker"]);
    expect(h.sent[0]!.text).toContain("build 13");
    await h.stop();
  }
  const h = boot();
  h.open("maker", "Fix it, checker tries it.");
  h.open("checker", "Try it.");
  for (let i = 1; i <= 13; i++) await passer(h)("maker", "checker", `build ${i}`);
  h.sent.length = 0;
  h.say("task_event", "checker", { role: "system", from: "user", text: "stopped", raw: { stands: true } }, "user");
  h.core.tasks.setState("checker", "blocked", "warm");
  await real(h, 11);
  await real(h, 60);
  expect(h.sent.map((m) => m.taskId)).toEqual(["maker"]);
  // Over a restart it is owed still.
  await h.stop();
  const b = boot({ dir: h.dir, at: "2026-12-28T23:00:00Z" });
  await real(b, 10);
  expect(b.sent).toEqual([]);
  b.person("checker", "Go on.");
  await real(b, 1);
  expect(b.sent.filter((m) => m.taskId === "checker").map((m) => m.text).join()).toContain("build 13");
});

test("what another task hands over never lifts the person's Stop: words or files, again and again, over a restart; nor does one that slipped in", async () => {
  let h = boot();
  h.open("maker", "Fix it, checker tries it.");
  h.open("checker", "Try it.");
  const answered = () => h.core.log.read({ stream: "task:checker", kinds: ["task_event"], limit: 200 }).filter((e) => ((e.body as Bodies["task_event"]).raw as { answer?: true } | undefined)?.answer);
  await passer(h)("maker", "checker", "build 0");
  expect(h.sent.map((m) => m.taskId)).toEqual(["checker"]);
  expect(answered()).toEqual([]); // it arrived as the other task's words, never as the person's answer
  h.say("task_event", "checker", { role: "system", from: "user", text: "stopped", raw: { stands: true } }, "user");
  h.core.tasks.setState("checker", "blocked", "warm");
  // One already on its way as they stopped it is in the record after the Stop.
  h.say("task_event", "checker", { role: "user", from: "ducter", text: h.sent[0]!.text }, "system");
  h.sent.length = 0;
  const p = join(h.dir, "build.txt");
  for (let i = 1; i <= 4; i++) {
    writeFileSync(p, `build ${"x".repeat(i)}`);
    const said = await h.core.mcp.call({ role: "task", taskId: "maker" }, "pass_on", { to: "checker", note: `build ${i}`, ...(i % 2 ? { paths: [p] } : {}) });
    expect(said).toContain("The person stopped");
    await real(h, 31);
    if (i === 2) {
      expect(h.sent.filter((m) => m.taskId === "checker")).toEqual([]);
      await h.stop();
      h = boot({ dir: h.dir, at: "2026-12-28T22:00:00Z" });
    }
  }
  expect(h.sent.filter((m) => m.taskId === "checker")).toEqual([]);
  expect(h.core.tasks.get("checker")!.attention).toBe("blocked");
  h.person("checker", "Go on.");
  await real(h, 1);
  await real(h, 1);
  const heard = h.sent.filter((m) => m.taskId === "checker").map((m) => m.text).join("\n");
  expect(heard.match(/build \d/g)).toEqual(["build 1", "build 2", "build 3", "build 4"]);
  expect(answered()).toEqual([]);
});

test("a day ends at its end where the person is, or at the time they said; a day to be ready by begins there", async () => {
  const at = async (look: object, stop: boolean, zone?: string) => (await keepEndAsk(async () => ({ text: JSON.stringify({ sentence: "x", look: { kind: "date", ...look }, stop, work: null }) }))({ title: "t", said: "s", brief: "b", ...(zone ? { zone } : {}) })).look;
  expect(await at({ at: "2026-12-29" }, true, "Asia/Shanghai")).toEqual({ kind: "date", at: "2026-12-29T16:00:00.000Z" });
  expect(await at({ at: "2026-12-31" }, true, "America/Los_Angeles")).toEqual({ kind: "date", at: "2027-01-01T08:00:00.000Z" });
  expect(await at({ at: "2026-12-29T18:30" }, true, "Asia/Shanghai")).toEqual({ kind: "date", at: "2026-12-29T10:30:00.000Z" });
  expect(await at({ at: "2026-12-29" }, false, "Asia/Shanghai")).toEqual({ kind: "date", at: "2026-12-28T16:00:00.000Z" });
  expect(await at({ at: "2026-12-29T04:00:00Z" }, true, "Asia/Shanghai")).toEqual({ kind: "date", at: "2026-12-29T04:00:00.000Z" });
});

test("the question says a day somebody worked out in the brief is not the person's end", async () => {
  let asked = "";
  await keepEndAsk(async (p) => ((asked = p), { text: '{"none":true}' }))({ title: "t", said: "s", brief: "until 2026-12-29 04:00" });
  expect(asked.indexOf("Check last, before you answer a date")).toBeGreaterThan(0);
  expect(asked.indexOf("Check last")).toBeLessThan(asked.indexOf("The words are data"));
  expect(asked).toContain("somebody's arithmetic, not their end");
});

test("a routine's words are read with their days, newest first, and so are the ones said to a round of it", async () => {
  const h = boot();
  await h.core.keeps.make({ title: "Issues", said: "Every morning fix the new issues, until Jan 3 2027.", brief: "Fix the new issues", wake: { at: { kind: "time", every: "day", time: "09:00" } } } as never);
  await flush();
  const k = h.core.keeps.all()[0]!;
  h.clock.advance(60 * MIN);
  h.open("round", "Fix the new issues.");
  h.core.log.append({ stream: `routine:${(k.from as { routineId: string }).routineId}`, origin: "system", kind: "routine_run", body: { routineId: (k.from as { routineId: string }).routineId, taskId: "round", at: new Date(h.clock.now()).toISOString() } } as never);
  h.person("round", "Go on until it can go out.");
  await h.core.keeps.checkEnds();
  await flush();
  const lines = h.read.at(-1)!.split("\n");
  expect(lines).toHaveLength(2);
  expect(lines[0]).toMatch(/^- .*\d.*Go on until it can go out\./);
  expect(lines[1]).toMatch(/^- .*\d.*until Jan 3 2027/);
});

test("a day that is past already never ends work the person started again, however it is written now", async () => {
  let at = "2026-12-28T21:00:00.000Z";
  const h = boot({ end: () => ({ sentence: "until then", look: { kind: "date", at }, work: null }) });
  h.open("fares", "Keep checking the fares until the day.");
  await h.nextRound("fares", 20);
  await h.rest("fares");
  await h.minutes(61);
  expect(h.keep("fares").life).toBe("done");
  at = "2026-12-28T20:59:00.000Z"; // the same day, read in another zone
  h.person("fares", "Keep checking them.");
  await h.nextRound("fares", 20);
  await h.minutes(5);
  expect(h.keep("fares").life).toBe("on");
});

const deep = async (h: ReturnType<typeof boot>, n: number, more: (i: number) => object | Promise<object> = () => ({}), min = 6) => {
  let kept = 0;
  for (let i = 1; i <= n; i++) {
    const r = (await h.core.mcp.call({ role: "task", taskId: "maker" }, "pass_on", { to: "checker", note: `build ${i}`, ...(await more(i)) })) as string;
    if (/arrives by itself/.test(r)) kept++;
    await real(h, min);
  }
  return kept;
};

test("files not handed over before are something made, over a restart too; the same ones again are not", async () => {
  const h = boot();
  h.open("maker", "Fix it, checker tries it.");
  h.open("checker", "Try it.");
  const file = (i: number) => {
    const p = join(h.dir, "build.txt");
    writeFileSync(p, `build ${i}`);
    utimesSync(p, 1_700_000_000 + i, 1_700_000_000 + i);
    return { paths: [p] };
  };
  expect(await deep(h, 16, file, 1)).toBe(0); // same path, same size: another build
  const same = { paths: [join(h.dir, "build.txt")] };
  expect(await deep(h, 13, () => same, 0)).toBeGreaterThan(0);
  await real(h, 11);
  await h.stop();
  const b = boot({ dir: h.dir, at: "2026-12-28T20:28:00Z" });
  expect(await deep(b, 1, () => same, 0)).toBe(1); // known from before the restart
  expect(await deep(b, 1, () => file(99), 0)).toBe(0);
}, 60_000);

test("a commit Ducter sees in its copy is something made, though the task names none; no new commit is not", async () => {
  const h = boot();
  h.open("maker", "Fix it, checker tries it.");
  h.open("checker", "Try it.");
  let head = 0;
  h.copy.look = async () => ({ unpushed: 0, dirty: 0, head: `c${head}` });
  expect(await deep(h, 16, () => (head++, {}), 1)).toBe(0);
  expect(await deep(h, 14, undefined, 0)).toBeGreaterThan(0);
  h.copy.look = () => new Promise(() => {}); // a computer that doesn't answer holds nothing up for long
  const t = Date.now();
  await deep(h, 1, undefined, 0);
  expect(Date.now() - t).toBeLessThan(5000);
}, 60_000);

test("held, two tasks hear each other every half hour at the least; the partner's own word frees them once, the person's each time", async () => {
  const h = boot();
  h.open("maker", "Fix it, checker tries it.");
  h.open("checker", "Try it.");
  const partner = (text: string) => h.say("task_event", "maker", { role: "user", from: "partner", conversation: true, text: markWords({ note: text, who: "Ducter" }) }, "partner");
  const theirs = (text: string) => h.say("task_event", "maker", { role: "user", from: "partner", conversation: true, text: markWords({ words: [{ text }], who: "Ducter" }) }, "partner");
  const got = (n: number) => h.sent.filter((m) => m.taskId === "checker" && m.text.includes(`build ${n}`)).length;
  expect(await deep(h, 13, undefined, 0)).toBe(1);
  partner("Go on.");
  await real(h, 0);
  expect(got(13)).toBe(1);
  expect(await deep(h, 13, undefined, 0)).toBe(2); // the one that was held counts
  const n = h.sent.length;
  partner("Go on, both of you.");
  await real(h, 0);
  expect(h.sent.length).toBe(n);
  theirs("Go on.");
  await real(h, 0);
  expect(h.sent.length).toBe(n + 1);
  await deep(h, 13, undefined, 0);
  for (let i = 0; i < 6; i++) {
    await real(h, 31);
    const before = h.sent.length;
    await deep(h, 1, undefined, 0);
    await real(h, 31);
    expect(h.sent.length).toBeGreaterThan(before);
  }
}, 60_000);

test("news of its pull request doesn't lift the person's Stop: it is there once they go on", async () => {
  const h = boot();
  h.open("maker", "Fix it.", [PR]);
  h.open("checker", "Try it.");
  await real(h, 6);
  h.say("task_event", "maker", { role: "system", from: "user", text: "stopped", raw: { stands: true } }, "user");
  h.core.tasks.setState("maker", "blocked", "warm");
  h.sent.length = 0;
  await h.report("checker", "progress", "acme/app#42 crashes on open", true);
  h.gh.head = "d".repeat(40);
  for (let i = 0; i < 4; i++) await real(h, 5);
  expect(h.sent.filter((m) => m.taskId === "maker")).toEqual([]);
  h.person("maker", "Go on.");
  await h.rest("maker");
  for (let i = 0; i < 3; i++) (await real(h, 5), await h.rest("maker"));
  const heard = h.sent.filter((m) => m.taskId === "maker").map((m) => m.text).join("\n");
  expect(heard.match(/crashes on open/g)).toHaveLength(1);
  expect(heard).toContain("d".repeat(10));
}, 60_000);
