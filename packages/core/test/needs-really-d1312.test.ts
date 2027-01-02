// D1312: a task is called the person's by one reading of its last report, and a press on it always reaches it.
// A real core, a fake reading, clock and runner; every name and pull request is made up.
import { afterEach, expect, test } from "bun:test";
import type { Bodies, Runner, TaskCard } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import type { Exec } from "@ducter/protocol/src/checks-run.ts";
import type { NextRead } from "../src/next-ask.ts";
import { SETTLE_MS, SOON_READ_MS } from "../src/next-step.ts";
import { tempDir, tick } from "./helpers.ts";

const stops: (() => unknown)[] = [];
afterEach(async () => { for (const s of stops.splice(0).reverse()) await s(); });
const flush = async () => { for (let i = 0; i < 25; i++) await tick(); };
const PR = "acme/app#42";
/** A made-up GitHub: nobody looked at the pull request yet, or it was seen with these checks. */
const gh: { seen: boolean; running: number } = { seen: false, running: 0 };
const exec: Exec = async (argv) => {
  if (!gh.seen) return { exitCode: 1, stdout: "", stderr: "offline" } as never;
  const path = argv[2] ?? "";
  const out = (v: unknown) => ({ exitCode: 0, stdout: JSON.stringify(v) });
  if (/pulls\/\d+$/.test(path)) return out({ head: "aaa", ref: "fix", base: "main", state: "open", merged: false, merge: "blocked", draft: false });
  if (/check-runs/.test(path)) return out([{ name: "ci", status: "completed", conclusion: "success" }, ...Array.from({ length: gh.running }, (_, i) => ({ name: `e2e ${i}`, status: "in_progress", conclusion: null }))]);
  if (/\/status$/.test(path)) return out({ state: "success", n: 0, failed: [], pending: [] });
  return out([]);
};
const OUTSIDE: NextRead = { steps: [{ who: "outside", what: "a maintainer approves #42", pr: PR }] };
const THEIRS: NextRead = { steps: [{ who: "person", what: "approve #42", pr: PR }] };

async function boot(answer: () => NextRead | Promise<NextRead>, o: { reader?: false } = {}) {
  Object.assign(gh, { seen: false, running: 0 });
  const t = tempDir();
  const clock = new FakeClock(Date.parse("2027-01-02T05:00:00Z"));
  const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, clock, work: { exec, ownedEveryMs: 24 * 3_600_000 }, ...(o.reader === false ? {} : { nextAsk: async () => answer() }), deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" } } as never);
  core.setPartner({ onTrigger: () => {} });
  const sent: { text: string; from?: string; cause?: string }[] = [];
  const send = async (_t: string, text: string, _m: unknown, from: string, _c: unknown, _media: unknown, opts: { cause: string }) => (sent.push({ text, from, cause: opts?.cause }), { delivered: "prompted" as const });
  core.setRunner({ send, reopen: async () => ({ delivered: "prompted" }), async openTask() { return {} as TaskCard; }, async interrupt() {}, async close() {} } as unknown as Runner);
  stops.push(t.cleanup, () => core.stop());
  const say = (kind: string, body: object, origin = "task") => core.log.append({ stream: "task:t1", origin, kind, body: { taskId: "t1", ...body } } as never);
  say("task_open", { title: "Follow #42 until it merges", brief: "Follow #42 until it merges", place: { kind: "none", device: "local" }, harness: "codex" }, "system");
  say("checkpoint", { text: "opened the PR", owns: [PR] });
  core.work.waiters.arm({ taskId: "t1", setBy: "task", kind: "timer", reason: "#42 has its checks", at: new Date(clock.now() + 6 * 3_600_000).toISOString() } as never);
  const stop = async () => {
    say("task_state", { attention: "working", residency: "hot" }, "system");
    say("report", { state: "progress", summary: "Green. Waits for a maintainer.", questions: [], evidence: [] });
    say("task_state", { attention: "blocked", residency: "warm" }, "system");
    say("task_gist", { reportSeq: core.log.read({ stream: "task:t1", kinds: ["report"], limit: 1 })[0]!.seq, text: "Green, waits for approval.", waits: "maintainer approval", person: true }, "system");
    await flush();
  };
  const look = async (running: number) => (Object.assign(gh, { seen: true, running }), await core.work.owned.sweep(), await flush());
  const truth = () => core.tasks.onHand().tasks.find((c) => c.taskId === "t1")!.truth!;
  const on = async (ms: number) => (clock.advance(ms), await flush());
  return { core, clock, sent, stop, look, truth, on, steps: () => core.log.read({ kinds: ["next_step"], limit: 20 }).map((e) => e.body as Bodies["next_step"]) };
}

test("a report read as someone else's step stays so when a check of its pull request moves", async () => {
  const h = await boot(() => OUTSIDE);
  await h.stop();
  await h.on(SETTLE_MS);
  expect(h.steps()).toHaveLength(1);
  expect(h.truth().state).toBe("waiting");
  const seen = () => h.core.work.owned.standings("t1")[0]?.standing?.checks?.pending?.length;
  expect(seen()).toBeUndefined();
  await h.look(2); // its first look, after the reading
  expect(seen()).toBe(2);
  expect(h.truth().state).toBe("waiting");
  await h.on(60_000);
  await h.look(0); // the checks end
  expect(seen()).toBe(0);
  expect(h.truth().state).toBe("waiting");
});

test("one line's guess calls nobody while the whole record is being read", async () => {
  let give!: (r: NextRead) => void;
  const h = await boot(() => new Promise<NextRead>((r) => (give = r)));
  await h.stop();
  expect(h.truth().state).toBe("waiting");
  await h.on(SETTLE_MS);
  expect(h.truth().state).toBe("waiting");
  give(THEIRS);
  await flush();
  expect(h.truth()).toMatchObject({ state: "needs_you", waitsFor: "maintainer approval" });
});

test("no reading comes: its line says it after all, nothing of theirs is hidden", async () => {
  const h = await boot(() => Promise.reject(new Error("down")));
  await h.stop();
  await h.on(SETTLE_MS);
  await h.on(SOON_READ_MS);
  expect(h.truth().state).toBe("needs_you");
  const none = await boot(() => OUTSIDE, { reader: false });
  await none.stop();
  expect(none.truth().state).toBe("needs_you");
});

test("Continue on a task that says it needs them reaches it, though it also waits for something", async () => {
  const h = await boot(() => THEIRS);
  await h.stop();
  await h.on(SETTLE_MS);
  expect(h.truth().state).toBe("needs_you");
  const n = h.sent.length;
  expect(await h.core.goOn!("t1", { words: "Continue" })).toMatchObject({ ok: true, did: "told" });
  expect(h.sent).toHaveLength(n + 1);
  expect(h.sent.at(-1)).toMatchObject({ from: "ducter", cause: "person" });
  expect(h.sent.at(-1)!.text).toContain("maintainer approval");
  expect(h.sent.at(-1)!.text).toContain("no approval");
});

test("Continue on a task that only waits for something else still starts nothing", async () => {
  const h = await boot(() => OUTSIDE);
  await h.stop();
  await h.on(SETTLE_MS);
  const n = h.sent.length;
  expect(await h.core.goOn!("t1", { words: "Continue" })).toEqual({ ok: true, did: "nothing" });
  expect(h.sent).toHaveLength(n);
});
