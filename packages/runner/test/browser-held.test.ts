// D1230: a task that met a browser that can't start is held when its turn ends, whatever it said: not
// nudged, not left "stopped", with the reason its card shows. Finished without the browser, it is finished.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { BrowserTroubleError } from "../../core/src/browser/trouble.ts";
import { startCore } from "../../core/src/core.ts";
import { fakeChrome } from "../../core/test/fake-chrome.ts";
import type { HarnessEvent, HarnessPort, HarnessSession } from "@ducter/protocol/src/internal.ts";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scriptedRuntime } from "@botiverse/oar/testing";
import { createOarHarnessPort, createRunner, NUDGE, registerTaskTools } from "../src/index.ts";
import { startProblem } from "../src/places.ts";
import { createFakeCore, waitFor, type FakeCore } from "./fake-core.ts";

let dir: string;
let core: FakeCore;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ducter-held-test-"));
  core = createFakeCore(join(dir, "data"));
  registerTaskTools(core);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const ID = "tsk00001";
const HELD = "browser:mend:studio";

test.each([
  ["says nothing more", undefined, "blocked", HELD],
  ["reports blocked", "blocked", "blocked", HELD],
  ["finished without it", "done", "done_claimed", undefined],
] as const)("a held task that %s", async (_, report, attention, reason) => {
  const inputs: string[] = [];
  core.browserHeld = (id) => (["blocked", "working"].includes(core.tasks.get(id)?.attention ?? "") ? HELD : undefined);
  const port = createOarHarnessPort({
    loadRuntime: async () =>
      scriptedRuntime({
        id: "claude",
        turn: async (t) => {
          inputs.push(t.input);
          if (report) await t.tool("mcp__ducter__report_to_main", "{}", () => core.call("report_to_main", { state: report, summary: "The browser can't start." }, ID));
          t.say("The browser can't start.");
        },
      }),
  });
  const runner = createRunner(core, { harness: port, newId: () => ID });
  await runner.openTask({ persona: "p1", title: "Read the page", brief: "Read it." });
  await runner.whenStarted(ID);
  await waitFor(() => core.tasks.get(ID)?.attention === attention && core.tasks.get(ID)?.reason === reason, "settled");
  await Bun.sleep(60);
  expect(core.tasks.get(ID)).toMatchObject({ attention });
  expect(core.tasks.get(ID)?.reason).toBe(reason);
  expect(inputs).toHaveLength(1);
  expect(inputs).not.toContain(NUDGE);
  await runner.dispose();
});

test("a start its browser refused is never called the agent's trouble", () => {
  expect(startProblem("browser tasks are unavailable: Ducter's browser can't start here: … sudo sh -c 'printf … session'").why).toBe("other");
});

/** Each turn does `work` and ends; the first one stays when `stays`, until it is stopped. */
class Agent implements HarnessSession {
  id = "s1";
  canSteer = true;
  private buf: HarnessEvent[] = [];
  private done = false;
  private wake?: () => void;
  private turn = false;
  constructor(private heard: string[], private work: () => Promise<unknown>, private stays: boolean) {}
  busy() {
    return this.turn;
  }
  private end(outcome: string) {
    this.turn = false;
    this.buf.push({ role: "system", text: "turn over", turnEnd: true, raw: { kind: "turn_ended", outcome } });
    this.wake?.();
  }
  async send(text: string) {
    this.heard.push(text);
    this.turn = true;
    const stay = this.stays && this.heard.length === 1;
    void this.work().then(() => stay || setTimeout(() => this.end("completed"), 5));
  }
  async interrupt() {
    if (this.turn) this.end("interrupted");
  }
  async close() {
    this.done = true;
    this.wake?.();
  }
  async *events() {
    for (;;) {
      while (!this.buf.length && !this.done) await new Promise<void>((r) => (this.wake = r));
      const v = this.buf.shift();
      if (!v) return;
      yield v;
    }
  }
}

test.each([
  ["left alone, it goes on by itself, once", "none", 2],
  ["stopped by the person, it stays stopped", "stop", 1],
  ["stopped once its turn was over, it stays stopped too", "stop-after", 1],
  ["asking the person something, it isn't told over the question", "ask", 1],
] as const)("the browser of a held task comes back: %s", async (_, act, turns) => {
  let ok = false;
  const chrome = fakeChrome();
  const T = { why: "sandbox" as const, command: "sudo x" };
  const real = startCore({
    dataDir: join(dir, "home"),
    port: 0,
    batchMs: 5,
    push: false,
    platform: "linux",
    deviceProbes: { cua: async () => ({ missing: "test" }), native: async () => undefined, harnesses: async () => [], kind: async () => "server" },
    browser: { env: {}, ask: () => undefined, find: () => ({ path: "/bin/sh", version: "1", source: "ducter" }), connect: chrome.connect, launch: async () => (ok ? chrome.launch() : Promise.reject(new BrowserTroubleError(T))), proof: { everyMs: 20, on: () => "h", facts: () => String(ok), prove: async () => (ok ? true : T) } },
  });
  real.setPartner({ onTrigger: () => {} });
  registerTaskTools(real);
  const heard: string[] = [];
  const call = (tool: string, args: object) => real.mcp.call({ role: "task", taskId: ID } as any, tool, args).catch(() => {});
  const work = async () => {
    if (heard.length > 1) return call("report_to_main", { state: "done", summary: "Read." });
    real.ducterBrowser!.port.attach(ID, { profile: "default", evidenceDir: join(dir, "e"), downloads: join(dir, "d") });
    await call("browser_open", { url: "https://example.com" });
    if (act === "ask") await call("report_to_main", { state: "needs_input", summary: "Which of the two shops?", questions: [{ id: "q", text: "Which of the two shops should it be?", options: [{ id: "a", label: "The first" }, { id: "b", label: "The second" }] }] });
  };
  const harness: HarnessPort = { start: async () => new Agent(heard, work, act === "stop"), available: async () => [] };
  const runner = createRunner(real, { harness, newId: () => ID, archiveSweepMs: 0 });
  real.setRunner(runner);
  try {
    await runner.openTask({ persona: "default", title: "Read", brief: "Read it", harness: "claude-code", place: { kind: "none" } });
    await runner.whenStarted(ID);
    await waitFor(() => real.tasks.get(ID)?.attention === (act === "ask" ? "needs_you" : "blocked"), "held");
    if (act === "stop-after") await waitFor(() => real.tasks.get(ID)?.residency === "warm" && real.tasks.get(ID)?.reason?.startsWith("browser:mend:") === true, "its turn over");
    if (act.startsWith("stop")) {
      await runner.interrupt!(ID);
      await waitFor(() => real.tasks.stopOf(ID), "their Stop stands");
    }
    await Bun.sleep(100);
    ok = true;
    await waitFor(() => chrome.launches > 0 || act !== "none", "started for real");
    if (act !== "none") await real.ducterBrowser!.host.ensure("default");
    await Bun.sleep(500);
    expect(heard).toHaveLength(turns);
    if (!act.startsWith("stop")) return;
    // Continue: it goes on, told once (D1229).
    expect(await real.goOn!(ID)).toMatchObject({ ok: true });
    await waitFor(() => heard.length > turns, "it goes on");
    await Bun.sleep(300);
    expect(heard).toHaveLength(turns + 1);
  } finally {
    await runner.dispose();
    await real.stop();
  }
}, 20_000);
