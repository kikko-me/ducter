// D1261: on a disk where every small read is a seek, the Log is read once in order before it is opened.
import { expect, test } from "bun:test";
import { memoryLimit } from "../../protocol/src/resources.ts";
import { logCacheKb } from "../src/log.ts";
import { AHEAD_MAX, readAhead } from "../src/read-ahead.ts";

const MB = 1024 * 1024;
/** A disk: `seek` ms for a read that doesn't go on from the last one, 150 MB/s after that. */
function disk(size: number, seek: number, free = 8_000 * MB) {
  let t = 0;
  let next = -1;
  const reads: [number, number][] = [];
  return { reads, size, free: () => free, now: () => t, read(at: number, n: number) { t += (at === next ? 0 : seek) + n / (150 * 1000); next = at + n; reads.push([at, n]); } };
}

test("a hard disk: the whole file in order, in seconds", () => {
  const d = disk(258 * MB, 12);
  const r = readAhead(d);
  expect(r.bytes).toBe(258 * MB);
  expect(r.ms).toBeLessThan(2_500);
  expect(d.reads.filter(([, n]) => n > 4096).reduce((n, [at, len]) => (expect(at).toBe(n), at + len), 0)).toBe(258 * MB);
});

test("an SSD, or a file that is in memory, is left alone after a dozen looks", () => {
  const d = disk(258 * MB, 0.1);
  expect(readAhead(d).bytes).toBe(0);
  expect(d.reads).toHaveLength(12);
  expect(disk(10, 12).reads).toEqual([]);
});

test("never more than half of what is free, nor 1 GB: the newest part of a larger file", () => {
  const small = disk(900 * MB, 12, 400 * MB);
  expect(readAhead(small).bytes).toBe(200 * MB);
  expect(small.reads.find(([, n]) => n > 4096)![0]).toBe(700 * MB);
  expect(readAhead(disk(4_400 * MB, 12)).bytes).toBe(AHEAD_MAX);
});

test("what the Log keeps in memory follows the memory there is, a container's own limit counted", () => {
  const files = (max: string) => (p: string) => (p === "/proc/self/cgroup" ? "0::/\n" : p === "/sys/fs/cgroup/memory.max" ? max : undefined);
  const GB = 1024 * MB;
  expect(memoryLimit(files("1073741824\n"), 8 * GB)).toBe(GB);
  expect(memoryLimit(files("max\n"), 8 * GB)).toBe(8 * GB);
  expect(memoryLimit(() => undefined, 2 * GB)).toBe(2 * GB);
  expect([GB / 8, GB, 2 * GB, 8 * GB, 64 * GB].map((m) => logCacheKb(m) / 1024)).toEqual([4, 16, 32, 64, 64]);
});
