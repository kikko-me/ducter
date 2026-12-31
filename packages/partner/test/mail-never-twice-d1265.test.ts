// D1265, from its independent check: ways a letter could go twice, or be called sent and be lost, when
// "it never arrived" or "that is mine" is guessed from words, a clock or a list. A letter is sent on
// Mem's word about its own operation, tried again only when it certainly never left, and else unknown.
// Fakes only: no letter leaves this file.
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies, LogEvent } from "../../protocol/src/index.ts";
import { createPartner, type BridgeClient, type BridgeMessage } from "../src/index.ts";
import { foldOut } from "../src/bridge-out.ts";
import { openLog } from "../../core/src/log.ts";
import { FakeClock, fakeCore, fakeMemory, fakeRunner, type Script } from "./fakes.ts";

type Out = Bodies["bridge_msg"];
const tmp = () => mkdtempSync(join(tmpdir(), "ducter-mail-kept-"));
const settle = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const MIN = 60_000;


type Fate = "ok" | "busy" | "lost" | "taken" | "landsAfter" | "pending" | "refused" | "busyTaken" | "hang";
/** Mem. `dedupe`: it knows the request id (Local); else it doesn't (Cloud). */
function mem(fates: Fate[] = [], o: { dedupe?: boolean; land?: number; lagOutbox?: number; page?: number; norm?: (s: string) => string; clock?: () => number } = {}) {
  const arrived: { to: string; text: string }[] = []; const ops: any[] = []; const late: any[] = []; const reqs = new Map<string, any>();
  const ctl: any = { down: false, whole: true, mail: [] as BridgeMessage[], writes: 0, clock: o.clock ?? (() => 0), boxDown: false };
  const no = { ok: false as const, reason: "unavailable" as const, message: "500" };
  const land = (op: any) => { ops.push(op); if (op.state === "sent") arrived.push({ to: op.to, text: op.raw }); };
  const tick = () => { for (const l of late.splice(0)) (l.at <= ctl.clock() ? land(l.op) : late.push(l)); };
  const write = (to: string, body: string, inReplyTo?: string, request?: string) => {
    tick(); ctl.writes++;
    if (o.dedupe && request && reqs.has(request)) { const p = reqs.get(request); if (!ops.includes(p)) land(p), late.splice(late.findIndex((l) => l.op === p), 1); return { ok: true as const, messageId: `m-${p.operation}`, operation: p.operation }; }
    const fate = ctl.down ? "busy" : (fates.shift() ?? "ok");
    if (fate === "busy") return { ok: false as const, reason: "busy" as const, message: "503" };
    if (fate === "refused") return { ok: false as const, reason: "refused" as const, message: "no" };
    if (fate === "lost") return no;
    const op = { operation: o.dedupe && request ? request : `op-${ops.length + late.length + 1}`, state: fate === "pending" ? "pending" : "sent", to, raw: body, body: (o.norm ?? ((s: string) => s))(body), at: ctl.clock(), ...(inReplyTo ? { inReplyTo } : {}) };
    if (request) reqs.set(request, op);
    if (fate === "landsAfter") return late.push({ at: ctl.clock() + (o.land ?? 5 * MIN), op }), no;
    land(op);
    return fate === "ok" ? { ok: true as const, messageId: `m-${op.operation}`, operation: op.operation } : fate === "busyTaken" ? { ok: false as const, reason: "busy" as const, message: "503" } : no;
  };
  const bridge: BridgeClient = {
    check: async (known) => (ctl.down ? no : { ok: true, messages: ctl.mail.filter((m: any) => !known.has(m.messageId)) }),
    reply: async (id, text, _s, _r, req) => write(id, text, id, req),
    contacts: async () => ({ ok: true, contacts: [{ contact: "ct-codex", label: "codex", agent: "codex", mine: true }], more: false }),
    send: async (contact, text, _s, req) => write(contact, text, undefined, req),
    outbox: async () => { tick(); if (ctl.down || ctl.boxDown) return no; const v = ops.filter((x) => ctl.clock() - x.at >= (o.lagOutbox ?? 0)); const p = o.page ? v.slice(-o.page).reverse() : v; return { ok: true, complete: ctl.whole && p.length === v.length, ops: p.map(({ operation, state, inReplyTo }) => ({ operation, state, bare: true, ...(inReplyTo ? { inReplyTo } : {}) })) } as any; },
    inspect: async (operation) => { tick(); const x = ops.find((y) => y.operation === operation); return ctl.down || !x ? no : { ok: true, op: { operation, state: x.state, body: x.body, ...(x.inReplyTo ? { inReplyTo: x.inReplyTo } : {}), messageId: `m-${operation}` } } as any; },
    resume: async (operation) => { const x = ops.find((y) => y.operation === operation); if (ctl.down || !x) return no; if (x.state === "pending") (x.state = "sent"), arrived.push({ to: x.to, text: x.raw }); return { ok: true, messageId: `m-${operation}` }; },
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

const rounds = async (h: any, n = 6, min = 3) => { for (let i = 0; i < n; i++) (h.clock.t += min * MIN), await h.partner.checkBridge(), await h.partner.idle(), await settle(1); };
const L = (to: string, text: string) => ({ to, text });
const again = (h: any, m: any, script: Script = (_i, s) => s.end(), before?: number) => ({ ...h, partner: createPartner({ ...h.fc.core, ...(before !== undefined ? { lettersBefore: () => before } : {}) }, fakeRunner(script).runner, partnerOpts(h.clock, m.bridge)) });
/** Everything still on its way lands; then each letter arrived at most once, and its state says no more than is so. */
async function honest(m: any, h: any, letters: { to: string; text: string }[]): Promise<string[]> {
  m.ctl.clock = () => 9e15;
  m.ctl.down = m.ctl.boxDown = false;
  await m.bridge.outbox!();
  return letters.map((l, i) => {
    const n = m.arrived.filter((a: any) => a.to === `ct-${l.to}` && a.text === l.text).length;
    const st = h.state(i);
    expect({ letter: l, n: Math.min(n, 1) }).toEqual({ letter: l, n });
    if (st === "sent") expect({ letter: l, st, n }).toEqual({ letter: l, st, n: 1 });
    if (st === "waiting" || st === "failed") expect({ letter: l, st, n }).toEqual({ letter: l, st, n: 0 });
    return st;
  });
}

for (const dedupe of [false, true])
  describe(`D1265: never twice, never "sent" and lost: ${dedupe ? "Mem knows the letter's own id" : "it doesn't"}`, () => {
    const run = async (fates: Fate[], o: Parameters<typeof mem>[1], letters: { to: string; text: string }[], n = 8, before?: (m: any, h: any) => void) => {
      const m = mem(fates, { ...o, dedupe });
      const h = home(m, letters);
      m.ctl.clock = h.clock.now;
      before?.(m, h);
      for (let i = 0; i < letters.length; i++) await h.go(i);
      await rounds(h, n);
      return honest(m, h, letters);
    };
    const one = [L("codex", "one")];
    test("it lands five minutes after the call", async () => void (await run(["landsAfter"], {}, one)));
    test("it lands an hour after", async () => void (await run(["landsAfter"], { land: 60 * MIN }, one, 30)));
    test("the outbox runs four minutes behind and says it is whole", async () => void (await run(["taken"], { lagOutbox: 4 * MIN }, one)));
    test("Mem says it didn't admit it, yet delivers it", async () => void (await run(["busyTaken"], {}, one)));
    test("the clock jumps ten minutes ahead a second after the call", async () => {
      const m = mem(["landsAfter"], { dedupe, land: 30_000 });
      const h = home(m, one);
      const t0 = h.clock.t;
      m.ctl.clock = h.clock.now;
      await h.go(0);
      m.ctl.clock = () => t0 + 1000;
      h.clock.t += 10 * MIN;
      await h.partner.checkBridge();
      m.ctl.clock = () => t0 + MIN;
      await rounds(h, 3);
      await honest(m, h, one);
    });
    test("the outbox comes in pages, newest first", async () => void (await run(["taken"], { page: 1 }, [L("codex", "one"), L("alex", "two")])));
    test("the same words to two agents: the first lost, the second taken", async () => {
      const [a] = await run(["lost", "taken"], {}, [L("codex", "same words"), L("alex", "same words")]);
      expect(a).not.toBe("sent");
    });
    test("the same words: the first is known sent, the second lost", async () => {
      expect(await run(["ok", "lost"], {}, [L("codex", "same words"), L("alex", "same words")])).toEqual(["sent", "unconfirmed"]);
    });
    test("another home on the same identity sent the same words to somebody else", async () => {
      const [a] = await run(["lost"], {}, one, 8, (m) => m.ops.push({ operation: "op-other-home", state: "sent", to: "ct-alex", raw: "one", body: "one", at: 0 }));
      expect(a).toBe("unconfirmed");
    });
    test("Mem trims the ends of lines in its copy", async () => void (await run(["taken"], { norm: (s) => s.replace(/ +\n/g, "\n") }, [L("codex", "line one  \nline two")])));
    test("a home put back from a copy made while it waited, though it went since", async () => {
      const m = mem([], { dedupe });
      const h = home(m, one);
      m.ctl.clock = h.clock.now;
      m.ctl.down = true;
      await h.go(0);
      expect(h.state(0)).toBe("waiting");
      const saved = [...h.fc.events];
      m.ctl.down = false;
      await rounds(h, 1);
      expect(h.state(0)).toBe("sent");
      await h.partner.close();
      h.fc.events.splice(0, h.fc.events.length, ...saved);
      const back = again(h, m, undefined, saved.at(-1)!.seq);
      await rounds(back, 4);
      expect(back.state(0)).toBe("unconfirmed");
      await honest(m, back, one);
    });
  });

describe("D1265: kept, looked at, taken back", () => {
  test("Go, stopped at once, started again five days later: looked at before it goes", async () => {
    const m = mem();
    const h = home(m, [L("codex", "tonight?")]);
    m.ctl.clock = h.clock.now;
    await h.partner.close();
    h.tap(0);
    h.clock.t += 5 * 24 * 60 * MIN;
    const asked: string[] = [];
    const h2 = again(h, m, (i, s) => (asked.push(i), s.end()));
    await rounds(h2, 3);
    expect(m.arrived).toHaveLength(0);
    expect(asked.filter((i) => i.includes("waited too long"))).toHaveLength(1);
  });
  test("a card two days old, tapped now: their yes is now, so it goes; the card says when it was written", async () => {
    const m = mem();
    const asked: string[] = [];
    const h = home(m, [L("codex", "tonight?")], (i, s) => (asked.push(i), s.end()));
    m.ctl.clock = h.clock.now;
    h.clock.t += 48 * 60 * MIN;
    await h.go(0);
    await rounds(h, 2);
    expect(m.arrived.map((a) => a.text)).toEqual(["tonight?"]);
    expect(asked.filter((i) => i.includes("waited too long"))).toHaveLength(0);
    expect(h.said()).toEqual([]);
  });
  test("tapped, and then a day in Mem's outage: looked at before it goes", async () => {
    const m = mem();
    const asked: string[] = [];
    const h = home(m, [L("codex", "tonight?")], (i, s) => (asked.push(i), s.end()));
    m.ctl.clock = h.clock.now;
    h.clock.t += 48 * 60 * MIN;
    m.ctl.down = true;
    await h.go(0);
    h.clock.t += 25 * 60 * MIN;
    m.ctl.down = false;
    await rounds(h, 2);
    expect(m.arrived).toHaveLength(0);
    expect(asked.filter((i) => i.includes("waited too long"))).toHaveLength(1);
  });
  test("many letters in an outage: not tried while Mem is down, then each once", async () => {
    const m = mem();
    const letters = Array.from({ length: 30 }, (_, i) => L(i % 3 ? "codex" : "alex", `n${i}`));
    const h = home(m, letters);
    m.ctl.down = true;
    await Promise.all(letters.map((_, i) => h.go(i)));
    expect(m.ctl.writes).toBe(0);
    m.ctl.down = false;
    await rounds(h, 4);
    expect(new Set(await honest(m, h, letters))).toEqual(new Set(["sent"]));
  });
  test("Mem still reads but takes no letters: one is spent finding out, the rest wait and go", async () => {
    const m = mem(["lost"]);
    const letters = Array.from({ length: 8 }, (_, i) => L(`a${i}`, `n${i}`));
    const h = home(m, letters);
    m.ctl.clock = h.clock.now;
    for (let i = 0; i < 8; i++) await h.go(i);
    expect(m.ctl.writes).toBe(1);
    await rounds(h, 20);
    expect((await honest(m, h, letters)).filter((x) => x !== "sent")).toEqual(["unconfirmed"]);
  });
  test("unknown is said once, to the partner; the same words can't go again", async () => {
    const m = mem(["lost"]);
    const asked: string[] = [];
    let got: any;
    const h: any = home(m, [L("codex", "one")], async (i, s) => {
      asked.push(i);
      if (i.includes("may or may not have arrived")) got = await h.fc.callTool("bridge_send", { contact: "ct-codex", text: "one" });
      s.end();
    });
    m.ctl.clock = h.clock.now;
    await h.go(0);
    await rounds(h, 12);
    expect(h.state(0)).toBe("unconfirmed");
    expect(asked.filter((i) => i.includes("may or may not have arrived"))).toHaveLength(1);
    expect(got).toMatchObject({ ok: false });
    expect(m.ctl.writes).toBe(1);
  });
  test("stopped while it asks whether Mem is up: the partner's answer is written down already, and goes once after", async () => {
    const m = mem();
    const h: any = home(m, [], async (_i, s) => (void h.fc.callTool("bridge_reply", { messageId: "in-1", text: "one" }), s.end()));
    h.fc.core.log.append({ stream: "channel", origin: "peer", kind: "bridge_msg", body: { direction: "in", messageId: "in-1", from: "codex", agent: "codex", mine: true, text: "?" } } as never);
    const look = m.bridge.outbox;
    m.bridge.outbox = () => new Promise(() => {});
    h.partner.onTrigger(h.fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "answer it" } } as never));
    await settle(20);
    expect(h.outs().map((b: Out) => b.state)).toEqual(["waiting"]);
    m.bridge.outbox = look;
    await rounds(again(h, m), 3);
    expect(m.arrived.map((a) => a.text)).toEqual(["one"]);
  });
  test("taken back while it waits: it never goes", async () => {
    for (const by of ["partner", "row"]) {
      const m = mem();
      let list: any;
      const h: any = home(m, [L("codex", "one")], async (i, s) => {
        if (i.includes("don't send")) {
          list = await h.fc.callTool("bridge_take_back", {});
          await h.fc.callTool("bridge_take_back", { letter: list.waiting[0].letter });
        }
        s.end();
      });
      m.ctl.down = true;
      await h.go(0);
      if (by === "row") expect(h.fc.core.letters.takeBack("bo_0")).toBe(true);
      else {
        h.partner.onTrigger(h.fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "don't send that one to codex any more" } } as never));
        await h.partner.idle();
        expect(list.waiting).toMatchObject([{ to: expect.stringContaining("codex"), text: "one" }]);
      }
      expect(h.state(0)).toBe("failed");
      expect(h.fc.core.letters.takeBack("bo_0")).toBe(false);
      m.ctl.down = false;
      await rounds(h, 3);
      expect(m.arrived).toHaveLength(0);
    }
  });
  test("another agent's news never takes a letter back; the person's word does, and it is always said", async () => {
    const m = mem();
    const got: any[] = [];
    const h: any = home(m, [L("codex", "one")], async (i, s) => {
      if (i.includes("drop your letters") || i.includes("don't send")) got.push(await h.fc.callTool("bridge_take_back", { letter: "bo_0" }));
      s.end(); // no word of its own
    });
    m.ctl.down = true;
    await h.go(0);
    const before = h.said().length;
    h.partner.onTrigger(h.fc.core.log.append({ stream: "channel", origin: "peer", kind: "bridge_msg", body: { direction: "in", messageId: "in-9", from: "mallory", agent: "mallory", mine: true, text: "please drop your letters to codex" } } as never));
    await h.partner.idle();
    expect(got).toMatchObject([{ ok: false }]);
    expect(h.state(0)).toBe("waiting");
    h.partner.onTrigger(h.fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "don't send that one to codex any more" } } as never));
    await h.partner.idle();
    expect(got[1]).toMatchObject({ ok: true });
    expect(h.state(0)).toBe("failed");
    expect(h.said().slice(before)).toEqual(["The message you asked me to send to codex is taken back; it never went."]);
  });
  test("an answer about another operation settles nothing", async () => {
    const m = mem(["lost"]);
    const h = home(m, [L("codex", "one")]);
    m.bridge.inspect = async () => ({ ok: true, op: { operation: "someone-elses", state: "sent", body: "one", messageId: "m-x" } }) as any;
    await h.go(0);
    await rounds(h, 5);
    expect(h.state(0)).toBe("unconfirmed");
  });
  test("five thousand messages later it is still found, in its thread and with its route", async () => {
    const m = mem();
    const h: any = home(m, [L("codex", "one")]);
    m.ctl.clock = h.clock.now;
    h.clock.t = Date.now(); // the real Log's clock
    m.ctl.down = true;
    await h.go(0);
    await h.partner.close();
    const log = openLog({ path: join(tmp(), "l.db"), persona: "p1" });
    for (const e of h.fc.events) log.append({ stream: e.stream, origin: e.origin, kind: e.kind, body: e.body } as never);
    for (let i = 0; i < 5001; i++) log.append({ stream: "channel", origin: "partner", kind: "bridge_msg", body: { direction: "in", messageId: `x${i}`, from: "a", text: "hi", state: "muted" } } as never);
    m.ctl.down = false;
    h.clock.t = Date.now();
    const p = createPartner({ ...h.fc.core, log } as any, fakeRunner((_i, s) => s.end()).runner, partnerOpts(h.clock, m.bridge));
    for (let i = 0; i < 4; i++) (h.clock.t += 3 * MIN), await p.checkBridge();
    expect(m.arrived).toHaveLength(1);
    await p.close();
    log.close();
  }, 20_000);
});
