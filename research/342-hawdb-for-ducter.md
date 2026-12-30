# 342: what Ducter would gain from HawDB, measured

**2026-12-30.** For the author's question: move Ducter's storage from SQLite to HawDB, now or once named improvements
land? It follows `research/09` (2026-11-08, read from source, nothing run) with HawDB 0.58.0, released the day before.

**Answer: not yet, and not everything at once.** On a log the size of a busy home's, HawDB as an app can reach it today is
slower than SQLite at everything a person waits for, and takes 2 GB of memory. It does two things better: a small event
reaches the disk with far fewer bytes, until the next checkpoint, and its append table keeps the log in under half the space of a well-tuned SQLite.
That append table is the part to move first, once three things are fixed. SQLite, tuned, gives a person most of the gain now.

VERIFIED means measured or run here on 2026-12-30; DOCUMENTED, read in HawDB's own docs, code or issues; INFERRED, our reading.

## 1. The table

VERIFIED. 731,458 made-up events, 516 MB of text, Linux x64. Median of three rounds unless noted; ranges and method in §8.
"×" is bytes sent to the disk for each byte of events. Bold is the best of a row.

| | SQLite today | SQLite tuned | HawDB, default | HawDB, low-memory ¹ | HawDB append table ² |
|---|---|---|---|---|---|
| **Can an app use it today?** | yes | yes | yes | no: Rust only | yes, beside a second store |
| First read after open, file in memory | **0.3 ms** | 0.6 ms | 11.2 s | 0.5 s | 3.0 s |
| Memory after it | **27 MB** | 30 MB | 1,984 MB | 207 MB | 55 MB |
| Reads for a start, in memory | **0.8 s** | 1.0 s | 16.2 s | 6.8 s | 14.8 s |
| Reads for a start, from the disk | 7.8 s | **4.8 s** | 18.6 s | not measured | 13.9 s |
| Last 50 of a conversation, p50 | **0.2 ms** | **0.2 ms** | 23 ms | 1.2 ms | 8.8 ms |
| 500 events since a number, p50 | **1.9 ms** | 8.0 ms | 27 ms | 23 ms | 127 ms |
| One event appended, not synced, p50 / p95 | 0.15 / 0.45 ms | **0.08 / 0.57 ms** | 19 / 28 ms | 0.9 / 1.5 ms | 0.3 / 0.5 ms |
| One event appended, synced, p50 / p95 | 8 / 16 ms | **8 / 15 ms** | 25 / 34 ms | 14 / 19 ms | 8 / 9 ms |
| Written, 2,000 single appends | 60 × | 30 × | 1.6 × | **1.5 ×** | 19 × ³ |
| Written, 5 events a second for 200 s | 59 × | 33 × | 36 × (25 to 36) | 913 × (378 to 978) | **22 ×** ⁴ |
| CPU for those 200 s | **2 s** | **2 s** | 195 s | 168 s | 68 s ⁴ |
| Size, no search | 1,011 MB | 467 MB | 636 MB | 636 MB | **271 MB** (its copy: 203) |
| A copy for a backup, no search | 5.7 s | **5.4 s** | 44 s | 62 s ⁴ | 39 s |
| Acknowledged events lost to `kill -9` | none in 156 | none in 160 | none in 160 | not measured | none in 154 |
| Open and first read after a kill, p50 ⁵ | **2 ms** | **2 ms** | 4.5 to 5.8 s | not measured | 2.6 to 3.1 s |
| A forgotten word leaves the disk | **no, with search on** (§5) | **yes** | yes ⁷, by whole key only | not measured | no: DELETE refused |

With search in Chinese and English:

| | SQLite today | SQLite tuned | HawDB |
|---|---|---|---|
| Size, 516 MB of text | 3,671 MB | **714 MB** ⁶ | not run: see the next row |
| Building it, 48 MB of text | 49 s, 378 MB | **15 s, 77 MB** ⁶ | 516 s, 622 MB, 1.7 GB of memory |
| An English word, p50 / p95 | 117 / 599 ms | **44 / 412 ms** | 9 to 11 ms p50 on 25,000 events only |
| A Chinese word, p50 / p95 | 17 / 42 ms | **2 / 6 ms** | |
| Written, 2,000 single appends | 227 × | 203 ×; **39 ×** indexed 200 at a time | not run |

¹ `OutOfCore` residency and the `Authoritative` index, reached with a patch of ours to the FFI crate; the very first open after
a load in default mode took 47 s. ² `strict_append`, filled 20 MB at a time, with a small SQLite index beside it.
³ Mostly the SQLite index beside it (INFERRED). ⁴ One run. ⁵ Not synced, on the stores the kills left: 110,000 to 218,000 events for HawDB, up to 770,000 for SQLite.
⁶ Without a match inside a Latin word, which HawDB lacks too. Keeping today's: 1,954 MB,
0.05 s and 0.4 s for an English word, and 579 × written, or 119 × indexed 200 at a time.
⁷ After the next checkpoint. Checked on 67,645 events; at full size the change by whole key was accepted, but the files
were not searched for the word.

## 2. What Ducter asks of storage

VERIFIED in the code at `db5c173ca`.

| Database | Holds | Notable |
|---|---|---|
| `ducter.db` (`log.ts`, `log-lines.ts`, `spine.ts`, `home-moves.ts`) | `events`, six indexes (three partial, one of them covering), two FTS5 tables, `task_lines`, the spine's four tables, `session_links`, `home_moves` | five triggers, CHECK, `INSERT … SELECT`, `instr()`, `INDEXED BY`, `bm25()`, `data_version` |
| `devices.db` (`auth.ts`) | paired devices and codes | kilobytes |
| `calls.db`, `link.db` (`link-store.ts`) | the link's journal, also on every worker | megabytes |

- **Writes:** one event a transaction, from one process. **Reads:** whole kinds at a start, the newest n of a stream,
  everything after a number, one task.
- **Other processes** read or write `ducter.db` beside a running home: `ducter partner import`, `plugin`, `report`, the
  updater reading ahead while the old version still serves, a backup.
- **Forgetting** rewrites an event's body and its search rows (`forgetIn`).
- **Platforms:** macOS, Linux and Windows workers, containers, all from one `bun build --compile` file.

### What HawDB 0.58 can't do of that

VERIFIED with `probe.ts`. The first gate; each stops a whole move.

1. **A second process can't read.** It may `open`, then every statement is `branch_busy`, read-only too.
2. **Changing or deleting a row by anything but its whole key is refused** once a table passes 100,000 rows, even when the
   column is indexed and no row matches (`relational WAL replay access set exceeds max_entries 100000`).
3. **SQL:** no triggers, CHECK, CASE, `INSERT … SELECT`, `length()`, `strpos()`, scalar subqueries, `INDEXED BY`. Ducter
   would have to do in code what its triggers keep right for an older version too.
4. **Append tables:** no DELETE, DROP, key, newest first, filter, `max()`, index, search or logical export.
5. **No checkpoint call** through Bun, so an app can't say when a forgotten word is gone.
6. **No musl or Windows arm64 build** (DOCUMENTED). Neither blocks Ducter today.

**It does fit in the one binary.** VERIFIED on macOS arm64 with 0.57: a compiled Bun program loads the library from inside
itself; it adds 36 MB (14 MB compressed), about a fifth on top of a 63 MB Linux download. Not checked: a signed,
notarized app with the hardened runtime.

**What changed since `research/09`:** a Bun binding; a promise that data stored since 0.56.0 stays readable (DOCUMENTED,
`docs/COMPATIBILITY.md`); backup, scrub, restore and export; SQL search indexes with Chinese. So the trigger kept in
`design/todo.md`, "HawDB declares format stability", **has come**, and it isn't what holds the move back any more. New in
0.58 over 0.57: `->>`, `DROP COLUMN` and `DROP TABLE` (not for append tables). The first read (hawdb#1440) is unchanged.

## 3. What hurts, and what storage could cure

Sizes from one real home in use, counts and lengths only: 763,000 events in 51 days, 620 MB of text, 18,000 to 64,000 a day
lately. Ranked by what a person would notice.

| Pain | Today | SQLite's share | What cures it |
|---|---|---|---|
| **Start** | First screen 4.6 to 5.9 s, 21 s with nothing in memory (D1242) | 0.8 s of it in memory, 7.8 s from the disk. The rest is Ducter parsing and rebuilding | Reading less. HawDB adds 6 to 15 s |
| **Disk** | 4.0 GB for 620 MB of text | All of it; about three quarters is search | Search tables that don't keep a second copy of the words. SQLite can |
| **Write volume** | 227 × with search on. At 42,000 events a day, about 8 GB a day (INFERRED) | All of it | Indexing in groups; then a log written once |
| **Memory** | About 840 MB after a start (D1242) | About 30 MB; the rest is Ducter's own state | Ducter holding less. HawDB adds 0.2 to 2 GB |
| **Search** | 0.1 s, 0.6 s at p95 | All of it | Tuning: a third of the time for English, a seventh for Chinese |
| **Backups** | 93 s and 3.6 GB to copy | All of it | A smaller file: 3 s and 695 MB tuned (9 s and 1.9 GB with today's matching) |
| **Phones** | Reads after a number take 2 ms | None | Nothing here |

The two a person feels most, start and memory, are mostly not storage at all. HawDB would make both worse today.

## 4. What HawDB does well, and why it doesn't show yet

- **Its write-ahead log is lean.** VERIFIED: 1.5 bytes written for each byte appended, against SQLite's 60, because SQLite
  writes whole pages into its WAL and again at the checkpoint. **Then the checkpoint takes it back.** Every minute it
  rewrites far more than what changed: 36 × in all by default and 378 to 978 × in low-memory mode, with close to a whole
  core busy for five events a second (hawdb#1521, #2020).
- **Its append table is small.** VERIFIED: 203 MB copied, against 453 tuned and 985 today. It compresses many events
  together, which SQLite can't: in blocks of 64 KB this text shrinks 3.1 ×, event by event 1.7 ×, with a shared dictionary
  2.3 ×. That is a gain from design, not from tuning.
- **It loses nothing.** VERIFIED: 314 kills in the middle of writes, over 1.3 million acknowledged events, none lost, no gap,
  every event with its own words. (Kills, not power cuts.)
- **Its default is the wrong one for an app like this.** VERIFIED: the low-memory mode is better at every read, at appends and
  at memory, by 2 to 20 times. Only Rust can ask for it.
- **The binding costs more than the engine on big reads.** VERIFIED (`binding.ts`): of 66 ms for 2.2 MB of rows, 38 are a
  JSON parser written in JavaScript; `JSON.parse` takes 9.
- **On a Mac,** VERIFIED (M3 Max, load near 80, 0.57, three runs): an event made durable takes 7.1 to 7.4 ms, SQLite with
  `fullfsync` 0.5 to 0.6 ms, SQLite as Ducter runs it 0.02 ms, HawDB not synced 0.12 ms.

## 5. Found on the way: Ducter keeps forgotten words

VERIFIED. **This is about Ducter today, and needs no HawDB.** With search on, a word in an event that `forgetIn` forgot is
still in `ducter.db` after 3,000 more events and a WAL truncate, in both sizes tried: SQLite marks the space free and
doesn't overwrite it. With `PRAGMA secure_delete = ON` and FTS5's own `secure-delete` on both search tables, the word was
gone, and filling the log wrote the same number of bytes. Copies and backups made earlier still hold it.

## 6. Which part could move alone

| Part | Gain over tuned SQLite | Cost and risk | Way back | Would a person notice? |
|---|---|---|---|---|
| **The agents' steps, as an append table** (most of the events, never searched, seldom read) | Under half the space | A second store with no shared commit; forgetting is impossible today; 3 s on the first read | Copy the rows back; SQLite keeps an index of them all | No, but for a smaller disk and faster backups |
| **All events, the same way** | The same | Starts read it whole: 14.8 s against 1.0 s | The same | Yes: a slower start |
| **Search** | None | 35 × the time to build, 8 × the space of tuned | Build it again | Yes: worse |
| **Old history** (tasks long finished) | Under half the space for that part | Smallest: read seldom, written once | Easiest: keep both until checked | No |

**First: the agents' steps.** They are what an append table is for. Old history is the smaller rehearsal of the same thing.

## 7. What HawDB needs

The full list, with reproductions, is drafted as an issue for its tracker. What decides it for Ducter:

| | Needed | Now | Ducter moves at | Kind |
|---|---|---|---|---|
| 1 | A checkpoint that writes what changed | 36 ×, one core busy | ≤ 10 ×, ≤ 10 s of CPU in 200 s | bug (#1521, #2020) |
| 2 | An append table that is still checkpointed and backed up after a big fill | refused from 48 to 100 MB | 1 GB in one go | bug, no issue found |
| 3 | Append tables that forget, look up by key, and read from the end | refused | last 50 ≤ 1 ms p95; an erased word in no file | feature |
| 4 | The low-memory mode from every binding, first read included | 11 s, 2 GB | ≤ 100 ms, ≤ 100 MB | feature, and #1440 |
| 5 | UPDATE and DELETE through an index | refused past 100,000 rows | works at 1,000,000 rows, ≤ 10 ms | bug, no issue found |

Next: a search index at most twice FTS5's time and space (now over 10 × the time); plain `JSON.parse`; a reader in a second process.

## 8. How it was measured

- **Machine:** Xeon E5-2696 v3 at 2.3 GHz, 72 threads, 251 GB of memory, NVMe, ext4, Ubuntu 24.04. Shared: load 3 to 14
  while measuring, noted with every row. Several of these runs shared the machine at a time, so read ratios, not the last digit.
- **HawDB:** 0.58.0 built from its tag with thin LTO. On the day, npm still had 0.57.0 and the release had no files; 0.57's
  published library failed the same way in the two cases tried on both.
- **The log:** made up. Counts, lengths and how well it compresses follow a real home's; see `make-src.ts`.
- **SQLite today** is Ducter's own schema, WAL, `synchronous = NORMAL`. **Tuned:** 4 KB pages, whole kinds stored
  together, agents' steps compressed with a dictionary, search tables that keep no copy of the words, `secure_delete` on.
- **Reads** in HawDB go through a transaction. Outside one, a small read took 25 ms on one store and under 1 ms on
  others (hawdb#1440); what makes the difference was not found.
- **Not synced** is how Ducter runs today: a power cut may cost the last moments, never the file.
- **Memory** for tuned SQLite during big reads (350 to 660 MB) is mostly the file itself, mapped, which the system can take
  back; its own is 40 to 160 MB.
- **Long stalls** while appending (seconds, in every store on this disk) came right after copying a large file: INFERRED to be
  the copy still reaching the disk. Maximums are left out for that reason.
- **Changed on the way:** the kill test's first run on HawDB was stopped unfinished, its store grown to 1.2 GB; shorter
  runs replaced it. The append adapter had a mistake of ours, found by a kill and fixed before the runs counted here.
- **Not measured:** 3 million events; power cuts; HawDB's search at full size; Windows; the signed Mac app; the low-memory
  mode under kills. The low-memory numbers come from a patched library, so they show what is possible, not what ships.

The scripts are in `scripts/hawdb-bench/`.

## Implications for Ducter

1. **Don't move yet.** Keep the append-log port (D19, principle 19): it is what makes a part movable.
2. **Take what SQLite gives now.** In order: overwrite what is forgotten (§5); search tables that keep no second copy of the
   words; search indexed in groups. The last two belong together: without the groups, the smaller search tables wrote more
   than today (579 × against 227 ×). Together, in this log: half the disk (3.7 to 2.0 GB), half the bytes written, copies
   ten times quicker. Giving up a match inside a Latin word makes it a fifth of the disk and a sixth of the bytes: the
   author's call. HawDB is then judged against that, not against today.
3. **Gates, in order.** (a) Items 1, 2 and 3 of §7 are released, and the scripts here say so. (b) On a developer's own
   home, every step is written to both; a nightly check compares every number and hash; SQLite alone answers. (c) 30 days
   and a million events with no difference, at least 20 kills and two HawDB upgrades included. (d) New homes read from
   HawDB, with SQLite's copy kept one release longer. (e) Everything else only with items 4 and 5 and a second process that reads.
4. **What "clearly better than SQLite" must look like** before offering it to Alma or anyone else, against *tuned* SQLite on
   that app's own data: half the disk **and** half the bytes written over an hour of normal use; no read a person waits for
   slower than twice SQLite's; at most 100 MB more memory; deleting works; and one app that has lived on it for a month.
5. **Don't claim:** faster than SQLite (it isn't, at anything a person waits for); less written, without saying "before its
   checkpoint"; smaller, without saying "the append table" and "against tuned SQLite"; low memory, while no binding can ask
   for it; better Chinese search, while the index can't keep up; or anything from the low-memory mode as if it shipped.
   **May claim today:** no acknowledged event lost in 314 kills; an append table under half the size of tuned SQLite; a
   written promise to keep reading old data.
6. **`design/todo.md`'s trigger should change** from "format stability" to the gates above. Left for the lead: no design
   document was changed here.

## Summary

HawDB 0.58 is safe and has a log format SQLite can't match for size, but through Bun it opens in 11 s with 2 GB, keeps a core
busy on a trickle of events, and refuses deletes an app needs. Ducter's largest pains are its own reading at a start and
a search index that keeps the words twice; SQLite can fix the second now. Move the agents' steps first: once a checkpoint
writes only what changed, a big append table can always be checkpointed, and its rows can be deleted; and only after a month
of writing both.
