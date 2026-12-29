// The person's yes to Ducter's browser in its container, an experiment (run.ts): what they were told about,
// Chrome behind the image's fence, or with the container as its only wall. It holds for the computer it was given on. The file names that computer and its own place on that disk, so
// a folder copied to another machine, or put back from a copy, asks again; a new container on the same
// folder, a restart or an update doesn't. Moves and backups leave it out (NOT_CARRIED).
import { createHash } from "node:crypto";
import { closeSync, openSync, readFileSync, renameSync, rmSync, statSync, writeSync } from "node:fs";
import { cpus } from "node:os";
import { join } from "node:path";
import { CONTAINER_YES } from "../move-state.ts";

/** This computer as a container sees it: the container's own name and id change with every update. */
export function computerSeen(read: (p: string) => string = (p) => readFileSync(p, "utf8")): string {
  const board = ["sys_vendor", "product_name", "board_vendor", "board_name"].map((n) => {
    try {
      return read(`/sys/class/dmi/id/${n}`).trim();
    } catch {
      return ""; // ARM boards have none
    }
  });
  let model = "";
  try {
    model = read("/proc/device-tree/model").replace(/\0/g, "").trim();
  } catch {
    /* a PC has none */
  }
  return createHash("sha256").update(JSON.stringify([process.arch, cpus()[0]?.model ?? "", ...board, model])).digest("hex").slice(0, 32);
}

const placeOf = (p: string) => String(statSync(p, { bigint: true }).ino);

/** What a yes was given to: a fenced Chrome, or one with no wall but the container (which covers the first too). */
export type YesTo = "fence" | "none";

export function containerYes(dataDir: string, computer = computerSeen()): YesTo | undefined {
  const p = join(dataDir, CONTAINER_YES);
  try {
    const j = JSON.parse(readFileSync(p, "utf8")) as { computer?: unknown; place?: unknown; to?: unknown };
    if (j.computer !== computer || j.place !== placeOf(p)) return undefined;
    return j.to === "none" ? "none" : j.to === "fence" ? "fence" : undefined;
  } catch {
    return undefined;
  }
}

/** Kept, or forgotten (undefined): the next tap asks again. */
export function keepContainerYes(dataDir: string, to: YesTo | undefined, computer = computerSeen()): void {
  const p = join(dataDir, CONTAINER_YES);
  if (!to) return rmSync(p, { force: true });
  const tmp = `${p}.${process.pid}.tmp`;
  rmSync(tmp, { force: true });
  const fd = openSync(tmp, "wx", 0o600);
  try {
    writeSync(fd, JSON.stringify({ computer, place: placeOf(tmp), to, at: new Date().toISOString() }) + "\n");
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, p); // the same file under its name: its place stays
}
