// D661 (private research, 2026-11-27 §3.3): hel's 15:18 board through the one state. Each card's derived state
// and waitsFor is asserted; the paused routine counts as needs-you; the counts come from the same
// list the web and the Mac read.
import { describe, expect, test } from "bun:test";
import { countsOfTruth, onHandTruth, truthOf } from "../src/truth.ts";
import { HEL_CARDS, JX, KEEPS, PR, TM, ZQ } from "./fixtures/hel-board.ts";

const now = Date.parse("2026-11-27T15:18:00Z");
const truthOfHel = () =>
  onHandTruth({
    now,
    day: "2026-11-27",
    tasks: HEL_CARDS,
    keeps: KEEPS,
    waiterOf: (id) => (id === "tmqpewpk" ? { reason: "#11230 的 CI", nextLookAt: new Date(now + 5 * 60_000).toISOString(), at: new Date(now + 5 * 60_000).toISOString(), check: {} as never } : undefined),
    bridgeOf: () => undefined,
    subjectOf: () => undefined,
    mendingOf: () => false,
    asOf: 100,
  });

describe("D661: one state per task, derived once", () => {
  test("zqcpawnf waited on the person: needs_you with the closed card's question", () => {
    const t = truthOf({ now, card: ZQ });
    expect(t.state).toBe("needs_you");
    expect(t.waitsFor).toContain("这个任务停下吗");
    const all = truthOfHel();
    expect(all.needsYou.map((x) => x.taskId)).toContain("zqcpawnf");
  });

  test("jxikmjm9 was in a turn: working, never needs-you because a Keep holds it", () => {
    const t = truthOf({ now, card: JX, keepItem: KEEPS[0]!.items[0]! });
    expect(t.state).toBe("working");
    expect(truthOfHel().working.map((x) => x.taskId)).toContain("jxikmjm9");
  });

  test("tmqpewpk waits on #11230's CI: waiting, with the named thing", () => {
    const t = truthOf({ now, card: TM, waiter: { reason: "#11230 的 CI", nextLookAt: new Date(now + 5 * 60_000).toISOString(), at: new Date(now + 5 * 60_000).toISOString(), check: {} as never } });
    expect(t.state).toBe("waiting");
    expect(t.wait?.name).toContain("#11230");
    const item = truthOfHel().waiting.find((x) => x.taskId === "tmqpewpk");
    expect(item).toBeTruthy();
  });

  test("D1259: a wait says the bare thing, or that its line is how it stands", () => {
    const waiter = (reason: string) => ({ reason, nextLookAt: new Date(now + 5 * 60_000).toISOString(), at: new Date(now + 5 * 60_000).toISOString(), check: {} as never });
    expect(truthOf({ now, card: TM, waiter: waiter("#11230 的 CI。") }).wait).toMatchObject({ says: "#11230 的 CI。" });
    const paused = truthOf({ now, card: { ...TM, attention: "blocked", residency: "parked", rounds: { paused: true } } as never });
    expect(paused.wait).toMatchObject({ whole: true });
    expect(paused.wait?.what).toBeUndefined();
  });

  test("4rg2ebi7's GitHub read was blind for hours: needs_you with its fix", () => {
    const t = truthOf({ now, card: PR, keepItem: KEEPS[1]!.items[0]! });
    expect(t.state).toBe("needs_you");
    expect(t.waitsFor).toContain("看不到 GitHub");
    expect(t.waitsFor).toContain("haswell");
    expect(t.wait?.blind).toBe(true);
    expect(t.wait?.fix).toContain("gh");
  });

  test("a last session that won't end is a wait at first, then the person's to look at (D1165)", () => {
    const card = (minutes: number, on: string) => ({ ...TM, attention: "blocked" as const, residency: "parked" as const, reason: `device:closing:${on}`, updatedAt: new Date(now - minutes * 60_000).toISOString() });
    const fresh = truthOf({ now, card: card(2, "vps-2") });
    expect([fresh.state, fresh.wait?.name.includes("vps-2")]).toEqual(["waiting", true]);
    const old = truthOf({ now, card: card(45, "local") });
    expect([old.state, old.needs, old.waitsFor?.includes("local")]).toEqual(["needs_you", "stopped", false]);
  });

  test("the review routine paused by the budget is needs-you through the same function", () => {
    const all = truthOfHel();
    const k = all.needsYou.find((x) => x.keepId === "kp_16a8a15d65");
    expect(k).toBeTruthy();
    expect(k!.waitsFor).toContain("用量");
  });

  test("the four counts are the truth's, the same lists every surface reads", () => {
    const all = truthOfHel();
    expect(countsOfTruth(all)).toEqual({ needs_you: 3, working: 1, waiting: 1, done_today: 0 });
    expect(all.needsYou.map((x) => x.taskId).filter(Boolean).sort()).toEqual(["4rg2ebi7", "zqcpawnf"]);
  });

  test("a task told to wait stays needs_you while the question is open; a delivered turn moves it", () => {
    expect(truthOf({ now, card: ZQ }).state).toBe("needs_you");
    // The answer delivered and a turn running: the question is gone from the card (its decision
    // resolved, no waitsFor) and the turn is the fact that moves it.
    const answered = { ...ZQ, attention: "working" as const, residency: "hot" as const, pendingDecision: undefined, pendingDecisionId: undefined, waitsFor: undefined, lastReport: { taskId: "zqcpawnf", state: "progress" as const, summary: "接着做了。", questions: [], evidence: [] } };
    expect(truthOf({ now, card: answered }).state).toBe("working");
  });

  test("a turn that ended leaves working at once: a stale working/warm card is not working", () => {
    const stale = { ...JX, attention: "working" as const, residency: "warm" as const, updatedAt: new Date(now - 2 * 60_000).toISOString() };
    expect(truthOf({ now, card: stale }).state).toBe("stopped");
  });

  test("a task in rounds between rounds waits on the next round, never a stop", () => {
    const loop = { ...TM, attention: "blocked" as const, prs: undefined, lastReport: undefined, waiter: undefined, rounds: { nextAt: new Date(now + 10 * 60_000).toISOString() } };
    const t = truthOf({ now, card: loop });
    expect(t.state).toBe("waiting");
    expect(t.wait?.back).toBe(loop.rounds.nextAt);
  });

  test("an offer is not a question: it never makes a task needs-you", () => {
    const offer = { ...TM, attention: "blocked" as const, prs: undefined, lastReport: undefined, pendingDecision: { ...ZQ.pendingDecision!, offer: true } };
    expect(truthOf({ now, card: offer }).state).not.toBe("needs_you");
  });

  test("every needs-you line names its object, never a bare choice", () => {
    // A generic real question gets the task's title first.
    const generic = { ...ZQ, pendingDecision: { ...ZQ.pendingDecision!, question: "要合并吗？" } };
    const g = truthOf({ now, card: generic });
    expect(g.needs).toBe("question");
    expect(g.waitsFor).toContain("核对数据迁移设计");
    // A Keep's held item names the Keep.
    const k = truthOf({ now, card: JX, keepItem: { taskId: JX.taskId, at: "you", yours: "要合并吗？" }, keepName: "PR Babysitter" });
    expect(k.needs).toBe("keep");
    expect(k.waitsFor).toContain("PR Babysitter");
    // A finished task's ready PR names the PR.
    const ready = { ...JX, attention: "done" as const, prs: [{ pr: "nowledge-co/mem#11230", url: "https://github.com/nowledge-co/mem/pull/11230", state: "open" as const, at: new Date(now - 60_000).toISOString(), standing: { at: new Date(now - 60_000).toISOString(), approvedBy: ["wey-gu"], checks: { total: 2, passed: 2, failed: [], pending: [] } } }] };
    const r = truthOf({ now, card: ready });
    expect(r.needs).toBe("ready");
    expect(r.waitsFor).toContain("#11230");
    // D1159: a merge asked for waits and says so; one that stopped waiting is the person's, with why.
    const merge = (m: object) => truthOf({ now, card: { ...ready, prs: [{ ...ready.prs[0]!, merge: { at: ready.prs[0]!.at, ...m } as never }] } });
    expect(merge({ state: "waiting" })).toMatchObject({ state: "waiting", wait: { name: expect.stringContaining("能合并时就合并") } });
    expect(merge({ state: "stopped", refusal: { code: "pr_failing", facts: { pr: "#11230", checks: ["mem-bazel"] } } })).toMatchObject({ state: "needs_you", needs: "ready", waitsFor: expect.stringContaining("mem-bazel") });
    // A blind GitHub read names the computer and the fix.
    const b = truthOf({ now, card: PR });
    expect(b.needs).toBe("blind");
    expect(b.waitsFor).toContain("haswell");
    expect(b.waitsFor).toContain("gh");
  });

  test("a paused routine and a call name their own objects too", () => {
    const all = onHandTruth({
      now,
      day: "2026-11-27",
      tasks: [],
      keeps: [{ id: "kp_r", title: "自动 PR 评审", life: "paused", pausedBy: "system", pausedWhy: "「自动 PR 评审」这个月的用量到了上限（20M）。要放宽吗？", routineId: "rt_r" }],
      calls: [{ callId: "c1", state: "question", name: "Sushi Saito" }],
    });
    const routine = all.needsYou.find((x) => x.routineId === "rt_r");
    expect(routine?.needs).toBe("routine");
    expect(routine?.waitsFor).toContain("自动 PR 评审");
    const call = all.needsYou.find((x) => x.callId === "c1");
    expect(call?.needs).toBe("question");
    expect(call?.waitsFor).toContain("Sushi Saito");
  });

  // D1286: on a real board both tasks that "needed you" had nothing to answer: finished work whose pull request
  // merged, woken by that news, said "progress" and rested.
  test("a task needs the person only with something to answer or do, in words; else it is stopped, however long", () => {
    const at = new Date(now - 3 * 3_600_000).toISOString();
    const rest = { ...TM, title: "核对数据迁移设计", attention: "blocked" as const, prs: undefined, lastReport: undefined, updatedAt: at };
    const said = (state: string, summary: string) => ({ ...rest, lastReport: { taskId: rest.taskId, state, summary, questions: [], evidence: [] } as never });
    const quiet = { state: "stopped", since: truthOf({ now, card: rest }).since };
    expect(truthOf({ now, card: { ...rest, updatedAt: new Date(now - 5 * 60_000).toISOString() } }).state).toBe("stopped");
    // It said nothing, or what it did last: nothing to answer. Not after three hours either.
    expect(truthOf({ now, card: rest })).toEqual(quiet as never);
    expect(truthOf({ now, card: said("progress", "合并已确认，没有新的事。") })).toEqual(quiet as never);
    expect(truthOf({ now, card: { ...rest, attention: "needs_you" } }).state).toBe("stopped");
    // The old template asks nothing.
    expect(truthOf({ now, card: { ...rest, waitsFor: "这个任务停下吗？" } }).state).toBe("stopped");
    // D1171: it said what it is stuck on, and nobody has read whose step that is: its words stand.
    const stuck = said("blocked", "复审通过，但这里没有合并权限，请维护者合并。细节在报告里。");
    expect(truthOf({ now, card: stuck })).toMatchObject({ state: "needs_you", needs: "stopped", waitsFor: "复审通过，但这里没有合并权限，请维护者合并。" });
    // Read: the step is somebody else's, or nobody's. Not the person's.
    expect(truthOf({ now, card: stuck, next: {} })).toEqual(quiet as never);
    // Read: theirs, and the step is what the row says, also when its report didn't.
    for (const card of [stuck, rest]) expect(truthOf({ now, card, next: { yours: "同意合并 #42" } })).toMatchObject({ state: "needs_you", needs: "stopped", waitsFor: "同意合并 #42" });
  });

  test("what a Keep holds is the person's only with words of its own: a failed one is failed, a rested one rests", () => {
    const rest = { ...TM, attention: "blocked" as const, prs: undefined, lastReport: undefined, updatedAt: new Date(now - 40 * 60_000).toISOString() };
    const item = { at: "you" as const };
    expect(truthOf({ now, card: rest, keepItem: item, keepName: "评审" }).state).toBe("stopped");
    expect(truthOf({ now, card: { ...rest, attention: "failed" }, keepItem: item, keepName: "评审" }).state).toBe("failed");
    expect(truthOf({ now, card: rest, keepItem: { ...item, yours: "要不要先发 0.3？" }, keepName: "评审" })).toMatchObject({ state: "needs_you", needs: "keep" });
  });

  test("issue #293: a task put down or superseded is an ending, never a rest, and counts nowhere", () => {
    // The card the issue describes: its last report was blocked, then the person put it down.
    const blocked = { ...TM, attention: "blocked" as const, residency: "parked" as const, updatedAt: new Date(now - 40 * 60_000).toISOString() };
    const ended = [
      { ...blocked, attention: "dropped" as const },
      { ...blocked, attention: "superseded" as const },
    ];
    for (const card of ended) {
      const t = truthOf({ now, card });
      expect(t.state).toBe("ended");
      const all = onHandTruth({ now, day: "2026-11-27", tasks: [card], asOf: 1 });
      for (const list of [all.needsYou, all.working, all.waiting, all.stopped, all.done, all.failed]) expect(list).toEqual([]);
      expect(countsOfTruth(all)).toEqual({ needs_you: 0, working: 0, waiting: 0, done_today: 0 });
    }
    // A question still on the card is not owed either: the ending is the newest fact.
    expect(truthOf({ now, card: { ...ZQ, attention: "dropped" as const, residency: "parked" as const } }).state).toBe("ended");
  });

  test("a resolved needs_input report does not pin a working or held task back to needs_you", () => {
    const needsInputCard = {
      ...ZQ,
      attention: "needs_you" as const,
      residency: "warm" as const,
      pendingDecisionId: undefined,
      pendingDecision: undefined,
      waitsFor: undefined,
      lastReport: {
        taskId: "zqcpawnf",
        state: "needs_input" as const,
        summary: "Ready to push.",
        questions: [{ id: "push", text: "Push branch to fork?", blocking: true, default: "Push", reversible: false }],
        evidence: [],
      },
      reportAnswered: true as const,
    };
    expect(truthOf({ now, card: { ...needsInputCard, attention: "working", residency: "hot" } })).toMatchObject({ state: "working" });
    expect(truthOf({ now, card: { ...needsInputCard, attention: "working", residency: "provisioning" } })).toMatchObject({ state: "working" });
    expect(truthOf({ now, card: { ...needsInputCard, attention: "blocked", residency: "parked", updatedAt: new Date(now - 5 * 60_000).toISOString() } }).state).toBe("stopped");
  });

  test("working during provisioning or a short reconnect blip stays working rather than flickering to stopped", () => {
    expect(truthOf({ now, card: { ...JX, attention: "working", residency: "provisioning" } }).state).toBe("working");
    expect(truthOf({ now, card: { ...JX, attention: "working", residency: "offline" } }).state).toBe("working");
  });

  test("a card left working/provisioning or working/offline by a dead process is a rest, not 在做 for ever", () => {
    const old = new Date(now - 40 * 60_000).toISOString();
    expect(truthOf({ now, card: { ...JX, attention: "working", residency: "provisioning", updatedAt: old } }).state).toBe("stopped");
    expect(truthOf({ now, card: { ...JX, attention: "working", residency: "offline", updatedAt: old } }).state).toBe("stopped");
    // A live turn is still working however long it runs: its own stall ladder says when it stopped.
    expect(truthOf({ now, card: { ...JX, attention: "working", residency: "hot", updatedAt: old } }).state).toBe("working");
  });
});

// D1214: a task rested on its own test run, on its own computer, and was said to have stopped.
test("a wait for a program on its own computer is work under way while a recent look saw it run", () => {
  const card = { ...TM, attention: "blocked" as const, prs: undefined, lastReport: undefined, title: "Fix the login page", place: { kind: "repo", device: "w1", repoPath: "/w/app" } } as never;
  const MIN = 60_000;
  const ago = (ms: number) => new Date(now - ms).toISOString();
  const next = ago(-MIN);
  const seen = { everyMs: 2 * MIN, armedAt: ago(10 * MIN), lastLookAt: ago(MIN), lastOk: true, nextLookAt: next };
  const of = (argv: string[], exitCode?: number, device?: string, more: object = {}) => truthOf({ now, card, waiter: { reason: "the browser tests end", check: { argv, ...(device ? { device } : {}), succeedWhen: exitCode === undefined ? {} : { exitCode } }, ...seen, ...more } });
  for (const argv of [["pgrep", "-f", "run-tests.sh"], ["/usr/bin/pgrep", "x"], ["pidof", "node"], ["kill", "-0", "4242"]]) expect(of(argv, 1)).toMatchObject({ state: "working", wait: { name: "The program it waits for is still running, until the browser tests end", back: next } });
  // One that waits for a program to start, a program elsewhere, or anything else: a wait, as before.
  expect(of(["pgrep", "-f", "server"], 0).state).toBe("waiting");
  expect(of(["pgrep", "-f", "server"]).state).toBe("waiting");
  expect(of(["pgrep", "-f", "x"], 1, "local").state).toBe("waiting");
  expect(of(["pgrep", "-f", "x"], 1, "w1").state).toBe("working");
  expect(of(["gh", "pr", "view"], 1).state).toBe("waiting");
  // Not seen: no look yet, the last one couldn't run, or it is long ago.
  const plain = { state: "waiting", wait: { name: "Waiting for the browser tests end.", back: next } };
  expect(of(["pgrep", "x"], 1, undefined, { lastLookAt: undefined, lastOk: undefined })).toMatchObject(plain);
  expect(of(["pgrep", "x"], 1, undefined, { lastOk: false })).toMatchObject(plain);
  expect(of(["pgrep", "x"], 1, undefined, { lastLookAt: ago(6 * MIN) })).toMatchObject(plain);
  // One that runs for hours says so.
  expect(of(["pgrep", "x"], 1, undefined, { armedAt: ago(5.5 * 60 * MIN) }).wait!.name).toBe("The program it waits for is still running after 5 hours, until the browser tests end");
  // A question it asked is still the person's.
  expect(truthOf({ now, card: { ...(card as object), attention: "needs_you", waitsFor: "Which login page, the old or the new one?" } as never, waiter: { reason: "x", check: { argv: ["pgrep", "x"], succeedWhen: { exitCode: 1 } }, ...seen } }).state).toBe("needs_you");
});

test("D1230: a task held for a browser that can't start is the person's at once, with where to look", () => {
  const card = { taskId: "t1", title: "Read the page", attention: "blocked", residency: "warm", reason: "browser:mend:studio", place: { kind: "browser" }, openedAt: new Date(1e12).toISOString(), updatedAt: new Date(1e12).toISOString() } as any;
  expect(truthOf({ now: 1e12 + 1000, card, lang: "en" } as any)).toMatchObject({ state: "needs_you", needs: "stopped", waitsFor: expect.stringContaining("The browser on studio can't start") });
});
