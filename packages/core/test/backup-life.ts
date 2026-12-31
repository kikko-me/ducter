// D1212: a long made-up life, at random and from a seed, over the real backup engine: many weeks of nights with words
// said and forgotten, files that come and go, new passphrases, places changed, moves there and back, older backups
// brought back, a second Ducter near the place, two copies of one home, clocks that are wrong, people who rename, copy
// and delete folders of backups and old backups, and what goes wrong in between. The place is a folder or a bucket in
// memory (the bucket behind the real S3 client) that can be killed at any request, fail, list late, lie (say yes and keep
// nothing, answer everything with nothing or a page, cut a list short, give the same page for ever), and lose, cut,
// change or swap what it holds. Beside it runs a plain model of what was true each night. After every step, what must
// always hold is checked:
//   1. Every backup of which anything can be read is offered, comes back equal to that night (the small tables too) but for
//      what was forgotten since, and says exactly how many entries it lacks, also those its home had lost before it.
//      What isn't there, and what is only as it was at another time, is what the person is told of it, thing by thing: by the
//      offer before, by the home's own record after, with the right date. No night changes anything in the home. What the place it goes to
//      gives by now comes with "Try again" and no other way, all of it, in its own place when nothing is there and beside otherwise.
//      Until then nothing it is made of goes. Opened into a folder, it is the same, and the place is as it was.
//   2. What can't come back is known within SAID_DAYS of nights, and then mended, gone or said: of that very thing. Also what a
//      person deleted. One thing in trouble stops no reading back.
//   3. Nothing that isn't ours is touched, and no good backup is deleted unless the keeping rule says so: a home deletes only what it
//      put there itself when it wasn't there, and nothing that any backup needs, seen or not. Everything else stays, also what can't be read.
//   4. What can be forgotten is in no piece of the Log. Under each such entry the place has only the words it has now after the next
//      good night, and nothing of what was forgotten, a part of it or all, once or often, on this computer or an older copy of it;
//      with something damaged there within a week, or it is said. Nobody who comes back has it either, nor by Try again, whenever it was said.
//      A home that has such words all the same (its folder was put back) keeps them, says so each night, and one word forgets them.
//   5. Every job ends in an outcome, only what really is in the way stops a night, and "another Ducter" is one: two never
//      go on in one folder turn by turn (while no clock was wrong, and the listing isn't late). By a clock that can't be right nothing is
//      done and nothing is dated; where the place has a clock that agrees with this one, a wrong date stops nothing. A night that is called good is in the place, whole.
//   6. The passphrase the person last wrote down opens the place, at every moment; when every file of it was spoilt, from the next good night on.
//      One that was taken out isn't let in again by a night of anybody's, and is out within days, or it is said.
//      With the key gone here, or shut, nothing is locked with anything else: the night fails and says which.
//   7. What a drive's app has brought to the cloud so far, each file in its own time, opens too, and is whole.
//   8. Once a whole backup was in the cloud with a key file for a passphrase the person has, there always is one, also while the drive
//      is full and still takes away what is gone here, or says nothing; and none is older than the one the page calls the last.
// Of the two disks one is the real folder store, on real files.
// A life is a list of steps that can each be left out, so a failure is cut down to the few that make it (`shortest`).
import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, relative } from "node:path";
import type { PlacePick } from "@ducter/protocol/src/backup.ts";
import { bringBack, type FoundAt, lookBack, openBackup, tryAgain } from "../src/backup-back.ts";
import { BUILT } from "../src/backup-clock.ts";
import { confirmLock, type EngineOpts, flawsOf, forgetHere, newLock, readConfig, readNext, readKey, readMaster, readStatus, runBackup, PlaceError, settlePlace, setUpBackup, stopBackups, type Where } from "../src/backup-home.ts";
import { type BackupKey, idOf, isKeyOf, isLockOf, keyFrom, keyName, openLock, packKey, readKeyFile, tagOf, wordsOf } from "../src/backup-keys.ts";
import { type Backup, type Entry, entryOf, lineOf, type LogPart, MISSING, openList, type PieceStore, seal, TABLES, unseal } from "../src/backup-pieces.ts";
import { bucketStore, StoreError } from "../src/backup-store.ts";
import { type Cloud, readUp, standing } from "../src/backup-up.ts";
import { FROM, leftView, readAgain, readLeft, settleAgain } from "../src/left-out.ts";
import { openLog } from "../src/log.ts";
import { readBundle, writeBundle } from "../src/move-bundle.ts";
import { arrive, incomingOf, incomingStand, sendLock, settleMove, whatIs } from "../src/move-state.ts";

const DAY = 86_400_000;
/** What docs/backup.md says: everything there is read again within a month. */
export const SAID_DAYS = 30;
const LINK = "media/a.ln";
const PIECE = 1500;
const LIST = /^m\/\d{8}-[0-9a-f]{12}$/;
const OURS = /^(m\/\d{8}-[0-9a-f]{12}|p\/[0-9a-f]{2}\/[0-9a-f]{64}|f\/[0-9a-f]{32}\/([0-9a-f]{16}-)?[0-9a-f]{64})$/;
/** What was forgotten is kept there under this name for as long as the place is. */
const FORGETS = `f/${"0".repeat(32)}/`;
/** Folders of files in a made-up home: `big` is a link to a larger disk, and in `apps` are names a move used to drop. */
const MINE = /^(From the backup\/)?(media|big|apps)\//;
/** A folder with nothing in it, in every home. */
const NOTHING = "evidence/none";
/** Every other file can be run. */
const runs = (bytes: Buffer) => bytes.length > 0 && bytes[0]! % 2 === 1;
const DIRS = ["media", "big", "apps/d"].flatMap((d) => [d, `${FROM}/${d}`]);
/** A link at the top of a home to the disk its backups are on. */
const NEAR = "near.ln";
const ROOT = process.getuid?.() === 0;
const slot = (r: number) => ((n) => (n < 7 ? `media/f${n}` : n < 9 ? `apps/d/f${n}.${n < 8 ? "log" : "lock"}` : `big/f${n}`))(Math.floor(r * 12));
/** Named by what is in it, as the conversation's pictures are: the only ones that go to their own place when they come late. */
const PICTURE = /^media\/[0-9a-f]{64}\.bin$/;
const WHYS = ["unreachable", "not_there", "key_refused", "no_access", "read_only", "no_bucket", "full", "clock", "clock_here", "not_allowed", "another", "newer", "damaged", "no_space", "failed"];

// ---------- steps ----------

/** How a place lies, from its `at`th request on: `yes`: it takes everything and keeps nothing. The rest is only a bucket's: every answer is `empty` or a `page`, a list is `half` there, or goes `round`. */
const LIES = ["yes", "empty", "page", "half", "round"] as const;
/** What goes wrong while a job runs, at its `at`th request. `kill`: before it was done, `cut`: after. `short`: half of it is there. */
export type Fault = { kind: "kill" | "cut" | "fail" | "short" | (typeof LIES)[number]; at: number } | { kind: "late" | "full" };
export type Step =
  | { do: "say"; n: number }
  /** `same`: other bytes, with the size and time of the ones before. */
  | { do: "file"; r: number; size: number; same?: boolean }
  /** A link inside a folder: it can't go along, and that has to be said. */
  | { do: "link" }
  | { do: "unfile" | "unread"; r: number }
  /** A part of what one entry says, or all of it. */
  | { do: "forget"; r: number }
  /** `busy`: at that request of the night the person says something, and changes, adds and deletes files. */
  | { do: "night"; hours: number; look?: number; fault?: Fault; busy?: number }
  | { do: "off"; days: number }
  /** What the place does to itself between two nights. */
  /** `every`: all the key files. `days`: it passes, and the good bytes are there again. `empty`: what a drive gives for a file it can't read. */
  | { do: "hurt"; what: "cut" | "flip" | "lose" | "swap" | "empty"; of: "p" | "log" | "f" | "m" | "key"; r: number; days?: number; every?: boolean }
  /** There, and it can't be read for so many days (only in the cloud, wrong rights). `stays`: also what is put in its place. `all`: everything there. */
  | { do: "shut"; of: "p" | "log" | "f" | "m" | "key" | "all"; r: number; days: number; stays?: boolean; every?: boolean }
  /** Whoever can write in the place invents key files, beside the real ones. */
  | { do: "forge"; r: number }
  /** A drive on two computers that didn't see each other: the one that was given up goes on there with the place as it was. Then the drive brings the two together. */
  | { do: "split" }
  /** Two disks with one name, taken in turn: the other one is plugged in now. */
  | { do: "otherdisk" }
  /** Beside the person's folder lies one that nobody here may open. */
  | { do: "wall" }
  /** Its media are linked to the disk that has the backups. */
  | { do: "near" }
  /** Somebody looks from another computer, and brings one back there to see. */
  | { do: "look"; r: number }
  | { do: "cache"; how: "gone" | "bad" }
  /** The last entries are lost with the power; or the whole folder is as it was some days ago. */
  | { do: "powercut"; n: number }
  | { do: "keep" | "rollback" }
  /** `keeps`: it is shown, and the person never says that they wrote it down. */
  | { do: "relock"; keeps?: boolean; ghost?: boolean; fault?: Fault }
  /** That they did, by now. `ghost`, here and there: on the computer that was given up. */
  | { do: "written"; ghost?: boolean; fault?: Fault }
  /** `fresh`: with a new key, which is taken only once its passphrase is written down (`keeps`: it never is). */
  | { do: "place"; r: number; fresh?: boolean; keeps?: boolean; fault?: Fault }
  | { do: "move"; stale: boolean }
  /** The computer is gone, and one of its backups is brought to a new one. */
  /** `hides`: for so many days the place shows only its newest backups, as a drive that is still fetching. `newest`: all but those. */
  /** `holds`: files of the person's lie there already. `late`: the old one, unplugged by then, forgets something and says so in the place. */
  | { do: "restore"; r: number; hides?: number; newest?: boolean; fault?: Fault; holds?: boolean; late?: boolean }
  /** "Try again". `forget`: something is forgotten here at that request of it; 0: once it has all been read, before the start that puts it in. */
  | { do: "again"; r: number; fault?: Fault; forget?: number }
  /** The computer that was given up wakes and makes a night of its own; `picks`: is stopped, and chooses the same folder again. */
  | { do: "ghost"; picks: boolean }
  /** Somebody else's Ducter comes to the place, or makes a night there. */
  | { do: "neighbour" }
  /** The clock of the computer it runs on is so many hours off from here on. */
  | { do: "clock"; hours: number }
  /** A drive's app keeps two of one name: a key file, once more under a name of its own. */
  | { do: "conflict"; r: number }
  /** What people do with a folder of backups: give it another name, copy it, delete it, or delete some of the older ones in it. */
  | { do: "hand"; what: "rename" | "copy" | "delete" | "prune"; r: number }
  /** The old folder is deleted once there is a new one, as docs/backup.md says to. */
  | { do: "oldgone" }
  /** One bundle of this home is carried to another computer by hand, or its folder is simply copied, and both run. */
  | { do: "twin"; copied?: boolean }
  /** Turned off; the next night begins again somewhere. */
  | { do: "stop" }
  /** The bucket keeps everything but its key files for 90 days. */
  | { do: "lock" }
  /** From here on the first disk is a drive's folder: its app takes days to bring each change to the cloud, in any order. Only before anything else. */
  /** `slow`: it takes weeks for what isn't a key file. */
  | { do: "drive"; slow?: true }
  /** For so many days the drive is full, and takes nothing new while it still takes away what is gone here; or its app says nothing of its files (`mute`), nor of the folder (`away`). `both`: that, and full as well. */
  | { do: "sky"; how: "full" | "mute" | "away"; both?: boolean; days: number }
  /** This computer is new to the place, and its drive's app brings what isn't there yet over so many days, each file in its own time and with the time it had; `first`: the pieces long before the lists that name them. */
  | { do: "lag"; r: number; days: number; first?: true }
  /** What opens the backups goes from this home, is empty or another's, or can't be read for so many nights. */
  | { do: "nokey"; how: "gone" | "empty" | "other" | "shut"; nights: number }
  /** Where its backups go can't be read any more, or that file is gone; the person chooses a place, the same one or another (`r`). */
  | { do: "unset"; lost: boolean; r?: number; fault?: Fault }
  /** Another process holds this home for so many nights, and does nothing. */
  | { do: "stuck"; nights: number };

/** The same numbers for the same seed, on every computer. */
const COPY = { recursive: true, preserveTimestamps: true, dereference: true, filter: (x: string) => !x.endsWith(".ln") };
export function dice(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** `plain`: without what came later (one object's trouble and on), so that a seed found before means the same life. */
export function lifeOf(seed: number, nights = 60, plain = false, drives = false): Step[] {
  const d = dice(seed);
  const e = dice(seed ^ 0x5bd1e995);
  const g = dice(seed ^ 0x2f6e2b1);
  const q = dice(seed ^ 0x71c9a3d);
  const w = dice(seed ^ 0x3c6ef372);
  const k = dice(seed ^ 0x1b873593);
  const u = dice(seed ^ 0x4cf5ad43);
  const z = dice(seed ^ 0x2545f491);
  const lag = (): Step[] => (plain || u() < 0.5 ? [] : [{ do: "lag", r: u(), days: 2 + Math.floor(u() ** 2 * 60), ...(u() < 0.5 ? { first: true as const } : {}) }]);
  const late = plain ? 0 : [0, 0.04, 0.1][Math.floor(g() * 3)]!; // what comes back late, and what goes wrong meanwhile
  const some = plain ? 0 : [0, 0.03, 0.08][Math.floor(e() * 3)]!;
  const n = (max: number) => Math.floor(d() * max);
  // Some lives are calm and some are not, so rare things are also seen alone.
  const rough = [0, 0.05, 0.15, 0.35][n(4)]!;
  const odd = [0.02, 0.06, 0.12][n(3)]!;
  // In some, one computer and one place see it through: what takes weeks to come out needs them.
  const stays = d() < 0.35;
  const big = stays ? 0 : odd;
  const clocks = d() < 0.3;
  let off = false;
  const fault = (): { fault?: Fault } => {
    if (d() >= rough) return {};
    const kind = (["kill", "cut", "cut", "fail", "short", "late", "late", "full", "lie", "lie"] as const)[n(10)]!;
    if (kind === "lie") return { fault: { kind: LIES[n(LIES.length)]!, at: 1 + Math.floor(d() ** 2 * 60) } };
    return { fault: kind === "late" || kind === "full" ? { kind } : { kind, at: 1 + Math.floor(d() ** 2 * 60) } };
  };
  const out: Step[] = [...((!plain && g() < 0.3) || drives ? [{ do: "drive", ...(u() < 0.4 ? { slow: true as const } : {}) } as const] : []), { do: "say", n: 5 + n(30) }];
  const sky = out[0]!.do === "drive" && z() < 0.7 ? [0.04, 0.1][Math.floor(z() * 2)]! : 0;
  const skies = (): Step[] => (z() < sky ? [{ do: "sky", how: (["full", "full", "mute", "away"] as const)[Math.floor(z() * 4)]!, ...(z() < 0.6 ? { both: true } : {}), days: 1 + Math.floor(z() ** 2 * 60) }, ...(z() < 0.4 ? [{ do: "relock" } as const] : [])] : []);
  if (sky && z() < 0.15) out.push({ do: "sky", how: "away", both: z() < 0.7, days: 999 }); // where nobody can ever say
  if (drives ? d() < 0.1 : d() < 0.5) out.push({ do: "place", r: 0.9 }); // the bucket, where a lie can be told
  for (let i = 0; i < nights; i++) {
    out.push(...skies());
    if (d() < 0.8) out.push({ do: "say", n: 1 + n(d() < 0.1 ? 60 : 8) });
    if (d() < 0.4) out.push({ do: "file", r: d(), size: [0, 300, 1500, 1501, 4000, 7000][n(6)]! + n(3), ...(d() < 0.1 ? { same: true } : {}) });
    if (d() < odd / 4) out.push({ do: "link" });
    if (d() < 0.15) out.push({ do: "unfile", r: d() });
    if (d() < odd) out.push({ do: "unread", r: d() });
    for (let k = d() < odd * 2 ? 1 + n(3) : 0; k; k--) out.push({ do: "forget", r: d() });
    if (d() < rough / 2) out.push({ do: "hurt", what: (["cut", "flip", "lose", "swap"] as const)[n(4)]!, of: (["p", "f", "log", "m", "m", "key"] as const)[n(6)]!, r: d() }, ...(d() < 0.4 ? [{ do: "look", r: d() } as const] : []));
    if (d() < rough / 4) out.push({ do: "cache", how: !stays && d() < 0.5 ? "gone" : "bad" });
    if (d() < odd / 3) out.push({ do: "powercut", n: 1 + n(12) });
    if (d() < odd / 2) out.push({ do: "keep" });
    if (d() < big / 4) out.push({ do: "rollback" });
    if (d() < big / 6) out.push({ do: "relock" }, { do: "hurt", what: "swap", of: "key", r: d() }, { do: "restore", r: d() }, { do: "night", hours: 24 }, { do: "look", r: d() });
    if (d() < big / 6) out.push({ do: "hurt", what: (["cut", "flip", "lose"] as const)[n(3)]!, of: "log", r: d() }, { do: "restore", r: d() }, { do: "night", hours: 24 }, { do: "look", r: d() });
    if (d() < odd / 2) out.push({ do: "relock", ...(d() < 0.3 ? { keeps: true } : {}), ...fault() });
    if (d() < big / 3) out.push({ do: "place", r: d(), ...(d() < 0.3 ? { fresh: true, ...(d() < 0.3 ? { keeps: true } : {}) } : {}), ...fault() });
    if (d() < big / 3) out.push({ do: "move", stale: d() < 0.5 }, ...lag());
    if (d() < big / 3) out.push({ do: "restore", r: d(), ...(d() < 0.5 ? { hides: 1 + n(25) } : {}), ...fault() }, ...lag());
    // Something of the Log is lost, and one comes back from what the last one made of that, again and again.
    if (!plain && !stays && u() < 0.01) out.push({ do: "hurt", what: "lose", of: u() < 0.5 ? "log" : "f", r: u() }, ...Array.from({ length: 3 + Math.floor(u() * 4) }, (): Step[] => [{ do: "restore", r: u() / 2 }, { do: "say", n: 2 }, { do: "night", hours: 24 }]).flat());
    if (d() < odd / 3) out.push({ do: "ghost", picks: d() < 0.5 });
    if (d() < odd / 4) out.push({ do: "neighbour" });
    if (clocks && d() < (off ? 0.3 : 0.06)) out.push({ do: "clock", hours: (off = !off) ? [24 * 365, 24 * 40, 30, -30, -24 * 40, -24 * 900][n(6)]! : 0 });
    if (d() < big / 2) out.push({ do: "hand", what: (["rename", "copy", "delete", "prune"] as const)[n(4)]!, r: d() });
    if (d() < big / 3) out.push({ do: "place", r: d() < 0.5 ? 0.9 : d(), fresh: true }, { do: "night", hours: 24 }, { do: "oldgone" });
    if (d() < big / 6) out.push({ do: "twin", ...(d() < 0.4 ? { copied: true } : {}) });
    if (d() < big / 6) out.push({ do: "stop" });
    if (d() < big / 8) out.push({ do: "lock" });
    if (d() < odd / 6) out.push({ do: "stuck", nights: 1 + n(4) });
    if (d() < 0.05) out.push({ do: "off", days: 1 + n(d() < 0.2 ? 45 : 6) });
    if (e() < some) out.push({ do: "shut", of: (["p", "f", "log", "log", "m", "key", "all"] as const)[Math.floor(e() * 7)]!, r: e(), days: 1 + Math.floor(e() ** 2 * 45), ...(e() < 0.4 ? { stays: true } : {}) });
    if (e() < some) out.push({ do: "hurt", what: (["empty", "empty", "flip", "lose"] as const)[Math.floor(e() * 4)]!, of: (["p", "log", "m", "f"] as const)[Math.floor(e() * 4)]!, r: e(), days: 1 + Math.floor(e() ** 2 * 20) });
    if (!stays && e() < some / 3) out.push({ do: "hurt", what: "empty", of: "log", r: e(), days: 10 + Math.floor(e() * 30) }, { do: "restore", r: e() });
    if (e() < some / 3) out.push({ do: "forge", r: e() });
    if (e() < some / 3) out.push({ do: "hurt", what: "empty", of: "key", r: e(), every: true });
    if (!stays && e() < some / 3) out.push({ do: "place", r: e() }, { do: "hurt", what: "empty", of: "key", r: e(), every: true }); // before there is anything else
    if (e() < some / 5) out.push({ do: "wall" });
    if (!stays && e() < some / 3) out.push({ do: "otherdisk" });
    if (!stays && e() < some / 3) out.push({ do: "restore", r: e() / 2, hides: 1 + Math.floor(e() * 9), newest: true });
    if (e() < some / 5) out.push({ do: "near" });
    if (!stays && e() < some / 3) out.push({ do: "split" });
    if (!stays && g() < late) {
      // Something can't be had when it comes back, and then: another place, a file of the person's, one more time, a night that sees no list.
      const [days, two] = [2 + Math.floor(g() * 14), g() < 0.5];
      for (let k = 0; k < 2; k++) out.push({ do: "file", r: g(), size: 500 + Math.floor(g() * 4000) });
      out.push({ do: "night", hours: 24 });
      if (g() < 0.5) out.push({ do: "file", r: g(), size: 700 }, { do: "night", hours: 24 });
      for (let k = 0; k < 4; k++) out.push({ do: "shut", of: g() < 0.7 ? "p" : "log", r: g(), days });
      out.push({ do: "restore", r: g() });
      if (two) out.push({ do: "night", hours: 24 });
      const then = g();
      if (then < 0.35) out.push({ do: "place", r: g(), ...(g() < 0.4 ? { fresh: true } : {}) });
      else if (then < 0.5) out.push({ do: "restore", r: g() });
      else if (then < 0.65) out.push({ do: "hand", what: g() < 0.5 ? "copy" : "rename", r: g() });
      if (g() < 0.6) out.push({ do: "shut", of: "m", every: true, r: g(), days: 1 });
      for (let k = Math.floor(g() * 6); k > 0; k--) out.push({ do: "night", hours: 24 }, { do: g() < 0.7 ? "file" : "unfile", r: g(), size: 900 } as Step);
    }
    if (g() < late / 3) out.push({ do: "nokey", how: (["gone", "empty", "other", "shut", "shut"] as const)[Math.floor(g() * 5)]!, nights: 1 + Math.floor(g() * 3) });
    if (!plain && q() < 0.12) out.push({ do: "again", r: q(), ...(q() < 0.4 ? { forget: Math.floor(q() ** 2 * 30) } : {}), ...(q() < 0.2 ? { fault: { kind: (["kill", "cut", "fail"] as const)[Math.floor(q() * 3)]!, at: 1 + Math.floor(q() * 20) } } : {}) });
    if (!plain && !stays && q() < 0.02) out.push({ do: "restore", r: q(), ...(q() < 0.6 ? { holds: true } : {}), ...(q() < 0.6 ? { late: true } : {}) });
    if (!plain && w() < 0.03) out.push(...(w() < 0.4 ? [{ do: "relock" } as const] : []), { do: "unset", lost: w() < 0.5, ...(w() < 0.3 ? { r: w() } : {}), ...(w() < 0.2 ? { fault: { kind: (w() < 0.5 ? "kill" : "fail") as "kill", at: 1 + Math.floor(w() * 12) } } : {}) }, ...(w() < 0.3 ? [{ do: "night", hours: 24 } as const, { do: "relock" } as const] : []));
    // Two passphrases about, and who has which: shown and not written down yet, written down on the computer that was given up, or copied by a drive.
    if (!plain && k() < 0.03) out.push({ do: "relock", keeps: true, ...(k() < 0.2 ? { fault: { kind: (["kill", "yes", "short"] as const)[Math.floor(k() * 3)]!, at: 1 + Math.floor(k() * 8) } } : {}) }, ...(!stays && k() < 0.4 ? [{ do: "restore", r: k() / 2 } as const] : []));
    if (!plain && k() < 0.05) out.push({ do: "written", ...(!stays && k() < 0.4 ? { ghost: true } : {}), ...(k() < 0.15 ? { fault: { kind: "fail", at: 1 + Math.floor(k() * 8) } as const } : {}) });
    if (!plain && !stays && k() < 0.02) out.push({ do: "relock", ghost: true, ...(k() < 0.5 ? { keeps: true } : {}) });
    if (!plain && k() < 0.03) out.push({ do: "conflict", r: k() }, ...(k() < 0.5 ? [{ do: "relock" } as const] : []));
    out.push({ do: "night", hours: 20 + n(8), ...(e() < some * 2 ? { busy: 1 + Math.floor(e() ** 2 * 40) } : {}), ...(d() < 0.1 ? { look: d() } : {}), ...fault() });
  }
  return out;
}

// ---------- the place and the model ----------

class Kill extends Error {}
/**
 * DUCTER_LIFE_S3=<file with url, bucket, id and secret>: every bucket is in a real store as well. All that is put, taken
 * away, read and listed goes there too, and each answer has to be the model's. Never for CI: it needs that store.
 */
const REAL: { url: string; bucket: string; id: string; secret: string } | undefined = process.env.DUCTER_LIFE_S3 ? JSON.parse(readFileSync(process.env.DUCTER_LIFE_S3, "utf8")) : undefined;
const RUN = `life-${process.pid}-${Date.now().toString(36)}`;
/** What was asked of the real one in this process. */
export const really = { put: 0, get: 0, del: 0, list: 0, differed: 0, failed: 0 };
class Mirror {
  private static n = 0;
  private readonly store = bucketStore({ endpoint: REAL!.url, bucket: REAL!.bucket, region: "us-east-1", prefix: `${RUN}/${++Mirror.n}/` }, { id: REAL!.id, secret: REAL!.secret });
  /** Changed in the model by somebody else's hand, and not there yet. */
  private readonly owed = new Map<string, Uint8Array | undefined>();
  private last: Promise<unknown> = Promise.resolve();
  owe(name: string, bytes?: Uint8Array) {
    this.owed.set(name, bytes);
  }
  /** One after the other, and what is owed first. */
  private go<T>(f: () => Promise<T>): Promise<T> {
    const r = this.last.then(async (): Promise<T> => {
      for (const [name, bytes] of [...this.owed]) this.owed.delete(name), await (bytes ? this.store.put(name, bytes) : this.store.del(name));
      return f();
    });
    this.last = r.catch(() => void really.failed++);
    return r;
  }
  readonly bare: PieceStore = {
    put: (name, bytes) => (really.put++, this.go(() => this.store.put(name, bytes))),
    get: (name) => (really.get++, this.go(() => this.store.get(name))),
    del: (name) => (really.del++, this.go(() => this.store.del(name))),
    list: (prefix) => (really.list++, this.go(() => this.store.list(prefix))),
  };
}
class Folder {
  /** Its own, whatever its path is: of two disks with one name each has one. */
  id: string;
  /** `v`: anew with each change. */
  readonly all = new Map<string, { bytes: Uint8Array; at: number; v: number }>();
  /** Names something was done to, or that a late listing told wrongly. */
  readonly touched = new Set<string>();
  /** As a late listing still has it: without what the last night did. */
  old: Entry[] = [];
  readonly strangers = new Map<string, Uint8Array>();
  /** There, and not shown until then. */
  hidden = { names: new Set<string>(), until: 0 };
  /** On its way to this computer, and there then. */
  readonly coming = new Map<string, number>();
  /** Who put it there when it wasn't to be seen there. */
  readonly by = new Map<string, Set<number>>();
  /** Can't be read until then, and since when. */
  readonly shut = new Map<string, { until: number; since: number; stays?: boolean }>();
  /** Damage that passes: what is there again then, and `v`, while nobody put anything else there. `empty`: it was never bad. */
  readonly heals = new Map<string, { bytes: Uint8Array; until: number; since: number; v: number; empty: boolean; /** Coming back doesn't change who put it there. */ by?: Set<number> }>();
  /** Lists that a Ducter thinned. */
  readonly thinned = new Set<string>();
  /** Every file of its passphrase was spoilt, and no night has gone through since. */
  out = false;
  /** Every passphrase that opened it before the last step. */
  open?: Set<string>;
  /** By home: those it found there in a good night. It can make them again when somebody spoils their files; those that are deleted stay so. */
  readonly known = new Map<number, Set<string>>();
  /** Two went on in it without seeing each other. */
  split = false;
  /** Who had good nights here, one after the other. */
  turns: number[] = [];
  /** Lists a person deleted, by when each was made: so many days of good nights ago. */
  readonly pruned = new Map<string, number>();
  /** Never the same twice in one life, also for a folder made again under its old name. From nothing in each life: when a drive sends what hangs on it, and a seed has to be the same life whatever ran before it. */
  static n = 0;
  /** What the drive's app has brought to the cloud, what is on its way, and all that ever was there. */
  sky: { how?: "mute" | "away"; full: boolean; until: number } = { full: false, until: 0 };
  /** Its app has said nothing of its files at some time. */
  blind = false;
  /** A whole backup, and what opens it, was there. */
  safe = false;
  cloud?: { all: Map<string, Uint8Array>; way: { name: string; bytes?: Uint8Array; due: number }[]; had: Set<string> };
  readonly bucket: boolean;
  /** Over the real folder store: what is on the disk is all there is, and this says what should be. */
  readonly real: boolean;
  constructor(public root: string, drive = false, private readonly slow = false) {
    this.id = `${++Folder.n}`;
    if (drive) this.cloud = { all: new Map(), way: [], had: new Set() };
    this.bucket = basename(dirname(root)) === "bucket";
    this.real = basename(dirname(root)) === "disk1";
    // Somebody else's things, also where ours lie. None beside a bucket's lists: a new one has nothing that can be read but what we put there.
    for (const name of ["p/family.jpg", ...(this.bucket ? [] : ["m/desktop.ini"]), `p/${"c".repeat(64)} (1)`]) this.set(name, Buffer.from(`theirs ${name}`), 0), this.strangers.set(name, this.all.get(name)!.bytes);
  }
  /** `there`: the store wrote it itself. */
  set(name: string, bytes: Uint8Array, at: number, there = false) {
    this.hidden.names.delete(name), this.coming.delete(name);
    if (!this.shut.get(name)?.stays) this.shut.delete(name);
    this.all.set(name, { bytes, at, v: ++Folder.n });
    if (!there) this.mirror?.owe(name, bytes);
    this.send(name, bytes);
    // On the real disk too, as far as whoever looks for a folder of backups looks.
    if (this.real) {
      const path = join(this.root, name);
      if (!there) mkdirSync(dirname(path), { recursive: true }), rmSync(path, { force: true }), writeFileSync(path, bytes);
      utimesSync(path, at / 1000, at / 1000);
      if (this.shut.has(name)) chmodSync(path, 0);
    } else if (!this.bucket && (this.cloud || name.startsWith("key") || LIST.test(name))) mkdirSync(join(this.root, dirname(name)), { recursive: true }), mkdirSync(join(this.root, "m"), { recursive: true }), writeFileSync(join(this.root, name), name.startsWith("key") ? bytes : "");
  }
  /** Each change in its own time, up to five days; of one file they stay in order. */
  private send(name: string, bytes?: Uint8Array) {
    if (!this.cloud) return;
    const last = this.cloud.way.findLast((x) => x.name === name)?.due ?? 0;
    this.cloud.way.push({ name, due: Math.max(last, this.time + dice(++Folder.n)() * (this.slow && !name.startsWith("key") ? 25 : 5) * DAY), ...(bytes ? { bytes } : {}) });
  }
  /** Its own, through every link. */
  path?: string;
  /** What the system says of a file there. */
  says(name: string): { synced: boolean; up?: boolean } | undefined {
    if (!this.cloud || this.sky.how === "away") return undefined;
    if (!name || this.sky.how) return { synced: true };
    return { synced: true, up: this.cloud.all.has(name) && !this.cloud.way.some((x) => x.name === name) };
  }
  time = 0;
  mirror?: Mirror;
  close(name: string, until: number, since: number, stays?: boolean) {
    this.shut.set(name, { until, since, ...(stays ? { stays } : {}) });
    if (this.real) chmodSync(join(this.root, name), 0);
  }
  /** What is over by now, over. */
  pass(now: number) {
    if (now < Infinity) this.time = now;
    if (this.cloud) {
      if (now > this.sky.until) this.sky = { full: false, until: 0 };
      const waits = new Set<(typeof this.cloud.way)[number]>();
      for (const x of this.cloud.way)
        if (x.due > now || (x.bytes && this.sky.full)) waits.add(x);
        else if (x.bytes) this.cloud.all.set(x.name, x.bytes), this.cloud.had.add(x.name);
        else this.cloud.all.delete(x.name), waits.forEach((y) => y.name === x.name && waits.delete(y)); // what never went needn't
      this.cloud.way = [...waits];
    }
    for (const [name, x] of [...this.shut])
      if (now > x.until) this.shut.delete(name), this.real && this.all.has(name) && chmodSync(join(this.root, name), 0o600);
    for (const [name, x] of [...this.heals])
      if (this.all.get(name)?.v !== x.v && (this.all.has(name) || x.v)) this.heals.delete(name);
      else if (now > x.until) this.heals.delete(name), this.set(name, x.bytes, this.all.get(name)?.at ?? x.since), x.by && this.by.set(name, x.by);
  }
  del(name: string, there = false) {
    this.all.delete(name), this.by.delete(name);
    if (!there) this.mirror?.owe(name);
    this.send(name);
    this.shut.delete(name);
    if (!this.bucket) rmSync(join(this.root, name), { force: true });
  }
  entries = () => [...this.all].map(([name, x]) => ({ name, at: x.at, size: x.bytes.length }));
}
interface Row {
  seq: number;
  ts: string;
  text: string;
  /** What it still has of what can be forgotten. */
  starts?: string[];
  /** Its number, held for one that couldn't come back. */
  hole?: true;
}
interface Truth {
  rows: Row[];
  files: Map<string, Buffer>;
  /** Couldn't be read that night, and what each file had been before. */
  unread: Set<string>;
  /** Its own files beside the person's, as far as they are in there. */
  small: Map<string, Buffer>;
  before: Map<string, Buffer[]>;
  /** Changed while it was made: each of these may be in it, or (undefined) none. */
  maybe?: Map<string, (Buffer | undefined)[]>;
  /** The small tables (one of them), as they were at each entry. */
  links: Map<number, string>;
  told: Map<string, string>;
  first: Backup;
  by: number;
  owed: Map<string, Owed[]>;
  /** What this home itself had come back with only as it was at another time. */
  older: string[];
}
/** What the person had, and their home came back without: as it was, and the backup it came from. */
interface Owed {
  /** Changed while that night was at it: any of these does as well. */
  or?: Buffer[];
  bytes: Buffer;
  in: string;
  /** What it is made of there: nothing, when no backup ever had it. */
  part?: { pieces: string[]; f: string };
  /** The backup had it in parts of several moments. */
  torn?: true;
}
interface Home {
  id: number;
  /** Those whose folder this one is a copy of: what they knew by then it knows. */
  line?: number[];
  dir: string;
  rows: Row[];
  files: Map<string, Buffer>;
  before: Map<string, Buffer[]>;
  unread: Set<string>;
  /** Every single thing that was forgotten here. */
  forgot: Set<string>;
  linked: boolean;
  owed: Map<string, Owed[]>;
  /** Digests from before they left out what can be forgotten: their words. */
  told: Map<string, string>;
  /** Backups newer than the one it came back from, that weren't to be seen then. */
  unseen: Set<string>;
  /** What the small tables held after each entry. */
  links: Map<number, string>;
  /** So many entries it came back with. */
  base?: number;
  /** Forgotten while a night was at it: the place hears it with the next one. */
  soon?: string[];
  /** When it last took a new name of its own accord. Whatever was in any place by then says nothing of another from there on: its own under the old name look the same. */
  renamed?: number;
  /** The passphrase the person has for it. */
  words?: string;
  /** One that was shown, and not said to be written down yet. */
  waits?: string | undefined;
  /** Those that were the person's until a new one took their place here, on their word: only these are taken out, and of this one only what it knows of. */
  replaced?: Set<string>;
  /** Others' lists that were in a place when this one began there. */
  begun: Map<string, Set<string>>;
  refused: number;
  /** Its folder was copied and both run under one name: who goes on is found out one night later. */
  copied?: string;
  /** The person said "Back up now" to a clock that is in doubt. */
  sure?: true;
  /** How far off its computer's clock is. */
  off: number;
  stuck: number;
  copy?: Pick<Home, "dir" | "rows" | "files" | "told" | "forgot" | "begun" | "words" | "waits" | "replaced" | "links" | "owed" | "unseen">;
}
/** One of the small tables, all of it. */
const said = (db: Database) => JSON.stringify(db.query("SELECT task, n FROM session_links ORDER BY task").values());
const is = (r: { seq: number; ts: string }) => `${r.seq} ${r.ts}`;
interface Raw {
  seq: number;
  ts: string;
  kind: string;
  body: string;
}
type Body = { text?: string; first?: { starts: { id: string }[] } };
const rowOf = ({ seq, ts, kind, body }: Raw): Row => ((b: Body): Row => ({ seq, ts, text: b.first ? "" : (b.text ?? ""), ...(b.first ? { starts: b.first.starts.map((x) => x.id) } : {}), ...(kind === MISSING ? { hole: true } : {}) }))(JSON.parse(body) as Body);
const ALL = "SELECT seq, ts, kind, body FROM events ORDER BY seq";
const digestsIn = (db: Database) => new Map((db.query("SELECT id, body FROM spine").all() as { id: string; body: string }[]).map((x) => [x.id, (JSON.parse(x.body) as { narrative: string }).narrative]));
const isLess = (a: string[], b: string[]) => a.every((x) => b.includes(x));
/** So many requests are never needed here: whoever makes them doesn't end. */
const MOST = 20_000;
const BUCKET = { id: "made-up-id", secret: "made-up-secret" };
const pick = (disk: string): PlacePick => (basename(disk) === "bucket" ? { bucket: { address: "http://127.0.0.1:1", bucket: "bk", region: "auto", ...BUCKET } } : { folder: disk });
const allOf = (b: Backup) => [...b.log.parts.map((p) => p.piece), ...b.tables.pieces, ...b.files.flatMap((x) => x.pieces)];

export class Broken extends Error {}
function must(ok: unknown, rule: number, what: string): asserts ok {
  if (!ok) throw new Broken(`rule ${rule}: ${what}`);
}

export class Life {
  readonly root = ((Folder.n = 0), realpathSync(mkdtempSync(join(tmpdir(), "ducter-life-"))));
  private now = Date.parse("2026-01-05T03:00:00Z");
  /** The one whose job runs, or was last: its clock counts. */
  private off = 0;
  private locked = false;
  private get t() {
    return this.now + this.off;
  }
  private readonly folders = new Map<string, Folder>();
  private home!: Home;
  private ghost?: Home;
  private other?: Home;
  private n = 0;
  /** What was true for each backup, by `<folder> <name>`. */
  private readonly truths = new Map<string, Truth>();
  /** By folder: the passphrase the person last said they wrote down for it. */
  private readonly passwords = new Map<string, string>();
  /** Every passphrase that ever was written down: an old one still opens a place whose key file is an old one. */
  private readonly olds: string[] = [];
  /** And every one that ever was on a screen: each is tried on each folder after each step. */
  private readonly shown = new Set<string>();
  /** Those that another was asked for instead of before anybody wrote them down. */
  private readonly dropped = new Set<string>();
  private readonly tags = new Map<string, string>();
  private readonly tried = new Map<string, boolean>();
  /**
   * What was forgotten, kept by who watches and never read from a home: each thing anybody ever forgot, and the digests there were
   * by then. And by folder, what a good night told the place: from there on it holds for whoever comes back from it.
   */
  private readonly everForgot = new Set<string>();
  /** Until when all of it was forgotten, each time; and what was said after one of them by a clock that was behind: by its date it is of before, and to who hadn't heard of the other nobody can tell. */
  private readonly allGone: string[] = [];
  private readonly slow = new Set<string>();
  /** The same of any forget: a digest goes with a part as well. */
  private readonly untils: string[] = [];
  /** Key files somebody made up (`forge`). The next real one is numbered after them. */
  private readonly forged = new Set<string>();
  private readonly mayGoTold = new Set<string>();
  private readonly heard = new Map<string, Set<string>>();
  private knownAt = (f: Folder) => this.heard.get(f.id) ?? this.heard.set(f.id, new Set()).get(f.id)!;
  /** What each entry that can be forgotten had at first. */
  private readonly first = new Map<string, string[]>();
  private readonly digests = new Map<string, string>();
  /** Days of good nights over the same hurt thing; and over words that were to go. */
  private readonly ages = new Map<string, number>();
  private readonly words = new Map<string, number>();
  private wasHurt = false;
  private lastDay = 0;
  private readonly plains = new Map<string, { v: number; plain?: Buffer; list?: Backup }>();
  private readonly checked = new Map<string, string>();
  private deleting?: { home: Home; key: BackupKey };
  /** As who looks sees it: `now`, without what can't be read just now; `long`, with what only can't be read, for as long as that is no loss. */
  private eyes: "all" | "now" | "known" = "all";
  /** Every entry ever said, by its number: what may fill a hole. */
  private readonly ever = new Map<number, Map<string, string>>();
  /** Everything a home was told of a place: `day <when>`, `file <path>`. */
  private told = new Set<string>();
  private readonly turnedUp = new Map<string, number>();
  /** Folders nobody here may open, and the disks that aren't plugged in, by the path they have then. */
  private readonly walls = new Set<string>();
  private readonly drawer = new Map<string, Folder | undefined>();
  /** Every night there was, by when its backup was made. */
  private readonly nights = new Map<string, Omit<Truth, "first">[]>();
  private drive = false;
  private slowly = false;
  /** Nights a passphrase that was replaced still opens the place. */
  private readonly stale = new Map<string, number>();
  /** The computer that was given up may have done something since. */
  private woke = false;
  /** Every content a file ever had. */
  private readonly versions = new Map<string, Buffer[]>();
  /** What the place said it took this time, and didn't. */
  private readonly unput = new Set<string>();
  private busy?: { at: number; go: () => void };
  readonly seen: Record<string, number> = {};
  private count(what: string): void {
    this.seen[what] = (this.seen[what] ?? 0) + 1;
  }

  // ---------- the store, with a hand on it ----------

  private rootOf = (w: Where) => ((at) => (this.wheres.set(at, w), at))("root" in w ? w.root : join(this.root, "bucket", w.bucket.prefix.slice(0, -1)));
  /** What a config calls the folder. */
  private readonly wheres = new Map<string, Where>();
  private newFolder(root: string): Folder {
    const f = new Folder(root, this.drive && basename(dirname(root)) === "disk0", this.slowly);
    f.time = this.now;
    if (REAL && f.bucket) for (const [name, x] of ((f.mirror = new Mirror()), f.all)) f.mirror.owe(name, x.bytes);
    return f;
  }
  /** Undefined: it isn't there, and a bucket's is as soon as something is put in it. */
  private folder(root: string): Folder | undefined {
    if (!this.folders.has(root) && existsSync(root)) this.folders.set(root, this.newFolder(root));
    return this.folders.get(root);
  }
  /** Engine options for one job, with this fault. */
  private job(fault: Fault | undefined, end: (e: Kill) => void): EngineOpts {
    const nth = fault && "at" in fault ? fault.at : 0;
    let asked = 0;
    let dead = false;
    const never = () => new Promise<never>(() => {});
    const lie = LIES.find((k) => k === fault?.kind);
    const lies = () => Boolean(lie && asked >= nth);
    /** Who put it there, when it wasn't to be seen there. */
    const puts = (f: Folder, name: string) => {
      const anew = !(fault?.kind === "late" ? f.old.some((x) => x.name === name) : f.all.has(name)) || f.hidden.names.has(name);
      if (anew && this.deleting) f.by.set(name, new Set([...(f.by.get(name) ?? []), this.deleting.home.id]));
    };
    const act = async <T>(f: Folder | undefined, put: [string, Uint8Array] | undefined, doing: (f: Folder) => T | Promise<T>): Promise<T> => {
      if (dead) return never();
      if (++asked > MOST) {
        this.wrong ??= new Broken("rule 5: a job that never ends");
        dead = true;
        end(new Kill());
        return never();
      }
      if (this.busy && asked >= this.busy.at) ((go) => ((this.busy = undefined), go()))(this.busy.go);
      const now = asked === nth;
      if (fault?.kind === "fail" && nth && asked >= nth) throw new StoreError("unreachable", "made up");
      if (f && this.walls.has(f.root)) throw new StoreError("not_allowed", "made up");
      if (!f) throw new StoreError("not_there", "made up");
      if (put && this.locked && f.bucket && !put[0].startsWith("key") && f.all.has(put[0]) && this.now - f.all.get(put[0])!.at < 90 * DAY) throw new StoreError("locked", "made up");
      if (put && lie === "yes" && lies()) return f.touched.add(put[0]), this.unput.add(put[0]), undefined as T;
      if (now && fault!.kind === "short" && put) {
        // Half of it is there under its name, and nobody was told.
        puts(f, put[0]);
        f.set(put[0], put[1].subarray(0, put[1].length >> 1), this.now);
        f.touched.add(put[0]);
        return undefined as T;
      }
      if (now && (fault!.kind === "kill" || fault!.kind === "cut")) {
        if (fault!.kind === "cut") await doing(f);
        dead = true;
        end(new Kill());
        return never();
      }
      return await doing(f);
    };
    const same = (f: Folder, ok: boolean, what: string) => void (ok || (this.wrong ??= new Broken(`rule 5: the folder ${what}`)), f);
    const get = (f: Folder | undefined, name: string, bare?: PieceStore) =>
      act(f, undefined, async (f) => {
        if (f.hidden.names.has(name)) return undefined;
        const is = f.all.get(name)?.bytes;
        if (f.shut.has(name) && (!bare || ROOT || f.mirror)) throw new StoreError("unreachable", "made up");
        if (!bare) return is;
        const got = await bare.get(name);
        if (f.mirror) return Boolean(got) === Boolean(is) && (!got || Buffer.from(got).equals(is!)) || (really.differed++, same(f, false, `in the real store gives something else for ${name}`)), got;
        same(f, Boolean(got) === Boolean(is) && (!got || Buffer.from(got).equals(is!)) && !f.shut.has(name), `gives something else for ${name}`);
        return got;
      });
    const put = (f: Folder | undefined, name: string, bytes: Uint8Array, bare?: PieceStore) =>
      act(f, [name, bytes], async (f) => {
        if (fault?.kind === "full" && !name.startsWith("key")) throw new StoreError("full", "made up");
        await bare?.put(name, bytes);
        puts(f, name);
        f.set(name, new Uint8Array(bytes), this.now, Boolean(bare));
      });
    const del = (f: Folder | undefined, name: string, bare?: PieceStore) =>
      act(f, undefined, async (f) => {
        if (this.locked && f.bucket && !name.startsWith("key") && f.all.has(name) && this.now - f.all.get(name)!.at < 90 * DAY) throw new StoreError("locked", "made up");
        this.mayGo(f, name);
        await bare?.del(name);
        f.del(name, Boolean(bare));
      });
    const list = (f: Folder | undefined, prefix: string, bare?: PieceStore) =>
      act(f, undefined, async (f) => {
        const real = await bare?.list(prefix);
        if (real && f.mirror) {
          const all = (x: { name: string; size?: number }[]) => x.filter((y) => y.name.startsWith(prefix)).map((y) => `${y.name} ${y.size}`).sort().join("\n");
          if (all(real) !== all(f.entries())) really.differed++, same(f, false, `in the real store lists something else for ${prefix}`);
        }
        const say = (all: Entry[]) => all.filter((x) => x.name.startsWith(prefix)).map((x) => `${x.name} ${x.size} ${Math.round(x.at / 1000)}`).sort().join("\n");
        if (real && !f.mirror) same(f, say(real.filter((x) => !x.name.endsWith("/") && x.name !== "README.txt" && !(x.name.startsWith("p") && !/^place-|\//.test(x.name)))) === say(f.entries().filter((x) => x.name !== "README.txt" && ((dir) => dir === prefix.slice(0, prefix.lastIndexOf("/") + 1) || (prefix.length === 2 && /^(p\/[0-9a-f]{2}|f\/[0-9a-f]{32})\/$/.test(dir) && dir.startsWith(prefix)))(x.name.slice(0, x.name.lastIndexOf("/") + 1)))), `lists other things under ${prefix}`);
        const late = fault?.kind === "late";
        if (late) for (const x of f.old) if (!f.all.has(x.name)) f.touched.add(x.name);
        return (late ? f.old : f.entries()).filter((x) => x.name.startsWith(prefix) && !f.hidden.names.has(x.name));
      });
    const over = (bare: PieceStore, where: Where): PieceStore => {
      if ("bucket" in where) return bare; // it asks `answer`
      const f = () => this.folder(where.root);
      const real = basename(dirname(where.root)) === "disk1" ? bare : undefined;
      return { get: (name) => get(f(), name, real), put: (name, bytes) => put(f(), name, bytes, real), del: (name) => del(f(), name, real), list: (prefix) => list(f(), prefix, real) };
    };
    /** The bucket, as S3 speaks. */
    const answer = async (req: Request): Promise<Response> => {
      const url = new URL(req.url);
      const key = decodeURIComponent(url.pathname.slice(1)).replace(/^bk\/?/, "");
      const cut = key.indexOf("/");
      const at = join(this.root, "bucket", key.slice(0, cut));
      const name = key.slice(cut + 1);
      const xml = (words: string) => new Response(lies() && lie === "half" ? words.slice(0, words.length - 25) : words);
      const it = async (): Promise<Response> => {
        if (url.searchParams.has("list-type")) {
          const [prefix, delimiter, after] = ["prefix", "delimiter", "continuation-token"].map((x) => url.searchParams.get(x) ?? "") as [string, string, string];
          const all: Entry[] = [];
          for (const f of this.folders.values())
            if (f.bucket)
              for (const e of prefix.includes("/") && !prefix.startsWith(`${basename(f.root)}/`) ? [] : await list(f, prefix.includes("/") ? prefix.slice(prefix.indexOf("/") + 1) : "", f.mirror?.bare)) all.push({ ...e, name: `${basename(f.root)}/${e.name}` });
          if (!this.folders.size || !all.length) await act(new Folder(join(this.root, "bucket", "none")), undefined, () => {});
          const names = delimiter ? [...new Set(all.filter((x) => x.name.startsWith(prefix)).map((x) => `${x.name.split("/")[0]}/`))].map((name) => ({ name, at: 0, size: 0 })) : all.filter((x) => x.name.startsWith(prefix));
          names.sort((a, b) => (a.name < b.name ? -1 : 1));
          const round = lies() && lie === "round";
          const some = names.filter((x) => round || x.name > after).slice(0, 200);
          const more = round || (some.length > 0 && some.at(-1) !== names.at(-1));
          return xml(`<ListBucketResult><IsTruncated>${more}</IsTruncated>${more ? `<NextContinuationToken>${round ? "again" : some.at(-1)!.name}</NextContinuationToken>` : ""}${some.map((x) => (delimiter ? `<CommonPrefixes><Prefix>${x.name}</Prefix></CommonPrefixes>` : `<Contents><Key>${x.name}</Key><LastModified>${new Date(x.at).toISOString()}</LastModified><Size>${x.size}</Size></Contents>`)).join("")}</ListBucketResult>`);
        }
        let f = this.folders.get(at);
        if (req.method === "PUT") {
          if (!f) this.folders.set(at, (f = this.newFolder(at)));
          await put(f, name, new Uint8Array(await req.arrayBuffer()), f.mirror?.bare);
          return new Response();
        }
        if (req.method === "DELETE") return await del(f ?? new Folder(at), name, f?.mirror?.bare), new Response(null, { status: 204 });
        const x = await get(f ?? new Folder(at), name, f?.mirror?.bare);
        return x ? new Response(x as Uint8Array<ArrayBuffer>) : new Response("<Error><Code>NoSuchKey</Code></Error>", { status: 404 });
      };
      try {
        const own = await it();
        own.headers.set("date", new Date(this.now).toUTCString()); // its own, which is right
        if (req.method === "GET" && lies() && (lie === "empty" || lie === "page")) return new Response(lie === "page" ? "<html>Sign in to this network</html>" : "");
        return own;
      } catch (e) {
        if (!(e instanceof StoreError)) throw e;
        const [status, code] = ({ unreachable: [503, "SlowDown"], full: [507, "QuotaExceeded"], locked: [409, "ObjectLocked"] } as Record<string, [number, string]>)[e.why] ?? [400, "Other"];
        return new Response(`<Error><Code>${code}</Code></Error>`, { status });
      }
    };
    const store = { fetch: answer, tries: 1, timeoutMs: 600_000 };
    const cloud: Cloud = (path) => {
      for (const f of this.folders.values()) if (f.cloud && (path === (f.path ??= realpathSync(f.root)) || path.startsWith(`${f.path}/`))) return f.says(path.slice(f.path.length + 1));
      return undefined;
    };
    return { share: 1, pieceBytes: PIECE, cloud, places: { home: this.drive ? join(this.root, "person") : "/nonexistent", platform: "linux", env: {}, mounts: "", running: ["dropbox"] }, now: () => this.t, over, store };
  }
  /** Runs one, or kills it: then it never comes back, and only its lock is gone, as with a dead process. */
  private async done<T>(dir: string, fault: Fault | undefined, f: (o: EngineOpts) => Promise<T>): Promise<T | "killed"> {
    this.late = fault?.kind === "late";
    this.went = [];
    this.unput.clear();
    this.wrong = undefined;
    const killed = Promise.withResolvers<"killed">();
    const r = await Promise.race([f(this.job(fault, () => killed.resolve("killed"))), killed.promise]);
    if (r === "killed") this.count("killed"), [join(dir, "backup.lock"), join(dir, "backup-key.lock"), `${dir}.coming.lock`].forEach((x) => rmSync(x, { force: true }));
    if (this.wrong) throw this.wrong;
    return r;
  }

  // ---------- what may be deleted ----------

  private open(f: Folder, name: string, key: BackupKey): { plain?: Buffer; list?: Backup } | undefined {
    let x = f.all.get(name);
    const shut = f.shut.get(name);
    if (shut && this.eyes === "now") return undefined;
    if (this.eyes === "known" && x && !x.bytes.length) {
      const was = f.heals.get(name);
      if (was?.empty && was.v === x.v) x = { ...x, bytes: was.bytes, v: -x.v };
    }
    if (!x) return undefined;
    const as = `${x.v < 0 ? "was " : ""}${key.name.toString("base64")} ${f.id} ${name}`;
    let had = this.plains.get(as);
    if (had?.v !== x.v) {
      had = { v: x.v };
      try {
        if (LIST.test(name)) had.list = openList(key, name, x.bytes);
        else had.plain = unseal(key, name, x.bytes);
      } catch {}
      this.plains.set(as, had);
    }
    return had;
  }
  private good = (f: Folder, name: string, key: BackupKey) => this.open(f, name, key)?.plain;
  /** Every list there that opens with this key, the newest first. */
  private lists(f: Folder, key: BackupKey): { name: string; b: Backup }[] {
    return [...f.all.keys()]
      .filter((n) => LIST.test(n))
      .flatMap((name) => ((b) => (b ? [{ name, b }] : []))(this.open(f, name, key)?.list))
      .sort((a, b) => (a.name < b.name ? 1 : -1));
  }
  /** All that is there of one entry's words, by the name it has there. */
  private under = (f: Folder, entry: string) => [...f.all.keys()].filter((n) => n.startsWith(`f/${entry}/`));
  /** What was forgotten there can't all be read now: then none of what it may be about is brought back before it can, or is lost. */
  private isUnsure = (f: Folder, key: BackupKey) => [...f.all.keys()].some((n) => n.startsWith(FORGETS) && !f.hidden.names.has(n) && (f.shut.has(n) || !this.good(f, n, key)));
  private lineAt = (r: Row) => lineOf(r.seq, r.ts, "partner", "ai_msg");
  /** Its words are there: any of them, as the last ones are found from what is left. */
  private hasWords = (f: Folder, key: BackupKey, r: Row) => !r.starts || (!this.isUnsure(f, key) && this.under(f, entryOf(key, this.lineAt(r))).some((n) => !f.hidden.names.has(n) && this.good(f, n, key)));
  /** Something of its Log can't be read as it lies there. */
  private isHoled = (f: Folder, key: BackupKey, b: Backup) => b.log.parts.some((p) => !this.good(f, p.piece, key));
  /** Nothing of it can, but for places held for what its home had lost. */
  private isBroken = (f: Folder, key: BackupKey, b: Backup) => b.log.parts.every((p) => !this.good(f, p.piece, key) || b.log.holes?.some((x) => x.from <= p.from && x.to >= p.to));
  private isPast(h: Home, f: Folder, name: string): boolean {
    const t = this.truths.get(`${f.id} ${name}`);
    return Boolean(t && t.rows.length <= h.rows.length && t.rows.every((r, i) => (i < t.rows.length - 1 && (r.hole || h.rows[i]!.hole)) || is(h.rows[i]!) === is(r)));
  }
  /** The keeping rule, said once more in other words. */
  /** It put this there itself, or one did whose folder it is a copy of. */
  private isBy = (f: Folder, name: string, h: Home) => [h.id, ...(h.line ?? [])].some((id) => f.by.get(name)?.has(id));
  private mustStay(lists: { name: string; b: Backup }[]): Set<string> {
    const at = (x: { b: Backup }) => Date.parse(x.b.at);
    const stay = new Set<string>(lists[0] ? [lists[0].name] : []);
    // Which clock was wrong nobody knows: what is dated after now neither counts with the rest nor goes for it.
    for (const by of [lists.filter((x) => at(x) <= this.t), lists.filter((x) => at(x) > this.t)].map((x) => x.sort((a, b) => at(a) - at(b))))
      for (const [of, most] of [[(t: number) => `${Math.floor(t / DAY)}`, 7], [(t: number) => `${Math.floor(t / (7 * DAY))}`, 4], [(t: number) => new Date(t).toISOString().slice(0, 7), 6]] as [(t: number) => string, number][])
        [...new Map(by.map((x) => [of(at(x)), x.name]))].slice(-most).forEach(([, name]) => stay.add(name));
    return stay;
  }
  private wrong?: Error;
  private late = false;
  /** Backups cleared by the job that runs now. */
  private went: { name: string; b: Backup }[] = [];
  /** Said when the job ends: what is thrown here would be taken for the place's own trouble. */
  private mayGo(f: Folder, name: string): void {
    const eyes = this.eyes;
    this.eyes = "known";
    try {
      this.shouldGo(f, name);
    } catch (e) {
      this.wrong ??= e as Error;
    }
    this.eyes = eyes;
  }
  private shouldGo(f: Folder, name: string): void {
    // A new place that was thought better of goes again: what was put there under its own key, and nothing else.
    const next = ((p) => (existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as { master: string; mark: string }) : undefined))(join(this.deleting!.home.dir, "backup-next.json"));
    if (next && ![...f.all.keys()].some((n) => LIST.test(n)) && (isKeyOf(idOf(Buffer.from(next.master, "base64")), name) || name === `place-${next.mark}` || name === "README.txt")) return;
    const lock = name.startsWith("key") && f.all.has(name) ? readKeyFile(f.all.get(name)!.bytes)?.lock : undefined; // a drive's own name for one of ours
    must(OURS.test(name) || isKeyOf(idOf(readMaster(this.deleting!.home.dir)!), name) || (lock && isLockOf(readMaster(this.deleting!.home.dir)!, lock)), 3, `deleted ${name}, which isn't ours`);
    if (!f.all.has(name)) return;
    if (name.startsWith("key")) return; // rule 6
    const { home, key } = this.deleting!;
    const lists = this.lists(f, key);
    if (name.startsWith("m/")) {
      must(this.isBy(f, name, home), 3, `deleted ${name}, which it didn't write itself`);
      const x = lists.find((l) => l.name === name) ?? { name, b: this.truths.get(`${f.id} ${name}`)!.first }; // what it kept of its own tells it as well
      f.thinned.add(name);
      const own = (l: { name: string }) => this.isBy(f, l.name, home) || this.went.includes(l as (typeof this.went)[number]);
      // Which ones go was decided before the first of them went.
      const newest = (a: { name: string }, b: { name: string }) => (a.name < b.name ? 1 : -1);
      const all = [...lists, ...(lists.includes(x) ? [] : [x]), ...this.went].filter(own).sort(newest);
      const whole = all.filter((l) => this.went.includes(l) || !this.isHoled(f, key, l.b));
      // One whose damage nobody could know of yet may still have been counted.
      const thought = [...new Set([...f.all.keys(), ...(this.late ? f.old.map((x) => x.name) : [])])].flatMap((n) => (LIST.test(n) ? ((b) => (b ? [{ name: n, b }] : []))(this.open(f, n, key)?.list ?? this.truths.get(`${f.id} ${n}`)?.first) : [])).concat(this.went).filter(own).sort(newest);
      must([all, whole, thought, thought.filter((l) => !f.hidden.names.has(l.name))].some((x) => !this.mustStay(x).has(name)), 3, `deleted the good backup ${name}`);
      this.went.push(x);
      this.count("cleared");
      return;
    }
    must(name.startsWith("f/") || this.isBy(f, name, home), 3, `deleted ${name.slice(0, 12)}, which it didn't write itself`);
    if (!this.good(f, name, key)) return must(!name.startsWith("f/") || this.isBy(f, name, home) || this.under(f, name.split("/")[1]!).some((n) => n !== name && this.good(f, n, key)), 3, `deleted words that can't be read, and nothing stands for them`);
    if (name.startsWith("f/")) {
      must(!name.startsWith(FORGETS) || !this.good(f, name, key), 3, "deleted what was forgotten: it holds for as long as the place is there");
      const entry = name.split("/")[1]!;
      const others = this.under(f, entry).some((n) => n !== name && this.good(f, n, key));
      const digest = [...this.digests].find(([, words]) => this.good(f, name, key)!.includes(JSON.stringify(words).slice(1, -1)))?.[0];
      if (digest) return must(others || this.mayGoTold.has(digest) || this.unput.size, 3, `deleted digest ${digest}, and nothing was forgotten since`);
      // An entry keeps its place with no words in it.
      return must(others || !lists.some(({ b }) => b.words?.some((x) => x[1] === entry)) || this.unput.size, 3, `deleted the last words of entry ${lists.flatMap((x) => x.b.words ?? []).find((x) => x[1] === entry)?.[0]}`);
    }
    for (const [path, all] of home.owed) for (const o of all) must(o.part?.f !== f.id || !o.part.pieces.includes(name) || !o.part.pieces.every((p) => this.good(f, p, key)), 3, `deleted a piece of ${path}, which this home came back without (${o.in})`);
    for (const h of this.lostHere(home, f, key)) must(!h.in.includes(name) || h.in.some((n) => n !== name && f.all.has(n)), 3, `deleted the last piece that has entry ${h.seq}, which this home lost`);
    const of = lists.find(({ name: l, b }) => allOf(b).includes(name) && !this.unput.has(l)); // the place said it had the new one
    must(!of, 3, `deleted a piece that ${of?.name} needs`);
    if (this.unput.size) f.touched.add(name);
    // One that can't be seen or read these days needs it. Its own it knows by heart; of another's it can know nothing, and one way is left for it to go:
    // it put the very same there itself while the first was still on its way (backup.md "Known limits").
    for (const n of [...[...f.heals.keys()].filter((n) => !f.all.has(n)), ...f.hidden.names, ...f.shut.keys()]) {
      const b = LIST.test(n) ? (this.open(f, n, key)?.list ?? this.truths.get(`${f.id} ${n}`)?.first) : undefined;
      if (!b || !allOf(b).includes(name)) continue;
      must(!this.isBy(f, n, home), 3, `deleted a piece that ${n} needs, which it wrote itself and can't see just now`);
      f.touched.add(name), this.count("needed unseen");
    }
  }

  /** The place this home's backups go to gives all it is made of, just now. */
  private had(h: Home, path: string, o: Owed): boolean {
    const [f, key] = [this.at(h), this.keyOf(h)];
    if (!f || !key || o.part?.f !== f.id || this.walls.has(f.root)) return false;
    const e = readLeft(h.dir)?.files.find((x) => x.path === path && this.same(o, x.part));
    return Boolean(e?.part && e.in === readConfig(h.dir)!.on!.mark && e.part.pieces.every((x) => !f.hidden.names.has(x) && !f.shut.has(x) && this.good(f, x, key)));
  }
  private same = (o: Owed, part: { pieces: string[] } | undefined) => o.part?.pieces.join() === part?.pieces.join();
  private onDisk = (h: Home, path: string) => (existsSync(join(h.dir, path)) ? readFileSync(join(h.dir, path)) : undefined);
  /** One night made then had the file so. */
  private wasSo = (path: string, at: string | undefined, bytes: Buffer) => Boolean(at && this.nights.get(at)?.some((t) => t.files.get(path)?.equals(bytes) || t.maybe?.get(path)?.some((x) => x?.equals(bytes))));
  /** All that lies in the folder for what found its own place taken. */
  private lying = (h: Home) => (existsSync(join(h.dir, FROM)) ? readdirSync(join(h.dir, FROM), { recursive: true, withFileTypes: true }) : []).filter((x) => x.isFile()).map((x) => relative(h.dir, join(x.parentPath, x.name)));
  /** What Try again brought is what the person had: in its own place, or in the folder beside. */
  private returned(h: Home): void {
    const l = readLeft(h.dir);
    for (const [path, all] of [...h.owed]) {
      const still = all.filter((o) => l?.files.some((x) => x.path === path && this.same(o, x.part)));
      if (still.length) h.owed.set(path, still);
      else h.owed.delete(path);
      if (!MINE.test(path) || path === LINK) continue; // every home has its own of the others
      const [as, dot] = [path.startsWith(FROM) ? path : `${FROM}/${path}`, extname(path)];
      const from = as.slice(0, as.length - dot.length);
      const there = [path, ...this.lying(h).filter((x) => x === as || (x.startsWith(`${from} (`) && x.endsWith(`)${dot}`)))];
      for (const o of all) {
        const by = there.filter((x) => this.right(o, this.onDisk(h, x)));
        if (still.includes(o)) continue;
        for (const x of by) if (!h.files.has(x)) h.files.set(x, this.onDisk(h, x)!), this.sameTimes(path, x, h.files.get(x)!), this.count(x === path ? "back later" : "beside");
        must(by.length, 2, `${path} didn't come back, is not here, and isn't said any more`);
      }
    }
    this.sameFolder(h);
  }
  /** Of the person's files there are exactly those they have. */
  private sameFolder(h: Home): void {
    for (const [path, bytes] of h.files) must(this.onDisk(h, path)?.equals(bytes), 3, `${path} was the person's, and was written over or deleted`);
    for (const d of DIRS) for (const x of existsSync(join(h.dir, d)) ? readdirSync(join(h.dir, d)) : []) must(h.files.has(`${d}/${x}`) || `${d}/${x}` === LINK || this.busied.has(`${d}/${x}`), 3, `${d}/${x} is there, and the person had deleted it, or never had it`);
    this.busied.clear();
  }
  private readonly busied = new Set<string>();
  private right = (o: Owed, is: Buffer | undefined) => Boolean(is && (o.torn || [o.bytes, ...(o.or ?? [])].some((x) => x.equals(is))));

  /** The entries this home lost that the place it goes to has, and the pieces that do, as its record names them. */
  private lostHere(h: Home, f: Folder, key: BackupKey): { seq: number; in: string[] }[] {
    const mark = readConfig(h.dir)?.on?.mark;
    const parts = (readLeft(h.dir)?.missing ?? []).flatMap((m) => m.parts ?? []).filter((p) => p.in === mark);
    if (!parts.length || this.at(h) !== f) return [];
    const has = parts.flatMap((p) => {
      const plain = f.hidden.names.has(p.piece) ? undefined : this.good(f, p.piece, key);
      const rows = plain?.toString("utf8").split("\n").map((x) => JSON.parse(x) as unknown[]).filter((x) => x[5] !== MISSING) ?? [];
      return rows.map(([seq, ts]) => ({ piece: p.piece, row: { seq, ts, text: "", ...(this.first.has(`${seq} ${ts}`) ? { starts: this.first.get(`${seq} ${ts}`)! } : {}) } as Row }));
    });
    return h.rows.flatMap((r) => {
      const its = r.hole ? has.filter((x) => x.row.seq === r.seq && this.hasWords(f, key, x.row)) : [];
      return its.length ? [{ seq: r.seq, in: [...new Set(its.map((x) => x.piece))] }] : [];
    });
  }
  private inLog(h: Home): { rows: Row[]; told: Map<string, string> } {
    const db = new Database(join(h.dir, "ducter.db"));
    const is = { rows: (db.query(ALL).all() as Raw[]).map(rowOf), told: digestsIn(db) };
    db.close();
    return is;
  }
  /** Words came in, or something was forgotten once more: what is here now is what had been there, without anything that was forgotten here or in its place. */
  private filled(h: Home): void {
    const { rows, told } = this.inLog(h);
    const f = this.at(h);
    must(rows.length === h.rows.length, 1, `${rows.length} entries are here now, of ${h.rows.length}`);
    for (const r of rows) {
      const was = h.rows[r.seq - 1]!;
      if (was.hole && !r.hole) {
        must(this.ever.get(r.seq)?.get(r.ts) === r.text && Boolean(r.starts) === this.first.has(is(r)), 1, `entry ${r.seq} was put back, and it never was that`);
        this.count("put back");
      } else must(is(r) === is(was) && r.text === was.text && Boolean(r.hole) === Boolean(was.hole), 1, `entry ${r.seq} is another now`);
      if (!r.starts) continue;
      // What another way of it forgot meanwhile, of what was here before, the next night says (`flaws.here`).
      must(!r.starts.some((x) => h.forgot.has(x) || (was.hole && f && this.knownAt(f).has(x) && !this.dim(f))), 4, `entry ${r.seq} has what was forgotten`);
      const had = was.starts ?? this.first.get(is(r)) ?? [];
      must(isLess(r.starts, had), 4, `entry ${r.seq} says again what was forgotten here`);
      this.lost(r, had);
      for (const x of had) if (!r.starts.includes(x)) h.forgot.add(x);
      h.rows[r.seq - 1] = r;
    }
    for (const r of rows) if (r.hole === undefined && h.rows[r.seq - 1]!.hole) h.rows[r.seq - 1] = r;
    for (const [id, words] of h.told) if (!told.has(id)) must(this.mayGoTold.has(id), 1, `digest ${id} is gone, and nothing was forgotten since`), h.told.delete(id);
    for (const [id, words] of told) must(h.told.get(id) === words && ![...h.forgot].some((x) => words.includes(`${x}.`)), 4, `digest ${id} tells of what was forgotten`);
  }
  /** What says what was forgotten there can't all be had. */
  private dim = (f: Folder) => [...f.touched, ...f.hidden.names, ...f.shut.keys()].some((n) => n.startsWith("f/"));
  /** "Try again", and the start that puts in what it found. */
  private async again(h: Home, r: number, fault?: Fault, at?: number): Promise<void> {
    const [f, key] = [this.at(h), this.keyOf(h)];
    this.off = h.off;
    if (!f || !key || readKey(h.dir) === "shut") return;
    this.eyes = "now";
    const files = [...h.owed].flatMap(([path, all]) => all.filter((o) => this.had(h, path, o)).map((o) => ({ path, o })));
    const holes = this.lostHere(h, f, key).map((x) => x.seq);
    const down = this.down(f);
    this.eyes = "all";
    const unsure = [...f.all.keys()].some((n) => n.startsWith(FORGETS) && (f.hidden.names.has(n) || f.shut.has(n) || !this.good(f, n, key)));
    const [record, there] = [readFileSync(join(h.dir, "left-out.json"), { flag: "a+" }).toString(), [...f.all].map(([n, x]) => `${n} ${x.v}`).join()];
    const forget = () => { for (const x of this.forget(h, r)) h.forgot.add(x); };
    if (at) this.busy = { at, go: forget };
    const is = await this.done(h.dir, fault, (o) => tryAgain(h.dir, o));
    this.busy = undefined;
    if (at === 0) forget();
    must([...f.all].map(([n, x]) => `${n} ${x.v}`).join() === there, 3, "Try again wrote to the place");
    must(readFileSync(join(h.dir, "left-out.json"), "utf8") === record, 3, "Try again changed the home while Ducter runs");
    if (is !== "killed" && !is.ok) must(WHYS.includes(is.why) && !readAgain(h.dir) && (fault || down || f.shut.size || f.hidden.names.size || (is.why === "not_there" && this.isOther(h, f))), 5, `Try again ended with ${is.why}, and nothing was in its way`);
    if (is === "killed") must(!readAgain(h.dir), 5, "half of what is to come waits to be put in");
    settleAgain(h.dir);
    this.filled(h);
    this.returned(h);
    if (is === "killed" || !is.ok) return;
    this.count("tried again");
    if (fault) return;
    for (const { path, o } of files) must(!h.owed.get(path)?.includes(o), 2, `the place has ${path}, and Try again didn't bring it`);
    for (const seq of unsure ? [] : holes) must(!h.rows[seq - 1]!.hole, 2, `the place has entry ${seq}, and Try again didn't bring it`);
    if (files.length || holes.length) this.count("came by trying again");
  }
  /** What an entry doesn't have any more somebody forgot, that or another part of it: two who forgot apart lose all of it. */
  private lost(r: Row, had: string[]): void {
    const gone = had.filter((x) => !r.starts?.includes(x));
    // What nobody can read any more may have been about everything.
    if ([...this.folders.values()].some((f) => [...f.touched].some((n) => n.startsWith(FORGETS)))) return;
    must(gone.every((x) => this.everForgot.has(x)) || (!r.starts?.length && this.slow.has(is(r))) || (!r.starts?.length && (this.first.get(is(r)) ?? []).some((x) => this.everForgot.has(x))), 1, `entry ${r.seq} lacks ${gone}, which nobody forgot`);
  }

  // ---------- after each step ----------

  private keyOf = (h: Home) => ((m) => (m && this.keyIsHere(h) ? keyFrom(m) : undefined))(readMaster(h.dir));
  private at = (h: Home) => ((w) => (w ? this.folder(this.rootOf(w)) : undefined))(readConfig(h.dir)?.on?.where);
  private keyFiles = (f: Folder) => [...f.all].flatMap(([n, x]) => (n.startsWith("key") && !(this.eyes === "now" && f.shut.has(n)) ? (readKeyFile(x.bytes) ?? []) : []));
  private opens(f: Folder, words: string): boolean {
    return this.keyFiles(f).some((k) => this.fitsLock(k, words));
  }
  private fitsLock(k: Parameters<typeof openLock>[0], words: string): boolean {
    const as = `${words} ${JSON.stringify(k)}`;
    if (!this.tried.has(as)) this.tried.set(as, Boolean(openLock(k, words))), this.tried.get(as) && this.tags.set(words, tagOf(k.lock));
    return this.tried.get(as)!;
  }
  /** Of this home's key, by its name or by its key files' names. */
  private isMine = (f: Folder, h: Home) => ((m) => Boolean(m && (basename(f.root).endsWith(wordsOf(idOf(m))) || [...f.all.keys()].some((n) => isKeyOf(idOf(m), n)))))(readMaster(h.dir));
  /** What the person has for it, while it opens it. */
  private passOf = (f: Folder) => ((words) => (words && this.opens(f, words) ? words : undefined))(this.passwords.get(f.id));

  private sameWords(name: string, was: Row, got: Row): void {
    must(got.text === was.text || was.hole, 1, `${name}: entry ${was.seq} says "${got.text.slice(0, 30)}" instead of "${was.text.slice(0, 30)}"`);
    if (was.hole || !was.starts) return;
    must(got.starts && isLess(got.starts, this.first.get(is(was))!), 1, `${name}: entry ${was.seq} is another`);
    this.lost(got, this.first.get(is(was))!);
  }
  private sameLog(f: Folder, name: string, b: Backup, key: BackupKey): void {
    const { rows } = this.truths.get(`${f.id} ${name}`)!;
    let i = 0;
    for (const p of b.log.parts) {
      const plain = this.good(f, p.piece, key);
      if (!plain) {
        i = p.to; // what comes back of it is looked at where it is brought back
        continue;
      }
      for (const line of plain.toString("utf8").split("\n")) {
        const got = JSON.parse(line) as unknown[];
        const was = rows[i++];
        must(was && got[0] === was.seq && (got[1] === was.ts || (was.hole && (got[5] === "missing" || this.ever.get(was.seq)?.has(got[1] as string)))), 1, `${name}: another entry where ${was?.seq} was`);
        must((got[6] === "") === (this.first.has(is(was)) && got[5] === "ai_msg"), 4, `${name}: entry ${was.seq} is ${got[6] ? "in a piece of the Log, and it can be forgotten" : "empty"}`);
        if (got[6]) this.sameWords(name, was, rowOf({ seq: was.seq, ts: was.ts, kind: got[5] as string, body: got[6] as string }));
      }
    }
    must(i === rows.length && b.log.events === i, 1, `${name}: ${i} entries of ${rows.length}`);
  }
  /** The files a backup has are those of its night; what it is without was hurt, or couldn't be read. `said`: what it says it lacks. */
  private sameFiles(f: Folder, name: string, has: Map<string, Buffer | undefined>, said: Set<string>): void {
    const t = this.truths.get(`${f.id} ${name}`)!;
    for (const [path, bytes] of t.files) {
      const got = has.get(path);
      if (got?.equals(bytes)) continue;
      const maybe = t.maybe?.get(path);
      if (maybe && (got ? maybe.some((x) => x?.equals(got)) : maybe.includes(undefined) || said.has(path))) continue;
      const its = got && t.first.skipped?.includes(path) ? t.first.files.find((x) => x.path === path) : undefined;
      if (its?.torn) continue; // in parts of several moments, and that is said
      if (its?.asOf && t.before.get(path)?.some((x) => x.equals(got!))) continue; // written to all the while: as it last was, and that is said
      // One that hadn't changed isn't read at all, and then is like any other.
      const unread = t.unread.has(path) && said.has(path);
      // There, and it can't be read just now: that it is missing is said by whoever counts them.
      if (!got && this.eyes === "now" && t.first.files.find((x) => x.path === path)?.pieces.some((p) => f.shut.has(p) || f.hidden.names.has(p))) continue;
      if (got) must(unread && t.before.get(path)?.some((x) => x.equals(got)), 1, `${name}: ${path} isn't what it was`);
      else if (!unread) must(t.first.files.find((x) => x.path === path)?.pieces.some((p) => f.touched.has(p)), t.unread.has(path) ? 2 : 1, `${name}: ${path} is missing without a word, and nothing had happened to it`);
    }
    for (const path of has.keys()) if (MINE.test(path)) must(t.files.has(path) || t.maybe?.has(path), 1, `${name}: ${path} wasn't there that night`);
  }

  /** Once all of it was forgotten, what is dated after now counts as said before: nobody can tell. */
  private undated(): void {
    const now = new Date(this.now + Math.min(0, this.home.off)).toISOString();
    if (this.untils.length)
      for (const [as, starts] of this.first)
        if (as.slice(as.indexOf(" ") + 1) > now) this.allGone.length && this.slow.add(as), this.mayGoTold.add(`S${/start-(\d+)-/.exec(starts[0]!)![1]}`);
  }
  /** Everything that must hold now. `clean`: this home's night went through with nothing in its way. */
  check(clean = false): void {
    this.undated();
    for (const f of this.folders.values()) this.inCloud(f);
    for (const f of this.folders.values()) for (const [name, bytes] of f.strangers) must(f.all.get(name)?.bytes === bytes, 3, `${name} isn't ours, and was changed or deleted`);
    this.inSky();
    for (const h of [this.home, this.other]) if (h) this.checkPlace(h, clean && h === this.home);
    for (const f of this.folders.values()) must(!this.passwords.has(f.id) || f.out || this.opens(f, this.passwords.get(f.id)!), 6, "the passphrase the person has written down opens nothing any more");
  }
  /** Whoever comes back from what is in the cloud by now gets in, and loses nothing to what is still on its way. */
  private inCloud(f: Folder): void {
    if (!f.cloud) return;
    const { all, had } = f.cloud;
    const keys = [...all].flatMap(([n, x]) => (n.startsWith("key-") && !this.forged.has(n) ? (readKeyFile(x) ?? []) : []));
    must(![...had].some((n) => n.startsWith("key-") && !this.forged.has(n) && !all.has(n)) || !this.passwords.has(f.id) /* a set-up that was undone */ || f.touched.size || f.out || this.olds.some((w) => keys.some((k) => openLock(k, w))), 7, "in the cloud key files were taken away, and none that a passphrase opens is there");
    const h = [this.home, this.ghost].find((x) => x && this.at(x) === f), key = h && this.keyOf(h);
    if (key)
      for (const [name, bytes] of all) {
        if (!LIST.test(name) || !f.all.has(name) || f.touched.has(name)) continue;
        let b: Backup;
        try {
          b = openList(key, name, bytes);
        } catch {
          continue;
        }
        for (const p of b.log.parts) must(all.has(p.piece) || !had.has(p.piece) || f.touched.has(p.piece), 7, `in the cloud ${name} names a piece that is gone there, and what stands for it is still on its way`);
      }
  }
  /** What whoever only has the cloud comes back to, and what the page says of it. */
  private readonly skyLists = new WeakMap<Uint8Array, Backup | undefined>();
  private inSky(): void {
    const h = this.home;
    const [f, key] = [this.at(h), this.keyOf(h)];
    if (!f?.cloud || !key) return;
    const { all } = f.cloud;
    const opens = [...all].some(([n, x]) => n.startsWith("key-") && !this.forged.has(n) && ((k) => k && this.olds.some((w) => this.fitsLock(k, w)))(readKeyFile(x)));
    const lists = [...all.keys()].filter((n) => LIST.test(n)).sort().reverse().flatMap((name) => {
      const bytes = all.get(name)!;
      if (!this.skyLists.has(bytes))
        try {
          this.skyLists.set(bytes, openList(key, name, bytes));
        } catch {
          this.skyLists.set(bytes, undefined);
        }
      const b = this.skyLists.get(bytes);
      return b ? [{ name, b }] : [];
    });
    const words = new Set([...all.keys()].flatMap((n) => (n.startsWith("f/") ? [n.split("/")[1]!] : [])));
    // Of one that something was forgotten in, the rest is there: only where nobody could see what left may it still be on its way. One nothing is left of is gone.
    const part = new Set(h.rows.filter((r) => this.slow.has(is(r)) || ((f.blind || !r.starts?.length) && this.first.get(is(r))?.some((x) => this.everForgot.has(x)))).map((r) => r.seq));
    const there = ([seq, e]: [number, string]) => words.has(e) || part.has(seq);
    const good = lists.filter(({ b }) => allOf(b).every((p) => all.has(p)) && (b.words ?? []).every(there));
    const hurt = f.touched.size || f.split || f.out;
    if (opens && good.length) f.safe = true, this.count("whole in the cloud");
    else if (f.safe && !hurt) must(false, 8, `the cloud had a whole backup and has none now (${good.length} of ${lists.length} whole, ${opens ? "it opens" : "nothing opens it"})`);
    const says = standing(h.dir, readStatus(h.dir), readConfig(h.dir), this.t);
    if (!says.last || !says.up || says.up.at === "unseen" || hurt || this.odd) return;
    this.count(`the page says ${says.up.at}`);
    const lacks = (x: { b: Backup } | undefined) => (x ? [...allOf(x.b).filter((p) => !all.has(p)), ...(x.b.words ?? []).filter((e) => !there(e)).map(([seq, e]) => `entry ${seq}, here ${this.under(f, e)}`)].slice(0, 4).join(", ") : "itself");
    if (says.trouble) this.count("the page says that it doesn't go up");
    must(opens && good.some(({ b }) => b.at >= says.last!.at), 8, `the page says that the one of ${says.last.at} has left this computer, and the newest whole one in the cloud is of ${good[0]?.b.at} (${opens ? "it opens" : "nothing opens it"}; of that one there lacks ${lacks(lists.find((x) => x.b.at === says.last!.at))})`);
  }
  private checkPlace(h: Home, clean: boolean): void {
    const [f, key] = [this.at(h), this.keyOf(h)];
    if (!f || !key) return;
    const hurt = new Set<string>();
    const hurtBy = (name: string, why: string) => (must(f.touched.has(name), 1, `${why}, and nothing had happened to it`), hurt.add(name));
    const lists = this.lists(f, key);
    for (const name of f.all.keys()) if (LIST.test(name) && !lists.some((x) => x.name === name)) hurtBy(name, `${name} doesn't open`);
    for (const { name, b } of lists) {
      const all = [...allOf(b), ...[...f.all.keys()].filter((n) => n.startsWith(FORGETS)), ...(b.words ?? []).flatMap(([seq, e]) => ((x) => (x.length ? x : (must([...f.touched].some((n) => n.startsWith(`f/${e}/`)), 1, `${name} has no words for entry ${seq}, and nothing had happened to them`), [])))(this.under(f, e)))];
      for (const p of all) if (!this.good(f, p, key)) hurtBy(p, `${name} names ${p.slice(0, 10)}, which isn't there or doesn't open`);
      const sig = [name, ...all].map((p) => f.all.get(p)?.v ?? 0).join();
      if (this.checked.get(`${f.id} ${name}`) === sig || this.isBroken(f, key, b)) continue;
      must(this.truths.has(`${f.id} ${name}`), 1, `${name} came from nowhere`);
      this.sameLog(f, name, b, key);
      must(!f.real || !lstatSync(join(this.home.dir, NEAR), { throwIfNoEntry: false })?.isSymbolicLink() || !b.files.some((x) => x.path.startsWith(`${NEAR}/${basename(f.root)}/`)), 5, `${name} has the backups themselves in it`);
      const files = new Map(b.files.map((x) => [x.path, x.pieces.every((p) => this.good(f, p, key)) ? Buffer.concat(x.pieces.map((p) => this.good(f, p, key)!)) : undefined]));
      this.sameFiles(f, name, files, new Set(b.skipped));
      const t0 = this.truths.get(`${f.id} ${name}`)!;
      for (const [path, all] of t0.owed) for (const o of all) must(b.left?.files.some((x) => x.path === path && this.same(o, x.part)), 2, `${name} was made without ${path}, which its home had come back without, and doesn't say so`);
      this.checked.set(`${f.id} ${name}`, sig);
    }
    // The one record: what every screen says of it comes from there.
    if (h === this.home) this.toldRight(h, clean);
    if (!clean) return;
    const day = Math.floor(this.now / DAY);
    const passed = this.lastDay ? Math.min(2, Math.max(0, day - this.lastDay)) : 0;
    this.lastDay = day;
    const older = (of: Map<string, number>, now: Set<string>) => {
      for (const x of [...of.keys()]) if (!now.has(x)) of.delete(x);
      for (const x of now) of.set(x, of.has(x) ? of.get(x)! + passed : 0);
    };
    // Known within the days the page says: by then it is mended, or the backup is without it and says so.
    const closed = new Set([...f.shut.keys()].filter((n) => lists.some(({ name, b }) => n === name || allOf(b).includes(n) || b.words?.some((x) => n.startsWith(`f/${x[1]}/`))) || LIST.test(n) || n.startsWith(FORGETS)));
    older(this.ages, new Set([...hurt, ...closed]));
    const says = flawsOf(readStatus(h.dir), this.t);
    must(!says?.unread, 2, `reading back hasn't been finished since ${says?.unread}, and only single things there are in trouble`);
    const some = (x: { n: number; some: string[] } | undefined) => x?.some.concat(x.n > x.some.length ? ["*"] : []) ?? [];
    for (const at of [...(says?.gone ?? []), ...(says?.again?.backups ?? [])]) this.told.add(`day ${at}`);
    for (const x of [...some(says?.lost), ...some(says?.again?.files)]) this.told.add(`file ${x}`);
    for (const at of says?.gone ?? []) must([...this.truths].some(([as, t]) => as.startsWith(`${f.id} `) && t.first.at === at && ((n) => f.thinned.has(n) || f.hidden.names.has(n) || [n, ...allOf(t.first), ...allOf(lists.find((x) => x.name === n)?.b ?? t.first)].some((x) => f.touched.has(x) || f.shut.has(x) || f.hidden.names.has(x)) || [...f.touched, ...f.shut.keys(), ...f.hidden.names].some((x) => x.startsWith("f/") && !x.includes("/d-") && t.first.words?.some((w) => x.startsWith(`f/${w[1]}/`))))(as.slice(f.id.length + 1))) || ![...this.truths].some(([as, t]) => as.startsWith(`${f.id} `) && t.first.at === at && f.all.has(as.slice(f.id.length + 1))), 2, `the backup of ${at} is said to be gone, and nothing happened to it`);
    if (says?.newer && h === this.home) for (const n of [...h.unseen]) if (lists.some((x) => x.name === n) && !f.hidden.names.has(n)) h.unseen.delete(n);
    if (h === this.home) {
      older(this.turnedUp, new Set([...h.unseen].filter((n) => lists.some((x) => x.name === n) && !f.hidden.names.has(n) && !f.shut.has(n))));
      for (const [n, age] of this.turnedUp) must(age <= 5 || this.odd, 2, `${n} is newer than what this home came back from, turned up ${age} days ago, and that isn't said`);
    }
    const told = new Set(flawsOf(readStatus(h.dir), this.t)?.gone);
    for (const [at, age] of f.pruned) {
      f.pruned.set(at, age + passed);
      // Put back from this side, it is a backup like the others, and goes when its time comes.
      if (told.has(at) || age > 25 || lists.some((x) => x.b.at === at)) f.pruned.delete(at);
      else must(age < 6, 2, `the backup of ${at} was deleted by somebody ${age} days ago, and that isn't said`);
    }
    for (const [name, age] of this.ages) must(age <= SAID_DAYS || this.said(f, name, lists), 2, `${name.slice(0, 12)} has been bad for ${age} days of good nights, and nothing is said of it or done`);
    // A passphrase that was replaced.
    const alone = ![this.woke ? this.ghost : undefined, this.other].some((x) => x && this.at(x) === f);
    older(this.stale, new Set(alone && h.words ? [...(h.replaced ?? [])].filter((x) => x !== h.words && this.opens(f, x)) : []));
    // Its nights count from when the new one was seen to have left; while that isn't so for long, it is said.
    if (f.cloud && flawsOf(readStatus(h.dir), this.t)?.opens) for (const x of this.stale.keys()) this.stale.set(x, 0);
    for (const [x, age] of this.stale) must(age <= (f.cloud ? 20 : 3) || readConfig(h.dir)?.ways.fresh || flawsOf(readStatus(h.dir), this.t)?.opens || [...f.shut.keys()].some((n) => n.startsWith("key")) || this.odd, 6, `a passphrase that was replaced ${age} days ago still opens it, unsaid: the ${this.olds.indexOf(x) + 1}. of ${this.olds.length}`);
    // Forgotten words: whoever wrote them, nothing there has them. Those that are here all the same are said.
    const left = new Set<string>();
    for (const x of h.forgot) this.knownAt(f).add(x);
    if (!this.dim(f)) {
      const { here } = flawsOf(readStatus(h.dir), this.t) ?? {};
      const again = h.rows.filter((r) => r.starts?.some((x) => this.knownAt(f).has(x)));
      const may = h.rows.some((r) => r.starts?.some((x) => this.everForgot.has(x)) || this.slow.has(is(r))) || [...h.told.keys()].some((x) => this.mayGoTold.has(x));
      must(again.length ? here && here.n >= again.length : !here || may, 4, `${again.length} entries here have what was forgotten, and ${here?.n ?? 0} are said`);
      if (here && (h.rows.length + this.n) % 3) {
        forgetHere(h.dir, (again) => ((log) => (log.forget!({ again }), log.close()))(this.log(h)));
        this.filled(h);
        must(!readStatus(h.dir).flaws?.here && !h.rows.some((r) => r.starts?.some((x) => this.knownAt(f).has(x))), 4, "the person said to forget it once more, and it is here");
        this.count("forgotten once more");
      }
    }
    for (const name of f.all.keys()) {
      const plain = !f.hidden.names.has(name) && /^[pf]\//.test(name) && this.good(f, name, key)?.toString("latin1");
      if (!plain) continue;
      if (name.startsWith("p/")) must(!/made-up-start-\d/.test(plain), 4, `${name} has words in it that can be forgotten`);
      else for (const [x] of plain.matchAll(/made-up-start-\d+-\d/g)) if (this.knownAt(f).has(x)) left.add(x);
    }
    older(this.words, left);
    for (const [w, age] of this.words) {
      must(hurt.size || f.shut.size || this.wasHurt || age > 7 || readStatus(h.dir).flaws?.kept, 4, `${w} was forgotten, and the place still has it after a good night`);
      must(age <= 7 || flawsOf(readStatus(h.dir), this.t)?.kept, 4, `${w} was forgotten ${age} days ago, and the place still has it, unsaid`);
    }
    this.wasHurt = hurt.size > 0;
  }
  /** What can't come any more is said for a month. */
  private unsaid = (l: ReturnType<typeof readLeft>) => new Set((l?.files ?? []).filter((x) => x.part || !(this.t - Date.parse(l!.since!) >= 30 * DAY)).map((x) => x.path)).size;
  /** What the person is told of what isn't here, or isn't right, against what is so. */
  private toldRight(h: Home, clean: boolean): void {
    const [left, holes] = [readLeft(h.dir), h.rows.filter((r) => r.hole).length];
    const on = readConfig(h.dir)?.on?.mark;
    const key = readMaster(h.dir);
    const view = leftView(h.dir, { ...(on ? { mark: on } : {}), ...(key ? { key: idOf(key) } : {}) }, this.t);
    const no = new Set(left?.files.map((x) => x.path));
    must((view.without?.n ?? 0) === this.unsaid(left), 2, "the screens count otherwise than the record");
    for (const [path, all] of h.owed) for (const o of all) must(left?.files.some((x) => x.path === path && this.same(o, x.part)), 2, `${path} didn't come back, and that isn't said`);
    if (clean) for (const path of no) must(path === TABLES || path.startsWith(NEAR) || !MINE.test(path) || h.owed.has(path), 2, `${path} is said to be missing, and it isn't`);
    // A power cut can take the places that were held for them as well: the next night's word is right again.
    must(((n) => (clean ? n === holes : n >= holes))((view.missing ?? []).reduce((n, m) => n + m.entries, 0)), 2, `${holes} entries are missing, and ${JSON.stringify(view.missing)} is said`);
    const lies = this.lying(h);
    must((view.came?.n ?? 0) === lies.length && (view.came?.some ?? []).every((x) => lies.includes(x.path)), 2, `${lies.length} files lie in the folder beside, and ${view.came?.n ?? 0} are said`);
    must(!view.whole || (!no.size && !left?.older?.length && !h.owed.size && !holes && !lies.length), 2, "everything is said to be here, and it isn't");
    const elsewhere = new Set([...(left?.files ?? []).map((x) => x.in), ...(left?.missing ?? []).flatMap((m) => m.parts?.map((p) => p.in) ?? [])].filter((m) => m && m !== on));
    must((view.in?.length ?? 0) + (view.old?.length ?? 0) === elsewhere.size, 2, "what is still to come is in another place, and that isn't said");
  }
  /** What a home brought back from this one is to be told, thing by thing, against what it is told. */
  private toldBack(name: string, t: Truth, dir: string, files: Map<string, Buffer>, tables: boolean, odd: string[] = []): { no: Set<string>; old: Set<string> } {
    const [no, old, either] = [new Set(odd), new Set<string>(), new Set<string>()];
    for (const path of new Set([...t.files.keys(), ...(t.maybe?.keys() ?? [])])) {
      const [got, maybe] = [files.get(path), t.maybe?.get(path)];
      if (!got) (maybe?.includes(undefined) ? either : no).add(path);
      else if (!got.equals(t.files.get(path) ?? Buffer.of()) && !maybe?.some((x) => x?.equals(got))) old.add(path);
      if (t.unread.has(path)) either.add(path); // whether one that can't be read had changed, nobody knows
      if (t.first.files.some((x) => x.path === path && "torn" in x)) either.add(path);
    }
    for (const path of t.owed.keys()) if (!path.startsWith(NEAR)) no.add(path);
    if (t.first.skipped?.includes(LINK)) no.add(LINK);
    // A home's own few: the name of the computer it was on is another's.
    for (const { path } of t.first.files) if (!MINE.test(path) && !path.startsWith(NEAR) && (!existsSync(join(dir, path)) || readLeft(dir)!.files.some((x) => x.path === path))) (path === "device-name" ? either : no).add(path); // some are made anew at once
    const l = readLeft(dir)!;
    // Once a home came back with an older one of it, its backups say so for as long as they have that file.
    for (const path of t.older) either.add(path);
    const words = { no: new Set(l.files.map((x) => x.path).filter((x) => !x.startsWith(NEAR))), old: new Map((l.older ?? []).map((x) => [x.path, x])) };
    for (const path of t.older) if (path !== TABLES && files.has(path)) must(words.old.has(path) || words.no.has(path), 2, `${name}: its home had ${path} only as it was once, and that isn't said any more`);
    must((tables ? !words.old.has(TABLES) && !words.no.has(TABLES) : words.old.has(TABLES) || words.no.has(TABLES)) || t.older.includes(TABLES) || t.owed.has(TABLES), 2, `${name}: its small tables are ${tables ? "there, and said not to be" : "not there, and that isn't said"}`);
    words.old.delete(TABLES), words.no.delete(TABLES), no.delete(TABLES), either.delete(TABLES);
    for (const [what, is, said] of [["missing", no, words.no], ["older", old, words.old]] as const) {
      for (const p of is) must(said.has(p) || either.has(p), 2, `${name} came back with ${p} ${what}, and that isn't said`);
      for (const p of said.keys()) must(is.has(p) || either.has(p) || (what === "older" && no.has(p)), 2, `${name}: ${p} is said to be ${what}, and it isn't`);
    }
    for (const [path, x] of words.old) if (!x.torn && files.has(path) && !either.has(path)) must(this.wasSo(path, x.at, files.get(path)!), 2, `${name}: ${path} is said to be of ${x.at}, and it isn't`);
    // Of what could be either, it is what it is said to be.
    for (const p of either) if (words.no.has(p)) no.add(p);
      else if (words.old.has(p)) old.add(p);
    const view = leftView(dir, undefined, this.t);
    must((view.without?.n ?? 0) === new Set(l.files.map((x) => x.path)).size && (view.older?.n ?? 0) === (l.older?.length ?? 0), 2, "the screens count otherwise than the record");
    must(!view.whole || (!no.size && !old.size && tables), 2, `${name} is said to have come back whole`);
    return { no, old };
  }
  /** Said of this very thing: the day of a backup it belongs to, the file it is of, or that a list there is another's. */
  private said(f: Folder, name: string, lists: { name: string; b: Backup }[]): boolean {
    const day = (at: number) => [...this.told].some((x) => x.startsWith("day ") && Math.abs(Date.parse(x.slice(4)) - at) < DAY / 2);
    if (LIST.test(name)) {
      const at = this.truths.get(`${f.id} ${name}`)?.first.at;
      return day(at ? Date.parse(at) : f.all.get(name)!.at);
    }
    const file = (x: string) => this.told.has("file *") || this.told.has(`file ${x}`);
    return lists.every(({ b }) => !allOf(b).includes(name) || day(Date.parse(b.at)) || (b.tables.pieces.includes(name) && file("ducter.db")) || b.files.some((x) => x.pieces.includes(name) && file(x.path)));
  }
  /** What is counted by nights begins again: another computer, another place, or its memory is gone. */
  private anew(): void {
    this.ages.clear();
    this.stale.clear();
    this.told.clear();
    this.words.clear();
    for (const f of this.folders.values()) f.pruned.clear(); // whoever arrives never saw them
    this.wasHurt = true;
    this.lastDay = 0;
  }

  /** As a new computer sees it: every backup that isn't damaged is offered, and one of them comes back the same. */
  private async offered(r: number): Promise<void> {
    this.eyes = "now";
    try {
      await this.offers(r);
    } finally {
      this.eyes = "all";
    }
  }
  private async offers(r: number): Promise<void> {
    const [f, key] = [this.at(this.home), this.keyOf(this.home)];
    const pass = f && this.passOf(f);
    if (!f || !key || !pass) return;
    const lists = this.lists(f, key);
    const good = lists.filter(({ name, b }) => !f.hidden.names.has(name) && !this.isBroken(f, key, b));
    if (!good.length) return;
    const to = join(this.root, `try${++this.n}`);
    const o = this.job(undefined, () => {});
    this.off = 0;
    // The place around it, or the folder itself.
    const l = await lookBack(to, !f.bucket && r * 100 % 1 < 0.3 ? { folder: f.root } : pick(dirname(f.root)), pass, o);
    must(l.ok, 1, `nothing is offered (${!l.ok && l.why})`);
    const all = [l, ...(l.more ?? [])];
    const of = (x: Folder) => all.find((y) => this.rootOf(y.at.where) === x.root);
    // Every folder there that this passphrase opens, with every good backup in it.
    for (const x of this.folders.values()) {
      if (dirname(x.root) !== dirname(f.root) || !this.opens(x, pass) || (x !== f && !of(x) && !f.bucket && r * 100 % 1 < 0.3)) continue;
      const its = this.lists(x, key).filter(({ name, b }) => !x.hidden.names.has(name) && !this.isBroken(x, key, b));
      for (const { name } of its) must(of(x)?.backups.some((b) => b.id.split("#")[0] === name), 1, `${name} is good and isn't offered`);
      if (its.length && x !== f) this.count("two folders");
    }
    const mine = of(f)!;
    const newest = [...f.all.keys()].filter((n) => LIST.test(n) && !f.hidden.names.has(n)).sort().at(-1)!;
    if (Number(newest.slice(2, 10)) > Number(mine.backups[0]!.id.slice(2, 10))) must(mine.unread, 2, "a newer one can't be read, and that isn't said");
    const one = good[Math.floor(r * good.length)]!;
    // Two of its names are none on this disk: as when it was made on one that tells more names apart.
    const x = structuredClone(one.b);
    const like = x.files.find((y) => y.path === "persona.json" && y.pieces.every((p) => this.good(f, p, key)));
    const odd = like ? [`media/${"n".repeat(300)}`, "persona.json/x"] : [];
    x.files.push(...odd.map((path) => ({ ...like!, path })));
    const list = seal(key, one.name, Buffer.from(JSON.stringify(x)));
    const bring = () => bringBack({ ...o, over: (bare, w) => ((st) => ({ ...st, get: async (n) => (n === one.name ? list : st.get(n)) }))(o.over!(bare, w)), dataDir: to, at: mine.at, passphrase: pass, id: one.name, machine: "another" });
    const b = await bring();
    must(b.ok, 1, `${one.name} is offered and doesn't come back: ${!b.ok && b.why}`);
    const { no, old } = this.sameHome(f, one, incomingOf(to), b.missing, key, odd);
    const lacks = [mine.backups.find((x) => x.id.split("#")[0] === one.name)!.missing ?? 0, b.missing?.reduce((n, x) => n + x.entries, 0) ?? 0];
    // Exactly, unless something is there at its full length and only reading it would tell.
    const near = (p: LogPart) => lists.filter((l) => l.b.writer === one.b.writer).flatMap((l) => l.b.log.parts.filter((q) => q.from === p.from)); // another night's of the same stretch
    const hid = (one.b.words ?? []).some(([, e]) => ((x) => x.length && !x.some((n) => this.good(f, n, key)))(this.under(f, e))) || one.b.log.parts.some((p) => !this.good(f, p.piece, key) && near(p).some((q) => f.all.get(q.piece)?.bytes.length && !this.good(f, q.piece, key)));
    // Another night's in its stead can also have what this one's home had lost by then.
    const more = one.b.log.parts.filter((p) => !this.good(f, p.piece, key)).reduce((n, p) => n + (one.b.log.holes ?? []).reduce((m, x) => m + Math.max(0, Math.min(x.to, p.to) - Math.max(x.from, p.from) + 1), 0), 0);
    must(hid ? lacks[0]! <= lacks[1]! + more : lacks[0] === lacks[1], 2, `it is offered as lacking ${lacks[0]} entries, and lacks ${lacks[1]}`);
    const day = mine.backups.find((x) => x.id.split("#")[0] === one.name)!;
    if (r * 1000 % 1 < 0.4) await this.opened(f, one, mine.at, pass, key);
    const quiet = !allOf(one.b).some((p) => f.all.get(p)?.bytes.length && !this.good(f, p, key)) && !this.truths.get(`${f.id} ${one.name}`)!.maybe && !one.b.left?.files.some((x) => x.path.startsWith(NEAR)) && !existsSync(join(this.home.dir, NEAR));
    // What it is offered with is what it is told of once it is here (`toldBack` holds that against what is so).
    const its = readLeft(incomingOf(to))!;
    const lacking = new Set(its.files.map((x) => x.path)).size;
    must(quiet ? (day.without ?? 0) === lacking - odd.length : (day.without ?? 0) <= lacking, 2, `it is offered as lacking ${day.without ?? 0} files, and lacks ${[...no].map((x) => x.slice(0, 20))}`);
    must(!quiet || (day.older ?? 0) === (its.older ?? []).filter((x) => !odd.includes(x.path)).length, 2, `it is offered with ${day.older ?? 0} older files, and has ${[...old]}`);
    // Let in, it is somebody's: the same again leaves it.
    arrive(to, this.now);
    const again = await bring();
    must(!again.ok && again.why === "not_empty" && incomingStand(to) === "arrived", 3, "one that was let in was replaced");
    rmSync(incomingOf(to), { recursive: true, force: true });
    this.count("brought back");
  }
  /** The same as a folder, on that computer: as that night was, never a home, and the place is as it was. */
  private async opened(f: Folder, { name, b }: { name: string; b: Backup }, at: FoundAt, passphrase: string, key: BackupKey): Promise<void> {
    const [under, there] = [join(this.root, `person${++this.n}`), () => [...f.all].map(([n, x]) => `${n} ${x.v}`).join()];
    const [before, nobody] = [there(), join(this.root, `nobody${this.n}`)];
    mkdirSync(under);
    const o = await openBackup(nobody, { ...this.job(undefined, () => {}), id: name, from: { at, passphrase }, in: under });
    must(o.ok, 1, `${name} is offered and doesn't open: ${!o.ok && o.why}`);
    must(there() === before && !existsSync(nobody) && readdirSync(under).length === 1 && !["ducter.db", "backup.json", "backup.key", "left-out.json"].some((x) => existsSync(join(o.at, x))), 3, "looking into a backup made a home, or wrote to the place");
    const db = new Database(join(o.at, "Log.sqlite"), { readonly: true });
    const rows = (db.query(ALL).all() as Raw[]).map(rowOf);
    db.close();
    const t = this.truths.get(`${f.id} ${name}`)!;
    must(rows.length === t.rows.length && rows.filter((x) => x.hole).length === (o.missing ?? 0), 1, `${name} opens with ${rows.length} entries of ${t.rows.length}, and says it lacks ${o.missing}`);
    rows.forEach((x, i) => x.hole || this.sameWords(name, t.rows[i]!, x));
    // Only what is the person's own lies there, and the rest is counted.
    const [has, shut] = [this.filesIn(join(o.at, "Files")), b.files.map((x) => x.path).filter((x) => whatIs(x) !== "content")];
    must(![...has.keys()].some((x) => whatIs(x) !== "content") && (o.shut?.n ?? 0) === shut.length, 3, `${name} opens with ${[...has.keys()]}, and says ${o.shut?.n} stay shut of ${shut}`);
    for (const x of shut) if (t.files.has(x)) has.set(x, t.files.get(x)!);
    this.sameFiles(f, name, has, new Set([...t.unread, ...(b.left?.files.map((x) => x.path) ?? [])]));
    rmSync(under, { recursive: true });
    this.count("opened in a folder");
  }
  /** When each file was written to, by its name and what is in it. */
  private readonly times = new Map<string, Set<number>>();
  private timesOf = (path: string, bytes: Buffer) => ((as) => this.times.get(as) ?? this.times.set(as, new Set()).get(as)!)(`${path} ${createHash("sha256").update(bytes).digest("hex")}`);
  /** Put under another name, it is still from when it was written. */
  private sameTimes(from: string, to: string, bytes: Buffer): void {
    for (const t of this.timesOf(from, bytes)) this.timesOf(to, bytes).add(t);
  }
  private marked(dir: string, path: string, bytes: Buffer): void {
    chmodSync(join(dir, path), runs(bytes) ? 0o700 : 0o600);
    this.timesOf(path, bytes).add(Math.round(statSync(join(dir, path)).mtimeMs));
  }
  private filesIn = (dir: string) => new Map(DIRS.flatMap((d) => (existsSync(join(dir, d)) ? readdirSync(join(dir, d)) : []).map((x) => [`${d}/${x}`, readFileSync(join(dir, d, x))] as const)));
  private sameHome(f: Folder, { name, b }: { name: string; b: Backup }, dir: string, missing: { entries: number }[] | undefined, key: BackupKey, odd: string[] = []): { rows: Row[]; files: Map<string, Buffer>; links: Map<number, string>; told: Map<string, string>; no: Set<string>; old: Set<string> } {
    const db = new Database(join(dir, "ducter.db"));
    const rows = (db.query(ALL).all() as Raw[]).map(rowOf);
    const [links, told] = [said(db), digestsIn(db)];
    db.close();
    const t = this.truths.get(`${f.id} ${name}`)!;
    const tables = b.tables.pieces.length > 0 && b.tables.pieces.every((p) => this.good(f, p, key) && !f.hidden.names.has(p));
    if (tables) must([...t.links].some(([at, x]) => x === links && at >= (t.links.size > 1 ? 0 : at)), 1, `${name} came back with other small tables: ${links}`);
    must(rows.length === t.rows.length, 1, `${name} came back with ${rows.length} entries of ${t.rows.length}`);
    const all = rows.filter((r) => r.hole);
    must((missing?.reduce((n, x) => n + x.entries, 0) ?? 0) === all.length, 1, `${name} came back without ${all.length} entries, and says ${JSON.stringify(missing)}`);
    const holes = all.filter((r) => !t.rows[r.seq - 1]!.hole);
    const partOf = (seq: number) => b.log.parts.find((p) => p.to >= seq)!.piece;
    // Words are found by what the place lists, as no list says their hash: one that lists late has them a night later (`holes`).
    const unlisted = (r: Row) => this.late && r.starts && !this.under(f, entryOf(key, this.lineAt(r))).some((n) => !f.hidden.names.has(n) && f.old.some((x) => x.name === n));
    for (const r of holes) must(!this.good(f, partOf(r.seq), key) || f.hidden.names.has(partOf(r.seq)) || !this.hasWords(f, key, t.rows[r.seq - 1]!) || unlisted(t.rows[r.seq - 1]!), 1, `${name} came back without entry ${r.seq}, which is in the place`);
    if (holes.length) this.count("back with a hole");
    rows.forEach((r, i) => {
      if (r.hole || t.rows[i]!.hole) return;
      must(is(r) === is(t.rows[i]!), 1, `${name} came back with another entry ${r.seq}`);
      this.sameWords(name, t.rows[i]!, r);
    });
    // Nothing that was forgotten by whoever was there, before that night or after it, unless what says so isn't to be had there.
    const dim = this.late || [...f.touched, ...f.hidden.names, ...f.shut.keys()].some((n) => n.startsWith("f/"));
    for (const x of rows.flatMap((r) => r.starts ?? [])) must(dim || !this.knownAt(f).has(x), 4, `${name} came back with ${x}, which was forgotten`);
    // Without its own small tables it has an earlier one's: with what this night's home may have lost.
    for (const [id, words] of told) must((tables ? t.told : this.digests).get(id) === words && !rows.some((r) => r.starts && this.first.get(is(r))!.some((x) => words.includes(`${x}.`) && !r.starts!.includes(x))) && (dim || ![...this.knownAt(f)].some((x) => words.includes(`${x}.`))), 4, `${name} came back with digest ${id}, which it didn't have, or which was forgotten`);
    const files = this.filesIn(dir);
    this.sameFiles(f, name, files, new Set(t.unread));
    // As it was: when it was written to, whether it can be run, and the folder with nothing in it.
    for (const [path, bytes] of files) for (const times of [this.timesOf(path, bytes)]) if (times.size && b.files.some((x) => x.path === path)) must(((s) => [...times].some((x) => Math.abs(x - s.mtimeMs) < 2) && Boolean(s.mode & 0o100) === runs(bytes))(statSync(join(dir, path))), 1, `${name}: ${path} came back with another time, or can't be run`);
    must(!b.empty?.includes(NOTHING) || existsSync(join(dir, NOTHING)), 1, `${name}: a folder with nothing in it is missing`);
    return { rows, files, links: new Map([[rows.length, links]]), told, ...this.toldBack(name, t, dir, files, tables, odd) };
  }

  // ---------- the steps ----------

  private log = (h: Home) => openLog({ path: join(h.dir, "ducter.db"), persona: "p", clock: { now: () => (this.now += 7) + h.off } as never });
  private newHome(): Home {
    const dir = join(this.root, `home${++this.n}`);
    for (const d of ["media", "apps/d", NOTHING, "../far" + this.n]) mkdirSync(join(dir, d), { recursive: true });
    symlinkSync(join(this.root, `far${this.n}`), join(dir, "big"));
    writeFileSync(join(dir, "persona.json"), '{"name":"Stone"}');
    writeFileSync(join(dir, "device-name"), "made-up");
    const h: Home = { id: this.n, dir, rows: [], files: new Map(), before: new Map(), unread: new Set(), told: new Map(), forgot: new Set(), linked: false, owed: new Map(), unseen: new Set(), links: new Map(), begun: new Map(), refused: 0, off: 0, stuck: 0 };
    this.say(h, 3);
    return h;
  }
  private say(h: Home, n: number): void {
    const log = this.log(h);
    for (let i = 0; i < n; i++) {
      const text = `words ${++this.n} ${"said ".repeat(this.n % 23)}`;
      const e = log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } } as never) as unknown as { seq: number; ts: string };
      h.rows.push({ seq: e.seq, ts: e.ts, text });
      this.ever.set(e.seq, (this.ever.get(e.seq) ?? new Map()).set(e.ts, text));
      if (this.n % 6) continue;
      // And its partner answers with what it read in the agents' records.
      const starts = [0, 1, 2].map((k) => `made-up-start-${this.n}-${k}`);
      const a = log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "", first: { starts: starts.map((id) => ({ id, from: "claude-code", words: id, draft: id, path: `/h/${id}` })), looked: ["claude-code"], look: true } } } as never) as unknown as { seq: number; ts: string };
      h.rows.push({ seq: a.seq, ts: a.ts, text: "", starts });
      this.ever.set(a.seq, (this.ever.get(a.seq) ?? new Map()).set(a.ts, ""));
      this.first.set(is(a), starts);
      if (this.allGone.some((until) => a.ts <= until)) this.slow.add(is(a));
      if (this.n % 12) continue;
      const [id, words] = [`S${this.n}`, `They were offered ${starts.map((x) => `${x}.`).join(" ")}`];
      log.spine.freeze({ id, kind: "segment", fromSeq: e.seq, toSeq: a.seq, body: { v: 1, narrative: words } } as never);
      h.told.set(id, words);
      this.digests.set(id, words);
      if (this.untils.some((until) => a.ts <= until)) this.mayGoTold.add(id);
    }
    log.sessionLinks!.put({ taskId: `t${this.n % 5}`, device: "d", key: "k", n: this.n });
    log.close();
    this.table(h);
  }
  private table(h: Home): void {
    const db = new Database(join(h.dir, "ducter.db"));
    h.links = new Map([[h.rows.length, said(db)]]);
    db.close();
  }
  /** While a night is at it: something is said, a file is written over, one is new and one goes. */
  private meanwhile(h: Home, at: number, truth: Omit<Truth, "first">): void {
    const d = dice(at * 7919 + this.n);
    const links = new Map(h.links);
    this.say(h, 1 + Math.floor(d() * 3));
    truth.links = new Map([...links, ...h.links]);
    truth.maybe = new Map();
    const put = (path: string, bytes: Buffer | undefined) => {
      if (h.unread.has(path)) return;
      this.busied.add(path);
      if (bytes) this.versions.set(path, [...(this.versions.get(path) ?? []), bytes]);
      truth.maybe!.set(path, [...(truth.maybe!.get(path) ?? [truth.files.get(path)]), bytes]);
      const was = h.files.get(path);
      if (was) h.before.set(path, [...(h.before.get(path) ?? []), was]);
      if (bytes) h.files.set(path, bytes), writeFileSync(join(h.dir, path), bytes), this.marked(h.dir, path, bytes);
      else h.files.delete(path), rmSync(join(h.dir, path));
    };
    const own = [...h.files.keys()].filter((p) => !h.unread.has(p) && !PICTURE.test(p));
    const some = (n: number) => Buffer.from(Array.from({ length: n }, () => Math.floor(d() * 256)));
    if (own.length) put(own[Math.floor(d() * own.length)]!, some(Math.floor(d() * 5000)));
    if (d() < 0.5 && own.length) put(own[Math.floor(d() * own.length)]!, undefined);
    put(`media/g${Math.floor(d() * 3)}`, some(Math.floor(d() * 3000)));
    const r = d();
    if (d() < 0.6) (h.soon ??= []).push(...this.forget(h, r));
    this.count("changed meanwhile");
  }
  /** As ws.ts does: all that was read in one folder, or all there is. What it holds for is all that was said up to then, here or by another way of this home. */
  private forget(h: Home, r: number): string[] {
    const can = h.rows.filter((x) => x.starts?.length && !x.hole);
    const row = can[Math.floor(r * can.length)];
    const one = row && (r * 100) % 1 < 0.7 ? row.starts![Math.floor((r * 1000) % row.starts!.length)] : undefined;
    if (!row && (r * 100) % 1 < 0.7) return [];
    const log = this.log(h);
    log.forget!({ home: "/h", ...(one ? { folder: `/h/${one}` } : {}) });
    log.close();
    const until = new Date(this.now + h.off).toISOString();
    const last = h.rows.reduce((t, x) => (x.starts && x.ts > t ? x.ts : t), "");
    // One another way said with its clock ahead may be of after that: nobody can tell, and either will do.
    const its = [...this.first].map(([at, starts]) => ({ ts: at.slice(at.indexOf(" ") + 1), starts }));
    const gone = one ? [one] : [...its.filter((x) => x.ts <= until || x.ts <= last), ...h.rows.map((x) => ({ starts: x.starts ?? [] }))].flatMap((x) => x.starts);
    for (const x of one ? [one] : its.flatMap((x) => x.starts)) this.everForgot.add(x);
    for (const all of one ? [this.untils] : [this.untils, this.allGone]) all.push(until > last ? until : last);
    for (const id of this.digests.keys()) this.mayGoTold.add(id);
    for (const x of h.rows) if (x.starts) x.starts = x.starts.filter((y) => !gone.includes(y));
    h.told.clear();
    this.count(one ? "forgotten a part" : "forgotten all");
    return gone;
  }
  private disk(r: number): string {
    const d = join(this.root, ["disk0", "disk1", "bucket", "bucket"][Math.floor(r * 4)]!);
    mkdirSync(d, { recursive: true });
    return d;
  }
  /** The person writes the passphrase down. */
  private knows(h: Home, passphrase: string | undefined): void {
    if (passphrase) confirmLock(h.dir), (h.words = passphrase), this.olds.push(passphrase), this.shown.add(passphrase);
    this.drops(h);
    const f = this.at(h)!;
    this.passwords.set(f.id, h.words!);
    f.turns = f.turns.filter((x) => x !== h.id);
    if (!h.begun.has(f.id)) h.begun.set(f.id, new Set([...f.all.keys()].filter((n) => LIST.test(n)))), h === this.home && this.anew();
  }
  /** "I've written it down", there. What it replaces is replaced for whoever has it. */
  private async written(h: Home, fault?: Fault): Promise<void> {
    const [f, now, next, c] = [this.at(h)!, h.waits!, readNext(h.dir), readConfig(h.dir)!];
    // What it was for may be over: that place was thought better of, or another was chosen.
    const lock = next?.lock ?? (c.written ? undefined : (c.ways.fresh ?? c.ways.lock));
    if (!lock || !openLock({ id: "", lock }, now)) return this.drops(h);
    this.dropped.delete(now); // a copy of this home may have replaced it; here it is the person's from now on
    if (next) {
      h.waits = undefined;
      if (h === this.home) this.knows(h, now);
      else confirmLock(h.dir), (h.words = now), this.olds.push(now), this.passwords.set(this.at(h)!.id, now), (this.woke = true);
      must(this.at(h) !== f, 5, "the new place isn't the one, and its passphrase is written down");
      if (h === this.home) this.anew();
      return this.count("new keys later");
    }
    if (h.words) (h.replaced ??= new Set()).add(h.words);
    h.waits = undefined;
    if (h === this.home || this.at(this.home) !== f) this.knows(h, now);
    else {
      confirmLock(h.dir), (h.words = now), this.olds.push(now), (this.woke = true);
      // A folder that was deleted, and made anew by the other computer, isn't the one this passphrase was for: it writes nothing there, and that one's opens it.
      const marks = [...f.all.keys()].filter((n) => n.startsWith("place-"));
      if (!marks.length || marks.includes(`place-${c.on!.mark}`)) this.passwords.set(f.id, now);
    }
    await this.settled(h, fault);
  }
  /** The place that is ready, and gets nothing until its passphrase is written down. */
  private waiting(h: Home): Folder | undefined {
    const where = readNext(h.dir)?.where;
    return where && [...this.folders.values()].find((f) => ("root" in where ? f.root === where.root : f.bucket && [...f.all.keys()].includes(`place-${readNext(h.dir)!.mark}`)));
  }
  private drops(h: Home): void {
    if (h.waits) this.dropped.add(h.waits), (h.waits = undefined);
  }
  /** Whoever says that it is written down has the place looked after at once, as the door does; the nights do what this can't. */
  private deletes(h: Home): void {
    const key = this.keyOf(h);
    if (key) this.deleting = { home: h, key };
  }
  private async settled(h: Home, fault?: Fault): Promise<void> {
    this.off = h.off;
    this.deletes(h);
    await this.done(h.dir, fault, (o) => settlePlace(h.dir, o).catch((e) => (e instanceof StoreError || e instanceof PlaceError ? undefined : Promise.reject(e))));
  }
  /** Is somebody else at it in this folder: a newer backup of another way since this one began there. */
  private taken(h: Home, f: Folder): boolean {
    const key = this.keyOf(h);
    if (!key || !this.isMine(f, h)) return false;
    const top = this.lists(f, key).find((x) => !f.hidden.names.has(x.name))?.name;
    // Two of one number, as neither could read the other's that night: whichever comes next is told apart the night after.
    if (this.tie(h, f)) return false;
    // Somebody emptied the folder, and the numbers began again: this one takes them for what was there before it came.
    const c = readConfig(h.dir);
    const began = [...f.all.keys()].flatMap((n) => c?.began?.[/^place-(.*)$/.exec(n)?.[1] ?? ""] ?? [])[0];
    if (top && Number(top.slice(2, 10)) <= (began?.n ?? 0)) return false;
    if (top && began && h.renamed && h.renamed <= this.t && Date.parse(this.truths.get(`${f.id} ${top}`)!.first.at) <= h.renamed) return false;
    return Boolean(top && this.truths.get(`${f.id} ${top}`)!.by !== h.id && !h.begun.get(f.id)?.has(top) && !this.isPast(h, f, top));
  }
  /** The newest number is there twice, and one of them is its own (also when only its own copy of that can be read): that night neither saw the other's. */
  private tie(h: Home, f: Folder): boolean {
    const by = [...f.all.keys()].filter((n) => LIST.test(n)).sort().reverse().flatMap((n) => ((t) => (t ? [[n.slice(0, 10), t.by] as const] : []))(this.truths.get(`${f.id} ${n}`)));
    return by.some(([n, who]) => n === by[0]![0] && who === h.id);
  }
  /** It was put back from an older copy of itself, and its newest backups there have a name it took since: nothing in it says that they are its own. */
  private behind(h: Home, f: Folder): boolean {
    const master = readMaster(h.dir), top = master && this.lists(f, keyFrom(master))[0];
    return Boolean(top && this.truths.get(`${f.id} ${top.name}`)!.by === h.id && top.b.writer !== readConfig(h.dir)?.writer && !this.isPast(h, f, top.name));
  }
  /** The newest there is dated after now and no past of its own. */
  private ahead(h: Home, f: Folder): boolean {
    const top = this.lists(f, this.keyOf(h)!)[0];
    return Boolean(top && Date.parse(top.b.at) > this.t && !this.isPast(h, f, top.name));
  }
  private async setUp(h: Home, disk: string, fault?: Fault, fresh?: boolean, keeps?: boolean): Promise<void> {
    this.off = h.off;
    this.deleting = { home: h, key: this.keyOf(h)! };
    const was = this.at(h);
    // Its own that somebody gave another name, or that it left: it goes on there.
    const own = [...this.folders.values()].filter((f) => readConfig(h.dir) && dirname(f.root) === disk && this.isMine(f, h) && [...f.all.keys()].some((n) => LIST.test(n)));
    const taken = () => [...this.folders.values()].filter((f) => readConfig(h.dir) && dirname(f.root) === disk && this.taken(h, f));
    const others = taken();
    for (const anew of [Boolean(fresh), true]) {
      const r = await this.done(h.dir, fault, (o) => setUpBackup(h.dir, pick(disk), { ...o, ...(anew ? { fresh: true } : {}) }));
      if (r === "killed") return must(this.at(h) === was, 5, "a place that was only half set up is the one now");
      if (r.ok && r.next) {
        must(this.at(h) === was, 6, "the place changed before anybody had written its passphrase down");
        this.shown.add(r.passphrase!);
        this.drops(h);
        if (keeps) return void (h.waits = r.passphrase);
        this.knows(h, r.passphrase);
        must(this.at(h) !== was, 5, "the new place isn't the one, and its passphrase is written down");
        if (h === this.home) this.anew();
        return this.count("new keys");
      }
      if (r.ok) {
        const f = this.at(h)!;
        // While the newest there can't be read nobody knows whose it is: the first night that can read it says so.
        const last = readStatus(h.dir).last;
        const it = this.lists(f, this.keyOf(h)!).find((x) => x.name === last?.name);
        must(!it || it.b.at === last!.at, 5, `the last one is said to be of ${last?.at}, and it is of ${it?.b.at}`);
        const blind = this.lists(f, this.keyOf(h)!).some((x) => f.shut.has(x.name));
        must(!others.includes(f) || blind || this.odd || this.named, 5, "it took a folder another Ducter goes on in");
        must(own.includes(f) || anew || own.every((x) => others.includes(x) || this.behind(h, x)), 5, "its own backups are there, and it began anew beside them");
        if (!h.begun.has(f.id)) h.begun.set(f.id, new Set([...f.all.keys()].filter((n) => LIST.test(n))));
        this.knows(h, r.passphrase);
        if (h === this.home) this.anew();
        return;
      }
      must(WHYS.includes(r.why), 5, `setting up ended with ${r.why}`);
      const shut = [...this.folders.values()].some((f) => dirname(f.root) === disk && f.shut.size);
      if (r.why !== "another") return must(fault || (shut && ["unreachable", "damaged"].includes(r.why)), 5, `setting up ended with ${r.why}, and nothing was in its way`);
      must(!anew && (others.length || fault || this.back || [...this.folders.values()].some((f) => dirname(f.root) === disk && (f.split || this.tie(h, f)))), 5, "nobody else's folder is called another one's");
      this.count("another's place");
    }
  }
  /** By what the folder calls itself, it is none this home was ever in. */
  private isOther(h: Home, f: Folder): boolean {
    const [c, marks] = [readConfig(h.dir), [...f.all.keys()].flatMap((n) => /^place-(.*)$/.exec(n)?.[1] ?? [])];
    return marks.length > 0 && !marks.some((m) => m === c?.on?.mark || c?.began?.[m]);
  }
  /** None of its key files and newest lists can be read: to a Ducter that is a place that doesn't answer, whatever some piece would do. What somebody invented may answer (`forge`: numbers from 1000). */
  private down = (f: Folder) => f.shut.size > 0 && [...f.all.keys()].filter((n) => /^key-\w+-\d{1,3}-/.test(n)).concat([...f.all.keys()].filter((n) => LIST.test(n)).sort().slice(-3)).every((n) => f.shut.has(n) || !f.all.get(n)!.bytes.length);
  private keyIsHere = (h: Home) => ((k, c) => typeof k !== "string" && (!c || isLockOf(k, c.ways.lock)))(readKey(h.dir), readConfig(h.dir));
  /** What opens the backups isn't here: said as what it is, with nothing changed anywhere; and with it gone it begins again. True: it is here. */
  private async keyless(h: Home): Promise<boolean> {
    const f = this.at(h);
    const is = readKey(h.dir);
    if (!f || (is !== "shut" && is !== "gone" && isLockOf(is, readConfig(h.dir)!.ways.lock))) return true;
    const why = is === "shut" ? "key_shut" : "key_gone";
    const [before, was] = [f.entries().map((x) => `${x.name} ${x.at}`).join(), h.words];
    const r = await this.done(h.dir, undefined, (o) => runBackup(h.dir, o));
    must(r !== "killed" && !r.ok && "why" in r && r.why === why && (readStatus(h.dir).trouble?.why === why || this.doubt(h)), 6, `what opens the backups is ${is === "shut" ? "shut" : "gone"}, and the night says ${JSON.stringify(r)}`);
    must(f.entries().map((x) => `${x.name} ${x.at}`).join() === before, 6, "without its key it changed something in the place");
    if (why === "key_shut") {
      const r = await this.done(h.dir, undefined, (o) => setUpBackup(h.dir, pick(dirname(f.root)), o));
      must(r !== "killed" && !r.ok && r.why === why && this.at(h) === f, 6, "with its key shut it was set up anew");
      return false;
    }
    if (h.words && h.words.length % 2) stopBackups(h.dir); // or by turning it off and on
    await this.setUp(h, dirname(f.root));
    must(this.at(h) !== f && h.words !== was, 6, "with its key gone it goes on in the old place, or with the old passphrase");
    this.count("a new key for a lost one");
    return true;
  }
  /** Its clock says a time that can't be. */
  private doubt = (h: Home) => this.now + h.off < BUILT || Date.parse(readStatus(h.dir).last?.at ?? "") - (this.now + h.off) > DAY;
  private async night(h: Home, fault?: Fault, busy?: number): Promise<boolean> {
    this.off = h.off;
    for (const x of h.soon?.splice(0) ?? []) h.forgot.add(x);
    if (readKey(h.dir) === "shut" && !this.at(h)) return false;
    if (!readConfig(h.dir)?.on) await this.setUp(h, this.disk(0));
    if (!(await this.keyless(h))) return false;
    const f = this.at(h);
    const w = readConfig(h.dir)?.on?.where;
    if (!f && w && "root" in w) {
      // Its folder went away or has another name: that is said, and somebody shows it the place again.
      const r = await this.done(h.dir, undefined, (o) => runBackup(h.dir, o));
      must(r !== "killed" && !r.ok && "why" in r && (["not_there", "clock_here"].includes(r.why) || !this.keyIsHere(h)) && (readStatus(h.dir).trouble || this.doubt(h)), 5, "its folder is gone, and that isn't said");
      await this.setUp(h, dirname(w.root));
      return false;
    }
    if (!f) return false;
    if (h.stuck) {
      h.stuck--;
      const free = sendLock(h.dir, "backup.lock")!;
      const last = readStatus(h.dir).last;
      const r = await this.done(h.dir, undefined, (o) => runBackup(h.dir, o));
      free();
      const long = last && this.t - Date.parse(last.at) >= 36 * 3_600_000;
      must(r !== "killed" && !r.ok && (!long || ("why" in r && (readStatus(h.dir).trouble || this.doubt(h)))), 5, "somebody holds this home for days, and nothing is said");
      return this.count("stuck"), false;
    }
    const key = this.keyOf(h)!;
    // One that can't be read says nothing, and for that night it is as if it weren't there.
    this.eyes = "now";
    const others = this.taken(h, f);
    const tie = this.tie(h, f);
    this.eyes = "all";
    // What the other one made last this one went through as well: nothing tells the two apart yet.
    const alike = ((key) => ((top) => Boolean(top && this.isPast(h, f, top)))(key && this.lists(f, key)[0]?.name))(this.keyOf(h));
    const truth = { rows: h.rows.map((r) => ({ ...r })), files: new Map(h.files), unread: new Set(h.unread), before: new Map(h.before), small: new Map(["persona.json", "device-name", "keys.env"].flatMap((n) => ((x) => (x ? [[n, x] as const] : []))(this.onDisk(h, n)))), links: new Map(h.links), told: new Map(h.told), owed: new Map(h.owed), older: (readLeft(h.dir)?.older ?? []).map((x) => x.path), by: h.id } as Omit<Truth, "first">;
    if (busy) this.busy = { at: busy, go: () => this.meanwhile(h, busy, truth) };
    for (const p of h.unread) chmodSync(join(h.dir, p), 0);
    const unseen = new Set(f.hidden.names);
    this.deleting = { home: h, key };
    const had = new Set(f.all.keys());
    const old = f.entries();
    const down = this.down(f);
    const wrote = readConfig(h.dir)?.writer;
    const [mine, theirs] = [() => ["left-out.json", "backup-status.json"].map((x) => this.onDisk(h, x)?.toString()), () => [...f.all].map(([n, x]) => `${n} ${x.v}`).join()];
    const [[record, status], there] = [mine(), theirs()];
    const right = !this.doubt(h) || (this.t >= BUILT && (h.sure || (f.bucket && Math.abs(h.off) < DAY)));
    const r = await this.done(h.dir, fault, (o) => runBackup(h.dir, { ...o, ...(h.sure ? { sure: true } : {}) }));
    must(mine()[0] === record, 3, "a night changed what this home came back without");
    if (readConfig(h.dir)?.writer !== wrote) h.renamed = this.t;
    this.busy = undefined;
    for (const p of h.unread) if (existsSync(join(h.dir, p))) chmodSync(join(h.dir, p), 0o600), chmodSync(join(h.dir, p), runs(readFileSync(join(h.dir, p))) ? 0o700 : 0o600);
    // What was said while it was made is in it, or not: it says how far it goes.
    if (truth.maybe) {
      for (const [id, words] of h.told) if (!truth.told.has(id)) truth.told.set(id, words);
      const [n, whole] = [truth.rows.length, h.rows.map((x) => ({ ...x }))];
      for (const name of f.all.keys())
        if (LIST.test(name) && !had.has(name) && this.truths.get(`${f.id} ${name}`)?.first.at !== this.open(f, name, key)?.list?.at) ((e) => e !== undefined && (must(e >= n && e <= whole.length, 5, `${name} ends with entry ${e}`), (truth.rows = [...truth.rows.slice(0, n), ...whole.slice(n, e)])))(this.open(f, name, key)?.list?.log.events);
    }
    // A night only reads the home.
    const now = this.inLog(h);
    must(JSON.stringify(now.rows) === JSON.stringify(h.rows) && now.told.size === h.told.size && [...now.told].every(([id, x]) => h.told.get(id) === x), 3, "a night changed the conversation");
    this.sameFolder(h);
    if (r !== "killed" && !r.ok && "why" in r && r.why === "clock_here") {
      must((!right || fault) && mine()[1] === status && (busy || theirs() === there), 5, right ? "a clock that is right, as far as anybody can tell, stops the night" : "by a clock that can't be right something was written down or changed");
      this.count("no night by that clock");
      // The person puts it right; and where it is, they say so.
      if (h.off) h.off = 0;
      else h.sure = true;
      return false;
    }
    must(right || r === "killed" || !r.ok, 5, "a night was made by a clock that can't be right");
    if (r !== "killed" && r.ok) delete h.sure;
    for (const name of f.all.keys())
      // Two copies of one home are one writer, and so is one put back as it was: while the place doesn't show the other's backup, not even by its name, this one's takes it.
      if (LIST.test(name) && (!had.has(name) || (unseen.has(name) && (this.named || this.back) && this.truths.get(`${f.id} ${name}`)?.first.at !== this.open(f, name, key)?.list?.at))) {
        const b = this.open(f, name, key)?.list;
        // One that was lost and came back from what was kept of it is still that night's.
        if (b && this.truths.get(`${f.id} ${name}`)?.first.at === b.at) continue;
        if (b) must(!existsSync(join(h.dir, NOTHING)) || b.empty?.includes(NOTHING), 1, `${name} has no word of a folder with nothing in it`);
        if (b) this.truths.set(`${f.id} ${name}`, { ...truth, first: structuredClone(b) }), this.nights.set(b.at, [...(this.nights.get(b.at) ?? []), truth]);
        else must(f.touched.has(name), 1, `${name} was written wrong`), this.halves.set(`${f.id} ${name}`, truth);
      }
    // One that arrived cut, and was mended later.
    for (const [as, t] of this.halves) {
      const b = as.startsWith(`${f.id} m/`) && this.open(f, as.slice(f.id.length + 1), key)?.list;
      if (b) this.truths.set(as, { ...t, first: structuredClone(b) }), this.nights.set(b.at, [...(this.nights.get(b.at) ?? []), t]), this.halves.delete(as);
    }
    f.old = old;
    if (r === "killed") return false;
    if (!r.ok) {
      must(!("quiet" in r), 5, "a night that did nothing says it is fine");
      must(WHYS.includes(r.why) && (readStatus(h.dir).trouble?.why === r.why || !right), 5, `a night failed (${r.why}) and nothing shows it`);
      this.count(r.why === "another" ? "another" : "failed");
      // Whoever deleted the folder made another one there: to one that knew only the old one it is another place.
      if (r.why === "not_there" && this.isOther(h, f)) return false;
      // A bucket that locks what it has and doesn't show it takes nothing under that name: the night after it shows it does.
      if (r.why === "no_access" && this.locked && f.bucket && f.hidden.names.size) return false;
      if (r.why !== "another") return must(fault || (down && r.why === "unreachable"), 5, `a night ended with ${r.why}, and nothing was in its way`), false;
      // It came back from an older one, as the place didn't show the newest yet, and that one is dated after now: whose it is
      // can't be known, and saying so is the safe way.
      // Nor by an older copy of a home that took a new name since, because a copy of it runs as well.
      // Or by what it kept of another's backup that can't be read, or is damaged by now.
      const kept = [...f.all.keys()].some((n) => LIST.test(n) && (f.shut.has(n) || !this.open(f, n, key)?.list) && ((t) => t && t.by !== h.id && !this.isPast(h, f, n))(this.truths.get(`${f.id} ${n}`)));
      must(others || kept || f.split || tie || (this.named && this.back) || this.ahead(h, f), 5, "its own backups are called another Ducter's");
      if (++h.refused > 1) (h.refused = 0), await this.setUp(h, dirname(f.root));
      return false;
    }
    f.out = false;
    // While another disk of that name was in, the passphrase became another one.
    if (h === this.home && h.words) this.passwords.set(f.id, h.words);
    this.eyes = "now";
    // The one this home has: who came back with an older one has two papers, and the other's files may be shut just now.
    must(this.opens(f, h.words ?? this.passwords.get(f.id)!), 6, "a night is called good, and the passphrase opens nothing there");
    this.eyes = "all";
    must(!others || fault || this.odd || h.copied === f.id, 5, "it went on where another Ducter does");
    const seen = [...f.all.keys()].some((n) => this.truths.get(`${f.id} ${n}`)?.by === f.turns.at(-1)); // unless all it made there went by hand
    must(f.split || !f.turns.includes(h.id) || f.turns.at(-1) === h.id || !seen || this.odd || this.late || h.copied === f.id || alike || tie || [...f.shut.keys(), ...f.hidden.names].some((n) => LIST.test(n)), 5, "two go on in one folder, turn by turn");
    if (f.turns.at(-1) !== h.id) f.turns.push(h.id);
    if (!this.late && h.copied === f.id) delete h.copied;
    const made = this.open(f, r.name, key)?.list;
    must(made && allOf(made).every((p) => this.good(f, p, key) || (f.touched.has(p) && (had.has(p) || this.late))), 5, "a night is called good, and it isn't in the place");
    h.refused = 0;
    this.count("nights");
    const s = readStatus(h.dir);
    must(s.last?.name === r.name && !s.trouble, 5, "a night that worked isn't the last one");
    const skipped = this.truths.get(`${f.id} ${r.name}`)?.first.skipped?.length ?? 0;
    must(!h.linked || this.truths.get(`${f.id} ${r.name}`)?.first.skipped?.includes(LINK), 2, "a link that can't go along isn't said");
    must((flawsOf(s, this.t)?.skipped?.n ?? 0) === skipped, 2, `${skipped} files couldn't be read, and something else is said`);
    h.unread.clear();
    if (!fault && !readStatus(h.dir).flaws?.kept) for (const x of h.forgot) this.knownAt(f).add(x);
    // Still in the folder, and whole in the cloud with what was forgotten in it: then the forgetting isn't finished.
    if (!fault && f.cloud && !readStatus(h.dir).flaws?.kept)
      for (const [name, bytes] of f.cloud.all) {
        if (!name.startsWith("f/") || !f.all.has(name) || f.hidden.names.has(name)) continue; // of what the drive hides nobody knows here
        let plain = "";
        try {
          plain = unseal(key, name, bytes).toString("latin1");
        } catch {
          continue;
        }
        this.count("looked for forgotten words in the cloud");
        for (const [x] of plain.matchAll(/made-up-start-\d+-\d/g)) must(!h.forgot.has(x), 4, `the forgetting is called finished, and ${name} in the cloud has ${x}`);
      }
    return !fault;
  }
  /** Some clock was wrong at some time: whose turn it is can't always be told at once then, only soon (turns). */
  private odd = false;
  /** An older copy of the home knows nothing of a place it chose after that, and takes what is there for somebody else's: safe, and rare. */
  private back = false;
  /** A home's folder was copied: two had one name for a while, and choosing a place can't tell them apart, only the nights after. */
  private named = false;
  private readonly halves = new Map<string, Omit<Truth, "first">>();
  /** Replaced on the person's word by a home that is gone since. One that somebody has as their own again isn't among them. */
  private readonly retired = new Set<string>();
  private readonly goneIn = new Set<string>();

  async step(s: Step): Promise<void> {
    this.home ??= this.newHome();
    const h = this.home;
    this.now += 60_000;
    for (const f of this.folders.values()) if (f.hidden.names.size && this.now > f.hidden.until) [...f.hidden.names].forEach((n) => f.coming.has(n) || f.hidden.names.delete(n)), (this.wasHurt = true);
    for (const f of this.folders.values()) for (const [n, at] of [...f.coming]) if (this.now > at) f.coming.delete(n), f.hidden.names.delete(n), (this.wasHurt = true), this.count("arrived later");
    for (const f of this.folders.values()) f.pass(this.now), (f.open = new Set([...this.shown].filter((x) => this.opens(f, x) || (f.out && f.open?.has(x))))); // what was spoilt for a moment was in before
    const before = new Set([...this.folders.values()].flatMap((f) => [...(f.known.get(h.id) ?? [])].map((x) => `${f.id} ${x}`)));
    let clean = false;
    const stood = this.at(this.home)?.root;
    this.off = h.off;
    const some = () => ("r" in s ? [...h.files.keys()][Math.floor(s.r * h.files.size)] : undefined);
    const was = (path: string) => h.files.has(path) && h.before.set(path, [...(h.before.get(path) ?? []), h.files.get(path)!]);
    switch (s.do) {
      case "say":
        this.say(h, s.n);
        break;
      case "file": {
        const d = dice(++this.n);
        const like = s.same && h.files.has(slot(s.r)) ? statSync(join(h.dir, slot(s.r))) : undefined;
        const bytes = Buffer.from(Array.from({ length: like?.size ?? s.size }, () => Math.floor(d() * 256)));
        const path = !like && (s.r * 100) % 1 < 0.3 ? `media/${createHash("sha256").update(bytes).digest("hex")}.bin` : slot(s.r);
        was(path);
        h.files.set(path, bytes);
        this.versions.set(path, [...(this.versions.get(path) ?? []), bytes]);
        h.unread.delete(path);
        writeFileSync(join(h.dir, path), bytes);
        for (const at of [like ? like.mtimeMs / 1000 : this.t / 1000]) utimesSync(join(h.dir, path), at, at);
        this.marked(h.dir, path, bytes);
        break;
      }
      case "unfile": {
        const path = some();
        if (!path) break;
        was(path);
        h.files.delete(path);
        h.unread.delete(path);
        rmSync(join(h.dir, path));
        break;
      }
      case "link":
        if (h.owed.has(LINK)) break; // a move before the next night leaves it behind, and nothing here saw it
        if (!h.linked) symlinkSync(join(h.dir, "persona.json"), join(h.dir, LINK));
        h.linked = true;
        break;
      case "unread":
        if (some() && process.getuid?.() !== 0) h.unread.add(some()!);
        // Every second one is written to by its own program all the while: what the backups have of it is older.
        if (h.unread.has(some()!) && (s.r * 1000) % 1 < 0.5 && !h.owed.has(some()!) && !PICTURE.test(some()!)) {
          const [path, bytes] = [some()!, Buffer.from(`by its own program, ${++this.n}`)];
          was(path);
          h.files.set(path, bytes);
          this.versions.set(path, [...(this.versions.get(path) ?? []), bytes]);
          writeFileSync(join(h.dir, path), bytes);
          this.marked(h.dir, path, bytes);
        }
        break;
      case "forget": {
        for (const x of this.forget(h, s.r)) h.forgot.add(x);
        break;
      }
      case "off":
        this.now += s.days * DAY;
        break;
      case "night":
        this.now += s.hours * 3_600_000;
        for (const f of this.folders.values()) f.pass(this.now);
        if (this.at(h)?.cloud && this.n % 2) await readUp(h.dir, { now: () => this.t, ...(({ cloud, places }) => ({ cloud: cloud!, places: places! }))(this.job(undefined, () => {})) }), this.inSky();
        clean = await this.night(h, s.fault, s.busy);
        break;
      case "hurt": {
        const f = this.at(h);
        const logs = new Set(s.of === "log" && f && this.keyOf(h) ? this.lists(f, this.keyOf(h)!).flatMap(({ b }) => b.log.parts.map((p) => p.piece)) : []);
        const names = [...(f?.all.keys() ?? [])].filter((x) => (s.of === "key" ? /^(key|place)-/.test(x) : s.of === "log" ? logs.has(x) : OURS.test(x) && x.startsWith(s.of)));
        const at = Math.floor(s.r * names.length);
        if (!f || !names[at] || (this.locked && f.bucket)) break;
        for (const name of s.every ? names : [names[at]!]) {
        const [x, by] = [f.all.get(name)!, f.by.get(name)];
        if (f.shut.has(name)) continue;
        f.touched.add(name);
        this.count(`hurt ${s.of}${s.days ? " for days" : ""}`);
        if (s.what === "lose") f.del(name);
        else if (s.what === "empty") f.set(name, new Uint8Array(), x.at);
        else if (s.what === "cut") f.set(name, x.bytes.subarray(0, Math.floor(x.bytes.length * s.r)), x.at);
        else if (s.what === "flip") f.set(name, Uint8Array.from(x.bytes, (b, i) => (i === x.bytes.length >> 1 ? b ^ 4 : b)), x.at);
        else f.set(name, f.all.get(names[(at + 1) % names.length]!)!.bytes, x.at);
        if (s.days) f.heals.set(name, { bytes: x.bytes, until: this.now + s.days * DAY, since: this.now, v: f.all.get(name)?.v ?? 0, empty: s.what === "empty", ...(by ? { by } : {}) });
        }
        for (const [x, tag] of this.tags) if (![...f.all.keys()].some((n) => n.includes(tag))) for (const all of f.known.values()) all.delete(x);
        if (s.of === "key" && this.passwords.has(f.id) && !this.opens(f, this.passwords.get(f.id)!)) f.out = true;
        break;
      }
      case "shut": {
        const f = this.at(h);
        const logs = new Set(s.of === "log" && f && this.keyOf(h) ? this.lists(f, this.keyOf(h)!).flatMap(({ b }) => b.log.parts.map((p) => p.piece)) : []);
        const names = [...(f?.all.keys() ?? [])].filter((x) => (s.of === "all" ? OURS.test(x) || x.startsWith("key") : s.of === "key" ? x.startsWith("key") : s.of === "log" ? logs.has(x) : OURS.test(x) && x.startsWith(s.of)));
        if (!f || !names.length) break;
        for (const name of s.of === "all" || s.every ? names : [names[Math.floor(s.r * names.length)]!]) f.close(name, this.now + s.days * DAY, this.now, s.stays && s.of !== "all");
        this.count(`shut ${s.of}`);
        break;
      }
      case "forge": {
        const f = this.at(h);
        const m = readMaster(h.dir);
        if (!f || !m) break;
        const [id, k] = [idOf(m), this.keyFiles(f)[0]];
        for (let i = 0; k && i < 8; i++) {
          const lock = { ...k.lock, n: 1000 + i, salt: Buffer.alloc(16, i + s.r * 200).toString("base64") };
          f.set(keyName(id, lock, 1), packKey(id, lock), this.now);
          this.forged.add(keyName(id, lock, 1));
        }
        this.count("forged");
        break;
      }
      case "wall": {
        const f = this.at(h);
        if (!f || f.bucket) break;
        const root = join(dirname(f.root), "Ducter Backup able-other-one");
        mkdirSync(root, { recursive: true });
        this.walls.add(root);
        this.count("wall");
        break;
      }
      case "otherdisk":
        this.otherDisk(h);
        break;
      case "near":
        if (!existsSync(join(h.dir, NEAR))) this.disk(0.3), symlinkSync(join(this.root, "disk1"), join(h.dir, NEAR));
        this.count("near");
        break;
      case "split":
        this.woke = true;
        await this.apart(h);
        break;
      case "look":
        await this.offered(s.r);
        break;
      case "cache": {
        const work = join(h.dir, "backup-work");
        if (!existsSync(work)) break;
        if (s.how === "gone") rmSync(work, { recursive: true }), this.anew();
        else for (const d of readdirSync(work)) if (d.startsWith("lists-")) for (const x of readdirSync(join(work, d))) writeFileSync(join(work, d, x), "not a list any more");
        break;
      }
      case "powercut": {
        // A disk loses the end, in order: with nothing forgotten in it, and nothing of what it came back with (that is on the disk before it is let in).
        const last = Math.max(1, ...h.rows.flatMap((r, i) => (r.starts ? [i + 1] : [])));
        let to = Math.max(last, h.base ?? 0, h.rows.length - s.n);
        const db = new Database(join(h.dir, "ducter.db"));
        while (to > (h.base ?? 0) && h.rows[to - 1]!.hole) to--;
        for (const [t, n] of [["events", "seq"], ["events_fts", "rowid"], ["events_bg", "rowid"]]) db.query(`DELETE FROM ${t} WHERE ${n} > ?`).run(to);
        db.exec("DROP TRIGGER IF EXISTS spine_frozen_delete"); // one file, so a digest over them is lost with them
        db.query("DELETE FROM spine WHERE to_seq > ?").run(to);
        for (const id of [...h.told.keys()]) if (!db.query("SELECT 1 FROM spine WHERE id = ?").get(id)) h.told.delete(id);
        db.close();
        h.rows.length = to;
        this.say(h, 1);
        this.count("power cuts");
        break;
      }
      case "keep":
        if (h.copy) rmSync(h.copy.dir, { recursive: true, force: true });
        h.copy = { dir: `${h.dir}.copy${++this.n}`, rows: h.rows.map((r) => ({ ...r })), files: new Map(h.files), told: new Map(h.told), forgot: new Set([...h.forgot, ...(h.soon ?? [])]), links: new Map(h.links), owed: new Map(h.owed), unseen: new Set(h.unseen), begun: new Map(h.begun), ...(h.words ? { words: h.words } : {}), waits: h.waits, replaced: new Set(h.replaced) };
        cpSync(h.dir, h.copy.dir, COPY);
        break;
      case "rollback":
        if (!h.copy) break;
        rmSync(h.dir, { recursive: true });
        renameSync(h.copy.dir, h.dir);
        Object.assign(h, { ...h.copy, dir: h.dir, copy: undefined, linked: false, soon: [] });
        // Without its key it is a new one to what it had there.
        if (!readConfig(h.dir)) (h.line = [h.id, ...(h.line ?? [])]), (h.id = ++this.n);
        h.unread.clear();
        for (const f of this.folders.values()) f.known.delete(h.id);
        this.say(h, 2);
        this.anew();
        this.back = true;
        this.count("rolled back");
        break;
      case "relock": {
        const who = s.ghost ? this.ghost : h;
        const f = who && this.at(who);
        if (!who || !f) break;
        this.off = who.off;
        // Whatever becomes of it, the person goes on with the one they have: nobody asks again.
        const others = this.taken(who, f);
        this.deletes(who);
        const r = await this.done(who.dir, s.fault, (o) => newLock(who.dir, o));
        if (r === "killed") {
          this.drops(who); // whichever waits now, nobody has seen it
          break;
        }
        if (!r.ok) {
          must(s.ghost || s.fault || (["key_gone", "key_shut"].includes(r.why) && !this.keyIsHere(who)) || (r.why === "not_there" && this.isOther(who, f)) || (r.why === "another" && (others || this.behind(who, f) || this.tie(who, f) || this.ahead(who, f))) || (r.why === "unreachable" && this.down(f)), 5, `a new passphrase ended with ${r.why}, and nothing was in its way`);
          break;
        }
        this.shown.add(r.passphrase);
        // One for a place that waits for it, or for the one there is.
        must(this.opens(this.waiting(who) ?? f, r.passphrase), 6, "a new passphrase is shown, and it opens nothing");
        this.drops(who);
        who.waits = r.passphrase;
        if (!s.keeps) await this.written(who, s.fault), this.count("new passphrases");
        break;
      }
      case "written": {
        const who = s.ghost ? this.ghost : h;
        if (who?.waits && this.at(who)) await this.written(who, s.fault), this.count(s.ghost ? "written down on the old computer" : "written down later");
        break;
      }
      case "conflict": {
        const f = this.at(h);
        const names = [...(f?.all.keys() ?? [])].filter((n) => n.startsWith("key-") && !this.forged.has(n));
        const name = names[Math.floor(s.r * names.length)];
        if (!f || f.bucket || !name) break;
        f.set(name.replace(".json", " (conflicted copy 2026-01-05).json"), f.all.get(name)!.bytes, this.now);
        this.count("conflicted copies");
        break;
      }
      case "place":
        await this.setUp(h, this.disk(s.r), s.fault, s.fresh, s.keeps);
        this.count("places");
        break;
      case "move": {
        // As a move carries it, to another computer and back. `stale`: what the first one remembered of the place is still there.
        const [away, work, keep] = [`${h.dir}.away`, join(h.dir, "backup-work"), `${h.dir}.work`];
        cpSync(h.dir, away, COPY);
        h.linked = false;
        rmSync(join(away, "backup-work"), { recursive: true, force: true });
        if (s.stale && existsSync(work)) renameSync(work, keep);
        const home = h.dir;
        h.dir = away;
        this.anew();
        this.say(h, 2);
        this.now += DAY;
        await this.night(h);
        this.say(h, 1);
        rmSync(home, { recursive: true });
        renameSync(away, home);
        rmSync(work, { recursive: true, force: true });
        if (existsSync(keep)) renameSync(keep, work);
        h.dir = home;
        this.anew();
        this.count("moves");
        break;
      }
      case "lag": {
        const [f, key] = [this.at(h), this.keyOf(h)];
        if (!f || f.bucket || !key || this.ghost && this.woke || existsSync(join(h.dir, "backup-work", `wrote-${readConfig(h.dir)!.on!.mark}`))) break;
        const e = dice(1 + Math.floor(s.r * 1e9));
        const last = readStatus(h.dir).last?.name;
        const shown = this.lists(f, key).filter((x) => x.name === last || !last).flatMap(({ name, b }) => [name, ...allOf(b)]);
        for (const n of [...f.all.keys()].sort()) {
          if (!/^[mp]\//.test(n) || !OURS.test(n) || shown.includes(n) || f.hidden.names.has(n) || e() < 0.3) continue;
          f.hidden.names.add(n), f.coming.set(n, this.now + (s.first ? (n.startsWith("m/") ? 0.6 + 0.4 * e() : 0.5 * e()) : e()) * s.days * DAY);
        }
        this.count("lagging drives");
        break;
      }
      case "restore":
        await this.restore(s.r, s.hides, s.fault, s.newest, s.holds, s.late);
        break;
      case "again":
        await this.again(h, s.r, s.fault, s.forget);
        break;
      case "ghost": {
        this.woke = true;
        const g = this.ghost;
        const f = g && this.at(g);
        if (!g || !f) break;
        this.say(g, 1);
        this.now += 3_600_000;
        this.off = g.off;
        if (s.picks) stopBackups(g.dir), await this.setUp(g, dirname(f.root));
        else await this.night(g);
        this.count("ghosts");
        break;
      }
      case "neighbour": {
        const f = this.at(h);
        if (!f) break;
        this.other ??= this.newHome();
        if (!this.at(this.other)) await this.setUp(this.other, dirname(f.root));
        must(this.at(this.other) !== f, 3, "two Ducters in one folder");
        this.say(this.other, 2);
        await this.night(this.other);
        this.count("neighbours");
        break;
      }
      case "clock":
        h.off = s.hours * 3_600_000;
        this.odd = true;
        this.anew();
        this.count("wrong clocks");
        break;
      case "stuck":
        h.stuck = s.nights;
        break;
      case "stop":
        stopBackups(h.dir);
        break;
      case "lock":
        this.locked = true;
        break;
      case "drive":
        if (this.folders.size) break;
        this.drive = true;
        this.slowly = Boolean(s.slow);
        mkdirSync(join(this.root, "person"));
        symlinkSync(this.disk(0), join(this.root, "person", "Dropbox"));
        break;
      case "sky": {
        const f = this.at(h) ?? this.folders.get(this.disk(0));
        if (!f?.cloud) break;
        f.blind ||= s.how !== "full";
        f.sky = { full: s.how === "full" || Boolean(s.both), until: this.now + s.days * DAY, ...(s.how === "full" ? {} : { how: s.how }) };
        this.count(`the drive is ${s.how}`);
        break;
      }
      case "nokey": {
        const path = join(h.dir, "backup.key");
        if (!existsSync(path) || (s.how === "shut" && ROOT)) break;
        if (s.how === "gone") rmSync(path);
        else if (s.how === "empty") writeFileSync(path, "");
        else if (s.how === "other") writeFileSync(path, Buffer.alloc(32, s.nights).toString("base64"));
        else {
          chmodSync(path, 0);
          for (let i = 0; i < s.nights; i++) (this.now += DAY), await this.night(h);
          chmodSync(path, 0o600);
        }
        this.count(`key ${s.how}`);
        break;
      }
      case "oldgone": {
        const f = this.at(h);
        for (const x of [...this.folders.values()]) if (f && x !== f && !this.inUse(x) && !(this.locked && x.bucket) && this.passwords.has(x.id)) this.drop(x), this.count("old folder deleted");
        break;
      }
      case "hand":
        this.hand(h, s.what, s.r);
        break;
      case "unset": {
        const f = this.at(h);
        if (!f || readKey(h.dir) === "shut") break;
        s.lost ? rmSync(join(h.dir, "backup.json")) : writeFileSync(join(h.dir, "backup.json"), "{");
        await this.setUp(h, s.r === undefined ? dirname(f.root) : this.disk(s.r), s.fault);
        must(this.at(h) !== f, 6, "nobody knows where its backups went, and it goes on in the old place");
        this.count("without its settings");
        break;
      }
      case "twin":
        await this.twin(h, s.copied);
        break;
    }
    // Nor does anything but the person's word for the next one take out what was on somebody's paper.
    for (const h of [this.home, this.ghost, this.other]) for (const x of h?.replaced ?? []) for (const g of [h && this.at(h)]) if (g) this.goneIn.add(`${g.id} ${x}`);
    const isGone = (f: Folder, x: string) => this.dropped.has(x) || this.goneIn.has(`${f.id} ${x}`);
    if (!["hand", "otherdisk", "split", "oldgone"].includes(s.do) && !(s.do === "hurt" && s.of === "key"))
      for (const f of this.folders.values()) for (const x of f.out ? [] : (f.open ?? [])) must(this.opens(f, x) || isGone(f, x), 6, `a passphrase that was never replaced opens nothing after "${s.do}": the ${[...this.shown].indexOf(x) + 1}. of ${this.shown.size}`);
    if (s.do === "night" && clean && this.at(h)) {
      const [f, is] = [this.at(h)!, new Set<string>()];
      for (const x of f.known.get(h.id) ?? []) must(this.opens(f, x) || isGone(f, x), 6, `a passphrase whose files were spoilt opens nothing after a good night: the ${[...this.shown].indexOf(x) + 1}. of ${this.shown.size}`);
      this.eyes = "now";
      for (const x of this.shown) if (this.opens(f, x)) is.add(x);
      this.eyes = "all";
      f.known.set(h.id, is);
    }
    // Nobody's night lets a passphrase in that opened nothing before it.
    // But where the old computer still goes on, as the new one has made no backup there, the place is its own: its passphrase opens it.
    const old = this.ghost;
    const owns = (f: Folder, x: string) => Boolean(old && f === this.at(old) && f.turns.at(-1) === old.id && old.words === x) && s.do === "ghost";
    if ((s.do === "night" && !s.busy && this.at(this.home)?.root === stood) || (s.do === "ghost" && !s.picks))
      for (const f of this.folders.values()) for (const x of this.shown) must(!f.open || f.open.has(x) || before.has(`${f.id} ${x}`) || this.home.words === x || owns(f, x) || this.passwords.get(f.id) === x || !this.opens(f, x) || !f.open.size, 6, `a passphrase that was taken out opens it again: the ${[...this.shown].indexOf(x) + 1}. of ${this.shown.size}`);
    this.check(clean);
    if (s.do === "night" && clean && s.look !== undefined) await this.offered(s.look);
  }

  private inUse = (f: Folder) => [this.other, this.ghost].some((x) => x && this.at(x) === f);
  private drop(f: Folder): void {
    this.folders.delete(f.root);
    this.passwords.delete(f.id);
    for (const of of [this.truths, this.halves, this.checked]) for (const as of [...of.keys()]) if (as.startsWith(`${f.id} m/`)) of.delete(as);
    rmSync(f.root, { recursive: true, force: true });
  }
  private hand(h: Home, what: "rename" | "copy" | "delete" | "prune", r: number): void {
    const f = this.at(h);
    if (!f || (f.bucket && (this.locked || what === "rename" || what === "copy"))) return;
    this.count(`${what} by hand`);
    if (what === "delete") return this.drop(f), this.anew();
    if (what === "prune") {
      const names = [...f.all.keys()].filter((n) => LIST.test(n)).sort().slice(0, -1).filter((_, i) => (i * 7 + Math.floor(r * 10)) % 3 === 0);
      const [seen, key] = [this.known(h), this.keyOf(h)!];
      for (const n of names) {
        const b = this.open(f, n, key)?.list;
        if (b && seen.has(n)) f.pruned.set(b.at, 0);
        f.del(n);
        f.touched.add(n);
      }
      return;
    }
    f.pass(Infinity);
    const root = join(dirname(f.root), [`${basename(f.root)} (${1 + Math.floor(r * 5)})`, "Ducter Backup 7", "old backups"][Math.floor(r * 3)]!);
    if (existsSync(root)) return;
    cpSync(f.root, root, { recursive: true });
    const to = this.newFolder(root);
    // Whatever copies them gives them the time of now as often as not.
    const as = (r * 1000) % 1 < 0.5 ? this.t : undefined;
    for (const [n, x] of f.all) if (!f.strangers.has(n)) to.set(n, x.bytes, as ?? x.at);
    for (const n of f.touched) to.touched.add(n);
    for (const [n, x] of f.by) to.by.set(n, new Set(x));
    to.split = f.split;
    for (const n of f.thinned) to.thinned.add(n);
    to.out = f.out;
    for (const of of [this.truths, this.halves] as Map<string, unknown>[]) for (const [as, t] of [...of]) if (as.startsWith(`${f.id} m/`)) of.set(`${to.id} ${as.slice(f.id.length + 1)}`, t);
    this.folders.set(root, to);
    for (const as of [...this.goneIn]) if (as.startsWith(`${f.id} `)) this.goneIn.add(`${to.id} ${as.slice(f.id.length + 1)}`);
    // It calls itself what the other one does.
    for (const x of [this.home, this.ghost, this.home.copy]) if (x?.begun.has(f.id)) x.begun.set(to.id, x.begun.get(f.id)!);
    if (this.passwords.has(f.id)) this.passwords.set(to.id, this.passwords.get(f.id)!);
    if (what === "rename") this.drop(f), this.anew();
  }
  /** The lists this home knows to be in its place. */
  private known(h: Home): Set<string> {
    const work = join(h.dir, "backup-work");
    const of = (x: string) => (JSON.parse(readFileSync(join(work, x), "utf8")) as { lists?: string[] }).lists ?? [];
    return new Set(existsSync(work) ? readdirSync(work).filter((x) => x.startsWith("read-")).flatMap(of) : []);
  }
  /** One bundle, by hand, to another computer: a new Ducter there while the old one goes on. */
  private async twin(h: Home, copied?: boolean): Promise<void> {
    if (!this.at(h)) return;
    const [file, dir] = [join(this.root, `one${++this.n}.ducter`), join(this.root, `home${++this.n}`)];
    if (copied) cpSync(h.dir, dir, { recursive: true, preserveTimestamps: true });
    else await this.carried(h, file, dir);
    for (const d of ["media", "big", "apps/d"]) mkdirSync(join(dir, d), { recursive: true });
    const files = new Map([...h.files].filter(([p]) => existsSync(join(dir, p))));
    if (copied) (h.copied = this.at(h)?.id ?? ""), (this.named = true);
    this.woke = true;
    this.ghost = { id: ++this.n, dir, ...(copied ? { copied: h.copied!, line: [h.id, ...(h.line ?? [])] } : {}), rows: h.rows.map((x) => ({ ...x })), files, before: new Map(h.before), unread: new Set(), forgot: new Set([...h.forgot, ...(h.soon ?? [])]), linked: false, owed: new Map([...h.owed, ...(h.linked && !copied ? [[LINK, [{ bytes: Buffer.alloc(0), in: "" }]] as const] : [])]), told: new Map(h.told), unseen: new Set(), links: new Map(), begun: copied ? new Map([...h.begun].map(([id, x]) => [id, new Set(x)])) : new Map([...this.folders.values()].map((f) => [f.id, new Set([...f.all.keys()].filter((n) => LIST.test(n)))])), refused: 0, off: 0, stuck: 0, ...(h.words ? { words: h.words } : {}) };
    // The one that waits to be written down went along, unless it is for a place only the other one chose.
    const next = readConfig(dir)?.ways.fresh;
    if (h.waits && next && openLock({ id: "", lock: next }, h.waits)) this.ghost.waits = h.waits;
    this.say(this.ghost, 1);
    await this.night(this.ghost);
    if (copied) this.ghost.copied = h.copied!; // it took a name of its own, and the other hasn't been there since
    this.count("twins");
  }

  /** The disk goes in a drawer, and the other one of its name is plugged in: at first there is nothing on it. */
  private otherDisk(h: Home): void {
    const f = this.at(h);
    if (!f || f.bucket || this.ghost || this.other) return; // they'd be on it as well
    const [root, aside] = [f.root, (x: Folder) => join(this.root, `drawer${x.id}`)];
    const next = this.drawer.get(root);
    renameSync(root, aside(f));
    this.folders.delete(root);
    this.drawer.set(root, f);
    if (next) renameSync(aside(next), root), this.folders.set(root, next);
    this.anew();
    this.count("other disk");
  }

  /** A drive that kept two computers apart, and brings their folder together again: what is new at either is at both, and what one deleted is gone. */
  private async apart(h: Home): Promise<void> {
    const [f, g] = [this.at(h), this.ghost];
    if (!f || f.bucket || !g || this.at(g) !== f) return;
    f.pass(Infinity); // what is odd there is another step's
    const aside = join(this.root, `aside${++this.n}`); // no folder on any disk
    renameSync(f.root, aside);
    const base = new Set(f.all.keys());
    const there = this.newFolder(f.root);
    there.id = f.id;
    for (const [n, x] of f.all) if (!f.strangers.has(n)) there.set(n, x.bytes, x.at);
    for (const n of f.touched) there.touched.add(n);
    for (const [n, x] of f.by) there.by.set(n, new Set(x));
    there.turns = [...f.turns];
    this.folders.set(f.root, there);
    this.say(g, 2);
    await this.night(g);
    rmSync(f.root, { recursive: true, force: true });
    renameSync(aside, f.root);
    this.folders.set(f.root, f);
    for (const [n, x] of there.all) if (!there.strangers.has(n) && !f.all.has(n)) f.set(n, x.bytes, x.at), f.by.set(n, there.by.get(n) ?? new Set());
    for (const n of base) if (!there.all.has(n)) f.touched.add(n), f.del(n);
    for (const n of there.touched) f.touched.add(n);
    for (const n of there.thinned) f.thinned.add(n);
    f.split = true;
    this.wasHurt = true;
    this.count("brought together");
    this.now += 3_600_000;
    await this.night(g); // it wakes, and sees it
  }

  /** As a bundle, let in over there. */
  private async carried(h: Home, file: string, dir: string): Promise<void> {
    const w = await writeBundle({ dataDir: h.dir, out: file, passphrase: "made-up-passphrase", from: { computer: "made-up", os: "linux", partner: "P" }, goes: [], redo: [], stays: [], notes: [], includeBrowser: false });
    must(w.ok, 5, `no bundle: ${!w.ok && w.error}`);
    const r = await readBundle({ dataDir: dir, file, passphrase: "made-up-passphrase", machine: "another" });
    must(r.ok, 5, `the bundle doesn't open: ${!r.ok && r.error}`);
    must(arrive(dir, this.now), 5, "it can't be let in");
    settleMove(dir);
    // A bundle has no times, nothing of what can be run, and no empty folders: from here on it is as this one has it.
    for (const [path, bytes] of this.filesIn(dir)) this.marked(dir, path, bytes);
  }
  private async restore(r: number, hides?: number, fault?: Fault, newest?: boolean, holds?: boolean, late?: boolean): Promise<void> {
    const was = this.home;
    this.eyes = "now";
    await this.restores(r, hides, fault, newest, holds).finally(() => (this.eyes = "all"));
    if (!late || this.home === was || !this.at(was)) return;
    for (const x of this.forget(was, r)) was.forgot.add(x);
    await this.night(was);
    this.count("forgotten by the old one");
  }
  private async restores(r: number, hides?: number, fault?: Fault, newest?: boolean, holds?: boolean): Promise<void> {
    const was = this.home;
    const [f, key] = [this.at(was), this.keyOf(was)];
    const old = f && this.passOf(f);
    const pass = old && (this.olds.find((x) => x !== old && (r * 50) % 1 < 0.5 && this.opens(f, x)) ?? old);
    if (!f || !key || !pass) return; // its page asks for a new one first
    const dir = join(this.root, `home${++this.n}`);
    if (hides) {
      const lists = this.lists(f, key);
      // With what those lists name themselves, too.
      const some = 1 + (Math.floor(r * 10) % 3);
      const shown = new Set((newest ? lists.slice(some) : lists.slice(0, some)).flatMap(({ name, b }) => [name, ...allOf(b), ...allOf(this.open(f, name, key)!.list!)]));
      f.hidden = { names: new Set([...lists.flatMap(({ name, b }) => [name, ...allOf(b)]).filter((x) => !shown.has(x)), ...[...f.all.keys()].filter((x, i) => x.startsWith("f/") && (i * 7 + Math.floor(r * 100)) % 4 === 0)]), until: this.now + hides * DAY };
      this.count("hidden");
    }
    this.off = 0;
    this.undated();
    const look = await lookBack(dir, pick(dirname(f.root)), pass, this.job(undefined, () => {}));
    const l = look.ok ? [look, ...(look.more ?? [])].find((x) => this.rootOf(x.at.where) === f.root) : undefined;
    if (!look.ok) return must(!this.lists(f, key).some(({ name, b }) => !f.hidden.names.has(name) && !this.isBroken(f, key, b)), 1, `nothing is offered (${look.why})`);
    if (!l) return must(!this.lists(f, key).some(({ name, b }) => !f.hidden.names.has(name) && !this.isBroken(f, key, b)), 1, "a folder this passphrase opens isn't offered");
    // Mostly the newest.
    const one = l.backups[r < 0.6 ? 0 : Math.floor(((r - 0.6) / 0.4) * l.backups.length)]!;
    // Files of the person's lie there, and nobody ever said anything to it: they are put aside, all of them, and that is said.
    const mine = holds ? { "media/mine.txt": "mine", "projects.json": '[{"path":"/h/mine"}]', "saved/signins/made-up.json": "locked", "never heard of/x": "x" } : {};
    for (const [path, words] of Object.entries(mine)) mkdirSync(dirname(join(dir, path)), { recursive: true }), writeFileSync(join(dir, path), words);
    const bring = (x?: Fault) => this.done(dir, x, (o) => bringBack({ ...o, dataDir: dir, at: l.at, passphrase: pass, id: one.id, machine: "another" }));
    let b = await bring(fault);
    if (fault && (b === "killed" || !b.ok)) {
      must(!existsSync(incomingOf(dir)), 1, "half a Ducter waits to be let in");
      b = await bring();
    }
    if (b === "killed") return;
    if (!b.ok) return must((b.why === "damaged" || (b.why === "unreachable" && f.shut.size > 0)) && this.isBroken(f, key, this.lists(f, key).find((x) => x.name === one.id.split("#")[0])!.b), 1, `${one.id} is offered and doesn't come back: ${b.why}`);
    const name = one.id.split("#")[0]!;
    const got = this.sameHome(f, { name, b: this.lists(f, key).find((x) => x.name === name)!.b }, incomingOf(dir), b.missing, key);
    must(arrive(dir, this.now), 5, "it can't be let in");
    settleMove(dir);
    if (holds) {
      const { aside } = JSON.parse(readFileSync(join(dir, "move-arrived.json"), "utf8")) as { aside?: { at: string } };
      for (const [path, words] of Object.entries(mine)) must(aside && existsSync(join(aside.at, path)) && readFileSync(join(aside.at, path), "utf8") === words, 3, `${path} lay there before it came back, and is nowhere now`);
      this.count("came back over files");
    }
    for (const d of ["media", "big", "apps/d"]) mkdirSync(join(dir, d), { recursive: true });
    // Whoever goes for good takes nothing along of what the person replaced there.
    for (const x of this.ghost?.replaced ?? []) this.retired.add(x);
    this.ghost = was;
    this.woke = false;
    const t = this.truths.get(`${f.id} ${name}`)!;
    // What isn't in it any more was forgotten.
    const forgot = new Set(got.rows.flatMap((x) => (x.starts ? this.first.get(is(x))!.filter((y) => !x.starts!.includes(y)) : [])));
    const owed = new Map<string, Owed[]>();
    for (const e of readLeft(dir)!.files) {
      const had = t.owed.get(e.path)?.find((o) => this.same(o, e.part));
      const some = t.maybe?.get(e.path)?.filter((x) => x !== undefined);
      const was = t.first.files.find((x) => x.path === e.path);
      const o = had ?? { bytes: t.files.get(e.path) ?? some?.[0] ?? t.small.get(e.path) ?? Buffer.alloc(0), in: name, ...(e.part ? { part: { pieces: e.part.pieces, f: f.id } } : {}), ...(was?.asOf ? { or: this.versions.get(e.path) ?? [] } : some ? { or: some } : {}), ...(was?.torn ? { torn: true as const } : {}) };
      owed.set(e.path, [...(owed.get(e.path) ?? []), o]);
    }
    // One that was damaged or gone just then, and is back some days later, is as one that wasn't shown.
    const unseen = new Set([...[...f.all.keys()].filter((n) => f.hidden.names.has(n)), ...f.heals.keys()].filter((n) => LIST.test(n) && Number(n.slice(2, 10)) > Number(name.slice(2, 10))));
    const { no: _n, old: _o, ...came } = got;
    // What it couldn't see was forgotten it hears once it is shown, if it goes on there; another place may know nothing of it.
    const heard = ![...f.hidden.names, ...f.shut.keys(), ...f.touched].some((n) => n.startsWith(FORGETS));
    this.home = { id: ++this.n, dir, ...came, base: came.rows.length, owed, unseen, before: new Map(was.before), unread: new Set(), forgot: new Set([...forgot, ...(heard && !this.late ? this.knownAt(f) : [])]), linked: false, soon: [], words: pass, begun: new Map([...this.folders.values()].filter((x) => x === f || [...x.all.keys()].some((n) => n.startsWith("place-") && f.all.has(n))).map((x) => [x.id, new Set([...x.all.keys(), ...x.heals.keys()].filter((n) => LIST.test(n)))])), refused: 0, off: 0, stuck: 0 };
    for (const [p, x] of was.files) this.home.before.set(p, [...(was.before.get(p) ?? []), x]);
    for (const [p, x] of got.files) this.home.before.set(p, [...(this.home.before.get(p) ?? []), x]);
    this.passwords.set(f.id, pass);
    if (pass !== old) this.count("back with an old passphrase");
    this.say(this.home, 2); // it says that it is back
    this.anew();
    this.count("restored");
  }
  end(): void {
    rmSync(this.root, { recursive: true, force: true });
  }
}

// ---------- running one, and cutting it down ----------

export async function live(steps: Step[], onEnd?: (l: Life) => void): Promise<{ at: number; error: Error } | undefined> {
  const life = new Life();
  let i = 0;
  try {
    for (; i < steps.length; i++) await life.step(steps[i]!);
    return undefined;
  } catch (e) {
    return { at: i, error: e as Error };
  } finally {
    onEnd?.(life);
    life.end();
  }
}
/** The fewest of these steps that still break the same rule. */
export async function shortest(steps: Step[], broke: { at: number; error: Error }, ms = 60_000): Promise<{ steps: Step[]; error: Error }> {
  const kind = (e: Error) => (/^rule \d/.exec(e.message) ?? [e.message.slice(0, 40)])[0];
  let now = steps.slice(0, broke.at + 1);
  let error = broke.error;
  const until = Date.now() + ms;
  for (let size = Math.ceil(now.length / 2); Date.now() < until; ) {
    let cut = false;
    for (let i = 0; i < now.length && Date.now() < until; ) {
      const less = [...now.slice(0, i), ...now.slice(i + size)];
      const r = less.length ? await live(less) : undefined;
      if (r && kind(r.error) === kind(broke.error)) (now = less.slice(0, r.at + 1)), (error = r.error), (cut = true);
      else i += size;
    }
    if (size === 1 && !cut) break;
    size = Math.ceil(size / 2);
  }
  return { steps: now, error };
}
export const written = (steps: Step[]) => steps.map((s) => `  ${JSON.stringify(s)},`).join("\n");
