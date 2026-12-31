// research/127 (live): "Run uname -a on Lab box", a lent server with no agent signed in. The
// home refused the task with a line for the partner ("… Tell the user in one line: …"), and the
// conversation's failed status line showed that instruction to the person as it was.
import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPartner, forPerson } from "../src/index.ts";
import { FakeClock, fakeCore, fakeRunner } from "./fakes.ts";

const LINE =
  "Lab box can't take this task: no AI agent is signed in there yet. No task was opened. Tell the user in one line: sign in an AI agent on Lab box (for example run claude or codex in a terminal there) and ask again, or say to do it on another computer.";

test("forPerson leaves out the partner's instruction, and keeps a line without one", () => {
  expect(forPerson(LINE)).toBe("Lab box can't take this task: no AI agent is signed in there yet. No task was opened.");
  expect(forPerson("can't reach hel")).toBe("can't reach hel");
});

test("a refused task_open: the partner hears the whole line; the person's status line has no instruction in it", async () => {
  const clock = new FakeClock();
  const fc = fakeCore(clock, mkdtempSync(join(tmpdir(), "ducter-refused-")));
  let heard: { ok?: boolean; error?: string } | undefined;
  const fr = fakeRunner(async (_input, s) => {
    heard = (await fc.callTool("task_open", { title: "Run uname -a on Lab box", place: { kind: "none", device: "Lab box" }, brief: "uname -a" })) as typeof heard;
    s.end();
  });
  fr.runner.openTask = async () => {
    throw new Error(LINE);
  };
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, onError: () => {} });
  partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "Run uname -a on Lab box" } }));
  await partner.idle();
  expect(heard?.ok).toBe(false);
  expect(heard?.error).toContain("Tell the user in one line");
  const failed = fc.events.filter((e) => e.kind === "job_status" && (e.body as { state?: string }).state === "failed");
  expect(failed).toHaveLength(1);
  expect((failed[0]!.body as { text: string }).text).toBe("Run uname -a on Lab box: Lab box can't take this task: no AI agent is signed in there yet. No task was opened.");
});

test("same-turn retry after refused task_open reuses the ack's jobId and leaves no failed status", async () => {
  const clock = new FakeClock();
  const fc = fakeCore(clock, mkdtempSync(join(tmpdir(), "ducter-refused-retry-")));
  const fr = fakeRunner(async (input, s) => {
    if (input.includes("so it wasn't shown")) return s.say("OK"), s.end(); // D1250: asked once what of it was owed
    s.say("我去查一下。");
    await fc.callTool("task_open", { title: "Check profile", place: { kind: "browser", profile: "default" }, needs: { browse: true }, brief: "check profile" });
    await fc.callTool("task_open", { title: "Check profile", place: { kind: "none" }, brief: "check profile" });
    s.say("Task opened.");
    s.end();
  });
  fr.bindCards(fc.cards);
  const origOpen = fr.runner.openTask;
  let calls = 0;
  fr.runner.openTask = async (input) => {
    calls++;
    if (calls === 1) throw new Error("no AI agent can take this task right now (Antigravity: it can't work on web pages). Tell the user in one line and offer what would make one available.");
    return origOpen(input);
  };
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, settleMs: 0, onError: () => {} });
  partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "帮我测测" } }));
  await partner.idle();
  const ch = fc.events.filter((e) => e.stream === "channel" && e.origin === "partner");
  const acks = ch.filter((e) => e.kind === "ack");
  const failed = ch.filter((e) => e.kind === "job_status" && (e.body as { state?: string }).state === "failed");
  const running = ch.filter((e) => e.kind === "job_status" && (e.body as { state?: string }).state === "running");
  const msgs = ch.filter((e) => e.kind === "ai_msg");
  expect(failed).toHaveLength(0);
  expect(acks).toHaveLength(1);
  expect(running).toHaveLength(1);
  expect(running[0]!.body).toMatchObject({ jobId: (acks[0]!.body as { jobId: string }).jobId, state: "running", taskId: "t1" });
  expect(msgs).toHaveLength(0);
});

test("failed task_open followed by partner's short explanation keeps the explanation and suppresses raw failed status", async () => {
  const clock = new FakeClock();
  const fc = fakeCore(clock, mkdtempSync(join(tmpdir(), "ducter-refused-explain-")));
  const fr = fakeRunner(async (_input, s) => {
    s.say("我去查一下。");
    await fc.callTool("task_open", { title: "Check profile", place: { kind: "browser", profile: "default" }, needs: { browse: true }, brief: "check profile" });
    s.say("暂时没有能打开网页的 AI，先没法开始。");
    s.end();
  });
  fr.runner.openTask = async () => {
    throw new Error("no AI agent can take this task right now (Antigravity: it can't work on web pages). Tell the user in one line and offer what would make one available.");
  };
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, settleMs: 0, onError: () => {} });
  partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "帮我查一下" } }));
  await partner.idle();
  const ch = fc.events.filter((e) => e.stream === "channel" && e.origin === "partner");
  const msgs = ch.filter((e) => e.kind === "ai_msg");
  const failed = ch.filter((e) => e.kind === "job_status" && (e.body as { state?: string }).state === "failed");
  expect(msgs).toHaveLength(1);
  expect((msgs[0]!.body as { text: string }).text).toBe("暂时没有能打开网页的 AI，先没法开始。");
  expect(failed).toHaveLength(0);
});

test("batched turn with two tasks keeps each jobId separate and still flushes failed status for the unrecovered one", async () => {
  const clock = new FakeClock();
  const fc = fakeCore(clock, mkdtempSync(join(tmpdir(), "ducter-refused-batch-")));
  const fr = fakeRunner(async (input, s) => {
    if (input.includes("so it wasn't shown")) return s.say("OK"), s.end(); // D1250: asked once what of it was owed
    s.say("On it: soak a");
    await fc.callTool("task_open", { title: "soak a", brief: "a" });
    s.say("On it: soak b");
    await Bun.sleep(5);
    await fc.callTool("task_open", { title: "soak b", brief: "b" });
    s.say("Task opened.");
    s.end();
  });
  fr.bindCards(fc.cards);
  const origOpen = fr.runner.openTask;
  fr.runner.openTask = async (input) => {
    if (input.title === "soak a") throw new Error("no AI agent can take this task right now (no AI agent is signed in yet).");
    return origOpen(input);
  };
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, settleMs: 0, onError: () => {} });
  partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "do soak a and soak b" } }));
  await partner.idle();
  const ch = fc.events.filter((e) => e.stream === "channel" && e.origin === "partner");
  const acks = ch.filter((e) => e.kind === "ack");
  const running = ch.filter((e) => e.kind === "job_status" && (e.body as { state?: string }).state === "running");
  const failed = ch.filter((e) => e.kind === "job_status" && (e.body as { state?: string }).state === "failed");
  expect(acks).toHaveLength(2);
  const ackA = acks[0]!.body as { jobId: string };
  const ackB = acks[1]!.body as { jobId: string };
  expect(ackA.jobId).not.toBe(ackB.jobId);
  expect(running).toHaveLength(1);
  expect(running[0]!.body).toMatchObject({ jobId: ackB.jobId, state: "running", taskId: "t1" });
  expect(failed).toHaveLength(1);
  expect(failed[0]!.body).toMatchObject({ jobId: ackA.jobId, state: "failed" });
  expect((failed[0]!.body as { text: string }).text).toStartWith("soak a: ");
  expect(ch.filter((e) => e.kind === "ai_msg")).toHaveLength(0);
});

// D777 (issue #365): a refusal that carries its facts is said in the person's language; the
// partner still hears core's whole English line.
test("issue #365: a web-page task refused for the reporter's setup reads in Chinese for a Chinese conversation", async () => {
  const NONE = "no AI agent can take this task right now (Antigravity: it can't keep the user's own setup out of web pages, and Work on web pages too is off for it in Settings › Your devices). pi and DeepSeek Harness can work on web pages: turn Use it for tasks back on for pi or DeepSeek Harness in Settings › Partner. Tell the user in one line and offer what would make one available.";
  const said = { web: true, why: [{ agent: "Antigravity", block: "no_web" }], off: ["pi", "DeepSeek Harness"] };
  for (const [ask, title, want] of [
    ["帮我读一下这个网页，看看新版本改了什么", "读一下这篇发布说明", "现在没有 AI agent 能接「读一下这篇发布说明」：Antigravity 没法在网页上把你自己的设置留在外面，在 设置 › 你的设备 里它的「也在网页上做事」关着。pi 和 DeepSeek Harness 可以做网页上的事，在 设置 › 伙伴 里把「用它做事」打开就行。"],
    ["Read this page and tell me what changed in the new version", "Read the release notes page", "Read the release notes page: No AI agent can take this task right now (Antigravity: it can't keep your own setup out of web pages, and Work on web pages too is off for it in Settings › Your devices). pi and DeepSeek Harness can work on web pages: turn Use it for tasks back on for pi or DeepSeek Harness in Settings › Partner."],
  ] as const) {
    const clock = new FakeClock();
    const fc = fakeCore(clock, mkdtempSync(join(tmpdir(), "ducter-refused-365-")));
    let heard: { ok?: boolean; error?: string } | undefined;
    const fr = fakeRunner(async (_input, s) => {
      heard = (await fc.callTool("task_open", { title, place: { kind: "browser", profile: "default" }, needs: { browse: true }, brief: ask })) as typeof heard;
      s.end();
    });
    fr.runner.openTask = async () => {
      throw Object.assign(new Error(NONE), { said });
    };
    const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, settleMs: 0, onError: () => {} });
    partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: ask } }));
    await partner.idle();
    expect(heard?.error).toBe(`task_open failed: ${NONE}`);
    const failed = fc.events.filter((e) => e.kind === "job_status" && (e.body as { state?: string }).state === "failed");
    expect(failed).toHaveLength(1);
    expect((failed[0]!.body as { text: string }).text.replace(/\u2060/g, "").replace(/\u00a0/g, " ")).toBe(want);
  }
});
