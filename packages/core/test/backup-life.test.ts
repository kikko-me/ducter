// D1212: whole made-up lives over the real backup engine (backup-life.ts says what must hold). In every run: the short
// lives that once broke something, and a few at random from fixed seeds. About a minute in all, and worth it: what
// they catch (a good backup deleted, forgotten words back in one, a folder two Ducters write in) needs several nights in
// a row, each with its own trouble, which no single test sets up.
// The long run: `scripts/backup-lives.sh`, or DUCTER_LIVES="<first seed>+<how many>" for one part of it.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { lifeOf, live, really, shortest, type Step, written } from "./backup-life.ts";

const env = { ...process.env };
const warn = console.warn;
beforeAll(() => {
  process.env.DUCTER_SAVED_KEY = "file";
  process.env.DUCTER_BACKUP_DISKS = "off";
  console.warn = () => {}; // what the place does wrong here is said each time
});
afterAll(() => {
  if (env.DUCTER_LIFE_S3) console.log(`the real store: ${JSON.stringify(really)}`);
  console.warn = warn;
  for (const k of ["DUCTER_SAVED_KEY", "DUCTER_BACKUP_DISKS"]) if (env[k] === undefined) delete process.env[k];
    else process.env[k] = env[k];
});

/** Each found by the long run, and cut down by it. */
/** Each kind of place, and how a life gets there. */
const PLACES: [string, Step[]][] = [["a folder", []], ["another disk", [{ do: "place", r: 0.4 }]], ["a bucket", [{ do: "place", r: 0.9 }]], ["a drive", [{ do: "drive" }]]];
const ONCE: Record<string, Step[]> = {
  "back to an earlier place, cut off half way: the passphrase of then still opens what is there": [
    { do: "place", r: 0.38808954623527825 },
    { do: "place", r: 0.974568139994517 },
    { do: "relock", fault: { kind: "late" } },
    { do: "place", r: 0.3369563175365329, fault: { kind: "fail", at: 9 } },
  ],
  "words forgotten here don't come back from what another place still has of them": [
    { do: "say", n: 6 },
    { do: "say", n: 4 },
    { do: "night", hours: 26 },
    { do: "place", r: 0.9 },
    { do: "keep" },
    { do: "forget", r: 0.1 },
    { do: "night", hours: 20 },
    { do: "rollback" },
    { do: "night", hours: 24 },
    { do: "restore", r: 0.44 },
    { do: "place", r: 0.07 },
    { do: "night", hours: 21 },
  ],
  "one that comes back from an older backup goes on forgetting what was forgotten after it": [
    { do: "night", hours: 25 },
    { do: "place", r: 0.76 },
    { do: "night", hours: 22 },
    { do: "forget", r: 0.48 },
    { do: "night", hours: 22 },
    { do: "restore", r: 0.95 },
    { do: "place", r: 0.13 },
    { do: "night", hours: 20 },
    { do: "night", hours: 21, look: 0.64 },
  ],
  "a list that can be mended doesn't hold up what was to be forgotten": [
    { do: "night", hours: 24 },
    { do: "night", hours: 24 },
    { do: "forget", r: 0.61 },
    { do: "hurt", what: "swap", of: "m", r: 0.74 },
    { do: "night", hours: 21 },
  ],
  "what a late listing hides from the forgetting goes the night after": [
    { do: "night", hours: 25 },
    { do: "forget", r: 0.66 },
    { do: "night", hours: 27, fault: { kind: "late" } },
    { do: "night", hours: 20 },
  ],
  "a folder that another Ducter goes on in isn't taken again by the one it came from": [
    { do: "night", hours: 21 },
    { do: "restore", r: 0.57 },
    { do: "night", hours: 21 },
    { do: "ghost", picks: true },
  ],
  "one that came back from an older backup isn't kept out by the newer one it couldn't see yet": [
    { do: "night", hours: 25 },
    { do: "say", n: 1 },
    { do: "night", hours: 27 },
    { do: "restore", r: 0.96, fault: { kind: "late" } },
    { do: "night", hours: 21 },
  ],
  "a backup the place doesn't list yet keeps what it is made of, also while something is forgotten": [
    { do: "night", hours: 20, fault: { kind: "short", at: 4 } },
    { do: "night", hours: 24 },
    { do: "forget", r: 0.08 },
    { do: "cache", how: "gone" },
    { do: "place", r: 0.31, fault: { kind: "late" } },
    { do: "night", hours: 27, fault: { kind: "late" } },
  ],
  "its own folder is its own after a power cut, and with an older copy of its home": [
    { do: "night", hours: 25 },
    { do: "keep" },
    { do: "say", n: 9 },
    { do: "night", hours: 25 },
    { do: "powercut", n: 5 },
    { do: "place", r: 0 },
    { do: "night", hours: 27 },
    { do: "rollback" },
    { do: "place", r: 0 },
    { do: "night", hours: 22 },
  ],
  "a folder that was deleted and made again counts from the start: a twin in it is seen": [
    { do: "night", hours: 22 },
    { do: "restore", r: 0.6 },
    { do: "hand", what: "delete", r: 0.87 },
    { do: "night", hours: 23 },
    { do: "twin" },
    { do: "night", hours: 26 },
  ],
  "a clock that jumps ahead isn't a month that went by: what the place hides stays": [
    { do: "night", hours: 20 },
    { do: "night", hours: 25 },
    { do: "restore", r: 0.05, hides: 21 },
    { do: "night", hours: 21 },
    { do: "night", hours: 24 },
    { do: "night", hours: 21 },
    { do: "night", hours: 27 },
    { do: "night", hours: 24 },
    { do: "night", hours: 22 },
    { do: "clock", hours: 960 },
    { do: "night", hours: 27, look: 0.6 },
    { do: "say", n: 8 },
    { do: "night", hours: 26 },
  ],
  "an old passphrase that one key file brought back still opens: whoever comes back with it can go on using it": [
    { do: "night", hours: 24 },
    { do: "relock" },
    { do: "night", hours: 24 },
    { do: "hurt", what: "swap", of: "key", r: 0.9 },
    { do: "restore", r: 0.1 },
    { do: "night", hours: 24 },
    { do: "look", r: 0.5 },
  ],
  "a stretch of the Log that went bad: the rest still comes back": [
    { do: "say", n: 60 },
    { do: "night", hours: 24 },
    { do: "hurt", what: "cut", of: "log", r: 0.4 },
    { do: "look", r: 0.5 },
    { do: "restore", r: 0.2 },
    { do: "night", hours: 24, look: 0.5 },
  ],
  "an older copy of a home sees that its twin goes on": [
    { do: "night", hours: 27 },
    { do: "keep" },
    { do: "powercut", n: 10 },
    { do: "night", hours: 22 },
    { do: "night", hours: 24 },
    { do: "twin" },
    { do: "rollback" },
    { do: "night", hours: 27 },
  ],
  // What docs/backup.md tells people to do, or says they may, sentence by sentence, in a bucket and in a folder.
  ...Object.fromEntries(
    [0.9, 0.1].map((r) => [
      `the page's advice, in a ${r > 0.5 ? "bucket" : "folder"}`,
      [
        { do: "place", r },
        { do: "night", hours: 24, look: 0.3 },
        { do: "relock", keeps: true }, // "until you say that you've written it down, the old one still opens them too"
        { do: "night", hours: 24, look: 0.6 },
        { do: "relock" },
        { do: "place", r, fresh: true }, // "start in a new place with a passphrase of its own"
        { do: "night", hours: 24 },
        { do: "oldgone" }, // "the old folder still opens with the old passphrase, so delete it"
        { do: "night", hours: 24, look: 0.1 },
        { do: "restore", r: 0.99 }, // "bring it back"
        { do: "say", n: 5 },
        { do: "night", hours: 24, look: 0.7 },
        { do: "hand", what: "copy", r: 0.1 }, // "you can also choose the folder itself, whatever its name is by now"
        { do: "hand", what: "rename", r: 0.9 },
        { do: "night", hours: 24 },
        { do: "night", hours: 24, look: 0.202 },
        { do: "stop" },
        { do: "night", hours: 24 }, // turned off and on again
        { do: "move", stale: false }, // a move takes it along
        { do: "night", hours: 24 },
        { do: "lock" }, // "lock objects in the bucket for 90 days"
        { do: "forget", r: 0.2 },
        { do: "relock" }, // "so a new passphrase still works"
        ...Array.from({ length: 8 }, (): Step => ({ do: "night", hours: 24 })),
        { do: "restore", r: 0.5 }, // "an earlier one"
        { do: "ghost", picks: true }, // "only one of the two may run"
        { do: "night", hours: 24, look: 0.4 },
      ] satisfies Step[],
    ]),
  ),
};
const quiet = (n: number, look?: number): Step[] => Array.from({ length: n }, (_, i): Step => ({ do: "night", hours: 24, ...(look !== undefined && i === n - 1 ? { look } : {}) }));
/** The fourth attack's findings (each put back alone makes its life here fail). */
Object.assign(ONCE, {
  "one file that can't be read for weeks: all the rest is read back and cleared": [...quiet(2), { do: "file", r: 0.3, size: 3000 }, ...quiet(2), { do: "shut", of: "p", r: 0.1, days: 60, stays: true }, ...quiet(32, 0.2), { do: "restore", r: 0.9 }, ...quiet(2, 0.1)],
  "one stretch of the Log that can't be read for weeks": [{ do: "say", n: 9 }, ...quiet(3), { do: "shut", of: "log", r: 0.1, days: 20 }, ...quiet(24, 0.2), { do: "restore", r: 0.9 }, ...quiet(4, 0.1)],
  "bytes a drive can't read for some weeks are there again, and nothing was given up for them": [{ do: "file", r: 0.3, size: 3000 }, ...quiet(1), ...Array.from({ length: 6 }, (): Step => ({ do: "unfile", r: 0.1 })), ...quiet(1), ...[0, 0.2, 0.4, 0.6, 0.8, 0.95].map((r): Step => ({ do: "hurt", what: "empty", of: "p", r, days: 26 })), ...quiet(30, 0.4)],
  "invented key files beside the real ones": [...quiet(1), { do: "forge", r: 0.6 }, ...quiet(1, 0.2), { do: "relock" }, { do: "forge", r: 0.2 }, ...quiet(1, 0.2)],
  "a home that came back with a hole says so in each backup, keeps the one that has it, and gets it back by Try again": [...[1, 2, 3].flatMap((): Step[] => [{ do: "say", n: 20 }, ...quiet(1)]), { do: "hurt", what: "empty", of: "log", r: 0.1, days: 24 }, { do: "restore", r: 0.1 }, ...quiet(20, 0.1), { do: "again", r: 0.3 }, ...quiet(16, 0.1), { do: "again", r: 0.3 }, ...quiet(2, 0.1)],
  "the computer that was given up wakes, and lets no old passphrase in": [...quiet(2), { do: "restore", r: 0.1 }, ...quiet(1), { do: "relock" }, ...quiet(2), { do: "ghost" }, ...quiet(1, 0.2)],
  "the one that was given up goes on where its drive didn't see the other": [...quiet(3), { do: "restore", r: 0.1 }, ...quiet(2), { do: "split" }, ...quiet(12, 0.2)],
  "its media are linked to the disk its backups are on": [{ do: "place", r: 0.3 }, ...quiet(1), { do: "near" }, ...quiet(2, 0.2)],
  "a home that changes while the night is at it": [...quiet(1), ...[1, 2, 3, 5, 8, 13, 21].flatMap((busy): Step[] => [{ do: "say", n: 2 }, { do: "night", hours: 24, busy, look: 0.1 }]), ...quiet(1, 0.2)],
  // Found by these lives once they had learnt all that.
  "after a power cut, and with the backups in between gone, no backup from before it lends its words": [...quiet(1), { do: "say", n: 9 }, ...quiet(1), { do: "powercut", n: 5 }, { do: "say", n: 2 }, ...quiet(1), { do: "say", n: 7 }, ...quiet(9), { do: "hurt", what: "lose", of: "log", r: 0.6 }, { do: "look", r: 0.1 }, { do: "look", r: 0.5 }, { do: "look", r: 0.9 }],
} satisfies Record<string, Step[]>);
const files = [0.05, 0.2, 0.4, 0.55].map((r): Step => ({ do: "file", r, size: 3000 }));
/** The fifth attack's, the same way. */
Object.assign(ONCE, {
  "files a drive hadn't fetched when it came back: here with Try again, however late, and in some backup until then": [...quiet(1), ...files, ...quiet(1), ...[0.1, 0.3, 0.5, 0.7, 0.9].map((r): Step => ({ do: "shut", of: "p", r, days: 12 })), { do: "restore", r: 0.1 }, { do: "again", r: 0.3 }, ...quiet(40, 0.1), { do: "again", r: 0.3 }, ...quiet(1, 0.1)],
  "backed up again before they were here, and that one brought back: still the person's": [...quiet(1), ...files, ...quiet(1), ...[0.1, 0.3, 0.5, 0.7, 0.9].map((r): Step => ({ do: "shut", of: "p", r, days: 12 })), { do: "restore", r: 0.1 }, ...quiet(2), { do: "restore", r: 0.1 }, ...quiet(14, 0.1), { do: "again", r: 0.3 }, ...quiet(1, 0.1)],
  "a folder nobody here may open lies beside it": [{ do: "place", r: 0.3 }, ...quiet(1), { do: "wall" }, ...quiet(1, 0.2), { do: "place", r: 0.3, fresh: true }, ...quiet(1, 0.2), { do: "restore", r: 0.1 }, ...quiet(1)],
  "newer backups turn up after it came back": [...[1, 2, 3, 4, 5].flatMap((): Step[] => [{ do: "say", n: 3 }, ...quiet(1)]), { do: "restore", r: 0.1, hides: 3, newest: true }, ...quiet(45, 0.1)],
  "every key file is empty, again and again": [...quiet(1), ...Array.from({ length: 12 }, (): Step[] => [{ do: "hurt", what: "empty", of: "key", r: 0, every: true }, ...quiet(1, 0.2)]).flat(), { do: "relock" }, ...quiet(1, 0.2)],
  "two disks of one name in turn": [{ do: "place", r: 0.3 }, ...[1, 2, 3, 4].flatMap((i): Step[] => [...quiet(3, 0.2), ...(i === 2 ? [{ do: "relock" } as const] : []), { do: "otherdisk" }, { do: "say", n: 3 }]), ...quiet(3, 0.2)],
} satisfies Record<string, Step[]>);
/** Seed 1004's. */
Object.assign(ONCE, {
  "a drive's folder copied by hand and the first one deleted: what had left from that one isn't said of the copy": [{ do: "drive", slow: true }, { do: "say", n: 7 }, { do: "night", hours: 21 }, { do: "hand", what: "copy", r: 0.5157086204271764 }, { do: "night", hours: 24 }, { do: "hand", what: "delete", r: 0.7796947569586337 }, { do: "night", hours: 23 }],
} satisfies Record<string, Step[]>);
/** The sixth attack's: what a place is locked with, and what a home that came back counts as back. */
const away = (days: number): Step[] => [0.1, 0.3, 0.5, 0.7, 0.9].map((r): Step => ({ do: "shut", of: "p", r, days }));
const noList: Step = { do: "shut", of: "m", r: 0, every: true, days: 1 };
Object.assign(ONCE, {
  "an older version is here meanwhile, and no list can be read for a night": [...files, ...quiet(1), ...files, ...quiet(1), ...away(12), { do: "restore", r: 0.05 }, noList, ...quiet(5), noList, ...quiet(12, 0.2), { do: "again", r: 0.3 }, ...quiet(1, 0.2)],
  "the person works on the older one, and deletes another, before the right ones come": [...files, ...quiet(1), ...files, ...quiet(1), ...away(12), { do: "restore", r: 0.05 }, ...quiet(5), { do: "file", r: 0.3, size: 900 }, { do: "unfile", r: 0.9 }, ...quiet(12, 0.2), { do: "again", r: 0.3 }, ...quiet(1, 0.2)],
  "a drive that takes days for each change, and back from it at any moment": [{ do: "drive" }, { do: "place", r: 0.1 }, ...[1, 2, 3].flatMap((): Step[] => [...files, { do: "say", n: 9 }, { do: "forget", r: 0.2 }, ...quiet(2), { do: "relock" }, ...quiet(2), { do: "restore", r: 0.05 }]), ...quiet(12, 0.2)],
  "backups go elsewhere with things outstanding": [{ do: "place", r: 0.1 }, ...files, { do: "say", n: 30 }, ...quiet(2), ...away(9), { do: "restore", r: 0.05 }, ...quiet(1), { do: "place", r: 0.5 }, ...quiet(3), { do: "place", r: 0.1, fresh: true }, ...quiet(12, 0.2), { do: "again", r: 0.3 }, ...quiet(1, 0.2)],
  "the key is gone here, empty, another's, or can't be read": (["shut", "gone", "empty", "other"] as const).flatMap((how): Step[] => [{ do: "say", n: 3 }, ...quiet(1), { do: "nokey", how, nights: 2 }, ...quiet(2), { do: "restore", r: 0.05 }, ...quiet(1, 0.2)]),
  "a file nobody can read is written to all the while, and that backup is brought back": [...files, ...quiet(1), { do: "unread", r: 0.3 }, ...quiet(2), { do: "restore", r: 0.05 }, ...quiet(3, 0.2)],
  "the computer is lost before the old passphrase was out": [...quiet(2), { do: "relock" }, { do: "restore", r: 0.05 }, ...quiet(6, 0.2)],
  "the folder is copied and has another name, and it is turned off and on": [{ do: "place", r: 0.1 }, ...quiet(2), { do: "hand", what: "copy", r: 0.1 }, { do: "off", days: 2 }, { do: "hand", what: "rename", r: 0.9 }, { do: "stop" }, ...quiet(3, 0.2), { do: "restore", r: 0.05 }, ...quiet(2, 0.2)],
  "an older copy of the home finds a passphrase there that nobody had written down": [...quiet(1), { do: "keep" }, { do: "relock", keeps: true }, ...quiet(1), { do: "rollback" }, ...quiet(2), { do: "restore", r: 0.05 }, ...quiet(2, 0.2)],
  "an older copy of the home, put back, says what is here again of what was forgotten after it": [{ do: "say", n: 30 }, ...quiet(2), { do: "keep" }, { do: "forget", r: 0.05 }, ...quiet(2), { do: "rollback" }, ...quiet(3)],
  "back again and again from what was forgotten in between: the words stay away": [{ do: "say", n: 30 }, ...quiet(3), { do: "restore", r: 0.05, hides: 8 }, ...quiet(1), { do: "restore", r: 0.2, hides: 15 }, ...[0.1, 0.5, 0.9].map((r): Step => ({ do: "forget", r })), ...quiet(1), { do: "restore", r: 0.7 }, { do: "restore", r: 0.9 }, ...quiet(1), { do: "say", n: 2 }, { do: "stop" }, ...quiet(17, 0.2)],
  "the computer that was given up wakes, and finds two newer passphrases there, one of them not written down yet": [{ do: "night", hours: 24 }, { do: "restore", r: 0.06517836963757873 }, { do: "clock", hours: -21600 }, { do: "relock", keeps: true }, { do: "night", hours: 20 }, { do: "ghost", picks: false }],
  "a key file with the old passphrase in it lies there under the new one's name": [{ do: "night", hours: 21 }, { do: "night", hours: 23 }, { do: "relock" }, { do: "hurt", what: "swap", of: "key", r: 0.8661245054099709 }, { do: "night", hours: 24 }, { do: "night", hours: 25 }, { do: "night", hours: 26, look: 0.20059355511330068, fault: { kind: "cut", at: 22 } }, { do: "night", hours: 25 }],
  "a backup with words that were forgotten shows up late, where nothing may be replaced yet: said as long as it has them": [
    { do: "say", n: 29 },
    { do: "place", r: 0.9 },
    { do: "restore", r: 0.18612006516195834 },
    { do: "night", hours: 24 },
    { do: "look", r: 0.9577846804168075 },
    { do: "restore", r: 0.31964418455027044, hides: 21 },
    { do: "restore", r: 0.051849146373569965, hides: 5, newest: true },
    { do: "night", hours: 25, fault: { kind: "half", at: 6 } },
    { do: "say", n: 5 },
    { do: "ghost", picks: true },
    { do: "night", hours: 23, busy: 8, look: 0.3254050714895129, fault: { kind: "full" } },
    { do: "night", hours: 21, fault: { kind: "cut", at: 10 } },
    { do: "lock" },
    { do: "night", hours: 26, look: 0.323747027432546 },
    { do: "night", hours: 27 },
    { do: "night", hours: 23 },
    { do: "night", hours: 22 },
  ],
} satisfies Record<string, Step[]>);
/** The tenth's: what is said for sure stays so whenever it is said, a clock is no reason to do anything, and what lies there already stays the person's. */
Object.assign(ONCE, {
  "forgotten at every moment of Try again, and between it and the start": [{ do: "say", n: 40 }, ...files, ...quiet(1), ...[0, 1, 2, 4, 7, 11, 16].flatMap((forget): Step[] => [{ do: "say", n: 14 }, ...quiet(1), ...[0.1, 0.5, 0.9].map((r): Step => ({ do: "shut", of: "log", r, days: 2 })), { do: "restore", r: 0.1 }, ...quiet(3), { do: "again", r: 0.358, forget }, ...quiet(1, 0.2)])],
  "the old computer forgets something while the new one is being set up, twice over": [{ do: "say", n: 40 }, ...quiet(2), { do: "restore", r: 0.1, late: true }, ...quiet(2, 0.2), { do: "say", n: 20 }, ...quiet(1), { do: "restore", r: 0.05, late: true, holds: true }, ...quiet(9, 0.2)],
  "a clock at a time that can't be, ahead and behind, in a folder and in a bucket": [0.1, 0.9].flatMap((r): Step[] => [{ do: "place", r }, ...quiet(2), ...[24 * 400, 0, -24 * 900, 0, -24 * 40, 0, 24 * 60].flatMap((hours): Step[] => [{ do: "clock", hours }, { do: "forget", r: 0.2 }, ...quiet(3), { do: "restore", r: 0.05 }, ...quiet(1, 0.2)])]),
  "it comes back where files of the person's lie, and once more": [...files, ...quiet(1), { do: "restore", r: 0.05, holds: true }, ...quiet(1), { do: "restore", r: 0.05, holds: true }, ...quiet(1, 0.2)],
} satisfies Record<string, Step[]>);
/** The twelfth's: every passphrase that was ever on paper opens what it opened, until the person replaces it there. */
Object.assign(ONCE, {
  "where backups go is damaged or lost, before and after a new passphrase, on this computer and the next": [true, false].flatMap((lost): Step[] => [...quiet(2), { do: "unset", lost }, ...quiet(1), { do: "relock" }, ...quiet(1), { do: "unset", lost: !lost, r: 0.6 }, ...quiet(1), { do: "restore", r: 0.05 }, { do: "unset", lost }, ...quiet(1), { do: "unset", lost, fault: { kind: "kill", at: 3 } }, ...quiet(3, 0.2)]),
  "back with the older passphrase, and then every key file is spoilt": [...quiet(1), { do: "relock" }, { do: "restore", r: 0.2873590993694961 }, { do: "hurt", what: "empty", of: "key", r: 0.4, every: true }, ...quiet(2)],
  "an older copy of the home, a night, and then every key file is spoilt": [...quiet(1), { do: "keep" }, { do: "relock" }, ...quiet(2), { do: "rollback" }, ...quiet(1), { do: "hurt", what: "empty", of: "key", r: 0.4, every: true }, ...quiet(2)],
  "an older copy of the home, with a passphrase that was replaced since": [...quiet(1), { do: "keep" }, { do: "relock" }, ...quiet(2), { do: "rollback" }, ...quiet(2), { do: "relock" }, ...quiet(2), { do: "restore", r: 0.05 }, ...quiet(3, 0.2)],
} satisfies Record<string, Step[]>);
/** The thirteenth's: each passphrase that was on a screen, tried after every step. */
Object.assign(ONCE, {
  "a new passphrase nobody writes down for a week, and then somebody does": [...quiet(1), { do: "relock", keeps: true }, ...quiet(7), { do: "relock", keeps: true }, ...quiet(2), { do: "written" }, ...quiet(3)],
  "one that nobody writes down, and every key file is spoilt meanwhile": [...quiet(1), { do: "relock", keeps: true }, ...quiet(2), { do: "hurt", what: "empty", of: "key", r: 0, every: true }, ...quiet(2), { do: "restore", r: 0 }, ...quiet(1)],
  "one that nobody writes down, and then another place": [...quiet(1), { do: "relock", keeps: true }, ...quiet(1), { do: "place", r: 0.6 }, ...quiet(2), { do: "restore", r: 0 }, ...quiet(1)],
  "a place that takes the new passphrase's files and keeps nothing": [...quiet(2), { do: "relock", fault: { kind: "yes", at: 1 } }, { do: "written" }, ...quiet(2)],
  "written down on the old computer once the new one goes on, and one more is made there": [...quiet(1), { do: "relock", keeps: true }, { do: "restore", r: 0.1 }, { do: "relock", ghost: true, keeps: true }, { do: "written", ghost: true }, ...quiet(3), { do: "relock" }, ...quiet(2)],
  "a drive keeps a key file twice, and the passphrase is replaced": [...quiet(1), { do: "conflict", r: 0.1 }, { do: "conflict", r: 0.9 }, { do: "relock" }, ...quiet(6)],
  "the same in a drive's own folder, where each goes a week later": [{ do: "drive" }, ...quiet(1), { do: "conflict", r: 0.1 }, { do: "conflict", r: 0.9 }, { do: "relock" }, ...quiet(24)],
  "Try again where the place has lost its mark": [...quiet(1), { do: "hurt", what: "lose", of: "key", r: 0.78 }, { do: "again", r: 0.6 }, ...quiet(1)],
  "the old computer forgets something while the new one asks again": [{ do: "say", n: 24 }, ...quiet(1), { do: "restore", r: 0.26, holds: true, late: true }, { do: "again", r: 0.8, forget: 8 }, ...quiet(2)],
  "a new place waits, gets another passphrase, and that one is written down a week later": [...quiet(1), { do: "place", r: 0.73, fresh: true, keeps: true }, ...quiet(1), { do: "relock", keeps: true }, ...quiet(7), { do: "written" }, ...quiet(2), { do: "relock", keeps: true }, { do: "place", r: 0.1, fresh: true, keeps: true }, { do: "written" }, ...quiet(2)],
  "put back as it was while its newest backup can't be seen there: the next one takes its name": [...quiet(1), { do: "keep" }, ...quiet(1), { do: "rollback" }, { do: "restore", r: 0.0212, hides: 7, newest: true }, ...quiet(2)],
  "the words that something forgotten changed go bad before the ones from before it went": [{ do: "file", r: 0.746996111003682, size: 7002 }, { do: "say", n: 53 }, { do: "say", n: 1 }, { do: "night", hours: 21, busy: 21 }, { do: "night", hours: 23, fault: { kind: "yes", at: 25 } }, { do: "hurt", what: "flip", of: "f", r: 0.9185974427964538, days: 5 }, { do: "night", hours: 20, busy: 2, look: 0.825052379630506 }, ...quiet(3)],
  "a copy of the home asks for a new passphrase while another waits, and the one that waited is written down here after all": [...quiet(1), { do: "relock", keeps: true }, { do: "twin" }, { do: "relock", ghost: true }, { do: "written" }, ...quiet(3)],
  "the same, and nothing is written down here": [...quiet(1), { do: "relock", keeps: true }, { do: "twin" }, { do: "relock", ghost: true }, ...quiet(3)],
  "a new passphrase on the new computer before its first backup, and the old one still goes on there": [...quiet(1), { do: "restore", r: 0.569 }, { do: "relock" }, { do: "ghost", picks: false }, ...quiet(3), { do: "ghost", picks: false }, ...quiet(1)],
  "the power goes after it came back without the end of the Log": [{ do: "say", n: 22 }, ...quiet(1), { do: "shut", of: "log", r: 0.9587996336631477, days: 6 }, { do: "restore", r: 0.15292696049436927 }, { do: "powercut", n: 3 }, ...quiet(1)],
  "the power goes right after it came back": [{ do: "say", n: 27 }, ...quiet(1), { do: "file", r: 0.58, size: 1503 }, ...quiet(1), { do: "file", r: 0.47, size: 300 }, { do: "shut", of: "p", r: 0.0943, days: 8 }, { do: "restore", r: 0.35 }, { do: "powercut", n: 10 }, ...quiet(2)],
} satisfies Record<string, Step[]>);
/** The fifteenth's. */
Object.assign(ONCE, {
  "a restore where the drive shows only old names, and an entry's words are on their way": [{ do: "drive", slow: true }, { do: "say", n: 5 }, { do: "say", n: 3 }, { do: "forget", r: 0.5913179574999958 }, { do: "night", hours: 22 }, { do: "forget", r: 0.9775648268405348 }, { do: "night", hours: 24, busy: 21 }, { do: "restore", r: 0.015679758274927735, hides: 18, fault: { kind: "late" } }],
  "an older copy of the home where a drive brings the newer backups weeks later": [{ do: "drive" }, ...quiet(3), { do: "file", r: 0.4, size: 5000 }, ...quiet(1), { do: "keep" }, ...quiet(20), { do: "rollback" }, { do: "lag", r: 0.5, days: 30, first: true }, ...quiet(45), { do: "restore", r: 0.9 }, ...quiet(3)],
} satisfies Record<string, Step[]>);
/** The fourteenth's: a home deletes only what it wrote itself, whatever the rest looks like. */
const months = (n: number): Step[] => Array.from({ length: n }, (_, i): Step[] => [{ do: "say", n: 3 }, { do: "file", r: (i * 0.17) % 1, size: 900 }, ...quiet(1)]).flat();
const lost = (of: "log" | "f"): Step[] => [{ do: "say", n: 40 }, ...quiet(2), { do: "hurt", what: "lose", of, r: 0.4 }, ...[1, 2, 3, 4, 5].flatMap((): Step[] => [{ do: "restore", r: 0.05 }, { do: "say", n: 2 }, ...quiet(1)])];
Object.assign(ONCE, {
  "a drive that brings the pieces weeks before the lists that name them, each with its old time": [{ do: "place", r: 0.1 }, ...months(12), { do: "restore", r: 0.05 }, { do: "lag", r: 0.3, days: 45, first: true }, ...months(50), { do: "restore", r: 0.9 }, ...quiet(3)],
  "the same as it comes, and the home goes to another computer meanwhile": [{ do: "place", r: 0.1 }, ...months(9), { do: "restore", r: 0.05 }, { do: "lag", r: 0.8, days: 40 }, ...months(15), { do: "move" }, { do: "lag", r: 0.6, days: 20, first: true }, ...months(25), { do: "restore", r: 0.8 }, ...quiet(2)],
  ...Object.fromEntries(PLACES.flatMap(([name, first]) => [
    [`${name}: every entry's words can't be read there when something is forgotten: none goes before what stands for it is whole there`, [...first, { do: "say", n: 40 }, ...quiet(8), { do: "shut", of: "f", r: 0, days: 8, every: true }, { do: "forget", r: 0.2 }, ...quiet(25)] satisfies Step[]],
    [`${name}: a part of what was said is forgotten: the rest of it is never missing`, [...first, { do: "say", n: 40 }, ...quiet(8), ...[0.1, 0.3, 0.6, 0.9].flatMap((r): Step[] => [{ do: "forget", r }, ...quiet(3)]), ...quiet(10)] satisfies Step[]],
    [`${name}: nothing there can be read for a week, with a new passphrase, something forgotten and older ones to clear`, [...first, ...quiet(12), { do: "say", n: 9 }, { do: "relock" }, { do: "forget", r: 0.4 }, { do: "shut", of: "all", r: 0.5, days: 7 }, ...quiet(20)] satisfies Step[]],
    [`${name}: a night that forgets, takes out a passphrase and clears is cut short at every tenth thing it asks`, [...first, { do: "say", n: 20 }, ...quiet(9), ...Array.from({ length: 12 }, (_, i): Step[] => [{ do: "forget", r: i / 12 }, ...(i % 4 ? [] : [{ do: "relock" } as Step]), { do: "night", hours: 24, fault: { kind: i % 2 ? "cut" : "short", at: 10 * (i + 1) } }]).flat(), ...quiet(20)] satisfies Step[]],
    ...["cut", "lose", "empty"].map((what) => [`${name}: words, pieces and a list are ${what} for some days while something is forgotten`, [...first, { do: "say", n: 20 }, ...quiet(9), ...(["f", "p", "m", "log"] as const).map((of, i): Step => ({ do: "hurt", what: what as "cut", of, r: 0.2 + i / 5, days: 5 })), { do: "forget", r: 0.5 }, ...quiet(12)] satisfies Step[]] as [string, Step[]]),
    [`${name}: a home that had come back without its small lists, and the newest night's are gone too: what is offered and what comes back say the same`, [...first, { do: "say", n: 5 }, ...quiet(1), { do: "hurt", what: "lose", of: "p", r: 0.53 }, { do: "restore", r: 0 }, { do: "say", n: 5 }, ...quiet(1), { do: "say", n: 5 }, ...quiet(1), { do: "hurt", what: "lose", of: "p", r: 0.988 }, { do: "look", r: 0.001 }] satisfies Step[]],
  ] as [string, Step[]][])),
  "a drive that takes weeks for each change": [{ do: "drive", slow: true }, { do: "place", r: 0.1 }, ...months(14), { do: "restore", r: 0.05 }, { do: "lag", r: 0.2, days: 30, first: true }, ...months(35)],
  "words of another's newer backup, which can't be seen yet, are changed for one that forgets": [{ do: "night", hours: 20 }, { do: "night", hours: 27 }, { do: "say", n: 5 }, { do: "night", hours: 21 }, { do: "restore", r: 0.46731993777211756, hides: 5, newest: true }, { do: "forget", r: 0.1724681663326919 }, { do: "night", hours: 23, busy: 21, look: 0.5625869568902999 }, ...quiet(8, 0.2)],
  "one of its own is gone for two days and there again, and goes when its time comes": [...quiet(1), { do: "hurt", what: "lose", of: "m", r: 0.46, days: 2 }, ...quiet(12)],
  "a write that arrives by halves is mended, and goes when nobody needs it": [{ do: "file", r: 0.08592695952393115, size: 4001 }, { do: "unread", r: 0.17040457227267325 }, { do: "night", hours: 24 }, { do: "say", n: 6 }, { do: "file", r: 0.5127139280084521, size: 1503 }, { do: "night", hours: 26, look: 0.12299966672435403, fault: { kind: "short", at: 18 } }, { do: "say", n: 39 }, { do: "night", hours: 23 }, ...quiet(3)],
  "a passphrase is replaced, every key file is emptied, and the home that knew is gone two restores later": [{ do: "place", r: 0.58, fresh: true }, ...quiet(1), { do: "place", r: 0.41 }, { do: "say", n: 3 }, { do: "relock" }, { do: "place", r: 0.78 }, { do: "hurt", what: "empty", of: "key", r: 0.43, every: true }, ...quiet(1), { do: "restore", r: 0.18 }, { do: "restore", r: 0.17, late: true }, ...quiet(2)],
  "the folder is deleted and made anew by the new computer, and the old one's waiting passphrase is written down after that": [...quiet(1), { do: "relock", keeps: true }, { do: "restore", r: 0.236 }, { do: "hand", what: "delete", r: 0.428 }, ...quiet(1), { do: "written", ghost: true }, ...quiet(3)],
  "back again and again from a backup with a hole": lost("log"),
  "back again and again without some of the words": lost("f"),
} satisfies Record<string, Step[]>);
// What each found once is minutes together: where the engine changes and for a release (.github/workflows/ci.yml,
// "backup lives"), and here with LINK_FAULTS=all. Every run has the six short lives at the end.
const more = test.if(process.env.LINK_FAULTS === "all");
for (const [what, steps] of Object.entries(ONCE)) more(what, async () => expect(await live(steps)).toBeUndefined(), 60_000);

// Not to be had with fewer steps.
/** One forgotten in three times over, on a drive that keeps the old pieces for a week each time, with a list that is mended in between. */
more("what a stretch was, and was before that, goes in its time", async () => expect(await live(lifeOf(12162, 40))).toBeUndefined(), 60_000);
/** Forgotten in, put back by an older copy of the home, and forgotten in again. */
more("a stretch that becomes what it was before", async () => expect(await live(lifeOf(200128, 50, true))).toBeUndefined(), 60_000);

/** Ten entries missing in one stretch, a list that is taken away and comes back: each of them is asked for by the one Try again (the eleventh check). */
more("every entry that is missing is called back", async () => expect(await live(lifeOf(1003, 60))).toBeUndefined(), 120_000);

/** Two of the lives with a drive that found something: what is above, on the way they came to it. */
for (const seed of [810008, 810009]) more(`a life with a drive, seed ${seed}`, async () => expect(await live(lifeOf(seed, 60, false, true))).toBeUndefined(), 120_000);

const [from, many] = (process.env.DUCTER_LIVES ?? "").split("+").map(Number);
const long = Boolean(from && many);
for (let i = 0; i < (long ? many! : 6); i++) {
  const seed = (long ? from! : 1) + i;
  const nights = long ? 60 : 15;
  test(`a made-up life, seed ${seed}, ${nights} nights`, async () => {
    const steps = lifeOf(seed, nights, false, Boolean(process.env.DUCTER_DRIVES));
    const broke = await live(steps);
    if (!broke) return;
    const cut = await shortest(steps, broke, Number(process.env.DUCTER_CUT ?? 60_000));
    throw new Error(`seed ${seed}, ${nights} nights: ${broke.error.message}\nThe fewest steps found that do the same (${cut.error.message}):\n${written(cut.steps)}`);
  }, long ? 900_000 : 120_000);
}
