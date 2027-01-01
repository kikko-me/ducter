// D1288: what stands where on the page, worked out from the home's table (rows and seats) and the size of the window. Pure:
// a test reads it without a page, land.tsx draws it. Nothing here chooses a spot: that is the home's (core/src/land-rule.ts).
//
// How large it is, and in how many columns, is plan.ts's: with a plan every thing has its name under it. Without one there is
// too much for that: wide, the home's own three columns, as large as lets an ordinary land fit; narrow, one column.
// Open ("near"), a wide one is gone nearer to by one move of the whole land; on a phone the place fills the page, three across.
import type { LandPlace, LandSeat, LandView, ThingView } from "@ducter/protocol";
import type { Entry, Env, Geo, Pack } from "./pack.ts";
import { blocks, low, onGround, placeKey, type Block, type Plan } from "./plan.ts";

export { placeKey };

export interface Sprite {
  key: string;
  /** Under everything, shades, and what stands. */
  layer: "ground" | "shade" | "body";
  e: Entry;
  x: number; y: number; w: number; h: number; z: number;
  id?: string;
  place?: string;
  /** It waits for something outside: drawn quieter. */
  rest?: true;
  /** What it is, for how it comes in: a thing, who tends it, the rest. */
  kind: "thing" | "hand" | "land";
}
export interface Tile { f: string; x: number; y: number; w: number; h: number }
export interface Box { x: number; y: number; w: number; h: number }
/** Something to press and to read: a thing, a place, an Auto, all of them (a phone draws a few). In reading order. */
export interface Spot extends Box {
  kind: "thing" | "place" | "auto" | "autos";
  /** The thing's id, the place's key, the Auto's Keep. */
  id: string;
  /** Its foot, where its words begin; how wide they may be. */
  foot: number; mid: number; room: number;
  place?: string;
  /** On the meadow: from where to where its name may reach. */
  left?: number;
  right?: number;
  /** On the meadow, by itself. */
  /** Its name has two lines. */ two?: true; lone?: boolean;
  done?: boolean;
  /** Its name stands under it at once; "line": how it stands, too. */
  named?: "name" | "line";
}
export interface Sign { place: string; left: number; right: number; mid: number; y: number; big?: boolean; /** Room for its second line. */ two: boolean }
/** A question over a thing: where it points, and the largest it can be there. */
export interface Bubble { /** The thing's id, or `auto:` and the Keep's. */ id: string; x: number; y: number; size: number }
export interface Scene {
  /** px of a unit. */
  S: number;
  narrow: boolean;
  height: number;
  sprites: Sprite[];
  tiles: Tile[];
  spots: Spot[];
  signs: Sign[];
  bubbles: Bubble[];
  /** Where the question's card goes; pinned: in the corner of the window, there is no room beside the partner. */
  card: { x: number; y: number; w: number; pinned?: true };
  /** With a pinned card the partner looks over its edge: drawn from the card's own top left corner. */
  peek: Sprite[];
  /** Nothing on hand: where the line and the way to start stand. */
  empty?: number;
  /** Small signs: the land is far away. */
  tiny: boolean;
  /** more: a phone draws only some of them. */
  autos?: { x: number; y: number; more?: true };
  cause?: { x: number; y: number };
  /** Each place's own ground, for going near. */
  boxes: Map<string, Box>;
  /** A phone, a place open: the one move that brings the whole land's drawing onto this one. */
  aim?: Cam;
  /** The way a finished thing is carried, from its foot to the garden's: in front of its row, down a lane beside the places, in from above. Never over water: where the river lies between, only its last steps. */
  way: (from: [number, number], to: [number, number]) => [number, number][];
}

export const NARROW_LAND = 700;
/** Mills on a phone. */
const MILLS = 4;
/** px of a unit of the partner that looks over a pinned card. */
const PEEK = 26;
/** The room a place's name has under its landmark, at the usual text size. */
const SIGN = 27;
/** A narrow page: px of a unit at 390, and a gap between places. */
const UNIT = 30, GAP = 1.3;
export const unitOf = (w: number) => UNIT * Math.min(1.3, w / 390);

export interface SceneIn {
  land: LandView;
  things: ReadonlyMap<string, ThingView>;
  pack: Pack;
  env: Env;
  w: number;
  h: number;
  /** The place that is open. */
  near?: string;
  /** Autos that ask or are at work, by their Keep. */
  autos?: ReadonlyMap<string, "needs_you" | "working">;
  /** What asks, the first one first: the partner holds it up. "" is a question of no thing. */
  asks: readonly string[];
  /** Something several of them wait for. */
  cause: boolean;
  /** How many rows it was fitted to: the scale stays while somebody looks, though a row is added. */
  rows?: number;
  /** The person's text size over the usual one. */
  text: number;
  /** How it is laid out (plan.ts); none: more than have names at once. */
  plan?: Plan | undefined;
  /** The question is folded to a line at the edge: the partner rests. */
  folded?: boolean;
  /** px the question's card takes, as it was last drawn. */
  cardH?: number;
  /** Rows ("c,r") that places held when the page was opened (heldRows): between the others there is room for a name of two lines, and it stays while somebody looks. */
  held?: ReadonlySet<string>;
  /** The tallest it has been since the page was opened: the room kept for it, so that turning to another question moves nothing. */
  roomH?: number;
  /** px over the page's own top that are the land's too: a phone's bar lies in its sky. */
  sky?: number;
}

/** A picture by its name, or a plain one in its stead: a home may know more names than this page has pictures. */
export const thingPiece = (pack: Pack, look: string, lit = false) => {
  const k = pack.pieces[`t/${look}`] ? look : (pack.things.find((x) => x.startsWith(`${pack.plain?.[0] ?? "hut"}-`)) ?? pack.things[0]!);
  return lit && pack.pieces[`t/${k}-lit`] ? `t/${k}-lit` : `t/${k}`;
};
/** Ground that is something else in the home's three columns: the river's bend, the garden, the question. */
const fixedRow = (c: number, r: number) => (c === 0 ? r > 3 && r < 7 : c === 1 ? r === 6 : r > 4 && r < 8);
export const heldRows = (land: LandView): ReadonlySet<string> => new Set(land.places.flatMap((p) => Array.from({ length: p.rows }, (_, n) => `${p.at[0]},${p.at[1] + n}`)));
const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);

export function scene(i: SceneIn): Scene {
  const { land, things, pack, env, w, h } = i;
  const g: Geo = pack.geo;
  const narrow = w < NARROW_LAND;
  const places = land.places.filter((p) => land.seats.some((s) => onGround(p, s)));
  const placeOf = (s: LandSeat) => places.find((p) => onGround(p, s));
  const byKey = new Map(places.map((p) => [placeKey(p), p]));
  const near = i.near !== undefined ? byKey.get(i.near) : undefined;
  const close = near && narrow, sky = i.sky ?? 0;
  const rows = 1 + Math.max(0, ...land.seats.map((s) => s.at[1]));

  // ---------- how large
  const foot = (r: number) => (g.z0 + r * g.dz - g.top) * g.k * g.S - g.crop;
  const tall = (n: number) => Math.max(foot(n - 1) + 58, foot(6) + 62); // the garden and the partner stand to there
  const need = tall(rows), fitted = tall(i.rows ?? rows);
  const s = Math.min(1.35, Math.max(Math.min(w / 1450, h / fitted), Math.min(g.floor / g.S, w / 1450), w / 2600));
  const unit = unitOf(w);
  const plan = close ? undefined : i.plan;
  const S = close ? w / 8.3 : plan ? plan.S : narrow ? unit : g.S * s;
  // A window taller than the land shows more sky, so that the words at the top stand clear of the first row.
  const crop = g.crop - Math.min(130, Math.max(0, h - fitted * s) / s / 2);
  const top = narrow ? -8 : plan ? g.z0 - plan.first / (g.k * S) : g.top + crop / (g.k * g.S);
  /** What is in the middle of the window: with two columns, the two right of the river, and its bank. */
  const cx = plan?.cols === 2 && !narrow ? 6.9 : 0;
  const X = (x: number) => w / 2 + (x - cx) * S;
  const Z = (y: number) => top + y / (g.k * S);
  const Y = (z: number) => (z - top) * g.k * S;
  const pitch = g.dz * g.k * S;

  // ---------- where a row is
  const meadow = [...new Map(land.seats.filter((x) => !placeOf(x)).map((x) => [x.at.join(), x.at])).values()];
  const order = new Map<string, number>(); // narrow: a place's or a meadow row's z
  const asks = i.asks.length > 0, asking = asks && (narrow || !i.folded), cardH = i.cardH ?? 210, roomH = Math.max(cardH, i.roomH ?? 0);
  const say = Math.max(0, i.text - 1) * 80; // larger words at the top take more of it
  const laid = plan && blocks(plan, narrow), blockOf = new Map<string, Block>(laid?.list.map((b) => [b.k, b]));
  const none = !land.seats.length && !asks;
  const line2 = narrow && !plan ? (16 + Math.max(0, i.text - 1) * 34) / (g.k * unit) : 0; // a phone's rows on the meadow are deeper by a name's second line
  let z = top + (178 + say + S * 0.5) / (g.k * S);
  if (narrow && laid) z = Z(none ? h * 0.72 : laid.end[0] + 2.1 * S);
  else if (narrow) {
    for (const p of places) order.set(placeKey(p), z), (z += p.rows * g.dz + GAP);
    for (const at of meadow) order.set(at.join(), z), (z += g.dz + line2);
  }
  const end = { mill: z - 1.2 + GAP, isle: z + 7.4 + GAP, garden: z + (i.cause ? 15.4 : 5.2) + GAP, bottom: z + (i.cause ? 20.5 : 9.8) + GAP };
  // More than have names at once: the things under the question make way for a card taller than its open ground.
  const holds8 = Y(g.z0 + 8 * g.dz) - 1.9 * S, from4 = Y(g.z0 + 4 * g.dz) + 1.4 * S + 6, room3 = Math.floor(w - 24 - (X(g.me[0]! + 4.994 * g.me[2]!) + 10));
  // Above twenty the home's own rows: one that no place holds is as much deeper as a second line under what stands alone takes.
  const held = i.held ?? heldRows(land), deep = narrow || plan ? 0 : (14 + Math.max(0, i.text - 1) * 34) / (g.k * S);
  const twoLines = (c: number, r: number) => !!deep && !fixedRow(c, r) && !held.has(`${c},${r}`);
  const above = (c: number, r: number) => deep && deep * Array.from({ length: r }, (_, q) => q).filter((q) => twoLines(c, q)).length;
  /** The partner stands under one column and its card under the next: they go down together. */
  const both = Math.max(above(1, 6), above(2, 5)), under = (c: number, r: number) => (c && r >= 7 - c ? both + above(c, r) - above(c, 7 - c) : above(c, r));
  const push = !narrow && !plan && asking && room3 >= 300 ? Math.max(0, from4 - 8 + roomH + 14 - holds8) : 0;
  const lower = (c: number, r: number) => under(c, r) + (c === 2 && r > 7 ? push / (g.k * S) : 0);
  const step = g.dz * 1.25 + Math.max(0, i.text - 1) * 1.5; // names have two lines there
  const inNear = near ? land.seats.filter((x) => onGround(near, x)) : [];
  // It stands in the middle of what is free: under the way back, over the question's first line.
  const rows3 = Math.ceil((inNear.length + 1) / 3), tall3 = 2.1 * S + (rows3 - 1) * step * g.k * S + 0.35 * S + 56 * Math.max(1, i.text), free3 = h - 70 - (asks ? 92 : 20);
  const near3 = top + (70 + Math.max(45, (free3 - tall3) * 0.48) + 2.1 * S) / (g.k * S);
  const rowAt = (c: number, r: number, p?: LandPlace) =>
    close ? { x: 0, z: near3 } : !narrow ? { x: g.colX[c]!, z: g.z0 + r * g.dz + lower(c, r) } : p ? { x: g.colX[1]!, z: order.get(placeKey(p))! + (r - p.at[1]) * g.dz } : { x: g.colX[1]!, z: order.get(`${c},${r}`)! };
  const isAuto = (p?: LandPlace) => p?.kind === "auto";
  /** Where a planned block's spots are. */
  const colX = (b: Block) => (narrow || plan?.cols === 1 ? -g.W / 2 : g.colX[1 + b.c]!);
  const step3 = 3.85, step4 = 2.8;
  const cellAt = (q: number) => (plan?.per === 3 ? 1.95 + q * step3 : 1.6 + q * step4);
  const planned = (x: LandSeat, p?: LandPlace): { x: number; z: number; sc: number; room: number } | undefined => {
    if (!plan) return undefined;
    const k = p ? placeKey(p) : "~", at = plan.slots[k]?.indexOf(x.id) ?? -1;
    if (at < 0) return undefined;
    if (p) {
      const b = blockOf.get(k)!;
      return { x: colX(b) + cellAt((at + 1) % plan.per), z: Z(b.y + Math.floor((at + 1) / plan.per) * plan.pitch), sc: 1, room: (plan.per === 3 ? step3 : step4) * S - 6 };
    }
    const b = blockOf.get(`~${Math.floor(at / 3)}`)!;
    // Its spot in the row is its own, however many stand beside it: the first in the middle.
    return { x: colX(b) + [5.8, 1.95, 9.65][at % 3]!, z: Z(b.y), sc: 1, room: step3 * S - 8 };
  };
  const seatAt = (x: LandSeat, p?: LandPlace) => {
    const own = planned(x, p);
    if (own) return own;
    if (close) {
      const n = inNear.indexOf(x);
      return { x: (((n + 1) % 3) - 1) * 2.68 - 0.12, z: near3 + Math.floor((n + 1) / 3) * step, sc: 1 };
    }
    const a = rowAt(...x.at, p);
    if (isAuto(p)) return { x: a.x + 4.75 + (x.i % 4) * 1.93, z: a.z + (x.i < 4 ? -1.5 : 0.75), sc: 0.46 };
    if (!p) return { x: a.x + g.lone[x.i % 3]!, z: a.z, sc: !narrow && S < g.floor - 0.5 ? 0.85 : 1 };
    return { x: a.x + g.cell[x.i % 4]!, z: a.z + (((x.i * 7 + x.at[1] * 3) % 3) - 1) * 0.05, sc: 1 };
  };

  // ---------- what stands
  const sprites: Sprite[] = [];
  const draw = (key: string, e: Entry | undefined, layer: Sprite["layer"], x: number, zz: number, o: { sc?: number; up?: number; dz?: number; id?: string; place?: string; kind?: Sprite["kind"]; rest?: boolean } = {}) => {
    if (!e) return;
    const sc = o.sc ?? 1;
    sprites.push({ key, layer, e, x: X(x) + e.x * S * sc, y: Y(zz) - (o.up ?? 0) * g.C * S + e.y * S * sc, w: e.w * S * sc, h: e.h * S * sc, z: Math.round((zz + 1000 + (o.dz ?? 0)) * 100), kind: o.kind ?? "land", ...(o.id ? { id: o.id } : {}), ...(o.place ? { place: o.place } : {}), ...(o.rest ? { rest: true as const } : {}) });
  };
  const stand = (key: string, name: string, x: number, zz: number, o: Parameters<typeof draw>[5] = {}, layer: Sprite["layer"] = "body") => {
    const p = pack.pieces[name]?.[env];
    draw(`${key}/shade`, p?.shade, layer === "ground" ? "ground" : "shade", x, zz, { ...o, ...(layer === "ground" ? { dz: (o.dz ?? 0) - 900 } : {}) });
    draw(`${key}/body`, p?.body, layer, x, zz, o);
  };
  /** Ground under n rows; `long`: how far down its last row is, when that isn't the pieces' own measure. */
  const plate = (p: LandPlace, x: number, zz: number, n: number, long = (n - 1) * g.dz) => {
    const key = placeKey(p), name = `g/${pack.grounds.includes(p.ground) ? p.ground : pack.grounds[hash(key) % pack.grounds.length]}/`;
    const one = (part: string, piece: string, at: number, rank: number) => { // the upper lies over the lower
      const e = pack.pieces[name + piece]?.[env];
      draw(`plot/${key}/${part}/shade`, e?.shade, "ground", x, at, { dz: -900, place: key });
      draw(`plot/${key}/${part}/body`, e?.body, "ground", x, at, { dz: -zz - at - 60 - rank * 0.05, place: key });
    };
    one("T", "T", zz, 0);
    for (let q = 0; q < n - 1; q++) one(`M${q}`, "M", zz + Math.min(q * g.dz, long - g.dz), q + 1);
    one("E", "E", zz + long, n);
  };
  const markName = (p: LandPlace) => (isAuto(p) ? "mill/1" : `mark/${p.mark && pack.pieces[`mark/${p.mark}`] ? p.mark : pack.marks[hash(placeKey(p)) % pack.marks.length]}`);
  const signRoom = SIGN * Math.max(1, i.text);
  const mark = (p: LandPlace, x: number, zz: number, tall?: number) => {
    const e = pack.pieces[markName(p)]?.[env]?.body;
    if (!e) return;
    const sc = tall ? Math.min(0.92, tall / (e.h * S)) : Math.min(0.84, (pitch - signRoom - 7) / (e.h * S));
    const at = zz + (0.2 - (e.y + e.h) * sc) / g.k;
    if (sc > 0) isAuto(p) ? auto(`mark/${placeKey(p)}`, p.id, markName(p), x, at, sc, { place: placeKey(p) }) : stand(`mark/${placeKey(p)}`, markName(p), x, at, { sc, place: placeKey(p) });
  };
  /** An Auto's mill, on the slope or as a landmark: what asks or works there shows it, as at a thing. */
  const auto = (key: string, keep: string, name: string, x: number, zz: number, sc: number, o: { place?: string } = {}) => {
    const st = i.autos?.get(keep), own = st === "needs_you" ? "mill/ask" : "mill/lit", drawn = st && pack.pieces[own] ? own : name;
    stand(key, drawn, x, zz, { ...o, sc, kind: o.place ? "land" : "thing", ...(st ? {} : { rest: true }) });
    if (!st) return;
    const e = pack.pieces[drawn]?.[env]?.body, by = sc / 0.5;
    if (drawn === name) stand(`${key}/${st}`, st === "needs_you" ? "c/ask" : "c/lamp", x, zz, { ...o, sc: Math.min(1, by * 0.72), dz: 0.5, kind: "hand" });
    if (st === "needs_you") bubbles.push({ id: `auto:${keep}`, x: X(x), y: Y(zz) + (e?.y ?? -2) * S * sc, size: 24 });
  };
  const spots: Spot[] = [], bubbles: Bubble[] = [];
  const signY = (zz: number) => Y(zz) + 0.2 * S + 1;
  const signs: Sign[] = [];
  let peek: Sprite[] = [], pinned = false, room = 384;
  const boxes = new Map<string, Box>();

  /** The partner, resting or with what asks in its hand; with no room beside its card it looks over the card's edge. */
  const partner = (mx: number, mz: number, msc: number) => {
    const from = sprites.length;
    stand(asking ? "me" : "rest", asking ? "me" : "rest", mx, mz, { sc: msc });
    const held = asking && i.asks[0] ? land.seats.find((x) => x.id === i.asks[0]) : undefined;
    if (held) draw(`held/${held.id}`, pack.pieces[thingPiece(pack, held.look)]?.[env]?.body, "body", mx + 3.05 * msc, mz + 1.5 * msc, { up: 3.1 * msc, sc: 1.62 * msc });
    if (!pinned) return;
    const r = (narrow ? (h < 560 ? 14 : 18) : h < 620 ? PEEK * 0.7 : PEEK) / (S * msc), px = (x: number) => (x - X(mx)) * r + (narrow ? 66 : 78), py = (y: number) => (y - Y(mz)) * r + 14;
    peek = sprites.splice(from).filter((x) => x.layer === "body").map((x) => ({ ...x, x: px(x.x), y: py(x.y), w: x.w * r, h: x.h * r }));
  };
  const woods = pack.woods?.length ? pack.woods.map((x) => (x.includes("/") ? x : `wood/${x}`)) : ["wood/1", "wood/2", "wood/3"];
  let gardenAt: [x: number, y: number, sc: number] = narrow ? [0, end.garden, unit / S] : [g.garden[0]!, g.garden[1]! + above(0, 4), 1], causeAt: [number, number, number] = narrow ? [0, end.isle, unit / S] : [g.isle[0]!, g.isle[1]! + 0.1, 1];
  let bottom = 0, card0: { x: number; y: number; w: number } | undefined, empty: number | undefined;

  if (close) {
    // As it stood from further off: the landmark first, its things after it, three across. Only closer.
    const long = (Math.ceil((inNear.length + 1) / 3) - 1) * step;
    plate(near, 0, near3, 1 + Math.ceil(long / g.dz - 0.01), long);
    mark(near, -2.8, near3, 100);
    signs.push({ place: placeKey(near), left: 6, right: w / 2 - 1.33 * S + 6, mid: X(-2.8), y: signY(near3), big: true, two: false });
    boxes.set(placeKey(near), { x: X(-g.W / 2), y: Y(near3) - 2.1 * S, w: g.W * S, h: long * g.k * S + 3.35 * S });
    if (asking) (pinned = true), partner(0, near3, 1);
  } else {
    for (const p of places) {
      const key = placeKey(p), b = blockOf.get(key);
      if (plan && b) {
        const x = colX(b), zz = Z(b.y), long = ((b.rows - 1) * plan.pitch) / (g.k * S), cell = (plan.per === 3 ? step3 : step4) * S, mid = X(x + cellAt(0));
        plate(p, x + g.W / 2, zz, 1 + Math.ceil(long / g.dz - 0.01), long);
        const e = pack.pieces[markName(p)]?.[env]?.body;
        const at = zz + (0.2 - ((e?.y ?? 0) + (e?.h ?? 0)) * 0.8) / g.k;
        if (e) isAuto(p) ? auto(`mark/${key}`, p.id, markName(p), x + cellAt(0), at, 0.8, { place: key }) : stand(`mark/${key}`, markName(p), x + cellAt(0), at, { sc: 0.8, place: key });
        signs.push({ place: key, left: Math.max(4, mid - cell * 0.62 - 4), right: mid + cell * 0.8, mid, y: signY(zz), two: true });
        boxes.set(key, { x: X(x), y: b.y - 2.1 * S, w: g.W * S, h: b.end - b.y + 2.1 * S });
        continue;
      }
      const a = rowAt(...p.at, p);
      plate(p, a.x + g.W / 2, a.z, p.rows);
      mark(p, a.x + (isAuto(p) ? 1.9 : 1.75), a.z);
      const under = p.rows > 1 && !land.seats.some((x) => onGround(p, x) && x.at[1] === p.at[1] + 1 && x.i === 0);
      signs.push({ place: key, left: Math.max(4, X(a.x - (narrow ? 0.55 : 2.1))), right: X(a.x + (isAuto(p) ? 3.75 : 3.5)), mid: X(a.x + 1.75), y: signY(a.z), two: under || isAuto(p) });
      boxes.set(key, { x: X(a.x), y: Y(a.z) - 2.1 * S, w: g.W * S, h: (p.rows - 1) * pitch + 3.35 * S });
    }
    if (none) {
      const y = h * (narrow ? 0.46 : 0.5), scene = pack.pieces["scene/rest"]?.[env] ? "scene/rest" : "rest", u = scene === "rest" ? Math.min(62, h / 9) : Math.min(62, h / 11), e = pack.pieces[scene]?.[env]?.body;
      stand("rest", scene, cx, Z(y), { sc: u / S });
      empty = y + (e ? e.y + e.h : 1) * u + 8; // on open ground, under all of the picture
      bottom = h;
    }
    if (narrow) {
      if (asking) (pinned = true), partner(0, 0, 1);
      else if (!none) partner((w / 2 - 50) / S, top + 84 / (g.k * S), 17 / S); // at the right, so that the page's first words never move for it
    } else if (plan && laid) {
      // The lower edge: what is done today and what others wait for on the left, the partner with its question on the right.
      const u = low(S), one = plan.cols === 1, left = one ? 24 : X(g.colX[1]!) , lane = one ? w - 48 : g.W * S;
      let y = laid.end[0], under = 0;
      const beds = Math.max(-1, ...land.garden.map((x) => x.i)), gw = beds < 3 ? 8.8 : beds < 5 ? 10.6 : 13.3;
      if (i.cause) (causeAt = [(left + 2.3 * u - w / 2) / S + cx, Z(y + 3.4 * u), u / S]), (y += 4 * u);
      if (beds >= 0) {
        const beside = !one || !asks || w - 48 - 632 > gw * 24;
        const gu = Math.min(u, (one && asks && beside ? w - 48 - 632 : lane) / gw, beside ? 40 : 30), gy = Math.max((beside ? y : Math.max(y + 4, h - roomH - 28 - 3.9 * gu) + roomH + 28) + 2 * gu, h - 1.9 * gu - 14); // no room beside the question: under it
        gardenAt = [(left + (gw / 2) * gu - w / 2) / S + cx, Z(gy), gu / S];
        y = gy + 1.9 * gu + 10;
        if (!beside) under = 3.9 * gu + 10;
      }
      const right = plan.cols === 2 ? 1 : 0, cardTop = Math.max(laid.end[right] + Math.max(4, 0.32 * S), h - cardH - 28 - under);
      // A question taller than the open ground stands over the land's edge, as on a page that scrolls.
      if (asking && cardTop + cardH + 4 > h && laid.end[right] < h) (pinned = true), partner(0, 0, 1), (y = Math.max(y, laid.end[right] + cardH + 40)); // what it covers scrolls clear of it
      else if (asking) {
        const mu = Math.min(28, u), mx = one ? Math.max(40, w - 24 - 384 - 5.3 * mu - 2.4 * mu) + 2.2 * mu : Math.min(X(g.colX[2]!) + 1.9 * mu, Math.max(X(g.colX[2]!) - 1.6 * mu, w - 24 - 384 - 8 - 5.4 * mu));
        const my = cardTop + Math.min(cardH, 220) - 26, x = mx + 5.4 * mu + 8;
        partner((mx - w / 2) / S + cx, Z(my), mu / S);
        card0 = { x, y: cardTop, w: Math.min(384, w - 24 - x) };
        y = Math.max(y, cardTop + cardH + 28 + under);
      } else if (!none) {
        const my = Math.max(laid.end[right] + 96, h - 40);
        partner((w - 120 - w / 2) / S + cx, Z(my), 27 / S);
        y = Math.max(y, my + 36);
      }
      bottom = Math.max(bottom, y);
      // Trees where nothing stands, about half of it bare.
      for (const c of [0, 1] as const) {
        if (none || c >= plan.cols) continue;
        const from = laid.end[c] + 1.6 * S, to = c === right ? (asking ? cardTop : h - 130) - S : i.cause || beds >= 0 ? Y(i.cause ? causeAt[1] : gardenAt[1]) - 4 * u : h;
        for (let q = 0, yy = from; yy < to; q++, yy += 2.7 * S) if (q % 2 === 0) stand(`wood/${c},${q}`, woods[(c + q * 2) % woods.length]!, (one ? -g.W / 2 : g.colX[1 + c]!) + g.W / 2 + ((hash(`${c}${q}`) % 5) - 2) * 0.9, Z(yy), {}, "ground");
      }
    } else {
      const [mx, mz0, msc] = g.me, mz = mz0 + both, right = X(mx + 3.05 * msc + 1.2 * 1.62 * msc) + 10; // as room3
      room = Math.floor(w - 24 - right);
      pinned = asking && room < 300;
      if (!none) partner(mx, mz, msc);
      for (let c = 0; c < 3; c++)
        for (let r = 0; r < Math.max(8, rows); r++) {
          const own = (c === 0 && r > 3 && r < 7) || (c === 1 && r === 6) || (c === 2 && r > 4 && r < 8 && asking);
          if (own || meadow.some((m) => m[0] === c && m[1] === r) || places.some((p) => p.at[0] === c && r >= p.at[1] && r < p.at[1] + p.rows)) continue;
          if (hash(`${c}${r}`) % 2) stand(`wood/${c},${r}`, woods[(c + r * 2) % woods.length]!, g.colX[c]! + g.W / 2, rowAt(c, r).z, {}, "ground");
        }
    }
    if (i.cause) stand("cause", "cause", causeAt[0], causeAt[1], { sc: causeAt[2] });
  }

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
    // At a glance: what is at work or asks is lit, what waits for something outside has its shutters closed and stands
    // as in a cloud's shade. No size changes: nothing grows in its place when it starts.
    const lit = t.state === "working" || t.state === "needs_you", rest = !lit && t.state !== "failed";
    const name = thingPiece(pack, x.look);
    const a = seatAt(x, p), key = p && placeKey(p), o = { id: x.id, ...(key ? { place: key } : {}), sc: a.sc, ...(rest ? { rest: true } : {}) };
    const e = pack.pieces[name]?.[env]?.body;
    const words = planned(x, p), small = isAuto(p) && !close && !words;
    if (!p && !close) stand(`${x.id}/pad`, "pad/~", a.x, a.z, { ...o, rest: false, dz: -50 }, "ground");
    stand(`${x.id}/t`, name, a.x, a.z, { ...o, kind: "thing" });
    if (rest) draw(`${x.id}/shut`, pack.pieces[`${name}-rest`]?.[env]?.body, "body", a.x, a.z + 0.01, o);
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
    // A name of its own already says it, in the colour of what asks.
    // On a phone its helper's flag does.
    if (t.state === "needs_you" && !close && !words && p && (small || !narrow)) bubbles.push({ id: x.id, x: mx, y: my + (e?.y ?? -1.7) * u, size: 28 });
    if (words) {
      const foot = Math.max(footY, my + 0.3 * u);
      spots.push({ kind: "thing", id: x.id, x: mx - words.room / 2, y: my - 1.75 * u, w: words.room, h: foot - my + 1.75 * u + plan!.words, foot, mid: mx, room: words.room, named: plan!.line ? "line" : "name", ...(key ? { place: key } : { lone: true }) });
      return;
    }
    spots.push({ kind: "thing", id: x.id, x: mx - 1.15 * u, y: my - 1.75 * u, w: 2.3 * u, h: 2.3 * u, foot: Math.max(footY, small ? 0 : my + 0.3 * u), mid: mx, room: (small ? 1.93 : p ? 2.6 : 3.9) * S - 6, ...(!p && !close ? { ...free(x, a.x), ...(narrow || twoLines(...x.at) ? { two: true as const } : {}) } : {}), ...(key ? { place: key } : { lone: true }) });
  };
  if (close) for (const x of inNear) thing(x, near);
  else {
    for (const p of places) {
      const key = placeKey(p), b = blockOf.get(key);
      const sign = b && signs.find((x) => x.place === key)!;
      const cell = (plan?.per === 3 ? step3 : step4) * S, left = Math.max(4, (sign?.mid ?? 0) - cell / 2 - 4); // its sign may be wider than what a finger takes for it
      if (b && sign) spots.push({ kind: "place", id: key, x: left, y: b.y - 2.1 * S, w: sign.mid + cell / 2 - 3 - left, h: 2.1 * S + plan!.words, foot: sign.y, mid: sign.mid, room: 0, place: key });
      const a = b ? { x: 0, z: 0 } : rowAt(...p.at, p);
      if (!b) spots.push({ kind: "place", id: key, x: X(a.x), y: Y(a.z) - 2 * S, w: 3.4 * S, h: pitch - 4, foot: signY(a.z), mid: X(a.x + 1.75), room: 0, place: key });
      for (const x of land.seats) if (onGround(p, x)) thing(x, p);
    }
    for (const x of land.seats) if (!placeOf(x)) thing(x);
  }

  let autos: Scene["autos"], cause: Scene["cause"];
  if (!close) {
    // One column: at the right edge, clear of what is said at the top left.
    const across = Math.max(4, Math.floor((w - 380) / (1.75 * S)));
    const millX = (w / 2 - 44) / S - 1.75 * Math.min(across - 1, Math.max(0, ...land.slope.map((x) => x.i)));
    const rank = (k: string) => ((s) => (s === "needs_you" ? 0 : s ? 1 : 2))(i.autos?.get(k));
    const mills = narrow ? [...land.slope].sort((a, b) => rank(a.keep) - rank(b.keep) || a.i - b.i).slice(0, MILLS).map((x, n) => ({ ...x, i: n })) : land.slope;
    for (const x of mills) {
      const [sx, sz] = narrow ? [((0.6 + x.i * 1.6) * unit) / S, end.mill] : plan?.cols === 1 ? [millX + (x.i % across) * 1.75, -12.7 - Math.floor(x.i / across) * 1.2] : ((at, more) => [at[0] + more * 0.9, at[1] - more * 2.3])(g.slope[x.i % g.slope.length]!, Math.floor(x.i / g.slope.length));
      auto(`auto/${x.keep}`, x.keep, `mill/${x.i % 4}`, sx!, sz!, (narrow ? (0.5 * unit) / S : 0.5) * (i.autos?.has(x.keep) ? 1.15 : 1));
      const u = Math.max(44, 1.4 * S);
      spots.push({ kind: "auto", id: x.keep, x: X(sx!) - u / 2, y: Y(sz!) - 0.4 * S - u / 2, w: u, h: u, foot: Y(sz!) + 6, mid: X(sx!), room: 240 });
    }
    if (land.slope.length) autos = narrow ? { x: X((-0.35 * unit) / S), y: Y(end.mill) - 0.6 * g.C * S, ...(land.slope.length > MILLS ? { more: true as const } : {}) } : { x: X((plan?.cols === 1 ? millX : g.slope[0]![0]) - 0.95), y: Y(g.slope[0]![1]) - 0.55 * g.C * S };
    if (autos?.more) spots.push({ kind: "autos", id: "all", x: 8, y: autos.y - 22, w: autos.x - 8, h: 44, foot: autos.y + 22, mid: autos.x / 2, room: 240 });
    if (i.cause) cause = plan && !narrow ? { x: X(causeAt[0]) + 1.6 * low(S) + 120, y: Y(causeAt[1]) - 34 } : { x: X(causeAt[0] + 0.55), y: Y(causeAt[1] + 1.15) };
    const last = Math.max(-1, ...land.garden.map((x) => x.i));
    if (last >= 0) stand("garden", `garden/${last < 3 ? 3 : last < 5 ? 5 : 9}`, gardenAt[0], gardenAt[1], { sc: gardenAt[2] }, "ground");
    for (const x of land.garden) {
      const [bx, bz] = g.bed[x.i % g.bed.length]!;
      const f = gardenAt[2], px = gardenAt[0] + (bx - g.garden[0]) * f, pz = gardenAt[1] + (bz - g.garden[1]) * f;
      stand(`${x.id}/t`, thingPiece(pack, x.look), px, pz, { id: x.id, sc: 0.84 * f, kind: "thing" });
      const u = 0.84 * S * f;
      spots.push({ kind: "thing", id: x.id, done: true, x: X(px) - u, y: Y(pz) - 1.75 * u, w: 2 * u, h: 2.1 * u, foot: Y(pz) + 0.3 * u, mid: X(px), room: 200 });
    }
  }

  // ---------- the question over a thing: as large as the open air there
  const solid = sprites.filter((x) => x.layer === "body" && !/\/(smoke|lit)/.test(x.key));
  const shown = bubbles.flatMap((b) => {
    let air = 34;
    for (const x of solid) if (x.id !== b.id && !x.key.includes(b.id) && x.x < b.x + 17 && x.x + x.w > b.x - 17 && x.y + x.h <= b.y + 26 && x.y + x.h > b.y - 42) air = Math.min(air, b.y - (x.y + x.h) - 5);
    const size = Math.min(b.size, Math.floor(air / 1.36));
    return size < 14 ? [] : [{ ...b, size }];
  });

  const wide = Math.max(0, (w - 40 * S) / 2 - 220);
  const cw = narrow ? Math.min(520, w) : pinned ? Math.min(384, w - 48) : Math.min(384, room);
  const card = card0 ?? { x: narrow ? (w - cw) / 2 : w - cw - 24 - wide, y: asking && !pinned ? ((from, to) => from + Math.max(-8, (to - from - cardH) / 2))(from4 + both * g.k * S, holds8 + both * g.k * S) : 0, w: cw, ...(pinned ? { pinned: true as const } : {}) };
  /** The land's end can be scrolled clear of a card at the edge; folded, of the question's one line. */
  const clear = asks && (narrow || pinned) ? (i.folded || close ? 140 : (narrow ? roomH : cardH) + 84) : 0;

  const height = Math.max(h, close ? Y(near3 + Math.ceil((inNear.length + 1) / 3) * step + 1.2) + clear : narrow ? (none && !land.garden.length && !land.slope.length ? h : Y(land.garden.length ? end.bottom : i.cause ? end.garden : land.slope.length ? end.mill + 1.6 : z) + clear + (asks ? 0 : 24)) : plan ? bottom : need * s + (g.crop - crop) * s + clear + push + Math.max(...[0, 1, 2].map((c) => under(c, Math.max(rows, 7)))) * g.k * S);

  // ---------- the ground: one picture, and meadow under it as often as the land is deep
  const base: string = narrow ? "phone" : "wide", more = narrow ? "phonemore" : "more", t0 = pack.ground[base]!, t1 = pack.ground[more]!;
  const gs = narrow ? (w * 1.05) / t0.W : S / g.S, cut = narrow ? 0 : plan ? (top - g.top) * g.k * S : crop * gs, over = narrow ? 120 : 160;
  const tiles: Tile[] = [];
  const tile = (t: Pack["ground"][string], y: number) => tiles.push({ f: t[env], x: (w - t.W * gs) / 2 - cx * S, y: y * gs - cut, w: t.W * gs, h: t.H * gs });
  const far = close ? scene({ ...i, near: undefined }) : undefined, a = far?.boxes.get(placeKey(near!)), b = close && boxes.get(placeKey(near!));
  const aim = a && b ? { k: b.w / a.w, x: b.x - (b.w / a.w) * a.x, y: b.y - (b.w / a.w) * a.y } : undefined;
  const hills = sky ? -14 : 0; // they rise out of the air under the bar
  tile(t0, hills / gs);
  for (let y = t0.H - over + hills / gs; y * gs - cut < height; y += t1.H - over) tile(t1, y);
  // Near on a phone, the very meadow it stands on, by the same move: under a place that opens the ground is never another.
  if (aim) {
    tiles.length = 0;
    for (const x of far!.tiles) tiles.push({ f: x.f, x: x.x * aim.k + aim.x, y: x.y * aim.k + aim.y, w: x.w * aim.k, h: x.h * aim.k });
    for (let e = tiles.at(-1)!; e.y + e.h < height; e = tiles.at(-1)!) tiles.push({ ...e, f: t1[env], h: (e.w * t1.H) / t1.W, y: e.y + e.h - over * gs * aim.k });
  }
  // Near, the same land drawn sharper lies over it.
  const sharp = plan && !narrow && S > 45 ? pack.ground.near : undefined;
  if (sharp?.S) tiles.push({ f: sharp[env], x: X(sharp.cx ?? 0) - (sharp.W * S) / sharp.S / 2, y: Y(sharp.top ?? g.top), w: (sharp.W * S) / sharp.S, h: (sharp.H * S) / sharp.S });
  if (narrow && !close && i.cause && pack.ground.river) tile(pack.ground.river, Y(end.isle) / gs - 8 * g.k * UNIT);

  const way: Scene["way"] = ([x0, y0], [x1, y1]) => {
    const u = S * g.k, low = y1 - 2.1 * u;
    if (narrow ? i.cause : !plan && x0 < X(-8.4)) return [[x1 + 5.5 * S, low], [x1 + 1.5 * S, low], [x1, y1]];
    if (y0 > low - u) return [[x0, y0], [x1, y1]];
    const lane = narrow ? X(-4.9) : plan?.cols === 1 ? X(-g.W / 2 + 0.3) : X(x0 < X(6) ? (plan ? -4.6 : -5.5) : 7);
    return [[x0, y0], [x0, y0 + 1.35 * u], [lane, y0 + 1.6 * u], [lane, low], ...(Math.abs(lane - x1) > 3 * S ? [[x1 + Math.sign(lane - x1) * 1.5 * S, low] as [number, number]] : []), [x1, y1]];
  };
  return { S, narrow, way, peek, tiny: !narrow && !plan && S < 24, height, sprites, tiles, spots, signs, bubbles: shown, card, ...(aim ? { aim } : {}), ...(empty ? { empty } : {}), ...(autos ? { autos } : {}), ...(cause ? { cause } : {}), boxes };
}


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
