// The real core and the real runner with a fake agent, for what a Stop of the person's holds (stop-and-wait.test.ts, one-stop.test.ts).
import { afterEach, expect } from "bun:test";
import type { Exec } from "@ducter/protocol/src/checks-run.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import { tempDir, tick } from "./helpers.ts";

import { createRunner } from "../../runner/src/index.ts";
import type { HarnessEvent, HarnessPort, HarnessSession, SessionSpec } from "@ducter/protocol/src/internal.ts";
export class Agent implements HarnessPort {
  read: string[] = [];
  live: Sess[] = [];
  steer = true;
  opening = 0;
  /** Why no session opens now. */
  fails?: string;
  async start(spec: SessionSpec) {
    if (this.opening) await Bun.sleep(this.opening);
    if (this.fails) throw new Error(this.fails);
    const s = new Sess(this, spec.resumeSessionId ?? "native-1");
    this.live.push(s);
    return s;
  }
  available = async () => [];
  get last() {
    return this.live.at(-1)!;
  }
}
export class Sess implements HarnessSession {
  turn = false;
  gone = false;
  private buf: HarnessEvent[] = [];
  private wake?: () => void;
  constructor(private a: Agent, readonly id: string) {}
  get canSteer() {
    return this.a.steer;
  }
  busy = () => this.turn;
  async send(text: string, mode: "turn" | "steer" = "turn", _i?: unknown, _f?: unknown, inputId?: string) {
    if (mode === "turn") this.turn = true;
    this.a.read.push(text);
    this.emit({ role: "system", raw: { kind: "user_echo", input: text, ...(inputId ? { inputId } : {}) } });
  }
  end(outcome = "completed") {
    if (!this.turn) return;
    this.turn = false;
    this.emit({ role: "system", text: `turn ${outcome}`, turnEnd: true, raw: { kind: "turn_ended", outcome } });
  }
  async interrupt() {
    this.end("aborted");
  }
  async close() {
    this.gone = true;
    this.wake?.();
  }
  emit(e: HarnessEvent) {
    this.buf.push(e);
    this.wake?.();
  }
  async *events() {
    for (;;) {
      while (this.buf.length) yield this.buf.shift()!;
      if (this.gone) return;
      await new Promise<void>((r) => (this.wake = r));
    }
  }
}

export type World = { out: boolean; code?: number; agent: Agent; /** The next tasks' ids. */ ids?: string[] };
export const stops: (() => unknown)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});
export const MIN = 60_000;
export const ID = "t_site";
export const flush = async (n = 40) => {
  for (let i = 0; i < n; i++) await tick();
};
export const OUT = { argv: ["test", "-f", "/tmp/build.zip"], succeedWhen: { exitCode: 0 }, failWhen: { exitCode: 3 } };

export function boot(dir: string, at: number, world: World) {
  const clock = new FakeClock(at);
  const exec: Exec = async () => ({ exitCode: world.out ? 0 : (world.code ?? 1), stdout: "" });
  const core = startCore({ dataDir: dir, port: 0, batchMs: 5, push: false, browser: false, clock, work: { exec }, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" } });
  core.setPartner({ onTrigger: () => {} });
  const say = (kind: string, body: object, origin = "task", stream = `task:${ID}`) => core.log.append({ stream, origin, kind, body } as never);
  const agent = world.agent;
  const runner = createRunner(core as never, { harness: agent as never, newId: () => world.ids?.shift() ?? ID, parkIdleMs: 0 });
  core.setRunner(runner);
  let over = false;
  const stop = async () => void (!over && ((over = true), (await runner.dispose(), await core.stop())));
  stops.push(stop);
  /** The partner is in a turn this word of the person's opened (none: one of its own). */
  const turn = (word?: number) => (core as unknown as { turnWords: Map<string, () => number | undefined> }).turnWords.set(core.persona.id, () => word);
  return {
    runner, core, clock, say, stop, turn,
    word: (text = "...") => say("user_msg", { text }, "user", "channel").seq,
    wait: () => core.mcp.call({ role: "partner" } as never, "wait_for", { reason: "the build is out", taskId: ID, check: OUT }) as Promise<{ ok: boolean; met?: boolean }>,
    minutes: async (n: number) => {
      for (let i = 0; i < n; i++) clock.advance(MIN), await flush(15);
    },
    card: () => core.tasks.get(ID)!,
  };
}
export type Home = ReturnType<typeof boot>;
export async function start() {
  const t = tempDir();
  stops.push(t.cleanup);
  const world: World = { out: false, agent: new Agent() };
  const h = boot(t.dir, Date.parse("2026-12-28T20:00:00Z"), world);
  await h.runner.openTask({ persona: h.core.persona.id, title: "The site", brief: "Build the site.", place: { kind: "none" }, harness: "codex" } as never);
  await h.runner.whenStarted(ID); await Bun.sleep(20);
  await flush();
  const again = async (from: Home) => (await from.stop(), boot(t.dir, from.clock.now(), world));
  return { h, world, again, dir: t.dir };
}

export const real = () => Bun.sleep(40);
export const own = (h: Home, spec: object = { reason: "CI is green", check: OUT }) => h.core.mcp.call({ role: "task", taskId: ID } as never, "wait_for", spec) as Promise<{ ok: boolean }>;
export const waits = (h: Home) => h.core.work.waiters.views().filter((w) => w.taskId === ID).map((w) => w.reason);
export const truth = (h: Home) => h.core.tasks.onHand().tasks.find((c) => c.taskId === ID)?.truth;
export const ongoing = (h: Home) => (h.core as unknown as { ongoing: import("../src/ongoing.ts").Ongoing }).ongoing;
/** It set its wait, said so, and its turn ended. */
export async function rests(h: Home, a: Agent, spec?: object) {
  expect(await own(h, spec)).toMatchObject({ ok: true });
  a.last.end(); await real();
  expect(h.card().attention).toBe("blocked");
  expect(truth(h)).toMatchObject({ state: "waiting" });
}
export const held = (h: Home) => truth(h)?.held;

/** One of the person's screens, connected. */
export async function screen(h: Home) {
  const ws = new WebSocket((h.core as unknown as { url: string }).url);
  const got: Record<string, any>[] = [];
  ws.onmessage = (m) => void got.push(JSON.parse(String(m.data)));
  await new Promise((r) => (ws.onopen = r));
  ws.send(JSON.stringify({ t: "hello", client: "web", protocol: 1, sinceSeq: 0 })); await real();
  stops.push(() => ws.close());
  return { got, go: async (x: object) => (ws.send(JSON.stringify(x)), await real(), await real()) };
}
export const news = (h: Home, text = "CI failed on PR 1") => h.runner.send(ID, text, undefined, "partner", undefined, undefined, { cause: "news", keep: true });
