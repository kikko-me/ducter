// What Ducter would do for big work, written beside it (pieces-shadow.ts, design/work-engine.md §8a). The first test is
// the one that matters: two homes live the same day, one with the switch and one without, and are the same byte for byte.
import { afterEach, expect, setSystemTime, spyOn, test } from "bun:test";
import { copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import type { Bodies, TaskCard } from "@ducter/protocol";
import { joined, readings, sample, stopsOf, sum, type Row } from "../../../scripts/pieces-shadow.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore, type Core } from "../src/core.ts";
import { openLog } from "../src/log.ts";
import { createPiecesShadow } from "../src/pieces-shadow.ts";
import { KNOWN_KINDS, knowNothing, learn } from "../src/pieces.ts";
import type { PiecesAsk, PiecesFacts, PiecesRead } from "../src/pieces-ask.ts";
import { writeBundle } from "../src/move-bundle.ts";
import { tempDir, tick } from "./helpers.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;
const NAMES = ["Notes list", "Search", "Sidebar", "Editor", "Sync"];
const stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
  setSystemTime();
});

const line = (f: PiecesFacts, text: string) => f.lines.findIndex((l) => l.text.includes(text)) + 1;
/** The things of the plan, and whether the person wants it to go on. */
const reads: PiecesAsk = async (f): Promise<PiecesRead> => {
  const stop = line(f, "Stop here");
  const on = line(f, "go on with it now");
  return {
    things: f.list.length ? [] : NAMES.map((name) => ({ name, done: `${name} works`, state: "open" as const, see: [1] })),
    ...(on > stop ? { go: { on: true, see: on } } : stop ? { go: { on: false, see: stop } } : {}),
  };
};

async function boot(o: { shadow: boolean; ask?: PiecesAsk; reads?: number; dir?: string; clock?: FakeClock; keyOf?: string }) {
  const t = o.dir ? { dir: o.dir, cleanup: () => {} } : tempDir();
  const clock = o.clock ?? new FakeClock(Date.parse("2026-12-29T08:00:00Z"));
  setSystemTime(new Date(clock.now()));
  if (o.keyOf) copyFileSync(join(o.keyOf, "home-key.pem"), join(t.dir, "home-key.pem")); // each home makes a key of its own, and says it
  const sent: string[] = [];
  let asked = 0;
  const core: Core = startCore({
    dataDir: t.dir, port: 0, batchMs: 5, clock,
    pieces: { shadow: o.shadow, ask: async (f) => (asked++, (o.ask ?? reads)(f)), ...(o.reads !== undefined ? { shadowReads: o.reads } : {}) },
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" },
  } as never);
  core.setPartner({ onTrigger: () => {} });
  core.setRunner({
    async send(...a: unknown[]) { return sent.push(JSON.stringify(a)), { delivered: "prompted" as const }; },
    async openTask(...a: unknown[]) { return sent.push(JSON.stringify(a)), {} as TaskCard; },
    async renew(id: string) { return sent.push(`renew ${id}`), { ok: true }; },
    async interrupt() {}, async drop() {},
  } as never);
  stops.push(t.cleanup, () => core.stop());
  const flush = async () => { for (let i = 0; i < 30; i++) await tick(); };
  const say = (kind: string, taskId: string, body: object, origin = "task") => core.log.append({ stream: `task:${taskId}`, origin, kind, body: { taskId, ...body } } as never);
  const h = {
    core, clock, sent, dir: t.dir, say, asked: () => asked,
    go: async (ms: number, step = 5 * MIN) => {
      for (let left = ms; left > 0; left -= step) {
        clock.advance(Math.min(step, left));
        setSystemTime(new Date(clock.now()));
        await flush();
      }
    },
    open: (id: string) => (say("task_open", id, { title: `work ${id}`, brief: "Rewrite the notes app", place: { kind: "none", device: "local" }, harness: "codex" }, "partner"), core.tasks.setState(id, "working", "hot")),
    report: (id: string, summary: string, state = "progress") => say("report", id, { state, summary, questions: [], evidence: [] }),
    rest: (id: string) => core.tasks.setState(id, "blocked", "warm"),
    run: (id: string) => core.tasks.setState(id, "working", "hot"),
    person: (text: string) => say("task_event", "t1", { role: "user", from: "user", text }, "user"),
    /** What happened, beside what the check would have done. */
    stops: () => stopsOf(joined(core.log.read({ limit: 100_000 }) as unknown as Row[], core.piecesShadow!.log.read({ limit: 100_000 }) as unknown as Row[]), "t1"),
    shadow: () => (core.piecesShadow?.log.read({ limit: 10_000 }) ?? []).filter((e) => e.kind === "piece_shadow").map((e) => e.body as Bodies["piece_shadow"]),
  };
  await flush();
  return h;
}
type H = Awaited<ReturnType<typeof boot>>;

/** Work that another task helps with, until there is enough of it for a list. */
async function grown(h: H) {
  h.open("t1");
  h.open("r1");
  h.say("bring", "r1", { bringId: "b1", by: { taskId: "t1", title: "t1" }, ask: { from: { id: "local", name: "a" }, to: { id: "local", name: "a" }, items: [] }, state: "here", got: [], since: new Date(h.clock.now()).toISOString() }, "system");
  h.rest("r1");
  for (let i = 0; i < 7; i++) {
    h.report("t1", `step ${i}`);
    await h.go(12 * MIN);
  }
}
/** It stops, is told to stop, waits for a night, is told to go on, and one of its timers wakes it. */
async function aDay(h: H) {
  await grown(h);
  h.rest("t1");
  await h.go(2 * HOUR);
  h.run("t1");
  h.report("t1", "Still at it.");
  await h.go(20 * MIN);
  h.rest("t1");
  await h.go(HOUR);
  h.person("Stop here for today. Don't go on.");
  await h.go(8 * HOUR, 10 * MIN);
  h.person("Please go on with it now");
  await h.go(HOUR);
  h.core.work.waiters.arm({ reason: "look at the build", taskId: "t1", wakes: "task", at: new Date(h.clock.now() + 10 * MIN).toISOString() } as never);
  await h.go(HOUR);
  h.report("t1", "All of it is there.", "done");
  await h.go(HOUR);
}

test("only the shadow on: the Log, what every client gets, what every session is given, the tools and what is sent are byte for byte as with it off", async () => {
  const live = async (shadow: boolean, keyOf?: string) => {
    let n = 0;
    const id = spyOn(crypto, "randomUUID").mockImplementation(() => `${(++n).toString(16).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`);
    try {
      const h = await boot({ shadow, ...(keyOf ? { keyOf } : {}) });
      const frames: string[] = [];
      const ws = new WebSocket(`ws://127.0.0.1:${h.core.port}/ws`, { headers: { Authorization: `Bearer ${h.core.token}` } } as never);
      ws.onmessage = (m) => void frames.push(String(m.data));
      await new Promise((r) => (ws.onopen = r));
      stops.push(() => ws.close());
      for (const o of [{ t: "hello", client: "web", cursors: {} }, { t: "task_list", taskId: "t1" }]) ws.send(JSON.stringify(o));
      await aDay(h);
      await Bun.sleep(60);
      const tools = async (role: "partner" | { taskId: string }) => {
        const r = await h.core.mcp.handle(new Request("http://127.0.0.1/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...h.core.mcp.configFor(role as never).headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) }));
        return await r.text();
      };
      const db = new Database(join(h.dir, "ducter.db"), { readonly: true });
      const log = db.query("select * from events order by seq").all().map((r) => JSON.stringify(r));
      const words = db.query("select * from events_fts order by rowid").all().map((r) => JSON.stringify(r));
      db.close();
      const own = (s: string) => s.replaceAll(h.dir, "<dir>").replaceAll(String(h.core.port), "<port>").replaceAll(h.core.token, "<token>");
      return { h, same: { log: log.map(own), words: words.map(own), frames: frames.map(own), records: ["t1", "r1"].map((x) => own(JSON.stringify(h.core.record!(x)))), tools: [await tools("partner"), await tools({ taskId: "t1" })], sent: h.sent } };
    } finally {
      id.mockRestore();
    }
  };
  const on = await live(true);
  const off = await live(false, on.h.dir);
  // It did live: its list and its lines are there, so there was something that could have shown.
  expect(on.h.core.piecesShadow!.pieces!.isShown("t1")).toBe(true);
  expect(on.h.shadow().filter((x) => x.act === "told").length).toBeGreaterThan(1);
  expect([off.h.core.piecesShadow, off.h.asked(), off.same.log.length > 20, off.same.frames.some((x) => x.includes("All of it is there."))]).toEqual([undefined, 0, true, true]);
  for (const k of ["log", "words", "records", "tools", "sent", "frames"] as const) expect({ [k]: on.same[k] }).toEqual({ [k]: off.same[k] });
}, 30_000); // two whole homes and a day each

test("beside what happened: each time it stood, who went on with it and how long after; one stop is one, however often Ducter starts again", async () => {
  let h = await boot({ shadow: true });
  await grown(h);
  h.rest("t1");
  await h.go(HOUR);
  const lines = () => h.shadow().filter((x) => x.act === "told").length;
  const [one, before] = [h.stops(), lines()];
  expect(one).toMatchObject([{ told: { piece: expect.any(String) }, min: expect.any(Number) }]);
  for (let i = 0; i < 3; i++) {
    await h.core.stop();
    h = await boot({ shadow: true, dir: h.dir, clock: h.clock });
    await h.go(20 * MIN);
  }
  expect([lines(), sum(h.stops()).stops]).toEqual([before, 1]);
  // What Ducter takes along to another computer, or into a backup, is without it.
  const out = tempDir();
  stops.push(out.cleanup);
  const w = await writeBundle({ dataDir: h.dir, out: join(out.dir, "home.ducter"), passphrase: "aaaa-bbbb-cccc-dddd", from: { computer: "a", os: "darwin", partner: "Ducter" }, goes: [], redo: [], stays: [], notes: [], includeBrowser: false } as never);
  expect([existsSync(join(h.dir, "shadow.db")), w.ok && w.manifest.files.map((f) => f.path).filter((f) => /ducter\.db|shadow/.test(f))]).toEqual([true, ["ducter.db"]]);
  // The partner passes the person's words on: the person started it.
  h.say("task_event", "t1", { role: "user", from: "partner", conversation: true, text: "Go on with the search first." }, "partner");
  h.run("t1");
  await h.go(MIN);
  expect(h.stops()).toMatchObject([{ by: "person", min: expect.any(Number), to: expect.any(String) }]);
  expect(readings(h.core.piecesShadow!.log.read({ limit: 10_000 }) as unknown as Row[])["2026-12-29"]!.readings).toBeGreaterThan(0);
});

test("a mistake is found without the reader: a button's stop from the Log, words it missed put up to be read, a merge under way", async () => {
  // This reader never sees that anybody said stop.
  const h = await boot({ shadow: true, ask: async (f) => ({ ...(await reads(f)), go: undefined }) as PiecesRead });
  await grown(h);
  h.person("Stop here for today. Don't go on.");
  h.rest("t1");
  await h.go(2 * HOUR);
  expect(h.stops().at(-1)).toMatchObject({ told: {}, spoke: true });
  expect(sum(h.stops())).toMatchObject({ afterTheirWords: 1, underStop: 0, wouldStart: 1 });
  const rows = (more: Partial<Row>[]) => {
    const home = h.core.log.read({ limit: 100_000 }) as unknown as Row[];
    const ended = home.findLast((r) => r.kind === "task_state")!;
    return stopsOf(joined([...home, ...more.map((m, i) => ({ ...ended, seq: ended.seq + (i + 1) / 10, ...m }))].sort((a, b) => a.seq - b.seq), h.core.piecesShadow!.log.read({ limit: 100_000 }) as unknown as Row[]), "t1").at(-1)!;
  };
  const event = (raw: object) => ({ kind: "task_event", body: { taskId: "t1", role: "system", from: "runner", raw } });
  expect(rows([event({ stands: true })])).toMatchObject({ underStop: true });
  expect(rows([event({ stands: true }), event({ stands: false })]).underStop).toBeUndefined();
  expect(rows([{ kind: "pr_merge", body: { taskId: "t1", pr: "o/r#1", state: "waiting", at: "" } }])).toMatchObject({ prs: "merging" });
  expect(rows([{ kind: "owned_news", body: { taskId: "t1", pr: "o/r#1", news: [], seen: { state: "merged" } } }])).toMatchObject({ prs: "over" });
  // Reported done before that: it would have started what was over. Done only later: it wouldn't.
  const done = { kind: "task_state", body: { taskId: "t1", attention: "done", residency: "warm" } };
  expect(rows([done])).toMatchObject({ afterEnd: true, over: true });
  const later = rows([{ ...done, ts: new Date(h.clock.now()).toISOString() }]);
  expect([later.over, later.afterEnd]).toEqual([true, undefined]);
  // The draw is the same for the same seed, and one of its own for another.
  const many = Array.from({ length: 50 }, (_, i) => ({ ...h.stops().at(-1)!, from: new Date(i * MIN).toISOString() }));
  const drawn = (seed: number) => sample(many, 20, seed).map((x) => x.from);
  expect([drawn(1).length, new Set(drawn(1)).size, drawn(1).join() === drawn(1).join(), drawn(1).join() === drawn(2).join(), drawn(1).join() === many.slice(0, 20).map((x) => x.from).join()]).toEqual([20, 20, true, false, false]);
});

test("the ceiling holds inside one reading too: read again without the maker's own lines, it isn't passed by one", async () => {
  const h = await boot({ shadow: true, reads: 3, ask: async (f) => { if (f.lines.some((l) => l.who === "maker")) throw new Error("no answer"); return reads(f); } });
  await grown(h);
  h.person("One more thing: keep the old colours.");
  await h.go(6 * HOUR);
  expect(h.asked()).toBe(3);
});

test("a day's readings are used up: it says so once, tells nothing it can't know, also after a restart, and goes on the next day", async () => {
  const h = await boot({ shadow: true, reads: 3 });
  await grown(h);
  h.rest("t1");
  await h.go(2 * HOUR);
  const before = h.shadow();
  expect([h.asked(), before.filter((x) => x.act === "ceiling")]).toEqual([3, [{ taskId: "", act: "ceiling", until: expect.any(String), moved: "" }]] as never);
  expect(before.slice(before.findIndex((x) => x.act === "ceiling") + 1)).toEqual([]);
  await h.core.stop();
  const again = await boot({ shadow: true, reads: 3, dir: h.dir, clock: h.clock });
  again.report("t1", "one more");
  await again.go(HOUR);
  expect([again.asked(), again.shadow().filter((x) => x.act === "ceiling").length]).toEqual([0, 1]);
  await again.go(18 * HOUR, 30 * MIN);
  expect(again.asked()).toBeGreaterThan(0);
});

test("only work in parts is read: a long task on its own, with no goal in parts and nobody helping, costs nothing", async () => {
  const h = await boot({ shadow: true });
  h.open("t1");
  for (let i = 0; i < 12; i++) (h.report("t1", `step ${i}`), await h.go(12 * MIN));
  expect(h.asked()).toBe(0);
  h.say("until_try", "t1", { n: 1, verdict: "unknown", summary: "", by: "judge", parts: [{ what: "Search", state: "open" }, { what: "Sync", state: "open" }] }, "system");
  h.report("t1", "one more");
  await h.go(12 * MIN);
  expect(h.asked()).toBeGreaterThan(0);
});

test("the home never waits for it: a long Log is read in pages with a pause between, a line said meanwhile counts once, and a start reads only what is new", async () => {
  const t = tempDir();
  const clock = new FakeClock(Date.parse("2026-12-29T08:00:00Z"));
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock });
  stops.push(t.cleanup, () => log.close());
  const report = (i: number) => log.append({ stream: `task:t${i % 7}`, origin: "task", kind: "report", body: { taskId: `t${i % 7}`, state: "progress", summary: `step ${i}`, questions: [], evidence: [] } } as never);
  for (let i = 0; i < 900; i++) report(i);
  const pages: number[] = [];
  const counted = { ...log, read: (q: Parameters<typeof log.read>[0]) => ((r) => (q?.kinds?.some((k) => (KNOWN_KINDS as readonly string[]).includes(k)) && pages.push(r.length), r))(log.read(q)) };
  const run = async () => {
    const no = () => undefined;
    const s = createPiecesShadow({ path: join(t.dir, "shadow.db"), persona: "default", log: counted, list: { tasks: { get: no, list: () => [] }, clock, said: () => [] }, check: { tasks: { get: no, pendingDecisions: () => [], asideOnly: () => false }, decisions: { isPending: () => false, resolution: no }, waits: () => [], online: () => true, held: () => false, lang: () => "en" } } as never);
    report(1); // while it reads
    for (let i = 0; i < 500 && !s.pieces; i++) await tick();
    report(2); // and once it listens
    s.stop();
  };
  const kept = () => {
    const db = new Database(join(t.dir, "shadow.db"), { readonly: true });
    const r = db.query("select up_to, body from known").get() as { up_to: number; body: string };
    db.close();
    return { upTo: r.up_to, reports: Object.fromEntries(JSON.parse(r.body).reports) };
  };
  const whole = () => {
    const k = knowNothing();
    for (const e of log.read({ limit: 100_000 })) learn(k, e);
    return { upTo: log.head(), reports: Object.fromEntries(k.reports) };
  };
  await run();
  expect([Math.max(...pages), pages.reduce((a, b) => a + b, 0)]).toEqual([200, 901]);
  expect(kept()).toEqual(whole());
  report(3); // while it was off
  pages.length = 0;
  await run();
  expect(pages.reduce((a, b) => a + b, 0)).toBe(2);
  expect(kept()).toEqual(whole());
});
