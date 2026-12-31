// D1242: a start stays short however long Ducter is used. It grew back once (D1190 to 0.1.345: 17 to 35
// seconds), because each new part read the Log by itself when Ducter started, and nothing said so. Here a whole home
// starts on a made-up Log, every read of it is counted by who asked, and one that reads too much is named.
//
// Yours is named? In order: read whole kinds (`fromSeq: 0, limit: Number.MAX_SAFE_INTEGER`), which are shared while
// Ducter starts; for `task_event` ask with `lines: true` and the keys you need (`has`); read one task's own when
// somebody asks for that task, not for every task at the start. design/system.md, "What a start reads".
import { Database } from "bun:sqlite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scriptedRuntime } from "@botiverse/oar/testing";
import { startCore } from "@ducter/core";
import { LINE_MARKS } from "@ducter/core/src/log-lines.ts";
import { MARKED_KEYS, MARKED_TEXT, openLog, watchReads, WORDS_TEXTS } from "@ducter/core/src/log.ts";
import { createPartner, noMemory } from "@ducter/partner";
import type { LogEvent } from "@ducter/protocol";
import { createOarHarnessPort, createRunner } from "@ducter/runner";
import { makeBigLog } from "../../core/test/fixtures/big-log.ts";
import { connect } from "../src/client.ts";

const root = mkdtempSync(join(tmpdir(), "ducter-start-reads-"));
afterAll(() => ((watchReads.fn = undefined), rmSync(root, { recursive: true, force: true })));

/** Of the made-up Log's 30,000 events. Measured 2026-12-30: 3,004 read past what the start holds, 35,935 handed from it. */
const ROWS = 5_000;
const HANDED = 55_000;
/** What one caller may read of the Log for itself, and how often it may ask. The few that need more are named, with why. */
const ONE = { rows: 300, reads: 30, handed: 7_000 };
const MORE: Record<string, { rows: number }> = {
  createDecisions: { rows: 1_500 }, // whether each answered card's words reached its task: each task's own lines
  createRunner: { rows: 1_500 }, // where each task stood: the runner's marks in the tasks' own lines
};

/** The kinds a start reads whole, each once, for everybody. One more is fetched and parsed at every start: is it needed there? */
const KINDS = new Set<string>([
  "ack", "ask_read", "asks", "body_selected", "bridge_msg", "bring", "checkpoint", "connection_call", "copy_tidied",
  "decision", "decision_back", "decision_later", "decision_resolved", "decision_seen", "finds", "folder_moved", "goal",
  "handoff", "handover", "import_removed", "import_run", "job_status", "keep", "keep_round", "living_msg", "mend",
  "next_step", "owned_news", "sent_on",
  "phone_call", "pieces", "pr_merge", "read_receipt", "report", "routine", "routine_run", "source_seen", "source_write", "straight",
  "subject_card", "task_bound", "task_held", "task_loop", "task_named", "task_open", "task_owner", "task_state", "task_talk", "thing_link", "until",
  "until_try", "user_msg", "waiter", "waiter_look",
  "wait_said", // the first screen says each wait in these few words; one short event per wording, ever
]);

Error.stackTraceLimit = 40; // whether a read came from the app's first screen is further up than ten frames

/** Who asked: the first two frames outside the Log. */
const caller = () => (new Error().stack ?? "").split("\n").slice(2).filter((l) => /packages\//.test(l) && !/core\/src\/log(-start)?\.ts|partner-view\.ts|start-reads/.test(l)).slice(0, 2).map((l) => l.trim().replace(/^at /, "").replace(/\(?\S*\/packages\//, "(").replace(/:\d+:\d+\)?$/, ")")).join(" < ");

let made: { events: number; tasks: number };
beforeAll(async () => {
  const path = join(root, "ducter.db");
  made = makeBigLog({ path, scale: 0.04, seed: 11, search: false });
  // As any Ducter that ran before: the tasks' own lines are whole.
  const before = openLog({ path, persona: "default", starting: true });
  before.started();
  const db = new Database(path, { readonly: true });
  const left = () => (db.query("SELECT left FROM task_lines_fill").get() as { left: number }).left;
  for (let i = 0; i < 2000 && left(); i++) await Bun.sleep(10);
  expect(left()).toBe(0);
  db.close();
  before.close();
}, 120_000);

test("a start reads little of the Log, and nobody reads it alone", async () => {
  const dir = join(root, "plain");
  mkdirSync(dir);
  copyFileSync(join(root, "ducter.db"), join(dir, "ducter.db"));
  let starting = true;
  const by = new Map<string, { reads: number; rows: number; handed: number }>();
  const held = new Map<LogEvent, string>();
  const walks = new Set<string>();
  const alone = new Set<string>();
  const whole = new Map<string, string>(); // a kind held, and who asked for it first
  watchReads.fn = (q, got, fromHeld, log) => {
    if (log !== join(dir, "ducter.db")) return;
    const who = caller();
    // Every task's steps are nine tenths of the Log: whoever looks through them all holds the start for seconds, however few it finds.
    const all = !q.kinds?.length && !q.has?.length && !q.text && !q.origin && (q.limit ?? 1000) <= 100; // a few events by their place: no walk
    if (!fromHeld && !q.stream && !q.lines && !all && (!q.kinds?.length || q.kinds.includes("task_event"))) walks.add(who);
    if (fromHeld) for (const k of starting ? q.kinds! : []) whole.has(k) || whole.set(k, who);
    // A kind from its first event on, but not as the start's holder knows it: nobody else can use what was read.
    else if (!q.stream && !q.lines && q.kinds?.length && !q.kinds.includes("task_event") && q.fromSeq === 0 && (q.limit ?? 1000) > 5_000) alone.add(`${who} [${q.kinds}]`);
    if (fromHeld) for (const e of got) if (!held.has(e)) held.set(e, JSON.stringify(e));
    // Once Ducter is up, its partner and runner go on by themselves, as far as this computer lets them: only the app's first screen counts then.
    if (!starting && !/core\/src\/ws\.ts/.test(new Error().stack ?? "")) return;
    const s = by.get(who) ?? { reads: 0, rows: 0, handed: 0 };
    s.reads++;
    if (fromHeld) s.handed += got.length;
    else s.rows += got.length;
    by.set(who, s);
  };
  const core = startCore({ dataDir: dir, port: 0, batchMs: 5, push: false, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" } });
  const runner = createRunner(core, { harness: createOarHarnessPort({ dataDir: dir, loadRuntime: async () => scriptedRuntime({ id: "claude", turn: async () => {} } as never) }) });
  core.setRunner(runner);
  const partner = createPartner(core, runner, { prewarm: false, memory: noMemory, bridge: null, persistState: false, onError: () => {} });
  core.setPartner(partner);
  starting = false;
  try {
    const app = await connect(core.port, { timeoutMs: 20_000 });
    expect(app).toBeTruthy();
    app!.close();
    watchReads.fn = undefined;

    const all = [...by].map(([who, s]) => ({ who, ...s }));
    const sum = (k: "reads" | "rows" | "handed") => all.reduce((n, x) => n + x[k], 0);
    if (process.env.START_READS) for (const x of all.sort((a, b) => b.rows + b.handed / 10 - a.rows - a.handed / 10).slice(0, 40)) console.log(x.rows, x.handed, x.reads, x.who);
    if (process.env.START_READS) console.log(made, sum("reads"), sum("rows"), sum("handed"), held.size);
    expect([...walks].map((who) => `${who} looks through every task's steps: ask with \`lines: true\``)).toEqual([]);
    expect([...alone].map((who) => `${who} reads a kind whole for itself: ask with \`fromSeq: 0, limit: Number.MAX_SAFE_INTEGER\``)).toEqual([]);
    if (process.env.START_READS) console.log("KINDS", JSON.stringify([...whole.keys()].sort()));
    expect([...whole].filter(([k]) => !KINDS.has(k)).map(([k, who]) => `${who} makes every start read all of ${k}: read it when it is needed, or add it to KINDS`)).toEqual([]);
    const over = all.filter((x) => {
      const more = Object.entries(MORE).find(([name]) => x.who.startsWith(`${name} `))?.[1];
      return x.rows > (more?.rows ?? ONE.rows) || x.reads > ONE.reads || x.handed > ONE.handed;
    });
    expect(over.map((x) => `${x.who} read ${x.rows} events of the Log and was handed ${x.handed} in ${x.reads} reads`)).toEqual([]);
    const most = (k: "rows" | "handed") => [...all].sort((a, b) => b[k] - a[k]).slice(0, 5).map((x) => `${x.who}: ${x[k]}`);
    if (sum("rows") > ROWS) throw new Error(`The start reads ${sum("rows")} events of the Log, more than ${ROWS}. Most: ${most("rows").join("; ")}`);
    if (sum("handed") > HANDED) throw new Error(`The start goes over ${sum("handed")} held events, more than ${HANDED}. Most: ${most("handed").join("; ")}`);
    // What is held is one event for everybody: whoever changed one changed it for all.
    expect([...held].filter(([e, was]) => JSON.stringify(e) !== was).map(([e]) => `${e.kind} ${e.seq} was changed by a reader`)).toEqual([]);
  } finally {
    watchReads.fn = undefined;
    await partner.close();
    await (runner as unknown as { dispose?(): Promise<void> }).dispose?.();
    await core.stop();
  }
}, 120_000);

/**
 * D1273: what a start still goes through more of the longer Ducter is used, by who asked. Everything else must go through as
 * much after twice the use as before it, with the same work open. This list only gets shorter: a name that no longer grows is
 * taken out, and one that isn't here is a part that will hold somebody's start for half a minute in a year.
 */
const STILL_GROWS = new Set<string>([
  // Every task's marks and words, those of finished tasks too.
  "createRunner (runner/src/runner.ts)",
  "createDecisions (core/src/decisions.ts) < startCore (core/src/core.ts)",
  // A kind's whole history, most of it for the newest of each thing.
  ...["task_state", "connection_call", "subject_card", "living_msg", "waiter", "checkpoint", "report", "keep_round"].map((k) => `all of ${k}`),
]);
/** One home isn't exactly another: this many rows are no growth (7,500 on a home in use for two months). */
const SLACK = 150;

/** What a whole start goes through: rows looked at, not rows found. One mark in a task of 28,000 steps is 28,000 looked at. */
async function walkedBy(name: string, past: number): Promise<Map<string, number>> {
  const dir = join(root, name);
  mkdirSync(dir);
  const path = join(dir, "ducter.db");
  makeBigLog({ path, scale: 0.02, past, autos: 4, seed: 7, search: false });
  const before = openLog({ path, persona: "default", starting: true });
  before.started();
  const db = new Database(path, { readonly: true });
  for (let i = 0; i < 2000 && (db.query("SELECT left FROM task_lines_fill").get() as { left: number }).left; i++) await Bun.sleep(10);
  const marksLeft = () => (db.query("SELECT 1 FROM sqlite_master WHERE name = 'task_lines_marks_fill'").get() ? (db.query("SELECT max(upto - seen, 0) AS left FROM task_lines_marks_fill").get() as { left: number }).left : -1);
  for (let i = 0; i < 1000 && marksLeft() !== 0; i++) await Bun.sleep(10);
  expect(marksLeft()).toBe(0);
  before.close();
  const by = new Map<string, number>();
  const kinds = new Set<string>();
  const add = (who: string, n: number) => by.set(who, (by.get(who) ?? 0) + n);
  const count = (from: string, q: Parameters<NonNullable<typeof watchReads.fn>>[0], since?: number) => {
    if (from === "marks") return (db.query(`SELECT count(*) AS n FROM events WHERE kind = 'task_event' AND (${[...MARKED_KEYS.map((k) => JSON.stringify(k)), MARKED_TEXT].map((x) => `instr(body, '${x}') > 0`).join(" OR ")})`).get() as { n: number }).n;
    const where = [q.stream && "stream = ?1", q.kinds?.length && from === "events" && `kind IN (${q.kinds.map((k) => `'${k}'`).join(",")})`, `seq >= ${since ?? q.fromSeq ?? 0}`, q.beforeSeq != null && `seq < ${q.beforeSeq}`].filter(Boolean);
    return (db.query(`SELECT count(*) AS n FROM ${from} WHERE ${where.join(" AND ")}`).get(...(q.stream ? [q.stream] : [])) as { n: number }).n;
  };
  watchReads.fn = (q, got, fromHeld, log) => {
    if (log !== path) return;
    if (fromHeld) {
      for (const k of q.kinds!) if (!kinds.has(k)) (kinds.add(k), add(`all of ${k}`, count("events", { kinds: [k], fromSeq: 0 })));
      return;
    }
    const filtered = !!q.text || !!q.has?.length || !!q.origin;
    // The newest few of what fits: it looked no further back than the oldest it found.
    const stopped = q.fromSeq == null && got.length === (q.limit ?? 1000) ? got[0]?.seq : undefined;
    const ofTasks = q.kinds?.length === 1 && q.kinds[0] === "task_event";
    // What holds only what is asked for (log.ts, log-lines.ts): a task's words, and every task's marks.
    if (ofTasks && q.stream && (WORDS_TEXTS as readonly string[]).includes(q.text ?? "")) return add(caller(), got.length);
    const few = q.has?.map((k) => JSON.stringify(k)) ?? (q.text ? [q.text] : []);
    if (ofTasks && q.lines && !q.stream && few.length && few.every((m) => LINE_MARKS.includes(m))) return add(caller(), got.length);
    const marked = ofTasks && !q.stream && (q.has?.length ? q.has.every((k) => (MARKED_KEYS as readonly string[]).includes(k)) : q.text === MARKED_TEXT);
    add(caller(), filtered ? count(marked ? "marks" : q.lines ? "task_lines" : "events", q, stopped) : got.length);
  };
  let asked = 0;
  const core = startCore({ dataDir: dir, port: 0, batchMs: 5, push: false, keeps: { roundAsk: async () => (asked++, { line: "Looked" }) }, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" } });
  const runner = createRunner(core, { harness: createOarHarnessPort({ dataDir: dir, loadRuntime: async () => scriptedRuntime({ id: "claude", turn: async () => {} } as never) }) });
  core.setRunner(runner);
  const partner = createPartner(core, runner, { prewarm: false, memory: noMemory, bridge: null, persistState: false, onError: () => {} });
  core.setPartner(partner);
  try {
    const app = await connect(core.port, { timeoutMs: 20_000 });
    app!.close();
    for (let i = 0; i < 500 && asked < 4; i++) await Bun.sleep(10);
    expect(asked).toBeGreaterThanOrEqual(4); // every Auto's newest round was read
    return by;
  } finally {
    watchReads.fn = undefined;
    db.close();
    await partner.close();
    await (runner as unknown as { dispose?(): Promise<void> }).dispose?.();
    await core.stop();
  }
}

test("twice the use with the same work open: a start goes through no more of the Log", async () => {
  const once = await walkedBy("once", 1);
  const twice = await walkedBy("twice", 2);
  const grew = [...twice].filter(([who, n]) => n > (once.get(who) ?? 0) * 1.25 + SLACK).sort((a, b) => b[1] - a[1]);
  if (process.env.START_READS) for (const [who, n] of [...twice].sort((a, b) => b[1] - a[1]).slice(0, 45)) console.log(once.get(who) ?? 0, n, who);
  expect(grew.filter(([who]) => !STILL_GROWS.has(who)).map(([who, n]) => `${who} went through ${once.get(who) ?? 0} rows, and ${n} after twice the use`)).toEqual([]);
  expect([...STILL_GROWS].filter((who) => !grew.some(([w]) => w === who)).map((who) => `${who} no longer grows: take it out of STILL_GROWS`)).toEqual([]);
}, 120_000);
