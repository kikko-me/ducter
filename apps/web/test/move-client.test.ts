// D1211: the page's one way to /move, on a fake clock: one request at a time, faster while something
// moves, the last view kept while the port is quiet, and nothing asked when nobody looks.
import { describe, expect, test } from "bun:test";
import type { MoveVerb, MoveView } from "@ducter/protocol/src/arrive.ts";
import { EVERY_MOVING, EVERY_STILL, EVERY_WAITING, MoveClient, movePage, pace, QUIET_MS, REFUSED_MS } from "../src/move-client.ts";

const V = {
  choose: { arriving: { at: "choose", copies: [] } },
  fresh: { arriving: { at: "choose", fresh: true, copies: [] } },
  waiting: { arriving: { at: "waiting", address: "http://192.168.1.20:7777", code: "K7PM-3XQD-R9TW", until: "2026-01-01T00:10:00Z" } },
  receiving: { arriving: { at: "receiving", got: 1, size: 4 } },
  starting: { arriving: { at: "starting" } },
  arrived: { arriving: { at: "arrived", from: "Old", entries: 5, redo: [] } },
  idle: { leaving: { at: "idle" } },
} as unknown as Record<string, MoveView>;

type Said = { status: number; data?: unknown };
function rig(kept?: MoveView) {
  let now = 0;
  const timers = new Set<{ at: number; f: () => void }>();
  const asked: { verb?: MoveVerb; signal: AbortSignal; answer: (r: Said) => Promise<void> }[] = [];
  const o = { hidden: false, kept, asked, auto: undefined as Said | undefined };
  const settle = async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
  };
  const c = new MoveClient({
    ask: (verb, signal) =>
      new Promise((ok, no) => {
        signal.addEventListener("abort", () => no(new Error("aborted")));
        const answer = async (r: Said) => (ok(r), await settle());
        asked.push({ verb, signal, answer });
        if (o.auto) ok(o.auto);
      }),
    now: () => now,
    after: (ms, f) => {
      const x = { at: now + ms, f };
      timers.add(x);
      return () => timers.delete(x);
    },
    hidden: () => o.hidden,
    keep: { get: () => o.kept, set: (v) => (o.kept = v) },
  });
  /** Time goes on, each timer at its own moment. */
  const pass = async (ms: number) => {
    const end = now + ms;
    for (;;) {
      const n = [...timers].filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!n) break;
      timers.delete(n);
      now = n.at;
      n.f();
      await settle();
    }
    now = end;
  };
  return Object.assign(o, { c, pass, settle });
}

describe("D1211 /move, the page's side", () => {
  test("faster while something moves, slower while it waits, not at all when nobody looks", () => {
    expect(pace(V.receiving, false)).toBe(EVERY_MOVING);
    expect(pace(V.waiting, false)).toBe(EVERY_WAITING);
    expect(pace(V.arrived, false)).toBe(EVERY_STILL);
    expect(pace({ arriving: { at: "looking", place: { kind: "drive", name: "Dropbox", at: "/d" } } }, false)).toBe(EVERY_MOVING); // a wrong passphrase is said at once
    expect(pace(V.idle, false)).toBeUndefined();
    expect(pace(V.fresh, false)).toBeUndefined();
    expect(pace(V.idle, true)).toBe(EVERY_STILL);
  });

  test("one request at a time, and the next only after its answer", async () => {
    const r = rig();
    void r.c.look();
    void r.c.look();
    expect(r.asked.length).toBe(1);
    await r.asked[0]!.answer({ status: 200, data: V.receiving });
    await r.pass(EVERY_MOVING - 1);
    expect(r.asked.length).toBe(1);
    await r.pass(1);
    expect(r.asked.length).toBe(2);
    await r.pass(3000);
    expect(r.asked.length).toBe(2);
  });

  test("a verb takes the place of a look that is out, and an older answer can't undo it", async () => {
    const r = rig(V.choose);
    void r.c.look();
    const did = r.c.do({ do: "wait", address: "http://192.168.1.20:7777" });
    expect(r.asked[0]!.signal.aborted).toBe(true);
    expect(r.c.doing).toBe("wait");
    await r.asked[0]!.answer({ status: 200, data: V.choose });
    await r.asked[1]!.answer({ status: 200, data: V.waiting });
    expect(await did).toBe(true);
    expect(r.c.view).toEqual(V.waiting!);
    expect(r.c.doing).toBeUndefined();
  });

  test("a verb has time for the other computer to answer; a look does not", async () => {
    const r = rig(V.idle);
    void r.c.do({ do: "go", address: "x", code: "y" });
    await r.pass(45_000);
    expect(r.asked[0]!.signal.aborted).toBe(false);
    expect(r.c.doing).toBe("go");
    await r.asked[0]!.answer({ status: 200, data: V.idle });
    void r.c.look();
    await r.pass(8_000);
    expect(r.asked.at(-1)!.signal.aborted).toBe(true);
  });

  test("a second press while the first is on its way says nothing", async () => {
    const r = rig(V.choose);
    void r.c.do({ do: "fresh" });
    expect(await r.c.do({ do: "fresh" })).toBe(false);
    expect(r.asked.length).toBe(1);
  });

  test("while it starts over nobody answers: the page keeps its view, eases off, then goes on by itself", async () => {
    const r = rig(V.starting);
    r.auto = { status: 503 };
    void r.c.look();
    await r.settle();
    await r.pass(QUIET_MS - 1);
    expect(r.c.view).toEqual(V.starting!);
    expect(r.c.quiet).toBe(false);
    const soon = r.asked.length;
    expect(soon).toBeGreaterThan(5);
    await r.pass(2000);
    expect(r.c.quiet).toBe(true);
    await r.pass(120_000);
    const before = r.asked.length;
    await r.pass(20_000);
    expect(r.asked.length - before).toBeLessThanOrEqual(4);
    r.auto = { status: 200, data: V.arrived };
    await r.pass(5000);
    expect(r.c.view).toEqual(V.arrived!);
    expect(r.c.quiet).toBe(false);
  });

  test("a verb nobody heard is said as missed, unless the view shows it arrived", async () => {
    const r = rig(V.choose);
    const did = r.c.do({ do: "fresh" });
    await r.asked[0]!.answer({ status: 0 });
    await r.asked[1]!.answer({ status: 200, data: V.choose });
    expect(await did).toBe(false);
    expect(r.c.missed).toBe("fresh");
    const again = r.c.do({ do: "wait", address: "x" });
    expect(r.c.missed).toBeUndefined();
    await r.asked.at(-1)!.answer({ status: 0 });
    await r.asked.at(-1)!.answer({ status: 200, data: V.waiting });
    expect(await again).toBe(true);
  });

  test("a reload shows the kept view at once; an ordinary Ducter keeps nothing", async () => {
    const r = rig(V.receiving);
    expect(movePage(r.c.view)).toBe("arrive");
    void r.c.look();
    await r.asked[0]!.answer({ status: 200, data: V.idle });
    expect(r.kept).toBeUndefined();
    await r.pass(60_000);
    expect(r.asked.length).toBe(1);
  });

  test("a Ducter from before this door: known to have none, asked once", async () => {
    const r = rig();
    r.auto = { status: 404 };
    r.c.watch();
    await r.settle();
    expect(r.c.known).toBe(false);
    await r.pass(60_000);
    expect(r.asked.length).toBe(1);
  });

  test("a refusal that lasts lets the page go; a short one is the restart", async () => {
    const r = rig(V.starting);
    r.auto = { status: 401 };
    void r.c.look();
    await r.settle();
    await r.pass(REFUSED_MS - 6000);
    expect(r.c.view).toEqual(V.starting!);
    await r.pass(12_000);
    expect(r.c.view).toBeUndefined();
  });

  test("out of sight it rests; back in front it looks at once", async () => {
    const r = rig(V.receiving);
    r.hidden = true;
    r.auto = { status: 200, data: V.receiving };
    void r.c.look();
    await r.settle();
    await r.pass(60_000);
    expect(r.asked.length).toBe(1);
    r.hidden = false;
    r.c.wake();
    expect(r.asked.length).toBe(2);
  });

  test("closing Settings ends its looking", async () => {
    const r = rig();
    r.auto = { status: 200, data: V.idle };
    const close = r.c.watch();
    await r.settle();
    close();
    close();
    await r.pass(60_000);
    expect(r.asked.length).toBe(1);
  });
});
