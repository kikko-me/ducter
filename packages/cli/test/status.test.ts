import { afterAll, describe, expect, test } from "bun:test";
import type { LogEvent, OnHand, TaskCard } from "@ducter/protocol";
import { fetchSnapshot, formatSnapshot, openDecisions, pickTask, pickToAct, toMerge } from "../src/status.ts";
import { planDesktop } from "../src/desktop.ts";
import { commandsFor, translator } from "../src/i18n.ts";

const en = translator("en");
const zh = translator("zh");

const card = (over: Partial<TaskCard>): TaskCard => ({
  taskId: "t1",
  persona: "default",
  title: "Fix the flaky test in hawdb",
  project: "hawdb",
  place: { kind: "none" },
  harness: "claude-code",
  attention: "working",
  residency: "hot",
  updatedAt: "2026-11-09T01:00:00.000Z",
  ...over,
});

const ev = (seq: number, kind: LogEvent["kind"], body: any): LogEvent => ({ seq, ts: "2026-11-09T01:00:00.000Z", persona: "default", stream: "channel", origin: "system", kind, body });

describe("status", () => {
  test("open decisions drop the resolved ones", () => {
    const events = [
      ev(1, "decision", { decisionId: "d1", taskId: "t1", question: "Rebase on main?", goLabel: "Rebase", defaultOption: "go", reversible: true }),
      ev(2, "decision", { decisionId: "d2", taskId: "t2", question: "Delete the old branch?", goLabel: "Delete", defaultOption: "hold", reversible: false }),
      ev(3, "decision_resolved", { decisionId: "d1", option: "go", by: "user" }),
    ];
    expect(openDecisions(events).map((d) => d.decisionId)).toEqual(["d2"]);
  });

  test("D1292: one put off, set aside with its task, or closed at the home is not asked here", () => {
    const d = (id: string) => ({ decisionId: id, taskId: id, question: `${id}?`, goLabel: "Go", defaultOption: "hold", reversible: false });
    const events = [ev(1, "decision", d("asks")), ev(2, "decision", d("later")), ev(3, "decision", d("aside")), ev(4, "decision", d("gone")), ev(5, "decision_later", { decisionId: "later", until: "2026-11-10T01:00:00.000Z" })];
    const openAsks = { ids: ["asks", "later", "aside"], asOf: 5, aside: ["aside"] };
    expect(openDecisions(events, { openAsks }).map((x) => x.decisionId)).toEqual(["asks"]);
    expect(openDecisions([...events, ev(6, "decision_back", { decisionId: "later", by: "time" })], { openAsks }).map((x) => x.decisionId)).toEqual(["asks", "later"]);
  });

  test("lanes, decisions, and counts", () => {
    const onHand: OnHand = {
      tasks: [
        card({ taskId: "t1", attention: "needs_you", reason: "Tests pass locally; CI needs a rebase" }),
        card({ taskId: "t2", title: "Read the HawDB CI logs", attention: "working" }),
        card({ taskId: "t3", title: "Wait for PR #1592 review", attention: "blocked", reason: "Waiting for PR approval" }),
      ],
      counts: { needs_you: 1, working: 1, waiting: 1, done_today: 2 },
    };
    const text = formatSnapshot(
      { personaName: "Ducter", url: "ws://127.0.0.1:7783/ws", onHand, decisions: [{ decisionId: "d1", taskId: "t1", question: "Rebase on main?", goLabel: "Rebase", defaultOption: "go", reversible: true }] },
      en,
    );
    expect(text).toContain("Ducter · running at ws://127.0.0.1:7783/ws");
    expect(text).toContain("Needs you (1)\n  • Fix the flaky test in hawdb  hawdb\n    Tests pass locally; CI needs a rebase");
    expect(text).toContain("Working (1)");
    expect(text).toContain("Waiting (1)");
    expect(text).toContain("Needs you (1)\n  ? Rebase on main?\n    [Go: Rebase] [Hold]");
    expect(text).toContain("Done today: 2");
  });

  // Fresh-user QA: three finished, unmerged tasks; status said only "Done today: 3".
  test("finished work not merged yet has its own lane, with the merge command", () => {
    const repo = { kind: "repo" as const, device: "local", repoPath: "/r", worktree: "/w", branch: "ducter/x", baseBranch: "main" };
    const committed = { state: "done" as const, summary: "Fixed.", questions: [], evidence: [{ kind: "diff" as const, label: "commit", ref: "b6726b1" }] };
    const tasks = [
      card({ taskId: "a", title: "Fix failing tests in tinycart", place: repo, attention: "done", residency: "parked", lastReport: committed }),
      card({ taskId: "b", title: "Merged already", place: repo, attention: "done", residency: "archived", lastReport: committed }),
      card({ taskId: "c", title: "Nothing to merge", place: repo, attention: "done", residency: "parked", lastReport: { ...committed, branch: { commits: 0, uncommitted: false } } }),
      card({ taskId: "d", title: "Answer only", attention: "done", residency: "parked", lastReport: committed }),
      // D628: the PR's own state is the truth. A merged, closed or let-go PR never waits for a merge.
      card({ taskId: "e", title: "PR already merged", place: repo, attention: "done", residency: "parked", lastReport: committed, prs: [{ pr: "o/r#1", url: "https://github.com/o/r/pull/1", state: "merged", at: "2026-11-27T03:00:00.000Z" }] }),
      card({ taskId: "f", title: "PR closed", place: repo, attention: "done", residency: "parked", lastReport: committed, prs: [{ pr: "o/r#2", url: "https://github.com/o/r/pull/2", state: "closed", at: "2026-11-27T03:00:00.000Z" }] }),
      card({ taskId: "g", title: "Duplicate draft let go", place: repo, attention: "done", residency: "parked", lastReport: committed, prs: [{ pr: "o/r#3", url: "https://github.com/o/r/pull/3", state: "open", at: "2026-11-27T03:00:00.000Z", letGo: { why: "duplicate", at: "2026-11-27T03:01:00.000Z" } }] }),
      card({ taskId: "h", title: "PR still open", place: repo, attention: "done", residency: "parked", lastReport: committed, prs: [{ pr: "o/r#4", url: "https://github.com/o/r/pull/4", state: "open", at: "2026-11-27T03:00:00.000Z" }] }),
    ];
    expect(tasks.filter(toMerge).map((c) => c.taskId)).toEqual(["a"]);
    const t = translator("en", commandsFor({ port: 7798 }));
    const text = formatSnapshot({ personaName: "Ducter", url: "x", onHand: { tasks, counts: { needs_you: 0, working: 0, waiting: 0, done_today: 4 } }, decisions: [] }, t);
    expect(text).toContain("Done, waiting for you to merge (1)\n  • Fix failing tests in tinycart");
    expect(text).not.toContain("PR already merged");
    expect(text).not.toContain("Duplicate draft let go");
    expect(text).not.toContain("PR still open");
    expect(text).toContain("ducter merge --port 7798 <part of its title>");
    expect(pickTask(tasks, "TINYCART").map((c) => c.taskId)).toEqual(["a"]);
    expect(pickTask(tasks, "b").map((c) => c.taskId)).toEqual(["b"]); // an id wins over a title match
  });

  // D1226: the name in the lists is the name here, and one a work shares with its reviews means the work.
  test("a task goes by its name, and a name means the work, never its review", () => {
    const work = card({ taskId: "w", title: "修复 #2078 草稿被覆盖", name: "草稿覆盖" });
    const review = card({ taskId: "r", title: "独立复审草稿覆盖修复 #2091", name: "草稿覆盖", role: { as: "review", of: "w" } });
    const guessed = card({ taskId: "g", title: "复审登录页", name: "登录页", role: { as: "review", read: true } });
    const all = [review, work, guessed];
    const pick = (n: string, of = all) => pickTask(of, n).map((c) => c.taskId);
    expect(pick("草稿覆盖")).toEqual(["w"]);
    expect(pick("#2078")).toEqual(["w"]);
    for (const own of ["r", "#2091", "草稿覆盖（复审）"]) expect(pick(own)).toEqual(["r"]);
    expect(pick("登录页")).toEqual(["g"]);
    expect(pick("草稿覆盖", [review])).toEqual([]); // the work isn't there: never its review in its place
    expect(pick("")).toEqual([]);
    const text = formatSnapshot({ personaName: "D", url: "x", onHand: { tasks: all, counts: { needs_you: 0, working: 3, waiting: 0, done_today: 0 } }, decisions: [] }, zh);
    for (const row of ["• 草稿覆盖  hawdb", "• 草稿覆盖（复审）", "• 登录页（复审）"]) expect(text).toContain(row);
  });

  test("merge means the work it names, never its review when the work can't be merged; a guess leads to none", () => {
    const repo = { kind: "repo" as const, device: "local", repoPath: "/r", worktree: "/w", branch: "ducter/x", baseBranch: "main" };
    const ready = { place: repo, attention: "done" as const, residency: "parked" as const, lastReport: { state: "done" as const, summary: "", questions: [], evidence: [{ kind: "diff" as const, label: "commit", ref: "b6726b1" }] } };
    const work = card({ taskId: "w", title: "修复 #2078 草稿被覆盖", name: "草稿覆盖" });
    const other = card({ taskId: "v", title: "修向量索引", name: "向量索引", ...ready });
    for (const read of [false, true]) {
      const review = card({ taskId: "r", title: "独立复审草稿覆盖修复", name: "草稿覆盖", role: { as: "review", of: "w", ...(read ? { read: true as const } : {}) }, ...ready });
      const act = (n: string, w = work) => ((x) => x.task?.taskId ?? x.many?.map((c) => c.taskId))(pickToAct([review, w, other], n, toMerge));
      expect(act("草稿覆盖")).toBeUndefined(); // the work, which has nothing to merge
      expect(act("草稿覆盖", { ...work, ...ready })).toBe("w");
      expect(act("向量")).toBe("v");
      for (const own of ["r", "独立复审"]) expect(act(own)).toBe("r");
      expect(act("草稿覆盖（复审）")).toBe(read ? undefined : "r");
    }
  });

  test("the waiting label is 等结果 in zh, Waiting in en", () => {
    expect(zh("status.waiting")).toBe("等结果");
    expect(zh("tail.state.blocked")).toBe("等结果");
    expect(en("status.waiting")).toBe("Waiting");
  });

  test("quiet, in zh", () => {
    const text = formatSnapshot({ personaName: "小鸭", url: "ws://x", onHand: { tasks: [], counts: { needs_you: 0, working: 0, waiting: 0, done_today: 0 } }, decisions: [] }, zh);
    expect(text).toBe("小鸭 · 在 ws://x 运行\n\n还没有任务，一切安静。");
  });

  // A fake main process speaking the real wire protocol.
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: (req, srv) => (srv.upgrade(req) ? undefined : new Response("no", { status: 400 })),
    websocket: {
      message(ws, raw) {
        const f = JSON.parse(String(raw));
        if (f.t !== "hello") return;
        ws.send(JSON.stringify({ t: "welcome", persona: "default", personaName: "Pebble", headSeq: 1 }));
        ws.send(JSON.stringify({ t: "events", events: [ev(1, "decision", { decisionId: "d9", taskId: "t1", question: "Ship it?", goLabel: "Ship", defaultOption: "hold", reversible: false })] }));
        ws.send(JSON.stringify({ t: "on_hand", onHand: { tasks: [card({ attention: "needs_you" })], counts: { needs_you: 1, working: 0, waiting: 0, done_today: 0 } } }));
      },
    },
  });
  afterAll(() => server.stop(true));

  test("fetchSnapshot over a WebSocket", async () => {
    const s = await fetchSnapshot(server.port!);
    expect(s?.personaName).toBe("Pebble");
    expect(s?.onHand.tasks.length).toBe(1);
    expect(s?.decisions.map((d) => d.question)).toEqual(["Ship it?"]);
  });

  test("fetchSnapshot when nothing is listening", async () => {
    expect(await fetchSnapshot(1, 1000)).toBeUndefined();
  });
});

describe("desktop plan", () => {
  const base = { env: {}, execPath: "/opt/ducter/bin/ducter", compiled: true, exists: (_: string) => false, which: (_: string) => null as string | null };

  test("DUCTER_DESKTOP wins", () => {
    expect(planDesktop({ ...base, env: { DUCTER_DESKTOP: "/x/d" }, exists: (p) => p === "/x/d" })).toEqual({ kind: "binary", path: "/x/d" });
    expect(planDesktop({ ...base, env: { DUCTER_DESKTOP: "/x/d" } })).toEqual({ kind: "none" });
  });

  test("installed next to the binary", () => {
    expect(planDesktop({ ...base, exists: (p) => p === "/opt/ducter/bin/ducter-desktop" })).toEqual({ kind: "binary", path: "/opt/ducter/bin/ducter-desktop" });
  });

  test("source checkout builds with go, or uses a prior build", () => {
    const src = { ...base, compiled: false, repoRoot: "/r" };
    expect(planDesktop({ ...src, exists: (p) => p === "/r/apps/desktop/go.mod", which: () => "/usr/local/go/bin/go" })).toEqual({
      kind: "build",
      dir: "/r/apps/desktop",
      out: "/r/apps/desktop/bin/ducter-desktop",
      go: "/usr/local/go/bin/go",
    });
    expect(planDesktop({ ...src, exists: (p) => p.endsWith("go.mod") || p.endsWith("bin/ducter-desktop") })).toEqual({ kind: "binary", path: "/r/apps/desktop/bin/ducter-desktop" });
    expect(planDesktop(src)).toEqual({ kind: "none" });
  });
});
