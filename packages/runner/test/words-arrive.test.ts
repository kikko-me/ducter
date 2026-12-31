// D1155 (design/focus-window-states.md, "Words sent to a task"): words sent to a task arrive, once and
// in order, or their sender is told once. Each way they used to be lost, then all of them at random.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies, LogEvent } from "@ducter/protocol";
import { openLinkStore } from "@ducter/protocol/src/link-store.ts";
import { heardError, NotNowError, SessionGoneError, UnansweredError, UnclosedError, type HarnessEvent, type HarnessPort, type HarnessSession, type SessionLinks, type SessionSpec, type WorkerLink, type WorkerSessionFrame } from "@ducter/protocol/src/internal.ts";
import { createRunner, createWorkerHost, registerTaskTools } from "../src/index.ts";
import { MAYBE_HAD, owedFrom } from "../src/owed.ts";
import { DeviceOfflineError } from "../src/remote.ts";
import { createSessionLink } from "../src/session-link.ts";
import { createFakeCore, stopAfterRestart, waitFor, type FakeCore } from "./fake-core.ts";

let dir: string;
let core: FakeCore;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ducter-words-"));
  core = fake(dir);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** The fake core with the real Log's session_links and `has`. */
function fake(at: string): FakeCore {
  const c = createFakeCore(at);
  registerTaskTools(c);
  const read = c.log.read.bind(c.log);
  c.log.read = (o) => {
    const has = (o as { has?: string[] }).has;
    const from = (o as { fromSeq?: number }).fromSeq ?? 0;
    const all = read({ ...o, limit: 1e9 }).filter((e) => e.seq >= from && (!has || has.some((k) => JSON.stringify(e.body).includes(JSON.stringify(k)))));
    return (o as { fromSeq?: number }).fromSeq === undefined && o.limit ? all.slice(-o.limit) : all;
  };
  const rows = new Map<string, any>();
  (c.log as { sessionLinks?: SessionLinks }).sessionLinks = {
    get: (id: string) => rows.get(id),
    put: (r: any) => void rows.set(r.taskId, { ...r }),
    advance: (id: string, key: string, n: number, state: () => unknown, fn?: () => void) => {
      fn?.();
      const r = rows.get(id);
      if (r?.key === key) (r.n = n), (r.state = state());
    },
    drop: (id: string, key: string) => void (rows.get(id)?.key === key && rows.delete(id)),
    list: () => [...rows.values()],
  } as unknown as SessionLinks;
  return c;
}

type Ends = "succeeds" | "fails" | "times out";
/**
 * An agent with a memory of its own per session id: `read` is every input its model saw, in order.
 * A turn's words are read as it starts; words into a turn are read at its next step (or its end).
 */
class Agent implements HarnessPort {
  /** The commit of its work that runs now (D1159), and what went wrong with it: a turn begun meanwhile, or one it began in. */
  commit?: (how: Ends) => void;
  wrong: string[] = [];
  openings = 0;
  /** What git does on the person's tap, until `commit` ends it. */
  integrate = (): Promise<{ ok: boolean; message: string; ref?: string }> => {
    if (this.yours) this.wrong.push("a commit began while the person has it");
    const last = this.live.at(-1);
    if ((last?.state === "live" && last.turn) || this.openings) this.wrong.push("a commit began in a turn, or as a session opened");
    return new Promise((ok, no) => {
      const mine = (how: Ends) => {
        if (this.commit === mine) this.commit = undefined;
        how === "times out" ? no(new Error("no answer to openPr in 300 s")) : ok(how === "succeeds" ? { ok: true, message: "Opened a draft PR.", ref: "https://github.com/me/repo/pull/7" } : { ok: false, message: "The commit was refused." });
      };
      this.commit = mine;
    });
  };
  /** D1161: the person has its session in their terminal. */
  yours = false;
  read: string[] = [];
  live: Sess[] = [];
  specs: SessionSpec[] = [];
  n = 0;
  steer = true;
  /** The next send takes the words and never answers. */
  hang = false;
  /** Its model reads a turn's words only at its next step, as a real one does (else at once). */
  slow = false;
  /** It says which words it read, by their id or only as "words" (pi) (an ACP agent doesn't: its first output shows it). */
  echo: boolean | "words" = true;
  /** A Stop gives back what it hasn't read of a turn (else it reads it first). */
  drops = false;
  /** This many sessions from now end by themselves as they have opened. */
  stillborn = 0;
  /** This many sends from now meet a process that dies of them, unread. */
  dies = 0;
  missing = false;
  /** It says how a turn ended (an ACP agent before D1155 didn't). */
  outcomes = true;
  /** The next Stop doesn't reach it. */
  unreachable = false;
  /** The next words into a turn never get there, and nobody says so. */
  loses = false;
  /** How long a session takes to open. */
  opening = 0;
  /** This many opens of a session it had are refused: another process still has it (Codex). */
  held = 0;
  homes = 0;
  /** Its processes are there until this is over (a real one takes about ten seconds to close). */
  closing?: Promise<void>;
  /** How long each of its events takes to be heard. */
  lag = 0;
  async start(spec: SessionSpec): Promise<HarnessSession> {
    if (this.missing) throw new Error("harness pi is not installed");
    this.specs.push(spec);
    if (spec.resumeSessionId && this.held > 0) {
      this.held--;
      throw new Error(`codex thread/resume failed: thread ${spec.resumeSessionId} already has an active writer`);
    }
    const home = this.homes;
    if (this.commit) this.wrong.push("a session opened during a commit");
    if (this.yours) this.wrong.push("a session opened while the person has it");
    this.openings++;
    if (this.opening) await Bun.sleep(this.opening);
    if (this.homes === home) this.openings--;
    if (this.homes !== home) await new Promise(() => {}); // the home that asked is gone
    const s = new Sess(this, spec.resumeSessionId ?? `native-${++this.n}`);
    this.live.push(s);
    if (this.stillborn > 0) this.stillborn--, setTimeout(() => s.exit(), 1);
    return s;
  }
  async available() {
    return [];
  }
  get last() {
    return this.live.at(-1)!;
  }
}
class Sess implements HarnessSession {
  turn = false;
  waiting: { text: string; id?: string }[] = [];
  state: "live" | "ended" | "mute" = "live";
  private buf: HarnessEvent[] = [];
  private reading = 0;
  private wake?: () => void;
  constructor(
    private a: Agent,
    readonly id: string,
  ) {}
  get canSteer() {
    return this.a.steer;
  }
  busy = () => this.turn;
  gone = async () => this.state !== "live";
  async send(text: string, mode: "turn" | "steer" = "turn", _i?: unknown, _f?: unknown, inputId?: string) {
    if (this.a.dies > 0 && this.state === "live") this.a.dies--, this.exit();
    if (this.state !== "live") throw new SessionGoneError("prompt rejected: runtime exited");
    if (mode === "steer" && !(this.turn && this.a.steer)) throw new NotNowError("steer rejected: no active turn");
    if (mode === "turn") {
      if (this.turn) throw new Error("prompt rejected: busy");
      if (this.a.commit) this.a.wrong.push(`a turn began during a commit: ${text.slice(0, 80)}`);
      this.turn = true;
      this.opening = { text, ...(inputId ? { id: inputId } : {}) };
      if (!this.a.slow) this.begin();
    } else if (this.a.loses) {
      this.a.loses = false;
      await new Promise(() => {});
    } else this.waiting.push({ text, ...(inputId ? { id: inputId } : {}) });
    if (this.a.hang) {
      this.a.hang = false;
      await new Promise(() => {});
    }
    return { behind: this.buf.length + this.reading };
  }
  private opening?: { text: string; id?: string };
  begin() {
    const w = this.opening;
    if (!w || this.state !== "live") return;
    this.opening = undefined;
    this.a.read.push(w.text);
    if (this.a.echo) this.emit({ role: "system", raw: { kind: "user_echo", input: w.text, ...(w.id && this.a.echo !== "words" ? { inputId: w.id } : {}) } });
    this.emit({ role: "assistant", text: "On it." });
  }
  /** Its model's next step: it reads what came meanwhile. */
  step() {
    if (this.state !== "live") return;
    this.begin();
    for (const w of this.waiting.splice(0)) {
      this.a.read.push(w.text);
      this.emit({ role: "system", raw: { kind: "user_echo", input: w.text, ...(w.id && this.a.echo !== "words" ? { inputId: w.id } : {}) } });
    }
  }
  end(outcome = "completed") {
    if (this.state !== "live" || !this.turn) return;
    this.step();
    this.turn = false;
    this.emit({ role: "system", text: `turn ${outcome}`, turnEnd: true, raw: { kind: "turn_ended", ...(this.a.outcomes ? { outcome } : {}) } });
  }
  /** A turn nobody asked for: a background job of its own ended. */
  own() {
    if (this.state !== "live" || this.turn) return false;
    this.turn = true;
    this.emit({ role: "assistant", text: "The build ended; carrying on." });
    return true;
  }
  /** Its process ends and says so. */
  exit(how = "harness exited (code 1)") {
    if (this.state === "live") this.emit({ role: "system", text: how, raw: { kind: "exited" } });
    this.state = "ended";
    this.turn = false;
    this.wake?.();
  }
  /** Its process is gone and its stream never says so (the 177 refusals in a row). */
  vanish() {
    if (this.state === "live") this.state = "mute";
  }
  async interrupt() {
    if (this.a.unreachable) {
      this.a.unreachable = false;
      throw new Error("vps is not connected");
    }
    if (this.state !== "live") throw new SessionGoneError("no such session");
    if (this.a.drops && this.turn) for (const w of this.waiting.splice(0)) this.emit({ role: "system", raw: { kind: "input_dropped", reason: "aborted", inputId: w.id } });
    this.end("aborted");
  }
  async close() {
    if (this.a.closing) await this.a.closing;
    this.state = "ended";
    this.wake?.();
  }
  emit(e: HarnessEvent) {
    this.buf.push(e);
    this.wake?.();
  }
  async *events() {
    for (;;) {
      while (this.buf.length) {
        this.reading = 1;
        if (this.a.lag) await Bun.sleep(this.a.lag);
        yield this.buf.shift()!;
        this.reading = 0;
      }
      if (this.state === "ended") return;
      await new Promise<void>((r) => (this.wake = r));
    }
  }
}

const ID = "tsk01155";
const steps = () => core.events.filter((e) => e.kind === "task_event") as LogEvent<"task_event">[];
const failures = () => steps().filter((e) => /^delivery failed/.test(e.body.text ?? ""));
const heard = (a: Agent, w: string) => a.read.filter((x) => x.includes(w));
/** A home on that Log. Its process is gone once it is disposed: it writes nothing after that. */
function home(...a: [Parameters<typeof createRunner>[1]]) {
  let on = true;
  const real = core;
  const log = Object.assign(Object.create(real.log), { append: (e: never) => (on ? real.log.append(e) : { ...(e as object), seq: -1, ts: "" }) });
  const tasks = Object.assign(Object.create(real.tasks), { setState: (...x: Parameters<FakeCore["tasks"]["setState"]>) => (on ? real.tasks.setState(...x) : undefined) });
  const r = createRunner(Object.assign(Object.create(real), { log, tasks }), ...a);
  const dispose = r.dispose.bind(r);
  r.dispose = async () => (await dispose(), void (on = false));
  return r;
}
async function open(agent: Agent, o: object = {}) {
  const runner = home( { harness: agent, newId: () => ID, parkIdleMs: 0, integrate: agent.integrate, ...o });
  await runner.openTask({ persona: "p1", title: "t", brief: "b", place: { kind: "none" } });
  await runner.whenStarted(ID);
  return runner;
}
/** Its turn ends, and the one asking for its report. */
async function rest(a: Agent) {
  for (let i = 0; i < 3; i++) a.last.end(), await Bun.sleep(8);
}
/** Another home on the same Log, the first one gone. */
async function restart(old: ReturnType<typeof createRunner>, agent: Agent, o: object = {}) {
  await old.dispose();
  agent.homes++;
  agent.commit = undefined; // its git went with it
  agent.openings = 0;
  return home( { harness: agent, newId: () => "never", parkIdleMs: 0, integrate: agent.integrate, ...o });
}

describe("a session that is gone is noticed", () => {
  test("the words that meet it open it again by its id, once; the next ones go straight there", async () => {
    const a = new Agent();
    const r = await open(a);
    await rest(a);
    a.last.vanish();
    expect(await r.send(ID, "W1", undefined, "partner")).toEqual({ delivered: "prompted" });
    expect(a.specs.map((s) => s.resumeSessionId)).toEqual([undefined, "native-1"]);
    a.last.end();
    await r.send(ID, "W2", undefined, "user");
    a.last.step(); // it may have gone into the turn that asks for its report
    expect(a.specs).toHaveLength(2);
    expect([heard(a, "W1").length, heard(a, "W2").length, failures().length]).toEqual([1, 1, 0]);
    await r.dispose();
  });

  test("words into a turn that is gone: said in the session opened again, which hears it was cut off", async () => {
    const a = new Agent();
    const r = await open(a);
    a.last.vanish(); // mid-turn
    await r.send(ID, "W1", undefined, "user");
    expect(a.specs[1]!.resumeSessionId).toBe("native-1");
    expect(a.last.turn).toBe(true);
    expect(heard(a, "W1")).toHaveLength(1);
    expect(heard(a, "W1")[0]).toContain("Your process ended in the middle of the work");
    await r.dispose();
  });

  test("an id the agent no longer knows: a new session from the brief and saved progress, with the words", async () => {
    const a = new Agent();
    const r = await open(a);
    await rest(a);
    a.last.vanish();
    const start = a.start.bind(a);
    a.start = async (spec) => {
      if (spec.resumeSessionId === "native-1") throw new Error("No conversation found with session ID");
      return start(spec);
    };
    await r.send(ID, "W1", undefined, "user");
    expect(r.sessionId(ID)).toBe("native-2");
    expect(heard(a, "W1")).toHaveLength(1);
    await r.dispose();
  });

  test("gone again at once: no loop, and one line however often it is tried; then all of it arrives", async () => {
    const a = new Agent();
    const r = await open(a);
    await rest(a);
    a.last.vanish();
    a.missing = true;
    for (const w of ["W1", "W2", "W3"]) expect(await r.send(ID, w, undefined, "user")).toEqual({ delivered: "queued" });
    await expect(r.send(ID, "P1", undefined, "partner")).rejects.toThrow("not installed");
    expect(failures()).toHaveLength(1);
    a.missing = false;
    await r.send(ID, "W4", undefined, "user");
    const all = a.read.join("\n");
    expect(["W1", "W2", "W3", "W4"].map((w) => all.split(w).length - 1)).toEqual([1, 1, 1, 1]);
    expect(all).not.toContain("P1"); // its sender has it back
    expect(all.indexOf("W1")).toBeLessThan(all.indexOf("W4"));
    a.last.end();
    await waitFor(() => core.tasks.get(ID)?.attention === "blocked", "its card no longer says it couldn't carry on");
    await r.dispose();
  });

  test("a Stop on a session that is gone stops waiting for it", async () => {
    const a = new Agent();
    const r = await open(a);
    a.last.vanish();
    a.last.interrupt = async () => {
      throw new SessionGoneError("no such session");
    };
    await r.interrupt(ID);
    expect(core.tasks.get(ID)).toMatchObject({ attention: "blocked", residency: "parked" });
    await r.send(ID, "W1", undefined, "user");
    expect(heard(a, "W1")).toHaveLength(1);
    await r.dispose();
  });
});

describe("a session that ends in the middle of a turn", () => {
  test("says nothing of why: taken up again, once", async () => {
    const a = new Agent();
    const r = await open(a);
    await a.last.close();
    await waitFor(() => a.live.length === 2 && a.last.turn, "resumed");
    await a.last.close();
    await waitFor(() => core.tasks.get(ID)?.attention === "failed", "said so");
    expect(a.live).toHaveLength(2);
    await r.dispose();
  });

  test("in a turn it began by itself: taken up again; between turns, stopped or parked: not", async () => {
    const a = new Agent();
    const r = await open(a);
    await rest(a);
    core.tasks.setState(ID, "working", "hot");
    a.last.own();
    await Bun.sleep(5);
    await a.last.close();
    await waitFor(() => a.live.length === 2 && a.last.turn, "resumed");
    a.last.end();
    await rest(a);
    core.tasks.setState(ID, "working", "hot"); // it rests on something of its own
    await a.last.close();
    await waitFor(() => core.tasks.get(ID)?.residency === "parked", "parked");
    await Bun.sleep(20);
    expect(a.live).toHaveLength(2);
    await r.send(ID, "W1", undefined, "user");
    a.last.interrupt = async () => {};
    await r.interrupt(ID);
    await a.last.close();
    await Bun.sleep(20);
    expect(a.live).toHaveLength(3);
    expect(core.tasks.get(ID)?.attention).toBe("blocked");
    await r.dispose();
  });

  test("just as the person stops or cancels it: nothing is left running", async () => {
    for (const how of ["interrupt", "drop"] as const) {
      core = fake(dir);
      const a = new Agent();
      const r = await open(a);
      const start = a.start.bind(a);
      a.start = async (spec) => (await Bun.sleep(10), start(spec));
      void a.last.close();
      await r[how](ID);
      await Bun.sleep(40);
      expect(a.last.turn && a.last.state === "live").toBe(false);
      expect(core.tasks.get(ID)?.attention).toBe(how === "drop" ? "dropped" : "blocked");
      await r.dispose();
    }
  });

  test("while the home was away: taken up again when it is back", async () => {
    const a = new Agent();
    const w = await there(a);
    w.drop();
    a.last.exit("harness exited (code 0)");
    await w.restart();
    await waitFor(() => a.live.length === 2 && a.last.turn, "resumed");
    expect(core.tasks.get(ID)?.attention).toBe("working");
    await w.close();
  });
});

test("words on their way as the home restarts, then given back by a Stop: the next home knows them, and they are said later", async () => {
  const a = new Agent();
  a.drops = true;
  const w = await there(a);
  const send = a.last.send.bind(a.last);
  a.last.send = async (...x) => {
    const got = await send(...x);
    await Bun.sleep(30); // taken, and the home is gone before it hears so
    return got;
  };
  void w.runner().send(ID, "W1", undefined, "user", "c1").catch(() => {});
  await waitFor(() => a.last.waiting.length === 1, "taken");
  await w.restart();
  await waitFor(() => steps().some((e) => (e.body.raw as { attached?: object })?.attached), "taken up");
  await Bun.sleep(30);
  await w.runner().interrupt(ID);
  await Bun.sleep(30);
  expect(heard(a, "W1")).toEqual([]);
  await w.runner().send(ID, "W2", undefined, "user", "c2");
  for (let i = 0; i < 20 && !heard(a, "W1").length; i++) a.last.end(), await Bun.sleep(5);
  expect([heard(a, "W1").length, heard(a, "W2").length]).toEqual([1, 1]);
  await w.close();
});

test("a task cancelled while its computer is away: its session there ends when the link is back, after a restart of the home too", async () => {
  for (const restarts of [false, true]) {
    core = fake(dir);
    const a = new Agent();
    const w = await there(a);
    w.drop();
    await Bun.sleep(40); // past its grace
    await w.runner().drop(ID);
    expect(a.last.state).toBe("live");
    if (restarts) await w.restart(), await Bun.sleep(20), w.orphans();
    else w.rise();
    await waitFor(() => a.last.state === "ended", "ended there");
    expect(a.live).toHaveLength(1);
    await w.close();
  }
});

describe("the person's words sent while their task is still starting", () => {
  for (const mode of [undefined, "queue"] as const)
    test(`a home that stops then has them on its Log, and the next one says them once (${mode ?? "at once"})`, async () => {
      const a = new Agent();
      a.opening = 60;
      const r = home( { harness: a, newId: () => ID, parkIdleMs: 0 });
      void r.openTask({ persona: "p1", title: "t", brief: "b", place: { kind: "none" } }).catch(() => {});
      await waitFor(() => a.specs.length === 1, "opening");
      const got = r.send(ID, "W1", mode, "user", "c1").catch((e: Error) => e.message);
      a.opening = 0;
      const r2 = await restart(r, a);
      expect(steps().filter((e) => (e.body as { clientId?: string }).clientId === "c1")).toHaveLength(1);
      for (let i = 0; i < 40 && !heard(a, "W1").length; i++) await Bun.sleep(10), a.live.length && a.last.end();
      expect(heard(a, "W1")).toHaveLength(1);
      expect(await Promise.race([got, Bun.sleep(200)])).not.toBe("Ducter is stopping");
      await r2.dispose();
    });

  test("what they held before a restart goes before what they say while the next home takes it up", async () => {
    const a = new Agent();
    a.steer = false;
    const r = await open(a);
    expect(await r.send(ID, "W1", undefined, "user", "c1")).toEqual({ delivered: "queued" });
    const r2 = await restart(r, a);
    await r2.send(ID, "W2", undefined, "user", "c2");
    await rest(a);
    const all = a.read.join("\n");
    expect(all.match(/W[12]/g)).toEqual(["W1", "W2"]);
    expect(core.tasks.get(ID)?.held ?? []).toEqual([]);
    await r2.dispose();
  });

  test("a command of theirs isn't words: refused by a home that stops, never said to the agent as text", async () => {
    const a = new Agent();
    a.opening = 60;
    const r = home( { harness: a, newId: () => ID, parkIdleMs: 0 });
    void r.openTask({ persona: "p1", title: "t", brief: "b", place: { kind: "none" }, harness: "claude-code" }).catch(() => {});
    await waitFor(() => a.specs.length === 1, "opening");
    void r.send(ID, "/compact", undefined, "user", "c1").catch(() => {});
    await Bun.sleep(5);
    expect(steps().filter((e) => e.body.text === "/compact")).toHaveLength(0);
    await r.dispose();
  });
});

describe("what was accepted outlives the session and the home", () => {
  test("words the agent took into its turn and never read are said to the next session, once", async () => {
    const a = new Agent();
    const r = await open(a);
    await r.send(ID, "W1", undefined, "user");
    await r.send(ID, "W2", undefined, "partner");
    expect(a.last.waiting).toHaveLength(2); // in the agent's hands
    a.last.exit(); // before its next step
    await waitFor(() => a.live.length === 2 && a.last.waiting.length + heard(a, "W").length === 2, "said again");
    a.last.end();
    expect([heard(a, "W1").length, heard(a, "W2").length]).toEqual([1, 1]);
    expect(heard(a, "W1")[0]).toContain(MAYBE_HAD);
    await r.dispose();
  });

  test("words it did read are not said again", async () => {
    const a = new Agent();
    const r = await open(a);
    await r.send(ID, "W1", undefined, "user");
    a.last.step();
    await waitFor(() => steps().some((e) => (e.body.raw as { read?: number[] })?.read), "read");
    a.last.exit();
    await waitFor(() => a.live.length === 2, "resumed");
    await Bun.sleep(20);
    a.last.end();
    expect(heard(a, "W1")).toHaveLength(1);
    await r.dispose();
  });

  test("words waiting for a Stop when the home restarts, whole however long they are", async () => {
    const a = new Agent();
    const r = await open(a);
    a.last.interrupt = async () => {}; // its end never comes
    await r.interrupt(ID);
    const long = `W1 ${"x".repeat(40_000)} END`;
    expect(await r.send(ID, long, undefined, "user", "c1")).toEqual({ delivered: "queued" });
    const r2 = await restart(r, a);
    await waitFor(() => heard(a, "W1").length || a.last.waiting.length, "sent after the restart");
    a.last.end();
    expect(heard(a, "W1")).toHaveLength(1);
    expect(heard(a, "W1")[0]).toContain(long);
    await r2.dispose();
  });

  test("a home that stops between the agent taking the words and writing it down asks again, and the agent is told", async () => {
    const a = new Agent();
    a.echo = false;
    const r = await open(a);
    await rest(a);
    a.hang = true;
    void r.send(ID, "W1", undefined, "user").catch(() => {});
    await waitFor(() => heard(a, "W1").length === 1, "taken");
    const r2 = await restart(r, a);
    await waitFor(() => heard(a, "W1").length + a.last.waiting.length === 2, "asked again");
    a.last.end();
    expect(heard(a, "W1")[1]).toContain(MAYBE_HAD); // the one case where once can't be promised here
    await r2.dispose();
  });

  test("words the agent gives back when its turn is stopped are the next turn", async () => {
    const a = new Agent();
    const r = await open(a);
    await r.send(ID, "W1", undefined, "user");
    const [w] = a.last.waiting.splice(0);
    a.last.end("aborted");
    a.last.emit({ role: "system", raw: { kind: "input_dropped", reason: "turn_interrupted", inputId: w!.id } });
    await waitFor(() => heard(a, "W1").length === 1, "said again");
    await r.dispose();
  });

  test("a cancelled task hears nothing more, after a restart either", async () => {
    const a = new Agent();
    const r = await open(a);
    a.last.interrupt = async () => {};
    await r.interrupt(ID);
    await r.send(ID, "W1", undefined, "user");
    await r.drop(ID);
    const r2 = await restart(r, a);
    await r2.undrop!(ID).catch(() => {});
    await Bun.sleep(20);
    expect(heard(a, "W1")).toEqual([]);
    await r2.dispose();
  });
});

// ---------- a computer with a link that drops, its sessions kept (D1100), the real host, journal and ledger ----------

function computer(agent: Agent, at: string) {
  let up: ((f: any) => void) | undefined; // the home's end of the socket
  const store = openLinkStore(join(at, "link.db"), { boot: crypto.randomUUID() });
  const slink = createSessionLink({ store, overflow() {} });
  const host = createWorkerHost({ dataDir: join(at, "worker"), harness: agent, mainBase: "http://127.0.0.1:1", deviceToken: "t", extraOps: { merge: agent.integrate, openPr: agent.integrate }, journalLast: (k: string) => store.journal.last(k), send: (f: object) => slink.say(f) } as never);
  /** What core/src/workers.ts does for one worker, by one home. */
  function home() {
    const subs = new Map<string, { fn: (f: WorkerSessionFrame) => void; n: number }>();
    const asked = new Map<string, { req: any; ok(v: unknown): void; no(e: Error): void }>();
    const back = new Set<() => void>();
    const boot = crypto.randomUUID();
    let known = false;
    let n = 0;
    let on = false;
    const ask = (req: any) => queueMicrotask(() => on && void slink.request(req, (f) => host.handle(f as never)));
    const hear = (f: any) => {
      if (f.t === "res") {
        const p = asked.get(f.id);
        slink.heard({ t: "got", id: f.id });
        asked.delete(f.id);
        return f.ok ? p?.ok(f.result) : p?.no(f.interrupted ? new DeviceOfflineError("vps") : heardError(f));
      }
      const s = subs.get(f.key);
      if (!s || f.n <= s.n) return;
      s.n = f.n;
      s.fn(f);
    };
    const link: WorkerLink = {
      id: "w1",
      name: "vps",
      online: () => on,
      numbered: () => true,
      call: ((op: string, args: unknown, _ms?: number, once?: string) => {
        if (!on) return Promise.reject(new DeviceOfflineError("vps"));
        const id = once ?? `${boot}:${++n}`;
        return new Promise((ok, no) => {
          const req = { t: "req", id, op, args };
          asked.set(id, { req, ok, no });
          ask(req);
        });
      }) as WorkerLink["call"],
      onSession(key, fn, from = 0) {
        subs.set(key, { fn, n: from });
        if (on) slink.heard({ t: "from", key, n: from });
        return () => subs.get(key)?.fn === fn && subs.delete(key);
      },
      ack: (key, k) => void (on && slink.heard({ t: "ack", key, n: k })),
      onOnline: (fn) => (back.add(fn), () => back.delete(fn)),
    };
    const h = {
      link,
      drop() {
        if (!on) return;
        on = false;
        up = undefined;
        slink.down();
        for (const [key, s] of subs) s.fn({ t: "away", key } as WorkerSessionFrame);
      },
      rise() {
        if (on) return;
        on = true;
        up = hear;
        slink.up((f) => void queueMicrotask(() => up === hear && hear(f)));
        for (const [key, s] of subs) s.fn({ t: "back", key } as WorkerSessionFrame), slink.heard({ t: "from", key, n: s.n });
        if (known) h.orphans();
        known = true;
        for (const p of asked.values()) ask(p.req); // under the same id
        for (const fn of [...back]) fn();
      },
      /** D778: a session no task here listens for is nobody's (a home just started waits first, D1100). */
      orphans() {
        for (const key of host.held()) if (!subs.has(key)) void slink.request({ t: "req", id: `orphan:${key}`, op: "close", args: { key } }, (f) => host.handle(f as never));
      },
      gone() {
        on = false;
        if (up === hear) (up = undefined), slink.down();
        subs.clear(), asked.clear(), back.clear();
      },
    };
    h.rise();
    return h;
  }
  return { home, close: async () => ((agent.lag = 0), await host.closeAll(), await Bun.sleep(30), store.close()) };
}

async function there(agent: Agent, more: object = {}) {
  const pc = computer(agent, dir);
  let h = pc.home();
  core.workers = { link: (d) => (d === "vps" || d === "w1" ? h.link : undefined), list: () => [] };
  const taps = new WeakSet<object>();
  const link = core.workers.link;
  core.workers.link = (d) => {
    const l = link(d) as (WorkerLink & { call: (...x: unknown[]) => Promise<unknown> }) | undefined;
    if (l && !taps.has(l)) {
      taps.add(l);
      const call = l.call;
      // The task here has no repository: the worker is told the folder it works in as one.
      const cwd = () => agent.specs.at(-1)?.cwd ?? "";
      l.call = ((op: string, a: object, ...x: unknown[]) => call(op, op === "merge" || op === "openPr" ? { ...a, place: { kind: "repo", repoPath: cwd(), worktree: cwd() } } : a, ...x)) as never;
    }
    return l;
  };
  const o = { offlineGraceMs: 20, parkIdleMs: 0, integrate: agent.integrate, ...more };
  let r = home( { ...o, newId: () => ID });
  await r.openTask({ persona: "p1", title: "t", brief: "b", place: { kind: "none", device: "vps" } });
  await r.whenStarted(ID);
  return {
    runner: () => r,
    drop: () => h.drop(),
    rise: () => h.rise(),
    orphans: () => h.orphans(),
    async restart() {
      const was = r;
      const old = h;
      old.gone();
      agent.commit = undefined;
      await was.dispose();
      h = pc.home();
      r = home( { ...o, newId: () => "never" });
    },
    async close() {
      await r.dispose();
      h.gone();
      await pc.close();
    },
  };
}

/** A worker's Ducter from before D1155: it says neither which words it took, nor behind what, nor why it refused them. */
function older() {
  const link = core.workers!.link;
  const old = new WeakSet<object>();
  core.workers!.link = (d) => {
    const l = link(d) as WorkerLink & { call: (...x: unknown[]) => Promise<unknown> };
    if (l && !old.has(l)) {
      old.add(l);
      const call = l.call;
      l.call = (async (...x: unknown[]) => {
        const v = await call(...x).catch((err: Error) => {
          throw err instanceof NotNowError ? new Error(err.message) : err;
        });
        if (v && typeof v === "object") for (const k of ["took", "behind", "since", "gone", "taken"]) delete (v as Record<string, unknown>)[k];
        return v;
      }) as never;
    }
    return l;
  };
  core.workers!.link("vps");
}

const places = () => ({ cantStart: async (_: string, p: object) => ({ ...p, computer: "", what: "", line: "x" }), replan: async () => ({ ok: true, place: { kind: "none" } }) }) as never;
const said = (k: string) => steps().flatMap((e) => ((e.body.raw as Record<string, unknown>)?.[k] as number[] | undefined) ?? []);
const seqOf = (w: string) => steps().find((e) => e.body.role === "user" && e.body.text?.includes(w))!.seq;
const KILLED = "harness exited: signal SIGKILL";

describe("the door is asked at home, whatever the worker's version (D1229)", () => {
  for (const old of [false, true])
    test(`${old ? "an older" : "a"} worker: a Stop, its computer away and back, the home restarted: nothing starts; held news goes with their next word, once`, async () => {
      const a = new Agent();
      const w = await there(a);
      if (old) older();
      await w.runner().send(ID, "W0", undefined, "user");
      await core.call("report_to_main", { state: "done", summary: "Done.", evidence: [] }, ID);
      await rest(a);
      expect(await w.runner().send(ID, "MERGED", undefined, "partner", undefined, undefined, { cause: "news", asksNothing: true })).toEqual({ delivered: "queued" });
      a.last.own();
      core.tasks.setState(ID, "working", "hot");
      await Bun.sleep(10);
      await w.runner().interrupt(ID);
      await Bun.sleep(10);
      const turns = a.read.length;
      w.drop();
      a.last.exit(KILLED); // gone while its computer was away
      core.tasks.setState(ID, "working", "hot");
      await Bun.sleep(30);
      w.rise();
      await Bun.sleep(40);
      await w.restart();
      if (old) older();
      await Bun.sleep(60);
      expect([a.read.length - turns, heard(a, "MERGED").length]).toEqual([0, 0]);
      await w.runner().send(ID, "W1", undefined, "user");
      await waitFor(() => heard(a, "W1").length > 0, "their word");
      await Bun.sleep(30);
      expect(heard(a, "MERGED").length).toBe(1);
      expect(heard(a, "MERGED")[0]).toContain("W1");
      await w.close();
    });
});

describe("a turn's own words are unread until the agent shows it has them", () => {
  for (const echo of [true, "words", false] as const)
    test(`an idle process killed as it takes them: said to the next one, with the note (its echo: ${echo})`, async () => {
      const a = new Agent();
      a.echo = echo;
      const r = await open(a);
      await rest(a);
      a.slow = true;
      expect(await r.send(ID, "W1", undefined, "user")).toEqual({ delivered: "prompted" });
      a.last.exit(KILLED);
      await waitFor(() => a.live.length === 2 && a.last.turn, "opened again");
      a.last.step();
      expect(heard(a, "W1")).toHaveLength(1);
      expect(heard(a, "W1")[0]).toContain(MAYBE_HAD);
      expect(heard(a, "W1")[0]).not.toContain("in the middle of the work"); // it never began
      a.last.exit(KILLED); // read this time: not said a third time
      await Bun.sleep(20);
      a.slow = false;
      await r.send(ID, "W2", undefined, "user");
      expect([heard(a, "W1").length, heard(a, "W2").length]).toEqual([1, 1]);
      await r.dispose();
    });

  test("dead before it reads them every time: tried once more by itself, then its card says so, and they wait", async () => {
    core.places = places();
    const a = new Agent();
    const r = await open(a);
    await rest(a);
    a.slow = true;
    await r.send(ID, "W1", undefined, "user");
    a.last.exit(KILLED);
    await waitFor(() => a.live.length === 2 && a.last.turn, "opened again");
    a.last.exit(KILLED);
    await waitFor(() => core.tasks.get(ID)?.attention === "failed", "said");
    await Bun.sleep(50);
    expect(a.live).toHaveLength(2);
    expect(failures()).toHaveLength(1);
    a.slow = false;
    await r.send(ID, "W2", undefined, "user");
    expect(a.read.join("\n").match(/W[12]/g)).toEqual(["W1", "W2"]);
    await r.dispose();
  });

  test("a home that restarts before it read them says them again", async () => {
    const a = new Agent();
    const r = await open(a);
    await rest(a);
    a.slow = true;
    await r.send(ID, "W1", undefined, "user");
    const r2 = await restart(r, a);
    await waitFor(() => a.live.length === 2 && a.last.turn, "opened again");
    await Bun.sleep(20);
    a.last.end();
    expect(heard(a, "W1")).toHaveLength(1);
    await r2.dispose();
  });
});

describe("Ducter never opens a session again by itself after one failed", () => {
  const starts = (a: Agent, n: number) => expect(a.live.length).toBeLessThanOrEqual(n);
  test("an agent that never started and dies at its first send", async () => {
    core.places = places();
    const a = new Agent();
    const start = a.start.bind(a);
    a.start = async (s) => Object.defineProperty(await start(s), "id", { get: () => "" });
    a.dies = 1e9;
    const r = await open(a);
    await Bun.sleep(50);
    const before = a.live.length;
    await r.send(ID, "W1", undefined, "user").catch(() => {});
    await Bun.sleep(300);
    starts(a, before + 2);
    expect(core.tasks.get(ID)?.attention).toBe("failed");
    await r.dispose();
  });
  for (const how of ["with an exit code", "without a word"])
    test(`an agent that opens and is gone at each send, ${how}; its next words are heard`, async () => {
      core.places = places();
      const a = new Agent();
      const r = await open(a);
      await rest(a);
      a.last.exit();
      await Bun.sleep(20);
      const n = a.live.length;
      const start = a.start.bind(a);
      let bad = true;
      a.start = async (s) => {
        const x = (await start(s)) as Sess;
        const send = x.send.bind(x);
        x.send = async (...y: Parameters<Sess["send"]>) => {
          if (!bad) return send(...y);
          how === "without a word" ? await x.close() : x.exit();
          throw new SessionGoneError("prompt rejected: runtime exited");
        };
        return x;
      };
      expect(await r.send(ID, "W1", undefined, "user")).toEqual({ delivered: "queued" });
      await Bun.sleep(300);
      starts(a, n + 2);
      expect(core.tasks.get(ID)?.attention).toBe("failed");
      expect(failures()).toHaveLength(1);
      bad = false;
      await r.send(ID, "W2", undefined, "user");
      expect(a.read.join("\n").match(/W[12]/g)).toEqual(["W1", "W2"]);
      await r.dispose();
    });
});

describe("a task that is over, stopped, or moving", () => {
  for (const att of ["done", "superseded", "failed"] as const)
    test(`words kept from before it was ${att} wake nothing after a restart`, async () => {
      core.places = places();
      const a = new Agent();
      const r = await open(a);
      await rest(a);
      a.last.vanish();
      a.missing = true;
      await r.send(ID, "OLD", undefined, "user");
      core.tasks.setState(ID, att, "archived");
      a.missing = false;
      const n = a.live.length;
      const r2 = await restart(r, a);
      await Bun.sleep(50);
      expect(a.live).toHaveLength(n);
      expect(core.tasks.get(ID)).toMatchObject({ attention: att, residency: "archived" });
      expect(said("letGo")).toEqual(att === "failed" ? [] : [seqOf("OLD")]);
      expect(failures().filter((e) => e.body.text!.includes("the task ended"))).toHaveLength(att === "failed" ? 0 : 1);
      await r2.send(ID, "NEW", undefined, "user");
      expect([heard(a, "OLD").length, heard(a, "NEW").length]).toEqual([att === "failed" ? 1 : 0, 1]);
      await r2.dispose();
    });

  test("a follow-up to a finished task, not in its session when the home restarts, is said", async () => {
    const a = new Agent();
    const r = await open(a);
    await rest(a);
    a.last.vanish();
    core.tasks.setState(ID, "done", "parked");
    a.missing = true;
    a.start = ((start) => async (s: SessionSpec) => (a.missing ? new Promise<never>(() => {}) : start(s)))(a.start.bind(a));
    void r.send(ID, "AGAIN", undefined, "user").catch(() => {});
    await Bun.sleep(20);
    void r.dispose();
    a.missing = false;
    const r2 = home( { harness: a, newId: () => "never", parkIdleMs: 0 });
    await waitFor(() => a.last.waiting.length === 1 || heard(a, "AGAIN").length === 1, "said");
    a.last.end();
    expect(heard(a, "AGAIN")).toHaveLength(1);
    await r2.dispose();
  });

  test("what a home reads as it starts: never a finished task's whole history", async () => {
    const a = new Agent();
    const r = await open(a);
    await r.send(ID, "W1", undefined, "user");
    await rest(a);
    for (let i = 0; i < 3000; i++) core.log.append({ persona: "p1", stream: `task:${ID}`, origin: "task", kind: "task_event", body: { taskId: ID, role: "tool", text: "x" } } as never);
    core.tasks.setState(ID, "done", "archived");
    await r.dispose();
    const read = core.log.read.bind(core.log);
    let most = 0;
    core.log.read = (o) => ((x) => ((most = Math.max(most, x.length)), x))(read(o));
    const r2 = home( { harness: a, newId: () => "never", parkIdleMs: 0 });
    await Bun.sleep(20);
    expect(most).toBeLessThan(200);
    await r2.dispose();
  });

  test("a steer its session refuses: one line, the task works on, and it is the next turn", async () => {
    core.places = places();
    const a = new Agent();
    const r = await open(a);
    const send = a.last.send.bind(a.last);
    a.last.send = async (...x: Parameters<Sess["send"]>) => {
      if (x[1] === "steer") throw new Error("steer rejected: images are not accepted mid-turn");
      return send(...x);
    };
    await expect(r.send(ID, "P1", undefined, "partner")).rejects.toThrow("images are not accepted");
    expect(await r.send(ID, "W1", undefined, "user")).toEqual({ delivered: "queued" });
    expect(await r.send(ID, "W2", undefined, "user")).toEqual({ delivered: "queued" });
    expect(core.tasks.get(ID)).toMatchObject({ attention: "working", residency: "hot" });
    expect(failures()).toHaveLength(2); // one for each sender's words, none again
    a.last.end();
    await waitFor(() => heard(a, "W1").length === 1 && heard(a, "W2").length === 1, "next turn");
    expect([a.live.length, heard(a, "P1").length]).toEqual([1, 0]);
    await r.dispose();
  });

  test("a send that never settles holds nothing up: not after a Stop, not after a move", async () => {
    core.places = places();
    const a = new Agent();
    const r = await open(a);
    await rest(a);
    a.hang = true;
    void r.send(ID, "W1", undefined, "user").catch(() => {});
    await Bun.sleep(20);
    await r.interrupt(ID);
    const got = await Promise.race([r.send(ID, "W2", undefined, "user"), Bun.sleep(1000)]);
    expect(got).toEqual({ delivered: "prompted" });
    expect(heard(a, "W2")).toHaveLength(1);
    await rest(a);
    a.hang = true;
    void r.send(ID, "W3", undefined, "user").catch(() => {});
    await Bun.sleep(20);
    expect(await r.switchBody!(ID, "codex")).toMatchObject({ ok: true });
    await waitFor(() => heard(a, "W3").length >= 1 && a.specs.at(-1)!.harness === "codex" && a.last.turn, "there");
    await r.dispose();
  }, 15_000);

  test("a session that never answers is given up on, and the next one is told it may have had them", async () => {
    const a = new Agent();
    const r = await open(a, { sendAnswerMs: 60 });
    await rest(a);
    a.slow = a.hang = true;
    expect(await r.send(ID, "W1", undefined, "user")).toEqual({ delivered: "prompted" });
    a.last.step();
    expect(a.live).toHaveLength(2);
    expect(heard(a, "W1").at(-1)).toContain(MAYBE_HAD);
    await r.dispose();
  });

  test("a Stop is a Stop: what its agent gives back waits for the next words, after a restart too", async () => {
    for (const again of [false, true]) {
      core = fake(dir);
      const a = new Agent();
      let r = await open(a);
      const s = a.last;
      s.interrupt = async () => {
        for (const w of s.waiting.splice(0)) s.emit({ role: "system", raw: { kind: "input_dropped", reason: "aborted", inputId: w.id } });
        s.end("aborted");
      };
      await r.send(ID, "NEWS", undefined, "ducter");
      await r.interrupt(ID);
      await Bun.sleep(30);
      if (again) r = await restart(r, a);
      await Bun.sleep(30);
      expect([a.last.turn, heard(a, "NEWS").length]).toEqual([false, 0]);
      await r.send(ID, "W1", undefined, "user");
      a.last.step();
      expect(a.read.join("\n").match(/NEWS|W1/g)).toEqual(["NEWS", "W1"]);
      await r.dispose();
    }
  });

  // ---------- what a Stop holds, and what it doesn't (design/focus-window-states.md) ----------
  const held = () => core.tasks.get(ID)?.held?.length ?? 0;
  /** Its start under way: what is asked now waits at the door. */
  async function opening(a: Agent) {
    a.opening = 80;
    const r = home( { harness: a, newId: () => ID, parkIdleMs: 0 });
    void r.openTask({ persona: "p1", title: "t", brief: "b", place: { kind: "none" } });
    await waitFor(() => a.specs.length === 1, "opening");
    return r;
  }

  for (const [how, outcome] of [["says it was done just then", "completed"], ["doesn't say how it ended", undefined]] as const)
    test(`a stopped turn that ${how}: what the person held stays held, and the card isn't at work`, async () => {
      const a = new Agent();
      a.steer = false;
      a.outcomes = !!outcome;
      const r = await open(a);
      await r.send(ID, "H1", undefined, "user");
      expect(held()).toBe(1);
      a.last.interrupt = async () => a.last.end(outcome);
      await r.interrupt(ID);
      await Bun.sleep(40);
      expect([held(), heard(a, "H1").length, a.last.turn, core.tasks.get(ID)?.attention]).toEqual([1, 0, false, "blocked"]);
      await r.send(ID, "W1", undefined, "user");
      expect(a.read.join("\n").match(/H1|W1/g)).toEqual(["H1", "W1"]);
      expect(held()).toBe(0);
      await r.dispose();
    });

  test("a Stop that doesn't get there changes nothing: the words are said when the turn ends, after a restart too", async () => {
    for (const again of [false, true]) {
      core = fake(dir);
      const a = new Agent();
      a.slow = true;
      let r = await open(a);
      await rest(a);
      a.hang = true;
      void r.send(ID, "W1", undefined, "user").catch(() => {}); // on its way
      await Bun.sleep(10);
      a.unreachable = true;
      await expect(r.interrupt(ID)).rejects.toThrow("not connected");
      expect(core.tasks.get(ID)?.attention).toBe("working");
      if (again) r = await restart(r, a);
      await waitFor(() => (a.last.end(), heard(a, "W1").length > 0), "said");
      await r.dispose();
    }
  });

  // D1229: a Stop writes nothing on the card that their next words would have to take back.
  for (const grace of [20, 60_000])
    test(`stopped and told to go on while its computer is away (grace ${grace} ms): back, its card says it works, as it does`, async () => {
      const a = new Agent();
      a.slow = true;
      const w = await there(a, { offlineGraceMs: grace });
      await waitFor(() => a.last.turn, "at work");
      w.drop();
      await Bun.sleep(60);
      await w.runner().interrupt(ID);
      await w.runner().send(ID, "W1", undefined, "user", undefined, undefined, { cause: "person" });
      w.rise();
      await Bun.sleep(300);
      expect(core.tasks.stopOf(ID)).toBeUndefined();
      expect(a.last.turn).toBe(true);
      expect(core.tasks.get(ID)).toMatchObject({ attention: "working", residency: "hot" });
      await waitFor(() => (a.last.end(), heard(a, "W1").length === 1), "said there");
      await w.close();
    });

  // D1229: their will stands at home; what runs there is stopped once its computer is back.
  for (const how of ["back within its grace", "back after it", "the home restarted meanwhile"] as const)
    test(`a Stop while its computer is away stands, and is made there when it is back (${how})`, async () => {
      const a = new Agent();
      a.slow = true;
      const w = await there(a);
      await waitFor(() => a.last.turn, "at work");
      w.drop();
      if (how === "back after it") await Bun.sleep(40);
      expect(await w.runner().send(ID, "W1", undefined, "user")).toEqual({ delivered: "queued" });
      await w.runner().interrupt(ID);
      expect(core.tasks.stopOf(ID)).toMatchObject({ why: "stop" });
      expect(w.runner().runsThere!(ID)).toBeTruthy();
      expect(a.last.turn).toBe(true); // it runs on, and nobody is told otherwise
      if (how === "the home restarted meanwhile") await w.restart();
      else w.rise();
      await waitFor(() => !a.last.turn, "stopped there");
      await Bun.sleep(40);
      expect([a.live.length, heard(a, "W1").length, w.runner().runsThere!(ID), core.tasks.get(ID)?.attention]).toEqual([1, 0, undefined, "blocked"]);
      await w.runner().send(ID, "W2", undefined, "user");
      await waitFor(() => (a.last.end(), heard(a, "W2").length === 1 && heard(a, "W1").length === 1), "both said with their next word");
      await w.close();
    });

  test("they go on before its computer is back: nothing is stopped there", async () => {
    const a = new Agent();
    const w = await there(a);
    await waitFor(() => a.last.turn, "at work");
    let stops = 0;
    const interrupt = a.last.interrupt.bind(a.last);
    a.last.interrupt = async () => (stops++, interrupt());
    w.drop();
    await w.runner().interrupt(ID);
    await w.runner().send(ID, "W1", undefined, "user");
    w.rise();
    await waitFor(() => (a.last.end(), heard(a, "W1").length === 1), "said");
    expect([a.live.length, stops]).toEqual([1, 0]);
    await w.close();
  });

  test("words into a long quiet command nobody answers for: its session is kept, and they are its next turn", async () => {
    for (const [late, echo] of [[false, true], [false, false], [true, true]] as const) {
      core = fake(dir);
      const a = new Agent();
      a.echo = echo;
      const r = await open(a, { sendAnswerMs: 60 });
      if (late) {
        const send = a.last.send.bind(a.last);
        a.last.send = async (...x: Parameters<Sess["send"]>) => (x[1] === "steer" ? (await Bun.sleep(120), send(...x)) : send(...x));
      } else a.loses = true;
      expect(await r.send(ID, "W1", undefined, "user")).toEqual({ delivered: "queued" });
      await Bun.sleep(150);
      expect([a.live.length, a.last.state, a.last.turn, core.tasks.get(ID)?.attention]).toEqual([1, "live", true, "working"]);
      a.last.emit({ role: "assistant", text: "The build is done." });
      a.last.end();
      await waitFor(() => heard(a, "W1").length > 0, "heard");
      await rest(a);
      expect([a.live.length, heard(a, "W1").length]).toEqual([1, 1]);
      expect(heard(a, "W1")[0]!.includes(MAYBE_HAD)).toBe(!late);
      await r.dispose();
    }
  });

  test("words after ones nobody answered for: those are asked again first, and a session that is gone is noticed", async () => {
    for (const gone of [false, true]) {
      core = fake(dir);
      const a = new Agent();
      const r = await open(a, { sendAnswerMs: 60 });
      a.loses = true;
      await r.send(ID, "W1", undefined, "user");
      if (gone) (a.last.state = "mute"), (a.last.busy = () => true);
      await r.send(ID, "W2", undefined, "user");
      a.last.step();
      expect(a.read.join("\n").match(/W[12]/g)).toEqual(["W1", "W2"]);
      expect(a.live).toHaveLength(gone ? 2 : 1);
      await r.dispose();
    }
  });

  test("a Stop while it moves: it opens there, or not, and does nothing until the next words", async () => {
    for (const ms of [5, 60]) {
      core = fake(dir);
      core.places = places();
      const a = new Agent();
      const r = await open(a);
      const close = a.last.close.bind(a.last);
      a.last.close = async () => (await Bun.sleep(30), close());
      a.opening = 60;
      const m = r.switchBody!(ID, "codex");
      await Bun.sleep(ms);
      await r.interrupt(ID);
      expect(await m).toMatchObject({ ok: true });
      await Bun.sleep(30);
      expect([a.read.length, core.tasks.get(ID)?.attention]).toEqual([1, "blocked"]);
      await r.send(ID, "W1", undefined, "user");
      expect(a.specs.map((x) => x.harness)).toEqual(["claude-code", "codex"]);
      expect(heard(a, "W1")[0]).toContain("moved it to you to carry on");
      await r.dispose();
    }
  });

  test("a cancel undone while its computer is away: words after it arrive, though the home restarts first", async () => {
    const a = new Agent();
    const w = await there(a);
    await waitFor(() => a.last.turn, "at work");
    w.drop();
    await w.runner().drop(ID);
    await w.runner().undrop!(ID).catch(() => {});
    await w.runner().send(ID, "W1", undefined, "user");
    await w.restart();
    await waitFor(() => (a.last.end(), heard(a, "W1").length === 1), "said");
    await w.close();
  });

  test("cancelled with words its agent had taken and not read: they are on record as not heard", async () => {
    const a = new Agent();
    const r = await open(a);
    expect(await r.send(ID, "W1", undefined, "user")).toEqual({ delivered: "steered" });
    await r.drop(ID);
    expect(said("letGo")).toEqual([seqOf("W1")]);
    await r.dispose();
  });

  test("cancelled with words the person held: they are in the task, as not heard", async () => {
    const a = new Agent();
    const r = await open(a);
    await r.send(ID, "H1", "queue", "user", "c1");
    expect(held()).toBe(1);
    await r.drop(ID);
    expect([held(), said("letGo")]).toEqual([0, [seqOf("H1")]]);
    expect(heard(a, "H1")).toEqual([]);
    await r.dispose();
  });

  test("a Stop while it starts for the first time: words from before it wait, words from after it take them along", async () => {
    const a = new Agent();
    const r = await opening(a);
    const w1 = r.send(ID, "W1", undefined, "user");
    await r.interrupt(ID);
    expect(await w1).toEqual({ delivered: "queued" });
    await Bun.sleep(40);
    expect([a.last.turn, heard(a, "W1").length, core.tasks.get(ID)?.attention]).toEqual([false, 0, "blocked"]);
    expect(owedFrom(core.events as LogEvent[]).owed.map((o) => [o.opening ? "its brief" : o.text, o.waits])).toEqual([["its brief", true], ["W1", true]]);
    await r.send(ID, "W2", undefined, "user");
    expect(a.read.join("\n").match(/W[12]/g)).toEqual(["W1", "W2"]);
    await r.dispose();
  });

  test("words Ducter carries that come while it starts are on the Log at once: a home that restarts then says them", async () => {
    const a = new Agent();
    const r = await opening(a);
    void r.send(ID, "NEWS", undefined, "ducter").catch(() => {});
    a.opening = 0;
    const r2 = await restart(r, a);
    await waitFor(() => (a.last?.end(), heard(a, "NEWS").length === 1), "said");
    await r2.dispose();
  });

  test("words that come while it starts keep their order, whoever they are from, though its session dies or the home restarts", async () => {
    for (const again of [false, true]) {
      core = fake(dir);
      const a = new Agent();
      a.slow = true;
      let r = await opening(a);
      void r.send(ID, "W1", undefined, "user").catch(() => {});
      void r.send(ID, "W2", undefined, "ducter").catch(() => {});
      await waitFor(() => a.last?.waiting.length === 2, "taken");
      a.opening = 0;
      if (again) r = await restart(r, a);
      else a.last.exit(KILLED);
      await waitFor(() => (a.last.end(), heard(a, "W2").length > 0), "said");
      expect(a.read.join("\n").match(/W[12]/g)).toEqual(["W1", "W2"]);
      await r.dispose();
    }
  });

  test("words asked for after a Stop, while it still starts, aren't held by it", async () => {
    const a = new Agent();
    const r = await opening(a);
    void r.send(ID, "W1", undefined, "user");
    const stop = r.interrupt(ID);
    void r.send(ID, "W2", undefined, "user");
    await stop;
    await waitFor(() => heard(a, "W2").length === 1, "said");
    expect(a.read.join("\n").match(/W[12]/g)).toEqual(["W1", "W2"]);
    await r.dispose();
  });

  test("a turn the agent began by itself after a Stop is cut off: nothing takes it up again while the Stop stands, and their next word opens it, once", async () => {
    const a = new Agent();
    const r = await open(a);
    await r.send(ID, "NEWS", undefined, "ducter");
    a.drops = true;
    await r.interrupt(ID);
    await Bun.sleep(30);
    a.last.own();
    core.tasks.setState(ID, "working", "hot");
    await Bun.sleep(10);
    a.last.exit();
    await waitFor(() => core.tasks.get(ID)?.attention === "blocked", "at rest");
    await Bun.sleep(50);
    expect([a.live.length, heard(a, "NEWS")]).toEqual([1, []]); // nobody has said anything since (D1229)
    await r.send(ID, "W1", undefined, "user");
    await waitFor(() => heard(a, "W1").length === 1, "their word");
    expect([a.live.length, heard(a, "NEWS").length]).toEqual([2, 1]);
    a.last.exit();
    await waitFor(() => a.live.length === 3 && a.last.turn, "resumed"); // that Stop is over: cut off now, it is taken up again
    a.last.exit();
    await waitFor(() => core.tasks.get(ID)?.attention === "failed", "said so");
    expect(a.live).toHaveLength(3);
    await r.dispose();
  });

  test("the turn a Stop came for is never taken up again, though its process dies before it ends", async () => {
    const a = new Agent();
    const r = await open(a);
    a.last.interrupt = async () => {};
    await r.interrupt(ID);
    a.last.exit(KILLED);
    await Bun.sleep(40);
    expect([a.live.length, core.tasks.get(ID)?.attention]).toEqual([1, "blocked"]);
    await r.dispose();
  });

  test("the turn a Stop came for isn't taken up again by a home that restarts before it has ended", async () => {
    const a = new Agent();
    const r = await open(a);
    a.last.interrupt = async () => {};
    await r.interrupt(ID);
    const r2 = await restart(r, a);
    await Bun.sleep(40);
    expect([a.live.length, core.tasks.get(ID)?.attention]).toEqual([1, "blocked"]);
    await r2.dispose();
  });

  test("a Stop while Ducter's own ask for a report meets a session that is gone: nothing is opened for it", async () => {
    const a = new Agent();
    const r = await open(a);
    const s = a.last;
    s.end(); // the ask comes next, to a process that is gone and doesn't say so
    s.vanish();
    await waitFor(() => steps().some((e) => e.body.text === "Report status via report_to_main."), "asked");
    await r.interrupt(ID);
    await Bun.sleep(200);
    expect([a.live.length, core.tasks.get(ID)?.attention]).toEqual([1, "blocked"]);
    await r.dispose();
  });

  test("moved while Ducter's own ask for a report meets a session that is gone: one agent opens", async () => {
    core.places = places();
    const a = new Agent();
    const r = await open(a);
    a.last.end();
    a.last.vanish();
    await waitFor(() => steps().some((e) => e.body.text === "Report status via report_to_main."), "asked");
    await r.switchBody!(ID, "codex");
    await Bun.sleep(200);
    expect(a.specs.map((x) => x.harness)).toEqual(["claude-code", "codex"]);
    await r.dispose();
  });

  test("a Stop pressed while it starts, that its session can't take: nothing ran yet, so it stands, and the words go with the next", async () => {
    const a = new Agent();
    const r = await opening(a);
    a.unreachable = true;
    const w = r.send(ID, "W1", undefined, "user");
    await r.interrupt(ID);
    await w;
    await Bun.sleep(30);
    expect([r.atDoor!(ID, "result"), heard(a, "W1").length, a.last.turn]).toEqual(["stop", 0, false]);
    await r.send(ID, "W2", undefined, "user");
    await waitFor(() => (a.last.end(), heard(a, "W1").length === 1 && heard(a, "W2").length === 1), "said");
    await r.dispose();
  });

  test("a Stop when nothing runs and its computer is away: it isn't resumed when that is back", async () => {
    const a = new Agent();
    const w = await there(a);
    await waitFor(() => a.last.turn, "at work");
    w.drop();
    await w.restart();
    w.drop();
    await Bun.sleep(40);
    await w.runner().interrupt(ID).catch(() => {});
    const n = a.specs.length;
    w.rise();
    await Bun.sleep(60);
    expect(a.specs).toHaveLength(n);
    await w.close();
  });

  test("words still at the door when it is cancelled: on record as not heard, and their sender is told", async () => {
    const a = new Agent();
    const r = await opening(a);
    const w = r.send(ID, "W1", undefined, "user", "c1").then(() => "taken", (e: Error) => e.message);
    await r.drop(ID);
    expect(await w).toContain("was dropped");
    expect(said("letGo")).toEqual([seqOf("W1")]);
    expect(steps().filter((e) => (e.body.raw as { undelivered?: number })?.undelivered === seqOf("W1"))).toHaveLength(1);
    expect(heard(a, "W1")).toEqual([]);
    await r.dispose();
  });

  const slowly = (a: Agent) => ((start) => (a.start = async (x) => (await Bun.sleep(80), start(x))))(a.start.bind(a));

  test("a Stop while its session opens: no turn starts; the words go with the next ones", async () => {
    const a = new Agent();
    const r = await open(a);
    await rest(a);
    a.last.exit();
    await Bun.sleep(20);
    slowly(a);
    const w = r.send(ID, "W1", undefined, "user");
    await Bun.sleep(20);
    await r.interrupt(ID);
    expect(await w).toEqual({ delivered: "queued" });
    await Bun.sleep(30);
    expect([a.last.turn, heard(a, "W1").length]).toEqual([false, 0]);
    expect(core.tasks.get(ID)?.attention).not.toBe("working");
    await r.send(ID, "W2", undefined, "user");
    expect(a.read.join("\n").match(/W[12]/g)).toEqual(["W1", "W2"]);
    await r.dispose();
  });

  test("cancelled while its session opens: that session is closed and hears nothing", async () => {
    const a = new Agent();
    const r = await open(a);
    await rest(a);
    a.last.exit();
    await Bun.sleep(20);
    slowly(a);
    const w = r.send(ID, "W1", undefined, "user").catch(() => {});
    await Bun.sleep(20);
    await r.drop(ID);
    await w;
    await waitFor(() => a.live.every((s) => s.state === "ended"), "closed");
    expect(heard(a, "W1")).toEqual([]);
    expect(core.tasks.get(ID)?.attention).toBe("dropped");
    await r.dispose();
  });

  test("words while it moves to another agent wait for the move: one agent opens, and hears them", async () => {
    core.places = places();
    const a = new Agent();
    const r = await open(a);
    const s = a.last;
    const close = s.close.bind(s);
    s.close = async () => (await Bun.sleep(100), close());
    const m = r.switchBody!(ID, "codex");
    await Bun.sleep(30);
    const w = r.send(ID, "W1", undefined, "user");
    expect(await m).toMatchObject({ ok: true });
    await w;
    await waitFor(() => heard(a, "W1").length + a.last.waiting.length === 1, "said there");
    expect(a.specs.map((x) => x.harness)).toEqual(["claude-code", "codex"]);
    expect(a.live.filter((x) => x.state === "live")).toHaveLength(1);
    await r.dispose();
  });

  test("moved twice at once: one after the other, and one agent is left", async () => {
    core.places = places();
    const a = new Agent();
    const r = await open(a);
    const start = a.start.bind(a);
    a.start = async (x) => (await Bun.sleep(30), start(x));
    await Promise.all([r.switchBody!(ID, "codex"), r.switchBody!(ID, "codex")]);
    expect(a.specs.map((x) => x.harness)).toEqual(["claude-code", "codex"]);
    expect(a.live.filter((x) => x.state === "live")).toHaveLength(1);
    await r.dispose();
  });

  test("a record that quotes waiting words isn't those words being read (an echo with no id)", async () => {
    core.places = places();
    const a = new Agent();
    a.echo = "words";
    const r = await open(a);
    a.slow = true;
    await r.send(ID, "W1", undefined, "ducter");
    const m = r.switchBody!(ID, "codex"); // its first turn there carries the record, with W1 in it
    expect(await m).toMatchObject({ ok: true });
    await waitFor(() => a.last.waiting.length === 1, "W1 is there, after the record");
    a.last.waiting.splice(0); // the process dies between the two
    a.last.step();
    await Bun.sleep(20);
    expect(said("read")).toEqual([]);
    a.last.exit(KILLED);
    await waitFor(() => a.last.turn && a.live.length === 3, "opened again");
    a.last.end();
    expect(a.read.some((x) => x.includes("W1") && !x.includes("<record>"))).toBe(true);
    await r.dispose();
  });

  test("a turn of several messages that didn't arrive: the person's answer is named too, wherever it is", async () => {
    core.places = places();
    const a = new Agent();
    const r = await open(a);
    await rest(a);
    a.last.vanish();
    a.missing = true;
    await r.send(ID, "W1", undefined, "user", undefined, undefined, { cause: "answer" });
    await r.send(ID, "W2", undefined, "user");
    const raw = steps().map((e) => e.body.raw as { undelivered?: number; notArrived?: number[] }).filter((x) => x?.undelivered).at(-1)!;
    expect(raw).toMatchObject({ undelivered: seqOf("W2"), notArrived: [seqOf("W1"), seqOf("W2")] });
    await r.dispose();
  });
});

test("a process from before D1155 says an ended session only in OAR's words: known by them, nothing else is (D1155)", () => {
  expect(heardError({ error: "prompt rejected: runtime exited" })).toBeInstanceOf(SessionGoneError);
  expect(heardError({ error: "steer rejected: images are not accepted mid-turn" })).not.toBeInstanceOf(SessionGoneError);
});

for (const where of ["here", "a worker"] as const)
  for (const words of [true, false])
    for (const early of [false, true])
      test(`a restarted home whose question about its last session nobody answers opens nothing beside it, and goes on once that has ended (${where}, ${words ? "words waiting" : "in its turn"}${early ? ", still in its first wait" : ""})`, async () => {
        const a = new Agent();
        // early: it is asked for while it still waits for its last session to end, which is what a slow computer made of this.
        const quick = { closeWaitMs: early ? 60_000 : 30, closeAskMs: 10 };
        let mute = false;
        let attaches = 0;
        const unclosed = (shut: () => Promise<boolean>) => Promise.reject(new UnclosedError(shut));
        // Here: the sessions' own process, as remoteHarness says it. There: its computer hears, and its answers never come.
        if (where === "here") Object.assign(a, { attach: () => (attaches++, unclosed(async () => !mute)) });
        const start = a.start.bind(a);
        if (where === "here") a.start = async (spec) => Object.assign(await start(spec), { linkKey: `k${a.specs.length}` });
        const w = where === "here" ? undefined : await there(a, quick);
        if (w) {
          const link = core.workers!.link;
          core.workers!.link = (d) => {
            const l = link(d) as WorkerLink & { mutes?: true };
            if (l && !l.mutes) {
              const call = l.call.bind(l) as (...x: unknown[]) => Promise<unknown>;
              Object.assign(l, { mutes: true, call: (op: string, ...x: unknown[]) => (op === "attach" && attaches++, mute && (op === "attach" || op === "close") ? Promise.reject(new UnansweredError(`no answer to ${op}`)) : call(op, ...x)) });
            }
            return l;
          };
        }
        const r = w ? w.runner() : await open(a, quick);
        if (words) await rest(a);
        const s = a.last;
        mute = true;
        const again = w ? w.restart().then(() => w.runner()) : restart(r, a, quick);
        const r2 = await again;
        if (words) void r2.send(ID, "W1", undefined, "user").catch(() => {});
        if (early) await waitFor(() => attaches === 1, "it asked for its last session");
        else await waitFor(() => steps().some((e) => (e.body.raw as { closing?: unknown } | undefined)?.closing), "it said its last session hasn't ended");
        await Bun.sleep(60); // asked more than once
        expect([a.specs.length, s.state]).toEqual([1, "live"]);
        expect((core.log as { sessionLinks?: SessionLinks }).sessionLinks!.get(ID)?.key).toBeDefined(); // the home after this one asks too
        expect(core.tasks.get(ID)?.attention).not.toBe("failed");
        // Whoever takes it to their terminal is told to wait, and asks again (in-terminal.ts): never lent beside it.
        let lends = await r2.letGo!(ID);
        if (early) expect(lends).toEqual({ ok: false, why: "turn" });
        else {
          for (const end = Date.now() + 10_000; !lends.ok && lends.why === "turn" && Date.now() < end; lends = await r2.letGo!(ID)) await Bun.sleep(5);
          expect(lends).toEqual({ ok: false, why: "away" });
        }
        expect(attaches).toBe(1); // one being closed is never taken up again
        s.exit();
        mute = false;
        await waitFor(() => a.specs.length === 2, "opened once that has ended");
        expect(a.specs[1]!.resumeSessionId).toBe(s.id);
        await waitFor(() => (words ? heard(a, "W1").length === 1 : a.last.turn), "goes on");
        await Bun.sleep(60);
        expect([heard(a, "W1").length, a.specs.length]).toEqual([words ? 1 : 0, 2]); // once, in one session
        expect(failures()).toEqual([]);
        await (w ? w.close() : r2.dispose());
      });

test("how a start went names an agent's update only when it waited for one", async () => {
  const went = () => steps().flatMap((e) => (e.body.raw as { open?: { steps: { step: string }[] } } | undefined)?.open?.steps.map((x) => x.step) ?? []);
  // Something else takes a while right before the start, as anything does on a busy computer.
  Object.assign(core, { keyCopy: { refsFor: () => (Bun.sleepSync(8), []) } });
  const r = await open(new Agent());
  expect(went()).toEqual(["prepare", "start"]);
  await r.dispose();
  core.events.length = 0;
  const r2 = home({ harness: new Agent(), newId: () => "t_held", parkIdleMs: 0 });
  for (const h of ["claude-code", "codex"]) r2.holdHarness!(h, true);
  await r2.openTask({ persona: "p1", title: "t", brief: "b", place: { kind: "none" } });
  await Bun.sleep(20);
  for (const h of ["claude-code", "codex"]) r2.holdHarness!(h, false);
  await r2.whenStarted("t_held");
  expect(went()).toEqual(["prepare", "agent update", "start"]);
  await r2.dispose();
});

describe("a last session that won't end (D1165)", () => {
  const NAME = "local";
  /** A home that restarted, and nobody can say whether the task's session there has ended. */
  async function stuck(more: object = {}, words = false) {
    const a = new Agent();
    const quick = { closeWaitMs: 30, closeAskMs: 15, ...more };
    const it = { a, asks: 0, open: true, r: undefined as unknown as ReturnType<typeof createRunner>, notes: () => steps().filter((e) => (e.body.raw as { closing?: unknown } | undefined)?.closing) };
    Object.assign(a, { attach: () => Promise.reject(new UnclosedError(async () => (it.asks++, !it.open))) });
    const start = a.start.bind(a);
    a.start = async (spec) => Object.assign(await start(spec), { linkKey: `k${a.specs.length}` });
    const r = await open(a, quick);
    if (words) await rest(a);
    it.r = await restart(r, a, quick);
    return it;
  }
  const end = (it: { a: Agent; open: boolean }) => (it.a.last.exit(), (it.open = false));

  test("its card stops saying it works, its steps say why once, and it goes on by itself once that has ended", async () => {
    const it = await stuck();
    await waitFor(() => core.tasks.get(ID)?.reason, "said on the card");
    expect(core.tasks.get(ID)).toMatchObject({ attention: "blocked", reason: `device:closing:${NAME}` });
    await Bun.sleep(80);
    expect(it.notes()).toHaveLength(1);
    end(it);
    await waitFor(() => it.a.specs.length === 2 && it.a.last.turn, "goes on");
    expect(core.tasks.get(ID)?.attention).toBe("working");
    await it.r.dispose();
  });

  test("Try again asks at once: still open, that is said; ended, it goes on now", async () => {
    const it = await stuck({ closeAskMs: 60_000 });
    await waitFor(() => core.tasks.get(ID)?.reason, "said on the card");
    const before = it.asks;
    const no = await it.r.reopen!(ID).catch((e: unknown) => e);
    expect((no as { refusal?: { code: string } }).refusal?.code).toBe("session_open_here");
    expect(it.asks).toBeGreaterThan(before);
    expect(core.tasks.get(ID)).toMatchObject({ attention: "blocked", reason: `device:closing:${NAME}` });
    end(it);
    await it.r.reopen!(ID);
    await waitFor(() => it.a.specs.length === 2 && it.a.last.turn, "goes on, a minute before it would have asked");
    expect(it.notes()).toHaveLength(1);
    await it.r.dispose();
  });

  test("words to a finished task wait where they can be seen to", async () => {
    const it = await stuck({}, true);
    void it.r.send(ID, "W1", undefined, "user").catch(() => {});
    await waitFor(() => core.tasks.get(ID)?.reason === `device:closing:${NAME}`, "said on the card");
    end(it);
    await waitFor(() => heard(it.a, "W1").length === 1, "said to it");
    await it.r.dispose();
  });

  for (const words of [true, false])
    test(`stopped meanwhile (${words ? "with words waiting" : "cut off in its turn"}): nothing starts once it has ended, and the card no longer says it hasn't`, async () => {
      const it = await stuck({}, words);
      if (words) void it.r.send(ID, "W1", undefined, "user").catch(() => {});
      await waitFor(() => core.tasks.get(ID)?.reason === `device:closing:${NAME}`, "said on the card");
      await it.r.interrupt!(ID);
      end(it);
      await waitFor(() => core.tasks.get(ID)?.reason !== `device:closing:${NAME}`, "no longer said");
      await Bun.sleep(80);
      expect(it.a.specs).toHaveLength(1);
      await it.r.send(ID, "W2", undefined, "user");
      await waitFor(() => heard(it.a, "W2").length === 1, "goes on when asked");
      expect(heard(it.a, "W1")).toHaveLength(words ? 1 : 0);
      await it.r.dispose();
    });

  test("cancelled, it is asked about seldom", async () => {
    const it = await stuck({ closeAskSeldomMs: 60_000 });
    await waitFor(() => core.tasks.get(ID)?.reason, "said on the card");
    await it.r.drop(ID);
    await Bun.sleep(30);
    const then = it.asks;
    await Bun.sleep(120);
    expect(it.asks).toBe(then);
    await it.r.dispose();
  });

  test("nobody asks any more once the task has another session's row", async () => {
    const it = await stuck();
    await waitFor(() => core.tasks.get(ID)?.reason, "said on the card");
    const links = (core.log as { sessionLinks?: SessionLinks }).sessionLinks!;
    links.put({ ...links.get(ID)!, key: "moved" });
    await Bun.sleep(40);
    const then = it.asks;
    await Bun.sleep(80);
    expect(it.asks).toBeLessThanOrEqual(then + 2); // and its goings-on here ask only when something is to open
    expect(links.get(ID)?.key).toBe("moved");
    await it.r.dispose();
  });
});

describe("on another computer", () => {
  test("a computer from before D1155 answers without saying which words it had: only the first is sure", async () => {
    const a = new Agent();
    a.echo = false;
    const w = await there(a);
    older();
    await rest(a);
    let let_go!: () => void;
    const s = a.last;
    const send = s.send.bind(s);
    s.send = async (...x: Parameters<Sess["send"]>) => {
      const v = await send(...x);
      s.send = send;
      await new Promise<void>((ok) => (let_go = ok));
      return v;
    };
    w.drop();
    await w.runner().send(ID, "W1", undefined, "user");
    await w.runner().send(ID, "W2", undefined, "user");
    w.rise(); // both are one turn
    await waitFor(() => heard(a, "W2").length === 1, "taken");
    await w.restart();
    await Bun.sleep(30);
    let_go();
    await waitFor(() => a.last.waiting.length > 0, "W2 said again");
    a.last.end();
    expect(heard(a, "W1")).toHaveLength(1);
    expect(heard(a, "W2").at(-1)).toContain(MAYBE_HAD);
    await w.close();
  });

  test("a turn that had ended before it took the words never counts as having heard them", async () => {
    const a = new Agent();
    const w = await there(a);
    const r = w.runner();
    await Bun.sleep(5);
    a.lag = 5;
    a.last.end(); // the home hasn't heard of it yet
    await Promise.all([r.send(ID, "W1", undefined, "user"), r.send(ID, "W2", undefined, "user")]);
    a.last.exit(); // W1 began a turn; W2 waited in it, unread; the old turn's end is still to be heard
    await waitFor(() => a.live.length === 2, "resumed");
    await rest(a);
    expect(heard(a, "W2")).toHaveLength(1);
    await w.close();
  });

  test("a home that restarts with a send on its way asks again under the same id: run once, no note needed", async () => {
    const a = new Agent();
    a.echo = false;
    const w = await there(a);
    await rest(a);
    let let_go!: () => void;
    const s = a.last;
    const send = s.send.bind(s);
    s.send = async (...x: Parameters<Sess["send"]>) => (await send(...x), await new Promise<void>((r) => (let_go = r)));
    void w.runner().send(ID, "W1", undefined, "user").catch(() => {});
    await waitFor(() => heard(a, "W1").length === 1, "taken there");
    await w.restart();
    await Bun.sleep(20);
    let_go();
    await waitFor(() => steps().some((e) => Array.isArray((e.body.raw as { carried?: number[] })?.carried)), "written down");
    a.last.end();
    await Bun.sleep(20);
    expect(a.live).toHaveLength(1); // the same session
    expect(heard(a, "W1")).toHaveLength(1);
    expect(heard(a, "W1")[0]).not.toContain(MAYBE_HAD);
    await w.close();
  });

  test("cancelled as the home comes back, before it has its session again: that session is closed", async () => {
    const a = new Agent();
    const w = await there(a);
    await waitFor(() => a.last.turn, "at work");
    await w.restart();
    await w.runner().drop(ID);
    await waitFor(() => a.last.state === "ended", "closed");
    await w.close();
  });

  test("a home restarted in the middle of a turn: its words are read by what the agent does next, never said again", async () => {
    const a = new Agent();
    a.echo = false;
    const w = await there(a);
    await rest(a);
    const s = a.last;
    const emit = s.emit.bind(s);
    s.emit = () => {};
    await w.runner().send(ID, "W1", undefined, "user");
    s.emit = emit;
    await w.restart();
    await Bun.sleep(40);
    s.emit({ role: "assistant", text: "Read it, edited three files." });
    await waitFor(() => steps().some((e) => e.body.text?.startsWith("Read it")), "heard");
    s.exit();
    await waitFor(() => a.live.length === 2 && a.last.turn, "resumed");
    await rest(a);
    expect(heard(a, "W1")).toHaveLength(1);
    await w.close();
  });

  test("its link is away: the person's words wait and go when it is back; the partner hears it can't go", async () => {
    const a = new Agent();
    const w = await there(a);
    w.drop();
    expect(await w.runner().send(ID, "W1", undefined, "user")).toEqual({ delivered: "queued" });
    await expect(w.runner().send(ID, "P1", undefined, "partner")).rejects.toThrow("vps");
    w.rise();
    await waitFor(() => a.last.waiting.length === 1, "sent");
    a.last.end();
    expect(heard(a, "W1")).toHaveLength(1);
    expect(heard(a, "P1")).toEqual([]);
    await w.close();
  });
});

describe("one list, one holder: words wait in Ducter's, never in the agent's own queue", () => {
  for (const ends of ["the Stop ends the turn", "the turn is over just as the Stop comes"] as const)
    test(`words for after the turn, then a Stop: nothing starts, and the next words take them along (${ends})`, async () => {
      const a = new Agent();
      a.steer = false;
      const r = await open(a);
      expect(await r.send(ID, "W1", undefined, "ducter")).toEqual({ delivered: "queued" });
      expect(await r.send(ID, "W2", "queue", "partner", undefined, undefined, { conversation: true })).toEqual({ delivered: "queued" });
      expect(a.last.waiting).toEqual([]);
      const turns = a.read.length;
      const stop = r.interrupt(ID);
      if (ends !== "the Stop ends the turn") a.last.end();
      await stop;
      await rest(a);
      expect([a.read.length - turns, a.last.turn, core.tasks.get(ID)!.attention]).toEqual([0, false, "blocked"]);
      await r.send(ID, "W3", undefined, "user");
      await rest(a);
      const all = a.read.join("\n");
      expect(all.match(/W[123]/g)).toEqual(["W1", "W2", "W3"]);
      await r.dispose();
    });

  test("an agent that takes nothing mid-turn, gone without a word: noticed by the words that wait for it", async () => {
    for (const from of ["user", "ducter"] as const) {
      const a = new Agent();
      a.steer = false;
      const r = await open(a);
      a.last.vanish();
      await r.send(ID, "W1", undefined, from);
      await waitFor(() => heard(a, "W1").length === 1, `opened again for the ${from}'s`);
      expect(core.tasks.get(ID)!.held ?? []).toEqual([]);
      await r.dispose();
      core = fake((dir = mkdtempSync(join(tmpdir(), "ducter-words-"))));
    }
  });

  test("a turn that can't take a message now: it is the next turn, no failure line, and later words don't pass it", async () => {
    const a = new Agent();
    const r = await open(a);
    const s = a.last;
    const send = s.send.bind(s);
    s.send = async (text, mode, ...x) => {
      if (mode === "steer" && text.includes("W1")) throw new NotNowError("steer rejected: images");
      return send(text, mode, ...x);
    };
    expect(await r.send(ID, "W1", undefined, "user")).toEqual({ delivered: "queued" });
    expect(await r.send(ID, "W2", undefined, "user")).toEqual({ delivered: "queued" });
    expect(s.waiting).toEqual([]);
    await rest(a);
    expect(a.read.join("\n").match(/W[12]/g)).toEqual(["W1", "W2"]);
    expect(failures()).toEqual([]);
    await r.dispose();
  });

  test("words sent just as a turn ends, on a computer that can't say whether it took them: said again, with the note", async () => {
    const a = new Agent();
    const w = await there(a);
    older();
    await w.runner().send(ID, "W1", undefined, "user");
    expect(a.last.waiting).toHaveLength(1);
    a.last.waiting = []; // taken by a turn that was just over
    a.last.end();
    await waitFor(() => heard(a, "W1").length === 1, "said again");
    expect(heard(a, "W1")[0]).toContain(MAYBE_HAD);
    // Read there and said so by its echo: once.
    await w.runner().send(ID, "W2", undefined, "user");
    await rest(a);
    await Bun.sleep(20);
    expect(heard(a, "W2")).toHaveLength(1);
    await w.close();
  });

  test("a late answer: words whose echo comes though their send was never answered are said once", async () => {
    const a = new Agent();
    const r = await open(a, { sendAnswerMs: 30 });
    a.hang = true;
    await r.send(ID, "W1", undefined, "user");
    await Bun.sleep(60);
    a.last.step();
    await Bun.sleep(20);
    await rest(a);
    await rest(a);
    expect(heard(a, "W1")).toHaveLength(1);
    await r.dispose();
  });

  for (const echo of [true, "words"] as const)
    test(`moved, with its record quoting an unread word, and the home restarts before that agent's echo: the word is still said (its echo: ${echo})`, async () => {
      core.places = places();
      const a = new Agent();
      a.slow = true;
      a.echo = echo;
      const w = await there(a);
      a.last.step();
      await Bun.sleep(10);
      await w.runner().send(ID, "W1", undefined, "ducter");
      await w.runner().switchBody!(ID, "codex");
      await Bun.sleep(20);
      await w.restart();
      await Bun.sleep(20);
      a.last.begin(); // the turn it was given, and not yet what came after
      await Bun.sleep(20);
      a.last.exit();
      await Bun.sleep(50);
      a.slow = false;
      for (let i = 0; i < 6; i++) a.last.end(), await Bun.sleep(15);
      const own = a.read.map((x) => x.replace(/<record>[\s\S]*<\/record>/, "").replace(/What the user said to it since[\s\S]*?\n\n/, ""));
      expect(own.filter((x) => x.includes("W1")).length).toBeGreaterThan(0);
      await w.close();
    });
});

describe("what a Stop holds, and what ends the hold", () => {
  test("what Ducter says by itself waits with it, after a restart too; the person's words or the partner's end it, in the order given", async () => {
    for (const by of ["user", "partner"] as const) {
      const a = new Agent();
      const r = await open(a);
      await r.interrupt(ID);
      const turns = a.read.length;
      expect(await r.send(ID, "W1", undefined, "ducter")).toEqual({ delivered: "queued" }); // a watch
      expect(await r.send(ID, "W2", undefined, "partner", undefined, undefined, { keep: true })).toEqual({ delivered: "queued" }); // a wait that came true
      await rest(a);
      const r2 = await restart(r, a);
      expect(await r2.send(ID, "W3", undefined, "ducter")).toEqual({ delivered: "queued" });
      await rest(a);
      expect([a.read.length - turns, a.last.turn, core.tasks.get(ID)!.attention]).toEqual([0, false, "blocked"]);
      await expect(r2.send(ID, "P1", undefined, "ducter", undefined, undefined, { keep: false })).rejects.toThrow("stopped by the user");
      await r2.send(ID, "W4", undefined, by, undefined, undefined, by === "partner" ? { conversation: true } : undefined);
      await rest(a), await rest(a);
      expect(a.read.join("\n").match(/W[1-4]|P1/g)).toEqual(["W1", "W2", "W3", "W4"]);
      // Over: the next word of Ducter's goes by itself again.
      await r2.send(ID, "W5", undefined, "ducter");
      expect(heard(a, "W5").length + a.last.waiting.length).toBe(1);
      await r2.dispose();
      core = fake((dir = mkdtempSync(join(tmpdir(), "ducter-words-"))));
    }
  });

  test("a home that goes just as it accepts Ducter's own word under a Stop: it still waits", () => {
    const e = (seq: number, body: object) => ({ seq, kind: "task_event", body: { taskId: ID, ...body } }) as unknown as LogEvent;
    const stop = e(1, { role: "system", from: "runner", raw: { stands: true } });
    const watch = e(2, { role: "user", from: "ducter", text: "W1", raw: { delivered: "turn", owed: true } });
    const mine = e(3, { role: "user", from: "user", text: "W2", raw: { delivered: "turn", owed: true } });
    const holds = (x: LogEvent[]) => ((o) => [o.stands, o.owed.map((w) => !!w.waits)])(owedFrom(x));
    expect(holds([stop, watch])).toEqual([true, [true]]);
    expect(holds([stop, watch, mine])).toEqual([false, [false, false]]);
    expect(holds([watch, stop])).toEqual([true, [true]]);
  });

  test("a job of the agent's own that ends after a Stop starts nothing, and Ducter doesn't ask for a report", async () => {
    const a = new Agent();
    const r = await open(a);
    await r.interrupt(ID);
    const turns = a.read.length;
    a.last.own();
    await Bun.sleep(10);
    await rest(a);
    expect([a.read.length - turns, a.last.turn]).toEqual([0, false]);
    expect(owedFrom(core.events as LogEvent[]).owed).toEqual([]); // nor later
    await r.dispose();
  });

  for (const lag of [0, 30])
    test(`a Stop just after a turn the agent began by itself, its end ${lag} ms on its way: no turn follows`, async () => {
      const a = new Agent();
      const r = await open(a);
      await rest(a);
      await r.send(ID, "go", undefined, "user");
      a.last.end();
      await Bun.sleep(10);
      await rest(a);
      core.tasks.setState(ID, "working", "hot");
      a.last.own();
      await Bun.sleep(10);
      a.lag = lag;
      const turns = a.read.length;
      a.last.end();
      await r.interrupt(ID);
      await Bun.sleep(150);
      expect([a.read.length - turns, a.last.turn, core.tasks.get(ID)!.attention]).toEqual([0, false, "blocked"]);
      a.lag = 0;
      await r.dispose();
    });

  for (const [fails, quick] of [["first", 2], ["first", 1], ["second", 2], ["second", 1], ["both", 2]] as const)
    test(`Stop pressed twice, and the ${fails} doesn't get there (${quick === 1 ? "in the order asked" : "the second is quicker"})`, async () => {
      const a = new Agent();
      a.drops = true;
      const r = await open(a);
      await r.send(ID, "W1", undefined, "ducter"); // in the turn, unread
      const s = a.last;
      const real = s.interrupt.bind(s);
      let n = 0;
      s.interrupt = async () => {
        const i = ++n;
        await Bun.sleep(i === quick ? 5 : 20);
        if (fails === "both" || (fails === "first") === (i === 1)) throw new Error("vps is not connected");
        return real();
      };
      const got = await Promise.allSettled([r.interrupt(ID), r.interrupt(ID)]);
      // One that fails after the other has stopped it says so too: it is stopped (D1229).
      const no = (i: 1 | 2) => fails === "both" || ((fails === "first") === (i === 1) && quick === i);
      expect(got.map((x) => x.status)).toEqual([no(1) ? "rejected" : "fulfilled", no(2) ? "rejected" : "fulfilled"]);
      s.interrupt = real;
      await rest(a), await rest(a);
      expect(heard(a, "W1")).toHaveLength(fails === "both" ? 1 : 0);
      if (fails !== "both") await r.send(ID, "W2", undefined, "user"), await rest(a), expect(heard(a, "W1")).toHaveLength(1);
      await r.dispose();
    });

  test("what the person held for after the turn, older than a word of Ducter's: said before it, after a restart too", async () => {
    const a = new Agent();
    a.steer = false;
    const r = await open(a);
    await r.send(ID, "W1", undefined, "user", "c1"); // held
    await r.send(ID, "W2", undefined, "ducter");
    await r.interrupt(ID);
    a.slow = true;
    await r.send(ID, "W3", undefined, "user", "c3"); // W1 is on the Log only now, after W2
    a.last.exit(KILLED);
    const r2 = await restart(r, a);
    a.slow = false;
    await r2.send(ID, "W4", undefined, "user", "c4");
    for (let i = 0; i < 4; i++) await rest(a);
    const all = a.read.join("\n");
    const at = ["W1", "W2", "W3", "W4"].map((w) => all.indexOf(w));
    expect(at).toEqual([...at].sort((x, y) => x - y));
    expect(at[0]).toBeGreaterThan(-1);
    await r2.dispose();
  });

  test("its own stop (a time limit) stops the turn, but Ducter's next words may go", async () => {
    const a = new Agent();
    const r = await open(a);
    await r.interrupt(ID, { own: true });
    await r.send(ID, "W1", undefined, "ducter");
    await waitFor(() => heard(a, "W1").length === 1, "said");
    await r.dispose();
  });
});

describe("whoever sends it, a session found gone is said and a task asked to run again runs", () => {
  test("its process died as the home restarted, between a turn asked for and its words: taken up again, its card true", async () => {
    const a = new Agent();
    const w = await there(a);
    await Bun.sleep(20);
    a.last.vanish();
    a.last.turn = false;
    await w.restart();
    await waitFor(() => a.live.length === 2 && a.last.turn, "opened again by its id");
    expect(a.specs[1]!.resumeSessionId).toBe("native-1");
    expect(core.tasks.get(ID)!.attention).toBe("working");
    await w.close();
  });

  test("the same, and it can't be opened again: the card says so, never working with nothing running", async () => {
    const a = new Agent();
    const w = await there(a);
    await Bun.sleep(20);
    a.last.vanish();
    a.last.turn = false;
    a.missing = true;
    await w.restart();
    await waitFor(() => core.tasks.get(ID)!.attention === "failed", "said");
    await w.close();
  });

  test("a note of Ducter's into a turn whose process is gone: the turn is taken up again, with the note", async () => {
    const a = new Agent();
    const r = await open(a);
    await Bun.sleep(10);
    a.last.vanish();
    a.last.emit({ role: "system", usage: { contextTokens: 190_000, contextWindow: 200_000 }, raw: { kind: "usage" } });
    await waitFor(() => a.live.length === 2 && a.last.turn, "opened again");
    expect(a.read.at(-1)).toContain("Your process ended in the middle of the work");
    expect(a.read.at(-1)).toContain("checkpoint");
    await r.dispose();
  });

  test("a turn of Ducter's own that its agent refuses: on record, and the card doesn't say it works", async () => {
    const a = new Agent();
    const r = await open(a);
    a.last.send = async () => {
      throw new Error("prompt rejected: overloaded");
    };
    a.last.end(); // Ducter asks for its report
    await waitFor(() => steps().some((e) => /^nudge failed: .*overloaded/.test(e.body.text ?? "")), "said");
    expect(core.tasks.get(ID)!.attention).toBe("blocked");
    await r.dispose();
  });

  for (const how of ["Try again", "started somewhere else", "moved to another agent", "moved to another computer"] as const)
    test(`stopped, then ${how}: Ducter's next words go`, async () => {
      core.places = places();
      const a = new Agent();
      let r: ReturnType<typeof createRunner>;
      let w: Awaited<ReturnType<typeof there>> | undefined;
      if (how === "started somewhere else") {
        a.opening = 60;
        const start = a.start.bind(a);
        a.start = async (x) => {
          a.start = start;
          await start(x);
          throw new Error("harness pi is not installed");
        };
        r = home({ harness: a, newId: () => ID, parkIdleMs: 0 });
        void r.openTask({ persona: "p1", title: "t", brief: "b", place: { kind: "none" } }).catch(() => {});
        await waitFor(() => a.specs.length === 1, "opening");
        await r.interrupt(ID).catch(() => {});
        await waitFor(() => core.tasks.get(ID)?.attention === "failed", "it couldn't start");
        a.opening = 0;
      } else {
        if (how === "moved to another computer") w = await there(a, { harness: a });
        r = w ? w.runner() : await open(a);
        await Bun.sleep(10);
        await r.interrupt(ID);
      }
      expect(owedFrom(core.events as LogEvent[]).stands).toBe(true);
      if (how === "Try again") await r.reopen!(ID);
      else if (how === "started somewhere else") expect(await r.restartAt!(ID, { kind: "none" })).toMatchObject({ ok: true });
      else if (how === "moved to another agent") expect(await r.switchBody!(ID, "codex")).toMatchObject({ ok: true });
      else expect(await r.moveTask!(ID, { device: "local", name: "home" })).toMatchObject({ ok: true });
      await r.send(ID, "CI is red", undefined, "ducter");
      await waitFor(() => a.last.turn || heard(a, "CI is red").length > 0, "running");
      await rest(a);
      expect(owedFrom(core.events as LogEvent[]).stands).toBe(false);
      expect(heard(a, "CI is red")).toHaveLength(1);
      await (w ? w.close() : r.dispose());
    });

  test("stopped, then another model, a move of Ducter's own, or a move that is refused: what waits still waits", async () => {
    core.places = places();
    const a = new Agent();
    a.steer = false;
    Object.assign(a, { models: async () => [{ id: "opus", label: "Opus" }, { id: "haiku", label: "Haiku" }] });
    const r = await open(a);
    await r.send(ID, "W1", undefined, "ducter");
    await r.interrupt(ID);
    const waits = () => ((o) => [o.stands, o.owed.map((x) => [x.text, !!x.waits]), heard(a, "W1").length])(owedFrom(core.events as LogEvent[]));
    const held = [true, [["W1", true]], 0];
    await r.send(ID, "/model haiku", undefined, "user");
    expect(waits()).toEqual(held);
    await r.send(ID, "/effort high", undefined, "user").catch(() => {});
    expect(waits()).toEqual(held);
    await r.switchBody!(ID, "claude-code", "opus");
    expect(waits()).toEqual(held);
    expect(await r.switchBody!(ID, "nobody")).toMatchObject({ ok: false });
    expect(waits()).toEqual(held);
    await r.switchBody!(ID, "codex", undefined, undefined, { own: true });
    await Bun.sleep(30);
    expect(waits()).toEqual(held);
    await r.send(ID, "W2", undefined, "user");
    await rest(a);
    expect([heard(a, "W1").length > 0, heard(a, "W2").length > 0, waits()[0]]).toEqual([true, true, false]);
    await r.dispose();
  });
});

/** A Mac's app is updated before its home: main's home counts on this computer keeping what it can't say now. */
describe("a home from before D1155, on this computer", () => {
  const opened = async (a: Agent) => {
    const out: { t: string; ev?: HarnessEvent; busy?: boolean }[] = [];
    const { createSessionHost } = await import("../src/session-host.ts");
    const host = createSessionHost({ dataDir: dir, harness: a, mainBase: "http://127.0.0.1:1", deviceToken: "t", send: (f) => void out.push(f as never) });
    await host.ops.start({ key: "k", spec: { harness: "claude-code", cwd: dir, mcp: [] } });
    await Bun.sleep(5);
    const send = (text: string, mode: string, more: object = {}) => host.ops.send({ key: "k", text, mode, ...more });
    await send("go", "turn");
    return { host, out, send, ends: () => out.filter((f) => f.ev?.turnEnd).map((f) => f.busy) };
  };
  const words = (a: Agent) => a.read.filter((x) => /^W/.test(x));

  test("words it queues are each a turn of their own once this one ends, and it is told the session goes on", async () => {
    const a = new Agent();
    const { host, send, ends } = await opened(a);
    expect(await send("W1", "queue")).toMatchObject({ busy: true });
    expect(await send("W2", "queue")).toMatchObject({ busy: true });
    expect([words(a), a.last.waiting]).toEqual([[], []]);
    for (let i = 0; i < 4; i++) a.last.end(), await Bun.sleep(5);
    expect(words(a)).toEqual(["W1", "W2"]);
    expect(ends()).toEqual([true, true, false]);
    await host.closeAll();
  });

  test("words into a turn that is just over, or queued then: the next turn, at once", async () => {
    for (const mode of ["steer", "queue"]) {
      const a = new Agent();
      const { host, send } = await opened(a);
      a.last.end();
      await Bun.sleep(5);
      expect(await send("W1", mode)).toMatchObject({ busy: true });
      await Bun.sleep(5);
      expect([words(a), a.last.turn]).toEqual([["W1"], true]);
      await host.closeAll();
    }
  });

  test("its Stop: what waited starts nothing, and goes with the next words", async () => {
    const a = new Agent();
    const { host, send, ends } = await opened(a);
    await send("W1", "queue");
    await host.ops.interrupt({ key: "k" });
    await Bun.sleep(10);
    expect([words(a), a.last.turn, ends()]).toEqual([[], false, [false]]);
    await send("W2", "turn");
    expect(words(a)).toEqual(["W1\n\nW2"]);
    await host.closeAll();
  });

  test("its session ends first: said, by the words", async () => {
    const a = new Agent();
    const { out, send } = await opened(a);
    await send("W1", "queue");
    a.last.exit(KILLED);
    await waitFor(() => out.at(-1)?.t === "end", "over");
    expect(out.at(-2)!.ev!.text).toMatch(/^delivery failed: .*W1/);
  });

  test("a home from D1155 on is told not now, and nothing is kept for it", async () => {
    const a = new Agent();
    a.steer = false;
    const { host, send } = await opened(a);
    await expect(send("W1", "steer", { keeps: true })).rejects.toBeInstanceOf(NotNowError);
    a.last.end();
    await Bun.sleep(5);
    expect(words(a)).toEqual([]);
    await host.closeAll();
  });
});

describe("words while Ducter commits the task's work on the person's tap (D1159)", () => {
  const card = () => core.tasks.get(ID)!;
  const at = async (kind: "here" | "a worker", a: Agent) => {
    const w = kind === "here" ? undefined : await there(a, { harness: a });
    const r = w ? w.runner() : await open(a);
    await rest(a);
    a.read.length = 0;
    const tap = (what: "merge" | "openPr" = "openPr") => (what === "merge" ? r.merge!(ID) : r.openPr!(ID, { commit: "t" })).catch((e: Error) => ({ ok: false, message: e.message }));
    return { w, r, tap, close: () => (w ? w.close() : r.dispose()) };
  };
  const words = (a: Agent) => a.read.join("\n").match(/W\d/g) ?? [];

  for (const kind of ["here", "a worker"] as const) {
    for (const how of ["succeeds", "fails", "times out"] as const)
      test(`two messages meanwhile: nothing accepted moves until it ${how}, then once, in order (${kind})`, async () => {
        const a = new Agent();
        const { r, tap, close } = await at(kind, a);
        const p = tap(how === "fails" ? "merge" : "openPr");
        await waitFor(() => a.commit, "committing");
        const stood = card().attention;
        expect(await r.send(ID, "W1", undefined, "ducter")).toEqual({ delivered: "queued" });
        expect(await r.send(ID, "W2", undefined, "user")).toEqual({ delivered: "queued" });
        await Bun.sleep(20);
        expect([a.read, card().attention, said("carried")]).toEqual([[], stood, said("carried")]);
        const waits = owedFrom(core.events as LogEvent[]).owed;
        expect(waits.map((o) => [o.text, !!o.waits])).toEqual([["W1", false], ["W2", false]]);
        a.commit!(how);
        expect(await p).toMatchObject({ ok: how === "succeeds" });
        await waitFor(() => a.last.turn, "said");
        await rest(a);
        expect([words(a), a.wrong]).toEqual([["W1", "W2"], []]);
        expect(owedFrom(core.events as LogEvent[]).owed).toEqual([]);
        await close();
      });

    if (kind === "here")
      test("Compact now that has to open the session again waits for the commit (D1165)", async () => {
        const a = new Agent();
        const r = await open(a, { defaultHarness: "codex" }); // it takes no /compact of its own
        await rest(a);
        const s = a.last;
        Object.assign(s, { older: async () => "reopen" });
        const p = r.openPr!(ID, { commit: "t" });
        await waitFor(() => a.commit, "committing");
        const start = a.start.bind(a);
        let compacted = 0;
        a.start = async (spec) => Object.assign(await start(spec), { compact: async () => void compacted++ });
        const asked = r.send(ID, "/compact", undefined, "user", "c1");
        await Bun.sleep(20);
        expect([a.specs.length, s.state]).toEqual([1, "live"]);
        a.commit!("succeeds");
        expect(await p).toMatchObject({ ok: true });
        await asked;
        expect([a.specs.length, compacted, a.wrong]).toEqual([2, 1, []]);
        await r.dispose();
      });

    if (kind === "a worker")
      test("a turn there the home doesn't know of: the worker itself refuses", async () => {
        const a = new Agent();
        const { w, tap, close } = await at(kind, a);
        w!.drop();
        a.last.own();
        void tap();
        expect(a.commit).toBeUndefined();
        const cwd = a.specs.at(-1)!.cwd;
        w!.rise();
        const there = (op: string, args: object) => core.workers!.link("vps")!.call(op, args, 1000);
        const place = { kind: "repo", repoPath: cwd, worktree: cwd };
        expect(await there("openPr", { place, pr: { commit: "t" } })).toMatchObject({ ok: false, refusal: { code: "still_working" } });
        expect(await there("merge", { place })).toMatchObject({ ok: false, refusal: { code: "still_working" } });
        expect(a.wrong).toEqual([]);
        await close();
      });

    test(`Stop meanwhile: they wait after it too, until somebody asks (${kind})`, async () => {
      const a = new Agent();
      const { r, tap, close } = await at(kind, a);
      const p = tap();
      await waitFor(() => a.commit, "committing");
      await r.send(ID, "W1", undefined, "user");
      await r.interrupt(ID);
      a.commit!("succeeds");
      await p;
      await Bun.sleep(30);
      expect([a.read, a.last.turn]).toEqual([[], false]);
      await r.send(ID, "W2", undefined, "user");
      await rest(a);
      expect(words(a)).toEqual(["W1", "W2"]);
      await close();
    });

    test(`put down meanwhile: they are on record as not heard, and nothing starts (${kind})`, async () => {
      const a = new Agent();
      const { r, tap, close } = await at(kind, a);
      const p = tap();
      await waitFor(() => a.commit, "committing");
      await r.send(ID, "W1", undefined, "user");
      const opens = a.specs.length;
      await r.drop(ID);
      expect(said("letGo")).toEqual([seqOf("W1")]);
      a.commit!("succeeds");
      await p;
      await Bun.sleep(30);
      expect([a.read, a.specs.length - opens, card().attention]).toEqual([[], 0, "dropped"]);
      await close();
    });

    test(`moved meanwhile: the move waits for it, and they are said there (${kind})`, async () => {
      core.places = places();
      const a = new Agent();
      const { r, tap, close } = await at(kind, a);
      const p = tap();
      await waitFor(() => a.commit, "committing");
      await r.send(ID, "W1", undefined, "user");
      const move = r.switchBody!(ID, "codex");
      await Bun.sleep(20);
      expect([a.specs.map((s) => s.harness), a.last.state, card().harness]).toEqual([["claude-code"], "live", "claude-code"]);
      a.commit!("succeeds");
      expect([await p, await move]).toMatchObject([{ ok: true }, { ok: true }]);
      await waitFor(() => a.last.turn, "said there");
      await rest(a);
      expect([a.specs.at(-1)!.harness, a.read.filter((x) => /(^|\n)W1/.test(x)).length, a.wrong]).toEqual(["codex", 1, []]);
      await close();
    });
  }

  for (const kind of ["here", "a worker"] as const)
    test(`the home restarts meanwhile: the next one says them, once (${kind})`, async () => {
      const a = new Agent();
      const { w, r, tap } = await at(kind, a);
      void tap();
      await waitFor(() => a.commit, "committing");
      await r.send(ID, "W1", undefined, "user");
      await r.send(ID, "W2", undefined, "ducter");
      let r2 = r;
      if (w) await w.restart(), (r2 = w.runner());
      else r2 = await restart(r, a);
      await waitFor(() => words(a).length > 0 || a.last.waiting.length > 0, "said");
      for (let i = 0; i < 3; i++) await rest(a);
      expect([words(a), a.wrong]).toEqual([["W1", "W2"], []]);
      await (w ? w.close() : r2.dispose());
    });

  test("it never starts while a turn runs, words are on their way, or a session opens", async () => {
    const a = new Agent();
    const { r, tap, close } = await at("here", a);
    const no = { ok: false, refusal: { code: "still_working" } };
    const s = a.last;
    const send = s.send.bind(s);
    s.send = async (...x) => ((s.send = send), await Bun.sleep(20), send(...x));
    void r.send(ID, "W1", undefined, "user");
    await Bun.sleep(5);
    expect([s.turn, await tap()]).toMatchObject([false, no]); // on their way
    await waitFor(() => a.last.turn, "said");
    expect(await tap("merge")).toMatchObject(no);
    a.last.end();
    await rest(a);
    a.last.vanish();
    a.opening = 40;
    void r.send(ID, "W2", undefined, "user");
    await waitFor(() => a.openings > 0, "opening");
    expect(await tap()).toMatchObject(no);
    await waitFor(() => heard(a, "W2").length > 0, "said");
    expect(a.wrong).toEqual([]);
    await close();
  });

  test("a background job that ends meanwhile: the turn that says so waits for it, and goes with the words that waited", async () => {
    for (const word of [false, true]) {
      const a = new Agent();
      const r = await open(a, { backgroundSettleMs: 1 });
      const job = (act: string) => a.last.emit({ role: "system", text: `job ${act}`, raw: { kind: "background", background: { id: "b1", act, type: "shell", what: "make" } } } as never);
      job("started");
      await rest(a);
      const p = r.openPr!(ID, { commit: "t" });
      await waitFor(() => a.commit, "committing");
      a.read.length = 0;
      job("ended");
      await Bun.sleep(30);
      if (word) await r.send(ID, "W1", undefined, "user");
      expect([a.read, a.last.turn]).toEqual([[], false]);
      a.commit!("succeeds");
      await p;
      await waitFor(() => a.last.turn, "said");
      await rest(a);
      expect(a.read.filter((x) => x.includes("make")).length).toBe(1);
      expect([words(a), a.wrong]).toEqual([word ? ["W1"] : [], []]);
      await r.dispose();
      core = fake((dir = mkdtempSync(join(tmpdir(), "ducter-words-"))));
    }
  });

  test("two tasks on one working copy: neither's work is committed while the other is at work, and both wait for a commit", async () => {
    const root = mkdtempSync(join(tmpdir(), "ducter-shared-"));
    const repo = join(root, "repo");
    Bun.spawnSync(["sh", "-c", `git init -q -b main ${repo} && cd ${repo} && git -c user.name=a -c user.email=a@b.c commit -q --allow-empty -m x && git worktree add -q ../wt -b ducter/x`]);
    const place = { kind: "repo", repoPath: repo, worktree: join(root, "wt"), branch: "ducter/x" } as never;
    const a = new Agent();
    const ids = ["ta", "tb", "tc"];
    const r = home({ harness: a, newId: () => ids.shift()!, parkIdleMs: 0, integrate: a.integrate });
    for (const title of ["First", "Second"]) {
      await r.openTask({ persona: "p1", title, brief: "b", place });
      await r.whenStarted(title === "First" ? "ta" : "tb");
    }
    const [one, two] = a.live;
    for (let i = 0; i < 20; i++) one!.end(), two!.end(), await Bun.sleep(3);
    const named = (title: string) => ({ ok: false, refusal: { code: "copy_working", facts: { title } } });
    await r.send("tb", "W0", undefined, "user");
    expect(await r.openPr!("ta", { commit: "t" })).toMatchObject(named("Second"));
    expect(await r.merge!("ta")).toMatchObject(named("Second"));
    for (let i = 0; i < 10; i++) two!.end(), await Bun.sleep(3);
    a.read.length = 0;
    const p = r.openPr!("ta", { commit: "t" });
    await waitFor(() => a.commit, "committing");
    expect(await r.merge!("tb")).toMatchObject(named("First"));
    expect(await r.merge!("ta")).toMatchObject({ ok: false, refusal: { code: "still_working" } });
    expect(await r.send("tb", "W1", undefined, "user")).toEqual({ delivered: "queued" });
    expect(await r.send("ta", "W2", undefined, "user")).toEqual({ delivered: "queued" });
    const opens = a.specs.length;
    await r.openTask({ persona: "p1", title: "Third", brief: "b", place });
    await Bun.sleep(30);
    expect([a.read, a.specs.length - opens]).toEqual([[], 0]);
    a.commit!("fails");
    await p;
    await waitFor(() => heard(a, "W1").length === 1 && heard(a, "W2").length === 1 && a.specs.length > opens, "said, and the third started");
    for (let i = 0; i < 20; i++) a.live.forEach((s) => s.end()), await Bun.sleep(3);
    // D1161: the other one in the person's terminal, who may write there: refused as while it works; and it isn't lent in the middle of this one's commit.
    const c1 = r.openPr!("ta", { commit: "t" });
    await waitFor(() => a.commit, "committing again");
    let theirs = true;
    core.lent = (id) => theirs && id === "tb";
    expect(await r.letGo!("tb")).toEqual({ ok: false, why: "turn" });
    a.commit!("fails");
    await c1;
    expect(await r.letGo!("tb")).toEqual({ ok: true });
    const lentCopy = { ok: false, refusal: { code: "copy_in_terminal", facts: { title: "Second" } } };
    expect(await r.openPr!("ta", { commit: "t" })).toMatchObject(lentCopy);
    expect(await r.merge!("ta")).toMatchObject(lentCopy);
    expect(a.commit).toBeUndefined();
    theirs = false;
    r.goOn!("tb");
    await Bun.sleep(5);
    // Merged with words for the other one: the copy isn't taken from under it.
    core.tasks.setState("ta", "done", "warm");
    const m = r.merge!("ta");
    await waitFor(() => a.commit, "merging");
    await r.send("tb", "W3", undefined, "user");
    a.commit!("succeeds");
    expect(await m).toMatchObject({ ok: true });
    await waitFor(() => heard(a, "W3").length === 1, "said");
    expect([existsSync(join(root, "wt")), core.tasks.get("ta")!.residency]).toEqual([true, "warm"]);
    expect(a.wrong).toEqual([]);
    await r.dispose();
    rmSync(root, { recursive: true, force: true });
  });

  test("a turn of Ducter's own asked for meanwhile waits for it, and goes with the words that waited too", async () => {
    for (const word of [true, false]) {
      const a = new Agent();
      const { r, tap, close } = await at("here", a);
      core.tasks.setState(ID, "working", "hot");
      a.last.own(); // a turn it began by itself, cut off
      await Bun.sleep(5);
      a.last.turn = false;
      const p = tap();
      await waitFor(() => a.commit, "committing");
      const opens = a.specs.length;
      await a.last.close();
      await Bun.sleep(20);
      expect(a.specs.length).toBe(opens);
      if (word) expect(await r.send(ID, "W1", undefined, "user")).toEqual({ delivered: "queued" });
      a.commit!("fails");
      await p;
      await waitFor(() => a.specs.length === opens + 1 && a.last.turn, "taken up again");
      await rest(a);
      expect([words(a), a.wrong]).toEqual([word ? ["W1"] : [], []]);
      await close();
      core = fake((dir = mkdtempSync(join(tmpdir(), "ducter-words-"))));
    }
  });
});

describe("an ACP agent's question for a permission", () => {
  const opened = async (mode: string) => {
    const { acpStart } = await import("../src/acp.ts");
    let s!: import("../src/acp.ts").AcpSession;
    const port: HarnessPort = {
      start: async () => (s = await acpStart({ command: process.execPath, args: ["run", join(import.meta.dir, "fixtures/fake-acp-agent.ts"), mode], cwd: dir, prefer: "v2", fallback: true, env: {}, mcp: [], pluginName: "Fake agent", startTimeoutMs: 5_000 })),
      available: async () => [],
    };
    const r = home( { harness: port, newId: () => ID, parkIdleMs: 0 });
    await r.openTask({ persona: "p1", title: "t", brief: "b", place: { kind: "none" } });
    await r.whenStarted(ID);
    await waitFor(() => s.pendingPermission() && core.tasks.get(ID)!.attention === "needs_you", "asked");
    return { r, s };
  };
  const says = () => steps().filter((e) => e.body.role === "assistant").map((e) => e.body.text).join("\n");

  test("Ducter's own words don't answer it; the person's that are no option cancel it, and are the next turn", async () => {
    const { r, s } = await opened("permission-once");
    await r.send(ID, "W0", undefined, "ducter");
    expect(s.pendingPermission()).toBeDefined();
    await r.send(ID, "W1 use the other folder", undefined, "user", "c1");
    await waitFor(() => !s.busy() && says().includes("from the fake agent."), "the next turn");
    expect(says()).toContain("Cancelled.");
    await waitFor(() => !owedFrom(core.events as LogEvent[]).owed.length, "all of it said");
    await r.dispose();
  });

  test("a Stop cancels it, and nothing runs until the next words", async () => {
    const { r, s } = await opened("permission-once");
    core.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: "d1", taskId: ID, question: "Run a command" } } as never); // as core asks it
    await r.send(ID, "W0", undefined, "ducter");
    await r.interrupt(ID);
    await waitFor(() => !s.busy(), "over");
    await Bun.sleep(50);
    expect([s.pendingPermission(), s.busy(), core.tasks.get(ID)!.attention]).toEqual([undefined, false, "blocked"]);
    expect(core.tasks.get(ID)!.pendingDecisionId).toBeUndefined();
    expect(owedFrom(core.events as LogEvent[]).owed.map((o) => o.text)).toEqual(["W0"]);
    await r.dispose();
  });
});

// ---------- all of it at random ----------

function dice(seed: number) {
  let x = seed * 2654435761;
  return (n: number) => {
    x = (Math.imul(x ^ (x >>> 15), 2246822519) + 0x9e3779b9) | 0;
    return ((x ^ (x >>> 13)) >>> 0) % n;
  };
}

/** Every accepted word read, in the order accepted; twice only where the agent was told it might be. */
function check(a: Agent, accepted: string[], refused: string[], why: string, persons: Set<string>, exact = false) {
  // The record a moved task hands its next agent quotes what was said; it isn't said again there.
  a.read = a.read.map((x) => x.replace(/<record>[\s\S]*<\/record>/, "").replace(/What the user said to it since[\s\S]*?\n\n/, ""));
  const firsts = accepted.map((w) => a.read.findIndex((x) => x.includes(w)));
  expect({ why, lost: accepted.filter((_, i) => firsts[i]! < 0) }).toEqual({ why, lost: [] });
  for (const w of accepted) {
    const said = heard(a, w);
    if (exact) expect({ why, w, n: said.length }).toEqual({ why, w, n: 1 });
    for (const again of said.slice(1)) expect({ why, w, told: again.includes(MAYBE_HAD) }).toEqual({ why, w, told: true });
  }
  // An agent that takes nothing mid-turn: the person's words wait for the turn's end (D325), apart from the others'.
  for (const line of a.steer ? [accepted] : [accepted.filter((w) => persons.has(w)), accepted.filter((w) => !persons.has(w))]) {
    const at = line.map((w) => (a.read.findIndex((x) => x.includes(w)) + 1) * 1e6 + a.read.find((x) => x.includes(w))!.indexOf(w));
    expect({ why, order: at }).toEqual({ why, order: [...at].sort((x, y) => x - y) });
  }
  expect({ why, refused: refused.filter((w) => heard(a, w).length) }).toEqual({ why, refused: [] });
}

/** `DUCTER_WORDS_SEEDS=101-200` runs those; a seed that fails prints its Log. */
const SEEDS = ((s) => (s ? Array.from({ length: (s[1] ?? s[0]!) - s[0]! + 1 }, (_, i) => s[0]! + i) : [
  ...Array.from({ length: 12 }, (_, i) => i + 1),
  7033, // words given just as a turn ends, on a computer that can't say so: that end isn't their turn's
  7274, // it can't say what an asking held, then a Stop and a move: they may have had them
  842, // an After message said behind newer words, after a Stop
  1000, // a word quoted in a moved task's record counted as read
  835, // held for after a turn whose process dies with the task done meanwhile
  1433, // asked, the home restarts, that session dies before it is asked again: it may have had them
  1437, 1811, // a second Stop that fails lets go of what the first one holds
  1878, // the end of the turn before, on its way as the next one's words are taken
  1969, // asked again after the link was down, with a newer word: the first echo is the first word's
  294, // words given back in the order they were given, whoever has them
  1078, // a home that stopped says nothing of a move it had under way
  95, // a home that stopped opens no session
  947, // a resume that failed after another start took its place says nothing
  1051, // a Stop just after the agent's own turn, undone by the ask for a report
  118, // a Stop while it moves outlives the move
  2767, // accepted as the home takes its session up again: never asked before (there)
  2032, // a worker that can't say which words it had: the ones beside the first may be there (there, older)
]))(process.env.DUCTER_WORDS_SEEDS?.split("-").map(Number));
for (const [kind, taps, lends, pauses] of [["here"], ["there"], ["there, older"], ["here", true], ["there", true], ["there, older", true], ["here", true, true], ["there", true, true], ["there, older", true, true], ["here", false, false, true], ["there", false, false, true]] as const)
  test(`any order of words, deaths, restarts${kind === "here" ? "" : ", link drops"}: nothing lost, doubled or out of order (${kind}${taps ? ", with the person's taps to commit" : ""}${lends ? ", its session lent and taken back" : ""}${pauses ? ", paused after stopping without a report" : ""})`, async () => {
    let pausesSeen = 0;
    for (const seed of SEEDS) {
      rmSync(dir, { recursive: true, force: true });
      dir = mkdtempSync(join(tmpdir(), "ducter-words-"));
      core = fake(dir);
      const roll = dice(seed);
      const a = new Agent();
      a.steer = roll(4) !== 0;
      a.slow = roll(2) === 0;
      a.echo = ([true, "words", false] as const)[roll(3)]!;
      a.drops = roll(2) === 0;
      core.places = places();
      // D1164: paused after stopping again and again: only the person's word ends it, as core's stalls.ts does.
      let paused = false;
      const pausing = dice(seed + 29947);
      core.stalls = { paused: (id) => paused && id === ID, asked: () => {} };
      core.log.subscribe((e) => {
        const b = e.body as Bodies["task_event"];
        if (!paused || e.kind !== "task_event" || b.role !== "user" || (b.from ?? "user") !== "user") return;
        paused = false;
        r.goOn!(ID);
      });
      const hangs = roll(3) === 0; // some agents don't answer a send
      const o = hangs ? { sendAnswerMs: 60 } : {};
      a.outcomes = roll(3) !== 0; // an ACP agent from before D1155 didn't say how a turn ended
      const early = kind === "here" && roll(3) === 0; // the first things happen while it still opens
      a.opening = early ? 15 : 0;
      const w = kind === "here" ? undefined : await there(a, o);
      if (kind === "there, older") older();
      let r = w ? w.runner() : early ? home( { harness: a, newId: () => ID, parkIdleMs: 0, integrate: a.integrate, ...o }) : await open(a, o);
      const log: string[] = early ? ["(opening)"] : [];
      if (early) {
        void r.openTask({ persona: "p1", title: "t", brief: "b", place: { kind: "none" } });
        await waitFor(() => a.specs.length === 1, "opening");
        a.opening = 0;
      }
      const accepted: string[] = [];
      const refused: string[] = [];
      const persons = new Set<string>();
      const asking: { name: string; from: string; open: boolean }[] = [];
      let deaths = 0;
      let budget = 3; // sessions that may be opened: for its start, its words (once more when that one is gone), each thing that befell it
      const pending: Promise<unknown>[] = [];
      let up = true; // its computer's link
      /** Words a Stop came for: they may wait, and until something is asked again they do. */
      let stopped = new Set<string>();
      /** What was cancelled, or over, with them waiting: let go of, on record. */
      const letGone = () => new Set(said("letGo").map((n) => (core.events.find((e) => e.seq === n)!.body as Bodies["task_event"]).text!));
      /** Words nobody asked of the task: under a Stop they wait. */
      const byItself = new Set<string>();
      const standing = () => owedFrom(core.events as LogEvent[]).stands;
      const unheard = () => accepted.filter((x) => !refused.includes(x) && !letGone().has(x) && !heard(a, x).length);
      // D1161: lent to the person's terminal and taken back, as core's in-terminal.ts does it.
      let row: { stopped?: boolean; theirs?: boolean } | undefined;
      let settling: Promise<void> | undefined;
      let linkLost = false;
      core.lent = (id) => !!row && id === ID;
      const letGo = () =>
        (settling ??= (async () => {
          const mine = row;
          const by = r;
          if (!mine || mine.theirs) return;
          if (core.tasks.get(ID)?.residency === "hot" && !mine.stopped) (mine.stopped = true), await by.interrupt(ID, { own: true }).catch(() => {});
          if (row !== mine || by !== r || !(await by.letGo!(ID).catch(() => ({ ok: false }))).ok || row !== mine || by !== r) return;
          if (!by.sessionOf!(ID)) return takeBack(); // it moved, and never started there
          if (a.live.some((s) => s.state === "live") || a.openings) {
            // Core looks there too, and waits: one its computer kept past a lost link is closed as nobody's (D778).
            if (w && linkLost) return w.orphans();
            a.wrong.push("the person has it, and a session of Ducter's is open");
          }
          mine.theirs = a.yours = true;
          if (a.commit) a.wrong.push("the person has it during a commit");
        })().finally(() => (settling = undefined)));
      const takeBack = () => {
        log.push(row?.theirs ? "back" : "not now");
        row = undefined;
        a.yours = false;
        budget += 2;
        r.goOn!(ID);
      };
      /** Nothing more is asked and its turns end: what is true then of its card and of every word. */
      const settles = async () => {
        if (row) {
          // Lent: it gets there, every word waits, and nothing is said or opened.
          const last = a.live.at(-1);
          if ((last && last.state === "mute") || !up || a.dies || a.stillborn) return;
          a.hang = a.loses = a.unreachable = false;
          for (const t0 = Date.now(); row && !row.theirs && Date.now() - t0 < 4000; await Bun.sleep(5)) a.commit?.("succeeds"), a.live.at(-1)?.end(), await Promise.race([letGo(), Bun.sleep(50)]);
          if (!row) return;
          const [reads, opens] = [a.read.length, a.specs.length];
          await Bun.sleep(10);
          const c = core.tasks.get(ID)!;
          const { owed, unread } = owedFrom(core.events as LogEvent[]);
          const seen = [...owed, ...unread, ...(c.held ?? [])].map((x) => x.text);
          const why = `${kind} seed ${seed}: ${log.join(", ")}`;
          expect({ why, theirs: !!row.theirs, working: c.attention === "working", unseen: unheard().filter((x) => !seen.includes(x)), reads: a.read.length, opens: a.specs.length }).toEqual({ why, theirs: true, working: false, unseen: [], reads, opens });
          return;
        }
        a.commit?.("succeeds");
        const last = a.live.at(-1);
        if (!last || last.state === "mute" || !up || a.dies || a.stillborn) return; // gone with its stream still open: nothing says so until the next words
        await Promise.race([Promise.all(pending), Bun.sleep(3000)]);
        a.hang = a.loses = a.unreachable = false;
        let wrong: object = {};
        for (let ok = 0, t0 = Date.now(); ok < 4 && Date.now() - t0 < 4000; ) {
          await Bun.sleep(5);
          a.commit?.("succeeds");
          a.last.end();
          const c = core.tasks.get(ID)!;
          const left = unheard();
          // Every word of the person's (and all the others kept): heard, or still seen waiting, for a reason.
          const seen = [...owedFrom(core.events as LogEvent[]).owed.map((x) => x.text), ...(c.held ?? []).map((h) => h.text)];
          wrong = {
            idle: c.attention === "working" && !a.last.turn && !a.last.waiting.length ? "its card says working and nothing runs" : "",
            unseen: left.filter((x) => !seen.includes(x)),
            restart: Bun.deepEquals(stopAfterRestart(core.events as LogEvent[], ID), core.tasks.stopOf(ID)) ? "" : "a restart would read its Stop another way",
            stuck: paused || ["failed", "done", "dropped"].includes(c.attention) ? [] : left.filter((x) => !stopped.has(x) && !(byItself.has(x) && standing())),
          };
          ok = Object.values(wrong).every((v) => !v.length) ? ok + 1 : 0;
          if (a.last.state === "mute") return;
        }
        expect({ why: `${kind} seed ${seed}: ${log.join(", ")}`, ...wrong }).toEqual({ why: `${kind} seed ${seed}: ${log.join(", ")}`, idle: "", unseen: [], restart: "", stuck: [] });
      };
      const fails = (err: unknown) => {
        console.log("OPS", kind, log.join(", "));
        for (const x of a.read) console.log("READ", JSON.stringify(x));
        for (const e of core.events) console.log(e.seq, e.kind, JSON.stringify({ ...(e.body as object), taskId: undefined }).slice(0, 260));
        throw err;
      };
      const chance = dice(seed + 9973);
      const lending = dice(seed + 19937);
      const tapped = new Set<Promise<unknown>>();
      for (let i = 0; i < 24; i++) {
        // D1159: the person taps Merge / Open draft PR, and some steps later it is over.
        if (taps && a.live.length && chance(4) === 0) {
          const how = (["succeeds", "fails", "times out"] as const)[chance(3)]!;
          if (a.commit) log.push(`commit ${how}`), a.commit(how);
          else {
            const p = chance(2) ? r.merge!(ID) : r.openPr!(ID, { commit: "t" });
            tapped.add(p);
            void p.catch(() => {}).then(() => tapped.delete(p));
            if (w) await Bun.sleep(1);
            log.push(a.commit ? "tap: committing" : "tap");
          }
        }
        if (lends && (row || r.sessionOf!(ID)) && lending(5) === 0) {
          if (!row) log.push("lent"), deaths++, (row = {});
          else if (lending(2)) takeBack();
          if (row) await Promise.race([letGo(), Bun.sleep(lending(4))]);
        }
        if (pauses && !paused && a.live.length && !a.last.turn && !a.last.waiting.length && !unheard().length && core.tasks.get(ID)?.attention !== "working" && pausing(2) === 0) {
          log.push("paused"), pausesSeen++;
          paused = true;
          // Nothing Ducter or the partner says goes to it: a kept word waits, the rest go back to whoever asked.
          const [reads, name] = [a.read.length, `<W${seed}.${i}p>`];
          accepted.push(name), byItself.add(name);
          await r.send(ID, name, undefined, "ducter", name, undefined, { keep: true });
          expect(await r.send(ID, "a round", undefined, "ducter", undefined, undefined, { keep: false }).then(() => "sent", () => "back")).toBe("back");
          if (pausing(2)) await settles().catch(fails);
          else await Bun.sleep(5);
          expect({ why: `${kind} seed ${seed}: ${log.join(", ")}`, said: a.read.slice(reads).filter((x) => x.includes(name) || x.includes("a round")) }).toEqual({ why: `${kind} seed ${seed}: ${log.join(", ")}`, said: [] });
          budget += 2;
        }
        const op = roll(24);
        if (!a.live.length && (op === 6 || op === 7 || op === 8 || op === 9 || op === 11 || op === 18)) continue; // it hasn't opened
        const name = `<W${seed}.${i}>`;
        if (op < 6) {
          const from = (["user", "partner", "ducter"] as const)[roll(3)]!;
          log.push(`${from} ${name}`);
          // A queued order: the person's After this is held apart by design (D325), so only plain words here.
          const told = from === "partner" && !!roll(2); // a chat's words passed on, not the partner's own
          const asks = from === "user" || (from === "partner" && !told);
          const p = r.send(ID, name, undefined, from, name, undefined, from === "partner" ? (told ? { keep: true } : { conversation: true }) : undefined);
          const mine = { name, from, open: true };
          asking.push(mine);
          pending.push(p.catch(() => void (mine.open && refused.push(name))).finally(() => (mine.open = false)));
          budget += 2;
          if (asks) stopped = new Set();
          else byItself.add(name);
          accepted.push(name);
          if (from === "user") persons.add(name);
          if (roll(2)) await p.catch(() => {});
        } else if (op === 6) log.push("step"), a.last.step();
        else if (op === 7) log.push("end"), a.last.end();
        else if (op === 8) log.push("exit"), deaths++, a.last.exit();
        else if (op === 9) {
          // Its link goes; or its process does: its stream ends and says nothing of why, or doesn't even end.
          const how = w ? "drop" : roll(2) ? "ends unsaid" : "vanish";
          log.push(how);
          if (w) w.drop(), (up = false), (linkLost = true);
          else deaths++, how === "vanish" ? a.last.vanish() : await a.last.close();
        }
        else if (op === 10) log.push("rise"), w?.rise(), (up = true);
        else if (op === 11) log.push("killed"), deaths++, a.last.exit(KILLED);
        else if (op === 12) log.push("dies at its next send"), deaths++, (a.dies = 1 + roll(3)), (budget += 2);
        else if (op === 13) log.push("dies as it opens"), deaths++, (a.stillborn = 1 + roll(3)), (budget += 2);
        else if (op === 14) hangs && (log.push("never answers"), deaths++, roll(2) ? (a.hang = true) : (a.loses = true));
        else if (op === 15) {
          if (roll(4) === 0) a.unreachable = true;
          log.push(a.unreachable ? "Stop that doesn't get there" : "Stop"), deaths++;
          const before = new Set(accepted);
          const by = r;
          const p = r.interrupt(ID).then(() => void (by === r && (stopped = before)), () => {}); // not one a home that is gone still had on its way
          if (roll(2)) await p;
          else await Promise.race([p, Bun.sleep(0)]), pending.push(p);
        } else if (op === 16) {
          log.push("move"), deaths++;
          budget += 2;
          const p = r.switchBody!(ID, a.specs.at(-1)!.harness === "codex" ? "claude-code" : "codex").catch(() => {});
          if (roll(2) && !tapped.size) await p; // it waits for the commit, or for its computer to say how it went
        } else if (op === 17) {
          if (roll(3)) continue;
          log.push("done"), deaths++;
          core.tasks.setState(ID, "done", core.tasks.get(ID)!.residency);
        } else if (op === 18) {
          if (!a.last.own()) continue;
          log.push("its own turn"), deaths++;
          if (taps) await Bun.sleep(5); // the home hears of it
          const c = core.tasks.get(ID)!;
          if (c.attention === "blocked") core.tasks.setState(ID, "working", "hot");
        } else if (op === 19) {
          if (roll(3)) continue;
          log.push("cancel, undone"), deaths++;
          budget += 2;
          await r.drop(ID);
          stopped = new Set();
          await r.undrop!(ID).catch(() => {});
        } else if (op === 20 || op === 21) {
          log.push("settles");
          await settles().catch(fails);
        } else if (op === 22) {
          // A Stop, and nothing after it: whatever it held isn't said.
          const s = a.live.at(-1);
          if (row || !up || s?.state === "mute" || a.dies || a.stillborn || a.unreachable || core.tasks.get(ID)?.attention === "failed") continue;
          log.push("Stop, and nothing more"), deaths++;
          const before = new Set(accepted);
          if (!(await r.interrupt(ID).then(() => true, () => false))) continue;
          stopped = before;
          await Bun.sleep(1);
          // Nor does what Ducter says by itself start it again.
          if (i % 2 && standing()) accepted.push(name), byItself.add(name), await r.send(ID, name, undefined, "ducter", name);
          const waits = unheard();
          const turns = a.read.length;
          await settles().catch(fails);
          try {
            expect({ why: `${kind} seed ${seed}: ${log.join(", ")}`, said: waits.filter((x) => heard(a, x).length), turns: a.read.length - turns }).toEqual({ why: `${kind} seed ${seed}: ${log.join(", ")}`, said: [], turns: 0 });
          } catch (err) {
            fails(err);
          }
        } else {
          log.push("restart");
          if (row) row.stopped = false; // the new home asks it to stop again
          settling = undefined;
          linkLost = true;
          tapped.clear();
          if (!w) deaths++;
          pending.length = 0; // whoever asked the old home hears nothing more
          const cut = asking.filter((x) => x.open && !steps().some((e) => (e.body as { clientId?: string }).clientId === x.name));
          for (const x of asking) x.open = false;
          if (w) await w.restart(), (r = w.runner()), (up = true);
          else r = await restart(r, a, o);
          budget += 2;
          // Not answered, and not on the Log: the person's app sends it again, the partner's call was cut off with it.
          for (const x of cut)
            if (x.from === "user") accepted.push(...accepted.splice(accepted.indexOf(x.name), 1)), pending.push(r.send(ID, x.name, undefined, "user", x.name).catch(() => void refused.push(x.name)));
            else refused.push(x.name);
        }
        if (op === 8 || op === 9 || op === 10 || op === 11) budget += 2;
        if (roll(2)) await Bun.sleep(roll(4));
      }
      w?.rise();
      up = true;
      a.commit?.("fails");
      if (row) takeBack();
      a.hang = a.loses = a.unreachable = false;
      a.dies = a.stillborn = 0;
      persons.add(`<W${seed}.last>`);
      accepted.push(`<W${seed}.last>`); // a session nobody hears from is noticed by the next words
      pending.push(r.send(ID, `<W${seed}.last>`, undefined, "user", `<W${seed}.last>`));
      await Promise.race([Promise.all(pending), Bun.sleep(3000)]);
      // It goes on working until nothing is left to hear.
      for (let quiet = 0, n = -1, t0 = Date.now(); quiet < 6 && Date.now() - t0 < 5000; ) {
        await Bun.sleep(5);
        a.commit?.("fails"); // a tap a computer that was away took up as it came back
        a.last.end();
        // Its card says it couldn't carry on: the one way on is the person's Try again.
        if (core.tasks.get(ID)?.attention === "failed" && (!a.last.turn || a.last.state !== "live")) (budget += 2), await r.reopen!(ID).catch(() => {});
        const waits = unheard().length > 0; // up to the time above
        quiet = !waits && a.read.length === n && !a.last.waiting.length && a.last.state === "live" ? quiet + 1 : 0;
        n = a.read.length;
      }
      try {
        // A task that was over with them waiting let go of them, and said so.
        const gone = letGone();
        const open = a.specs.length;
        await Bun.sleep(10);
        expect({ seed, log, more: a.specs.length - open }).toEqual({ seed, log, more: 0 });
        expect({ seed, log, over: Math.max(0, open - budget - 2) }).toEqual({ seed, log, over: 0 });
        check(a, accepted.filter((x) => !refused.includes(x) && !gone.has(x)), refused.filter((x) => !gone.has(x)), `${kind} seed ${seed}: ${log.join(", ")}`, persons, !!w && !deaths);
        stopped = new Set();
        await settles();
        expect({ seed, log, wrong: a.wrong }).toEqual({ seed, log, wrong: [] });
      } catch (err) {
        fails(err);
      }
      w ? await w.close() : await r.dispose();
    }
    if (pauses) expect(pausesSeen).toBeGreaterThan(0);
  }, 60_000 + SEEDS.length * 3000);

test("the note that it may have had them is said only when it may: never after a start that failed, again once a session opened (D1155)", () => {
  const e = (seq: number, raw: object, text?: string) => ({ seq, kind: "task_event", body: { taskId: ID, role: text ? "user" : "system", from: text ? "user" : "runner", ...(text ? { text } : {}), raw } }) as unknown as LogEvent;
  const accepted = e(1, { delivered: "turn", owed: true }, "go");
  expect(owedFrom([accepted]).owed[0]!.maybe).toBe(true);
  expect(owedFrom([accepted, e(2, { unsent: [1] })]).owed[0]!.maybe).toBe(false);
  expect(owedFrom([accepted, e(2, { unsent: [1] }), e(3, { open: { ms: 1 } })]).owed[0]!.maybe).toBe(true);
});

// ---------- D1161 (design/hand-to-ducter.md, "The other way"): two writers on one session, never ----------

describe("a task's session lent to the person's terminal", () => {
  let on = false;
  const lend = () => {
    on = true;
    core.lent = (id) => on && id === ID;
  };
  /** It is back: what waited is said. */
  const back = (r: ReturnType<typeof createRunner>) => ((on = false), r.goOn!(ID));
  beforeEach(() => void (on = false));
  const until = async (ok: () => Promise<boolean>, what: string) => {
    for (let i = 0; !(await ok()); i++) {
      if (i > 400) throw new Error(`never: ${what}`);
      await Bun.sleep(5);
    }
  };
  /** At rest, let go of, the person has it. */
  async function lentOne(a: Agent, o: object = {}) {
    const r = await open(a, o);
    await rest(a);
    lend();
    expect(await r.letGo!(ID)).toEqual({ ok: true });
    expect(a.last.state).toBe("ended");
    expect(core.tasks.get(ID)?.residency).toBe("parked");
    return r;
  }

  test("let go of only once nothing of it runs: not in a turn, not with background work, not while it opens", async () => {
    const a = new Agent();
    const r = await open(a);
    lend();
    expect(await r.letGo!(ID)).toEqual({ ok: false, why: "turn" });
    a.last.emit({ role: "system", raw: { kind: "background", background: { id: "b1", act: "started", what: "bun dev" } } });
    await Bun.sleep(5);
    await rest(a);
    expect(await r.letGo!(ID)).toEqual({ ok: false, why: "background" });
    expect(a.last.state).toBe("live");
    a.last.emit({ role: "system", raw: { kind: "background", background: { id: "b1", act: "ended" } } });
    await until(async () => (await r.letGo!(ID)).ok, "its job ended");
    expect(a.live.filter((s) => s.state === "live")).toHaveLength(0);
    // Every session opened is one the task had: nothing was woken for the job that ended.
    expect(a.specs).toHaveLength(1);
    back(r);
    await waitFor(() => a.live.length === 2 && a.last.turn, "what ended is said when it is back");
    await r.dispose();
  });

  test("a start under way as it is asked for: waited for, closed, and never one after", async () => {
    const a = new Agent();
    const r = await lentOne(a);
    back(r);
    a.opening = 30;
    const w = r.send(ID, "W1", undefined, "user");
    await waitFor(() => a.specs.length === 2, "opening");
    lend();
    expect(await r.letGo!(ID)).toEqual({ ok: false, why: "turn" });
    await w;
    expect(a.read.filter((x) => x.includes("W1"))).toEqual([]); // no turn began in it
    await until(async () => (await r.letGo!(ID)).ok, "closed");
    expect(a.live.every((s) => s.state === "ended")).toBe(true);
    back(r);
    await waitFor(() => heard(a, "W1").length === 1, "said when it is back");
    expect(a.specs.at(-1)!.resumeSessionId).toBe("native-1");
    await r.dispose();
  });

  test("words from anyone wait in the task's own list, through a restart, and are said once, in order", async () => {
    const a = new Agent();
    let r = await lentOne(a);
    for (const [w, from] of [["W1", "user"], ["W2", "ducter"], ["W3", "partner"]] as const) expect(await r.send(ID, w, undefined, from)).toEqual({ delivered: "queued" });
    expect(await r.send(ID, "/compact", undefined, "user")).toEqual({ delivered: "queued" });
    expect(r.waiting!(ID)).toBe(4);
    r = await restart(r, a);
    await Bun.sleep(30);
    expect(a.specs).toHaveLength(1);
    expect(r.waiting!(ID)).toBe(4);
    back(r);
    for (let i = 0; i < 6; i++) await Bun.sleep(10), a.last.end();
    const all = a.read.join("\n");
    expect(["W1", "W2", "W3"].map((w) => all.split(w).length - 1)).toEqual([1, 1, 1]);
    expect(all.indexOf("W1") < all.indexOf("W2") && all.indexOf("W2") < all.indexOf("W3")).toBe(true);
    expect(a.specs[1]!.resumeSessionId).toBe("native-1");
    await r.dispose();
  });

  test("the words its stop held go when it is back; ones the person's own Stop held before it don't", async () => {
    for (const own of [true, false]) {
      core = fake(dir);
      const a = new Agent();
      a.drops = true;
      const r = await open(a);
      await r.send(ID, "W1", undefined, "ducter"); // into the turn, unread
      if (!own) await r.interrupt(ID);
      lend();
      if (own) await r.interrupt(ID, { own: true });
      await until(async () => (await r.letGo!(ID)).ok, "closed");
      back(r);
      await Bun.sleep(30);
      expect(heard(a, "W1")).toHaveLength(own ? 1 : 0);
      await r.dispose();
      on = false;
    }
  });

  test("its process dies on its way out, in a turn: not resumed; the next words hear it was cut off", async () => {
    const a = new Agent();
    const r = await open(a);
    lend();
    a.last.exit(KILLED);
    await until(async () => (await r.letGo!(ID)).ok, "over");
    await Bun.sleep(30);
    expect(a.specs).toHaveLength(1);
    expect(core.tasks.get(ID)).toMatchObject({ attention: "blocked", residency: "parked" });
    back(r);
    await r.send(ID, "W1", undefined, "user");
    expect(heard(a, "W1")[0]).toContain("Your process ended in the middle of the work");
    await r.dispose();
  });

  test("a turn that ends with no report as it is let go: not asked for one", async () => {
    const a = new Agent();
    const r = await open(a);
    lend();
    a.last.end();
    await until(async () => (await r.letGo!(ID)).ok, "closed");
    expect(a.read).toHaveLength(1);
    back(r);
    await Bun.sleep(20);
    expect(a.specs).toHaveLength(1); // nothing waited, so nothing starts
    await r.dispose();
  });

  test("another model, agent, account or computer, a retry, a merge, a pull request: refused, and nothing opens or closes", async () => {
    const a = new Agent();
    const r = await lentOne(a);
    core.places = places();
    for (const x of [
      () => r.switchBody!(ID, "codex"),
      () => r.switchBody!(ID, "claude-code", "haiku"),
      () => r.switchAccount!(ID, 2),
      () => r.moveTask!(ID, { device: "w1", name: "vps" }),
    ])
      expect(await x()).toMatchObject({ ok: false, message: expect.stringContaining("their own terminal") });
    // D1159's shape: the person's client says it in their words.
    for (const x of [() => r.merge!(ID), () => r.openPr!(ID), () => r.openPr!(ID, { commit: "t" }), () => r.pushBranch!(ID)]) expect(await x()).toMatchObject({ ok: false, refusal: { code: "in_terminal" } });
    expect(await r.restartAt!(ID, { kind: "none" })).toMatchObject({ ok: false });
    await expect(r.reopen!(ID)).rejects.toThrow("their own terminal");
    // The person's own /model is kept for its next start.
    await r.send(ID, "/model haiku", undefined, "user");
    await Bun.sleep(20);
    expect(a.specs).toHaveLength(1);
    await r.dispose();
  });

  test("asked for as a session is about to open: its process never starts, and what it was for waits", async () => {
    const a = new Agent();
    const r = await open(a, { parkIdleMs: 15 });
    let end!: () => void;
    a.closing = new Promise<void>((x) => (end = x));
    await rest(a);
    await waitFor(() => core.tasks.get(ID)?.residency === "parked", "parked");
    const said = r.send(ID, "W1", undefined, "user"); // past every look but the last: it waits for the one before to close
    await Bun.sleep(20);
    lend();
    end();
    expect(await said).toEqual({ delivered: "queued" });
    await until(async () => (await r.letGo!(ID)).ok, "theirs");
    expect(a.specs).toHaveLength(1);
    back(r);
    await waitFor(() => heard(a, "W1").length === 1, "said when it is back");
    await r.dispose();
  });

  test("a commit, a merge or a push of its work under way: not theirs until it is over", async () => {
    for (const tap of ["merge", "draft PR", "its own PR"]) {
      core = fake(dir);
      const a = new Agent();
      const r = await open(a, { integrate: a.integrate });
      await rest(a);
      const p = tap === "merge" ? r.merge!(ID) : r.openPr!(ID, tap === "draft PR" ? { commit: "t" } : {});
      await waitFor(() => !!a.commit, "it runs");
      lend();
      expect([tap, await r.letGo!(ID)]).toEqual([tap, { ok: false, why: "turn" }]);
      expect(a.last.state).toBe("live");
      a.commit!("fails");
      await p;
      await until(async () => (await r.letGo!(ID)).ok, "theirs");
      await r.dispose();
      on = false;
    }
  });

  test("taken back as its session still closes: no commit begins until that is over", async () => {
    const a = new Agent();
    const r = await open(a, { integrate: a.integrate });
    await rest(a);
    let end!: () => void;
    a.closing = new Promise<void>((x) => (end = x));
    lend();
    const went = r.letGo!(ID);
    await Bun.sleep(5);
    back(r);
    await Bun.sleep(5);
    expect(await r.openPr!(ID, { commit: "t" })).toMatchObject({ ok: false, refusal: { code: "still_working" } });
    expect(a.commit).toBeUndefined();
    end();
    await went;
    const p = r.openPr!(ID, { commit: "t" });
    await waitFor(() => !!a.commit, "it runs now");
    a.commit!("succeeds");
    expect(await p).toMatchObject({ ok: true });
    await r.dispose();
  });

  test("cancelled and undone while they have it: still theirs", async () => {
    const a = new Agent();
    const r = await lentOne(a);
    await r.drop(ID);
    await r.undrop!(ID);
    await r.send(ID, "W1", undefined, "user");
    await Bun.sleep(20);
    expect(a.specs).toHaveLength(1);
    back(r);
    await waitFor(() => heard(a, "W1").length === 1, "said");
    await r.dispose();
  });

  test("a home that restarts with it at work, or already theirs: nothing is resumed", async () => {
    for (const theirs of [false, true]) {
      core = fake(dir);
      const a = new Agent();
      let r = await open(a);
      if (theirs) await rest(a);
      lend();
      if (theirs) await r.letGo!(ID);
      r = await restart(r, a);
      await Bun.sleep(30);
      expect(await r.letGo!(ID)).toEqual({ ok: true });
      expect(a.specs).toHaveLength(1);
      expect(core.tasks.get(ID)).toMatchObject({ residency: "parked" });
      await r.dispose();
      on = false;
    }
  });

  test("on another computer: closed there first, words wait through its link going and coming back", async () => {
    const a = new Agent();
    const w = await there(a);
    await rest(a);
    lend();
    expect(await w.runner().letGo!(ID)).toEqual({ ok: true });
    expect(a.last.state).toBe("ended");
    w.drop();
    await w.runner().send(ID, "W1", undefined, "user");
    await Bun.sleep(40);
    w.rise();
    await Bun.sleep(30);
    await w.restart();
    await Bun.sleep(30);
    expect(a.specs).toHaveLength(1);
    back(w.runner());
    await waitFor(() => heard(a, "W1").length === 1, "said when it is back");
    expect(a.specs.map((s) => s.resumeSessionId)).toEqual([undefined, "native-1"]);
    await w.close();
  });

  test("on another computer that is away, at work or not: not theirs until it says the session closed", async () => {
    for (const busy of [true, false]) {
      core = fake(dir);
      const a = new Agent();
      const w = await there(a);
      if (!busy) await rest(a);
      lend();
      w.drop();
      await Bun.sleep(40); // past its grace
      expect(await w.runner().letGo!(ID)).toEqual({ ok: false, why: "away" });
      w.rise();
      await Bun.sleep(20);
      if (busy) await w.runner().interrupt(ID, { own: true });
      await until(async () => (await w.runner().letGo!(ID)).ok, "closed there");
      expect(a.live.map((s) => s.state)).toEqual(["ended"]);
      await w.close();
      on = false;
    }
  });

  test("its close was never answered: not theirs, after a restart of the home either, until it is closed there", async () => {
    for (const restarts of [false, true]) {
      core = fake(dir);
      const a = new Agent();
      const w = await there(a);
      await rest(a);
      lend();
      const s = a.last;
      const link = core.workers!.link;
      let lost = true;
      core.workers!.link = (d) => {
        const l = link(d) as WorkerLink;
        return l && (Object.assign(Object.create(l), { call: (op: string, ...x: unknown[]) => (op === "close" && lost ? Promise.reject(new DeviceOfflineError("vps")) : (l.call as (...y: unknown[]) => unknown)(op, ...x)) }) as WorkerLink);
      };
      // The task's own link was read as it opened: a home that restarts reads this one.
      await w.restart();
      await waitFor(() => core.tasks.get(ID)?.residency === "warm", "taken up");
      const why = async () => ((x) => (x.ok ? "closed" : x.why))(await w.runner().letGo!(ID));
      await until(async () => (await why()) === "away", "asked to close");
      expect(await why()).toBe("away");
      expect(s.state).toBe("live");
      if (restarts) await w.restart(), await Bun.sleep(20);
      lost = false;
      await until(async () => (await w.runner().letGo!(ID)).ok, "closed there");
      expect(s.state).toBe("ended");
      expect(a.live).toHaveLength(1);
      await w.close();
      on = false;
    }
  });

  test("a home that restarts as its computer works on: taken up only to be closed there", async () => {
    const a = new Agent();
    const w = await there(a);
    await waitFor(() => a.last.turn, "at work");
    lend();
    await w.restart();
    await Bun.sleep(30);
    expect(await w.runner().letGo!(ID)).toEqual({ ok: false, why: "turn" });
    await w.runner().interrupt(ID, { own: true });
    await until(async () => (await w.runner().letGo!(ID)).ok, "closed there");
    expect(a.live.map((s) => s.state)).toEqual(["ended"]);
    await w.close();
  });

  test("taken back as that program is still letting go: the same session, never a new one beside it", async () => {
    const a = new Agent();
    const r = await lentOne(a, { heldWaitMs: 1 });
    const mine = a.last.id;
    await r.send(ID, "W1", undefined, "user");
    a.held = 2;
    back(r);
    await waitFor(() => heard(a, "W1").length === 1, "said in it");
    expect(a.last.id).toBe(mine);
    await rest(a);
    // Someone keeps it open: it fails, says so, and the session is still the one to go on in.
    lend();
    await until(async () => (await r.letGo!(ID)).ok, "let go of again");
    on = false;
    a.held = 99;
    const opened = a.live.length;
    await r.send(ID, "W2", undefined, "user").catch(() => {});
    await waitFor(() => core.tasks.get(ID)?.attention === "failed", "said it can't");
    expect(a.live).toHaveLength(opened);
    expect(a.specs.slice(1).every((s) => s.resumeSessionId === mine)).toBe(true);
    a.held = 0;
    await r.send(ID, "W3", undefined, "user");
    await waitFor(() => heard(a, "W3").length === 1, "goes on");
    expect(a.last.id).toBe(mine);
    await r.dispose();
  });

  test("no session opens beside the one before it, however long that takes to close: not now, or a word as it parks", async () => {
    for (const how of ["not now", "parked"]) {
      core = fake(dir);
      const a = new Agent();
      const r = await open(a, { heldWaitMs: 1, ...(how === "parked" ? { parkIdleMs: 15 } : {}) });
      const s = a.last;
      let end!: () => void;
      a.closing = new Promise<void>((x) => (end = x));
      await rest(a);
      let went: Promise<unknown> | undefined;
      if (how === "parked") await waitFor(() => core.tasks.get(ID)?.residency === "parked", "parked");
      else lend(), (went = r.letGo!(ID)), await Bun.sleep(5);
      const said = r.send(ID, "W1", undefined, "user");
      if (went) await said, back(r);
      await Bun.sleep(60); // far past every try at a held session
      expect([how, a.specs.length, s.state]).toEqual([how, 1, "live"]);
      end();
      await Promise.all([went, said]);
      await waitFor(() => heard(a, "W1").length === 1, "said");
      expect([a.specs.length, s.state, core.tasks.get(ID)?.attention]).toEqual([2, "ended", "working"]);
      await r.dispose();
    }
  });

  for (const where of ["here", "a worker"] as const)
    test(`the home restarts while its session still closes, words waiting: the next one opens it once that has ended (${where})`, async () => {
      const a = new Agent();
      const w = where === "here" ? undefined : await there(a);
      const r = w ? w.runner() : await open(a);
      await rest(a);
      const s = a.last;
      let end!: () => void;
      a.closing = new Promise<void>((x) => (end = x));
      lend();
      void r.letGo!(ID).catch(() => {});
      await Bun.sleep(5);
      back(r);
      void r.send(ID, "W1", undefined, "user").catch(() => {});
      await Bun.sleep(5);
      const again = w ? w.restart().then(() => w.runner()) : restart(r, a);
      await Bun.sleep(80);
      expect([a.specs.length, s.state]).toEqual([1, "live"]);
      end();
      const r2 = await again;
      await waitFor(() => heard(a, "W1").length === 1, "said");
      expect([a.specs.length, a.last.id, s.state]).toEqual([2, s.id, "ended"]);
      await (w ? w.close() : r2.dispose());
    });

  test("a close that takes longer than a start waits: nothing new opens, no failed card, and it goes on when it has closed", async () => {
    for (const how of ["words", "work"]) {
      core = fake(dir);
      const a = new Agent();
      const r = await open(a, { closeWaitMs: 100, parkIdleMs: 15 });
      let end!: () => void;
      a.closing = new Promise<void>((x) => (end = x));
      const s = a.last;
      let said: Promise<unknown> | undefined;
      if (how === "words") {
        await rest(a);
        await waitFor(() => core.tasks.get(ID)?.residency === "parked", "parked");
        said = r.send(ID, "W1", undefined, "user");
      } else said = r.switchBody!(ID, "codex"); // at work: it is to go on with the other one
      await Bun.sleep(150); // past one wait, and within where a second one would be
      expect([how, a.specs.length, core.tasks.get(ID)?.attention === "failed", s.state]).toEqual([how, 1, false, "live"]);
      end();
      await said;
      await waitFor(() => a.specs.length === 2, "opened");
      if (how === "words") {
        await waitFor(() => heard(a, "W1").length === 1, "said");
        expect(a.specs[1]!.resumeSessionId).toBe(s.id); // the same one, never a new one from its record
      }
      await waitFor(() => core.tasks.get(ID)?.attention === "working", "at work");
      await r.dispose();
    }
  });

  test("a session of this computer nobody can say has ended: a failed start, and Try again asks once more", async () => {
    const a = new Agent();
    const r = await open(a, { parkIdleMs: 15 });
    const s = a.last as { shut?: () => Promise<boolean> };
    s.shut = async () => false;
    await rest(a);
    await waitFor(() => core.tasks.get(ID)?.residency === "parked", "parked");
    await Bun.sleep(5);
    await r.send(ID, "W1", undefined, "user").catch(() => {});
    await waitFor(() => core.tasks.get(ID)?.attention === "failed", "failed");
    expect([core.tasks.get(ID)?.residency, core.tasks.get(ID)?.cant?.resume, a.specs.length]).toEqual(["parked", true, 1]);
    s.shut = async () => true;
    await r.reopen!(ID);
    await waitFor(() => heard(a, "W1").length === 1, "said");
    expect(a.specs.map((x) => x.resumeSessionId)).toEqual([undefined, a.live[0]!.id]);
    await r.dispose();
  });

  test("the session it is on is what the runner has: none until it began, and never the Log's older one", async () => {
    const a = new Agent();
    const r = await open(a);
    await rest(a);
    const mine = a.last.id;
    expect(r.sessionOf!(ID)).toEqual({ harness: "claude-code", id: mine, cwd: a.specs[0]!.cwd!, device: "local" });
    expect(r.taskOfSession!(mine)).toBe(ID);
    await r.switchBody!(ID, "codex");
    expect(r.sessionOf!(ID)?.id).not.toBe(mine);
    expect(r.taskOfSession!(mine)).toBe(ID);
    expect(r.sessionOf!("nobody")).toBeUndefined();
    await r.dispose();
  });
});
