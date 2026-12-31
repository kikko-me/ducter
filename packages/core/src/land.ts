// D1288: the land, kept. Who stands where (land-rule.ts), what each wears (land-looks.ts) and the day it was last tidied, in
// land.json in the data folder: one land for all of a person's devices. It is brought up to date as On
// hand goes to a window that shows it, from the things in it (D1259, D1287), so it reads nothing of the Log and says nothing twice.
// Nobody shows it: no land, no file.
//
// A thing that isn't on hand for a moment keeps its seat until the next morning: nothing comes back somewhere else.
// A file that is gone or can't be read, and one of a rule that is no more, is a land laid out afresh, never an error.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LandPlace, LandView, ThingPlace, ThingView } from "@ducter/protocol";
import { isPicture, NAMES, pictureFor } from "./land-looks.ts";
import { isLandTable, LandRule, NOPLACE, SLOPE, type LandMove, type LandTable } from "./land-rule.ts";

export const LAND_FILE = "land.json";
/** Goes up when a table of before means something else to the rule: such a land is laid out afresh. */
const RULE = 1;
/** Pictures of things that are gone are remembered this many back: one opened again wears its own. */
const LOOKS_MAX = 600;

interface Saved {
  version: 1;
  rule: number;
  table: LandTable;
  /** Each thing's picture. */
  looks: Record<string, string>;
  /** Each place's ground and landmark, by name (LandPlace). */
  grounds: Record<string, string>;
  marks: Record<string, string>;
  /** What each place's sign says: the things on its ground may belong elsewhere by now. */
  signs: Record<string, ThingPlace>;
  /** The day it was last tidied, and what moved then. */
  day: string;
  moved: LandMove[];
  /** What went to the garden since: it goes there once. */
  planted: string[];
}

export interface LandInput {
  things: readonly ThingView[];
  /** Every Auto that is on or paused, by its Keep. */
  autos: readonly string[];
  /** Today, where the person is. */
  day: string;
}
export interface Land {
  /** The land as it is with these on hand. */
  of(i: LandInput): LandView;
  /** The person put these in a group, or took them out: they walk at once. Any other change of place waits for the morning. */
  put(ids: readonly string[]): void;
  /** The person has the page in front of them: the first time in a day it is tidied, at the next drawing. */
  opened(): void;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const only = <T>(v: unknown, is: (x: unknown) => x is T): Record<string, T> => (isRecord(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, T] => is(e[1]))) : {});
const isText = (x: unknown): x is string => typeof x === "string";
const isPlace = (x: unknown): x is ThingPlace => isRecord(x) && isText(x.kind) && isText(x.id) && isText(x.name);

/** A project goes by its own key: moving the home renames the folder in it (home-moves.ts). */
const placeId = (p: ThingPlace | undefined): string => (!p ? NOPLACE : p.kind === "project" ? p.id : `${p.kind}:${p.id}`);

export function createLand(o: { dataDir: string }): Land {
  const file = join(o.dataDir, LAND_FILE);
  let s: Saved | undefined;
  let rule: LandRule;
  /** Pictures and grounds outlive a table that can't be used. */
  const afresh = (day: string, was?: Partial<Saved>) => {
    rule = new LandRule();
    s = { version: 1, rule: RULE, table: rule.t, looks: only(was?.looks, isText), grounds: {}, marks: {}, signs: {}, day, moved: [], planted: [] };
  };
  const load = (day: string): boolean => {
    let j: Partial<Saved> | undefined;
    try {
      j = JSON.parse(readFileSync(file, "utf8")) as Partial<Saved>;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") console.warn(`[land] ${file} can't be read; laid out afresh:`, (err as Error).message);
    }
    if (!isRecord(j) || j.rule !== RULE || !isLandTable(j.table)) return afresh(day, isRecord(j) ? j : undefined), true;
    rule = new LandRule(j.table);
    s = {
      version: 1, rule: RULE, table: rule.t, looks: only(j.looks, isText), grounds: only(j.grounds, isText), marks: only(j.marks, isText), signs: only(j.signs, isPlace), day: isText(j.day) ? j.day : day,
      moved: Array.isArray(j.moved) ? j.moved.filter((m) => isRecord(m) && isText(m.why) && isText(m.p)) : [], planted: Array.isArray(j.planted) ? j.planted.filter(isText) : [],
    };
    return false;
  };
  let written = "";
  const save = () => {
    const text = JSON.stringify(s);
    if (text === written) return;
    // Nothing stands anywhere and nothing ever did: no file.
    if (!written && !existsSync(file) && !Object.keys(s!.table.seat).length && !Object.keys(s!.table.place).length && !s!.table.garden.some(Boolean)) return;
    written = text; // one that can't be written is said once, not at every drawing
    try {
      mkdirSync(o.dataDir, { recursive: true });
      writeFileSync(`${file}.tmp`, text + "\n", { mode: 0o600 });
      renameSync(`${file}.tmp`, file);
    } catch (err) {
      console.warn(`[land] ${file} can't be written:`, (err as Error).message);
    }
  };

  let open = false;
  const walks = new Set<string>();
  /** What of it is on hand: the rest keeps its seat, undrawn, until the morning. */
  const update = ({ things, autos, day }: LandInput, first: boolean): void => {
    const land = s!, { t } = rule;
    const mine = things.filter((x) => !x.auto).sort((a, b) => a.askedAt.localeCompare(b.askedAt) || (a.id < b.id ? -1 : 1));
    const keeps = new Set([...autos, ...things.flatMap((x) => x.auto ?? [])]);
    const seated = new Map(Object.values(t.seat).map((x) => [x.id, x.p]));
    const plant = (x: ThingView) => {
      rule.finish(x.id, placeId(x.place));
      if (!land.planted.includes(x.id)) land.planted.push(x.id);
    };
    if (first) {
      const open = mine.filter((x) => x.state !== "done").map((x) => ({ id: x.id, p: placeId(x.place) }));
      rule.fill(open);
      for (const x of open) seated.set(x.id, x.p);
    }
    for (const x of mine) {
      const p = placeId(x.place), at = seated.get(x.id);
      if (x.state === "done") {
        if (at !== undefined || (x.doneToday && !land.planted.includes(x.id))) plant(x);
      } else if (at === undefined) {
        rule.gone(x.id); // out of the garden: it goes on
        land.planted = land.planted.filter((id) => id !== x.id);
        rule.arrive(x.id, p);
      } else if (at === p) continue;
      // Known only now, or put there by the person: at once. Else what stands stays where it is until the morning.
      else if (at === NOPLACE || walks.has(x.id)) rule.learn(x.id, p);
      else rule.turn(x.id, p);
    }
    walks.clear();
    for (const x of mine) if (x.place) land.signs[placeId(x.place)] = { kind: x.place.kind, id: x.place.id, name: x.place.name };
    for (const k of [...keeps].sort()) {
      const id = `auto:${k}`;
      if (t.place[id] && rule.of(id).length) rule.gone(id);
      else if (rule.where(id) === undefined) rule.arrive(id, SLOPE);
    }
    // The kept day never goes back: a clock behind (another computer, a time zone) is no new morning, neither then nor when it
    // catches up. One kept from a clock that was wrong by days would hold every morning back: today's is taken, and nothing moves.
    if (Date.parse(land.day) - Date.parse(day) > 2 * 86_400_000) land.day = day;
    const tidied = open && day > land.day;
    if (tidied) {
      const here = new Set([...mine.map((x) => x.id), ...[...keeps].map((k) => `auto:${k}`)]);
      for (const x of Object.values(t.seat)) if (!here.has(x.id)) rule.gone(x.id);
      land.moved = rule.morning();
      land.day = day;
      land.planted = [];
      for (const x of mine) if (x.state === "done" && x.doneToday) plant(x);
    }
    open = false;

    const names = new Map(mine.map((x) => [x.id, x.name]));
    const standing = [...Object.values(t.seat).filter((x) => x.p !== SLOPE), ...t.garden.flatMap((g) => g ?? [])].map((x) => x.id);
    const looksOf = (ids: string[]) => ids.flatMap((id) => (land.looks[id] && isPicture(land.looks[id]!) ? [land.looks[id]!] : []));
    const inPlace = new Map(Object.values(t.seat).map((x) => [x.id, x.p]));
    for (const id of standing) {
      if (land.looks[id] && isPicture(land.looks[id]!)) continue;
      const p = inPlace.get(id);
      land.looks[id] = pictureFor(names.get(id) ?? "", looksOf(standing), looksOf(standing.filter((o) => inPlace.get(o) === p)));
    }
    const all = Object.keys(land.looks);
    if (all.length > LOOKS_MAX) {
      const stay = new Set(standing);
      for (const id of all.filter((id) => !stay.has(id)).slice(0, all.length - LOOKS_MAX)) delete land.looks[id];
    }
    land.grounds = rule.grounds(NAMES.grounds, land.grounds, (p) => (p.startsWith("auto:") ? "straw" : undefined), first || tidied);
    for (const p in land.signs) if (!t.place[p] && !t.left[p]) delete land.signs[p];
    for (const p in land.marks) if (!t.place[p] && !t.left[p]) delete land.marks[p];
    for (const p in t.place) {
      if (land.marks[p] || p.startsWith("auto:")) continue; // an Auto's is its mill
      const there = Object.values(land.marks);
      land.marks[p] = NAMES.marks.find((m) => !there.includes(m)) ?? NAMES.marks[there.length % NAMES.marks.length]!;
    }
  };

  const view = ({ things, autos }: LandInput): LandView => {
    const { t } = rule, { looks, grounds, marks, signs, day, moved } = s!;
    const here = new Map(things.filter((x) => !x.auto).map((x) => [x.id, x])), on = new Set([...autos, ...things.flatMap((x) => x.auto ?? [])]);
    const seats = Object.entries(t.seat).flatMap(([k, x]) => {
      if (x.p === SLOPE || !here.has(x.id)) return [];
      const [c, r, i] = k.split(",").map(Number) as [number, number, number];
      return [{ id: x.id, at: [c, r] as [number, number], i, look: looks[x.id]! }];
    });
    const places: LandPlace[] = [];
    for (const [p, P] of Object.entries(t.place).sort(([, a], [, b]) => a.n - b.n)) {
      const on = rule.on(p).filter((k) => here.has(t.seat[k]!.id));
      const place = on.length ? signs[p] : undefined;
      if (place) places.push({ ...place, at: [P.c, P.r], rows: Math.max(...on.map((k) => +k.split(",")[1]!)) - P.r + 1, ground: grounds[p]!, ...(marks[p] ? { mark: marks[p] } : {}) });
    }
    return {
      places,
      seats,
      // One that was stopped keeps its spot until the morning, undrawn, as a thing does.
      slope: Object.entries(t.seat).flatMap(([k, x]) => (x.p === SLOPE && on.has(x.id.slice(5)) ? [{ keep: x.id.slice(5), i: +k.split(",")[2]! }] : [])),
      garden: t.garden.flatMap((g, i) => (g && here.get(g.id)?.state === "done" ? [{ id: g.id, i, look: looks[g.id]! }] : [])),
      ...(moved.length ? { tidied: { day, moved: moved.map(({ why, p, id }) => ({ why, ...(p !== NOPLACE ? { place: p.replace(/^(group|auto|work):/, "") } : {}), ...(id ? { id } : {}) })) } } : {}),
    };
  };

  return {
    put: (ids) => ids.forEach((id) => walks.add(id)),
    opened: () => void (open = true),
    of(i) {
      let first = s ? false : load(i.day);
      const was = open;
      try {
        update(i, first);
      } catch (err) {
        // A table that reads well and still means nothing to the rule.
        console.warn("[land] this table can't go on; laid out afresh:", (err as Error).message);
        afresh(i.day, s);
        first = true;
        open = was;
        update(i, first);
      }
      save();
      return view(i);
    },
  };
}
