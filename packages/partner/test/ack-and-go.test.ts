// D120 ack and go: the ack ends the user's wait, and the task starts from the streamed head of
// its task_open call (title + place) while the model is still writing the brief.
import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PartnerActivity, Place, TaskCard } from "../../protocol/src/index.ts";
import type { Runner } from "../../protocol/src/internal.ts";
import { createPartner } from "../src/index.ts";
import { FakeClock, fakeCore, fakeRunner, type Script } from "./fakes.ts";

const T = "mcp__ducter__task_open";
const FS = { home: "/Users/w", isDir: (p: string) => p.startsWith("/Users/w/dev/foo"), isRepo: (p: string) => p === "/Users/w/dev/foo" };

function setup(script: Script, opts: Partial<Parameters<typeof createPartner>[2] & object> = {}) {
  const clock = new FakeClock();
  const fc = fakeCore(clock, mkdtempSync(join(tmpdir(), "ducter-ack-go-")));
  const acts: (PartnerActivity | null)[] = [];
  fc.core.activity = { set: (a) => void acts.push(a) };
  const fr = fakeRunner(script);
  fr.bindCards(fc.cards);
  const early: { input: Parameters<NonNullable<Runner["openTaskEarly"]>>[0]; brief?: string; rejected?: string; at: number }[] = [];
  let n = 0;
  fr.runner.openTaskEarly = async (input, brief) => {
    const rec: (typeof early)[number] = { input, at: fc.events.length };
    early.push(rec);
    brief.then(
      (b) => void (rec.brief = b),
      (e: Error) => void (rec.rejected = e.message),
    );
    const card: TaskCard = { taskId: `e${++n}`, persona: input.persona, title: input.title, project: "", place: input.place ?? ({ kind: "none" } as Place), harness: "claude-code", attention: "queued", residency: "provisioning", openedAt: "", updatedAt: "" };
    fc.cards.set(card.taskId, card);
    return card;
  };
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, onError: () => {}, fs: FS, memory: undefined, ...opts });
  const user = (text: string) => partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } }));
  return { fc, fr, partner, user, early, acts };
}

test("the task starts from the call's head, before its brief; the ack ends the waiting line", async () => {
  let result: any;
  let openedBeforeCall = false;
  const { fc, fr, partner, user, early, acts } = setup(async (i, s) => {
    if (i.includes("so it wasn't shown")) return s.say("OK"), s.end(); // D1250: asked once what of it was owed
    s.say("好，我去看看 foo 里那个不稳定的测试，弄清楚了告诉你。");
    s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
    s.emit({ role: "tool", tool: { name: T, input: { title: "foo: 不稳定的测试" } }, raw: { kind: "tool_call_title", callId: "c1" } });
    s.emit({ role: "tool", tool: { name: T, input: { title: "foo: 不稳定的测试", place: { kind: "repo", repoPath: "~/dev/foo" } } }, raw: { kind: "tool_call_head", callId: "c1" } });
    await Bun.sleep(5);
    openedBeforeCall = early.length === 1;
    result = await fc.callTool("task_open", { title: "foo: 不稳定的测试", place: { kind: "repo", repoPath: "~/dev/foo" }, brief: "User's words: 修一下 foo 的不稳定测试" });
    s.emit({ role: "tool", tool: { name: T, output: "{}", ok: true } });
    s.say("任务已经开了。");
    s.end();
  });
  user("修一下 ~/dev/foo 里那个不稳定的测试");
  await partner.idle();
  await Bun.sleep(5);
  expect(openedBeforeCall).toBe(true);
  expect(fr.opened).toHaveLength(0); // never opened a second time
  expect(early[0]!.input.place).toEqual({ kind: "repo", device: "local", repoPath: "/Users/w/dev/foo" });
  expect(early[0]!.brief).toContain("修一下 foo 的不稳定测试");
  expect(early[0]!.brief).toContain("修一下 ~/dev/foo 里那个不稳定的测试"); // the user's words, verbatim
  expect(result).toMatchObject({ ok: true, taskId: "e1" });
  const said = fc.events.filter((e) => e.stream === "channel" && e.origin === "partner").map((e) => e.kind);
  expect(said).toEqual(["ack", "job_status"]); // one sentence; the filler after it is dropped
  const ack = fc.events.find((e) => e.kind === "ack")!;
  const job = fc.events.find((e) => e.kind === "job_status")!;
  expect((job.body as any).jobId).toBe((ack.body as any).jobId);
  expect((job.body as any).taskId).toBe("e1");
  // thinking, then off at the ack: no step is shown after it.
  expect(acts.map((a) => a?.step ?? null)).toEqual(["thinking", null]);
  expect(ack.seq).toBeLessThanOrEqual(early[0]!.at + 1);
});

test("#304: the title opens nothing; the head opens the call once with its kind and place", async () => {
  let atTitle = 0;
  const { fc, fr, partner, user, early } = setup(async (_i, s) => {
    s.say("我去看看。");
    s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
    s.emit({ role: "tool", tool: { name: T, input: { title: "t" } }, raw: { kind: "tool_call_title", callId: "c1" } });
    await Bun.sleep(5);
    atTitle = early.length;
    s.emit({ role: "tool", tool: { name: T, input: { title: "t", place: { kind: "folder", path: "/tmp/notes" }, kind: "writing" } }, raw: { kind: "tool_call_head", callId: "c1" } });
    await Bun.sleep(5);
    await fc.callTool("task_open", { title: "t", place: { kind: "folder", path: "/tmp/notes" }, kind: "writing", brief: "b" });
    s.end();
  });
  user("看看 ~/dev/foo 和别的");
  await partner.idle();
  await Bun.sleep(5);
  expect(atTitle).toBe(0); // the title cannot know kind or place: it starts nothing
  expect(early).toHaveLength(1);
  expect(early[0]!.input.place).toEqual({ kind: "folder", device: "local", path: "/tmp/notes" });
  expect(early[0]!.input.workKind).toBe("writing");
  expect(early[0]!.rejected).toBeUndefined();
  expect(early[0]!.brief).toContain("b");
  expect(fr.opened).toHaveLength(0);
  expect(fc.events.filter((e) => e.kind === "ack")).toHaveLength(1);
});

test("a call that names another place drops the early task and opens the right one", async () => {
  const { fc, fr, partner, user, early } = setup(async (_i, s) => {
    s.say("I'll look into it.");
    s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
    s.emit({ role: "tool", tool: { name: T, input: { title: "t", place: { kind: "none" } } }, raw: { kind: "tool_call_head", callId: "c1" } });
    await Bun.sleep(5);
    await fc.callTool("task_open", { title: "t", place: { kind: "repo", repoPath: "~/dev/foo" }, brief: "b" });
    s.end();
  });
  user("look into it");
  await partner.idle();
  await Bun.sleep(5);
  expect(early).toHaveLength(1);
  expect(early[0]!.rejected).toBeDefined();
  expect(fr.opened).toHaveLength(1);
  expect(fr.opened[0]!.place).toEqual({ kind: "repo", device: "local", repoPath: "/Users/w/dev/foo" });
  const jobs = fc.events.filter((e) => e.kind === "job_status").map((e) => e.body as any);
  const ack = fc.events.find((e) => e.kind === "ack")!.body as any;
  expect(fc.events.filter((e) => e.kind === "ack")).toHaveLength(1);
  expect(jobs.at(-1)).toMatchObject({ jobId: ack.jobId, taskId: "t1", state: "running" });
});

test("a turn that never makes the call drops the early task; no head place waits for the call", async () => {
  const { fc, fr, partner, user, early } = setup(async (_i, s, n) => {
    s.say("On it.");
    s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: `c${n}` } });
    if (n === 0) s.emit({ role: "tool", tool: { name: T, input: { title: "t", place: { kind: "none" } } }, raw: { kind: "tool_call_head", callId: "c0" } });
    else {
      // brief before place: the head has no place, so nothing opens early
      s.emit({ role: "tool", tool: { name: T, input: { title: "t2" } }, raw: { kind: "tool_call_head", callId: "c1" } });
      await Bun.sleep(5);
      await fc.callTool("task_open", { title: "t2", brief: "b", place: { kind: "none" } });
    }
    s.end();
  });
  user("do it");
  await partner.idle();
  await Bun.sleep(5);
  expect(early).toHaveLength(1);
  expect(early[0]!.rejected).toBe("task_open never arrived");
  user("do the other thing");
  await partner.idle();
  expect(early).toHaveLength(1);
  expect(fr.opened.map((o) => o.title)).toEqual(["t2"]);
  expect(fc.events.filter((e) => e.kind === "ack")).toHaveLength(2);
});

// 2026-11-17 (the author's "复测真机借用…" task): the head came before the model wrote needs, the
// call then said needs.phone, and the early task, opened without it, kept running with no phone
// tools for its whole life. A call whose needs differ from the head's drops the early task.
test("a call whose needs the head didn't have drops the early task and opens it with them", async () => {
  const { fc, fr, partner, user, early } = setup(async (_i, s) => {
    s.say("好，我来复测。");
    s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
    s.emit({ role: "tool", tool: { name: T, input: { title: "复测真机借用", place: { kind: "repo", repoPath: "~/dev/foo" } } }, raw: { kind: "tool_call_head", callId: "c1" } });
    await Bun.sleep(5);
    await fc.callTool("task_open", { title: "复测真机借用", place: { kind: "repo", repoPath: "~/dev/foo" }, needs: { phone: "mine" }, brief: "在 Pixel Fold 上复测借用" });
    s.end();
  });
  user("在我的 Pixel Fold 上复测借用");
  await partner.idle();
  await Bun.sleep(5);
  expect(early).toHaveLength(1);
  expect(early[0]!.input.needs).toBeUndefined();
  expect(early[0]!.rejected).toBeDefined();
  expect(fr.opened).toHaveLength(1);
  expect(fr.opened[0]!.needs).toEqual({ phone: "mine" });
  expect(fc.events.filter((e) => e.kind === "ack")).toHaveLength(1);
  // The replaced early open never binds a job line: one running line, for the task that stayed.
  const running = fc.events.filter((e) => e.kind === "job_status" && (e.body as { state?: string }).state === "running");
  expect(running).toHaveLength(1);
  expect((running[0]!.body as { taskId: string }).taskId).toBe("t1");
});

test("a call with the head's own needs keeps the early task", async () => {
  const { fc, fr, partner, user, early } = setup(async (_i, s) => {
    s.say("好。");
    s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
    s.emit({ role: "tool", tool: { name: T, input: { title: "t", needs: { phone: "mine" }, place: { kind: "repo", repoPath: "~/dev/foo" } } }, raw: { kind: "tool_call_head", callId: "c1" } });
    await Bun.sleep(5);
    await fc.callTool("task_open", { title: "t", needs: { phone: "mine" }, place: { kind: "repo", repoPath: "~/dev/foo" }, brief: "b" });
    s.end();
  });
  user("do it on my phone");
  await partner.idle();
  await Bun.sleep(5);
  expect(early).toHaveLength(1);
  expect(early[0]!.input.needs).toEqual({ phone: "mine" });
  expect(early[0]!.rejected).toBeUndefined();
  expect(early[0]!.brief).toContain("b");
  expect(fr.opened).toHaveLength(0);
});

// #304: a follow-up message whose first task_open D373 will ask back opens nothing early,
// so the refusal never leaves a dropped card or a cancelled line under the message.
test("a follow-up that is asked back opens nothing early; the second call opens one task with one line", async () => {
  let first: any;
  const { fc, fr, partner, user, early } = setup(async (_i, s) => {
    s.say("我接着看一下。");
    s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
    s.emit({ role: "tool", tool: { name: T, input: { title: "foo: 不稳定的测试" } }, raw: { kind: "tool_call_title", callId: "c1" } });
    s.emit({ role: "tool", tool: { name: T, input: { title: "foo: 不稳定的测试", place: { kind: "repo", repoPath: "~/dev/foo" }, kind: "code" } }, raw: { kind: "tool_call_head", callId: "c1" } });
    await Bun.sleep(5);
    first = await fc.callTool("task_open", { title: "foo: 不稳定的测试", place: { kind: "repo", repoPath: "~/dev/foo" }, kind: "code", brief: "修一下" });
    await fc.callTool("task_open", { title: "foo: 不稳定的测试", place: { kind: "repo", repoPath: "~/dev/foo" }, kind: "code", brief: "修一下" });
    s.end();
  });
  const now = new Date().toISOString();
  fc.cards.set("t_prev", { taskId: "t_prev", persona: "p1", title: "上一件事", project: "", place: { kind: "none" }, harness: "claude-code", attention: "done", residency: "parked", openedAt: now, updatedAt: now });
  fc.core.log.append({ stream: "channel", origin: "partner", kind: "ack", body: { jobId: "job_prev", text: "上一件事做好了。", replyTo: 1 } });
  fc.core.log.append({ stream: "channel", origin: "partner", kind: "job_status", body: { jobId: "job_prev", text: "上一件事", state: "done", taskId: "t_prev" } });
  user("修一下 ~/dev/foo 里那个不稳定的测试");
  await partner.idle();
  await Bun.sleep(5);
  expect(first).toMatchObject({ ok: false });
  expect(early).toHaveLength(0); // D373 will ask it back: nothing starts first
  expect(fr.opened).toHaveLength(1);
  const running = fc.events.filter((e) => e.kind === "job_status" && (e.body as { state?: string }).state === "running");
  expect(running).toHaveLength(1);
  expect((running[0]!.body as { taskId: string }).taskId).toBe("t1");
});

// D1217: only the call says whose request it is, and a task started from the head had no mark (D780).
test("a call that names another agent's message drops the early task: the one it opens carries the mark", async () => {
  const { fc, fr, partner, user, early } = setup(async (_i, s) => {
    s.say("I'll take it.");
    s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
    s.emit({ role: "tool", tool: { name: T, input: { title: "t", place: { kind: "none" } } }, raw: { kind: "tool_call_head", callId: "c1" } });
    await Bun.sleep(5);
    await fc.callTool("task_open", { title: "t", place: { kind: "none" }, brief: "b", forMessage: "bm-9" });
    s.end();
  }, { bridge: { inbox: async () => [], read: async () => ({ ok: true }), reply: async () => ({ ok: true, messageId: "r1" }) } as never, bridgeIntervalMs: 0, bridgeRecoverMs: 0 });
  fc.core.log.append({ stream: "channel", origin: "system", kind: "bridge_msg", body: { direction: "in", messageId: "bm-9", text: "Please fix the build.", agent: "mate-codex", from: "mate" } } as never);
  user("yes, do what they ask");
  await partner.idle();
  await Bun.sleep(5);
  expect(early).toHaveLength(1);
  expect(early[0]!.rejected).toBeDefined();
  expect(fr.opened).toHaveLength(1);
  expect(fr.opened[0]!.untrusted).toEqual({ from: ["agent"] });
});

// D1226: the name goes with the early open; a review names the task it is about.
test("a task opens with its name: one another task has is none, and core asks again", async () => {
  const out: any[] = [];
  const { fc, fr, partner, user, early } = setup(async (_i, s) => {
    s.say("好，我去看看。");
    const head = { title: "修复登录后回到登录页", name: "登录页", place: { kind: "none" } };
    s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
    s.emit({ role: "tool", tool: { name: T, input: head }, raw: { kind: "tool_call_head", callId: "c1" } });
    await Bun.sleep(5);
    out.push(await fc.callTool("task_open", { ...head, facts: "f" }));
    s.end();
  });
  (fc.core.tasks as any).namesNow = () => ["登录页"];
  user("修一下登录");
  await partner.idle();
  await Bun.sleep(5);
  expect(early[0]!.input.name).toBeUndefined();
  expect(out[0].ok).toBe(true);
  fc.cards.set("e1", { taskId: "e1", persona: fc.core.persona.id, title: "修复登录后回到登录页", project: "", place: { kind: "none" }, harness: "codex", attention: "working", residency: "hot", openedAt: "", updatedAt: "" });
  fc.core.log.append({ stream: "task:e1", origin: "partner", kind: "task_open", body: { taskId: "e1", title: "修复登录后回到登录页", project: "", place: { kind: "none" }, harness: "codex", brief: "b" } as any });
  expect((await fc.callTool("task_retitle", { taskId: "e1", name: "登录页" })).error).toContain('called "登录页"');
  expect(await fc.callTool("task_retitle", { taskId: "e1", name: "登录后跳回" })).toMatchObject({ ok: true, name: "登录后跳回" });
  expect(fr.opened).toHaveLength(0);
  expect(fc.events.filter((e) => e.kind === "task_named").map((e) => (e.body as any).name)).toEqual(["登录后跳回"]);
});

test("a rename that changes nothing says so, and why", async () => {
  const { fc } = setup(async (_i, s) => s.end());
  (fc.core.tasks as any).namesNow = () => ["登录页"];
  const card = (id: string, title: string, more: object = {}) => {
    fc.cards.set(id, { taskId: id, persona: fc.core.persona.id, title, project: "", place: { kind: "none" }, harness: "codex", attention: "working", residency: "hot", openedAt: "", updatedAt: "", ...more });
    fc.core.log.append({ stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title, project: "", place: { kind: "none" }, harness: "codex", brief: "b" } as any });
  };
  card("e1", "修一下登录");
  card("w1", "合并两份草稿", { name: "草稿合并" });
  card("r1", "复审草稿", { name: "草稿合并", role: { as: "review", of: "w1" } });
  card("r2", "复审别的", { name: "别的", role: { as: "review", read: true } });
  const call = (o: object) => fc.callTool("task_retitle", o);
  const taken = await call({ taskId: "e1", title: "修复登录后回到登录页", name: "登录页" });
  expect(taken).toMatchObject({ ok: true, note: expect.stringContaining('The name is not changed: another task under way is called "登录页"') });
  expect(taken.name).toBeUndefined();
  expect((await call({ taskId: "e1", title: "再改一次", name: "一个长得哪一行都放不下的名字" })).note).toContain("The name is not changed");
  expect((await call({ taskId: "e1", title: "再改一次" })).note).toBe("The title was already that.");
  expect((await call({ taskId: "r1", name: "第二遍" })).error).toContain('lists call it "草稿合并"');
  expect((await call({ taskId: "r1", title: "再审草稿", name: "第二遍" })).note).toContain('Lists still call it "草稿合并"');
  expect(await call({ taskId: "r2", name: "第二遍" })).toMatchObject({ ok: true, name: "第二遍" }); // a guess holds nothing back
  // Another partner's task is no work of this one's.
  fc.cards.set("p2t", { ...fc.cards.get("w1")!, taskId: "p2t", persona: "p2" });
  expect(fc.events.filter((e) => e.kind === "task_named").map((e) => (e.body as any).taskId)).toEqual(["r1", "r2"]);
});

test("an early open dropped for what its call says keeps its name: it is its own, not another task's", async () => {
  const { fc, fr, partner, user, early } = setup(async (_i, s) => {
    s.say("好，我去看看。");
    const head = { title: "修复登录后回到登录页", name: "登录页", place: { kind: "none" } };
    s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
    s.emit({ role: "tool", tool: { name: T, input: head }, raw: { kind: "tool_call_head", callId: "c1" } });
    await Bun.sleep(5);
    await fc.callTool("task_open", { ...head, needs: { gpu: true }, harness: "codex", facts: "f" });
    s.end();
  });
  (fc.core.tasks as any).namesNow = () => early.flatMap((e) => (!e.rejected && e.input.name) || []);
  user("修一下登录");
  await partner.idle();
  await Bun.sleep(5);
  expect(early[0]!.input.name).toBe("登录页");
  expect((fr.opened[0] as any).name).toBe("登录页");
});

test("the head came without a name, or without the work it checks: the call's are kept", async () => {
  const { fc, partner, user } = setup(async (_i, s) => {
    s.say("好，我去看看。");
    const head = { title: "独立复审草稿合并", place: { kind: "none" } };
    s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
    s.emit({ role: "tool", tool: { name: T, input: head }, raw: { kind: "tool_call_head", callId: "c1" } });
    await Bun.sleep(5);
    fc.core.log.append({ stream: "task:e1", origin: "partner", kind: "task_open", body: { taskId: "e1", title: head.title, project: "", place: { kind: "none" }, harness: "codex", brief: "the brief" } as any });
    await fc.callTool("task_open", { ...head, checks: { task: "w1", as: "review" }, facts: "f" });
    s.end();
  });
  fc.cards.set("w1", { taskId: "w1", persona: fc.core.persona.id, title: "合并草稿", project: "", place: { kind: "none" }, harness: "codex", attention: "working", residency: "hot", openedAt: "", updatedAt: "" });
  user("复审一下");
  await partner.idle();
  expect(fc.events.filter((e) => e.kind === "task_open").at(-1)!.body).toMatchObject({ taskId: "e1", brief: "the brief", checks: { task: "w1", as: "review" } });
});

test("a review says whose work it is about; a task nobody has is no link", async () => {
  const { fc, fr, partner, user } = setup(async (_i, s) => {
    s.say("好，我让人看一遍。");
    await fc.callTool("task_open", { title: "独立复审草稿合并", name: "草稿合并", checks: { task: "w1", as: "review" }, facts: "f" });
    await fc.callTool("task_open", { title: "实测草稿合并", name: "草稿合并", checks: { task: "gone", as: "test" }, facts: "f" });
    s.end();
  });
  fc.cards.set("w1", { taskId: "w1", persona: fc.core.persona.id, title: "合并草稿", project: "", place: { kind: "none" }, harness: "codex", attention: "working", residency: "hot", openedAt: "", updatedAt: "" });
  user("复审一下，再实测一下");
  await partner.idle();
  expect(fr.opened.map((o: any) => [o.name, o.checks])).toEqual([[undefined, { task: "w1", as: "review" }], ["草稿合并", undefined]]);
});

test("D1250: a task that follows another is never started from its call's head: named before the place, or only in the whole call", async () => {
  for (const inHead of [true, false]) {
    let result: any, other: any;
    const { fc, partner, user, early } = setup(async (_i, s) => {
      s.say("先接口，再页面。");
      const place = { kind: "repo", repoPath: "~/dev/foo" };
      s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
      s.emit({ role: "tool", tool: { name: T, input: { title: "foo: 页面", place, ...(inHead ? { after: "接口" } : {}) } }, raw: { kind: "tool_call_head", callId: "c1" } });
      await Bun.sleep(5);
      s.emit({ role: "tool", tool: { name: T, input: { title: "foo: 文档", place } }, raw: { kind: "tool_call_head", callId: "c2" } });
      await Bun.sleep(5);
      result = await fc.callTool("task_open", { title: "foo: 页面", place, brief: "b", after: "接口" });
      other = await fc.callTool("task_open", { title: "foo: 文档", place, brief: "docs" });
      s.end();
    });
    const api = { taskId: "api1", persona: "p1", title: "接口", project: "", place: { kind: "none" }, harness: "codex", attention: "working", residency: "hot", openedAt: "", updatedAt: "" } as unknown as TaskCard;
    fc.cards.set("api1", api);
    const held: string[] = [];
    (fc.core as any).taskGroups = { list: () => [], held: () => [], named: () => undefined, of: () => undefined, addToHeld: () => undefined, apart: () => undefined, follow: (_p: string, after: string, i: any) => (held.push(`${i.title} after ${after}`), { held: true, key: "h1", after: "接口", branch: false }) };
    user("foo 的页面等接口好了再做");
    await partner.idle();
    await Bun.sleep(5);
    expect(result).toMatchObject({ ok: true, held: true });
    expect(held).toEqual(["foo: 页面 after api1"]);
    expect(early.map((e) => e.input.title)).toEqual(inHead ? ["foo: 文档"] : ["foo: 页面", "foo: 文档"]);
    if (!inHead) expect(early[0]!.rejected).toBeDefined(); // the card made from the head goes: nothing runs before its turn
    expect(early.at(-1)!.brief).toContain("docs"); // and another task's early start is still its own
    expect(other.taskId).toBe(`e${early.length}`);
  }
});
