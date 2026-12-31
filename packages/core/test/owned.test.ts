// D483: a PR a task owns wakes it with its news. hel, 2026-11-22: task b7gw6r2e opened PR #10932,
// a review comment came at 19:07, CI ended at 18:55, another task noted the PR's failure at 20:09,
// and nothing reached the task for 6 h. A fake gh with the shapes of GitHub's answers (synthetic
// data), a fake clock, a fake runner.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies, HeldWhy, Runner, TaskCard } from "@ducter/protocol";
import type { Exec } from "@ducter/protocol/src/checks-run.ts";
import { prIdentity } from "@ducter/protocol/src/owned.ts";
import { FakeClock } from "../src/clock.ts";
import { openLog } from "../src/log.ts";
import { createDecisions } from "../src/decisions.ts";
import { createMcpHub } from "../src/mcp.ts";
import { createBringFiles, type BringFiles } from "../src/bring-files.ts";
import { createRegistry } from "../src/registry.ts";
import { createWork } from "../src/work.ts";
import { openTask, report, tempDir, tick } from "./helpers.ts";

let cleanup = () => {};
afterEach(() => cleanup());
const flush = async () => {
  for (let i = 0; i < 20; i++) await tick();
};

/** A tiny GitHub: one PR, its comments, reviews and checks, answered as gh api --jq would. */
function fakeGitHub() {
  const gh = {
    head: "e2b8b625ff6a9de8a3fa5de2bbfb9b3bd72f294d",
    ref: "ducter/fix-graph-error-response",
    state: "open",
    merged: false,
    comments: [] as { id: number; by: string; at: string; text: string }[],
    notes: [] as { id: number; by: string; at: string; path: string; line: number; text: string }[],
    reviews: [] as { id: number; by: string; at: string; state: string; text: string }[],
    runs: [{ name: "ci/mem-bazel", status: "in_progress", conclusion: null as string | null }],
    calls: 0,
    merge: undefined as string | undefined,
    checkReads: 0,
  };
  const exec: Exec = async (argv) => {
    gh.calls++;
    const path = argv[2] ?? "";
    const out = (v: unknown) => ({ exitCode: 0, stdout: JSON.stringify(v) });
    if (/^repos\/[^/]+\/[^/]+\/pulls\/\d+$/.test(path)) return out({ head: gh.head, ref: gh.ref, state: gh.state, merged: gh.merged, merge: gh.merge });
    if (/issues\/\d+\/comments/.test(path)) return out(gh.comments);
    if (/pulls\/\d+\/comments/.test(path)) return out(gh.notes);
    if (/pulls\/\d+\/reviews/.test(path)) return out(gh.reviews);
    if (/check-runs/.test(path)) gh.checkReads++;
    if (/check-runs/.test(path)) return out(path.includes(gh.head) ? gh.runs : []);
    if (/\/status$/.test(path)) return out({ state: "pending", n: 0, failed: [] });
    return { exitCode: 1, stdout: "not found" };
  };
  return { gh, exec };
}

function setup(exec: Exec, dir?: string, clock = new FakeClock(Date.parse("2026-11-22T18:40:00Z"))) {
  const t = dir ? { dir, cleanup: () => {} } : tempDir();
  if (!dir) cleanup = t.cleanup;
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock });
  const tasks = createRegistry(log, clock);
  const sent: { taskId: string; text: string; asksNothing?: boolean }[] = [];
  const door: { why?: HeldWhy } = {};
  const runner = { atDoor: () => door.why, async send(taskId: string, text: string, ...r: unknown[]) { const o = r[4] as { asksNothing?: boolean } | undefined; sent.push({ taskId, text, ...(o?.asksNothing ? { asksNothing: true } : {}) }); return { delivered: "prompted" as const }; }, async openTask() { return {} as TaskCard; }, async interrupt() {} } as unknown as Runner;
  const mcp = createMcpHub({ secret: "s" });
  let bring: BringFiles | undefined;
  const work = createWork({ log, tasks, mcp, runner: () => runner, clock, persona: "default", exec, ownedEveryMs: 60 * 60_000, hand: (...a) => bring?.hand(...a) });
  // What two tasks may not say yet is kept there (D1225).
  bring = createBringFiles({ log, tasks, mcp, decisions: { isPending: () => false } as never, workers: () => undefined, homeName: () => "home", computers: () => [], lang: () => "en", media: () => ({}) as never, talk: work.talk, stopped: () => false, send: (id, text) => runner.send(id, text), now: () => clock.now(), againMs: 5 });
  const prev = cleanup;
  cleanup = () => {
    bring?.stop();
    work.stop();
    log.close();
    prev();
  };
  return { dir: t.dir, clock, log, tasks, work, sent, mcp, door };
}

const checkpoint = (log: ReturnType<typeof openLog>, taskId: string, body: Partial<Bodies["checkpoint"]>) =>
  log.append({ stream: `task:${taskId}`, origin: "task", kind: "checkpoint", body: { taskId, text: "opened the PR", ...body } });

test("hel's evening: CI's end and a review comment on the task's own PR wake it with the news; nothing twice", async () => {
  const { gh, exec } = fakeGitHub();
  const { clock, log, tasks, work, sent } = setup(exec);
  openTask(log, "b7", "在 hel 上审改 mem 长文案并开 PR");
  checkpoint(log, "b7", { gitRef: gh.head, owns: ["nowledge-co/mem#10932"] });
  tasks.setState("b7", "blocked", "warm"); // resting on its own wait
  expect(work.owned.of("b7")).toEqual(["nowledge-co/mem#10932"]);
  await work.owned.sweep();
  expect(sent).toEqual([]); // the first look learns where it stands
  // 18:55: CI ends with a failure; 19:07: a P2 review comment.
  clock.advance(30 * 60_000);
  gh.runs = [{ name: "ci/mem-bazel", status: "completed", conclusion: "success" }, { name: "ci/mem-playwright-e2e", status: "completed", conclusion: "failure" }];
  gh.comments.push({ id: 1, by: "hawkingrei", at: "2026-11-22T19:07:25Z", text: "P2: the German copy names a button that doesn't exist." });
  await work.owned.sweep();
  expect(sent.length).toBe(1);
  expect(sent[0]!.taskId).toBe("b7");
  expect(sent[0]!.text).toContain("nowledge-co/mem#10932");
  expect(sent[0]!.text).toContain("hawkingrei");
  expect(sent[0]!.text).toContain("ci/mem-playwright-e2e");
  expect(sent[0]!.text).not.toContain("head 变成了"); // its own commit
  await work.owned.sweep();
  expect(sent.length).toBe(1); // nothing new, nothing said
  expect(log.read({ stream: "task:b7", kinds: ["owned_news"] }).length).toBe(2);
  // D677: what was told is also facts, so the opened task says it in the person's words.
  const told = log.read({ stream: "task:b7", kinds: ["owned_news"] }).at(-1)!.body as Bodies["owned_news"];
  expect(told.facts).toEqual([{ kind: "comment", by: "hawkingrei" }, { kind: "ci_failed", passed: 1, total: 2 }]);
});

test("D1260: a failed check that runs once more on the same commit is seen, and how it ends is told once", async () => {
  const { gh, exec } = fakeGitHub();
  const { clock, log, tasks, work, sent } = setup(exec);
  openTask(log, "b7", "fix the PR");
  checkpoint(log, "b7", { gitRef: gh.head, owns: ["nowledge-co/mem#10932"] });
  tasks.setState("b7", "blocked", "warm");
  const look = async (unit: string | null, lint: string | null = "success") => {
    const run = (name: string, x: string | null) => ({ name, status: x ? "completed" : "in_progress", conclusion: x });
    gh.runs = [run("unit", unit), run("lint", lint)];
    clock.advance(31 * 60_000);
    await work.owned.sweep();
    return tasks.onHand().tasks.find((c) => c.taskId === "b7")!.prs![0]!.standing!.checks!;
  };
  await look(null, null);
  await look("failure");
  const told = sent.length;
  expect(await look("failure")).toMatchObject({ failed: ["unit"], pending: [] });
  expect(sent.length).toBe(told); // the same failure is no news
  expect(await look(null)).toMatchObject({ failed: [], pending: ["unit"], again: ["unit"] });
  expect(sent.length).toBe(told); // a rerun by itself is none either
  expect(await look(null)).toMatchObject({ again: ["unit"] });
  expect((await look("failure")).again).toBeUndefined();
  expect(sent.length).toBe(told + 1); // it failed once more
  await look(null);
  expect(await look("success")).toMatchObject({ passed: 2, failed: [] });
  expect(sent.length).toBe(told + 2); // and passed
  await look("success");
  expect(sent.length).toBe(told + 2);
});

for (const [between, restart] of [[true, false], [false, false], [true, true], [false, true]])
  test(`D1260: a rerun that starts and ends while its task is in a turn is told once the turn ends${between ? "" : ", between two looks"}${restart ? ", over a restart too" : ""}`, async () => {
    const { gh, exec } = fakeGitHub();
    let a = setup(exec);
    openTask(a.log, "b7", "fix the PR");
    checkpoint(a.log, "b7", { gitRef: gh.head, owns: ["nowledge-co/mem#10932"] });
    a.tasks.setState("b7", "blocked", "warm");
    await a.work.owned.sweep();
    gh.runs = [{ name: "unit", status: "completed", conclusion: "failure" }];
    await a.work.owned.sweep();
    expect(a.sent.length).toBe(1);
    a.tasks.setState("b7", "working", "hot");
    if (between) {
      gh.runs = [{ name: "unit", status: "in_progress", conclusion: null }];
      a.clock.advance(5 * 60_000);
      await a.work.owned.sweep();
    }
    gh.runs = [{ name: "unit", status: "completed", conclusion: "success" }];
    a.clock.advance(5 * 60_000);
    await a.work.owned.sweep();
    expect(a.sent.length).toBe(1);
    if (restart) {
      a.work.stop();
      a = setup(exec, a.dir, a.clock);
    }
    const before = a.sent.length;
    a.tasks.setState("b7", "blocked", "warm");
    a.clock.advance(5 * 60_000);
    await a.work.owned.sweep();
    expect(a.sent.slice(before).map((x) => /#10932/.test(x.text) && /1/.test(x.text))).toEqual([true]);
    expect(a.tasks.onHand().tasks.find((c) => c.taskId === "b7")!.prs![0]!.standing!.checks).toMatchObject({ passed: 1, failed: [] });
    await a.work.owned.sweep();
    expect(a.sent.length).toBe(before + 1);
  });

test("D1260: checks that stay red are read again less and less often, and at once when something gives a reason", async () => {
  const { gh, exec } = fakeGitHub();
  const { clock, log, tasks, work } = setup(exec);
  openTask(log, "b7", "fix the PR");
  checkpoint(log, "b7", { gitRef: gh.head, owns: ["nowledge-co/mem#10932"] });
  tasks.setState("b7", "blocked", "warm");
  gh.merge = "unstable";
  gh.runs = [{ name: "unit", status: "completed", conclusion: "failure" }];
  await work.owned.sweep();
  const start = gh.checkReads;
  /** The minutes at which the checks were read, looking every five as Ducter does. */
  const readsOver = async (minutes: number) => {
    const at: number[] = [];
    for (let m = 5; m <= minutes; m += 5) {
      clock.advance(5 * 60_000);
      const n = gh.checkReads;
      await work.owned.sweep();
      if (gh.checkReads > n) at.push(m);
    }
    return at;
  };
  expect(start).toBe(1);
  expect(await readsOver(130)).toEqual([5, 15, 35, 65, 95, 125]);
  // Its task did something: read at the next look, and often again.
  checkpoint(log, "b7", { text: "ran the failed check again" });
  expect(await readsOver(20)).toEqual([5, 10, 20]);
  // Its task's turn ended.
  tasks.setState("b7", "working", "hot");
  tasks.setState("b7", "blocked", "warm");
  expect((await readsOver(5))).toEqual([5]);
  await readsOver(40);
  // GitHub itself says it stands differently, in the look that is made anyway.
  gh.merge = "clean";
  expect(await readsOver(5)).toEqual([5]);
  // A rerun under way is followed at every look until it ends.
  gh.runs = [{ name: "unit", status: "in_progress", conclusion: null }];
  gh.merge = "blocked";
  expect(await readsOver(20)).toEqual([5, 10, 15, 20]);
});

test("news waits while the task is in a turn; a push not its own is said; a restart repeats nothing; merged ends the watch", async () => {
  const { gh, exec } = fakeGitHub();
  const a = setup(exec);
  openTask(a.log, "b7", "fix the PR");
  checkpoint(a.log, "b7", { gitRef: gh.head.slice(0, 10), owns: ["https://github.com/nowledge-co/mem/pull/10932"] });
  await a.work.owned.sweep();
  a.tasks.setState("b7", "working", "hot");
  gh.head = "206fa3ff6a5057d2ce69fd4022534505f1f211e2"; // someone else pushed
  gh.notes.push({ id: 7, by: "hawkingrei", at: "2026-11-22T19:10:00Z", path: "e2e/cloud-web-auth.spec.ts", line: 780, text: "this still asserts the old copy" });
  await a.work.owned.sweep();
  expect(a.sent).toEqual([]); // in a turn: it goes with the next look
  a.tasks.setState("b7", "working", "warm");
  await a.work.owned.sweep();
  expect(a.sent.length).toBe(1);
  expect(a.sent[0]!.text).toContain("206fa3ff6a");
  expect(a.sent[0]!.text).toContain("e2e/cloud-web-auth.spec.ts:780");
  // A restart picks up from what was told.
  a.work.stop();
  const b = setup(exec, a.dir, new FakeClock(a.clock.now()));
  await b.work.owned.sweep();
  expect(b.sent).toEqual([]);
  gh.merged = true;
  gh.state = "closed";
  await b.work.owned.sweep();
  expect(b.sent.at(-1)!.text).toContain("merged");
  expect((b.log.read({ stream: "task:b7", kinds: ["owned_news"] }).at(-1)!.body as Bodies["owned_news"]).facts).toEqual([{ kind: "merged" }]);
  expect(b.work.owned.of("b7")).toEqual([]);
  const calls = gh.calls;
  await b.work.owned.sweep();
  expect(gh.calls).toBe(calls); // no longer watched
});

test("the card carries the PR's standing even while its news waits for the turn to end (D671)", async () => {
  const { gh, exec } = fakeGitHub();
  gh.head = "4b52ac6552163d67c90997c3123d8f1d750ec6b6";
  gh.runs = [];
  gh.reviews.push({ id: 41, by: "hawkingrei", at: "2026-11-22T03:17:00Z", state: "CHANGES_REQUESTED", text: "still reaches the shared graph error response", on: gh.head } as never);
  const statuses = { state: "pending", n: 10, failed: [] as string[], pending: ["tide"] };
  const exec2: Exec = async (argv, o) => ((argv[2] ?? "").endsWith("/status") ? { exitCode: 0, stdout: JSON.stringify(statuses) } : exec(argv, o));
  const { log, tasks, work, sent } = setup(exec2);
  openTask(log, "xf", "graph_error_response_tests intermittently misses the typed cause");
  checkpoint(log, "xf", { gitRef: gh.head, owns: ["nowledge-co/mem#10847"] });
  tasks.setState("xf", "working", "hot"); // a turn is running: the news waits for it
  await work.owned.sweep();
  expect(sent).toEqual([]); // not delivered to the task mid-turn
  const card = tasks.onHand().tasks.find((c) => c.taskId === "xf")!;
  expect(card.prs?.[0]?.standing?.changes?.[0]?.by).toBe("hawkingrei");
  expect(card.prs?.[0]?.standing?.checks).toMatchObject({ passed: 9, total: 10 });
});

test("another task's report naming the PR in its evidence reaches the task that owns it (by the PR's identity, never words)", async () => {
  expect(prIdentity("https://github.com/nowledge-co/mem/pull/10932/files")).toBe("nowledge-co/mem#10932");
  expect(prIdentity("Nowledge-Co/Mem/pull/10932")).toBe("nowledge-co/mem#10932");
  expect(prIdentity("PR 10932")).toBeUndefined();
  expect(prIdentity("https://github.com/nowledge-co/mem/issues/10931")).toBeUndefined();
  const { gh, exec } = fakeGitHub();
  const { log, tasks, work, sent } = setup(exec);
  openTask(log, "b7", "open the PR");
  openTask(log, "swj", "review nowledge-co");
  checkpoint(log, "b7", { owns: ["nowledge-co/mem#10932"] });
  await work.owned.sweep();
  log.append({ stream: "task:swj", origin: "task", kind: "report", body: { taskId: "swj", state: "progress", summary: "#10932's playwright e2e is failing on the zh-Hans dark tray.", questions: [], evidence: [{ kind: "link", label: "PR", ref: "https://github.com/nowledge-co/mem/pull/10932" }] } });
  // A report that only mentions it in words is not an identity: nothing is matched on text.
  log.append({ stream: "task:swj", origin: "task", kind: "report", body: { taskId: "swj", state: "progress", summary: "mem#10932 looks fine", questions: [], evidence: [] } });
  await flush();
  tasks.setState("b7", "blocked", "warm");
  await work.owned.sweep();
  expect(sent.length).toBe(1);
  expect(sent[0]!.text).toContain("review nowledge-co");
  expect(sent[0]!.text).toContain("zh-Hans dark tray");
  expect(sent[0]!.text).not.toContain("looks fine");
  void gh;
});

// D1214: a reviewer wrote what was wrong with a PR's tests in its own report while the author was in one
// long turn. The author heard it when the turn ended, 77 minutes on.
test("another task's report about a PR reaches its owner in the middle of its turn, once, and soon; never over an open question", async () => {
  const { gh, exec } = fakeGitHub();
  const { clock, log, tasks, work, sent } = setup(exec);
  openTask(log, "maker", "open the PR");
  openTask(log, "checker", "review the PR");
  checkpoint(log, "maker", { gitRef: gh.head, owns: ["acme/app#42"] });
  await work.owned.sweep();
  tasks.setState("maker", "working", "hot");
  const says = (summary: string) => log.append({ stream: "task:checker", origin: "task", kind: "report", body: { taskId: "checker", state: "progress", summary, questions: [], evidence: [{ kind: "link", label: "PR", ref: "https://github.com/acme/app/pull/42" }] } });
  gh.comments.push({ id: 9, by: "someone", at: "2026-11-22T18:50:00Z", text: "a remark that can wait" });
  says("Two assertions look at the wrong page.");
  clock.advance(10_000);
  await flush();
  expect(sent.map((x) => x.taskId)).toEqual(["maker"]);
  expect(sent[0]!.text).toContain("Two assertions look at the wrong page.");
  await work.owned.sweep();
  expect(sent.length).toBe(1); // the remark still waits for the turn's end, the finding isn't said twice
  // A second report right after goes with the next look, not as a word of its own.
  says("And one more.");
  clock.advance(10_000);
  await flush();
  expect(sent.length).toBe(1);
  await work.owned.sweep();
  expect(sent.length).toBe(2);
  expect(sent[1]!.text).toContain("And one more.");
  expect(sent[1]!.text).not.toContain("a remark that can wait");
  tasks.setState("maker", "done", "warm");
  await work.owned.sweep();
  expect(sent.at(-1)!.text).toContain("a remark that can wait");
});

test("a PR that comes into conflict is news to its owner, in a turn too: once for each head", async () => {
  const { gh, exec } = fakeGitHub();
  let merge = "clean";
  const exec2: Exec = async (argv, o) => {
    const r = await exec(argv, o);
    return /pulls\/\d+$/.test(argv[2] ?? "") ? { ...r, stdout: JSON.stringify({ ...JSON.parse(r.stdout!), merge }) } : r;
  };
  const { log, tasks, work, sent } = setup(exec2);
  openTask(log, "maker", "open the PR");
  checkpoint(log, "maker", { gitRef: gh.head, owns: ["acme/app#42"] });
  await work.owned.sweep();
  expect(sent).toEqual([]);
  tasks.setState("maker", "working", "hot");
  merge = "dirty";
  await work.owned.sweep();
  expect(sent.length).toBe(1);
  expect(sent[0]!.text).toContain("in conflict with its base branch");
  expect(sent[0]!.text).toContain("on its own"); // what is solved goes out first
  merge = "unknown"; // GitHub is working it out again
  await work.owned.sweep();
  merge = "dirty";
  await work.owned.sweep();
  expect(sent.length).toBe(1);
  gh.head = "206fa3ff6a5057d2ce69fd4022534505f1f211e2";
  checkpoint(log, "maker", { gitRef: gh.head });
  await work.owned.sweep();
  expect(sent.length).toBe(2);
});

// D496: hel, 2026-11-23. Task xfnccfi7 declared PR nowledge-co/mem#10847 at 12:56Z; a reviewer had
// requested changes at 03:17Z the day before. The first look "only learned where it stands" (the
// review predated `since`), so the task told the person it only needed an approval and waited a
// day for a merge that couldn't come. Synthetic data with the same shapes.
test("a request for changes from before the PR was declared is told on the first look, once; a wait's wake and its answer carry where the PR stands", async () => {
  const { gh, exec } = fakeGitHub();
  gh.head = "4b52ac6552163d67c90997c3123d8f1d750ec6b6";
  gh.runs = [];
  gh.reviews.push({ id: 41, by: "hawkingrei", at: "2026-11-22T03:17:00Z", state: "CHANGES_REQUESTED", text: "rest_sources/source_graph_scan_tests.rs still reaches the shared graph error response without the new initialization. Please cover this path before closing #8826.", on: gh.head } as never);
  const statuses = { state: "pending", n: 10, failed: [] as string[], pending: ["tide"] };
  const exec2: Exec = async (argv, o) => ((argv[2] ?? "").endsWith("/status") ? { exitCode: 0, stdout: JSON.stringify(statuses) } : exec(argv, o));
  const { clock, log, tasks, work, sent, mcp } = setup(exec2, undefined, new FakeClock(Date.parse("2026-11-23T12:56:00Z")));
  openTask(log, "xf", "graph_error_response_tests intermittently misses the typed cause");
  checkpoint(log, "xf", { gitRef: gh.head, owns: ["nowledge-co/mem#10847"] });
  tasks.setState("xf", "blocked", "warm", "PR #10847 is merged");
  // The first look comes soon after the declaration, not a round later.
  clock.advance(31_000);
  await flush();
  expect(sent.length).toBe(1);
  const said = sent[0]!.text;
  expect(said).toContain("hawkingrei requested changes at 2026-11-22T03:17:00Z");
  expect(said).toContain("source_graph_scan_tests.rs");
  expect(said).toContain("9 of 10 passed; still pending: tide");
  expect(said).toContain("can't come true");
  // Told once: the next look has nothing new.
  await work.owned.sweep();
  expect(sent.length).toBe(1);
  // Where it stands goes with the task's own wake and its wait's answer, and to the partner as facts.
  expect(work.owned.standing("xf")).toContain("hawkingrei requested changes at 2026-11-22T03:17:00Z");
  expect(work.owned.all()[0]!.said?.["nowledge-co/mem#10847"]).toContain("changes requested by hawkingrei");
  const w = (await mcp.call({ role: "task", taskId: "xf" }, "wait_for", { reason: "PR #10847 is merged", check: { argv: ["gh", "pr", "view", "10847", "--json", "state"], succeedWhen: { path: "state", equals: "MERGED" } } })) as { ok: boolean; yourPRs?: string };
  expect(w.yourPRs ?? "").toContain("hawkingrei");
  // An approval later: the request no longer stands.
  gh.reviews.push({ id: 42, by: "hawkingrei", at: "2026-11-23T14:00:00Z", state: "APPROVED", text: "", on: gh.head } as never);
  await work.owned.sweep();
  expect(work.owned.standing("xf")).not.toContain("requested changes");
  expect(work.owned.standing("xf")).toContain("approved by hawkingrei");
});

// D508: a task whose result is an open PR is not done. The author's 今天做完, 2026-11-24: three
// GitHub-issue tasks each opened a draft PR (#11070) and stood as done, with 合进 main offered.
test("a done report naming its own PR: Ducter watches it, the card says where it stands, done only once merged", async () => {
  const { gh, exec } = fakeGitHub();
  const { log, tasks, work, sent } = setup(exec);
  const repo = (id: string, branch: string) =>
    log.append({ stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title: "Fix graph error response", project: "mem", place: { kind: "repo", repoPath: "/r/mem", branch, baseBranch: "main" }, harness: "codex", brief: "Fix #11027." } });
  repo("own", "ducter/fix-graph-error-response");
  repo("other", "ducter/review-something");
  tasks.setState("own", "done", "cold");
  tasks.setState("other", "done", "cold");
  report(log, "own", { state: "done", summary: "开了草稿 PR #11070。", evidence: [{ kind: "url", label: "PR #11070", ref: "https://github.com/nowledge-co/mem/pull/11070" }] });
  report(log, "other", { state: "done", summary: "看了 PR #11070。", evidence: [{ kind: "url", label: "PR #11070", ref: "https://github.com/nowledge-co/mem/pull/11070" }] });
  await work.owned.sweep();
  expect(sent.every((s) => s.taskId === "own")).toBe(true); // the other task's line about it reaches its owner (D483)
  const card = (id: string) => tasks.onHand().tasks.find((c) => c.taskId === id)!;
  expect(card("own").prs?.[0]).toMatchObject({ pr: "nowledge-co/mem#11070", url: "https://github.com/nowledge-co/mem/pull/11070", state: "open" });
  expect(card("own").prs?.[0]?.standing?.checks?.pending).toEqual(["ci/mem-bazel"]);
  expect(card("other").prs).toBeUndefined(); // its branch isn't the PR's: not its own
  expect(work.owned.of("other")).toEqual([]);
  // Not done while the PR is open: it waits (one: the other task is done today).
  expect(tasks.onHand().counts).toMatchObject({ waiting: 1, done_today: 1 });
  // CI passes and a reviewer approves: ready, the merge is the person's.
  gh.runs = [{ name: "ci/mem-bazel", status: "completed", conclusion: "success" }];
  gh.reviews.push({ id: 51, by: "hawkingrei", at: "2026-11-24T09:00:00Z", state: "APPROVED", text: "" });
  await work.owned.sweep();
  expect(card("own").prs?.[0]?.standing?.approvedBy).toEqual(["hawkingrei"]);
  expect(tasks.onHand().counts).toMatchObject({ needs_you: 1, waiting: 0, done_today: 1 });
  // Merged: only now done.
  gh.merged = true;
  gh.state = "closed";
  await work.owned.sweep();
  expect(card("own").prs?.[0]?.state).toBe("merged");
  expect(tasks.onHand().counts).toMatchObject({ needs_you: 0, waiting: 0, done_today: 2 });
});

test("open PR watcher news is held while a task has an open non-offer decision, without resolving it", async () => {
  const { gh, exec } = fakeGitHub();
  const t = tempDir();
  const clock = new FakeClock(Date.parse("2026-11-22T18:40:00Z"));
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock });
  const tasks = createRegistry(log, clock);
  const decisions = createDecisions({ log, tasks, clock });
  const sent: { taskId: string; text: string }[] = [];
  const runner = {
    async send(taskId: string, text: string, _mode?: "steer" | "queue", from: "user" | "partner" | "ducter" = "partner") {
      sent.push({ taskId, text });
      log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_event", body: { taskId, role: "user", from, text } });
      return { delivered: "prompted" as const };
    },
    async openTask() {
      return {} as TaskCard;
    },
    async interrupt() {},
  } as unknown as Runner;
  const mcp = createMcpHub({ secret: "s" });
  const work = createWork({ log, tasks, mcp, runner: () => runner, clock, persona: "default", exec, ownedEveryMs: 60 * 60_000 });
  cleanup = () => {
    decisions.stop();
    work.stop();
    log.close();
    t.cleanup();
  };

  openTask(log, "b7", "Fix task list bug");
  checkpoint(log, "b7", { gitRef: gh.head, owns: ["acme/app#42"] });
  await work.owned.sweep();
  expect(sent).toEqual([]);

  // Task pauses to ask the user to confirm a push.
  report(log, "b7", {
    state: "needs_input",
    summary: "Ready to push.",
    questions: [{ id: "push", text: "Confirm push to fork?", blocking: true, default: "Push", reversible: false }],
  });
  await flush();
  const open = decisions.openIds();
  expect(open).toHaveLength(1);
  const decisionId = open[0]!;

  // Stale CI failure arrives on the open PR while the user has not answered yet.
  gh.runs = [{ name: "ci/bundle", status: "completed", conclusion: "failure" }];
  await work.owned.sweep();

  // News is held, PR standing is updated quietly, and the pending decision stays open.
  expect(sent).toEqual([]);
  expect(decisions.isPending(decisionId)).toBe(true);
  expect(tasks.get("b7")?.prs?.[0]?.standing?.checks?.failed).toEqual(["ci/bundle"]);

  // Once the user answers, the held PR news can be delivered on the next sweep.
  decisions.decide(decisionId, "go");
  await flush();
  expect(decisions.isPending(decisionId)).toBe(false);
  await work.owned.sweep();
  expect(sent).toHaveLength(1);
  expect(sent[0]!.text).toContain("ci/bundle");

  // A merge is watcher news too: it must not answer a card the person has not decided, and it
  // waits like the rest until they do.
  report(log, "b7", {
    state: "needs_input",
    summary: "Merge it?",
    questions: [{ id: "merge", text: "Merge it now?", blocking: true, default: "Merge", reversible: false }],
  });
  await flush();
  const [mergeDecision] = decisions.openIds();
  expect(decisions.isPending(mergeDecision!)).toBe(true);
  gh.state = "MERGED";
  gh.merged = true;
  await work.owned.sweep();
  expect(sent).toHaveLength(1);
  expect(decisions.isPending(mergeDecision!)).toBe(true);
  decisions.decide(mergeDecision!, "go");
  await flush();
  await work.owned.sweep();
  expect(sent).toHaveLength(2);
  expect(sent[1]!.text).toContain("merged");
});

test("D1111: news for a task that couldn't be brought back rests a while, then goes", async () => {
  const { gh, exec } = fakeGitHub();
  const { clock, log, tasks, work, sent } = setup(exec);
  openTask(log, "b7", "Look after the PR");
  checkpoint(log, "b7", { gitRef: gh.head, owns: ["acme/app#42"] });
  tasks.setState("b7", "blocked", "parked");
  await work.owned.sweep();
  gh.comments.push({ id: 1, by: "hawkingrei", at: "2026-11-22T18:41:00Z", text: "One more thing." });
  clock.advance(60_000);
  tasks.setState("b7", "failed", "parked", "the disk is full", { why: "full", computer: "haswell", what: "Codex", device: "d1", resume: true });
  await work.owned.sweep();
  expect(sent).toEqual([]);
  clock.advance(16 * 60_000);
  await work.owned.sweep();
  expect(sent.length).toBe(1);
  expect(sent[0]!.text).toContain("One more thing.");
});

// D1214: two tasks that look after one PR, each reporting whatever it is told: they must not keep each other awake.
test("answers go straight back and forth; from the fourth in a row with nothing pushed they are gathered and go late, and the partner has it once", async () => {
  const { gh, exec } = fakeGitHub();
  const { clock, log, tasks, work, sent } = setup(exec);
  for (const id of ["maker", "checker"]) openTask(log, id, `${id} of the PR`), checkpoint(log, id, { gitRef: gh.head, owns: ["acme/app#42"] });
  await work.owned.sweep();
  const says = (taskId: string, summary: string) => log.append({ stream: `task:${taskId}`, origin: "task", kind: "report", body: { taskId, state: "progress", summary, questions: [], evidence: [{ kind: "link", label: "PR", ref: "https://github.com/acme/app/pull/42" }] } });
  const answered = new Set<unknown>();
  const answer = () => {
    for (const m of sent) {
      if (answered.has(m)) continue;
      answered.add(m);
      tasks.setState(m.taskId, "working", "hot");
      says(m.taskId, `${m.taskId} looked again`);
      tasks.setState(m.taskId, "blocked", "warm");
    }
  };
  says("checker", "Two assertions look at the wrong page.");
  for (let i = 0; i < 60; i++) {
    clock.advance(60_000);
    await flush();
    await Bun.sleep(8);
    answer();
    if (i % 5 === 4) await work.owned.sweep(), answer();
  }
  // D1225: kept, not dropped: gathered after 10 minutes, then 30, then 90.
  expect(sent.map((x) => x.taskId)).toEqual(["maker", "checker", "maker", "checker", "maker"]);
  const handed = () => log.read({ kinds: ["task_talk"], limit: 500 }).map((e) => e.body as Bodies["task_talk"]).filter((b) => b.stuck);
  expect(handed()).toMatchObject([{ taskId: "checker", with: "maker", stuck: { from: "maker", text: expect.stringContaining("maker looked again") } }]);
  // A push: what was kept goes straight to the checker, and they may talk again.
  gh.head = "f".repeat(40);
  for (const id of ["maker", "checker"]) checkpoint(log, id, { gitRef: gh.head }); // no news by itself: only what was kept
  await work.owned.sweep();
  await work.owned.sweep();
  await Bun.sleep(20);
  expect(sent.at(-1)!.taskId).toBe("checker");
  expect(sent.at(-1)!.text).toContain("maker looked again");
  const n = sent.length;
  answer();
  await work.owned.sweep();
  expect(sent.slice(n).find((x) => x.taskId === "maker")!.text).toContain("checker looked again");
  expect(handed()).toHaveLength(1);
});

test("with nothing pushed all day, two tasks that answer each other start each other each half hour at most", async () => {
  const { exec, gh } = fakeGitHub();
  const { clock, log, tasks, work, sent } = setup(exec);
  for (const id of ["maker", "checker"]) openTask(log, id, `${id} of the PR`), checkpoint(log, id, { gitRef: gh.head, owns: ["acme/app#42"] });
  await work.owned.sweep();
  const says = (taskId: string) => log.append({ stream: `task:${taskId}`, origin: "task", kind: "report", body: { taskId, state: "progress", summary: "Looked again.", questions: [], evidence: [{ kind: "link", label: "PR", ref: "https://github.com/acme/app/pull/42" }] } });
  for (const id of ["maker", "checker"]) tasks.setState(id, "blocked", "warm");
  // Both look every ten minutes by themselves, for a day.
  for (let i = 0; i < 144; i++) {
    says(i % 2 ? "maker" : "checker");
    clock.advance(10 * 60_000);
    await flush();
    await Bun.sleep(8);
    await work.owned.sweep();
  }
  for (const id of ["maker", "checker"]) {
    const woken = sent.filter((m) => m.taskId === id).length;
    expect(woken).toBeGreaterThan(20);
    expect(woken).toBeLessThanOrEqual(52); // 72 without the guard
  }
  expect(log.read({ kinds: ["task_talk"], limit: 900 }).filter((e) => (e.body as Bodies["task_talk"]).stuck).length).toBeLessThanOrEqual(5);
}, 20_000);

test("a line kept back between two tasks outlives a message that couldn't be sent (D1214)", async () => {
  const { gh, exec } = fakeGitHub();
  const { clock, log, work, sent } = setup(exec);
  for (const id of ["maker", "checker"]) openTask(log, id, `${id} of the PR`), checkpoint(log, id, { gitRef: gh.head, owns: ["acme/app#42"] });
  await work.owned.sweep();
  for (const [who, what] of [["checker", "one"], ["maker", "two"], ["checker", "three"], ["maker", "four"]] as const) {
    log.append({ stream: `task:${who}`, origin: "task", kind: "report", body: { taskId: who, state: "progress", summary: what, questions: [], evidence: [{ kind: "link", label: "PR", ref: "https://github.com/acme/app/pull/42" }] } });
    clock.advance(5 * 60_000);
    await flush();
    await work.owned.sweep();
  }
  expect(sent.some((x) => x.taskId === "checker" && x.text.includes("four"))).toBe(false); // the fourth in a row is kept
  gh.comments.push({ id: 1, by: "ann", at: "2026-11-23T00:00:00Z", text: "A real comment." });
  const push = sent.push.bind(sent);
  let failed = false;
  sent.push = (x) => {
    if (!failed && x.taskId === "checker") throw ((failed = true), new Error("no room"));
    return push(x);
  };
  await work.owned.sweep();
  await work.owned.sweep();
  await Bun.sleep(40);
  expect(failed).toBe(true);
  for (const what of ["A real comment", "four"]) expect(sent.filter((x) => x.taskId === "checker" && x.text.includes(what))).toHaveLength(1);
});

test("D1229: news stays untold while the door holds it, and comes once, as things stand then", async () => {
  const { gh, exec } = fakeGitHub();
  const a = setup(exec);
  openTask(a.log, "b7", "fix the PR");
  checkpoint(a.log, "b7", { gitRef: gh.head, owns: ["nowledge-co/mem#10932"] });
  a.tasks.setState("b7", "blocked", "warm");
  await a.work.owned.sweep();
  a.door.why = "stop";
  gh.comments.push({ id: 1, by: "hawkingrei", at: "2026-11-22T19:07:25Z", text: "P2: wrong button." });
  await a.work.owned.sweep();
  gh.comments.push({ id: 2, by: "hawkingrei", at: "2026-11-22T19:09:25Z", text: "And the title." });
  await a.work.owned.sweep();
  expect(a.sent).toEqual([]);
  a.door.why = undefined;
  await a.work.owned.sweep();
  expect(a.sent.map((x) => [x.text.includes("wrong button"), x.text.includes("And the title"), !!x.asksNothing])).toEqual([[true, true, false]]);
});

test("D1229: only a merge alone asks nothing of its task; with a comment beside it, it does", async () => {
  for (const comment of [false, true]) {
    const { gh, exec } = fakeGitHub();
    const a = setup(exec);
    openTask(a.log, "b7", "fix the PR");
    checkpoint(a.log, "b7", { gitRef: gh.head, owns: ["nowledge-co/mem#10932"] });
    a.tasks.setState("b7", "done_claimed", "warm");
    await a.work.owned.sweep();
    gh.state = "closed";
    gh.merged = true;
    if (comment) gh.comments.push({ id: 1, by: "hawkingrei", at: "2026-11-22T19:07:25Z", text: "Merged, but the title is wrong." });
    await a.work.owned.sweep();
    expect(a.sent.map((x) => !!x.asksNothing)).toEqual([!comment]);
    cleanup();
    cleanup = () => {};
  }
});
