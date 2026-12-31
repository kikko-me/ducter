// D984: a Go that would reach other people never applies itself unread, and never while another
// AI's findings are still on its card. The case it exists for: a push-and-PR card asked at 17:53,
// whose second look still had an open finding, went by its ten-minute default at 18:03 and opened
// the PR. The kept permission (D499) answers no such card either.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies, Runner, StandingAction, TaskCard } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import { quietRead, tempDir } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

const TEN_MIN = 10 * 60_000;
const LEFT = "packages/core：Windows 下无法运行的根因未修复";
const PR = { text: "现在把分支推上去并开 PR 吗？", go: "推上去并开 PR" };

function boot() {
  const t = tempDir();
  const clock = new FakeClock();
  const core = startCore({ dataDir: join(t.dir, "data"), port: 0, push: false, batchMs: 5, clock, defaultDelayMs: TEN_MIN });
  stops.push(t.cleanup, () => core.stop());
  core.setPartner({ onTrigger: () => {} });
  core.setRunner({
    harness: { start: async () => Promise.reject(new Error("no model")), available: async () => [] },
    openTask: async (): Promise<TaskCard> => Promise.reject(new Error("no")),
    send: async () => ({ delivered: "prompted" as const }),
    interrupt: async () => {},
    drop: async () => {},
  } as unknown as Runner);
  core.log.append({
    stream: "task:t1",
    origin: "system",
    kind: "task_open",
    body: { taskId: "t1", title: "修 Windows 兼容", project: "", place: { kind: "repo", device: "local", repoPath: "/r/ducter", clone: "wey-gu/ducter", branch: "ducter/fix" }, harness: "codex", brief: "修掉 Windows 下跑不起来的问题。" },
  });
  core.tasks.setState("t1", "working", "hot");
  /** A task's needs_input question, as the runner's report_to_main writes it; its card is the last decision. */
  const ask = async (o: { text: string; go?: string; step?: StandingAction; look?: Bodies["report"]["look"]; read?: object | false }) => {
    const body: Bodies["report"] = {
      taskId: "t1",
      state: "needs_input",
      summary: "修复完成。",
      evidence: [],
      questions: [{ id: "q", text: o.text, blocking: true, reversible: true, ...(o.go ? { default: o.go } : {}), ...(o.step ? { step: o.step } : {}), ...(o.read === false ? {} : { askRead: quietRead(core.log, o.text, o.read) }) }],
      ...(o.look ? { look: o.look } : {}),
    };
    core.log.append({ stream: "task:t1", origin: "task", kind: "report", body });
    await Bun.sleep(5);
    const ds = core.log.read({ stream: "channel", kinds: ["decision"], limit: 50 }).map((e) => e.body as Bodies["decision"]);
    return ds.at(-1)!;
  };
  const resolved = () => core.log.read({ kinds: ["decision_resolved"], limit: 50 }).map((e) => e.body as Bodies["decision_resolved"]);
  const back = (id: string) => core.log.read({ kinds: ["decision_back"], limit: 50 }).map((e) => e.body as Bodies["decision_back"]).filter((b) => b.decisionId === id).at(-1);
  return { core, clock, ask, resolved, back };
}

test("the 17:53 card: a push-and-PR Go with another AI's finding still open waits, however long its ten minutes ran", async () => {
  const { core, clock, ask, resolved, back } = boot();
  // The person's kept permission for this task: 「它说这个 PR 可以开了，你就把它开起来」.
  core.standing.hear("tool:1", { kind: "grant", action: "pr_open", quote: "它说这个 PR 可以开了，你就把它开起来", taskId: "t1" }, new Date().toISOString());
  const d = await ask({ ...PR, step: "pr_open", look: { by: "codex", found: [LEFT], left: [LEFT] } });
  expect(d).toMatchObject({ defaultOption: "hold", reversible: true, look: { by: "codex", left: [LEFT] } });
  expect(d.defaultAt).toBeUndefined();
  clock.advance(TEN_MIN * 2); // 18:03, and well past it
  await Bun.sleep(5);
  expect(resolved()).toEqual([]);
  expect(core.decisions.isPending(d.decisionId)).toBe(true);
  expect(core.decisions.openIds()).toContain(d.decisionId);
  // A kept permission answers no card with findings on it, whatever step the task named.
  expect(core.answerFor!(d.decisionId, "pr_open")).toMatchObject({ ok: false });
  expect(core.decisions.isPending(d.decisionId)).toBe(true);
  // Brought back by the person (现在就定): still no countdown to a Go nobody approved.
  core.decisions.later(d.decisionId, null);
  expect(back(d.decisionId)?.defaultAt).toBeUndefined();
  expect(core.decisions.isPending(d.decisionId)).toBe(true);
});

test("D1254: the same Go after a look read it and left nothing open waits too: silence sends nothing", async () => {
  const { core, clock, ask, resolved } = boot();
  const d = await ask({ ...PR, step: "pr_open", look: { by: "codex", found: [], left: [] } });
  expect(d).toMatchObject({ defaultOption: "hold", reversible: true, look: { by: "codex", left: [] } });
  expect(d.defaultAt).toBeUndefined();
  clock.advance(TEN_MIN * 2);
  expect(resolved()).toEqual([]);
  expect(core.decisions.isPending(d.decisionId)).toBe(true);
});

test("an outward Go waits for the person: by its words, or by the step the task named", async () => {
  const { core, clock, ask, resolved } = boot();
  const words = await ask(PR);
  expect(words).toMatchObject({ defaultOption: "hold", reversible: true });
  expect(words.defaultAt).toBeUndefined();
  const step = await ask({ text: "现在继续吗？", go: "继续", step: "pr_open" });
  expect(step).toMatchObject({ defaultOption: "hold", reversible: true });
  expect(step.defaultAt).toBeUndefined();
  clock.advance(TEN_MIN * 2);
  expect(resolved()).toEqual([]);
  expect(core.decisions.isPending(words.decisionId)).toBe(true);
  expect(core.decisions.isPending(step.decisionId)).toBe(true);
});

test("a Go that stays at home applies itself once it was read", async () => {
  const { core, clock, ask, resolved } = boot();
  const d = await ask({ text: "要现在再跑一轮吗？", go: "再跑一轮" });
  expect(d).toMatchObject({ defaultOption: "go", reversible: true });
  expect(d.look).toBeUndefined();
  clock.advance(TEN_MIN);
  expect(resolved()).toEqual([{ decisionId: d.decisionId, option: "go", by: "default" }]);
});

test("a card that slipped through with a Go default (a partner's, a replayed one) is held at the door", async () => {
  const { core, clock, resolved } = boot();
  const defaultAt = new Date(clock.now() + TEN_MIN).toISOString();
  const card = (decisionId: string, o: Partial<Bodies["decision"]> = {}) =>
    core.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId, question: PR.text, goLabel: PR.go, defaultOption: "go", reversible: true, defaultAt, askRead: quietRead(core.log, o.question ?? PR.text), ...o } });
  card("d_unlooked");
  card("d_left", { look: { by: "codex", left: [LEFT] } });
  card("d_looked", { look: { by: "codex", left: [] } });
  card("d_quiet", { question: "要现在再跑一轮吗？", goLabel: "再跑一轮" });
  card("d_unread", { question: "要现在再跑一轮吗？", goLabel: "再跑一轮", askRead: undefined });
  // A card made from a push step in words that say nothing outward: known by its step at the door.
  card("d_step", { question: "要接着往下做吗？", goLabel: "继续", always: { action: "branch_push", where: ["wey-gu/ducter"] } });
  clock.advance(TEN_MIN * 2);
  expect(resolved().map((r) => r.decisionId).sort()).toEqual(["d_quiet"]);
  expect(core.decisions.isPending("d_unlooked")).toBe(true);
  expect(core.decisions.isPending("d_left")).toBe(true);
  expect(core.decisions.isPending("d_step")).toBe(true);
  expect(core.decisions.openIds().sort()).toEqual(["d_left", "d_looked", "d_step", "d_unlooked", "d_unread"]);
});
