// D1303: does it last? Ninety days of tasks on a fake clock, at the pace measured on real computers, on three sizes of disk,
// with every stuck kind mixed in. The deciding code is the real one (when a clear-out starts and for how much, how long each
// kind of copy waits, when a task is long over); the disk, the tasks and what git would answer are made up here. Yesterday's
// rules, written out below, must fail the same test: a simulation nothing can fail proves nothing. (A made-up disk can go
// below nothing, which is how far too much was written. About 7 s: 90 days in three-minute steps, which is what shows a slow leak.)
import { expect, test } from "bun:test";
import { diskKeep, diskShort } from "@ducter/protocol/src/room.ts";
import { waitsFor } from "../src/copy-tidy.ts";
import { createDiskRoom } from "../src/disk-room.ts";
import { STAYS_MS } from "../src/disk-account.ts";
import { longOver } from "../src/left-over.ts";
import { PLAN_MS } from "../src/tidy-book.ts";

const GB = 1024 ** 3;
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const STEP = 3 * MIN;

type Kind = "build" | "clean" | "work" | "inner" | "whole" | "loose" | "stuck" | "stays";
/**
 * What a day's writes are made of. builds: most of it. inner: what git reads once it is asked the right way (repositories inside,
 * a branch that moved on, marked files, locks); whole: what only the folder itself saves (halfway, broken); stuck: what nothing
 * here can save (more than 2 GB of files git doesn't have): it ends with the partner's or its task's look, a week on, and here a
 * week after that. On the worker measured 41 of 81 copies were one of these three.
 * `stays`: results handed over, and small files nobody agreed to delete. Nothing ends these, so how many there are decides how
 * long any disk lasts. Nobody has measured it: a thousandth of the writes is a guess, and the last test takes ten times that.
 */
const MIX: Record<Kind, number> = { build: 0.726, clean: 0.1, work: 0.06, inner: 0.06, whole: 0.02, loose: 0.03, stuck: 0.003, stays: 0.001 };
interface Item {
  kind: Kind;
  bytes: number;
  born: number;
  ends: number;
  planned?: number;
}
const facts = (k: Kind) => ({ commits: k === "work" || k === "inner" ? 1 : 0, files: 0, inner: [], ...(k === "whole" ? { whole: {} as never } : {}) });

interface Out {
  low: number;
  /** The longest time under the line in one go, in hours. */
  under: number;
  least: number;
  held: number[];
  waited: number;
  stays: number;
  lost: number;
  saved: number;
}
async function run(totalGb: number, perDay: number, burst: number, rules: "new" | "old", stays = MIX.stays): Promise<Out> {
  const total = totalGb * GB;
  // Somebody's own files: what leaves a fifth of the disk free at the start.
  const theirs = total * (totalGb > 2000 ? 0.7 : 0.78);
  let items: Item[] = [];
  let used = 0;
  let saved: { bytes: number; at: number }[] = [];
  let now = 0;
  const out: Out = { low: 0, under: 0, least: total, held: [], waited: 0, stays: 0, lost: 0, saved: 0 };
  const free = () => total - theirs - used;
  const drop = (i: Item) => {
    used -= i.bytes;
    if (i.kind === "stays") out.lost++;
    // A save keeps the commits and changes alone; a folder kept whole, all but what a build makes, packed.
    const keeps = i.kind === "work" || i.kind === "inner" ? 0.02 : i.kind === "whole" ? 0.5 : 0;
    if (keeps) saved.push({ bytes: i.bytes * keeps, at: now }), (used += i.bytes * keeps), (out.saved += i.bytes * keeps);
  };
  const over = (i: Item) => longOver({ attention: now >= i.ends ? "done" : "working", updatedAt: new Date(i.ends).toISOString() }, { busy: false }, now);
  /** One sweep; `need`: what a clear-out is for. */
  const sweep = (need: number) => {
    let won = 0;
    const low = need > 0;
    for (const s of saved) if (now - s.at > 30 * DAY) used -= s.bytes;
    saved = saved.filter((s) => now - s.at <= 30 * DAY);
    const goes = (i: Item): boolean => {
      const idle = now - i.ends;
      if (idle < 0) return i.kind === "build" && now - i.born > (low ? 12 * HOUR : 24 * HOUR);
      if (i.kind === "build") return idle >= (low ? HOUR : 6 * HOUR);
      if (i.kind === "stuck") return rules === "new" && idle >= STAYS_MS + 7 * DAY;
      if (rules === "old" && (i.kind === "inner" || i.kind === "whole" || i.kind === "loose")) return false; // stayed, hour after hour
      const first = i.kind === "inner" || i.kind === "whole" || i.kind === "loose";
      if (i.kind === "loose" ? !over(i) : idle < waitsFor(facts(i.kind), false) && !(won < need && idle >= waitsFor(facts(i.kind), true))) return false;
      if (!first) return true;
      i.planned ??= now;
      return now - i.planned >= PLAN_MS;
    };
    const rest: Item[] = [];
    for (const i of items) goes(i) ? ((won += i.bytes), drop(i)) : rest.push(i);
    items = rest;
  };
  const room = createDiskRoom({ seen: () => [{ id: "a", name: "a", free: free(), total }], clear: async (_id, need) => sweep(need), ours: async () => 0, say: () => {}, now: () => now });
  let cleared = Number.NEGATIVE_INFINITY;
  let under = 0;
  let owed = 0;
  let n = 0;
  const kinds = Object.entries({ ...MIX, stays, build: MIX.build + MIX.stays - stays }) as [Kind, number][];
  const chunk = (perDay * GB) / 100;
  for (now = 0; now < 90 * DAY; now += STEP) {
    // Work by day, twice as much at its height; once a day a build that writes a `burst` within a quarter of an hour.
    const h = (now % DAY) / HOUR;
    owed += perDay * GB * (STEP / DAY) * (h > 9 && h < 21 ? 1.7 : 0.3) + (h >= 15 && h < 15.25 ? (burst * GB) / 5 : 0);
    if (rules === "new" && diskShort({ diskFree: free(), diskTotal: total })) (out.waited += STEP / HOUR), (owed = Math.min(owed, chunk)); // heavy work waits or goes elsewhere
    else if (owed >= chunk) {
      for (const [kind, part] of kinds) {
        used += owed * part;
        if (kind === "stays") out.stays += owed * part;
        else items.push({ kind, bytes: owed * part, born: now, ends: now + (1 + (n++ % 7) * 3) * HOUR });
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
    if (now % DAY === 0) out.held.push(items.reduce((s, i) => s + i.bytes, 0) + saved.reduce((s, x) => s + x.bytes, 0));
  }
  return out;
}
const say = (o: Out) => `least free ${(o.least / GB).toFixed(0)} GB, under the line ${o.low.toFixed(0)} h in all and ${o.under.toFixed(1)} h at once, holds ${(mean(o.held.slice(23, 30)) / GB).toFixed(0)} → ${(mean(o.held.slice(-7)) / GB).toFixed(0)} GB and ${(o.stays / GB).toFixed(0)} GB that stays, new work waited ${o.waited.toFixed(1)} h`;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

// 937 GB: the worker as measured (34 GB in seven hours of a day, at times 8 GB in a quarter of an hour). The others by their size.
for (const [gb, perDay, burst] of [[150, 12, 2], [937, 75, 8], [7000, 400, 30]] as const)
  test(`90 days on ${gb} GB at ${perDay} GB a day: never long under the line, what Ducter holds levels off, nothing only there goes`, async () => {
    const r = await run(gb, perDay, burst, "new");
    const was = await run(gb, perDay, burst, "old");
    console.log(`${gb} GB before: ${say(was)}\n${gb} GB after:  ${say(r)}`);
    expect(r.lost).toBe(0);
    expect(r.under).toBeLessThan(3);
    // Its month of saved work is full after day 30: from there on it stays where it is.
    expect(mean(r.held.slice(-7))).toBeLessThan(mean(r.held.slice(38, 45)) * 1.1);
    expect(mean(was.held.slice(-7))).toBeGreaterThan(mean(was.held.slice(38, 45)) * 1.3); // yesterday's rules: no end
    if (gb < 2000) expect(was.under).toBeGreaterThan(24);
  }, 60_000);

test("where nothing may go: ten times as much that stays fills the line in the end, and even then the disk isn't filled: new heavy work waits", async () => {
  for (const [gb, perDay, burst] of [[150, 12, 2], [937, 75, 8]] as const) {
    const r = await run(gb, perDay, burst, "new", 0.01);
    console.log(`${gb} GB, a hundredth stays: ${say(r)}`);
    expect(r.least).toBeGreaterThan(2 * GB);
    expect(mean(r.held.slice(-7))).toBeLessThan(mean(r.held.slice(38, 45)) * 1.1);
  }
}, 60_000);
