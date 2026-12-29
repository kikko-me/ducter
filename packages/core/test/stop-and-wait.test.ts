// D-PENDING-DOOR, with the real core and the real runner together: a wait and the person's Stop (word-after-stop.test.ts
// has the rest, with a runner that only asks the door).
import { afterEach, expect, test } from "bun:test";
import type { Exec } from "@ducter/protocol/src/checks-run.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import { tempDir, tick } from "./helpers.ts";

import { createRunner } from "../../runner/src/index.ts";
import type { HarnessEvent, HarnessPort, HarnessSession, SessionSpec } from "@ducter/protocol/src/internal.ts";
class Agent implements HarnessPort {
  read: string[] = [];
  live: Sess[] = [];
  steer = true;
  opening = 0;
  async start(spec: SessionSpec) {
    if (this.opening) await Bun.sleep(this.opening);
    const s = new Sess(this, spec.resumeSessionId ?? "native-1");
    this.live.push(s);
    return s;
  }
  available = async () => [];
  get last() {
    return this.live.at(-1)!;
  }
}
class Sess implements HarnessSession {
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

const stops: (() => unknown)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});
const MIN = 60_000;
const ID = "t_site";
const flush = async (n = 40) => {
  for (let i = 0; i < n; i++) await tick();
};
const OUT = { argv: ["test", "-f", "/tmp/build.zip"], succeedWhen: { exitCode: 0 }, failWhen: { exitCode: 3 } };

function boot(dir: string, at: number, world: { out: boolean; code?: number; agent: Agent }) {
  const clock = new FakeClock(at);
  const exec: Exec = async () => ({ exitCode: world.out ? 0 : (world.code ?? 1), stdout: "" });
  const core = startCore({ dataDir: dir, port: 0, batchMs: 5, push: false, browser: false, clock, work: { exec }, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" } });
  core.setPartner({ onTrigger: () => {} });
  const say = (kind: string, body: object, origin = "task", stream = `task:${ID}`) => core.log.append({ stream, origin, kind, body } as never);
  const agent = world.agent;
  const runner = createRunner(core as never, { harness: agent as never, newId: () => ID, parkIdleMs: 0 });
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
type Home = ReturnType<typeof boot>;
async function start() {
  const t = tempDir();
  stops.push(t.cleanup);
  const world: { out: boolean; code?: number; agent: Agent } = { out: false, agent: new Agent() };
  const h = boot(t.dir, Date.parse("2026-12-28T20:00:00Z"), world);
  await h.runner.openTask({ persona: h.core.persona.id, title: "The site", brief: "Build the site.", place: { kind: "none" }, harness: "codex" } as never);
  await h.runner.whenStarted(ID); await Bun.sleep(20);
  await flush();
  const again = async (from: Home) => (await from.stop(), boot(t.dir, from.clock.now(), world));
  return { h, world, again };
}

const real = () => Bun.sleep(40);
for (const restart of [false, true])
  for (const how of ["comes true", "turns out impossible", "from before the Stop"])
    test(`the person's Stop, and a wait that ${how}${restart ? ", over a restart" : ""}`, async () => {
      const s = await start(); let h = s.h; const a = s.world.agent;
      const early = how.startsWith("from");
      if (early) { h.turn(h.word("go on when the build is out")); await h.wait(); h.core.tasks.setState(ID, "working", "hot"); }
      await h.runner.interrupt(ID); await real();
      if (!early) { h.turn(h.word("go on when the build is out")); await h.wait(); }
      if (restart) { h = await s.again(h); await real(); }
      const n = a.read.length;
      if (how.includes("impossible")) s.world.code = 3; else s.world.out = true;
      await h.minutes(12); await real();
      expect(a.read.length - n).toBe(how === "comes true" ? 1 : 0);
      expect(h.card().attention).toBe(how === "comes true" ? "working" : early ? "blocked" : "needs_you");
    });
