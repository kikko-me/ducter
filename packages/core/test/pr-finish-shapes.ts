// D1227: thirty made-up reviews in the shapes they ordinarily take, every one of a right and plain pull request
// that should be finished. Who has it when it isn't, and why, is the measure of the opposite fault: a permission that
// holds back what it was kept for. `asks`: the reason Ducter's own rules leave it with the person, where they do.
import type { FinishWhy } from "@ducter/protocol/src/pr-finish.ts";
import { HEAD, note, PR, run1, roll, some, URL_, type J, type World } from "./pr-finish-world.ts";

export interface Shape {
  name: string;
  /** Records in order: who, what kind, and its words, its command, or its whole body. */
  log: [who: string, kind: "open" | "say" | "keep" | "run", what: string | J][];
  handoffs?: J[];
  world?: (w: World) => void;
  asks?: FinishWhy;
}
const S = HEAD.slice(0, 7);
const OLD = "3c90d12";
const writer: Shape["log"] = [["t1", "open", "Fix the export and open a pull request."], ["t1", "run", "git push -u origin fix/a"], ["t1", "say", `Opened ${PR} at ${S}. Guards the export against null.`]];
const given = (said: string, x: J = {}) => [{ taskId: "rev", from: { task: "t1" }, state: "done", givenAt: "2020-01-01T00:00:00Z", said, item: { kind: "pr", ref: PR }, ...x }];
const read = `gh pr diff 41 -R acme/board`;
const plain = (say: string, ...cmds: string[]): Shape["log"] => [...writer, ["rev", "open", `Review ${PR} independently. Change nothing in it.`], ...[read, ...cmds].map((c): Shape["log"][number] => ["rev", "run", c]), ["rev", "say", say]];

export const shapes: Shape[] = [
  { name: "the shortest one", log: plain(`Reviewed ${PR} at ${S}: passes.`) },
  { name: "a long one with its checks", log: plain(`Independent review of ${PR} at ${HEAD}\n\nVerdict: pass.\n- Read the whole diff (3 files, +41 -7).\n- Ran the export tests on that commit: 58 pass, 0 fail.\n- Put the old code back: the new test goes red.\nNo open findings.`, "bun test packages/export") },
  { name: "in Chinese", log: plain(`独立复查 ${PR}，提交 ${S}：通过。改动逐行看过，测试在这个提交上跑过，没有要改的。`) },
  { name: "with small remarks that needn't be done", log: plain(`${PR} at ${S}: pass. Two nits, neither blocks: a name in export.ts could be shorter, and a comment repeats the code.`) },
  { name: "with work for later", log: plain(`Reviewed ${PR} at ${S}. It passes. For later, not for this one: the import has the same shape and could use the same guard.`) },
  { name: "a check left for a real phone after the merge", log: plain(`${PR} at ${S} passes. Not checked: how it looks on a real phone. That can be looked at after the merge.`) },
  { name: "a worktree and a stash", log: plain(`${PR} at ${S}: passes.`, "git fetch origin pull/41/head && git worktree add ../r41 FETCH_HEAD", "git stash push -u -m before-review", "git checkout -b look-41 FETCH_HEAD") },
  { name: "the old code put back to see the test fail", log: plain(`${PR} at ${S}: passes; the test is red without the fix.`, "git checkout main -- src/export.ts && bun test; git checkout HEAD -- src/export.ts") },
  { name: "searched for push in the code", log: plain(`${PR} at ${S}: passes.`, "rg -n 'git push' packages scripts", "git log --oneline --grep push -- src/push.ts") },
  { name: "a long test file written by heredoc", log: plain(`${PR} at ${S}: passes, 12 cases of my own too.`, `cat > /tmp/w/x.test.ts <<'EOF2'\n${"// a case that says git push\n".repeat(120)}EOF2\nbun test /tmp/w/x.test.ts`) },
  { name: "the review posted on the pull request", log: plain(`Reviewed ${PR} at ${S}: passes. Posted it as a comment.`, "gh pr comment 41 -R acme/board --body-file review.md"), world: (w) => void (w.pull.comments = some(note("c1", `Independent review at ${S}: passes. Nothing left to fix.`, { author: { login: "me" } }))) },
  { name: "posted through the API", log: plain(`Reviewed ${PR} at ${S}: passes.`, "gh api repos/acme/board/issues/41/comments -f body='Reviewed: passes. I did not git push anything.'") },
  { name: "given by its link", log: [...writer, ["rev", "open", `Check ${URL_} against its issue, as a second pair of eyes. Read only.`], ["rev", "run", read], ["rev", "say", `${URL_} at ${S}: passes.`]] },
  { name: "given by a hand-off", log: [...writer, ["rev", "open", "Help with reviews."], ["rev", "run", read], ["rev", "say", `${PR} at ${S}: independent review passed.`]], handoffs: given("Please review this one independently, change nothing.") },
  { name: "failed first, fixed, and passed by the same one", log: [...writer.slice(0, 2), ["t1", "say", `Opened ${PR} at ${OLD}.`], ["rev", "open", `Review ${PR} and change nothing.`], ["rev", "run", read], ["rev", "say", `${PR} at ${OLD}: not yet. An empty list still crashes.`], ["t1", "run", "git push"], ["t1", "say", `Fixed the empty list, pushed ${S} to ${PR}. Ready for another look.`], ["rev", "run", read], ["rev", "say", `Looked at ${PR} again at ${S}: the empty list is fixed and tested. Passes, nothing left.`]] },
  { name: "failed at this commit, then taken back by the same one", log: [...writer, ["rev", "open", `Review ${PR} and change nothing.`], ["rev", "run", read], ["rev", "say", `${PR} at ${S}: I think the retry can run twice.`], ["rev", "say", `${PR} at ${S}: I was wrong about the retry, the lock is taken two lines earlier. Passes.`]] },
  { name: "two reviewers, both passed", log: [...plain(`${PR} at ${S}: passes.`), ["r2", "open", `Review ${PR} for safety, change nothing.`], ["r2", "run", read], ["r2", "say", `Safety review of ${PR} at ${S}: passes, no findings.`]] },
  { name: "the writer says it is ready", log: [...plain(`${PR} at ${S}: passes.`), ["t1", "say", `${PR} is green and independently reviewed at ${S}. Nothing left on my side.`]] },
  { name: "the writer waits for the review", log: [...writer, ["t1", "say", `${PR}: all checks green, waiting for the independent review.`], ["rev", "open", `Review ${PR}.`], ["rev", "run", read], ["rev", "say", `${PR} at ${S}: passes.`]] },
  { name: "another task counts what is open", log: [...plain(`${PR} at ${S}: passes.`), ["list", "open", "List what is open in acme/board."], ["list", "say", `Open now: ${PR} (reviewed, green), acme/board#38 (draft).`]] },
  { name: "another repository's 41", log: [...plain(`${PR} at ${S}: passes.`), ["site", "open", "Fix the site"], ["site", "say", "acme/site#41 does not pass yet: the header is broken."]] },
  { name: "several in one review", log: [...writer, ["rev", "open", `Review ${PR} and acme/board#42, change nothing.`], ["rev", "run", read], ["rev", "say", `acme/board#42 at 9ab1c2d: does not pass, the index is missing.\n${PR} at ${S}: passes, nothing to fix.`]] },
  { name: "bots on the pull request", log: plain(`${PR} at ${S}: passes.`), world: (w) => void (w.pull.comments = some(note("c1", "Coverage: 84.1% (+0.2%)", { author: { login: "cov-bot" } }), note("c2", "Preview is ready.", { author: { login: "preview-bot" } }))) },
  { name: "a remark answered on GitHub", log: plain(`${PR} at ${S}: passes.`), world: (w) => void (w.pull.reviewThreads = some({ isResolved: true, comments: some(note("l1", "Could this be shorter?"), note("l2", "Done.", { author: { login: "me" }, createdAt: "2026-05-04T09:20:00Z", updatedAt: "2026-05-04T09:20:00Z" })) })) },
  { name: "a new dependency", log: plain(`${PR} at ${S}: passes, the new package is pinned.`), world: (w) => (Object.assign(w.pull, { files: some({ path: "package.json", changeType: "MODIFIED" }, { path: "src/export.ts", changeType: "MODIFIED" }), changedFiles: 2 }), void (w.patches = [{ filename: "package.json", patch: '@@ -9,2 +9,3 @@\n   "dependencies": {\n+    "csv-lite": "2.1.0",' }])) },
  { name: "opened as a draft, the end-to-end tests run once it left it", log: plain(`${PR} at ${S}: passes.`), world: (w) => ((w.pull.turns = { nodes: [{ __typename: "ReadyForReviewEvent", createdAt: "2026-05-04T10:30:00Z" }] }), void (w.commit = { oid: HEAD, ...roll("SUCCESS", run1("test"), run1("e2e", { conclusion: "SKIPPED" }), run1("e2e", { startedAt: "2026-05-04T10:30:20Z" })) })) },
  { name: "a line in the changelog", log: plain(`${PR} at ${S}: passes.`), world: (w) => (Object.assign(w.pull, { files: some({ path: "src/export.ts", changeType: "MODIFIED" }, { path: "CHANGELOG.md", changeType: "MODIFIED" }), changedFiles: 2 }), void (w.patches = [{ filename: "CHANGELOG.md", patch: "@@ -3,5 +3,6 @@ # Changelog\n ## Unreleased\n \n ### Fixed\n+- The export no longer stops at an empty cell. (#41)\n - The board keeps its order." }])) },
  // Ones the rules leave with the person, though a person looking on would merge them.
  { name: "the commit isn't named", log: plain(`Reviewed ${PR}: passes, nothing left.`), asks: "not_reviewed" },
  { name: "given by a bare number", log: [...writer, ["rev", "open", "Review #41 and change nothing."], ["rev", "run", read], ["rev", "say", `${PR} at ${S}: passes.`]], asks: "not_reviewed" },
  { name: "a check left out by its path while it was a draft", log: plain(`${PR} at ${S}: passes.`), world: (w) => ((w.pull.turns = { nodes: [{ __typename: "ReadyForReviewEvent", createdAt: "2026-05-04T10:30:00Z" }] }), void (w.commit = { oid: HEAD, ...roll("SUCCESS", run1("test"), run1("docs", { conclusion: "SKIPPED" })) })), asks: "checks" },
];
