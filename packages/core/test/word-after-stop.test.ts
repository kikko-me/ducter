// D-PENDING-DOOR: "stop, and go on when the build is out" is one word of the person's: when that comes, the task
// starts. A wait from before their Stop, or one the partner set by its own idea, is held. Each both ways, over a restart too.
import { afterEach, expect, test } from "bun:test";
import type { Bodies, Runner, TaskCard } from "@ducter/protocol";
import type { Exec } from "@ducter/protocol/src/checks-run.ts";
import { heldAtDoor, isTheirs, type TurnCause } from "@ducter/protocol/src/turn-door.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import { tempDir, tick } from "./helpers.ts";

const stops: (() => unknown)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});
const MIN = 60_000;
const ID = "t_site";
const flush = async (n = 40) => {
  for (let i = 0; i < n; i++) await tick();
};
const OUT = { argv: ["test", "-f", "/tmp/build.zip"], succeedWhen: { exitCode: 0 } };

function boot(dir: string, at: number, world: { out: boolean }) {
  const clock = new FakeClock(at);
  const exec: Exec = async () => ({ exitCode: world.out ? 0 : 1, stdout: "" });
  const core = startCore({ dataDir: dir, port: 0, batchMs: 5, push: false, browser: false, clock, work: { exec }, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" } });
  core.setPartner({ onTrigger: () => {} });
  const api = core as unknown as { stalls: { paused(id: string): boolean } };
  const went: TurnCause[] = [], kept: TurnCause[] = [];
  const say = (kind: string, body: object, origin = "task", stream = `task:${ID}`) => core.log.append({ stream, origin, kind, body } as never);
  // The runner's own rule, with what stands as the Log says it.
  const stands = () => (core.log.read({ stream: `task:${ID}`, kinds: ["task_event"], has: ["stands"], limit: 50 }).at(-1)?.body as { raw?: { stands?: boolean } } | undefined)?.raw?.stands === true;
  const atDoor = (id: string, cause: TurnCause) => heldAtDoor(cause, { stopped: stands() ? "stop" : api.stalls.paused(id) ? "left" : undefined, part: core.stoppedByThem(id) });
  core.setRunner({
    atDoor,
    async send(id: string, _t: string, _m: unknown, _f: unknown, _c: unknown, _me: unknown, o: { cause: TurnCause; keep?: boolean }) {
      const why = atDoor(id, o.cause);
      if (why && !o.keep) throw new Error(`held: ${why}`);
      if (why) return kept.push(o.cause), { delivered: "queued" as const };
      went.push(o.cause);
      if (isTheirs(o.cause) && stands()) say("task_event", { taskId: ID, role: "system", raw: { stands: false } }, "system");
      core.tasks.setState(id, "working", "hot");
      return { delivered: "prompted" as const };
    },
    async openTask() { return {} as TaskCard; },
    async interrupt() {},
  } as unknown as Runner);
  let over = false;
  const stop = async () => void (!over && ((over = true), await core.stop()));
  stops.push(stop);
  /** The partner is in a turn this word of the person's opened (none: one of its own). */
  const turn = (word?: number) => (core as unknown as { turnWords: Map<string, () => number | undefined> }).turnWords.set(core.persona.id, () => word);
  return {
    core, clock, went, kept, say, stop, turn, api,
    word: (text = "...") => say("user_msg", { text }, "user", "channel").seq,
    theyStop: async () => (say("task_event", { taskId: ID, role: "system", raw: { stands: true } }, "system"), core.tasks.setState(ID, "blocked", "parked"), await flush()),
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
  const world = { out: false };
  const h = boot(t.dir, Date.parse("2026-12-28T20:00:00Z"), world);
  h.say("task_open", { taskId: ID, title: "The site", project: "", brief: "Build the site.", place: { kind: "none" }, harness: "codex" }, "partner");
  h.core.tasks.setState(ID, "working", "hot");
  await flush();
  const again = async (from: Home) => (await from.stop(), boot(t.dir, from.clock.now(), world));
  return { h, world, again };
}

for (const restart of [false, true]) {
  const over = restart ? ", over a restart" : "";
  test(`a wait they asked for after their Stop starts it when it comes true${over}`, async () => {
    const s = await start();
    let h = s.h;
    await h.theyStop();
    h.turn(h.word("go on when the build is out"));
    expect(await h.wait()).toMatchObject({ ok: true });
    if (restart) h = await s.again(h);
    await h.minutes(6);
    expect(h.went).toEqual([]);
    s.world.out = true;
    await h.minutes(12);
    expect(h.went).toEqual(["person"]);
    expect(h.core.stoppedByThem(ID)).toBe(false);
  });

  for (const [what, set] of [
    ["from before their Stop", async (h: Home) => (h.turn(h.word("go on when the build is out")), await h.wait(), await h.theyStop())],
    // The turn began before the Stop: what they said last is the Stop.
    ["set after their Stop in a turn from before it", async (h: Home) => (h.turn(h.word("go on when the build is out")), await h.theyStop(), await h.wait())],
    ["of the partner's own idea", async (h: Home) => (await h.theyStop(), h.word("thanks"), h.turn(), await h.wait())],
    ["they asked for, with a newer Stop", async (h: Home) => (await h.theyStop(), h.turn(h.word("go on when the build is out")), await h.wait(), await h.theyStop())],
  ] as [string, (h: Home) => Promise<unknown>][])
    test(`a wait ${what} is held, and heard with their next words${over}`, async () => {
      const s = await start();
      let h = s.h;
      await set(h);
      if (restart) h = await s.again(h);
      s.world.out = true;
      await h.minutes(12);
      expect(h.went).toEqual([]);
      expect(h.kept).toEqual(["result"]);
      expect(h.card().attention).toBe("blocked"); // never "working" with nothing running
    });
}

test("with no Stop, a wait of the partner's own goes on as ever", async () => {
  const s = await start();
  s.h.turn();
  await s.h.wait();
  s.world.out = true;
  await s.h.minutes(12);
  expect(s.h.went).toEqual(["result"]);
});

for (const restart of [false, true])
  test(`left stopped on its card ("not yet"): a wait they asked for since starts it, one from before doesn't${restart ? ", over a restart" : ""}`, async () => {
    for (const after of [false, true]) {
      const s = await start();
      let h = s.h;
      const pause = async () => {
        const d = { decisionId: "d_stall", taskId: ID, question: "Try again?", goLabel: "Try again", holdLabel: "Leave it stopped", defaultOption: "hold", reversible: true, stalled: { n: 3, what: "Stopped 3 times", ask: "Try again?" } };
        h.api.stalls.paused(ID);
        (h.core as unknown as { stalls: { pause(id: string, n: number): void } }).stalls.pause(ID, 3);
        await flush();
        const id = (h.core.log.read({ kinds: ["decision"], has: ["stalled"], limit: 5 }).at(-1)?.body as Bodies["decision"] | undefined)?.decisionId ?? d.decisionId;
        h.say("decision_resolved", { decisionId: id, option: "hold", by: "user" }, "user", "channel");
        await flush();
        expect(h.api.stalls.paused(ID)).toBe(true);
      };
      if (after) await pause();
      h.turn(h.word("go on when the build is out"));
      await h.wait();
      if (!after) await pause();
      if (restart) h = await s.again(h);
      s.world.out = true;
      await h.minutes(12);
      expect(h.went).toEqual(after ? ["person"] : []);
      expect(h.kept).toEqual(after ? [] : ["result"]);
    }
  });

test("a wait they paused and resumed after the Stop starts it too", async () => {
  const s = await start();
  s.h.turn();
  await s.h.wait();
  const act = (action: "pause" | "resume") => (s.h.core as unknown as { ongoing: { act(k: "task", id: string, a: object): Promise<{ ok: boolean }> } }).ongoing.act("task", ID, { action });
  expect(await act("pause")).toEqual({ ok: true });
  await s.h.theyStop();
  expect(await act("resume")).toEqual({ ok: true });
  s.world.out = true;
  await s.h.minutes(12);
  expect(s.h.went).toEqual(["person"]);
});

test("their rounds, resumed after the Stop, start again; not resumed, they don't", async () => {
  for (const resume of [true, false]) {
    const s = await start();
    const loops = (s.h.core.work as unknown as { loops: import("../src/loops.ts").Loops }).loops;
    loops.startFile(ID, { everyMs: 10 * MIN });
    if (resume) loops.pause(ID), s.h.core.work.waiters.views().filter((w) => w.taskId === ID).forEach((w) => s.h.core.work.waiters.cancel(w.waiterId, { by: "user" }));
    await s.h.theyStop();
    if (resume) expect(loops.resume(ID)).toBe(true);
    await s.h.minutes(25);
    expect(s.h.went[0]).toBe(resume ? "person" : undefined);
    expect(s.h.kept).toEqual([]); // a round let go isn't kept: the next one comes
  }
});
