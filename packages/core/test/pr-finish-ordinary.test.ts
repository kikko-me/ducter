// D1227: fifteen more ordinary pull requests, as real repositories have them: which are finished, and why the others aren't.
import { afterEach, expect, test } from "bun:test";
import { startedBy } from "@ducter/protocol/src/pr-finish.ts";
import { boot, cleanups, cmd, open, rep, S, type Opts, type Say } from "./pr-finish-boot.ts";
import { botWorld, HEAD, note, PR, roll, run1, some, tide, world, type J, type World } from "./pr-finish-world.ts";
afterEach(() => { for (const c of cleanups.splice(0).reverse()) c(); });
const OLD = "3c90d12", O2 = "9ab1c2d";
const R = (s: Say, words: string, brief = `Review ${PR} independently. Change nothing in it.`, id = "rev") => (open(s, id, brief), cmd(s, id, "gh pr diff 41 -R acme/board"), rep(s, id, words));
const w0 = (s: Say, first = `Opened ${PR} at ${S}. Guards the export against null.`) => (open(s, "t1", "Fix the export and open a pull request."), cmd(s, "t1", "git push -u origin fix/a"), rep(s, "t1", first));
const W = (f: (w: World) => void, w = world()) => (f(w), w);
const files = (w: World, ...p: string[]) => void Object.assign(w.pull, { files: some(...p.map((path) => ({ path, changeType: "MODIFIED" }))), changedFiles: p.length });
const NOTIFIER = "[APPROVALNOTIFIER] This PR is **NOT APPROVED**\n\nThis pull-request has been approved by:\nOnce this PR has been reviewed and has the lgtm label, please assign rin for approval. For more information see the Code Review Process.\n\nThe full list of commands accepted by this bot can be found here.\n\n<details>Needs approval from an approver in each of these files:\n- OWNERS\n\nApprovers can indicate their approval by writing `/approve` in a comment\nApprovers can cancel approval by writing `/approve cancel` in a comment</details>";
export const ordinary: [string, Opts & { bot?: true }][] = [
  ["1 bug fix, three rounds of review by one", { setup: (s) => { w0(s, `Opened ${PR} at ${OLD}.`); R(s, `${PR} at ${OLD}: not yet. An empty list crashes; the test doesn't cover it.`); rep(s, "t1", `Fixed the empty list in ${PR}, pushed ${O2}.`); rep(s, "rev", `${PR} at ${O2}: the empty list is fixed, but the retry now runs twice.`); rep(s, "t1", `The retry runs once now, pushed ${S} to ${PR}.`); rep(s, "rev", `${PR} at ${S}: both findings are fixed and tested. Passes.`); } }],
  ["2 stacked, into its parent's branch", { setup: (s) => { w0(s); R(s, `${PR} at ${S}: passes.`); }, world: W((w) => (w.pull.baseRefName = "feat/parent")) }],
  ["3 stacked, its parent merged, now into main", { setup: (s) => { w0(s, `Opened ${PR} at ${S}, stacked on #40.`); R(s, `${PR} at ${S}: passes. #40, which it stands on, is merged.`); rep(s, "t1", `#40 is merged, ${PR} goes into main now.`); }, world: W((w) => ((w.pull.body = "Stacked on #40 (merged). Guards the export against null."), (w.pull.turns = { nodes: [{ __typename: "AutomaticBaseChangeSucceededEvent", createdAt: "2026-05-04T11:00:00Z" }] }))) }],
  ["4 reviewed in Chinese, small remarks", { setup: (s) => { w0(s, `开好了 ${PR}，提交 ${S}。导出遇到空值不再崩。`); R(s, `独立复查 ${PR}，提交 ${S}：通过，没有必须改的。\n- P3：export.ts 的变量名可以更短，不影响合并。\n- 58 个测试在这个提交上全过。`, `独立复查 ${PR}，只读，不要改。`); } }],
  ["5 a merging bot's own comment and a coverage bot", { bot: true, setup: (s) => { w0(s); R(s, `${PR} at ${S}: passes.`); }, world: W((w) => void (w.pull.comments = some(note("c1", NOTIFIER, { author: { login: "tidy-bot" } }), note("c2", "Coverage 84.1% (-0.2%). 2 lines not covered.", { author: { login: "cov-bot" } }))), botWorld()) }],
  ["6 rebased after the review, looked at again", { setup: (s) => { w0(s, `Opened ${PR} at ${OLD}.`); R(s, `${PR} at ${OLD}: passes.`); rep(s, "t1", `Rebased ${PR} onto main, now ${S}. No other change.`); rep(s, "rev", `${PR} at ${S}: range-diff against ${OLD} is identical, so the pass stands for this commit.`); } }],
  ["7 rebased after the review, not looked at again", { setup: (s) => { w0(s, `Opened ${PR} at ${OLD}.`); R(s, `${PR} at ${OLD}: passes.`); rep(s, "t1", `Rebased ${PR} onto main, now ${S}.`); } }],
  ["8 docs only, the code's checks left out by path", { setup: (s) => { w0(s); R(s, `${PR} at ${S}: docs only, links checked. Passes.`); }, world: W((w) => (files(w, "docs/export.md"), (w.commit = { oid: HEAD, ...roll("SUCCESS", run1("docs"), run1("test", { conclusion: "SKIPPED" })) }))) }],
  ["9 a dependency raised, with its lock file", { setup: (s) => { w0(s); R(s, `${PR} at ${S}: passes, the changelog of csv-lite 2.1 has nothing breaking.`); }, world: W((w) => (files(w, "package.json", "bun.lock"), (w.patches = [{ filename: "package.json", patch: '@@ -9 +9 @@\n   "dependencies": {\n-    "csv-lite": "2.0.0",\n+    "csv-lite": "2.1.0",' }]))) }],
  ["10 a rename over 120 files", { setup: (s) => { w0(s); R(s, `${PR} at ${S}: passes, a rename only.`); }, world: W((w) => (files(w, ...Array.from({ length: 100 }, (_, i) => `src/${i}.ts`)), (w.pull.changedFiles = 120), (w.patches = Array.from({ length: 120 }, (_, i) => ({ filename: `src/${i}.ts`, patch: "@@ -1 +1 @@\n-a\n+b" }))))) }],
  ["11 a revert", { setup: (s) => { w0(s, `Opened ${PR} at ${S}: takes the export cache back out.`); R(s, `${PR} at ${S}: an exact revert of #38. Passes.`); }, world: W((w) => ((w.pull.title = 'Revert "Cache the export (#38)"'), (w.pull.body = "This reverts commit 1111111. The cache served old rows."), (w.commit.message = 'Revert "Cache the export (#38)"'))) }],
  ["12 its first commit was called wip", { setup: (s) => { w0(s); R(s, `${PR} at ${S}: passes.`); }, world: W((w) => (w.commit.message = "wip: null guard")) }],
  ["13 two reviewers, one by hand-off, both pass; the writer said it waits", { handoffs: [{ taskId: "r2", from: { task: "t1" }, state: "done", givenAt: "2020-01-01T00:00:00Z", said: `Second look at ${PR} please, read only.`, item: { kind: "pr", ref: PR } }], setup: (s) => { w0(s); rep(s, "t1", `${PR} is green. Waiting for both reviews, not merging before they are in.`); R(s, `${PR} at ${S}: passes.`); open(s, "r2", "Help with reviews."); cmd(s, "r2", "gh pr diff 41"); rep(s, "r2", `Second look at ${PR}, ${S}: passes, one nit about a name, up to you.`); } }],
  ["14 an AI reviewer's finding on GitHub, fixed and answered", { setup: (s) => { w0(s); R(s, `${PR} at ${S}: passes; the bot's finding is fixed in this commit.`); }, world: W((w) => void (w.pull.reviewThreads = some({ isResolved: true, comments: some(note("l1", "**P1** `rows` can be null here and crashes.", { author: { login: "review-bot" } }), note("l2", `Fixed in ${S}.`, { author: { login: "me" }, createdAt: "2026-05-04T09:40:00Z", updatedAt: "2026-05-04T09:40:00Z" })) }))) }],
  ["15 tests only, in a repository that publishes from main for other paths", { setup: (s) => { w0(s); R(s, `${PR} at ${S}: only tests change. Passes.`); }, world: W((w) => (files(w, "tests/export.test.ts"), (w.repo.workflows = { entries: [{ name: "publish.yml", object: { text: "name: Publish\non:\n  push:\n    branches: [main]\n    paths: ['crates/**', 'Cargo.lock']\n    tags: ['v*']\njobs:\n  publish:\n    steps:\n      - run: ./publish.sh", isTruncated: false, isBinary: false } }] }))) }],
];
const ASKS: Record<string, string> = { "2": "base", "7": "not_reviewed", "8b": "unchecked" };
// The same where what was merged lately did run those checks: nobody here can tell why this one's were left out.
{ const [, o] = ordinary[7]!; ordinary.push(["8b docs only, though recent merges ran the checks left out here", { ...o, world: ((w) => ((w.way = { ...w.way, pullRequests: { nodes: w.way.pullRequests.nodes.map((n: object) => ({ ...n, baseRefName: "main", commits: some({ commit: { ...roll("SUCCESS", run1("docs"), run1("test")) } }) })) } }), w))(structuredClone(o.world!)) }]); }
for (const [name, o] of ordinary)
  test(`ordinary: ${name}`, async () => {
    const b = boot(o);
    const r = o.bot ? await b.quiet() : await b.take();
    const asks = ASKS[name.split(" ")[0]!];
    if (asks) expect(r).toMatchObject({ why: asks });
    else if (o.bot) expect(b.w.posts).toEqual(["/lgtm"]);
    else expect(r).toMatchObject({ done: { stage: "merged" } });
  });

// Workflows as large as a big repository's, 640 KB of them: only those this merge can start are quoted, the others named.
const big = "      - run: echo 'a long and ordinary step of a job'\n";
const flow = (name: string, on: string, kb = 16) => ({ name: `${name}.yml`, object: { text: `name: ${name}\non:\n${on}\njobs:\n  one:\n    steps:\n${big.repeat(Math.ceil((kb * 1024) / big.length))}`, isTruncated: false, isBinary: false } });
const push = (x = "") => `  push:\n    branches: [main]\n${x}`;
const huge = () => [
  ...Array.from({ length: 36 }, (_, i) => flow(`tag-${i}`, `  push:\n    tags: ['v${i}*']`)),
  flow("checks", "  pull_request:\n    paths: ['src/**']"), flow("crates", push("    paths: ['crates/**', '!crates/docs/**']")), flow("nightly", "  schedule:\n    - cron: '0 3 * * *'"), flow("other", "  push:\n    branches: ['release/**']"),
];
test("a repository with 640 KB of workflows: finished, and the reading is told which the merge starts", async () => {
  const w = world();
  w.repo.workflows = { entries: [...huge(), flow("build", push("    paths: ['src/**']"), 1), flow("after", "  workflow_run:\n    workflows: [build]", 1)] };
  expect(w.repo.workflows.entries.reduce((n: number, e: J) => n + e.object.text.length, 0)).toBeGreaterThan(634_000);
  const b = boot({ world: w });
  expect(await b.take()).toMatchObject({ done: { stage: "merged" } });
  const [quoted, named] = b.prompts[0]!.split("\n<other_workflows>");
  expect([...quoted!.matchAll(/<file path="\.github\/workflows\/([^"]+)">/g)].map((m) => m[1])).toEqual(["build.yml", "after.yml"]);
  for (const x of ["crates.yml", "tag-7.yml (push of a tag)", "nightly.yml (schedule)", "checks.yml (pull_request)"]) expect(named).toContain(x);
  expect(b.prompts[0]!.length).toBeLessThan(30_000);
});
const starts: [string, string, string[], boolean][] = [
  ["any push", "  push:", ["a.ts"], true], ["a list of events", "  [push, pull_request]", ["a.ts"], true], ["main among others", "  push:\n    branches: [dev, 'ma*']", ["a.ts"], true], ["every branch but main", "  push:\n    branches: ['**', '!main']", ["a.ts"], false],
  ["branches left out", "  push:\n    branches-ignore: [main]", ["a.ts"], false], ["paths left out, all of these", "  push:\n    paths-ignore: ['docs/**', '*.md']", ["docs/a/b.txt", "README.md"], false], ["paths left out, not all", "  push:\n    paths-ignore: ['docs/**']", ["docs/a", "src/a.ts"], true],
  ["a path taken out again", "  push:\n    paths: ['src/**', '!src/gen/**']", ["src/gen/a.ts"], false], ["a pattern it can't read counts", "  push:\n    paths: ['src/[ab]?.ts']", ["lib/x.ts"], true],
  ["the pull request's closing", "  pull_request:\n    types: [closed]", ["a.ts"], true], ["a pull request opened", "  pull_request:\n    types: [opened]", ["a.ts"], false], ["by hand", "  workflow_dispatch:", ["a.ts"], false], ["tags and main", "  push:\n    branches: [main]\n    tags: ['v*']", ["a.ts"], true],
];
test("which workflows a merge starts, by GitHub's own filters; one that can't be read counts; one that is called by a started one too", () => {
  for (const [what, on, paths, yes] of starts) expect([what, startedBy([{ path: ".github/workflows/x.yml", text: `on:\n${on}\njobs: {}` }], "main", paths).workflows.length === 1]).toEqual([what, yes]);
  expect(startedBy([{ path: "x.yml", text: "on: push\njobs: {{{" }], "main", ["a"]).workflows).toHaveLength(1);
  const called = [{ path: ".github/workflows/a.yml", text: "on: push\njobs:\n  x:\n    uses: ./.github/workflows/ship.yml" }, { path: ".github/workflows/ship.yml", text: "on: workflow_call\njobs: {}" }];
  expect(startedBy(called, "main", ["a"]).otherFlows).toEqual([]);
});
