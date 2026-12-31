// Regression tests for duplicate partner opening lines / orphan acks across a turn:
// 1. Schema-rejected or early-refused task_open leaving opensSeen > opensHandled and trailing events re-acking
// 2. claimAck returning cached unboundAck without consuming duplicate pending text
// 3. appendAck emitting duplicate ack text already recorded in saidLines
// 4. flushPending / appendAiMsg letting repeated paragraphs (>= 200 chars) bypass length & saidLines guards
import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies, TaskCard } from "../../protocol/src/index.ts";
import { createPartner } from "../src/index.ts";
import { FakeClock, fakeCore, fakeRunner, type Script } from "./fakes.ts";

const T = "mcp__ducter__task_open";

function setup(script: Script) {
  const clock = new FakeClock();
  const fc = fakeCore(clock, mkdtempSync(join(tmpdir(), "ducter-ack-dedup-")));
  const fr = fakeRunner(script);
  fr.bindCards(fc.cards);
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, onError: () => {} });
  const user = (text: string) => partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } }));
  return { fc, fr, partner, user };
}

const utterances = (fc: ReturnType<typeof fakeCore>) =>
  fc.events
    .filter((e) => e.stream === "channel" && e.origin === "partner" && (e.kind === "ack" || e.kind === "ai_msg"))
    .map((e) => ({ kind: e.kind, text: (e.body as Bodies["ai_msg"]).text, jobId: e.kind === "ack" ? (e.body as Bodies["ack"]).jobId : undefined }));

// >100 chars so two copies exceed flushPending's 200-char post-ack drop threshold (exact shape of the 4x live bug).
const LONG_OPENING =
  "I'll dig into the root cause of this regression across the partner loop and event stream, verify the fix with targeted tests, and report back once it is ready.";

test("full 4x reproduction: schema-rejected task_open + doubled retry text + trailing stream event yields one ack and zero duplicates", async () => {
  const { fc, partner, user } = setup(async (_i, s) => {
    // 1. Opening line before first task_open
    s.say(LONG_OPENING);
    // 2. First task_open fails MCP schema validation (missing title) before handler runs
    s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
    s.emit({
      role: "tool",
      tool: { name: T, output: "MCP error -32602: Invalid arguments for tool task_open: title is required", ok: false },
      raw: { kind: "tool_call_ended", callId: "c1", result: "error" },
    });
    // 3. Model repeats the same opening line twice in one message (>= 200 chars)
    s.say(`${LONG_OPENING}\n\n${LONG_OPENING}`);
    // 4. Second task_open starts, claims cached unboundAck, handler succeeds, then trailing event arrives
    s.say(LONG_OPENING);
    s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c2" } });
    await fc.callTool("task_open", { title: "Investigate partner loop", place: { kind: "none" }, brief: "Check the regression and fix it." });
    s.emit({ role: "tool", tool: { name: T, input: { title: "Investigate partner loop" } }, raw: { kind: "tool_call_title", callId: "c2" } });
    s.emit({ role: "tool", tool: { name: T, output: "{}", ok: true }, raw: { kind: "tool_call_ended", callId: "c2" } });
    s.end();
  });

  user("Please investigate this bug and fix it.");
  await partner.idle();

  const outs = utterances(fc);
  expect(outs).toHaveLength(1);
  expect(outs[0]!.kind).toBe("ack");
  expect(outs[0]!.text).toBe(LONG_OPENING);

  const running = fc.events.filter((e) => e.kind === "job_status" && (e.body as Bodies["job_status"]).state === "running");
  expect(running).toHaveLength(1);
  expect((running[0]!.body as Bodies["job_status"]).jobId).toBe(outs[0]!.jobId);
});

test("opensSeen dedupes repeated tool_call_started for same callId and reconciles early-refused handler returns", async () => {
  const { fc, partner, user } = setup(async (_i, s) => {
    s.say("I will check that right away.");
    // Duplicate tool_call_started for the same callId should count once.
    s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
    s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
    // Early validation refusal inside handler (empty brief -> returns { ok: false } before normal open path).
    const bad = await fc.callTool("task_open", { title: "Check logs", place: { kind: "none" }, brief: "" });
    expect(bad).toMatchObject({ ok: false });
    s.emit({ role: "tool", tool: { name: T, output: JSON.stringify(bad), ok: true }, raw: { kind: "tool_call_ended", callId: "c1" } });

    // Retry with valid brief; a new pending line is written before c2.
    s.say("I will check that right away.");
    s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c2" } });
    const good = await fc.callTool("task_open", { title: "Check logs", place: { kind: "none" }, brief: "Check the logs carefully." });
    expect(good).toMatchObject({ ok: true });
    // Trailing stream events after c2 handler finished must not emit an orphan ack.
    s.emit({ role: "tool", tool: { name: T, input: { title: "Check logs" } }, raw: { kind: "tool_call_title", callId: "c2" } });
    s.emit({ role: "tool", tool: { name: T, output: JSON.stringify(good), ok: true }, raw: { kind: "tool_call_ended", callId: "c2" } });
    s.end();
  });

  user("Check the logs for me.");
  await partner.idle();

  const outs = utterances(fc);
  expect(outs).toHaveLength(1);
  expect(outs[0]!.kind).toBe("ack");
  expect(outs[0]!.text).toBe("I will check that right away.");
});

test("claimAck returning cached unboundAck consumes duplicate pending text without dropping a genuine question", async () => {
  // Case A: duplicate pending text is consumed when unboundAck is reused.
  {
    const { fc, partner, user } = setup(async (_i, s) => {
      s.say(LONG_OPENING);
      s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
      await Bun.sleep(5);
      s.emit({ role: "tool", tool: { name: T, output: "schema error", ok: false }, raw: { kind: "tool_call_ended", callId: "c1" } });
      await Bun.sleep(5);
      // Model repeats the exact same opening line before c2 reuses unboundAck.
      s.say(LONG_OPENING);
      s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c2" } });
      await Bun.sleep(5);
      await fc.callTool("task_open", { title: "Retry task", place: { kind: "none" }, brief: "Do the work." });
      s.emit({ role: "tool", tool: { name: T, input: { title: "Retry task" } }, raw: { kind: "tool_call_title", callId: "c2" } });
      await Bun.sleep(5);
      s.end();
    });
    user("Fix it please.");
    await partner.idle();
    expect(utterances(fc)).toHaveLength(1);
    expect(utterances(fc)[0]!.kind).toBe("ack");
  }

  // Case B: a genuinely new question written before c2 is preserved and delivered.
  {
    const { fc, partner, user } = setup(async (i, s) => {
      if (i.includes("so it wasn't shown")) return void (await fc.callTool("say", { text: "Which branch should I target once it reproduces?" })), s.end(); // D1250: asked once what of it was owed
      s.say("I'll start investigating the crash.");
      s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
      s.emit({ role: "tool", tool: { name: T, output: "schema error", ok: false }, raw: { kind: "tool_call_ended", callId: "c1" } });
      s.say("Which branch should I target once it reproduces?");
      s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c2" } });
      await fc.callTool("task_open", { title: "Investigate crash", place: { kind: "none" }, brief: "Investigate crash." });
      s.end();
    });
    user("Investigate the crash.");
    await partner.idle();
    const outs = utterances(fc);
    expect(outs.map((o) => o.kind)).toEqual(["ack", "ai_msg"]);
    expect(outs[1]!.text).toBe("Which branch should I target once it reproduces?");
  }
});

test("appendAck skips duplicate ack text already in saidLines while still returning a fresh jobId", async () => {
  const { fc, partner, user } = setup(async (_i, s) => {
    const line = "I'll handle both items now.";
    s.say(line);
    s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
    await Bun.sleep(5);
    await fc.callTool("task_open", { title: "Item one", place: { kind: "none" }, brief: "Handle item one." });
    s.emit({ role: "tool", tool: { name: T, output: "{}", ok: true }, raw: { kind: "tool_call_ended", callId: "c1" } });
    await Bun.sleep(5);

    // unboundAck is now null; model repeats the exact same opening line before a second task_open.
    s.say(line);
    s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c2" } });
    await Bun.sleep(5);
    await fc.callTool("task_open", { title: "Item two", place: { kind: "none" }, brief: "Handle item two." });
    s.emit({ role: "tool", tool: { name: T, output: "{}", ok: true }, raw: { kind: "tool_call_ended", callId: "c2" } });
    await Bun.sleep(5);
    s.end();
  });

  user("Handle item one and item two.");
  await partner.idle();

  const outs = utterances(fc);
  expect(outs).toHaveLength(1);
  expect(outs[0]!.kind).toBe("ack");
  const running = fc.events.filter((e) => e.kind === "job_status" && (e.body as Bodies["job_status"]).state === "running");
  expect(running).toHaveLength(2);
  expect(new Set(running.map((e) => (e.body as Bodies["job_status"]).jobId)).size).toBe(2);
});

test("appendAck via task_send to a finished task also respects saidLines dedup", async () => {
  const { fc, partner, user } = setup(async (_i, s) => {
    const line = "I'll pick that finished task back up.";
    s.say(line);
    s.emit({ role: "tool", tool: { name: "mcp__ducter__log_search" }, raw: { kind: "tool_call_started", callId: "l1" } });
    s.say(line);
    s.emit({ role: "tool", tool: { name: "mcp__ducter__task_send", input: { taskId: "t_done" } }, raw: { kind: "tool_call_started", callId: "s1" } });
    await fc.callTool("task_send", { taskId: "t_done", text: "Continue with step 2." });
    s.end();
  });

  const now = new Date().toISOString();
  const doneCard: TaskCard = {
    taskId: "t_done",
    persona: "p1",
    title: "Previous work",
    project: "",
    place: { kind: "none" },
    harness: "claude-code",
    attention: "done",
    residency: "parked",
    openedAt: now,
    updatedAt: now,
  };
  fc.cards.set("t_done", doneCard);

  user("Continue the previous work.");
  await partner.idle();

  const outs = utterances(fc);
  expect(outs).toHaveLength(1);
  expect(outs[0]!.text).toBe("I'll pick that finished task back up.");
});

test("flushPending and appendAiMsg fold adjacent duplicate paragraphs/lines and dedupe per paragraph while preserving code fences and dividers", async () => {
  // 1. Plain answer with doubled paragraph folds to one copy.
  {
    const { fc, partner, user } = setup(async (_i, s) => {
      s.say(`${LONG_OPENING}\n\n${LONG_OPENING}`);
      s.end();
    });
    user("Tell me the status.");
    await partner.idle();
    expect(utterances(fc).map((u) => u.text)).toEqual([LONG_OPENING]);
  }

  // 2. Single-newline duplicate lines after ack are folded and dropped by saidLines.
  {
    const { fc, partner, user } = setup(async (_i, s) => {
      s.say(LONG_OPENING);
      s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
      await fc.callTool("task_open", { title: "Status check", place: { kind: "none" }, brief: "Check status." });
      s.say(`${LONG_OPENING}\n${LONG_OPENING}`);
      s.end();
    });
    user("Check status.");
    await partner.idle();
    expect(utterances(fc)).toHaveLength(1);
    expect(utterances(fc)[0]!.kind).toBe("ack");
  }

  // 3. Partial overlap: repeated opening paragraph is stripped, new follow-up question is kept.
  {
    const { fc, partner, user } = setup(async (i, s) => {
      if (i.includes("so it wasn't shown")) return i.includes(`: "Should I also include the soak suite?".`) && void (await fc.callTool("say", { text: "Should I also include the soak suite?" })), s.end(); // D1250
      s.say(LONG_OPENING);
      s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
      await fc.callTool("task_open", { title: "Status check", place: { kind: "none" }, brief: "Check status." });
      s.say(`${LONG_OPENING}\n\nShould I also include the soak suite?`);
      s.end();
    });
    user("Check status.");
    await partner.idle();
    expect(utterances(fc).map((u) => ({ kind: u.kind, text: u.text }))).toEqual([
      { kind: "ack", text: LONG_OPENING },
      { kind: "ai_msg", text: "Should I also include the soak suite?" },
    ]);
  }

  // 4. Adversarial input: fenced code blocks with repeated lines and multiple --- dividers stay intact.
  {
    const tricky = [
      "Here is the snippet:",
      "```ts\nconst x = 1;\nconst x = 1;\n```",
      "---",
      "Middle section.",
      "---",
      "Done.",
    ].join("\n\n");
    const { fc, partner, user } = setup(async (_i, s) => {
      s.say(tricky);
      s.end();
    });
    user("Show me the snippet.");
    await partner.idle();
    expect(utterances(fc).map((u) => u.text)).toEqual([tricky]);
  }
});
