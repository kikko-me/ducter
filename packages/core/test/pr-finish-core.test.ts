// D1227 through the core: a task asks for the merge, and Ducter does it, waits with it, or asks the person with
// why; what a resting task is told; Done for you; a restart. A real core on a fake GitHub and fake readings.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies, Runner } from "@ducter/protocol";
import type { CoreApi } from "@ducter/protocol/src/internal.ts";
import type { PrFinishBody } from "@ducter/protocol/src/pr-finish.ts";
import { registerTaskTools } from "@ducter/runner/src/tools.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore, type Core } from "../src/core.ts";
import type { NextFacts } from "../src/next-ask.ts";
import { AGAIN_MS, SETTLE_MS } from "../src/next-step.ts";
import type { FinishRead } from "../src/pr-finish.ts";
import { wordsAlone } from "./ask-words.ts";
import { tempDir, tick } from "./helpers.ts";
import { botWorld, clearAll, testedIn, gh, HEAD, PR, roll, run1, URL_, world, type World } from "./pr-finish-world.ts";

const stops: (() => unknown)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});
const SAID = "acme 里我自己的 PR，别的任务复查过、检查全绿，就直接合并，不用问我";

function boot(o: { world?: World; dir?: ReturnType<typeof tempDir>; judge?: Partial<FinishRead>; tap?: boolean; /** Nobody has said yet whether a merge there deploys anything. */ asksDeploys?: true } = {}) {
  const t = o.dir ?? tempDir();
  const w = o.world ?? world();
  const clock = new FakeClock(Date.now());
  const facts: NextFacts[] = [];
  const sent: { id: string; text: string }[] = [];
  const prompts: string[] = [];
  const core: Core = startCore({
    dataDir: join(t.dir, "data"), port: 0, push: false, batchMs: 5, clock,
    askRead: async (p: string) => wordsAlone(p) ?? { text: JSON.stringify({ acts: ["approve_or_merge_by_hand"], person: null, handed: null, settled: null, held: null, same: null, changed: null, can: "ducter", kind: "merge", way: null, undo: null, outside: false, finding: false, theirs: true, limit: false }) },
    nextAsk: async (f: NextFacts) => (facts.push(f), { steps: [{ who: "person", what: "your yes to merge #41", pr: PR, act: "merge" }] }),
    prFinish: { gh: gh(w, () => clock.now()), judge: async (p: string) => (prompts.push(p), { passed: true, reviewer: true, held: false, asks: false, named: false, ships: false, tested: testedIn(p), ...clearAll(p), ...o.judge }) },
    work: {
      ownedEveryMs: 24 * 3_600_000,
      exec: async (argv: string[]) => {
        const out = (v: unknown) => ({ exitCode: 0, stdout: JSON.stringify(v) });
        if (/pulls\/\d+$/.test(argv[2] ?? "")) return out({ head: w.pull.headRefOid, ref: "fix/a", base: "main", state: w.pull.state === "OPEN" ? "open" : "closed", merged: w.pull.state === "MERGED", merge: "clean", draft: w.pull.isDraft, labels: w.pull.labels.nodes.map((l: { name: string }) => l.name) });
        if (/check-runs/.test(argv[2] ?? "")) return out(w.commit.statusCheckRollup.contexts.nodes.filter((c: { status?: string }) => c.status).map((c: { name: string; status: string; conclusion?: string }) => ({ name: c.name, status: c.status.toLowerCase(), conclusion: c.conclusion?.toLowerCase() ?? null })));
        return /\/status$/.test(argv[2] ?? "") ? out({ state: "success", n: 0, failed: [], pending: [] }) : out([]);
      },
    },
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" },
  } as never);
  registerTaskTools(core as unknown as CoreApi);
  core.setPartner({ onTrigger: () => {} });
  core.setRunner({ harness: { start: async () => ({}), available: async () => [] }, send: async (id: string, text: string) => (sent.push({ id, text }), { delivered: "prompted" as const }), interrupt: async () => {}, drop: async () => {}, noteMade: async (id: string) => void core.log.append({ stream: `task:${id}`, origin: "system", kind: "commits_made", body: { taskId: id, commits: [] } }) } as unknown as Runner);
  stops.push(() => core.stop(), ...(o.dir ? [] : [t.cleanup]));
  const say = (kind: string, id: string, body: object) => core.log.append({ stream: `task:${id}`, origin: kind === "task_open" ? "partner" : "task", kind, body: { taskId: id, ...body } } as never);
  const flush = async (n = 40) => {
    for (let i = 0; i < n; i++) await tick();
  };
  return {
    core, clock, w, t, sent, facts, prompts, say, flush,
    cards: () => core.log.read({ kinds: ["decision"], limit: 50 }).map((e) => e.body as Bodies["decision"]),
    acts: () => core.log.read({ kinds: ["pr_finish"], limit: 50 }).map((e) => e.body as PrFinishBody),
    /** The writer, its pull request seen, and a reviewer that passed it. */
    work: async () => {
      say("task_open", "t1", { title: "Fix the export", project: "", place: { kind: "none" }, harness: "codex", brief: "Fix the export and open a pull request" });
      say("checkpoint", "t1", { text: "opened it", owns: [PR] });
      say("task_open", "rev", { title: "Review #41", project: "", place: { kind: "none" }, harness: "codex", brief: `Review ${PR} and change nothing` });
      say("task_event", "rev", { type: "tool", tool: { id: "x", name: "Bash", input: { command: "gh pr diff 41" }, ok: true } });
      say("report", "rev", { state: "progress", summary: `Reviewed ${PR} at ${HEAD.slice(0, 7)}: passes, nothing left.`, evidence: [], questions: [] });
      say("commits_made", "t1", { commits: [HEAD] });
      await core.work.owned.sweep();
      core.tasks.setState("t1", "working", "hot");
      sent.length = 0;
    },
    allow: () => {
      core.finishCard!({ orgs: ["acme"], said: SAID });
      const d = core.log.read({ kinds: ["decision"], limit: 50 }).at(-1)!.body as Bodies["decision"];
      core.decisions.decide(d.decisionId, "go");
      if (!o.asksDeploys) core.standing.keepDeploys("acme/board", "no");
      return d;
    },
    ask: async (text = `Merge ${PR}?`) => {
      const p = core.mcp.call({ role: "task", taskId: "t1" }, "report_to_main", { state: "needs_input", summary: "Green and reviewed.", evidence: [], questions: [{ text, blocking: true, default: "Merge it", reversible: false }] });
      let over = false;
      void p.finally(() => (over = true));
      for (let i = 0; i < 300 && !over; i++) (await tick(), i % 20 === 19 && clock.advance(500));
      await flush();
      return String(await p);
    },
  };
}

const step = async (h: ReturnType<typeof boot>, minutes: number) => { for (let i = 0; i < minutes; i++) (h.clock.advance(60_000), await h.flush(60)); };
/** Ducter's own watch over its pull requests looks, and what it sees is looked into. */
const seen = async (h: ReturnType<typeof boot>) => { await h.core.work.owned.sweep(); await step(h, 4); };

test("without the permission a merge is asked, as ever; the card's own tap turns it on, a program's yes doesn't", async () => {
  const h = boot();
  await h.work();
  await h.ask();
  expect(h.cards().map((d) => d.question)).toEqual([`Merge ${PR}?`]);
  expect(h.w.merges).toEqual([]);
  h.core.finishCard!({ orgs: ["acme"], said: SAID });
  const d = h.cards().at(-1)!;
  expect(() => h.core.decisions.decide(d.decisionId, "go", undefined, { relayed: "cli" } as never)).toThrow("only the user's own tap");
  expect(h.core.standing.list()).toEqual([]);
  h.core.decisions.decide(d.decisionId, "go");
  expect(h.core.standing.list()).toMatchObject([{ action: "pr_finish", orgs: ["acme"] }]);
});

test("a task asks for the merge: Ducter does it, no card, and it is in Done for you with their words, after a restart too", async () => {
  const h = boot();
  await h.work();
  h.allow();
  const said = await h.ask();
  expect(said).toContain("Ducter merged acme/board#41");
  expect(said).toContain("Don't merge or approve it again");
  expect(h.cards()).toHaveLength(1); // the permission's own
  expect(h.w.merges).toEqual([HEAD]);
  const item = { kind: "changed", sub: "merge", to: PR, link: URL_, go: { by: "said", words: SAID }, finish: { state: "merged", review: "Review #41" } };
  const items = (c: Core) => c.did.query({}).items.filter((x) => x.sub === "merge" || x.sub === "approve" || x.sub === "auto");
  expect(items(h.core)).toMatchObject([item]);
  await h.core.stop();
  const b = boot({ dir: h.t, world: h.w });
  expect(items(b.core)).toMatchObject([item]);
  expect(h.w.merges).toHaveLength(1);
});

test("one that isn't such a pull request is asked, with why", async () => {
  const w = world();
  w.pull.baseRefName = "release/1.2";
  const h = boot({ world: w });
  await h.work();
  h.allow();
  await h.ask();
  expect(h.cards().at(-1)!.question).toContain(`Merge ${PR}?\n\n`);
  expect(h.cards().at(-1)!.question).toMatch(/doesn't go into the default branch|不是合进默认分支/);
  expect(w.merges).toEqual([]);
});

test("a check still running: the task waits without a card, and Ducter merges it by its own look once it is green", async () => {
  const w = world();
  w.commit = { oid: HEAD, ...roll("PENDING", run1("test"), run1("e2e", { status: "IN_PROGRESS", conclusion: null })) };
  const h = boot({ world: w });
  await h.work();
  h.allow();
  expect(await h.ask()).toContain("looks again by itself");
  expect(h.cards()).toHaveLength(1);
  w.commit = { oid: HEAD, ...roll("SUCCESS", run1("test"), run1("e2e")) };
  await seen(h);
  expect(w.merges).toEqual([HEAD]);
});

test("asked to ask first about the task: nothing goes, also once that task has ended", async () => {
  for (const end of [false, true]) {
    const h = boot();
    await h.work();
    h.allow();
    h.core.standing.hear("k", { kind: "grant", action: "ask_first", taskId: "t1", quote: "这个先问我" }, new Date().toISOString());
    if (end) h.core.tasks.setState("t1", "done", "parked");
    h.clock.advance(31_000);
    await h.flush(120);
    expect([h.w.merges, h.acts()]).toEqual([[], []]);
  }
});

test("their own words reach the reading, and a Not now about it holds without one", async () => {
  const h = boot();
  await h.work();
  h.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "#41 先别合，等周五" } });
  h.allow();
  await h.ask();
  expect(h.prompts[0]).toContain("#41 先别合，等周五");
  const b = boot();
  await b.work();
  await b.ask();
  b.core.decisions.decide(b.cards()[0]!.decisionId, "hold");
  b.allow();
  b.clock.advance(31_000);
  await b.flush(120);
  expect([b.w.merges, b.prompts]).toEqual([[], []]);
});

test("a resting task isn't told to ask for a merge that is Ducter's; when it turns out to be theirs, it is", async () => {
  const w = world();
  w.commit = { oid: HEAD, ...roll("PENDING", run1("test"), run1("e2e", { status: "IN_PROGRESS", conclusion: null })) };
  const h = boot({ world: w });
  await h.work();
  h.allow();
  const rest = async (summary: string, wait: number) => {
    h.core.tasks.setState("t1", "working", "hot");
    h.say("report", "t1", { state: "done", summary, questions: [], evidence: [] });
    h.core.tasks.setState("t1", "done", "warm");
    h.clock.advance(wait);
    await h.flush();
  };
  await rest("Green and reviewed. Not merged.", SETTLE_MS);
  expect(h.facts.at(-1)!.prs[0]!.stands).toContain("Ducter merges it by itself");
  expect(h.sent.filter((m) => m.text.includes("needs_input"))).toEqual([]);
  w.pull.labels = { totalCount: 1, nodes: [{ name: "hold" }] };
  await seen(h);
  await rest("Still not merged.", AGAIN_MS);
  expect(h.sent.filter((m) => m.text.includes("needs_input")).map((m) => m.id)).toContain("t1");
  expect(w.merges).toEqual([]);
});

// What the second independent check found, through the core.
test("C1 the writer waits for the person's answer about this very pull request: not merged meanwhile", async () => {
  const h = boot();
  await h.work(); h.allow();
  // Any plain question of its own that the reading leaves with the person.
  h.core.log.append({ stream: "task:t1", origin: "task", kind: "decision", body: { decisionId: "d_q1", taskId: "t1", question: `${PR} drops the old column. Keep it or drop it?`, goLabel: "Drop it", defaultOption: "hold", reversible: false } } as never);
  await h.flush();
  h.clock.advance(31_000); await h.flush(120);
  expect({ open: h.core.decisions.isPending("d_q1"), merges: h.w.merges, seen: h.prompts[0]?.includes("old column") }).toEqual({ open: true, merges: [], seen: true });
});
test("C2 two reviewers through the core, one failed it", async () => {
  const h = boot({ judge: { clear: undefined } });
  await h.work();
  h.say("task_open", "bad", { title: "Second review", project: "", place: { kind: "none" }, harness: "codex", brief: `Review ${PR} and change nothing` });
  h.say("task_event", "bad", { type: "tool", tool: { id: "x", name: "Bash", input: { command: "gh pr diff 41" }, ok: true } });
  // it spoke first, then the pass, then its finding
  h.say("report", "bad", { state: "progress", summary: `Reviewed ${PR} at ${HEAD.slice(0, 7)}: must not merge, it deletes rows.`, evidence: [], questions: [] });
  h.say("task_open", "rev3", { title: "Third", project: "", place: { kind: "none" }, harness: "codex", brief: `Review ${PR} and change nothing` });
  h.say("task_event", "rev3", { type: "tool", tool: { id: "x", name: "Bash", input: { command: "gh pr diff 41" }, ok: true } });
  h.say("report", "rev3", { state: "progress", summary: `Reviewed ${PR} at ${HEAD.slice(0, 7)}: passes.`, evidence: [], questions: [] });
  h.allow();
  h.clock.advance(31_000); await h.flush(120);
  expect({ merges: h.w.merges, seen: h.prompts.at(-1)?.includes("deletes rows") }).toEqual({ merges: [], seen: true });
});
test("C3 the reading fails once: what the card says, then the next look", async () => {
  const h = boot({ judge: new Proxy({}, { ownKeys() { throw new Error("no model"); } }) as never });
  await h.work(); h.allow();
  const said = await h.ask();
  expect(h.cards().at(-1)!.question).not.toMatch(/didn't go through|没合成/);
});
test("C4 closed without a merge after the /lgtm: Done for you", async () => {
  const w = botWorld(); const h = boot({ world: w });
  await h.work(); h.allow();
  await step(h, 8);
  expect(w.posts).toEqual(["/lgtm"]);
  w.pull.state = "CLOSED";
  h.clock.advance(31_000); await h.flush(200);
  expect(h.core.did.query({}).items.find((x) => x.sub === "approve")?.finish?.state).toBe("closed");
});
test("C5 GitHub unread when asked: no card, and Ducter merges it once it can", async () => {
  const w = world(); w.dead = true;
  const h = boot({ world: w });
  await h.work(); h.allow();
  await h.ask();
  w.dead = false;
  h.clock.advance(31_000); await h.flush(200);
  expect(h.cards()).toHaveLength(1);
  expect(w.merges).toEqual([HEAD]);
});
test("C5 a card that is up already closes when Ducter finishes it after all; a question about it doesn't", async () => {
  const w = world();
  w.pull.labels = { totalCount: 1, nodes: [{ name: "hold" }] };
  const h = boot({ world: w });
  await h.work();
  h.allow();
  await h.ask();
  const id = h.cards().at(-1)!.decisionId;
  expect(h.core.decisions.isPending(id)).toBe(true);
  w.pull.labels = { totalCount: 0, nodes: [] };
  await seen(h);
  expect([w.merges, h.core.decisions.isPending(id)]).toEqual([[HEAD], false]);
});

test("another review under way: no card; ended without a word, the card names it", async () => {
  const h = boot();
  await h.work();
  h.allow();
  h.say("task_open", "r2", { title: "Safety review", project: "", place: { kind: "none" }, harness: "codex", brief: `Review ${PR} for safety` });
  h.core.tasks.setState("r2", "working", "hot");
  expect(await h.ask()).toContain("looks again by itself");
  expect([h.cards().length, h.w.merges]).toEqual([1, []]);
  h.core.tasks.setState("r2", "failed", "parked");
  await h.ask();
  expect(h.cards().at(-1)!.question).toMatch(/"Safety review" was given it and ended without saying|接了它的「Safety review」没说结果就结束了/);
  expect(h.w.merges).toEqual([]);
});

// A question that isn't about it holds nothing.
const rested = async (h: ReturnType<typeof boot>) => { h.clock.advance(31_000); await h.flush(200); };
const q = (h: ReturnType<typeof boot>, task: string | undefined, question: string) => { const id = `d_${Math.random().toString(36).slice(2, 8)}`; h.core.log.append({ stream: task ? `task:${task}` : "channel", origin: task ? "task" : "partner", kind: "decision", body: { decisionId: id, ...(task ? { taskId: task } : {}), question, goLabel: "Yes", defaultOption: "hold", reversible: true } } as never); return id; };
test("Q1 the writer asks about its next work, naming no number: the reviewed one is still finished", async () => {
  const h = boot(); await h.work(); h.allow();
  q(h, "t1", "Should the new settings page use blue or grey?"); await h.flush();
  await rested(h);
  expect(h.w.merges).toEqual([HEAD]);
});
test("Q2 after /lgtm, the writer asks about something else: the approval stays", async () => {
  const w = botWorld(); const h = boot({ world: w }); await h.work(); h.allow();
  await rested(h); for (let i = 0; i < 6; i++) (h.clock.advance(60_000), await h.flush(60));
  expect(w.posts).toEqual(["/lgtm"]);
  q(h, "t1", "Which phone should I look at the photo grid on?"); await h.flush();
  h.clock.advance(25_000); await h.flush(300);
  const told = h.core.log.read({ stream: "channel", kinds: ["job_status"], limit: 20 }).map((e) => (e.body as { text?: string }).text).filter((x) => x?.includes("took the approval back"));
  expect({ posts: w.posts, told }).toEqual({ posts: ["/lgtm"], told: [] });
});
test("Q3 'ask before I go on' switched off: a merge card is up, then the permission is kept: it is finished", async () => {
  const h = boot(); (h.core.settings as unknown as { set?: (x: object) => void }).set?.({ handedGo: false });
  await h.work(); await h.ask();
  expect(h.cards()).toHaveLength(1);
  h.allow(); await rested(h);
  expect(h.w.merges).toEqual([HEAD]);
});
test("where a merge starts something out of sight: one card for the repository, only their own tap answers it, and it goes on from there", async () => {
  for (const option of ["go", "hold"] as const) {
    const h = boot({ world: botWorld(), asksDeploys: true });
    await h.work(); h.allow();
    await step(h, 8);
    const ask = h.cards().filter((d) => d.deploys);
    expect(ask.map((d) => [d.deploys!.repo, d.defaultOption])).toEqual([["acme/board", "hold"]]);
    expect(h.w.posts).toEqual([]);
    expect(() => h.core.decisions.decide(ask[0]!.decisionId, "go", undefined, { relayed: "cli" } as never)).toThrow("only the user's own tap");
    h.core.decisions.decide(ask[0]!.decisionId, option);
    await step(h, 8);
    expect([h.w.posts, h.core.standing.deploys("acme/board"), h.cards().filter((d) => d.deploys).length]).toEqual([option === "go" ? ["/lgtm"] : [], option === "go" ? "no" : "yes", 1]);
    // The permission taken back takes the answer with it.
    h.core.standing.revoke(h.core.standing.list()[0]!.id);
    expect(h.core.standing.deploys("acme/board")).toBeUndefined();
  }
});
