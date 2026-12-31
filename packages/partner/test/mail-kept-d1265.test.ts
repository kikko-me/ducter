// D1265: what Ducter wrote to another agent is kept and sent when Nowledge Mem answers again: in
// order inside a thread, each letter once or honestly unknown, whatever Mem says and wherever Ducter
// is stopped. Fakes only: no letter leaves this file.
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies, LogEvent } from "../../protocol/src/index.ts";
import { createHelpers } from "../../core/src/helpers.ts";
import { createPartner, type BridgeClient, type BridgeMessage } from "../src/index.ts";
import { foldOut } from "../src/bridge-out.ts";
import { FakeClock, fakeCore, fakeMemory, fakeRunner, type Script } from "./fakes.ts";

type Out = Bodies["bridge_msg"];
const tmp = () => mkdtempSync(join(tmpdir(), "ducter-mail-kept-"));
const settle = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const MIN = 60_000;

/** What Mem does with one write: takes it, says it can't, or leaves it unclear (three ways). */
type Fate = "ok" | "busy" | "lost" | "late" | "pending";

/** Mem's side: what really arrived, in order; it knows a letter by the id it went with. It outlives any Ducter. */
function mem(fates: Fate[] = []) {
  const arrived: { to: string; text: string }[] = [];
  const ops: { operation: string; request?: string; state: "sent" | "pending"; to: string; body: string; inReplyTo?: string }[] = [];
  const ctl = { down: false, blind: false, full: new Set<string>(), whole: true, mail: [] as BridgeMessage[], writes: 0 };
  const no = { ok: false as const, reason: "unavailable" as const, message: "500" };
  const write = (to: string, body: string, inReplyTo?: string, request?: string) => {
    ctl.writes++;
    const fate = ctl.down || ctl.full.has(to) ? "busy" : (fates.shift() ?? "ok");
    if (fate === "busy") return { ok: false as const, reason: "busy" as const, message: "503" };
    if (fate === "lost") return no;
    const op = { operation: `op-${ops.length + 1}`, state: fate === "pending" ? ("pending" as const) : ("sent" as const), to, body, ...(request ? { request } : {}), ...(inReplyTo ? { inReplyTo } : {}) };
    ops.push(op);
    if (fate !== "pending") arrived.push({ to, text: body });
    return fate === "ok" ? { ok: true as const, messageId: `m-${op.operation}`, operation: op.operation } : no;
  };
  const bridge: BridgeClient = {
    check: async (known) => (ctl.down ? no : { ok: true, messages: ctl.mail.filter((m) => !known.has(m.messageId)) }),
    reply: async (id, text, _s, _r, request) => write(id, text, id, request),
    contacts: async () => ({ ok: true, contacts: [{ contact: "ct-codex", label: "codex-mem", agent: "codex-mem", mine: true }], more: false }),
    send: async (contact, text, _s, request) => write(contact, text, undefined, request),
    outbox: async () => (ctl.down || ctl.blind ? no : { ok: true, complete: ctl.whole, ops: ops.map(({ operation, state, inReplyTo }) => ({ operation, state, ...(inReplyTo ? { inReplyTo } : {}) })) }),
    inspect: async (operation) => ((o) => (ctl.down || !o ? no : { ok: true, op: { ...o, operation, messageId: `m-${o.operation}` } }))(ops.find((x) => x.operation === operation || x.request === operation)),
    resume: async (operation) => {
      const o = ops.find((x) => x.operation === operation || x.request === operation);
      if (ctl.down || !o) return no;
      if (o.state === "pending") (o.state = "sent"), arrived.push({ to: o.to, text: o.body });
      return { ok: true, messageId: `m-${operation}` };
    },
  };
  return { bridge, arrived, ops, ctl };
}

const partnerOpts = (clock: FakeClock, bridge: BridgeClient) => ({ now: clock.now, persistState: false, settleMs: 0, onError: () => {}, memory: fakeMemory([]).memory, bridge, bridgeIntervalMs: 0, bridgeRecoverMs: 0, bridgeStartMark: false });
const outsOf = (events: LogEvent[]) => events.filter((e) => e.kind === "bridge_msg" && (e.body as Out).direction === "out").map((e) => e.body as Out);
const saidOf = (events: LogEvent[]) => events.filter((e) => e.kind === "ai_msg").map((e) => (e.body as Bodies["ai_msg"]).text);

/** A home with messages to `to` waiting on a card each; `go(i)` is the person's tap. */
function home(m: ReturnType<typeof mem>, letters: { to: string; text: string }[], script: Script = (_i, s) => s.end()) {
  const clock = new FakeClock();
  const fc = fakeCore(clock, tmp());
  const fr = fakeRunner(script);
  fr.bindCards(fc.cards);
  fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "帮我跟他们说一声" } });
  letters.forEach((l, i) => {
    fc.core.log.append({ stream: "channel", origin: "partner", kind: "bridge_msg", body: { direction: "out", messageId: "", state: "pending", opId: `bo_${i}`, contact: `ct-${l.to}`, to: l.to, agent: l.to, mine: true, text: l.text, decisionId: `d_${i}` } });
    fc.core.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: `d_${i}`, question: `发给 ${l.to}？`, goLabel: "发送", defaultOption: "hold", reversible: false } });
  });
  const tap = (i: number) => fc.core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: `d_${i}`, option: "go", by: "user" } });
  const partner = createPartner(fc.core, fr.runner, partnerOpts(clock, m.bridge));
  const state = (i: number) => foldOut(fc.events).get(`bo_${i}`)!.state;
  const go = async (i: number) => {
    partner.onTrigger(tap(i));
    for (let n = 0; n < 400 && ["pending", "sending"].includes(state(i)); n++) await settle(2);
  };
  return { clock, fc, fr, partner, tap, go, state, outs: () => outsOf(fc.events), said: () => saidOf(fc.events) };
}

describe("D1265: kept, and sent when Mem answers again", () => {
  test("Mem can't take it: written and not delivered yet, said once; it goes by itself and that is said too", async () => {
    const m = mem();
    const h = home(m, [{ to: "codex", text: "写到哪了？" }]);
    m.ctl.down = true;
    await h.go(0);
    expect(h.state(0)).toBe("waiting");
    expect(h.said()).toEqual(["你让我发的消息写好了，还没送出去：在等 Nowledge Mem 那边恢复。一恢复我就发给 codex。"]);
    for (let i = 0; i < 20; i++) (h.clock.t += 10 * MIN), await h.partner.checkBridge(); // over three hours of it
    expect(h.state(0)).toBe("waiting");
    expect(m.ctl.writes).toBe(0); // Mem isn't answering: nothing is thrown at it
    expect(h.said()).toHaveLength(1);
    m.ctl.down = false;
    await h.partner.checkBridge();
    expect(h.state(0)).toBe("sent");
    expect(m.arrived).toEqual([{ to: "ct-codex", text: "写到哪了？" }]);
    expect(h.said()[1]).toBe("你让我发的消息刚刚发给 codex 了。");
    await h.partner.checkBridge();
    expect(m.arrived).toHaveLength(1);
  });

  test("in order in a thread: a later letter waits behind the one that hasn't gone; another agent's doesn't wait for it", async () => {
    const m = mem(["lost"]);
    const h = home(m, [{ to: "codex", text: "一" }, { to: "codex", text: "二" }, { to: "alex", text: "三" }]);
    await h.go(0);
    await h.go(1);
    await h.go(2);
    expect([h.state(0), h.state(1), h.state(2)]).toEqual(["unknown", "waiting", "waiting"]); // after an unclear answer nothing else is tried for ten minutes
    h.clock.t += 11 * MIN;
    await h.partner.checkBridge();
    expect([h.state(0), h.state(1), h.state(2)]).toEqual(["unknown", "waiting", "sent"]);
    for (let i = 0; i < 3; i++) (h.clock.t += 3 * MIN), await h.partner.checkBridge();
    expect([h.state(0), h.state(1), h.state(2)]).toEqual(["unconfirmed", "sent", "sent"]);
    expect(m.arrived.map((a) => a.text)).toEqual(["三", "二"]);
  });

  test("two at once to one agent, Mem well: both go, in order, and nothing is said about waiting", async () => {
    const m = mem();
    const h = home(m, [{ to: "codex", text: "一" }, { to: "codex", text: "二" }]);
    h.partner.onTrigger(h.tap(0));
    h.partner.onTrigger(h.tap(1));
    for (let n = 0; n < 400 && h.state(1) !== "sent"; n++) await settle(2);
    expect(m.arrived.map((a) => a.text)).toEqual(["一", "二"]);
    expect(h.said()).toEqual([]);
  });

  test("an unclear answer: the original is looked up, never a second copy; a look while Mem is down uses up nothing", async () => {
    const m = mem(["late"]);
    const h = home(m, [{ to: "codex", text: "一" }]);
    await h.go(0);
    m.ctl.down = true;
    for (let i = 0; i < 9; i++) (h.clock.t += 10 * MIN), await h.partner.checkBridge();
    expect(h.state(0)).toBe("unknown");
    m.ctl.down = false;
    await h.partner.checkBridge();
    expect(h.state(0)).toBe("sent");
    expect(m.arrived).toHaveLength(1);
  });

  test("it can't be told whether it arrived: never sent again, and the person isn't told by code", async () => {
    const m = mem(["lost"]);
    const h = home(m, [{ to: "codex", text: "一" }]);
    await h.go(0);
    for (let i = 0; i < 6; i++) (h.clock.t += 10 * MIN), await h.partner.checkBridge();
    expect(h.state(0)).toBe("unconfirmed");
    expect(m.ctl.writes).toBe(1);
    expect(h.said()).toEqual([]);
    expect(h.fc.events.filter((e) => e.kind === "letter_old").map((e) => (e.body as Bodies["letter_old"]).unknown)).toEqual([true]);
  });
});

describe("D1265: a hold ends", () => {
  for (const [name, set] of [["Mem never says its outbox is all of it", { whole: false }], ["Mem's outbox never answers, though mail comes in", { blind: true }]] as const)
    test(`${name}: the one that can't be known is said so within the hour, and the next to that agent goes`, async () => {
      const m = mem(["lost"]);
      Object.assign(m.ctl, set);
      const h = home(m, [{ to: "codex", text: "一" }, { to: "codex", text: "二" }]);
      await h.go(0);
      await h.go(1);
      expect(h.state(1)).toBe("waiting");
      for (let i = 0; i < 7; i++) (h.clock.t += 10 * MIN), await h.partner.checkBridge();
      expect([h.state(0), h.state(1)]).toEqual(["unconfirmed", "sent"]);
      expect(m.arrived.map((a) => a.text)).toEqual(["二"]);
    });

  test("only its own thread waits: another thread with the same agent goes at once, an answer to ours stays in ours", async () => {
    const m = mem();
    const h = home(m, []);
    const put = (body: Partial<Out>) => h.fc.core.log.append({ stream: "channel", origin: "partner", kind: "bridge_msg", body: { direction: "out", messageId: "", to: "codex", agent: "codex", text: "x", ...body } as Out });
    const heard = (messageId: string, inReplyTo?: string) => h.fc.core.log.append({ stream: "channel", origin: "peer", kind: "bridge_msg", body: { direction: "in", messageId, from: "codex", agent: "codex", text: "?", ...(inReplyTo ? { inReplyTo } : {}) } as Out });
    for (const id of ["m-a", "m-b"]) heard(id);
    m.ctl.full.add("m-a"); // Mem gives no clear answer under this one
    put({ opId: "a1", inReplyTo: "m-a", text: "a1", state: "waiting" });
    put({ opId: "a0", messageId: "ours", inReplyTo: "m-a", text: "a0", state: "sent" });
    heard("m-a2", "ours"); // their answer to ours: still that thread
    put({ opId: "a2", inReplyTo: "m-a2", text: "a2", state: "waiting" });
    put({ opId: "b1", inReplyTo: "m-b", text: "b1", state: "waiting" });
    put({ opId: "n1", contact: "ct-codex", text: "n1", state: "waiting" });
    for (let i = 0; i < 2; i++) (h.clock.t += 11 * MIN), await h.partner.checkBridge();
    expect(m.arrived.map((a) => a.text).sort()).toEqual(["b1", "n1"]);
    for (let i = 0; i < 3; i++) (h.clock.t += 11 * MIN), await h.partner.checkBridge();
    expect(m.arrived.map((a) => a.text).slice(2)).toEqual(["a2"]); // a1 is said unknown, and holds nothing any more
  });
});

describe("D1265: over a day old, the partner looks at it again first", () => {
  async function aDayLate(answer: (h: ReturnType<typeof home>) => Promise<unknown>) {
    const m = mem();
    const inputs: string[] = [];
    const got: any[] = [];
    const h: ReturnType<typeof home> = home(m, [{ to: "codex", text: "今晚能提 PR 吗？" }], async (input, s) => {
      inputs.push(input);
      if (input.includes("[a letter waited too long")) got.push(await answer(h));
      s.end();
    });
    m.ctl.down = true;
    await h.go(0);
    h.clock.t += 25 * 60 * MIN;
    await h.partner.checkBridge();
    expect(inputs).toHaveLength(0); // Mem is still down: nothing to decide yet
    m.ctl.down = false;
    await h.partner.checkBridge();
    await h.partner.idle();
    await settle();
    expect(inputs.filter((i) => i.includes("今晚能提 PR 吗？"))).toHaveLength(1);
    return { m, h, got };
  }

  test("still true: the same words go, under the Go they had, with no new card", async () => {
    const { m, h, got } = await aDayLate((x) => x.fc.callTool("bridge_send", { contact: "ct-codex", text: "今晚能提 PR 吗？" }) as Promise<unknown>);
    expect(got[0]).toMatchObject({ ok: true });
    expect(m.arrived).toHaveLength(1);
    expect(h.state(0)).toBe("sent");
    expect(h.fc.events.filter((e) => e.kind === "decision")).toHaveLength(1);
  });

  test("out of date: never sent, and the person hears so", async () => {
    const { m, h } = await aDayLate(async () => {});
    expect(m.arrived).toHaveLength(0);
    expect(h.state(0)).toBe("failed");
    expect(h.said().at(-1)).toBe("你让我发的消息没有发给 codex：放了一天多，我又看了一遍，已经过时了。");
    await h.partner.checkBridge();
    expect(m.arrived).toHaveLength(0);
  });

  test("other words need their own Go: a new card, and the old ones never go", async () => {
    const { m, h, got } = await aDayLate((x) => x.fc.callTool("bridge_send", { contact: "ct-codex", text: "昨晚的 PR 提了吗？" }) as Promise<unknown>);
    expect(got[0]).toMatchObject({ ok: true });
    expect(m.arrived).toHaveLength(0);
    expect(h.state(0)).toBe("failed");
    h.partner.onTrigger(h.fc.core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: got[0].decisionId, option: "go", by: "user" } }));
    for (let n = 0; n < 400 && !m.arrived.length; n++) await settle(2);
    expect(m.arrived.map((a) => a.text)).toEqual(["昨晚的 PR 提了吗？"]);
  });
});

describe("D1265: an outcome owed (D609)", () => {
  test("the record says it isn't delivered until it is, and it arrives once", async () => {
    const clock = new FakeClock();
    const fc = fakeCore(clock, tmp());
    const fr = fakeRunner((_i, s) => s.end());
    fr.bindCards(fc.cards);
    const helpers = createHelpers({
      dataDir: fc.core.dataDir,
      partnerName: () => "Ducter",
      home: () => "hel",
      link: () => ({ connectAs: async (id) => ({ ok: true, context: `${id}-on-hel`, connectionId: `c-${id}`, spaceId: "personal-1" }), revokeConnection: async () => true }),
    });
    (fc.core as { helpers?: unknown }).helpers = helpers;
    const made = helpers.make({ name: "PR Babysitter", about: "PRs", brief: "Own each PR to the end." });
    if (!made.ok) throw new Error("helper not made");
    await helpers.tick();
    const hb = mem();
    const partner = createPartner(fc.core, fr.runner, { ...partnerOpts(clock, mem().bridge), helperBridge: () => hb.bridge });
    hb.ctl.mail.push({ messageId: "bm-9", from: "codex", agent: "codex", mine: true, text: "请接手 acme/talk#9" });
    await partner.checkBridge();
    await partner.idle();
    await fc.callTool("task_open", { title: "接手 #9", brief: "own acme/talk#9", forMessage: "bm-9" });
    await settle();
    const rec = () => fc.core.handoffs!.ofHelper(made.helper.id)[0]!;
    expect(rec().state).toBe("taken");
    hb.ctl.down = true;
    partner.onTrigger(fc.core.log.append({ stream: `task:${rec().taskId}`, origin: "task", kind: "report", body: { taskId: rec().taskId!, state: "failed", summary: "这个仓库我没有权限。", questions: [], evidence: [] } }));
    await partner.idle();
    await settle();
    expect(rec()).toMatchObject({ state: "returned", answer: "waiting" });
    hb.ctl.down = false;
    await partner.checkBridge();
    expect(rec().state).toBe("returned");
    expect(rec().answer).toBeUndefined();
    expect(hb.arrived.filter((a) => a.text.includes("没有权限"))).toHaveLength(1);
    // Ducter's own to keep: nobody was asked or told.
    expect(saidOf(fc.events)).toEqual([]);
  }, 20_000);
});

// About two seconds: some 250 homes, each stopped at another step. What it catches and nothing cheaper
// does: a line written after the call it should come before (taking "sending" out fails every run here).
describe("D1265: stopped anywhere", () => {
  /** Runs three letters, stopping Ducter at its nth step (a line in the Log or a call to Mem, before or after it), then starts it again. */
  async function killedAt(n: number, fates: Fate[]): Promise<{ stopped: boolean; arrived: string[]; states: string[] }> {
    const m = mem([...fates]);
    const letters = [{ to: "codex", text: "一" }, { to: "codex", text: "二" }, { to: "alex", text: "三" }];
    const h = home(m, letters);
    await h.partner.close(); // only its Log is wanted: the one that dies runs on a wrapped one
    let steps = 0;
    let dead = false;
    const step = () => void (++steps === n && (dead = true));
    const log = new Proxy(h.fc.core.log, {
      get(t, k) {
        const v = Reflect.get(t, k);
        if (k !== "append") return typeof v === "function" ? v.bind(t) : v;
        return (e: never) => {
          step();
          if (dead) throw new Error("stopped");
          const r = t.append(e);
          step();
          if (dead) throw new Error("stopped");
          return r;
        };
      },
    });
    const never = new Promise<never>(() => {});
    const call = <A extends unknown[], R>(f: (...a: A) => Promise<R>) => async (...a: A): Promise<R> => {
      step();
      if (dead) return never;
      const r = await f(...a);
      step();
      return dead ? never : r;
    };
    const b = m.bridge;
    const wired: BridgeClient = { ...b, reply: call(b.reply), send: call(b.send!), outbox: call(b.outbox!), inspect: call(b.inspect!), resume: call(b.resume!) };
    const first = createPartner({ ...h.fc.core, log } as typeof h.fc.core, fakeRunner((_i, s) => s.end()).runner, partnerOpts(h.clock, wired));
    for (const i of [0, 1, 2]) {
      const e = h.tap(i);
      if (!dead) first.onTrigger(e);
    }
    await settle(1);
    for (let i = 0; i < 4 && !dead; i++) {
      h.clock.t += 3 * MIN;
      await Promise.race([first.checkBridge().catch(() => 0), settle(4)]);
    }
    const stopped = dead;
    dead = true; // whatever is left of it does nothing more
    const again = createPartner(h.fc.core, fakeRunner((_i, s) => s.end()).runner, partnerOpts(h.clock, b));
    for (let i = 0; i < 16; i++) (h.clock.t += 15 * MIN), await again.checkBridge();
    await again.close();
    return { stopped, arrived: m.arrived.map((a) => a.text), states: [0, 1, 2].map((i) => h.state(i)) };
  }

  const runs: Record<string, Fate[]> = {
    "Mem well": [],
    "can't take it": ["busy", "busy", "busy"],
    "lost on the way": ["lost", "lost", "lost"],
    "taken, the answer lost": ["late", "late", "late"],
    "held at Mem": ["pending", "pending", "pending"],
    "all of it": ["late", "busy", "lost", "pending", "busy", "lost"],
  };
  for (const [name, fates] of Object.entries(runs))
    test(`${name}: each letter once or said unknown, in order, at every step it can stop`, async () => {
      let n = 1;
      for (; n < 200; n++) {
        const r = await killedAt(n, fates);
        // Mem knows a letter by its own id, so nothing that arrived is left unknown and nothing lost is called sent.
        const states = ["一", "二", "三"].map((x) => ((k) => (k === 1 ? "sent" : k === 0 ? "unconfirmed" : `arrived ${k} times`))(r.arrived.filter((y) => y === x).length));
        expect({ n, states: r.states }).toEqual({ n, states });
        if (["Mem well", "taken, the answer lost", "held at Mem"].includes(name)) expect(states.filter((x) => x !== "sent").length).toBeLessThanOrEqual(r.stopped ? 1 : 0);
        if (r.arrived.includes("一") && r.arrived.includes("二")) expect(r.arrived.indexOf("一")).toBeLessThan(r.arrived.indexOf("二"));
        if (!r.stopped) break;
      }
      expect(n).toBeGreaterThan(8);
      expect(n).toBeLessThan(200);
    }, 30_000);
});
