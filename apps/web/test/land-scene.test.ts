// D1288: the land's page, worked out without a browser, on the pictures the app ships: at every width, in both skies, with little
// and with much on it, nothing that can be pressed stands outside the page, the words keep to their own ground, and a home that
// knows newer pictures than this page still gets a whole land.
import { expect, test } from "bun:test";
import type { LandView, ThingState, ThingView } from "@ducter/protocol";
import type { Pack } from "../src/land/pack.ts";
import { blocks, NAMED, plan, type Plan } from "../src/land/plan.ts";
import { camFor, heldRows, NARROW_LAND, panned, scene, unitOf, type SceneIn } from "../src/land/scene.ts";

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
const planIn = (w: number, h: number, b: ReturnType<typeof board>, more: Partial<SceneIn> = {}) => ({ land: b.land, geo: pack.geo, w, h, narrow: w < NARROW_LAND, unit: unitOf(w), text: more.text ?? 1, asks: !!more.asks?.length, cause: !!more.cause });
const at = (w: number, h: number, b: ReturnType<typeof board>, more: Partial<SceneIn> = {}, was?: Plan) => {
  const p = plan(planIn(w, h, b, more), was);
  return scene({ ...b, pack, env: "day", w, h, asks: [], cause: false, text: 1, ...(p ? { plan: p } : {}), ...more });
};

test("every thing and place can be reached, inside the page, at every width", () => {
  for (const [w, h] of [[320, 568], [390, 844], [744, 1133], [1000, 700], [1400, 900], [2560, 1300]] as const)
    for (const b of [board(0, 0), board(0, 1), board(3, 3), board(9, 12)])
      for (const env of ["day", "night"] as const) {
        const asks = b.land.seats[0] ? [b.land.seats[0].id] : [];
        const s = at(w, h, b, { env, asks, cause: true });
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

test("up to twenty things each has its name under it, at every width: no two names, and no name and thing, share ground", () => {
  for (const [w, h] of [[320, 568], [390, 844], [744, 1133], [820, 1180], [1000, 700], [1110, 840], [1400, 900], [2560, 1300]] as const)
    for (const b of [board(0, 1), board(0, 3), board(0, 12), board(1, 1), board(3, 3), board(2, 10)])
      for (const text of [1, 1.4]) {
        const s = at(w, h, b, { text, asks: [b.land.seats[0]!.id] }), named = s.spots.filter((x) => x.named);
        expect([w, named.length]).toEqual([w, b.land.seats.length]);
        for (const x of named) {
          expect(x.room).toBeGreaterThan(w < 390 ? 80 : 90);
          expect([w, x.x > -1, x.x + x.w <= w + 1]).toEqual([w, true, true]);
        }
        const all = s.spots.filter((x) => x.named || x.kind === "place");
        for (const [i, a] of all.entries()) for (const o of all.slice(i + 1)) expect([w, a.id, o.id, Math.min(a.x + a.w, o.x + o.w) - Math.max(a.x, o.x) > 6 && Math.min(a.y + a.h, o.y + o.h) - Math.max(a.y, o.y) > 6]).toEqual([w, a.id, o.id, false]);
        if (!s.card.pinned) for (const x of all) expect([w, x.id, x.y + x.h <= s.card.y + 8 || x.x + x.w <= s.card.x + 8]).toEqual([w, x.id, true]);
      }
});

test("as large as fits: one thing stands large in the middle, eleven fill a window, sixty are the whole land", () => {
  const one = at(1110, 840, board(0, 1)), t = one.spots.find((x) => x.named)!;
  expect([one.S > 75, Math.abs(t.mid - 555) < 60, t.y > 250 && t.y < 550]).toEqual([true, true, true]);
  const some = at(1110, 840, board(2, 3));
  expect([some.S >= 38, some.height <= 841]).toEqual([true, true]);
  const small = at(390, 844, board(0, 1)).spots.find((x) => x.named)!;
  expect([small.w > 150, small.y > 200]).toEqual([true, true]);
  expect(plan(planIn(1110, 840, board(9, NAMED)))).toBeUndefined();
});

test("while somebody looks nothing that stands is moved: a new one takes the open spot or stands beneath, one that goes leaves its own", () => {
  const b = board(2, 3), i = planIn(1110, 840, b), p = plan(i)!;
  const spot = (s: ReturnType<typeof at>, id: string) => ((x) => x && [Math.round(x.mid), Math.round(x.foot)])(s.spots.find((x) => x.id === id));
  const was = at(1110, 840, b, {}, p);
  const gone = { land: { ...b.land, seats: b.land.seats.filter((s) => s.id !== "p0t2" && s.id !== "a1") }, things: b.things };
  const q = plan(planIn(1110, 840, gone), p)!, less = at(1110, 840, gone, {}, p);
  for (const id of ["p0t1", "p0t3", "p0t5", "p1t1", "a0", "a2"]) expect(spot(less, id)).toEqual(spot(was, id));
  const more = { land: { ...gone.land, seats: [...gone.land.seats, { id: "new", at: [0, 0] as [number, number], i: 0, look: pack.things[0]! }] }, things: new Map([...b.things, ["new", thing("new")]]) };
  expect(spot(at(1110, 840, more, {}, q), "new")).toEqual(spot(was, "p0t2"));
  expect(blocks(q, false).list.map((x) => [x.k, x.y])).toEqual(blocks(p, false).list.map((x) => [x.k, x.y]));
});

test("a place open on a phone shows only its own things, three across; an open one on a wide page fills it and keeps to its edges", () => {
  const b = board(3, 3);
  const s = at(390, 844, b, { near: "repo:p1" });
  expect(s.spots.map((x) => x.id)).toEqual(["p1t1", "p1t2", "p1t3", "p1t4", "p1t5"]);
  // As from further off: its landmark first, then its things in the same order, so that nothing passes through anything.
  const col = (x: { mid: number }) => Math.floor((x.mid / 390) * 3);
  expect(s.spots.map(col)).toEqual([1, 2, 0, 1, 2]);
  expect(s.spots[2]!.y).toBeGreaterThan(s.spots[1]!.y + 80);
  // And the meadow is the very same one, brought there by the move that brings the place.
  const whole = at(390, 844, b), from = whole.boxes.get("repo:p1")!, to = s.boxes.get("repo:p1")!;
  expect([from.x * s.aim!.k + s.aim!.x, from.y * s.aim!.k + s.aim!.y, from.w * s.aim!.k].map(Math.round)).toEqual([to.x, to.y, to.w].map(Math.round));
  expect(s.tiles[0]!.y).toBeCloseTo(whole.tiles[0]!.y * s.aim!.k + s.aim!.y);
  expect(Math.max(...s.tiles.map((x) => x.y + x.h))).toBeGreaterThanOrEqual(s.height);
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
  const a = at(1400, 900, board(6, 0), { rows: 7 }), b = at(1400, 900, board(9, 12), { rows: 7 });
  expect(b.S).toBe(a.S);
});

test("at a glance: what waits is shut and shaded, what works or asks is lit, all of one size; an Auto shows its own at its mill", () => {
  const b = board(0, 3, "waiting"), [w, a] = ["a1", "a2"];
  b.things.set(w!, thing(w!, "working")), b.things.set(a!, thing(a!, "needs_you"));
  b.land.slope = Array.from({ length: 13 }, (_, i) => ({ keep: `k${i}`, i }));
  const autos = new Map([["k9", "needs_you"], ["k7", "working"]] as const);
  for (const [width, h, mills] of [[1400, 900, 13], [390, 844, 4]] as const) {
    const s = at(width, h, b, { autos, asks: ["auto:k9", a!] }), of = (k: string) => s.sprites.find((x) => x.key === k);
    const size = (id: string) => ((x) => x.w / x.e.w)(of(`${id}/t/body`)!);
    expect(size("a0")).toBeCloseTo(size(w!), 5); // nothing grows in its place when it starts
    expect([of("a0/t/body")!.rest, of(`${w}/t/body`)!.rest, of(`${a}/t/body`)!.rest]).toEqual([true, undefined, undefined]);
    expect([!!of("a0/lamp/body"), !!of(`${w}/lamp/body`), !!of(`${a}/ask/body`)]).toEqual([false, true, true]);
    const auto = s.spots.filter((x) => x.kind === "auto");
    expect(auto.length).toBe(mills);
    expect(auto.map((x) => x.id)).toContain("k9");
    expect(auto.map((x) => x.id)).toContain("k7");
    expect([of("auto/k9/body")!.e, of("auto/k7/body")!.e]).toEqual([pack.pieces["mill/ask"]!.day!.body!, pack.pieces["mill/lit"]!.day!.body!]);
    expect([of("auto/k9/body")!.rest, of("auto/k7/body")!.rest]).toEqual([undefined, undefined]);
    expect(s.spots.some((x) => x.kind === "autos")).toBe(mills === 4); // the others are behind the sign
  }
});

test("the pin is for what has no name of its own; the land ends soon after its last thing; a question taller than the open ground stands at the edge", () => {
  const few = board(1, 2, "needs_you"), full = board(9, 6, "needs_you"), asks = ["p0t1"];
  few.land.garden = [];
  expect(at(1400, 900, few, { asks }).bubbles).toEqual([]);
  expect(at(1400, 900, few, { asks, autos: new Map([["k1", "needs_you"]]) }).bubbles.map((b) => b.id)).toEqual(["auto:k1"]);
  expect(at(1400, 900, full, { asks }).bubbles.length).toBeGreaterThan(0);
  const long = board(3, 3, "waiting");
  long.land.garden = [];
  for (const [folded, room] of [[true, 390], [false, 390]] as const) {
    const s = at(390, 844, long, { asks: ["a0"], folded, cardH: 250 });
    expect(s.height - Math.max(...s.spots.map((x) => x.foot))).toBeLessThan(room);
  }
  const tall = at(1400, 900, few, { asks, cardH: 700 });
  expect([tall.card.pinned, at(1400, 900, few, { asks, cardH: 210 }).card.pinned]).toEqual([true, undefined]);
});

test("the Mac's own land is checked against what this one answers now", () => {
  const run = Bun.spawnSync([process.execPath, `${import.meta.dir}/../../../scripts/land-scenes.ts`, "--check"], { stderr: "pipe" });
  expect(run.stderr.toString()).toBe("");
  expect(run.exitCode).toBe(0);
});

test("a finished thing is carried to the garden along the lanes, and never over the river", () => {
  for (const [w, h, places] of [[1400, 900, 3], [1000, 760, 3], [390, 844, 3], [1400, 900, 9]] as const) {
    const s = at(w, h, board(places, 2)), garden = s.spots.find((x) => x.done)!, to: [number, number] = [garden.mid, garden.foot];
    for (const x of s.spots) if (x.kind === "thing" && !x.done) {
      const way = s.way([x.mid, x.foot], to);
      expect(way.at(-1)).toEqual(to);
      for (const [px] of way) expect(px).toBeGreaterThan(-60), expect(px).toBeLessThan(w + 60);
    }
  }
});

test("with more than have names at once, nothing stands under the question's card, however tall it is", () => {
  const b = board(6, 54);
  b.land.seats = b.land.seats.filter((x) => x.at[0] !== 2 || x.at[1] < 5 || x.at[1] > 7); // the home keeps the question's ground free
  expect(b.land.seats.some((x) => x.at[0] === 2 && x.at[1] > 7)).toBe(true);
  for (const [w, h] of [[1400, 840], [1100, 760], [1800, 1000]] as const) for (const cardH of [150, 210, 260, 340]) {
    const s = at(w, h, b, { asks: ["p0t1"], cardH });
    if (s.card.pinned) continue;
    for (const x of s.spots) if (x.kind === "thing" && !x.done && x.mid > s.card.x && x.mid < s.card.x + s.card.w && x.foot > s.card.y + 60) expect(x.y).toBeGreaterThanOrEqual(s.card.y + cardH);
    expect(s.height).toBeGreaterThan(Math.max(...s.spots.map((x) => x.foot)));
    // Turning to a shorter one moves nothing.
    expect(at(w, h, b, { asks: ["p0t1"], cardH: 130, roomH: cardH }).spots).toEqual(at(w, h, b, { asks: ["p0t1"], cardH, roomH: cardH }).spots);
  }
});

test("nothing on hand: the words stand on open ground, under all of the partner's picnic", () => {
  for (const [w, h] of [[390, 844], [1000, 620], [1400, 900]] as const) for (const env of ["day", "night"] as const) {
    const s = at(w, h, board(0, 0), { env, land: { places: [], seats: [], slope: [], garden: [] } }), rest = s.sprites.find((x) => x.key === "rest/body")!;
    expect(s.empty!).toBeGreaterThanOrEqual(rest.y + rest.h);
    expect(s.empty! + 100).toBeLessThan(h);
  }
});

test("above twenty a wide page has two lines for each name that stands alone, with the row as much deeper, and nothing moves when a row is taken while somebody looks", () => {
  const b = board(9, 24);
  for (const x of b.land.seats) if (x.id[0] === "a") x.at = [x.at[0], x.at[1] + 2]; // clear of the garden and the question
  const s = at(1400, 900, b), lone = s.spots.filter((x) => x.kind === "thing" && x.lone), foot = (x: typeof s, id: string) => Math.round(x.spots.find((q) => q.id === id)!.foot);
  expect(lone.length).toBeGreaterThan(20);
  expect(lone.every((x) => x.two)).toBe(true);
  const crowded = scene({ ...b, pack, env: "day", w: 1400, h: 900, asks: [], cause: false, text: 1, held: new Set(b.land.seats.map((x) => `${x.at[0]},${x.at[1]}`)) });
  // Two lone rows in one column: a line deeper than if a place held them.
  expect(foot(s, "a9") - foot(s, "a0") - (foot(crowded, "a9") - foot(crowded, "a0"))).toBe(14);
  // A place that takes a row below keeps the depths of when the page was opened.
  const held = heldRows(b.land), grown = { ...b, land: { ...b.land, places: b.land.places.map((p, n) => (n === 0 ? { ...p, rows: p.rows + 6 } : p)) } };
  for (const id of ["a0", "a9", "a4", "a13"]) expect(foot(at(1400, 900, grown, { held }), id)).toBe(foot(at(1400, 900, b, { held }), id));
});

test("what stands in no place has its own spot in the row: a second and a third move nobody", () => {
  let was: Plan | undefined;
  const mids = [1, 2, 3].map((n) => {
    const b = board(2, n);
    was = plan(planIn(1110, 840, b), was);
    return Object.fromEntries(scene({ ...b, pack, env: "day", w: 1110, h: 840, asks: [], cause: false, text: 1, plan: was! }).spots.map((x) => [x.id, Math.round(x.mid)]));
  });
  expect([mids[1]!.a0, mids[2]!.a0, mids[2]!.a1]).toEqual([mids[0]!.a0, mids[0]!.a0, mids[1]!.a1]);
  expect(new Set(["a0", "a1", "a2"].map((id) => mids[2]![id])).size).toBe(3);
});
