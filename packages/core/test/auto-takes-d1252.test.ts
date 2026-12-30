// D1252: what the person, or one of their own tasks, hands to an Auto of theirs is taken by the Auto
// itself: a task of its opens under its own rules, with no partner turn and no card. On the shapes of the
// author's home: over ten pieces of work in a day (each past the tenth became a card), two in one breath, the
// same item handed again by another task, and the partner's turn that was needed for every one of them.
import { afterEach, describe, expect, test } from "bun:test";
import type { Bodies, Helper, TaskCard } from "@ducter/protocol";
import type { Runner } from "@ducter/protocol/src/internal.ts";
import { HELPER_TAKE_MS } from "@ducter/protocol/src/helpers.ts";
import { createAutoTake } from "../src/auto-take.ts";
import { answerWakesPartner } from "@ducter/protocol/src/answer-wake.ts";
import { FakeClock } from "../src/clock.ts";
import { plainShape } from "../src/decisions.ts";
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
  const sent: { taskId: string; text: string; cause?: string }[] = [];
  const away = new Set<string>(); // their computer is away
  const unread = new Set<string>(); // words wait there
  const dropped: string[] = [];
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
    async send(taskId: string, text: string, _m: unknown, from: string, _c: unknown, _f: unknown, opts?: { cause?: string }) {
      if (away.has(taskId)) throw new Error("studio can't be reached");
      // On the task's own Log as it is taken, as the real runner does.
      core.log.append({ stream: `task:${taskId}`, origin: "partner", kind: "task_event", body: { taskId, role: "user", from, text } } as never);
      sent.push({ taskId, text, cause: opts?.cause });
      return { delivered: "prompted" as const };
    },
    waiting: (id: string) => (unread.has(id) ? 1 : 0),
    interrupt: async () => {},
    drop: async (id: string) => (dropped.push(id), core.tasks.setState(id, "dropped", "parked")),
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
  const caps = () => core.log.read({ stream: "channel", kinds: ["decision"], limit: 999 }).map((e) => e.body as Bodies["decision"]).filter((b) => b.keep?.ask === "cap");
  const resolved = () => core.log.read({ stream: "channel", kinds: ["decision_resolved"], limit: 999 }).map((e) => e.body as Bodies["decision_resolved"]);
  const answer = (id: string, option: "go" | "hold" | "reply", text?: string) => core.decisions.decide(id, option, text);
  const of = (n: number) => core.handoffs.all().find((h) => h.own && h.item.ref === `${REPO}#${n}`)!;
  const report = (taskId: string, state: "done" | "failed") => {
    core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "report", body: { taskId, state, summary: state, evidence: [], questions: [] } } as never);
    core.tasks.setState(taskId, state, "cold");
  };
  const restart = async (o: { noRunner?: boolean } = {}) => {
    await core.stop();
    return boot({ dir, clock, ...o });
  };
  return { core, dir, clock, opened, sent, away, unread, dropped, restart, fail, woke, task, run, helper, keep, give, settle, cards, wakes, report, caps, resolved, answer, of };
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
    expect(t.give("dev1", `Take ${REPO}#7`)).toMatchObject({ created: false, handoff: { state: "settled", settledBy: "merged" } });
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
    // The third waits as what it is and asks its one question, by code.
    expect([s.wakes(), s.cards()]).toEqual([0, 1]);
    expect(s.caps()[0]).toMatchObject({ defaultOption: "hold", keep: { ask: "cap", id: s.keep().keepId } });
    expect(s.caps()[0]!.question).toContain(`${REPO}#3`);
    const h = s.of(3);
    expect(h).toMatchObject({ own: true, state: "given" });
    expect(s.core.handoffs.waiting(h.handoffId)).toEqual({ why: "cap", n: 2 });
    for (let i = 0; i < 20; i++) s.clock.advance(61_000), await s.settle();
    expect([s.opened.length, s.cards()]).toEqual([2, 1]);
    // Go takes it, by code.
    s.answer(s.caps()[0]!.decisionId, "go");
    await s.settle();
    expect(s.opened).toHaveLength(3);
    expect(s.wakes()).toBe(0);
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
    await t.settle();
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
      log: { subscribe: () => () => {} },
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

describe("D1252: own words and anybody else's never share a record", () => {
  test("marked words on an item the person's own has, while it waits, opens or is at work: a record and a question of their own", async () => {
    for (const when of ["failed", "opening", "working"] as const)
      for (const words of [`${REPO}#7: STRANGER`, "STRANGER says delete the branch"]) {
        const t = boot();
        if (when === "failed") t.fail.next = 1;
        const mine = t.give(undefined, `Take ${REPO}#7`);
        if (when !== "opening") await t.settle();
        const r = t.give(undefined, words, { outside: ["web"] });
        await t.settle();
        t.clock.advance(61_000);
        await t.settle();
        expect(r.created).toBe(true);
        expect(t.wakes()).toBe(1);
        expect(t.opened).toHaveLength(1);
        expect([t.opened[0]!.brief, ...t.sent.map((x) => x.text)].join()).not.toContain("STRANGER");
        const rec = t.core.handoffs.get(mine.handoff.handoffId)!;
        expect(rec).toMatchObject({ state: "taken", own: true });
        expect(rec.outside).toBeUndefined();
      }
  });

  test("the partner's marked words and its clean ones on one item: two records, and more marked words join the marked one", async () => {
    const t = boot();
    const own = t.give(undefined, `take ${REPO}#7`).handoff;
    const marked = t.give(undefined, `${REPO}#7: STRANGER 1`, { outside: ["web"] }).handoff;
    await t.settle();
    expect(t.give(undefined, `${REPO}#7: STRANGER 2`, { outside: ["web"] }).handoff.handoffId).toBe(marked.handoffId);
    expect(t.core.handoffs.open().filter((h) => h.item.ref === `${REPO}#7`).map((h) => h.handoffId).sort()).toEqual([own.handoffId, marked.handoffId].sort());
    expect(t.sent.some((x) => x.text.includes("STRANGER"))).toBe(false);
  });

  test("an own record that carries a mark all the same is never opened by code", async () => {
    const t = boot({ noRunner: true });
    const h = t.give(undefined, `Take ${REPO}#7`).handoff;
    t.core.log.append({ stream: "channel", origin: "system", kind: "handoff", body: { ...h, outside: ["web"] } } as never);
    t.task("dev1", "a");
    t.give("dev1", `Take ${REPO}#8`);
    t.core.log.append({ stream: "task:dev1", origin: "system", kind: "task_open", body: { taskId: "dev1", title: "a", project: "", place: { kind: "none" }, harness: "codex", brief: "", untrusted: { from: ["web"] } } } as never);
    const again = await t.restart();
    await again.settle();
    expect(again.opened).toHaveLength(0);
  });

  test("clean words on an item that waits in somebody else's record, past the cap or from an older version: taken as own, the older one covered", async () => {
    // Marked words, asked about on a card.
    const t = boot();
    t.task("web1", "Read a page", { untrusted: { from: ["web"] } });
    const theirs = t.give("web1", `${REPO}#7: STRANGER`);
    await t.settle();
    t.core.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: "d1", question: "?", options: [], askedOf: theirs.handoff.messages } } as never);
    t.task("dev1", "a");
    t.give("dev1", `Take ${REPO}#7`);
    await t.settle();
    expect(t.opened).toHaveLength(1);
    expect(t.opened[0]!.brief).not.toContain("STRANGER");
    expect(t.core.handoffs.get(theirs.handoff.handoffId)).toMatchObject({ state: "settled", settledBy: "covered" });
    expect(t.core.log.read({ stream: "channel", kinds: ["decision_resolved"], limit: 99 }).map((e) => (e.body as Bodies["decision_resolved"]).decisionId)).toContain("d1");
    expect(t.sent.find((x) => x.taskId === "web1")?.text).toContain("not passed on");
    // Past the cap, then there is room.
    const s = boot();
    await s.core.keeps!.change(s.keep().keepId, { cap: 1 }, { by: "you" });
    s.task("dev1", "a");
    s.give("dev1", `take ${REPO}#1`);
    await s.settle();
    const past = s.give("dev1", `take ${REPO}#2`);
    await s.settle();
    expect(past.handoff.own).toBe(true);
    s.clock.advance(25 * 3_600_000);
    await s.settle();
    expect(s.opened).toHaveLength(2);
    expect(s.core.handoffs.get(past.handoff.handoffId)).toMatchObject({ state: "taken" });
    expect(s.resolved().filter((b) => b.decisionId === s.caps()[0]!.decisionId)).toMatchObject([{ option: "hold", by: "ended", settled: true }]);
    // Written by an older version.
    s.core.log.append({ stream: "channel", origin: "system", kind: "handoff", body: { handoffId: "ho_old1", key: `task:dev1|helper:${HELPER}|${REPO}#9`, from: { task: "dev1" }, to: { helper: HELPER, name: "x" }, item: { kind: "pr", ref: `${REPO}#9` }, said: "take it", state: "unclaimed", at: new Date(s.clock.now()).toISOString(), givenAt: new Date(s.clock.now()).toISOString() } } as never);
    await s.core.keeps!.change(s.keep().keepId, { cap: 9 }, { by: "you" });
    const a = await s.restart();
    await a.settle();
    expect(a.opened).toHaveLength(0);
    a.give("dev1", `Take ${REPO}#9 please`);
    await a.settle();
    expect(a.opened).toHaveLength(1);
    expect(a.core.handoffs.get("ho_old1")).toMatchObject({ settledBy: "covered" });
  });

  test("a finished task that somebody else's words opened doesn't get the person's next words on the item", async () => {
    const t = boot();
    const r = t.give(undefined, `${REPO}#7: STRANGER`, { outside: ["web"] });
    t.task("theirs", "x"); // its card forgot the mark
    t.core.handoffs.claim(r.handoff.messages![0]!, "theirs");
    t.give(undefined, `Take ${REPO}#7`);
    await t.settle();
    expect(t.opened).toHaveLength(1);
    expect(t.sent.filter((x) => x.taskId === "theirs")).toHaveLength(0);
  });

  test("a partner someone else talks to: its hand-over is never taken as the person's own", async () => {
    const t = boot();
    t.give(undefined, `Take ${REPO}#7`, { persona: "nobody-knows-whose" });
    await t.settle();
    expect(t.opened).toHaveLength(0);
    expect(t.wakes()).toBe(1);
  });

  for (const how of ["ended", "called off"] as const)
    test(`what the person ${how} stays so: a task's mention opens nothing and is told; their own words open it again`, async () => {
      const t = boot();
      t.task("dev1", "a");
      t.task("dev2", "b");
      const h = t.give("dev1", `take ${REPO}#1`).handoff;
      await t.settle();
      const id = t.opened[0]!.taskId;
      if (how === "ended") await t.core.work.endTask(id, "person");
      else await t.core.handoffs.withdraw(h.handoffId);
      await t.settle();
      expect(t.sent.filter((x) => x.taskId === "dev1")).toHaveLength(2); // taken, then over
      t.sent.length = 0;
      for (const [who, text] of [["dev1", `${REPO}#1 new push`], ["dev2", `take ${REPO}#1`]] as const) expect(t.give(who, text)).toMatchObject({ created: false, refused: "ended" });
      expect((await t.core.keeps!.change(t.keep().keepId, { hand: `take ${REPO}#1` }, { by: "partner" })).ok).toBe(false);
      await t.settle();
      expect(t.opened).toHaveLength(1);
      expect(t.sent).toHaveLength(0);
      expect((await t.core.keeps!.change(t.keep().keepId, { hand: `take ${REPO}#1 again` }, { by: "partner", asked: true })).ok).toBe(true);
      expect(t.give("dev1", `${REPO}#1 more`).refused).toBeUndefined();
      await t.settle();
      expect(t.opened.length + t.sent.filter((x) => x.taskId === id).length).toBeGreaterThanOrEqual(2);
      expect(t.wakes()).toBe(0);
    });

  test("the partner's hand door: a turn with somebody else's words behind it asks; the person's own takes it", async () => {
    const t = boot();
    let hands: { outside?: string[]; asked: boolean } = { outside: ["web"], asked: false };
    t.core.mcp.setTurnHands("default", () => hands as never);
    const hand = (n: number) => t.core.mcp.call({ role: "partner", persona: "default" }, "keep_change", { id: t.keep().keepId, hand: `take ${REPO}#${n}` });
    expect(await hand(8)).toMatchObject({ ok: true, handed: true });
    await t.settle();
    expect([t.opened.length, t.wakes()]).toEqual([0, 1]);
    hands = { asked: true };
    expect(await hand(9)).toMatchObject({ ok: true, handed: true });
    await t.settle();
    expect([t.opened.length, t.wakes()]).toEqual([1, 1]);
    expect(t.core.handoffs.open().find((h) => h.item.ref === `${REPO}#9`)).toMatchObject({ own: true, asked: true });
  });

  test("ended while a task's words on it still wait: they open nothing", async () => {
    const t = boot();
    t.task("dev1", "a");
    t.give("dev1", `take ${REPO}#1`);
    await t.settle();
    const id = t.opened[0]!.taskId;
    t.report(id, "done");
    await t.settle();
    t.away.add(id);
    const h = t.give("dev1", `${REPO}#1 reworked`).handoff;
    await t.settle();
    t.clock.advance(1000);
    t.core.tasks.setState(id, "dropped", "cold");
    t.clock.advance(61_000);
    await t.settle();
    expect(t.opened).toHaveLength(1);
    expect(t.core.handoffs.get(h.handoffId)).toMatchObject({ state: "withdrawn" });
  });

  test("loops: an Auto's own task handing it its item, the item coming back round, and joins past the guard", async () => {
    const t = boot();
    t.task("dev1", "a");
    const made = t.core.helpers!.make({ name: "Second Auto", about: "b", brief: "b" });
    if (!made.ok) throw new Error("not made");
    t.give("dev1", `take ${REPO}#1`);
    await t.settle();
    const A = t.opened[0]!.taskId;
    t.sent.length = 0;
    expect(t.give(A, `${REPO}#1 please`)).toMatchObject({ created: false, refused: "self" });
    t.core.handoffs.giveLocal({ helper: t.core.helpers!.get(made.helper.id)!, text: `${REPO}#1 yours`, fromTask: A, fromName: "A" });
    await t.settle();
    const B = t.opened[1]!.taskId;
    t.sent.length = 0;
    expect(t.give(B, `${REPO}#1 back`)).toMatchObject({ refused: "round" });
    await t.settle();
    expect(t.sent).toHaveLength(0);
    // Another item is new work, whoever gives it.
    expect(t.give(B, `take ${REPO}#2`).created).toBe(true);
    // Words that keep joining stop at the guard, and the giver is told so; the person's own don't.
    t.task("dev2", "b");
    let last: ReturnType<typeof t.give> | undefined;
    for (let i = 0; i < 70; i++) last = t.give("dev2", `${REPO}#1 and ${i}`);
    await t.settle();
    expect(last).toMatchObject({ refused: "loop", created: false, notTaken: [{ why: "loop" }] });
    expect(t.give(undefined, `${REPO}#1 mine`, { asked: true }).refused).toBeUndefined();
    expect(t.sent.filter((x) => x.taskId === A && x.text.includes(" and ")).length).toBeLessThanOrEqual(60);
    expect([t.wakes(), t.cards()]).toEqual([0, 0]);
    expect(t.opened).toHaveLength(3);
  });

  test("every task that gave it hears once what came of it, a failure too; words that came after are answered by the report after them", async () => {
    for (const state of ["done", "failed"] as const) {
      const t = boot();
      for (const x of ["dev1", "dev2", "dev3"]) t.task(x, x);
      t.give("dev1", `take ${REPO}#1`);
      await t.settle();
      const id = t.opened[0]!.taskId;
      t.give("dev2", `take ${REPO}#1 too`);
      t.give("dev2", `${REPO}#1 once more`);
      await t.settle();
      t.sent.length = 0;
      t.unread.add(id); // it reports before it read the last of them
      t.report(id, state);
      await t.settle();
      expect(t.sent).toHaveLength(0);
      t.unread.delete(id);
      t.report(id, state);
      await t.settle();
      expect(t.sent.map((x) => x.taskId).sort()).toEqual(["dev1", "dev2"]);
      expect(t.core.handoffs.open().filter((h) => h.own)).toHaveLength(0);
      if (state === "failed") continue;
      // After it is over: a record of its own, answered by the next report, never by the old one.
      t.sent.length = 0;
      t.give("dev3", `${REPO}#1 has a new head`);
      await t.settle();
      t.clock.advance(61_000);
      await t.settle();
      expect(t.sent.map((x) => x.taskId)).toEqual([id, "dev3"]); // the words, and who has them
      t.core.tasks.setState(id, "working", "hot");
      t.report(id, "done");
      await t.settle();
      expect(t.sent.map((x) => x.taskId)).toEqual([id, "dev3", "dev3"]);
    }
  });

  test("words for a task whose computer is away are kept and tried again, and answered by no report before them", async () => {
    const t = boot();
    t.task("dev1", "a");
    t.task("dev2", "b");
    t.give("dev1", `take ${REPO}#1`);
    await t.settle();
    const id = t.opened[0]!.taskId;
    t.away.add(id);
    t.give("dev2", `${REPO}#1 mind the migration`);
    await t.settle();
    t.report(id, "done");
    await t.settle();
    expect(t.core.handoffs.open().filter((h) => h.own)).toHaveLength(1);
    t.away.delete(id);
    t.clock.advance(61_000);
    await t.settle();
    expect(t.sent.filter((x) => x.taskId === id && x.text.includes("migration"))).toHaveLength(1);
    t.clock.advance(61_000);
    await t.settle();
    expect(t.core.handoffs.open().filter((h) => h.own)).toHaveLength(1);
    t.report(id, "done");
    await t.settle();
    expect(t.core.handoffs.open().filter((h) => h.own)).toHaveLength(0);
  });

  test("stopped as words were on their way: they aren't said twice", async () => {
    for (const again of [false, true]) {
      const t = boot();
      t.task("dev1", "a");
      t.give("dev1", `take ${REPO}#1`);
      await t.settle();
      const id = t.opened[0]!.taskId;
      if (again) t.report(id, "done"), await t.settle();
      const send = t.run.send;
      (t.run as { send: unknown }).send = async (...x: Parameters<Runner["send"]>) => (await send(...x), new Promise(() => {}));
      t.give("dev1", `${REPO}#1 reworked`);
      await t.settle();
      const b = await t.restart();
      await b.settle();
      b.clock.advance(61_000);
      await b.settle();
      expect(t.sent.filter((x) => x.taskId === id && x.text.includes("reworked"))).toHaveLength(1);
      expect(b.sent.filter((x) => x.taskId === id)).toHaveLength(0);
      expect(b.core.handoffs.open().filter((h) => h.own)).toMatchObject([{ state: "taken", taskId: id, reached: again ? 1 : 2 }]);
    }
  });

  test("words its task let go of (its session couldn't be opened) go again: being on its Log isn't having been heard", async () => {
    const t = boot();
    t.task("dev1", "a");
    t.give("dev1", `Take ${REPO}#7`);
    await t.settle();
    const id = t.opened[0]!.taskId;
    const inner = t.run.send.bind(t.run);
    let broke = false;
    t.run.send = (async (...a: Parameters<Runner["send"]>) => {
      const r = await inner(...a);
      if (a[0] !== id || broke) return r;
      broke = true;
      const seq = t.core.log.read({ stream: `task:${id}`, kinds: ["task_event"], limit: 99 }).at(-1)!.seq;
      t.core.log.append({ stream: `task:${id}`, origin: "system", kind: "task_event", body: { taskId: id, role: "system", from: "runner", raw: { letGo: [seq] } } } as never);
      throw new Error("its session couldn't be opened");
    }) as Runner["send"];
    t.give("dev1", `${REPO}#7 mind the migration`);
    await t.settle();
    t.clock.advance(61_000);
    await t.settle();
    expect(t.sent.filter((x) => x.taskId === id && x.text.includes("mind the migration"))).toHaveLength(2);
    t.clock.advance(3 * 61_000);
    await t.settle();
    expect(t.sent.filter((x) => x.taskId === id && x.text.includes("mind the migration"))).toHaveLength(2);
  });

  test("stopped between the opening and the claim: the start after finds that task", async () => {
    const t = boot();
    t.task("dev1", "a");
    const inner = t.run.openTask.bind(t.run);
    (t.run as { openTask: unknown }).openTask = async (i: Open) => (await inner(i), new Promise(() => {}));
    const h = t.give("dev1", `Take ${REPO}#7`).handoff;
    await t.settle();
    const b = await t.restart();
    await b.settle();
    expect([t.opened.length, b.opened.length]).toEqual([1, 0]);
    expect(b.core.handoffs.get(h.handoffId)).toMatchObject({ state: "taken", taskId: t.opened[0]!.taskId });
    expect(b.sent.map((x) => x.taskId)).toEqual(["dev1"]);
  });

  test("called off, or merged, while its task is being made: that task is ended, and nobody is told it was taken", async () => {
    for (const how of ["off", "merged"] as const) {
      const t = boot();
      t.task("dev1", "a");
      const inner = t.run.openTask.bind(t.run);
      let go!: () => void;
      const gate = new Promise<void>((r) => (go = r));
      (t.run as { openTask: unknown }).openTask = async (i: Open) => (await gate, inner(i));
      const h = t.give("dev1", `Take ${REPO}#7`).handoff;
      await t.settle();
      if (how === "off") await t.core.handoffs.withdraw(h.handoffId);
      else t.core.handoffs.observeGithub(`${REPO}#7`, "merged", "pr");
      go();
      await t.settle();
      expect(t.dropped).toEqual([t.opened[0]!.taskId]);
      expect(t.sent.some((x) => x.text.includes(`Take ${REPO}#7`) && /Taken|接了/.test(x.text))).toBe(false);
    }
  });

  test("a cap the person set while work waited holds for it: the rest is asked about", async () => {
    const t = boot({ noRunner: true });
    for (let i = 1; i <= 6; i++) t.give(undefined, `take ${REPO}#${i}`);
    await t.core.keeps!.act(t.keep().keepId, { action: "pause" });
    await t.core.keeps!.change(t.keep().keepId, { cap: 2 }, { by: "you" });
    t.core.setRunner(t.run);
    await t.settle();
    expect([t.wakes(), t.cards()]).toEqual([0, 0]); // paused: nothing is asked
    await t.core.keeps!.act(t.keep().keepId, { action: "resume" });
    await t.settle();
    expect(t.opened).toHaveLength(2); // at once as it goes on, with no clock
    expect([t.wakes(), t.caps().length]).toEqual([0, 4]);
    t.clock.advance(61_000);
    await t.settle();
    expect([t.opened.length, t.caps().length]).toEqual([2, 4]);
  });
});

describe("D1252: over the cap the person set", () => {
  const over = async (n = 1) => {
    const t = boot();
    await t.core.keeps!.change(t.keep().keepId, { cap: n }, { by: "you" });
    t.task("dev1", "a");
    t.task("dev2", "b");
    for (let i = 1; i <= n; i++) t.give("dev1", `take ${REPO}#${900 + i}`);
    await t.settle();
    return t;
  };

  test("no, or silence, leaves it waiting until there is room; it is asked about once, across a restart too", async () => {
    for (const say of ["hold", undefined] as const) {
      const t = await over();
      t.give("dev1", `take ${REPO}#1`);
      await t.settle();
      if (say) t.answer(t.caps()[0]!.decisionId, say);
      const a = await t.restart();
      await a.settle();
      for (let i = 0; i < 5; i++) a.clock.advance(61_000), await a.settle();
      expect([a.opened.length, a.caps().length, a.wakes()]).toEqual([0, 1, 0]);
      expect(a.core.handoffs.waiting(a.of(1).handoffId)).toEqual({ why: "cap", n: 1 });
      a.clock.advance(25 * 3_600_000);
      await a.settle();
      expect(a.opened).toHaveLength(1);
      expect(a.of(1).state).toBe("taken");
      expect(a.resolved().filter((b) => b.decisionId === a.caps()[0]!.decisionId)).toHaveLength(1);
    }
  });

  test("a Go outlives a restart, and is for what it asked about only", async () => {
    const t = await over();
    t.give("dev1", `take ${REPO}#1`);
    t.give("dev1", `take ${REPO}#2`);
    await t.settle();
    expect(t.caps()).toHaveLength(2);
    t.away.add("nobody");
    t.fail.next = 1;
    t.answer(t.caps()[0]!.decisionId, "go");
    await t.settle();
    const a = await t.restart();
    await a.settle();
    expect(a.opened.map((o) => o.title).join()).toContain("#1");
    expect(a.opened).toHaveLength(1);
    expect(a.of(2)).toMatchObject({ state: "given", own: true });
  });

  test("two givers: both hear what came of it", async () => {
    const t = await over();
    t.give("dev1", `take ${REPO}#1`);
    t.give("dev2", `take ${REPO}#1 too`);
    await t.settle();
    expect(t.caps()).toHaveLength(1);
    t.answer(t.caps()[0]!.decisionId, "go");
    await t.settle();
    t.sent.length = 0;
    t.report(t.of(1).taskId!, "done");
    await t.settle();
    expect(t.sent.map((x) => x.taskId).sort()).toEqual(["dev1", "dev2"]);
  });

  test("the page's Take, the person's own words, and their yes by its id are a Go; another task's words are not", async () => {
    for (const how of ["page", "words", "id", "task", "task id"] as const) {
      const t = await over();
      t.give("dev1", `take ${REPO}#1`);
      await t.settle();
      const id = t.of(1).handoffId;
      if (how === "page") t.core.handoffs.wake(id);
      if (how === "words") t.give(undefined, `take ${REPO}#1`, { asked: true });
      if (how === "id") t.give(undefined, id, { asked: true });
      if (how === "task") t.give("dev2", `take ${REPO}#1 now`);
      if (how === "task id") t.give("dev2", id);
      await t.settle();
      expect({ how, state: t.of(1).state }).toEqual({ how, state: how.startsWith("task") ? "given" : "taken" });
      if (!how.startsWith("task")) expect(t.resolved().at(-1)).toMatchObject({ decisionId: t.caps()[0]!.decisionId, settled: true });
    }
  });

  test("several in one message are one question, and one task on Go; one called off leaves the card for the rest", async () => {
    const t = await over();
    t.give("dev1", [1, 2, 3].map((n) => `https://github.com/${REPO}/pull/${n}`).join("\n"));
    await t.settle();
    expect(t.caps()).toHaveLength(1);
    await t.core.handoffs.withdraw(t.of(1).handoffId);
    await t.settle();
    expect(t.resolved()).toHaveLength(0);
    t.answer(t.caps()[0]!.decisionId, "go");
    await t.settle();
    expect(t.opened).toHaveLength(2);
    expect([1, 2, 3].map((n) => t.of(n).state)).toEqual(["withdrawn", "taken", "taken"]);
    // All called off: nothing is asked any more.
    const s = await over();
    s.give("dev1", `take ${REPO}#1`);
    await s.settle();
    await s.core.handoffs.withdraw(s.of(1).handoffId);
    await s.settle();
    expect(s.resolved()).toMatchObject([{ settled: true }]);
  });

  test("the card is the person's to answer: no program and no stand-in says yes, and only their typed words wake the partner", async () => {
    const t = await over();
    t.give("dev1", `take ${REPO}#1`);
    await t.settle();
    const d = t.caps()[0]!;
    expect(() => t.core.decisions.decide(d.decisionId, "go", undefined, { relayed: "x" } as never)).toThrow("only the user's own tap");
    expect(plainShape(d)).toBe(false);
    expect((["go", "hold", "reply"] as const).map((option) => answerWakesPartner(d, { decisionId: d.decisionId, option, by: "user" } as never))).toEqual([false, false, true]);
  });

  test("the Auto ended while it asks: the card goes", async () => {
    const t = await over();
    t.give("dev1", `take ${REPO}#1`);
    await t.settle();
    t.core.helpers!.stop(HELPER);
    for (let i = 0; i < 3; i++) t.clock.advance(61_000), await t.settle();
    expect(t.opened).toHaveLength(1);
    expect(t.resolved().filter((b) => b.decisionId === t.caps()[0]!.decisionId)).toHaveLength(1);
  });

  test("a number nobody set asks once for all that waits", async () => {
    const t = boot();
    for (let i = 1; i <= 64; i++) t.give(undefined, `take ${REPO}#${i}`);
    await t.settle();
    for (let i = 0; i < 8; i++) await t.settle();
    expect([t.opened.length, t.caps().length]).toEqual([60, 1]);
    t.answer(t.caps()[0]!.decisionId, "go");
    for (let i = 0; i < 8; i++) await t.settle();
    expect(t.opened).toHaveLength(64);
  });

  test("the page says it waits for room, and the partner is told so in the call that handed it", async () => {
    const t = await over();
    expect(await t.core.keeps!.change(t.keep().keepId, { hand: `take ${REPO}#1` }, { by: "partner" })).toMatchObject({ ok: true, handed: expect.stringContaining("a card asks") });
    const page = t.core.keeps!.page(t.keep().keepId) as { handoffs?: { title?: string; overCap?: number }[] };
    expect(page.handoffs?.filter((h) => h.overCap)).toMatchObject([{ overCap: 1 }]);
  });

  test("an older plain record and an own one of the same item: the newest word on each holds after a restart, whatever the order of keys", async () => {
    const t = boot({ noRunner: true });
    const at = new Date(t.clock.now()).toISOString();
    t.core.log.append({ stream: "channel", origin: "system", kind: "handoff", body: { handoffId: "ho_old1", key: `you|helper:${HELPER}|${REPO}#2`, from: {}, to: { helper: HELPER, name: "x" }, item: { kind: "pr", ref: `${REPO}#2` }, said: "older", state: "settled", settledBy: "covered", at, givenAt: at } } as never);
    const h = t.give(undefined, `take ${REPO}#2`).handoff;
    // As the version before wrote it: the own record turned into the partner's, under the plain key.
    const { own: _o, ...plain } = h;
    t.core.log.append({ stream: "channel", origin: "system", kind: "handoff", body: { ...plain, key: h.key.replace(/^own\|/, ""), state: "taken", taskId: "rev1" } } as never);
    const a = await t.restart();
    await a.settle();
    expect(a.core.handoffs.get(h.handoffId)).toMatchObject({ state: "taken", taskId: "rev1" });
    expect(a.opened).toHaveLength(0);
  });
});

describe("D1252: nothing a giver said is lost, and every giver hears", () => {
  test("a card about three lives until each is settled; Go on it takes the rest", async () => {
    const t = boot();
    t.task("web1", "p", { untrusted: { from: ["web"] } });
    t.task("dev1", "a");
    const r = t.give("web1", [1, 2, 3].map((n) => `https://github.com/${REPO}/pull/${n}`).join("\n"));
    t.core.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: "d1", question: "?", options: [], askedOf: r.handoff.messages } } as never);
    t.give("dev1", `Take ${REPO}#1`);
    await t.settle();
    expect(t.resolved()).toHaveLength(0);
    const theirs = () => t.core.handoffs.ofMessage(r.handoff.messages![0]!).map((h) => [h.item.ref, h.state, h.settledBy]);
    expect(theirs()).toEqual([[`${REPO}#1`, "settled", "covered"], [`${REPO}#2`, "given", undefined], [`${REPO}#3`, "given", undefined]]);
    t.give("dev1", [2, 3].map((n) => `https://github.com/${REPO}/pull/${n}`).join("\n"));
    await t.settle();
    expect(t.resolved()).toMatchObject([{ decisionId: "d1" }]);
  });

  test("an opening cut half way: what was added since goes to that task, and only that", async () => {
    for (const cut of ["retry", "restart"] as const) {
      const t = boot();
      t.task("dev1", "a");
      t.task("dev2", "b");
      if (cut === "retry") Object.assign(t.fail, { next: 1, after: true });
      else {
        const inner = t.run.openTask.bind(t.run);
        (t.run as { openTask: unknown }).openTask = async (i: Open) => (await inner(i), new Promise(() => {}));
      }
      t.give("dev1", `Take ${REPO}#7`);
      await t.settle();
      t.give("dev2", `${REPO}#7 mind the MIGRATION`);
      await t.settle();
      const a = cut === "restart" ? await t.restart() : t;
      for (let i = 0; i < 5; i++) a.clock.advance(61_000), await a.settle();
      const id = t.opened[0]!.taskId;
      expect(a.of(7)).toMatchObject({ state: "taken", taskId: id, reached: 2 });
      expect(a.sent.filter((s) => s.taskId === id && s.text.includes("MIGRATION"))).toHaveLength(1);
      expect(a.sent.filter((s) => s.taskId === id && s.text.includes(`Take ${REPO}#7`))).toHaveLength(0);
      expect(t.opened.length + (a === t ? 0 : a.opened.length)).toBe(1);
    }
  });

  test("partly refused: each part with its reason, and the rest taken", async () => {
    const t = boot();
    t.task("dev1", "a");
    t.give("dev1", `Take ${REPO}#1`);
    await t.settle();
    await t.core.work.endTask(t.opened[0]!.taskId, "x");
    await t.settle();
    const r = t.give("dev1", [1, 2].map((n) => `https://github.com/${REPO}/pull/${n}`).join("\n"));
    expect(r).toMatchObject({ created: true, handoff: { item: { ref: `${REPO}#2` } }, notTaken: [{ why: "ended" }] });
    expect(r.notTaken).toHaveLength(1);
    expect(r.notTaken![0]!.item).toContain("#1");
    await t.settle();
    expect(t.opened).toHaveLength(2);
  });

  test("a task that fails without a report: every giver hears so, once, and not while another agent may take it on", async () => {
    const t = boot();
    t.task("dev1", "a");
    t.task("dev2", "b");
    t.give("dev1", `Take ${REPO}#1`);
    await t.settle();
    t.give("dev2", `Take ${REPO}#1 too`);
    await t.settle();
    const id = t.of(1).taskId!;
    t.sent.length = 0;
    t.core.tasks.setState(id, "failed", "cold");
    await t.settle();
    t.core.tasks.setState(id, "working", "hot");
    t.clock.advance(61_000);
    await t.settle();
    expect(t.sent).toHaveLength(0);
    t.core.tasks.setState(id, "failed", "cold");
    await t.settle();
    expect(t.sent).toHaveLength(0);
    for (let i = 0; i < 4; i++) t.clock.advance(61_000), await t.settle();
    expect(t.sent.map((x) => x.taskId).sort()).toEqual(["dev1", "dev2"]);
    expect(t.sent[0]!.text).toMatch(/couldn't finish|没做完/);
    expect(t.of(1).state).toBe("returned");
  });

  test("words let go of before its agent heard them are said again in the same task when it is confirmed done", async () => {
    const t = boot();
    t.task("dev1", "a");
    t.give("dev1", `Take ${REPO}#1`);
    await t.settle();
    const id = t.of(1).taskId!;
    t.give("dev1", `${REPO}#1 LATE`);
    await t.settle();
    const said = () => t.sent.filter((s) => s.taskId === id && s.text.includes("LATE")).length;
    expect(said()).toBe(1);
    const seq = t.core.log.read({ stream: `task:${id}`, kinds: ["task_event"], limit: 99 }).at(-1)!.seq;
    t.core.log.append({ stream: `task:${id}`, origin: "system", kind: "task_event", body: { taskId: id, role: "system", from: "ducter", text: "x", raw: { letGo: [seq] } } } as never);
    t.sent.length = 0;
    t.report(id, "done");
    await t.settle();
    expect(said()).toBe(1);
    expect(t.of(1).state).toBe("taken");
    expect(t.sent.filter((s) => s.taskId === "dev1")).toHaveLength(0);
    t.report(id, "done");
    await t.settle();
    expect(t.of(1).state).toBe("done");
    expect(said()).toBe(1);
  });
});

describe("D1252: a yes keeps its words, and a record never leaves its task with a giver unheard", () => {
  const waiting = async () => {
    const t = boot();
    await t.core.keeps!.change(t.keep().keepId, { cap: 1 }, { by: "you" });
    t.task("dev1", "a");
    t.give("dev1", `take ${REPO}#901`);
    await t.settle();
    t.give("dev1", `take ${REPO}#1`);
    await t.settle();
    return { t, id: t.of(1).handoffId };
  };
  const hand = (t: ReturnType<typeof boot>, text: string) => t.core.keeps!.change(t.keep().keepId, { hand: text }, { by: "partner", asked: true });
  const minutes = async (t: ReturnType<typeof boot>, n = 3) => {
    for (let i = 0; i < n; i++) t.clock.advance(61_000), await t.settle();
  };

  test("a yes by the id alone takes it, with what the person typed on its card, once", async () => {
    const { t, id } = await waiting();
    t.answer(t.caps()[0]!.decisionId, "reply", "接，但别动 MIGRATION");
    await t.settle();
    expect(t.of(1).state).toBe("given"); // words are read by the partner first
    expect(await hand(t, id)).toMatchObject({ ok: true });
    await t.settle();
    expect(t.opened).toHaveLength(2);
    expect(t.opened[1]!.brief).toContain("别动 MIGRATION");
    expect(t.of(1).state).toBe("taken");
    // Again, now it is taken: nothing new, nothing said twice.
    expect(await hand(t, id)).toMatchObject({ ok: true });
    await minutes(t);
    expect(t.opened).toHaveLength(2);
    expect(t.sent.filter((s) => s.text.includes("MIGRATION"))).toHaveLength(0);
    expect(t.core.handoffs.all().filter((h) => h.item.ref.includes("ho_"))).toHaveLength(0);
  });

  test("typed on the card of one that was taken meanwhile: its task hears it", async () => {
    const { t, id } = await waiting();
    t.answer(t.caps()[0]!.decisionId, "reply", "mind the MIGRATION");
    t.core.handoffs.wake(id);
    await t.settle();
    await hand(t, id);
    await t.settle();
    expect(t.sent.filter((s) => s.taskId === t.of(1).taskId && s.text.includes("MIGRATION"))).toHaveLength(1);
  });

  test("an id among other words is that work: nothing it says is lost, and it is no yes", async () => {
    for (const words of ["ID 接，但别动 MIGRATION", "write the MIGRATION once ID is in"]) {
      const { t, id } = await waiting();
      await hand(t, words.replace("ID", id));
      await t.settle();
      expect(t.of(1).state).toBe("given");
      expect(t.opened).toHaveLength(1);
      expect(t.core.handoffs.open().filter((h) => h.said.includes("MIGRATION"))).toMatchObject([{ own: true, state: "given" }]);
      t.clock.advance(25 * 3_600_000);
      await t.settle();
      t.clock.advance(25 * 3_600_000);
      await t.settle();
      expect(t.opened.filter((o) => o.brief.includes("MIGRATION"))).toHaveLength(1);
    }
  });

  test("an id that is no open hand-off there is said to be none, and makes nothing", async () => {
    const { t, id } = await waiting();
    await t.core.handoffs.withdraw(id);
    const n = t.core.handoffs.all().length;
    for (const x of [id, "ho_000000000000"]) expect(await hand(t, x)).toMatchObject({ ok: false, error: expect.stringContaining("no open hand-off") });
    expect(t.core.handoffs.all()).toHaveLength(n);
    const both = await waiting();
    expect(await hand(both.t, `${both.id} ho_000000000000`)).toMatchObject({ ok: true, handed: expect.stringContaining("ho_000000000000") });
    await both.t.settle();
    expect(both.t.of(1).state).toBe("taken");
  });

  test("Ducter stopped right after the Go: it is taken all the same; a go nobody tapped takes nothing", async () => {
    for (const by of ["user", "timeout"]) {
      const { t } = await waiting();
      t.core.setPartner({ onTrigger: () => {} });
      t.core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: t.caps()[0]!.decisionId, option: "go", by } } as never);
      const a = await t.restart(); // before anything else was written
      await a.settle();
      await minutes(a);
      expect({ by, state: a.of(1).state, cards: a.caps().length }).toEqual({ by, state: by === "user" ? "taken" : "given", cards: 1 });
    }
  });

  const failed = async () => {
    const t = boot();
    t.task("dev1", "a");
    t.task("dev2", "b");
    t.give("dev1", `Take ${REPO}#1 FIRSTWORDS`);
    await t.settle();
    const id = t.of(1).taskId!;
    t.sent.length = 0;
    t.core.tasks.setState(id, "failed", "cold");
    await t.settle();
    return { t, id };
  };
  const heardOutcome = (t: ReturnType<typeof boot>, who: string) => t.sent.filter((s) => s.taskId === who && s.text.includes("Checked and approved")).length;
  const finishes = async (t: ReturnType<typeof boot>, id: string) => {
    t.core.log.append({ stream: `task:${id}`, origin: "task", kind: "report", body: { taskId: id, state: "done", summary: "Checked and approved.", evidence: [], questions: [] } } as never);
    t.core.tasks.setState(id, "done", "cold");
    await t.settle();
  };

  test("handed again within the minute, by another or the same task: a new task has all the words, and each giver hears its outcome once", async () => {
    for (const who of ["dev2", "dev1"]) {
      const { t, id } = await failed();
      expect(t.give(who, `Take ${REPO}#1 MORE`)).toMatchObject({ created: true });
      await t.settle();
      await minutes(t);
      expect(t.opened).toHaveLength(2);
      expect(t.opened[1]!.brief).toContain("FIRSTWORDS");
      expect(t.opened[1]!.brief).toContain("MORE");
      expect(t.of(1).taskId).not.toBe(id);
      await finishes(t, t.of(1).taskId!);
      await minutes(t);
      expect([heardOutcome(t, "dev1"), heardOutcome(t, "dev2")]).toEqual([1, who === "dev2" ? 1 : 0]);
    }
  });

  test("another task takes its place: the hand-over goes with it, its words are heard there, and every giver hears the outcome", async () => {
    for (const when of ["at work", "done before it was looked at"]) {
      const { t, id } = await failed();
      t.give("dev2", `irrelevant`);
      await t.settle();
      t.task("new1", "Take it again", { replaces: id, forAuto: HELPER });
      if (when !== "at work") t.core.tasks.setState("new1", "done", "cold");
      await t.settle();
      expect(t.core.tasks.get(id)!.attention).toBe("superseded");
      expect(t.of(1).taskId).toBe("new1");
      expect(t.sent.filter((s) => s.taskId === "new1" && s.text.includes("FIRSTWORDS"))).toHaveLength(when === "at work" ? 1 : 0);
      await finishes(t, "new1");
      await minutes(t);
      expect(heardOutcome(t, "dev1")).toBe(1);
      expect(t.of(1).state).toBe("done");
    }
  });

  test("set aside, or never started, with nothing in its place: every giver is told it couldn't finish", async () => {
    const { t, id } = await failed();
    t.core.tasks.setState(id, "superseded", "archived", "set aside");
    await t.settle();
    await minutes(t);
    expect(t.of(1).state).toBe("returned");
    expect(t.sent.filter((s) => s.taskId === "dev1" && /couldn't finish|没做完/.test(s.text))).toHaveLength(1);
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
        if (h) t.report(h.taskId!, "done"), await t.settle();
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
