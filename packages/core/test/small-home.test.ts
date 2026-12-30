// A home with only small tasks lives byte for byte as it did before there was a list for big work (one-work.md §13):
// nothing of it is read, told, sent or shown, and no question more is asked. Comparing two homes of the same code can't
// show that: a change for everybody is in both. So one scripted life is held to a record of it, made by code in which the list was off:
// the Log, what every session was given and told, its record, the tools, what a client gets, and each question a
// small model was asked. (What a task's page shows of it: apps/web/test/full-screen-header.test.tsx and
// apps/desktop/internal/views/workbench_test.go, "one page keeps its tab".)
//
// It fails? Then something changed for everybody. Meant so: UPDATE_SMALL_HOME=1 bun test packages/core/test/small-home.test.ts
// writes the record anew, and what changed for everybody is there to read in the diff. Not meant: only work with a list may meet it.
import { afterEach, expect, setSystemTime, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import { DUCTER_VERSION } from "@ducter/protocol/src/version.ts";
import { createRunner, registerTaskTools } from "../../runner/src/index.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore, type Core } from "../src/core.ts";
import { holdsAsk } from "../src/holds-ask.ts";
import { tempDir, tick } from "./helpers.ts";

const FILE = join(import.meta.dir, "fixtures/small-home.json");
const MIN = 60_000;
/** What of the environment stays: where it writes. Every switch of Ducter's is out of the way. */
const STAYS = new Set(["DUCTER_DATA_DIR", "DUCTER_SAVED_KEY"]);
const stops: (() => unknown)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
  setSystemTime();
});

/** An agent's session that keeps what it is given, and ends a turn when told to. */
class Session {
  read: string[] = [];
  canSteer = true;
  private turn = false;
  private gone = false;
  private out: object[] = [];
  private wake?: () => void;
  constructor(readonly id: string, readonly spec: Record<string, unknown>) {}
  busy = () => this.turn;
  emit(e: object) {
    this.out.push(e);
    this.wake?.();
  }
  async send(text: string, mode = "turn", _i?: unknown, _f?: unknown, inputId?: string) {
    this.read.push(`${mode}: ${text}`);
    this.emit({ role: "system", raw: { kind: "user_echo", input: text, ...(inputId ? { inputId } : {}) } });
    if (mode === "turn") (this.turn = true), this.emit({ role: "assistant", text: "On it." });
  }
  end() {
    if (this.turn) (this.turn = false), this.emit({ role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } });
  }
  async interrupt() {
    this.end();
  }
  async close() {
    this.gone = true;
    this.wake?.();
  }
  async *events() {
    for (;;) {
      while (this.out.length) yield this.out.shift();
      if (this.gone) return;
      await new Promise<void>((r) => (this.wake = r));
    }
  }
}

/** One judgement, in whatever form it is asked: words about photos answer every line before them, and are over once done. */
const asked: string[] = [];
const model = async (p: string) => {
  const lines = [...p.matchAll(/<earlier n="(\d+)">/g)].map((m) => Number(m[1]));
  asked.push(`${lines.length ? "can both be kept" : p.includes("<list>") ? "which lines" : "what holds"} ${Bun.hash(p).toString(36)}`);
  if (lines.length) return { text: JSON.stringify({ cannot: lines, lines: lines.map((n) => ({ n, asks: "a", later: "b", left: "gone" })) }) };
  if (p.includes("<list>")) return { text: JSON.stringify({ over: /photos in/.test(p) ? [1] : [] }) };
  return { text: JSON.stringify({ belong: /photos in|Thanks/.test(p) ? [] : [1] }) };
};

async function life(): Promise<Record<string, string[]>> {
  const t = tempDir();
  stops.push(t.cleanup);
  const clock = new FakeClock(Date.parse("2026-12-29T08:00:00Z"));
  setSystemTime(new Date(clock.now()));
  const live: Session[] = [];
  const agent = {
    async start(spec: Record<string, unknown>) {
      const s = new Session((spec.resumeSessionId as string) ?? `native-${live.length + 1}`, spec);
      live.push(s);
      return s;
    },
    available: async () => [],
  };
  let opened = 0;
  const frames: string[] = [];
  const own: string[] = [];
  const boot = async () => {
    const core: Core = startCore({
      dataDir: t.dir, port: 0, batchMs: 5, push: false, browser: false, clock,
      // The model alone, so that Ducter itself picks which questions it is asked. Code from before that could be given only the questions.
      ...(process.env.UPDATE_SMALL_HOME ? { holdsAsk: holdsAsk(model) } : {}), holdsModel: model,
      deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" },
    } as never);
    core.settings.set({ language: "en" });
    core.setPartner({ onTrigger: () => {} });
    registerTaskTools(core as never); // what a task can call is in its context from the first turn on
    const runner = createRunner(core, { harness: agent as never, newId: () => ["t_a", "t_b", "t_c"][opened++]!, parkIdleMs: 0 } as never);
    core.setRunner(runner);
    own.push(core.token, `127.0.0.1:${core.port}`, `localhost:${core.port}`);
    const ws = new WebSocket(`ws://127.0.0.1:${core.port}/ws`, { headers: { Authorization: `Bearer ${core.token}` } } as never);
    ws.onmessage = (m) => void frames.push(String(m.data));
    await new Promise((r) => (ws.onopen = r));
    const down = async () => (ws.close(), await runner.dispose(), await core.stop());
    stops.push(down);
    return { core, runner, say: (f: object) => ws.send(JSON.stringify(f)), down: async () => (stops.splice(stops.indexOf(down), 1), await down()) };
  };
  let h = await boot();
  /** The lists' rows as a client has them whenever nothing moves: what is sent on the way there depends on the clock of the computer. */
  const cards: string[] = [];
  /** Until nothing moves any more: the Log, what the sessions were told, what the client got. */
  const still = async () => {
    for (let was = "", same = 0, k = 0; same < 4 && k < 400; k++) {
      for (let i = 0; i < 8; i++) await tick();
      await Bun.sleep(4);
      const now = [h.core.log.head(), ...live.map((s) => s.read.length), frames.length, asked.length].join();
      same = now === was ? same + 1 : 0;
      was = now;
    }
    const list = frames.findLast((f) => f.startsWith('{"t":"on_hand"'));
    if (!list) return;
    const { onHand, ...f } = JSON.parse(list) as { onHand?: { tasks?: object[] } };
    cards.push(...(onHand?.tasks ?? []).map((c) => `card ${JSON.stringify(c)}`), JSON.stringify({ ...f, onHand: { ...onHand, tasks: onHand?.tasks?.length } }).replace(/"asOf":\d+/g, '"asOf":0')); // how far the Log was then: a look at the commits comes back before or after it
  };
  const go = async (min: number) => {
    for (; min > 0; min -= 10) clock.advance(Math.min(min, 10) * MIN), setSystemTime(new Date(clock.now())), await still();
  };
  const ask = async (f: object) => (h.say(f), await still());
  const line = (kind: string, taskId: string, body: object, origin = "task") => h.core.log.append({ stream: `task:${taskId}`, origin, kind, body: { taskId, ...body } } as never);
  const report = (state: string, summary: string, questions: object[] = []) => line("report", "t_a", { state, summary, questions, evidence: [] });
  const open = async (id: string, o: object) => {
    await h.runner.openTask({ persona: h.core.persona.id, place: { kind: "none" }, harness: "codex", ...o } as never);
    await (h.runner as unknown as { whenStarted(id: string): Promise<void> }).whenStarted(id);
    await still();
  };

  await ask({ t: "hello", client: "web", cursors: {} });
  await open("t_a", { title: "The site", brief: "Build the site. No photos.", origin: "you", own: "Build the site. No photos." });
  await open("t_b", { title: "Look at it", brief: "Check the pages." });
  // Another task helps with it, and it reports a few times: as long as nearly every task is.
  line("bring", "t_b", { bringId: "b1", by: { taskId: "t_a", title: "The site" }, ask: { from: { id: "local", name: "a" }, to: { id: "local", name: "a" }, items: [] }, state: "here", got: [], since: "2026-12-29T08:00:00.000Z" }, "system");
  await ask({ t: "task_send", taskId: "t_a", text: "Never use photos of people.", clientId: "c1" });
  await ask({ t: "task_send", taskId: "t_a", text: "Thanks, go on.", clientId: "c2" });
  for (let i = 0; i < 2; i++) {
    report("progress", `Step ${i} is made.`);
    live[0]!.end();
    await go(10);
    await h.runner.send("t_a", `Now step ${i + 1}.`, undefined, "partner", undefined, undefined, { cause: "result" });
    await still();
  }
  await ask({ t: "task_send", taskId: "t_a", text: "Put her old photos in.", clientId: "c3" });
  live[0]!.emit({ role: "system", text: "compaction completed", raw: { kind: "compaction_ended", outcome: "completed", trigger: "auto", contextTokens: 9000 } });
  await still();
  // A goal, a wait of its own, a question, the person's Stop.
  h.core.work.untils.start({ taskId: "t_a", condition: "every page is there" });
  live[0]!.end();
  report("progress", "Half of it is there.");
  await go(20);
  h.core.work.untils.stop("t_a", "user");
  h.core.work.waiters.arm({ reason: "look at the build", taskId: "t_a", wakes: "task", at: new Date(clock.now() + 10 * MIN).toISOString() } as never);
  await go(20);
  report("needs_decision", "Blue or red?", [{ text: "Blue?", reversible: true }]);
  await go(10);
  await ask({ t: "task_action", taskId: "t_a", action: "interrupt" });
  await go(60);
  // Ducter starts again, the person goes on, and it is done.
  await h.down();
  h = await boot();
  await ask({ t: "hello", client: "web", cursors: {} });
  await ask({ t: "task_send", taskId: "t_a", text: "Carry on, and keep it blue.", clientId: "c4" });
  live.at(-1)!.end();
  report("done", "All of it is there.");
  await go(30);
  for (const f of ["task_open", "task_history", "task_index"]) await ask({ t: f, taskId: "t_a" });
  const tools = async (role: "partner" | { taskId: string }) => {
    const r = await h.core.mcp.handle(new Request("http://127.0.0.1/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...h.core.mcp.configFor(role as never).headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) }));
    const all = JSON.parse(/\{.*\}/s.exec(await r.text())![0]).result.tools as { name: string }[];
    return all.map((x) => `${role === "partner" ? "partner" : "task"} ${x.name} ${Bun.hash(JSON.stringify(x)).toString(36)}`);
  };
  const [partner, task] = [await tools("partner"), await tools({ taskId: "t_a" })];
  const records = ["t_a", "t_b"].map((id) => JSON.stringify(h.core.record!(id)));
  await h.down();

  const db = new Database(join(t.dir, "ducter.db"), { readonly: true });
  const log = (db.query("select ts, stream, origin, kind, body from events order by seq").all() as Record<string, string>[]).map((r) => `${r.ts!.slice(11, 16)} ${r.stream} ${r.origin} ${r.kind} ${r.body}`);
  db.close();
  // What is this home's own, or this computer's, is no part of the life.
  const ids = new Map<string, string>();
  const plain = (s: string) => {
    for (const x of own) s = s.replaceAll(x, "<own>");
    s = s.replaceAll(t.dir, "<dir>").replaceAll("/private<dir>", "<dir>").replaceAll(homedir(), "<home>").replaceAll(hostname(), "<host>").replace(/"ms\\*":\d+/g, (x) => x.replace(/\d+/, "0")).replace(/"(fp|key)":"[\w-]{22,}"/g, '"$1":"<own>"').replaceAll(`"version":"${DUCTER_VERSION}"`, '"version":"<version>"');
    return s.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\b[a-z]{1,3}_[0-9a-z]{8,}|dtk\.[\w.-]+|[0-9a-f]{32,}/g, (x) => ids.get(x) ?? (ids.set(x, `<id ${ids.size}>`), ids.get(x)!));
  };
  // A client's frames, each once and whole. How lines are put together into one frame is the clock's doing, so those
  // go line by line; the lists' frames are taken where nothing moves (still).
  const parsed = frames.map((f) => JSON.parse(f) as Record<string, any>);
  const whole = parsed.flatMap((f) =>
    f.t === "on_hand" ? [] : !Array.isArray(f.events) ? [JSON.stringify(f)] : [...f.events.map((e: object) => `${f.t} ${JSON.stringify(e)}`), ...(f.t === "events" ? [] : [JSON.stringify({ ...f, events: f.events.length })])]);
  return {
    log: log.map(plain),
    // By line, each once: what a session is given is long, and mostly the same for all.
    sessions: [...new Set(live.flatMap((s) => plain(JSON.stringify(s.spec)).split(/\\n|(?<=[}\]"]),(?=")/)))],
    told: live.flatMap((s, i) => s.read.map((x) => `${i + 1} ${plain(x)}`)),
    records: records.map(plain),
    tools: [...partner, ...task].sort(),
    frames: [...new Set([...cards, ...whole].map(plain))].sort(), // which of two kinds comes first is the clock's doing too
    frameKinds: [...new Set(parsed.map((f) => String(f.t)))].sort(),
    asked: [...asked],
  };
}

test("a home with only small tasks: a whole life is line for line what it was before there was a list", async () => {
  const env = { ...process.env };
  stops.push(() => (Object.keys(process.env).forEach((k) => k in env || delete process.env[k]), Object.assign(process.env, env)));
  for (const k of Object.keys(env)) if (k.startsWith("DUCTER_") && !STAYS.has(k)) delete process.env[k];
  process.env.TZ = "UTC";
  const now = await life();
  if (process.env.UPDATE_SMALL_HOME || !existsSync(FILE)) writeFileSync(process.env.SMALL_HOME_OUT ?? FILE, `${JSON.stringify(now, null, 1)}\n`);
  const base = JSON.parse(readFileSync(process.env.SMALL_HOME_OUT ?? FILE, "utf8")) as typeof now;
  // The number of questions first: it says most in the fewest lines.
  for (const k of ["asked", "tools", "told", "records", "log", "sessions", "frameKinds", "frames"]) expect({ [k]: now[k] }).toEqual({ [k]: base[k] });
}, 60_000); // a day of a real home, restarted once: what meets everybody shows only when all of it runs
