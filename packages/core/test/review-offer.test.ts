// D806: a new review request is not a to-do offer while a review Keep covers it; otherwise its
// card says the literal thing. hel, 2026-12-03 06:52: hawkingrei asked for wey-gu's review on
// nowledge-co/mem#12223 while the Keep 「nowledge-co 自动 PR 评审」 reviewed nowledge-co's PRs every
// round; at 06:53 the GitHub source still put up an urgent card "你的待办里有一个新的：「…」，要我开始吗？"
// (Go 接下), and the partner, reading an item with no word of a review, said nobody had asked for one.
import { afterEach, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Bodies, LogEvent, Runner, TaskCard } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { startCore, triggersPartner } from "../src/core.ts";
import { ghReviewOwners } from "../src/review-cover.ts";
import { renderHistoryLine } from "../../partner/src/render.ts";
import { fakeGh, type FakeIssue } from "./fake-gh-issues.ts";
import { tempDir, tick } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});
const flush = async () => {
  for (let i = 0; i < 40; i++) await tick();
};

function home() {
  const t = tempDir();
  const clock = new FakeClock(Date.parse("2026-12-03T06:40:00Z"));
  const gh = fakeGh([]);
  const homeDir = join(t.dir, "home");
  mkdirSync(homeDir);
  const core = startCore({ dataDir: join(t.dir, "data"), port: 0, push: false, batchMs: 5, clock, homeClones: async () => ({ clones: [], canRead: false }), keeps: { endAsk: async () => ({ none: true }) }, taskSources: { ghRun: gh.run, ghEnv: {}, home: homeDir, pollMs: 3_600_000, boundMs: 0, quietMs: 0, today: () => "2026-12-03" } });
  stops.push(t.cleanup, () => core.stop());
  core.push.setSettings({ quiet: null, quietOff: true });
  core.setPartner({ onTrigger: () => {} });
  const opened: { title: string; brief: string; needs?: unknown }[] = [];
  let n = 0;
  core.setRunner({
    harness: { start: async () => ({}), available: async () => [] },
    async openTask(input: { title: string; brief: string; needs?: unknown }): Promise<TaskCard> {
      const taskId = `rv${++n}`;
      core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_open", body: { taskId, title: input.title, project: "", place: { kind: "none" }, harness: "codex", brief: input.brief, ...(input.needs ? { needs: input.needs } : {}) } as Bodies["task_open"] });
      core.tasks.setState(taskId, "working", "hot");
      opened.push(input);
      return core.tasks.get(taskId) as TaskCard;
    },
    send: async () => ({ delivered: "prompted" as const }),
    interrupt: async () => {},
    drop: async () => {},
  } as unknown as Runner);
  const pr = (repo: string, number: number, title: string, author: string) => {
    const i: FakeIssue = { repo, number, title, state: "open", pr: true, review: true, author };
    gh.issues.push(i);
    gh.touch(i);
  };
  const offers = () => core.log.read({ stream: "channel", kinds: ["decision"] }).map((e) => e.body as Bodies["decision"]).filter((b) => b.src?.kind === "offer");
  const seen = () => core.log.read({ stream: "channel", kinds: ["source_seen"] });
  return { clock, gh, core, opened, pr, offers, seen };
}

/** hel's Keep: an hourly review routine whose round reviewed nowledge-co/mem#12182 and posted it (its report's evidence). */
async function reviewKeep(h: ReturnType<typeof home>) {
  const made = await h.core.keeps.make({ title: "nowledge-co 自动 PR 评审", said: "每小时评审 nowledge-co 请我 review 的 PR", brief: "Review the pull requests nowledge-co asks wey-gu to review.", wake: { at: { kind: "time", every: "hours", hours: 1, time: "18:51", zone: "world", tz: "Asia/Shanghai" } }, whenWords: "从 18:51 起每 1 小时", lookNow: true });
  if (!made.ok) throw new Error(made.error);
  await flush();
  const taskId = `rv${h.opened.length}`;
  h.core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "task_event", body: { taskId, role: "tool", tool: { name: "Bash", input: { command: "cd /tmp/e && gh pr review 12182 -R nowledge-co/mem --comment --body-file review-mem-12182.md" } } } });
  h.core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "report", body: { taskId, state: "done", summary: "两条评审都已经发到 GitHub。", questions: [], evidence: [{ kind: "url", label: "mem#12182 评审", ref: "https://github.com/nowledge-co/mem/pull/12182#pullrequestreview-6159857860" }] } });
  await flush();
  return made.keep;
}

test("hel's shape: a review request where the review Keep already reviews is its work: no to-do card, the partner not woken", async () => {
  const h = home();
  const ts = h.core.taskSources;
  await ts.add("github");
  await ts.look(); // the first look only learns
  const keep = await reviewKeep(h);
  h.clock.advance(10 * 60_000 + 1_000);
  h.pr("nowledge-co/mem", 12223, "improve(hawdb): fold the small reads", "hawkingrei");
  await ts.look();
  h.clock.advance(4 * 60_000);
  await ts.look();
  expect(h.offers()).toEqual([]);
  const covered = h.seen().map((e) => e as LogEvent).filter((e) => (e.body as Bodies["source_seen"]).coveredBy);
  expect(covered).toHaveLength(1);
  expect((covered[0]!.body as Bodies["source_seen"]).coveredBy).toEqual({ keepId: keep.keepId, title: "nowledge-co 自动 PR 评审" });
  expect((covered[0]!.body as Bodies["source_seen"]).item).toMatchObject({ ref: "nowledge-co/mem#12223", review: true, author: "hawkingrei" });
  expect(triggersPartner(covered[0]!)).toBe(false);
});

test("with no Keep covering it, the card says whose pull request waits for the person's review, and Go starts a review", async () => {
  const h = home();
  h.core.settings.set({ language: "zh" });
  const ts = h.core.taskSources;
  await ts.add("github");
  await ts.look();
  await reviewKeep(h); // it reviews nowledge-co's: another owner's request is not its
  h.clock.advance(10 * 60_000 + 1_000);
  h.pr("acme/web", 42, "Keep the page on login", "hawkingrei");
  await ts.look();
  h.clock.advance(4 * 60_000);
  await ts.look();
  const [card] = h.offers();
  expect(card?.question).toBe("hawkingrei 的 PR #42「Keep the page on login」在等你 review。");
  expect(card?.goLabel).toBe("去 review");
  expect(card?.src?.items?.[0]?.item).toMatchObject({ review: true, author: "hawkingrei" });

  // The partner reads it as a review request, never as an assigned to-do.
  const e = h.core.log.read({ stream: "channel", kinds: ["decision"] }).find((x) => (x.body as Bodies["decision"]).decisionId === card!.decisionId)!;
  const line = renderHistoryLine(e, { taskTitle: () => undefined, decision: () => undefined } as never);
  expect(line).toContain("a review request: hawkingrei's pull request asks for the user's review");

  // Go: one task that reviews it (needs.reviews), its brief a review's, never a fix of its own.
  h.core.decisions.decide(card!.decisionId, "go");
  // The hand-over looks for the repository on this home first: wait for its task to open.
  for (let i = 0; i < 1500 && !h.opened.some((o) => o.title === "Keep the page on login"); i++) h.clock.advance(1_000), await new Promise((r) => setTimeout(r, 10));
  const t = h.opened.find((o) => o.title === "Keep the page on login")!;
  expect(t.needs).toEqual({ reviews: true });
  expect(t.brief).toContain("This task reviews GitHub pull request acme/web#42");
  expect(t.brief).toContain("review_report");
});

test("a paused or ended review Keep covers nothing: the request is offered, in its own words", async () => {
  const h = home();
  const ts = h.core.taskSources;
  await ts.add("github");
  await ts.look();
  const keep = await reviewKeep(h);
  await h.core.keeps.act(keep.keepId, { action: "pause" }, "tap");
  h.clock.advance(10 * 60_000 + 1_000);
  h.pr("nowledge-co/mem", 12223, "improve(hawdb): fold the small reads", "hawkingrei");
  await ts.look();
  h.clock.advance(4 * 60_000);
  await ts.look();
  expect(h.offers().map((o) => o.question)).toEqual(["hawkingrei's pull request #12223 “improve(hawdb): fold the small reads” is waiting for your review."]);
});

test("a `gh pr review` names its owner by -R, --repo, --repo= or the PR's URL; nothing else counts", () => {
  expect(ghReviewOwners("gh pr review 12182 -R nowledge-co/mem --comment --body-file x.md")).toEqual(["nowledge-co"]);
  expect(ghReviewOwners("cd x && gh pr review 1 --repo Acme/web --approve")).toEqual(["acme"]);
  expect(ghReviewOwners("gh pr review --repo=acme/web 1")).toEqual(["acme"]);
  expect(ghReviewOwners("gh pr review https://github.com/acme/web/pull/9 --approve")).toEqual(["acme"]);
  expect(ghReviewOwners("gh pr view 1 -R acme/web")).toEqual([]);
  expect(ghReviewOwners("echo 'gh pr review 1 -R acme/web'")).toEqual([]);
});
