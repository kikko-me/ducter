// D1288: the land's page, worked out without a browser, on the pictures the app ships: at every width, in both skies, with little
// and with much on it, nothing that can be pressed stands outside the page, the words keep to their own ground, and a home that
// knows newer pictures than this page still gets a whole land.
import { expect, test } from "bun:test";
import type { LandView, ThingState, ThingView } from "@ducter/protocol";
import type { Pack } from "../src/land/pack.ts";
import { camFor, panned, scene, type SceneIn } from "../src/land/scene.ts";

const pack = (await Bun.file(`${import.meta.dir}/../static/land/index.json`).json()) as Pack;
const thing = (id: string, state: ThingState = "working"): ThingView => ({ id, persona: "default", name: id, tasks: [id], state, asks: [], askedAt: "2027-01-01T00:00:00Z" }) as unknown as ThingView;
function board(places: number, alone: number, state?: ThingState): { land: LandView; things: Map<string, ThingView> } {
  const land: LandView = { places: [], seats: [], slope: [{ keep: "k1", i: 0 }], garden: [{ id: "done", i: 0, look: pack.things[0]! }] };
  for (let p = 0; p < places; p++) {
    const at: [number, number] = [p % 3, Math.floor(p / 3) * 2];
    land.places.push({ kind: "repo", id: `p${p}`, name: `place ${p}`, at, rows: 2, ground: pack.grounds[p % pack.grounds.length]!, mark: pack.marks[p % pack.marks.length]! } as LandView["places"][number]);
    for (let i = 1; i < 6; i++) land.seats.push({ id: `p${p}t${i}`, at: [at[0], at[1] + (i > 3 ? 1 : 0)], i: i > 3 ? i - 3 : i, look: pack.things[(p * 7 + i) % pack.things.length]! });
  }
  const from = Math.ceil(places / 3) * 2;
  for (let a = 0; a < alone; a++) land.seats.push({ id: `a${a}`, at: [Math.floor(a / 3) % 3, from + Math.floor(a / 9)], i: a % 3, look: pack.things[a]! });
  return { land, things: new Map([...land.seats, ...land.garden].map((s) => [s.id, thing(s.id, s.id === "done" ? "done" : state)])) };
}
const at = (w: number, h: number, b: ReturnType<typeof board>, more: Partial<SceneIn> = {}) => scene({ ...b, pack, env: "day", w, h, asks: [], cause: false, text: 1, ...more });

test("every thing and place can be reached, inside the page, at every width", () => {
  for (const [w, h] of [[320, 568], [390, 844], [744, 1133], [1000, 700], [1400, 900], [2560, 1300]] as const)
    for (const b of [board(0, 0), board(0, 1), board(3, 3), board(9, 12)])
      for (const env of ["day", "night"] as const) {
        const s = at(w, h, b, { env, asks: b.land.seats[0] ? [b.land.seats[0].id] : [], cause: true });
        expect(s.spots.filter((x) => x.kind === "thing").length).toBe(b.land.seats.length + 1);
        expect(s.spots.filter((x) => x.kind === "place").length).toBe(b.land.places.length);
        for (const x of s.spots) {
          expect(x.mid).toBeGreaterThan(0);
          expect(x.mid).toBeLessThan(w);
          expect(x.y).toBeGreaterThan(0);
          expect(x.y + x.h).toBeLessThan(s.height + 1);
        }
        for (const x of s.signs) expect(x.right - x.left).toBeGreaterThan(40);
        for (const n of [...s.sprites, ...s.peek]) expect([n.x, n.y, n.w, n.h, n.z].every(Number.isFinite)).toBe(true);
        expect(new Set(s.sprites.map((x) => x.key)).size).toBe(s.sprites.length); // one element each, or it could not walk
        expect(Math.max(...s.tiles.map((x) => x.y + x.h))).toBeGreaterThanOrEqual(s.height);
        // The card is on the page, and never over the partner: beside it, under it, or the partner looks over its edge.
        if (b.land.seats.length) {
          expect(s.card.x).toBeGreaterThanOrEqual(0);
          expect(s.card.x + s.card.w).toBeLessThanOrEqual(w);
          const me = s.sprites.find((x) => x.key === "me/body");
          expect(!!me).toBe(!s.card.pinned);
          if (me) expect(me.x + me.w * 0.9 < s.card.x || me.y + me.h < s.card.y).toBe(true);
          else expect(s.peek.some((x) => x.key === "me/body")).toBe(true);
        }
      }
});

test("the reading order is a place, its things, then the next; what stands alone, the Autos and what is done after them", () => {
  const s = at(1400, 900, board(3, 2));
  expect(s.spots.slice(0, 7).map((x) => x.kind)).toEqual(["place", "thing", "thing", "thing", "thing", "thing", "place"]);
  expect(s.spots.slice(-4).map((x) => x.id)).toEqual(["a0", "a1", "k1", "done"]);
});

test("a place open on a phone shows only its own things, three across; an open one on a wide page fills it and keeps to its edges", () => {
  const b = board(3, 3);
  const s = at(390, 844, b, { near: "repo:p1" });
  expect(s.spots.map((x) => x.id)).toEqual(["p1t1", "p1t2", "p1t3", "p1t4", "p1t5"]);
  expect(new Set(s.spots.slice(0, 3).map((x) => Math.round(x.foot / 20))).size).toBe(1);
  const wide = at(1100, 840, b), box = wide.boxes.get("repo:p1")!, c = camFor(box, wide.S, 1100, 840, 0, false);
  expect(c.k).toBeGreaterThan(1);
  const far = panned(c, box, 1100, 840, 0, 9999, 9999);
  expect(far.x + box.x * c.k).toBeLessThanOrEqual(Math.max(14, c.x + box.x * c.k) + 0.01);
});

test("names this page has no pictures for get a plain house, some ground and some landmark", () => {
  const b = board(1, 1);
  b.land.places[0]!.ground = "glass";
  b.land.places[0]!.mark = "comet";
  for (const s of b.land.seats) s.look = "teleporter-9";
  const s = at(1400, 900, b);
  expect(s.sprites.some((x) => x.key === "plot/repo:p0/T/body")).toBe(true);
  expect(s.sprites.some((x) => x.key === "mark/repo:p0/body")).toBe(true);
  expect(s.sprites.filter((x) => x.kind === "thing" && x.layer === "body").length).toBeGreaterThanOrEqual(7);
});

test("the scale holds while a row is added", () => {
  const a = at(1400, 900, board(3, 0), { rows: 7 }), b = at(1400, 900, board(9, 12), { rows: 7 });
  expect(b.S).toBe(a.S);
});
