// The cases behind fixtures/results.json (D677): a task's results said once. `bun
// packages/protocol/fixtures/results-cases.ts` rewrites the JSON from the model (review the diff: it
// is the expected output both ports must match: packages/protocol/test/results.test.ts and
// apps/desktop/internal/views/taskresults_test.go).
import { writeFileSync } from "node:fs";
import type { LogEvent, OwnedSeen } from "../src/index.ts";
import { resultsOf } from "../src/results.ts";
import { blocksOf, turnsOf } from "../src/transcript.ts";

const T0 = Date.parse("2026-11-27T07:00:00Z");
function stream(taskId: string, items: [number, string, LogEvent["origin"], unknown][]): LogEvent[] {
  return items.map(([min, kind, origin, body], i) => ({ seq: 100 + i, ts: new Date(T0 + min * 60_000).toISOString(), persona: "default", stream: `task:${taskId}`, origin, kind, body: kind === "task_event" ? { taskId, ...(body as object) } : { taskId, ...(body as object) } }) as LogEvent);
}
const PR = "nowledge-co/mem#11230";
const PR_URL = "https://github.com/nowledge-co/mem/pull/11230";
const BR = { commits: 6, uncommitted: false, files: 31, adds: 3391, dels: 2823 };
const st = (state: OwnedSeen["state"], passed: number, total: number, approvedBy?: string[]): OwnedSeen => ({ since: "2026-11-27T07:00:00Z", head: "90ffc6a34d", state, standing: { at: "2026-11-27T15:40:00Z", head: "90ffc6a34d", checks: { total, passed, failed: [], pending: total > passed ? ["tide"] : [] }, ...(approvedBy ? { approvedBy } : {}), merge: "clean" } });
const said = (text: string) => ({ role: "assistant", text });
const watch = (line: string) => ({ role: "user", from: "partner", text: `News on your PR ${PR} (Ducter watches it for you):\n${line}` });
const rep = (state: string, summary: string) => ({ state, summary, questions: [], evidence: [{ kind: "url", label: "PR", ref: PR_URL }], branch: BR });
const edit = { role: "tool", tool: { name: "Edit", input: { file_path: "/r/web/src/About.tsx", old_string: "a", new_string: "b" }, output: "ok", ok: true } };
const gh = { role: "tool", tool: { name: "Bash", input: { command: "gh pr view 11230 --json state" }, output: '{"state":"MERGED"}', ok: true } };

/** user-3: one merge said again and again after each wake. */
const merged = stream("t677", [
  [0, "task_open", "partner", { title: "Refactor Access Anywhere settings", harness: "claude-code", brief: "Do #11115 #11108 #11156 in one PR.", place: { kind: "repo", device: "local", repoPath: "/r", branch: "ducter/x" } }],
  [1, "task_event", "task", edit],
  [2, "checkpoint", "task", { text: "PR open", owns: [PR] }],
  [3, "report", "task", rep("progress", "#11230 is open; waiting for checks.")],
  // 4: a review: the task changes code (a turn that is work).
  [10, "task_event", "partner", watch("- hawkingrei commented: keep the raw state in a title")],
  [10, "owned_news", "system", { pr: PR, news: ["- hawkingrei commented"], facts: [{ kind: "comment", by: "hawkingrei" }], seen: st("open", 11, 12) }],
  [11, "task_event", "task", edit],
  [12, "report", "task", rep("progress", "Both comments addressed.")],
  // 8: CI and /lgtm: no report, but the PR moved (a turn that tells something).
  [20, "task_event", "partner", watch("- CI finished: 12 of 12 passed")],
  [20, "owned_news", "system", { pr: PR, news: ["- CI finished"], facts: [{ kind: "comment", by: "wey-gu" }, { kind: "ci", passed: 12, total: 12 }], seen: st("open", 12, 12, ["wey-gu"]) }],
  [21, "task_event", "task", said("All 12 checks pass; Tide merges it.")],
  // 11: merged: the result.
  [30, "task_event", "partner", watch("- the PR was merged.")],
  [30, "owned_news", "system", { pr: PR, news: ["- merged"], facts: [{ kind: "merged" }], seen: st("merged", 12, 12, ["wey-gu"]) }],
  [31, "task_event", "task", gh],
  [31, "task_event", "task", said("#11230 was merged by Tide.")],
  [32, "report", "task", rep("done", "#11230 was merged into main by Tide.")],
  // 16: a nudge: the same result again.
  [60, "task_event", "partner", { role: "user", from: "ducter", text: "Your PR was merged. If anything is left, report it." }],
  [61, "task_event", "task", said("#11230 was merged; the report is in.")],
  [61, "report", "task", rep("done", "#11230 was merged into main by Tide.")],
  // 19: another task names it: said once more, no report.
  [70, "task_event", "partner", watch('- another task, "Fix the home page", reported about it')],
  [70, "owned_news", "system", { pr: PR, news: ["- another task"], facts: [{ kind: "other" }], seen: st("merged", 12, 12, ["wey-gu"]) }],
  [71, "task_event", "task", said("Confirmed: #11230 is merged.")],
  // 22: a timer wake: the same done report again (the latest one).
  [90, "task_event", "partner", { role: "user", from: "partner", text: 'The wait is over: "look at #11230 again". Carry on.' }],
  [91, "task_event", "task", gh],
  [91, "report", "task", rep("done", "#11230 was merged into main by Tide.")],
]);

/** The person's words break a run; an older log's news (no facts) knows the PR and the merge. */
const person = stream("t678", [
  [0, "task_open", "partner", { title: "Fix the flaky test", harness: "codex", brief: "Fix it and open a PR.", place: { kind: "repo", device: "local", repoPath: "/r", branch: "ducter/y" } }],
  [1, "report", "task", rep("done", "#11230 is merged.")],
  [5, "task_event", "partner", watch("- the PR was merged.")],
  [5, "owned_news", "system", { pr: PR, news: ["- the PR was merged."], seen: st("merged", 12, 12) }],
  [6, "report", "task", rep("done", "#11230 is merged.")],
  [7, "task_event", "partner", watch("- the PR was merged.")],
  [8, "report", "task", rep("done", "#11230 is merged.")],
  [9, "task_event", "user", { role: "user", from: "user", text: "Anything left?" }],
  [10, "report", "task", rep("done", "#11230 is merged.")],
  [11, "task_event", "partner", { role: "user", from: "partner", text: 'The wait is over: "check once more". Carry on.' }],
  [12, "report", "task", rep("blocked", "#11230 is merged; waiting for the deploy.")],
]);

/** A review loop's rounds report progress: a round whose review found a PR changed is news; the
 *  latest round stays (it is what the person reads now, D544). */
const wake = { role: "user", from: "partner", text: 'It\'s time: "Check again in 45 minutes". Carry on.' };
const review = (changed: boolean) => ({ role: "tool", tool: { name: "mcp__ducter__review_report", input: { prs: [{ ref: "nowledge-co/mem#10849", changed }] }, output: "ok", ok: true } });
const prog = { state: "progress", summary: "No new requests; all 9 unchanged.", questions: [], evidence: [] };
const loop = stream("t679", [
  [0, "task_open", "partner", { title: "Keep reviewing nowledge-co", harness: "codex", brief: "Every 45 minutes, look at the requests waiting for review." }],
  [1, "report", "task", prog],
  [45, "task_event", "partner", wake],
  [45, "task_event", "task", review(false)],
  [46, "report", "task", prog],
  [90, "task_event", "partner", wake],
  [90, "task_event", "task", review(true)],
  [91, "report", "task", prog],
  [135, "task_event", "partner", wake],
  [135, "task_event", "task", review(false)],
  [136, "report", "task", prog],
  [180, "task_event", "partner", wake],
  [181, "report", "task", prog],
]);

/** Work with a list: Ducter opens each turn for the next thing on it, and each reports in the same shape. */
const told = (text: string) => ({ role: "user", from: "ducter", text });
const listed = stream("t680", [
  [0, "task_open", "partner", { title: "Rewrite the notes app", harness: "codex", brief: "Everything the old one had." }],
  [1, "report", "task", prog],
  [2, "task_event", "system", told("Carry on.")],
  [3, "report", "task", prog],
  [4, "pieces", "system", { by: "ducter", changes: [], list: "shown", n: 6 }],
  [5, "task_event", "system", told("Next is search.")],
  [9, "report", "task", prog],
  [10, "task_event", "system", told("Next is printing.")],
  [15, "report", "task", prog],
  [16, "pieces", "user", { by: "person", changes: [], list: "off" }],
  [17, "task_event", "system", told("Look once more.")],
  [18, "report", "task", prog],
  [19, "task_event", "system", told("Look once more.")],
  [20, "report", "task", prog],
]);

export const cases = [
  { name: "one merge said again after each wake (user-3)", events: merged },
  { name: "the person's words break a run; old news without facts", events: person },
  { name: "a loop's rounds: a changed review is news; the latest round stays", events: loop },
  { name: "work with a list: each turn is the next thing, never the same again", events: listed },
];

const want = (events: LogEvent[]) => {
  const r = resultsOf(events);
  const partners = turnsOf(blocksOf("claude-code", events, false)).flatMap((t) => (t.prompt?.k === "partner" && t.prompt.news ? [[t.prompt.seq, t.prompt.news]] : []));
  return { facts: [...r.facts].map(([seq, f]) => [seq, f]), again: [...r.again], runs: r.runs, news: partners };
};

if (import.meta.main) {
  const out = cases.map((c) => ({ ...c, want: want(c.events) }));
  writeFileSync(new URL("./results.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
  console.log(JSON.stringify(out.map((c) => ({ name: c.name, again: c.want.again, runs: c.want.runs, news: c.want.news })), null, 1));
}
