// D1247: what a Linux computer was short of in the last minute, as the kernel counts it: the share of
// time some process waited for the disk, memory or a CPU (/proc/pressure, avg60 of "some").
import { readFileSync } from "node:fs";

/** "waiting in the last minute: io 84.2%, memory 3.1%, cpu 12.0%"; undefined where the kernel doesn't say (a Mac, PSI off). */
export function pressureNow(read: (file: string) => string = (f) => readFileSync(f, "utf8")): string | undefined {
  const parts = (["io", "memory", "cpu"] as const).flatMap((what) => {
    try {
      const v = /^some .*\bavg60=([\d.]+)/m.exec(read(`/proc/pressure/${what}`))?.[1];
      return v ? [`${what} ${Number(v).toFixed(1)}%`] : [];
    } catch {
      return [];
    }
  });
  return parts.length ? `waiting in the last minute: ${parts.join(", ")}` : undefined;
}
