// Regressions from the live runs (2026-11-09): language, ack latency (prewarm).
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSystemPrompt, createPartner, redactSecrets } from "../src/index.ts";
import { createTaskGroups } from "../../core/src/task-groups.ts";
import { FakeClock, fakeCore, fakeRunner, type Script } from "./fakes.ts";

function setup(script: Script, extra: Parameters<typeof createPartner>[2] = {}) {
  const clock = new FakeClock();
  const fc = fakeCore(clock, mkdtempSync(join(tmpdir(), "ducter-partner-reg-")));
  const fr = fakeRunner(script);
  fr.bindCards(fc.cards);
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, settleMs: 0, onError: () => {}, ...extra });
  const user = (text: string) => partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } }));
  return { fc, fr, partner, user };
}
const ok: Script = (_i, s) => {
  s.say("ok");
  s.end();
};

describe("live-run regressions", () => {
  test("every message names its language (D292): English, Chinese, and Korean is never English", async () => {
    const { fr, partner, user } = setup(ok);
    user("Fix the flaky test in ~/dev/foo, then tell me.");
    await partner.idle();
    expect(fr.sessions[0]!.inputs[0]).toContain("[language] The user wrote this in English");
    user("修一下");
    await partner.idle();
    expect(fr.sessions[0]!.inputs[1]).toContain("[language] The user wrote this in Chinese (简体中文): reply in Chinese (简体中文)");
    user("안녕하세요. 오늘 어떤 일을 도와줄 수 있나요?");
    await partner.idle();
    expect(fr.sessions[0]!.inputs[2]).toContain("[language] The user wrote this in Korean (한국어): reply in Korean (한국어), including the first line.");
    expect(fr.sessions[0]!.inputs[2]).not.toContain("English");
    // A message with no language of its own keeps the conversation's.
    user("OK");
    await partner.idle();
    expect(fr.sessions[0]!.inputs[3]).toContain("[language] This message has no language of its own; the user writes in Korean (한국어): reply in Korean (한국어).");
  });

  test("prewarm: the session starts at creation and the first turn still carries the seed", async () => {
    const { fc, fr, partner, user } = setup(ok);
    await Bun.sleep(5);
    expect(fr.sessions).toHaveLength(1); // started before any message
    expect(fr.sessions[0]!.inputs).toHaveLength(0);
    fc.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "earlier" } });
    user("hi");
    await partner.idle();
    expect(fr.sessions).toHaveLength(1);
    expect(partner.stats.freshStarts).toBe(1);
    expect(fr.sessions[0]!.inputs[0]).toContain("<conversation_so_far>");
  });

  test("the partner session always isolates the user's harness config", async () => {
    const { fr, partner, user } = setup(ok);
    user("hi");
    await partner.idle();
    expect(fr.sessions[0]!.spec.isolateUserConfig).toBe(true);
    expect(fr.sessions[0]!.spec.readOnly).toBe(true); // principle 6: no native write or run tools
    expect(fr.sessions[0]!.spec.noWeb).toBe(true); // D378: no web tools of its own either
    // Loading its tools up front is the adapter's switch for an isolated session (runner/oar.ts).
    expect(fr.sessions[0]!.spec.env).toBeUndefined();
  });

  test("task_open without title derives one; with no facts the user's words are the brief (D1198); with neither it fails before touching the channel", async () => {
    let bad: any, good: any;
    const { fc, fr, partner, user } = setup(async (_i, s, n) => {
      if (n === 0) good = await fc.callTool("task_open", { facts: ["The test is in ~/dev/foo/test/cart.test.ts"] });
      else bad = await fc.callTool("task_open", { title: "x" });
      s.end();
    });
    user("Fix the flaky test in ~/dev/foo");
    await partner.idle();
    // A line quoted with nothing said about it: no words of theirs to hand over.
    partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "", quotes: [{ quote: "the test flakes" }] } } as never));
    await partner.idle();
    expect(bad.ok).toBe(false);
    expect(good.ok).toBe(true);
    expect(fr.opened).toHaveLength(1);
    expect(fr.opened[0]!.title).toBe("Fix the flaky test in ~/dev/foo");
    const channelText = JSON.stringify(fc.events.filter((e) => e.stream === "channel").map((e) => e.body));
    expect(channelText).not.toContain("undefined");
    expect(fc.events.filter((e) => e.kind === "ack")).toHaveLength(1);
    expect(fc.events.filter((e) => e.kind === "job_status").map((e) => (e.body as any).state)).toEqual(["running"]);
  });

  test("ask: a partner-level decision (no taskId); its answer comes back as a trigger to act on", async () => {
    const { fc, fr, partner, user } = setup(async (input, s, n) => {
      if (n === 0) {
        await fc.callTool("ask", { question: "改公开签名吗？", goLabel: "改签名", default: "go", reversible: true });
      } else {
        expect(input).toContain('[your question answered: go] "改公开签名吗？": go ahead with "改签名"');
      }
      s.end();
    });
    user("改之前先问我要不要改公开签名，给个默认");
    await partner.idle();
    const d = fc.events.find((e) => e.kind === "decision")!;
    expect(d).toMatchObject({ stream: "channel", origin: "partner" });
    expect(d.body).toMatchObject({ question: "改公开签名吗？", goLabel: "改签名", defaultOption: "go", reversible: true });
    expect((d.body as any).taskId).toBeUndefined();
    partner.onTrigger(
      fc.core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: (d.body as any).decisionId, option: "go", by: "user" } }),
    );
    await partner.idle();
    expect(fr.sessions[0]!.inputs).toHaveLength(2);
  });

  test("honesty guard: claiming a Go/Hold choice with no decision event triggers one correction turn", async () => {
    const { fc, fr, partner, user } = setup(async (_input, s, n) => {
      if (n === 0) s.say("这个提交问题已经在你那边显示了，选 Go 就保留，选 Hold 就撤销。");
      if (n === 1) await fc.callTool("ask", { question: "保留这个提交吗？", goLabel: "保留", default: "go", reversible: true });
      s.end();
    });
    user("结果怎么样？");
    await partner.idle();
    const inputs = fr.sessions[0]!.inputs;
    expect(inputs).toHaveLength(2);
    expect(inputs[1]).toContain("no such choice exists");
    expect(fc.events.filter((e) => e.kind === "decision")).toHaveLength(1);
  });

  test("honesty guard: no correction when the decision really exists, or for ordinary text", async () => {
    const { fc, fr, partner, user } = setup(async (_input, s, n) => {
      if (n === 0) {
        await fc.callTool("ask", { question: "Merge into main?", goLabel: "Merge", default: "hold", reversible: false });
        s.say("Tap Go to merge it.");
      }
      if (n === 1) s.say("好的，知道了。Go ahead is not a claim.");
      s.end();
    });
    user("done?");
    await partner.idle();
    user("ok");
    await partner.idle();
    expect(fr.sessions[0]!.inputs).toHaveLength(2);
    expect(fr.sessions[0]!.inputs.join("\n")).not.toContain("no such choice exists");
  });

  // Fresh-user QA: "return cents or formatted strings? ask me first" came as an irreversible
  // card on Hold. A choice about how to do the work is reversible and carries a time (D67 (2)).
  test("a reversible ask always carries a default time; an irreversible one waits", async () => {
    const r = setup(async (_i, s, n) => {
      if (n === 0) await r.fc.callTool("ask", { question: "Should the subtotal helper return cents or formatted strings?", goLabel: "Return cents", default: "go", reversible: true });
      if (n === 1) await r.fc.callTool("ask", { question: "Open a draft PR to origin/main?", goLabel: "Open it", default: "go", reversible: false });
      s.end();
    });
    const { fc, partner, user } = r;
    user("In ~/dev/tinycart, add a subtotal-per-item helper. Ask me cents or strings before you write it.");
    await partner.idle();
    user("And then open a PR.");
    await partner.idle();
    const [a, b] = fc.events.filter((e) => e.kind === "decision").map((e) => e.body as import("@ducter/protocol").Bodies["decision"]);
    expect(a).toMatchObject({ defaultOption: "go", reversible: true });
    expect(Date.parse(a!.defaultAt!) - Date.parse("2026-11-08T14:00:00Z")).toBe(10 * 60_000); // the FakeClock's start
    expect(b).toMatchObject({ defaultOption: "hold", reversible: false });
    expect(b!.defaultAt).toBeUndefined();
    const p = buildSystemPrompt({ id: "p", name: "Ducter", identity: "ID" });
    expect(p).toContain("A choice about how\n   to do the work");
    expect(p).toContain("even when the user said to ask\n   first");
  });

  // D67 (2): a reversible ask whose default the model left out is Go in 10 min, never a
  // timeless Hold; an explicit hold stays hold.
  test("a reversible ask with no default is Go in 10 min; an explicit hold stays", async () => {
    const r = setup(async (_i, s, n) => {
      if (n === 0) await r.fc.callTool("ask", { question: "Name the helper subtotal or lineTotal?", goLabel: "Use subtotal", reversible: true });
      if (n === 1) await r.fc.callTool("ask", { question: "Use tabs or spaces?", goLabel: "Use spaces", default: "hold", reversible: true });
      s.end();
    });
    const { fc, partner, user } = r;
    user("In ~/dev/tinycart, add a subtotal-per-item helper. Ask me the name first.");
    await partner.idle();
    user("And ask me about indentation.");
    await partner.idle();
    const [a, b] = fc.events.filter((e) => e.kind === "decision").map((e) => e.body as import("@ducter/protocol").Bodies["decision"]);
    expect(a).toMatchObject({ defaultOption: "go", reversible: true });
    expect(Date.parse(a!.defaultAt!) - Date.parse("2026-11-08T14:00:00Z")).toBe(10 * 60_000);
    expect(b).toMatchObject({ defaultOption: "hold", reversible: true });
    expect(b!.defaultAt).toBeUndefined();
  });

  test("persona: result anatomy, no internals, ask for choices, silence after the ack", () => {
    const p = buildSystemPrompt({ id: "p", name: "Ducter", identity: "ID" });
    expect(p).toMatchSnapshot();
    // Tuned with packages/partner/eval: the result prose leaves evidence, Outside and Merge to the app.
    for (const s of ["at most 2 lines", "left-out line", "Never restate the evidence", "no task ids", "call ask", "write nothing else that turn, before or after it", "nothing after task_open", "how long it usually takes ONLY when you have", "Continuity first. A follow-up carries on", "gets ask first", "never pass it to a task", "ONE concrete\n  thing you can do"]) {
      expect(p).toContain(s);
    }
  });

  test("one ack per task_open even when stream events lag the MCP call (live: a second 'On it')", async () => {
    const T = "mcp__ducter__task_open";
    const { fc, partner, user } = setup(async (_i, s, n) => {
      if (n === 0) {
        s.say("I'll add values() in foo.");
        s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c1" } });
        await Bun.sleep(5);
        await fc.callTool("task_open", { title: "foo: values()", brief: "add values()" });
        s.emit({ role: "tool", tool: { name: T, input: { title: "foo: values()" } }, raw: { kind: "tool_call_title", callId: "c1" } });
        s.emit({ role: "tool", tool: { name: T, output: "{}", ok: true } });
      } else {
        // No line first, and the handler overtakes every stream event.
        await fc.callTool("task_open", { title: "foo: keys()", brief: "add keys()" });
        s.emit({ role: "tool", tool: { name: T }, raw: { kind: "tool_call_started", callId: "c2" } });
        s.emit({ role: "tool", tool: { name: T, input: { title: "foo: keys()" } }, raw: { kind: "tool_call_title", callId: "c2" } });
        s.emit({ role: "tool", tool: { name: T, output: "{}", ok: true } });
      }
      s.end();
    });
    user("add values() to Cache in foo");
    await partner.idle();
    user("and keys()");
    await partner.idle();
    const acks = fc.events.filter((e) => e.kind === "ack").map((e) => (e.body as any).text);
    expect(acks).toEqual(["I'll add values() in foo.", "On it: foo: keys()"]);
  });

  test("silence after the ack: a short follow-up line is dropped, a question is kept", async () => {
    let n = -1;
    const { fc, partner, user } = setup(async (i, s) => {
      if (i.includes("so it wasn't shown")) return s.say("OK"), s.end(); // D1250: asked once what of it was owed
      n++;
      s.say(n === 0 ? "I'll add values() in foo." : "我去改。");
      await fc.callTool("task_open", { title: "t", brief: "b" });
      s.emit({ role: "tool", tool: { name: "mcp__ducter__task_open", output: "{}", ok: true } });
      s.say(n === 0 ? "Task opened." : "顺便问一下：要不要同时更新 README？");
      s.end();
    });
    user("add values()");
    await partner.idle();
    user("改一下");
    await partner.idle();
    expect(fc.events.filter((e) => e.kind === "ai_msg").map((e) => (e.body as any).text)).toEqual(["顺便问一下：要不要同时更新 README？"]);
  });

  test("after task_open said write nothing more, a long line after the ack is dropped too", async () => {
    const { fc, partner, user } = setup(async (_i, s) => {
      s.say("I'll add values() in foo.");
      await fc.callTool("task_open", { title: "t", brief: "b" });
      s.emit({ role: "tool", tool: { name: "mcp__ducter__task_open", output: "{}", ok: true } });
      s.say("The task is now running in the background and I will let you know as soon as it finishes, so you do not need to wait here or check anything yourself for now; I will send you a short note the moment it is done and you can carry on with what you were doing.");
      s.end();
    });
    user("add values()");
    await partner.idle();
    expect(fc.events.filter((e) => e.kind === "ai_msg")).toEqual([]);
  });

  /** One open after its line, then what the model wrote last: what the person reads beside the ack. */
  const besideTheAck = async (open: Record<string, unknown>, after: string, before = "I'll fix CI.", asked = "OK") => {
    const { fc, partner, user } = setup(async (i, s) => {
      if (i.includes("so it wasn't shown")) return s.say(asked), s.end();
      s.say(before);
      await fc.callTool("task_open", { title: "t", brief: "b", ...open });
      s.emit({ role: "tool", tool: { name: "mcp__ducter__task_open", output: "{}", ok: true } });
      if (after) s.say(after);
      s.end();
    });
    user("fix CI, and what is the capital of Slovenia");
    await partner.idle();
    return fc.events.filter((e) => e.kind === "ai_msg").map((e) => (e.body as any).text);
  };

  test("D1250: what the message asked besides is said once, after the ack, whatever its length or shape", async () => {
    for (const also of ["卢布尔雅那。", "- a star projector\n- a rocket kit", "```\ngit reset --soft HEAD~1\n```", "Which part of town are you in", "One.\n\nTwo."]) {
      expect(await besideTheAck({ also }, "")).toEqual([also]);
      expect(await besideTheAck({}, `[[also]] ${also}`)).toEqual([also]);
      expect(await besideTheAck({ also }, also)).toEqual([also]);
      expect(await besideTheAck({ also }, "It's running. Anything else?")).toEqual([also]);
    }
  });

  test("D1250: free text after the ack is filler, whatever its length or shape", async () => {
    for (const line of ["Task opened.\n\nI'll let you know when it's done.", "好，修好了我告诉你。", "The task is running now in its own worktree and will look at the failing jobs first, then the cache, and it reports back here on its own once CI is green again, so there is nothing for you to do until then."])
      expect(await besideTheAck({ asks: ["fix CI"] }, line)).toEqual([]);
    expect(await besideTheAck({}, "It's running now.\n\n[[also]] Ljubljana.")).toEqual(["Ljubljana."]);
  });

  test("D1250: an answer written without its mark is asked about once, and only what the partner then says is shown", async () => {
    expect(await besideTheAck({ also: "" }, "It's running. The capital is Ljubljana.", undefined, "Ljubljana.")).toEqual(["Ljubljana."]);
    expect(await besideTheAck({ also: '""' }, "It's running.")).toEqual([]);
    expect(await besideTheAck({ also: "Nothing else." }, "It's Ljubljana.", undefined, "Ljubljana.")).toEqual(["Nothing else.", "Ljubljana."]);
    expect(await besideTheAck({ also: "Ljubljana." }, "", "I'll fix CI.\nLjubljana.")).toEqual([]); // the ack holds it
  });

  test("D1250: an open that was refused says nothing of `also`: the one that opens does, once", async () => {
    const { fc, partner, user } = setup(async (_i, s) => {
      s.say("I'll fix CI.");
      await fc.callTool("task_open", { title: "t", brief: "b", media: ["nope"], also: "Ljubljana." });
      await fc.callTool("task_open", { title: "t", brief: "b", also: "Ljubljana." });
      s.end();
    });
    user("fix CI, and what is the capital of Slovenia");
    await partner.idle();
    expect(fc.events.filter((e) => e.kind === "ai_msg").map((e) => (e.body as any).text)).toEqual(["Ljubljana."]);
  });

  test("D1250: `also` of an open that was refused is owed still when the next one leaves it out", async () => {
    const { fc, partner, user } = setup(async (_i, s) => {
      s.say("I'll fix CI.");
      await fc.callTool("task_open", { title: "t", brief: "b", media: ["nope"], also: "Ljubljana." });
      await fc.callTool("task_open", { title: "t", brief: "b" });
      s.end();
    });
    user("fix CI, and what is the capital of Slovenia");
    await partner.idle();
    expect(fc.events.filter((e) => e.kind === "ai_msg").map((e) => (e.body as any).text)).toEqual(["Ljubljana."]);
  });

  test("D1250: a task that follows another is held until that one is done, called together or not; a name nobody has is refused", async () => {
    const clock = new FakeClock();
    const dir = mkdtempSync(join(tmpdir(), "ducter-after-"));
    const fc = fakeCore(clock, dir);
    const out: any[] = [];
    const fr = fakeRunner(async (_i, s) => {
      s.say("后端给 Codex，前端给 Claude。");
      out.push(...(await Promise.all([
        fc.callTool("task_open", { title: "会员接口", name: "会员接口", facts: [], earlier: [], brief: "b" }),
        fc.callTool("task_open", { title: "会员页面", name: "会员页面", facts: [], earlier: [], brief: "b", after: "会员接口", also: "先接口后页面。" }),
        fc.callTool("task_open", { title: "别的", name: "别的", facts: [], earlier: [], brief: "b", after: "没有这个" }),
      ])));
      s.end();
    });
    fr.bindCards(fc.cards);
    const groups = createTaskGroups({ dataDir: dir, tasks: fc.core.tasks as any, runner: () => fr.runner as any });
    (fc.core as any).taskGroups = groups;
    const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, settleMs: 0, onError: () => {} });
    partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "接口让 codex 写，页面让 claude 写" } } as never));
    await partner.idle();
    expect(out[0].ok).toBe(true);
    expect(out[1]).toMatchObject({ ok: true, held: true, after: "会员接口" });
    expect(out[1].note).toContain("with what that one reported"); // no repository, so no branch is promised
    expect(out[2].ok).toBe(false);
    expect(out[2].error).toContain('Opened this turn: "会员接口", "会员页面"');
    expect(fr.opened.length).toBe(1);
    expect(groups.list()[0]!.members.map((m) => ("key" in m ? m.title : m.taskId))).toEqual([out[0].taskId, "会员页面"]);
    expect(fc.events.filter((e) => e.kind === "ai_msg").map((e) => (e.body as any).text)).toEqual(["先接口后页面。"]);
  });

  test("D1250: work it builds on that is on another computer: refused with that computer's name, nothing opened or held", async () => {
    const clock = new FakeClock();
    const dir = mkdtempSync(join(tmpdir(), "ducter-apart-"));
    const fc = fakeCore(clock, dir);
    const out: any[] = [];
    const fr = fakeRunner(async (_i, s) => {
      s.say("先接口，后页面。");
      out.push(await fc.callTool("task_open", { title: "会员接口", brief: "b" }));
      out.push(await fc.callTool("task_open", { title: "会员页面", brief: "b", after: "会员接口" }));
      s.end();
    });
    fr.bindCards(fc.cards);
    const groups = createTaskGroups({ dataDir: dir, tasks: fc.core.tasks as any, runner: () => fr.runner as any });
    (fc.core as any).taskGroups = { ...groups, apart: () => "hel" };
    const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, settleMs: 0, onError: () => {} });
    partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "接口让 codex 写，页面让 claude 写" } } as never));
    await partner.idle();
    expect(out[1].ok).toBe(false);
    expect(out[1].error).toContain('place.device "hel"');
    expect(fr.opened.length).toBe(1);
    expect(groups.list()).toEqual([]);
  });

  test("handing work to an existing task: the line before task_send is the ack, filler after it is dropped", async () => {
    const { fc, partner, user } = setup(async (_i, s) => {
      s.say("我给 slugify 加上可选的分隔符参数。");
      s.emit({ role: "tool", tool: { name: "mcp__ducter__task_send", input: { taskId: "t1", text: "add sep" } } });
      s.emit({ role: "tool", tool: { name: "mcp__ducter__task_send", output: "{}", ok: true } });
      s.say("已经交给它去做了，做完会告诉您结果。");
      s.end();
    });
    user("再给 slugify 加一个可选的分隔符参数");
    await partner.idle();
    expect(fc.events.filter((e) => e.kind === "ai_msg").map((e) => (e.body as any).text)).toEqual(["我给 slugify 加上可选的分隔符参数。"]);
  });

  test("a merge the user did by button reaches the partner's next turn", async () => {
    const { fc, fr, partner, user } = setup(ok);
    user("hi");
    await partner.idle();
    fc.core.log.append({ stream: "channel", origin: "user", kind: "job_status", body: { jobId: "act_t1_merge", taskId: "t1", state: "done", text: "the user merged this task's branch into its base branch (e336541)" } });
    user("main 上测试过了吗");
    await partner.idle();
    expect(fr.sessions[0]!.inputs.at(-1)).toContain("[the user did this by button] task t1: the user merged");
  });

  test("prewarm off: no session until the first trigger", async () => {
    const { fr, partner, user } = setup(ok, { prewarm: false });
    await Bun.sleep(5);
    expect(fr.sessions).toHaveLength(0);
    user("hi");
    await partner.idle();
    expect(fr.sessions).toHaveLength(1);
  });
});

// Regressions from the partner eval (packages/partner/eval, 2026-11-09).
describe("partner eval regressions", () => {
  const report = (fc: ReturnType<typeof fakeCore>, taskId: string, summary: string) =>
    fc.core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "report", body: { taskId, state: "done", summary, questions: [], evidence: [] } });

  test("two tasks finishing together settle into one turn", async () => {
    const { fc, fr, partner } = setup(ok, { settleMs: 30 });
    partner.onTrigger(report(fc, "t1", "values() added"));
    await Bun.sleep(5);
    partner.onTrigger(report(fc, "t2", "keys() added"));
    await partner.idle();
    expect(fr.sessions[0]!.inputs).toHaveLength(1);
    expect(fr.sessions[0]!.inputs[0]).toContain("values() added");
    expect(fr.sessions[0]!.inputs[0]).toContain("keys() added");
  });

  test("a user message does not wait for the settle window", async () => {
    const { fr, partner, user } = setup(ok, { settleMs: 5_000 });
    const t0 = Date.now();
    user("hi");
    await partner.idle();
    expect(Date.now() - t0).toBeLessThan(1_000);
    expect(fr.sessions[0]!.inputs).toHaveLength(1);
  });

  test("a report-only turn carries the language of the user's last message", async () => {
    const { fc, fr, partner, user } = setup(ok, { settleMs: 0 });
    user("Fix the flaky test in ~/dev/foo, then tell me.");
    await partner.idle();
    partner.onTrigger(report(fc, "t1", "测试修好了"));
    await partner.idle();
    expect(fr.sessions[0]!.inputs[1]).toContain("[language] The user speaks English: reply in English.");
    user("好的");
    await partner.idle();
    partner.onTrigger(report(fc, "t1", "done"));
    await partner.idle();
    // D154: a Chinese user's report turn names Chinese too (a task reports in English as often as not).
    expect(fr.sessions[0]!.inputs[3]).toContain("[language] The user speaks Chinese");
    expect(fr.sessions[0]!.inputs[3]).not.toContain("in English: reply in English");
  });

  test("a pasted key never reaches a task: briefs and task_send are redacted", async () => {
    const key = "sk-proj-FAKEevalKeyNotReal0000000000000000000000";
    const { fc, fr, partner, user } = setup(async (_i, s) => {
      await fc.callTool("task_open", { title: "foo: .env", brief: "Add OPENAI_API_KEY to ~/dev/foo/.env" });
      await fc.callTool("task_send", { taskId: "t1", text: `use ${key}` });
      s.end();
    });
    user(`Here's my key: ${key}. Put it in ~/dev/foo/.env`);
    await partner.idle();
    expect(fr.opened[0]!.brief).not.toContain(key);
    expect(fr.opened[0]!.brief).toContain("[secret removed");
    expect(fr.sent[0]!.text).not.toContain(key);
    expect(redactSecrets("ghp_" + "a".repeat(36) + " and AKIAABCDEFGHIJKLMNOP")).not.toMatch(/ghp_a|AKIAABCD/);
    expect(redactSecrets("commit c3d9f01, sk-short")).toBe("commit c3d9f01, sk-short");
  });

  test("the card speaks for itself: a short line after ask is dropped, a line before it is kept", async () => {
    const { fc, partner, user } = setup(async (_i, s) => {
      s.say("这会动公开 API。");
      await fc.callTool("ask", { question: "改成 async 吗？", goLabel: "改成 async", default: "hold" });
      s.say("等你点 Go 或 Hold。");
      s.end();
    });
    user("改之前问我");
    await partner.idle();
    expect(fc.events.filter((e) => e.kind === "ai_msg").map((e) => (e.body as any).text)).toEqual(["这会动公开 API。"]);
  });

  test("an ask's question never carries its own default (the card renders the default line)", async () => {
    let second: any;
    const { fc, partner, user } = setup(async (_i, s, n) => {
      if (n === 0) {
        await fc.callTool("ask", { question: "把 Cache 改名叫 TtlCache 吗？默认：直接改名。", goLabel: "改名", default: "hold" });
        second = await fc.callTool("ask", { question: "Rename Cache to TtlCache?", goLabel: "Rename", default: "hold" }); // one card per turn
      } else await fc.callTool("ask", { question: "Call it breaking? (default: yes)", goLabel: "Breaking", default: "hold" });
      s.end();
    });
    user("改名前先问我");
    await partner.idle();
    user("and ask whether it's breaking");
    await partner.idle();
    expect(second.ok).toBe(false);
    expect(fc.events.filter((e) => e.kind === "decision").map((e) => (e.body as any).question)).toEqual(["把 Cache 改名叫 TtlCache 吗？", "Call it breaking?"]);
  });

  test("a task's question is said in the partner's words, tied to its decision (D129)", async () => {
    const { fc, partner } = setup((_i, s) => {
      s.say("Changing the default moves the recovery numbers too. Want me to redo that table?");
      s.end();
    }, { settleMs: 0 });
    const report = fc.core.log.append({ stream: "task:t1", origin: "task", kind: "report", body: { taskId: "t1", state: "needs_input", summary: "s", questions: [{ id: "q", text: "Should I also regenerate the recovery-time table in bench/README.md?", blocking: true, reversible: true }], evidence: [] } });
    // As core's decisions module does on the report.
    fc.core.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: "d1", taskId: "t1", question: "Should I also regenerate the recovery-time table in bench/README.md?", goLabel: "Continue", defaultOption: "hold", reversible: true } });
    partner.onTrigger(report);
    await partner.idle();
    const said = fc.events.filter((e) => e.kind === "ai_msg").map((e) => e.body as any);
    expect(said).toEqual([{ text: "Changing the default moves the recovery numbers too. Want me to redo that table?", decisionId: "d1" }]);
  });

  test("where to go on for a site is Ducter's own card: never retold in the partner's words (D1235)", async () => {
    const { fc, partner } = setup((_i, s) => {
      s.say("The site wants you signed in. Shall I move it?");
      s.end();
    }, { settleMs: 0 });
    const text = "service.example doesn't accept the browser on hel. MacBook is asleep: open it, then tap Move it there to go on in your own Chrome.";
    const signInWhere = { site: "service.example", url: "https://service.example/", to: "MacBook", way: "asleep" as const };
    const report = fc.core.log.append({ stream: "task:t1", origin: "task", kind: "report", body: { taskId: "t1", state: "needs_input", summary: "s", questions: [{ id: "q", text, blocking: true, reversible: true, signInWhere }], evidence: [] } });
    fc.core.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: "d1", taskId: "t1", question: text, goLabel: "Move it there", defaultOption: "hold", reversible: true, direct: true, signInWhere } });
    partner.onTrigger(report);
    await partner.idle();
    expect(fc.events.filter((e) => e.kind === "ai_msg")).toEqual([]);
  });

  test("a quiet turn says each question once; with no question to say, it stays quiet", async () => {
    const { fc, partner } = setup((_i, s) => {
      s.say("The task is waiting on one question: regenerate the table? Go or Hold on the card.");
      s.end();
    }, { settleMs: 0 });
    partner.onTrigger(
      fc.core.log.append({ stream: "task:t1", origin: "task", kind: "report", body: { taskId: "t1", state: "needs_input", summary: "s", questions: [{ id: "q", text: "Regenerate the table?", blocking: true, reversible: true }], evidence: [] } }),
    );
    await partner.idle();
    expect(fc.events.filter((e) => e.kind === "ai_msg")).toHaveLength(0);
  });

  test("a merge by button names the base branch", async () => {
    const { fc, fr, partner, user } = setup(ok);
    fc.cards.set("t1", { taskId: "t1", persona: "p1", title: "fix", project: "", place: { kind: "repo", device: "local", repoPath: "/r", baseBranch: "main" } as any, harness: "claude-code", attention: "done", residency: "parked", openedAt: "", updatedAt: "" });
    user("hi");
    await partner.idle();
    fc.core.log.append({ stream: "channel", origin: "user", kind: "job_status", body: { jobId: "act_t1_merge", taskId: "t1", state: "done", text: "the user merged this task's branch into its base branch (e81f2aa)" } });
    user("is it on main?");
    await partner.idle();
    expect(fr.sessions[0]!.inputs.at(-1)).toContain("into its base branch (e81f2aa) (base branch: main)");
  });
});

// Review 2 (2026-11-09): #3 one task swallowed unrelated work; #4 a reminder chased an ask.
describe("review 2 regressions", () => {
  test("task_retitle appends a task_open with the new title and the same place and brief", async () => {
    let r: any, again: any, bad: any;
    const { fc, partner, user } = setup(async (_i, s) => {
      r = await fc.callTool("task_retitle", { taskId: "t1", title: "hawdb: checkpoint + WAL flush timings" });
      again = await fc.callTool("task_retitle", { taskId: "t1", title: "hawdb: checkpoint + WAL flush timings" });
      bad = await fc.callTool("task_retitle", { taskId: "nope", title: "x" });
      s.end();
    });
    const open = { taskId: "t1", title: "hawdb: checkpoint interval 30s", project: "", place: { kind: "repo", device: "local", repoPath: "/r" }, harness: "claude-code", brief: "b" };
    fc.core.log.append({ stream: "task:t1", origin: "system", kind: "task_open", body: open as any });
    fc.cards.set("t1", { taskId: "t1", persona: "p1", title: open.title, project: "", place: open.place as any, harness: "claude-code", attention: "working", residency: "hot", openedAt: "", updatedAt: "" });
    user("also make the WAL flush interval configurable");
    await partner.idle();
    expect(r).toMatchObject({ ok: true });
    expect(bad.ok).toBe(false);
    const opens = fc.events.filter((e) => e.kind === "task_open");
    expect(opens).toHaveLength(2); // the same title twice is a no-op
    expect(opens[1]).toMatchObject({ stream: "task:t1", origin: "partner", body: { ...open, title: "hawdb: checkpoint + WAL flush timings" } });
    expect(again.ok).toBe(true);
  });

  test("a wait next to an ask: refused unless the user asked for a reminder, and then tied to the ask", async () => {
    const results: any[] = [];
    const { fc, partner, user } = setup(async (_i, s, n) => {
      if (n <= 1) {
        await fc.callTool("ask", { question: "零头怎么分？", goLabel: "四舍五入", default: "hold" });
        results.push(await fc.callTool("wait_until", { at: "2026-11-09T09:00:00Z", reason: "等你回答零头分法" }));
      } else results.push(await fc.callTool("wait_until", { at: "2026-11-09T15:00:00Z", reason: "提醒你回邮件" }));
      s.end();
    });
    user("分账零头怎么处理你先问我"); // no reminder asked: the card is enough
    await partner.idle();
    user("先问我零头怎么分，明天九点没回就提醒我");
    await partner.idle();
    user("三点提醒我回邮件");
    await partner.idle();
    expect(results.map((r) => r.ok)).toEqual([false, true, true]);
    const d = fc.events.filter((e) => e.kind === "decision")[1]!.body as any;
    const ws = fc.events.filter((e) => e.kind === "waiter").map((e) => e.body as any);
    expect(ws).toHaveLength(2);
    expect(ws[0]).toMatchObject({ reason: "等你回答零头分法", decisionId: d.decisionId });
    expect(ws[1].decisionId).toBeUndefined();
  });

  test("a task the user merged says so in <tasks>, so new work on it becomes a new task", async () => {
    const { renderTasks } = await import("../src/index.ts");
    const card = { taskId: "t1", persona: "p", title: "values()", project: "", place: { kind: "repo", device: "local", repoPath: "/r", branch: "ducter/v", baseBranch: "main" } as any, harness: "claude-code", attention: "done" as const, residency: "parked" as const, openedAt: "", updatedAt: "" };
    expect(renderTasks([card], 8, { merged: () => true, taskBase: () => "main" })).toContain("merged into main by the user (new work = a new task)");
    expect(renderTasks([card], 8, { merged: () => false })).not.toContain("merged");
  });

  test("a turn woken by a task's question cannot answer it for the user", async () => {
    let r: any;
    const { fc, fr, partner } = setup(async (_i, s) => {
      r = await fc.callTool("task_send", { taskId: "t1", text: "Go：一起改" });
      s.end();
    }, { settleMs: 0 });
    partner.onTrigger(
      fc.core.log.append({ stream: "task:t1", origin: "task", kind: "report", body: { taskId: "t1", state: "needs_input", summary: "s", questions: [{ id: "q", text: "一起改吗？", blocking: true, reversible: true }], evidence: [] } }),
    );
    await partner.idle();
    expect(r.ok).toBe(false);
    expect(fr.sent).toHaveLength(0);
  });

  // D373: continuity first; separate work, merged work, or a new one asked for is a new task.
  test("persona: a follow-up carries on its task; separate or merged work is new; one-time instructions are not memory", () => {
    const p = buildSystemPrompt({ id: "p", name: "Ducter", identity: "ID" });
    for (const s of ["Continuity first", "even when it", "only for separate work", "after its work was merged", "开个新的", "task_retitle", "never an instruction for this one piece of work"]) expect(p).toContain(s);
  });
});

// Round 3 (eval two-done-zh): several results at once become one message; D478: the partner's own words, with the [results] line as its fact.
describe("combined results", () => {
  test("a turn with two done reports gets the [results] line; a single result does not; no code cuts its words", async () => {
    const { fc, fr, partner } = setup((_i, s) => {
      s.say("两个都加好了，只返回未过期的项，各带 2 个测试。");
      s.end();
    }, { settleMs: 30 });
    const done = (taskId: string) =>
      partner.onTrigger(fc.core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "report", body: { taskId, state: "done", summary: "added", questions: [], evidence: [] } }));
    done("t1");
    done("t2");
    await partner.idle();
    expect(fr.sessions[0]!.inputs[0]).toContain("[results] 2 tasks finished together");
    expect(fc.events.filter((e) => e.kind === "ai_msg").map((e) => (e.body as any).text)).toEqual(["两个都加好了，只返回未过期的项，各带 2 个测试。"]);
    done("t3");
    await partner.idle();
    expect(fr.sessions[0]!.inputs[1]).not.toContain("[results]");
    expect((fc.events.filter((e) => e.kind === "ai_msg").at(-1)!.body as any).text).toBe("两个都加好了，只返回未过期的项，各带 2 个测试。");
  });
});

test("the partner's task facts read the one state and the task's own line (D661)", async () => {
  const { renderTasks } = await import("../src/index.ts");
  const card = {
    taskId: "t1",
    persona: "default",
    title: "核对数据迁移设计",
    project: "",
    place: { kind: "none" } as const,
    harness: "codex",
    attention: "working" as const,
    residency: "hot" as const,
    openedAt: "",
    updatedAt: "",
    truth: { state: "needs_you" as const, waitsFor: "这个任务停下吗？" },
    gist: { text: "等你决定要不要继续。", at: "", reportSeq: 1 },
    lastReport: { taskId: "t1", state: "progress" as const, summary: "I've paused as asked.", questions: [], evidence: [] },
  };
  const line = renderTasks([card]);
  expect(line).toContain("needs_you");
  expect(line).toContain("等你决定要不要继续。");
  expect(line).not.toContain("I've paused as asked.");
  // A task whose attention is done but whose truth is needs-you (a PR ready to merge) stays
  // open for the partner, never listed among the recently finished.
  const ready = { ...card, attention: "done" as const, truth: { state: "needs_you" as const, waitsFor: "#11230 可以合并了。" } };
  expect(renderTasks([ready])).toContain("#11230 可以合并了。");
  // A second holder of the same PR is one fact on the holder's row, never a second task.
  const holder = { ...card, taskId: "h1", title: "PR holder", holders: [{ role: "author" as const, taskId: "t1" }] };
  const other = { ...card, taskId: "t2", title: "The same PR", heldUnder: { ref: "x/y#1", taskId: "h1" } };
  const both = renderTasks([holder, other]);
  expect(both).toContain("PR holder");
  expect(both).not.toContain("The same PR");
  expect(both).toContain("also holds it: author task t1");
});

test("a task that owns an open PR carries the PR's own standing, overriding its stale report", async () => {
  const { renderTasks } = await import("../src/index.ts");
  const card = {
    taskId: "t1",
    persona: "default",
    title: "graph_error_response_tests 偶发丢失日志里的 cause",
    project: "",
    place: { kind: "repo" as const, device: "local", repoPath: "/root/dev/mem", branch: "ducter/fix" },
    harness: "claude-code",
    attention: "working" as const,
    residency: "warm" as const,
    openedAt: "",
    updatedAt: "",
    truth: { state: "stopped" as const },
    lastReport: { taskId: "t1", state: "progress" as const, summary: "修复的 PR #10847 现在 CI 全部通过了，只差一位评审批准，之后合并机器人会合并它。", questions: [], evidence: [] },
    prs: [
      {
        pr: "nowledge-co/mem#10847",
        url: "https://github.com/nowledge-co/mem/pull/10847",
        state: "open" as const,
        at: "2026-11-23T00:00:00Z",
        standing: {
          at: "2026-11-23T00:00:00Z",
          head: "4b52ac6",
          changes: [{ id: "1", by: "hawkingrei", at: "2026-11-22T03:17:00Z", on: "4b52ac6", text: "still reaches the shared graph error response" }],
          checks: { total: 10, passed: 9, failed: [], pending: ["tide"] },
          merge: "blocked",
        },
      },
    ],
  };
  const line = renderTasks([card]);
  // The PR's standing is on the line as facts, in place of the stale report.
  expect(line).toContain("PR nowledge-co/mem#10847");
  expect(line).toContain("changes requested by hawkingrei 2026-11-22 03:17");
  expect(line).toContain("checks 9/10 passed");
  expect(line).toContain("pending: tide");
  expect(line).toContain("not mergeable (blocked)");
  // The stale report is overridden, never shown beside it.
  expect(line).not.toContain("只差一位评审批准");
  expect(line).not.toContain("CI 全部通过");
  // A merged PR carries no standing: the report stays.
  const merged = { ...card, prs: [{ ...card.prs[0]!, state: "merged" as const }] };
  expect(renderTasks([merged])).toContain("只差一位评审批准");
});

