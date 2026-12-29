// D780: who sets a task's untrusted mark: code, from what the partner's turn took in (a read
// from an account, a forwarded or shared message, others' words in a chat thread, another agent's
// message), never the model's word. A task opened from the person's own words carries none. Fakes
// only: a fake MCP server and a scripted session, no model.
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LogEvent } from "../../protocol/src/index.ts";
import { openConnections, ooSource } from "../../core/src/connections.ts";
import { fakeOwnMcp } from "../../core/test/fake-mcp.ts";
import { createPartner } from "../src/index.ts";
import { personFirst, turnLength, untrustedOfTurn } from "../src/partner.ts";
import { FakeClock, fakeCore, fakeMemory, fakeRunner, type FakeSession } from "./fakes.ts";

let dirs: string[] = [];
let stops: (() => void)[] = [];
afterEach(() => {
  for (const s of stops.splice(0)) s();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const ev = (kind: string, origin: string, body: unknown): LogEvent => ({ seq: 1, ts: "2026-12-02T09:00:00Z", persona: "p", stream: "channel", origin, kind, body }) as LogEvent;

test("untrustedOfTurn: the person's own words carry nothing; outside content names where it came from", () => {
  const mine = ev("user_msg", "user", { text: "修一下登录页" });
  expect(untrustedOfTurn({ triggers: [mine] })).toBeUndefined();
  expect(untrustedOfTurn({ triggers: [mine], outside: new Set(["account"]) })).toEqual({ from: ["account"] });
  expect(untrustedOfTurn({ triggers: [ev("user_msg", "user", { text: "fw", forwarded: { from: "Lina" } })] })).toEqual({ from: ["forwarded"] });
  expect(untrustedOfTurn({ triggers: [ev("user_msg", "user", { text: "看这个", shared: { app: "Safari" } })] })).toEqual({ from: ["shared"] });
  expect(untrustedOfTurn({ triggers: [ev("user_msg", "user", { text: "x", thread: { messages: [] } })] })).toEqual({ from: ["chat"] });
  expect(untrustedOfTurn({ triggers: [ev("bridge_msg", "system", { direction: "in" })], outside: new Set(["web"]) })).toEqual({ from: ["web", "agent"] });
  // The person's own agent they let start work without asking (D170 X2, a helper): its words don't count; a page it read still does.
  expect(untrustedOfTurn({ triggers: [ev("bridge_msg", "system", { direction: "in" })] }, { trustedAgent: true })).toBeUndefined();
  // Their Go to another agent's request: the brief carries that agent's words.
  expect(untrustedOfTurn({ triggers: [ev("decision_resolved", "user", { decisionId: "d", option: "go", by: "user" })] }, { originals: [{ direction: "in" } as never] })).toEqual({ from: ["agent"] });
  // Another partner passing on the person's own message is still their words.
  expect(untrustedOfTurn({ triggers: [ev("user_msg", "user", { text: "x", passed: { from: "p2" } })] })).toBeUndefined();
  expect(untrustedOfTurn(null)).toBeUndefined();
  // D1052: work the person's own agent handed to their helper is theirs, even in a turn something
  // else woke too (hel 2026-12-14: a babysitter run marked "agent" could never turn its PR ready);
  // a teammate's agent, or one writing to the partner itself, still counts.
  const tick = ev("timer", "system", { id: "t" });
  expect(untrustedOfTurn({ triggers: [tick, ev("bridge_msg", "system", { direction: "in", mine: true, helper: "pr-babysitter" })] })).toBeUndefined();
  expect(untrustedOfTurn({ triggers: [tick, ev("bridge_msg", "system", { direction: "in", helper: "pr-babysitter" })] })).toEqual({ from: ["agent"] });
  expect(untrustedOfTurn({ triggers: [tick, ev("bridge_msg", "system", { direction: "in", mine: true })] })).toEqual({ from: ["agent"] });
  expect(untrustedOfTurn({ triggers: [ev("bridge_msg", "system", { direction: "in", mine: true, helper: "pr-babysitter" })], outside: new Set(["web"]) })).toEqual({ from: ["web"] });
});

// D1217: hel, four days to 2026-12-28: 45 tasks opened for work the person's own tasks handed to their helper, all
// marked "agent" because the call named the message (forMessage), so a checker could never write to the maker.
test("D1217: own work handed to a helper is theirs even when the call names it; it carries on what its giver carries", () => {
  const user = ev("user_msg", "user", { text: "继续" });
  const own = { direction: "in", mine: true, helper: "h1", local: true, fromTask: "maker" };
  const free = () => undefined;
  const known = (m: { from: ("web" | "agent")[] } | undefined) => ({ markOf: (id: string) => (id === "maker" ? { known: true, mark: m } : { known: false }) });
  // Named in a turn something else woke, on the person's Go, and as the one trigger: no mark.
  expect(untrustedOfTurn({ triggers: [user] }, { originals: [own as never], ...known(free()) })).toBeUndefined();
  expect(untrustedOfTurn({ triggers: [ev("bridge_msg", "system", own)] }, { originals: [own as never], trustedAgent: true, ...known(undefined) })).toBeUndefined();
  // Handed by the person, or by an agent of theirs elsewhere: no giver to ask about.
  expect(untrustedOfTurn({ triggers: [user] }, { originals: [{ ...own, fromTask: undefined } as never] })).toBeUndefined();
  // A hand-off never washes a mark off: what the giver carries comes along, trusted or not.
  expect(untrustedOfTurn({ triggers: [user] }, { originals: [own as never], ...known({ from: ["web"] }) })).toEqual({ from: ["web"] });
  expect(untrustedOfTurn({ triggers: [ev("bridge_msg", "system", own)] }, { originals: [own as never], trustedAgent: true, ...known({ from: ["agent"] }) })).toEqual({ from: ["agent"] });
  // A giver Ducter doesn't know, a teammate's agent, and a message to the partner itself still count.
  expect(untrustedOfTurn({ triggers: [user] }, { originals: [{ ...own, fromTask: "gone" } as never], ...known(undefined) })).toEqual({ from: ["agent"] });
  expect(untrustedOfTurn({ triggers: [user] }, { originals: [{ ...own, mine: undefined } as never], ...known(undefined) })).toEqual({ from: ["agent"] });
  expect(untrustedOfTurn({ triggers: [user] }, { originals: [{ direction: "in", mine: true } as never] })).toEqual({ from: ["agent"] });
  // Through this home, but someone else's words (a teammate in a chat, a page the partner read): kept, in every kind of turn.
  const chat = { ...own, fromTask: undefined, outside: ["chat"] };
  expect(untrustedOfTurn({ triggers: [user] }, { originals: [chat as never] })).toEqual({ from: ["chat"] });
  expect(untrustedOfTurn({ triggers: [ev("bridge_msg", "system", chat)] }, { originals: [chat as never], trustedAgent: true })).toEqual({ from: ["chat"] });
  // What this turn read outside counts as before.
  expect(untrustedOfTurn({ triggers: [user], outside: new Set(["account"]) }, { originals: [own as never], ...known(undefined) })).toEqual({ from: ["account"] });
});

async function rig(script: (fc: ReturnType<typeof fakeCore>, s: FakeSession) => Promise<void>) {
  const clock = new FakeClock();
  const dir = mkdtempSync(join(tmpdir(), "ducter-um-"));
  dirs.push(dir);
  const srv = fakeOwnMcp();
  stops.push(() => srv.stop());
  const fc = fakeCore(clock, dir);
  const conns = openConnections({ dataDir: dir, log: fc.core.log, oo: ooSource({ env: {}, dir: join(dir, "no-oo"), which: () => null }) });
  fc.core.connections = conns;
  const added = await conns.add({ url: `${srv.url}/mcp`, name: "Mail" });
  if (!added.ok) throw new Error("couldn't add the fake server");
  const fr = fakeRunner(async (_i: string, s: FakeSession) => {
    await script(fc, s);
    s.end();
  });
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, prewarm: false, persistState: false, settleMs: 0, onError: () => {}, memory: fakeMemory([]).memory, spine: false });
  return { fr, fc, partner, say: async (text: string) => (partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } })), await partner.idle()) };
}

const OPEN = { title: "修复登录页", brief: "按邮件里说的修复登录页。", place: JSON.stringify({ kind: "none" }) };

test("a task opened after the turn read an account is marked by code; one from the person's own words is not", async () => {
  const read = await rig(async (fc) => {
    await fc.callTool("connection_call", { connection: "Mail", action: "list_tasks", input: "{}" });
    await fc.callTool("task_open", { ...OPEN, place: { kind: "none" } });
  });
  await read.say("看看邮件里说的问题，修一下");
  expect(read.fr.opened).toHaveLength(1);
  expect(read.fr.opened[0]!.untrusted).toEqual({ from: ["account"] });
  await read.partner.close();

  const own = await rig(async (fc) => {
    await fc.callTool("task_open", { ...OPEN, place: { kind: "none" } });
  });
  await own.say("修一下登录页的问题");
  expect(own.fr.opened).toHaveLength(1);
  expect(own.fr.opened[0]!.untrusted).toBeUndefined();
  await own.partner.close();
});

test("D1135: a task opens, and the partner asks, with what woke the turn, for code to read whose words started it", async () => {
  let asked: Record<string, unknown> | undefined;
  const r = await rig(async (fc) => {
    Object.assign(fc.core, { goalOfTurn: (seqs: number[]) => (seqs.length === 1 ? `g_${seqs[0]}` : undefined) });
    await fc.callTool("task_open", { ...OPEN, place: { kind: "none" } });
    await fc.callTool("ask", { question: "Give the review of #12 to the reviewer?", goLabel: "Give it", reversible: false });
    asked = fc.core.log.read({ kinds: ["decision"], limit: 1 })[0]?.body as typeof asked;
  });
  await r.say("修一下登录页的问题");
  const turn = (r.fr.opened[0] as { goalFrom?: { turn?: number[] } }).goalFrom?.turn;
  expect(turn).toHaveLength(1);
  expect(asked?.goal).toBe(`g_${turn![0]}`);
  await r.partner.close();
});

// D-PENDING-DONE: a marked task's next step wakes the partner, which hands it to another task: the mark goes along.
const step = (more: object = {}) => ({ taskId: "t1", key: "k", steps: [{ who: "agent", what: "push the fix from the workshop computer" }], stuck: true, act: { key: "k", at: 0, moved: "", told: 0, since: 0 }, ...more });
test("a turn woken by a task's next step, or by two tasks' talk, carries what those tasks carry", () => {
  const markOf = (id: string) => (id === "t1" ? { known: true, mark: { from: ["web" as const] } } : { known: id === "t2" });
  const of = (kind: string, body: object, o: object = { markOf }) => untrustedOfTurn({ triggers: [ev(kind, "system", body)] }, o);
  for (const more of [{}, { left: true }]) expect(of("next_step", step(more))).toEqual({ from: ["web"] });
  expect(of("next_step", step({ taskId: "t2" }))).toBeUndefined();
  expect(of("next_step", step({ taskId: "gone" }))).toEqual({ from: ["agent"] });
  expect(of("next_step", step(), {})).toEqual({ from: ["agent"] });
  const talk = (a: string, b: string) => ({ taskId: a, with: b, stuck: { from: a, text: "x" } });
  expect(of("task_talk", talk("t2", "t1"))).toEqual({ from: ["web"] });
  expect(of("task_talk", talk("t1", "t2"))).toEqual({ from: ["web"] });
  expect(of("task_talk", talk("t2", "t2"))).toBeUndefined();
});

test("their own message that waits beside a marked task's next step is a turn of its own, and carries nothing", () => {
  const mark = (e: LogEvent) => untrustedOfTurn({ triggers: [e] }, { markOf: (id) => ({ known: true, ...(id === "t1" ? { mark: { from: ["web" as const] } } : {}) }) })?.from.join() ?? "";
  const [mine, marked, free] = [ev("user_msg", "user", { text: "x" }), ev("next_step", "system", step()), ev("next_step", "system", step({ taskId: "t2" }))];
  const n = (...q: LogEvent[]) => turnLength(q, mark);
  expect([n(mine, marked), n(marked, mine), n(free, marked), n(marked, marked)]).toEqual([1, 1, 1, 2]);
  expect([n(mine, free), n(free, mine)]).toEqual([2, 2]);
});

test("the task the partner opens for a marked task's step is marked, and the step goes into no running task without the mark", async () => {
  for (const [from, left] of [[["web"], true], [["web"], false], [undefined, true]] as const) {
    let sent: { ok?: boolean; error?: string } | undefined;
    const r = await rig(async (fc) => {
      sent = (await fc.callTool("task_send", { taskId: "t2", text: "push the fix" })) as typeof sent;
      await fc.callTool("task_open", { ...OPEN, place: { kind: "none" } });
    });
    const { log, tasks } = r.fc.core;
    const get = tasks.get.bind(tasks);
    tasks.get = (id: string) => (id === "t1" || id === "t2" ? ({ taskId: id, title: id, attention: "done", residency: "warm", place: { kind: "none", device: "local" }, harness: "codex", ...(id === "t1" && from ? { untrusted: { from: [...from] } } : {}) } as never) : get(id));
    r.partner.onTrigger(log.append({ stream: "task:t1", origin: "system", kind: "next_step", body: step(left ? { left: true } : {}) } as never));
    await r.partner.idle();
    expect([from, left, r.fr.opened.map((x) => x.untrusted)]).toEqual([from, left, [from ? { from: [...from] } : undefined]]);
    expect([from, left, JSON.stringify(sent).includes("aren't the user's own")]).toEqual([from, left, !!from && left]);
    await r.partner.close();
  }
});

// D-PENDING-MARK: a marked task's own news wakes the partner, and a task it opens on it carries the mark.
const NEWS: [string, object][] = [
  ["report", { taskId: "t1", state: "done", summary: "The page says to push a fix.", questions: [], evidence: [] }],
  ["mend", { taskId: "t1", cls: "start", round: 1, attempt: 2, rung: "rethink", state: "failed", tried: [] }],
  ["until", { taskId: "t1", condition: "it is green", maxTries: 3, state: "stopped", stop: "tries" }],
  ["waiter", { waiterId: "w1", taskId: "t1", reason: "look again", state: "fired" }],
];
const marks = (id: string) => ({ known: true, ...(id === "t1" ? { mark: { from: ["chat" as const] } } : {}) });

test("D-PENDING-MARK: a task's report, mend, goal and wait count for a task opened in that turn, and for nothing else", () => {
  for (const [kind, body] of NEWS) {
    const triggers = [ev(kind, "system", body)];
    expect([kind, untrustedOfTurn({ triggers }, { opening: true, markOf: marks })]).toEqual([kind, { from: ["chat"] }]);
    expect([kind, untrustedOfTurn({ triggers }, { markOf: marks })]).toEqual([kind, undefined]);
    expect([kind, untrustedOfTurn({ triggers: [ev(kind, "system", { ...body, taskId: "t2" })] }, { opening: true, markOf: marks })]).toEqual([kind, undefined]);
  }
  // A timer of the partner's own is about no task.
  expect(untrustedOfTurn({ triggers: [ev("waiter", "waiter", { waiterId: "w", reason: "x", state: "fired" })] }, { opening: true, markOf: marks })).toBeUndefined();
});

test("D-PENDING-MARK: what is the person's own never shares a turn with a marked task's news; reports that finish together still do", () => {
  const mark = (e: LogEvent) => untrustedOfTurn({ triggers: [e] }, { opening: true, markOf: marks })?.from.join() ?? "";
  const n = (...q: LogEvent[]) => turnLength(q, mark);
  const free = ev("report", "task", { ...NEWS[0]![1], taskId: "t2" });
  const own = [ev("user_msg", "user", { text: "x" }), ev("decision_resolved", "user", { decisionId: "d", option: "go", by: "user" }), ev("bridge_msg", "system", { direction: "in", mine: true, helper: "h1" })];
  for (const [kind, body] of NEWS)
    for (const mine of own) {
      const news = ev(kind, "system", body);
      expect([kind, mine.kind, n(mine, news), n(news, mine), n(mine, free), n(free, mine)]).toEqual([kind, mine.kind, 1, 1, 2, 2]);
    }
  const news = ev("report", "task", NEWS[0]![1]);
  expect([n(news, free), n(free, news), n(news, news, free)]).toEqual([2, 2, 3]);
});

test("D-PENDING-MARK: the person's message and their Go go before a marked task's news that waits with them, everything else stays in line", () => {
  const mark = (e: LogEvent) => untrustedOfTurn({ triggers: [e] }, { opening: true, markOf: marks })?.from.join() ?? "";
  const free = ev("report", "task", { ...NEWS[0]![1], taskId: "t2" });
  const msg = ev("user_msg", "user", { text: "x" });
  const go = ev("decision_resolved", "user", { decisionId: "d", option: "go", by: "user" });
  for (const [kind, body] of [...NEWS, ["next_step", step()] as [string, object]]) {
    const news = ev(kind, "system", body);
    for (const mine of [msg, go]) {
      const line = personFirst([free, news, mine, free], mark);
      expect(line).toEqual([free, mine, news, free]);
      // Its turn is the first, with what it shared one with before.
      expect(turnLength(line, mark)).toBe(2);
    }
    expect(personFirst([news, free], mark)).toEqual([news, free]);
    expect(personFirst([msg, news], mark)).toEqual([msg, news]);
  }
});

test("D-PENDING-MARK: a marked task's report and then the person's message, waiting together: the message is answered first", async () => {
  const woke: string[] = [];
  const r = await rig(async (_fc, s) => void woke.push(s.inputs.at(-1) ?? ""));
  const { log, tasks } = r.fc.core;
  const get = tasks.get.bind(tasks);
  tasks.get = (id: string) => (id === "t1" ? ({ taskId: id, title: id, attention: "done", residency: "warm", place: { kind: "none", device: "local" }, harness: "codex", untrusted: { from: ["chat"] } } as never) : get(id));
  const wake = (stream: string, origin: string, kind: string, body: object) => r.partner.onTrigger(log.append({ stream, origin, kind, body } as never));
  wake("channel", "user", "user_msg", { text: "first words" }); // under way when the other two come
  wake("task:t1", "task", "report", NEWS[0]![1]);
  wake("channel", "user", "user_msg", { text: "make the logo blue" });
  await r.partner.idle();
  await r.partner.close();
  const at = (x: string) => woke.findIndex((w) => w.includes(x));
  expect(at("make the logo blue")).toBeGreaterThanOrEqual(0);
  expect(at("The page says to push a fix")).toBeGreaterThan(at("make the logo blue"));
});

test("D-PENDING-MARK: the task opened on a marked task's report is marked; one asked for in a message that came with it is not", async () => {
  const run = async (events: [string, string, string, object][]) => {
    const r = await rig(async (fc) => void (await fc.callTool("task_open", { ...OPEN, title: `work ${n++}`, place: { kind: "none" } })));
    const { log, tasks } = r.fc.core;
    const get = tasks.get.bind(tasks);
    tasks.get = (id: string) => (id === "t1" ? ({ taskId: id, title: id, attention: "done", residency: "warm", place: { kind: "none", device: "local" }, harness: "codex", untrusted: { from: ["chat"] } } as never) : get(id));
    for (const e of events.map(([stream, origin, kind, body]) => log.append({ stream, origin, kind, body } as never))) r.partner.onTrigger(e);
    await r.partner.idle();
    await r.partner.close();
    return r.fr.opened.map((x) => x.untrusted);
  };
  let n = 0;
  const report = ["task:t1", "task", "report", NEWS[0]![1]] as [string, string, string, object];
  expect(await run([report])).toEqual([{ from: ["chat"] }]);
  expect(await run([["channel", "user", "user_msg", { text: "make the logo blue" }], report])).toEqual([undefined, { from: ["chat"] }]);
});
