// D288: a task's context and its agent's account limits, from what each harness reports (recorded
// native shapes from Claude Code 2.1.325, codex-cli 0.169.0's app-server and pi, research/94): the
// normalizer's per-turn usage and window, the sizes a compaction had before and after, the limits
// a running session says, the runner's meter lines, and 现在压缩 / Compact now routed per agent.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { claudeRuntime } from "@botiverse/oar";
import type { Bodies } from "@ducter/protocol";
import type { HarnessEvent, HarnessPort, HarnessSession, SessionSpec } from "@ducter/protocol/src/internal.ts";
import { RefusedError, refuse } from "@ducter/protocol/src/refusals.ts";
import { Normalizer } from "../src/normalize.ts";
import { codexLimits, nativeUsage } from "../src/native-usage.ts";
import { accountUsageOf, createOarHarnessPort } from "../src/oar.ts";
import { createRunner, registerTaskTools, slashOf } from "../src/index.ts";
import { createFakeCore, waitFor, type FakeCore } from "./fake-core.ts";

describe("native frames OAR's events leave out", () => {
  test("Claude Code: a rate_limit_event says a limit refuses until its reset; allowed says nothing is refused", () => {
    const rejected = { type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt: 1_795_000_000, rateLimitType: "seven_day_opus", overageStatus: "rejected" } };
    expect(nativeUsage("rate_limit_event", rejected)).toEqual({
      limits: { limited: true, windows: [{ id: "seven_day_opus", label: "Current week (Opus)", used: 1, resetsAt: new Date(1_795_000_000_000).toISOString(), durationMs: 168 * 3_600_000 }] },
    });
    expect(nativeUsage("rate_limit_event", { type: "rate_limit_event", rate_limit_info: { status: "allowed_warning", rateLimitType: "five_hour" } })).toEqual({ limits: { windows: [], limited: false } });
    // Paid overage takes the requests: not refused.
    expect(nativeUsage("rate_limit_event", { ...rejected, rate_limit_info: { ...rejected.rate_limit_info, overageStatus: "allowed" } })?.limits?.limited).toBe(false);
  });

  test("Codex: account/rateLimits/updated as the read's buckets (usedPercent 0..100, minutes, unix s)", () => {
    const frame = {
      method: "account/rateLimits/updated",
      params: { rateLimits: { limitId: "codex", primary: { usedPercent: 12, windowDurationMins: 300, resetsAt: 1_795_003_600 }, secondary: { usedPercent: 40, windowDurationMins: 10_080, resetsAt: 1_795_500_000 }, planType: "plus", rateLimitReachedType: null } },
    };
    const n = nativeUsage("account/rateLimits/updated", frame)!;
    expect(n.limits!.plan).toBe("plus");
    expect(n.limits!.limited).toBe(false);
    expect(n.limits!.windows).toEqual([
      { id: "codex:primary", label: "Codex", used: 0.12, resetsAt: new Date(1_795_003_600_000).toISOString(), durationMs: 300 * 60_000 },
      { id: "codex:secondary", label: "Codex", used: 0.4, resetsAt: new Date(1_795_500_000_000).toISOString(), durationMs: 10_080 * 60_000 },
    ]);
    expect(codexLimits({ primary: { usedPercent: 100, windowDurationMins: 300 } })!.limits!.limited).toBe(true);
    expect(codexLimits({ primary: { usedPercent: 140 } })).toBeUndefined();
  });

  test("what one call's context held: Claude Code's main agent, pi; never a subagent's or a message no model wrote (D1255)", () => {
    const message = { role: "assistant", usage: { input_tokens: 4, cache_read_input_tokens: 70_000, cache_creation_input_tokens: 5_000, output_tokens: 900 } };
    expect(nativeUsage("assistant", { type: "assistant", message })).toEqual({ context: 75_004 });
    expect(nativeUsage("assistant", { type: "assistant", message, parent_tool_use_id: "toolu_1" })).toBeUndefined();
    expect(nativeUsage("assistant", { type: "assistant", error: "model_not_found", message: { usage: { input_tokens: 0 } } })).toEqual({ error: "model_not_found" });
    const pi = { input: 1_872, cacheRead: 1_487, cacheWrite: 0, output: 41 };
    expect(nativeUsage("message_end", { type: "message_end", message: { role: "assistant", usage: pi } })).toEqual({ context: 3_359 });
    expect(nativeUsage("message_end", { type: "message_end", message: { role: "user" } })).toBeUndefined();
  });

  test("anything else says nothing", () => {
    expect(nativeUsage("assistant", { type: "assistant", message: {} })).toBeUndefined();
    expect(nativeUsage("x", null)).toBeUndefined();
  });
});

describe("a compaction's size after, through OAR's own claude adapter and the runner (D1255)", () => {
  const grace = process.env.OAR_KILL_GRACE_MS;
  beforeAll(() => void (process.env.OAR_KILL_GRACE_MS = "200")); // the fake has nothing to save as it closes
  afterAll(() => void (grace === undefined ? delete process.env.OAR_KILL_GRACE_MS : (process.env.OAR_KILL_GRACE_MS = grace)));

  /** One task on the fake `claude`, at rest, then `said`: what its Log says of the compaction that follows. */
  async function sizes(said: string) {
    const command = join(dir, "claude");
    writeFileSync(command, `#!/bin/sh\nexec "${process.execPath}" "${join(import.meta.dir, "fixtures/fake-claude.ts")}" "$@"\n`, { mode: 0o755 });
    const runtime = { refusedSessionOptions: claudeRuntime.refusedSessionOptions, installation: async () => ({ kind: "available", via: "executable", command, version: "2.1.331" }), session: (i: never, o: never) => claudeRuntime.session(i, o) };
    const runner = createRunner(core, { harness: createOarHarnessPort({ dataDir: join(dir, "data"), uid: () => 501, loadRuntime: async () => runtime as never }), newId: () => "tsk00001" });
    const { taskId: id } = await runner.openTask({ persona: "p1", title: "Fix CI", brief: "b", harness: "claude-code" });
    await waitFor(() => events(id).some((b) => (b.raw as { stall?: boolean } | undefined)?.stall), "at rest", 10_000);
    await runner.send(id, said);
    await waitFor(() => raws(id, "context").some((r) => r.after), "the size after", 10_000);
    const got = { before: raws(id, "compaction_ended").map((r) => [r.trigger, r.before, r.after]), after: raws(id, "context").filter((r) => r.after).map((r) => r.contextTokens) };
    await runner.dispose();
    return got;
  }

  test("an automatic one inside a long turn: the main agent's first call after it, not the turn's end, a subagent's or an empty one", async () => {
    expect(await sizes("COMPACT MIDWAY")).toEqual({ before: [["auto", 158_204, undefined]], after: [75_000] });
  }, 30_000);

  test("one asked for: the first call of the turn that follows; never post_tokens", async () => {
    expect(await sizes("/compact")).toEqual({ before: [["manual", 158_204, undefined]], after: [20_000] });
  }, 30_000);
});

describe("the normalizer", () => {
  test("each turn end carries the turn alone (the totals' difference), and the window the harness read against", () => {
    let usage: HarnessEvent["usage"] = { inputTokens: 40_000, outputTokens: 1_200, cacheRead: 30_000, contextTokens: 41_200, contextWindow: 200_000 };
    const n = new Normalizer(() => usage);
    const end = () => n.push({ kind: "turn_ended", outcome: { kind: "completed" } }).find((e) => e.turnEnd)!.usage!;
    expect(end().turn).toEqual({ input: 40_000, output: 1_200, cached: 30_000 });
    usage = { inputTokens: 95_000, outputTokens: 2_000, cacheRead: 80_000, contextTokens: 56_000, contextWindow: 200_000 };
    expect(end().turn).toEqual({ input: 55_000, output: 800, cached: 50_000 });
    // A total that went down is a new session's: its first turn is the total.
    usage = { inputTokens: 5_000, outputTokens: 100, contextTokens: 5_100 };
    expect(end().turn).toEqual({ input: 5_000, output: 100 });
  });

  test("a usage reading goes out with its window as it grows", () => {
    const n = new Normalizer(() => ({ contextTokens: 61_000, contextWindow: 200_000 }));
    expect(n.push({ kind: "usage" })).toEqual([{ role: "system", usage: { contextTokens: 61_000, contextWindow: 200_000 }, raw: { kind: "usage" } }]);
    expect(n.push({ kind: "usage" })).toEqual([]); // unchanged
  });

  test("pi counts its tokens call by call and reads its context at the run's end: the reading from before a compaction is never taken for the one after (D1255)", () => {
    let contextTokens = 230_000;
    const n = new Normalizer(() => ({ contextTokens, contextWindow: 262_144 }));
    const read = (evs: HarnessEvent[]) => evs.map((e) => e.usage?.contextTokens);
    n.push({ kind: "usage", usage: { context: { tokens: contextTokens } } });
    expect(n.native({ context: 231_000 })).toEqual([]); // only a compaction owes one
    n.push({ kind: "compaction_ended", outcome: "failed", trigger: "overflow" });
    expect(n.native({ context: 231_000 })).toEqual([]);
    n.push({ kind: "compaction_ended", outcome: "completed", trigger: "overflow", tokensBefore: 240_000 });
    expect(read(n.native({ context: 35_000 }))).toEqual([35_000]);
    expect(n.push({ kind: "usage", usage: { tokens: { input: 1, output: 1 } } })).toEqual([]);
    expect(n.native({ context: 41_000 })).toEqual([]);
    contextTokens = 90_000;
    expect(read(n.push({ kind: "usage", usage: { context: { tokens: contextTokens } } }))).toEqual([90_000]);
  });

  test("a compaction carries the sizes OAR's event gives (D1255), and none where the agent says none; the limits a session said are an event of their own", () => {
    const n = new Normalizer(() => undefined);
    expect(n.push({ kind: "compaction_ended", outcome: "completed", trigger: "auto", tokensBefore: 158_204, tokensAfter: 31_877 })[0]!.raw).toEqual({ kind: "compaction_ended", outcome: "completed", trigger: "auto", before: 158_204, after: 31_877 });
    // A subagent's is not the task's.
    expect(n.push({ kind: "compaction_ended", outcome: "completed", trigger: "auto", tokensBefore: 90_000, agentPath: ["toolu_1"] }).some((e) => (e.raw as { kind?: string })?.kind === "compaction_ended")).toBe(false);
    expect(n.push({ kind: "compaction_ended", outcome: "completed", trigger: "auto" })[0]!.raw).toEqual({ kind: "compaction_ended", outcome: "completed", trigger: "auto" });
    const limits = { windows: [], limited: true };
    expect(n.native({ limits })).toEqual([{ role: "system", limits, raw: { kind: "limits" } }]);
  });
});

test("OAR's account snapshot as Ducter's (the reset credits left out; reauth said as signed out)", () => {
  const at = "2026-11-16T10:00:00.000Z";
  expect(
    accountUsageOf("codex", { kind: "available", plan: "plus", email: "a@b.c", rateLimited: false, windows: [{ label: "Codex · 1 week", usedRatio: 0.4, resetsAt: "2026-11-20T07:55:00.000Z", id: "codex:secondary", durationMs: 604_800_000 }], limitResets: { available: 1 } }, at),
  ).toEqual({ usage: { harness: "codex", plan: "plus", account: "a@b.c", windows: [{ label: "Codex · 1 week", used: 0.4, id: "codex:secondary", resetsAt: "2026-11-20T07:55:00.000Z", durationMs: 604_800_000 }], at } });
  expect(accountUsageOf("claude-code", { kind: "reauth_required", reason: "not_authenticated" }, at)).toEqual({ why: "signed_out" });
  expect(accountUsageOf("claude-code", { kind: "unsupported", reason: "quota_unavailable" }, at)).toEqual({ why: "unsupported" });
});

test("/compact: Ducter's on every agent but Claude Code, whose own runs as typed", () => {
  expect(slashOf("/compact", "codex")).toEqual({ cmd: "compact" });
  expect(slashOf("/compact", "pi")).toEqual({ cmd: "compact" });
  expect(slashOf("/compact", "claude-code")).toBeUndefined();
  expect(slashOf("/compact keep the API notes", "codex")).toBeUndefined();
});

// ---------- the runner ----------

class FakeSession implements HarnessSession {
  sent: string[] = [];
  busyFlag = false;
  canSteer = true;
  compacted = 0;
  private buf: HarnessEvent[] = [];
  private wake?: () => void;
  private done = false;
  compact?: () => Promise<void>;
  constructor(
    readonly id: string,
    canCompact: boolean,
  ) {
    if (canCompact) this.compact = async () => void this.compacted++;
  }
  busy() {
    return this.busyFlag;
  }
  async send(text: string) {
    this.sent.push(text);
  }
  async interrupt() {}
  async close() {
    this.done = true;
    this.wake?.();
  }
  emit(e: HarnessEvent) {
    this.buf.push(e);
    this.wake?.();
  }
  events(): AsyncIterable<HarnessEvent> {
    const self = this;
    return {
      async *[Symbol.asyncIterator]() {
        for (;;) {
          while (self.buf.length === 0 && !self.done) await new Promise<void>((r) => (self.wake = r));
          const v = self.buf.shift();
          if (!v) return;
          yield v;
        }
      },
    };
  }
}

class FakePort implements HarnessPort {
  sessions: FakeSession[] = [];
  specs: SessionSpec[] = [];
  async start(spec: SessionSpec) {
    const s = new FakeSession(`${spec.harness}-${this.sessions.length + 1}`, spec.harness !== "claude-code");
    this.sessions.push(s);
    this.specs.push(spec);
    return s;
  }
  async available() {
    return [];
  }
}

let dir: string;
let core: FakeCore;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ducter-context-test-"));
  core = createFakeCore(join(dir, "data"));
  registerTaskTools(core);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const events = (id: string) =>
  core.log
    .read({ stream: `task:${id}`, kinds: ["task_event"] })
    .map((e) => e.body as Bodies["task_event"]);
const raws = (id: string, kind: string) => events(id).map((b) => b.raw as Record<string, unknown> | undefined).filter((r) => r?.kind === kind);

async function open(harness = "codex") {
  const fake = new FakePort();
  const ids = ["tsk00001"];
  const runner = createRunner(core, { harness: fake, newId: () => ids.shift()! });
  const card = await runner.openTask({ persona: "p1", title: "Fix CI", brief: "b", harness });
  await runner.whenStarted(card.taskId);
  return { runner, fake, id: card.taskId, s: fake.sessions[0]! };
}

describe("the runner", () => {
  test("logs the meter's readings as the context moves, a compaction's size before and the first reading after", async () => {
    const { runner, id, s } = await open("codex");
    const usage = (n: number) => s.emit({ role: "system", usage: { contextTokens: n, contextWindow: 200_000 }, raw: { kind: "usage" } });
    usage(20_000);
    usage(24_000); // under 5% of the window: not logged
    usage(40_000);
    await waitFor(() => raws(id, "context").length === 2, "two readings");
    expect(raws(id, "context").map((r) => r.contextTokens)).toEqual([20_000, 40_000]);
    expect(raws(id, "context")[0]).toEqual({ kind: "context", contextTokens: 20_000, contextWindow: 200_000, compactAt: 160_000 });
    usage(150_000);
    s.emit({ role: "system", text: "compaction completed", raw: { kind: "compaction_ended", outcome: "completed", trigger: "auto" } });
    usage(30_500);
    await waitFor(() => raws(id, "context").some((r) => r.after), "the reading after");
    const c = raws(id, "compaction_ended")[0]!;
    expect(c).toMatchObject({ before: 150_000, contextWindow: 200_000, compactAt: 160_000, compactions: 1 });
    expect(raws(id, "context").at(-1)).toEqual({ kind: "context", contextTokens: 30_500, contextWindow: 200_000, compactAt: 160_000, after: true });
    // The turn end carries the window and the compaction point with its usage.
    s.emit({ role: "system", text: "turn completed", turnEnd: true, usage: { inputTokens: 900, outputTokens: 40, contextTokens: 31_000, turn: { input: 900, output: 40 } }, raw: { kind: "turn_ended", outcome: "completed" } });
    await waitFor(() => events(id).some((b) => b.usage?.turn), "turn end");
    expect(events(id).find((b) => b.usage?.turn)!.usage).toMatchObject({ contextWindow: 200_000, compactAt: 160_000, turn: { input: 900, output: 40 } });
    await runner.dispose();
  });

  test("Claude Code's own sizes win, and nothing more is owed after", async () => {
    const { runner, id, s } = await open("claude-code");
    s.emit({ role: "system", usage: { contextTokens: 120_000 }, raw: { kind: "usage" } });
    s.emit({ role: "system", text: "compaction completed", raw: { kind: "compaction_ended", outcome: "completed", trigger: "manual", before: 158_204, after: 31_877 } });
    s.emit({ role: "system", usage: { contextTokens: 33_000 }, raw: { kind: "usage" } });
    await waitFor(() => raws(id, "compaction_ended").length, "compaction");
    await Bun.sleep(30);
    expect(raws(id, "compaction_ended")[0]).toMatchObject({ before: 158_204, after: 31_877 });
    expect(raws(id, "context").some((r) => r.after)).toBe(false);
    await runner.dispose();
  });

  test("the limits a session says go to the home's account book, never the Log", async () => {
    const seen: [string, unknown][] = [];
    core.limits = { seen: (h, l) => void seen.push([h, l]) };
    const { runner, id, s } = await open("codex");
    const limits = { windows: [{ id: "codex:primary", label: "Codex", used: 0.5 }], limited: false };
    s.emit({ role: "system", limits, raw: { kind: "limits" } });
    await waitFor(() => seen.length, "limits");
    expect(seen).toEqual([["codex", limits]]);
    expect(raws(id, "limits")).toEqual([]);
    await runner.dispose();
  });

  test("现在压缩 / Compact now: at once when idle, after the turn mid-turn; Claude Code gets /compact as typed", async () => {
    const pi = await open("pi");
    await pi.runner.send(pi.id, "/compact", undefined, "user");
    expect(pi.s.compacted).toBe(1);
    pi.s.busyFlag = true;
    await pi.runner.send(pi.id, "/compact", undefined, "user");
    expect(pi.s.compacted).toBe(1);
    pi.s.busyFlag = false;
    pi.s.emit({ role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } });
    await waitFor(() => pi.s.compacted === 2, "compacted after the turn");
    await pi.runner.dispose();
    const cc = await open("claude-code");
    await cc.runner.send(cc.id, "/compact", undefined, "user");
    expect(cc.s.sent.at(-1)).toBe("/compact");
    await cc.runner.dispose();
  });

  test("Compact now in a session an older Ducter opened: refused before it is taken, or opened again and compacted (D1165)", async () => {
    const { runner, fake, id, s } = await open("pi");
    const no = refuse("device_old", { device: "vps-2" }, [{ do: "update", device: "w1" }]).refusal;
    const older = (x: Awaited<ReturnType<NonNullable<HarnessSession["older"]>>>) => Object.assign(s, { compact: undefined, older: async () => x });
    older(no);
    const was = events(id).length;
    const err = await runner.send(id, "/compact", undefined, "user", "c1").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RefusedError);
    expect((err as RefusedError).refusal).toEqual(no);
    expect((err as RefusedError).message).toBe("vps-2 runs an older Ducter. Update it there first.");
    expect(events(id).length).toBe(was);
    // Only the process it is in is older. Mid-turn it waits, and then is opened again by its id.
    older("reopen");
    s.busyFlag = true;
    await runner.send(id, "/compact", undefined, "user", "c2");
    expect(fake.sessions.length).toBe(1);
    s.busyFlag = false;
    s.emit({ role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } });
    const again = await waitFor(() => fake.sessions[1], "opened again");
    await waitFor(() => again.compacted === 1, "compacted there");
    expect(fake.specs[1]!.resumeSessionId).toBe("pi-1");
    expect(again.sent).toEqual([]);
    await runner.send(id, "go on", undefined, "user", "c3");
    expect(again.sent.map((x) => x.split("\n")[0])).toEqual(["go on"]);
    expect(events(id).filter((b) => (b.raw as { slash?: string } | undefined)?.slash === "compact")).toEqual([]);
    await runner.dispose();
  });

  test("Compact now never ends a background job with the process it runs in (D1165)", async () => {
    const { runner, fake, id, s } = await open("codex");
    const job = (act: "started" | "ended") => s.emit({ role: "system", text: `a background job ${act}`, raw: { kind: "background", background: { id: "b1", act, type: "shell", what: "Run the WAL bench" } } });
    let asked = async (): Promise<"reopen"> => "reopen";
    Object.assign(s, { compact: undefined, older: () => asked() });
    s.busyFlag = false;
    s.emit({ role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } });
    await Bun.sleep(30);
    s.busyFlag = false;
    s.emit({ role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } });
    await Bun.sleep(30);
    // It began while the process was being asked about: looked at last.
    asked = async () => (job("started"), await Bun.sleep(10), "reopen");
    const err = await runner.send(id, "/compact", undefined, "user", "c1").catch((e: unknown) => e);
    expect((err as RefusedError).refusal).toEqual({ code: "job_running" });
    asked = async () => "reopen";
    expect(await runner.send(id, "/compact", undefined, "user", "c2").catch((e: unknown) => (e as RefusedError).refusal?.code)).toBe("job_running");
    expect(events(id).some((b) => b.text === "/compact")).toBe(false);
    // Asked in a turn, it is looked at when that ends: said in the task, with its reason.
    s.busyFlag = true;
    await runner.send(id, "/compact", undefined, "user", "c3");
    s.busyFlag = false;
    s.emit({ role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } });
    const no = await waitFor(() => events(id).find((b) => (b.raw as { slash?: string } | undefined)?.slash === "compact"), "said");
    expect((no.raw as { refusal?: unknown }).refusal).toEqual({ code: "job_running" });
    // Ended, and the agent hasn't heard of it yet.
    job("ended");
    await Bun.sleep(10);
    expect(await runner.send(id, "/compact", undefined, "user", "c4").catch((e: unknown) => (e as RefusedError).refusal?.code)).toBe("job_running");
    expect(fake.sessions.length).toBe(1);
    await runner.dispose();
  });

  test("Compact now on a finished Claude Code task: no nudge, it stays done, the brief again waits for the next words (research/108)", async () => {
    const { runner, id, s } = await open("claude-code");
    await core.call("report_to_main", { state: "done", summary: "fixed", evidence: [{ kind: "test", label: "t", ref: "1 pass" }] }, id);
    s.emit({ role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } });
    const was = await waitFor(() => { const a = core.tasks.get(id)?.attention; return a === "done" || a === "done_claimed" ? a : undefined; }, "done");
    await runner.send(id, "/compact", undefined, "user", "c1");
    expect(s.sent.at(-1)).toBe("/compact");
    expect(core.tasks.get(id)?.attention).toBe(was);
    s.busyFlag = true;
    s.emit({ role: "system", text: "compaction completed", raw: { kind: "compaction_ended", outcome: "completed", trigger: "manual", before: 39_332, after: 11_144 } });
    await waitFor(() => raws(id, "compaction_ended").length, "compaction");
    await Bun.sleep(20);
    s.busyFlag = false;
    s.emit({ role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } });
    await Bun.sleep(50);
    // Nothing steered into the compacting turn, no "Report status" after it, and still done.
    expect(s.sent).toEqual([s.sent[0]!, "/compact"]);
    expect(core.tasks.get(id)?.attention).toBe(was);
    // The person's next words carry the brief again.
    await runner.send(id, "one more thing", undefined, "user", "c2");
    await waitFor(() => s.sent.length === 3, "next turn");
    expect(s.sent[2]).toContain("Your context was just compacted");
    expect(s.sent[2]).toContain("one more thing");
    await runner.dispose();
  });

  test("Compact now on a parked Claude Code task resumes it for the /compact alone; what waits stays for the next words", async () => {
    const fake = new FakePort();
    const runner = createRunner(core, { harness: fake, newId: () => "tsk00002", parkIdleMs: 20 });
    const card = await runner.openTask({ persona: "p1", title: "Fix CI", brief: "b", harness: "claude-code" });
    await runner.whenStarted(card.taskId);
    const id = card.taskId;
    const s = fake.sessions[0]!;
    await core.call("report_to_main", { state: "done", summary: "fixed", evidence: [{ kind: "test", label: "t", ref: "1 pass" }] }, id);
    s.emit({ role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } });
    const was = await waitFor(() => { const a = core.tasks.get(id)?.attention; return a === "done" || a === "done_claimed" ? a : undefined; }, "done");
    await waitFor(() => core.tasks.get(id)?.residency === "parked", "parked");
    await runner.send(id, "/compact", undefined, "user", "c1");
    const again = await waitFor(() => fake.sessions[1], "resumed");
    expect(again.sent).toEqual(["/compact"]);
    expect(core.tasks.get(id)?.attention).toBe(was);
    again.emit({ role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } });
    await Bun.sleep(50);
    expect(again.sent).toEqual(["/compact"]); // no "Report status" after it
    expect(core.tasks.get(id)?.attention).toBe(was);
    await runner.dispose();
  });
});
