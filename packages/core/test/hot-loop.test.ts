// D952: work per On hand and per Log event must not grow with the Log. hel (0.1.195–
// 0.1.204, 156k events, a few channel-bound inbox Autos) kept its event loop at a full core: each
// inbox Auto's sheet, part of every On hand, read the channel's last 8000 decisions and waits once
// per task it was handed and the last 5000 Bridge mails once more; every window rebuilt On hand on
// its own; and every Log event read the person's last 200 messages again for their languages.
// These tests count what is read from the Log, never time, so they hold on any machine.
import { afterEach, describe, expect, test } from "bun:test";
import type { LogEvent, ServerFrame, TaskCard } from "@ducter/protocol";
import type { Runner } from "@ducter/protocol/src/internal.ts";
import { startCore } from "../src/core.ts";
import { FakeClock } from "../src/clock.ts";
import { openLog } from "../src/log.ts";
import { strict } from "../src/kept.ts";
import { createRoundIndex } from "../src/round-index.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

function boot() {
  const t = tempDir();
  const clock = new FakeClock(Date.parse("2026-12-09T10:00:00Z"));
  const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, clock, keeps: { endAsk: async () => ({}) }, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "server" } });
  stops.push(t.cleanup, () => core.stop());
  core.setPartner({ onTrigger: () => {} });
  core.setRunner({
    harness: { start: async () => ({}) as never, available: async () => [] },
    async openTask(): Promise<TaskCard> {
      throw new Error("not here");
    },
    send: async () => ({ delivered: "prompted" as const }),
    interrupt: async () => {},
    drop: async () => {},
  } as unknown as Runner);
  return core;
}

/** Counts the rows every log.read returns (and the calls), from now on. */
function countReads(core: ReturnType<typeof boot>) {
  const real = core.log.read.bind(core.log);
  const n = { rows: 0, calls: [] as Parameters<typeof real>[0][] };
  core.log.read = (o) => {
    const r = real(o);
    n.rows += r.length;
    n.calls.push(o);
    return r;
  };
  stops.push(() => void (core.log.read = real));
  return n;
}

/** An inbox Auto with `arrivals` pieces of work, each taken by a finished task, beside `filler` channel decisions and waits. */
function inboxAuto(core: ReturnType<typeof boot>, arrivals: number, filler: number) {
  for (let i = 0; i < filler; i++) {
    if (i % 2) core.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: `fd${i}`, taskId: `old${i % 50}`, question: "Merge it?", goLabel: "Merge", defaultOption: "hold", reversible: false } });
    else core.log.append({ stream: "channel", origin: "system", kind: "waiter", body: { waiterId: `fw${i}`, taskId: `old${i % 50}`, reason: "CI", state: "fired", kind: "timer", at: "2026-12-09T09:00:00Z" } });
  }
  const made = core.helpers.make({ name: "Issue Triage", about: "New issues my agents hand over", brief: "Triage the issue handed over." });
  if (!made.ok) throw new Error(made.error);
  core.keeps.sync();
  for (let i = 0; i < arrivals; i++) {
    const messageId = `bm-${i}`;
    const taskId = `h${i}`;
    core.log.append({ stream: "channel", origin: "peer", kind: "bridge_msg", body: { direction: "in", messageId, from: "Codex", agent: "Codex", helper: made.helper.id, text: `Ducter 的任务「分诊 ${i}」：\n请接手 https://github.com/acme/web/issues/${i}` } });
    core.log.append({ stream: `task:${taskId}`, origin: "partner", kind: "task_open", body: { taskId, title: `分诊 #${i}`, project: "", place: { kind: "none" }, harness: "codex", brief: "x" } });
    core.log.append({ stream: "channel", origin: "partner", kind: "bridge_msg", body: { direction: "out", messageId: "", state: "sent", helper: made.helper.id, inReplyTo: messageId, taskId, text: "Taken", to: "Codex" } } as never);
    core.log.append({ stream: `task:${taskId}`, origin: "partner", kind: "report", body: { taskId, state: "done", summary: `Triaged #${i}.`, questions: [], evidence: [] } });
    core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_state", body: { taskId, attention: "done", residency: "parked" } } as never);
  }
  return core.keeps.all().find((k) => k.from.kind === "helper" && k.from.helperId === made.helper.id)!;
}

describe("D952: what On hand reads does not grow with the Log", () => {
  test("an inbox Auto's sheet reads the channel once; again, nothing it already read", () => {
    strict.check = 0; // what is counted is what a home reads, not the comparing
    const core = boot();
    const k = inboxAuto(core, 30, 2000);
    const page = core.keeps.page(k.keepId)!;
    expect(page.rounds.filter((r) => r.woke === "arrival")).toHaveLength(30);
    core.keeps.sheets(core.persona.id); // warm
    const n = countReads(core);
    const sheets = core.keeps.sheets(core.persona.id);
    expect(sheets.find((s) => s.id === k.keepId)).toBeTruthy();
    // Before: 30 tasks × 2000 channel rows, and the mail again, on every call.
    expect(n.calls.filter((c) => c.stream === "channel")).toEqual([]);
    expect(n.rows).toBeLessThan(200);
    // One more piece of work: only what is new is read, and only that task's rounds again.
    core.log.append({ stream: "channel", origin: "system", kind: "waiter", body: { waiterId: "w-new", taskId: "h3", reason: "The reporter answered", state: "fired", kind: "timer", at: "2026-12-09T10:00:00Z" } });
    n.rows = 0;
    n.calls = [];
    const newest = core.log.head();
    core.keeps.sheets(core.persona.id);
    expect(n.calls.filter((c) => c.stream === "channel" && (c.fromSeq ?? 0) < newest)).toEqual([]);
    expect(n.calls.filter((c) => c.stream?.startsWith("task:")).map((c) => c.stream)).toEqual(expect.arrayContaining(["task:h3"]));
    expect(n.calls.filter((c) => c.stream?.startsWith("task:") && c.stream !== "task:h3")).toEqual([]);
    expect(n.rows).toBeLessThan(200);
    // What was read anew is on its page: h3's new wake is a round of its own.
    expect(core.keeps.page(k.keepId)!.rounds.find((r) => r.taskId === "h3" && r.wokeWhat === "The reporter answered")).toBeTruthy();
  });

  test("an event that isn't the person's words never reads their messages again for their languages", () => {
    const core = boot();
    core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "看一下这个 PR 的 CI 为什么又挂了" } });
    expect(core.settings.get().languages.tags).toContain("zh");
    const n = countReads(core);
    for (let i = 0; i < 40; i++) core.log.append({ stream: "task:t1", origin: "partner", kind: "task_event", body: { taskId: "t1", role: "assistant", text: `step ${i}` } });
    core.settings.get();
    expect(n.calls.filter((c) => c.kinds?.includes("user_msg") && (c.limit ?? 0) > 1)).toEqual([]);
    // The person speaks again: read once more, and it is heard.
    core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "Please check why the release build failed again today" } });
    expect(core.settings.get().languages.tags).toEqual(expect.arrayContaining(["zh"]));
    expect(n.calls.filter((c) => c.kinds?.includes("user_msg") && (c.limit ?? 0) > 1).length).toBe(1);
  });

  test("every window gets On hand from one build per change", async () => {
    const core = boot();
    let built = 0;
    const real = core.tasks.onHand.bind(core.tasks);
    core.tasks.onHand = () => (built++, real());
    const frames: ServerFrame[][] = [];
    for (let i = 0; i < 3; i++) {
      const got: ServerFrame[] = [];
      frames.push(got);
      const ws = new WebSocket(`ws://127.0.0.1:${core.port}/ws`);
      ws.onmessage = (m) => got.push(JSON.parse(String(m.data)));
      await new Promise<void>((res, rej) => ((ws.onopen = () => res()), (ws.onerror = rej)));
      stops.push(() => ws.close());
      ws.send(JSON.stringify({ t: "hello" }));
    }
    const onHands = () => frames.map((f) => f.filter((x) => x.t === "on_hand").length);
    for (let i = 0; i < 300 && onHands().some((n) => n === 0); i++) await Bun.sleep(10);
    await Bun.sleep(30);
    const before = onHands();
    built = 0;
    core.log.append({ stream: "task:t9", origin: "partner", kind: "task_open", body: { taskId: "t9", title: "Fix the flaky test", project: "", place: { kind: "none" }, harness: "codex", brief: "x" } });
    for (let i = 0; i < 300 && onHands().some((n, j) => n === before[j]); i++) await Bun.sleep(10);
    expect(onHands().every((n, j) => n > before[j]!)).toBe(true);
    expect(built).toBe(1);
  });
});

describe("the round index", () => {
  test("groups the channel's decisions and waits by task, keeps the mail's window, and reads each event once", () => {
    const t = tempDir();
    stops.push(t.cleanup);
    const log = openLog({ path: `${t.dir}/log.db`, persona: "p" });
    stops.push(() => log.close());
    const ap = (stream: string, kind: LogEvent["kind"], body: object) => log.append({ stream, origin: "system", kind, body: body as never });
    ap("channel", "decision", { decisionId: "d1", taskId: "a", question: "?" });
    ap("channel", "waiter", { waiterId: "w1", taskId: "b", state: "fired", reason: "x" });
    for (let i = 0; i < 5; i++) ap("channel", "bridge_msg", { direction: "in", messageId: `m${i}`, text: "x" });
    const ix = createRoundIndex(log, { mailWindow: 3 });
    expect(ix.shared("a").map((e) => e.seq)).toEqual([1]);
    expect(ix.mail().map((e) => (e.body as { messageId: string }).messageId)).toEqual(["m2", "m3", "m4"]);
    const read = ix.readCount();
    ap("task:a", "task_event", { taskId: "a", role: "assistant", text: "y" });
    ap("channel", "waiter", { waiterId: "w2", taskId: "a", state: "armed", reason: "x" });
    ap("channel", "bridge_msg", { direction: "in", messageId: "m5", text: "x" });
    expect(ix.shared("a").map((e) => e.kind)).toEqual(["decision", "waiter"]);
    expect(ix.mail().map((e) => (e.body as { messageId: string }).messageId)).toEqual(["m3", "m4", "m5"]);
    // Only the two new events of these kinds were read after the first use, once.
    expect(ix.readCount() - read).toBe(2);
    ix.mail();
    expect(ix.readCount() - read).toBe(2);
  });
});
