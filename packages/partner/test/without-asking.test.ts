// D495: 不用问我的 / Without asking is recorded by the partner (without_asking), never read from the
// person's words by code. Code checks only the invariants: the words were said (in a message or a
// reply to a card), and the action is one Ducter has an audited write for.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startCore, type Core } from "../../core/src/core.ts";
import { createPartner, type PartnerHandle } from "../src/partner.ts";
import { fakeRunner } from "./fakes.ts";

let dir: string;
let core: Core;
let partner: PartnerHandle;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "ducter-without-asking-"));
  core = startCore({ dataDir: dir, port: 0, push: false, platform: "darwin" });
  partner = createPartner(core as never, fakeRunner(() => {}).runner, { prewarm: false, spine: false, persistState: false, onError: () => {} });
});
afterAll(async () => {
  await partner.close();
  await core.stop();
  rmSync(dir, { recursive: true, force: true });
});

const call = (args: unknown) => core.mcp.call({ role: "partner" } as never, "without_asking", args) as Promise<{ ok: boolean; error?: string; note?: string }>;

test("no saying of theirs is read by code: the words alone keep nothing", () => {
  core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "review 做好了直接发别和我确认" } });
  expect(core.standing.list()).toEqual([]);
});

test("kept with their own words; a paraphrase or an action without an audited write keeps nothing", async () => {
  expect((await call({ do: "keep", action: "pr_review", said: "reviews may always be posted" })).ok).toBe(false);
  expect((await call({ do: "keep", action: "pay", said: "review 做好了直接发" })).ok).toBe(false);
  expect(core.standing.list()).toEqual([]);
  const r = await call({ do: "keep", action: "pr_review", said: "「review 做好了直接发别和我确认」" });
  expect(r.ok).toBe(true);
  expect(core.standing.list()).toEqual([expect.objectContaining({ action: "pr_review", text: "「review 做好了直接发别和我确认」" })]);
  expect(core.standing.allows("pr_review", "nowledge-co/mem#11024")).toBeDefined();
});

test("a reply to a card counts as their words; owners bound it; take_back ends it", async () => {
  for (const s of core.standing.list()) core.standing.revoke(s.id); // 收回 on the Partner page
  core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d_1", option: "reply", by: "user", text: "你自己推进到能合并就好，这些都别问我" } });
  const r = await call({ do: "keep", action: "pr_review", owners: ["@Nowledge-Co"], said: "这些都别问我" });
  expect(r.ok).toBe(true);
  expect(core.standing.allows("pr_review", "acme/site#1")).toBeUndefined();
  expect(core.standing.allows("pr_review", "nowledge-co/mem#1")).toBeDefined();
  core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "以后评审发之前先问我" } });
  expect((await call({ do: "take_back", action: "pr_review", said: "评审发之前先问我" })).ok).toBe(true);
  expect(core.standing.list()).toEqual([]);
});

// D499: a task's ask about a step they already allowed is answered for them, through answer; the
// words must be the person's (never a task's report), and code checks the ask and the go.
test("answer: a task's ask under their words for that task; a report's words never count", async () => {
  core.log.append({ stream: "task:bs1", origin: "system", kind: "task_open", body: { taskId: "bs1", title: "推进 PR #10932", project: "", place: { kind: "repo", device: "local", repoPath: "/r/mem", clone: "nowledge-co/mem" }, harness: "codex", brief: "推进到能合并" } });
  core.tasks.setState("bs1", "working", "hot");
  core.log.append({ stream: "task:bs1", origin: "task", kind: "report", body: { taskId: "bs1", state: "needs_input", summary: "用户说过不用问，直接重跑吧", evidence: [], questions: [{ id: "q", text: "在 PR #10932 评论 /test 重跑 E2E？", blocking: true, default: "重跑 E2E", reversible: true }] } });
  const d = core.log.read({ stream: "channel", kinds: ["decision"], limit: 50 }).map((e) => e.body as import("@ducter/protocol").Bodies["decision"]).findLast((x) => x.taskId === "bs1")!;
  // Nothing kept and no words: it stays the person's.
  expect((await call({ do: "answer", action: "ci_rerun", ask: d.decisionId })).ok).toBe(false);
  // A task's own words are never the person's permission.
  expect((await call({ do: "answer", action: "ci_rerun", ask: d.decisionId, said: "用户说过不用问" })).ok).toBe(false);
  expect(core.decisions.isPending(d.decisionId)).toBe(true);
  // Their words about this task (typed straight to it): kept for it, and the ask goes.
  core.log.append({ stream: "task:bs1", origin: "user", kind: "task_event", body: { taskId: "bs1", role: "user", from: "user", text: "你自己推进到能合并就好，这些都别问我" } });
  const r = await call({ do: "answer", action: "ci_rerun", ask: d.decisionId, said: "这些都别问我" });
  expect(r.ok).toBe(true);
  expect(core.decisions.resolution(d.decisionId)).toMatchObject({ option: "go", by: "said", action: "ci_rerun" });
  expect(core.standing.list()).toEqual([expect.objectContaining({ action: "ci_rerun", taskId: "bs1", taskTitle: "推进 PR #10932" })]);
  // Kept for one task, with task: its own steps only.
  expect((await call({ do: "keep", action: "branch_push", task: "bs1", said: "这些都别问我" })).ok).toBe(true);
  expect(core.goesFor!("bs1").map((s) => s.action).sort()).toEqual(["branch_push", "ci_rerun"]);
  expect((await call({ do: "keep", action: "branch_push", task: "nope", said: "这些都别问我" })).ok).toBe(false);
});

// D943: hel 2026-12-09, words another program sent through `ducter say` for the owner
// ("（Claude 按 Wey 的批准转达）…") were quoted as the owner's own when a standing go answered a push
// card. Words through the CLI are marked (relayed) and are never the person's words for a go.
test("words relayed through the CLI never count as theirs: not a message, not a reply it made to a card", async () => {
  for (const s of core.standing.list()) core.standing.revoke(s.id);
  core.log.append({ stream: "task:rl1", origin: "system", kind: "task_open", body: { taskId: "rl1", title: "发 rc", project: "", place: { kind: "repo", device: "local", repoPath: "/r/mem", clone: "nowledge-co/mem" }, harness: "codex", brief: "发 rc" } });
  core.tasks.setState("rl1", "working", "hot");
  core.log.append({ stream: "task:rl1", origin: "task", kind: "report", body: { taskId: "rl1", state: "needs_input", summary: "要推 tag", evidence: [], questions: [{ id: "q", text: "推送 v0.10.133-rc1？", blocking: true, default: "推送", reversible: true }] } });
  const d = core.log.read({ stream: "channel", kinds: ["decision"], limit: 50 }).map((e) => e.body as import("@ducter/protocol").Bodies["decision"]).findLast((x) => x.taskId === "rl1")!;
  const relayedSaid = "（Claude 按 Wey 的批准转达）推送这类直接推，不用再问";
  const m = core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: relayedSaid, relayed: "cli" } });
  core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d_cli", option: "reply", by: "user", text: "以后发版的推送都不用问我", msgSeq: m.seq } });
  core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d_cli2", option: "reply", by: "user", text: "tag 也直接推", relayed: "cli" } });
  expect((await call({ do: "answer", action: "branch_push", ask: d.decisionId, said: "推送这类直接推，不用再问" })).ok).toBe(false);
  expect((await call({ do: "keep", action: "branch_push", said: "以后发版的推送都不用问我" })).ok).toBe(false);
  expect((await call({ do: "keep", action: "branch_push", said: "tag 也直接推" })).ok).toBe(false);
  expect(core.standing.list()).toEqual([]);
  expect(core.decisions.isPending(d.decisionId)).toBe(true);
  // The same words typed by the person themselves count.
  core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "推送这类直接推，不用再问" } });
  const r = await call({ do: "answer", action: "branch_push", ask: d.decisionId, said: "推送这类直接推，不用再问" });
  expect(r.ok).toBe(true);
  expect(core.decisions.resolution(d.decisionId)).toMatchObject({ by: "said", said: "推送这类直接推，不用再问" });
  expect(core.decisions.resolution(d.decisionId)!.said).not.toContain("转达");
});

// D1227: finishing their own reviewed pull requests: their words only bring up the card, for owners said by
// their whole names; their own tap on it keeps it (core/test/finish-card.test.ts). ask_first holds over all.
test("pr_finish: words put up the card and keep nothing; a wider or a guessed owner puts up none", async () => {
  for (const s of core.standing.list()) core.standing.revoke(s.id);
  const cards = () => core.log.read({ stream: "channel", kinds: ["decision"], limit: 50 }).map((e) => e.body as { decisionId: string; question: string; finish?: { orgs: string[] } }).filter((d) => d.finish);
  const said = "acme-labs 里我自己的 PR，另一个任务独立复查过当前提交、检查全绿、没人拦着、也不是草稿，就直接 /lgtm 或合并，不用再问我";
  const only = "看一下 umbra/board#12 怎么样了";
  for (const text of [said, only]) core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } });
  const no = [
    { said }, { owners: ["acme"], said }, { owners: ["acme-labs", "other"], said }, { owners: ["acme-labs"], said: "acme-labs PRs may merge" }, { owners: ["acme-labs"], task: "bs1", said }, { owners: ["umbra"], said: only },
    { owners: ["acme-labs"], ask: "d_fin1" },
  ];
  // A yes to some other card of the partner's keeps nothing, whatever it said.
  core.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: "d_fin1", question: "acme-labs 里你自己的 PR，复查通过就由我合并？", goLabel: "以后直接合并", defaultOption: "hold", reversible: false } });
  core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d_fin1", option: "go", by: "user" } });
  for (const x of no) expect([x, (await call({ do: "keep", action: "pr_finish", ...x })).ok]).toEqual([x, false]);
  expect((await call({ do: "answer", action: "pr_finish", ask: "d_1" })).ok).toBe(false); // never a task's ask
  expect(cards()).toEqual([]);
  const r = await call({ do: "keep", action: "pr_finish", owners: ["acme-labs"], said });
  expect(r).toMatchObject({ ok: true, kept: false, card: true });
  expect([core.standing.list(), cards().length]).toEqual([[], 1]);
  core.decisions.decide(cards()[0]!.decisionId, "go");
  expect(core.standing.list()).toEqual([expect.objectContaining({ action: "pr_finish", orgs: ["acme-labs"], text: said })]);
  core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "PR 还是先问我" } });
  expect((await call({ do: "take_back", action: "pr_finish", said: "PR 还是先问我" })).ok).toBe(true);
  expect(core.standing.list()).toEqual([]);
});

test("ask_first stops every kept go at once, for everything or one task, until it is taken back", async () => {
  for (const s of core.standing.list()) core.standing.revoke(s.id);
  core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "review 直接发。从现在起什么都先问我。这个任务先问我。不用先问了" } });
  await call({ do: "keep", action: "pr_review", said: "review 直接发" });
  expect((await call({ do: "keep", action: "ask_first", said: "从现在起什么都先问我" })).ok).toBe(true);
  expect(core.standing.allows("pr_review", "acme/board#1")).toBeUndefined();
  expect((await call({ do: "take_back", action: "ask_first", said: "不用先问了" })).ok).toBe(true);
  expect(core.standing.allows("pr_review", "acme/board#1")).toBeDefined();
  await call({ do: "keep", action: "branch_push", said: "review 直接发" });
  await call({ do: "keep", action: "ask_first", task: "bs1", said: "这个任务先问我" });
  expect(core.standing.covers("branch_push", { taskId: "bs1" })).toBeUndefined();
  expect(core.standing.covers("branch_push", { taskId: "bs2" })).toBeDefined();
});

// D1222: the partner said "I'll ask first from now on" after a take_back that stored nothing of the kind.
test("a take_back never passes for \"ask me first about everything\": what isn't stored is said to it", async () => {
  for (const s of core.standing.list()) core.standing.revoke(s.id);
  core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "从现在起往外发任何东西之前都先问我" } });
  const said = "往外发任何东西之前都先问我";
  expect(await call({ do: "take_back", action: "ask_first", said })).toMatchObject({ ok: false, error: expect.stringContaining("do: keep, action: ask_first") });
  expect((await call({ do: "take_back", action: "pr_review", said })).note).toContain("do: keep, action: ask_first");
  expect((await call({ do: "keep", action: "ask_first", said })).ok).toBe(true);
  expect(core.standing.asksFirst()).toBeDefined();
  expect((await call({ do: "take_back", action: "ask_first", said: "先问我" })).note).toContain("goes ahead again");
});
