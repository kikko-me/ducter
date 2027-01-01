// D1303: does it last? Half a year of tasks on a fake clock, on three sizes of disk. The deciding code is the real one (when a
// clear-out starts and for how much, how long each kind of copy waits, when a task is long over, which saves go); the disk, the
// tasks and what git would answer are made up here, and so is the mix of what is written: only the pace was measured. So it
// shows whether the rules can hold a disk and what decides it, never that a given disk lasts, and it runs more than one mix.
// Yesterday's rules, written out below, must fail it: a simulation nothing can fail proves nothing. (A made-up disk can go below
// nothing, which is how far too much was written. About 25 s: 180 days in three-minute steps, which is what shows a slow leak.)
import { expect, test } from "bun:test";
import { diskKeep, diskShort } from "@ducter/protocol/src/room.ts";
import { waitsFor } from "../src/copy-tidy.ts";
import { createDiskRoom } from "../src/disk-room.ts";
import { longOver } from "../src/left-over.ts";
import { savedOrder } from "../src/saved-tidy.ts";
import { PLAN_MS } from "../src/tidy-book.ts";

const GB = 1024 ** 3;
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const STEP = 3 * MIN;
/** A day Ducter exists on: a save from before it counts as one from a wrong clock and never goes, which made a first run fill up. */
const T0 = Date.UTC(2027, 0, 1);

type Kind = "build" | "clean" | "work" | "whole" | "big" | "loose" | "named" | "box" | "stays";
type Mix = Partial<Record<Kind, number>>;
/**
 * What a day's writes are made of; each share is a guess. build: made again, most of it. work: copies the usual save carries. whole:
 * saved as the folder they are. big: over 200 MB in files no build is known to make. box: what containers of tasks long over hold.
 * Nothing ends the last two: `named`: big loose files that something names (half of a day's 3%, since any word of a folder on the
 * way counts), and `stays`: small files nobody agreed to delete. So how many of those there are decides how long any disk lasts.
 */
const MIX: Record<Kind, number> = { build: 0.733, clean: 0.1, work: 0.1, whole: 0.02, big: 0.01, loose: 0.015, named: 0.015, box: 0.003, stays: 0.004 };
/**
 * What a save keeps of a copy. work: next to nothing of a full clone once its project is there, a third of a shallow one (122 of 375 MB,
 * measured on one project), so a tenth is a guess between them; whole: a guess, git's history is packed already; big: one app's build output, packed (133 of 200 MB).
 */
const KEEPS: Mix = { work: 0.1, whole: 0.8, big: 0.67 };
const FOREVER: Kind[] = ["named", "stays"];
/** The histories saves share, by the size of the disk: an earlier Ducter's repository and the one that took over (D1304), 2 to 10 GB each on real homes. */
const histories = (gb: number) => (gb < 500 ? 2 * 2 : 2 * 10) * GB;
interface Item {
  kind: Kind;
  bytes: number;
  born: number;
  ends: number;
  planned?: number;
}
const facts = (k: Kind) => ({ commits: k === "work" ? 1 : 0, files: 0, folder: k === "whole" || k === "big" });

interface Out {
  low: number;
  /** The longest time under the line in one go, in hours. */
  under: number;
  least: number;
  held: number[];
  waited: number;
  stays: number;
  saved: number;
  /** The same as they stood on day 90. */
  at90?: Out;
  /** Saved work that went before its 90 days, because room was short, and the youngest of it in days. */
  early: number;
  youngest: number;
}
async function run(totalGb: number, perDay: number, burst: number, rules: "new" | "old", { mix = {}, keep = KEEPS }: { mix?: Mix; keep?: Mix } = {}, days = 90): Promise<Out> {
  const total = totalGb * GB;
  // Somebody's own files: what leaves a fifth of the disk free at the start.
  const theirs = total * (totalGb > 2000 ? 0.7 : 0.78);
  let items: Item[] = [];
  let used = rules === "new" ? histories(totalGb) : histories(totalGb) / 2;
  let saved: { bytes: number; at: number }[] = [];
  let now = T0;
  const out: Out = { low: 0, under: 0, least: total, held: [], waited: 0, stays: 0, saved: 0, early: 0, youngest: 90 };
  const free = () => total - theirs - used;
  const drop = (i: Item) => {
    used -= i.bytes;
    const keeps = keep[i.kind];
    if (keeps) saved.push({ bytes: i.bytes * keeps, at: now }), (used += i.bytes * keeps), (out.saved += i.bytes * keeps);
  };
  const over = (i: Item) => longOver({ attention: now >= i.ends ? "done" : "working", updatedAt: new Date(i.ends).toISOString() }, { busy: false }, now);
  /** One sweep; `need`: what a clear-out is for. */
  const sweep = (need: number) => {
    let won = 0;
    const low = need > 0;
    const goes = (i: Item): boolean => {
      const idle = now - i.ends;
      if (idle < 0) return i.kind === "build" && now - i.born > (low ? 12 * HOUR : 24 * HOUR);
      if (i.kind === "build") return idle >= (low ? HOUR : 6 * HOUR);
      if (i.kind === "box") return rules === "new" && over(i);
      const first = i.kind === "whole" || i.kind === "big" || i.kind === "loose";
      if (rules === "old" && first) return false; // stayed, hour after hour
      if (i.kind === "loose" ? !over(i) : idle < waitsFor(facts(i.kind), false) && !(won < need && idle >= waitsFor(facts(i.kind), true))) return false;
      if (!first) return true;
      i.planned ??= now;
      return now - i.planned >= PLAN_MS;
    };
    const rest: Item[] = [];
    for (const i of items) goes(i) ? ((won += i.bytes), drop(i)) : rest.push(i);
    items = rest;
    // Saved work last, as the real pass does. Before: 30 days for all of it.
    const { due, spare } = savedOrder(saved, now);
    const went = new Set(rules === "old" ? [...due, ...spare] : due);
    for (const s of went) used -= s.bytes;
    if (rules === "new")
      for (const s of spare) {
        if (free() >= diskKeep(total)) break;
        went.add(s), (used -= s.bytes), (out.early += s.bytes), (out.youngest = Math.min(out.youngest, (now - s.at) / DAY));
      }
    saved = saved.filter((s) => !went.has(s));
  };
  const room = createDiskRoom({ seen: () => [{ id: "a", name: "a", free: free(), total }], clear: async (_id, need) => sweep(need), ours: async () => 0, say: () => {}, now: () => now });
  let cleared = Number.NEGATIVE_INFINITY;
  let under = 0;
  let owed = 0;
  const made: Partial<Record<Kind, number>> = {};
  const kinds = Object.entries({ ...MIX, ...mix }) as [Kind, number][];
  const chunk = (perDay * GB) / 100;
  for (now = T0; now < T0 + days * DAY; now += STEP) {
    // Work by day, twice as much at its height; once a day a build that writes a `burst` within a quarter of an hour.
    const h = (now % DAY) / HOUR;
    owed += perDay * GB * (STEP / DAY) * (h > 9 && h < 21 ? 1.7 : 0.3) + (h >= 15 && h < 15.25 ? (burst * GB) / 5 : 0);
    if (rules === "new" && diskShort({ diskFree: free(), diskTotal: total })) (out.waited += STEP / HOUR), (owed = Math.min(owed, chunk)); // heavy work waits or goes elsewhere
    else if (owed >= chunk) {
      for (const [kind, part] of kinds) {
        used += owed * part;
        // 1 to 19 hours of work, counted for each kind by itself: one count over all seven kinds gave every build the same single hour.
        const n = made[kind] ?? 0;
        made[kind] = n + 1;
        if (FOREVER.includes(kind)) out.stays += owed * part;
        else items.push({ kind, bytes: owed * part, born: now, ends: now + (1 + (n % 7) * 3) * HOUR });
      }
      owed = 0;
    }
    if (rules === "new") await room.tick();
    else if (free() < diskKeep(total) && now - cleared >= 30 * MIN) (cleared = now), sweep(diskKeep(total) * 1.5 - free());
    if (now % HOUR === 0) sweep(0);
    under = free() < diskKeep(total) ? under + STEP : 0;
    if (under) out.low += STEP / HOUR;
    out.under = Math.max(out.under, under / HOUR);
    out.least = Math.min(out.least, free());
    if (now === T0 + 90 * DAY) out.at90 = { ...out, held: [...out.held] };
    if (now % DAY === 0) out.held.push(items.reduce((s, i) => s + i.bytes, 0) + saved.reduce((s, x) => s + x.bytes, 0));
  }
  return out;
}
const say = (o: Out) => `least free ${(o.least / GB).toFixed(0)} GB, under the line ${o.low.toFixed(0)} h in all and ${o.under.toFixed(1)} h at once, holds ${(mean(o.held.slice(23, 30)) / GB).toFixed(0)} → ${(mean(o.held.slice(-7)) / GB).toFixed(0)} GB and ${(o.stays / GB).toFixed(0)} GB that stays, ${(o.early / GB).toFixed(1)} GB of saves went early (the youngest ${o.youngest.toFixed(0)} days), new work waited ${o.waited.toFixed(1)} h`;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

// 937 GB: the worker as measured (34 GB in seven hours of a day, at times 8 GB in a quarter of an hour). The others by their size.
const DISKS = [[150, 12, 2], [937, 75, 8], [7000, 400, 30]] as const;
const MIXES: Record<string, { mix?: Mix; keep?: Mix }> = {
  "as guessed": {},
  "nothing that stays for ever": { mix: { named: 0, stays: 0, build: 0.752 } },
  "three times as much saved as folders": { mix: { whole: 0.06, big: 0.03, build: 0.673 } },
  "the kinder guesses this began with": { mix: { named: 0, stays: 0.001, build: 0.751 }, keep: { work: 0.02, whole: 0.5, big: 0.4 } },
};
// What must hold whatever the mix is. Whether a disk stays over its line is not among it: that depends on the guesses, and on most
// of these runs the two smaller ones don't (tidy.md §12 has the table, all four mixes on all three disks).
for (const [name, mix] of Object.entries(MIXES))
  for (const [gb, perDay, burst] of name === "as guessed" ? DISKS : [DISKS[1]])
    test(`${name}, ${gb} GB at ${perDay} GB a day: never full, no saved work under 30 days goes, and what may go levels off`, async () => {
      const r = await run(gb, perDay, burst, "new", mix, 180);
      console.log(`${name}, ${gb} GB, 90 days: ${say(r.at90!)}\n  180 days: ${say(r)}`);
      expect(r.least).toBeGreaterThan(0);
      expect(r.youngest).toBeGreaterThanOrEqual(30);
      expect(mean(r.held.slice(-7))).toBeLessThan(mean(r.held.slice(100, 107)) * 1.1);
      if (name !== "as guessed") return;
      const was = await run(gb, perDay, burst, "old", mix);
      console.log(`  before, 90 days: ${say(was)}`);
      expect(was.least).toBeLessThan(0);
      expect(mean(was.held.slice(-7))).toBeGreaterThan(mean(was.held.slice(38, 45)) * 1.3);
    }, 60_000);
