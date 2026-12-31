// D1258: half the questions reached the person unread. Gathering what the reader is given walked every step of
// every agent in the Log to find the few hundred lines the person typed into their tasks: 10 to 18 s of the read's 20
// on a big Log, with the whole home held. Every name and word here is made up.
import { Database } from "bun:sqlite";
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { LogEvent } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { askPacket, type AskWordsDeps } from "../src/ask-gate.ts";
import { createGoals } from "../src/goals.ts";
import { TYPED_TEXT } from "../src/log-lines.ts";
import { openLog } from "../src/log.ts";
import { tempDir } from "./helpers.ts";

const cleanups: (() => unknown)[] = [];
afterEach(() => {
  for (const c of cleanups.splice(0).reverse()) c();
});
const TASKS = 40;
const STEPS = 30_000;
const iso = (i: number) => new Date(Date.parse("2026-12-01T00:00:00Z") + i * 1000).toISOString();

/** A made-up big Log: `steps` steps of agents (3 KB each), and among them the few lines the person typed. */
async function bigLog(steps: number, every = 200) {
  const t = tempDir();
  cleanups.push(t.cleanup);
  const path = join(t.dir, "d.db");
  openLog({ path, persona: "default", starting: true }).close();
  const db = new Database(path);
  const put = db.prepare("INSERT INTO events (seq, ts, persona, stream, origin, kind, body) VALUES (?, ?, 'default', ?, ?, ?, ?)");
  let seq = 0;
  const add = (stream: string, origin: string, kind: string, body: object | string) => void put.run(++seq, iso(seq), stream, origin, kind, typeof body === "string" ? body : JSON.stringify(body));
  const step = Array.from({ length: TASKS }, (_, i) => JSON.stringify({ taskId: `t${i}`, role: "tool", text: "ran the tests ".repeat(210) }));
  db.transaction(() => {
    for (let i = 0; i < TASKS; i++) add(`task:t${i}`, "partner", "task_open", { taskId: `t${i}`, title: `Board ${i}`, project: "", place: { kind: "none" }, harness: "codex", brief: `Fix board ${i}`, origin: "partner" });
    for (let i = 0; i < steps; i++) {
      const n = i % TASKS;
      add(`task:t${n}`, "task", "task_event", step[n]!);
      if (i % every !== every >> 1) continue;
      add(`task:t${n}`, "task", "task_event", { taskId: `t${n}`, role: "assistant", text: `Shall I keep the old export of board ${n}?` });
      add(`task:t${n}`, "user", "task_event", { taskId: `t${n}`, role: "user", from: "user", text: `Keep it, line ${i}` });
      add("channel", "user", "user_msg", { text: `How is board ${n} going? ${i}` });
      add("channel", "task", "decision", { decisionId: `d${i}`, taskId: `t${n}`, question: `Open #${n}?`, goLabel: "Go", defaultOption: "hold", reversible: true });
      add("channel", "user", "decision_resolved", { decisionId: `d${i}`, option: "reply", by: "user", text: `Yes, open it ${i}` });
    }
  })();
  db.close();
  const log = openLog({ path, persona: "default" });
  cleanups.push(() => log.close());
  return log;
}
const deps = (log: LogStore): AskWordsDeps => ({
  log, goals: createGoals({ log, handoffs: () => [], auto: () => undefined, autoOfRoutine: () => undefined, repoOf: () => "acme/board" }),
  handoffs: () => [], owned: () => ["acme/board#1"], repoOf: () => "acme/board", standing: () => [],
});
const about = (log: LogStore) => ({ body: { decisionId: "-", taskId: "t1", question: "Push the fix to #1?", goLabel: "Push it", defaultOption: "hold", reversible: true } as never, persona: "default", before: log.head() + 1, at: iso(log.head() + 60) });

test("what the reader is given is gathered without walking the agents' steps, and never holds the home for as long", async () => {
  const log = await bigLog(STEPS);
  const walk = () => {
    const t = performance.now();
    log.read({ kinds: ["task_event"], text: "no step says this" });
    return performance.now() - t;
  };
  let walked = Infinity;
  let held = Infinity;
  let packet!: Awaited<ReturnType<typeof askPacket>>["packet"];
  // The best of a few, each beside the other: a busy machine slows both.
  for (let i = 0; i < 4; i++) {
    walked = Math.min(walked, walk());
    let longest = 0;
    let last = performance.now();
    let on = true;
    const beat = () => {
      longest = Math.max(longest, performance.now() - last);
      last = performance.now();
      if (on) setImmediate(beat);
    };
    setImmediate(beat);
    packet = (await askPacket(deps(log), about(log))).packet;
    await new Promise((r) => setImmediate(r));
    on = false;
    held = Math.min(held, longest);
  }
  expect(packet.own.some((x) => x.text.startsWith("Keep it, line"))).toBe(true);
  expect(held).toBeLessThan(walked * 0.8);
});

test("nothing is left out of it: the same, to the byte, as from every event of the Log", async () => {
  const log = await bigLog(4_000, 7); // nearly six hundred of each: more than one piece of a read, and some of them this task's
  // As it was read before: everything at once, and the typed lines from among all steps.
  const plain: LogStore = { ...log, read: (q) => log.read({ ...q, lines: false }) };
  const seen: Parameters<LogStore["read"]>[0][] = [];
  const had = new Map<string, number[]>();
  const watched: LogStore = { ...log, read: (q) => ((r) => (seen.push(q), q.stream || q.kinds?.length !== 1 || had.set(q.kinds[0]!, [...r.map((e) => e.seq), ...(had.get(q.kinds[0]!) ?? [])]), r))(log.read(q)) };
  let others = 0;
  let on = true;
  const beat = () => (others++, on && void setImmediate(beat));
  setImmediate(beat);
  const got = await askPacket(deps(watched), about(log));
  on = false;
  expect(others).toBeGreaterThan(1); // everything else ran in between
  expect(JSON.stringify(got)).toBe(JSON.stringify(await askPacket(deps(plain), about(log))));
  expect(got.packet.own.length).toBeGreaterThan(10);
  // Piece by piece, each once and none between two pieces left out.
  for (const kind of ["user_msg", "decision", "decision_resolved"] as const) expect(had.get(kind)).toEqual(log.read({ kinds: [kind], limit: 3000 }).map((e) => e.seq));
  // Whatever it asks of every task at once is asked of the kept lines, or of the facts.
  const everywhere = seen.filter((q) => !q.stream && q.kinds?.includes("task_event"));
  expect(everywhere.length).toBeGreaterThan(0);
  expect(everywhere.filter((q) => !q.lines || q.text !== TYPED_TEXT)).toEqual([]);
});

test("what an agent said long before it is found all the same", async () => {
  const log = await bigLog(400);
  const add = (role: string, text: string, from?: string) => log.append({ stream: "task:t1", origin: "task", kind: "task_event", body: { taskId: "t1", role, text, ...(from ? { from } : {}) } } as never) as LogEvent;
  for (const far of [0, 5, 6, 58, 59, 60]) {
    add("assistant", `Which look, ${far} steps ago?`);
    for (let i = 0; i < far; i++) add("tool", "ran a test");
    add("user", `The first, after ${far}`, "user");
  }
  const own = (await askPacket(deps(log), about(log))).packet.own;
  const after = (far: number) => own.find((x) => x.text === `The first, after ${far}`)?.after;
  for (const far of [0, 5, 6, 58, 59]) expect(after(far)).toBe(`Which look, ${far} steps ago?`);
  expect(after(60)).toBeUndefined(); // sixty back and no further, as ever
});

test("D1272: an answer typed on a card stands in the task too, as Ducter carried it there: one line of theirs, not two", async () => {
  const log = await bigLog(400);
  const put = (stream: string, kind: string, body: object, origin = "user") => log.append({ stream, origin, kind, body } as never);
  put("channel", "decision", { decisionId: "x1", taskId: "t1", question: "Push #1?", goLabel: "Push", defaultOption: "hold", reversible: true }, "system");
  put("task:t1", "task_event", { taskId: "t1", role: "user", from: "user", text: "Yes, push it" }); // typed there before: its own line
  put("channel", "decision_resolved", { decisionId: "x1", option: "reply", by: "user", text: "Yes, push it" });
  put("task:t1", "task_event", { taskId: "t1", role: "user", from: "user", text: "Yes, push it", raw: { delivered: "prompted", owed: true, answer: true } });
  const said = async () => (await askPacket(deps(log), about(log))).packet.own.filter((x) => x.text === "Yes, push it").map((x) => x.reply === true);
  expect(await said()).toEqual([false, true]);
  put("task:t1", "task_event", { taskId: "t1", role: "user", from: "user", text: "Yes, push it" }); // and typed again: a line too
  expect(await said()).toEqual([false, true, false]);
});
