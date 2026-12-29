// D-PENDING-DOOR (design/work-engine.md §6): what a session was to hear first, held by a Stop as it opened: on the
// Log as a line that waits, with its files, and said once with their next words, over a park or a restart too.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessEvent, HarnessPort, HarnessSession, Runner, SessionSpec } from "@ducter/protocol/src/internal.ts";
import { createMediaStore } from "../../core/src/media.ts";
import { png } from "../../core/test/fixtures-media.ts";
import { createRunner, registerTaskTools } from "../src/index.ts";
import { createFakeCore, waitFor, type FakeCore } from "./fake-core.ts";

const ID = "tskdoor1";
class Agent implements HarnessPort {
  read: string[] = [];
  files: [number, number][] = [];
  live: Sess[] = [];
  steer = true;
  opening = 0;
  fail = false;
  reject = false;
  specs: SessionSpec[] = [];
  async start(spec: SessionSpec) {
    this.specs.push(spec);
    if (this.fail) { await Bun.sleep(this.opening); throw new Error("no such agent"); }
    if (this.opening) await Bun.sleep(this.opening);
    if (this.reject && spec.resumeSessionId) { this.reject = false; throw new Error("No conversation found"); }
    const s = new Sess(this, spec.resumeSessionId ?? "native-1");
    this.live.push(s);
    return s;
  }
  available = async () => [];
  get last() {
    return this.live.at(-1)!;
  }
}
class Sess implements HarnessSession {
  turn = false;
  gone = false;
  private buf: HarnessEvent[] = [];
  private wake?: () => void;
  constructor(private a: Agent, readonly id: string) {}
  get canSteer() {
    return this.a.steer;
  }
  busy = () => this.turn;
  async send(text: string, mode: "turn" | "steer" = "turn", images?: unknown[], files?: unknown[], inputId?: string) {
    if (mode === "turn") this.turn = true;
    this.a.read.push(text);
    this.a.files.push([images?.length ?? 0, files?.length ?? 0]);
    this.emit({ role: "system", raw: { kind: "user_echo", input: text, ...(inputId ? { inputId } : {}) } });
  }
  end(outcome = "completed") {
    if (!this.turn) return;
    this.turn = false;
    this.emit({ role: "system", text: `turn ${outcome}`, turnEnd: true, raw: { kind: "turn_ended", outcome } });
  }
  async interrupt() {
    this.end("aborted");
  }
  async close() {
    this.gone = true;
    this.wake?.();
  }
  emit(e: HarnessEvent) {
    this.buf.push(e);
    this.wake?.();
  }
  async *events() {
    for (;;) {
      while (this.buf.length) yield this.buf.shift()!;
      if (this.gone) return;
      await new Promise<void>((r) => (this.wake = r));
    }
  }
}

let dir: string;
let core: FakeCore;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ducter-door-"));
  core = createFakeCore(dir);
  registerTaskTools(core);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const settle = () => Bun.sleep(25);
const home = (a: Agent, more: object = {}) => createRunner(core, { harness: a, newId: () => ID, parkIdleMs: 0, ...more });
const base = { persona: "p1", title: "Login page", harness: "claude-code", place: { kind: "none" } } as const;
const P = { cause: "person" } as never;
const word = (r: Runner, w: string) => r.send(ID, w, undefined, "user", undefined, undefined, P);

test("early open, W1 while the brief is written, Stop, brief comes, W2: the brief is heard", async () => {
  const a = new Agent();
  const r = home(a);
  let give!: (s: string) => void;
  await r.openTaskEarly!({ ...base } as never, new Promise<string>((x) => (give = x)));
  await Bun.sleep(40);
  const p = word(r, "W1 use the blue one"); await Bun.sleep(10);
  const st = r.interrupt(ID); await Bun.sleep(10);
  give("BRIEFTEXT fix the login page");
  await st; await r.whenStarted(ID); await Promise.race([p, Bun.sleep(100)]); await settle();
  await word(r, "W2 go on"); await Bun.sleep(100);
  expect(a.read.length).toBe(1);
  expect(a.read[0]!.split("BRIEFTEXT").length).toBe(2);
  expect(a.read[0]!.indexOf("BRIEFTEXT")).toBeLessThan(a.read[0]!.indexOf("W1"));
  await r.dispose();
});

test("held brief, its session parks (or home restarts), next word: what it was to hear is still said", async () => {
  for (const how of ["park", "restart"]) {
    core = createFakeCore((dir = mkdtempSync(join(tmpdir(), "ducter-door-")))); registerTaskTools(core);
    const a = new Agent();
    let r = home(a, { parkIdleMs: how === "park" ? 60 : 0 });
    let give!: (s: string) => void;
    await r.openTaskEarly!({ ...base } as never, new Promise<string>((x) => (give = x)));
    await Bun.sleep(40);
    const st = r.interrupt(ID); await Bun.sleep(10);
    give("BRIEFTEXT fix the login page");
    await st; await r.whenStarted(ID);
    await Bun.sleep(200);
    if (how === "restart") { await r.dispose(); r = home(a); await settle(); }
    await word(r, "W2 go on"); await Bun.sleep(150);
    expect(a.read.length).toBe(1);
    expect(a.read[0]!.split("BRIEFTEXT").length).toBe(2);
    await r.dispose();
  }
});

test("a wait of the person's comes true while the agent asks for a permission: the question stays", async () => {
  const { acpStart } = await import("../src/acp.ts");
  let s!: import("../src/acp.ts").AcpSession;
  const port: HarnessPort = { start: async () => (s = await acpStart({ command: process.execPath, args: ["run", join(import.meta.dir, "fixtures/fake-acp-agent.ts"), "permission-once"], cwd: dir, prefer: "v2", fallback: true, env: {}, mcp: [], pluginName: "Fake agent", startTimeoutMs: 5_000 })), available: async () => [] };
  const r = createRunner(core, { harness: port, newId: () => ID, parkIdleMs: 0 });
  await r.openTask({ persona: "p1", title: "t", brief: "b", place: { kind: "none" } } as never);
  await r.whenStarted(ID);
  await waitFor(() => s.pendingPermission() && core.tasks.get(ID)!.attention === "needs_you", "asked");
  await r.send(ID, "[Ducter] The wait is over: the build is out.", undefined, "partner", undefined, undefined, { cause: "result", wanted: true, keep: true });
  await settle();
  expect(s.pendingPermission()).toBeDefined();
  await r.dispose();
});

test("its old session can't be resumed, a Stop while the new one opens, the home restarts: the next word still brings the record, once", async () => {
  const a = new Agent();
  let r = home(a);
  await r.openTask({ ...base, brief: "Fix the login page" } as never); await r.whenStarted(ID); await settle();
  a.last.emit({ role: "assistant", text: "RECORDTEXT I moved the button to the left" } as never); await settle();
  await r.dispose();
  a.opening = 60; a.reject = true;
  r = home(a);
  await Bun.sleep(90);
  await r.interrupt(ID); await Bun.sleep(100);
  a.opening = 0;
  await r.dispose(); r = home(a); await settle();
  await word(r, "W2 go on"); await Bun.sleep(100);
  expect(a.read.slice(1).join("\n")).toContain("RECORDTEXT");
  expect(a.read.slice(1).join("\n").split("<record>").length).toBe(2);
  await r.dispose();
});


for (const restart of [false, true])
  test(`a task opened with a picture and a file, stopped as its session opens: their next word brings both${restart ? ", over a restart" : ""}`, async () => {
    core.media = createMediaStore(join(dir, "data"));
    const a = new Agent();
    a.opening = 60;
    let r = home(a);
    const shot = core.media.put(png(120, 80));
    const pdf = core.media.put(new TextEncoder().encode("%PDF-1.7 the quarterly report"), { sent: true, name: "report.pdf" });
    await r.openTask({ ...base, brief: "How do I fix this", media: [shot, pdf] } as never);
    await Bun.sleep(20);
    await r.interrupt(ID);
    await r.whenStarted(ID);
    await settle();
    expect(a.read).toEqual([]);
    if (restart) await r.dispose(), (r = home(a)), await settle();
    await word(r, "go on");
    await Bun.sleep(100);
    expect(a.files).toEqual([[1, 1]]);
    await r.dispose();
  });

test("a wait of theirs that comes true ends the hold too: the brief and what came are one turn", async () => {
  const a = new Agent();
  a.opening = 60;
  const r = home(a);
  await r.openTask({ ...base, brief: "Fix the login page" } as never);
  await Bun.sleep(20);
  await r.interrupt(ID);
  await r.whenStarted(ID);
  await settle();
  await r.send(ID, "THE BUILD IS OUT", undefined, "partner", undefined, undefined, { cause: "result", wanted: true, keep: true });
  await Bun.sleep(100);
  expect(a.read.length).toBe(1);
  expect(a.read[0]).toMatch(/^Start the task[^]*THE BUILD IS OUT/);
  await r.dispose();
});
