// D1279: from the independent check of what is kept for Tasks (PR #1048). Each test states what should hold.
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import { around, createKept, look, past, source, strict } from "../src/kept.ts";
import { openLog } from "../src/log.ts";
import { openPartners } from "../src/partners.ts";
import { makeBigLog } from "./fixtures/big-log.ts";

const was = { ...strict };
const dirs: string[] = [];
afterEach(() => { Object.assign(strict, was); for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const real = () => { strict.on = false; strict.check = 0; };

test("A: a piece that begins to read something outside, its value unchanged: what is made of it asks too", () => {
  real();
  const kept = createKept({ clock: { now: () => 1 }, say: () => {} });
  const s = source("mode"); let far = false; const out = { v: "x" };
  const low = kept.view("low", () => (s.read(), far ? look("outside", () => out.v) : "x"));
  const top = kept.view("top", () => `it is ${low("")}`);
  expect(top("")).toBe("it is x");
  far = true; s.changed();
  expect(top("")).toBe("it is x");
  out.v = "y";
  expect(low("")).toBe("y");
  // asked by itself first or not, the one above has to follow
  expect(top("")).toBe("it is y");
});
test("A2: the same, only the top is ever asked for", () => {
  real();
  const kept = createKept({ clock: { now: () => 1 }, say: () => {} });
  const s = source("mode"); let far = false; const out = { v: "x" };
  const low = kept.view("low", () => (s.read(), far ? look("outside", () => out.v) : "x"));
  const top = kept.view("top", () => `it is ${low("")}`);
  top(""); far = true; s.changed(); top(""); out.v = "y";
  expect(top("")).toBe("it is y");
});
test("A3: a piece that begins to read around the door, its value unchanged", () => {
  real();
  const kept = createKept({ clock: { now: () => 1 }, say: () => {} });
  const s = source("mode"); let far = false; const out = { v: "x" };
  const low = kept.view("low", () => (s.read(), far ? (around("x"), out.v) : "x"));
  const top = kept.view("top", () => `it is ${low("")}`);
  top(""); far = true; s.changed(); top(""); out.v = "y";
  expect(top("")).toBe("it is y");
});
test("B: a sheet of more pieces than are kept is still a sheet", () => {
  real();
  const kept = createKept({ clock: { now: () => 1 }, most: 50 });
  const low = kept.view("low", (k) => `v${k}`);
  const top = kept.view("top", (n) => Array.from({ length: Number(n) }, (_, i) => low(String(i))).length);
  expect(top("40")).toBe(40);
  expect(top("80")).toBe(80);
});
test("B2: the same by size", () => {
  real();
  const kept = createKept({ clock: { now: () => 1 }, bytes: 10_000 });
  const low = kept.view("low", (k) => k.repeat(2000));
  const top = kept.view("top", () => [low("a"), low("b"), low("c"), low("d")].length);
  expect(top("")).toBe(4);
});
test("C: a view asked for inside a look, with no room left: nothing is lost from the count", () => {
  real();
  const s = source("s");
  const kept = createKept({ clock: { now: () => 1 }, most: 20 });
  const small = kept.view("small", (k) => (s.read(k), `v${k}`));
  const top = kept.view("top", (k) => (s.read(k), look(`l${k}`, () => small(`in ${k}`)), "x".repeat(500)));
  for (let i = 0; i < 2000; i++) top(String(i));
  const { views, bytes } = kept.stats();
  expect(views).toBeLessThanOrEqual(20);
  expect(bytes).toBeLessThan(30_000);
});
const partners = (now: { at: number }) => {
  const dir = mkdtempSync(join(tmpdir(), "c1048-")); dirs.push(dir);
  const log = openLog({ path: join(dir, "l.db"), persona: "default" });
  return { log, p: openPartners({ dataDir: dir, log, persona: { id: "default", name: "D" } as never, now: () => new Date(now.at) } as never) };
};
const ask = (id: string, more = {}) => ({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: id, question: "q?", goLabel: "g", defaultOption: "hold", reversible: true, ...more } }) as never;
test("D: partners: put off, due, to the millisecond, and again when the computer's clock is set back", () => {
  const T = Date.parse("2026-12-31T10:00:00Z");
  const seen = (more: object, later?: string) => {
    const now = { at: T - 1 }, { log, p } = partners(now);
    log.append(ask("d1", more));
    if (later !== undefined) log.append({ stream: "channel", origin: "user", kind: "decision_later", body: { decisionId: "d1", until: later } } as never);
    return [T - 1, T, T - 1].map((at) => ((now.at = at), p.list()[0]!.asks));
  };
  expect(seen({ defaultOption: "go", defaultAt: new Date(T).toISOString() })).toEqual([1, 0, 1]);
  expect(seen({}, new Date(T).toISOString())).toEqual([0, 1, 0]);
  expect(seen({}, "")).toEqual([1, 1, 1]); // a time nobody can read puts nothing off
});
test("E: past: the clock set back", () => {
  real(); const c = { at: 300, now: () => c.at }; const kept = createKept({ clock: c });
  const v = kept.view("v", () => past(c, 200)); expect(v("")).toBe(true); c.at = 100; expect(v("")).toBe(false);
});

test("F: a real home: the zone, a routine renamed and paused, an Auto's inbox, words forgotten, days passing: each sheet as made anew", async () => {
  const dir = mkdtempSync(join(tmpdir(), "c1048-")); dirs.push(dir);
  const NOW = Date.parse("2026-12-09T23:50:00Z"), clock = new FakeClock(NOW);
  makeBigLog({ path: join(dir, "ducter.db"), scale: 0.02, live: 0.02, seed: 21, now: NOW - 60_000 });
  const core = startCore({ dataDir: dir, port: 0, batchMs: 5, clock, keeps: { endAsk: async () => ({}) }, deviceProbes: { cua: async () => ({ missing: "t" }), harnesses: async () => [], kind: async () => "server" } } as never);
  core.setPartner({ onTrigger: () => {} } as never);
  strict.every = true; strict.check = 1;
  const see = () => (core.tasks.onHand(), core.partners.list());
  see();
  const c = { routines: ((core as never as { work?: { routines?: unknown } }).work?.routines ?? (core as never as { routines?: unknown }).routines) } as unknown as { routines: { setUserZone(z: string): void; views(): { routineId: string }[]; pause(id: string, by: string): unknown; resume(id: string): unknown } };
  for (const z of ["Asia/Tokyo", "America/Los_Angeles"]) c.routines?.setUserZone(z), see();
  const rs = c.routines?.views() ?? [];
  expect(rs.length).toBeGreaterThan(0);
  for (const r of rs) c.routines.pause(r.routineId, "user"), see(), c.routines.resume(r.routineId), see();
  for (const n of ["alpha", "beta"]) core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "Hi", first: { starts: [{ id: n, from: "claude-code", words: n, draft: n, path: `/h/${n}` }], looked: ["claude-code"], look: true } } } as never), see();
  core.log.forget!({ home: "/h", folder: "/h/alpha" }), see();
  core.log.forget!({}), see();
  for (let i = 0; i < 12; i++) clock.advance(20 * 3_600_000), see();
  await core.stop();
}, 120_000);

test("G: on a real home what needs the person is compared each time: found old, it is said once and made from the ground from then on, going by no kept piece", () => {
  real();
  const wrong: unknown[] = [], kept = createKept({ clock: { now: () => 1 }, say: () => {}, wrong: (w) => wrong.push(w) });
  const s = source("tasks"), tasks = { asks: 0, title: "a" }; // moved, and nobody says so
  const card = kept.view("a card", () => (s.read(), { ...tasks }));
  const made = { n: 0 };
  const sheet = kept.view("a sheet", () => (made.n++, { ...card("") }), { always: { of: (v: { asks: number }) => v.asks, now: () => tasks.asks } });
  sheet(""), sheet("");
  expect(made.n).toBe(1); // comparing makes no sheet
  tasks.title = "b";
  expect(sheet("").title).toBe("a"); // not what needs the person: left to the comparing now and then
  tasks.asks = 1;
  sheet("");
  expect(sheet("")).toEqual({ asks: 1, title: "b" });
  tasks.asks = 2;
  expect(sheet("")).toEqual({ asks: 2, title: "b" });
  expect(wrong).toEqual([{ view: "a sheet", missed: ["a change nobody said, of one of: tasks"] }]);
});
