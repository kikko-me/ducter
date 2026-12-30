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
import { openLog, watchReads } from "@ducter/core/src/log.ts";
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
  "ask_read", "asks", "body_selected", "bridge_msg", "bring", "checkpoint", "connection_call", "copy_tidied", "decision",
  "decision_back", "decision_later", "decision_resolved", "decision_seen", "finds", "folder_moved", "handoff", "handover",
  "import_removed", "import_run", "job_status", "keep", "keep_round", "living_msg", "mend", "next_step", "owned_news",
  "phone_call", "pr_merge", "read_receipt", "report", "routine", "routine_run", "source_seen", "source_write", "straight",
  "subject_card", "task_bound", "task_held", "task_loop", "task_named", "task_open", "task_state", "task_talk", "until",
  "until_try", "user_msg", "waiter", "waiter_look",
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

// The big work's list as it is for everyone (off), and with its check only writing beside the work (DUCTER_PIECES_SHADOW).
for (const shadow of [false, true]) test(`a start reads little of the Log, and nobody reads it alone${shadow ? " (with the list's shadow)" : ""}`, async () => {
  const dir = join(root, shadow ? "shadow" : "plain");
  mkdirSync(dir);
  copyFileSync(join(root, "ducter.db"), join(dir, "ducter.db"));
  let starting = true;
  const by = new Map<string, { reads: number; rows: number; handed: number }>();
  const held = new Map<LogEvent, string>();
  const walks = new Set<string>();
  const alone = new Set<string>();
  const whole = new Map<string, string>(); // a kind held, and who asked for it first
  watchReads.fn = (q, got, fromHeld, log) => {
    if (log !== join(dir, "ducter.db")) return; // the shadow writes a small Log of its own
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
  const core = startCore({ dataDir: dir, port: 0, batchMs: 5, push: false, pieces: { shadow }, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" } });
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
