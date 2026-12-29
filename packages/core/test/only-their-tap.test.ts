// D1229: a Stop of theirs ends by them alone. Whatever Ducter does by itself on an Auto (a pause whose time came, a
// start, a file, an Undo, a ring) says so by saying nothing: the default is nobody. A door their tap comes through says it.
import { expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openLog } from "../src/log.ts";
import { boot, flush, ID, MIN, ongoing, real, rests, screen, start, waits, type Home } from "./stop-home.ts";

const EVERY = "every claim of 2026 is checked";
const HOURLY = { kind: "time", every: "hours", hours: 1, time: "10:00", zone: "world", tz: "Asia/Shanghai" };
/** An Auto that works toward a goal, its one task stopped by the person. inbox: other agents hand it work too, so its clock is its second wake. */
async function auto(inbox: boolean, before?: (h: Home, id: string) => Promise<unknown>) {
  const s = await start(); const h = s.h, a = s.world.agent;
  await h.core.work.endTask(ID); await real(); // the only task there is the Auto's
  const keeps = h.core.keeps!;
  const r = await keeps.make({ title: "Expenses", said: `Look after expenses until ${EVERY}. Every hour export the records.`, brief: "Check each claim.", wake: { ...(inbox ? { address: true } : {}), at: HOURLY }, ...(inbox ? { atDoes: "export the records", inbox: "expense-claims" } : {}), until: EVERY, end: EVERY } as never);
  if (!r.ok) throw new Error(r.error);
  const id = r.keep.keepId;
  h.core.work.setKeepGoal(() => EVERY);
  const k = keeps.get(id)!;
  const rid = inbox ? k.clock!.routineId : (k.from as { routineId: string }).routineId;
  s.world.ids = ["r_1", "r_2", "r_3"];
  await keeps.act(id, { action: "look_now" }, "tap");
  for (let i = 0; i < 40 && !h.core.tasks.get("r_1"); i++) await real();
  await real(); await real();
  await before?.(h, id);
  await h.runner.interrupt("r_1"); await real();
  expect(h.core.work.routines.stoppedTask(rid)).toBe("r_1");
  const n = a.read.length;
  return { ...s, h, id, rid, keeps, stands: async () => (await real(), await flush(), await real(), { stop: h.core.tasks.stopOf("r_1")?.why, reads: turns(a.read.slice(n)), others: h.core.tasks.list().filter((c) => !["r_1", ID].includes(c.taskId)).length }) };
}
/** What a task heard: all but Ducter's own question about what the Auto's words mean. */
const turns = (read: string[]) => read.filter((x) => !x.includes("Say the END:")).length;
const STANDS = { stop: "stop", reads: 0, others: 0 } as const;

for (const inbox of [true, false]) {
  const what = inbox ? "an Auto with an inbox and a clock" : "an Auto on a clock";
  const pause = (h: Home, id: string) => h.core.keeps!.act(id, { action: "pause", until: new Date(h.clock.now() + 30 * MIN).toISOString() }, "tap");

  test(`${what}, paused until a time, its task stopped meanwhile: the time brings it back, and starts nothing`, async () => {
    const x = await auto(inbox, pause);
    expect(x.keeps.get(x.id)!.life).toBe("paused");
    x.h.clock.advance(31 * MIN);
    x.keeps.release(); ongoing(x.h).sweep(); await real(); // what the timers call every half minute
    expect(x.h.core.work.routines.get(x.rid)?.state).toBe("active");
    expect(await x.stands()).toEqual(STANDS);
  }, 60_000);

  test(`${what}: a home that starts after that time leaves the Stop too`, async () => {
    const x = await auto(inbox, pause);
    const at = x.h.clock.now() + 31 * MIN;
    await x.h.stop();
    const n = x.world.agent.read.length;
    const h = boot(x.dir, at, x.world); h.core.work.setKeepGoal(() => EVERY); await real();
    h.core.keeps!.release(); ongoing(h).sweep(); await real(); await flush(); await real();
    expect(h.core.work.routines.get(x.rid)?.state).toBe("active");
    expect({ stop: h.core.tasks.stopOf("r_1")?.why, reads: turns(x.world.agent.read.slice(n)) }).toEqual({ stop: "stop", reads: 0 });
  }, 60_000);

  // Every way in that isn't theirs, each as its caller does it.
  const nobody: Record<string, (x: Awaited<ReturnType<typeof auto>>) => unknown> = {
    "Resume by Ducter (a file that moved on, a home that has it back)": async ({ keeps, id }) => (await keeps.act(id, { action: "pause" }), await keeps.act(id, { action: "resume" })),
    "Look now by Ducter (a doorbell, work handed to it)": ({ keeps, id }) => keeps.act(id, { action: "look_now" }),
    "a change its file makes": ({ keeps, id }) => keeps.change(id, { act: { action: "look_now" } }, { by: "file" }),
    "the partner, by its own idea": ({ keeps, id }) => keeps.change(id, { act: { action: "look_now" } }, { by: "partner" }),
    "its small app deleted, then Undo": async ({ h, keeps, id }) => {
      const a = h.core.apps.make(h.core.persona.id, { name: "Expenses", html: '<main class="k-app"></main>' });
      if (!a.ok) throw new Error("app");
      h.core.apps.giveKeep(a.app.id, { id, title: "Expenses", own: true });
      h.core.apps.remove(a.app.id); await real();
      expect(keeps.get(id)!.life).toBe("paused");
      h.core.apps.restore(a.app.id); await real();
      expect(keeps.get(id)!.life).toBe("on");
    },
  };
  for (const [way, go] of Object.entries(nobody))
    test(`${what}, its task stopped: ${way} starts nothing`, async () => {
      const x = await auto(inbox);
      await go(x);
      expect(await x.stands()).toEqual(STANDS);
    }, 60_000);

  const theirs: Record<string, (x: Awaited<ReturnType<typeof auto>>) => Promise<unknown>> = {
    "Resume on its page": async ({ h, id }) => { const s = await screen(h); await s.go({ t: "keep_action", id, action: "pause" }); await s.go({ t: "keep_action", id, action: "resume" }); },
    "Look now on its page": async ({ h, id }) => (await screen(h)).go({ t: "keep_action", id, action: "look_now" }),
    "Resume in the list": async ({ h, rid }) => { const s = await screen(h); await s.go({ t: "ongoing_action", kind: "routine", id: rid, action: "pause" }); await s.go({ t: "ongoing_action", kind: "routine", id: rid, action: "resume" }); },
    "Resume in an app from before": async ({ h, rid }) => { const s = await screen(h); await s.go({ t: "routine_action", routineId: rid, action: "pause" }); await s.go({ t: "routine_action", routineId: rid, action: "resume" }); },
    "their word to the partner": ({ h, keeps, id }) => keeps.change(id, { act: { action: "look_now" } }, { by: "partner", said: h.word("go on with the expenses") }),
  };
  for (const [way, go] of Object.entries(theirs))
    test(`${what}, its task stopped: ${way} goes on`, async () => {
      const x = await auto(inbox);
      await go(x);
      expect((await x.stands()).stop).toBeUndefined();
    }, 60_000);
}

test("the home goes down as a Stop puts a wait away: it is said once, after Continue", async () => {
  const s = await start(); const a = s.world.agent;
  await rests(s.h, a);
  const pj = join(s.dir, "paused.json");
  await s.h.runner.interrupt(ID); await real();
  const was = readFileSync(pj, "utf8"), at = s.h.clock.now();
  const [armed] = s.h.core.log.read({ kinds: ["waiter"], limit: 50 }).filter((e) => (e.body as { state: string }).state === "armed");
  await s.h.stop();
  // Saved, and the wait's end never written: on the Log it is armed, as it was.
  const log = openLog({ path: join(s.dir, "ducter.db"), persona: "default", clock: s.h.clock });
  log.append({ stream: "channel", origin: "system", kind: "waiter", body: armed!.body } as never);
  log.close?.();
  writeFileSync(pj, was);
  const h = boot(s.dir, at, s.world); await real();
  expect(waits(h)).toEqual([]);
  s.world.out = true; await h.minutes(12); await real();
  const n = a.read.length;
  await (await screen(h)).go({ t: "past_continue", taskId: ID, words: "Continue", tap: true, clientId: "c1" });
  for (let i = 0; i < 4; i++) { await h.minutes(6); await real(); if (a.last.turn) a.last.end(), await real(); }
  expect(a.read.slice(n).filter((x) => x.includes("CI is green")).length).toBe(1);
}, 60_000);
