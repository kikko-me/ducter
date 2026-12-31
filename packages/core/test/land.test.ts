// D1288: the land on the home: one spot each, kept over restarts and for every device, brought up to date from the things alone.
import { afterEach, expect, test } from "bun:test";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LandView, OnHand, ThingView } from "@ducter/protocol";
import { onHandParts, onHandWith, type OnHandParts } from "@ducter/protocol/src/on-hand-change.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import { createLand, LAND_FILE } from "../src/land.ts";
import { kindsIn, NAMES, pictureFor } from "../src/land-looks.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => unknown)[] = [];
afterEach(async () => {
  for (const f of stops.reverse()) await f();
  stops = [];
});

const site = { kind: "project", id: "github.com/a/site", name: "site" } as const;
const trip = { kind: "group", id: "g1", name: "Trip" } as const;
let clock = 0;
const thing = (id: string, more: Partial<ThingView> = {}): ThingView => ({ id, persona: "default", name: id, tasks: [id], state: "working", askedAt: new Date(++clock * 1000).toISOString(), ...more });
const auto = (k: string): ThingView => thing(`auto:${k}`, { auto: k });
const seatOf = (v: LandView, id: string) => ((s) => s && [...s.at, s.i].join())(v.seats.find((s) => s.id === id));

function boot() {
  const t = tempDir();
  stops.push(t.cleanup);
  let land = createLand({ dataDir: t.dir });
  let day = "2027-01-01";
  return {
    file: join(t.dir, LAND_FILE),
    restart: () => (land = createLand({ dataDir: t.dir })),
    put: (...ids: string[]) => land.put(ids),
    opens: (on?: string) => ((day = on ?? day), land.opened()),
    of: (things: ThingView[], autos: string[] = []) => land.of({ things, autos, day }),
  };
}

test("the first look lays it out; from then on nothing moves, whatever comes, goes or is looked at again", () => {
  const x = boot();
  const a = thing("a", { place: site }), b = thing("b", { place: site }), c = thing("c", { place: trip }), d = thing("d");
  const v = x.of([a, b, c, d]);
  expect(v.places).toEqual([{ ...site, at: [0, 0], rows: 1, ground: "sand", mark: "acorn" }, { ...trip, at: [1, 0], rows: 1, ground: "lawn", mark: "snail" }]); // a group stands from its first thing on
  expect(v.seats).toHaveLength(4);
  expect(v.tidied).toBeUndefined();
  const was = ["a", "b", "c", "d"].map((id) => seatOf(v, id));
  x.restart();
  // Another order, another state, another name, one more.
  const w = x.of([thing("e", { place: site }), d, { ...c, state: "needs_you" }, b, { ...a, name: "Another name" }]);
  expect(["a", "b", "c", "d"].map((id) => seatOf(w, id))).toEqual(was);
  expect(w.seats.map((s) => [s.id, s.look]).filter(([id]) => id !== "e").sort()).toEqual(v.seats.map((s) => [s.id, s.look]).sort());
});

test("tidied at the first opening of a day, not at midnight and not twice", () => {
  const x = boot();
  const c = thing("c", { place: site }), c2 = thing("c2", { place: site });
  x.of([c]);
  const evening = x.of([c, c2]);
  expect(evening.places).toEqual([]);
  x.opens();
  expect(x.of([c, c2])).toEqual(evening); // the same day
  expect(x.of([c, c2], [])).toEqual(evening);
  x.opens("2027-01-02");
  const morning = x.of([c, c2]);
  expect(morning.places.map((p) => p.id)).toEqual([site.id]);
  expect(morning.tidied?.moved.map((m) => [m.why, m.place, m.id])).toEqual([["found", site.id, undefined], ["home", site.id, "c"], ["home", site.id, "c2"]]);
  x.opens(), x.restart();
  expect(x.of([c, c2])).toEqual(morning); // on every device, the whole day
});

test("done goes to the garden once, and is gone in the morning; opened again it stands on the land, in its own picture", () => {
  const x = boot();
  const all = Array.from({ length: 11 }, (_, i) => thing(`t${i}`));
  const look = x.of(all).seats.find((s) => s.id === "t0")!.look;
  const done = all.map((t) => ({ ...t, state: "done" as const, doneToday: true as const }));
  const g = x.of(done);
  expect([g.seats.length, g.garden.length]).toEqual([0, 9]);
  expect(x.of(done)).toEqual(g); // the two that had no spot left don't push the others out
  expect(x.of([all[0]!, ...done.slice(1)]).seats.map((s) => [s.id, s.look])).toEqual([["t0", look]]);
  x.opens("2027-01-02");
  expect(x.of(done.map(({ doneToday: _, ...t }) => t)).garden).toEqual([]);
  x.opens("2027-01-03");
  expect(x.of([done[0]!]).garden.map((s) => s.id)).toEqual(["t0"]); // done today before the first opening
});

test("what is off the list for a moment comes back where it stood; away until the morning, its seat is free", () => {
  const x = boot();
  const a = thing("a", { place: site }), b = thing("b", { place: site });
  const v = x.of([a, b]);
  expect(x.of([b]).seats.map((s) => s.id)).toEqual(["b"]);
  x.of([]);
  expect(x.of([thing("n", { place: site }), a, b]).seats.filter((s) => s.id !== "n")).toEqual(v.seats);
  x.of([b]), x.opens("2027-01-02"), x.of([b]);
  expect(seatOf(x.of([b, thing("m", { place: site })]), "m")).toBe(seatOf(v, "a"));
});

test("its place known later, or another one: it walks there, and nothing else does", () => {
  const x = boot();
  const a = thing("a", { place: site }), b = thing("b", { place: site }), n = thing("n");
  const v = x.of([a, b, n]);
  const w = x.of([a, b, { ...n, place: site }]);
  expect(seatOf(w, "n")!.startsWith("0,0,")).toBe(true);
  expect(["a", "b"].map((id) => seatOf(w, id))).toEqual(["a", "b"].map((id) => seatOf(v, id)));
});

test("it belongs somewhere else now: it walks there in the morning, or at once when the person puts it there", () => {
  const x = boot();
  const [a, b, c] = ["a", "b", "c"].map((id) => thing(id, { place: site })) as [ThingView, ThingView, ThingView];
  const v = x.of([a, b, c]);
  const moved = [{ ...a, place: trip }, b, { ...c, place: { kind: "work", id: "w", name: "Big" } as const }];
  const day = x.of(moved);
  expect(["a", "b", "c"].map((id) => seatOf(day, id))).toEqual(["a", "b", "c"].map((id) => seatOf(v, id)));
  expect(day.places.map((p) => p.name)).toEqual(["site"]);
  x.restart();
  x.opens("2027-01-02");
  const w = x.of(moved);
  expect(w.places.map((p) => p.name).sort()).toEqual(["Trip", "site"]);
  const on = (o: LandView, name: string) => ((p) => o.seats.filter((q) => q.at[0] === p.at[0] && q.at[1] >= p.at[1] && q.at[1] < p.at[1] + p.rows).map((q) => q.id))(o.places.find((p) => p.name === name)!);
  expect([on(w, "Trip"), on(w, "site")]).toEqual([["a"], ["b"]]); // one thing of a big work stands in the meadow
  expect(w.tidied!.moved.find((m) => m.id === "c")?.why).toBe("aside");
  // Put there by the person.
  x.put("b");
  const now = x.of([moved[0]!, { ...b, place: trip }, moved[2]!]);
  expect(on(now, "Trip").sort()).toEqual(["a", "b"]);
  expect(seatOf(now, "a")).toBe(seatOf(w, "a"));
});

test("an Auto that holds nothing is on the slope; the first thing it takes makes it a place", () => {
  const x = boot();
  const a = thing("a", { place: { kind: "auto", id: "k1", name: "Reviews" } });
  expect(x.of([auto("k1")], ["k1", "k2"]).slope).toEqual([{ keep: "k1", i: 0 }, { keep: "k2", i: 1 }]);
  const v = x.of([auto("k1"), a], ["k1", "k2"]);
  expect([v.slope, v.places.map((p) => [p.kind, p.id, p.name])]).toEqual([[{ keep: "k2", i: 1 }], [["auto", "k1", "Reviews"]]]);
});

test("a file that is gone, broken, someone else's or of another rule: laid out afresh, never an error; the pictures stay when they can be read", () => {
  const x = boot();
  const list = [thing("a", { place: site, name: "Search is slow" }), thing("b", { place: site })];
  const v = x.of(list);
  const text = readFileSync(x.file, "utf8"), saved = JSON.parse(text);
  const say = console.warn;
  console.warn = () => {};
  try {
    for (const bad of ["", "{", "null", "[]", "7", '{"rule":1}', JSON.stringify({ ...saved, rule: 0 }), JSON.stringify({ ...saved, table: { ...saved.table, seat: { "0,0,1": { id: "a", p: "nowhere" }, "0,0,2": { id: "b", p: "nowhere" } }, meadow: {} } })]) {
      writeFileSync(x.file, bad), x.restart();
      expect(x.of(list).seats.map((s) => s.id).sort()).toEqual(["a", "b"]);
    }
  } finally {
    console.warn = say;
  }
  writeFileSync(x.file, JSON.stringify({ ...saved, rule: 0, looks: { a: "moon-gold-0" } })), x.restart();
  expect(x.of(list).seats.find((s) => s.id === "a")!.look).toBe("moon-gold-0");
  writeFileSync(x.file, text), x.restart();
  expect(x.of(list)).toEqual(v);
});

test("a word that means one thing gives its picture; anything else a plain house, as unlike its neighbours as there are", () => {
  expect([kindsIn("Search is slow"), kindsIn("Offline search crashes"), kindsIn("春节回家的机票"), kindsIn("笔记本电脑换电池")]).toEqual([["search"], ["search", "bug"], ["suitcase"], ["laptop"]]);
  for (const name of ["Book a table", "Research the market", "The key decision", "Watch #12", "Take note", "docker image", "比较好的办法", "设置提醒之外的事".slice(0, 2), "debugger", "Carla", "health check"]) expect([name, kindsIn(name)]).toEqual([name, []]);
  const worn: string[] = [];
  for (let i = 0; i < 60; i++) worn.push(pictureFor("Search", worn, worn.slice(-3)));
  expect(worn.slice(0, 2)).toEqual(["search-blue-0", "search-red-1"]);
  const plain = NAMES.things.filter((k) => NAMES.plain.includes(k.split("-")[0]!));
  expect(worn.slice(2).every((k) => plain.includes(k))).toBe(true); // never a tablet with a word on it
  expect(new Set(worn.slice(2, 2 + plain.length)).size).toBe(plain.length); // each once before any comes twice
  for (let i = 3; i < worn.length; i++) expect(worn.slice(i - 3, i)).not.toContain(worn[i]!);
});

/** A real home with a clock of its own, and windows onto it. */
function home() {
  const t = tempDir();
  const time = new FakeClock(Date.parse("2027-01-01T09:00:00Z"));
  const start = () => ((c) => (c.setPartner({ onTrigger: () => {} }), c))(startCore({ dataDir: t.dir, port: 0, batchMs: 5, clock: time }));
  const h = { core: start(), time, file: join(t.dir, LAND_FILE), restart: async () => (await h.core.stop(), (h.core = start())), open, window: windowOn };
  stops.push(t.cleanup, () => h.core.stop());
  function open(...ids: string[]) {
    for (const id of ids) {
      h.core.log.append({ stream: `task:${id}`, origin: "system", kind: "task_open", body: { taskId: id, title: id, brief: "", project: "", place: { kind: "none" }, harness: "codex" } as never });
      h.core.log.append({ stream: `task:${id}`, origin: "system", kind: "task_state", body: { taskId: id, attention: "working", residency: "hot" } as never });
    }
  }
  /** What a window holds of On hand, as the web and the Mac put it together. */
  async function windowOn(hello: object) {
    const ws = new WebSocket(h.core.url);
    const w = { ws, held: undefined as OnHand | undefined, bytes: "", can: [] as string[], say: (f: object) => ws.send(JSON.stringify(f)), until };
    let parts: OnHandParts;
    ws.onmessage = (m) => {
      const f = JSON.parse(String(m.data));
      if (f.t === "welcome") w.can = f.can;
      if (f.t === "on_hand") (parts = onHandParts(f.onHand)), (w.held = f.onHand);
      if (f.t === "on_hand_change") w.held = onHandWith(parts, f);
      if (f.t.startsWith("on_hand")) w.bytes += m.data;
    };
    async function until(f: () => unknown) {
      for (let i = 0; i < 400 && !f(); i++) await Bun.sleep(5);
      expect(f()).toBeTruthy();
    }
    await new Promise((ok) => (ws.onopen = ok));
    stops.push(() => ws.close());
    w.say({ t: "hello", client: "web", changes: true, ...hello });
    await until(() => w.held);
    return w;
  }
  return h;
}

test("nobody shows it: no land laid out, no file, not a byte, whatever they do on the page", async () => {
  const h = home();
  h.open("a", "b");
  const w = await h.window({});
  expect(w.can).toContain("land");
  w.say({ t: "things_look", on: true });
  h.time.advance(24 * 3_600_000);
  h.open("c");
  await w.until(() => w.held!.tasks.length === 3);
  expect([w.bytes.includes('"land"'), "land" in h.core.tasks.onHand(), existsSync(h.file)]).toEqual([false, false, false]);
});

test("a window that shows it: everything stands once, the same after a restart and in another window, tidied when it is opened on a new day; the one beside it that doesn't gets nothing of it", async () => {
  const h = home();
  h.open("a", "b", "c", "d");
  const plain = await h.window({});
  let w = await h.window({ land: true });
  const first = w.held!.land!;
  expect(first.seats.map((s) => s.id).sort()).toEqual(["a", "b", "c", "d"]);
  expect((await h.window({ land: true, changes: false })).held!.land).toEqual(first);

  // Something else changed: the land isn't sent again, nor written, and nothing of the Log is read for it.
  const was = statSync(h.file).ino; // each write is another file
  w.bytes = "";
  h.core.log.append({ stream: "task:a", origin: "system", kind: "task_state", body: { taskId: "a", attention: "working", residency: "parked" } as never });
  await w.until(() => w.bytes);
  expect([w.bytes.includes('"land"'), statSync(h.file).ino]).toEqual([false, was]);

  await h.restart();
  w = await h.window({ land: true });
  expect(w.held!.land).toEqual(first);
  await h.core.taskGroups.frame({ t: "task_group", op: "make", name: "Trip", taskIds: ["a", "b"] });
  await w.until(() => w.held!.groups?.length);
  await w.until(() => w.held!.land!.places.length);
  expect(w.held!.land!.places.map((p) => [p.kind, p.name, p.rows])).toEqual([["group", "Trip", 1]]); // a group's ground comes with it
  h.core.log.append({ stream: "task:c", origin: "system", kind: "task_state", body: { taskId: "c", attention: "done", residency: "parked" } as never });
  await w.until(() => w.held!.land!.garden.length);
  h.time.advance(24 * 3_600_000);
  const other = await h.window({});
  other.say({ t: "things_look", on: true }); // the list, opened: no morning for the land
  h.open("e");
  await w.until(() => w.held!.tasks.some((c) => c.taskId === "e"));
  expect(w.held!.land!.seats.map((q) => q.id)).not.toContain("c");
  const evening = readFileSync(h.file, "utf8");
  w.say({ t: "things_look", on: true });
  await w.until(() => JSON.parse(readFileSync(h.file, "utf8")).day !== JSON.parse(evening).day);
  expect(w.held!.land!.garden).toEqual([]);

  w.say({ t: "land_show", on: false });
  await w.until(() => !w.held!.land);
  other.say({ t: "land_show", on: true });
  await other.until(() => other.held!.land);
  expect(plain.bytes).not.toContain('"land"');
});

test("moved to another computer or put back from a backup, it opens as it was, though the clock there is behind", () => {
  const x = boot(), y = boot();
  const things = [thing("a", { place: site }), thing("b", { place: site }), thing("c", { place: trip }), thing("d")];
  expect(y.of([]).seats).toEqual([]);
  expect(existsSync(y.file)).toBe(false); // an empty land writes nothing
  x.opens("2027-01-02");
  const was = x.of(things, ["k1"]);
  writeFileSync(y.file, readFileSync(x.file)), y.restart();
  for (const day of ["2027-01-01", "2027-01-02"]) {
    y.opens(day);
    const now = y.of(things, ["k1"]);
    expect([now.seats, now.places, now.slope]).toEqual([was.seats, was.places, was.slope]);
    expect(now.tidied).toEqual(was.tidied);
  }
});

test("the day it was tidied never goes back: a clock behind and then right again is one morning, not two; one days ahead is let go", () => {
  const h = boot();
  const a = [thing("a", { place: site }), thing("b", { place: site })];
  h.opens("2027-01-02");
  h.of(a);
  h.opens("2027-01-01");
  h.of(a);
  expect(JSON.parse(readFileSync(h.file, "utf8")).day).toBe("2027-01-02");
  h.opens("2027-01-02");
  h.of(a.slice(1)); // gone today: its spot is only closed up on a new morning
  expect(h.of([...a.slice(1), thing("c", { place: site })]).tidied).toEqual(h.of([...a.slice(1), thing("c", { place: site })]).tidied);
  expect(JSON.parse(readFileSync(h.file, "utf8")).day).toBe("2027-01-02");
  h.opens("2026-12-20");
  h.of(a.slice(1));
  expect(JSON.parse(readFileSync(h.file, "utf8")).day).toBe("2026-12-20");
});

test("an Auto that was stopped stands no more, and the others keep their spots", () => {
  const h = boot();
  h.opens("2027-01-02");
  const was = h.of([], ["k1", "k2", "k3"]).slope;
  expect(h.of([], ["k1", "k3"]).slope).toEqual(was.filter((x) => x.keep !== "k2"));
});

test("a link that comes back under somebody's eyes just after midnight tidies nothing; looking away and back does", async () => {
  const h = home();
  h.open("a", "b");
  const w = await h.window({ land: true });
  const day = () => JSON.parse(readFileSync(h.file, "utf8")).day as string, was = day();
  h.time.advance(24 * 3_600_000);
  w.say({ t: "things_look", on: true, again: true });
  h.open("c");
  await w.until(() => w.held!.land!.seats.length === 3);
  expect(day()).toBe(was);
  w.say({ t: "things_look", on: false });
  w.say({ t: "things_look", on: true });
  await w.until(() => day() !== was);
});
