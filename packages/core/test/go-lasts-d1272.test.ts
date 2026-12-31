// D1272: a Go that covers a branch's later pushes was kept in memory, so every update of Ducter forgot it and the person
// was asked again (18 cards on one home in December; 17 had an update in between). What it covers is read from
// the Log now, by one reading, before and after a restart. And what ends it ends it on both sides.
// Fakes only: a stub runner that notes a push as the real one does. Names and words are made up.
import { afterEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies, Runner, TaskCard } from "@ducter/protocol";
import { startCore } from "../src/core.ts";
import { tempDir } from "./helpers.ts";

type Core = ReturnType<typeof startCore>;
let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});
const until = async (ok: () => boolean) => {
  for (let i = 0; i < 300 && !ok(); i++) await new Promise((r) => setTimeout(r, 5));
  expect(ok()).toBe(true);
};
const rest = () => new Promise((r) => setTimeout(r, 40));

const REPO = "acme/widget";
interface Push { taskId: string; to?: string; branch: string }

/** One home on one folder; `again` stops it and starts the next on the same Log, as an update does. */
function home() {
  const t = tempDir();
  stops.push(t.cleanup);
  const pushes: Push[] = [];
  const world = { repo: REPO, fails: false, silent: false };
  let core!: Core;
  const start = () => {
    core = startCore({ dataDir: join(t.dir, "data"), port: 0, push: false, batchMs: 5 });
    core.setPartner({ onTrigger: () => {} });
    const mine = core;
    const pushed = async (taskId: string, clone?: { at: { dir: string; branch: string } }, to?: string) => {
      const branch = clone?.at.branch ?? "fix/one";
      if (to && to !== world.repo) return { ok: false, elsewhere: true as const, message: `${branch} would go to ${world.repo} now, not to ${to}: nothing was pushed.` };
      pushes.push({ taskId, branch, ...(to ? { to } : {}) });
      if (world.silent) return new Promise<never>(() => {}); // the home goes before it is over
      if (world.fails) return { ok: false, message: "GitHub didn't take it." };
      mine.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_event", body: { taskId, role: "system", from: "runner", text: `Pushed ${branch}.`, raw: { effect: "outside", what: "push", ref: branch, readBack: "4f1c2d9", to: world.repo } } });
      return { ok: true, message: `Pushed ${branch}.`, ref: branch, sha: "4f1c2d9e8b7a6f5e4d3c2b1a0f9e8d7c6b5a4f3e" };
    };
    core.setRunner({
      harness: { start: async () => Promise.reject(new Error("no model")), available: async () => [] },
      openTask: async (): Promise<TaskCard> => Promise.reject(new Error("no")),
      send: async (taskId: string, text: string, _c: unknown, from: "user" | "ducter" = "user") => {
        mine.log.append({ stream: `task:${taskId}`, origin: "task", kind: "task_event", body: { taskId, role: "user", from, text } });
        return { delivered: "prompted" as const };
      },
      interrupt: async () => {},
      drop: async () => {},
      pushBranch: pushed,
      openPr: async () => ({ ok: true, message: "Opened.", ref: `https://github.com/${REPO}/pull/7` }),
    } as unknown as Runner);
  };
  start();
  stops.push(() => core.stop());
  return {
    get core() {
      return core;
    },
    pushes,
    world,
    async again() {
      await core.stop();
      start();
      await rest();
    },
  };
}
type Home = ReturnType<typeof home>;
const clone = (taskId: string, branch = "fix/one") => ({ repoDir: `/s/${taskId}/widget`, branch });
const MARK = { from: ["agent" as const] };

function open(h: Home, taskId: string, extra: Partial<Bodies["task_open"]> = {}) {
  h.core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_open", body: { taskId, title: "Fix the widget", project: "", place: { kind: "none" }, harness: "codex", brief: "Fix it", untrusted: MARK, ...extra } as Bodies["task_open"] });
  h.core.tasks.setState(taskId, "working", "hot");
}
const cardsOf = (h: Home, taskId: string) => h.core.log.read({ stream: "channel", kinds: ["decision"], limit: 5000 }).map((e) => e.body as Bodies["decision"]).filter((d) => d.taskId === taskId);
/** The task asks to push; the card it made, or none when it went on an earlier Go. */
function asks(h: Home, taskId: string, extra: Record<string, unknown> = clone(taskId)): Bodies["decision"] | undefined {
  const n = cardsOf(h, taskId).length;
  h.core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "report", body: { taskId, state: "needs_input", summary: "Fixed.", evidence: [], questions: [{ id: "q", text: "Push the fix?", blocking: true, default: "Push", reversible: true, step: "branch_push", ...(h.world.repo ? { to: h.world.repo } : {}), ...extra }] } });
  return cardsOf(h, taskId)[n];
}
/** A Go on a card that said it covers later pushes, and its first push out. */
async function covered(h: Home, taskId: string, at = clone(taskId)) {
  const n = h.pushes.length;
  h.core.decisions.decide(asks(h, taskId, { ...at, laterPushes: true })!.decisionId, "go");
  await until(() => h.pushes.length === n + 1);
  await rest();
}
const types = (h: Home, taskId: string, text = "One more thing about this.") => h.core.log.append({ stream: `task:${taskId}`, origin: "user", kind: "task_event", body: { taskId, role: "user", from: "user", text } });

// The 18 as they came, shape only: what lay between the Go and the card that asked again.
// agent: they gave it to another agent.
// handed: another task's words given to it.
// other: a newer such Go was for another branch; typed: words of theirs to the task; reply: a push card answered in words.
const SEEN: { n: number; between: ("later" | "other" | "typed" | "reply" | "plain" | "states" | "handed" | "agent")[]; update: boolean; asks: boolean }[] = [
  { n: 4, between: ["states"], update: true, asks: false },
  { n: 1, between: ["states", "agent"], update: true, asks: true },
  { n: 1, between: ["states", "handed"], update: true, asks: true },
  { n: 6, between: ["states", "plain", "later"], update: true, asks: false },
  { n: 1, between: ["typed", "states"], update: true, asks: true },
  { n: 1, between: ["later", "typed", "states"], update: true, asks: true },
  { n: 1, between: ["later", "reply", "typed"], update: true, asks: true },
  { n: 1, between: ["other", "reply"], update: false, asks: true },
  { n: 2, between: ["other", "reply", "states"], update: true, asks: true },
];

test("the 18 cards that asked again: 10 go on the Go they had, after the update too; 8 still ask, for what was said or done in between", async () => {
  const h = home();
  const rows = SEEN.flatMap((s, i) => Array.from({ length: s.n }, (_, k) => ({ ...s, id: `t${i}x${k}` })));
  expect(rows.length).toBe(18);
  expect(rows.filter((r) => r.update).length).toBe(17);
  const live: string[] = [];
  const act = async (id: string, what: (typeof SEEN)[number]["between"][number]) => {
    const n = h.pushes.length;
    if (what === "states") for (const a of ["blocked", "working", "needs_you", "working"] as const) h.core.tasks.setState(id, a, "hot");
    if (what === "typed") types(h, id);
    if (what === "agent") h.core.log.append({ stream: `task:${id}`, origin: "user", kind: "body_selected", body: { taskId: id, harness: "claude-code", reason: "their choice" } } as never);
    if (what === "handed") h.core.log.append({ stream: `task:${id}`, origin: "task", kind: "task_event", body: { taskId: id, role: "user", from: "ducter", text: "From another task: the numbers.", raw: { delivered: "steered", cause: "handover" } } });
    if (what === "later") expect(asks(h, id)).toBeUndefined(), await until(() => h.pushes.length === n + 1), await rest();
    if (what === "other") await covered(h, id, clone(id, "fix/two"));
    if (what === "reply") h.core.decisions.decide(asks(h, id, clone(id, "fix/three"))!.decisionId, "reply", "Let me look at it first.");
    if (what === "plain") {
      const d = h.core.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: `plain-${id}`, taskId: id, question: "Shall I tidy up?", goLabel: "Go", defaultOption: "hold", reversible: true } });
      h.core.decisions.decide((d.body as Bodies["decision"]).decisionId, "go");
    }
  };
  for (const r of rows) {
    open(h, r.id);
    await covered(h, r.id);
    for (const b of r.between) await act(r.id, b);
    await rest();
    if (!r.update && asks(h, r.id)) live.push(r.id);
  }
  await h.again();
  const asked = [...live, ...rows.filter((r) => r.update && asks(h, r.id)).map((r) => r.id)];
  expect(asked.sort()).toEqual(rows.filter((r) => r.asks).map((r) => r.id).sort());
  expect(asked.length).toBe(8);
  await rest();
  for (const p of h.pushes.slice(-10)) expect(p.to).toBe(REPO);
}, 60_000);

const OVERS: [string, (h: Home, id: string) => unknown][] = [
  ["they typed something to the task", (h, id) => types(h, id, "Leave it there for now.")],
  ["the partner passed their words on", (h, id) => h.core.log.append({ stream: `task:${id}`, origin: "partner", kind: "task_event", body: { taskId: id, role: "user", from: "partner", conversation: true, text: "They would rather wait." } })],
  ["Not now on another card of its", (h, id) => h.core.decisions.decide(asks(h, id, clone(id, "fix/two"))!.decisionId, "hold")],
  ["words of theirs wait in the task's line", (h, id) => h.core.log.append({ stream: `task:${id}`, origin: "task", kind: "task_held", body: { taskId: id, held: [{ id: "h1", text: "Leave it for now.", at: "2026-12-31T08:00:00Z" }] } })],
  ["the owner's word in the Auto's thread", (h, id) => h.core.log.append({ stream: `task:${id}`, origin: "task", kind: "task_event", body: { taskId: id, role: "user", from: "partner", text: "Leave it for now.", raw: { delivered: "steered", cause: "answer", answer: true, owed: true } } })],
  ["somebody else's word in the Auto's thread", (h, id) => h.core.log.append({ stream: `task:${id}`, origin: "task", kind: "task_event", body: { taskId: id, role: "user", from: "partner", text: "Push this as well.", raw: { delivered: "steered", cause: "handover", owed: true } } })],
  ["words said in the conversation, straight to it", (h, id) => h.core.log.append({ stream: "channel", origin: "system", kind: "straight", body: { msgSeq: 1, taskId: id, by: "read" } })],
  ["they stopped it", (h, id) => h.core.log.append({ stream: `task:${id}`, origin: "system", kind: "task_event", body: { taskId: id, role: "system", from: "runner", raw: { stands: true } } })],
  ["they stopped it and it went on since", (h, id) => [true, false].map((stands) => h.core.log.append({ stream: `task:${id}`, origin: "system", kind: "task_event", body: { taskId: id, role: "system", from: "runner", raw: { stands } } }))],
  ["they ended it", (h, id) => h.core.log.append({ stream: `task:${id}`, origin: "system", kind: "task_event", body: { taskId: id, role: "system", from: "runner", raw: { endedByPerson: true } } })],
  ["the task was over, and taken up again", (h, id) => (h.core.tasks.setState(id, "done", "parked"), h.core.tasks.setState(id, "working", "hot"))],
  ["the task was dropped, and brought back", (h, id) => (h.core.tasks.setState(id, "dropped", "parked"), h.core.tasks.setState(id, "working", "hot"))],
  ["the answer was taken back", (h, id) => h.core.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: `back-${id}`, taskId: id, question: "Push the fix?", goLabel: "Push", defaultOption: "hold", reversible: true, again: cardsOf(h, id)[0]!.decisionId } })],
  ["it took in words from a new outside source", (h, id) => open(h, id, { untrusted: { from: ["agent", "web"] } })],
  ["it works on another computer now", (h, id) => open(h, id, { place: { kind: "none", device: "w2" } })],
  ["a newer Go covers another branch", (h, id) => covered(h, id, clone(id, "fix/two"))],
];
for (const restart of [false, true])
  test(`what ends it, ${restart ? "with an update in between" : "while Ducter runs"}: the person is asked`, async () => {
    const h = home();
    const ids = OVERS.map((_, i) => `e${i}`);
    for (const [i, [, end]] of OVERS.entries()) {
      open(h, ids[i]!);
      await covered(h, ids[i]!);
      await end(h, ids[i]!);
    }
    for (const id of ["same", "folder", "branch", "own"]) open(h, id), await covered(h, id);
    open(h, "never"); // another task: its own Go or none
    await rest();
    if (restart) await h.again();
    const went = OVERS.filter((_, i) => !asks(h, ids[i]!)).map(([what]) => what);
    expect(went).toEqual([]);
    expect(asks(h, "folder", { repoDir: "/s/folder/other", branch: "fix/one" })).toBeDefined();
    expect(asks(h, "branch", clone("branch", "fix/two"))).toBeDefined();
    expect(asks(h, "own", {})).toBeDefined();
    expect(asks(h, "never")).toBeDefined();
    expect(asks(h, "same", { ...clone("same"), step: "pr_open" })).toBeDefined();
    expect(asks(h, "same")).toBeUndefined(); // and nothing ended this one
  }, 60_000);

test("the clone's address changed: another question, and as the push goes out it is held to its card's", async () => {
  const h = home();
  open(h, "t1");
  await covered(h, "t1");
  await h.again();
  h.world.repo = "someone/else";
  // It changed between the ask and the push.
  expect(asks(h, "t1", { ...clone("t1"), to: REPO })).toBeUndefined();
  await rest();
  expect(h.pushes.length).toBe(1);
  const said = h.core.log.read({ stream: "task:t1", kinds: ["task_event"], limit: 50 }).map((e) => (e.body as Bodies["task_event"]).text ?? "");
  expect(said.at(-1)).toContain("someone/else now, not to acme/widget");
  expect(asks(h, "t1")!.untrusted!.to).toBe("someone/else");
});

test("a push the Log has no address for covers nothing more: ask", async () => {
  const h = home();
  open(h, "t1");
  h.world.repo = "";
  await covered(h, "t1");
  expect(asks(h, "t1")).toBeDefined();
});

test("a task's own branch: covered over an update, held to where it went", async () => {
  const h = home();
  open(h, "t1", { place: { kind: "repo", device: "local", repoPath: "/r/widget", clone: REPO, branch: "fix/one" } as never });
  await covered(h, "t1", {} as never);
  await h.again();
  expect(asks(h, "t1", {})).toBeUndefined();
  await until(() => h.pushes.length === 2);
  expect(h.pushes[1]).toEqual({ taskId: "t1", branch: "fix/one", to: REPO });
});

test("a Go whose step never went out stands over an update too: taken once more, and not when they said no since", async () => {
  const h = home();
  for (const id of ["cut", "failed", "twice", "no", "out"]) open(h, id);
  h.world.silent = true; // the home went while it pushed
  h.core.decisions.decide(asks(h, "cut")!.decisionId, "go");
  await until(() => h.pushes.length === 1);
  h.world.silent = false;
  h.core.decisions.decide(asks(h, "out")!.decisionId, "go");
  await rest();
  h.world.fails = true;
  for (const id of ["failed", "twice", "no"]) h.core.decisions.decide(asks(h, id)!.decisionId, "go");
  await rest();
  expect(asks(h, "twice")).toBeUndefined(); // taken again at once, and failed again
  types(h, "no", "Wait with this one.");
  await rest();
  await h.again();
  h.world.fails = false;
  const n = h.pushes.length;
  expect(asks(h, "cut")).toBeUndefined();
  expect(asks(h, "failed")).toBeUndefined();
  await until(() => h.pushes.length === n + 2);
  expect(asks(h, "twice")).toBeUndefined(); // no third try and no card: it reports
  await rest();
  expect(h.pushes.length).toBe(n + 2);
  expect(asks(h, "no")).toBeDefined();
  expect(asks(h, "out")).toBeDefined(); // that Go was for one push, and it went
  expect(asks(h, "cut")).toBeDefined(); // and so has this one now
});

// A Go is for one target: the repository, folder, branch and computer of its card. What the outside check found.
for (const restart of [false, true]) {
  const when = restart ? "over an update" : "while Ducter runs";
  const asksAgain = async (h: Home, id: string, extra?: Record<string, unknown>) => {
    if (restart) await h.again();
    const n = h.pushes.length;
    const card = asks(h, id, extra);
    await rest();
    return { card: !!card, pushed: h.pushes.length - n };
  };
  const ASKED = { card: true, pushed: 0 };
  /** A Go whose push GitHub didn't take. */
  const failed = async (h: Home, extra?: Record<string, unknown>, more: Partial<Bodies["task_open"]> = {}) => {
    open(h, "t1", more);
    h.world.fails = true;
    h.core.decisions.decide(asks(h, "t1", extra)!.decisionId, "go");
    await rest();
    h.world.fails = false;
  };
  test(`a failed Go goes on for its own target only, ${when}`, async () => {
    let h = home();
    await failed(h);
    expect(await asksAgain(h, "t1")).toEqual({ card: false, pushed: 1 });
    h = home();
    await failed(h);
    h.world.repo = "someone/else";
    expect(await asksAgain(h, "t1")).toEqual(ASKED);
    h = home();
    await failed(h);
    open(h, "t1", { place: { kind: "none", device: "w2" } as never });
    expect(await asksAgain(h, "t1")).toEqual(ASKED);
    h = home();
    await failed(h, {}, { place: { kind: "repo", device: "local", repoPath: "/r/widget", clone: REPO, branch: "fix/one" } as never });
    expect(await asksAgain(h, "t1", { repoDir: "/s/t1/other", branch: "never-asked" })).toEqual(ASKED);
    h = home();
    h.world.repo = ""; // an older Ducter on that computer can't say where it goes
    await failed(h);
    expect(await asksAgain(h, "t1")).toEqual(ASKED);
  }, 60_000);
  test(`words typed after a covered push that failed, ${when}`, async () => {
    const h = home();
    open(h, "t1");
    await covered(h, "t1");
    h.world.fails = true;
    asks(h, "t1");
    await rest();
    types(h, "t1", "Wait, don't push this.");
    h.world.fails = false;
    expect(await asksAgain(h, "t1")).toEqual(ASKED);
  });
  test(`what a rule, a default or a stand-in answered is no Go of theirs, ${when}`, async () => {
    const h = home();
    const bys = ["rule", "default", "standin", "said"];
    for (const by of bys) {
      open(h, by);
      const c = asks(h, by, { ...clone(by), laterPushes: true })!;
      h.core.log.append({ stream: "channel", origin: "system", kind: "decision_resolved", body: { decisionId: c.decisionId, option: "go", by } } as never);
      h.core.log.append({ stream: `task:${by}`, origin: "system", kind: "task_event", body: { taskId: by, role: "system", from: "runner", raw: { effect: "outside", what: "push", ref: "fix/one", to: REPO } } });
    }
    await rest();
    if (restart) await h.again();
    for (const by of bys) expect([by, !!asks(h, by)]).toEqual([by, true]);
  });
}

describe("the same over an update as while Ducter runs", () => {
  const ASKED = { card: true, pushed: 0 };
  const GOES = { card: false, pushed: 1 };
  const again = async (h: Home, id = "t1", extra?: Record<string, unknown>) => {
    const n = h.pushes.length;
    const card = asks(h, id, extra);
    await rest();
    return { card: !!card, pushed: h.pushes.length - n };
  };
  for (const restart of [false, true]) {
    const when = restart ? "over an update" : "while Ducter runs";
    test(`a Go with words of its own that narrow it covers no later push, ${when}`, async () => {
      const h = home(); open(h, "t1");
      h.core.decisions.decide(asks(h, "t1", { ...clone("t1"), laterPushes: true })!.decisionId, "go", "Yes, but only this one push. Ask me before the next.");
      await rest(); expect(h.pushes.length).toBe(1);
      if (restart) await h.again();
      expect(await again(h)).toEqual(ASKED);
    });
    test(`the owner's own words in the chat thread as they say Go, ${when}`, async () => {
      const h = home(); open(h, "t1");
      h.core.decisions.decide(asks(h, "t1", { ...clone("t1"), laterPushes: true })!.decisionId, "go", undefined, { thread: { said: "ok, just this once", messageId: "m1" } } as never);
      await rest(); expect(h.pushes.length).toBe(1);
      if (restart) await h.again();
      expect(await again(h)).toEqual(ASKED);
    });
    test(`words in the conversation that name the task, not passed on yet, ${when}`, async () => {
      const h = home(); open(h, "t1"); await covered(h, "t1");
      h.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "Don't push the widget any more.", refs: [{ kind: "task", id: "t1", label: "Fix the widget" }] } } as never);
      await rest();
      if (restart) await h.again();
      expect(await again(h)).toEqual(ASKED);
    });
    test(`two asks at once, ${when}`, async () => {
      const h = home(); open(h, "t1"); await covered(h, "t1");
      if (restart) await h.again();
      const n = h.pushes.length;
      h.core.log.append({ stream: "task:t1", origin: "task", kind: "report", body: { taskId: "t1", state: "needs_input", summary: "Fixed.", evidence: [], questions: [
        { id: "a", text: "Push the fix?", blocking: true, default: "Push", reversible: true, step: "branch_push", to: REPO, ...clone("t1") },
        { id: "b", text: "Push the other?", blocking: true, default: "Push", reversible: true, step: "branch_push", to: REPO, ...clone("t1", "fix/two") },
        { id: "c", text: "Open the PR?", blocking: true, default: "Open", reversible: true, step: "pr_open", to: REPO, ...clone("t1") }] } } as never);
      await rest();
      expect(h.pushes.slice(n).map((p) => p.branch)).toEqual(["fix/one"]);
      expect(cardsOf(h, "t1").slice(1).map((c) => c.untrusted!.step)).toEqual(["branch_push", "pr_open"]);
    });
    test(`words that come as the covered push starts, ${when}`, async () => {
      const h = home(); open(h, "t1"); await covered(h, "t1");
      if (restart) await h.again();
      const n = h.pushes.length;
      asks(h, "t1"); types(h, "t1", "Wait."); // the same moment, before the act
      await rest();
      expect(h.pushes.length).toBe(n);
      expect(await again(h)).toEqual(ASKED);
    });
    test(`done, and taken up again, ${when}`, async () => {
      const h = home(); open(h, "t1"); await covered(h, "t1");
      h.core.tasks.setState("t1", "done", "hot"); h.core.tasks.setState("t1", "working", "hot");
      if (restart) await h.again();
      expect(await again(h)).toEqual(ASKED);
    });
    test(`refused as it would go elsewhere: that Go is over, ${when}`, async () => {
      const h = home(); open(h, "t1");
      const c = asks(h, "t1")!; h.world.repo = "someone/else";
      h.core.decisions.decide(c.decisionId, "go"); await rest(); expect(h.pushes.length).toBe(0);
      h.world.repo = REPO;
      if (restart) await h.again();
      expect(await again(h)).toEqual(ASKED);
    });
  }
  test("the Go is in the Log, the home goes before the act: the next ask is taken on it once, and only once", async () => {
    const h = home(); open(h, "t1"); h.world.silent = true;
    h.core.decisions.decide(asks(h, "t1")!.decisionId, "go"); await rest();
    h.world.silent = false; await h.again();
    expect(await again(h)).toEqual(GOES);
    expect(await again(h)).toEqual(ASKED);
  });
  test("the Go is in the Log, the home goes before the act, and they had typed since", async () => {
    const h = home(); open(h, "t1"); h.world.silent = true;
    h.core.decisions.decide(asks(h, "t1")!.decisionId, "go"); await rest(); types(h, "t1", "No, wait.");
    h.world.silent = false; await h.again();
    expect(await again(h)).toEqual(ASKED);
  });
  test("an older card, whose Go was before cards said where they go", async () => {
    const h = home(); open(h, "t1"); await covered(h, "t1", { ...clone("t1"), to: undefined } as never);
    await h.again();
    expect(await again(h)).toEqual(ASKED);
  });
});
