// D1288: the Mac works the land's page out by itself (apps/desktop/internal/land) by the same rules as the web's plan.ts and
// scene.ts. This writes what those two answer for a few boards, and the Mac's test answers the same. bun scripts/land-scenes.ts
// [--check]; land-pack.ts runs it, since new pictures have other sizes.
import type { LandView, ThingState, ThingView } from "@ducter/protocol";
import type { Pack } from "../apps/web/src/land/pack.ts";
import { plan } from "../apps/web/src/land/plan.ts";
import { scene, unitOf } from "../apps/web/src/land/scene.ts";

const root = `${import.meta.dir}/..`, out = `${root}/apps/desktop/internal/land/testdata/scenes.json`;
const pack = (await Bun.file(`${root}/apps/web/static/land/index.json`).json()) as Pack;
const states: ThingState[] = ["working", "waiting", "needs_you", "waiting", "stopped", "working", "failed"];

interface Case { name: string; w: number; h: number; env: "day" | "night"; land: LandView; states: Record<string, ThingState>; asks: string[]; autos: Record<string, "needs_you" | "working">; cause: boolean; cardH: number }
function board(name: string, w: number, h: number, places: number, per: number, alone: number, slope: number, garden: number, more: Partial<Case> = {}): Case {
  const land: LandView = { places: [], seats: [], slope: Array.from({ length: slope }, (_, i) => ({ keep: `k${i}`, i })), garden: Array.from({ length: garden }, (_, i) => ({ id: `d${i}`, i, look: pack.things[i * 5]! })) };
  const st: Case["states"] = {}, look = (n: number) => (n % 9 === 8 ? "nothing-known" : pack.things[(n * 7) % pack.things.length]!);
  let n = 0;
  const sit = (id: string, at: [number, number], i: number) => (land.seats.push({ id, at, i, look: look(n) }), (st[id] = states[n++ % states.length]!));
  for (let p = 0; p < places; p++) {
    const auto = p === 1, rows = Math.max(1, Math.ceil((per + 1) / 4)), at: [number, number] = [p % 3, Math.floor(p / 3) * rows];
    land.places.push({ kind: auto ? "auto" : "project", id: `p${p}`, name: `place ${p}`, at, rows, ground: p === 2 ? "unheard" : pack.grounds[p % pack.grounds.length]!, ...(auto ? {} : { mark: pack.marks[p % pack.marks.length]! }) });
    for (let i = 1; i <= per; i++) sit(`p${p}t${i}`, [at[0], at[1] + Math.floor(i / 4)], i % 4);
  }
  const from = Math.ceil(places / 3) * Math.max(1, Math.ceil((per + 1) / 4));
  for (let a = 0; a < alone; a++) sit(`a${a}`, [Math.floor(a / 3) % 3, from + Math.floor(a / 9)], a % 3);
  const asks = Object.keys(st).filter((id) => st[id] === "needs_you");
  return { name, w, h, env: "day", land, states: st, asks, autos: slope ? { k0: "needs_you", k2: "working" } : {}, cause: false, cardH: 210, ...more };
}
const cases = [
  board("nothing", 1000, 760, 0, 0, 0, 0, 0),
  board("one", 1100, 800, 0, 0, 1, 1, 0),
  board("a few, night, a tall question", 1100, 820, 2, 3, 2, 4, 2, { env: "night", cardH: 460 }),
  board("an ordinary day", 1112, 840, 4, 3, 2, 13, 4, { cause: true }),
  board("one column", 760, 700, 3, 3, 2, 6, 0, { asks: [] }),
  board("sixty", 1112, 840, 9, 6, 6, 14, 9),
  board("sixty, a tall question", 1400, 840, 6, 6, 40, 4, 3, { cardH: 300 }),
  board("many on a large window", 1900, 1100, 7, 5, 4, 3, 0),
];
const r = (n: number) => Math.round(n * 100) / 100;
const answers = cases.map((c) => {
  const things = new Map(Object.entries(c.states).map(([id, state]) => [id, { id, state } as ThingView])), geo = pack.geo;
  for (const g of c.land.garden) things.set(g.id, { id: g.id, state: "done" } as ThingView);
  const p = plan({ land: c.land, geo, w: c.w, h: c.h, narrow: false, unit: unitOf(c.w), text: 1, asks: !!c.asks.length, cause: c.cause });
  const s = scene({ land: c.land, things, pack, env: c.env, w: c.w, h: c.h, autos: new Map(Object.entries(c.autos)), asks: c.asks, cause: c.cause, text: 1, cardH: c.cardH, ...(p ? { plan: p } : {}) });
  return {
    ...c,
    want: {
      S: r(s.S), height: r(s.height), empty: r(s.empty ?? 0), card: [r(s.card.x), r(s.card.y), r(s.card.w), s.card.pinned ? 1 : 0],
      sprites: s.sprites.map((x) => [x.key, r(x.x), r(x.y), r(x.w), r(x.h), x.z, x.rest ? 1 : 0]), peek: s.peek.map((x) => [x.key, r(x.x), r(x.y), r(x.w), r(x.h)]),
      ways: ((to) => (to ? s.spots.filter((x) => x.kind === "thing" && !x.done).map((x) => [x.id, ...s.way([x.mid, x.foot], [to.mid, to.foot]).flat().map(r)]) : []))(s.spots.find((x) => x.done)),
      tiles: s.tiles.map((x) => [r(x.x), r(x.y), r(x.w), r(x.h)]), spots: s.spots.map((x) => [`${x.kind}/${x.id}`, r(x.x), r(x.y), r(x.w), r(x.h), r(x.foot), r(x.mid), r(x.room), x.two ? 1 : 0]),
      signs: s.signs.map((x) => [x.place, r(x.left), r(x.right), r(x.mid), r(x.y), x.two ? 1 : 0]), bubbles: s.bubbles.map((x) => [x.id, r(x.x), r(x.y), x.size]),
      autos: s.autos ? [r(s.autos.x), r(s.autos.y)] : [0, 0], cause: s.cause ? [r(s.cause.x), r(s.cause.y)] : [0, 0],
    },
  };
});
const text = `[\n${answers.map((a) => JSON.stringify(a)).join(",\n")}\n]\n`;
if (process.argv.includes("--check")) {
  if ((await Bun.file(out).text().catch(() => "")) !== text) { console.error("land-scenes: the web's land has changed; run bun scripts/land-scenes.ts, then the Mac's test in apps/desktop/internal/land"); process.exit(1); }
} else await Bun.write(out, text);
console.log(`land-scenes: ${cases.length} boards, ${Math.round(text.length / 1024)} KB`);
