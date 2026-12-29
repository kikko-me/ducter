// D-PENDING-DOOR (design/work-engine.md §6): the one door for a task's turns: each thing it holds, and right
// beside it what looks like it and has to start. Held wrongly is worse than one wake too many.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";
import type { Bodies } from "@ducter/protocol";
import { heldAtDoor, isTheirs, TURN_CAUSES, type DoorFacts, type HeldWhy, type TurnCause } from "@ducter/protocol/src/turn-door.ts";
import type { HarnessEvent, HarnessPort, HarnessSession, Runner, SessionSpec } from "@ducter/protocol/src/internal.ts";
import { createRunner, registerTaskTools } from "../src/index.ts";
import { owedFrom } from "../src/owed.ts";
import { createFakeCore, waitFor, type FakeCore } from "./fake-core.ts";

const ID = "tskdoor1";
class Agent implements HarnessPort {
  read: string[] = [];
  live: Sess[] = [];
  steer = true;
  opening = 0;
  async start(spec: SessionSpec) {
    if (this.opening) await Bun.sleep(this.opening);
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
  async send(text: string, mode: "turn" | "steer" = "turn", _i?: unknown, _f?: unknown, inputId?: string) {
    if (mode === "turn") this.turn = true;
    this.a.read.push(text);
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
const home = (a: Agent) => createRunner(core, { harness: a, newId: () => ID, parkIdleMs: 0 });
async function open(a: Agent) {
  const r = home(a);
  await r.openTask({ persona: "p1", title: "Login page", brief: "Fix the login page", harness: "claude-code", place: { kind: "none" } });
  await r.whenStarted(ID);
  return r;
}
const report = (state: string) => core.call("report_to_main", { state, summary: `It is ${state}.`, evidence: [] }, ID);
const att = () => core.tasks.get(ID)!.attention;
/** Its turn ends, with what it reported in it. */
async function ends(a: Agent, state?: string) {
  if (state) await report(state);
  a.last.end();
  await settle();
}
const reminders = (a: Agent) => a.read.filter((x) => /^Report status via report_to_main/.test(x)).length;
const inputs = () => core.events.filter((e) => e.kind === "task_event" && (e.body as Bodies["task_event"]).role === "user").map((e) => (e.body as Bodies["task_event"]).raw as { cause?: string; held?: string; delivered?: string });
const say = (r: Runner, text: string, cause: TurnCause, o: { asksNothing?: boolean; keep?: boolean } = {}) =>
  cause === "person" ? r.send(ID, text, undefined, "user", undefined, undefined, { cause }) : r.send(ID, text, undefined, "ducter", undefined, undefined, { cause, ...o });

describe("the rules, alone", () => {
  const held = (cause: TurnCause, f: DoorFacts) => heldAtDoor(cause, f);
  const all: DoorFacts = { stopped: "stop", part: true, unread: true, finished: true, asksNothing: true };
  test("nothing of the person's is ever held, whatever stands", () => {
    for (const c of TURN_CAUSES.filter(isTheirs)) expect(held(c, all)).toBeUndefined();
    expect(TURN_CAUSES.filter(isTheirs)).toEqual(["person", "answer", "compact"]);
  });
  test("with nothing standing, every cause starts", () => {
    for (const c of TURN_CAUSES) expect(held(c, {})).toBeUndefined();
  });
  test("each cause against each fact alone", () => {
    const one = (f: DoorFacts, why: HeldWhy) => TURN_CAUSES.filter((c) => held(c, f) === why);
    const own = TURN_CAUSES.filter((c) => !isTheirs(c));
    expect(one({ stopped: "stop" }, "stop")).toEqual(own);
    expect(one({ stopped: "left" }, "left")).toEqual(own);
    expect(one({ part: true }, "stop")).toEqual(["news", "next"]);
    expect(one({ unread: true }, "unread")).toEqual(own.filter((c) => c !== "brief"));
    expect(one({ finished: true }, "said_done")).toEqual(["nudge"]);
    expect(TURN_CAUSES.filter((c) => held(c, { finished: true, asksNothing: true }) === "asks_nothing")).toEqual(["news"]);
    for (const c of TURN_CAUSES) expect(held(c, { asksNothing: true })).toBeUndefined(); // unfinished work hears it
  });
});

describe("the person's Stop", () => {
  test("a home that restarts, a computer or a process that comes back: nothing starts; their next word does, and it hears it was cut off", async () => {
    const a = new Agent();
    let r = await open(a);
    await r.interrupt(ID);
    await settle();
    core.tasks.setState(ID, "working", "hot"); // the card a home left behind that went before it could say so
    await r.dispose();
    r = home(a);
    await settle();
    expect([a.live.length, a.read.length, att()]).toEqual([1, 1, "blocked"]);
    expect(r.atDoor!(ID, "goes_on")).toBe("stop");
    await say(r, "W1", "person");
    await settle();
    expect(a.read.at(-1)).toContain("W1");
    expect(r.atDoor!(ID, "goes_on")).toBeUndefined();
    await r.dispose();
  });

  test("it comes while the session is being opened again: no turn starts there, and the next words say what was cut off", async () => {
    const a = new Agent();
    let r = await open(a);
    await settle();
    await r.dispose();
    a.opening = 60;
    r = home(a);
    await Bun.sleep(25); // its session is opening
    const stop = r.interrupt(ID);
    await waitFor(() => a.live.length === 2, "opened");
    await stop;
    await settle();
    expect([a.read.length, a.last.turn, att()]).toEqual([1, false, "blocked"]);
    await say(r, "W1", "person");
    await settle();
    expect(a.read).toHaveLength(2);
    expect(a.read[1]).toMatch(/cut off[\s\S]*W1/);
    await r.dispose();
  });

  test("with no Stop, a home that restarts goes on, and says why", async () => {
    const a = new Agent();
    let r = await open(a);
    await settle();
    await r.dispose();
    r = home(a);
    await waitFor(() => a.read.length === 2, "it goes on");
    expect([att(), inputs().at(-1)!.cause]).toEqual(["working", "goes_on"]);
    await r.dispose();
  });

  test("the partner's own idea doesn't lift it, and is given back; the person's words it passes on do", async () => {
    const a = new Agent();
    const r = await open(a);
    await r.interrupt(ID);
    await settle();
    const idea = (cause: TurnCause) => r.send(ID, cause, undefined, "partner", undefined, undefined, { cause, conversation: true });
    await expect(idea("partner")).rejects.toThrow("stopped by the user");
    expect(a.read).toHaveLength(1);
    await idea("person");
    expect(a.read).toHaveLength(2);
    await r.dispose();
  });

  test("a part of it stopped (its rounds, its goal): news waits, what it waited for doesn't", async () => {
    const a = new Agent();
    const r = await open(a);
    await ends(a, "progress");
    core.stoppedByThem = () => true;
    await expect(say(r, "NEWS", "news", { keep: false })).rejects.toThrow("stopped by the user");
    expect(a.read).toHaveLength(1);
    await say(r, "RESULT", "result");
    expect(a.read.at(-1)).toContain("RESULT");
    await r.dispose();
  });

  test("paused after stopping again and again: the same, by the same door", async () => {
    const a = new Agent();
    const r = await open(a);
    await ends(a, "progress");
    let paused = true;
    core.stalls = { paused: () => paused, asked: () => void (paused = false) };
    await expect(say(r, "NEWS", "news", { keep: false })).rejects.toThrow("after several turns without a report");
    expect(await say(r, "RESULT", "result")).toEqual({ delivered: "queued" });
    expect([a.read.length, r.atDoor!(ID, "result")]).toEqual([1, "left"]);
    core.stalls.asked(ID);
    await say(r, "W1", "person");
    expect(a.read).toHaveLength(2);
    expect(a.read[1]).toMatch(/RESULT[\s\S]*W1/);
    await r.dispose();
  });
});

describe("a word of theirs that waits", () => {
  for (const steer of [true, false])
    test(`goes in the turn that starts, with what Ducter said before it ahead (${steer ? "takes" : "doesn't take"} words mid-turn)`, async () => {
      const a = new Agent();
      a.steer = steer;
      const r = await open(a);
      await ends(a, "progress");
      await r.dispose();
      const r2 = home(a);
      await settle();
      a.opening = 20; // both are given while its session opens
      const sent = [say(r2, "NEWS", "news"), say(r2, "W1", "person")];
      await Promise.all(sent);
      await settle();
      expect(a.read).toHaveLength(2);
      expect(a.read[1]).toMatch(/NEWS[\s\S]*W1/);
      await r2.dispose();
    });

  test("a home that restarts with one unread: one turn, theirs, that says it was cut off", async () => {
    const a = new Agent();
    let r = await open(a);
    await settle();
    await r.dispose();
    core.log.append({ persona: "p1", stream: `task:${ID}`, origin: "task", kind: "task_event", body: { taskId: ID, role: "user", from: "user", text: "W1", raw: { delivered: "turn", cause: "person", owed: true } } });
    r = home(a);
    await waitFor(() => a.read.some((x) => x.includes("W1")), "their word");
    await settle();
    expect(a.read).toHaveLength(2);
    expect(a.read[1]).toContain("cut off");
    await r.dispose();
  });
});

describe("the reminder to report", () => {
  test("after a report that said done, news alone: no reminder, and the card stands where it stood", async () => {
    const a = new Agent();
    const r = await open(a);
    await ends(a, "done");
    const stood = att();
    expect(["done", "done_claimed"]).toContain(stood);
    await say(r, "PR approved", "news");
    expect(att()).toBe("working");
    const from = core.states(ID).length;
    await ends(a);
    expect([reminders(a), att()]).toEqual([0, stood]);
    expect(core.states(ID).slice(from).some((s) => s.startsWith("blocked"))).toBe(false); // never "stopped" on the way
    await r.dispose();
  });

  test("the same over a restart in the middle of that turn", async () => {
    const a = new Agent();
    let r = await open(a);
    await ends(a, "done");
    await say(r, "PR approved", "news");
    await settle();
    await r.dispose();
    r = home(a);
    await waitFor(() => a.read.length === 3, "goes on");
    await ends(a);
    expect([reminders(a), ["done", "done_claimed"].includes(att())]).toEqual([0, true]);
    await r.dispose();
  });

  const asks: [string, (r: Runner) => Promise<unknown>][] = [
    ["a round of its loop", (r) => say(r, "It's time", "rhythm")],
    ["another task's hand-over", (r) => say(r, "They found this", "handover")],
    ["what it waited for", (r) => say(r, "CI is green", "result")],
    ["its next step", (r) => say(r, "Go on with it", "next")],
    ["the partner's own idea", (r) => say(r, "Also do this", "partner")],
    ["words from a Ducter before there were causes", (r) => (r.send as (...x: unknown[]) => Promise<unknown>)(ID, "OLD", undefined, "partner")],
  ];
  for (const [what, send] of asks)
    test(`${what} after done owes a report`, async () => {
      const a = new Agent();
      const r = await open(a);
      await ends(a, "done");
      await send(r);
      await ends(a);
      expect(reminders(a)).toBe(1);
      await r.dispose();
    });

  for (const [tool, owes] of [["Bash", 1], ["mcp__ducter__task_read", 0]] as const)
    test(`news after done that it used ${tool} for ${owes ? "owes one" : "doesn't"}`, async () => {
      const a = new Agent();
      const r = await open(a);
      await ends(a, "done");
      await say(r, "They ask for a change", "news");
      a.last.emit({ role: "tool", tool: { name: tool, input: "{}", ok: true } } as HarnessEvent);
      await ends(a);
      expect(reminders(a)).toBe(owes);
      await r.dispose();
    });

  test("news after done that it did work for (it saved where it is) owes one too; so does news with no done before it", async () => {
    const a = new Agent();
    const r = await open(a);
    await ends(a, "done");
    await say(r, "They ask for a change", "news");
    await core.call("checkpoint", { text: "Fixed what they asked." }, ID);
    await ends(a);
    expect(reminders(a)).toBe(1);
    await ends(a, "progress");
    await say(r, "PR approved", "news");
    await ends(a);
    expect(reminders(a)).toBe(2);
    await r.dispose();
  });
});

describe("news that asks nothing of finished work", () => {
  test("starts no turn, and goes with the next one, once, over a restart too", async () => {
    const a = new Agent();
    let r = await open(a);
    await ends(a, "done");
    const stood = att();
    const lines = core.events.length;
    expect(await say(r, "PR merged", "news", { asksNothing: true })).toEqual({ delivered: "queued" });
    await settle();
    expect([a.read.length, att(), core.events.length - lines]).toEqual([1, stood, 1]); // one line, the one that is there anyway
    expect(inputs().at(-1)).toMatchObject({ cause: "news", held: "asks_nothing" });
    await r.dispose();
    r = home(a);
    await settle();
    expect(a.read).toHaveLength(1);
    await say(r, "W1", "person");
    await settle();
    expect(a.read[1]).toMatch(/PR merged[\s\S]*W1/);
    await ends(a);
    await say(r, "W2", "person");
    await settle();
    expect(a.read[2]).not.toContain("PR merged");
    await r.dispose();
    r = home(a);
    await settle();
    expect(owedFrom(core.events).kept).toEqual([]);
    await r.dispose();
  });

  test("a home from before the door reads it as words to say: late, never lost", async () => {
    const a = new Agent();
    const r = await open(a);
    await ends(a, "done");
    await say(r, "PR merged", "news", { asksNothing: true });
    const { owed, kept } = owedFrom(core.events.map((e) => ((raw) => (raw?.held ? { ...e, body: { ...e.body, raw: { ...raw, held: undefined, cause: undefined } } } : e))((e.body as { raw?: { held?: string } }).raw)) as typeof core.events);
    expect([owed.map((o) => o.text), kept.length]).toEqual([["PR merged"], 0]);
    await r.dispose();
  });

  test("a task that isn't finished hears it, and so does a finished one when it asks something", async () => {
    const a = new Agent();
    const r = await open(a);
    await ends(a, "progress");
    await say(r, "PR merged", "news", { asksNothing: true });
    expect(a.read).toHaveLength(2);
    await ends(a, "done");
    await say(r, "They ask for a change", "news");
    expect(a.read).toHaveLength(3);
    await say(r, "PR merged", "news", { asksNothing: true }); // into the turn that runs: no wake
    expect(a.read).toHaveLength(4);
    await r.dispose();
  });

  test("its turn doesn't get through: it waits on, and is said with the one that does", async () => {
    const a = new Agent();
    const r = await open(a);
    await ends(a, "done");
    await say(r, "PR merged", "news", { asksNothing: true });
    const send = a.last.send;
    a.last.send = async () => {
      throw new Error("refused");
    };
    await r.send(ID, "P1", undefined, "partner", undefined, undefined, { cause: "partner" }).catch(() => {});
    a.last.send = send;
    await say(r, "W1", "person");
    await settle();
    expect(a.read.filter((x) => x.includes("PR merged"))).toHaveLength(1);
    await r.dispose();
  });
});

test("a turn never starts without its cause on its line, whoever opens it", async () => {
  const a = new Agent();
  const r = await open(a);
  a.last.emit({ role: "system", text: "turn failed", turnEnd: true, raw: { kind: "turn_ended", outcome: "failed", failure: "unknown", reason: "x" } });
  a.last.turn = false;
  await waitFor(() => a.read.length === 2, "told once");
  await ends(a);
  await say(r, "W1", "person");
  await ends(a);
  expect(inputs().filter((x) => x.delivered !== "prefix").map((x) => x.cause)).toEqual(["brief", "failed", "person"]);
  await r.dispose();
});

/** The guard: a new caller that gives none doesn't compile, and one that hides that from the compiler fails here. */
test("every caller gives its cause", () => {
  const root = join(import.meta.dir, "../..");
  const bad: string[] = [];
  let seen = 0;
  for (const pkg of ["core", "partner", "runner", "cli"])
    for (const f of readdirSync(join(root, pkg, "src"), { recursive: true }) as string[]) {
      if (!f.endsWith(".ts") || f === "browser/live.ts") continue; // there `r` is a browser on another computer
      const text = readFileSync(join(root, pkg, "src", f), "utf8");
      if (!/\.send\(|sendTurn\(/.test(text)) continue;
      const file = ts.createSourceFile(f, text, ts.ScriptTarget.Latest, true);
      const visit = (n: ts.Node): void => {
        if (ts.isCallExpression(n)) {
          const callee = n.expression;
          const at = `${pkg}/src/${f}:${file.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
          const who = ts.isPropertyAccessExpression(callee) && callee.name.text === "send" ? callee.expression.getText() : "";
          // A task's runner, by any of the names it goes by.
          if (/(^|\.)(runner|r)(\?\.\(\)|\(\))?$/.test(who.replace(/[!?]$/, "")) && n.arguments.length > 1 && !ts.isStringLiteral(n.arguments[0]!)) {
            seen++;
            if (!n.arguments[6] || !/cause/.test(n.arguments[6].getText())) bad.push(at);
          }
          if (ts.isIdentifier(callee) && callee.text === "sendTurn") {
            seen++;
            const c = n.arguments[3]?.getText() ?? "";
            if (!/cause/i.test(c) && !(TURN_CAUSES as readonly string[]).includes(c.replaceAll('"', ""))) bad.push(at);
          }
        }
        ts.forEachChild(n, visit);
      };
      visit(file);
    }
  expect(bad).toEqual([]);
  expect(seen).toBeGreaterThan(45);
  // And one place gives a session its words: whatever opens a turn goes through it.
  const runner = readFileSync(join(root, "runner/src/runner.ts"), "utf8");
  expect(runner.match(/\bs\.send\(|session!?\.send\(/g)).toHaveLength(1);
  expect(runner.match(/deliver\(t, [^\n]*"turn"/g)).toHaveLength(1);
});
