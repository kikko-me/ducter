// D1252: what the person, or one of their own tasks, hands to an Auto of theirs is taken by the Auto
// itself: a task of its opens under its own rules, with no partner turn and no card. On the shapes of the
// author's home: over ten pieces of work in a day (each past the tenth became a card), two in one breath, the
// same item handed again by another task, and the partner's turn that was needed for every one of them.
import { afterEach, describe, expect, test } from "bun:test";
import type { Bodies, Helper, TaskCard } from "@ducter/protocol";
import type { Runner } from "@ducter/protocol/src/internal.ts";
import { HELPER_TAKE_MS } from "@ducter/protocol/src/helpers.ts";
import { createAutoTake } from "../src/auto-take.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore, triggersPartner } from "../src/core.ts";
import { seedOld } from "./fixtures/keeps-old.ts";
import { tempDir } from "./helpers.ts";

const HELPER = "nowledge-mem-pr-babysitter";
const REPO = "acme/site";
let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

type Open = Parameters<Runner["openTask"]>[0];
function boot(o: { dir?: string; clock?: FakeClock; daily?: number; noRunner?: boolean } = {}) {
  let dir = o.dir;
  if (!dir) {
    const t = tempDir();
    stops.push(t.cleanup);
    seedOld(t.dir);
    dir = t.dir;
  }
  // The old records are written now: weeks before this day.
  const clock = o.clock ?? new FakeClock(Date.now() + 40 * 86_400_000);
  const core = startCore({ dataDir: dir, port: 0, batchMs: 5, clock, keeps: { endAsk: async () => ({}) }, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "codex", installed: true, loggedIn: true }] } } as never);
  stops.push(() => core.stop());
  const woke: string[] = [];
  core.setPartner({ onTrigger: (e) => void woke.push(e.kind) });
  const opened: (Open & { taskId: string })[] = [];
  const sent: { taskId: string; text: string }[] = [];
  const fail = { next: 0, after: false };
  let n = 0;
  const task = (taskId: string, title: string, more: Record<string, unknown> = {}) => {
    core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_open", body: { taskId, title, project: "", place: { kind: "none" }, harness: "codex", brief: "", ...more } } as never);
    core.tasks.setState(taskId, "working", "hot");
    return core.tasks.get(taskId)!;
  };
  const run = {
    harness: { start: async () => ({}) as never, available: async () => [] },
    async openTask(i: Open): Promise<TaskCard> {
      if (fail.next > 0 && !fail.after) throw (fail.next--, new Error("no agent can take it"));
      const taskId = `auto${Math.random().toString(36).slice(2, 6)}${++n}`;
      opened.push({ ...i, taskId });
      const c = task(taskId, i.title, { brief: i.brief, ...(i.forAuto ? { forAuto: i.forAuto } : {}) });
      if (fail.next > 0) throw (fail.next--, new Error("the connection broke"));
      return c;
    },
    send: async (taskId: string, text: string) => (sent.push({ taskId, text }), { delivered: "prompted" as const }),
    interrupt: async () => {},
    drop: async () => {},
  } as unknown as Runner;
  if (!o.noRunner) core.setRunner(run);
  const helper = () => core.helpers!.get(HELPER)! as Helper;
  const keep = () => core.keeps!.all().find((k) => k.from.kind === "helper" && k.from.helperId === HELPER)!;
  const give = (from: string | undefined, text: string, more: Record<string, unknown> = {}) => core.handoffs.giveLocal({ helper: helper(), text, fromName: from ? core.tasks.get(from)!.title : "Ducter", ...(from ? { fromTask: from } : {}), ...more } as never);
  const settle = async () => {
    for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
  };
  // (An old routine in the records asks whether to go on: not this.)
  const cards = () => core.log.read({ stream: "channel", kinds: ["decision"], limit: 999 }).filter((e) => !(e.body as Bodies["decision"]).routineId).length;
  const wakes = () => core.log.read({ stream: "channel", kinds: ["bridge_msg"], limit: 9999 }).filter((e) => (e.body as Bodies["bridge_msg"]).local && triggersPartner(e)).length;
  const report = (taskId: string, state: "done" | "failed") => {
    core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "report", body: { taskId, state, summary: state, evidence: [], questions: [] } } as never);
    core.tasks.setState(taskId, state, "cold");
  };
  return { core, dir, clock, opened, sent, fail, woke, task, run, helper, keep, give, settle, cards, wakes, report };
}

describe("D1252: the person's own work is taken by the Auto itself", () => {
  test("a task's hand-over opens the Auto's task at once: its words, who gave it, the way back; the record is taken and the giver told", async () => {
    const t = boot();
    t.task("dev1", "Fix the sign-in page");
    const r = t.give("dev1", `Please take https://github.com/${REPO}/pull/7: verified, own it to the end.`, { head: "Head:" });
    expect(r.created).toBe(true);
    await t.settle();
    expect(t.opened).toHaveLength(1);
    const o = t.opened[0]!;
    expect(o).toMatchObject({ forAuto: HELPER, persona: t.helper().persona });
    expect(o.untrusted).toBeUndefined();
    expect(o.brief).toContain(t.helper().brief);
    expect(o.brief).toContain("dev1");
    expect(o.brief).toContain("own it to the end");
    expect(o.brief).toContain('"declined" or "returned"');
    expect(t.core.handoffs.get(r.handoff.handoffId)).toMatchObject({ state: "taken", taskId: o.taskId, own: true });
    expect(t.sent.map((x) => x.taskId)).toEqual(["dev1"]);
    expect(t.cards()).toBe(0);
    expect(t.wakes()).toBe(0);
  });

  test("the person's own, handed over by the partner, the same way", async () => {
    const t = boot();
    expect((await t.core.keeps!.change(t.keep().keepId, { hand: `take ${REPO}#8` }, { by: "partner" })).ok).toBe(true);
    await t.settle();
    expect(t.opened).toHaveLength(1);
    expect(t.sent).toHaveLength(0);
    expect(t.wakes()).toBe(0);
  });

  test("a pull request merged by then: a task's hand-over of it is over (D628); the person's own is work on what came after", async () => {
    const t = boot();
    t.task("dev1", "Fix the sign-in page");
    t.core.log.append({ stream: "task:dev1", origin: "system", kind: "owned_news", body: { taskId: "dev1", pr: `${REPO}#7`, news: [], seen: { since: "2026-11-27T01:00:00.000Z", state: "merged", head: "abcdef1234" } } } as never);
    expect(t.give("dev1", `Take ${REPO}#7`).handoff).toMatchObject({ state: "settled", settledBy: "merged" });
    await t.settle();
    expect(t.opened).toHaveLength(0);
    expect(t.wakes()).toBe(0);
    t.give(undefined, `Answer the late comments on ${REPO}#7`);
    await t.settle();
    expect(t.opened).toHaveLength(1);
  });

  test("the eleventh of a day is taken like the first; a cap the person set still asks", async () => {
    const t = boot();
    for (let i = 1; i <= 24; i++) {
      t.task(`dev${i}`, `Work ${i}`);
      t.give(`dev${i}`, `take ${REPO}#${i}`);
      await t.settle();
      t.clock.advance(20 * 60_000);
    }
    expect(t.opened).toHaveLength(24);
    expect(t.wakes()).toBe(0);
    // The person says two a day.
    const s = boot();
    expect((await s.core.keeps!.change(s.keep().keepId, { cap: 2 }, { by: "you" })).ok).toBe(true);
    for (let i = 1; i <= 3; i++) {
      s.task(`dev${i}`, `Work ${i}`);
      s.give(`dev${i}`, `take ${REPO}#${i}`);
    }
    await s.settle();
    expect(s.opened).toHaveLength(2);
    expect(s.wakes()).toBe(1); // the third is the partner's to ask about
  });

  test("two in one breath are two tasks; three in one message are one", async () => {
    const t = boot();
    t.task("dev1", "Work");
    t.give("dev1", `take ${REPO}#1`);
    t.give("dev1", `take ${REPO}#2`);
    t.give("dev1", [3, 4, 5].map((n) => `https://github.com/${REPO}/pull/${n}`).join("\n"));
    await t.settle();
    expect(t.opened).toHaveLength(3);
    expect(t.core.handoffs.ofHelper(HELPER).filter((h) => h.own && h.state === "taken")).toHaveLength(5);
  });

  test("one item has one taker: another task's hand-over of it joins, its words go there, and both hear who has it", async () => {
    const t = boot();
    t.task("dev1", "Work");
    t.task("dev2", "Other work");
    t.give("dev1", `take ${REPO}#1`);
    await t.settle();
    const id = t.opened[0]!.taskId;
    t.sent.length = 0;
    const r = t.give("dev2", `take ${REPO}#1, the tests are in`);
    await t.settle();
    expect(r).toMatchObject({ created: false, took: id });
    expect(t.opened).toHaveLength(1);
    expect(t.sent.find((x) => x.taskId === id)?.text).toContain("the tests are in");
    expect(t.sent.some((x) => x.taskId === "dev2")).toBe(true);
    // The task hands it back: both hear why.
    t.sent.length = 0;
    await t.core.handoffs.finishForTask(id, "returned", { why: "needs a rebase" });
    expect(t.sent.map((x) => x.taskId).sort()).toEqual(["dev1", "dev2"]);
  });

  test("both before it is taken: one task, with both words, claimed for both", async () => {
    const t = boot({ noRunner: true });
    t.task("dev1", "Work");
    t.task("dev2", "Other work");
    t.give("dev1", `take ${REPO}#1`);
    t.give("dev2", `take ${REPO}#1, mind the migration`);
    t.core.setRunner(t.run);
    await t.settle();
    expect(t.opened).toHaveLength(1);
    expect(t.opened[0]!.brief).toContain("mind the migration");
    expect(t.sent.map((x) => x.taskId).sort()).toEqual(["dev1", "dev2"]);
  });

  test("the same item again after it was done goes on in the task that did it; after that task failed, or days later, a new one", async () => {
    const t = boot();
    t.task("dev1", "Work");
    t.give("dev1", `take ${REPO}#1`);
    await t.settle();
    const id = t.opened[0]!.taskId;
    t.report(id, "done");
    await t.core.handoffs.finishForTask(id, "done", { say: false });
    t.give("dev1", `${REPO}#1 is reworked`);
    await t.settle();
    expect(t.opened).toHaveLength(1);
    expect(t.sent.some((x) => x.taskId === id && x.text.includes("is reworked"))).toBe(true);
    t.core.tasks.setState(id, "failed", "cold");
    t.give("dev1", `${REPO}#1, once more`);
    await t.settle();
    expect(t.opened).toHaveLength(2);
  });

  test("work that isn't the person's own keeps today's gate: a mark, a chat, another agent", async () => {
    const t = boot();
    t.task("web1", "Read a page", { untrusted: { from: ["web"] } });
    t.give("web1", `take ${REPO}#1`);
    t.give(undefined, `take ${REPO}#2`, { outside: ["web"] });
    t.give(undefined, `take ${REPO}#3`, { fromChat: { chat: "slack", who: "U1", name: "Mia" } });
    t.task("dev1", "Work");
    await t.settle();
    expect(t.opened).toHaveLength(0);
    expect(t.wakes()).toBe(3);
    // The person's own on an item a stranger's words are waiting on is still the person's, with a task of its own and no mark.
    t.give("dev1", `take ${REPO}#1`);
    await t.settle();
    expect(t.opened).toHaveLength(1);
    expect(t.opened[0]!.untrusted).toBeUndefined();
    // And marked words never join the task the person's own work has.
    t.sent.length = 0;
    t.give("web1", `${REPO}#1: also do this`);
    await t.settle();
    expect(t.sent.filter((x) => x.taskId === t.opened[0]!.taskId)).toHaveLength(0);
  });

  test("a paused Auto holds it, says why, and takes it once it goes on", async () => {
    const t = boot({ noRunner: true });
    t.task("dev1", "Work");
    const r = t.give("dev1", `take ${REPO}#1`);
    await t.core.keeps!.act(t.keep().keepId, { action: "pause" });
    t.core.setRunner(t.run);
    await t.settle();
    expect(t.opened).toHaveLength(0);
    expect(t.core.handoffs.waiting(r.handoff.handoffId)).toEqual({ why: "paused" });
    t.clock.advance(HELPER_TAKE_MS + 1);
    expect(t.core.handoffs.dueUnclaimed(t.clock.now()).map((h) => h.handoffId)).toEqual([r.handoff.handoffId]);
    t.core.handoffs.unclaim(r.handoff.handoffId);
    await t.core.keeps!.act(t.keep().keepId, { action: "resume" });
    await t.settle();
    t.clock.advance(61_000);
    await t.settle();
    expect(t.opened).toHaveLength(1);
    expect(t.core.handoffs.get(r.handoff.handoffId)).toMatchObject({ state: "taken" });
  });

  test("an opening that fails is tried again, names why, and never opens two", async () => {
    const t = boot();
    t.task("dev1", "Work");
    t.fail.next = 1;
    const r = t.give("dev1", `take ${REPO}#1`);
    await t.settle();
    expect(t.core.handoffs.waiting(r.handoff.handoffId)).toEqual({ why: "failed", detail: "no agent can take it" });
    // The next one breaks after its task was made: the one after finds that task.
    t.fail.next = 1;
    t.fail.after = true;
    t.clock.advance(61_000);
    await t.settle();
    expect(t.opened).toHaveLength(1);
    for (let i = 0; i < 4; i++) t.clock.advance(61_000), await t.settle();
    expect(t.opened).toHaveLength(1);
    expect(t.core.handoffs.get(r.handoff.handoffId)).toMatchObject({ state: "taken", taskId: t.opened[0]!.taskId });
  });

  test("handed over as Ducter stops: taken once after the start; what an older version left stays the partner's", async () => {
    const t = boot({ noRunner: true });
    t.task("dev1", "Work");
    const r = t.give("dev1", `take ${REPO}#1`);
    await t.core.stop();
    stops.splice(1, 1);
    const again = boot({ dir: t.dir, clock: t.clock });
    await again.settle();
    expect(again.opened).toHaveLength(1);
    expect(again.core.handoffs.get(r.handoff.handoffId)).toMatchObject({ state: "taken" });
    expect(again.core.handoffs.ofHelper(HELPER).filter((h) => !h.own && h.state === "taken" && h.taskId === again.opened[0]!.taskId)).toHaveLength(0);
  });
});

// The author's home over two days, by shape only: when each came, whether a task or the person gave it, which
// item, which hand-overs were the same item again (by the same task, or another), and the few from outside.
describe("D1252: what is the person's own, and which task goes on", () => {
  const NOW = Date.parse("2026-12-30T07:00:00Z");
  const unit = (o: { task?: Partial<TaskCard>; shared?: boolean } = {}) =>
    createAutoTake({
      clock: new FakeClock(NOW),
      shared: () => !!o.shared,
      task: (id: string) => (id === "t1" && o.task ? ({ taskId: "t1", attention: "working", updatedAt: new Date(NOW).toISOString(), ...o.task } as TaskCard) : undefined),
    } as never);
  const on = { id: "h1", state: "on", persona: "p1" } as Helper;
  const marked = { untrusted: { from: ["web"] } } as unknown as Partial<TaskCard>;

  test("own: the person, or an unmarked task of theirs; nothing said or passed on by anybody else", () => {
    const own = (from: object, x: { helper?: Helper; outside?: string[] } = {}, o: Parameters<typeof unit>[0] = {}) => unit(o).own({ helper: x.helper ?? on, from: from as never, outside: (x.outside ?? []) as never });
    expect(own({})).toBe(true);
    expect(own({ task: "t1" }, {}, { task: {} })).toBe(true);
    expect(own({ task: "t1" }, {}, { task: marked })).toBe(false);
    expect(own({ task: "gone" })).toBe(false);
    expect(own({}, { outside: ["web"] })).toBe(false);
    expect(own({ chat: { app: "slack" } })).toBe(false);
    expect(own({ agent: "reviewer" })).toBe(false);
    expect(own({ binding: "b1" })).toBe(false);
    expect(own({}, { helper: { ...on, state: "stopped" } as Helper })).toBe(false);
    expect(own({}, {}, { shared: true })).toBe(false);
  });

  test("goes on: a task at work, or finished within three days; never a failed one, and an item isn't handed again to a marked one", () => {
    const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
    const goes = (task: Partial<TaskCard>, how: "now" | "again") => unit({ task }).goesOn("t1", how);
    expect(goes({}, "again")).toBe(true);
    expect(goes(marked, "now")).toBe(true);
    expect(goes(marked, "again")).toBe(false);
    expect(goes({ attention: "done", updatedAt: ago(2) }, "again")).toBe(true);
    expect(goes({ ...marked, attention: "done", updatedAt: ago(2) }, "again")).toBe(false);
    expect(goes({ attention: "done", updatedAt: ago(4) }, "again")).toBe(false);
    expect(goes({ attention: "failed" }, "now")).toBe(false);
  });
});

describe("D1252: what moves while the Auto takes it", () => {
  test("the task that handed it finished meanwhile: it is told on its page, not woken", async () => {
    const t = boot();
    t.task("dev1", "Fix the sign-in page");
    t.give("dev1", `Take ${REPO}#7`);
    t.report("dev1", "done");
    await t.settle();
    expect(t.opened).toHaveLength(1);
    expect(t.sent).toHaveLength(0);
    expect(t.core.log.read({ stream: "task:dev1", kinds: ["task_event"], limit: 9 }).map((e) => (e.body as Bodies["task_event"]).text).join()).toContain(`Take ${REPO}#7`);
  });

  test("called off while its computer is looked up: no task opens", async () => {
    const t = boot();
    const h = t.give(undefined, `Take ${REPO}#7`).handoff;
    await t.core.handoffs.withdraw(h.handoffId);
    await t.settle();
    expect(t.opened).toHaveLength(0);
  });

  test("a failed opening waits before the next try, whatever else is handed over; the task it left, ended since, isn't gone on with", async () => {
    const t = boot();
    Object.assign(t.fail, { next: 1, after: true });
    t.give(undefined, `Take ${REPO}#7`);
    await t.settle();
    expect(t.opened).toHaveLength(1);
    t.core.tasks.setState(t.opened[0]!.taskId, "failed", "parked");
    t.give(undefined, `Take ${REPO}#8`);
    await t.settle();
    expect(t.opened).toHaveLength(2); // #8 only
    t.clock.advance(61_000);
    await t.settle();
    expect(t.opened).toHaveLength(3);
  });
});

describe("D1252: two days of hand-overs replayed", () => {
  test("every own item is taken once, with no card and no turn; nothing lost, nothing twice; outside ones still go to the partner", async () => {
    const t = boot();
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff), seed / 0x7fffffff);
    const items = new Map<string, Set<string>>(); // own item -> words given for it
    let outside = 0;
    for (let i = 0; i < 73; i++) {
      // Busy hours and quiet ones: from seconds to an hour and a half apart.
      t.clock.advance(Math.round(rnd() < 0.3 ? rnd() * 60_000 : rnd() * 90 * 60_000));
      const giver = `g${i}`;
      const word = `word-${i}.`;
      if (i % 12 === 5) {
        outside++;
        t.task(giver, `Marked ${i}`, { untrusted: { from: ["agent"] } });
        t.give(giver, `take ${REPO}#${900 + i}: ${word}`);
      } else {
        const known = [...items.keys()];
        const same = known.length && rnd() < 0.3 ? known[Math.floor(rnd() * known.length)]! : `${REPO}#${i}`;
        const byPerson = rnd() < 0.15;
        if (!byPerson) t.task(giver, `Work ${i}`);
        t.give(byPerson ? undefined : giver, `take ${same}: ${word}`);
        items.set(same, (items.get(same) ?? new Set()).add(word));
      }
      // Two at once, now and then; else it settles, and some tasks finish meanwhile.
      if (rnd() < 0.85) await t.settle();
      if (rnd() < 0.4) {
        const h = t.core.handoffs.open().find((x) => x.own && x.taskId);
        if (h) t.report(h.taskId!, "done"), await t.core.handoffs.finishForTask(h.taskId!, "done", { say: false });
      }
    }
    await t.settle();
    expect(t.cards()).toBe(0);
    expect(t.wakes()).toBe(outside);
    const own = t.core.handoffs.ofHelper(HELPER).filter((h) => h.own);
    expect(own.filter((h) => !h.taskId)).toHaveLength(0);
    for (const [ref, words] of items) {
      const takers = new Set(own.filter((h) => h.item.ref === ref).map((h) => h.taskId));
      expect({ ref, takers: takers.size }).toEqual({ ref, takers: 1 });
      const id = [...takers][0]!;
      const heard = [t.opened.find((o) => o.taskId === id)!.brief, ...t.sent.filter((s) => s.taskId === id).map((s) => s.text)].join("\n");
      for (const w of words) expect(heard).toContain(w);
    }
    expect(t.opened).toHaveLength(items.size);
  });
});
