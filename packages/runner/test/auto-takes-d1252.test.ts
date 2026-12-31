// D1252 with the real core, the real runner and its real door (D1229): what an Auto took by itself, when the
// person stops its task and more words come, and when its computer is away. A fake runner's `send` says yes to
// everything, so only here is it seen that a stopped task isn't woken and that kept words arrive once.
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessEvent, HarnessPort, HarnessSession, WorkerLink } from "@ducter/protocol/src/internal.ts";
import { FakeClock } from "../../core/src/clock.ts";
import { startCore } from "../../core/src/core.ts";
import { createRunner, createWorkerHost, registerTaskTools } from "../src/index.ts";
import { waitFor } from "./fake-core.ts";

const stops: (() => unknown)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});

/** An agent that hears; each turn runs until it is ended by hand or interrupted. */
function agent(steer = true) {
  const heard: string[] = [];
  const live: { end(outcome?: string): void }[] = [];
  const port: HarnessPort = {
    available: async () => [],
    async start(): Promise<HarnessSession> {
      const buf: HarnessEvent[] = [];
      let wake: (() => void) | undefined;
      let done = false;
      let turn = false;
      const end = (outcome = "completed") => {
        if (!turn) return;
        turn = false;
        buf.push({ role: "system", text: "turn over", turnEnd: true, raw: { kind: "turn_ended", outcome } });
        wake?.();
      };
      live.push({ end });
      return {
        id: `s${live.length}`,
        canSteer: steer,
        busy: () => turn,
        send: async (text) => void (heard.push(typeof text === "string" ? text : JSON.stringify(text)), (turn = true)),
        interrupt: async () => end("interrupted"),
        close: async () => void ((done = true), wake?.()),
        async *events() {
          for (;;) {
            while (!buf.length && !done) await new Promise<void>((r) => (wake = r));
            const v = buf.shift();
            if (!v) return;
            yield v;
          }
        },
      };
    },
  };
  return { port, heard, end: () => live.forEach((x) => x.end()) };
}

async function boot(o: { away?: boolean; steer?: boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "ducter-auto-takes-"));
  stops.push(() => rmSync(dir, { recursive: true, force: true }));
  const clock = new FakeClock(Date.parse("2026-12-31T08:00:00Z"));
  const core = startCore({ dataDir: join(dir, "home"), port: 0, batchMs: 5, clock, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true }], kind: async () => "laptop" } } as never);
  core.setPartner({ onTrigger: () => {} });
  registerTaskTools(core);
  const auto = agent(o.steer);
  let online = true;
  let back: (() => void)[] = [];
  const sessions = new Map<string, (f: never) => void>();
  if (o.away) {
    const pending = new Map<number, { ok(v: unknown): void; no(e: Error): void }>();
    let n = 0;
    const host = createWorkerHost({ dataDir: join(dir, "worker"), harness: auto.port, mainBase: "https://ducter.example.com", deviceToken: "t", send: (f: any) => {
      if (f.t === "res") return void (f.ok ? pending.get(f.id)?.ok(f.result) : pending.get(f.id)?.no(new Error(f.error)));
      if (online) sessions.get(f.key)?.(f as never);
    } });
    const link: WorkerLink = {
      id: "w1", name: "vps-2", online: () => online,
      onSession: (key, fn) => (sessions.set(key, fn as never), () => void sessions.delete(key)),
      onOnline: (fn) => (back.push(fn), () => void (back = back.filter((x) => x !== fn))),
      call: (op, args) => (!online ? Promise.reject(Object.assign(new Error("vps-2 is not connected"), { offline: true })) : new Promise((ok, no) => (pending.set(++n, { ok: ok as never, no }), void host.handle({ t: "req", id: n, op, args: JSON.parse(JSON.stringify(args)) })))),
    };
    Object.assign(core.workers!, { link: (d: string) => (d === "w1" || d === "vps-2" ? link : undefined), list: () => [] });
  }
  let ids = 0;
  const other = agent();
  const runner = createRunner(core, { harness: o.away ? other.port : auto.port, newId: () => `t${++ids}`, archiveSweepMs: 0 });
  if (o.away) {
    const open = runner.openTask.bind(runner);
    runner.openTask = (i) => open({ ...i, place: { kind: "none", device: "w1" } }); // where the Auto's file says it runs
  }
  core.setRunner(runner);
  stops.push(async () => (await runner.dispose(), await core.stop()));
  const made = core.helpers!.make({ name: "PR Babysitter", about: "PRs", brief: "Own each PR to the end." });
  if (!made.ok) throw new Error("not made");
  const give = (text: string, asked = false) => core.handoffs.giveLocal({ helper: core.helpers!.get(made.helper.id)!, text, fromName: "Ducter", ...(asked ? { asked } : {}) });
  const id = () => core.handoffs.all().find((h) => h.own)?.taskId ?? "";
  const heard = (x: string) => auto.heard.filter((t) => t.includes(x)).length;
  const report = (state: string) => core.mcp.call({ role: "task", taskId: id() }, "report_to_main", { state, summary: `It is ${state}.` });
  return { core, runner, clock, auto, give, id, heard, report, online(on: boolean) {
      online = on;
      if (on) return back.forEach((f) => f());
      for (const [key, fn] of [...sessions]) fn({ t: "end", key, offline: true, error: "vps-2 disconnected" } as never);
    } };
}
const quiet = () => Bun.sleep(60); // that nothing starts can only be seen by waiting a little

test("the person stops the Auto's task: more words of their other work wait there and start nothing; their own open it, and nothing is lost", async () => {
  const t = await boot();
  t.give("take acme/site#7");
  await waitFor(() => t.id() !== "" && t.heard("acme/site#7") === 1, "taken and begun");
  await t.runner.interrupt(t.id());
  await waitFor(() => t.core.tasks.stopOf(t.id()) !== undefined, "stopped");
  const before = t.auto.heard.length;
  expect(t.give("acme/site#7: mind the migration")).toMatchObject({ took: t.id(), stopped: true });
  await quiet();
  t.clock.advance(61_000);
  await quiet();
  expect(t.auto.heard).toHaveLength(before);
  expect(t.core.tasks.stopOf(t.id())).toMatchObject({ came: 1 });
  expect(t.give("acme/site#7: go on with it", true).took).toBe(t.id());
  await waitFor(() => t.heard("go on with it") === 1 && t.heard("mind the migration") === 1, "both words, once they said so");
  expect(t.core.tasks.stopOf(t.id())).toBeUndefined();
  await t.report("done");
  t.auto.end();
  await waitFor(() => t.core.handoffs.open().length === 0, "answered");
});

test("its computer is away: the words are kept, and heard once when it is back; nothing is answered before that", async () => {
  const t = await boot({ away: true });
  t.give("take acme/site#7");
  await waitFor(() => t.id() !== "" && t.heard("acme/site#7") === 1, "taken and begun there");
  t.online(false);
  t.give("acme/site#7: mind the migration");
  await quiet();
  t.clock.advance(61_000);
  await quiet();
  expect(t.heard("mind the migration")).toBe(0);
  expect(t.core.handoffs.open().filter((h) => h.own)).toHaveLength(1);
  t.online(true);
  await waitFor(() => (t.clock.advance(61_000), t.heard("mind the migration") >= 1), "heard with it back");
  await quiet();
  expect(t.heard("mind the migration")).toBe(1);
});

test("words that came while it finished, confirmed done before its agent heard them: said there again, and only then answered", async () => {
  const t = await boot({ steer: false });
  t.give("take acme/site#7");
  await waitFor(() => t.id() !== "" && t.heard("acme/site#7") === 1, "taken and begun");
  t.give("acme/site#7: MIDWAY");
  await quiet();
  await t.report("done");
  await quiet();
  t.core.tasks.setState(t.id(), "done", "hot"); // the person confirms it
  await quiet();
  t.auto.end();
  await waitFor(() => (t.clock.advance(61_000), t.heard("MIDWAY") >= 1), "heard after all");
  expect(t.core.handoffs.open().filter((h) => h.own)).toHaveLength(1);
  await quiet();
  expect(t.heard("MIDWAY")).toBe(1);
  await t.report("done");
  t.auto.end();
  await waitFor(() => (t.clock.advance(61_000), t.core.handoffs.open().filter((h) => h.own).length === 0), "answered");
  expect(t.heard("MIDWAY")).toBe(1);
});
