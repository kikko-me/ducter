// D1288: the land on the home: one spot each, kept over restarts and for every device, brought up to date from the things alone.
import { afterEach, expect, test } from "bun:test";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LandView, ThingView } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import { createLand, LAND_FILE } from "../src/land.ts";
import { kindsIn, pictureFor } from "../src/land-looks.ts";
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
    opens: (on?: string) => ((day = on ?? day), land.opened()),
    of: (things: ThingView[], autos: string[] = []) => land.of({ things, autos, day }),
  };
}

test("the first look lays it out; from then on nothing moves, whatever comes, goes or is looked at again", () => {
  const x = boot();
  const a = thing("a", { place: site }), b = thing("b", { place: site }), c = thing("c", { place: trip }), d = thing("d");
  const v = x.of([a, b, c, d]);
  expect(v.places).toEqual([{ ...site, at: [0, 0], rows: 1, look: 0 }]); // one thing alone founds no place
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
  const c = thing("c", { place: trip }), c2 = thing("c2", { place: trip });
  x.of([c]);
  const evening = x.of([c, c2]);
  expect(evening.places).toEqual([]);
  x.opens();
  expect(x.of([c, c2])).toEqual(evening); // the same day
  expect(x.of([c, c2], [])).toEqual(evening);
  x.opens("2027-01-02");
  const morning = x.of([c, c2]);
  expect(morning.places.map((p) => p.id)).toEqual(["g1"]);
  expect(morning.tidied?.moved.map((m) => [m.why, m.place, m.id])).toEqual([["found", "g1", undefined], ["home", "g1", "c"], ["home", "g1", "c2"]]);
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

test("a word that means one thing gives its picture; anything else a plain house, and never two alike", () => {
  expect([kindsIn("Search is slow"), kindsIn("Offline search crashes"), kindsIn("春节回家的机票"), kindsIn("笔记本电脑换电池")]).toEqual([["search"], ["search", "bug"], ["suitcase"], ["laptop"]]);
  for (const name of ["Book a table", "Research the market", "The key decision", "Watch #12", "Take note", "docker image", "比较好的办法", "设置提醒之外的事".slice(0, 2), "debugger", "Carla", "health check"]) expect([name, kindsIn(name)]).toEqual([name, []]);
  const worn: string[] = [];
  for (let i = 0; i < 20; i++) worn.push(pictureFor("Search", worn));
  expect(worn.slice(0, 3)).toEqual(["search-blue-0", "search-red-1", "hut-blue-0"]);
  expect(new Set(worn.slice(0, 10)).size).toBe(10);
  expect(worn.at(-1)).toBe("slab-none-0");
});

test("a home of its own: every open thing stands once, nothing new reads and writes nothing, a restart and another device find it so, and opening it on a new day tidies it", async () => {
  const t = tempDir();
  const time = new FakeClock(Date.parse("2027-01-01T09:00:00Z"));
  const start = () => ((c) => (c.setPartner({ onTrigger: () => {} }), c))(startCore({ dataDir: t.dir, port: 0, batchMs: 5, clock: time }));
  let core = start();
  stops.push(t.cleanup, () => core.stop());
  const open = (id: string) => {
    core.log.append({ stream: `task:${id}`, origin: "system", kind: "task_open", body: { taskId: id, title: id, brief: "", project: "", place: { kind: "none" }, harness: "codex" } as never });
    core.log.append({ stream: `task:${id}`, origin: "system", kind: "task_state", body: { taskId: id, attention: "working", residency: "hot" } as never });
  };
  for (const id of ["a", "b", "c", "d"]) open(id);
  const land = () => core.tasks.onHand().land!;
  const first = land();
  expect(first.seats.map((s) => s.id).sort()).toEqual(["a", "b", "c", "d"]);

  const file = join(t.dir, LAND_FILE), was = statSync(file).ino; // each write is another file
  let read = 0;
  const real = core.log.read.bind(core.log);
  core.log.read = (q) => ((got) => ((read += got.length), got))(real(q));
  land(), (read = 0);
  expect(land()).toEqual(first);
  expect([read, statSync(file).ino]).toEqual([0, was]);
  core.log.read = real;

  await core.stop();
  core = start();
  expect(land()).toEqual(first);

  await core.taskGroups.frame({ t: "task_group", op: "make", name: "Trip", taskIds: ["a", "b"] });
  const alone = land();
  expect(alone.places).toEqual([]); // its ground comes in the morning
  time.advance(24 * 3_600_000);
  expect(land()).toEqual(alone);
  const ws = new WebSocket(core.url);
  let sent: LandView | undefined;
  ws.onmessage = (m) => ((f) => (sent = f.onHand?.land ?? sent))(JSON.parse(String(m.data)));
  await new Promise((ok) => (ws.onopen = ok));
  ws.send(JSON.stringify({ t: "hello", client: "web" }));
  ws.send(JSON.stringify({ t: "things_look", on: true }));
  for (let i = 0; i < 400 && !sent?.places.length; i++) await Bun.sleep(5);
  expect(sent?.places.map((p) => [p.kind, p.name, p.rows])).toEqual([["group", "Trip", 1]]);
  expect(sent?.tidied?.moved.map((m) => m.why)).toEqual(["found", "home", "home"]);
  ws.close();
});
