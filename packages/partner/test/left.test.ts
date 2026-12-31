// D1266: they write again before what a turn left is settled. A look then opens nothing; the turn that reads their words is
// told once, in words, how it stood, and judges. Held here: never opened twice, nothing called off is opened, quoted once.
// One scripted partner: it marks when marks are asked for, makes a call right when it reads that it came back.
import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAsks } from "../../core/src/asks.ts";
import { createBrainHold } from "../../core/src/brain-hold.ts";
import { FakeClock as CoreClock } from "../../core/src/clock.ts";
import { createPartner } from "../src/partner.ts";
import { FakeClock, fakeCore, fakeRunner } from "./fakes.ts";
const LOGIN = "把 orchard 的登录超时改成十分钟", STAY = "帮我找周末能带狗住的民宿", FIX = "不对，登录超时改成二十分钟";
const PROMISE = "登录超时我这就去改，改完告诉你。", none = { kind: "none" };
const good = { title: "登录超时", place: none, asks: [], facts: ["f"] }, bad = { title: "登录超时", place: none, asks: [], replaces: "t99" };
const isLook = (i: string) => ["never made again", "the user has nothing of", "so it wasn't shown", "came back and"].some((w) => i.includes(w));
type S = ReturnType<typeof setup>;
type Act = (s: S, i: string, x: { say(t: string): void; end(): void }, n: number) => Promise<unknown> | unknown;
/** `held`: with the core's own keeper of a brain that fails, so that a turn can fail as it does in the app. */
function setup(act: Act, persist = false, held = false) {
  const fc = fakeCore(new FakeClock(), mkdtempSync(join(tmpdir(), "cmp-")));
  (fc.core as { asks?: unknown }).asks = createAsks({ log: fc.core.log, tasks: fc.core.tasks });
  const clock = new CoreClock(Date.parse("2026-12-29T01:00:00Z"));
  const hold = createBrainHold({ log: fc.core.log, clock, base: () => "pi", home: () => [{ harness: "pi", loggedIn: true }] } as never);
  if (held) (fc.core.settings = { get: () => ({ brain: { harness: "pi", model: "m" }, memory: false }), setForgetter: () => {} } as never), (fc.core.brainHold = hold as never);
  const inputs: string[] = [];
  const fr = fakeRunner(async (i, x) => { inputs.push(i); s.marks = i.includes("[matters]") || /\[\[[A-Z]/.test(i); if ((await act(s, i, x as never, inputs.length - 1)) !== "over") (x as never as { end(): void }).end(); });
  fr.bindCards(fc.cards);
  const start = () => createPartner(fc.core, fr.runner, { persistState: persist, onError: () => {}, ...(held ? { prewarm: false, settleMs: 0, goneMs: 5, turnTimeoutMs: 400 } : {}) });
  const s = { fr, inputs, hold, clock, marks: false, p: start(),
    user: async (text: string, more = {}) => { s.p.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text, ...more } } as never) as never); await Bun.sleep(5); },
    call: async (name: string, a: object, letter?: string) => { const r = (await fc.callTool(name, { ...a, ...(s.marks && letter ? { for: [letter] } : {}) })) as { ok?: boolean; error?: string }; return r; },
    say: (x: { say(t: string): void }, ...ls: [string, string][]) => x.say(s.marks ? ls.map(([m, t]) => `[[${m}]] ${t}`).join("\n\n") : ls.map(([, t]) => t).join("\n\n")),
    said: () => fc.events.filter((e) => e.origin === "partner" && ["ai_msg", "ack"].includes(e.kind)).map((e) => (e.body as { text: string }).text),
    settle: async () => { for (let k = 0; k < 4; k++) await s.p.idle(); }, restart: async () => { s.p = start(); await Bun.sleep(150); await s.settle(); } };
  return s;
}
const first = async (s: S, x: never) => { s.say(x, ["A", PROMISE], ["B", "民宿住哪个城市？"]); await s.call("task_open", bad, "A"); };
const go = async (s: S, words = [LOGIN, STAY]) => { for (const w of ["在吗", ...words]) void s.user(w); await Bun.sleep(5); await s.settle(); await s.user("在忙"); await s.settle(); };
/** What the next turn can know of the login call: quoted, asked about, or nothing. */
/** What is open when all is read, and in how many turns it was quoted. */
const WANT: Record<string, [string[], number]> = {
  "1 unrelated new words, a call of their own": [["订火锅", "登录超时"], 1],
  "2 called off, look ends silent": [[], 1],
  "2b called off, a look would open it": [[], 1],
  "5 called off with a link shared": [[], 1],
  "1a they answer about the guesthouse, its work is opened": [["找杭州民宿", "登录超时"], 1],
  "1b the same, only a line": [["登录超时"], 1],
  "3 made again wrong, then right in the look": [["登录超时"], 1],
  "4 made again wrong, they write once more": [[], 2], // came back twice, told each time
  "5' called off, then thanks before a look": [[], 1],
  "6' opened under another title, look silent": [["登录超时改二十分钟"], 1],
  "6'' opened under another title, a look makes the call it is asked for": [["登录超时改二十分钟"], 1],
  "3 correction": [["登录超时"], 1],
  "4 correction": [["登录超时"], 1],
  "6 restart": [["登录超时"], 1],
  "2'' two pieces": [["登录超时", "订火锅"], 1],
};
const show = (id: string, s: S) => {
  const opened = s.fr.opened.map((o: { title: string }) => o.title);
  const quoted = s.inputs.filter((i) => i.includes("[note] How it stood"));
  expect([id, opened, quoted.length]).toEqual([id, ...WANT[id]!]);
  expect([id, s.said().filter((t) => t.includes("还没开始"))]).toEqual([id, []]);
};
const knows = (i: string) => /task_open "登录超时(?:" came back|" \()/.test(i);
/** After the first turn they write `next`; `then` is the turn that reads it, `look` what a look does. */
const next = (id: string, words: string, then: Act, o: { look?: Act; more?: object; persist?: boolean } = {}) => test(id, async () => {
  let seen = false;
  const s = setup(async (s, i, x, n) => {
    if (n === 1) return void (await first(s, x as never), await s.user(words, o.more));
    if (i.includes(`[user] ${words.split("\n")[0]}`) && !seen) return void ((seen = true), await then(s, i, x, n));
    if (isLook(i)) await (o.look ?? ((s) => void s.call("task_open", good, "A")))(s, i, x, n);
  }, o.persist);
  await go(s); show(id, s);
});
next("1 unrelated new words, a call of their own", "顺便订周六的火锅位子", async (s, i, x) => { x.say("火锅我去订。"); await s.call("task_open", { ...good, title: "订火锅" }); if (knows(i)) await s.call("task_open", good); });
next("2 called off, look ends silent", "登录超时先别改了", (_s, _i, x) => x.say("好，先不动。"), { look: () => {} });
next("2b called off, a look would open it", "登录超时先别改了", (_s, _i, x) => x.say("好，先不动。"));
next("5 called off with a link shared", "登录超时先别改了\nhttps://example.com/x", (_s, _i, x) => x.say("好，先不动。"), { more: { shared: { kind: "link", url: "https://example.com/x" } } });
next("1a they answer about the guesthouse, its work is opened", "民宿要在杭州", async (s, i, x) => { x.say("好，我去找。"); await s.call("task_open", { ...good, title: "找杭州民宿" }); if (knows(i)) await s.call("task_open", good); });
next("1b the same, only a line", "民宿要在杭州", async (s, i, x) => { x.say("杭州哪个区？"); if (knows(i)) await s.call("task_open", good); });
next("3 made again wrong, then right in the look", "超时改二十分钟吧", async (s, _i, x) => { x.say("好，改成二十分钟。"); await s.call("task_open", bad); });
next("4 made again wrong, they write once more", "超时改二十分钟吧", async (s, _i, x) => { x.say("好，改成二十分钟。"); await s.call("task_open", bad); await s.user("快点"); });
next("5' called off, then thanks before a look", "登录超时先别改了", async (s, _i, x) => { x.say("好，先不动。"); await s.user("谢谢"); });
next("6' opened under another title, look silent", "超时改二十分钟吧", async (s, _i, x) => { x.say("好，改成二十分钟。"); await s.call("task_open", { ...good, title: "登录超时改二十分钟" }); }, { look: () => {} });
next("6'' opened under another title, a look makes the call it is asked for", "超时改二十分钟吧", async (s, _i, x) => { x.say("好，改成二十分钟。"); await s.call("task_open", { ...good, title: "登录超时改二十分钟" }); });
for (const when of ["3", "4"]) test(`${when} a correction no call named, unrelated words ${when === "3" ? "before" : "during"} the look`, async () => {
  let seen = false;
  const s = setup(async (s, i, x, n) => {
    if (n === 1) { s.say(x, ["A", "好，登录超时我去改。"], ["B", "住哪个城市？"]); await s.call("task_open", good, "A"); if (when === "3") await s.user("明天天气怎么样"); return; }
    if (i.includes("[user] 明天天气") && !seen) { seen = true; x.say("明天晴。"); if (i.includes("二十分钟") && i.includes("[note]")) await s.call("task_send", { taskId: "t1", text: "二十分钟为准" }); return; }
    if (isLook(i)) { if (when === "4" && !seen) await s.user("明天天气怎么样"); await s.call("task_send", { taskId: "t1", text: "二十分钟为准" }, "C"); }
  });
  await go(s, [LOGIN, STAY, FIX]); show(`${when} correction`, s);
  // The correction reaches the work, and the other ask never does.
  expect(s.fr.sent.some((x: { text: string }) => x.text.includes("二十分钟"))).toBe(true);
  expect(JSON.stringify(s.fr.opened[0])).not.toContain("民宿");
});
test("6 restart in the turn that read them, after it opened", async () => {
  let hung = false;
  const s = setup(async (s, i, x, n) => {
    if (n === 1) return void (await first(s, x as never), await s.user("超时改二十分钟吧"));
    if (i.includes("[user] 超时改") && !hung) { x.say("好，改成二十分钟。"); await s.call("task_open", good); hung = true; await new Promise(() => {}); }
    if (isLook(i)) await s.call("task_open", good, "A");
  }, true);
  for (const w of ["在吗", LOGIN, STAY]) void s.user(w); for (let k = 0; k < 200 && !hung; k++) await Bun.sleep(10);
  await s.restart(); await s.user("在忙"); await s.settle(); show("6 restart", s);
});
test("2'' one message, two pieces both came back", async () => {
  let seen = false; const TWO = "把 orchard 的登录超时改成十分钟，另外订周六的火锅";
  const s = setup(async (s, i, x, n) => {
    if (n === 1) { s.say(x, ["A", PROMISE], ["B", "住哪个城市？"]); for (const title of ["登录超时", "订火锅"]) await s.call("task_open", { ...bad, title }, "A"); await s.user("明天天气怎么样"); return; }
    if (i.includes("[user] 明天天气") && !seen) { seen = true; x.say("明天晴。"); for (const title of ["登录超时", "订火锅"]) if (i.includes(`task_open "${title}"`)) await s.call("task_open", { ...good, title }); }
  });
  await go(s, [TWO, STAY]); show("2'' two pieces", s);
});
// The turn that was told how it stood fails after it acted: the next one isn't told the same again, by then untrue.
const OFF = "登录超时先别改了", TWENTY = "超时改二十分钟吧";
for (const [words, opened] of [[TWENTY, ["登录超时改二十分钟"]], [OFF, []]] as const)
  test(`the turn that read "${words}" acted, then failed: nothing twice, nothing called off`, async () => {
    let failed = false;
    const s = setup(async (s, i, x, n) => {
      if (n === 0) return void x.say("在。");
      if (n === 1) return void (await first(s, x as never), await s.user(words));
      if (i.includes(`[user] ${words}`) && !failed) {
        failed = true;
        if (words === TWENTY) await s.call("task_open", { ...good, title: "登录超时改二十分钟" });
        else x.say("好，先不动。"), await s.call("task_find", { query: "登录" }).catch(() => {}), await Bun.sleep(5);
        (x as never as { emit(e: unknown): void }).emit({ role: "system", text: "turn failed", turnEnd: true, raw: { kind: "turn_ended", outcome: "failed", failure: "unknown", reason: "Connection error." } });
        return "over";
      }
      x.say("好。");
      if (knows(i) && !i.includes(`[user] ${OFF}`)) await s.call("task_open", good);
    }, false, true);
    const calm = async () => { for (let k = 0; k < 6; k++) await s.p.idle(), await Bun.sleep(8); };
    const mend = async () => { await calm(); s.hold.ok("pi"); s.clock.advance(11 * 60_000); await calm(); };
    await s.user("在吗"); await calm();
    for (const w of [LOGIN, STAY]) void s.user(w);
    await mend(); await s.user("在忙"); await mend();
    expect(failed).toBe(true);
    expect(s.fr.opened.map((o: { title: string }) => o.title)).toEqual([...opened]);
    expect(s.inputs.filter((i) => i.includes("[note] How it stood")).length).toBe(1);
    await s.p.close(); s.hold.stop();
  }, 20_000);
