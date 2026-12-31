// D1266 (design/context.md, "One turn, several separate things"): the person's words go only to the task they are
// for, by what the call names, and each message of the partner's is about one thing. Never everything "to be safe".
import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies, LogEvent } from "../../protocol/src/index.ts";
import { createAsks } from "../../core/src/asks.ts";
import { partsOf, mattersOf, saidOnce, type Matter } from "../src/matters.ts";
import { createPartner } from "../src/partner.ts";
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
