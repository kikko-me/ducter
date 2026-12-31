// D1266 (design/context.md, "One turn, several separate things"): the person's words go only to the task they are
// for, by what the call names, and each message of the partner's is about one thing. Never everything "to be safe".
import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies, LogEvent } from "../../protocol/src/index.ts";
import { createAsks } from "../../core/src/asks.ts";
import { heardBy } from "../src/own-words.ts";
import { partsOf, mattersOf, saidOnce, type Matter } from "../src/matters.ts";
import { createPartner } from "../src/partner.ts";
import { questionsLine } from "../src/render.ts";
import { FakeClock, fakeCore, fakeRunner, type FakeSession, type Script } from "./fakes.ts";

const FLIGHT = "帮我查一下机票改签要多少钱";
const LAMP = "阳台的灯坏了，找个能换的型号";
type Out = { ok: boolean; error?: string; taskId?: string };

function setup(script: Script) {
  const clock = new FakeClock();
  const fc = fakeCore(clock, mkdtempSync(join(tmpdir(), "ducter-matters-")));
  (fc.core as { asks?: unknown }).asks = createAsks({ log: fc.core.log, tasks: fc.core.tasks });
  const fr = fakeRunner(script);
  // As the runner does: what started it is on its record.
  const open = fr.runner.openTask;
  fr.runner.openTask = async (input) => {
    const card = await open(input);
    const f = input.goalFrom as { turn?: number[]; said?: number[] } | undefined;
    fc.core.log.append({ stream: `task:${card.taskId}`, origin: "partner", kind: "task_open", body: { taskId: card.taskId, title: input.title, brief: input.brief, cause: f?.said ? { said: f.said } : { turn: f?.turn ?? [] } } } as never);
    return card;
  };
  fr.bindCards(fc.cards);
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, onError: () => {} });
  const put = (e: object) => fc.core.log.append({ stream: "channel", ...e } as never) as LogEvent;
  const user = (text: string, more: object = {}) => ((e) => (partner.onTrigger(e), e.seq))(put({ origin: "user", kind: "user_msg", body: { text, ...more } }));
  const report = (taskId: string, summary: string, state = "done") => ((e) => (partner.onTrigger(e), e.seq))(put({ origin: "task", kind: "report", body: { taskId, state, summary, questions: [], evidence: [] } }));
  const call = (name: string, args: object) => fc.callTool(name, args) as Promise<Out>;
  const seq = (text: string) => fc.events.find((e) => e.kind === "user_msg" && (e.body as { text: string }).text === text)!.seq;
  const said = () => fc.events.filter((e) => e.origin === "partner" && (e.kind === "ai_msg" || e.kind === "ack") && (e.body as Bodies["ai_msg"]).text !== "在。").map((e) => ((b) => ({ text: b.text, to: b.replyTo, about: b.aboutTask }))(e.body as Bodies["ai_msg"]));
  return { fc, fr, partner, user, report, call, seq, said };
}
/** What a brief or a note holds of the two. */
const has = (s: string | undefined) => `${s?.includes(FLIGHT) ? "flight" : ""}${s?.includes(LAMP) ? "lamp" : ""}`;
/** Two messages that come while it answers another, so one turn reads both. */
const both = (s: ReturnType<typeof setup>) => (s.user("在吗"), s.user(FLIGHT), s.user(LAMP), s.partner.idle());

test("two messages, each task names its own: it gets that one alone, whatever its asks say", async () => {
  for (const asks of [[], ["查机票改签费用"]]) {
    const s = setup(async (_i, x, n) => {
      if (n === 1) {
        await s.call("task_open", { for: ["A"], title: "机票改签", place: { kind: "none" }, asks, facts: ["f"] });
        await s.call("task_open", { for: ["B"], title: "阳台灯", place: { kind: "none" }, asks, facts: ["g"] });
      }
      x.end();
    });
    await both(s);
    expect(s.fr.opened.map((o) => has(o.brief))).toEqual(["flight", "lamp"]);
    expect(s.fr.opened.map((o) => o.goalFrom as object)).toEqual([{ turn: [s.seq(FLIGHT)], said: [s.seq(FLIGHT)] }, { turn: [s.seq(LAMP)], said: [s.seq(LAMP)] }]);
  }
});

test("two messages and a call that names neither, or one there isn't: it comes back at once with which there are; nothing opens or goes", async () => {
  const got: Out[] = [];
  const s = setup(async (_i, x, n) => {
    if (n === 0) await s.call("task_open", { title: "旧的", place: { kind: "none" }, asks: [], facts: ["f"] });
    if (n === 1) {
      got.push(await s.call("task_open", { title: "机票改签", place: { kind: "none" }, asks: [], facts: ["f"] }));
      got.push(await s.call("task_open", { for: ["C"], title: "机票改签", place: { kind: "none" }, asks: ["改签"], facts: ["f"] }));
      got.push(await s.call("task_send", { taskId: "t1", text: "" }));
    }
    x.end();
  });
  await both(s);
  expect(got.map((g) => [g.ok, g.error!.includes(`A: their message "${FLIGHT}"`), g.error!.includes(`B: their message "${LAMP}"`)])).toEqual([[false, true, true], [false, true, true], [false, true, true]]);
  expect(got[1]!.error).toContain("there is no C");
  expect([s.fr.opened.length, s.fr.sent.length]).toEqual([1, 0]);
});

test("one message for two tasks: each hears which part of it isn't its own, by the parts named, else by what the other is called", async () => {
  const s = setup(async (_i, x, n) => {
    if (n === 1) {
      await s.call("task_open", { for: ["A"], title: "改签", place: { kind: "none" }, asks: [] });
      await s.call("task_open", { for: ["A"], title: "行李", place: { kind: "none" }, asks: [] });
      await s.call("task_open", { for: ["A"], title: "座位", place: { kind: "none" }, asks: ["靠窗的座位"] });
      await s.call("task_open", { for: ["B"], title: "灯", place: { kind: "none" }, asks: [] });
    }
    x.end();
  });
  await both(s);
  const elsewhere = (t: string | undefined) => /taken care of elsewhere: (.*?)\. Leave/.exec(t ?? "")?.[1];
  expect(s.fr.opened.map((o) => elsewhere(o.brief))).toEqual([undefined, '"改签"', undefined, undefined]);
  expect(s.fr.opened[2]!.brief).toContain("1. 靠窗的座位");
  expect(s.fr.sent.map((x) => [x.taskId, elsewhere(x.text)])).toEqual([["t1", '"行李"'], ["t1", '"靠窗的座位"'], ["t2", '"靠窗的座位"']]);
});

test("a message cut to each task's own part, or a reply that is another's: neither hears of the other's; one that had it whole does", async () => {
  const elsewhere = (t: string | undefined) => /taken care of elsewhere: (.*?)\. Leave/.exec(t ?? "")?.[1];
  const run = async (say: (s: ReturnType<typeof setup>) => void, act: (s: ReturnType<typeof setup>) => Promise<unknown>) => {
    const s = setup(async (_i, x, n) => {
      if (n === 0) for (const title of ["机票", "灯"]) await s.call("task_open", { title, place: { kind: "none" }, asks: [], facts: ["f"] });
      if (n === 2) await act(s);
      x.end();
    });
    s.user("两件事"), await s.partner.idle();
    const before = s.fr.sent.length;
    s.user("在吗"), say(s), await s.partner.idle();
    return s.fr.sent.slice(before).map((x) => [x.taskId, elsewhere(x.text)]);
  };
  const quotes = [{ seq: 1, quote: "机票 300 元", note: "靠窗", taskIds: ["t1"] }, { seq: 2, quote: "灯是 E27", note: "暖光", taskIds: ["t2"] }];
  const toBoth = async (s: ReturnType<typeof setup>) => (await s.call("task_send", { taskId: "t1", text: "a" }), await s.call("task_send", { taskId: "t2", text: "b" }));
  expect(await run((s) => s.user("", { quotes }), toBoth)).toEqual([["t1", undefined], ["t2", undefined]]);
  // Two replies read in one turn: each task hears its own, a task of neither hears both.
  const reply = (seq: number, id: string) => ({ seq, kind: "user_msg", origin: "user", body: { text: "改一下", reply: { seq: 1, taskIds: [id] } } }) as unknown as LogEvent;
  expect(["t1", "t2", "t3"].map((id) => heardBy([reply(5, "t1"), reply(6, "t2")], id).open)).toEqual([[5], [6], [5, 6]]);
  // Words with the quotes are read by both: either may be the other's.
  expect(await run((s) => s.user("也看看行李", { quotes }), toBoth)).toEqual([["t1", undefined], ["t2", '"机票"'], ["t1", '"灯"']]);
  // A new task has the message whole: it hears whose the rest is. The one that had only its part hears nothing.
  const s = await run((s) => s.user("", { quotes }), async (s) => (await s.call("task_send", { taskId: "t1", text: "a" }), await s.call("task_open", { title: "新的", place: { kind: "none" }, asks: [], facts: ["f"] }), expect(elsewhere(s.fr.opened[2]!.brief)).toBe('"机票"')));
  expect(s).toEqual([["t1", undefined]]);
});

test("a task's news and an unrelated message in one turn: the task hears the message only when the call names it", async () => {
  let turn = 0;
  const s = setup(async (i, x, n) => {
    if (n === 0) await s.call("task_open", { title: "机票", place: { kind: "none" }, asks: [], facts: ["f"] });
    if (i.includes(LAMP)) {
      turn = n;
      expect(i).toContain(`[A] [user] ${LAMP}`);
      expect((await s.call("task_send", { taskId: "t1", text: "go on with step two" })).ok).toBe(false);
      expect((await s.call("task_send", { for: ["B"], taskId: "t1", text: "go on with step two" })).ok).toBe(true);
      expect((await s.call("task_open", { for: ["B"], title: "follow-up", place: { kind: "none" }, asks: [], facts: ["from the report"] })).ok).toBe(true);
    }
    x.end();
  });
  s.user("机票的事");
  await s.partner.idle();
  s.user("在吗");
  s.user(LAMP);
  s.report("t1", "step one is over", "blocked");
  await s.partner.idle();
  expect(turn).toBeGreaterThan(0);
  expect(s.fr.sent.map((x) => has(x.text))).toEqual([""]);
  expect([has(s.fr.opened[1]!.brief), "said" in (s.fr.opened[1]!.goalFrom as object)]).toEqual(["", false]);
});

test("earlier words that two messages have: both come back to choose from, and the chosen one goes", async () => {
  const got: Out[] = [];
  const s = setup(async (_i, x, n) => {
    if (n === 2) {
      got.push(await s.call("task_open", { title: "机票", place: { kind: "none" }, asks: [], earlier: ["按上次那个办"] }));
      got.push(await s.call("task_open", { title: "机票", place: { kind: "none" }, asks: [], earlier: [`seq:${s.seq("机票：按上次那个办，靠窗")}`] }));
    }
    x.end();
  });
  for (const m of ["机票：按上次那个办，靠窗", "灯：按上次那个办，暖光", "机票那件去办吧"]) s.user(m), await s.partner.idle();
  expect([got[0]!.ok, got[0]!.error!.includes("靠窗"), got[0]!.error!.includes("暖光")]).toEqual([false, true, true]);
  expect(s.fr.opened.map((o) => [o.brief.includes("靠窗"), o.brief.includes("暖光")])).toEqual([[true, false]]);
});

const twoAnswers = async (write: (x: FakeSession, n: number) => void) => {
  const s = setup((_i, x, n) => (n ? write(x, n) : x.say("在。"), x.end()));
  await both(s);
  return s;
};

test("one block about two things becomes two messages, each under its own", async () => {
  const s = await twoAnswers((x, n) => n === 1 && x.say("[[A]] 改签大约 300 元。\n\n[[B]] 灯是 E27 口的。"));
  expect(s.said()).toEqual([{ text: "改签大约 300 元。", to: s.seq(FLIGHT), about: undefined }, { text: "灯是 E27 口的。", to: s.seq(LAMP), about: undefined }]);
});

test("a line that says neither, or both as one, is written again once, unseen; still unclear, it goes out claiming nothing", async () => {
  const again = await twoAnswers((x, n) => x.say(n === 1 ? "改签大约 300 元，灯是 E27 口的。" : "[[A]] 改签大约 300 元。\n[[B]] 灯是 E27 口的。"));
  expect(again.said().map((m) => [m.text, m.to])).toEqual([["改签大约 300 元。", again.seq(FLIGHT)], ["灯是 E27 口的。", again.seq(LAMP)]]);
  const never = await twoAnswers((x) => x.say("改签大约 300 元，灯是 E27 口的。"));
  expect(never.said()).toEqual([{ text: "改签大约 300 元，灯是 E27 口的。", to: undefined, about: undefined }]);
});

test("two messages of theirs that are one ask share one answer; the news of two asks never does", async () => {
  const one = await twoAnswers((x, n) => n === 1 && x.say("[[A B]] 都办好了。"));
  expect(one.said().map((m) => m.text)).toEqual(["都办好了。"]);
});

const ev = (seq: number, kind: string, body: object, origin = "user") => ({ seq, kind, origin, body, ts: "", stream: "channel", persona: "p" }) as unknown as LogEvent;
const shape = (ms: Matter[]) => ms.map((m) => `${m.id}:${m.events.map((e) => e.seq).join("+")}`);
const asks: Record<string, string[]> = { t1: ["said:1"], t2: ["said:1"], t3: ["said:2"], t4: ["routine:r"] };
const facts = { asksOf: (id: string) => asks[id] ?? [`task:${id}`], taskOfCard: (id: string) => (id === "card" ? "t1" : undefined) };

test("what is one thing comes from the record: several tasks of one ask are one, two asks are two, a reply goes with its task", () => {
  const rep = (seq: number, taskId: string) => ev(seq, "report", { taskId, state: "done" }, "task");
  expect(shape(mattersOf([rep(10, "t1"), rep(11, "t2")], facts))).toEqual(["A:10+11"]);
  expect(shape(mattersOf([rep(10, "t1"), rep(11, "t3")], facts))).toEqual(["A:10", "B:11"]);
  expect(shape(mattersOf([rep(10, "t1"), ev(12, "user_msg", { text: "x" })], facts))).toEqual(["A:12", "B:10"]);
  expect(shape(mattersOf([rep(10, "t1"), ev(12, "user_msg", { text: "x", reply: { taskIds: ["t2"] } })], facts))).toEqual(["A:10+12"]);
  expect(shape(mattersOf([ev(1, "user_msg", { text: "x" }), rep(10, "t1")], facts))).toEqual(["A:1+10"]);
  expect(shape(mattersOf([ev(13, "decision_resolved", { decisionId: "card" }), rep(10, "t2")], facts))).toEqual(["A:13+10"]);
  expect(shape(mattersOf([rep(10, "t9"), ev(14, "decision_resolved", { decisionId: "own" })], facts))).toEqual(["A:14", "B:10"]);
});

test("a message apart by its marks: the person's first, one part a thing, and nothing said twice in it", () => {
  const ms = mattersOf([ev(1, "user_msg", { text: "x" }), ev(2, "report", { taskId: "t9" }, "task")], facts);
  expect(partsOf("[[B]] news\n[[A]] answer\n[[B]] more", ms)).toEqual([{ ids: ["A"], text: "answer" }, { ids: ["B"], text: "news\n\nmore" }]);
  expect(partsOf("no mark", ms)).toEqual([{ ids: [], text: "no mark" }]);
  // A link of theirs inside a line stays; an old turn's mark at its head goes.
  expect(partsOf("see [[AI]] notes", [])).toEqual([{ ids: [], text: "see [[AI]] notes" }]);
  expect(partsOf("[[B]] hello", [])).toEqual([{ ids: [], text: "hello" }]);
  const p = "The page is live and the old links lead to the new address now.";
  expect(saidOnce(`${p}\n\nOne more thing.\n\n${p}`)).toBe(`${p}\n\nOne more thing.`);
});

test("both lines written before both calls: each is the first line of its own task, and nobody hears it twice", async () => {
  const s = setup(async (_i, x, n) => {
    if (n === 0) x.say("在。");
    if (n === 1) {
      x.say("[[A]] 好，我去查改签的费用。\n\n[[B]] 我来找灯的型号。");
      await s.call("task_open", { for: ["B"], title: "阳台灯", place: { kind: "none" }, asks: [], facts: ["g"] });
      await s.call("task_open", { for: ["A"], title: "机票改签", place: { kind: "none" }, asks: [], facts: ["f"] });
    }
    x.end();
  });
  await both(s);
  expect(s.said().map(({ text, to }) => ({ text, to }))).toEqual([
    { text: "我来找灯的型号。", to: s.seq(LAMP) },
    { text: "好，我去查改签的费用。", to: s.seq(FLIGHT) },
  ]);
});

test("a line no call takes is still said, as its own, when the partner goes on or stops", async () => {
  const s = setup(async (_i, x, n) => {
    if (n === 0) x.say("在。");
    if (n === 1) {
      x.say("[[A]] 改签一般收两成。\n\n[[B]] 我来找灯的型号。");
      await s.call("task_open", { for: ["B"], title: "阳台灯", place: { kind: "none" }, asks: [], facts: ["g"] });
    }
    x.end();
  });
  await both(s);
  expect(s.said().map(({ text, to }) => ({ text, to })).sort((a, b) => a.to! - b.to!)).toEqual([
    { text: "改签一般收两成。", to: s.seq(FLIGHT) },
    { text: "我来找灯的型号。", to: s.seq(LAMP) },
  ]);
});

test("everything said once by its mark, then said again with none: nobody hears it a second time", async () => {
  const s = setup(async (i, x, n) => {
    if (n === 0) x.say("在。");
    if (n === 1) x.say("[[A]] 改签一般收两成。\n\n[[B]] E27 的暖光灯泡就行。\n\n");
    if (n === 1) x.say("改签一般收两成。\n\nE27 的暖光灯泡就行。");
    if (n > 1) x.say(i.includes("wasn't shown") ? "NOTHING" : "[[A]] 改签一般收两成。\n\n[[B]] E27 的暖光灯泡就行。");
    x.end();
  });
  await both(s);
  expect(s.said().map(({ text, to }) => ({ text, to }))).toEqual([
    { text: "改签一般收两成。", to: s.seq(FLIGHT) },
    { text: "E27 的暖光灯泡就行。", to: s.seq(LAMP) },
  ]);
});

test("both calls first, then the partner's own lines: those are the first lines, and code adds none of its own", async () => {
  const s = setup(async (_i, x, n) => {
    if (n === 0) x.say("在。");
    if (n === 1) {
      await s.call("task_open", { for: ["A"], title: "查改签费", place: { kind: "none" }, asks: [] });
      await s.call("task_open", { for: ["B"], title: "找暖光灯泡", place: { kind: "none" }, asks: [] });
      x.say("[[A]] 改签费我去查，查到告诉你。\n\n[[B]] 灯泡我去找，找到告诉你。");
    }
    x.end();
  });
  await both(s);
  expect(s.said().map(({ text, to }) => ({ text, to }))).toEqual([
    { text: "改签费我去查，查到告诉你。", to: s.seq(FLIGHT) },
    { text: "灯泡我去找，找到告诉你。", to: s.seq(LAMP) },
  ]);
});

test("a call that never gets a line of the partner's still gets code's, once, with the one that has its own beside it", async () => {
  const s = setup(async (_i, x, n) => {
    if (n === 0) x.say("在。");
    if (n === 1) {
      await s.call("task_open", { for: ["A"], title: "查改签费", place: { kind: "none" }, asks: [] });
      await s.call("task_open", { for: ["B"], title: "找暖光灯泡", place: { kind: "none" }, asks: [] });
      x.say("[[B]] 灯泡我去找，找到告诉你。");
    }
    x.end();
  });
  await both(s);
  const said = s.said();
  expect(said).toHaveLength(2);
  expect(said.find((m) => m.to === s.seq(FLIGHT))!.text).toContain("查改签费");
  expect(said.find((m) => m.to === s.seq(LAMP))!.text).toBe("灯泡我去找，找到告诉你。");
});

test("told of a thing by `say`, then the same written again: once; what a look-up brought after it is new, and shown", async () => {
  for (const looked of [false, true]) {
    const s = setup(async (_i, x, n) => {
      if (n === 0) x.say("在。");
      if (n === 1) {
        await s.call("say", { text: "[[A]] 改签费我先看看。" });
        if (looked) x.emit({ role: "assistant", tool: { name: "mcp__ducter__memory_search", id: "c1", input: {}, output: "两成", ok: true } } as never);
        x.say("[[A]] 改签的事，我看一眼。\n\n[[B]] 灯是 E27 口的吗？");
      }
      x.end();
    });
    await both(s);
    expect(s.said().map((m) => m.text)).toEqual(["改签费我先看看。", ...(looked ? ["改签的事，我看一眼。"] : []), "灯是 E27 口的吗？"]);
  }
});

test("said of a thing, then its work handed over, then said again: the first line is its line", async () => {
  const s = setup(async (i, x, n) => {
    if (n === 0) x.say("在。");
    if (n === 1) {
      await s.call("say", { text: "[[A]] 改签费我去查。" });
      await s.call("task_open", { for: ["A"], title: "查改签费", place: { kind: "none" }, asks: [] });
      x.say("[[A]] 改签费这就去查，查到告诉你。\n\n[[B]] 灯是 E27 口的吗？");
    }
    x.end();
  });
  await both(s);
  expect(s.said().map((m) => m.text)).toEqual(["改签费我去查。", "灯是 E27 口的吗？"]);
});

test("asked about a line on one thing that wasn't shown, it tells another again: they don't hear that", async () => {
  const s = setup(async (i, x, n) => {
    if (n === 0) x.say("在。");
    if (n === 1) {
      x.say("[[B]] 灯泡我去找。");
      await s.call("task_open", { for: ["B"], title: "找暖光灯泡", place: { kind: "none" }, asks: [] });
      x.say("[[A]] 改签一般收两成。\n\n[[B]] 灯泡在找了，要 E27 的。");
    }
    if (i.includes("so it wasn't shown")) await s.call("say", { text: "[[A]] 改签费大约是票价的两成。\n\n[[B]] 你那盏是 E27 口。" });
    x.end();
  });
  await both(s);
  expect(s.said().map((m) => m.text)).toEqual(["灯泡我去找。", "改签一般收两成。", "你那盏是 E27 口。"]);
});

test("answered one thing, opened work for the other, then the answer again in other words: once, and what is new in it is asked for", async () => {
  const s = setup(async (i, x, n) => {
    if (n === 0) x.say("在。");
    if (n === 1) {
      x.say("[[A]] 改签一般收两成。\n\n[[B]] 灯泡我去找。");
      const r = await s.call("task_open", { for: ["B"], title: "找暖光灯泡", place: { kind: "none" }, asks: [] });
      x.emit({ role: "assistant", tool: { name: "mcp__ducter__task_open", id: "c1", input: {}, output: JSON.stringify(r), ok: true } } as never);
      x.say("[[A]] 改签费大约是票价的两成，超过起飞前一天就是三成。");
    }
    if (i.includes("so it wasn't shown")) await s.call("say", { text: "[[A]] 起飞前一天内改是三成。" });
    x.end();
  });
  await both(s);
  expect(s.said().map((m) => m.text).sort()).toEqual(["改签一般收两成。", "灯泡我去找。", "起飞前一天内改是三成。"].sort());
});

test("a line that lands only once the call for another thing is under way is never that call's first line", async () => {
  const s = setup(async (_i, x, n) => {
    if (n === 0) x.say("在。");
    if (n === 1) x.say("[[A]] 改签一般收两成。"), await s.call("task_open", { for: ["B"], title: "阳台灯", place: { kind: "none" }, asks: [], facts: ["f"] });
    x.end();
  });
  await both(s);
  const about = s.said().filter((m) => m.text === "改签一般收两成。");
  expect(about.map((m) => m.to)).toEqual([s.seq(FLIGHT)]);
});

// Nothing of the turn's things goes missing: one with no line and nothing on their screen is looked at once more, unseen.
const LOOK = "has nothing of";
/** The bulb is being looked for already (t1); then the script's turn over these, in one turn. */
const over = async (turn: (s: ReturnType<typeof setup>, x: FakeSession) => Promise<void> | void, look: (s: ReturnType<typeof setup>, x: FakeSession) => Promise<void> | void, say: (s: ReturnType<typeof setup>) => void) => {
  const looks: string[] = [];
  const s = setup(async (i, x, n) => {
    if (i.includes(LOOK)) looks.push(i), await look(s, x);
    else if (n === 0) x.say("灯泡我去找。"), await s.call("task_open", { title: "找暖光灯泡", place: { kind: "none" }, asks: [], facts: ["f"] });
    else if (n === 1) x.say("在。");
    else await turn(s, x);
    x.end();
  });
  s.user("找个暖光灯泡");
  await s.partner.idle();
  s.user("在吗");
  say(s);
  await s.partner.idle();
  const kept = s.fc.events.flatMap((e) => (e.kind === "partner_session" && (e.body as Bodies["partner_session"]).untold ? [(e.body as Bodies["partner_session"]).untold!] : []));
  return { s, looks, kept, said: s.said().map((m) => m.text).filter((t) => t !== "灯泡我去找。") };
};

test("a result nobody told them, beside an answer: asked about once, unseen, by its letter; `say` tells it", async () => {
  const r = await over((_s, x) => void x.say("[[A]] 改签一般收两成。"), async (s) => void (await s.call("say", { text: "[[B]] 灯泡找到了：E27 暖光。" })), (s) => (s.user(FLIGHT), s.report("t1", "找到了：E27 暖光")));
  expect(r.said).toEqual(["改签一般收两成。", "灯泡找到了：E27 暖光。"]);
  expect(r.looks.length).toBe(1);
  expect([r.looks[0]!.includes('B: news of "找暖光灯泡"'), r.looks[0]!.includes(FLIGHT)]).toEqual([true, false]);
  expect(r.kept).toEqual([{ things: ["B"], said: true }]);
});

test("nothing to tell, because …: kept in the Log, never shown, and not asked again", async () => {
  const r = await over((_s, x) => void x.say("[[A]] 改签一般收两成。"), (_s, x) => void x.say("[[B]] nothing to tell, because they read it on the card"), (s) => (s.user(FLIGHT), s.report("t1", "找到了")));
  expect([r.said, r.looks.length]).toEqual([["改签一般收两成。"], 1]);
  expect(r.kept).toEqual([{ things: ["B"], why: "[[B]] nothing to tell, because they read it on the card" }]);
});

test("their words sent on to work under way: the Log has it for its row, with a line or without, and nothing is asked", async () => {
  for (const line of [false, true]) {
    const r = await over(
      async (s, x) => {
        x.say("[[A]] 改签一般收两成。");
        if (line) x.say("[[B]] 灯泡改找能调光的。");
        await s.call("task_send", { for: ["B"], taskId: "t1", text: "要能调光的" });
      },
      () => {},
      (s) => (s.user(FLIGHT), s.user("灯泡要能调光的")),
    );
    expect([line, r.said.length, r.looks]).toEqual([line, line ? 2 : 1, []]);
    expect(r.s.fc.events.filter((e) => e.kind === "sent_on").map((e) => e.body)).toEqual([{ msgSeq: r.s.seq("灯泡要能调光的"), taskId: "t1" }]);
  }
});

test("what they see by itself asks for no line: work opened for it, a finished task taken up again, a question's card", async () => {
  const opened = await over(async (s, x) => (x.say("[[A]] 改签一般收两成。"), void (await s.call("task_open", { for: ["B"], title: "阳台灯", place: { kind: "none" }, asks: [], facts: ["f"] }))), () => {}, (s) => (s.user(FLIGHT), s.user(LAMP)));
  expect(opened.looks).toEqual([]);
  const again = await over(async (s, x) => (x.say("[[A]] 改签一般收两成。"), void (await s.call("task_send", { for: ["B"], taskId: "t1", text: "再找一个" }))), () => {}, (s) => {
    s.fc.cards.get("t1")!.attention = "done";
    s.user(FLIGHT), s.user("灯泡再找一个");
  });
  expect(again.looks).toEqual([]);
  const asks = await over((_s, x) => void x.say("[[A]] 改签一般收两成。"), () => {}, (s) => (s.user(FLIGHT), s.report("t1", "暖光还是冷光？", "needs_input")));
  expect(asks.looks).toEqual([]);
});

test("a call that names its news is enough; a look-up isn't", async () => {
  for (const [name, looks] of [["task_retitle", 0], ["task_read", 1]] as const) {
    const r = await over((_s, x) => (x.say("[[A]] 改签一般收两成。"), x.emit({ role: "assistant", tool: { name: `mcp__ducter__${name}`, id: "c1", input: { taskId: "t1" }, output: "{\"ok\":true}", ok: true } } as never)), () => {}, (s) => (s.user(FLIGHT), s.report("t1", "找到了")));
    expect([name, r.looks.length]).toEqual([name, looks]);
  }
});

test("never more than one extra look: an unshown line and a thing nobody told are asked about together", async () => {
  const r = await over(
    async (s, x) => {
      x.say("[[A]] 改签我去查。");
      const o = await s.call("task_open", { for: ["A"], title: "查改签", place: { kind: "none" }, asks: [], facts: ["f"] });
      x.emit({ role: "assistant", tool: { name: "mcp__ducter__task_open", id: "c1", input: {}, output: JSON.stringify(o), ok: true } } as never);
      x.say("[[A]] 起飞前一天内改是三成。");
    },
    async (s) => (await s.call("say", { text: "[[A]] 起飞前一天内改是三成。" }), void (await s.call("say", { text: "[[B]] 灯泡找到了。" }))),
    (s) => (s.user(FLIGHT), s.report("t1", "找到了")),
  );
  expect(r.looks.length).toBe(1);
  expect(r.looks[0]).toContain("so it wasn't shown");
  expect(r.said).toEqual(["改签我去查。", "起飞前一天内改是三成。", "灯泡找到了。"]);
});

// A call that came back and was never made again is unfinished, whatever was written: it ends in a call that works, or in a word that takes the promise back.
const TIMEOUT = "把 orchard 的登录超时改成十分钟";
const PROMISE = "登录超时我这就去改，改完告诉你。";
const NOT_MADE = "never made again";
const promised = async (look: (s: ReturnType<typeof setup>, x: FakeSession) => Promise<void> | void, words = [TIMEOUT, LAMP], retry = false) => {
  const looks: string[] = [];
  const s = setup(async (i, x, _n) => {
    if (i.includes(NOT_MADE)) looks.push(i), await look(s, x);
    else if (i.includes(TIMEOUT)) {
      const several = words.length > 1;
      x.say(`${several ? "[[A]] " : ""}${PROMISE}${several ? "\n\n[[B]] 灯泡我去找。" : ""}`);
      // Of several, it comes back for naming none; of one, for a computer there isn't.
      await s.call("task_open", { title: "登录超时", place: { kind: "none" }, asks: [], ...(several ? {} : { replaces: "t99" }) });
      if (retry) await s.call("task_open", { ...(several ? { for: ["A"] } : {}), title: "登录超时改十分钟", place: { kind: "none" }, asks: [] });
      if (several) await s.call("task_open", { for: ["B"], title: "阳台灯", place: { kind: "none" }, asks: [] });
    } else x.say("在。");
    x.end();
  });
  for (const w of ["在吗", ...words]) s.user(w);
  if (words.length === 1) await s.partner.idle();
  await s.partner.idle();
  return { s, looks, said: s.said().map((m) => m.text) };
};

test("a promise whose call came back: asked for once, and the call made now has their words and its row, with no second first line", async () => {
  for (const words of [[TIMEOUT, LAMP], [TIMEOUT]]) {
    const r = await promised(async (s) => void (await s.call("task_open", { ...(words.length > 1 ? { for: ["A"] } : {}), title: "登录超时", place: { kind: "none" }, asks: [] })), words);
    expect([words.length, r.looks.length]).toEqual([words.length, 1]);
    expect(r.looks[0]).toContain("登录超时");
    const o = r.s.fr.opened.find((x) => x.title === "登录超时")!;
    expect([o.brief.includes(TIMEOUT), o.brief.includes(LAMP)]).toEqual([true, false]);
    expect((o.goalFrom as { said?: number[] }).said).toEqual([r.s.seq(TIMEOUT)]);
    expect(r.said.filter((t) => t.includes("登录超时"))).toEqual([PROMISE]);
  }
});

test("taken back by `say`, that is the end of it; with neither, Ducter says itself that it hasn't begun, once", async () => {
  for (const words of [[TIMEOUT, LAMP], [TIMEOUT]]) {
    const mark = words.length > 1 ? "[[A]] " : "";
    const back = await promised(async (s) => void (await s.call("say", { text: `${mark}登录超时还没开始改：那台电脑连不上。` })), words);
    expect(back.said.filter((t) => t.includes("登录超时"))).toEqual([PROMISE, "登录超时还没开始改：那台电脑连不上。"]);
    const none = await promised((_s, x) => void x.say("nothing to tell"), words);
    expect(none.looks.length).toBe(1);
    expect(none.s.said().filter((m) => m.text.includes("登录超时")).map((m) => [m.text, m.to])).toEqual([[PROMISE, none.s.seq(TIMEOUT)], ["「登录超时」还没开始做，刚才没交出去。要我再试，跟我说一声。", words.length > 1 ? undefined : none.s.seq(TIMEOUT)]]); // the call named none of several: the line claims none
  }
});

test("made again in the same turn, for the same thing: nothing is asked", async () => {
  expect((await promised(() => {}, [TIMEOUT], true)).looks).toEqual([]);
  const r = await promised((_s, x) => void x.say("[[A]] it opened as 登录超时改十分钟"), [TIMEOUT, LAMP], true);
  // The first call named none of the things and the second has another title: the partner says which, and they hear nothing.
  expect(r.looks.length).toBe(1);
  expect(r.looks[0]).toContain("write only which one");
  expect(r.said.filter((t) => t.includes("登录超时"))).toEqual([PROMISE]);
});

test("a correction in the same turn that no call names is looked at, and its task gets it", async () => {
  const FIX = "不对，登录超时改成二十分钟";
  const looks: string[] = [];
  const s = setup(async (i, x, n) => {
    if (i.includes(LOOK)) looks.push(i), await s.call("task_send", { for: ["C"], taskId: "t1", text: "二十分钟为准" });
    else if (n === 0) x.say("在。");
    else x.say("[[A]] 好，登录超时我去改。\n\n[[B]] 灯是 E27 口的吗？"), await s.call("task_open", { for: ["A"], title: "登录超时", place: { kind: "none" }, asks: [], facts: ["f"] });
    x.end();
  });
  for (const w of ["在吗", TIMEOUT, LAMP, FIX]) s.user(w);
  await s.partner.idle();
  expect([looks.length, looks[0]!.includes(FIX)]).toEqual([1, true]);
  expect(s.fr.sent.map((x) => [x.taskId, x.text.includes(FIX)])).toEqual([["t1", true]]);
  expect(s.fc.events.filter((e) => e.kind === "sent_on").map((e) => e.body)).toEqual([{ msgSeq: s.seq(FIX), taskId: "t1" }]);
});

test("“yes, do that” with two questions waiting: both are named, never only the newest; nothing is answered or sent by code", async () => {
  const s = setup(async (_i, x, n) => {
    if (n === 0) for (const t of ["订位子", "订车票"]) await s.call("task_open", { title: t, place: { kind: "none" }, asks: [], facts: ["f"] });
    x.end();
  });
  s.user("订位子和车票");
  await s.partner.idle();
  const ask = (taskId: string, question: string) => {
    s.fc.core.log.append({ stream: "channel", origin: "task", kind: "decision", body: { decisionId: `d_${taskId}`, taskId, question, goLabel: "可以", defaultOption: "hold", reversible: true } } as never);
    s.fc.cards.get(taskId)!.attention = "needs_you";
  };
  const input = async (text: string) => (s.user(text), await s.partner.idle(), s.fr.sessions.at(-1)!.inputs.filter((i) => i.includes(`[user] ${text}`)).at(-1)!);
  ask("t1", "六点半可以吗？");
  expect(await input("稍等")).not.toContain("questions were waiting");
  ask("t2", "改坐下午的车可以吗？");
  const before = s.fr.sent.length;
  const i = await input("可以，就这么办");
  expect([i.includes('"六点半可以吗？" (task t1)'), i.includes('"改坐下午的车可以吗？" (task t2)'), i.includes("just before this")]).toEqual([true, true, false]);
  expect([s.fr.sent.length - before, s.fc.events.filter((e) => e.kind === "decision_resolved").length]).toEqual([0, 0]);
  s.fc.core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d_t1", option: "go", by: "user" } } as never);
  expect(await input("那就下午")).not.toContain("questions were waiting");
});

test("news of an Auto's round, or a helper's hand-over, beside their words: neither reaches the other's task or line", async () => {
  for (const news of ["round", "helper"] as const) {
    const s = setup(async (i, x, n) => {
      if (n === 0) await s.call("task_open", { title: "每日巡检", place: { kind: "none" }, asks: [], facts: ["f"] });
      if (i.includes(LAMP)) {
        const two = i.includes("[matters]");
        x.say(`${two ? "[[A]] " : ""}灯泡我去找。${two ? "\n\n[[B]] 巡检过了，三台都正常。" : ""}`);
        await s.call("task_open", { ...(two ? { for: ["A"] } : {}), title: "阳台灯", place: { kind: "none" }, asks: [] });
      }
      x.end();
    });
    s.user("每天巡检一次");
    await s.partner.idle();
    s.user("在吗");
    s.user(LAMP);
    if (news === "round") s.report("t1", "三台都正常");
    else s.partner.onTrigger(s.fc.core.log.append({ stream: "channel", origin: "peer", kind: "bridge_msg", body: { direction: "in", messageId: "m1", from: "my task", agent: "my task", mine: true, helper: "h1", local: true, text: "三台都正常，帮我归档。" } } as never) as LogEvent);
    await s.partner.idle();
    const o = s.fr.opened.find((x) => x.title === "阳台灯")!;
    expect([news, o.brief.includes(LAMP), o.brief.includes("三台"), (o.goalFrom as { said?: number[] }).said]).toEqual([news, true, false, [s.seq(LAMP)]]);
    expect(s.said().find((m) => m.text === "灯泡我去找。")!.to).toBe(s.seq(LAMP));
    const told = s.said().find((m) => m.text.includes("巡检过了"));
    if (news === "round") expect(told!.to).not.toBe(s.seq(LAMP));
  }
});

test("Slack and the app at once: each answer and each row under its own message", async () => {
  const SLACK = "灯泡要能调光的";
  const s = setup(async (i, x, n) => {
    if (n === 0) await s.call("task_open", { title: "找灯泡", place: { kind: "none" }, asks: [], facts: ["f"] });
    if (i.includes("[matters]")) x.say("[[B]] 改签一般收两成。"), await s.call("task_send", { for: ["A"], taskId: "t1", text: "能调光" });
    x.end();
  });
  s.user("找个灯泡");
  await s.partner.idle();
  s.user("在吗");
  s.user(SLACK, { via: "slack" });
  s.user(FLIGHT);
  await s.partner.idle();
  expect(s.fr.sent.map((x) => [x.text.includes(SLACK), x.text.includes(FLIGHT)])).toEqual([[true, false]]);
  expect(s.fc.events.filter((e) => e.kind === "sent_on").map((e) => (e.body as Bodies["sent_on"]).msgSeq)).toEqual([s.seq(SLACK)]);
  expect(s.said().filter((m) => m.text === "改签一般收两成。").map((m) => m.to)).toEqual([s.seq(FLIGHT)]);
});

test("a line about two of their messages is one about each: neither is told again under its own letter, and `say` adds only what is new", async () => {
  const FIX = "不对，登录超时改成二十分钟";
  for (const how of ["line", "say"] as const) {
    const s = setup(async (i, x, n) => {
      if (n === 0) x.say("在。");
      else if (n === 1) {
        x.say("[[A C]] 好，登录超时改成二十分钟。\n\n[[B]] 灯是 E27 口的吗？");
        const r = await s.call("task_open", { for: ["A", "C"], title: "登录超时", place: { kind: "none" }, asks: [] });
        x.emit({ role: "assistant", tool: { name: "mcp__ducter__task_open", id: "c1", input: {}, output: JSON.stringify(r), ok: true } } as never);
        if (how === "line") x.say("[[C]] 按二十分钟改。\n\n[[A]] 登录超时在改了。");
        else await s.call("say", { text: "[[B]] 灯要是 E27 的，对吧？" });
      }
      x.end();
    });
    for (const w of ["在吗", TIMEOUT, LAMP, FIX]) s.user(w);
    await s.partner.idle();
    const said = s.said().map((m) => m.text);
    expect([how, said.filter((t) => /登录|分钟/.test(t)), said.filter((t) => t.includes("灯")).length]).toEqual([how, ["好，登录超时改成二十分钟。"], 1]);
  }
});

test("a look never opens what a guard would have marked: with words from outside in the turn, only `say` works there", async () => {
  for (const shared of [false, true]) {
    const tried: { ok: boolean }[] = [];
    const s = setup(async (i, x) => {
      if (i.includes("came back and")) tried.push((await s.call("task_open", { for: ["A"], title: "登录超时", place: { kind: "none" }, asks: [] })) as never), x.say("[[A]] 还没开始。");
      else if (i.includes(TIMEOUT)) {
        x.say("[[A]] 登录超时我去改。\n\n[[B]] 灯泡看过了。");
        await s.call("task_open", { title: "登录超时", place: { kind: "none" }, asks: [] });
      }
      x.end();
    });
    s.user("在吗");
    s.user(TIMEOUT);
    s.user(LAMP, shared ? { shared: { app: "Safari", at: 0 } } : {});
    await s.partner.idle();
    expect([shared, tried.map((t) => t.ok), s.fr.opened.length]).toEqual([shared, [!shared], shared ? 0 : 1]);
  }
});

test("one task with two open questions: a bare yes is shown both, and nothing is answered for them", async () => {
  const s = setup(async (_i, x, n) => {
    if (n === 0) await s.call("task_open", { title: "订位子", place: { kind: "none" }, asks: [], facts: ["f"] });
    x.end();
  });
  s.user("订位子");
  await s.partner.idle();
  s.fc.cards.get("t1")!.attention = "needs_you";
  for (const [d, q] of [["d1", "六点半可以吗？"], ["d2", "要包间吗，加两百？"]]) s.fc.core.log.append({ stream: "channel", origin: "task", kind: "decision", body: { decisionId: d, taskId: "t1", question: q, goLabel: "可以", defaultOption: "hold", reversible: true } } as never);
  s.user("可以");
  await s.partner.idle();
  const i = s.fr.sessions.at(-1)!.inputs.at(-1)!;
  expect([i.includes('"六点半可以吗？" (task t1)'), i.includes('"要包间吗，加两百？" (task t1)'), i.includes("ask which, in one short line")]).toEqual([true, true, true]);
  expect(s.fc.events.filter((e) => e.kind === "decision_resolved")).toEqual([]);
});

test("many open questions: the task in hand first, then the newest, the rest counted", () => {
  const many = [{ question: "旧的那件，可以吗？", taskId: "t1" }, ...Array.from({ length: 39 }, (_, k) => ({ question: `第 ${k} 个提议`.padEnd(200, "要不要我先起草") }))];
  const line = questionsLine(many, "t1");
  expect([line.length < 1700, line.startsWith('  (40 questions were waiting for them: "旧的那件，可以吗？" (task t1); "第 38 个提议'), line.includes("; and 34 more, older"), line.includes("第 33 个")]).toEqual([true, true, true, false]);
  expect(questionsLine(many.slice(0, 2))).not.toContain("more, older");
});

const LATER = "登录超时先别改了", WHO = ["在吗", "把 orchard 的登录超时改成十分钟", "帮我找周末能带狗住的民宿"];
const isLook = (i: string) => i.includes("never made again") || i.includes("the user has nothing of");
for (const when of ["before the look", "while it looks"] as const)
  test(`they write again ${when}: it opens nothing, and the turn that reads them is told what hasn't begun`, async () => {
    const order: string[] = [];
    let read = "", refused: unknown;
    const open = (more = {}) => s.call("task_open", { title: "登录超时", place: { kind: "none" }, asks: [], ...more });
    const s = setup(async (i, x, n) => {
      order.push(isLook(i) ? "look" : i.includes(`[user] ${LATER}`) ? "word" : "turn");
      if (isLook(i)) {
        if (when === "while it looks" && order.filter((o) => o === "look").length === 1) s.user(LATER), await Bun.sleep(5);
        refused = await open({ for: ["A"], facts: ["f"] });
        x.say("已经知道了。");
      } else if (i.includes(`[user] ${LATER}`)) (read = i), x.say("好，先不动登录超时。");
      else if (n === 1) {
        x.say("[[A]] 登录超时我这就去改，改完告诉你。\n\n[[B]] 民宿住哪个城市？");
        await open();
        if (when === "before the look") s.user(LATER), await Bun.sleep(5);
      }
      x.end();
    });
    for (const w of WHO) s.user(w);
    await s.partner.idle();
    await s.partner.idle();
    expect(s.fr.opened).toEqual([]);
    expect(order.indexOf("word")).toBeGreaterThan(0);
    expect(read).toContain('[note] How it stood just before these words');
    expect(read).toContain('task_open "登录超时" came back');
    if (refused) expect(refused).toMatchObject({ ok: false });
    // Never said for them that it hasn't begun, after they called it off.
    expect(s.fc.events.filter((e) => e.kind === "ai_msg" && (e.body as { text: string }).text.includes("还没开始"))).toEqual([]);
  });

test("they still want it in their newer words: that turn opens it, once, and no look comes after", async () => {
  const order: string[] = [];
  const s = setup(async (i, x, n) => {
    order.push(isLook(i) ? "look" : "turn");
    if (n === 1) {
      x.say("[[A]] 登录超时我这就去改。\n\n[[B]] 民宿住哪个城市？");
      await s.call("task_open", { title: "登录超时", place: { kind: "none" }, asks: [] });
      s.user("超时改二十分钟吧"), await Bun.sleep(5);
    } else if (i.includes("[user] 超时改二十分钟吧")) x.say("好，改成二十分钟。"), await s.call("task_open", { title: "登录超时", place: { kind: "none" }, asks: ["登录超时改二十分钟"], facts: ["f"] });
    x.end();
  });
  for (const w of WHO) s.user(w);
  await s.partner.idle();
  await s.partner.idle();
  expect(s.fr.opened.map((o) => o.title)).toEqual(["登录超时"]);
  expect(order).toEqual(["turn", "turn", "turn"]);
});

test("one offer left alone: the partner knows it stands, whatever the window holds; a task's one question adds no line", async () => {
  const s = setup((_i, x) => x.end());
  const ask = (body: object) => s.fc.core.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { goLabel: "Draft a reply", defaultOption: "hold", reversible: true, ...body } } as never);
  ask({ decisionId: "d1", question: "CamLi asked about large-file import" });
  s.user("heading out for lunch");
  await s.partner.idle();
  expect(s.fr.sessions.at(-1)!.inputs.at(-1)).toContain('(one offer of yours still stands: "CamLi asked about large-file import".');
  s.fc.core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d1", option: "hold", by: "user" } } as never);
  s.user("back now");
  await s.partner.idle();
  expect(s.fr.sessions.at(-1)!.inputs.at(-1)).not.toContain("still stands");
  // One Ducter's own code put up is no offer of the partner's.
  s.fc.core.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: "d2", question: "Keep the nightly check?", goLabel: "Keep", defaultOption: "hold", reversible: true } } as never);
  s.user("one more thing");
  await s.partner.idle();
  expect(s.fr.sessions.at(-1)!.inputs.at(-1)).not.toContain("still stands");
});
