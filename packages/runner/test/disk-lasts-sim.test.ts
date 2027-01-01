// D1303: does it last? Half a year of tasks on a fake clock, on two disks with the numbers of two real computers. The deciding code
// is the real one (when a clear-out starts and for how much, how long each kind of copy waits, when a task is long over, which saves
// go); the clock, the tasks and what git would answer are made up. It says no for both as the rules are, and what would change that.
// The rules before, written out below, must fail it: a simulation nothing can fail proves nothing. (A made-up disk can go below
// nothing, which is how far too much was written. About 5 s: 180 days in five-minute steps, which is what shows a slow leak.)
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
const STEP = 5 * MIN;
/** A day Ducter exists on: a save from before it counts as one from a wrong clock and never goes, which made a first run fill up. */
const T0 = Date.UTC(2027, 0, 1);

type Kind = "build" | "clean" | "work" | "whole" | "big" | "loose" | "named" | "box" | "stays";
type Mix = Partial<Record<Kind, number>>;
interface Disk {
  gb: number;
  /** What isn't a task's: the person's own, the system, Ducter's Log and worktrees; for the big one Bazel's output too. A share of the disk. */
  theirs: number;
  /** What nothing ends and is there already, in GB. */
  there: number;
  /** GB a day by kind. build: made again. clean, work: copies the usual save carries, a clean one with its history too, since a remote may lose it. whole: saved as the folder they are. big: over 200 MB in
   *  files no build is known to make. named: big loose files something names; stays: small loose files. Nothing ends these two. */
  day: Partial<Record<Kind, number>>;
  /** Once a day, in a quarter of an hour. */
  burst: number;
  /** What a save keeps of a copy. whole, big: packed, guessed (one app's output: 0.67). */
  keep: Mix;
}
/**
 * Two real computers, read on 2027-01-01 (tidy.md §12 says how): what was cleared on six days by the home's log, and what stood in
 * tasks' scratches by its age. The home, 150 GB; a worker, 937 GB (142 of its 296 tasks, scaled up). Every big loose file there was named
 * somewhere. Not measured: what containers hold, and what a folder save packs to.
 */
const HOME: Disk = { gb: 150, theirs: 0.45, there: 48, day: { build: 0.9, clean: 1.5, work: 1.5, whole: 0.4, big: 0.1, named: 1.8, stays: 1.5 }, burst: 1, keep: { clean: 0.03, work: 0.03, whole: 0.8, big: 0.67 } };
const WORKER: Disk = { gb: 937, theirs: 0.68, there: 71, day: { build: 73, clean: 16.5, work: 30.5, whole: 1.6, named: 3.3, stays: 3.8 }, burst: 8, keep: { clean: 0.18, work: 0.18, whole: 0.8, big: 0.67 } };
const FOREVER: Kind[] = ["named", "stays"];
/** The histories saves share: an earlier Ducter's repository and the one that took over (D1304), as they are there. */
const histories = (gb: number) => (gb < 500 ? 2 * 2 : 2 * 4.5) * GB;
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
async function run(disk: Disk, rules: "new" | "old", days = 90): Promise<Out> {
  const total = disk.gb * GB;
  const theirs = total * disk.theirs + disk.there * GB;
  const perDay = Object.values(disk.day).reduce((a, b) => a + b, 0);
  let items: Item[] = [];
  let used = rules === "new" ? histories(disk.gb) : histories(disk.gb) / 2;
  let saved: { bytes: number; at: number }[] = [];
  let now = T0;
  const out: Out = { low: 0, under: 0, least: total, held: [], waited: 0, stays: 0, saved: 0, early: 0, youngest: 90 };
  const free = () => total - theirs - used;
  const drop = (i: Item) => {
    used -= i.bytes;
    const keeps = disk.keep[i.kind];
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
  const kinds = Object.entries(disk.day).map(([k, n]) => [k, n / perDay]) as [Kind, number][];
  const chunk = (perDay * GB) / 100;
  for (now = T0; now < T0 + days * DAY; now += STEP) {
    // Work by day, twice as much at its height; once a day a build that writes a `burst` within a quarter of an hour.
    const h = (now % DAY) / HOUR;
    owed += perDay * GB * (STEP / DAY) * (h > 9 && h < 21 ? 1.7 : 0.3) + (h >= 15 && h < 15.25 ? (disk.burst * GB * STEP) / (15 * MIN) : 0);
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

// What must hold on any disk. Staying over its line isn't among it: neither does (tidy.md §12).
for (const [name, d] of Object.entries({ "the home, 150 GB": HOME, "the worker, 937 GB": WORKER }))
  test(`${name}: never full, no saved work under 30 days goes, and what may go levels off`, async () => {
    const r = await run(d, "new", 180);
    const was = await run(d, "old");
    console.log(`${name}, 90 days: ${say(r.at90!)}\n  180 days: ${say(r)}\n  before, 90 days: ${say(was)}`);
    expect(r.least).toBeGreaterThan(0);
    expect(r.youngest).toBeGreaterThanOrEqual(30);
    expect(mean(r.held.slice(-7))).toBeLessThan(mean(r.held.slice(100, 107)) * 1.1);
    expect(was.least).toBeLessThan(0);
  }, 120_000);

/** No rule of Ducter's: what the disks would need. All loose files of a task long over go, the ones there now too; `keep`: what a save takes. */
const ifEnded = (d: Disk, keep: Mix = {}): Disk => ({ ...d, there: 0, day: { ...d.day, named: 0, stays: 0, loose: d.day.named! + d.day.stays! }, keep: { ...d.keep, ...keep } });
test("what it would take: an end for every loose file of a task long over, and on the worker shallow saves without a history each", async () => {
  const home = await run(ifEnded(HOME), "new", 180);
  const half = await run(ifEnded(WORKER), "new", 180);
  const both = await run(ifEnded(WORKER, { clean: 0.02, work: 0.02 }), "new", 180);
  console.log(`the home: ${say(home)}\nthe worker, the first alone: ${say(half)}\nthe worker, both: ${say(both)}`);
  expect([home.waited, both.waited, half.waited > 0]).toEqual([0, 0, true]);
}, 120_000);
