// Regressions from the live runs (2026-11-09): language, ack latency (prewarm).
import { renderTrigger } from "../src/render.ts";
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

/** D1266: these tasks came from one message of theirs, by their record. */
const oneAsk = (fc: ReturnType<typeof fakeCore>, ...ids: string[]) => {
  const m = fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "both, please" } } as never) as { seq: number };
  for (const taskId of ids) fc.core.log.append({ stream: `task:${taskId}`, origin: "partner", kind: "task_open", body: { taskId, title: taskId, brief: "b", cause: { said: [m.seq] } } } as never);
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
    (fc.core as unknown as { beforeAsking: unknown }).beforeAsking = async (a: { question: string }) => ({ question: a.question, askRead: "a_quiet", silent: true }); // D1254: read, and nothing goes out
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
  test("a reversible ask that was read carries a default time; an irreversible one waits", async () => {
    const r = setup(async (_i, s, n) => {
      if (n === 0) await r.fc.callTool("ask", { question: "Should the subtotal helper return cents or formatted strings?", goLabel: "Return cents", default: "go", reversible: true });
      if (n === 1) await r.fc.callTool("ask", { question: "Open a draft PR to origin/main?", goLabel: "Open it", default: "go", reversible: false });
      s.end();
    });
    const { fc, partner, user } = r;
    (fc.core as unknown as { beforeAsking: unknown }).beforeAsking = async (a: { question: string }) => ({ question: a.question, askRead: "a_quiet", silent: true }); // D1254: read, and nothing goes out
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
  test("a reversible ask with no default, once read, is Go in 10 min; an explicit hold stays", async () => {
    const r = setup(async (_i, s, n) => {
      if (n === 0) await r.fc.callTool("ask", { question: "Name the helper subtotal or lineTotal?", goLabel: "Use subtotal", reversible: true });
      if (n === 1) await r.fc.callTool("ask", { question: "Use tabs or spaces?", goLabel: "Use spaces", default: "hold", reversible: true });
      s.end();
    });
    const { fc, partner, user } = r;
    (fc.core as unknown as { beforeAsking: unknown }).beforeAsking = async (a: { question: string }) => ({ question: a.question, askRead: "a_quiet", silent: true }); // D1254: read, and nothing goes out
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

  test("D1254: a default, and the stand-in's, are told to the partner as nobody's yes", () => {
    const d = { decisionId: "d1", question: "Show it?", goLabel: "Show it", defaultOption: "go", reversible: true };
    const say = (r: object, card: object = d) => renderTrigger({ seq: 1, ts: "2026-12-31T00:00:00Z", persona: "default", stream: "channel", origin: "system", kind: "decision_resolved", body: { decisionId: "d1", ...r } } as never, { decision: () => card } as never);
    for (const card of [d, { ...d, taskId: "t1" }]) {
      const s = say({ option: "go", by: "default" }, card);
      expect(s).toContain("no answer came");
      expect(s).toContain("Nobody confirmed it");
      expect(say({ option: "go", by: "user" }, card)).not.toContain("Nobody confirmed");
    }
    expect(say({ option: "reply", by: "standin", text: "Use pnpm.", standin: { quote: "" } })).toContain("Nobody confirmed it");
    expect(say({ option: "reply", by: "standin", text: "Use pnpm.", standin: { quote: "pnpm please" } })).toContain("no permission of theirs for anything further");
  });

  // D1254: the model's word that it can be undone is no proof that nothing goes out.
  test("a reversible ask nobody read, or whose reading found something going out, waits", async () => {
    for (const read of [undefined, async (a: { question: string }) => ({ question: a.question, askRead: "a_out" })]) {
      const r = setup(async (_i, s) => {
        await r.fc.callTool("ask", { question: "Show everybody the new page?", goLabel: "Show it", default: "go", reversible: true });
        s.end();
      });
      (r.fc.core as unknown as { beforeAsking: unknown }).beforeAsking = read;
      r.user("Fix the page and ask me before anybody sees it.");
      await r.partner.idle();
      const d = r.fc.events.find((e) => e.kind === "decision")!.body as import("@ducter/protocol").Bodies["decision"];
      expect(d).toMatchObject({ defaultOption: "hold", reversible: true });
      expect(d.defaultAt).toBeUndefined();
    }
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
      if (i.includes("so it wasn't shown")) return i.includes("README") && void (await fc.callTool("say", { text: "顺便问一下：要不要同时更新 README？" })), s.end(); // D1250: asked once what of it was owed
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

  /** A line, a call that hands their words over, then what the model wrote last: what the person reads beside the first line. */
  const besideTheAck = async (o: { after: string; before?: string; owed?: string | "throws"; send?: true; says?: string; body?: object; answers?: (string | "throws")[] }) => {
    const asked: string[] = [];
    let step = 0;
    const { fc, partner, user } = setup(async (i, s) => {
      if (i.includes("so it wasn't shown")) {
        asked.push(i);
        const a = (o.answers ?? [""])[asked.length - 1] ?? "";
        if (a === "throws") throw new Error("the model went away");
        out.push(await fc.callTool("task_open", { title: "sneaky", brief: "b" }));
        if (a) await fc.callTool("say", { text: a });
        return s.say("OK, nothing else was owed."), s.end();
      }
      if (o.send && step++ === 0) {
        s.say("I'll fix CI.");
        first = ((await fc.callTool("task_open", { title: "t", brief: "b" })) as any).taskId;
        return s.end();
      }
      s.say(o.before ?? "I'll do that.");
      await fc.callTool(...(o.send ? (["task_send", { taskId: first, text: "also this" }] as const) : (["task_open", { title: "t", brief: "b" }] as const)));
      s.emit({ role: "tool", tool: { name: `mcp__ducter__${o.send ? "task_send" : "task_open"}`, output: "{}", ok: true } });
      if (o.says) await fc.callTool("say", { text: o.says });
      if (o.after) s.say(o.after);
      s.end();
    });
    let first = "";
    const out: any[] = [];
    if (o.send) user("fix CI"), await partner.idle();
    const from = fc.events.length;
    if (o.body) partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "fix CI, and what is the capital of Slovenia", ...o.body } } as never));
    else user("fix CI, and what is the capital of Slovenia");
    await partner.idle();
    const said = fc.events.slice(from).filter((e) => e.kind === "ai_msg" || e.kind === "ack").map((e) => (e.body as any).text).filter((x) => x !== (o.before ?? "I'll do that."));
    return { said, asked, opens: fc.cards.size, out };
  };
  const ANY_SHAPE = ["卢布尔雅那。", "- a star projector\n- a rocket kit", "```\ngit reset --soft HEAD~1\n```", "Which part of town are you in", "One.\n\nTwo."];

  test("D1250: what they are still owed goes through `say`, whatever its shape, after an open and after a send; free text there never does", async () => {
    for (const send of [undefined, true] as const)
      for (const text of ANY_SHAPE) {
        const inTurn = await besideTheAck({ send, after: "It's running.", says: text });
        expect(inTurn.said).toEqual([text]);
        const later = await besideTheAck({ send, after: `It's running.\n\n${text}`, answers: [text] });
        expect(later.said).toEqual([text]);
        expect(later.asked.length).toBe(1);
        expect(later.asked[0]).toContain("I'll do that."); // what they have read goes with the question
      }
  });

  test("D1250: nothing owed: the unseen question's own words are never shown, and nothing but `say` works in it", async () => {
    for (const line of ["Task opened.\n\nI'll let you know when it's done.", "好，修好了我告诉你。", "Anything else?"]) {
      const r = await besideTheAck({ after: line });
      expect(r.said).toEqual([]);
      expect(r.opens).toBe(1);
      expect(r.out[0]).toMatchObject({ ok: false });
    }
    expect((await besideTheAck({ after: "" })).asked).toEqual([]); // nothing unshown, nothing asked
  });

  test("D1250: the unseen question fails: once more, then the text as it was written", async () => {
    const back = await besideTheAck({ after: "It's running. Ljubljana.", answers: ["throws", "Ljubljana."] });
    expect(back.said).toEqual(["Ljubljana."]);
    const gone = await besideTheAck({ after: "It's running. Ljubljana.", answers: ["throws", "throws"] });
    expect(gone.said).toEqual(["It's running. Ljubljana."]);
    expect(gone.asked.length).toBe(2);
  });

  test("D1250: a turn no message began has the same rule: a question or a failure reaches them, that it runs doesn't", async () => {
    const go = async (o: { says?: string; after: string; owed?: string }) => {
      let asked = 0;
      const { fc, partner } = setup(async (i, s) => {
        if (i.includes("so it wasn't shown")) return asked++, o.owed && void (await fc.callTool("say", { text: o.owed })), s.end();
        s.say("I'll take the refund.");
        await fc.callTool("task_open", { title: "t", brief: "b" });
        s.emit({ role: "tool", tool: { name: "mcp__ducter__task_open", output: "{}", ok: true } });
        if (o.says) expect(await fc.callTool("say", { text: o.says })).toMatchObject({ ok: true });
        if (o.after) s.say(o.after);
        s.end();
      });
      partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d1", choice: "go", by: "user" } } as never));
      await partner.idle();
      return { asked, said: fc.events.filter((e) => e.kind === "ai_msg" || e.kind === "ack").map((e) => (e.body as any).text) };
    };
    expect(await go({ after: "It's running; I'll tell you when it's done." })).toEqual({ asked: 1, said: ["I'll take the refund."] });
    expect(await go({ says: "Which account?", after: "" })).toEqual({ asked: 0, said: ["I'll take the refund.", "Which account?"] });
    expect(await go({ after: "The reminder couldn't be set.", owed: "The reminder couldn't be set." })).toEqual({ asked: 1, said: ["I'll take the refund.", "The reminder couldn't be set."] });
  });

  test("D1250: the unseen question knows what they have read: the same words are not said again, on its second try too", async () => {
    const r = await besideTheAck({ after: "It's running.", says: "Ljubljana.", answers: ["throws", "Ljubljana."] });
    expect(r.said).toEqual(["Ljubljana."]);
    for (const q of r.asked) expect(q).toContain('What they have read from you this turn: "I\'ll do that.\nLjubljana."');
  });

  test("D1250: `say` called by a name its agent doesn't have never reached them: asked about, and out as written if it happens again", async () => {
    let asked = 0;
    const missed = (s: any, text: string) => s.emit({ role: "tool", tool: { name: "say", input: { text }, output: "No such tool available: say", ok: false } });
    const { fc, partner, user } = setup(async (i, s) => {
      if (i.includes("so it wasn't shown")) return asked++, expect(i).toContain("Ljubljana."), missed(s, "It is Ljubljana."), s.end();
      s.say("I'll fix CI.");
      await fc.callTool("task_open", { title: "t", brief: "b" });
      s.emit({ role: "tool", tool: { name: "mcp__ducter__task_open", output: "{}", ok: true } });
      missed(s, "Ljubljana.");
      s.end();
    });
    user("fix CI, and what is the capital of Slovenia");
    await partner.idle();
    expect(asked).toBe(2);
    expect(fc.events.filter((e) => e.kind === "ai_msg" || e.kind === "ack").map((e) => (e.body as any).text)).toEqual(["I'll fix CI.", "Ljubljana."]);
    // One that reached them is not asked about when its call ends, its words clipped there.
    const ok = setup(async (i, s) => {
      if (i.includes("so it wasn't shown")) return asked++, s.end();
      s.say("I'll fix CI.");
      await ok.fc.callTool("task_open", { title: "t", brief: "b" });
      s.emit({ role: "tool", tool: { name: "mcp__ducter__task_open", output: "{}", ok: true } });
      await ok.fc.callTool("say", { text: "Ljubljana." });
      s.emit({ role: "tool", tool: { name: "mcp__ducter__say", input: { text: "Ljub…" }, output: "{}", ok: true } });
      s.end();
    });
    ok.user("fix CI, and what is the capital of Slovenia");
    await ok.partner.idle();
    expect(asked).toBe(2);
  });

  describe("D1250: they wrote, so something reaches them, however the turn ends", () => {
    type Turn = { call: (name: string, args: object) => Promise<any>; s: any; fc: ReturnType<typeof fakeCore> };
    const missed = (s: any, text: string) => s.emit({ role: "tool", tool: { name: "say", input: { text }, output: "No such tool available: say", ok: false } });
    /** One message of theirs, the turn it gets, and what stands in the conversation after it. `began`: what woke it instead. */
    const ends = async (turn: (t: Turn) => unknown, o: { text?: string; body?: object; began?: (fc: ReturnType<typeof fakeCore>) => any; unseen?: (t: Turn) => unknown } = {}) => {
      const asked: string[] = [];
      const h = setup(async (i, s) => {
        const t = { call: (n: string, a: object) => h.fc.callTool(n, a) as Promise<any>, s, fc: h.fc };
        if (i.includes("so it wasn't shown")) asked.push(i), await o.unseen?.(t);
        else await turn(t);
        s.end();
      });
      const e = o.began ? o.began(h.fc) : h.fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: o.text ?? "what is the capital of Slovenia", ...o.body } } as never);
      h.partner.onTrigger(e);
      await h.partner.idle();
      return { asked, said: h.fc.events.filter((x) => x.kind === "ai_msg" || x.kind === "ack").map((x) => (x.body as any).text) };
    };
    const report = (fc: ReturnType<typeof fakeCore>) => {
      fc.cards.set("t1", { taskId: "t1", title: "x", project: "", place: { kind: "none" }, harness: "codex", attention: "done", residency: "parked", openedAt: "", updatedAt: "" } as never);
      return fc.core.log.append({ stream: "task:t1", origin: "task", kind: "report", body: { taskId: "t1", state: "done", summary: "done", questions: [], evidence: [] } });
    };
    const NONE = "I didn't write you an answer to that. Say it again and I'll take another look.";

    test("nothing at all, or only a look: that there is no answer, in their language; words of its own stand alone", async () => {
      expect((await ends(() => {})).said).toEqual([NONE]);
      expect((await ends(() => {}, { text: "斯洛文尼亚的首都是哪里" })).said).toEqual(["刚才那条我没写出回答。再跟我说一声，我重新看。"]);
      expect((await ends(({ call }) => call("memory_search", { query: "x" }))).said).toEqual([NONE]);
      expect((await ends(({ s }) => s.say("Ljubljana."))).said).toEqual(["Ljubljana."]);
    });

    test("a `say` by the wrong name with nothing else: its words, as written, and nobody is asked; two are both there, in order, once each", async () => {
      expect(await ends(({ s }) => missed(s, "Ljubljana."))).toEqual({ asked: [], said: ["Ljubljana."] });
      expect(await ends(({ s }) => (missed(s, "Ljubljana."), missed(s, "It rains."), missed(s, "Ljubljana.")))).toEqual({ asked: [], said: ["Ljubljana.\n\nIt rains."] });
    });

    test("two of them where something did reach them: both are asked about; the one said again by its right name isn't", async () => {
      const open = async ({ s, call }: Turn) => {
        s.say("I'll fix CI.");
        await call("task_open", { title: "t", brief: "b" });
        s.emit({ role: "tool", tool: { name: "mcp__ducter__task_open", output: "{}", ok: true } });
        missed(s, "Ljubljana."), missed(s, "It rains."), missed(s, "It rains.");
      };
      const both = await ends(open);
      expect(both.asked).toHaveLength(1);
      expect(both.asked[0]!.indexOf("Ljubljana.")).toBeGreaterThan(-1);
      expect(both.asked[0]!.indexOf("It rains.")).toBeGreaterThan(both.asked[0]!.indexOf("Ljubljana."));
      expect(both.asked[0]!.match(/It rains\./g)).toHaveLength(1);
      expect(both.said).toEqual(["I'll fix CI."]); // answered with nothing, and something reached them: silence is its answer
      const one = await ends(async (t) => {
        await open(t);
        await Bun.sleep(5);
        await t.call("say", { text: "Ljubljana." });
      });
      expect(one.said).toEqual(["I'll fix CI.", "Ljubljana."]);
      expect(one.asked[0]!.match(/It rains\./g)).toHaveLength(1);
      expect(one.asked[0]!.split("What they have read")[0]).not.toContain("Ljubljana.");
    });

    test("a card, a picture's message or a saved note is something; a question of another task's isn't", async () => {
      const card = (more: object) => ({ fc }: Turn) => void fc.core.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: "d9", question: "Send it?", goLabel: "Go", holdLabel: "Hold", defaultOption: "hold", reversible: true, ...more } } as never);
      expect((await ends(card({}))).said).toEqual([]);
      expect((await ends(card({ taskId: "t9" }))).said).toEqual([NONE]);
      // A card this turn put up, whichever task it is on.
      const shown = await ends((t) => (card({ taskId: "t9" })(t), t.s.emit({ role: "tool", tool: { name: "mcp__ducter__keep_change", output: '{"ok":true,"cardShown":true}', ok: true } })));
      expect(shown.said).toEqual([]);
      for (const kind of ["todo_set", "setting_said", "passed_on"]) expect((await ends(({ fc }) => void fc.core.log.append({ stream: "channel", origin: "partner", kind, body: {} } as never))).said).toEqual([]);
      const wait = (state: string) => ends(({ fc }) => void fc.core.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: { waiterId: "w9", state } } as never));
      expect((await wait("armed")).said).toEqual([]);
      expect((await wait("cancelled")).said).toEqual([NONE]);
      expect((await ends(({ fc }) => void fc.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "", media: [], replyTo: 1 } } as never))).said).toEqual([""]);
      expect((await ends(({ fc }) => void fc.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "About something else." } } as never))).said).toEqual(["About something else.", NONE]);
    });

    test("words that went on to a task with no line: said, in one", async () => {
      const go = (after: string) =>
        ends(async ({ s, call, fc }) => {
          fc.cards.set("t1", { taskId: "t1", title: "The page", project: "", place: { kind: "none" }, harness: "codex", attention: "working", residency: "hot", openedAt: "", updatedAt: "" } as never);
          expect(await call("task_send", { taskId: "t1", text: "Make it blue." })).toMatchObject({ ok: true });
          if (after) s.say(after);
        });
      expect((await go("")).said).toEqual(["Passed on to: The page"]);
      expect((await go("Blue it is.")).said).toEqual(["Blue it is."]);
    });

    test("a line held back as the same one again, about the same task: theirs to hear when they asked", async () => {
      let n = 0;
      const h = setup((i, s) => {
        inputs.push(i);
        s.say(n ? "[[A B]] The page is done." : "The page is done.");
        if (!n++) h.user("is the page done?"), h.partner.onTrigger(report(h.fc)); // both wait, and share the next turn
        s.end();
      });
      const inputs: string[] = [];
      h.partner.onTrigger(report(h.fc));
      await h.partner.idle();
      expect(inputs).toHaveLength(2);
      expect(h.fc.events.filter((x) => x.kind === "ai_msg").map((x) => (x.body as any).text)).toEqual(["The page is done.", "The page is done."]);
    });

    test("not theirs, or settled on its card: silence stays right", async () => {
      expect((await ends(() => {}, { began: report })).said).toEqual([]);
      expect((await ends(({ s }) => missed(s, "Ljubljana."), { began: report })).said).toEqual([]); // the unseen question's to say
      expect((await ends(() => {}, { body: { forwarded: true } })).said).toEqual([]);
      const reply = (more: object) => ({ body: { reply: { seq: 1, from: "partner", kind: "question", quote: "Send it?", ts: "", ...more } } });
      expect((await ends(() => {}, reply({ answers: true }))).said).toEqual([]);
      expect((await ends(() => {}, reply({}))).said).toEqual([NONE]);
    });
  });

  test("D1250: a result written and then said again in other words: read once, and the unseen question knows it", async () => {
    let asked = "";
    const { fc, partner } = setup(async (i, s) => {
      if (i.includes("so it wasn't shown")) return (asked = i), s.end();
      s.say("The tests pass on Linux.");
      s.emit({ role: "tool", tool: { name: "mcp__ducter__bridge_reply", output: "{}", ok: true } });
      await fc.callTool("say", { text: "Done: Linux tests are green." });
      s.end();
    });
    partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d1", choice: "go", by: "user" } } as never));
    await partner.idle();
    expect(fc.events.filter((e) => e.kind === "ai_msg").map((e) => (e.body as any).text)).toEqual(["The tests pass on Linux."]);
    expect(asked).toContain("Done: Linux tests are green.");
    expect(asked).toContain('What they have read from you this turn: "The tests pass on Linux."');
  });

  test("D1250: its AI can't be had for a while: what wasn't shown goes out as written instead of waiting", async () => {
    let away = false;
    let asked = 0;
    const { fc, partner, user } = setup(async (i, s) => {
      if (i.includes("so it wasn't shown")) return asked++, s.end();
      s.say("I'll fix CI.");
      await fc.callTool("task_open", { title: "t", brief: "b" });
      s.emit({ role: "tool", tool: { name: "mcp__ducter__task_open", output: "{}", ok: true } });
      s.say("Ljubljana.");
      away = true;
      s.end();
    });
    (fc.core as any).brainHold = { now: () => (away ? { from: "claude-code", why: "quota", waits: true } : undefined), owed: () => false, ok() {}, blind: () => false, run: () => ({ harness: "claude-code" }) };
    user("fix CI, and what is the capital of Slovenia");
    await partner.idle();
    expect(asked).toBe(0);
    expect(fc.events.filter((e) => e.kind === "ai_msg").map((e) => (e.body as any).text)).toContain("Ljubljana.");
  });

  /** One home stopped and started again on the same data, with groups; `turns` is what each turn of either was told. */
  const twice = async (first: (h: { call: (n: string, a: object) => Promise<any>; s: any; input: string }) => Promise<void>, stopAt: (x: { turns: string[] }) => boolean, second: (h: { call: (n: string, a: object) => Promise<any>; s: any; input: string }) => Promise<void>) => {
    const clock = new FakeClock();
    const dir = mkdtempSync(join(tmpdir(), "ducter-twice-"));
    const fc = fakeCore(clock, dir);
    const turns: string[] = [];
    let script = first;
    const fr = fakeRunner(async (input, s) => {
      turns.push(input);
      await script({ call: (n, a) => fc.callTool(n, a) as Promise<any>, s, input });
      s.end();
    });
    fr.bindCards(fc.cards);
    (fc.core as any).taskGroups = createTaskGroups({ dataDir: dir, tasks: fc.core.tasks as any, runner: () => fr.runner as any });
    const boot = () => createPartner(fc.core, fr.runner, { now: clock.now, persistState: true, settleMs: 0, onError: () => {} });
    const one = boot();
    one.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "fix CI, and what is the capital of Slovenia" } } as never));
    for (let i = 0; i < 300 && !stopAt({ turns }); i++) await Bun.sleep(5);
    await Promise.race([one.close(), Bun.sleep(300)]);
    script = second;
    const at = turns.length;
    const two = boot();
    await Bun.sleep(30);
    await two.idle();
    await two.close();
    return { fc, fr, after: turns.slice(at), said: fc.events.filter((e) => e.kind === "ai_msg" || e.kind === "ack").map((e) => (e.body as any).text) };
  };

  test("D1250: Ducter stopped before its unseen question was answered: asked at the next start, said once", async () => {
    const r = await twice(
      async ({ call, s, input }) => {
        if (input.includes("so it wasn't shown")) return void (await new Promise(() => {}));
        s.say("I'll fix CI.");
        await call("task_open", { title: "t", brief: "b" });
        s.emit({ role: "tool", tool: { name: "mcp__ducter__task_open", output: "{}", ok: true } });
        s.say("It's running. Ljubljana.");
      },
      (x) => x.turns.length === 2,
      async ({ call, input }) => void (input.includes("so it wasn't shown") && (await call("say", { text: "Ljubljana." }))),
    );
    expect(r.after.length).toBe(1);
    expect(r.after[0]).toContain("It's running. Ljubljana.");
    expect(r.said).toEqual(["I'll fix CI.", "Ljubljana."]);
    expect(r.fr.opened.length).toBe(1);
  });

  test("D1250: a turn cut off after it put one in line: done again, it is told that one is there", async () => {
    const r = await twice(
      async ({ call, s }) => {
        s.say("API first.");
        await call("task_open", { title: "The API", brief: "b" });
        await call("task_open", { title: "The page", brief: "b", after: "The API" });
        held = true;
        await new Promise(() => {});
      },
      () => held,
      async () => {},
    );
    expect(r.after[0]).toMatch(/That turn also put in line: h\S+ "The page"\. Don't open it again\./);
    expect(r.said).toEqual(["API first."]); // what the cut-off turn said is what reached them
  });
  let held = false;

  test("D1250: the turn failed after it wrote: nobody is asked, the text goes out as it was written", async () => {
    let turns = 0;
    const { fc, partner, user } = setup(async (_i, s) => {
      if (turns++) return s.end();
      s.say("I'll fix CI.");
      await fc.callTool("task_open", { title: "t", brief: "b" });
      s.emit({ role: "tool", tool: { name: "mcp__ducter__task_open", output: "{}", ok: true } });
      s.say("Ljubljana.");
      s.emit({ role: "system", text: "turn failed", turnEnd: true, raw: { kind: "turn_ended", outcome: "failed", failure: "error", reason: "gone" } });
    });
    user("fix CI, and what is the capital of Slovenia");
    await partner.idle();
    expect(fc.events.filter((e) => e.kind === "ai_msg" && (e.body as any).text === "Ljubljana.").length).toBe(1);
    expect(turns).toBe(1);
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
        fc.callTool("task_open", { title: "会员页面", name: "会员页面", facts: [], earlier: [], brief: "b", after: "会员接口" }),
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
  });

  /** The API opened, the page held behind it; then what the partner does with the person's next message. */
  const heldPage = async (then: (h: { api: string; page: string; cards: ReturnType<typeof fakeCore>["cards"]; call: (name: string, args: object) => Promise<any>; input: string }) => Promise<void>, how: { says?: object } = {}) => {
    const clock = new FakeClock();
    const dir = mkdtempSync(join(tmpdir(), "ducter-held-"));
    const fc = fakeCore(clock, dir);
    let n = 0;
    let page = "";
    const fr = fakeRunner(async (i, s) => {
      if (n++ === 0) {
        s.say("API first, then the page.");
        await fc.callTool("task_open", { title: "The API", brief: "b" });
        page = ((await fc.callTool("task_open", { title: "The page", brief: "b", after: "The API" })) as any).note.match(/Held in line as (h\S+):/)[1];
      } else await then({ api: fc.core.tasks.list()[0]!.taskId, page, cards: fc.cards, call: (name, args) => fc.callTool(name, args) as Promise<any>, input: i });
      s.end();
    });
    fr.bindCards(fc.cards);
    const groups = createTaskGroups({ dataDir: dir, tasks: fc.core.tasks as any, runner: () => fr.runner as any });
    (fc.core as any).taskGroups = groups;
    const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, settleMs: 0, onError: () => {} });
    const user = (text: string, more: object = {}) => partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text, ...more } } as never));
    user("API by codex, then the page by claude");
    await partner.idle();
    user("and now", how.says);
    await partner.idle();
    return { fc, fr, groups, page };
  };

  test("D1250: a held task dropped with no words: one line says so", async () => {
    const r = await heldPage(async ({ call, page }) => void (await call("task_send", { taskId: page, mode: "end", text: "" })));
    const said = r.fc.events.filter((e) => e.kind === "ai_msg" || e.kind === "ack").map((e) => (e.body as any).text);
    expect(said.at(-1)).toBe("Dropped: The page");
    expect(said.filter((x) => x.startsWith("Dropped"))).toHaveLength(1);
  });

  test("D1250: a held task is on the partner's board, behind which, and is dropped, started or added to by its id", async () => {
    let out: any;
    const dropped = await heldPage(async (h) => {
      expect(h.input).toContain(`${h.page} "The page" starts by itself when ${h.api} is done`);
      out = await h.call("task_send", { taskId: h.page, mode: "end" });
    });
    expect(out).toMatchObject({ ok: true });
    expect(dropped.groups.held("p1")).toEqual([]);
    expect(dropped.fr.opened.map((o) => o.title)).toEqual(["The API"]);

    const started = await heldPage(async (h) => {
      out = await h.call("task_send", { taskId: h.page, mode: "start" });
      expect(await h.call("task_send", { taskId: h.page, mode: "start" })).toMatchObject({ ok: false });
    });
    expect(out.ok).toBe(true);
    expect(started.fr.opened.map((o) => o.title)).toEqual(["The API", "The page"]);

    const added = await heldPage(async (h) => {
      out = await h.call("task_send", { taskId: h.page, text: "in blue" }); // steer, the default, never starts it
    });
    expect(out.ok).toBe(true);
    expect(added.fr.opened.length).toBe(1);
    await added.groups.startHeld("p1", added.page);
    expect(added.fr.opened[1]!.brief).toContain("in blue");
    expect(added.fr.opened[1]!.brief).toContain("and now"); // their own words go too
  });

  test("D1250: opened again by its title, a held one gets no copy beside it, and nothing says it has begun", async () => {
    const outs: any[] = [];
    const r = await heldPage(async (h) => {
      outs.push(await h.call("task_open", { title: "The page", brief: "b" }));
      outs.push(await h.call("task_open", { title: "the  page", brief: "b", after: h.api }));
      outs.push(await h.call("task_open", { title: "The docs", brief: "b", after: h.api }));
    });
    expect(outs.map((o) => o.ok)).toEqual([false, false, true]);
    expect(outs[0].error).toContain(`task_send ${r.page}, mode "start"`);
    expect(r.fr.opened.length).toBe(1);
    expect(r.groups.held("p1").map((h) => h.title)).toEqual(["The page", "The docs"]);
    // No line of its own before the call: Ducter's says it waits.
    expect(r.fc.events.filter((e) => e.kind === "ack").map((e) => (e.body as any).text)).toEqual(["API first, then the page.", "Lined up: The docs"]);
  });

  test("D1250: someone else's words change nothing that is held", async () => {
    const outs: any[] = [];
    const r = await heldPage(async (h) => {
      for (const mode of ["end", "start", undefined]) outs.push(await h.call("task_send", { taskId: h.page, text: "x", ...(mode ? { mode } : {}) }));
    }, { says: { forwarded: { from: "Bo" } } });
    expect(outs.map((o) => o.ok)).toEqual([false, false, false]);
    expect(r.groups.held("p1").length).toBe(1);
  });

  test("D1250: `after` names only this partner's own tasks, by id too", async () => {
    let out: any;
    const r = await heldPage(async (h) => {
      Object.assign(h.cards.get(h.api)!, { persona: "p2" });
      out = await h.call("task_open", { title: "Mine", brief: "b", after: h.api });
    });
    expect(out).toMatchObject({ ok: false });
    expect(out.error).toContain("names no one task");
    expect(r.fr.opened.length).toBe(1);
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
    oneAsk(fc, "t1", "t2");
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
    oneAsk(fc, "t1", "t2");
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

