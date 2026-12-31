// D1288: the land's pictures, as data. New ones come by scripts/land-pack.ts and change no code: every size, place and name is
// in static/land/index.json. One unit of ground is `geo.S` px at scale 1; a picture's x, y, w, h are in units from its foot.
export type Env = "day" | "night";
export interface Entry {
  x: number; y: number; w: number; h: number;
  /** Its sheet, where it is in it, and how many px wide it is there. */
  s: number; u: number; v: number; pw: number;
  /** The same, larger: for the place that is open. */
  full?: { s: number; u: number; v: number; pw: number };
}
export type Piece = Partial<Record<Env, { body: Entry; shade?: Entry }>>;
export interface Geo {
  S: number; k: number; C: number; top: number; crop: number; colX: number[]; W: number; z0: number; dz: number;
  cell: number[]; lone: number[]; me: [number, number, number]; isle: [number, number]; garden: [number, number]; bed: [number, number][]; slope: [number, number][];
  /** px of a unit at which a usual thing is as large as a finger. */
  floor: number;
}
export interface Pack {
  v: 1;
  geo: Geo;
  things: string[]; /** Kinds of `things` that say nothing of what one is about: plain houses. */
  plain?: string[];
  grounds: string[]; marks: string[];
  /** Groves, for where nothing stands. */
  woods?: string[];
  sheets: { f: string; w: number; h: number }[];
  pieces: Record<string, Piece>;
  ground: Record<string, { W: number; H: number; day: string; night: string; /** Of one drawn for another size: its px of a unit, and what is at its middle and top. */ S?: number; cx?: number; top?: number }>;
}

const AT = "app/land/";
export const fileOf = (f: string) => AT + f;

let pack: Pack | undefined;
let asked: Promise<Pack | undefined> | undefined;
export const packNow = () => pack;
/** The pictures' index: once a page. Undefined: it can't be had now; the next call asks again. */
export function getPack(): Promise<Pack | undefined> {
  return (asked ??= fetch(`${AT}index.json`, { signal: AbortSignal.timeout(15_000) })
    .catch(() => fetch(`${AT}index.json`, { cache: "force-cache" }))
    .then((r) => (r.ok ? (r.json() as Promise<Pack>) : undefined))
    .then((p) => (p?.v === 1 ? (pack = p) : undefined))
    .catch(() => undefined)
    .then((p) => (p || (asked = undefined), p)));
}

const had = new Map<string, Promise<unknown>>();
export const hasFile = (f: string) => ready.has(f);
const ready = new Set<string>();
/** Fetched and unpacked, so that it is there when it is drawn. One that fails is left out, and asked for again the next time. */
export function getFile(f: string): Promise<unknown> {
  let p = had.get(f);
  if (!p) {
    const i = new Image();
    i.src = fileOf(f);
    had.set(f, (p = i.decode().then(() => ready.add(f), () => had.delete(f))));
  }
  return p;
}
