// D679 (D677 part 3) on the web: the opened task's header is its PR. The chip says the PR's
// number and where it stands in a word or two (检查 11/12, 可合并, 要改, 草稿, 已合并) and +n; the verb
// follows the state (到 GitHub 合并 for a ready PR, 开草稿 PR for a finished branch with no PR, 看改动
// when there are changes); the walk names the neighbours; the bar keeps the chip's words.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { strings } from "../src/i18n.ts";

const src = (f: string) => readFileSync(join(import.meta.dir, "../src", f), "utf8");
const css = readFileSync(join(import.meta.dir, "../static/app.css"), "utf8");
const now = new Date().toISOString();
const place = (branch: string) => ({ kind: "repo", device: "local", repoPath: "/r/mem", branch, baseBranch: "main" });
const card = (taskId: string, attention: string, extra: object) => ({ taskId, persona: "default", title: `Task ${taskId}`, place: place(`ducter/${taskId}`), harness: "claude-code", attention, residency: "warm", openedAt: now, updatedAt: now, ...extra });
const ready = { pr: "nowledge-co/mem#11230", url: "https://github.com/nowledge-co/mem/pull/11230", state: "open", at: now, standing: { at: now, approvedBy: ["hawkingrei"], checks: { total: 12, passed: 12, failed: [], pending: [] }, merge: "clean" } };
const merged = { pr: "nowledge-co/mem#11163", url: "", state: "merged", at: "2026-11-01T00:00:00Z" };
const running = { pr: "nowledge-co/mem#11070", url: "", state: "open", at: now, standing: { at: now, checks: { total: 12, passed: 11, failed: [], pending: ["tide"] } } };

async function board(lang: "zh" | "en") {
  const { A } = await import("../src/app.ts");
  const { Store } = await import("../src/store.ts");
  const h = await import("../src/task-head.tsx");
  A.S = new Store();
  A.L = strings(lang);
  A.send = () => {};
  A.S.welcomed = true;
  A.receive({
    t: "on_hand",
    onHand: {
      tasks: [
        card("t1", "done", { prs: [ready, merged] }),
        card("t2", "blocked", { prs: [running] }),
        // Two open PRs: the newer in review, the older ready (it needs the person): the older is first.
        card("t4", "done", { prs: [{ ...running, pr: "nowledge-co/mem#11300", at: now }, { ...ready, at: "2026-11-27T00:00:00Z" }] }),
        card("t3", "done", { lastReport: { taskId: "t3", state: "done", summary: "Written.", questions: [], evidence: [], branch: { commits: 1, uncommitted: false, files: 1, adds: 9, dels: 0 } } }),
      ],
      counts: { needs_you: 0, working: 0, waiting: 0, done_today: 0 },
      waiters: [],
      missed: [],
    },
  } as never);
  return { A, h };
}

describe("the header is its PR", () => {
  for (const lang of ["zh", "en"] as const)
    test(`${lang}: the chip, +n and the verb follow the state`, async () => {
      const { A, h } = await board(lang);
      const L = strings(lang);
      const t1 = A.S.tasks.get("t1")!;
      const head = h.headPrs(t1)!;
      expect(head.pr.pr).toBe("nowledge-co/mem#11230");
      expect(head.more).toBe(1);
      expect(h.headPrNum(head.pr.pr)).toBe("#11230");
      expect(h.headVerb(t1)).toBe("merge");
      const t2 = A.S.tasks.get("t2")!;
      expect(h.headVerb(t2)).toBeUndefined();
      const { prSaid } = await import("@ducter/protocol/src/pr-state.ts");
      expect(h.prChipWord(prSaid(h.headPrs(t2)!.pr))).toBe(L.t("head.pr.checks.n", 11, 12));
      expect(h.prChipTone("changes")).toBe(""); // D1260: red is for what really failed
      expect(h.prChipTone("merged")).toBe("done");
      expect(h.headVerb(A.S.tasks.get("t3")!)).not.toBe("open_pr"); // D1159: it stands once, by the result
    });

  test("the header chip and the row name the same first PR (one rule: ready, else newest open, else latest)", async () => {
    const { A, h } = await board("zh");
    const { prRowOf } = await import("../src/onhand-pr.tsx");
    const t4 = A.S.tasks.get("t4")!;
    expect(h.headPrs(t4)!.pr.pr).toBe("nowledge-co/mem#11230");
    expect(h.headPrs(t4)!.more).toBe(1);
    expect(prRowOf(t4)!.pr.pr).toBe(h.headPrs(t4)!.pr.pr);
    const t1 = A.S.tasks.get("t1")!;
    expect(prRowOf(t1)!.pr.pr).toBe(h.headPrs(t1)!.pr.pr);
  });

  test("every word in zh and en, none empty", () => {
    for (const lang of ["zh", "en"] as const) {
      const L = strings(lang);
      for (const p of ["checks", "failing", "review", "changes", "conflict", "draft", "ready", "merged", "closed", "open", "duplicate", "let_go"]) expect(L.t(`head.pr.${p}`)).not.toBe(`head.pr.${p}`);
      for (const k of ["head.verb.changes", "head.pr.label"]) expect(L.t(k)).not.toBe(k);
      expect(L.t("tv.next.to", "X")).toContain("X");
    }
    expect(strings("zh").t("head.pr.checks.n", 11, 12)).toBe("检查 11/12");
  });

  test("the bar carries it, the menu names the neighbours, the chip keeps its words", () => {
    expect(src("views.tsx")).toContain("<TaskHeadActs task={task} />");
    expect(src("task-menu.tsx")).toMatch(/tv\.next\.to/);
    expect(css).toContain(".top .info-btn.pr-chip");
    // The verbs are the existing paths only: the PR's merge, the workbench's Changes. Open draft PR stands by the result (D1159).
    const head = src("task-head.tsx");
    expect(head).not.toMatch(/taskAction\([^)]*"merge"\)/);
    expect(head).not.toContain('"open_pr"');
    expect(head).toContain('openBenchAt(task, "changes")');
  });
});

describe("a bound GitHub to-do is never taken for a PR", () => {
  test("the chip draws GitHub's issue mark, names its repository and says issue", async () => {
    const { ASK_KIND_GLYPHS } = await import("@ducter/protocol/src/ask-kind.ts");
    expect(ASK_KIND_GLYPHS.issue).toBeTruthy();
    const todos = src("todos.tsx");
    expect(todos).toContain('<KindMark kind={src.pr ? "pr" : "issue"}');
    expect(todos).toMatch(/src\.kind === "github" && src\.where && !short \? `\$\{src\.where\.split\("\/"\)\[1\]\}\$\{src\.label\}`/);
    expect(strings("zh").t("todos.chip.issue", "mem#11019")).toBe("issue mem#11019");
    expect(strings("en").t("todos.chip.issue", "mem#11019")).toBe("Issue mem#11019");
  });
});
