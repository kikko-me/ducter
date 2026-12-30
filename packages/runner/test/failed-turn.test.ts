// D1206: a turn that fails on its own never just stops. An expired sign-in is said as that, with its
// fix, and the same session carries on once it is signed in; any other error is told to the task once,
// and the second time it is a stop the partner hears of.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies } from "@ducter/protocol";
import type { HarnessEvent, HarnessPort, HarnessSession, SessionSpec } from "@ducter/protocol/src/internal.ts";
import { createRunner, registerTaskTools } from "../src/index.ts";
import { startProblem } from "../src/places.ts";
import { createFakeCore, waitFor, type FakeCore } from "./fake-core.ts";

class FakeSession implements HarnessSession {
  sent: string[] = [];
  canSteer = true;
  closed = false;
  private buf: HarnessEvent[] = [];
  private wake?: () => void;
  constructor(readonly id: string) {}
  busy = () => false;
  async send(text: string) {
    this.sent.push(text);
  }
  async interrupt() {}
  async close() {
    this.closed = true;
    this.wake?.();
  }
  emit(e: HarnessEvent) {
    this.buf.push(e);
    this.wake?.();
  }
  async *events(): AsyncIterable<HarnessEvent> {
    for (;;) {
      while (!this.buf.length && !this.closed) await new Promise<void>((r) => (this.wake = r));
      const v = this.buf.shift();
      if (!v) return;
      yield v;
    }
  }
}
class FakePort implements HarnessPort {
  sessions: FakeSession[] = [];
  specs: SessionSpec[] = [];
  async start(spec: SessionSpec) {
    this.specs.push(spec);
    const s = new FakeSession(spec.resumeSessionId ?? `${spec.harness}-${this.sessions.length + 1}`);
    this.sessions.push(s);
    return s;
  }
  available = async () => [];
}

let dir: string;
let core: FakeCore;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ducter-failed-turn-"));
  core = createFakeCore(join(dir, "data"));
  registerTaskTools(core);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const EXPIRED = "Failed to authenticate: this login reached its time limit and cannot be renewed. Run `claude auth login`";
const fails = (failure: string, reason: string): HarnessEvent => ({ role: "system", text: `turn failed (${failure}): ${reason}`, turnEnd: true, raw: { kind: "turn_ended", outcome: "failed", failure, reason } });
const lines = (id: string) => core.log.read({ stream: `task:${id}`, kinds: ["task_event"] }).map((e) => e.body as Bodies["task_event"]);
const stall = (id: string) => lines(id).map((b) => b.raw as { stall?: boolean; facts?: { error?: string } } | undefined).find((r) => r?.stall);

async function opened(name: string) {
  const fake = new FakePort();
  const runner = createRunner(core, { harness: fake, newId: () => name });
  const { taskId: id } = await runner.openTask({ persona: "p1", title: "Morning notes", brief: "b", harness: "claude-code" });
  await runner.whenStarted(id);
  return { fake, runner, id, s: fake.sessions[0]! };
}

test("its agent's sign-in ran out: the task says so with its fix, and carries on in the same session once signed in", async () => {
  const { fake, runner, id, s } = await opened("tskauth01");
  s.emit(fails("auth", EXPIRED));
  await waitFor(() => core.tasks.get(id)!.attention === "failed");
  expect(core.tasks.get(id)!.cant).toMatchObject({ why: "signed_out", resume: true, midway: true, harness: "claude-code", device: "local" });
  expect(s.sent).toHaveLength(1); // nothing is said into a session that can't answer
  expect(s.closed).toBe(true); // what resumes it reads the new sign-in
  await runner.reopen(id); // what 再试一次 does, and what a sign-in coming back does by itself
  await waitFor(() => fake.sessions.length === 2 && fake.sessions[1]!.sent.length === 1);
  expect(fake.specs[1]!.resumeSessionId).toBe("claude-code-1");
  expect(core.tasks.get(id)!.attention).toBe("working");
  await runner.dispose();
});

test("another error: told once in the same session, then a stop with the error among its facts", async () => {
  const { runner, id, s } = await opened("tskerr01");
  s.emit(fails("unknown", "stream disconnected before completion"));
  await waitFor(() => s.sent.length === 2);
  expect(s.sent[1]).toContain("stream disconnected before completion");
  expect(s.sent[1]).toContain("never send, post or push something twice");
  expect(core.tasks.get(id)!.attention).toBe("working");
  s.emit(fails("unknown", "stream disconnected before completion"));
  await waitFor(() => !!stall(id));
  expect(stall(id)!.facts!.error).toContain("stream disconnected");
  expect(s.sent).toHaveLength(2);
  expect(core.tasks.get(id)!.attention).toBe("blocked");
  await runner.dispose();
});

test("a turn the person stopped is theirs: nothing goes on by itself", async () => {
  const { runner, id, s } = await opened("tskerr02");
  await runner.interrupt(id);
  s.emit(fails("unknown", "aborted"));
  await waitFor(() => lines(id).some((b) => (b.raw as { failure?: string } | undefined)?.failure === "unknown"));
  await waitFor(() => core.tasks.get(id)!.attention === "blocked");
  expect(s.sent).toHaveLength(1);
  expect(stall(id)).toBeUndefined();
  await runner.dispose();
});

// D1251: hel, 2026-12-30: done, taken as done, its pull request merged; one more piece of news, and the agent's
// plan had run out: it stood among those that need the person for good, with nothing to say.
const finished = async (name: string) => {
  const o = await opened(name);
  await core.call("report_to_main", { state: "done", summary: "The fix is in.", evidence: [] }, o.id);
  core.tasks.setState(o.id, "done_claimed", "hot");
  o.s.emit({ role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } });
  await waitFor(() => core.tasks.get(o.id)!.residency === "warm");
  core.tasks.setState(o.id, "done", "warm");
  return o;
};
const hears = async (o: Awaited<ReturnType<typeof finished>>, from: "user" | "ducter", cause: "person" | "news" | "handover") => {
  const n = o.s.sent.length;
  await o.runner.send(o.id, "Something came.", undefined, from, undefined, undefined, { cause } as never);
  await waitFor(() => o.s.sent.length === n + 1);
};
const ended = (id: string, n: number) => waitFor(() => lines(id).filter((b) => (b.raw as { kind?: string } | undefined)?.kind === "turn_ended").length === n);
const PLAN_OUT = "You've hit your usage limit";

test("finished work, and news its agent couldn't start on: finished again, and it waits for no limit", async () => {
  for (const failure of ["quota", "auth"]) {
    const o = await finished(`tskfin-${failure}`);
    await hears(o, "ducter", "news");
    o.s.emit(fails(failure, failure === "quota" ? PLAN_OUT : EXPIRED));
    await ended(o.id, 2);
    await waitFor(() => core.tasks.get(o.id)!.attention === "done");
    await Bun.sleep(20);
    expect(core.tasks.get(o.id)!.attention).toBe("done");
    expect(core.tasks.get(o.id)!.cant).toBeUndefined();
    await o.runner.dispose();
  }
});

test("finished work, and a turn of Ducter's that broke off: told once, then finished again, with no stop for anybody", async () => {
  const o = await finished("tskfin-err");
  await hears(o, "ducter", "news");
  o.s.emit(fails("unknown", "stream disconnected"));
  await waitFor(() => o.s.sent.length === 3);
  o.s.emit(fails("unknown", "stream disconnected"));
  await waitFor(() => core.tasks.get(o.id)!.attention === "done");
  expect(stall(o.id)).toBeUndefined();
  await o.runner.dispose();
});

for (const [who, from, cause] of [["the person's own words", "user", "person"], ["another task's work", "ducter", "handover"]] as const)
  test(`finished work that was asked something since (${who}) isn't put away as finished`, async () => {
    const o = await finished(`tskask-${cause}`);
    await hears(o, from, cause);
    o.s.emit(fails("quota", PLAN_OUT));
    await ended(o.id, 2);
    await waitFor(() => core.tasks.get(o.id)!.attention === "blocked" || core.tasks.get(o.id)!.attention === "working");
    await Bun.sleep(20);
    expect(core.tasks.get(o.id)!.attention).not.toBe("done");
    await o.runner.dispose();
  });

const stays = async (o: Awaited<ReturnType<typeof finished>>) => {
  await Bun.sleep(20); // nothing more comes: what would put it away is done at the turn's end
  expect(core.tasks.get(o.id)!.attention).not.toBe("done");
  await o.runner.dispose();
};

test("finished work whose pull request is open isn't put away: twice failed, it is a stop like any other", async () => {
  const o = await finished("tskfin-pr");
  core.tasks.get(o.id)!.prs = [{ pr: "o/r#7", url: "https://github.com/o/r/pull/7", state: "open", at: "" }];
  await hears(o, "ducter", "news");
  o.s.emit(fails("unknown", "stream disconnected"));
  await waitFor(() => o.s.sent.length === 3);
  o.s.emit(fails("unknown", "stream disconnected"));
  await waitFor(() => !!stall(o.id));
  await stays(o);
});

test("finished work, and a turn that ended in a question in words: the partner hears it, as of any task", async () => {
  const o = await finished("tskfin-ask");
  await hears(o, "ducter", "news");
  for (const n of [3, 4]) {
    o.s.emit({ role: "assistant", text: "It needs a port. Shall I take 8080?" });
    o.s.emit({ role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } });
    if (n === 3) await waitFor(() => o.s.sent.length === 3); // reminded once to report
  }
  await waitFor(() => !!stall(o.id));
  await stays(o);
});

test("finished work with a wait of its own set since: that wait is what it rests on", async () => {
  const o = await finished("tskfin-wait");
  core.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: { waiterId: "w_1", reason: "the build is out", state: "armed", taskId: o.id, check: { argv: ["true"], succeedWhen: { exitCode: 0 } } } });
  await hears(o, "ducter", "news");
  o.s.emit(fails("quota", PLAN_OUT));
  await ended(o.id, 2);
  await stays(o);
});

test("finished work, and the person stopped that turn: it stands as they stopped it", async () => {
  const o = await finished("tskfin-stop");
  await hears(o, "ducter", "news");
  await o.runner.interrupt(o.id);
  o.s.emit(fails("quota", PLAN_OUT));
  await ended(o.id, 2);
  await waitFor(() => core.tasks.get(o.id)!.attention === "blocked");
  await stays(o);
});

test("finished work, and another turn of it runs when that one fails: it is at work", async () => {
  const o = await finished("tskfin-busy");
  await hears(o, "ducter", "news");
  o.s.busy = () => true;
  o.s.emit(fails("quota", PLAN_OUT));
  await ended(o.id, 2);
  await stays(o);
});

test("finished work, and the person's words wait for after that turn: they are still to be done", async () => {
  const o = await finished("tskfin-held");
  await hears(o, "ducter", "news");
  o.s.busy = () => true;
  await o.runner.send(o.id, "Also do B after this", "queue", "user", "c1");
  expect(core.tasks.get(o.id)!.held).toHaveLength(1);
  o.s.busy = () => false;
  o.s.emit(fails("quota", PLAN_OUT));
  await ended(o.id, 2);
  await stays(o);
});

test("finished work the person cancelled while that turn ran stays cancelled", async () => {
  const o = await finished("tskfin-drop");
  await hears(o, "ducter", "news");
  o.s.emit(fails("quota", PLAN_OUT));
  await o.runner.drop(o.id);
  await Bun.sleep(20);
  expect(core.tasks.get(o.id)!.attention).toBe("dropped");
  await o.runner.dispose();
});

test("the agents' own words for a sign-in that ran out", () => {
  for (const words of [EXPIRED, "Login expired. Please log in again", "Not logged in"]) expect(startProblem(words).why).toBe("signed_out");
});
