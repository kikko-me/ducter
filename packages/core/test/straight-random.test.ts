// D-PENDING-ANSWER: random lives of one task and what is said to it, over the real straight.ts and Log. Whatever the
// order of what the task says, readings that finish, fail or take long, Ducter's turns, stops, moves, the task let
// go of and restarts: every result reaches the person, nothing is said twice, no instruction is lost or done twice.
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies, LogEvent, TaskCard } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import type { DecideQuestion, DecideRead } from "../src/decide.ts";
import { openLog } from "../src/log.ts";
import { createStraight, type Straight } from "../src/straight.ts";

const RUNS = Number(process.env.STRAIGHT_RUNS ?? 300);
const SEED = Number(process.env.STRAIGHT_SEED ?? 1);

function random(seed: number) {
  let a = seed * 0x9e3779b1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Messages are "ask#1", "do#2" or both; a task's result for the first is "RESULT#1: ...", anything else it says is a remark. */
const asksOf = (s: string) => [...s.matchAll(/ask#(\d+)/g)].map((m) => m[1]!);
const results = (s: string) => [...s.matchAll(/RESULT#(\d+)/g)].map((m) => m[1]!);
function truth(q: DecideQuestion): string {
  const part = (name: string) => q.state.split(name)[1] ?? "";
  if (q.door === "work") return q.options[0]!.id;
  if (q.id.startsWith("asks")) return asksOf(q.state).length ? (q.state.includes("do#") ? "both" : "asks") : "no";
  const [message, said] = [q.state.split("SHOWN:")[0]!, part("SHOWN:").split(/\n\n(?=p\d+, not seen)/)];
  const wants = asksOf(message);
  if (!wants.length) return "no";
  const at = said.findIndex((t) => results(t).some((n) => wants.includes(n)));
  return at < 0 ? "open" : at === 0 ? "shown" : `p${at}`;
}

async function life(seed: number): Promise<string[]> {
  const rnd = random(seed);
  const pick = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const trail: string[] = [];
  const dir = mkdtempSync(join(tmpdir(), "straight-random-"));
  const clock = new (class extends FakeClock {
    set = 0; // timers for now or earlier
    override setTimeout(fn: () => void, ms: number) {
      if (ms <= 0) this.set++;
      return super.setTimeout(fn, ms);
    }
  })();
  const log = openLog({ path: join(dir, "ducter.db"), persona: "default", clock });
  const card = { taskId: "t1", title: "Sorter", attention: "working", residency: "warm", place: { kind: "none" }, updatedAt: new Date(clock.now()).toISOString() } as unknown as TaskCard;
  const event = (b: Partial<Bodies["task_event"]>) => log.append({ stream: "task:t1", origin: "task", kind: "task_event", body: { taskId: "t1", ...b } as Bodies["task_event"] });

  // The task's agent, as the runner tells of it.
  let gone = false;
  let stopped = false;
  let saying = "";
  const inbox: { seq: number; id: string; text: string }[] = []; // said to it, not read yet
  const heard = new Map<string, { at: number; text: string }>(); // by straight id
  let opening: string[] = [];
  const past = new Set<string>();
  const piece = (end?: "theirs" | "own") => (saying || end) && s.said("t1", saying, end) !== null && (saying = "");
  const start = () => ((card.residency = "hot"), (card.attention = "working"), (opening = inbox.map((w) => w.id)));
  const take = (how: "read" | "settled") => {
    if (!inbox.length) return;
    if (how === "read") piece();
    const e = event({ role: "system", from: "runner", raw: { [how]: inbox.map((w) => w.seq) } });
    for (const w of inbox.splice(0)) heard.set(w.id, { at: e.seq, text: w.text });
  };
  const tool = () => {
    if (card.residency !== "hot") return;
    if (opening.length) take("settled"), (opening = []);
    piece();
    event({ role: "tool", tool: { name: "Bash", input: "", ok: true } as never });
    take("read");
  };
  const speak = (text: string) => {
    if (opening.length) take("settled"), (opening = []);
    event({ role: "assistant", text });
    saying += text;
  };
  const end = () => {
    if (card.residency !== "hot") return;
    const theirs = opening.length > 0 || turnTheirs;
    if (opening.length) take("settled"), (opening = []);
    card.residency = "warm";
    for (const id of heard.keys()) past.add(id);
    piece(theirs ? "theirs" : "own");
    turnTheirs = false;
    if (inbox.length) start(), (turnTheirs = true);
  };
  let turnTheirs = false;
  const drop = () => {
    if (gone) return;
    gone = true;
    saying = "";
    card.residency = "cold" as never;
    card.attention = "dropped";
    if (inbox.length) event({ role: "system", from: "runner", raw: { letGo: inbox.splice(0).map((w) => w.seq) } });
    log.append({ stream: "task:t1", origin: "system", kind: "task_state", body: { taskId: "t1", attention: "dropped", residency: "cold" } as never });
  };

  // Ducter's partner: one turn at a time over what reached it.
  let queue: LogEvent[] = [];
  let turn: LogEvent[] | undefined;
  const taken = new Map<number, number>(); // messages it was told are all its own
  const turnsOn = new Map<number, number>();
  const beginTurn = () => {
    if (turn || !queue.length) return;
    const batch = [...new Map(queue.splice(0).map((e) => [e.seq, e])).values()].filter((e) => s.still(e.seq));
    if (!batch.length) return;
    turn = batch;
    for (const e of batch) {
      turnsOn.set(e.seq, (turnsOn.get(e.seq) ?? 0) + 1);
      const h = s.helps(e.seq);
      if (!h || !h.taskId) taken.set(e.seq, (taken.get(e.seq) ?? 0) + 1);
    }
  };
  const endTurn = (how: "says" | "silent" | "cut") => {
    const batch = turn;
    if (!batch) return;
    turn = undefined;
    if (how === "says") log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: `ducter ${log.head()}`, replyTo: batch.at(-1)!.seq } });
    for (const e of batch) s.helped(e.seq, how !== "cut");
    if (how === "cut") {
      for (const e of batch) if (!s.helps(e.seq)?.taskId) taken.set(e.seq, (taken.get(e.seq) ?? 1) - 1);
      queue.unshift(...batch);
    }
  };

  // Readings: open until the run finishes or fails them.
  const lost = new Set<string>();
  let [full, tries] = [false, 0]; // the Log can't be written by straight.ts
  const read: string[] = []; // what a reading saw, whole
  const unread: number[] = []; // nobody could read what the task had said by then
  let readings: { q: DecideQuestion; done: (r: DecideRead) => void }[] = [];
  const settle = (fails: boolean) => {
    const r = readings.splice(Math.floor(rnd() * readings.length), 1)[0];
    if (r && !fails && r.q.id.startsWith("settles")) read.push(r.q.state);
    if (r && fails && r.q.id.startsWith("settles")) unread.push(log.head());
    if (r) r.done({ pick: fails ? r.q.fallback : truth(r.q), backend: "model", ms: 1, ...(fails ? { fell: (rnd() < 0.5 ? "timeout" : "budget") as never } : {}) });
  };

  const make = (): Straight =>
    createStraight({
      log: { ...log, append: ((e) => { if (full) tries++; if (full) throw new Error("disk full"); return log.append(e); }) as typeof log.append },
      tasks: { get: (id) => (id === "t1" ? card : undefined), list: () => [card] },
      asks: { straight: () => {} },
      decide: (q) => new Promise((done) => readings.push({ q, done })),
      send: async (_t, text, clientId) => {
        if (rnd() < 0.05) return void lost.add(clientId), new Promise(() => {}); // on its way for ever: the task's record never has it
        if (gone) throw new Error("gone");
        stopped = false;
        const e = event({ role: "user", from: "user", text, clientId, conversation: true });
        inbox.push({ seq: e.seq, id: clientId, text });
        if (card.residency !== "hot") start(), (turnTheirs = true);
      },
      note: async () => {},
      conversationOf: () => "channel",
      reachable: () => !gone,
      stopped: () => stopped,
      pass: (e) => void queue.push(e),
      clock,
    });
  let s = make();
  let off = log.subscribe((e) => s.onEvent(e));
  const rest = async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
    await new Promise((r) => setImmediate(r));
  };
  let cut = 0; // a restart while a reading is on its way loses what was said behind it: the turn is cut off too
  const restart = async () => {
    if (readings.length) cut = log.head();
    off();
    s.stop();
    readings = [];
    // What the partner owes it finds in the Log by itself (partner.ts).
    const before = turn ?? [];
    turn = undefined;
    for (const e of before) if (!s.helps(e.seq)?.taskId) taken.set(e.seq, (taken.get(e.seq) ?? 1) - 1);
    queue = [...before, ...queue];
    if (saying) event({ role: "system", from: "runner", raw: { restarted: true } });
    if (!gone) (card.residency = "warm"), (saying = ""), (opening = []);
    s = make();
    off = log.subscribe((e) => s.onEvent(e));
    const last = new Map(log.read({ stream: "channel", kinds: ["straight"], fromSeq: 0, limit: 5000 }).map((e) => [(e.body as Bodies["straight"]).msgSeq, e.body as Bodies["straight"]]));
    for (const m of messages) {
      const b = last.get(m.seq);
      if ((!b || b.reading) && !queue.includes(m)) queue.push(m);
      if (b?.helps && b.taskId && !b.answered && !queue.includes(m)) queue.push(m);
      if (b && !b.taskId && !b.stopped && s.helps(m.seq)?.taskId) spins.push(`${m.seq}: the Log says it is Ducter's, and Ducter hears it is the task's`);
      if (b?.reading) log.append({ stream: "channel", origin: "system", kind: "straight", body: { ...b, by: "read", reading: undefined } }); // as partner.ts does
    }
    if (inbox.length && !gone) start(), (turnTheirs = true);
  };

  const spins: string[] = [];
  const longs: string[] = [];
  const remarks: { text: string; seq: number; asked: string[] }[] = []; // said while someone waited for this task alone
  let n = 0;
  const messages: LogEvent[] = [];
  const answered = new Set<string>();
  const owed: { n: string; text: string; seq: number }[] = [];
  const say = (text: string) => {
    const e = log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } });
    messages.push(e);
    if (s.wakes(e)) queue.push(e);
  };
  const current = (seq: number) => log.read({ stream: "channel", kinds: ["straight"], fromSeq: 0, limit: 5000 }).map((e) => e.body as Bodies["straight"]).findLast((b) => b.msgSeq === seq);
  /** A question it has heard, that is still its own to answer and that it hasn't answered. */
  const open = () =>
    messages.flatMap((m) => {
      const b = current(m.seq);
      const id = [...heard.keys()].find((k) => k === `straight:${m.seq}` || k.startsWith(`straight:${m.seq}:`));
      // The last words of the turn a question opened are its answer: no agent comes back to it in the next one by itself.
      return b?.taskId && !(b.answered && !b.helps) && id && !past.has(id) ? asksOf((m.body as Bodies["user_msg"]).text).filter((q) => !answered.has(q)) : [];
    });
  const result = () => {
    if (card.residency !== "hot") return;
    const q = pick(open());
    if (!q) return;
    const text = pick([`RESULT#${q}: yes.`, `RESULT#${q}: it is the second one, by three points, and slower than before.`, `${"So I looked at it. ".repeat(100)}RESULT#${q}: yes.`]);
    answered.add(q);
    owed.push({ n: q, text, seq: log.head() });
    tool(), speak(text), tool(); // a piece of its own
  };
  const ops: [number, string, () => void | Promise<void>][] = [
    [3, "ask", () => say(`ask#${++n}?`)],
    [2, "do", () => say(`do#${++n}.`)],
    [1, "both", () => say(`ask#${++n}? and do#${n}.`)],
    [6, "tool", tool],
    [4, "remark", () => void (card.residency === "hot" && speak(pick(["Looking now.", `Reading file ${++n}.`, "On it."])))],
    [5, "result", () => result()],
    [2, "end", end],
    [8, "read", () => settle(false)],
    [2, "fail", () => settle(true)],
    [4, "begin", beginTurn],
    [4, "says", () => endTurn("says")],
    [1, "silent", () => endTurn("silent")],
    [1, "cut", () => endTurn("cut")],
    [4, "time", () => clock.advance(pick([2_000, 20_000, 46_000, 200_000]))],
    [1, "own work", () => void (gone || stopped || card.residency === "hot" || start())],
    [0.5, "stop", () => { if (card.residency === "hot" && !gone) end(), (card.residency === "hot") || (stopped = true); }],
    [0.5, "move", async () => {
      const m = pick(messages.filter((x) => current(x.seq)?.taskId));
      if (m) await s.move(m.seq).catch(() => {}), queue.includes(m) || undefined;
    }],
    [0.6, "drop", drop],
    [0.4, "restart", restart],
    [1, "chatty", async () => {
      const at = Math.floor(rnd() * 20); // an answer somewhere in it
      for (let i = 0; i < 40 && card.residency === "hot"; i++) {
        if (i === at) result();
        else {
          tool(), await rest();
          while (readings.length) settle(false), await rest();
          const text = `Reading file ${++n}.`;
          if (open().length) remarks.push({ text, seq: log.head(), asked: open() });
          speak(text), tool();
        }
        clock.advance(20_000), await rest();
        while (readings.length) settle(false), await rest();
      }
    }],
    [1, "long", async () => {
      // Too long to be read whole as a remark: whoever waits for this task has it at once.
      const free = card.residency === "hot" && !readings.length && !opening.length && !inbox.length && open().length > 0;
      if (!free) return;
      tool(), await rest();
      if (readings.length || !open().length) return;
      const text = `NOTE#${++n} ${"and so on ".repeat(120).trim()}`;
      speak(text), tool(), await rest();
      longs.push(text);
    }],
    [0.3, "log full", async () => {
      while (readings.length || queue.length || turn) settle(false), beginTurn(), endTurn("says"), await rest();
      [full, tries] = [true, 0];
      clock.advance(46_000), await rest();
      for (let i = 0; i < 12; i++) {
        while (readings.length) settle(false), await rest();
        clock.advance(0), await rest();
      }
      full = false;
      if (tries > 6) spins.push(`the log is full: tried ${tries} times at once`);
    }],
  ];
  const sum = ops.reduce((a, o) => a + o[0], 0);
  /** A step that has done what there was to do leaves no time that is already past: that would be a loop. */
  const go = async (name: string, f: () => void | Promise<void>) => {
    trail.push(name), await f(), await rest();
    for (let i = 0; i < 6 && !readings.length && !spins.length; i++) {
      const [set, head] = [clock.set, log.head()];
      clock.advance(0), await rest();
      if (clock.set === set) break;
      if (i === 5 || (log.head() === head && !readings.length)) spins.push(`after ${trail.length} (${name}) a time already past, and nothing to do`);
    }
  };
  await go("own work", () => start());
  for (let i = 0; i < 60; i++) {
    let x = rnd() * sum;
    const op = ops.find((o) => (x -= o[0]) < 0)!;
    await go(op[1], op[2]);
  }
  // Everything comes to its end.
  for (let i = 0; i < 40; i++) {
    if (i === 20 && lost.size) await go("restart", restart);
    while (readings.length) settle(false), await rest();
    tool(), await rest();
    if (i > 2) end(), await rest();
    beginTurn(), await rest();
    endTurn("says"), await rest();
    clock.advance(60_000), await rest();
  }

  const wrong: string[] = [...spins];
  const shown = log.read({ stream: "channel", kinds: ["ai_msg"], fromSeq: 0, limit: 5000 }).map((e) => e.body as Bodies["ai_msg"]);
  const count = (text: string) => shown.filter((m) => `\n\n${m.text}\n\n`.includes(`\n\n${text}\n\n`)).length;
  const moved = new Set(log.read({ stream: "channel", kinds: ["straight"], fromSeq: 0, limit: 5000 }).map((e) => e.body as Bodies["straight"]).filter((b) => !b.taskId && !b.reading).map((b) => b.msgSeq));
  const of = (q: string) => messages.find((m) => asksOf((m.body as Bodies["user_msg"]).text).includes(q))!;
  for (const t of longs) if (!count(t)) wrong.push(`${t.slice(0, 10)} was never shown`);
  for (const t of remarks) if (!count(t.text) && !read.some((r) => r.includes(`"""${t.text}"""`)) && !unread.some((at) => at >= t.seq) && t.seq > cut && !t.asked.some((q) => moved.has(of(q).seq))) wrong.push(`${t.text} was neither shown nor read`);
  for (const o of owed) {
    const c = count(o.text);
    if (c > 1) wrong.push(`${o.text} said ${c} times`);
    if (c === 0 && o.seq > cut && !moved.has(of(o.n).seq) && !unread.some((at) => at >= o.seq)) wrong.push(`${o.text} never reached them`);
  }
  for (const m of messages) {
    const text = (m.body as Bodies["user_msg"]).text;
    const back = new Set(log.read({ stream: "task:t1", kinds: ["task_event"], fromSeq: 0, limit: 9000 }).flatMap((e) => ((e.body as Bodies["task_event"]).raw as { notHere?: string } | undefined)?.notHere ?? []));
    const had = [...heard.keys()].filter((k) => (k === `straight:${m.seq}` || k.startsWith(`straight:${m.seq}:`)) && !back.has(k)).length;
    const own = taken.get(m.seq) ?? 0;
    if (text.includes("do#")) {
      if (!had && !own) wrong.push(`${text} is nobody's`);
      if (had && own) wrong.push(`${text} is both's`);
      if (had > 1) wrong.push(`${text} heard ${had} times`);
    }
    // The last words of the turn a question opened are its answer, whatever they are: they aren't read again.
    const closed = log.read({ stream: "channel", kinds: ["straight"], fromSeq: 0, limit: 5000 }).filter((e) => (e.body as Bodies["straight"]).msgSeq === m.seq).map((e) => e.body as Bodies["straight"]);
    const byEnd = shown.some((x) => (x.by?.at ?? 0) > (heard.get(`straight:${m.seq}`)?.at ?? Infinity)) && !closed.some((b) => b.helps);
    if (asksOf(text).some((q) => !answered.has(q)) && !byEnd && !(turnsOn.get(m.seq) ?? 0)) wrong.push(`${text} has no answer`);
  }
  const log0 = process.env.STRAIGHT_TRAIL ? log.read({ fromSeq: 0, limit: 9000 }).map((e) => `${e.seq} ${e.stream} ${JSON.stringify(e.body).slice(0, 200)}`) : [];
  s.stop();
  off();
  log.close?.();
  rmSync(dir, { recursive: true, force: true });
  return wrong.length ? [`seed ${seed}: ${wrong.join("; ")}`, ...(process.env.STRAIGHT_TRAIL ? [trail.join(", "), ...log0] : [])] : [];
}

test(`${RUNS} random lives: every result arrives, once; every instruction is done by one`, async () => {
  const wrong: string[] = [];
  for (let i = 0; i < RUNS; i++) wrong.push(...(await life(SEED + i)));
  expect(wrong).toEqual([]);
}, 120_000);
