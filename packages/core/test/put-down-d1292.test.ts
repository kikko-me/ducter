// D1292: what the person set aside stays aside. One place in core (decisions.stands) says whether a question asks
// them now, and every reader is walked here against every way of setting something aside: does it leave, when is it
// back, and is it back exactly once. Nothing here loosens a Go: a question not answered stays unanswered.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies, Runner } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { startCore, type Core } from "../src/core.ts";
import { createDecisions } from "../src/decisions.ts";
import { openLog } from "../src/log.ts";
import { cardOpen } from "../src/quiet-gap.ts";
import { createRegistry } from "../src/registry.ts";
import { openTask, quietRead, report, tempDir, tick } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

const MIN = 60_000;
const HOUR = 60 * MIN;
const flush = async () => {
  for (let i = 0; i < 8; i++) await tick();
};

function setup() {
  const t = tempDir();
  stops.push(t.cleanup);
  const clock = new FakeClock();
  const path = join(t.dir, "ducter.db");
  const log = openLog({ path, persona: "default", clock });
  const tasks = createRegistry(log, clock);
  const forwarded: string[] = [];
  const decisions = createDecisions({ log, tasks, clock, onDecision: (_id, text) => void forwarded.push(text) });
  return { path, clock, log, tasks, decisions, forwarded };
}
type S = ReturnType<typeof setup>;
const n = (s: { log: S["log"] }, kind: string) => s.log.read({ limit: 1000 }).filter((e) => e.kind === kind).length;

/** A question of t1's; with `quiet`, a Go default that runs by itself after 30 minutes. */
async function ask(s: { log: S["log"]; tasks: S["tasks"] }, quiet = false): Promise<string> {
  openTask(s.log, "t1");
  s.tasks.setState("t1", "working", "hot");
  const text = quiet ? "Run the weekly report now?" : "Merge the export fix into main?";
  report(s.log, "t1", { state: "needs_input", summary: "?", questions: [{ id: "q", text, blocking: true, default: quiet ? "Run it" : "Merge it", reversible: quiet, ...(quiet ? { askRead: quietRead(s.log, text) } : {}) }] });
  await flush();
  return (s.log.read({ kinds: ["decision"] }).at(-1)!.body as Bodies["decision"]).decisionId;
}

test("put down: it asks nowhere, is still open in the Log, and is back once with its task, nothing woken", async () => {
  const s = setup();
  const id = await ask(s);
  expect(s.decisions.stands(id)).toBe("asks");
  s.tasks.setState("t1", "dropped", "parked");
  await flush();
  expect(s.decisions.stands(id)).toBe("aside");
  expect(s.decisions.asideIds()).toEqual([id]);
  expect(s.decisions.openIds()).toEqual([id]); // a client keeps it, or it would read as answered
  expect(cardOpen(s.decisions)).toBe(false);
  expect(n(s, "decision_resolved")).toBe(0);
  s.clock.advance(10 * 24 * HOUR);
  await flush();
  expect(s.decisions.stands(id)).toBe("aside");
  s.tasks.setState("t1", "needs_you", "parked");
  await flush();
  expect(s.decisions.stands(id)).toBe("asks");
  expect(s.decisions.asideIds()).toEqual([]);
  expect(n(s, "decision")).toBe(1);
  expect(n(s, "decision_back")).toBe(0);
  expect(s.forwarded).toEqual([]);
  s.decisions.decide(id, "go"); // still answerable
  await flush();
  expect(s.forwarded).toHaveLength(1);
});

test("put down with a countdown running: nothing runs meanwhile, and it counts whole again once it is back", async () => {
  const s = setup();
  const id = await ask(s, true);
  s.clock.advance(20 * MIN);
  s.tasks.setState("t1", "dropped", "parked");
  await flush();
  s.clock.advance(5 * HOUR);
  await flush();
  expect(n(s, "decision_resolved")).toBe(0);
  s.tasks.setState("t1", "needs_you", "parked");
  await flush();
  expect(s.decisions.stands(id)).toBe("asks");
  s.clock.advance(29 * MIN);
  await flush();
  expect(n(s, "decision_resolved")).toBe(0);
  s.clock.advance(MIN);
  await flush();
  expect(n(s, "decision_resolved")).toBe(1);
});

test("Ask me later: away until its time and still listed as open past its first default; put down meanwhile, back only with its task", async () => {
  const s = setup();
  const id = await ask(s, true);
  s.decisions.later(id, s.clock.now() + 3 * HOUR);
  await flush();
  expect(s.decisions.stands(id)).toBe("later");
  s.clock.advance(HOUR); // past the 30 minutes it was first given
  expect(s.decisions.openIds()).toEqual([id]);
  s.tasks.setState("t1", "dropped", "parked");
  await flush();
  s.clock.advance(5 * HOUR);
  await flush();
  expect(n(s, "decision_back")).toBe(0);
  s.tasks.setState("t1", "blocked", "parked");
  await flush();
  expect(n(s, "decision_back")).toBe(1);
  expect(s.decisions.stands(id)).toBe("asks");
  s.clock.advance(5 * HOUR);
  await flush();
  expect(n(s, "decision_back")).toBe(1);
  expect(s.decisions.openIds()).toEqual([id]); // unseen: no countdown, so it can't be due
});

test("one put down before this: a restart alone heals it, writes nothing, and its way back still works", async () => {
  const s = setup();
  const id = await ask(s, true);
  s.tasks.setState("t1", "dropped", "parked");
  await flush();
  s.decisions.stop();
  const head = s.log.head();
  s.clock.advance(24 * HOUR);
  const tasks = createRegistry(s.log, s.clock);
  const decisions = createDecisions({ log: s.log, tasks, clock: s.clock });
  await flush();
  expect(decisions.stands(id)).toBe("aside");
  expect(s.log.head()).toBe(head);
  tasks.setState("t1", "needs_you", "parked");
  await flush();
  expect(decisions.stands(id)).toBe("asks");
  expect(n(s, "decision_resolved")).toBe(0);
});

test("one an older home lost: of the last two days it asks again; an older one stays quiet, runs nothing, and can still be answered", async () => {
  for (const [days, stands] of [[1, "asks"], [3, "over"]] as const) {
    const s = setup();
    const id = await ask(s, true);
    s.decisions.stop();
    s.log.append({ stream: "channel", origin: "user", kind: "decision_later", body: { decisionId: id, until: new Date(s.clock.now() + HOUR).toISOString() } });
    s.clock.advance(HOUR);
    s.log.append({ stream: "channel", origin: "system", kind: "decision_back", body: { decisionId: id, by: "time" } }); // as an older home wrote it
    s.clock.advance(days * 24 * HOUR);
    const decisions = createDecisions({ log: s.log, tasks: createRegistry(s.log, s.clock), clock: s.clock });
    await flush();
    expect(decisions.stands(id)).toBe(stands);
    expect(decisions.openIds()).toEqual(stands === "asks" ? [id] : []);
    if (stands === "asks") continue;
    s.log.append({ stream: "channel", origin: "user", kind: "read_receipt", body: { upToSeq: s.log.head() } });
    s.clock.advance(24 * HOUR);
    await flush();
    expect(n(s, "decision_resolved")).toBe(0);
    decisions.decide(id, "hold");
    expect(n(s, "decision_resolved")).toBe(1);
  }
});

test("a countdown started again after its return is not settled by a restart on its first time", async () => {
  const s = setup();
  const id = await ask(s, true);
  s.decisions.later(id, s.clock.now() + 3 * HOUR);
  await flush();
  s.decisions.later(id, null); // Decide now: 30 minutes from here
  await flush();
  s.decisions.stop();
  const decisions = createDecisions({ log: s.log, tasks: createRegistry(s.log, s.clock), clock: s.clock });
  await flush();
  expect(decisions.stands(id)).toBe("asks");
  expect(n(s, "decision_resolved")).toBe(0);
});

// ---------- every way of setting something aside, on every reader ----------

function boot() {
  const t = tempDir();
  const sent: string[] = [];
  const reopened: string[] = [];
  const core = startCore({ dataDir: join(t.dir, "data"), port: 0, batchMs: 5, push: false });
  stops.push(t.cleanup, () => core.stop());
  core.setPartner({ onTrigger: () => {} });
  const state = (id: string, a: "dropped" | "needs_you" | "blocked") => core.tasks.setState(id, a, "parked");
  core.setRunner({
    harness: { start: async () => ({}), available: async () => [] },
    send: async (_id: string, text: string) => (sent.push(text), { delivered: "prompted" }),
    interrupt: async () => {},
    drop: async (id: string) => state(id, "dropped"),
    undrop: async (id: string) => (state(id, "needs_you"), { ok: true, message: "Back where it was." }),
    reopen: async (id: string) => (reopened.push(id), { ok: true, message: "" }),
  } as unknown as Runner);
  return { core, sent, reopened };
}
/** What each reader of "it needs them" says of it now. */
function readers(core: Core, id: string) {
  const o = core.tasks.onHand();
  const asks = !!o.openAsks?.ids.includes(id) && !o.openAsks.aside?.includes(id);
  const card = o.tasks.find((x) => x.taskId === "t1");
  return {
    client: asks && !(card?.pendingDecision?.decisionId === id && card.pendingDecision.later),
    count: o.counts.needs_you,
    offers: cardOpen(core.decisions),
    partner: (core as unknown as { asksNow?: (id: string) => boolean }).asksNow?.(id) ?? core.decisions.stands(id) === "asks",
  };
}
const LOUD = { client: true, count: 1, offers: true, partner: true };
const QUIET = { client: false, count: 0, offers: false, partner: false };

const WAYS: { way: string; do: (core: Core, id: string) => unknown; stands: string; back?: (core: Core, id: string) => unknown }[] = [
  { way: "放下 / Put down", do: (c) => c.tasks.setState("t1", "dropped", "parked"), stands: "aside", back: (c) => c.tasks.setState("t1", "needs_you", "parked") },
  { way: "结束任务 / End task, unfinished (it is put down)", do: (c) => c.tasks.setState("t1", "dropped", "archived"), stands: "aside", back: (c) => c.tasks.setState("t1", "needs_you", "parked") },
  { way: "结束任务 / End task, finished", do: (c) => c.tasks.setState("t1", "done", "archived"), stands: "over" },
  { way: "先不用 / Not now", do: (c, id) => c.decisions.decide(id, "hold"), stands: "over" },
  { way: "晚点再问我 / Ask me later", do: (c, id) => c.decisions.later(id, Date.now() + 2 * HOUR), stands: "later", back: (c, id) => c.decisions.later(id, null) },
];
for (const w of WAYS)
  test(`every reader: ${w.way}`, async () => {
    const { core } = boot();
    const id = await ask(core);
    expect(readers(core, id)).toEqual(LOUD);
    await w.do(core, id);
    await flush();
    expect(core.decisions.stands(id)).toBe(w.stands as never);
    expect(readers(core, id)).toEqual(QUIET);
    if (!w.back) return;
    await w.back(core, id);
    await flush();
    expect(core.decisions.stands(id)).toBe("asks");
    expect(readers(core, id)).toEqual(LOUD);
    expect(n(core, "decision")).toBe(1);
  });

test("an offer never needs them, dismissed or not", async () => {
  const { core } = boot();
  core.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: "d_offer", question: "Three things I could clear today.", goLabel: "Hand over", defaultOption: "hold", reversible: true, offer: true } });
  await flush();
  expect(core.decisions.stands("d_offer")).toBe("offer");
  expect(readers(core, "d_offer")).toMatchObject({ count: 0, offers: false, partner: false });
  core.decisions.decide("d_offer", "hold");
  expect(core.decisions.stands("d_offer")).toBe("over");
});

test("a task taken off Tasks takes its question with it, for as long as it is away", async () => {
  const { core } = boot();
  const id = await ask(core);
  core.tasks.setState("t1", "failed", "parked");
  await flush();
  const ws = new WebSocket(core.url);
  await new Promise<void>((r) => (ws.onopen = () => r()));
  stops.push(() => ws.close());
  ws.send(JSON.stringify({ t: "hello" }));
  ws.send(JSON.stringify({ t: "onhand_away", taskIds: ["t1"] }));
  for (let i = 0; i < 100 && core.decisions.stands(id) !== "aside"; i++) await Bun.sleep(10);
  expect(core.decisions.stands(id)).toBe("aside");
  ws.send(JSON.stringify({ t: "onhand_away", taskIds: ["t1"], back: true }));
  for (let i = 0; i < 100 && core.decisions.stands(id) !== "asks"; i++) await Bun.sleep(10);
  expect(core.decisions.stands(id)).toBe("asks");
});

test("撤销取消 / Undo cancel on a task with an open question: back where it was; the task is not started", async () => {
  const { core, sent, reopened } = boot();
  const id = await ask(core);
  core.tasks.setState("t1", "dropped", "parked");
  await flush();
  const ws = new WebSocket(core.url);
  await new Promise<void>((r) => (ws.onopen = () => r()));
  stops.push(() => ws.close());
  ws.send(JSON.stringify({ t: "hello" }));
  ws.send(JSON.stringify({ t: "task_action", taskId: "t1", action: "reopen" }));
  for (let i = 0; i < 100 && core.decisions.stands(id) !== "asks"; i++) await Bun.sleep(10);
  await flush();
  expect(core.decisions.stands(id)).toBe("asks");
  expect(core.tasks.get("t1")!.attention).toBe("needs_you");
  expect(reopened).toEqual([]);
  expect(sent).toEqual([]);
});

// ---------- Not now, and nothing new since ----------

test("the very same card after a Not now is told so, not put before them again; new words, or a word of theirs, ask again", async () => {
  const { registerTaskTools } = await import("@ducter/runner/src/tools.ts");
  const { core } = boot();
  registerTaskTools(core as never);
  core.settings.set({ handedGo: false });
  openTask(core.log, "t1");
  const say = async (text: string) => {
    core.tasks.setState("t1", "working", "hot");
    const out = String(await core.mcp.call({ role: "task", taskId: "t1" }, "report_to_main", { state: "needs_input", summary: "?", evidence: [], questions: [{ text, blocking: true, default: "Send it", reversible: false }] }));
    await flush();
    return out;
  };
  const cards = () => n(core, "decision");
  await say("Send the draft to Lin?");
  expect(cards()).toBe(1);
  core.decisions.decide(core.decisions.openIds()[0]!, "hold");
  await flush();
  expect(await say("Send the draft to Lin?")).toContain("they chose Not now");
  expect(cards()).toBe(1);
  await say("Send the draft to Lin? Lin asked for it at noon.");
  expect(cards()).toBe(2);
  core.decisions.decide(core.decisions.openIds()[0]!, "hold");
  await flush();
  core.log.append({ stream: "task:t1", origin: "user", kind: "task_event", body: { taskId: "t1", type: "text", role: "user", from: "user", text: "Actually, go back to Lin's draft." } } as never);
  await say("Send the draft to Lin? Lin asked for it at noon.");
  expect(cards()).toBe(3);
});
