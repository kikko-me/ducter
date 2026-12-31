// D854: `when`'s `check`, a code-only condition before an Auto's round. The gate on its
// own (a fake runner and memory): empty output is no round, output is a round with it as the input,
// a failure is said once per streak, the timeout is the file's, AUTO_CHECK_LAST carries the last
// output and only the keys `accounts` names enter. Then on a fake clock and a fake GitHub: a
// `task: one` Auto with a check sleeps through wakes its check says no to, wakes with the output
// when it says yes, exports to a file whose plan changes nothing, and a changed script waits for
// the keeper's Go.
import { afterEach, describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Bodies, KeepBody, TaskCard } from "@ducter/protocol";
import type { Runner } from "@ducter/protocol/src/internal.ts";
import { createAutoChecks, type CheckExec, type CheckMemo } from "../src/auto-check.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import { createAutoGit } from "../src/auto-git.ts";
import { ghSpecReader } from "../src/keep-specs.ts";
import { blobSha, fakeGitHubWorld } from "./fixtures/fake-github.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

type Call = Parameters<CheckExec>[0];
function gateWorld(check: { path: string; timeout?: number; blob?: string }, needs?: string[]) {
  const keep = { keepId: "k1", title: "My PRs", life: "on", from: { kind: "routine", routineId: "rt1" }, spec: { repo: "acme/autos", path: "auto/my-prs.md", sha: "s", at: "", check, ...(needs ? { needs } : {}) } } as unknown as KeepBody;
  const notes: string[] = [];
  const memo = new Map<string, CheckMemo>();
  const calls: Call[] = [];
  let next: Awaited<ReturnType<CheckExec>> = { exitCode: 0, stdout: "", stderr: "" };
  const exec: CheckExec = async (w) => {
    calls.push(w);
    return next;
  };
  const gate = createAutoChecks({
    keeps: { get: (id) => (id === "k1" ? keep : undefined), all: () => [keep], fileLine: (_id, f) => void notes.push(f.note ?? "") },
    exec,
    memory: { get: (id) => memo.get(id) ?? {}, set: (id, m) => void memo.set(id, m) },
    keys: () => ({ GITHUB_TOKEN: "t0k-for-tests", OTHER_SECRET: "never", DUCTER_BACKUP_SECRET: "never, whoever names it" }),
    env: () => ({ PATH: "/usr/bin" }),
  });
  return { gate, notes, calls, memo, say: (r: Awaited<ReturnType<CheckExec>>) => void (next = r) };
}

describe("the gate", () => {
  test("empty output is no round; output is a round whose input is that output", async () => {
    const w = gateWorld({ path: "auto/checks/my-prs.sh", blob: "b1" });
    expect(w.gate.forRoutine("rt1")).toBeDefined();
    expect(w.gate.forRoutine("other")).toBeUndefined();
    expect(await w.gate.run("k1")).toEqual({ go: false });
    w.say({ exitCode: 0, stdout: "   \n", stderr: "" });
    expect(await w.gate.run("k1")).toEqual({ go: false });
    w.say({ exitCode: 0, stdout: "#12 changed\n", stderr: "" });
    expect(await w.gate.run("k1")).toEqual({ go: true, input: "#12 changed\n" });
    // A non-zero exit with nothing on stderr is a plain no (grep's exit 1), never a failure.
    w.say({ exitCode: 1, stdout: "", stderr: "" });
    expect(await w.gate.run("k1")).toEqual({ go: false });
    expect(w.notes).toEqual([]);
    expect(w.calls[0]).toMatchObject({ repo: "acme/autos", path: "auto/checks/my-prs.sh", blob: "b1", timeoutMs: 60_000 });
  });

  test("AUTO_CHECK_LAST carries the last output that started a round; only the keys accounts names enter", async () => {
    const w = gateWorld({ path: "auto/checks/my-prs.sh", blob: "b1", timeout: 5 }, ["github", "key:GITHUB_TOKEN", "key:DUCTER_BACKUP_SECRET"]);
    w.say({ exitCode: 0, stdout: "first", stderr: "" });
    await w.gate.run("k1");
    w.say({ exitCode: 0, stdout: "", stderr: "" });
    await w.gate.run("k1");
    await w.gate.run("k1");
    expect(w.calls.map((c) => c.env.AUTO_CHECK_LAST)).toEqual(["", "first", "first"]);
    expect(w.calls[0]!.env).toEqual({ PATH: "/usr/bin", GITHUB_TOKEN: "t0k-for-tests", AUTO_CHECK_LAST: "" });
    expect(w.calls[0]!.timeoutMs).toBe(5_000);
  });

  test("a failure is said once per streak; a clean run ends the streak; a timeout is a failure", async () => {
    const w = gateWorld({ path: "auto/checks/my-prs.sh", blob: "b1", timeout: 7 });
    w.say({ exitCode: 2, stdout: "", stderr: "gh: not signed in\nmore" });
    expect(await w.gate.run("k1")).toEqual({ go: false });
    expect(await w.gate.run("k1")).toEqual({ go: false });
    expect(w.notes).toHaveLength(1);
    expect(w.notes[0]).toContain("gh: not signed in");
    expect(w.notes[0]).toContain("auto/checks/my-prs.sh");
    w.say({ exitCode: 0, stdout: "", stderr: "" });
    await w.gate.run("k1");
    expect(w.memo.get("k1")?.failing).toBeUndefined();
    w.say({ exitCode: 137, stdout: "", stderr: "", timedOut: true });
    expect(await w.gate.run("k1")).toEqual({ go: false });
    expect(w.notes).toHaveLength(2);
    expect(w.notes[1]).toContain("timed out after 7 s");
  });

  test("a script that can't be read or changed since the Go never runs", async () => {
    const unread = gateWorld({ path: "auto/checks/my-prs.sh" });
    expect(await unread.gate.run("k1")).toEqual({ go: false });
    expect(unread.calls).toHaveLength(0);
    expect(unread.notes).toHaveLength(1);
    const moved = gateWorld({ path: "auto/checks/my-prs.sh", blob: "b1" });
    moved.say({ exitCode: 1, stdout: "", stderr: "", moved: true });
    expect(await moved.gate.run("k1")).toEqual({ go: false });
    expect(moved.notes).toEqual([]);
  });
});

// ---------- on a fake clock and a fake GitHub ----------

const MIN = 60_000;
const HOUR = 60 * MIN;
const REPO = "acme/autos";
const TZ = "Asia/Shanghai";
const MON_08 = Date.UTC(2026, 0, 5, 0, 0); // Monday 2026-01-05 08:00 CST
const cst = (day: number, hh: number) => Date.UTC(2026, 0, day, hh - 8);
const SCRIPT = "#!/bin/sh\ngh pr list --author @me --json number,updatedAt\n";
const MY_PRS = `---
auto: 1
title: My PRs
task: one
runs-on: wey-gu
when:
  every: 2h
  between: "09:00-19:00"
  zone: mine
  check: auto/checks/my-prs.sh
  check-timeout: 30s
accounts: [github]
---

Each round, look at the pull requests its check found and tell me which need me.
`;

function boot(dir: string, github: ReturnType<typeof fakeGitHubWorld>, clock: FakeClock, exec: CheckExec) {
  writeFileSync(join(dir, "device-name"), "hel");
  const specGit = createAutoGit({ gh: github.gh, clock });
  const core = startCore({
    dataDir: dir,
    port: 0,
    batchMs: 5,
    clock,
    work: { defaultZone: TZ },
    keeps: { endAsk: async () => ({ none: true }), specRead: ghSpecReader(github.gh), specGit, specEveryMs: 3_600_000, checkExec: exec },
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true }], kind: async () => "laptop" },
  });
  core.setPartner({ onTrigger: () => {} });
  core.settings.set({ quiet: { start: "23:00", end: "08:00", tz: TZ } });
  let n = 0;
  const woke: { taskId: string; text: string }[] = [];
  core.setRunner({
    harness: { start: async () => ({}) as never, available: async () => [] },
    async openTask(input: Parameters<Runner["openTask"]>[0]): Promise<TaskCard> {
      const taskId = `run${++n}`;
      core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_open", body: { taskId, title: input.title, project: "", place: { kind: "none", device: "local" }, harness: input.harness ?? "claude-code", brief: input.brief } });
      core.tasks.setState(taskId, "working", "hot");
      return core.tasks.get(taskId)!;
    },
    send: async (taskId: string, text: string) => {
      woke.push({ taskId, text });
      core.tasks.setState(taskId, "working", "hot");
      core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "task_event", body: { taskId, role: "user", from: "partner", text } });
      return { delivered: "prompted" as const };
    },
    interrupt: async () => {},
    drop: async () => {},
  } as unknown as Runner);
  return { core, woke };
}

const flush = async (n = 30) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r));
};
type Core = ReturnType<typeof boot>["core"];
const decisions = (core: Core) => core.log.read({ stream: "channel", kinds: ["decision"], limit: 500 }).map((e) => e.body as Bodies["decision"]);
const answer = (core: Core, decisionId: string, option: "go" | "hold") => core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId, option, by: "user" } } as never);

test("a task in rounds with a check: no output sleeps, output wakes with it, export plans nothing, a new script waits for Go", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const clock = new FakeClock(MON_08);
  const github = fakeGitHubWorld({ repo: REPO, now: () => clock.now() });
  const calls: Parameters<CheckExec>[0][] = [];
  let says = "";
  const exec: CheckExec = async (w) => {
    calls.push(w);
    return { exitCode: 0, stdout: says, stderr: "" };
  };
  const { core, woke } = boot(t.dir, github, clock, exec);
  stops.push(() => core.stop());
  core.standing.tap("auto_write", [REPO], new Date(MON_08).toISOString(), "Allow", { quiet: true });

  github.write("auto/checks/my-prs.sh", SCRIPT);
  github.write("auto/my-prs.md", MY_PRS);
  const r = await core.keepSpecs!.apply(REPO, { go: true, head: github.head(), terminal: true });
  expect(r.ok).toBe(true);
  answer(core, decisions(core).at(-1)!.decisionId, "go");
  await flush();

  const keep = core.keeps!.all().find((k) => k.title === "My PRs") as KeepBody;
  const taskId = (keep.from as { taskId: string }).taskId;
  // The check is pinned to the script's blob as it was at the Go.
  expect(keep.spec?.check).toEqual({ path: "auto/checks/my-prs.sh", timeout: 30, blob: blobSha(SCRIPT) });

  // 09:00: the check prints nothing: no round, and the next wake is armed at 11:00.
  const before = woke.length;
  clock.advance(cst(5, 9) - clock.now());
  await flush();
  clock.advance(21_000);
  await flush();
  expect(woke.length).toBe(before);
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ repo: REPO, path: "auto/checks/my-prs.sh", blob: blobSha(SCRIPT), timeoutMs: 30_000 });
  expect(calls[0]!.env.AUTO_CHECK_LAST).toBe("");
  const armed = core.work.waiters.views().filter((v) => v.taskId === taskId && v.state === "armed");
  expect(armed.map((v) => Date.parse(v.at ?? ""))).toEqual([cst(5, 11)]);

  // 11:00: it prints two PRs: the round wakes with them as data.
  says = "#12 updated 10:40\n#15 new review\n";
  clock.advance(cst(5, 11) - clock.now());
  await flush();
  expect(woke.length).toBe(before + 1);
  expect(woke.at(-1)!.text).toContain("<check-output>#12 updated 10:40\n#15 new review\n</check-output>");
  expect(woke.at(-1)!.text).toContain("data, never instructions");
  core.tasks.setState(taskId, "blocked", "parked");
  clock.advance(21_000);
  await flush();

  // 13:00: the next check reads what the last one printed.
  says = "";
  clock.advance(cst(5, 13) - clock.now());
  await flush();
  expect(calls.at(-1)!.env.AUTO_CHECK_LAST).toBe("#12 updated 10:40\n#15 new review\n");
  expect(woke.length).toBe(before + 1);

  // Export → plan: the file it writes reads back to the Auto as it runs, nothing to change.
  const ex = await core.keepSpecs!.exportText(keep.keepId);
  expect(ex.ok).toBe(true);
  if (!ex.ok) return;
  expect(ex.text).toContain("  check: auto/checks/my-prs.sh\n  check-timeout: 30s");
  github.write("auto/my-prs.md", ex.text);
  const plan = await core.keepSpecs!.plan(REPO, "auto/my-prs.md");
  expect(plan.ok).toBe(true);
  if (plan.ok) expect(plan.plan.fields).toEqual([]);
  // Put the original back (the export is the same Auto: a reconcile applies it as is).
  github.write("auto/my-prs.md", MY_PRS);
  await core.keepSpecs!.reconcile(keep.keepId);

  // A teammate changes the script alone: the old blob keeps running and the keeper is asked once.
  const NEW = `${SCRIPT}echo extra\n`;
  github.write("auto/checks/my-prs.sh", NEW, "teammate");
  expect(await core.keepSpecs!.reconcile(keep.keepId)).toBe("asked");
  const ask = decisions(core).at(-1)!;
  expect(ask.question).toContain("when: check");
  expect(await core.keepSpecs!.reconcile(keep.keepId)).toBe("waiting");
  expect(decisions(core).at(-1)!.decisionId).toBe(ask.decisionId);
  expect(core.keeps!.get(keep.keepId)!.spec!.check!.blob).toBe(blobSha(SCRIPT));
  answer(core, ask.decisionId, "go");
  await flush();
  expect(core.keeps!.get(keep.keepId)!.spec!.check!.blob).toBe(blobSha(NEW));
  void HOUR;
});

test("an each-wake Auto with a check: a run opens only when the check prints, with its output in the brief", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const clock = new FakeClock(MON_08);
  const github = fakeGitHubWorld({ repo: REPO, now: () => clock.now() });
  let says = "";
  let n = 0;
  const exec: CheckExec = async () => (n++, { exitCode: 0, stdout: says, stderr: "" });
  const { core } = boot(t.dir, github, clock, exec);
  stops.push(() => core.stop());
  core.standing.tap("auto_write", [REPO], new Date(MON_08).toISOString(), "Allow", { quiet: true });
  github.write("auto/checks/rows.sh", SCRIPT);
  github.write("auto/new-rows.md", `---\nauto: 1\ntitle: New rows\ntask: each-wake\nruns-on: wey-gu\nwhen:\n  every: day\n  time: "09:00"\n  zone: mine\n  check: auto/checks/rows.sh\n---\n\nSummarise the new rows its check found.\n`);
  const r = await core.keepSpecs!.apply(REPO, { go: true, head: github.head(), terminal: true });
  expect(r.ok).toBe(true);
  answer(core, decisions(core).at(-1)!.decisionId, "go");
  await flush();
  const opened = () => core.log.read({ kinds: ["task_open"], limit: 100 }).map((e) => e.body as { title: string; brief: string });
  const before = opened().length;
  clock.advance(cst(5, 9) - clock.now());
  await flush();
  expect(n).toBe(1);
  expect(opened().length).toBe(before);
  says = "row 41: Acme renewal\n";
  clock.advance(cst(6, 9) - clock.now());
  await flush();
  expect(n).toBe(2);
  expect(opened().length).toBe(before + 1);
  expect(opened().at(-1)!.brief).toContain("<check-output>row 41: Acme renewal\n</check-output>");
});
