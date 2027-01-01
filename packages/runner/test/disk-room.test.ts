// D1174: every computer keeps a tenth of its disk free, and the person hears of it once, only when nothing is left to clear.
import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, truncateSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { diskKeep, diskLow, diskShort } from "@ducter/protocol/src/room.ts";
import { createDiskRoom, DiskPace, roomNeeded, diskShortWords, type DiskSeen } from "../src/disk-room.ts";
import { scratchNote, scratchSizes } from "../src/scratch-size.ts";

const GB = 1024 ** 3;
const MIN = 60_000;
let dirs: string[] = [];
const temp = () => {
  const d = mkdtempSync(join(tmpdir(), "diskroom-"));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});

test("the room a disk keeps: a tenth, 10 GB at least, 100 GB at most; unknown is no opinion", () => {
  expect([80, 500, 4000, 16, 8, 5].map((n) => diskKeep(n * GB) / GB)).toEqual([10, 50, 100, 4, 2, 1.25]);
  expect(diskKeep(0) / GB).toBe(10); // its size isn't known
  // D1303: a small volume takes work: a container's 16 GB, a tmpfs of 8, one of 5.
  for (const [free, total] of [[9, 16], [7.9, 8], [4.9, 5]] as const) expect([diskLow({ diskFree: free * GB, diskTotal: total * GB }), diskShort({ diskFree: free * GB, diskTotal: total * GB })]).toEqual([false, false]);
  expect([diskLow(undefined), diskLow({}), diskShort({})]).toEqual([false, false, false]);
  expect(diskLow({ diskFree: 40 * GB, diskTotal: 500 * GB })).toBe(true);
  expect(diskShort({ diskFree: 40 * GB, diskTotal: 500 * GB })).toBe(false);
  expect(diskShort({ diskFree: 9 * GB, diskTotal: 500 * GB })).toBe(true);
  expect(diskShort({ diskFree: 6 * GB, diskTotal: 80 * GB })).toBe(false); // small disk: half its room
});

test("D1303: it starts ahead of the line, at the pace it fills; again within the half hour while it goes on filling; one slow computer holds up no other", async () => {
  let at = 0;
  const seen: DiskSeen = { id: "a", name: "a", free: 140 * GB, total: 937 * GB };
  const other: DiskSeen = { id: "b", name: "b", free: 5 * GB, total: 150 * GB };
  const cleared: [string, number, number][] = [];
  const r = createDiskRoom({ seen: () => [other, seen], clear: (id, need) => (id === "b" ? new Promise(() => {}) : Promise.resolve(void cleared.push([id, at / MIN, Math.round(need / GB)]))), ours: async () => 0, say: () => {}, now: () => at });
  const step = async (gb: number) => ((seen.free! -= gb * GB), (at += MIN), void r.tick(), await Bun.sleep(0));
  void r.tick();
  for (let i = 0; i < 20; i++) await step(0);
  expect(cleared).toEqual([]); // nothing goes: 140 GB is room enough
  for (let i = 0; i < 30 && !cleared.length; i++) await step(8 / 15); // 8 GB in a quarter of an hour
  expect(seen.free! / GB).toBeGreaterThan(93.7 * 1.2);
  expect(cleared[0]![2]).toBeGreaterThan(40); // what it takes to be clear of the line an hour on
  for (let i = 0; i < 29; i++) await step(8 / 15);
  expect(cleared.length).toBe(2); // again once 9.4 GB more had gone, a tenth of its room
  expect(cleared[1]![1] - cleared[0]![1]).toBeGreaterThan(15);
  for (let i = 0; i < 31; i++) await step(1.5);
  expect(cleared.length).toBeGreaterThan(2);
  const gaps = cleared.slice(1).map((c, i) => c[1] - cleared[i]![1]);
  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(5);
});

test("one 20 GB download on a healthy disk is no pace, and far from its line nothing is cleared ahead", () => {
  const p = new DiskPace();
  const needs: number[] = [];
  for (let m = 0; m <= 40; m++) {
    const free = 200 * GB - 20 * GB * Math.min(1, m / 8);
    needs.push(roomNeeded(free, 500 * GB, p.read(m * 60_000, free)));
  }
  expect(needs.filter(Boolean)).toEqual([]);
});

test("low: cleared at once, again after half an hour; short even then: said once, across a restart, until there is room again", async () => {
  let at = 0;
  const seen: DiskSeen = { id: "local", name: "box", free: 200 * GB, total: 1000 * GB };
  const cleared: number[] = [];
  const said: object[] = [];
  const path = join(temp(), "told.json");
  const make = () => createDiskRoom({ seen: () => [seen], clear: async () => void cleared.push(at), ours: async () => 50 * GB, say: (d) => void said.push(d), now: () => at, path });
  let r = make();
  await r.tick();
  expect(cleared).toEqual([]);
  seen.free = 60 * GB;
  await r.tick();
  at = 5 * MIN;
  await r.tick();
  expect([cleared, said]).toEqual([[0], []]); // low, not short: nothing to say
  at = 31 * MIN;
  seen.free = 4 * GB;
  await r.tick();
  expect([cleared, said]).toEqual([[0, 31 * MIN], []]); // the reading after the clear-out decides
  at = 33 * MIN;
  await r.tick();
  await r.tick();
  expect(said).toEqual([{ name: "box", free: 4 * GB, ours: 50 * GB }]);
  r = make();
  await r.tick();
  at = 40 * MIN;
  await r.tick();
  expect(said.length).toBe(1);
  seen.free = 105 * GB; // just over the line: still the same story
  await r.tick();
  seen.free = 4 * GB;
  at = 80 * MIN;
  await r.tick();
  at = 82 * MIN;
  await r.tick();
  expect(said.length).toBe(1);
  seen.free = 300 * GB;
  await r.tick();
  seen.free = 4 * GB;
  at = 120 * MIN;
  await r.tick();
  at = 122 * MIN;
  await r.tick();
  expect(said.length).toBe(2);
});

test("the person's line names the computer, what is left, and whose files they are", () => {
  expect(diskShortWords("zh-CN", { name: "haswell", free: 4 * GB, ours: 52 * GB })).toContain("haswell 的硬盘只剩 4.0 GB");
  expect(diskShortWords("en", { name: "haswell", free: 4 * GB })).not.toContain("Files from tasks");
});

test("a task's big files: outside its copies and build folders, biggest first; the note names them", async () => {
  if (process.platform === "win32") return;
  const data = temp();
  const put = (at: string, mb: number, hours: number) => {
    const p = join(data, "scratch/t1", at);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, Buffer.alloc(mb * 1024 * 1024, 1));
    const when = new Date(Date.now() - hours * 3600_000);
    utimesSync(p, when, when);
  };
  put("vm/old.img", 60, 9);
  put("vm/new.img", 70, 1);
  put("small.bin", 1, 1);
  put("repo/.git/x", 1, 1);
  put("repo/big.bin", 60, 1); // a copy's own: the copies' rule
  put("target/debug/app", 60, 1); // a build's
  mkdirSync(join(data, "scratch/t1/vm"), { recursive: true });
  writeFileSync(join(data, "scratch/t1/vm/hole.img"), "");
  truncateSync(join(data, "scratch/t1/vm/hole.img"), GB); // sparse: takes no room
  mkdirSync(join(data, "scratch/t2"), { recursive: true });
  const all = await scratchSizes(data, 1024 ** 2);
  expect(all.map((s) => s.task)).toEqual(["t1"]);
  expect(all[0]!.big.map((f) => f.path)).toEqual(["vm/new.img", "vm/old.img"]);
  expect(all[0]!.bytes).toBeGreaterThan(250 * 1024 ** 2);
  const note = scratchNote(all[0]!, "haswell", 91 * GB);
  expect(note).toContain("vm/new.img");
  expect(note).toContain("91 GB left");
  expect(await scratchSizes(join(data, "none"), 0)).toEqual([]);
});
