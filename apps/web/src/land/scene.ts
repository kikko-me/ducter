// D1288: what stands where on the page, worked out from the home's table (rows and seats) and the size of the window. Pure:
// a test reads it without a page, land.tsx draws it. Nothing here chooses a spot: that is the home's (core/src/land-rule.ts).
//
// Wide, it is one land of three columns, as large as lets an ordinary one fit the window. Narrow, the same places are one column.
// Open ("near"), a wide one is gone nearer to by one move of the whole land; on a phone the place fills the page, three across.
import type { LandPlace, LandSeat, LandView, ThingView } from "@ducter/protocol";
import type { Entry, Env, Geo, Pack } from "./pack.ts";

export interface Sprite {
  key: string;
  /** Under everything, shades, and what stands. */
  layer: "ground" | "shade" | "body";
  e: Entry;
  x: number; y: number; w: number; h: number; z: number;
  id?: string;
  place?: string;
  /** What it is, for how it comes in: a thing, who tends it, the rest. */
  kind: "thing" | "hand" | "land";
}
export interface Tile { f: string; x: number; y: number; w: number; h: number }
export interface Box { x: number; y: number; w: number; h: number }
/** Something to press and to read: a thing, a place, an Auto at rest. In reading order. */
export interface Spot extends Box {
  kind: "thing" | "place" | "auto";
  /** The thing's id, the place's key, the Auto's Keep. */
  id: string;
  /** Its foot, where its words begin; how wide they may be. */
  foot: number; mid: number; room: number;
  place?: string;
  /** On the meadow: from where to where its name may reach. */
  left?: number;
  right?: number;
  /** On the meadow, by itself. */
  lone?: boolean;
  done?: boolean;
}
export interface Sign { place: string; left: number; right: number; mid: number; y: number; big?: boolean; /** Room for its second line. */ two: boolean }
export interface Slab { id: string; x: number; y: number; size: number; /** The one the partner holds up. */ on?: "held" | "peek" }
/** A question over a thing: where it points, and the largest it can be there. */
export interface Bubble { id: string; x: number; y: number; size: number }
export interface Scene {
  /** px of a unit. */
  S: number;
  narrow: boolean;
  height: number;
  sprites: Sprite[];
  tiles: Tile[];
  spots: Spot[];
  signs: Sign[];
  slabs: Slab[];
  bubbles: Bubble[];
  /** Where the question's card goes; pinned: in the corner of the window, there is no room beside the partner. */
  card: { x: number; y: number; w: number; pinned?: true };
  /** With a pinned card the partner looks over its edge: drawn from the card's own top left corner. */
  peek: Sprite[];
  /** Small signs: the land is far away. */
  tiny: boolean;
  autos?: { x: number; y: number };
  cause?: { x: number; y: number };
  /** Each place's own ground, for going near. */
  boxes: Map<string, Box>;
}

export const placeKey = (p: { kind: string; id: string }) => `${p.kind}:${p.id}`;
export const NARROW_LAND = 700;
/** px of a unit of the partner that looks over a pinned card. */
const PEEK = 26;
/** The room a place's name has under its landmark, at the usual text size. */
const SIGN = 27;
/** A narrow page: px of a unit at 390, a gap between places, and the card's own room. */
const UNIT = 30, GAP = 1.3, CARD_Y = 262;

export interface SceneIn {
  land: LandView;
  things: ReadonlyMap<string, ThingView>;
  pack: Pack;
  env: Env;
  w: number;
  h: number;
  /** The place that is open. */
  near?: string;
  /** What asks, the first one first: the partner holds it up. "" is a question of no thing. */
  asks: readonly string[];
  /** Something several of them wait for. */
  cause: boolean;
  /** How many rows it was fitted to: the scale stays while somebody looks, though a row is added. */
  rows?: number;
  /** The person's text size over the usual one. */
  text: number;
}

/** A picture by its name, or a plain one in its stead: a home may know more names than this page has pictures. */
export const thingPiece = (pack: Pack, look: string, lit = false) => {
  const k = pack.pieces[`t/${look}`] ? look : (pack.things.find((x) => x.startsWith("hut-")) ?? pack.things[0]!);
  return lit && pack.pieces[`t/${k}-lit`] ? `t/${k}-lit` : `t/${k}`;
};
const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);

export function scene(i: SceneIn): Scene {
  const { land, things, pack, env, w, h } = i;
  const g: Geo = pack.geo;
  const narrow = w < NARROW_LAND;
  const places = land.places.filter((p) => land.seats.some((s) => onGround(p, s)));
  const placeOf = (s: LandSeat) => places.find((p) => onGround(p, s));
  const byKey = new Map(places.map((p) => [placeKey(p), p]));
  const near = i.near !== undefined ? byKey.get(i.near) : undefined;
  const close = near && narrow;
  const rows = 1 + Math.max(0, ...land.seats.map((s) => s.at[1]));

  // ---------- how large
  const foot = (r: number) => (g.z0 + r * g.dz - g.top) * g.k * g.S - g.crop;
  const tall = (n: number) => Math.max(foot(n - 1) + 58, foot(6) + 62); // the garden and the partner stand to there
  const need = tall(rows), fitted = tall(i.rows ?? rows);
  const s = Math.min(1.35, Math.max(Math.min(w / 1450, h / fitted), Math.min(g.floor / g.S, w / 1450), w / 2600));
  const unit = UNIT * Math.min(1.3, w / 390);
  const S = close ? w / 8 : narrow ? unit : g.S * s;
  // A window taller than the land shows more sky, so that the words at the top stand clear of the first row.
  const crop = g.crop - Math.min(130, Math.max(0, h - fitted * s) / s / 2);
  const top = narrow ? -8 : g.top + crop / (g.k * g.S);
  const X = (x: number) => w / 2 + x * S;
  const Y = (z: number) => (z - top) * g.k * S;
  const pitch = g.dz * g.k * S;

  // ---------- where a row is
  const meadow = [...new Map(land.seats.filter((x) => !placeOf(x)).map((x) => [x.at.join(), x.at])).values()];
  const order = new Map<string, number>(); // narrow: a place's or a meadow row's z
  const asking = i.asks.length > 0;
  const ask = Math.max(0, i.text - 1) * 150;
  const say = Math.max(0, i.text - 1) * 80, cardY = CARD_Y + say; // larger words at the top take more of it
  let z = top + (asking ? cardY + 298 + ask : 178 + say + S * 0.5) / (g.k * S);
  if (narrow) {
    for (const p of places) order.set(placeKey(p), z), (z += p.rows * g.dz + GAP);
    for (const at of meadow) order.set(at.join(), z), (z += g.dz);
  }
  const end = { mill: z - 0.4 + GAP, isle: z + 7.4 + GAP, garden: z + (i.cause ? 15.4 : 9.4) + GAP, bottom: z + (i.cause ? 20.5 : 14.5) + GAP };
  const near3 = top + 232 / (g.k * S), step = g.dz * 1.25 + Math.max(0, i.text - 1) * 1.5; // names have two lines there
  const inNear = near ? land.seats.filter((x) => onGround(near, x)) : [];
  const rowAt = (c: number, r: number, p?: LandPlace) =>
    close ? { x: 0, z: near3 } : !narrow ? { x: g.colX[c]!, z: g.z0 + r * g.dz } : p ? { x: g.colX[1]!, z: order.get(placeKey(p))! + (r - p.at[1]) * g.dz } : { x: g.colX[1]!, z: order.get(`${c},${r}`)! };
  const isAuto = (p?: LandPlace) => p?.kind === "auto";
  const seatAt = (x: LandSeat, p?: LandPlace) => {
    if (close) {
      const n = inNear.indexOf(x);
      return { x: ((n % 3) - 1) * 2.66, z: near3 + 0.8 + (1 + Math.floor(n / 3)) * step - (step - g.dz), sc: 1 };
    }
    const a = rowAt(...x.at, p);
    if (isAuto(p)) return { x: a.x + 4.75 + (x.i % 4) * 1.93, z: a.z + (x.i < 4 ? -1.5 : 0.75), sc: 0.46 };
    if (!p) return { x: a.x + g.lone[x.i % 3]!, z: a.z, sc: !narrow && S < g.floor - 0.5 ? 0.85 : 1 };
    return { x: a.x + g.cell[x.i % 4]!, z: a.z + (((x.i * 7 + x.at[1] * 3) % 3) - 1) * 0.05, sc: 1 };
  };

  // ---------- what stands
  const sprites: Sprite[] = [];
  const draw = (key: string, e: Entry | undefined, layer: Sprite["layer"], x: number, zz: number, o: { sc?: number; up?: number; dz?: number; id?: string; place?: string; kind?: Sprite["kind"] } = {}) => {
    if (!e) return;
    const sc = o.sc ?? 1;
    sprites.push({ key, layer, e, x: X(x) + e.x * S * sc, y: Y(zz) - (o.up ?? 0) * g.C * S + e.y * S * sc, w: e.w * S * sc, h: e.h * S * sc, z: Math.round((zz + 1000 + (o.dz ?? 0)) * 100), kind: o.kind ?? "land", ...(o.id ? { id: o.id } : {}), ...(o.place ? { place: o.place } : {}) });
  };
  const stand = (key: string, name: string, x: number, zz: number, o: Parameters<typeof draw>[5] = {}, layer: Sprite["layer"] = "body") => {
    const p = pack.pieces[name]?.[env];
    draw(`${key}/shade`, p?.shade, layer === "ground" ? "ground" : "shade", x, zz, { ...o, ...(layer === "ground" ? { dz: (o.dz ?? 0) - 900 } : {}) });
    draw(`${key}/body`, p?.body, layer, x, zz, o);
  };
  const plate = (p: LandPlace, x: number, zz: number, n: number) => {
    const key = placeKey(p), name = `g/${pack.grounds.includes(p.ground) ? p.ground : pack.grounds[hash(key) % pack.grounds.length]}/`;
    const one = (part: string, piece: string, at: number) => {
      const e = pack.pieces[name + piece]?.[env];
      draw(`plot/${key}/${part}/shade`, e?.shade, "ground", x, at, { dz: -900, place: key });
      draw(`plot/${key}/${part}/body`, e?.body, "ground", x, at, { dz: -2 * at - 60, place: key }); // the upper lies over the lower
    };
    one("T", "T", zz);
    for (let q = 0; q < n - 1; q++) one(`M${q}`, "M", zz + q * g.dz);
    one("E", "E", zz + (n - 1) * g.dz);
  };
  const markName = (p: LandPlace) => (isAuto(p) ? "mill/1" : `mark/${p.mark && pack.pieces[`mark/${p.mark}`] ? p.mark : pack.marks[hash(placeKey(p)) % pack.marks.length]}`);
  const signRoom = SIGN * Math.max(1, i.text);
  const mark = (p: LandPlace, x: number, zz: number, tall?: number) => {
    const e = pack.pieces[markName(p)]?.[env]?.body;
    if (!e) return;
    const sc = tall ? Math.min(0.92, tall / (e.h * S)) : Math.min(0.84, (pitch - signRoom - 7) / (e.h * S));
    if (sc > 0) stand(`mark/${placeKey(p)}`, markName(p), x, zz + (0.2 - (e.y + e.h) * sc) / g.k, { sc, place: placeKey(p) });
  };
  const signY = (zz: number) => Y(zz) + 0.2 * S + 1;
  const signs: Sign[] = [];
  const slabs: Slab[] = [];
  /** The first word on a plain slab. */
  const plaque = (id: string, x: number, zz: number, sc: number, up = 0, on?: Slab["on"]) => slabs.push({ id, x: X(x - 0.1 * sc), y: Y(zz + 0.18 * sc) - (sc + up) * g.C * S, size: 0.49 * S * sc, ...(on ? { on } : {}) });
  let peek: Sprite[] = [], pinned = false, room = 384;
  const boxes = new Map<string, Box>();

  if (close) {
    const n = Math.ceil((Math.ceil(inNear.length / 3) * step + 1) / g.dz);
    plate(near, 0, near3, n + 1);
    mark(near, 0, near3, 108);
    signs.push({ place: placeKey(near), left: 12, right: w - 12, mid: w / 2, y: signY(near3), big: true, two: false });
  } else {
    for (const p of places) {
      const a = rowAt(...p.at, p), key = placeKey(p);
      plate(p, a.x + g.W / 2, a.z, p.rows);
      mark(p, a.x + (isAuto(p) ? 1.9 : 1.75), a.z);
      const under = p.rows > 1 && !land.seats.some((x) => onGround(p, x) && x.at[1] === p.at[1] + 1 && x.i === 0);
      signs.push({ place: key, left: Math.max(4, X(a.x - (narrow ? 0.55 : 2.1))), right: X(a.x + (isAuto(p) ? 3.75 : 3.5)), mid: X(a.x + 1.75), y: signY(a.z), two: under || isAuto(p) });
      boxes.set(key, { x: X(a.x), y: Y(a.z) - 2.1 * S, w: g.W * S, h: (p.rows - 1) * pitch + 3.35 * S });
    }
    // The partner in front: resting, or with what asks in its hand.
    const [mx, mz, msc] = narrow ? (asking ? [-2.6, top + (220 + say) / (g.k * S), (0.66 * 30) / S] : [-w / 2 / S + 52 / S, top + 84 / (g.k * S), 17 / S]) : g.me;
    const right = X(mx! + 3.05 * msc! + 1.2 * 1.62 * msc!) + 10;
    room = Math.floor(w - 24 - right);
    pinned = !narrow && asking && room < 300;
    const from = sprites.length;
    stand(asking ? "me" : "rest", asking ? "me" : "rest", mx!, mz!, { sc: msc! });
    const held = i.asks[0] ? land.seats.find((x) => x.id === i.asks[0]) : undefined;
    if (held) draw(`held/${held.id}`, pack.pieces[thingPiece(pack, held.look)]?.[env]?.body, "body", mx! + 3.05 * msc!, mz! + 1.5 * msc!, { up: 3.1 * msc!, sc: 1.62 * msc! });
    if (held && held.look.startsWith("slab")) plaque(held.id, mx! + 3.05 * msc!, mz! + 1.5 * msc!, 1.62 * msc!, 3.1 * msc!, pinned ? "peek" : "held");
    if (pinned) {
      const r = PEEK / (S * msc!), px = (x: number) => (x - X(mx!)) * r + 78, py = (y: number) => (y - Y(mz!)) * r + 14;
      peek = sprites.splice(from).filter((x) => x.layer === "body").map((x) => ({ ...x, x: px(x.x), y: py(x.y), w: x.w * r, h: x.h * r }));
      for (const x of slabs) if (x.on === "peek") Object.assign(x, { x: px(x.x), y: py(x.y), size: x.size * r });
    }
    if (i.cause) stand("cause", "cause", narrow ? 0 : g.isle[0], narrow ? end.isle : g.isle[1] + 0.1);
    if (!narrow)
      for (let c = 0; c < 3; c++)
        for (let r = 0; r < Math.max(8, rows); r++) {
          const own = (c === 0 && r > 3 && r < 7) || (c === 1 && r === 6) || (c === 2 && r > 4 && r < 8 && asking);
          if (own || meadow.some((m) => m[0] === c && m[1] === r) || places.some((p) => p.at[0] === c && r >= p.at[1] && r < p.at[1] + p.rows)) continue;
          stand(`wood/${c},${r}`, `wood/${1 + ((c + r * 2) % 3)}`, g.colX[c]! + g.W / 2, g.z0 + r * g.dz, {}, "ground");
        }
  }

  const spots: Spot[] = [], bubbles: Bubble[] = [];
  const free = (x: LandSeat, at: number) => {
    const row = land.seats.filter((o) => o !== x && o.at[0] === x.at[0] && o.at[1] === x.at[1]).map((o) => o.i % 3);
    const c = narrow ? g.colX[1]! : g.colX[x.at[0]]!, i = x.i % 3, mid = (o: number) => (at + c + g.lone[o]!) / 2;
    const before = row.filter((o) => o < i), after = row.filter((o) => o > i);
    const left = Math.max(6, X(before.length ? mid(Math.max(...before)) : c - 1.2) + 3), right = Math.min(w - 6, X(after.length ? mid(Math.min(...after)) : c + g.W + 1) - 3);
    return { left, right, room: right - left };
  };
  const thing = (x: LandSeat, p?: LandPlace) => {
    const t = things.get(x.id);
    if (!t) return;
    const a = seatAt(x, p), key = p && placeKey(p), o = { id: x.id, ...(key ? { place: key } : {}), sc: a.sc }, name = thingPiece(pack, x.look);
    const e = pack.pieces[name]?.[env]?.body;
    const small = isAuto(p) && !close, lit = t.state === "working" || t.state === "needs_you";
    if (!p && !close) stand(`${x.id}/pad`, "pad/~", a.x, a.z, { ...o, dz: -50 }, "ground");
    stand(`${x.id}/t`, name, a.x, a.z, { ...o, kind: "thing" });
    if (lit) {
      const l = pack.pieces[`${name}-lit`]?.[env];
      draw(`${x.id}/lit`, l?.body, "body", a.x, a.z + 0.01, o);
      if (env === "night" && !small) draw(`${x.id}/glow`, l?.shade, "shade", a.x, a.z, o);
    }
    const by = (n: string, dz: number, flat = false) => {
      const c = pack.pieces[`c/${n}`]?.[env]?.body;
      const up = c && !flat ? Math.max(0, c.y + c.h - 0.27) : 0;
      stand(`${x.id}/${n}`, `c/${n}`, a.x, a.z - up / g.k, { ...o, dz: dz + up / g.k, kind: "hand" });
    };
    if (!small) {
      if (t.state === "working") by("stack", -0.4), by("smoke", -0.3, true), by("lamp", 0.2), by(["hammer", "paint", "read", "carry"][hash(x.id) % 4]!, 0.4);
      if (t.state === "needs_you") by("ask", 0.7);
      if (t.state === "stopped" || t.state === "failed") by("stop", 0.4);
    }
    const u = S * a.sc, mx = X(a.x), my = Y(a.z);
    const footY = my + (e ? (e.y + e.h) * u : 0) + 2;
    if (x.look.startsWith("slab")) plaque(x.id, a.x, a.z, a.sc);
    if (t.state === "needs_you" && !close) bubbles.push({ id: x.id, x: mx, y: my + (e?.y ?? -1.7) * u, size: 24 });
    spots.push({ kind: "thing", id: x.id, x: mx - 1.15 * u, y: my - 1.75 * u, w: 2.3 * u, h: 2.3 * u, foot: Math.max(footY, small ? 0 : my + 0.3 * u), mid: mx, room: (small ? 1.93 : p ? 2.6 : 3.9) * S - 6, ...(!p && !close ? free(x, a.x) : {}), ...(key ? { place: key } : { lone: true }) });
  };
  if (close) for (const x of inNear) thing(x, near);
  else {
    for (const p of places) {
      const a = rowAt(...p.at, p), key = placeKey(p);
      spots.push({ kind: "place", id: key, x: X(a.x), y: Y(a.z) - 2 * S, w: 3.4 * S, h: pitch - 4, foot: signY(a.z), mid: X(a.x + 1.75), room: 0, place: key });
      for (const x of land.seats) if (onGround(p, x)) thing(x, p);
    }
    for (const x of land.seats) if (!placeOf(x)) thing(x);
  }

  let autos: Scene["autos"], cause: Scene["cause"];
  if (!close) {
    for (const x of land.slope) {
      const [sx, sz] = narrow ? [0.6 + (x.i % 4) * 1.6, end.mill + Math.floor(x.i / 4) * 1.4] : g.slope[x.i % g.slope.length]!;
      stand(`auto/${x.keep}`, `mill/${x.i % 4}`, sx!, sz!, { sc: 0.5, kind: "thing" });
      const u = Math.max(44, 1.4 * S);
      spots.push({ kind: "auto", id: x.keep, x: X(sx!) - u / 2, y: Y(sz!) - 0.4 * S - u / 2, w: u, h: u, foot: Y(sz!) + 6, mid: X(sx!), room: 240 });
    }
    if (land.slope.length) autos = narrow ? { x: X(-0.35), y: Y(end.mill) - 0.6 * g.C * S } : { x: X(g.slope[0]![0] - 0.95), y: Y(g.slope[0]![1]) - 0.55 * g.C * S };
    if (i.cause) cause = { x: X((narrow ? 0 : g.isle[0]) + 0.55), y: Y((narrow ? end.isle : g.isle[1] + 0.1) + 1.15) };
    const last = Math.max(-1, ...land.garden.map((x) => x.i));
    if (last >= 0) stand("garden", `garden/${last < 3 ? 3 : last < 5 ? 5 : 9}`, narrow ? 0 : g.garden[0], narrow ? end.garden : g.garden[1], {}, "ground");
    for (const x of land.garden) {
      const [bx, bz] = g.bed[x.i % g.bed.length]!;
      const [px, pz] = narrow ? [bx - g.garden[0], end.garden + bz - g.garden[1]] : [bx, bz];
      stand(`${x.id}/t`, thingPiece(pack, x.look), px, pz, { id: x.id, sc: 0.84, kind: "thing" });
      if (x.look.startsWith("slab")) plaque(x.id, px, pz, 0.84);
      const u = 0.84 * S;
      spots.push({ kind: "thing", id: x.id, done: true, x: X(px) - u, y: Y(pz) - 1.75 * u, w: 2 * u, h: 2.1 * u, foot: Y(pz) + 0.3 * u, mid: X(px), room: 200 });
    }
  }

  // ---------- the question over a thing: as large as the open air there
  const solid = sprites.filter((x) => x.layer === "body" && !/\/(smoke|lit)/.test(x.key));
  const shown = bubbles.flatMap((b) => {
    let air = 34;
    for (const x of solid) if (x.id !== b.id && x.x < b.x + 17 && x.x + x.w > b.x - 17 && x.y + x.h <= b.y + 26 && x.y + x.h > b.y - 42) air = Math.min(air, b.y - (x.y + x.h) - 5);
    const size = Math.min(24, Math.floor(air / 1.36));
    return size < 14 ? [] : [{ ...b, size }];
  });

  const wide = narrow ? 0 : Math.max(0, (w - 40 * S) / 2 - 220);
  const at4 = asking ? Y(g.me[1]) - 150 : 0;
  const cw = narrow ? Math.min(366, w - 24) : pinned ? Math.min(384, w - 48) : Math.min(384, room);
  const card = narrow ? { x: (w - cw) / 2, y: cardY, w: cw } : { x: w - cw - 24 - wide, y: at4, w: cw, ...(pinned ? { pinned: true as const } : {}) };

  const height = Math.max(h, close ? Y(near3 + Math.ceil(inNear.length / 3) * step + 5.4) + 40 : narrow ? Y(end.bottom) : need * s + (g.crop - crop) * s + (asking && pinned ? 220 : 0));

  // ---------- the ground: one picture, and meadow under it as often as the land is deep
  const base = narrow ? "phone" : "wide", more = narrow ? "phonemore" : "more", t0 = pack.ground[base]!, t1 = pack.ground[more]!;
  const gs = narrow ? unit / UNIT : S / g.S, cut = narrow ? 0 : crop * gs, over = narrow ? 120 : 160;
  const tiles: Tile[] = [];
  const tile = (t: Pack["ground"][string], y: number) => tiles.push({ f: t[env], x: (w - t.W * gs) / 2, y: y * gs - cut, w: t.W * gs, h: t.H * gs });
  tile(t0, 0);
  for (let y = t0.H - over; y * gs - cut < height; y += t1.H - over) tile(t1, y);
  if (narrow && !close && i.cause && pack.ground.river) tile(pack.ground.river, Y(end.isle) / gs - 8 * g.k * UNIT);

  return { S, narrow, peek, tiny: !narrow && S < 24, height, sprites, tiles, spots, signs, slabs, bubbles: shown, card, ...(autos ? { autos } : {}), ...(cause ? { cause } : {}), boxes };
}

const onGround = (p: LandPlace, s: LandSeat) => s.at[0] === p.at[0] && s.at[1] >= p.at[1] && s.at[1] < p.at[1] + p.rows;

/** Going near, on a wide page: how the whole land is moved so that one place fills the window. */
export interface Cam { x: number; y: number; k: number }
export function camFor(b: Box, S: number, w: number, h: number, scroll: number, auto: boolean): Cam {
  const lo = (auto ? 82 : 61) / S, hi = (auto ? 112 : 90) / S;
  const k = Math.max(lo, Math.min(hi, (w - 60) / b.w, (h - 116) / b.h));
  const at = (from: number, len: number, size: number, a: number, z: number) => (len * k <= size - a - z ? a + (size - a - z - len * k) / 2 - from * k : a - from * k);
  return { x: at(b.x, b.w, w, 14, 14), y: scroll + at(b.y, b.h, h, 92, 20), k };
}
/** The same, moved by hand: never past the place's own edges. */
export function panned(c: Cam, b: Box, w: number, h: number, scroll: number, dx: number, dy: number): Cam {
  const hold = (v: number, lo: number, hi: number) => (lo > hi ? v : Math.min(hi, Math.max(lo, v)));
  const x = b.w * c.k > w - 28 ? hold(c.x + dx, w - 14 - (b.x + b.w) * c.k, 14 - b.x * c.k) : c.x;
  const y = b.h * c.k > h - 112 ? hold(c.y + dy, scroll + h - 20 - (b.y + b.h) * c.k, scroll + 92 - b.y * c.k) : c.y;
  return { ...c, x, y };
}
