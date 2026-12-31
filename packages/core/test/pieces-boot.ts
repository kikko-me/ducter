// A real core with work that has a list: fake readings and sessions, its own clock; names are made up.
import { afterEach } from "bun:test";
import type { Bodies, TaskCard } from "@ducter/protocol";
import type { Exec } from "@ducter/protocol/src/checks-run.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import type { NextFacts, NextRead } from "../src/next-ask.ts";
import type { PieceRead, PiecesFacts, PiecesRead } from "../src/pieces-ask.ts";
import { READ_EVERY_MS } from "../src/pieces.ts";
import { tempDir, tick } from "./helpers.ts";

export const stops: (() => unknown)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});
export const flush = async () => {
  for (let i = 0; i < 6; i++) await tick();
};
export const MIN = 60_000;
export const NAMES = ["Sidebar", "Search", "Settings", "Pictures", "Shortcuts", "Tabs"];
export const all = (state: PieceRead["state"] = "open"): PieceRead[] => NAMES.map((name) => ({ name, done: `${name} works as before`, state, see: [1] }));

export type Read = (f: PiecesFacts) => PieceRead[] | PiecesRead;
export type Next = (f: NextFacts) => NextRead;
/** The reading at a stop: one step of its own, or one that waits for somebody. */
export const own = (what: string): NextRead => ({ steps: [{ who: "own", what }] });
export const outside = (what: string): NextRead => ({ steps: [{ who: "outside", what }] });
/** Any pull request is open, green and out for review. */
const github: Exec = async (argv) => {
  const path = argv[2] ?? "";
  const out = (v: unknown) => ({ exitCode: 0, stdout: JSON.stringify(v) });
  if (/pulls\/\d+$/.test(path)) return out({ head: "6e40aaca4c0000000000000000000000000000aa", ref: "fix", base: "main", state: "open", merged: false, merge: "clean", draft: false });
  return out(/\/status$/.test(path) ? { state: "success", n: 0, failed: [], pending: [] } : []);
};
export async function boot(o: { exec?: Exec; read?: Read; on?: boolean; dir?: string; clock?: FakeClock; next?: Next; send?: (taskId: string, text: string) => void } = {}) {
  const t = o.dir ? { dir: o.dir, cleanup: () => {} } : tempDir();
  const clock = o.clock ?? new FakeClock(Date.parse("2026-12-29T08:00:00Z"));
  const facts: PiecesFacts[] = [];
  const nexts: NextFacts[] = [];
  const h = { read: o.read ?? (() => []), refuse: false, next: o.next ?? (() => own("the next one")) };
  const core = startCore({
    dataDir: t.dir, port: 0, batchMs: 5, clock, work: { exec: o.exec ?? github, ownedEveryMs: 24 * HOUR },
    nextAsk: async (f: NextFacts) => (nexts.push(f), h.next(f)),
    pieces: { on: o.on ?? true, ask: async (f: PiecesFacts) => (facts.push(f), ((r) => (Array.isArray(r) ? { things: r } : r))(h.read(f))) },
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" },
  } as never);
  core.setPartner({ onTrigger: () => {} });
  const sent: { taskId: string; text: string; at: number }[] = [];
  core.setRunner({
    async send(taskId: string, text: string, _mode?: string, from?: string, _a?: unknown, _b?: unknown, more?: { cause?: string }) {
      if (h.refuse) throw new Error("no session");
      sent.push({ taskId, text, at: clock.now() });
      say("task_event", taskId, { role: "user", from: from ?? "partner", text, raw: { delivered: "turn", ...(more?.cause ? { cause: more.cause } : {}) } }, "system"); // as the runner notes it
      heard(taskId);
      o.send?.(taskId, text);
      return { delivered: "prompted" as const };
    },
    async openTask() { return {} as TaskCard; }, async interrupt() {}, async drop() {},
  } as never);
  stops.push(t.cleanup, () => core.stop());
  const say = (kind: string, taskId: string, body: object, origin = "task") => core.log.append({ stream: `task:${taskId}`, origin, kind, body: { taskId, ...body } } as never);
  /** Its session has read what was last said to it: the runner's own line of that. */
  const heard = (taskId: string) => say("task_event", taskId, { role: "system", from: "runner", raw: { settled: [core.log.head()] } }, "system");
  return Object.assign(h, {
    heard,
    core, clock, facts, nexts, sent, say, dir: t.dir,
    pieces: core.pieces!, check: core.pieceCheck!,
    open: (id: string, title = `work ${id}`) => {
      say("task_open", id, { title, brief: "Rewrite the notes app", place: { kind: "none", device: "local" }, harness: "codex" }, "partner");
      core.tasks.setState(id, "working", "hot");
    },
    report: (id: string, summary: string, state: Bodies["report"]["state"] = "progress") => say("report", id, { state, summary, questions: [], evidence: [] }),
    rest: (id: string) => core.tasks.setState(id, "blocked", "warm"),
    run: (id: string) => core.tasks.setState(id, "working", "hot"),
    pass: (from: string, to: string) => say("bring", to, { bringId: `b_${from}_${to}`, by: { taskId: from, title: from }, ask: { from: { id: "local", name: "a" }, to: { id: "local", name: "a" }, items: [] }, state: "here", got: [], since: new Date(clock.now()).toISOString() }),
    go: async (ms: number, step = ms >= READ_EVERY_MS ? 2 * MIN : MIN) => {
      for (let left = ms; left > 0; left -= step) {
        clock.advance(Math.min(step, left));
        await flush();
      }
    },
    cards: () => core.log.read({ kinds: ["decision"], limit: 100 }).map((e) => e.body as Bodies["decision"]).filter((d) => d.taskId),
    piece: (id: string, name: string) => core.pieces!.of(id).pieces.find((p) => p.name === name)!,
  });
}
export type H = Awaited<ReturnType<typeof boot>>;
/** Work with a list and nothing under way. */
export async function listed(h: H, id = "t1") {
  h.open(id);
  h.pieces.give(id, NAMES.map((name) => ({ name, done: `${name} works as before` })));
}

export const HOUR = 60 * MIN;
export const line = (f: PiecesFacts, text: string) => f.lines.findIndex((l) => l.text.includes(text)) + 1;
export const person = (h: H, text: string, id = "t1") => h.say("task_event", id, { role: "user", from: "user", text }, "user") && h.heard(id);
export const partner = (h: H, text: string) => h.say("task_event", "t1", { role: "user", from: "partner", conversation: true, text }, "partner") && h.heard("t1");
export const att = (h: H) => h.core.tasks.get("t1")!.attention;
export const tickAll = (h: H) => h.pieces.of("t1").pieces.forEach((p) => h.pieces.say("t1", p.id, true));
