// D1256: a folder is not a drive. What was put in one counts as off this computer only once its app has sent it up; the
// app is never opened here, only what the system says of each file (made up in these tests).
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BACKUP_UP, type Cloud, readUp, standing } from "../src/backup-up.ts";
import { type BackupConfig, type BackupStatus, stopBackups, writeConfig, writeStatus } from "../src/backup-home.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MARK = "1".repeat(12);
const T = Date.parse("2026-12-01T01:00:00Z");
const iso = (t: number) => new Date(t).toISOString();
let root: string, dir: string, home: string;
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "ducter-up-")));
  mkdirSync((dir = join(root, "drive")));
  mkdirSync((home = join(root, "home")));
  mkdirSync(join(dir, "p"));
  for (const f of ["README.txt", "p/a", "p/b", "key-00000000-1-e3b0c442-1.json", ".DS_Store"]) writeFileSync(join(dir, f), f);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const config = (): BackupConfig => ({ v: 1, on: { place: { kind: "drive", app: "google_drive", name: "Google Drive", at: dir }, where: { root: dir }, mark: MARK }, writer: "0".repeat(12), ways: { lock: { n: 1, N: 1, r: 1, p: 1, salt: "", key: "" } }, written: true });
const status = (at: number): BackupStatus => ({ last: { at: iso(at), sent: 5, name: "x" }, mark: MARK });
/** A drive whose app has sent all but `left`. */
const cloud = (left: string[] | "none" | "all"): Cloud => (p) => (p === dir ? { synced: true } : { synced: true, up: left === "none" ? true : left === "all" ? false : !left.some((x) => p.endsWith(x)) });
const look = async (at: number, now: number, c?: Cloud) => {
  writeConfig(home, config());
  writeStatus(home, status(at));
  await readUp(home, { now: () => now, ...(c ? { cloud: c } : {}) });
  return standing(home, status(at), config(), now);
};

test("all sent up, some still here, and a system that doesn't say", async () => {
  expect(await look(T, T, cloud("none"))).toEqual({ last: { at: iso(T), sent: 5 }, up: { at: "up" } });
  expect(await look(T, T, cloud(["p/b"]))).toMatchObject({ up: { at: "here", of: iso(T), files: 1 } });
  rmSync(join(home, BACKUP_UP)); // never known as a drive's
  expect(await look(T, T, () => undefined)).toEqual({ last: { at: iso(T), sent: 5 }, up: { at: "unseen" } });
  expect(await look(T, T, () => ({ synced: false }))).toMatchObject({ up: { at: "unseen" } });
  // The folder is a drive's, and of its files it says nothing.
  rmSync(join(home, BACKUP_UP));
  expect(await look(T, T, () => ({ synced: true }))).toMatchObject({ up: { at: "unseen" } });
});

test("the last time is the last one that left; one that is still here is said as that, and nothing is a backup before one has left", async () => {
  expect(await look(T, T, cloud("all"))).toEqual({ up: { at: "here", of: iso(T), files: 4 } }); // no last at all
  await look(T, T + HOUR, cloud("none"));
  const next = T + DAY;
  expect(await look(next, next, cloud(["p/a"]))).toEqual({ last: { at: iso(T), sent: 5 }, up: { at: "here", of: iso(next), files: 1 } });
  // Made since anybody looked: here, and nobody knows how much.
  expect(standing(home, status(next + DAY), config(), next + HOUR)).toMatchObject({ last: { at: iso(T) }, up: { at: "here", of: iso(next + DAY) } });
});

test("a day without all of it up is a warning, after seven a loud one, by the first that didn't leave; it ends when all is up", async () => {
  expect((await look(T, T + DAY - 1, cloud("all"))).trouble).toBeUndefined();
  expect((await look(T, T + DAY, cloud("all"))).trouble).toEqual({ why: "not_up", since: iso(T) });
  // A new one each night doesn't start the day again.
  for (let d = 1; d <= 7; d++) await look(T + d * DAY, T + d * DAY, cloud("all"));
  expect(standing(home, status(T + 7 * DAY), config(), T + 7 * DAY).trouble).toEqual({ why: "not_up", since: iso(T), long: true });
  expect(await look(T + 7 * DAY, T + 7 * DAY + HOUR, cloud("none"))).toEqual({ last: { at: iso(T + 7 * DAY), sent: 5 }, up: { at: "up" } });
  expect((await look(T + 8 * DAY, T + 8 * DAY, cloud("all"))).trouble).toBeUndefined();
});

test("a drive that was there and is a plain folder now (signed out, taken away) is one that sends nothing, not one nobody can see", async () => {
  await look(T, T, cloud("none"));
  const next = T + DAY;
  expect(await look(next, next, () => ({ synced: false }))).toEqual({ last: { at: iso(T), sent: 5 }, up: { at: "here", of: iso(next) } });
  expect(standing(home, status(next), config(), next + DAY).trouble).toEqual({ why: "not_up", since: iso(next) });
  // Its app says nothing any more: the same.
  expect(await look(next, next + DAY, () => undefined)).toMatchObject({ last: { at: iso(T) }, up: { at: "here" }, trouble: { why: "not_up" } });
  // Moved to a system that never says: nothing is claimed either way.
  await readUp(home, { now: () => next + DAY, cloud: () => undefined, places: { platform: process.platform === "linux" ? "win32" : "linux" } as never });
  expect(standing(home, status(next), config(), next + DAY)).toEqual({ last: { at: iso(next), sent: 5 }, up: { at: "unseen" } });
});

test("a disk, a share, a folder and a bucket keep their own words; what is known of another place says nothing of this one; turned off, it goes", async () => {
  await look(T, T, cloud("all"));
  for (const kind of ["disk", "share", "folder", "bucket"] as const) {
    const c = config();
    c.on!.place.kind = kind;
    expect(standing(home, status(T), c, T + 9 * DAY)).toEqual({ last: { at: iso(T), sent: 5 } });
  }
  expect(standing(home, { ...status(T + DAY), mark: "2".repeat(12) }, config(), T + DAY)).toEqual({ last: { at: iso(T + DAY), sent: 5 }, look: true });
  stopBackups(home);
  expect(existsSync(join(home, BACKUP_UP))).toBe(false);
});
