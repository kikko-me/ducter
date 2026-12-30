// Task placement on a worker, in process: the main's runner talks to a worker host through a
// fake WorkerLink (the socket in production is core/src/workers.ts ↔ cli/src/worker.ts).
// OAR's scripted runtime stands in for the model. No network, no real harness.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createMediaStore } from "../../core/src/media.ts";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scriptedRuntime, type ScriptedTurn } from "@botiverse/oar/testing";
import type { Bodies } from "@ducter/protocol";
import type { WorkerLink, WorkerSessionFrame } from "@ducter/protocol/src/internal.ts";
import { DEVICE_BACK, createOarHarnessPort, createRunner, createWorkerHost, registerTaskTools, rewriteMcp, unreachableReason } from "../src/index.ts";
import { remoteHarness } from "../src/remote.ts";
import { asleepReason } from "../src/runner.ts";
import { remoteStartMs, startDeadlineMs, startUnanswered } from "../src/open-wait.ts";
import { slowStartWords } from "@ducter/protocol/src/start-again.ts";
import { createFakeCore, waitFor, type FakeCore } from "./fake-core.ts";

let dir: string;
let core: FakeCore;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ducter-worker-test-"));
  core = createFakeCore(join(dir, "main"));
  registerTaskTools(core);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** A worker host behind a fake link that can drop and come back like a socket. */
function fakeWorker(turn: (t: ScriptedTurn) => void | Promise<void>, seen: { options: any[] }, hostOpts: Partial<Parameters<typeof createWorkerHost>[0]> = {}) {
  let online = true;
  let nextId = 0;
  const pending = new Map<number, { resolve(v: unknown): void; reject(e: Error): void }>();
  const sessions = new Map<string, (f: WorkerSessionFrame) => void>();
  const onOnline = new Set<() => void>();
  const rt = scriptedRuntime({ id: "claude", turn });
  const harness = createOarHarnessPort({
    loadRuntime: async () =>
      new Proxy(rt, {
        get(target, prop, recv) {
          if (prop === "session") return (inst: any, options: any, ctx: any) => (seen.options.push(options), target.session(inst, options, ctx));
          return Reflect.get(target, prop, recv);
        },
      }),
  });
  let host = makeHost();
  function makeHost() {
    return createWorkerHost({
      dataDir: join(dir, "worker"),
      harness,
      mainBase: "https://ducter.example.com",
      deviceToken: "dvc.worker.token",
      ...hostOpts,
      send(f: any) {
        if (!online) return;
        if (f.t === "res") {
          const p = pending.get(f.id);
          pending.delete(f.id);
          f.ok ? p?.resolve(f.result) : p?.reject(new Error(f.error));
        } else {
          sessions.get(f.key)?.(f);
          if (f.t === "end") sessions.delete(f.key);
        }
      },
    });
  }
  const link: WorkerLink = {
    id: "w1",
    name: "vps-2",
    online: () => online,
    call(op, args) {
      if (!online) return Promise.reject(Object.assign(new Error("vps-2 is not connected"), { offline: true }));
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve: resolve as any, reject });
        void host.handle({ t: "req", id, op, args });
      });
    },
    onSession(key, fn) {
      sessions.set(key, fn);
      return () => sessions.delete(key);
    },
    onOnline(fn) {
      onOnline.add(fn);
      return () => onOnline.delete(fn);
    },
  };
  return {
    link,
    host: () => host,
    async drop() {
      online = false;
      for (const [id, p] of pending) p.reject(Object.assign(new Error("gone"), { offline: true })), pending.delete(id);
      for (const [key, fn] of [...sessions]) sessions.delete(key), fn({ t: "end", key, offline: true });
      await host.closeAll();
    },
    back() {
      online = true;
      host = makeHost(); // a restarted worker process: no sessions in memory
      for (const fn of onOnline) fn();
    },
    /** D293: the socket drops but the worker keeps its sessions (its grace): the home says away. */
    blip() {
      online = false;
      for (const [id, p] of pending) p.reject(Object.assign(new Error("gone"), { offline: true })), pending.delete(id);
      for (const [key, fn] of sessions) fn({ t: "away", key });
    },
    /** D293: back within the grace, the same host and its sessions. */
    reattach() {
      online = true;
      for (const [key, fn] of sessions) fn({ t: "back", key });
      for (const fn of onOnline) fn();
    },
    /**
     * D293 reconnect within grace where the worker lost its in-memory session (e.g. restarted):
     * workers.ts sets online=true, emits offline end on the session, and schedules onOnline before
     * pump() catches DeviceOfflineError and enters deviceLost().
     */
    blipReconnectLost() {
      online = true;
      host = makeHost();
      for (const [key, fn] of [...sessions]) sessions.delete(key), fn({ t: "end", key, offline: true });
      for (const fn of onOnline) queueMicrotask(fn);
    },
  };
}

test("D293: a blip within the worker's grace says reconnecting, keeps the same session, and says it's back", async () => {
  const seen = { options: [] as any[] };
  let release!: () => void;
  const hold = new Promise<void>((r) => (release = r));
  const w = fakeWorker(async (t) => {
    await t.tool("Bash", JSON.stringify({ command: "make" }), () => "building");
    await hold;
    await t.tool("mcp__ducter__report_to_main", "{}", () => core.call("report_to_main", { state: "done", summary: "Built" }, "tsk00003"));
  }, seen);
  core.workers = { link: (d) => (d === "vps-2" ? w.link : undefined), list: () => [] };
  const runner = createRunner(core, { newId: () => "tsk00003", offlineGraceMs: 10_000 });
  const card = await runner.openTask({ persona: "p1", title: "Long build", brief: "make", place: { kind: "none", device: "vps-2" } });
  await runner.whenStarted(card.taskId);
  await waitFor(() => core.events.some((e) => e.kind === "task_event" && (e.body as any).tool?.name === "Bash"), "working");
  const notes = () => core.events.filter((e) => e.kind === "task_event" && (e.body as any).raw?.name !== undefined).map((e) => (e.body as any).raw);

  w.blip();
  await waitFor(() => core.tasks.get(card.taskId)?.residency === "offline", "offline");
  expect(core.tasks.get(card.taskId)?.attention).toBe("working"); // never failed, never blocked: it is still working there
  expect(notes()).toEqual([{ device: "w1", name: "vps-2", reconnecting: true }]);

  w.reattach();
  await waitFor(() => core.tasks.get(card.taskId)?.residency !== "offline", "back");
  expect(notes()).toEqual([{ device: "w1", name: "vps-2", reconnecting: true }, { device: "w1", name: "vps-2", offline: false }]);
  release();
  await waitFor(() => core.tasks.get(card.taskId)?.attention === "done_claimed", "done in the same session");
  expect(seen.options.length).toBe(1); // one session: nothing was resumed or started again
  await runner.dispose();
});

const states = (id: string) => core.states(id);

test("a task placed on a worker runs there: worker cwd, MCP pointed at the main with the device token, report lands on the main", async () => {
  const seen = { options: [] as any[] };
  const w = fakeWorker(async (t) => {
    t.say("On the worker.");
    await t.tool("mcp__ducter__report_to_main", "{}", () => core.call("report_to_main", { state: "done", summary: "Ran on vps-2" }, "tsk00001"));
  }, seen);
  core.workers = { link: (d) => (d === "vps-2" || d === "w1" ? w.link : undefined), list: () => [] };
  const ids = ["tsk00001"];
  const runner = createRunner(core, { newId: () => ids.shift()! });
  const card = await runner.openTask({ persona: "p1", title: "Check disk", brief: "df -h", place: { kind: "none", device: "vps-2" } });
  await runner.whenStarted(card.taskId);
  await waitFor(() => core.tasks.get(card.taskId)?.attention === "done_claimed", "done");

  const opts = seen.options[0];
  expect(opts.cwd).toBe(join(dir, "worker", "scratch", card.taskId)); // planned on the worker's disk
  const mcp = opts.mcpServers.find((m: any) => m.name === "ducter");
  expect(mcp.url).toBe("https://ducter.example.com/mcp");
  expect(mcp.headers["X-Ducter-Device"]).toBe("dvc.worker.token");
  expect(mcp.headers.authorization ?? mcp.headers.Authorization).toBeDefined(); // the task's role token stays
  const evs = core.events.filter((e) => e.kind === "task_event").map((e) => e.body as Bodies["task_event"]);
  expect(evs.some((e) => e.role === "assistant" && e.text === "On the worker.")).toBe(true);
  const started = evs.find((e) => e.text === "session started")!;
  expect(started.raw).toMatchObject({ cwd: opts.cwd, device: "w1" });
  await runner.dispose();
});

// D259: a file the user sent reaches a task on a worker: its bytes go down with the words, the
// worker keeps it under its own name, and the line names the worker's path, never the home's.
test("a file the user sent reaches a task on a worker under its own name, at the worker's path", async () => {
  const seen = { options: [] as any[] };
  let input = "";
  const w = fakeWorker(async (t) => {
    input = t.input;
    await t.tool("mcp__ducter__report_to_main", "{}", () => core.call("report_to_main", { state: "done", summary: "read it" }, "tsk00009"));
  }, seen);
  core.workers = { link: (d) => (d === "vps-2" || d === "w1" ? w.link : undefined), list: () => [] };
  core.media = createMediaStore(join(dir, "main"));
  const csv = core.media.put(new TextEncoder().encode("part,qty\nbolt,4\n"), { sent: true, name: "parts.csv" });
  const ids = ["tsk00009"];
  const runner = createRunner(core, { newId: () => ids.shift()! });
  const card = await runner.openTask({ persona: "p1", title: "Count parts", brief: "count them", place: { kind: "none", device: "vps-2" }, media: [csv] });
  await runner.whenStarted(card.taskId);
  await waitFor(() => input !== "", "turn");
  const there = join(dir, "worker", "media-in", "files", csv.id.slice(0, 12), "parts.csv");
  expect(input).toContain(`"parts.csv" (table (CSV), 16 B) at ${there}`);
  expect(input).not.toContain(join(dir, "main"));
  expect(readFileSync(there, "utf8")).toBe("part,qty\nbolt,4\n");
  await runner.dispose();
});

test("the worker drops mid-task: offline at once, waiting with a reason after the grace, resumed by session id when it's back", async () => {
  const seen = { options: [] as any[] };
  let release!: () => void;
  const hold = new Promise<void>((r) => (release = r));
  const w = fakeWorker(async (t) => {
    if (t.input.includes(DEVICE_BACK)) {
      await t.tool("mcp__ducter__report_to_main", "{}", () => core.call("report_to_main", { state: "done", summary: "Finished after the reconnect" }, "tsk00002"));
      return;
    }
    await t.tool("Bash", JSON.stringify({ command: "make" }), () => "building");
    await Promise.race([hold, new Promise((r) => t.signal.addEventListener("abort", r))]);
  }, seen);
  core.workers = { link: (d) => (d === "vps-2" ? w.link : undefined), list: () => [] };
  const ids = ["tsk00002"];
  const runner = createRunner(core, { newId: () => ids.shift()!, offlineGraceMs: 30 });
  const card = await runner.openTask({ persona: "p1", title: "Long build", brief: "make", place: { kind: "none", device: "vps-2" } });
  await runner.whenStarted(card.taskId);
  await waitFor(() => core.events.some((e) => e.kind === "task_event" && (e.body as any).tool?.name === "Bash"), "working");
  const sid = runner.sessionId(card.taskId)!;
  expect(sid).toBeTruthy();

  await w.drop();
  await waitFor(() => core.tasks.get(card.taskId)?.residency === "offline", "offline");
  await waitFor(() => core.tasks.get(card.taskId)?.attention === "blocked", "blocked after grace");
  expect(core.tasks.get(card.taskId)?.reason).toBe(unreachableReason("vps-2"));
  await expect(runner.send(card.taskId, "also check logs")).rejects.toThrow("vps-2 is not connected");
  // D157: a new task for it isn't refused: it waits there, and starts when it's back.
  ids.push("tsk00009");
  const waiting = await runner.openTask({ persona: "p1", title: "x", brief: "y", place: { kind: "none", device: "vps-2" } });
  expect(core.tasks.get(waiting.taskId)).toMatchObject({ attention: "blocked", residency: "offline", reason: unreachableReason("vps-2") });

  w.back();
  await waitFor(() => core.tasks.get(card.taskId)?.attention === "done_claimed", "done after resume");
  await waitFor(() => core.tasks.get(waiting.taskId)?.attention === "working", "the waiting task started when vps-2 came back");
  expect(seen.options.some((o) => o.resume === sid)).toBe(true); // the same native session, resumed on the worker
  expect(states(card.taskId)).toContain("blocked/offline");
  release();
  await runner.dispose();
});

for (const opens of [true, false])
  test(`D1247: its computer is back after the grace, slow to start its agent; another agent chosen then: the work goes on with that one; the start under way ${opens ? "opens" : "is too slow too"}`, async () => {
    const w = fakeWorker(async (t) => void (await new Promise((r) => t.signal.addEventListener("abort", r))), { options: [] });
    const slow = () => Object.assign(new Error("DSH did not load the OAR bridge within 60000 ms: x"), { code: "slow_start" });
    const plan: ("slow" | "hang")[] = [];
    const agents: string[] = [];
    let go: (() => void) | undefined;
    const call = w.link.call.bind(w.link);
    w.link.call = (async (op: string, args: any) => {
      if (op !== "start") return call(op as never, args);
      agents.push(args.spec.harness);
      const now = plan.shift();
      if (now === "hang") await new Promise<void>((r) => (go = r));
      if (now === "slow" || (now && !opens)) throw slow();
      return call(op as never, args);
    }) as never;
    core.workers = { link: (d) => (d === "vps-2" ? w.link : undefined), list: () => [] };
    const taskId = "tsk00012";
    const runner = createRunner(core, { newId: () => taskId, offlineGraceMs: 30 });
    await runner.openTask({ persona: "p1", title: "Long build", brief: "make", place: { kind: "none", device: "vps-2" } });
    await runner.whenStarted(taskId);
    await w.drop();
    await waitFor(() => core.tasks.get(taskId)?.attention === "blocked", "blocked after grace");
    plan.push("slow", "hang");
    w.back();
    await waitFor(() => go, "the second start");
    const moved = runner.switchBody!(taskId, "codex");
    await Bun.sleep(5);
    go!();
    expect(await moved).toEqual({ ok: true });
    expect([core.tasks.get(taskId)?.attention, agents]).toEqual(["working", ["claude-code", "claude-code", "claude-code", "codex"]]);
    await runner.dispose();
  });

test("a worker can't answer plan with a browser place (that would start cua-driver on the main)", async () => {
  const w = fakeWorker(() => {}, { options: [] });
  const call = w.link.call.bind(w.link);
  const lying = { ...w.link, call: (op: string, args: any) => (op === "plan" ? Promise.resolve({ place: { kind: "browser", profile: "x" }, cwd: "/tmp" }) : call(op, args)) } as WorkerLink;
  core.workers = { link: (d) => (d === "vps-2" ? lying : undefined), list: () => [] };
  let sidecar = false;
  const runner = createRunner(core, { browser: { env: { DUCTER_BROWSER: "1" }, which: () => ((sidecar = true), null) } });
  await expect(runner.openTask({ persona: "p1", title: "x", brief: "y", place: { kind: "none", device: "vps-2" } })).rejects.toThrow("different kind of place");
  expect(sidecar).toBe(false);
  await runner.dispose();
});

test("D157: a browser place on a worker Mac runs there, in the user's Chrome through the agent's own tools; the main reads its tool events", async () => {
  const seen = { options: [] as any[] };
  const w = fakeWorker(
    async (t) => {
      await t.tool("mcp__claude-in-chrome__navigate", JSON.stringify({ url: "https://www.taobao.com/orders" }), () => "ok");
      await t.tool("mcp__ducter__report_to_main", "{}", () => core.call("report_to_main", { state: "done", summary: "Order is on its way" }, "tskbrw01"));
    },
    seen,
    // The worker's own probes: Claude in Chrome connected there (never the main's).
    { browser: { env: {}, nativeProbe: async (h: string) => (h === "claude-code" ? "claude-in-chrome" : undefined) } },
  );
  core.workers = { link: (d) => (d === "vps-2" ? w.link : undefined), list: () => [] };
  let mainProbed = false;
  const runner = createRunner(core, { newId: () => "tskbrw01", browser: { env: {}, nativeProbe: async () => ((mainProbed = true), undefined) } });
  const card = await runner.openTask({ persona: "p1", title: "Where is my order", brief: "check taobao", place: { kind: "browser", device: "vps-2", profile: "default" }, harness: "claude-code" });
  await runner.whenStarted(card.taskId);
  await waitFor(() => core.tasks.get(card.taskId)?.attention === "done_claimed", "done");
  expect(mainProbed).toBe(false); // the browser is the worker's
  const opts = seen.options[0];
  expect(String(opts.appendSystemPrompt ?? opts.systemPromptAppend ?? JSON.stringify(opts))).toContain("This is the user's own browser");
  const evs = core.events.filter((e) => e.kind === "task_event").map((e) => e.body as Bodies["task_event"]);
  expect(evs.some((e) => /Looking at taobao\.com/.test(e.text ?? ""))).toBe(true);
  await runner.dispose();
});

test("D157: the pick's computer becomes the place's: needs browse on the MacBook makes a browser place there, logged with why", async () => {
  const seen = { options: [] as any[] };
  const w = fakeWorker(
    async (t) => {
      await t.tool("mcp__ducter__report_to_main", "{}", () => core.call("report_to_main", { state: "done", summary: "ok" }, "tskwhere1"));
    },
    seen,
    { browser: { env: {}, nativeProbe: async () => "claude-in-chrome" } },
  );
  core.workers = { link: (d) => (d === "MacBook" ? w.link : undefined), list: () => [] };
  const asked: any[] = [];
  core.bodies = {
    choose: async (work) => (asked.push(work), { harness: "claude-code", why: { kind: "default", where: { device: "MacBook", kind: "signed_in", site: "taobao.com", uses: "chrome" } }, device: "MacBook", deviceId: "w1", uses: "chrome" }),
  };
  const runner = createRunner(core, { newId: () => "tskwhere1" });
  const card = await runner.openTask({ persona: "p1", title: "淘宝订单", brief: "看看到哪了", needs: { signedIn: true, site: "taobao.com" } });
  expect(asked[0].needs).toEqual({ signedIn: true, site: "taobao.com" });
  expect(card.place).toEqual({ kind: "browser", device: "MacBook", profile: "default" });
  await runner.whenStarted(card.taskId);
  await waitFor(() => core.tasks.get(card.taskId)?.attention === "done_claimed", "done");
  const open = core.events.find((e) => e.kind === "task_open")!.body as Bodies["task_open"];
  expect(open.needs).toEqual({ signedIn: true, site: "taobao.com" });
  const sel = core.events.find((e) => e.kind === "body_selected")!.body as Bodies["body_selected"];
  expect(sel.why.where).toMatchObject({ device: "MacBook", kind: "signed_in" });
  await runner.dispose();
});

test("D157: the best computer is asleep: the task waits for it, one ask offers now elsewhere; Go moves it there and starts", async () => {
  const w = fakeWorker(() => {}, { options: [] });
  await w.drop(); // the MacBook's lid is closed
  core.workers = { link: (d) => (d === "MacBook" || d === "w1" ? w.link : undefined), list: () => [{ id: "w1", name: "MacBook", online: false, asleep: true }] };
  const now = { device: "local", deviceId: "local", name: "hel", harness: "claude-code" };
  core.bodies = {
    choose: async () => ({ harness: "claude-code", why: { kind: "default", where: { device: "MacBook", kind: "awake" as const } }, device: "MacBook", deviceId: "w1", waits: "asleep" as const, now }),
  };
  const port = createOarHarnessPort({
    loadRuntime: async () => scriptedRuntime({ id: "claude", turn: async (t) => void (await t.tool("mcp__ducter__report_to_main", "{}", () => core.call("report_to_main", { state: "done", summary: "done on hel" }, "tskwait01"))) }),
  });
  const runner = createRunner(core, { harness: port, newId: () => "tskwait01" });
  const card = await runner.openTask({ persona: "p1", title: "英译周报", brief: "translate", language: "zh" });
  expect(core.tasks.get(card.taskId)).toMatchObject({ attention: "blocked", residency: "offline", reason: asleepReason(w.link.name) });
  const ask = core.events.find((e) => e.kind === "report")!.body as Bodies["report"];
  expect(ask.questions[0]).toMatchObject({ id: "where", blocking: true, reversible: false, where: { kind: "asleep", device: "MacBook", other: "hel", state: "asleep" } });
  expect(ask.questions[0]!.text).toBe("MacBook 睡着了。等它醒了做，还是现在在 hel 上做？");
  // Core turns the report into a card; the user says Go (现在在 hel 上做).
  core.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: "d_where", taskId: card.taskId, question: ask.questions[0]!.text, goLabel: "now", defaultOption: "hold", reversible: false, where: ask.questions[0]!.where } });
  core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d_where", option: "go", by: "user" } });
  await waitFor(() => core.tasks.get(card.taskId)?.attention === "done_claimed", "done on hel");
  const sel = core.events.filter((e) => e.kind === "body_selected").at(-1)!.body as Bodies["body_selected"];
  expect(sel.why).toMatchObject({ kind: "you", where: { device: "hel", kind: "you" } });
  const opens = core.events.filter((e) => e.kind === "task_open").map((e) => (e.body as Bodies["task_open"]).place);
  expect(opens.at(-1)).toMatchObject({ kind: "none" });
  expect((opens.at(-1) as { device?: string }).device).toBe("local");
  await runner.dispose();
});

test("D157: wait for it (the default): the task keeps waiting and starts there when the computer wakes", async () => {
  const w = fakeWorker(async (t) => void (await t.tool("mcp__ducter__report_to_main", "{}", () => core.call("report_to_main", { state: "done", summary: "made the deck" }, "tskwait02"))), { options: [] });
  await w.drop();
  core.workers = { link: (d) => (d === "MacBook" ? w.link : undefined), list: () => [] };
  core.bodies = { choose: async () => ({ harness: "claude-code", why: { kind: "default" }, device: "MacBook", deviceId: "w1", waits: "asleep" as const }) };
  const runner = createRunner(core, { newId: () => "tskwait02" });
  const card = await runner.openTask({ persona: "p1", title: "Keynote", brief: "make the deck", needs: { app: "Keynote" } });
  expect(core.tasks.get(card.taskId)?.reason).toBe(asleepReason(w.link.name));
  expect(core.events.some((e) => e.kind === "report")).toBe(false); // nobody else could: no question, it just waits
  w.back();
  await waitFor(() => core.tasks.get(card.taskId)?.attention === "done_claimed", "started when the MacBook woke");
  await runner.dispose();
});

test("D157 (E3): the user moves a running task to another computer: it carries on there from its saved progress", async () => {
  const inputs: string[] = [];
  const w = fakeWorker(async (t) => {
    inputs.push(t.input);
    await t.tool("mcp__ducter__report_to_main", "{}", () => core.call("report_to_main", { state: "done", summary: "finished on vps-2" }, "tskmove01"));
  }, { options: [] });
  core.workers = { link: (d) => (d === "vps-2" || d === "w1" ? w.link : undefined), list: () => [] };
  let release!: () => void;
  const hold = new Promise<void>((r) => (release = r));
  const port = createOarHarnessPort({
    loadRuntime: async () =>
      scriptedRuntime({
        id: "claude",
        turn: async (t) => {
          await t.tool("mcp__ducter__checkpoint", "{}", () => core.call("checkpoint", { text: "outlined the translation" }, "tskmove01"));
          await Promise.race([hold, new Promise((r) => t.signal.addEventListener("abort", r))]);
        },
      }),
  });
  const runner = createRunner(core, { harness: port, newId: () => "tskmove01" });
  const card = await runner.openTask({ persona: "p1", title: "英译", brief: "translate the doc" });
  await runner.whenStarted(card.taskId);
  await waitFor(() => core.tasks.get(card.taskId)?.attention === "working", "working here");
  const r = await runner.moveTask!(card.taskId, { device: "vps-2", name: "vps-2", homeName: "hel" });
  expect(r).toEqual({ ok: true });
  await waitFor(() => core.tasks.get(card.taskId)?.attention === "done_claimed", "done on vps-2");
  expect(inputs[0]).toContain("The user moved this task from hel to vps-2");
  const open = core.events.filter((e) => e.kind === "task_open").at(-1)!.body as Bodies["task_open"];
  // D807: the place names the computer by its id (w1), even when the move named it (vps-2).
  expect(open.place).toMatchObject({ kind: "none", device: "w1" });
  const sel = core.events.filter((e) => e.kind === "body_selected").at(-1)!.body as Bodies["body_selected"];
  expect(sel.why).toMatchObject({ kind: "you", where: { device: "vps-2", kind: "you" } });
  release();
  await runner.dispose();
});

test("D1161: moved off a computer whose close is never confirmed, it starts on the other one: nothing there is waited for", async () => {
  const inputs: string[] = [];
  const w = fakeWorker(async (t) => {
    inputs.push(t.input);
    await t.tool("mcp__ducter__report_to_main", "{}", () => core.call("report_to_main", { state: "done", summary: "finished on vps-2" }, "tskmove03"));
  }, { options: [] });
  core.workers = { link: (d) => (d === "vps-2" || d === "w1" ? w.link : undefined), list: () => [] };
  let release!: () => void;
  const hold = new Promise<void>((r) => (release = r));
  const port = createOarHarnessPort({
    loadRuntime: async () =>
      scriptedRuntime({
        id: "claude",
        turn: async (t) => {
          await t.tool("mcp__ducter__checkpoint", "{}", () => core.call("checkpoint", { text: "outlined the translation" }, "tskmove03"));
          await Promise.race([hold, new Promise((r) => t.signal.addEventListener("abort", r))]);
        },
      }),
  });
  const begun: { shut?: () => Promise<boolean> }[] = [];
  const start = port.start.bind(port);
  port.start = async (...a) => {
    const s = await start(...a);
    begun.push(s);
    return s;
  };
  const runner = createRunner(core, { harness: port, newId: () => "tskmove03" });
  const card = await runner.openTask({ persona: "p1", title: "英译", brief: "translate the doc" });
  await runner.whenStarted(card.taskId);
  await waitFor(() => core.tasks.get(card.taskId)?.attention === "working", "working here");
  for (const s of begun) s.shut = async () => false; // that computer never answers again
  const r = await runner.moveTask!(card.taskId, { device: "vps-2", name: "vps-2", homeName: "hel" });
  expect(r).toEqual({ ok: true });
  await waitFor(() => core.tasks.get(card.taskId)?.attention === "done_claimed", "done on vps-2");
  expect(inputs[0]).toContain("The user moved this task from hel to vps-2");
  const open = core.events.filter((e) => e.kind === "task_open").at(-1)!.body as Bodies["task_open"];
  // D807: the place names the computer by its id (w1), even when the move named it (vps-2).
  expect(open.place).toMatchObject({ kind: "none", device: "w1" });
  const sel = core.events.filter((e) => e.kind === "body_selected").at(-1)!.body as Bodies["body_selected"];
  expect(sel.why).toMatchObject({ kind: "you", where: { device: "vps-2", kind: "you" } });
  release();
  await runner.dispose();
});

test("D157: a folder never moves; a computer that can't be reached isn't a target", async () => {
  const w = fakeWorker(() => {}, { options: [] });
  await w.drop();
  core.workers = { link: (d) => (d === "vps-2" ? w.link : undefined), list: () => [] };
  const port = createOarHarnessPort({ loadRuntime: async () => scriptedRuntime({ id: "claude", turn: async (t) => t.say("ok") }) });
  const runner = createRunner(core, { harness: port, newId: () => "tskmove02" });
  const folder = join(dir, "notes");
  mkdirSync(folder, { recursive: true });
  const card = await runner.openTask({ persona: "p1", title: "整理笔记", brief: "tidy", place: { kind: "folder", device: "local", path: folder } });
  await runner.whenStarted(card.taskId);
  expect((await runner.moveTask!(card.taskId, { device: "vps-2", name: "vps-2" })).message).toMatch(/can't move/);
  await runner.dispose();
});

test("D157: a worker without a browser says why, in words the partner can pass on", async () => {
  const w = fakeWorker(() => {}, { options: [] }, { browser: { env: { DUCTER_BROWSER: "0" } } });
  core.workers = { link: (d) => (d === "vps-2" ? w.link : undefined), list: () => [] };
  const runner = createRunner(core, { newId: () => "tskbrw02" });
  await expect(runner.openTask({ persona: "p1", title: "x", brief: "y", place: { kind: "browser", device: "vps-2", profile: "default" } })).rejects.toThrow(/browser tasks are turned off on this device/);
  await runner.dispose();
});

test("an unknown device name means this machine (as before workers)", async () => {
  core.workers = { link: () => undefined, list: () => [] };
  const port = createOarHarnessPort({ loadRuntime: async () => scriptedRuntime({ id: "claude", turn: async (t) => t.say("local") }) });
  const runner = createRunner(core, { harness: port, newId: () => "tsk00003" });
  const card = await runner.openTask({ persona: "p1", title: "t", brief: "b", place: { kind: "none", device: "mac" } as any });
  await runner.whenStarted(card.taskId);
  await waitFor(() => core.events.some((e) => e.kind === "task_event" && (e.body as any).text === "local"), "ran locally");
  await runner.dispose();
});

test("rewriteMcp only touches the main's loopback MCP", () => {
  const spec = {
    harness: "claude-code" as const,
    cwd: "/w",
    permissionMode: "bypass" as const,
    mcp: [
      { name: "ducter", url: "http://127.0.0.1:7777/mcp", headers: { Authorization: "Bearer dtk.x.y" } },
      { name: "other", url: "https://mcp.example.com/x", headers: {} },
      { name: "browser", command: "cua-driver", args: ["mcp"] },
    ],
  };
  const out = rewriteMcp(spec, "https://d.example.com/", "dvc.a.b");
  expect(out.mcp[0]).toEqual({ name: "ducter", url: "https://d.example.com/mcp", headers: { Authorization: "Bearer dtk.x.y", "X-Ducter-Device": "dvc.a.b" } });
  expect(out.mcp[1]).toEqual(spec.mcp[1]);
  expect(out.mcp[2]).toEqual(spec.mcp[2]);
});

test("D197: folderInfo reads a folder here for a home elsewhere: a folder inside a repo is the repo, with its branches", async () => {
  const repo = join(dir, "tinycart");
  mkdirSync(join(repo, "src"), { recursive: true });
  const plain = join(dir, "notes");
  mkdirSync(plain);
  // git as this computer would answer: the repo's top for anything under it, its branches.
  const git = async (cwd: string, args: string[]) => {
    const inRepo = cwd === repo || cwd.startsWith(repo + "/");
    if (args[0] === "rev-parse" && args[1] === "--show-toplevel") return inRepo ? { ok: true, out: repo } : { ok: false, out: "" };
    if (args[0] === "for-each-ref") return { ok: true, out: "feature/x\nmain" };
    if (args[0] === "symbolic-ref") return { ok: true, out: "origin/main" };
    if (args[0] === "remote") return { ok: true, out: "git@github.com:Acme/tinycart.git" };
    return { ok: true, out: "feature/x" };
  };
  const sent: any[] = [];
  const host = createWorkerHost({ dataDir: join(dir, "w"), harness: {} as never, mainBase: "http://main", deviceToken: "dvc", send: (f) => sent.push(f), git });
  const ask = async (id: number, path: string) => {
    await host.handle({ t: "req", id, op: "folderInfo", args: { path } });
    return sent.find((f) => f.id === id);
  };
  expect(await ask(1, join(repo, "src"))).toEqual({ t: "res", id: 1, ok: true, result: { exists: true, kind: "repo", root: repo, name: "tinycart", defaultBranch: "main", branches: ["feature/x", "main"], remote: "github.com/acme/tinycart" } });
  expect((await ask(2, plain)).result).toEqual({ exists: true, kind: "folder", root: plain, name: "notes" });
  expect((await ask(3, join(dir, "nope"))).result).toEqual({ exists: false });
});

test("D202: the worker answers the home's models op from its own agents (null when it can't say)", async () => {
  const sent: any[] = [];
  const harness = { start: async () => ({}) as any, available: async () => [], models: async (h: string) => (h === "claude-code" ? [{ id: "opus", label: "Opus 5.5", efforts: ["low", "high"] }] : undefined) };
  const host = createWorkerHost({ dataDir: join(dir, "w2"), harness, mainBase: "http://main", deviceToken: "dvc", send: (f) => sent.push(f) });
  await host.handle({ t: "req", id: 1, op: "models", args: { harness: "claude-code" } });
  await host.handle({ t: "req", id: 2, op: "models", args: { harness: "pi" } });
  expect(sent.find((f) => f.id === 1)).toEqual({ t: "res", id: 1, ok: true, result: [{ id: "opus", label: "Opus 5.5", efforts: ["low", "high"] }] });
  expect(sent.find((f) => f.id === 2)).toEqual({ t: "res", id: 2, ok: true, result: null });
});

// D539: a key copied to a computer reaches a task there by reference: the home sends only its name
// (keyRefs), the computer it runs on reads the value from its own shelf into the session's
// environment at start, and a command that prints it there sends dots up, never the value.
test("D539: a task on a worker gets the key kept there in its session's environment, by name only; what it prints goes up as dots", async () => {
  const VALUE = "sti-fake-7c41e2b9d0a35f68e1";
  const seen = { options: [] as any[] };
  const { createKeyShelf } = await import("@ducter/protocol/src/key-shelf.ts");
  const { fileKey } = await import("@ducter/protocol/src/lock-key.ts");
  const shelfDir = join(dir, "worker-keys");
  const keys = createKeyShelf({ dataDir: shelfDir, env: {}, shell: async () => undefined, lock: fileKey(join(shelfDir, "kept-keys")) });
  // Kept there the way a copy keeps it: an offer, a box sealed to it, taken.
  const { sealKey } = await import("@ducter/protocol/src/key-seal.ts");
  const { pub } = (await keys.ops.keys_offer!({ env: "STI_MCP_API_KEY", copy: "copy000001" })) as { pub: string };
  await keys.ops.keys_take!({ env: "STI_MCP_API_KEY", name: "Prow log MCP key", from: "Mac", copy: "copy000001", sealed: sealKey(pub, VALUE, "copy000001:STI_MCP_API_KEY") });
  const w = fakeWorker(async (t) => {
    await t.tool("Bash", JSON.stringify({ command: "echo $STI_MCP_API_KEY" }), () => `printed ${VALUE}`);
    await t.tool("mcp__ducter__report_to_main", "{}", () => core.call("report_to_main", { state: "done", summary: "MCP answers" }, "tsk00009"));
  }, seen, { keys });
  core.workers = { link: (d) => (d === "vps-2" || d === "w1" ? w.link : undefined), list: () => [] };
  const sentSpecs: string[] = [];
  const call = w.link.call.bind(w.link);
  w.link.call = ((op: string, args: unknown, ms?: number) => (sentSpecs.push(JSON.stringify({ op, args })), call(op, args, ms))) as typeof w.link.call;
  (core as any).keyCopy = { refsFor: (id: string) => (id === "tsk00009" ? ["STI_MCP_API_KEY"] : []), withKeys: (s: any) => s };
  const runner = createRunner(core, { newId: () => "tsk00009" });
  const card = await runner.openTask({ persona: "p1", title: "Set up the Prow log MCP on vps-2", brief: "set it up", place: { kind: "none", device: "vps-2" } });
  await runner.whenStarted(card.taskId);
  await waitFor(() => core.tasks.get(card.taskId)?.attention === "done_claimed", "done");
  expect(seen.options[0].env.STI_MCP_API_KEY).toBe(VALUE);
  expect(sentSpecs.find((s) => s.includes('"op":"start"'))).toContain('"keyRefs":["STI_MCP_API_KEY"]');
  expect(sentSpecs.join("\n")).not.toContain(VALUE);
  expect(JSON.stringify(core.events)).not.toContain(VALUE);
  expect(JSON.stringify(core.events)).toContain("••••••");
  await runner.dispose();
});

test("D521: a task on a worker stops one background job through its agent there; a session that can't stop one offers none", async () => {
  type Ev = import("@ducter/protocol/src/internal.ts").HarnessEvent;
  const stopped: string[] = [];
  let push!: (e: Ev) => void;
  const mk = (canStop: boolean) => {
    const buf: Ev[] = [];
    let wake: (() => void) | undefined;
    let done = false;
    push = (e) => (buf.push(e), wake?.());
    return {
      id: "w-s1",
      canSteer: true,
      busy: () => false,
      send: async () => {},
      interrupt: async () => {},
      close: async () => ((done = true), wake?.()),
      ...(canStop ? { stopBackground: async (id: string) => void stopped.push(id) } : {}),
      events: () => ({
        async *[Symbol.asyncIterator]() {
          for (;;) {
            while (!buf.length && !done) await new Promise<void>((r) => (wake = r));
            const v = buf.shift();
            if (!v) return;
            yield v;
          }
        },
      }),
    };
  };
  for (const canStop of [true, false]) {
    const w = fakeWorker(async () => {}, { options: [] }, { harness: { start: async () => mk(canStop) as any, available: async () => [] } });
    core.workers = { link: (d) => (d === "vps-2" ? w.link : undefined), list: () => [] };
    const id = canStop ? "tsk00051" : "tsk00052";
    const runner = createRunner(core, { newId: () => id });
    const card = await runner.openTask({ persona: "p1", title: "Bench", brief: "b", place: { kind: "none", device: "vps-2" } });
    await runner.whenStarted(card.taskId);
    push({ role: "system", text: "running in the background: bench", raw: { kind: "background", background: { id: "b1", act: "started", type: "shell", what: "bench", ...(canStop ? { stop: true } : {}) } } });
    await waitFor(() => core.events.some((e) => e.kind === "task_event" && (e.body as any).raw?.background?.id === "b1" && (e.body as any).taskId === id), "logged");
    const r = await runner.stopBackground!(card.taskId, "b1");
    expect(r.ok).toBe(canStop);
    expect(stopped).toEqual(["b1"]);
    await runner.dispose();
  }
});

test("D1253: while its computer is away nobody is asked about a quiet job; back, its hour starts again", async () => {
  type Ev = import("@ducter/protocol/src/internal.ts").HarnessEvent;
  const buf: Ev[] = [];
  const sent: string[] = [];
  let wake: (() => void) | undefined;
  let done = false;
  const push = (...e: Ev[]) => (buf.push(...e), wake?.());
  const session = {
    id: "w-s1",
    canSteer: true,
    busy: () => false,
    send: async (text: string) => void sent.push(text),
    interrupt: async () => {},
    close: async () => ((done = true), wake?.()),
    events: () => ({
      async *[Symbol.asyncIterator]() {
        for (;;) {
          while (!buf.length && !done) await new Promise<void>((r) => (wake = r));
          const v = buf.shift();
          if (!v) return;
          yield v;
        }
      },
    }),
  };
  const w = fakeWorker(async () => {}, { options: [] }, { harness: { start: async () => session as any, available: async () => [] } });
  let life = false; // a Ducter there from before D1253, till it is back
  w.link.life = () => life;
  core.workers = { link: (d) => (d === "vps-2" ? w.link : undefined), list: () => [] };
  let at = Date.parse("2027-01-01T08:00:00Z");
  const runner = createRunner(core, { newId: () => "tsk00053", offlineGraceMs: 60_000, backgroundQuietMs: 150, now: () => new Date((at += 1)) });
  const card = await runner.openTask({ persona: "p1", title: "Bench", brief: "b", place: { kind: "none", device: "vps-2" } });
  await runner.whenStarted(card.taskId);
  const asked = () => sent.filter((x) => x.includes("has gone quiet")).length;
  push({ role: "system", text: "bench", raw: { kind: "background", background: { id: "b1", act: "started", type: "shell", what: "bench" } } }, { role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } });
  await waitFor(() => core.events.some((e) => e.kind === "task_event" && (e.body as any).raw?.turnEnd), "turn end");
  at += 10_000;
  await Bun.sleep(200);
  expect(asked()).toBe(0); // it can't say that they live: they hold as they did
  expect(core.tasks.get(card.taskId)?.residency).toBe("hot");
  life = true;
  w.blip(), w.reattach();
  await Bun.sleep(20);
  w.blip();
  await waitFor(() => core.tasks.get(card.taskId)?.residency === "offline", "offline");
  at += 10_000; // long past its time
  await Bun.sleep(250); // the look that was due comes and finds the computer away
  expect(asked()).toBe(0);
  w.reattach();
  await waitFor(() => core.tasks.get(card.taskId)?.residency === "hot", "back");
  await Bun.sleep(250); // a look comes, and finds its hour has just begun
  expect(asked()).toBe(0); // counted from now, not from before it left
  at += 10_000;
  await waitFor(() => asked() === 1, "asked once it is back and quiet");
  await runner.dispose();
});

// D772: an ACP agent on a worker asks for permission: the question reaches the person on the
// home like any other (needs you), and their words go down to the session there as its answer,
// never as a new prompt.
test("D772: an ACP agent's permission request on a worker is held on the home and answered there", async () => {
  type Ev = import("@ducter/protocol/src/internal.ts").HarnessEvent;
  type Perm = import("@ducter/protocol/src/acp.ts").AcpPermission;
  const answered: string[] = [];
  const prompts: string[] = [];
  let ask!: (p: Perm) => void;
  let pending: Perm | undefined;
  const session = {
    id: "acp-s1",
    canSteer: false,
    busy: () => false,
    send: async (text: string) => void prompts.push(text),
    interrupt: async () => {},
    close: async () => {},
    pendingPermission: () => pending,
    onPermission(fn: (p: Perm) => void) {
      ask = (p) => ((pending = p), fn(p));
    },
    answerPermission(words: string) {
      pending = undefined;
      answered.push(words);
    },
    events: () => ({
      async *[Symbol.asyncIterator](): AsyncGenerator<Ev> {
        await new Promise(() => {});
      },
    }),
  };
  const w = fakeWorker(async () => {}, { options: [] }, { harness: { start: async () => session as any, available: async () => [] } });
  core.workers = { link: (d) => (d === "vps-2" ? w.link : undefined), list: () => [] };
  const runner = createRunner(core, { newId: () => "tsk00070" });
  const card = await runner.openTask({ persona: "p1", title: "Review", brief: "b", harness: "gemini-cli", place: { kind: "none", device: "vps-2" } });
  await runner.whenStarted(card.taskId);
  const before = prompts.length;
  ask({ title: "Run npm test?", options: [{ id: "allow", name: "Allow", kind: "allow_once" }, { id: "deny", name: "Deny", kind: "reject_once" }] } as Perm);
  await waitFor(() => core.events.some((e) => e.kind === "report" && (e.body as any).taskId === card.taskId && (e.body as any).questions?.[0]?.id === "acp-permission"), "the question on the home");
  await runner.send(card.taskId, "Allow", "turn", "user");
  await waitFor(() => answered.length === 1, "answered on the worker");
  expect(answered).toHaveLength(1);
  expect(answered[0]).toStartWith("Allow"); // the person's words, as on the home
  expect(prompts.length).toBe(before); // the answer is not a new prompt
  await runner.dispose();
});

test("D1232: a home that starts again takes the open question up with the session, and its answer goes there", async () => {
  const calls: { op: string; args: { text?: string } }[] = [];
  const perm = { title: "Run npm test?", options: [] };
  const link = {
    id: "vps-2", name: "vps-2", numbered: () => true, onSession: () => () => {}, ack: () => {},
    call: async (op: string, args: object) => (calls.push({ op, args }), op === "attach" ? { canSteer: false, asks: true, busy: true, last: 3, perm } : { busy: true, taken: true }),
  } as unknown as WorkerLink;
  const got = await remoteHarness(link).attach("k1", 3);
  const s = got!.session as unknown as import("../src/acp.ts").AcpSession;
  const asked: unknown[] = [];
  s.onPermission((p) => asked.push(p));
  expect(asked).toEqual([perm]);
  expect(await s.answerPermission("Allow")).toBe(true);
  expect(calls.at(-1)).toMatchObject({ op: "send", args: { text: "Allow" } });
  expect(s.pendingPermission()).toBeUndefined();
});

// D772 (found walking D763's flow): a task opened on the home's own ACP agent starts on it;
// before, the runner refused any id outside the built-in list ("unknown harness").
test("D772: a task on the home's ACP agent opens and starts there", async () => {
  const started: string[] = [];
  const session = { id: "acp-h1", canSteer: false, busy: () => false, send: async () => {}, interrupt: async () => {}, close: async () => {}, events: () => ({ async *[Symbol.asyncIterator]() { await new Promise(() => {}); } }) };
  const agents = { list: () => [], get: (id: string) => (id === "kestrel" ? ({ id, name: { en: "Kestrel" } } as never) : undefined), launch: () => ({ error: { code: "x", message: "x" } }) as never };
  const runner = createRunner(core, { newId: () => "tsk00071", agents, harness: { start: async (s: any) => (started.push(s.harness), session as any), available: async () => [] } });
  const card = await runner.openTask({ persona: "p1", title: "Review", brief: "b", harness: "kestrel", place: { kind: "none" } });
  await runner.whenStarted(card.taskId);
  expect(started).toEqual(["kestrel"]);
  await expect(runner.openTask({ persona: "p1", title: "x", brief: "b", harness: "osprey", place: { kind: "none" } })).rejects.toThrow("unknown harness");
  await runner.dispose();
});

// #295: the home's / reads a worker's own agent catalogs through the worker's inventory op: a New
// task's chosen computer, and a task that runs there. An away worker says so, never an empty list.
test("#295: a worker's own catalog answers the home's / (inventory over the socket)", async () => {
  const inv = async (h: string, kind: string, cwd: string) =>
    h === "antigravity" && kind === "skills"
      ? [{ name: "kill-ai-slop", description: "De-slop", path: "/home/w/.gemini/config/skills/kill-ai-slop/SKILL.md", scope: "user", userInvocable: false }]
      : undefined;
  const w = fakeWorker(async () => {}, { options: [] }, { harness: { inventory: inv } as never });
  core.workers = { link: (d) => (d === "vps-2" ? w.link : undefined), list: () => [] };
  const runner = createRunner(core, { newId: () => "tsk00060" });
  const got = await runner.nativeOn!("antigravity", "skills", "vps-2", "/work/repo");
  expect(got).toEqual([{ name: "kill-ai-slop", description: "De-slop", path: "/home/w/.gemini/config/skills/kill-ai-slop/SKILL.md", scope: "user", userInvocable: false }]);
  // A task that runs on the worker lists what that computer really has.
  const card = await runner.openTask({ persona: "p1", title: "On the worker", brief: "b", harness: "antigravity", place: { kind: "none", device: "vps-2" } });
  await runner.whenStarted(card.taskId);
  const native = await runner.native!(card.taskId);
  expect(native?.skills?.map((s) => s.name)).toEqual(["kill-ai-slop"]);
  // The worker away: the read fails — never an answer to cache.
  await w.drop();
  await expect(runner.nativeOn!("antigravity", "skills", "vps-2", "/work/repo")).rejects.toThrow();
  await runner.dispose();
});

test("D293 race: worker reconnects without held session before pump enters deviceLost; task still resumes immediately", async () => {
  const seen = { options: [] as any[] };
  let release!: () => void;
  const hold = new Promise<void>((r) => (release = r));
  const w = fakeWorker(async (t) => {
    if (t.input.includes(DEVICE_BACK)) {
      await t.tool("mcp__ducter__report_to_main", "{}", () => core.call("report_to_main", { state: "done", summary: "Resumed after fast reconnect" }, "tsk00061"));
      return;
    }
    await t.tool("Bash", JSON.stringify({ command: "make" }), () => "building");
    await Promise.race([hold, new Promise((r) => t.signal.addEventListener("abort", r))]);
  }, seen);
  core.workers = { link: (d) => (d === "vps-2" || d === "w1" ? w.link : undefined), list: () => [] };
  const runner = createRunner(core, { newId: () => "tsk00061", offlineGraceMs: 10_000 });
  const card = await runner.openTask({ persona: "p1", title: "Fast reconnect build", brief: "make", place: { kind: "none", device: "vps-2" } });
  await runner.whenStarted(card.taskId);
  await waitFor(() => core.events.some((e) => e.kind === "task_event" && (e.body as any).tool?.name === "Bash"), "working");

  w.blip();
  await waitFor(() => core.tasks.get(card.taskId)?.residency === "offline", "away offline");
  w.blipReconnectLost();

  await waitFor(() => core.tasks.get(card.taskId)?.attention === "done_claimed", "resumed and finished");
  expect(seen.options.length).toBe(2);
  const logs = core.events.filter((e) => e.kind === "task_event").map((e) => (e.body as Bodies["task_event"]).text ?? "");
  expect(logs.some((x) => x.includes("is back; resuming the session"))).toBe(true);
  release();
  await runner.dispose();
});

test("deviceLost does not spin when deviceBack fails offline while d.online() stays true", async () => {
  const seen = { options: [] as any[] };
  let release!: () => void;
  const hold = new Promise<void>((r) => (release = r));
  const w = fakeWorker(async (t) => {
    if (t.input.includes(DEVICE_BACK)) {
      await t.tool("mcp__ducter__report_to_main", "{}", () => core.call("report_to_main", { state: "done", summary: "Recovered on next online" }, "tsk00062"));
      return;
    }
    await t.tool("Bash", JSON.stringify({ command: "make" }), () => "building");
    await Promise.race([hold, new Promise((r) => t.signal.addEventListener("abort", r))]);
  }, seen);
  let failResume = false;
  let resumeStarts = 0;
  const origCall = w.link.call.bind(w.link);
  w.link.call = ((op: string, args: any, ms?: number) => {
    if (op === "start" && args?.spec?.resumeSessionId) {
      resumeStarts++;
      if (failResume) return Promise.reject(Object.assign(new Error("gone"), { offline: true }));
    }
    return origCall(op, args, ms);
  }) as typeof w.link.call;
  core.workers = { link: (d) => (d === "vps-2" || d === "w1" ? w.link : undefined), list: () => [] };
  const runner = createRunner(core, { newId: () => "tsk00062", offlineGraceMs: 10_000 });
  const card = await runner.openTask({ persona: "p1", title: "Guarded resume", brief: "make", place: { kind: "none", device: "vps-2" } });
  await runner.whenStarted(card.taskId);
  await waitFor(() => core.events.some((e) => e.kind === "task_event" && (e.body as any).tool?.name === "Bash"), "working");

  w.blip();
  await waitFor(() => core.tasks.get(card.taskId)?.residency === "offline", "away offline");
  failResume = true;
  w.blipReconnectLost();

  await waitFor(() => resumeStarts === 1, "single immediate resume attempt");
  await Bun.sleep(60);
  expect(resumeStarts).toBe(1); // must wait for next onOnline rather than looping
  expect(core.tasks.get(card.taskId)?.residency).toBe("offline");

  failResume = false;
  w.reattach();
  await waitFor(() => core.tasks.get(card.taskId)?.attention === "done_claimed", "recovered on onOnline");
  expect(resumeStarts).toBe(2);
  release();
  await runner.dispose();
});

test("#363: the person's Go reaches a parked task whose worker is away: it waits for the computer (never lost, never a throw nobody hears) and goes first when it's back", async () => {
  const GO = "User says Go: Publish the release notes.";
  const seen = { options: [] as any[] };
  const inputs: string[] = [];
  const w = fakeWorker(async (t) => {
    inputs.push(t.input);
    if (t.input.includes(GO)) await t.tool("mcp__ducter__report_to_main", "{}", () => core.call("report_to_main", { state: "done", summary: "Published" }, "tsk00363"));
  }, seen);
  core.workers = { link: (d) => (d === "vps-2" ? w.link : undefined), list: () => [] };
  const runner = createRunner(core, { newId: () => "tsk00363", offlineGraceMs: 30, parkIdleMs: 20 });
  const card = await runner.openTask({ persona: "p1", title: "Release notes", brief: "draft and ask before publishing", place: { kind: "none", device: "vps-2" } });
  await runner.whenStarted(card.taskId);
  await waitFor(() => core.tasks.get(card.taskId)?.residency === "parked", "parked");
  // It asked (needs_you) and rests parked; then its worker goes away.
  core.tasks.setState(card.taskId, "needs_you", "parked");
  await w.drop();

  expect(await runner.send(card.taskId, GO, undefined, "ducter", undefined, undefined, { cause: "answer" })).toEqual({ delivered: "queued" });
  const go = core.events.find((e) => e.kind === "task_event" && (e.body as Bodies["task_event"]).text === GO)!;
  expect(((go.body as Bodies["task_event"]).raw as any).answer).toBe(true);
  // Past the grace: waiting for vps-2, said by name (not Working, not lost).
  await waitFor(() => core.tasks.get(card.taskId)?.reason === unreachableReason("vps-2"), "waiting for the computer");
  expect(core.tasks.get(card.taskId)).toMatchObject({ attention: "blocked", residency: "offline" });

  w.back();
  await waitFor(() => core.tasks.get(card.taskId)?.attention === "done_claimed", "the Go carried when it was back");
  expect(inputs.at(-1)).toContain(GO);
  expect(inputs.at(-1)).not.toContain(DEVICE_BACK);
  expect(core.events.some((e) => e.kind === "task_event" && ((e.body as Bodies["task_event"]).raw as any)?.carried?.includes(go.seq))).toBe(true);
  await runner.dispose();
});

// research/316: the home closes a session it holds no listener for (D778's orphan close) with a
// string id; the worker dropped every request whose id wasn't a number, so that session ran on.
test("the worker closes an orphan session the home names with a string id, and answers it", async () => {
  const sent: any[] = [];
  let closed = 0;
  const session = { id: "thr-1", canSteer: false, busy: () => false, send: async () => {}, interrupt: async () => {}, close: async () => void closed++, events: async function* () { await new Promise(() => {}); } };
  const harness = { start: async () => session as any, available: async () => [] };
  const host = createWorkerHost({ dataDir: join(dir, "w3"), harness, mainBase: "http://main", deviceToken: "dvc", send: (f) => sent.push(f) });
  await host.handle({ t: "req", id: 1, op: "start", args: { key: "k1", spec: { harness: "codex", cwd: dir, mcp: [] } } });
  expect(host.held()).toEqual(["k1"]);
  await host.handle({ t: "req", id: "orphan:k1", op: "close", args: { key: "k1" } });
  expect(closed).toBe(1);
  expect(host.held()).toEqual([]);
  expect(sent.find((f) => f.id === "orphan:k1")).toEqual({ t: "res", id: "orphan:k1", ok: true, result: {} });
});

// D994: a start says its own steps, in this computer's log and back to the home.
test("a start on the worker logs its steps and durations and sends them back with its answer", async () => {
  const sent: any[] = [];
  const lines: string[] = [];
  let at = 0;
  const steps = [{ step: "runtime", ms: 12 }, { step: "open (resume)", ms: 521_000 }];
  const session = { id: "thr-2", canSteer: true, busy: () => false, send: async () => {}, interrupt: async () => {}, close: async () => {}, events: async function* () { await new Promise(() => {}); }, openSteps: steps };
  const harness = { start: async () => ((at += 521_400), session as any), available: async () => [] };
  const host = createWorkerHost({ dataDir: join(dir, "w4"), harness, mainBase: "http://main", deviceToken: "dvc", send: (f) => sent.push(f), log: (l) => lines.push(l), now: () => at });
  await host.handle({ t: "req", id: 7, op: "start", args: { key: "k2", spec: { harness: "codex", cwd: "/w/mem", mcp: [], resumeSessionId: "thr-2" } } });
  expect(sent.find((f) => f.id === 7).result).toEqual({ sessionId: "thr-2", canSteer: true, canCompact: false, steps });
  expect(lines).toEqual(["session start (codex resume) in /w/mem", "session start (codex resume) took 8 m 41 s: runtime 12 ms, open (resume) 8 m 41 s"]);
  const failing = createWorkerHost({ dataDir: join(dir, "w5"), harness: { start: async () => ((at += 30_000), Promise.reject(new Error("codex did not answer"))), available: async () => [] }, mainBase: "http://main", deviceToken: "dvc", send: (f) => sent.push(f), log: (l) => lines.push(l), now: () => at });
  await failing.handle({ t: "req", id: 8, op: "start", args: { key: "k3", spec: { harness: "codex", cwd: "/w/mem", mcp: [] } } });
  expect(lines.at(-1)).toBe("session start (codex) failed after 30 s: codex did not answer");
});

// D994: the next slow start explains itself in the task's Log: the home's steps and the
// worker's own (its runtime, its agent's install, the open), as one raw line no transcript shows.
test("a session start on a worker leaves one Log line with the home's steps and the worker's", async () => {
  const seen = { options: [] as any[] };
  const w = fakeWorker(async (t) => {
    await t.tool("mcp__ducter__report_to_main", "{}", () => core.call("report_to_main", { state: "done", summary: "ok" }, "tsk00071"));
  }, seen);
  core.workers = { link: (d) => (d === "vps-2" || d === "w1" ? w.link : undefined), list: () => [] };
  const runner = createRunner(core, { newId: () => "tsk00071" });
  const card = await runner.openTask({ persona: "p1", title: "Check the build", brief: "check it", place: { kind: "none", device: "vps-2" } });
  await runner.whenStarted(card.taskId);
  const open = core.log.read({ stream: `task:${card.taskId}` }).map((e) => (e.body as any).raw?.open).find(Boolean);
  expect(open.resume).toBe(false);
  expect(open.device).toBe("w1");
  expect(open.steps.map((s: any) => s.step)).toEqual(["prepare", "start on vps-2"]);
  expect(open.inside.map((s: any) => s.step)).toEqual(["runtime", "installation", "prepare", "open"]);
  expect(open.inside.every((s: any) => typeof s.ms === "number" && s.ms >= 0)).toBe(true);
});

// D1005 (research/317 P3): a start past its deadline is given up here, before the home's own wait, with
// words the runner's ladder reads as a slow open (D804: a new session carries on); a session that
// opens after all is closed, never left running with no one listening.
test("a start past its deadline is given up on the worker and the late session closed", async () => {
  const sent: any[] = [];
  const lines: string[] = [];
  let closed = 0;
  let open!: (s: unknown) => void;
  const session = { id: "thr-9", canSteer: true, busy: () => false, send: async () => {}, interrupt: async () => {}, close: async () => void closed++, events: async function* () { await new Promise(() => {}); } };
  const harness = { start: () => new Promise((r) => (open = r)) as any, available: async () => [] };
  const host = createWorkerHost({ dataDir: join(dir, "w9"), harness, mainBase: "http://main", deviceToken: "dvc", send: (f) => sent.push(f), log: (l) => lines.push(l), startDeadlineMs: () => 20 });
  await host.handle({ t: "req", id: 9, op: "start", args: { key: "k9", spec: { harness: "codex", cwd: "/w/mem", mcp: [], resumeSessionId: "thr-9" } } });
  const res = sent.find((f) => f.id === 9);
  expect(res.ok).toBe(false);
  expect(slowStartWords(res.error)).toBe(true);
  open(session);
  await waitFor(() => closed === 1);
  expect(lines.at(-1)).toMatch(/^session start \(codex resume\) opened after .*, after this computer gave it up: closed$/);
  expect(host.held()).toEqual([]);
});

test("the worker gives a start up before the home does", () => {
  for (const w of [undefined, 180_000]) expect(startDeadlineMs({ openWaitMs: w })).toBeLessThan(remoteStartMs(w));
  // An older worker's start the home stopped waiting for reads as slow too.
  expect(startUnanswered("Macbook Pro M3 didn't answer start in 300 s")).toBe(true);
  expect(startUnanswered("Macbook Pro M3 didn't answer merge in 300 s")).toBe(false);
});

// D1094: a linked file on a worker: gzipped on its way, never sent again while it is the same file,
// and brought ahead only when small. An older worker (whole files, no shownAhead) still answers.
test("D1094: a linked file on a worker is sent once, gzipped, and small ones come ahead", async () => {
  const w = fakeWorker(async () => {}, { options: [] });
  core.workers = { link: (d) => (d === "vps-2" ? w.link : undefined), list: () => [] };
  (core as any).media = createMediaStore(core.dataDir);
  const calls: { op: string; args: any; r: any }[] = [];
  const call = w.link.call.bind(w.link);
  let old = false;
  w.link.call = (async (op: string, args: any, ms?: number) => {
    if (old && op === "shownAhead") throw new Error("unknown op shownAhead");
    const r: any = await call(op, old && op === "shown" ? { path: args.path, cwd: args.cwd, taskId: args.taskId } : args, ms);
    if (op.startsWith("shown")) calls.push({ op, args, r });
    return r;
  }) as typeof w.link.call;
  const runner = createRunner(core, { newId: () => "tsk01094" });
  const card = await runner.openTask({ persona: "p1", title: "Write", brief: "b", place: { kind: "none", device: "vps-2" } });
  await runner.whenStarted(card.taskId);
  const at = join(dir, "worker", "evidence", "tsk01094");
  mkdirSync(at, { recursive: true });
  const page = "<h1>Letter</h1>\n".repeat(20_000);
  await Bun.write(join(at, "letter.html"), page);

  await runner.filesAhead!([join(at, "letter.html"), join(at, "gone.md")], card.taskId);
  expect(calls.map((c) => c.op)).toEqual(["shownAhead"]);
  expect(calls[0]!.r.gz).toBe(true);
  expect(calls[0]!.r.data.length).toBeLessThan(page.length / 20);

  const ref = await runner.fileOpen!(join(at, "letter.html"));
  expect(ref).toMatchObject({ name: "letter.html", type: "text/html", bytes: page.length, from: { taskId: card.taskId } });
  expect(readFileSync((core as any).media.path(ref.id), "utf8")).toBe(page);
  expect(calls[1]!.r).toEqual({ name: "letter.html", data: "", same: true });

  // D1221: asked as one task's own file, another task's folder is never looked in.
  const n0 = calls.length;
  await expect(runner.fileOpen!(join(at, "letter.html"), "tsk_other", true)).rejects.toThrow();
  expect(calls.length).toBe(n0);
  expect((await runner.fileOpen!(join(at, "letter.html"), card.taskId, true)).id).toBe(ref.id);

  // Changed since: the new bytes, never the kept ones.
  await Bun.write(join(at, "letter.html"), `${page}more`);
  const again = await runner.fileOpen!(join(at, "letter.html"));
  expect(again.id).not.toBe(ref.id);
  expect(readFileSync((core as any).media.path(again.id), "utf8")).toBe(`${page}more`);

  // A big one never comes ahead; a tap still brings it.
  await Bun.write(join(at, "big.html"), "x".repeat(5 * 1024 * 1024));
  const n = calls.length;
  await runner.filesAhead!([join(at, "big.html")], card.taskId);
  expect(calls.length).toBe(n);
  expect((await runner.fileOpen!(join(at, "big.html"))).bytes).toBe(5 * 1024 * 1024);

  old = true;
  await Bun.write(join(at, "note.md"), "# note");
  await runner.filesAhead!([join(at, "note.md")], card.taskId);
  expect(calls.length).toBe(n + 1);
  expect((await runner.fileOpen!(join(at, "note.md"))).bytes).toBe(6);
  await runner.dispose();
});
