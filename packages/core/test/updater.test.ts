// D1232: a Ducter in a container says when the updater beside it may replace it. Yes only when a
// restart would cut nothing, and then nothing new starts until the stop, for a time that ends by itself.
import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LogEvent } from "@ducter/protocol";
import type { Partner, Runner } from "@ducter/protocol/src/internal.ts";
import type { RestWhy, UpdaterAnswer } from "@ducter/protocol/src/updater.ts";
import { cmdUpdater } from "../../cli/src/updater.ts";
import { atRest, saidByPerson, type RestFacts } from "../src/at-rest.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import { sendLock } from "../src/move-state.ts";
import { createUpdater, GONE_MS, MISSED_NIGHTS, PERSON_MS, REST_MS, UPDATER_FILE } from "../src/updater.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});
const DAY = 24 * 3_600_000;
const scratch = () => {
  const t = tempDir();
  stops.push(t.cleanup);
  return t.dir;
};

describe("what a restart would cut", () => {
  const still: RestFacts = { now: 1e12, turn: 0, background: 0, partner: false, personAt: 0, terminal: 0, hands: false, calls: [], updating: false, moving: false, backup: false, critical: false };
  const cases: [string, Partial<RestFacts>, RestWhy[]][] = [
    ["nothing", {}, []],
    ["a task in a turn", { turn: 1 }, ["task"]],
    ["a command a waiting task left running", { background: 1 }, ["background"]],
    ["the partner in a turn", { partner: true }, ["partner"]],
    ["a person just now", { personAt: 1e12 - PERSON_MS + 1 }, ["person"]],
    ["a person a while ago", { personAt: 1e12 - PERSON_MS }, []],
    ["a task in the person's own terminal", { terminal: 1 }, ["terminal"]],
    ["a page in their hands", { hands: true }, ["browser"]],
    ["a call", { calls: [{ state: "done" }, { state: "talking" }] }, ["call"]],
    ["a call whose time is still to come", { calls: [{ state: "waiting" }] }, []],
    ["an update, a move and a merge", { updating: true, moving: true, critical: true }, ["update", "move", "critical"]],
    ["a backup or a Try again that is being written", { backup: true }, ["backup"]],
  ];
  for (const [name, over, why] of cases) test(name, () => expect(atRest({ ...still, ...over })).toEqual(why));

  test("the person's words count wherever they were said, nobody else's do", () => {
    const e = (kind: string, body: unknown) => saidByPerson({ kind, body } as LogEvent);
    expect([e("user_msg", {}), e("decision_resolved", { by: "user" }), e("task_event", { role: "user", from: "user" })]).toEqual([true, true, true]);
    expect([e("ai_msg", {}), e("decision_resolved", { by: "default" }), e("task_event", { role: "user", from: "partner" }), e("task_event", { role: "assistant" })]).toEqual([false, false, false, false]);
  });
});

describe("the updater's questions", () => {
  const make = (o: { dir?: string; version?: string; newer?: boolean } = {}) => {
    const clock = new FakeClock(Date.parse("2026-12-29T20:17:00Z"));
    const s = { busy: [] as RestWhy[], newer: o.newer ?? true, rests: [] as boolean[] };
    const dir = o.dir ?? scratch();
    const open = (version = o.version ?? "0.1.1") => {
      const u = createUpdater({ dataDir: dir, version, clock, busy: () => s.busy, rest: (on) => void s.rests.push(on), newer: () => s.newer });
      stops.push(() => u.stop());
      return u;
    };
    return { clock, s, dir, open, u: open() };
  };

  test("nobody came by: the card has the line", () => expect(make().u.view()).toBeUndefined());

  test("busy: no, with why, and nothing is held", () => {
    const { u, s } = make();
    s.busy = ["task"];
    expect(u.ask("ready")).toEqual({ ok: false, busy: ["task"] });
    expect(s.rests).toEqual([]);
  });

  test("yes holds new work, and lets go by itself when the stop never comes", () => {
    const { u, s, clock } = make();
    expect(u.ask("ready")).toEqual({ ok: true });
    expect(s.rests).toEqual([true]);
    clock.advance(REST_MS - 1);
    expect(s.rests).toEqual([true]);
    clock.advance(1);
    expect(s.rests).toEqual([true, false]);
  });

  test("a second yes meanwhile holds from then, once", () => {
    const { u, s, clock } = make();
    u.ask("ready");
    clock.advance(REST_MS - 1);
    u.ask("ready");
    clock.advance(REST_MS - 1);
    expect(s.rests).toEqual([true]);
    clock.advance(1);
    expect(s.rests).toEqual([true, false]);
  });

  test("a look holds nothing, whatever is under way", () => {
    const { u, s } = make();
    s.busy = ["task"];
    expect(u.ask("look")).toEqual({ ok: true });
    expect(s.rests).toEqual([]);
    expect(u.view()).toEqual({ lookedAt: "2026-12-29T20:17:00.000Z" });
  });

  test("some nights without a look: it is gone, and the line is back", () => {
    const { u, clock } = make();
    u.ask("look");
    clock.advance(GONE_MS);
    expect(u.view()).toBeDefined();
    clock.advance(1);
    expect(u.view()).toBeUndefined();
  });

  const nights = (n: number, busy: boolean, m: ReturnType<typeof make>) => {
    for (let i = 0; i < n; i++) {
      if (i) m.clock.advance(DAY);
      m.s.busy = busy ? ["partner"] : [];
      m.u.ask("look"), m.u.ask("ready"), m.u.ask("ready"); // several times a night is one night
    }
  };
  test("busy every night: said after the third, not before", () => {
    const m = make();
    nights(MISSED_NIGHTS - 1, true, m);
    expect(m.u.view()!.missed).toBeUndefined();
    m.clock.advance(DAY);
    nights(1, true, m);
    expect(m.u.view()!.missed).toEqual({ nights: 3, why: "busy" });
  });

  test("it said yes and is still the old one, or was never asked (a fixed version): not because it was busy", () => {
    const m = make();
    nights(3, false, m);
    expect(m.u.view()!.missed).toEqual({ nights: 3, why: "other" });
    const looks = make();
    for (let i = 0; i < 3; i++) looks.clock.advance(DAY), looks.u.ask("look");
    expect(looks.u.view()!.missed).toEqual({ nights: 3, why: "other" });
  });

  test("nights with nothing newer out don't count", () => {
    const m = make({ newer: false });
    for (let i = 0; i < 5; i++) m.clock.advance(DAY), m.u.ask("look");
    m.s.newer = true;
    expect(m.u.view()!.missed).toBeUndefined();
  });

  test("the new container knows the updater, and starts its count again", () => {
    const m = make();
    nights(4, true, m);
    const after = m.open("0.1.2");
    expect(after.view()).toEqual({ lookedAt: m.u.view()!.lookedAt });
    after.ask("look");
    expect(JSON.parse(readFileSync(join(m.dir, UPDATER_FILE), "utf8")).behind.nights).toHaveLength(1);
  });

  test("a file it can't read is no updater, not a crash", () => {
    const dir = scratch();
    writeFileSync(join(dir, UPDATER_FILE), "{");
    expect(make({ dir }).u.view()).toBeUndefined();
  });
});

describe("the hook's exit code", () => {
  const says = (r: () => Response | Promise<Response>) => (async () => r()) as unknown as typeof fetch;
  const code = (ask: string | undefined, f: typeof fetch, waitMs = 50) => cmdUpdater(ask, 1, { fetch: f, waitMs, out: () => {} });
  const yes = says(() => Response.json({ ok: true } satisfies UpdaterAnswer));
  test("only a plain yes is 0; everything else is 75", async () => {
    expect(await code("ready", yes)).toBe(0);
    expect(await code("ready", says(() => Response.json({ ok: false, busy: ["task"] } satisfies UpdaterAnswer)))).toBe(75);
    expect(await code("ready", says(() => new Response("unauthorized", { status: 401 })))).toBe(75);
    expect(await code("ready", says(() => new Response("<html>")))).toBe(75);
    expect(await code("ready", says(() => Response.json({})))).toBe(75);
    expect(await code("ready", says(() => Promise.reject(new Error("refused"))))).toBe(75);
    expect(await code("redy", yes)).toBe(75);
  });
  test("a Ducter that never answers is 75 in time", async () => {
    const server = Bun.serve({ port: 0, fetch: () => new Promise<Response>(() => {}) });
    stops.push(() => server.stop(true));
    expect(await cmdUpdater("ready", server.port!, { waitMs: 100, out: () => {} })).toBe(75);
  });
});

describe("a Ducter in a container", () => {
  function boot(how: "image" | "self" = "image", backups: Parameters<typeof startCore>[0]["backups"] = {}) {
    const clock = new FakeClock(Date.parse("2026-12-29T02:00:00Z"));
    const dir = scratch();
    const core = startCore({
      dataDir: dir,
      port: 0,
      clock,
      update: { how },
      backups,
      deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "server" },
    });
    stops.push(() => core.stop());
    const p = { on: false };
    core.setPartner({ onTrigger: () => {}, atWork: () => p.on } as Partner);
    core.setRunner({ harness: { start: async () => ({}) as never, available: async () => [] }, send: async () => ({ delivered: "prompted" as const }), interrupt: async () => {}, drop: async () => {} } as unknown as Runner);
    const ask = (what: string, headers: Record<string, string> = {}) => fetch(`http://127.0.0.1:${core.port}/updater`, { method: "POST", headers, body: JSON.stringify({ ask: what }) });
    const ready = async () => (await (await ask("ready")).json()) as UpdaterAnswer;
    return { core, clock, p, ask, ready, dir };
  }

  test("idle is yes; the partner, a task and the person's words are each a no", async () => {
    const { core, clock, p, ready } = boot();
    p.on = true;
    expect(await ready()).toEqual({ ok: false, busy: ["partner"] });
    p.on = false;
    core.log.append({ stream: "task:t1", origin: "system", kind: "task_open", body: { taskId: "t1", title: "t", project: "", place: { kind: "none" }, harness: "claude-code", brief: "b" } });
    core.tasks.setState("t1", "working", "hot");
    expect(await ready()).toEqual({ ok: false, busy: ["task"] });
    // One that waits, for days maybe, for its start, an answer or its agent's limit, goes on after a restart.
    for (const waits of ["queued", "needs_you", "blocked", "done_claimed", "failed"] as const) {
      core.tasks.setState("t1", waits, "warm");
      expect([waits, (await ready()).ok]).toEqual([waits, true]);
    }
    clock.advance(REST_MS);
    core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "hi" } as never });
    expect(await ready()).toEqual({ ok: false, busy: ["person"] });
    clock.advance(PERSON_MS);
    expect(await ready()).toEqual({ ok: true });
  });

  test("a backup, a Try again or a look at a place that is being written is a no, and none begins after the yes (D1212)", async () => {
    const jobs: ((r: unknown) => void)[] = [];
    const { core, clock, ready, dir } = boot("image", { start: (() => ({ end: new Promise((r) => jobs.push(r)), kill() {} })) as never, places: { home: "/nonexistent", mounts: "" } });
    const use = () => fetch(`http://127.0.0.1:${core.port}/backup`, { method: "POST", body: JSON.stringify({ do: "use", place: { folder: "/made/up" } }) }).then((r) => r.json());
    expect(await use()).toMatchObject({ backup: { at: "checking" } });
    expect(await ready()).toEqual({ ok: false, busy: ["backup"] });
    jobs[0]!({ ok: false, why: "not_there" });
    await Bun.sleep(0);
    const done = sendLock(dir, "backup.lock")!; // a terminal's
    expect(await ready()).toEqual({ ok: false, busy: ["backup"] });
    done();
    expect(await ready()).toEqual({ ok: true });
    await use();
    expect(jobs).toHaveLength(1);
    clock.advance(REST_MS);
    await use();
    expect(jobs).toHaveLength(2);
  }, 15_000);

  test("after the yes no turn starts; it ends by itself, and a move's own hold isn't lifted by it", async () => {
    const { core, clock, ready } = boot();
    const api = core as unknown as { resting?(): Promise<void> | undefined };
    expect(api.resting?.()).toBeUndefined();
    expect(await ready()).toEqual({ ok: true });
    let went = false;
    void api.resting!()!.then(() => (went = true));
    core.move.freeze();
    clock.advance(REST_MS - 1);
    await Bun.sleep(0);
    expect(went).toBe(false);
    clock.advance(1);
    await Bun.sleep(0);
    expect(went).toBe(true);
    expect(core.move.status().frozen).toBe(true);
    expect(await ready()).toEqual({ ok: false, busy: ["move"] });
  });

  test("a routine that comes due meanwhile waits, then runs; with a move on, it waits for the move", async () => {
    for (const moving of [false, true]) {
      const { core, clock, ready } = boot();
      const ran = () => core.log.read({ fromSeq: 0, limit: 1000, kinds: ["routine_run"] }).length;
      core.work.routines.yours({ name: "note", trigger: { kind: "time", every: "day", time: "02:01", zone: "world", tz: "UTC" }, brief: "Today, please." });
      expect(await ready()).toEqual({ ok: true });
      if (moving) core.move.freeze();
      clock.advance(REST_MS - 1); // 02:01 is past
      await Bun.sleep(5);
      expect(ran()).toBe(0);
      clock.advance(1);
      await Bun.sleep(5);
      expect(ran() > 0).toBe(!moving);
      if (moving) core.move.unfreeze();
      await Bun.sleep(5);
      expect(ran()).toBeGreaterThan(0);
    }
  });

  test("another site's page can't ask, and an ordinary Ducter has no such door", async () => {
    const { ask } = boot();
    expect((await ask("ready", { origin: "http://evil.example" })).status).not.toBe(200);
    expect((await ask("now")).status).toBe(400);
    expect((await boot("self").ask("ready")).status).toBe(404);
  });

  test("its card says the updater came by", async () => {
    const { core, ask } = boot();
    const card = async () => ((await (core as unknown as { devicesView?: { frame(): Promise<{ devices: { home?: boolean; update?: { nightly?: unknown } }[] }> } }).devicesView?.frame())?.devices ?? []).find((d) => d.home)?.update?.nightly;
    await ask("look");
    expect(await card()).toEqual({ lookedAt: "2026-12-29T02:00:00.000Z" });
  });
});
