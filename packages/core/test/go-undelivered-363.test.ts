// #363: a parked task's question answered Go (by the default's countdown) while its agent is gone
// from that computer ("harness pi is not installed"). Before: the failure was swallowed: the card
// and Tasks said Working for 13 hours (D712's acting never cleared), nobody was told, the Go was
// lost (logged before the session started, so a restart thought it delivered), and the steps said
// "started a new one from the brief" for a start that failed, the cause only on hover.
// The real core (registry, decisions, mend, subjects, truth) with the real runner over a fake agent.
import { afterEach, expect, test } from "bun:test";
import type { HarnessEvent, HarnessPort, HarnessSession, SessionSpec } from "@ducter/protocol/src/internal.ts";
import type { Bodies, LogEvent, MendBody } from "@ducter/protocol";
import { blocksOf } from "@ducter/protocol/src/transcript.ts";
import { createRunner } from "../../runner/src/index.ts";
import { startCore } from "../src/core.ts";
import { undelivered } from "../src/decisions.ts";
import { defaultText } from "@ducter/protocol/src/by-default.ts";
import { quietRead, tempDir } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

class Quiet implements HarnessSession {
  canSteer = true;
  sent: string[] = [];
  private done = false;
  private wake?: () => void;
  private out: HarnessEvent[] = [];
  constructor(readonly id: string) {}
  say(text: string) {
    this.out.push({ role: "assistant", text });
    this.wake?.();
  }
  busy() {
    return false;
  }
  async send(text: string) {
    this.sent.push(text);
  }
  async interrupt() {}
  async close() {
    this.done = true;
    this.wake?.();
  }
  events(): AsyncIterable<HarnessEvent> {
    const self = this;
    return {
      async *[Symbol.asyncIterator]() {
        while (!self.done) {
          while (self.out.length) yield self.out.shift()!;
          await new Promise<void>((r) => (self.wake = r));
        }
      },
    };
  }
}

/** pi on the worker: there, or gone (its user profile lost, as on the reporter's Windows worker). */
class Port implements HarnessPort {
  n = 0;
  missing = false;
  specs: SessionSpec[] = [];
  sessions: Quiet[] = [];
  async start(spec: SessionSpec) {
    this.specs.push(spec);
    if (this.missing) throw new Error("harness pi is not installed");
    const s = new Quiet(`pi-session-${++this.n}`);
    this.sessions.push(s);
    return s;
  }
  async available() {
    return [{ harness: "pi", installed: !this.missing, loggedIn: true }];
  }
}

function boot(dir: string, port: Port) {
  const core = startCore({ dataDir: dir, port: 0, batchMs: 5, platform: "darwin", push: false, defaultDelayMs: 500, // long enough to park first: at 40 ms a busy machine's Go came before the park
     deviceProbes: { cua: async () => ({ missing: "test" }), native: async () => undefined, harnesses: async () => [{ harness: "pi", installed: true, loggedIn: true }], kind: async () => "laptop" } });
  let n = 0;
  const runner = createRunner(core, { harness: port, newId: () => `g363${String(++n).padStart(4, "0")}`, parkIdleMs: 0 });
  core.setRunner(runner);
  return { core, runner, stop: async () => (await runner.dispose(), await core.stop()) };
}

// 10 s, not 3: a loaded CI runner under the full suite can take longer to park a closed session.
const until = async (fn: () => unknown, label: string, ms = 10_000) => {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > ms) throw new Error(`timeout: ${label}`);
    await Bun.sleep(5);
  }
};

const steps = (core: ReturnType<typeof startCore>, taskId: string) => core.log.read({ stream: `task:${taskId}`, kinds: ["task_event"], limit: 10_000 }) as LogEvent<"task_event">[];
const GO = defaultText("Save the notes to NOTES.md");

/** The reporter's moment: a task that ran, asked a reversible question with Go as its default, and parked.
 *  D984: a Go that would reach other people has no default any more ("Publish the release notes?" now waits
 *  for the person's own tap), so the countdown's question here is an inward one; the delivery path is the same. */
async function parkedWithAsk(core: ReturnType<typeof startCore>, runner: ReturnType<typeof createRunner>, port: Port) {
  const card = await runner.openTask({ persona: "default", title: "Write the 0.1.137 release notes", brief: "Draft the notes and publish them.", harness: "pi", language: "en" });
  await runner.whenStarted(card.taskId);
  core.log.append({ stream: `task:${card.taskId}`, origin: "task", kind: "checkpoint", body: { taskId: card.taskId, text: "Drafted the notes in NOTES.md" } });
  core.log.append({
    stream: `task:${card.taskId}`,
    origin: "task",
    kind: "report",
    body: { taskId: card.taskId, state: "needs_input", summary: "The notes are drafted. Save them to NOTES.md?", questions: [{ id: "q", text: "Save the notes to NOTES.md?", blocking: true, default: "Save the notes to NOTES.md", reversible: true, askRead: quietRead(core.log, "Save the notes to NOTES.md?") }], evidence: [] },
  });
  core.tasks.setState(card.taskId, "needs_you", "warm");
  // Its process goes away (a restart, the idle park): parked, with its session id to resume.
  await port.sessions[0]!.close();
  await until(() => core.tasks.get(card.taskId)?.residency === "parked", "parked");
  return card.taskId;
}

test("#363: a Go the agent can't take is never silent, never Working, never lost; a restart delivers it once pi is back", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const port = new Port();
  let b = boot(t.dir, port);
  stops.push(() => b.stop());
  const id = await parkedWithAsk(b.core, b.runner, port);
  expect(b.core.tasks.get(id)?.pendingDecisionId).toBeTruthy();

  // pi is gone from that computer; the default's countdown says Go.
  port.missing = true;
  await until(() => b.core.tasks.get(id)?.attention === "failed", "failed", 4000);
  const card = b.core.tasks.get(id)!;
  // (1) The state is true: out of Working, with a structured cause (not_installed, carried on from a run).
  expect(card).toMatchObject({ attention: "failed", residency: "parked", cant: { why: "not_installed", resume: true, harness: "pi" } });
  expect(card.acting).toBeUndefined();
  // Tasks reads it as it is: not 在做 / Working.
  expect(b.core.tasks.onHand().tasks.find((c) => c.taskId === id)?.truth?.state).toBe("failed");
  // No retry or repair of a start for a task that ran: only fixes that resume it where it is.
  expect(card.cant!.elsewhere).toBeUndefined();
  expect(card.cant!.cloneHere).toBeUndefined();
  expect(card.reason).toBe("Couldn't carry on: pi isn't installed on " + card.cant!.computer);
  expect(b.core.log.read({ kinds: ["decision_resolved"] }).map((e) => (e.body as Bodies["decision_resolved"]).by)).toEqual(["default"]);

  // (2) The conversation's card under the work says it, never Working; the ladder hands it to the
  // partner once (no retry of a start: it had run), marked as a cause that holds there.
  await until(() => b.core.log.read({ kinds: ["mend"] }).length, "mend");
  const mends = b.core.log.read({ kinds: ["mend"] }).map((e) => e.body as MendBody);
  expect(mends).toEqual([expect.objectContaining({ taskId: id, rung: "rethink", why: "not_installed", same: true })]);
  const sc = b.core.log.read({ kinds: ["subject_card"] }).map((e) => (e.body as Bodies["subject_card"]).card).filter((c) => c.taskId === id).at(-1)!;
  expect(sc.state).toBe("failed");
  expect(sc.line).toContain("Couldn't carry on");
  expect(sc.line).not.toContain("Save the notes?");
  // No partner in this core: nobody speaks for the hand-over, so the digest is the word (the fallback).
  await until(() => b.core.log.read({ kinds: ["living_msg"] }).at(-1), "digest");
  expect((b.core.log.read({ kinds: ["living_msg"] }).at(-1)!.body as Bodies["living_msg"]).items.some((i) => i.taskId === id && i.kind === "failed")).toBe(true);

  // (3) The steps: the Go, then why it didn't get through inline; no "started a new one" for a start that failed.
  const ev = steps(b.core, id);
  const goIn = ev.find((e) => e.body.role === "user" && e.body.text === GO)!;
  expect(goIn).toBeTruthy();
  expect((goIn.body.raw as { answer?: boolean }).answer).toBe(true);
  expect(ev.some((e) => (e.body.raw as { fresh?: string } | undefined)?.fresh)).toBe(false);
  const fail = ev.find((e) => /^delivery failed/.test(e.body.text ?? ""))!;
  expect((fail.body.raw as { undelivered?: number }).undelivered).toBe(goIn.seq);
  const note = blocksOf("pi", b.core.log.read({ stream: `task:${id}`, limit: 10_000 }), false).find((x) => x.k === "note" && x.say === "error_delivery");
  expect(note).toMatchObject({ say: "error_delivery", cant: { why: "not_installed", resume: true } });
  expect(undelivered(ev, goIn.seq)).toBe(true);

  // (4) A restart while pi is still gone: the Go is tried again, not logged twice, and the card
  // that already says why changes nothing (no second hand-over to the partner).
  await b.stop();
  b = boot(t.dir, port);
  // D1155: every try is on record; the steps say the one cause once.
  await until(() => steps(b.core, id).filter((e) => (e.body.raw as { undelivered?: number } | undefined)?.undelivered === goIn.seq).length === 2, "re-sent and failed");
  expect(steps(b.core, id).filter((e) => /^delivery failed/.test(e.body.text ?? ""))).toHaveLength(1);
  await Bun.sleep(30);
  expect(steps(b.core, id).filter((e) => e.body.text === GO)).toHaveLength(1);
  expect(b.core.log.read({ kinds: ["mend"] })).toHaveLength(1);
  expect(b.core.tasks.get(id)).toMatchObject({ attention: "failed", cant: { why: "not_installed", resume: true } });

  // (5) pi is back; 再试一次 (reopen) resumes its own session and the held Go goes first.
  port.missing = false;
  await b.runner.reopen(id);
  const s = port.sessions.at(-1)!;
  expect(port.specs.at(-1)!.resumeSessionId).toBe("pi-session-1");
  expect(s.sent[0]!.startsWith(GO)).toBe(true);
  expect(b.core.tasks.get(id)).toMatchObject({ attention: "working", residency: "hot" });
  expect(b.core.tasks.get(id)!.cant).toBeUndefined();
  const after = steps(b.core, id);
  expect(undelivered(after, goIn.seq)).toBe(false);

  // (6) It works on it; a later restart never sends it again (D1155: until it shows anything, it may not have had it).
  s.say("Saving the notes.");
  await until(() => steps(b.core, id).some((e) => e.body.role === "assistant"), "shown");
  await b.stop();
  b = boot(t.dir, port);
  await Bun.sleep(80);
  expect(port.sessions.slice(1).flatMap((x) => x.sent).filter((x) => x.includes(GO))).toHaveLength(1);
});

test("#363: a restart delivers a Go that didn't get through before the fix (the reporter's Log: a bare 'delivery failed' line)", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const port = new Port();
  let b = boot(t.dir, port);
  stops.push(() => b.stop());
  const id = await parkedWithAsk(b.core, b.runner, port);
  const dec = (b.core.log.read({ kinds: ["decision"] }).at(-1)!.body as Bodies["decision"]).decisionId;
  await b.stop();
  // What 0.1.137 left: resolved by the default, the Go logged as input, then the bare failure line.
  const { openLog } = await import("../src/log.ts");
  const log = openLog({ path: `${t.dir}/ducter.db`, persona: "default" });
  log.append({ stream: "channel", origin: "system", kind: "decision_resolved", body: { decisionId: dec, option: "go", by: "default" } });
  log.append({ stream: `task:${id}`, origin: "task", kind: "task_event", body: { taskId: id, role: "user", from: "ducter", text: GO, raw: { delivered: "turn" } } });
  log.append({ stream: `task:${id}`, origin: "task", kind: "task_event", body: { taskId: id, role: "system", from: "runner", text: "could not resume the session (Error: harness pi is not installed); started a new one from the brief and saved progress", raw: { fresh: "resume_rejected" } } });
  log.append({ stream: `task:${id}`, origin: "task", kind: "task_event", body: { taskId: id, role: "system", from: "runner", text: "delivery failed: could not start the session: Error: harness pi is not installed" } });
  log.close();

  b = boot(t.dir, port);
  await until(() => port.sessions.length === 2 && port.sessions[1]!.sent.length, "delivered after the restart");
  expect(port.sessions[1]!.sent[0]).toContain(GO);
  expect(b.core.tasks.get(id)).toMatchObject({ attention: "working" });
  expect(steps(b.core, id).filter((e) => e.body.text === GO)).toHaveLength(1);
});

test("#363: undelivered reads the runner's own marks: a failure names the input, a later carry clears it", () => {
  const ev = (seq: number, body: Partial<Bodies["task_event"]>) => ({ seq, ts: "", persona: "default", stream: "task:t", origin: "task", kind: "task_event", body: { taskId: "t", role: "system", ...body } }) as LogEvent;
  const input = ev(10, { role: "user", from: "ducter", text: GO });
  expect(undelivered([input], 10)).toBe(false);
  expect(undelivered([input, ev(11, { from: "runner", text: "delivery failed: x", raw: { undelivered: 10 } })], 10)).toBe(true);
  expect(undelivered([input, ev(11, { from: "runner", text: "delivery failed: x", raw: { undelivered: 10 } }), ev(14, { from: "runner", raw: { carried: [10] } })], 10)).toBe(false);
  // Before #363: a bare line right after it counts; one after a later input is that input's.
  expect(undelivered([input, ev(11, { from: "runner", text: "delivery failed: could not start the session: x" })], 10)).toBe(true);
  expect(undelivered([input, ev(11, { role: "user", from: "user", text: "hi" }), ev(12, { from: "runner", text: "delivery failed: x" })], 10)).toBe(false);
});

test("#363: a failure the partner speaks for (handed to it) is said once: the digest leaves it out; with no partner, the digest says it", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const { FakeClock } = await import("../src/clock.ts");
  const { openLog } = await import("../src/log.ts");
  const { createRegistry } = await import("../src/registry.ts");
  const { createDecisions } = await import("../src/decisions.ts");
  const { createLiving } = await import("../src/living.ts");
  const { openTask } = await import("./helpers.ts");
  const clock = new FakeClock();
  const log = openLog({ path: `${t.dir}/ducter.db`, persona: "default", clock });
  const tasks = createRegistry(log, clock);
  const decisions = createDecisions({ log, tasks, clock });
  let hears = true;
  const living = createLiving({ log, tasks, decisions, clock, partnerHears: () => hears });
  stops.push(() => (living.stop(), decisions.stop(), log.close()));
  const failedIn = () => ((log.read({ kinds: ["living_msg"] }).at(-1)?.body as Bodies["living_msg"] | undefined)?.items ?? []).filter((i) => i.kind === "failed").map((i) => i.taskId);
  const cant = { why: "not_installed" as const, computer: "windows-book", what: "pi", resume: true };
  openTask(log, "t1", "Write the release notes");
  tasks.setState("t1", "failed", "parked", "Couldn't carry on: pi isn't installed on windows-book", cant);
  log.append({ stream: "task:t1", origin: "system", kind: "mend", body: { taskId: "t1", cls: "start", rung: "rethink", attempt: 1, tried: [], why: "not_installed", state: "ok", same: true } });
  await Bun.sleep(5);
  expect(failedIn()).toEqual([]);
  // One the ladder didn't hand over (no rethink): the digest is its word.
  openTask(log, "t2", "Tidy the docs");
  tasks.setState("t2", "failed", "parked", "Couldn't start: pi isn't installed on windows-book", { ...cant, resume: false });
  await Bun.sleep(5);
  expect(failedIn()).toEqual(["t2"]);
  // No partner to hear it: the digest says the handed one too.
  hears = false;
  tasks.setState("t2", "failed", "parked", "again", { ...cant, resume: false });
  await Bun.sleep(5);
  expect(failedIn().sort()).toEqual(["t1", "t2"]);
});
