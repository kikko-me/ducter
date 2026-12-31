// D1288: the land, the same things as `OnHand.things` standing each in a spot of its own. The home keeps who stands where, one
// land for all of a person's devices; a client scales and draws it. Never a size or a pixel here: how many columns fit,
// and that a phone reads it as one, is the client's. What a thing is called, how it stands and what it asks is in
// `things`, by the same id; what an Auto is called is in `keeps`.
import type { ThingId } from "./things.ts";

/** A row of the land: its column (0 to 2) and how far down. */
export type LandRow = [c: number, r: number];

/** A piece of ground with a landmark: a group, a repository, or an Auto that holds something. */
export interface LandPlace {
  /** What its things' `place` says: `kind` and `id`. */
  kind: "group" | "work" | "project" | "auto";
  id: string;
  name: string;
  /** Where its landmark stands: the first row. */
  at: LandRow;
  /** How many rows of ground, from there down. */
  rows: number;
  /** What its ground is made of, by name ("sand"): the same all day, never its neighbour's. One the client doesn't have: any. */
  ground: string;
  /** Its landmark, by name ("acorn"), given once. An Auto has none: it is a mill. */
  mark?: string;
}

export interface LandSeat {
  id: ThingId;
  at: LandRow;
  /** Which seat of the row. In a place's first row 0 is the landmark's; an Auto's rows have eight, any other three or four. */
  i: number;
  /** The picture it wears, given once: "search-blue-0". One the client doesn't have: a plain house. */
  look: string;
}

export interface LandView {
  /** In the order a phone reads them, one under the other; then the seats on no place's ground, row by row. */
  places: LandPlace[];
  /** Everything not done, on its place's ground or (no place, or no room there today) on the open meadow. */
  seats: LandSeat[];
  /** Autos that hold nothing now, by their Keep: small, on the slope. */
  slope: { keep: string; i: number }[];
  /** Done today: which of the nine spots. */
  garden: { id: ThingId; i: number; look: string }[];
  /**
   * What moved when it was last tidied, at the first opening of a day. Nothing that stands moves in between.
   * found: a place got its ground. home: a thing walked to its place. move: a place moved. aside: a thing made way. closer: it closed a gap.
   * `place`: that place's `id`.
   */
  tidied?: { day: string; moved: { why: "found" | "home" | "move" | "aside" | "closer"; place?: string; id?: ThingId }[] };
}
