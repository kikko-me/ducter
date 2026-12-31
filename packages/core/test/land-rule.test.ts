// D1288: made-up lives on the land. During a day nothing that stands moves, whatever comes and goes; and what a table is, a
// restart keeps to the letter.
import { expect, test } from "bun:test";
import { isLandTable, LandRule, NOPLACE, SLOPE } from "../src/land-rule.ts";

const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
interface Life { places: [string, number][]; start: number; perDay: number; lone: number; learn: number }
const LIVES: Record<string, Life> = {
  "a life and some code": { places: [["group:notes", 9], ["site", 6], ["paper", 6], ["group:home", 4], ["group:trip", 3]], start: 26, perDay: 8, lone: 0.08, learn: 0.03 },
  "one big repository": { places: [["api", 16], ["web", 3], ["infra", 2], ["docs", 1]], start: 25, perDay: 33, lone: 0.2, learn: 0.3 },
  "forty repositories": { places: Array.from({ length: 40 }, (_, i) => [`r${i}`, 40 / (i + 1)]), start: 50, perDay: 20, lone: 0.1, learn: 0.1 },
};

for (const [name, o] of Object.entries(LIVES))
  test(`${name}: nothing that stands moves during a day, no two on one spot, and a restart changes nothing`, () => {
    let most = 0;
    for (let run = 0; run < 5; run++) {
      const r = random(run * 77 + 5);
      const total = o.places.reduce((a, p) => a + p[1], 0);
      const pick = () => {
        if (r() < o.lone) return NOPLACE;
        let x = r() * total;
        return o.places.find(([, w]) => (x -= w) < 0)?.[0] ?? o.places[0]![0];
      };
      let land = new LandRule(), n = 0;
      const open: string[] = [];
      let at: Record<string, string> = {}, spot: Record<string, string> = {};
      const come = () => (open.push(`m${n}`), land.arrive(`m${n++}`, pick()));
      const look = (walked?: string) => {
        for (const [k, s] of Object.entries(land.t.seat)) {
          if (at[s.id] && at[s.id] !== k && s.id !== walked) throw new Error(`${s.id} moved during a day: ${at[s.id]} to ${k}`);
          at[s.id] = k;
        }
        const rows = new Set<string>(Object.keys(land.t.meadow));
        for (const [p, P] of Object.entries(land.t.place)) {
          for (let i = 0; i < P.h; i++) {
            const row = `${P.c},${P.r + i}`;
            if (rows.has(row)) throw new Error(`two on ${row}`);
            rows.add(row);
          }
          if (spot[p] && spot[p] !== `${P.c},${P.r}` && land.on(p).length) throw new Error(`the place ${p} moved during a day`);
          spot[p] = `${P.c},${P.r}`;
        }
      };
      for (let i = 0; i < 4; i++) land.arrive(`auto:k${i}`, SLOPE);
      const first = Array.from({ length: o.start }, () => ({ id: `m${n++}`, p: pick() }));
      land.fill(first), open.push(...first.map((x) => x.id));
      for (let d = 0; d < 30; d++) {
        (at = {}), (spot = {}), look();
        for (let e = Math.round(o.perDay * (0.8 + r() * 2.4)); e > 0; e--) {
          const id = open[Math.floor(r() * open.length)];
          if (r() < 0.5 || !id) come(), look();
          else if (r() < o.learn) land.learn(id, o.places[0]![0]), look(id);
          else open.splice(open.indexOf(id), 1), land.finish(id), look();
          if (r() < 0.1) {
            const was = JSON.stringify(land.t), t: unknown = JSON.parse(was);
            if (!isLandTable(t)) throw new Error("its own table isn't one");
            land = new LandRule(t);
            expect(JSON.stringify(land.t)).toBe(was);
          }
        }
        expect(open.every((id) => land.where(id))).toBe(true);
        most = Math.max(most, land.morning().filter((m) => m.why === "move").length);
      }
    }
    expect(most).toBeLessThanOrEqual(2);
  });

test("what isn't a table is told", () => {
  const good = () => { const l = new LandRule(); l.fill([{ id: "a", p: "site" }, { id: "b", p: "site" }]), l.finish("a"); return structuredClone(l.t); };
  expect(isLandTable(good())).toBe(true);
  for (const spoil of [(t: any) => delete t.garden, (t: any) => (t.garden = []), (t: any) => (t.seat["9,9,9"] = { id: "x", p: "y" }), (t: any) => (t.place.site.c = "0"), (t: any) => (t.place.site.peaks = [null]), (t: any) => (t.day = NaN), (t: any) => (t.meadow = []), (t: any) => (t.seat["1,1,1"] = Object.values(t.seat)[0])]) {
    const t = good();
    spoil(t);
    if (isLandTable(t)) throw new Error(`taken for a table: ${spoil}`);
  }
});

test("the first land has its places from the top, each on its own ground, and no hole", () => {
  const land = new LandRule();
  land.fill(["a", "a", "a", "a", "b", "b", "c", NOPLACE, "a", "b", "d", "d"].map((p, i) => ({ id: `m${i}`, p })));
  expect(Object.entries(land.t.place).map(([p, P]) => [p, P.c, P.r, P.h])).toEqual([["a", 0, 0, 2], ["b", 1, 0, 2], ["d", 2, 0, 2]]);
  expect(["a", "b", "d"].flatMap((p) => land.away(p))).toEqual([]);
});

test("many places at once: none is founded on another's ground", () => {
  const sizes = { a: 6, b: 6, c: 6, d: 3, e: 3, f: 3, "auto:k": 8 };
  const things = Object.entries(sizes).flatMap(([p, n]) => Array.from({ length: n }, (_, i) => ({ id: `${p}${i}`, p })));
  const land = new LandRule();
  land.fill(things);
  expect(Object.keys(land.t.place).sort()).toEqual(Object.keys(sizes).sort());
  for (const [p, n] of Object.entries(sizes)) expect([p, land.on(p).length, land.away(p).length]).toEqual([p, n, 0]);
  expect(isLandTable(land.t)).toBe(true);
});
