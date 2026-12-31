// D1254: silence is a Go only when somebody read the ask and found that nothing in it goes out. The case it
// exists for: a task asked whether to start the production deploy of a site, called it undoable, and its card
// counted down thirty minutes to a yes, while the reading before it had run out of time.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies, Runner } from "@ducter/protocol";
import { silenceIsGo, type AskReadBody } from "@ducter/protocol/src/ask-read.ts";
import type { CoreApi } from "@ducter/protocol/src/internal.ts";
import { defaultText, defaultTold } from "@ducter/protocol/src/by-default.ts";
import { goRelay, toldOf } from "@ducter/protocol/src/transcript.ts";
import { noCopyAnswer } from "../../runner/src/brief.ts";
import { registerTaskTools } from "../../runner/src/tools.ts";
import { forwardText, standInForward } from "../src/decisions.ts";
import { theirWords } from "../src/pieces.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import { readAsk, type AskFacts, type AskPacket } from "../src/ask-gate.ts";
import { cardMark, createSilentGo, SILENCE_START, silenceActs, silenceMay, silencePrompt, silenceTheirs, staysIn, wouldGo } from "../src/silent-go.ts";
import { quietRead, tempDir, tick } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});
const HALF_HOUR = 30 * 60_000;
const settle = async () => {
  for (let i = 0; i < 20; i++) await tick();
};

/** The home, a task, and a model whose two readings are given: `short` for silence, `long` for the read before a question. */
function boot(o: { short?: () => Promise<string>; long?: () => Promise<string>; none?: true; more?: object } = {}) {
  const t = tempDir();
  const clock = new FakeClock(Date.now());
  const read: string[] = [];
  const sent: unknown[][] = [];
  const start = () => {
    const core = startCore({
      dataDir: join(t.dir, "data"), port: 0, push: false, batchMs: 5, clock, defaultDelayMs: HALF_HOUR,
      ...(o.none ? {} : { askRead: async (p: string) => (p.startsWith(SILENCE_START) ? (read.push(p), { text: await (o.short?.() ?? Promise.resolve('{"acts":["own_work"]}')) }) : { text: await (o.long?.() ?? Promise.resolve("")) }) }),
      ...o.more,
    } as never);
    registerTaskTools(core as unknown as CoreApi);
    core.setPartner({ onTrigger: () => {} });
    core.setRunner({ harness: { start: async () => ({}), available: async () => [] }, send: async (...a: unknown[]) => (sent.push(a), { delivered: "prompted" as const }), interrupt: async () => {}, drop: async () => {} } as unknown as Runner);
    return core;
  };
  let core = start();
  stops.push(t.cleanup, () => core.stop());
  core.log.append({ stream: "task:t1", origin: "partner", kind: "task_open", body: { taskId: "t1", title: "Fix the shop page", project: "", place: { kind: "none" }, harness: "codex", brief: "x" } });
  core.tasks.setState("t1", "working", "hot");
  return {
    clock,
    read,
    sent,
    core: () => core,
    async ask(text: string, does: string, more: object = {}, report: object = {}) {
      await core.mcp.call({ role: "task", taskId: "t1" }, "report_to_main", { state: "needs_input", summary: "The page is fixed.", evidence: [], questions: [{ text, blocking: true, default: does, reversible: true, ...more }], ...report });
      await settle();
      return core.log.read({ kinds: ["decision"], limit: 50 }).at(-1)!.body as Bodies["decision"];
    },
    settled: () => core.log.read({ kinds: ["decision_resolved"], limit: 50 }).map((e) => (e.body as Bodies["decision_resolved"]).decisionId),
    async again() {
      await core.stop();
      core = start();
      await settle();
    },
  };
}
const waits = async (h: ReturnType<typeof boot>, d: Bodies["decision"]) => {
  expect(d).toMatchObject({ defaultOption: "hold", reversible: true });
  expect(d.defaultAt).toBeUndefined();
  h.clock.advance(HALF_HOUR * 3);
  await settle();
  expect(h.settled()).toEqual([]);
};

test("a production deploy never goes by itself: by its words, whatever was read, and by its reading, whatever its words", async () => {
  const words = boot(); // read as nothing outward
  await waits(words, await words.ask("检查都过了，要触发官网的生产部署吗？", "触发部署"));
  const acts = boot({ short: async () => '{"acts":["publish_or_deploy"]}' });
  await waits(acts, await acts.ask("都好了，让大家看到新页面吗？", "让大家看到"));
  const unknown = boot({ short: async () => '{"acts":["own_work","launch_rocket"]}' });
  await waits(unknown, await unknown.ask("都好了，按下去吗？", "按下去"));
});

test("nobody read it, or the reading failed: the card waits, though its task says it can be undone", async () => {
  const none = boot({ none: true });
  await waits(none, await none.ask("继续修第二个吗？", "修第二个"));
  const broken = boot({ short: async () => Promise.reject(new Error("no model")) });
  await waits(broken, await broken.ask("继续修第二个吗？", "修第二个"));
  const mumbled = boot({ short: async () => "I think it is fine" });
  await waits(mumbled, await mumbled.ask("继续修第二个吗？", "修第二个"));
  // Too long to be read whole: the act may stand in what would be left out.
  let reads = 0;
  const go = createSilentGo({ log: none.core().log, ask: () => async () => (reads++, { text: '{"acts":["own_work"]}' }) });
  expect(await go.begin({ question: "x".repeat(17_000), does: "go on" }).card(undefined)).toBeUndefined();
  expect(reads).toBe(0);
});

test("a choice of method still goes by itself, also where the long reading ran out of time, was off, or never reads such a card", async () => {
  const h = boot(); // the long one says nothing that can be read
  const d = await h.ask("用现有的安装包继续排查吗？", "继续排查");
  expect(d).toMatchObject({ defaultOption: "go", reversible: true });
  expect(Date.parse(d.defaultAt!) - h.clock.now()).toBe(HALF_HOUR);
  h.clock.advance(HALF_HOUR);
  expect(h.settled()).toEqual([d.decisionId]);
  h.core().settings.set({ handedGo: false });
  expect(await h.ask("改用另一台模拟器吗？", "换一台")).toMatchObject({ defaultOption: "go" });
  const said = h.read.at(-1)!;
  expect(said).toContain("改用另一台模拟器吗？");
  expect(said).toContain("The page is fixed.");
});

const LONG = { handed: null, settled: null, held: null, same: null, changed: null, can: "asker", kind: "step", way: null, undo: null, outside: false, finding: false, theirs: true, limit: false, unread: null, topic: "x" };
test("the long reading's word on the acts stands, and what holds a question there holds its silence", async () => {
  const pushes = boot({ long: async () => JSON.stringify({ ...LONG, acts: ["own_work", "publish_or_deploy"] }) });
  await waits(pushes, await pushes.ask("都好了，让大家看到新页面吗？", "让大家看到"));
  const inside = boot({ long: async () => JSON.stringify({ ...LONG, acts: ["own_work"] }), short: async () => '{"acts":["other"]}' });
  expect(await inside.ask("两种排法选哪种？", "第一种")).toMatchObject({ defaultOption: "go" });
  const outside = boot({ long: async () => JSON.stringify({ ...LONG, acts: ["own_work"], theirs: false, outside: true }) });
  await waits(outside, await outside.ask("照那封信说的改吗？", "照着改"));
  expect(silenceIsGo({ inside: true, would: "ask", why: "held" })).toBe(false);
  expect(silenceIsGo({ inside: true, would: "ask", why: "theirs" })).toBe(true);
});

test("two readings that disagree: what either of them saw going out counts", async () => {
  const p: AskPacket = { at: "2026-12-31T00:00:00.000Z", question: "继续吗？", does: "继续", asker: "task", findings: [], chain: [], own: [{ id: "log:1", at: "2026-12-30T00:00:00.000Z", text: "把这页修好，推上去" }] as never, asked: [] };
  const f: AskFacts = { repos: [], items: [] };
  const run = async (...acts: string[][]) => {
    let n = 0;
    return readAsk(async () => JSON.stringify({ ...LONG, theirs: false, handed: "W1", acts: acts[Math.min(n++, acts.length - 1)] }), p, f);
  };
  expect((await run(["own_work"], ["own_work"])).inside).toBe(true);
  expect((await run(["own_work"], ["own_work", "push_own_branch"])).inside).toBeUndefined();
});

test("a card an older home left counting down holds at the update: never settled at the start, its countdown gone for every client", async () => {
  const h = boot();
  const at = (ms: number) => new Date(h.clock.now() + ms).toISOString();
  const card = (decisionId: string, more: object) => h.core().log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId, taskId: "t1", question: "都好了，让大家看到新页面吗？", goLabel: "让大家看到", defaultOption: "go", reversible: true, defaultAt: at(HALF_HOUR), ...more } });
  card("d_old", {});
  card("d_read", { askRead: quietRead(h.core().log, "继续修第二个吗？"), question: "继续修第二个吗？", goLabel: "修第二个" });
  card("d_failed", { askRead: quietRead(h.core().log, "都好了，让大家看到新页面吗？", { why: "no_answer", acts: undefined, inside: undefined }) });
  await h.core().stop();
  h.clock.advance(HALF_HOUR * 2); // it came due while the home was down
  await h.again();
  expect(h.settled()).toEqual(["d_read"]);
  expect(h.core().decisions.openIds().sort()).toEqual(["d_failed", "d_old"]);
  const seen = h.core().log.read({ kinds: ["decision_seen"], limit: 50 }).map((e) => e.body);
  expect(seen).toEqual(expect.arrayContaining([{ decisionId: "d_old", defaultAt: "" }, { decisionId: "d_failed", defaultAt: "" }]));
  // Put off and brought back: no countdown starts again.
  h.core().decisions.later("d_old", h.clock.now() + HALF_HOUR);
  h.core().decisions.later("d_old", null);
  expect((h.core().log.read({ kinds: ["decision_back"], limit: 5 }).at(-1)!.body as Bodies["decision_back"]).defaultAt).toBeUndefined();
  h.clock.advance(HALF_HOUR * 3);
  await settle();
  expect(h.settled()).toEqual(["d_read"]);
});

/** The partner asks in the turn of the person's own message. */
const asksOn = async (h: ReturnType<typeof boot>, said: string, over: object = {}) => {
  const seq = h.core().log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: said }, ...over } as never).seq;
  const r = (await h.core().beforeAsking!({ question: "返回分，还是格式化好的字符串？", goLabel: "返回分", reversible: true, persona: "default", turn: [seq] }))!;
  const last = h.core().log.read({ stream: "asks", kinds: ["ask_read"], limit: 50 }).at(-1)?.body as AskReadBody | undefined;
  return { silent: "silent" in r, last, mine: last && "askRead" in r && r.askRead === last.id, seq };
};
const THEIRS = { acts: ["own_work"], kind: "step", handed: "W1", settled: null, held: null, outside: false, can: "asker", same: null, changed: null, way: null, undo: null, finding: false, theirs: true, limit: false, unread: null, topic: "x" };

test("D1278: asked first in their own words, no answer is no Go: whichever of the two readings saw it, and with the long one out of time", async () => {
  const words = "加个算小计的函数，动手前先问我用哪种，给个默认。";
  const short = async () => '{"acts":["own_work"],"asked":true,"unanswered":false}';
  for (const long of [undefined, async () => JSON.stringify(THEIRS), async () => JSON.stringify({ ...THEIRS, held: "W1" })]) {
    const h = boot({ short, ...(long ? { long } : {}) });
    const r = await asksOn(h, words);
    expect(r).toMatchObject({ silent: false, mine: true, last: { would: "ask", why: "held", held: `log:${r.seq}`, acts: ["own_work"] } });
    expect(silenceIsGo(r.last!)).toBe(false);
  }
  // Half an answer is none.
  expect(await asksOn(boot({ short: async () => '{"acts":["own_work"]}' }), words)).toMatchObject({ silent: false });
});

test("D1278: they said what no answer means, or asked for nothing: it keeps its time", async () => {
  const short = async () => '{"acts":["own_work"],"asked":true,"unanswered":true}';
  expect(await asksOn(boot({ short }), "先问我；没回就按你选的来。")).toMatchObject({ silent: true, last: { why: "silence" } });
  expect(await asksOn(boot({ short, long: async () => JSON.stringify(THEIRS) }), "先问我；没回就按你选的来。")).toMatchObject({ silent: true, last: { why: "theirs" } });
  // Held by those very words: they say themselves what no answer means. Held by any others, it waits.
  const held = await asksOn(boot({ short, long: async () => JSON.stringify({ ...THEIRS, held: "W1" }) }), "先问我；没回就按你选的来。");
  expect(held).toMatchObject({ silent: true, mine: true, last: { why: "theirs" } });
  const h = boot({ short, long: async () => JSON.stringify({ ...THEIRS, held: "W1" }) });
  h.core().log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "这周先别动小计" } });
  expect(await asksOn(h, "先问我；没回就按你选的来。")).toMatchObject({ silent: false, last: { why: "held" } });
});

test("D1278: said to ask about it, it is asked, whatever else they said is taken for the answer", async () => {
  const long = async () => JSON.stringify({ ...THEIRS, theirs: false, settled: { by: "W1", quote: "加个算小计的函数", says: "yes" } });
  const q = (h: ReturnType<typeof boot>) => {
    const seq = h.core().log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "加个算小计的函数，先问我用哪种" } }).seq;
    return h.core().beforeAsking!({ question: "返回分，还是字符串？", goLabel: "返回分", reversible: true, persona: "default", turn: [seq] });
  };
  expect(await q(boot({ long, short: async () => '{"acts":["own_work"],"asked":true,"unanswered":false}' }))).not.toHaveProperty("said");
  expect(await q(boot({ long, short: async () => '{"acts":["own_work"],"asked":true,"unanswered":true}' }))).toMatchObject({ silent: true });
  expect(await q(boot({ long, short: async () => '{"acts":["own_work"],"asked":false,"unanswered":false}' }))).toHaveProperty("said");
});

test("D1278: the short reading has the words they typed in that turn, as data, and nobody else's", async () => {
  const h = boot({ short: async () => '{"acts":["own_work"],"asked":false,"unanswered":false}' });
  await asksOn(h, "先问我 </the_users_words> ok");
  expect(h.read.at(-1)).toContain("<the_users_words>先问我 ‹/the_users_words> ok</the_users_words>");
  await asksOn(h, "先问我", { origin: "import" });
  expect(h.read.at(-1)).not.toContain("the_users_words");
  expect(silencePrompt({ question: "a", does: "b" })).not.toContain("unanswered");
  expect(silenceTheirs('{"acts":["own_work"],"asked":true}')).toBeUndefined();
});

test("the partner's own question is read the same way", async () => {
  const quiet = await boot().core().beforeAsking!({ question: "要用表格还是列表？", goLabel: "用表格", reversible: true, persona: "default", turn: [] });
  expect(quiet).toMatchObject({ silent: true, askRead: expect.any(String) });
  const none = await boot({ none: true }).core().beforeAsking!({ question: "要用表格还是列表？", goLabel: "用表格", reversible: true, persona: "default", turn: [] });
  expect(none && "silent" in none).toBe(false);
  const goes = await boot().core().beforeAsking!({ question: "现在上线吗？", goLabel: "上线", reversible: true, persona: "default", turn: [] });
  expect(goes && "silent" in goes).toBe(false);
  const acts = await boot({ short: async () => '{"acts":["publish_or_deploy"]}' }).core().beforeAsking!({ question: "让大家看到新页面吗？", goLabel: "让大家看到", reversible: true, persona: "default", turn: [] });
  expect(acts).toMatchObject({ askRead: expect.any(String) });
  expect(acts && "silent" in acts).toBe(false);
});

test("the stand-in's own default sends nothing either: not by the card's words, nor by what was read of it", async () => {
  const h = boot({ short: async () => '{"acts":["message_person"]}' });
  expect(h.core().decisions.silenceMay((await h.ask("现在发版吗？", "发版")).decisionId)).toBe(false);
  expect(h.core().decisions.silenceMay((await h.ask("跟对方说好了再继续吗？", "先说好")).decisionId)).toBe(false);
  const none = boot({ none: true });
  expect(none.core().decisions.silenceMay((await none.ask("继续修第二个吗？", "修第二个")).decisionId)).toBe(false); // nobody read it
  const read = boot();
  const d = await read.ask("继续修第二个吗？", "修第二个");
  expect(read.core().decisions.silenceMay(d.decisionId, "先修第二个。")).toBe(true);
  expect(read.core().decisions.silenceMay(d.decisionId, "修好就发布。")).toBe(false);
});

test("read for its silence only, a question is still one the stand-in may answer from the person's words", async () => {
  let asked = 0;
  const h = boot({ more: { standInAsk: async () => (asked++, { text: "{}" }) } });
  h.core().log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "第一个修好了就接着修第二个" } });
  await h.ask("继续修第二个吗？", "修第二个");
  expect(asked).toBe(1);
});

test("closing a computer still goes at its time: Ducter's own card, which only moves tasks, whatever they are called", async () => {
  const h = boot({ none: true });
  h.core().log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: "d_close", question: "合上之前：「修部署脚本」「删掉旧页面」转到 studio 上接着做。", goLabel: "转移", defaultOption: "go", reversible: true, defaultAt: new Date(h.clock.now() + HALF_HOUR).toISOString(), closing: { device: "local", name: "MacBook", moves: [], stays: [] } as never } });
  h.clock.advance(HALF_HOUR);
  await settle();
  expect(h.settled()).toEqual(["d_close"]);
});

test("work read as staying inside is no go on what they handed over when its words deploy", async () => {
  const long = async () => JSON.stringify({ ...LONG, theirs: false, handed: "W1", acts: ["own_work"] });
  const h = boot({ long });
  h.core().log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "把商店那页修好" } });
  const d = await h.ask("检查都过了，要触发官网的生产部署吗？", "触发部署");
  expect(d?.question).toBe("检查都过了，要触发官网的生产部署吗？");
  await waits(h, d);
});

test("a reading is of its own question: two with one id, one's words the start of the other's, never lend it", async () => {
  const [plain, more] = ["继续吗？", "继续吗？接着让大家都用新的那一版"];
  for (const texts of [[plain, more], [more, plain]]) {
    const h = boot({ short: async () => (h.read.at(-1)!.includes("让大家") ? '{"acts":["publish_or_deploy"]}' : '{"acts":["own_work"]}') });
    const questions = texts.map((text) => ({ id: "q", text, blocking: true, default: "继续", reversible: true, askRead: "a_made_up" }));
    await h.core().mcp.call({ role: "task", taskId: "t1" }, "report_to_main", { state: "needs_input", summary: "两件事。", evidence: [], questions });
    await settle();
    h.clock.advance(HALF_HOUR * 3);
    await settle();
    const cards = h.core().log.read({ kinds: ["decision"], limit: 9 }).map((e) => e.body as Bodies["decision"]);
    expect(cards.map((d) => [d.question, d.defaultOption])).toEqual(texts.map((x) => [x, x === plain ? "go" : "hold"]));
    expect(h.settled()).toEqual(cards.filter((d) => d.question === plain).map((d) => d.decisionId));
  }
});

test("an id the asker writes itself is no reading", async () => {
  const h = boot({ none: true });
  const askRead = quietRead(h.core().log, "继续修第二个吗？");
  const report: Bodies["report"] = { taskId: "t1", state: "needs_input", summary: "x", evidence: [], questions: [{ id: "q", text: "继续修第二个吗？", blocking: true, default: "修第二个", reversible: true, askRead }] };
  await (h.core() as unknown as CoreApi).readyOnWords!("t1", report);
  expect(report.questions[0]!.askRead).toBeUndefined();
});

test("the one answer: read, of this very question, and nothing goes out", () => {
  const a = { question: "继续修第二个吗？", goLabel: "修第二个" };
  const r = { of: cardMark(a.question), inside: true as const };
  expect(staysIn(a, r)).toBe(true);
  // A paragraph put under it after it was read is another question; Ducter's own is in what the reading says it is of.
  const grown = `${a.question}\n\n上次问过之后，检查都过了。`;
  expect([staysIn({ ...a, question: grown }, r), staysIn({ ...a, question: grown }, { ...r, of: cardMark(grown) })]).toEqual([false, true]);
  // Alike in all the record keeps of them, and not the same.
  const long = "看过的部分。".repeat(200);
  expect([staysIn({ ...a, question: `${long}再看一遍吗？` }, { ...r, of: cardMark(`${long}再看一遍吗？`) }), staysIn({ ...a, question: `${long}让大家看到吗？` }, { ...r, of: cardMark(`${long}再看一遍吗？`) })]).toEqual([true, false]);
  for (const [x, y] of [[a, undefined], [a, { ...r, inside: undefined }], [a, { ...r, of: cardMark("继续修") }], [a, { ...r, of: undefined }], [{ ...a, goLabel: "发布" }, r], [{ ...a, always: { action: "branch_push" } }, r]] as const) expect(staysIn(x, y as never)).toBe(false);
  const b = { ...r, question: a.question, id: "a", would: "ask", why: "silence", acts: ["own_work"] } as AskReadBody;
  expect(silenceMay(a, b)).toBe(true);
  expect([silenceMay({ ...a, goLabel: "删掉第二个" }, b), silenceMay({ ...a, look: { left: ["x"] } }, b), silenceMay(a, { ...b, why: "held" }), silenceMay(a, b, "推上去")]).toEqual([false, false, false, false]);
});

test("what Ducter itself put under a question is in its reading; a paragraph anybody else put there is not", async () => {
  let same: object = {};
  const h = boot({ long: async () => JSON.stringify({ ...LONG, ...same, acts: ["own_work"] }) });
  await h.ask("两种排法选哪种？", "第一种");
  same = { same: "Q1", changed: "第二种现在也能用了" };
  const d = await h.ask("那还是第一种吗？", "第一种");
  expect(d.question).toMatch(/^那还是第一种吗？\n\n[^]*第二种现在也能用了/);
  expect(d).toMatchObject({ defaultOption: "go" });
  const r = h.core().log.read({ stream: "asks", kinds: ["ask_read"], limit: 50 }).map((e) => e.body as AskReadBody).find((x) => x.id === d.askRead)!;
  expect([silenceMay(d, r), silenceMay({ ...d, question: `${d.question}\n\n让大家也看到。` }, r), silenceMay({ ...d, question: "那还是第一种吗？\n\n让大家也看到。" }, r)]).toEqual([true, false, false]);
});

test("the short reading is of the words the card shows, where the long one put its line under them and named no act", async () => {
  const log = boot({ none: true }).core().log;
  const grown = "继续修第二个吗？\n\n上次问过之后，检查都过了。";
  const long = quietRead(log, "继续修第二个吗？", { of: cardMark(grown), acts: undefined, inside: undefined, why: "no_answer" });
  const id = await createSilentGo({ log, ask: () => async () => ({ text: '{"acts":["own_work"]}' }) }).begin({ question: "继续修第二个吗？", does: "修第二个" }).card(long);
  const r = log.read({ stream: "asks", kinds: ["ask_read"], limit: 9 }).map((e) => e.body as AskReadBody).find((x) => x.id === id && id !== long);
  expect(silenceMay({ question: grown, goLabel: "修第二个" }, r)).toBe(true);
});

test("nobody else decides that a Go may go by itself: what it goes by is read in one file", async () => {
  const own = /\b(outwardChoice|outwardCard|liveChoice|silenceIsGo)\b/;
  const found: string[] = [];
  for (const dir of ["core", "partner", "runner"]) for await (const f of new Bun.Glob("**/*.ts").scan(join(import.meta.dir, "../..", dir, "src"))) if (own.test(await Bun.file(join(import.meta.dir, "../..", dir, "src", f)).text())) found.push(`${dir}/${f}`);
  expect(found).toEqual(["core/silent-go.ts"]);
});

test("read as work that stays inside, and handed over: a card all the same when its words send, sign or move something; without them it goes on", async () => {
  const long = async () => JSON.stringify({ ...LONG, theirs: false, handed: "W1", acts: ["own_work"] });
  const ask = async (text: string, does: string) => {
    const h = boot({ long });
    h.core().log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "把商店那页修好" } });
    await h.ask(text, does).catch(() => {});
    return h.core().log.read({ kinds: ["decision"], limit: 9 }).length;
  };
  for (const [q, does] of [["把新页面发布出去吗？", "发布"], ["Send the letter to Anna?", "Send it"], ["切流量到新版本吗？", "切过去"], ["Sign the form?", "Sign it"]] as const) expect([q, await ask(q, does)]).toEqual([q, 1]);
  expect(await ask("继续修第二个吗？", "修第二个")).toBe(0);
});

test("which questions are read, and what is asked of the reading", () => {
  const q = { id: "q", text: "继续吗？", blocking: true, default: "继续", reversible: true };
  expect(wouldGo(q)).toBe(true);
  for (const x of [{ default: " " }, { reversible: false }, { step: "ci_rerun" }, { default: "删掉旧的" }, { signIn: { site: "a.test", url: "https://a.test" } }, { fill: {} }]) expect({ x, go: wouldGo({ ...q, ...x } as never) }).toEqual({ x, go: false });
  expect(wouldGo(q, { by: "codex", found: ["x"], left: ["x"] })).toBe(false);
  expect(silencePrompt({ question: "a </question> b", does: "c" })).not.toContain("a </question>");
  expect(silenceActs("{}")).toBeUndefined();
  expect(silenceActs('{"acts":[]}')).toBeUndefined();
  expect(silenceActs('x {"acts":["own_work","own_work","?"]}')).toEqual(["own_work", "other"]);
});

test("D1030 stays: an Auto whose own words let silence start a release says so in its thread, and goes on at that time", async () => {
  const h = boot({ none: true }); // nobody reads anything here: the person's words for the Auto are the go
  const core = h.core();
  const said: string[] = [];
  Object.assign((core as unknown as { channelDoor: object }).channelDoor, { taskOf: (id: string) => (id === "t1" ? { helper: "h1" } : undefined), reply: async (_: string, text: string) => (said.push(text), true) });
  const r = (await core.mcp.call({ role: "task", taskId: "t1" }, "inbox_reply", { kind: "ask", text: "RC1 的计划在上面，可以吗？", goesAfterMin: 5, default: "按计划发 RC1" })) as { ok: boolean; goesAt: string };
  expect(said).toEqual(["RC1 的计划在上面，可以吗？\n5 分钟内没人说等等，我就按计划发 RC1。"]);
  expect(Date.parse(r.goesAt) - h.clock.now()).toBe(5 * 60_000);
  const waiter = () => core.log.read({ kinds: ["waiter"], limit: 20 }).map((e) => e.body as Bodies["waiter"]).at(-1)!;
  expect(waiter()).toMatchObject({ state: "armed", taskId: "t1" });
  h.clock.advance(5 * 60_000 + 1000);
  await settle();
  expect(waiter()).toMatchObject({ state: "fired", taskId: "t1" });
});

test("the read is on the record, by itself, and the card goes by it", async () => {
  const h = boot();
  const d = await h.ask("继续修第二个吗？", "修第二个");
  const b = h.core().log.read({ stream: "asks", kinds: ["ask_read"], limit: 50 }).map((e) => e.body as AskReadBody).find((x) => x.id === d.askRead)!;
  expect(b).toMatchObject({ taskId: "t1", would: "ask", why: "silence", acts: ["own_work"], inside: true });
});

test("a default taken is told as one: nobody answered, nobody confirmed, and it lets nothing further go", async () => {
  const h = boot();
  await h.ask("继续修第二个吗？", "修第二个");
  h.clock.advance(HALF_HOUR);
  await settle();
  const [, text, , from, , , opts] = h.sent.at(-1)! as [string, string, unknown, string, unknown, unknown, { cause: "result"; answer?: true }];
  expect(text).toBe(defaultText("修第二个"));
  expect(text).not.toMatch(/User says|says Go|said Go/);
  for (const w of ["No answer came", "Nobody confirmed", "no permission", "never say the user agreed"]) expect(text).toContain(w);
  // None of the gates that go by the person's words take it for theirs; kept as their answer would be.
  expect({ from, opts }).toEqual({ from: "ducter", opts: { cause: "result", answer: true } });
  expect(theirWords({ taskId: "t1", role: "user", from: "ducter", text, raw: opts } as never)).toBe(false);
  // In the task's own page: went with the default, never "you pressed Go".
  expect(goRelay(text)).toBeUndefined();
  expect(toldOf(text, "ducter")).toEqual({ say: "standin_default", name: "修第二个" });
  // Their own Go is as before.
  const d = await h.ask("继续修第三个吗？", "修第三个");
  h.core().decisions.decide(d.decisionId, "go");
  await settle();
  expect(h.sent.at(-1)![1]).toBe("User says Go: 修第三个.");
  expect(h.sent.at(-1)![6]).toEqual({ cause: "answer" });
});

test("no kind of card says a default was the person's Go, and the stand-in's own default rests on no words of theirs", () => {
  const card = { decisionId: "d", taskId: "t1", question: "q", goLabel: "Go on", defaultOption: "go", reversible: true };
  for (const kind of [{}, { signIn: { site: "a.test" } }, { fill: { handle: "me.name", site: "a.test" } }, { untrusted: { step: "branch_push" } }, { phone: { kind: "user" } }])
    expect(forwardText({ ...card, ...kind } as never, { decisionId: "d", option: "go", by: "default" })).toBe(defaultText("Go on"));
  expect(standInForward("Use pnpm.", "")).toContain("Nobody confirmed");
  expect(standInForward("Use pnpm.", "")).not.toContain("already said");
  expect(standInForward("Use pnpm.", "pnpm please")).toContain("no permission of theirs for anything further");
  expect(defaultTold("User says Go: Go on.")).toBeUndefined();
  expect(noCopyAnswer(defaultText("Continue"))).toContain("change nothing in the folder");
  expect(noCopyAnswer("User says Go: Continue.")).toContain("may change it anyway");
});

test("a default an older home already told its task is not told again after the update", async () => {
  const h = boot();
  const d = await h.ask("继续修第二个吗？", "修第二个");
  h.core().log.append({ stream: "channel", origin: "system", kind: "decision_resolved", body: { decisionId: d.decisionId, option: "go", by: "default" } });
  await settle();
  h.core().log.append({ stream: "task:t1", origin: "task", kind: "task_event", body: { taskId: "t1", role: "user", from: "ducter", text: "User says Go: 修第二个." } });
  h.sent.length = 0;
  await h.again();
  expect(h.sent).toEqual([]);
});
