// D1261: the Log read once in order before a start opens it, on a disk where every small read is a seek.
//
// A start reads the Log all over: 17,000 small reads on a file of 258 MB, 160 MB in all. From memory or an SSD
// that is nothing. On a NAS's hard disk after a restart, or with a backup running, it is minutes with the whole
// home standing still. The same file in one go is seconds, and then everything the start reads is in memory.
import { closeSync, fstatSync, openSync, readFileSync, readSync } from "node:fs";
import { totalmem } from "node:os";
import { meminfo, memoryLimit } from "../../protocol/src/resources.ts";

/** Never more than this, and never more than half of what is free: the newest part of a larger file, which starts read most. */
export const AHEAD_MAX = 1024 * 1024 * 1024;
/** A small read slower than this, on average, is a seek: an SSD answers in a tenth of it, memory in a thousandth. */
export const SEEK_MS = 2;
const PROBES = 12;

export interface AheadIo {
  size: number;
  /** Reads `length` bytes at `at`; the bytes themselves aren't wanted. */
  read(at: number, length: number): void;
  now(): number;
  free(): number;
}

/** Reads the file in order when small reads of it are slow. Says how much it read, 0 when there was no need. */
export function readAhead(io: AheadIo): { bytes: number; ms: number } {
  const t0 = io.now();
  if (io.size < 1024 * 1024) return { bytes: 0, ms: 0 };
  // Spread over the file, so a part that is in memory by chance doesn't answer for the rest.
  for (let i = 0; i < PROBES; i++) io.read(Math.floor((io.size * (i + 0.5)) / PROBES / 4096) * 4096, 4096);
  if ((io.now() - t0) / PROBES < SEEK_MS) return { bytes: 0, ms: io.now() - t0 };
  const room = Math.min(AHEAD_MAX, io.free() / 2);
  const from = Math.max(0, io.size - room);
  const step = 4 * 1024 * 1024;
  let bytes = 0;
  for (let at = from; at < io.size; at += step) {
    const n = Math.min(step, io.size - at);
    io.read(at, n);
    bytes += n;
  }
  return { bytes, ms: io.now() - t0 };
}

const text = (path: string): string | undefined => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
};
/** All the memory this process may use, a container's own limit counted. */
export const memoryHere = (): number => (process.platform === "linux" ? memoryLimit(text, totalmem()) : totalmem());
const freeBytes = (): number => Math.min(meminfo(text("/proc/meminfo"), "MemAvailable") ?? totalmem() / 4, memoryHere());

/** The same for a file on this disk; a file that isn't there, or can't be read, is the opener's to say. */
export function readAheadFile(path: string): { bytes: number; ms: number } {
  let fd: number | undefined;
  try {
    fd = openSync(path, "r");
    const f = fd;
    const buf = Buffer.allocUnsafe(4 * 1024 * 1024);
    return readAhead({ size: fstatSync(f).size, read: (at, n) => void readSync(f, buf, 0, n, at), now: () => performance.now(), free: freeBytes });
  } catch {
    return { bytes: 0, ms: 0 };
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}
