// D1220: what the person wants of a task stays with it, whole, however much is said after it. On hel a
// weekend task's standing wants fell off a list of the newest words, pushed out by later questions, used-up
// answers and the partner's own notes. The words here are made up: a trip and a report, unlike work.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies } from "@ducter/protocol";
import { markWords } from "@ducter/protocol/src/marked-note.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore, type Core } from "../src/core.ts";
import { cutAt, holdsAsk, holdsPrompt, ownSentences, parseHolds, UnreadableAnswer, type HoldsAsk, type HoldsFacts } from "../src/holds-ask.ts";
import { CATCH_UP, createHolds } from "../src/holds.ts";
import { NOTE_ROOM, OLDER_ROOM, recordNews, saidText, wordId, tokensOf, whatHolds, type SaidWord } from "../src/said-so-far.ts";
import { tempDir, tick } from "./helpers.ts";

const T = "ttrip001";
const WANT = "住的地方都要离火车站走路十分钟以内。";
const NOW = Date.parse("2026-12-20T03:00:00Z");

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

/** A reader that goes by a list the test gives: sentence -> holds; and what ends what. */
const reader = (holds: (s: string) => boolean, over: (f: HoldsFacts) => number[] = () => []): HoldsAsk =>
  holdsAsk(async (prompt) => {
    const f = facts.at(-1)!;
    if (prompt.includes("<earlier n=")) return { text: JSON.stringify({ lines: [...prompt.matchAll(/<earlier n="(\d+)">/g)].map((m) => ({ n: Number(m[1]), left: "gone" })) }) };
    if (prompt.includes("<list>")) return { text: JSON.stringify({ over: over(f) }) };
    const lines = ownSentences(f.message.text).map(([a, b]) => f.message.text.slice(a, b));
    expect(prompt).toContain(lines[0]!.replace(/\s+/g, " "));
    return { text: JSON.stringify({ belong: lines.flatMap((s, i) => (holds(s) ? [i + 1] : [])) }) };
  });
let facts: HoldsFacts[] = [];
const noting = (ask: HoldsAsk): HoldsAsk => (f) => (facts.push(f), ask(f));

function boot(o: { dir?: string; ask?: HoldsAsk } = {}) {
  facts = [];
  const t = o.dir ? undefined : tempDir();
  const dir = o.dir ?? join(t!.dir, "data");
  const core: Core = startCore({ dataDir: dir, port: 0, push: false, batchMs: 5, clock: new FakeClock(NOW), defaultDelayMs: 60_000, ...(o.ask ? { holdsAsk: noting(o.ask) } : {}) });
  let up = true;
  const stop = async () => void (up && ((up = false), await core.stop()));
  if (t) stops.push(t.cleanup);
  stops.push(stop);
  core.settings.set({ language: "zh" });
  return { core, dir, stop };
}
type Boot = ReturnType<typeof boot>;
let clock = NOW;
const open = (b: Boot, media?: Bodies["task_open"]["media"]) => {
  b.core.log.append({ stream: `task:${T}`, origin: "partner", kind: "task_open", body: { taskId: T, title: "春天的旅行", project: "", place: { kind: "none", device: "local" }, harness: "codex", brief: "排一个五天的行程。", ...(media ? { media } : {}) } } as never);
  b.core.tasks.setState(T, "working", "hot");
};
const hear = (b: Boot, text: string, body: Partial<Bodies["task_event"]> = {}) =>
  b.core.log.append({ stream: `task:${T}`, origin: "task", kind: "task_event", body: { taskId: T, role: "user", text, from: "user", at: new Date((clock += 60_000)).toISOString(), ...body } } as never);
const note = (b: Boot, text: string, words: string[] = []) => hear(b, markWords({ who: "Ducter", words: words.map((x) => ({ text: x, at: new Date((clock += 60_000)).toISOString() })), note: text }), { from: "partner", conversation: true });
/** Until nobody was asked anything for a while. */
const settle = async () => {
  for (let quiet = 0, n = facts.length; quiet < 25; n = facts.length) await tick(), (quiet = facts.length === n ? quiet + 1 : 0);
};
const record = (b: Boot) => b.core.record!(T).text;
const reads = (b: Boot) => b.core.log.read({ stream: `task:${T}`, kinds: ["said_read"], limit: 500 }).map((e) => e.body as Bodies["said_read"]);

test("a standing want is there word for word after forty later messages, and a question takes nobody's place", async () => {
  const b = boot({ ask: reader((s) => s.includes("要离") || s.includes("不坐")) });
  open(b);
  hear(b, `先看看有没有票？${WANT}订好了告诉我一声。`);
  for (let n = 0; n < 40; n++) hear(b, n % 2 ? `进展怎么样了？第${n}次问。` : `把第${n}天的票先查一下，${"细".repeat(300)}。`);
  await settle();
  expect(reads(b)).toHaveLength(41);
  const text = record(b);
  expect(text).toContain(`…… ${WANT} ……`);
  // The newest few are there whatever they are; the questions before them are gone.
  expect(text).toContain("第39次问");
  expect(text).toContain("第37次问");
  expect(text).not.toContain("第35次问");
  expect(text).not.toContain("放不下");
  expect(text).not.toContain("订好了告诉我一声");
});

test("words that answer an older want differently end it, by its own piece only; said again, it holds again", async () => {
  const later = "改一下，住海边就好，远一点没关系。";
  const b = boot({ ask: reader((s) => /要离|海边|不坐/.test(s), (f) => (f.message.text === later ? [f.list.findIndex((x) => x.text === WANT) + 1] : [])) });
  open(b);
  hear(b, `${WANT}顺便问下天气。不坐红眼航班。`);
  hear(b, later);
  for (let n = 0; n < 4; n++) hear(b, `在吗${n}`);
  await settle();
  expect(record(b)).not.toContain(WANT);
  expect(record(b)).toContain("不坐红眼航班。");
  expect(record(b)).toContain(later);
  // It doesn't go without a word: where to read it is said.
  expect(record(b)).toMatch(/有 \d+ 条话略去了一部分或全部.*fromSeq 分别是 [\d, ]+。/);
  // The session that has the old list hears what changed, and by what.
  expect(b.core.keeps.recordFor(T, { since: { rules: [], changed: [] } }).news).toContain("以后说的为准");
  hear(b, `${WANT}顺便问下天气。不坐红眼航班。`);
  for (let n = 5; n < 9; n++) hear(b, `在吗${n}`);
  await settle();
  expect(record(b)).toContain(WANT);
});

const WALK = "每天最多走一万步。";
const SEA = "第三天加一个能看海的地方。";
/** The cheap model's three questions, answered by hand; which were asked, in order. `left`: what is left of each line named, the same twice or one after the other. */
const left = (...xs: string[]) => JSON.stringify({ lines: xs.map((x, i) => ({ n: i + 1, asks: "a", later: "b", left: x })) });
const three = (o: { belong?: string; over?: string; left?: string | string[] }) => {
  const asked: string[] = [];
  let n = 0;
  const ask = holdsAsk(async (p) => {
    const q = p.includes("<earlier n=") ? "left" : p.includes("<list>") ? "over" : "belong";
    asked.push(q);
    const text = q === "left" && Array.isArray(o.left) ? o.left[n++] : (o[q] as string | undefined);
    if (text === undefined) throw new Error("no agent");
    return { text };
  });
  return { ask, asked };
};

test("the person's own words are never put up to be ended by words passed on, which end nothing unless they hold", async () => {
  const list = [{ word: "own", part: 0, text: WANT, own: true }, { word: "passed", part: 0, text: WALK, own: false }];
  const f = (own: boolean): HoldsFacts => ({ title: "t", list, message: { text: SEA, own } });
  const a = { belong: '{"belong":[1]}', over: '{"over":[1]}', left: left("gone") };
  expect((await three(a).ask(f(true))).over).toEqual([{ word: "own", part: 0 }]);
  expect((await three(a).ask(f(false))).over).toEqual([{ word: "passed", part: 0 }]);
  const none = three({ ...a, belong: '{"belong":[]}' });
  expect(await none.ask(f(false))).toEqual({ holds: [] });
  expect(none.asked).toEqual(["belong", "belong"]);
  for (const bad of ["", "nothing", '{"belong":[3]}', '{"belong":"1"}', "{}"]) expect(three({ belong: bad }).ask(f(true))).rejects.toThrow();
});

test("two readings that agree end an older want; one alone is never dropped in silence, it is a question; no clear answer ends nothing", async () => {
  const list = [WANT, WALK].map((text, i) => ({ word: `w${i}`, part: 0, text, own: false }));
  const f: HoldsFacts = { title: "t", list, message: { text: SEA, own: false } };
  const o = { belong: '{"belong":[1]}', over: '{"over":[1,2]}' };
  const whole = { holds: [[0, SEA.length]] } as never;
  expect(await three({ ...o, left: left("stands", "gone") }).ask(f)).toEqual({ ...(whole as object), over: [{ word: "w1", part: 0 }] } as never);
  // The fault this replaces: the two agreed on a real replacement every other time, and the split was lost.
  expect(await three({ ...o, left: [left("gone", "gone"), left("stands", "gone")] }).ask(f)).toEqual({ ...(whole as object), over: [{ word: "w1", part: 0 }], maybe: [{ word: "w0", part: 0 }] } as never);
  // Changed in part, both say: the page must not hold "3,000 each" beside "up to 4,500" as if nothing were the matter.
  expect(await three({ ...o, left: left("part", "stands") }).ask(f)).toEqual({ ...(whole as object), maybe: [{ word: "w0", part: 0 }] } as never);
  for (const x of [[left("part", "stands"), left("stands", "part")], left("stands", "stands"), "not sure", left("gone"), left("gone", "perhaps")]) expect(await three({ ...o, left: x }).ask(f)).toEqual(whole);
  expect(three(o).ask(f)).rejects.toThrow("no agent"); // the agent went, so the whole message waits
  expect(await three({ ...o, over: "not sure", left: left("gone") }).ask(f)).toEqual(whole);
  const usual = three({ ...o, over: '{"over":[]}' });
  await usual.ask(f);
  expect(usual.asked).toEqual(["belong", "over"]);
  expect(holdsPrompt(f)).not.toContain(WALK);
});

test("a message that is over once done still ends the line it goes against, and is kept because it does", async () => {
  const f: HoldsFacts = { title: "t", list: [{ word: "w", part: 0, text: "No photos.", own: true }], message: { text: "Put her old photos in.", own: true } };
  const o = { belong: '{"belong":[]}', over: '{"over":[1]}' };
  expect(await three({ ...o, left: left("gone") }).ask(f)).toEqual({ holds: [[0, f.message.text.length]], over: [{ word: "w", part: 0 }] });
  expect(await three({ ...o, left: [left("gone"), left("part")] }).ask(f)).toEqual({ holds: [[0, f.message.text.length]], maybe: [{ word: "w", part: 0 }] });
  expect(await three({ ...o, left: left("stands") }).ask(f)).toEqual({ holds: [] });
});

test("neighbouring sentences are one piece, cut from the message as it stands; the reader sees them by number", () => {
  const text = "第一天住京都。\n\n第二天去奈良！鹿要喂吗？";
  const f: HoldsFacts = { title: "t", list: [], message: { text, own: true } };
  expect(parseHolds('{"belong":[1,2]}', f).map(([a, b]) => text.slice(a, b))).toEqual(["第一天住京都。\n\n第二天去奈良！"]);
  expect(holdsPrompt(f)).toContain("3. 鹿要喂吗？");
});

test("that nothing of a message holds is believed only when it is said twice", async () => {
  const answers = ['{"belong":[],"over":[]}', '{"belong":[1],"over":[]}'];
  let n = 0;
  const ask = holdsAsk(async () => ({ text: answers[n++]! }));
  expect((await ask({ title: "t", list: [], message: { text: WANT, own: true } })).holds).toEqual([[0, WANT.length]]);
  n = 0;
  const other = holdsAsk(async () => (n++, { text: '{"belong":[],"over":[]}' }));
  expect(await other({ title: "t", list: [], message: { text: "去查票。", own: false } })).toEqual({ holds: [] });
  expect(n).toBe(2);
});

test("a message nobody could read stays whole, and is read once the reader answers again", async () => {
  let up = false;
  const good = reader((s) => s.includes("要离"));
  const b = boot({ ask: async (f) => (up ? good(f) : Promise.reject(new Error("no model"))) });
  open(b);
  hear(b, `${WANT}顺便问下天气。`);
  for (let n = 0; n < 5; n++) hear(b, `在吗${n}`);
  await settle();
  expect(reads(b)).toHaveLength(0);
  expect(record(b)).toContain(`${WANT}顺便问下天气。`);
  up = true;
  const again = boot({ dir: b.dir, ask: async (f) => good(f) });
  await b.stop();
  hear(again, "好了吗");
  await settle();
  expect(record(again)).toContain(WANT);
  expect(record(again)).not.toContain("顺便问下天气");
});

test("a reading is in the Log: a restart asks nothing again, and one for this turn only is never read", async () => {
  const b = boot({ ask: reader((s) => s.includes("要离")) });
  open(b);
  hear(b, WANT);
  hear(b, "先查今天的票。", { from: "partner", conversation: true, once: true });
  await settle();
  expect(facts.map((f) => f.message.text)).toEqual([WANT]);
  const was = record(b);
  await b.stop();
  const again = boot({ dir: b.dir, ask: reader(() => true) });
  await settle();
  expect(facts).toHaveLength(0);
  expect(record(again)).toBe(was);
});

test("the partner's notes have a small room of their own, and one whose step is done falls out", async () => {
  const b = boot({ ask: reader((s) => /要离|早餐/.test(s)) });
  open(b);
  note(b, "NOTE-OLD the list is in hotels.md", ["早餐要包在里面。"]);
  note(b, "NOTE-STEP open the second tab first");
  hear(b, WANT);
  b.core.log.append({ stream: `task:${T}`, origin: "task", kind: "report", body: { taskId: T, state: "done", summary: "好了", questions: [], evidence: [] } } as never);
  await settle();
  b.core.tasks.setState(T, "working", "hot");
  for (let n = 0; n < 12; n++) note(b, `NOTE-${n} ${"n".repeat(500)}`);
  await settle();
  const text = record(b);
  expect(text).toContain(WANT);
  expect(text).toContain("早餐要包在里面。");
  expect(text).toContain("NOTE-11");
  expect(text).not.toContain("NOTE-5 ");
  expect(text).not.toContain("NOTE-STEP");
  const notes = text.split("\n").filter((l) => l.includes("NOTE-"));
  expect(notes.join("").length).toBeLessThan(NOTE_ROOM + 300);
});

test("what doesn't fit is counted with where to read it; the newest, the person's own and the oldest go first", () => {
  const w = (n: number, own: boolean): SaidWord => ({ seq: n, taskId: T, at: `2026-12-20T0${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}:00Z`, text: `第${n}句${"字".repeat(900)}`, own, pieces: [{ part: 0, text: `第${n}句${"字".repeat(900)}` }] });
  const said = Array.from({ length: 40 }, (_, i) => w(40 - i, 40 - i <= 3));
  const text = saidText(said, "en", (at) => at);
  for (const n of [1, 2, 3, 4, 5, 38, 39, 40]) expect(text).toContain(`第${n}句`);
  const shown = [...text.matchAll(/第\d+句/g)].length;
  expect(text).toContain(`${40 - shown} more still hold and don't fit here`);
  expect(text).toMatch(/log_read stream "task:ttrip001" limit 1, fromSeq [\d, ]*36, 37\./);
  expect(tokensOf(text)).toBeLessThan(OLDER_ROOM + 2_000);
  expect(whatHolds(said)).toHaveLength(40);
});

test("over the room, the longest are shortened to one length before any is left out", () => {
  const w = (n: number, size: number): SaidWord => ({ seq: n, taskId: T, at: `2026-12-20T00:${String(n).padStart(2, "0")}:00Z`, text: `第${n}句${"字".repeat(size)}尾${n}`, own: false, pieces: [{ part: 0, text: `第${n}句${"字".repeat(size)}尾${n}` }] });
  const said = Array.from({ length: 30 }, (_, i) => w(30 - i, 30 - i <= 10 ? 1_100 : 60));
  const text = saidText(said, "en", (at) => at);
  for (let n = 1; n <= 30; n++) expect(text).toContain(`第${n}句`);
  for (let n = 11; n <= 30; n++) expect(text).toContain(`尾${n}”`);
  expect(text).not.toContain("尾1”");
  expect(text).not.toContain("more still hold");
  expect(tokensOf(text)).toBeLessThan(OLDER_ROOM + 2_000);
});

test("the pictures they gave are named where they are, and one that isn't there is left out", async () => {
  const b = boot();
  const ref = b.core.media.put(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"), { name: "车站地图.png" } as never) as { id: string; type: string; bytes: number };
  open(b, [{ ...ref, name: "车站地图.png" } as never, { ...ref, id: "0".repeat(64) } as never]);
  const r = b.core.record!(T);
  expect(r.text).toBe("");
  expect(r.files).toHaveLength(1);
  expect(await Bun.file(r.files[0]!.path).exists()).toBe(true);
  expect(r.pictures).toContain(r.files[0]!.path);
});


// What an independent check found (D1220, its second half).
const LIMITS = "No hotel over 900 a night.";
test("an Auto that rests or is over keeps its limits, and only one the person took away is said to be gone", async () => {
  let b = boot();
  open(b);
  const lang = "en" as const;
  /** The Auto as its record has it, read by a home that starts on it. */
  const as = async (over: object) => {
    const body = { keepId: "k1", title: "春天的旅行", from: { kind: "loop", taskId: T }, run: "in_task", said: "排一个五天的行程。", limits: LIMITS, speaks: "Only when a price drops.", wakes: [], life: "on", createdAt: new Date(NOW).toISOString(), ...over };
    b.core.log.append({ stream: "keep:k1", origin: "system", kind: "keep", body } as never);
    await b.stop();
    b = boot({ dir: b.dir });
    expect(b.core.keeps.get("k1")!.life).toBe((over as { life?: "on" }).life ?? "on");
  };
  await as({});
  const on = b.core.keeps.recordFor(T, { lang });
  expect(on.text).toContain(LIMITS);
  expect(on.text).toContain("Only when a price drops.");
  for (const life of ["paused", "ended"]) {
    await as({ life });
    const r = b.core.keeps.recordFor(T, { lang, since: on.mark });
    expect(r.text).toContain(LIMITS);
    expect(r.news).toBe("");
    await as({}); // it goes on: nothing it was told before is new
    expect(b.core.keeps.recordFor(T, { lang, since: r.mark }).news).toBe("");
  }
  // Taken away while it rests: that is news, and nothing else is.
  await as({ life: "paused", limits: undefined });
  const news = b.core.keeps.recordFor(T, { lang, since: on.mark }).news;
  expect(news).toContain("no longer there: “");
  expect(news).toContain(LIMITS);
  expect(news).not.toContain("price drops");
});

test("a message taken back ends nothing: what it ended holds again, and a session told of the end hears that", async () => {
  const later = "改一下，住海边就好，远一点没关系。";
  const b = boot({ ask: reader((s) => /要离|海边/.test(s), (f) => (f.message.text === later ? [1] : [])) });
  open(b);
  hear(b, WANT);
  hear(b, later, { clientId: "straight:9" });
  for (let n = 0; n < 4; n++) hear(b, `在吗${n}`);
  await settle();
  const told = b.core.keeps.recordFor(T);
  expect(told.text).not.toContain(WANT);
  b.core.log.append({ stream: `task:${T}`, origin: "system", kind: "task_event", body: { taskId: T, role: "system", from: "ducter", raw: { notHere: "straight:9" } } } as never);
  const now = b.core.keeps.recordFor(T, { since: told.mark });
  expect(now.text).toContain(WANT);
  expect(now.news).toContain(`${WANT}」又算数了`);
  expect(b.core.keeps.recordFor(T, { since: now.mark }).news).toBe("");
});

const other = (b: Boot, id: string, attention: string) => {
  b.core.log.append({ stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title: "一份报告", project: "", place: { kind: "none", device: "local" }, harness: "codex", brief: "写报告。" } } as never);
  b.core.tasks.setState(id, attention as never, attention === "working" ? "hot" : "archived");
};
const hearIn = (b: Boot, id: string, text: string, body: object = {}, origin = "task") => b.core.log.append({ stream: `task:${id}`, origin, kind: "task_event", body: { taskId: id, role: "user", text, from: "user", at: new Date((clock += 60_000)).toISOString(), ...body } } as never);

test("a conversation brought in and a task that is over are never read, and all tasks share one reader", async () => {
  let at = 0;
  let most = 0;
  const b = boot({ ask: async (f) => ((most = Math.max(most, ++at)), await tick(), at--, { holds: [[0, f.message.text.length]] }) });
  open(b);
  other(b, "tdone001", "done");
  for (let n = 0; n < 5; n++) hearIn(b, "tdone001", `以前说的${n}`, {}, "import");
  hearIn(b, "tdone001", "做完以后说的");
  // Their own conversation, taken up from the terminal: short, so it stays whole.
  for (let n = 0; n < 5; n++) hear(b, `终端里说的${n}`, { raw: { outside: true } });
  await settle();
  expect(facts).toHaveLength(0);
  expect(record(b)).toContain("终端里说的0");
  for (const id of ["tlive001", "tlive002"]) other(b, id, "working");
  for (let n = 0; n < 4; n++) for (const id of [T, "tlive001", "tlive002"]) hearIn(b, id, `${id}的话${n}`);
  await settle();
  expect(facts).toHaveLength(12);
  expect(most).toBe(1);
  // Once it no longer fits, what was said outside is read too.
  hear(b, `终端里的长话${"长".repeat(OLDER_ROOM * 2)}`, { raw: { outside: true } });
  await settle();
  expect(facts.some((f) => f.message.text.startsWith("终端里的长话"))).toBe(true);
});

const word = (n: number, text: string): SaidWord => ({ seq: n, taskId: T, at: new Date(NOW + n * 60_000).toISOString(), text, own: true });
test("an agent that isn't there is asked once and left alone for a while; a start reads only so much of the past", async () => {
  const many = Array.from({ length: 150 }, (_, i) => word(i + 1, `第${i}句${"字".repeat(100)}`)).reverse();
  const log = { head: () => 1_000, read: () => [], append: () => {}, subscribe: () => () => {} };
  let up = false;
  let asked = 0;
  const h = createHolds({ log: log as never, title: () => "", live: () => [T], said: () => many, backOffMs: 400 });
  stops.push(h.stop);
  h.setAsk(async (f) => {
    asked++;
    if (!up) throw new Error("no agent");
    many.find((w) => w.text === f.message.text)!.pieces = [];
    return { holds: [] };
  });
  await Bun.sleep(100);
  expect(asked).toBe(1);
  up = true;
  await Bun.sleep(700);
  expect(asked).toBeLessThanOrEqual(CATCH_UP + 1);
  expect(asked).toBeGreaterThan(10);
});

test("a wrong answer costs its own message only, and is asked three times at most", async () => {
  const b = boot({ ask: async (f) => (f.message.text.includes("坏") ? Promise.reject(new UnreadableAnswer("no answer")) : { holds: [[0, f.message.text.length]] }) });
  open(b);
  hear(b, "坏的一句。");
  for (let n = 0; n < 5; n++) hear(b, `好的第${n}句。`), await settle();
  expect(reads(b)).toHaveLength(5);
  expect(facts.filter((f) => f.message.text.includes("坏"))).toHaveLength(3);
});

test("nothing is ended that wasn't shown whole", async () => {
  const long = `${"每一章都要有图。".repeat(200)}最后一页绝不能写价格。`;
  const shown: string[] = [];
  const ask = holdsAsk(async (p) => (p.includes("<earlier n=") && shown.push(p), { text: p.includes("<earlier n=") ? left("gone") : p.includes("<list>") ? '{"over":[1]}' : '{"belong":[1]}' }));
  const list = (text: string) => [{ word: "w", part: 0, text, own: true }];
  const message = { text: "图不要了。", own: true };
  expect((await ask({ title: "t", list: list(long), message })).over).toHaveLength(1);
  for (const p of shown) expect(p).toContain("最后一页绝不能写价格。");
  // Too long to be shown whole: never put up.
  expect((await ask({ title: "t", list: list(long.repeat(4)), message })).over).toBeUndefined();
});

test("a line they quote is somebody else's: seen by the reader, never picked, and never inside a piece", async () => {
  const text = "> 我打算订海边的酒店。不看价格。\n不行，要离车站近。\n> 早餐呢？\n早餐要包在里面。";
  const f: HoldsFacts = { title: "t", list: [], message: { text, own: true } };
  const p = holdsPrompt(f);
  expect(p).toContain("\n> 我打算订海边的酒店。");
  expect(p).toContain("1. 不行，要离车站近。");
  expect(p).toContain("2. 早餐要包在里面。");
  expect(parseHolds('{"belong":[1,2]}', f).map(([a, b]) => text.slice(a, b))).toEqual(["不行，要离车站近。", "早餐要包在里面。"]);
  expect(() => parseHolds('{"belong":[3]}', f)).toThrow();
  let asked = 0;
  expect(await holdsAsk(async () => (asked++, { text: '{"belong":[1]}' }))({ ...f, message: { text: "> 只有引用。", own: true } })).toEqual({ holds: [] });
  expect(asked).toBe(0);
});

test("an answer to a quoted line keeps that line above it, as quoted", async () => {
  const b = boot({ ask: reader((s) => s.includes("以后都这样")) });
  open(b);
  hear(b, "先看看图。\n> 以后的图都用蓝色，\n> 可以吗？\n可以，以后都这样。");
  for (let n = 0; n < 4; n++) hear(b, `在吗${n}`);
  await settle();
  expect(record(b)).toContain("…… > 以后的图都用蓝色， 可以吗？\n 可以，以后都这样。");
});

test("what was left out is said in one closing line with where it is, a message read as nothing included", async () => {
  const b = boot({ ask: reader((s) => s.includes("要离")) });
  open(b);
  const nothing = hear(b, "报价单上别写我的名字。"); // a want the reader missed
  const part = hear(b, `${WANT}顺便问下天气。`);
  const all = hear(b, `${WANT}一个字都没略去。`.replace("一个字都没略去。", ""));
  for (let n = 0; n < 3; n++) hear(b, `在吗${n}`);
  await settle();
  const seq = (e: unknown) => (e as { seq: number }).seq;
  const text = saidText(b.core.keeps.recordFor(T).said, "en", (at) => at);
  const last = text.split("\n").at(-1)!;
  expect(last).toContain("Of 2 messages some or all is left out here");
  expect(last).toContain(`fromSeq ${seq(nothing)}, ${seq(part)}.`);
  expect(last).not.toContain(String(seq(all)) + ".");
  expect(text).not.toContain("is a question or a one-time thing");
  // Many of them: the newest by number, the older ones as one stretch.
  const many = Array.from({ length: 200 }, (_, i) => ({ ...word(200 - i, `问${200 - i}？`), pieces: [] }));
  const line = saidText(many, "en", (at) => at).split("\n").at(-1)!;
  expect(line).toContain("Of 197 messages");
  expect(line).toContain("fromSeq 1…");
  expect(line.length).toBeLessThan(700);
});

test("the newest three are whole however long the rest is, and a cut comes at the end of a sentence", () => {
  const never = "封面绝不能用红色，哪怕只是一条线也不行。";
  const three = [3, 2, 1].map((n) => word(100 + n, `第${n}条。${"字".repeat(1_400)}。${never}`));
  const old = Array.from({ length: 60 }, (_, i) => word(60 - i, `旧${60 - i}：${"图要大一点。".repeat(40)}${never}`));
  const text = saidText([...three, ...old], "zh", (at) => at);
  for (const x of three) expect(text).toContain(x.text);
  expect(tokensOf(text)).toBeLessThan(OLDER_ROOM + 3_000);
  for (const l of text.split("\n").filter((l) => l.includes("旧") && l.includes("没完"))) expect(l).toMatch(/。……（没完/);
  expect(cutAt(`就这样定了。${never}`, 12)).toBe("就这样定了。");
  expect(cutAt(never, 12)).toBe(never); // the first sentence is let run on
  expect(cutAt("字".repeat(100), 12)).toHaveLength(12);
});

// What the second check found.
/** An Auto on this task as its record has it, read by a home that starts on it. */
async function withAuto(b: Boot, over: object) {
  const body = { keepId: "k1", title: "春天的旅行", from: { kind: "loop", taskId: T }, run: "in_task", said: "排一个五天的行程。", limits: LIMITS, speaks: "Only when a price drops.", wakes: [], life: "on", createdAt: new Date(NOW).toISOString(), ...over };
  b.core.log.append({ stream: "keep:k1", origin: "system", kind: "keep", body } as never);
  await b.stop();
  return boot({ dir: b.dir });
}
test("a rule that still holds is never said to be gone: said in the task too, or in another language of the app", async () => {
  const FOOD = "早餐都要包在里面。";
  let b = boot();
  open(b);
  b = await withAuto(b, {});
  b = await withAuto(b, { said: `排一个五天的行程。\n\n${FOOD}` });
  const had = b.core.record!(T);
  expect(had.text).toContain(FOOD);
  clock = Date.now();
  hear(b, FOOD);
  expect(b.core.record!(T, { since: had.mark }).news).toBe("");
  // The Auto lets go of it, the task was told it all the same: it holds.
  b = await withAuto(b, {});
  expect(b.core.record!(T, { since: had.mark }).news).toBe("");
  const zh = b.core.record!(T);
  b.core.settings.set({ language: "en" });
  const en = b.core.record!(T, { since: zh.mark });
  expect(en.text).toContain("night");
  expect(en.text).not.toBe(zh.text);
  expect(en.news).toBe("");
  b = await withAuto(b, { limits: "No hotel over 700 a night." });
  const news = b.core.record!(T, { since: en.mark }).news;
  expect(news).toContain("900");
  expect(news).toContain("700");
  expect(news).not.toContain("price drops");
});

test("a reply all of whose own words are shown isn't counted as cut", async () => {
  const b = boot({ ask: reader((s) => s.includes("以后都这样")) });
  open(b);
  hear(b, "> 以后的图都用蓝色，可以吗？\n\n可以，以后都这样。\n\n> 还有一句。");
  await settle();
  const said = [word(9, "在吗3"), word(8, "在吗2"), word(7, "在吗1"), ...b.core.keeps.recordFor(T).said];
  expect(said[3]!.pieces).toHaveLength(1);
  const text = saidText(said, "zh", (at) => at);
  expect(text).toContain("> 以后的图都用蓝色，可以吗？");
  expect(text).toContain("可以，以后都这样。");
  expect(text).not.toContain("略去了");
  expect(text.split("\n").filter((l) => l.startsWith("-")).join()).not.toContain("……");
});

test("a long message is read whole, and what it wants at its end stays on the list", async () => {
  const b = boot({ ask: reader((s) => s.includes("要离")) });
  open(b);
  const whole = `名单如下。${"张三，李四，王五。".repeat(2_500)}${WANT}`;
  hear(b, `${whole.slice(0, 16_000)}… [truncated]`, { raw: { delivered: "turn", owed: true, whole } });
  for (let n = 0; n < 4; n++) hear(b, `在吗${n}`);
  await settle();
  expect(facts[0]!.message.text).toBe(whole);
  expect(record(b)).toContain(`…… ${WANT}`);
});

test("one of the newest that is too long is its start and its end, never a stretch twice", () => {
  const long = (n: number, body: string) => ({ ...word(n, body), pieces: undefined });
  const of = (body: string) => saidText([long(3, "好的。"), long(2, body)], "zh", (at) => at);
  const lines = Array.from({ length: 900 }, (_, i) => `第${i}行是名单。`).join("");
  const text = of(`${lines}${WANT}`);
  for (const x of ["第0行", "第899行", WANT, "没完，全文"]) expect(text).toContain(x);
  expect(text).not.toContain("第500行");
  expect(text.split("第0行")).toHaveLength(2);
  // No sentence to cut at, or hardly longer than its part: whole, and once.
  const run = `始${"字".repeat(4_003)}终`;
  expect(of(run)).toContain(`「${run}」`);
});

test("the date and the marks of a line count too: a list of short words keeps to its room", () => {
  const at = (iso: string) => iso;
  const many = (count: number, text: (n: number) => string) => Array.from({ length: count }, (_, i) => ((n) => ({ ...word(n, text(n)), pieces: [{ part: 0, text: text(n) }] }))(count - i));
  for (const [count, len, most] of [[3_000, 5, 6_800], [400, 20, 6_800], [400, 300, 7_500], [400, 4_000, 16_000]] as const)
    expect({ count, len, ok: tokensOf(saidText(many(count, (n) => `第${n}句${"字".repeat(len)}。`), "zh", at)) < most }).toEqual({ count, len, ok: true });
  // A plan of forty pieces holds again: the news is short, and counts what it doesn't show.
  const plan = many(40, (n) => `第${n}句${"字".repeat(1_500)}。`);
  const news = recordNews(plan, [], { rules: [], changed: plan.map((w) => `${wordId(w.text)}:0`) }, "zh", at);
  expect(tokensOf(news)).toBeLessThan(2_000);
  expect(news).toMatch(/还有 \d+ 句也算数/);
});
