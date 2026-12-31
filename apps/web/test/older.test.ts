// D509: older messages page in. The store folds an older page on its own and joins it in front:
// the conversation reads the same as one folded in order. The fixture is the one the Mac's store
// test and core's paging test read too.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { LogEvent, ServerFrame } from "@ducter/protocol";
import fixture from "../../../packages/protocol/fixtures/older-pages.json";
import { Store } from "../src/store.ts";
import { strings } from "../src/i18n.ts";

const events = fixture.events as unknown as LogEvent[];
const welcome = { t: "welcome", persona: "default", personaName: "Ducter", headSeq: 16 } as ServerFrame;

/** What the conversation shows: each row's place and what it says, and the state it is drawn with. */
function shown(s: Store) {
  return {
    rows: s.channel.map((e) => [e.firstSeq, e.ev.kind, e.user?.text ?? e.ai?.text ?? e.job?.status?.text ?? e.job?.ack?.text ?? e.living?.items.map((i) => i.text).join() ?? ""]),
    job: s.jobs.get("job_ci")?.status?.state,
    decision: s.decisions.get("d_retry")?.resolved?.option,
    question: s.decisions.get("d_retry")?.question,
    waiters: [...s.waiters.keys()],
    readUpTo: s.readUpTo,
  };
}

test("the newest stretch, then the older page, reads as the whole conversation folded in order", () => {
  const all = new Store();
  all.apply(welcome);
  all.apply({ t: "events", events: events.filter((e) => e.seq !== 5) } as ServerFrame);

  const s = new Store();
  s.apply(welcome);
  s.apply({ t: "events", events: events.filter((e) => e.seq >= fixture.cut) } as ServerFrame);
  expect(s.older.from).toBe(fixture.cut);
  expect(s.moreOlder()).toBe(true);
  s.older.asked = fixture.cut;
  expect(s.moreOlder()).toBe(false); // one page at a time
  s.apply({ t: "channel_history", beforeSeq: fixture.cut, more: false, events: events.filter((e) => e.seq < fixture.cut && e.seq !== 5) } as ServerFrame);
  expect(shown(s)).toEqual(shown(all));
  expect(s.older).toEqual({ from: 1, done: true, asked: 0 });
  expect(s.moreOlder()).toBe(false);
  // Its newest status, its resolution, and the wait that fired is not armed again.
  expect(shown(s).job).toBe("done");
  expect(shown(s).decision).toBe("hold");
  expect(shown(s).waiters).toEqual([]);
});

test("a page nobody asked for (another partner's, an old socket's) changes nothing", () => {
  const s = new Store();
  s.apply(welcome);
  s.apply({ t: "events", events: events.filter((e) => e.seq >= fixture.cut) } as ServerFrame);
  const before = shown(s);
  s.apply({ t: "channel_history", beforeSeq: fixture.cut, more: false, events: events.filter((e) => e.seq < fixture.cut) } as ServerFrame);
  expect(shown(s)).toEqual(before);
  // A new socket: the page asked on the old one never comes; it can be asked again.
  s.older.asked = fixture.cut;
  s.apply(welcome);
  expect(s.moreOlder()).toBe(true);
});

test("pages until the home says there are none, each in front of the last", () => {
  const s = new Store();
  s.apply(welcome);
  s.apply({ t: "events", events: events.filter((e) => e.seq >= 14) } as ServerFrame);
  s.older.asked = 14;
  s.apply({ t: "channel_history", beforeSeq: 14, more: true, events: events.filter((e) => e.seq >= 9 && e.seq < 14) } as ServerFrame);
  expect(s.older).toEqual({ from: 9, done: false, asked: 0 });
  s.older.asked = 9;
  s.apply({ t: "channel_history", beforeSeq: 9, more: false, events: events.filter((e) => e.seq < 9 && e.seq !== 5) } as ServerFrame);
  expect(s.channel.map((e) => e.firstSeq)).toEqual([...s.channel.map((e) => e.firstSeq)].sort((a, b) => a - b));
  expect(s.channel[0]!.user?.text).toBe("把 CI 上那个时好时坏的测试修一下");
  expect(s.older.done).toBe(true);
});

test("the conversation asks as the reader nears its top, keeps the line read, and says it quietly", () => {
  const src = (f: string) => readFileSync(join(import.meta.dir, `../src/${f}`), "utf8");
  const views = src("views.tsx");
  expect(views).toContain("useOlder(scroller, rows)");
  expect(views).toContain("<OlderWait />");
  // The person's own older messages landing above are never a send (the end is not taken back).
  expect(src("conv-follow.tsx")).toContain("mine.seq > s.mine.seq || mine.pending > s.mine.pending");
  expect(src("app.ts")).toContain('t: "channel_history", beforeSeq: before');
  const css = readFileSync(join(import.meta.dir, "../static/app.css"), "utf8");
  // The line takes no room, so nothing moves when it comes or goes.
  expect(css).toMatch(/\.scroll > \.older-wait \{[^}]*height: 0;[^}]*margin-bottom: -12px;/);
  expect(css).toMatch(/\.scroll\[role="log"\] \{\s*overflow-anchor: none;/);
  expect(strings("zh").t("conv.older")).toBe("正在载入更早的消息");
  expect(strings("en").t("conv.older")).toBe("Loading earlier messages");
});

// #980: a home before 0.1.334 wrote one of these for every message. With the offer itself on an older page, each was drawn as an answer.
test("a settled offer whose first line is on an older page draws nothing, then or once that page is in", () => {
  const at = (seq: number, kind: string, body: unknown) => ({ seq, ts: `2026-12-28T15:${10 + seq}:00Z`, persona: "default", stream: "channel", origin: kind === "user_msg" ? "user" : "partner", kind, body }) as unknown as LogEvent;
  const offer = (noteId: string, more = {}) => ({ noteId, rung: "day_after", opening: "Want me to say one line each morning?", finds: [], ask: "day_after", ...more });
  const evs = [at(1, "finds", offer("n0")), at(2, "user_msg", { text: "666" }), at(3, "finds", offer("n1", { revises: "n0", answered: "ignored" })), at(4, "user_msg", { text: "888" }), at(5, "finds", offer("n2", { revises: "n0", answered: "ignored" }))];
  const s = new Store();
  s.apply({ ...welcome, headSeq: 5 } as ServerFrame);
  s.apply({ t: "events", events: evs.slice(1) } as ServerFrame);
  expect(s.channel.map((e) => e.ev.kind)).toEqual(["user_msg", "user_msg"]);
  s.older.asked = 2;
  s.apply({ t: "channel_history", beforeSeq: 2, more: false, events: evs.slice(0, 1) } as ServerFrame);
  expect(s.channel.map((e) => e.ev.kind)).toEqual(["user_msg", "user_msg"]);
});

test("two revisions of a note on an older page are one row, saying the newest", () => {
  const at = (seq: number, body: unknown) => ({ seq, ts: `2026-12-28T15:${10 + seq}:00Z`, persona: "default", stream: "channel", origin: "partner", kind: "finds", body }) as unknown as LogEvent;
  const s = new Store();
  s.apply({ ...welcome, headSeq: 3 } as ServerFrame);
  s.apply({ t: "events", events: [at(2, { noteId: "b", revises: "a", rung: "fold", opening: "one", finds: [] }), at(3, { noteId: "c", revises: "a", rung: "fold", opening: "two", finds: [] })] } as ServerFrame);
  expect(s.channel.map((e) => e.finds?.opening)).toEqual(["two"]);
});

// D1266: a row stands under one message; when it moved, the older page it left doesn't bring it back.
test("a task's row that moved to a later message is under that one alone, in order or paged", () => {
  const ev = (seq: number, kind: string, body: object, origin = "system") => ({ seq, ts: "2026-12-31T08:00:00.000Z", persona: "default", stream: "channel", origin, kind, body }) as unknown as LogEvent;
  const card = (msgSeq: number, id = "t1") => ({ key: `task:${id}`, msgSeq, title: id, state: "working", line: "", taskId: id, at: "" });
  const evs = [ev(1, "user_msg", { text: "订四个人的位子" }, "user"), ev(2, "subject_card", { card: card(1) }), ev(3, "subject_card", { card: card(1, "t2") }), ev(4, "user_msg", { text: "改成六个人" }, "user"), ev(5, "subject_card", { card: card(1), removed: true }), ev(6, "subject_card", { card: card(4) })];
  const rows = (s: Store) => s.channel.map((e) => [e.firstSeq, (e.cards ?? []).map((c) => c.taskId)]);
  for (const cut of [0, 4, 6]) {
    const s = new Store();
    s.apply({ ...welcome, headSeq: 6 } as ServerFrame);
    s.apply({ t: "events", events: evs.filter((e) => e.seq >= cut) } as ServerFrame);
    if (cut) (s.older.asked = cut), s.apply({ t: "channel_history", beforeSeq: cut, more: false, events: evs.filter((e) => e.seq < cut) } as ServerFrame);
    expect([cut, rows(s)]).toEqual([cut, [[1, ["t2"]], [4, ["t1"]]]]);
  }
});
