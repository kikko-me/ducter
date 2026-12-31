// D1279, condition 2: what Tasks shows is kept with what it was read from. A home like one in use lives a long random
// life here, and after every step each Auto's sheet is compared with the same sheet made anew (kept.ts, `strict`): one
// that is not the same, or that reads what can't say when it changes, throws and names it.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies, LogEvent } from "@ducter/protocol";
import type { Runner } from "@ducter/protocol/src/internal.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import { strict } from "../src/kept.ts";
import { makeBigLog, rng } from "./fixtures/big-log.ts";
import { tempDir } from "./helpers.ts";

const was = { ...strict };
let stops: (() => unknown)[] = [];
afterEach(async () => {
  Object.assign(strict, was);
  for (const s of stops.reverse()) await s();
  stops = [];
});

const MIN = 60_000;
const NOW = Date.parse("2026-12-09T10:00:00Z");
const SEEDS = process.env.DUCTER_LIFE_SEEDS?.split(",").map(Number) ?? [1, 2, 3];
const STEPS = Number(process.env.DUCTER_LIFE_STEPS ?? 100);

for (const seed of SEEDS)
  test(`a random life (${seed}): after every step each sheet is as it is when made anew`, async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    makeBigLog({ path: join(t.dir, "ducter.db"), scale: 0.03, live: 0.02, seed, now: NOW - MIN });
    const r = rng(seed * 7919);
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
    const clock = new FakeClock(NOW);
    const boot = () => {
      const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, clock, keeps: { endAsk: async () => ({}) }, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "server" } });
      core.setPartner({ onTrigger: () => {} });
      core.setRunner({ harness: { start: async () => ({}) as never, available: async () => [] }, openTask: async () => Promise.reject(new Error("not here")), send: async () => ({ delivered: "prompted" as const }), interrupt: async () => {}, drop: async () => {} } as unknown as Runner);
      return core;
    };
    let core = boot();
    stops.push(() => core.stop());
    strict.every = true;
    // Every kind of event this home has, each a few times: what comes next is one of them again, of another task, or of now.
    const some = new Map<string, LogEvent[]>();
    for (const e of core.log.read({ limit: Number.MAX_SAFE_INTEGER })) (some.get(e.kind) ?? (some.set(e.kind, []), some.get(e.kind)!)).push(e);
    const kinds = [...some.keys(), "decision", "decision_resolved", "report"]; // these oftener
    const shown = () => core.tasks.onHand();
    const sheets = shown().keeps ?? [];
    expect(sheets.length).toBeGreaterThan(5);
    let n = 0;
    const asked: string[] = [];
    const write = () => {
      const e = structuredClone(pick(some.get(pick(kinds))!.slice(-60)));
      const b = e.body as Record<string, unknown>;
      const cards = shown().tasks;
      let stream = e.stream;
      if (typeof b.taskId === "string" && cards.length && r() < 0.7) {
        b.taskId = pick(cards).taskId;
        if (stream.startsWith("task:")) stream = `task:${b.taskId as string}`;
      }
      if ((e.kind === "decision" || e.kind === "waiter") && r() < 0.5) b[e.kind === "decision" ? "decisionId" : "waiterId"] = `new${n}`;
      if (e.kind === "decision_resolved" || e.kind === "decision_later") b.decisionId = r() < 0.5 && asked.length ? pick(asked) : `new${Math.max(0, n - Math.floor(r() * 20))}`;
      if (e.kind === "decision") {
        if (r() < 0.4) delete b.taskId; // the partner's own
        asked.push(b.decisionId as string);
      }
      for (const k of ["at", "until", "defaultAt", "since"]) if (typeof b[k] === "string") b[k] = new Date(clock.now() + (r() * 90 - 20) * MIN).toISOString();
      core.log.append({ stream, origin: e.origin, kind: e.kind, body: b as never });
      return `${e.kind} in ${stream}`;
    };
    const steps: Record<string, () => unknown> = {
      "a pause": () => core.keeps.act(pick(sheets).id, { action: "pause", ...(r() < 0.5 ? { until: new Date(clock.now() + 40 * MIN).toISOString() } : {}) } as never, "tap"),
      "a resume": () => core.keeps.act(pick(sheets).id, { action: "resume" }, "tap"),
      "a look now": () => core.keeps.act(pick(sheets).id, { action: "look_now" }, "tap"),
      "another language": () => core.settings.set({ language: pick(["zh", "en", "auto"]) } as never),
      "a pin": () => core.marks.set("default", pick(shown().tasks).taskId, pick([{ starred: true }, { starred: false }, { name: `named ${n}` }])),
      "time": () => clock.advance(pick([1, 7, 45, 60 * 5, 60 * 26]) * MIN),
            "a restart": async () => (await core.stop(), (core = boot())),
    };
    let last = "the start";
    for (; n < STEPS; n++) {
      last = r() < 0.75 ? write() : pick(Object.keys(steps));
      try {
        await steps[last]?.();
        shown();
        core.partners.list();
        for (const s of core.keeps.all().slice(0, 12)) if (r() < 0.1) core.keeps.page(s.keepId);
      } catch (err) {
        throw new Error(`step ${n}, ${last}: ${(err as Error).message}`, { cause: err });
      }
    }
  }, 120_000);

test("D1279: one more line anywhere reads next to nothing again, however long the home's past is", () => {
  const read = (past: number) => {
    const t = tempDir();
    stops.push(t.cleanup);
    makeBigLog({ path: join(t.dir, "ducter.db"), scale: 0.03, past, live: 0.03 * past, seed: 5, now: NOW - MIN });
    const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, clock: new FakeClock(NOW), keeps: { endAsk: async () => ({}) }, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "server" } });
    stops.push(() => core.stop());
    strict.check = 0; // what a home reads, not the comparing
    const real = core.log.read.bind(core.log);
    const seen: { stream: string; rows: number }[] = [];
    core.log.read = (q) => ((got) => (seen.push({ stream: q?.stream ?? "", rows: got.length }), got))(real(q));
    const after = (change: () => unknown) => (core.tasks.onHand(), change(), (seen.length = 0), core.tasks.onHand(), { rows: seen.reduce((n, x) => n + x.rows, 0), streams: new Set(seen.map((x) => x.stream).filter((s) => s.startsWith("task:"))) });
    core.tasks.onHand();
    const first = seen.reduce((n, x) => n + x.rows, 0);
    return {
      first,
      nothing: after(() => {}),
      other: after(() => core.log.append({ stream: "looks", origin: "system", kind: "look_used", body: { harness: "codex", model: "x", turn: { input: 1, output: 1, cached: 0 }, what: "x" } as never })),
      step: after(() => core.log.append({ stream: "task:tlive0", origin: "task:tlive0", kind: "task_event", body: { taskId: "tlive0", role: "assistant", text: "a step" } as never })),
      report: after(() => core.log.append({ stream: "task:tlive0", origin: "task:tlive0", kind: "report", body: { taskId: "tlive0", state: "progress", summary: "went on", questions: [], evidence: [] } as never })),
    };
  };
  const short = read(1);
  const long = read(3);
  expect(short.first).toBeGreaterThan(300); // there is a past to read
  for (const h of [short, long]) {
    expect(h.nothing.rows).toBeLessThanOrEqual(20);
    expect(h.other.rows).toBeLessThanOrEqual(20); // the person's last words, for their language
    expect(h.other.streams).toEqual(new Set());
    expect(h.step.rows).toBeLessThanOrEqual(40);
    expect([...h.report.streams].filter((s) => s !== "task:tlive0")).toEqual([]);
  }
  expect(long.other.rows).toBe(short.other.rows);
}, 120_000);
