// D661 (private research, 2026-11-27 §3.3 rule 4): one cheap-model line per report, with B9's bounded retry;
// the newest report's line wins and an older report's late line never replaces it.
import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies } from "@ducter/protocol";
import { openLog, type LogStore } from "../src/log.ts";
import { createRegistry } from "../src/registry.ts";
import { createGists, gistOf, taskGistAsk } from "../src/gists.ts";

let dir = "";
let log: LogStore | undefined;
afterEach(() => {
  log?.close?.();
  log = undefined;
  if (dir) rmSync(dir, { recursive: true, force: true });
});

function boot() {
  dir = mkdtempSync(join(tmpdir(), "ducter-gist-"));
  log = openLog({ path: join(dir, "ducter.db"), persona: "default" });
  log.append({ stream: "task:t1", origin: "partner", kind: "task_open", body: { taskId: "t1", title: "修一下登录页", brief: "", place: { kind: "none" }, harness: "codex" } });
  return log;
}
const report = (l: LogStore, summary: string) =>
  l.append({ stream: "task:t1", origin: "task", kind: "report", body: { taskId: "t1", state: "progress", summary, questions: [], evidence: [] } });

describe("D661: a task's own words, one line per report", () => {
  test("a report gets one person-language line on the task's stream", async () => {
    const l = boot();
    const g = createGists({ log: l, ask: async () => ({ line: "登录页的测试修好了。" }) });
    const ev = report(l, "Fixed the flaky login test. Changed three files.");
    g.onEvent(ev);
    await g.whenIdle();
    expect(gistOf(l, "t1")).toMatchObject({ text: "登录页的测试修好了。", reportSeq: ev.seq });
    g.stop();
  });

  test("a failed ask is retried, then gives up: the raw text stays behind 它说", async () => {
    const l = boot();
    let calls = 0;
    const g = createGists({ log: l, retryMs: [0, 0], ask: async () => (++calls < 2 ? Promise.reject(new Error("no answer")) : Promise.resolve({ line: "第二次读到了。" })) });
    g.onEvent(report(l, "progress"));
    await g.whenIdle();
    expect(calls).toBe(2);
    expect(gistOf(l, "t1")?.text).toBe("第二次读到了。");
    g.stop();
  });

  test("an older report's late line never replaces a newer report's", async () => {
    const l = boot();
    let release!: (v: { line: string }) => void;
    const g = createGists({ log: l, ask: () => new Promise((r) => (release = r)) });
    const first = report(l, "first");
    g.onEvent(first);
    // The second report lands before the first's line is read (the ask is still in flight).
    const second = report(l, "second");
    g.onEvent(second);
    release({ line: "第一份的线" });
    await Bun.sleep(5);
    // The queue then asks the second; the fake resolves it after the first's event is written.
    release({ line: "第二份的线" });
    await g.whenIdle();
    const got = gistOf(l, "t1")!;
    expect(got.reportSeq).toBe(second.seq);
    expect(got.text).toBe("第二份的线");
    g.stop();
  });

  test("the parse keeps one line and never more", async () => {
    const ask = taskGistAsk(async () => ({ text: '{"line":"  a   b  "}' }));
    expect(await ask({ title: "t", report: "r", lang: "zh" })).toEqual({ line: "a b" });
    const bare = taskGistAsk(async () => ({ text: "两项共享定义已核验通过。\n" }));
    expect(await bare({ title: "t", report: "r", lang: "zh" })).toEqual({ line: "两项共享定义已核验通过。" });
  });

  test("D1259: an open report is asked in the same call what it waits for; a done one isn't", async () => {
    const l = boot();
    const prompts: string[] = [];
    const say = (j: object) => async (p: string) => (prompts.push(p), { text: JSON.stringify({ line: "看过了。", ...j }) });
    const g = createGists({ log: l, ask: taskGistAsk(say({ waits: "等上游合并。", person: false, news: true })) });
    const file = async (state: "blocked" | "done", summary: string) => {
      g.onEvent(l.append({ stream: "task:t1", origin: "task", kind: "report", body: { taskId: "t1", state, summary, questions: [], evidence: [] } }));
      await g.whenIdle();
      return l.read({ stream: "task:t1", kinds: ["task_gist"], limit: 1 })[0]!.body as Bodies["task_gist"];
    };
    expect(await file("blocked", "Nothing to do until upstream merges.")).toMatchObject({ waits: "上游合并", news: true });
    expect(gistOf(l, "t1")?.waits).toBe("上游合并");
    // Too long to stand beside a name: no phrase, and the person's own is never shown as a wait.
    g.setAsk(taskGistAsk(say({ waits: "x".repeat(41) })));
    expect((await file("blocked", "b")).waits).toBe("");
    g.setAsk(taskGistAsk(say({ waits: "你选一个标题", person: true })));
    expect(await file("blocked", "c")).toMatchObject({ waits: "你选一个标题", person: true });
    expect(gistOf(l, "t1")?.waits).toBeUndefined();
    prompts.length = 0;
    expect((await file("done", "d")).waits).toBeUndefined();
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).not.toContain('"waits"');
    g.stop();
  });

  test("D1259: a long question's own sentences are picked in the same call, and only word for word", async () => {
    const l = boot();
    const long = "I compared three movers and wrote their prices down, with what each of them includes and leaves out. Book the second one for ¥4,200 on Friday? The deposit isn't given back.";
    const prompts: string[] = [];
    const file = async (asks: unknown, text = long) => {
      const g = createGists({ log: l, ask: taskGistAsk(async (p) => (prompts.push(p), { text: JSON.stringify({ line: "It asks which mover.", asks }) })) });
      g.onEvent(l.append({ stream: "task:t1", origin: "task", kind: "report", body: { taskId: "t1", state: "needs_input", summary: "Movers compared.", questions: [{ id: "q", text, blocking: true, reversible: true }], evidence: [] } }));
      await g.whenIdle();
      g.stop();
      return (l.read({ stream: "task:t1", kinds: ["task_gist"], limit: 1 })[0]!.body as Bodies["task_gist"]).asks;
    };
    const good = ["Book the second one for ¥4,200 on Friday?", "The deposit isn't given back."];
    expect(await file([good])).toEqual([good]);
    expect(await file([["Book the second mover on Friday?"]])).toEqual([[]]); // changed
    expect(await file([["Shall I book it?"]], `${long.replace("Book the second one for ¥4,200 on Friday?", "The second one is ¥4,200.")} Shall I book it?`)).toEqual([[]]); // the amount left out
    expect(await file([good], "Book it?")).toBeUndefined();
    expect(prompts.at(-1)).not.toContain('"asks"');
  });

  test("D1259: what they can do comes only with a wait on them, what is being done only from a progress report; neither with a number", async () => {
    const l = boot();
    const file = async (state: "blocked" | "progress", j: object) => {
      const g = createGists({ log: l, ask: taskGistAsk(async () => ({ text: JSON.stringify({ line: "Looked.", ...j }) })) });
      g.onEvent(l.append({ stream: "task:t1", origin: "task", kind: "report", body: { taskId: "t1", state, summary: "s", questions: [], evidence: [] } }));
      await g.whenIdle();
      g.stop();
      return l.read({ stream: "task:t1", kinds: ["task_gist"], limit: 1 })[0]!.body as Bodies["task_gist"];
    };
    expect(await file("blocked", { waits: "access", person: true, act: "Give the disk read access.", doing: "sorting" })).toMatchObject({ person: true, act: "Give the disk read access" });
    expect((await file("blocked", { waits: "access", person: true, doing: "sorting" })).doing).toBeUndefined();
    expect((await file("blocked", { waits: "Lin's answer", person: false, act: "Ask Lin" })).act).toBeUndefined();
    expect((await file("progress", { waits: "", doing: "sorting the photos" })).doing).toBe("sorting the photos");
    expect((await file("progress", { waits: "", doing: "mending lin/shop#12" })).doing).toBeUndefined();
  });

  test("D1259: a report read before waits were asked is read once more, one read since never", async () => {
    const l = boot();
    let calls = 0;
    const g = createGists({ log: l, ask: async (w) => (calls++, { line: "看过了。", ...(w.open ? { waits: "上游合并" } : {}) }) });
    const e = report(l, "old");
    l.append({ stream: "task:t1", origin: "system", kind: "task_gist", body: { taskId: "t1", reportSeq: e.seq, text: "旧的一句" } });
    g.again(["t1", "none"]);
    await g.whenIdle();
    g.again(["t1"]);
    await g.whenIdle();
    expect([calls, gistOf(l, "t1")?.waits]).toEqual([1, "上游合并"]);
    g.stop();
  });

  test("D1259: a card has its line, its wait and what is being done after a restart as before it", () => {
    const l = boot();
    const live = createRegistry(l);
    const say = (taskId: string, state: "blocked" | "progress", gist: Partial<Bodies["task_gist"]>) => {
      if (taskId !== "t1") l.append({ stream: `task:${taskId}`, origin: "partner", kind: "task_open", body: { taskId, title: taskId, brief: "", place: { kind: "none" }, harness: "codex" } });
      const e = l.append({ stream: `task:${taskId}`, origin: "task", kind: "report", body: { taskId, state, summary: "s", questions: [], evidence: [] } });
      l.append({ stream: `task:${taskId}`, origin: "system", kind: "task_gist", body: { taskId, reportSeq: e.seq, text: "看过了。", ...gist } });
    };
    say("t1", "progress", { doing: "sorting the photos" });
    say("t2", "blocked", { waits: "the upstream merge" });
    say("t3", "blocked", { waits: "access", person: true, act: "Give the disk read access" });
    say("t4", "progress", { doing: "an older report's" });
    l.append({ stream: "task:t4", origin: "task", kind: "report", body: { taskId: "t4", state: "progress", summary: "newer, not read yet", questions: [], evidence: [] } });
    const gists = (r: ReturnType<typeof createRegistry>) => ((shown) => ["t1", "t2", "t3", "t4"].map((id) => shown.find((c) => c.taskId === id)?.gist))(r.onHand().tasks); // read when the cards are shown
    expect(gists(live)[0]).toMatchObject({ doing: "sorting the photos" });
    const again = createRegistry(l);
    expect(gists(again)).toEqual(gists(live));
    expect(["t1", "t2", "t3"].map((id) => again.asksOf?.(id))).toEqual(["t1", "t2", "t3"].map((id) => live.asksOf?.(id)));
  });
});
