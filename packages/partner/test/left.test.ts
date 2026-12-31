// D1266: what a turn left open when they wrote again. One record per thing, which ends only by a fact about itself.
import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAsks } from "../../core/src/asks.ts";
import { createPartner } from "../src/partner.ts";
import { FakeClock, fakeCore, fakeRunner, type Script } from "./fakes.ts";

const LOGIN = "把 orchard 的登录超时改成十分钟";
const STAY = "帮我找周末能带狗住的民宿";
const FIX = "不对，登录超时改成二十分钟";
const PROMISE = "登录超时我这就去改，改完告诉你。";
const NOTE = "[note] Still open from before these words";
const nowhere = { kind: "none" };
const good = { title: "登录超时", place: nowhere, asks: [], facts: ["f"] };
const bad = { title: "登录超时", place: nowhere, asks: [] };
const isLook = (i: string) => ["never made again", "the user has nothing of", "so it wasn't shown"].some((w) => i.includes(w));

function setup(script: Script, persist = false) {
  const fc = fakeCore(new FakeClock(), mkdtempSync(join(tmpdir(), "left-")));
  (fc.core as { asks?: unknown }).asks = createAsks({ log: fc.core.log, tasks: fc.core.tasks });
  const inputs: string[] = [];
  const fr = fakeRunner((i, x) => script(i, x, inputs.push(i) - 1));
  fr.bindCards(fc.cards);
  const start = () => createPartner(fc.core, fr.runner, { persistState: persist, onError: () => {} });
  const s = {
    fr,
    inputs,
    partner: start(),
    user: (text: string, more = {}) => s.partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text, ...more } } as never) as never),
    call: (name: string, args: object) => fc.callTool(name, args) as Promise<{ ok?: boolean }>,
    said: () => fc.events.filter((e) => e.origin === "partner" && ["ai_msg", "ack"].includes(e.kind)).map((e) => (e.body as { text: string }).text),
    looks: () => inputs.filter(isLook),
    settle: async () => { for (let k = 0; k < 4; k++) await s.partner.idle(); },
    restart: async () => { s.partner = start(); await Bun.sleep(100); await s.settle(); },
  };
  return s;
}
/** The first turn: the login call comes back once, and they write `next` before the look. */
const left = async (s: ReturnType<typeof setup>, x: { say(t: string): void }, next: string, more = {}) => {
  x.say(`[[A]] ${PROMISE}\n\n[[B]] 民宿住哪个城市？`);
  await s.call("task_open", bad);
  s.user(next, more);
  await Bun.sleep(5);
};
const begin = async (s: ReturnType<typeof setup>, words = [LOGIN, STAY]) => {
  for (const w of ["在吗", ...words]) s.user(w);
  await s.settle();
};

test("newer words about something else, answered with a call of its own: the login work still stands and is asked about", async () => {
  const s = setup(async (i, x, n) => {
    if (n === 1) await left(s, x, "顺便订周六的火锅位子");
    else if (i.includes("[user] 顺便")) x.say("火锅我去订。"), await s.call("task_open", { ...good, title: "订火锅" });
    x.end();
  });
  await begin(s);
  expect(s.fr.opened.map((o) => o.title)).toEqual(["订火锅"]); // no letter: it is for their new words
  expect(s.looks().length).toBe(1);
  expect(s.looks()[0]).toContain('"登录超时"');
  s.user("在忙");
  await s.settle();
  expect([s.inputs.at(-1)!.includes(NOTE), s.looks().length]).toEqual([true, 1]); // silence ended nothing, and it isn't asked again
});

for (const line of ["marked", "unmarked"] as const)
  test(`called off with an ${line} line: nothing opens, Ducter never says it hasn't begun, and it ${line === "marked" ? "is over" : "stands until they are told"}`, async () => {
    const s = setup(async (i, x, n) => {
      if (n === 1) await left(s, x, "登录超时先别改了");
      else if (i.includes("[user] 登录超时先")) x.say(`${line === "marked" ? "[[A B]] " : ""}好，先不动。`);
      else if (i.includes("[user] 在忙")) x.say("好。");
      x.end();
    });
    await begin(s);
    s.user("在忙");
    await s.settle();
    expect(s.fr.opened).toEqual([]);
    expect(s.said().slice(-3)).toEqual(["民宿住哪个城市？", "好，先不动。", "好。"]);
    expect(s.inputs.at(-1)!.includes(NOTE)).toBe(line === "unmarked");
  });

for (const when of ["before the look", "while it looks"] as const)
  test(`a correction no call named, unrelated words ${when}: the next turn has it, and its task gets it`, async () => {
    const s = setup(async (i, x, n) => {
      if (isLook(i)) {
        if (when === "while it looks" && s.looks().length === 1) s.user("明天天气怎么样"), await Bun.sleep(5);
        expect(await s.call("task_send", { for: ["C"], taskId: "t1", text: "二十分钟为准" })).toMatchObject({ ok: false });
      } else if (n === 1) {
        x.say("[[A]] 好，登录超时我去改。\n\n[[B]] 住哪个城市？");
        await s.call("task_open", { for: ["A"], ...good });
        if (when === "before the look") s.user("明天天气怎么样"), await Bun.sleep(5);
      } else if (i.includes("[user] 明天天气")) {
        x.say("明天晴。");
        await s.call("task_send", { for: ["B"], taskId: "t1", text: "二十分钟为准" });
      }
      x.end();
    });
    await begin(s, [LOGIN, STAY, FIX]);
    const read = s.inputs.find((i) => i.includes("[user] 明天天气"))!;
    expect([read.includes(NOTE), read.includes(FIX)]).toEqual([true, true]);
    expect(s.fr.sent.map((x) => x.text).join()).toContain("二十分钟");
    s.user("好的");
    await s.settle();
    expect(s.inputs.at(-1)).not.toContain(NOTE);
  });

test("called off with a link shared: the look opens nothing", async () => {
  const s = setup(async (i, x, n) => {
    if (isLook(i)) await s.call("task_open", { for: ["A"], ...good });
    else if (n === 1) await left(s, x, "登录超时先别改了\nhttps://example.com/x", { shared: { kind: "link", url: "https://example.com/x" } });
    x.end();
  });
  await begin(s);
  expect(s.fr.opened).toEqual([]);
});

test("a restart in the turn that read them, after it opened: it opens once, and nothing says it hasn't begun", async () => {
  let hung = false;
  const s = setup(async (i, x, n) => {
    if (n === 1) await left(s, x, "超时改二十分钟吧");
    else if (i.includes("[user] 超时改") && !hung) {
      x.say("好，改成二十分钟。");
      await s.call("task_open", good);
      hung = true;
      await new Promise(() => {});
    }
    x.end();
  }, true);
  for (const w of ["在吗", LOGIN, STAY]) s.user(w);
  for (let k = 0; k < 300 && !hung; k++) await Bun.sleep(10);
  await s.restart();
  expect([hung, s.fr.opened.length, s.said().filter((t) => t.includes("还没开始"))]).toEqual([true, 1, []]);
  expect(s.inputs.at(-1)).not.toContain(NOTE);
});

test("two things left at once, unrelated words between, a restart: one opens, one is called off, each said once", async () => {
  let hung = false;
  const s = setup(async (i, x, n) => {
    if (n === 1) {
      x.say(`[[A]] ${PROMISE}\n\n[[B]] 民宿我去找。`);
      for (const title of ["登录超时", "找民宿"]) expect(await s.call("task_open", { ...good, title })).toMatchObject({ ok: false }); // neither says whose words
      s.user("明天天气怎么样"), await Bun.sleep(5);
    } else if (i.includes("[user] 明天天气")) {
      if (!hung) return void ((hung = true), x.say("明天晴。"), await new Promise(() => {}));
    } else if (i.includes("[user] 登录照改")) {
      expect([i.includes('task_open "登录超时"'), i.includes('task_open "找民宿"')]).toEqual([true, true]);
      x.say("[[B]] 好，登录超时照改。");
      await s.call("task_open", { for: ["B"], ...good });
      x.say("[[C]] 民宿先不找了。");
    }
    x.end();
  }, true);
  for (const w of ["在吗", LOGIN, STAY]) s.user(w);
  for (let k = 0; k < 300 && !hung; k++) await Bun.sleep(10);
  await s.restart();
  s.user("登录照改，民宿不用找了");
  await s.settle();
  s.user("好的");
  await s.settle();
  expect(s.fr.opened.map((o) => o.title)).toEqual(["登录超时"]);
  expect(["登录超时照改", "民宿先不找了", "还没开始"].map((w) => s.said().filter((t) => t.includes(w)).length)).toEqual([1, 1, 0]);
  expect(s.inputs.at(-1)).not.toContain(NOTE);
});
