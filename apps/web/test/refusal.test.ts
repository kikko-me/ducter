// D1159: a no is a line with its ways on, in the person's language, and each way does what it says;
// a PR's merge is offered now, once it can, or taken back.
import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import type { TaskCard, TaskPR } from "@ducter/protocol";
import type { Refusal } from "@ducter/protocol/src/refusals.ts";
import { strings } from "../src/i18n.ts";

const at = "2026-12-20T10:00:00Z";
const URL = "https://github.com/o/r/pull/7";
const green = { at, checks: { total: 2, passed: 2, failed: [], pending: [] }, approvedBy: ["ana"], merge: "clean" as const };
const pr = (over: Partial<TaskPR> = {}): TaskPR => ({ pr: "o/r#7", url: URL, state: "open", at, standing: green, ...over });
const card = (prs?: TaskPR[]) =>
  ({
    taskId: "t1",
    persona: "default",
    title: "Fix the 403",
    project: "r",
    place: { kind: "repo", device: "local", repoPath: "/r", branch: "ducter/x", baseBranch: "main", hasRemote: true },
    harness: "claude-code",
    attention: "done",
    openedAt: at,
    updatedAt: at,
    lastReport: { state: "done", summary: "Fixed.", evidence: [] },
    ...(prs ? { prs } : {}),
  }) as unknown as TaskCard;

let sent: any[] = [];
async function setup(lang: string, prs?: TaskPR[]) {
  const { A } = await import("../src/app.ts");
  A.L = strings(lang);
  A.S.welcomed = true;
  A.S.apply({ t: "on_hand", onHand: { tasks: [card(prs)], counts: { needs_you: 0, working: 0, waiting: 0, done_today: 1 }, waiters: [] } } as any);
  const task = A.S.tasks.get("t1")!;
  task.acted = task.acting = undefined;
  (A as any).acts = new (A as any).acts.constructor(); // no tap of the last test still on its way
  sent = [];
  spyOn(A, "send").mockImplementation(((f: any) => (sent.push(f), true)) as any);
  return { A, task };
}

/** Every word and button drawn, function components opened down to the shared button. */
async function drawn(v: unknown): Promise<{ words: string[]; press: (label: string) => void }> {
  const { Btn } = await import("../src/controls.tsx");
  const words: string[] = [];
  const acts = new Map<string, () => void>();
  const walk = (x: any): void => {
    if (typeof x === "string") return void (x.trim() && words.push(x));
    if (Array.isArray(x)) return x.forEach(walk);
    if (!x || typeof x !== "object") return;
    if (x.type === Btn) return words.push(x.props.label), void acts.set(x.props.label, x.props.onClick);
    if (typeof x.type === "function" && x.type.name) return walk(x.type(x.props));
    walk(x.props?.children);
  };
  walk(v);
  return { words, press: (l) => acts.get(l)!() };
}
const lines = async (task: any) => drawn((await import("../src/refusal.tsx")).MergeLines({ task }));
const refused = (action: string, refusal?: Refusal, message = "the home's own words") => ({ t: "action_result", taskId: "t1", action, ok: false, message, refusal }) as any;

beforeEach(() => void (sent = []));

describe("a refusal's line (D1159)", () => {
  test("the home's code is said in the person's language, with its ways", async () => {
    const r: Refusal = { code: "key_files", facts: { files: [".env"] }, ways: [{ do: "act", action: "open_pr", how: "without" }, { do: "changes" }] };
    for (const [lang, said] of [["zh", ".env"], ["en", ".env"]] as const) {
      const { task } = await setup(lang);
      task.acted = refused("open_pr", r);
      const d = await lines(task);
      expect(d.words[0]).toContain(said);
      expect(d.words[0]).not.toContain("the home's own words");
      expect(d.words).toHaveLength(3);
      d.press(d.words[1]!);
      expect(sent.at(-1)).toMatchObject({ t: "task_action", taskId: "t1", action: "open_pr", how: "without" });
    }
  });

  test("a code this client doesn't know, or no code at all, still says the home's sentence", async () => {
    const { task } = await setup("en");
    task.acted = refused("merge", { code: "from_the_future", ways: [{ do: "dance" } as never] });
    expect((await lines(task)).words).toEqual([expect.stringContaining("the home's own words")]);
    task.acted = refused("merge");
    expect((await lines(task)).words).toEqual([expect.stringContaining("the home's own words")]);
  });

  test("a merge that waits says so and can be taken back; one that stopped says why", async () => {
    const { task } = await setup("zh", [pr({ merge: { state: "waiting", at } })]);
    const d = await lines(task);
    expect(d.words).toEqual(["能合并时就合并，在等", "不等了"]);
    d.press("不等了");
    expect(sent.at(-1)).toMatchObject({ action: "merge_pr", how: "stop", pr: "o/r#7" });
    const { task: b } = await setup("en", [pr({ merge: { state: "stopped", at, refusal: { code: "pr_draft", ways: [{ do: "act", action: "merge_pr", how: "ready" }] } } })]);
    expect((await lines(b)).words.length).toBe(2);
  });

  test("a PR that merged into another branch says so after it is merged, with GitHub as the way on; a merged one says nothing", async () => {
    const refusal: Refusal = { code: "pr_merged_elsewhere", facts: { pr: "o/r#7", base: "release", saw: "main" }, ways: [{ do: "open", url: URL }] };
    for (const [lang, words] of [["en", ["o/r#7 was pointed at release just before it merged, so it went into release, not main.", "See it on GitHub"]], ["zh", ["o/r#7 在合并前一刻被改成合进 release，所以合进了 release，不是 main。", "到 GitHub 看"]]] as const) {
      const { task } = await setup(lang, [pr({ state: "merged", merge: { state: "stopped", at, refusal } })]);
      expect((await lines(task)).words).toEqual([...words]);
    }
    const { task } = await setup("en", [pr({ state: "merged" })]);
    expect((await lines(task)).words).toEqual([]);
  });

  test("a task whose PR is what is left (not finished, so no outcome) still offers and says its merge", async () => {
    const { PrNext } = await import("../src/refusal.tsx");
    const { yourTurn } = await import("../src/store.ts");
    const at2 = async (attention: string, over: Partial<TaskPR>, truth?: object) => {
      const { task } = await setup("en", [pr(over)]);
      task.card = { ...task.card!, attention, ...(truth ? { truth } : {}) } as never;
      task.state = undefined; // the card is what stands
      return task;
    };
    const checks = { standing: { at, checks: { total: 2, passed: 1, failed: [], pending: ["build"] } } };
    expect((await drawn(PrNext({ task: await at2("blocked", checks) }))).words).toEqual(["Merge when it's ready"]);
    expect((await drawn(PrNext({ task: await at2("blocked", { ...checks, merge: { state: "waiting", at } }) }))).words).toEqual(["Merges as soon as it can", "Stop waiting"]);
    expect(PrNext({ task: await at2("working", checks) })).toBeNull();
    expect(PrNext({ task: await at2("done", checks) })).toBeNull();
    // A PR to merge is not a question to reply to.
    const ready = await at2("needs_you", {}, { state: "needs_you", needs: "ready" });
    expect(yourTurn(ready, false)).toBe(false);
    expect(yourTurn(await at2("needs_you", {}, { state: "needs_you", needs: "question" }), false)).toBe(true);
  });
});

describe("what Merge offers on an open PR (D1159)", () => {
  test("ready merges the PR; checks or a review wait first; failing, draft and closed offer nothing here", async () => {
    const { mergeOffer, MergePrBtn } = await import("../src/refusal.tsx");
    const { task } = await setup("en", [pr()]);
    const d = await drawn(MergePrBtn({ task }));
    expect(d.words).toEqual(["Merge PR"]);
    d.press("Merge PR");
    expect(sent.at(-1)).toMatchObject({ t: "task_action", action: "merge_pr", pr: "o/r#7" });
    expect(sent.at(-1).how).toBeUndefined();
    const offers = async (over: Partial<TaskPR>) => mergeOffer((await setup("en", [pr(over)])).task);
    expect(await offers({ standing: { at, checks: { total: 2, passed: 1, failed: [], pending: ["build"] } } })).toBe("later");
    expect(await offers({ standing: { at, awaiting: ["ana"] } })).toBe("later");
    expect(await offers({ standing: { at, checks: { total: 2, passed: 1, failed: ["build"], pending: [] } } })).toBeUndefined();
    expect(await offers({ standing: { ...green, draft: true } })).toBeUndefined();
    expect(await offers({ state: "merged" })).toBeUndefined();
    expect(await offers({ merge: { state: "waiting", at } })).toBeUndefined();
  });

  test("a merge covers the commit and base that were shown, or the ones a no's words named", async () => {
    const { A, task } = await setup("en", [pr({ standing: { at, head: "h1", base: "main", approvedBy: ["ann"] } })]);
    A.taskAction("t1", "merge_pr");
    expect(sent.at(-1)).toMatchObject({ action: "merge_pr", pr: "o/r#7", head: "h1", base: "main" });
    (A as any).acts = new (A as any).acts.constructor();
    const { task: b } = await setup("en", [pr({ standing: { at, head: "h1", base: "main", approvedBy: ["ann"] } })]);
    b.acted = refused("merge_pr", { code: "pr_moved", facts: { pr: "o/r#7", head: "h9", base: "release" }, ways: [{ do: "act", action: "merge_pr", head: "h9long", base: "release" }] });
    (await lines(b)).press("Merge this commit");
    expect(sent.at(-1)).toMatchObject({ action: "merge_pr", pr: "o/r#7", head: "h9long", base: "release" });
    expect(task).toBeDefined();
  });

  test("a merge whose answer went with the socket is settled by the Log or the card", async () => {
    const { A, task } = await setup("en", [pr({ merge: { state: "waiting", at } })]);
    task.acting = "merge_pr";
    A.S.settleInDoubt(new Map([["t1", "merge_pr"]]));
    expect([task.acting, task.unsure]).toEqual([undefined, undefined]);
    const { A: B, task: b } = await setup("en", [pr({})]);
    b.acting = "merge_pr";
    B.S.settleInDoubt(new Map([["t1", "merge_pr"]]));
    expect([b.acting, b.unsure]).toEqual([undefined, "merge_pr"]);
    B.S.apply({ t: "events", events: [{ seq: 9_000_000, ts: at, stream: "channel", persona: "default", origin: "user", kind: "job_status", body: { jobId: "act_t1_merge", taskId: "t1", state: "done", text: "merged", act: "merge", ref: "c".repeat(40) } }] } as any);
    expect(b.unsure).toBeUndefined();
  });
});

test("why it didn't go is said where it was pressed, and only there while that place is on the page", async () => {
  const { pressedIn } = await import("../src/why-place.ts");
  const { MergeLines } = await import("../src/refusal.tsx");
  const { task } = await setup("en");
  const { A } = await import("../src/app.ts");
  const said = async () => (await Promise.all((["page", "end"] as const).map((at) => drawn(MergeLines({ task, at }))))).map((x) => x.words.length > 0);
  const no = () => A.taskAction("t1", "merge");
  no();
  task.acting = undefined;
  task.acted = { action: "merge", ok: false, message: "no" };
  expect(await said()).toEqual([true, true]); // the page isn't there: wherever the steps are
  pressedIn("end").onClickCapture();
  no();
  task.acting = undefined;
  task.acted = { action: "merge", ok: false, message: "no" };
  expect((await said())[1]).toBe(true);
});

test("a merge or a PR never goes without what is typed and not saved: said first, with the way to it and the way on", async () => {
  const { drafts } = await import("../src/edits-kept.ts");
  for (const [action, how, code] of [["merge", undefined, "edit_unsaved"], ["open_pr", undefined, "edit_unsaved_pr"], ["merge_pr", "when_ready", "edit_unsaved"]] as const) {
    const { A, task } = await setup("en", action === "merge_pr" ? [pr()] : undefined);
    drafts.set("t1", [{ id: "e1", path: "src/a.ts", from: 3, to: 3, before: "7", text: "30", shut: true }]);
    A.taskAction("t1", action, how);
    expect([sent, task.acting, task.acted?.refusal?.code]).toEqual([[], undefined, code]);
    const said = await lines(task);
    expect(said.words.join(" ")).toContain("src/a.ts");
    expect(said.words.slice(-2)).toEqual(["Go and save it", "Go on without it"]);
    said.press("Go on without it");
    expect(sent).toHaveLength(1);
    // The home hears what was asked for, never that a saved edit may be left out.
    expect([sent[0].action, sent[0].how]).toEqual([action, how]);
    drafts.set("t1", [{ id: "e1", path: "src/a.ts", from: 3, to: 3, before: "7", text: "7" }]);
    const again = await setup("en", action === "merge_pr" ? [pr()] : undefined);
    again.A.taskAction("t1", action, how);
    expect(sent).toHaveLength(1);
    drafts.delete("t1");
  }
});

test("an edit left in another task's working copy: that task is asked to put it in; merged without it, the page says so", async () => {
  const { mergedSays } = await import("@ducter/protocol/src/pr-state.ts");
  const { A, task } = await setup("en", [pr()]);
  const to: string[] = [];
  A.sendToTask = ((id: string) => (to.push(id), true)) as never;
  task.acted = { action: "merge_pr", ok: false, message: "no", refusal: { code: "edit_out_there", facts: { pr: "me/repo#7", task: "Tidy the notes", files: ["src/a.ts"] }, ways: [{ do: "ask", task: "t2" }, { do: "act", action: "merge_pr", how: "as_is", head: "h1", base: "main" }] } };
  const said = await lines(task);
  expect(said.words.join(" ")).toContain("Tidy the notes");
  said.press("Add to the PR");
  expect(to).toEqual(["t2"]);
  const late = { code: "edit_late", facts: { pr: "me/repo#7", files: ["src/a.ts"] }, ways: [{ do: "ask" }] };
  expect(mergedSays({ ...pr(), state: "merged", merge: { state: "stopped", refusal: late } } as never)).toBeTruthy();
  expect(mergedSays({ ...pr(), state: "merged" } as never)).toBeFalsy();
});
