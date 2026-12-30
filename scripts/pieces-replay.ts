// The list of a big piece of work and its check (pieces.ts, piece-check.ts), run over a Log that is there already: one
// work and one stretch of its past at a time, in the Log's order and by the clock the Log had. What it writes goes
// to a file of its own; nothing is sent, opened or changed, and no Ducter runs. How to judge it: design/one-work.md §21.
//
//   bun scripts/pieces-replay.ts <a COPY of ducter.db> <out folder> <taskId> <from ISO> <to ISO> [--most 20] [--dry] [--claude <path>]
//
// Never the live file: the copy gets the indexes of this version. A reading sees only what was in the Log at that
// moment. Each answer is kept under <out>/answers by what was asked, so a second run asks nothing twice, and --most
// is the most readings that may be asked in this run. --dry: nothing is asked, only how often it would have been.
//
// What a Log can't say is taken as harmless, and so shows up as a start that may have been wrong: a computer that was
// away, a task the person had open in a terminal, a pause after many stops.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import type { Bodies, KeepBody, LogEvent } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { createStands } from "@ducter/protocol/src/stands.ts";
import type { Clock } from "../packages/core/src/clock.ts";
import { dutyOf } from "../packages/core/src/keeps.ts";
import { openLog } from "../packages/core/src/log.ts";
import { createPieceCheck, type PieceCheckDeps } from "../packages/core/src/piece-check.ts";
import { createPieces } from "../packages/core/src/pieces.ts";
import { parsePieces, piecesPrompt, type PiecesFacts } from "../packages/core/src/pieces-ask.ts";
import { saidSoFar } from "../packages/core/src/said-so-far.ts";
import { kindOf } from "../packages/core/src/waiters.ts";
import { joined, stopsOf, sum, type Row, type Stop } from "./pieces-stops.ts";

const args = process.argv.slice(2);
if (args[0] === "--sum") {
  // Every run in that folder, taken together.
  const all = readdirSync(args[1]!).filter((f) => f.endsWith(".stops.json")).map((f) => JSON.parse(readFileSync(join(args[1]!, f), "utf8")) as Stop[]);
  for (const l of all) if (l.length) console.log(l[0]!.taskId, JSON.stringify(sum(l)));
  console.log("all", JSON.stringify(sum(all.flat()), null, 1));
  process.exit(0);
}
const opt = (name: string) => ((i) => (i < 0 ? undefined : args.splice(i, 2)[1]))(args.indexOf(name));
const flag = (name: string) => ((i) => i >= 0 && !!args.splice(i, 1))(args.indexOf(name));
const [most, claude, dry] = [Number(opt("--most") ?? 20), opt("--claude") ?? "claude", flag("--dry")];
const [file, out, taskId, from, to] = args as [string, string, string, string, string];
if (!to) throw new Error("usage: bun scripts/pieces-replay.ts <a copy of ducter.db> <out folder> <taskId> <from> <to> [--most 20] [--dry]");
const ALL = Number.MAX_SAFE_INTEGER;
mkdirSync(join(out, "answers"), { recursive: true, mode: 0o700 });

/** Time stands still but for the Log: each timer runs at its own moment, and what it began ends before the next. */
class PastClock implements Clock {
  t = 0;
  private timers = new Map<number, { at: number; fn: () => void }>();
  private n = 0;
  now = () => this.t;
  setTimeout = (fn: () => void, ms: number) => (this.timers.set(++this.n, { at: this.t + Math.max(0, ms), fn }), this.n);
  clearTimeout = (h: unknown) => void this.timers.delete(h as number);
  async to(until: number) {
    for (;;) {
      let next: [number, { at: number; fn: () => void }] | undefined;
      for (const x of this.timers) if (x[1].at <= until && (!next || x[1].at < next[1].at)) next = x;
      if (!next) break;
      this.timers.delete(next[0]);
      this.t = Math.max(this.t, next[1].at);
      next[1].fn();
      await settled();
    }
    this.t = Math.max(this.t, until);
  }
}
let asking = 0;
async function settled() {
  for (let quiet = 0; quiet < 3; quiet = asking ? 0 : quiet + 1) await new Promise<void>((r) => (asking ? setTimeout(r, 20) : setImmediate(r)));
}

const clock = new PastClock();
clock.t = Date.parse(from);
const home = openLog({ path: file, persona: "default" });
const db = new Database(file, { readonly: true });
const own = join(out, `${taskId}.${from.slice(5, 13)}${dry ? ".dry" : ""}`);
for (const x of ["", "-wal", "-shm"]) rmSync(`${own}.db${x}`, { force: true }); // a run begins at its beginning
const mine = openLog({ path: `${own}.db`, persona: "default", clock: clock as unknown as Clock });

let head = (db.query("select coalesce(max(seq), 0) n from events where ts < ?").get(from) as { n: number }).n;
const last = (db.query("select coalesce(max(seq), 0) n from events where ts < ?").get(to) as { n: number }).n;
const read: LogStore["read"] = (q = {}) => home.read({ ...q, beforeSeq: Math.min(q.beforeSeq ?? ALL, head + 1) });

// What Ducter knew then, folded from the Log alone.
type Card = { taskId: string; title: string; attention: string; residency: string; place: { kind: string; device?: string }; persona?: string };
const cards = new Map<string, Card>();
const waiters = new Map<string, Bodies["waiter"] & { armedAt?: string }>();
const pending = new Map<string, Bodies["decision"]>();
const resolved = new Map<string, Bodies["decision_resolved"]>();
const keeps = new Map<string, KeepBody>();
const rounds = new Set<string>();
const goals = new Map<string, string>();
const stands = createStands();
const fold = (e: LogEvent) => {
  const b = e.body as never as Record<string, any>;
  if (e.kind === "task_open") cards.set(b.taskId, { attention: "queued", residency: "parked", ...cards.get(b.taskId), taskId: b.taskId, title: b.title ?? "", place: b.place ?? { kind: "none" } });
  else if (e.kind === "task_state") Object.assign(cards.get(b.taskId) ?? {}, { attention: b.attention, residency: b.residency });
  else if (e.kind === "waiter") waiters.set(b.waiterId, { ...(e.body as Bodies["waiter"]), armedAt: b.armedAt ?? e.ts });
  else if (e.kind === "decision") pending.set(b.decisionId, e.body as Bodies["decision"]);
  else if (e.kind === "decision_resolved") pending.delete(b.decisionId), resolved.set(b.decisionId, e.body as Bodies["decision_resolved"]);
  else if (e.kind === "keep") keeps.set(b.keepId, e.body as KeepBody);
  else if (e.kind === "routine_run" && b.taskId) rounds.add(b.taskId);
  else if (e.kind === "until") b.state === "on" ? goals.set(b.taskId, b.condition) : goals.delete(b.taskId);
  stands.fold(e);
};
const STATE = ["task_open", "task_state", "waiter", "decision", "decision_resolved", "keep", "routine_run", "until"] as const;
for (const e of read({ fromSeq: 0, limit: ALL, kinds: [...STATE] })) fold(e);
for (const e of read({ stream: `task:${taskId}`, fromSeq: 0, limit: ALL, kinds: ["task_event", "report"] })) stands.fold(e);

const OWN = new Set(["pieces", "piece_check", "piece_shadow"]);
const hear = new Set<(e: LogEvent) => void>();
const view = {
  append: (e: never) => mine.append(e),
  read(q: Parameters<LogStore["read"]>[0] = {}) {
    const own = q.kinds?.filter((k) => OWN.has(k)) ?? [];
    const theirs = q.kinds?.filter((k) => !OWN.has(k));
    const a = theirs && !theirs.length ? [] : read({ ...q, ...(theirs ? { kinds: theirs } : {}) });
    const b = own.length ? mine.read({ ...q, kinds: own }) : [];
    return b.length ? [...a, ...b].sort((x, y) => x.ts.localeCompare(y.ts)) : a;
  },
  subscribe: (fn: (e: LogEvent) => void) => ((off) => (hear.add(fn), () => (hear.delete(fn), off())))(mine.subscribe(fn)),
  head: () => head,
} as unknown as LogStore;

const tasks = {
  get: (id: string) => cards.get(id),
  list: () => [...cards.values()],
  pendingDecisions: (id: string) => [...pending.values()].filter((d) => d.taskId === id).map((d) => d.decisionId),
  asideOnly: () => false,
  setState: () => {},
};
/** Only this one work, and none that has no end to count to (core.ts listFacts). */
const endless = (id: string) => id !== taskId || rounds.has(id) || ((k) => !!k && (k.life === "on" || k.life === "paused") && dutyOf(k) === "standing")([...keeps.values()].findLast((k) => k.from.kind === "loop" && k.from.taskId === id));
const said = (id: string) =>
  saidSoFar({ read }, id, [...keeps.values()].filter((k) => k.from.kind === "loop" && k.from.taskId === id && !k.unmade)).flatMap(({ seq, at, text, own, note, changed }) => (note ? [] : [{ seq, at, text, own, ...(changed ? { changed: changed.map((c) => c.text) } : {}) }])).reverse();

/** From here on it knew no more: what it would have done after that says nothing. */
let blindFrom: string | undefined;
const used = { asked: 0, kept: 0, failed: 0, usd: 0, in: 0, out: 0, scheduled: 0 };
const SYSTEM = "You answer with one JSON object and nothing else. You never use tools.";
async function answer(prompt: string): Promise<string> {
  const f = join(out, "answers", `${Bun.hash(prompt).toString(36)}.json`);
  if (existsSync(f)) return used.kept++, (JSON.parse(readFileSync(f, "utf8")) as { text: string }).text;
  if (used.asked >= most) {
    blindFrom ??= new Date(clock.t).toISOString();
    throw new Error("the readings of this run are used up");
  }
  used.asked++;
  const p = Bun.spawn([claude, "-p", "--model", "haiku", "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config", "--tools", "", "--system-prompt", SYSTEM, "--output-format", "json"], { stdin: new Blob([prompt]), stdout: "pipe", stderr: "ignore", cwd: join(out, "answers") });
  const r = JSON.parse(await new Response(p.stdout).text()) as { result?: string; is_error?: boolean; total_cost_usd?: number; usage?: Record<string, number> };
  if (r.is_error || !r.result) throw new Error("the model gave no answer");
  used.usd += r.total_cost_usd ?? 0;
  used.in += (r.usage?.input_tokens ?? 0) + (r.usage?.cache_creation_input_tokens ?? 0) + (r.usage?.cache_read_input_tokens ?? 0);
  used.out += r.usage?.output_tokens ?? 0;
  writeFileSync(f, JSON.stringify({ text: r.result, at: new Date(clock.t).toISOString(), task: taskId }), { mode: 0o600 });
  return r.result;
}
const pieces = createPieces({ log: view, tasks: tasks as never, clock: clock as unknown as Clock, said, stopped: (id) => stands.place(id), endless });
const check = createPieceCheck({
  log: view, tasks: tasks as never, pieces, clock: clock as unknown as Clock, acts: false,
  would: (b) => void mine.append({ stream: `shadow:${b.taskId}`, origin: "system", kind: "piece_shadow", body: b }),
  blind: () => !!blindFrom && !dry,
  decisions: { isPending: (id: string) => pending.has(id), resolution: (id: string) => resolved.get(id), close: () => false } as never as PieceCheckDeps["decisions"],
  waits: (id) => [...waiters.values()].filter((w) => w.taskId === id && w.state === "armed").map((w) => ({ id: w.waiterId, kind: kindOf(w), ...(w.limit ? { limit: true } : {}), ...(w.at ? { at: w.at } : {}), ...(w.until ? { until: w.until } : {}), ...(w.armedAt ? { since: w.armedAt } : {}) })),
  online: () => true, held: () => false, stopped: (id) => !!stands.of(id), goal: (id) => goals.get(id), lang: () => "en",
  runner: () => undefined, finish: () => {}, renew: async () => false, start: async () => undefined,
});
pieces.setAsk(async (f: PiecesFacts) => {
  used.scheduled++;
  mine.append({ stream: "shadow:", origin: "system", kind: "piece_shadow", body: { taskId: "", act: "read", moved: "" } });
  if (dry) return { things: [] };
  asking++;
  try {
    return parsePieces(await answer(piecesPrompt(f)), f);
  } catch (err) {
    used.failed++;
    throw err;
  } finally {
    asking--;
  }
});

const near = () => new Set([taskId, ...pieces.helpers(taskId)]);
const kinds = new Set<string>(STATE);
const rows = db.query("select seq, ts, persona, stream, origin, kind, body from events where seq > ? and seq <= ? order by seq");
for (const r of rows.iterate(head, last) as IterableIterator<Record<string, string> & { seq: number }>) {
  const mineToo = r.stream!.startsWith("task:") && (near().has(r.stream!.slice(5)) || r.kind === "handoff" || r.kind === "bring");
  if (!mineToo && !kinds.has(r.kind!)) continue;
  await clock.to(Date.parse(r.ts!));
  const e = { ...r, body: JSON.parse(r.body!) } as unknown as LogEvent;
  head = r.seq;
  fold(e);
  for (const fn of [...hear]) fn(e);
}
await clock.to(Date.parse(to));
await settled();
const list = pieces.of(taskId);
const shadow = mine.read({ limit: ALL }) as unknown as Row[];
const since = shadow.find((r) => r.kind === "pieces" && r.body.list === "shown")?.ts;
const upTo = blindFrom ?? to;
const life = db.query("select seq, ts, stream, origin, kind, body from events where seq <= ? and (stream = ? or (kind in ('waiter', 'decision', 'decision_resolved') and (body like ? or kind = 'decision_resolved'))) order by seq").all(last, `task:${taskId}`, `%${taskId}%`).map((r) => ({ ...(r as Row), body: JSON.parse((r as { body: string }).body) }));
const stops = since ? stopsOf(joined(life, shadow), taskId).filter((s) => s.from >= since && s.from < upTo) : [];
writeFileSync(`${own}.stops.json`, JSON.stringify(stops), { mode: 0o600 });
console.log(JSON.stringify({ taskId, from, to, ...used, usd: Math.round(used.usd * 1000) / 1000, list: list.list ?? null, things: list.pieces.length, since: since ?? null, blindFrom: blindFrom ?? null, stops: stops.length, endless: endless(taskId) }));
check.stop();
pieces.stop();
process.exit(0);
