# Off-site backups: what to send, where, and with what

> 2026-12-28, for D1212 (a draft, `design/backup.md`). The author: regular backups of all data to Cloudflare R2 or
> another S3-compatible store, perhaps with OpenDAL; elegant, reliable, economical. Labels: **VERIFIED** (run or read
> in our code this session), **DOCUMENTED** (the vendor's own page or package registry), **INFERRED** (judgment or
> scaling). No real bucket, account or home was used: everything measured ran on made-up data against a fake S3 server
> of our own, on a busy Mac (load 35 to 60 on 16 cores), so times are rough and bytes are exact.

## Summary

- **The Log is a tenth of its file.** On a made-up home with Ducter's real tables, 66% of `ducter.db` is the two search
  indexes, which can be made again from the events. The events alone, compressed, are 24 MB of a 259 MB file. (VERIFIED)
- **Sending the Log as pieces cut by its numbers, and files by their content, sends about what is new.** A made-up day
  (600 events): 1.2 MB, against 19 MB for the file's own changed 64 KB pages and 262 MB for a full copy. (VERIFIED)
- **A kill costs nothing already sent**, one answer in five failing changes nothing but time, and what comes back is
  equal row for row, the search text too. (VERIFIED)
- **Money is not what separates the shapes; bytes on the line and room on the disk are.** A heavy home costs nothing on
  R2 for over four months, then cents.
- **OpenDAL is healthy and good, and too heavy for what we need now**: 21 to 95 MB for each platform, beside a
  binary of about 90 MB. S3 itself is some 40 lines.
- **Found on the way: today's `ducter move --bundle` can't finish on a busy home** (§6). A small fix is shown.

## 1. The store client

| | Bun's own S3 client (1.4.4) | OpenDAL for Node 0.50.0 | Our own signed `fetch` |
|---|---|---|---|
| Adds to the program | nothing | 76.6 MB Mac arm64, 81.6 Mac x64, 95.3 Linux x64, 61.9 Linux arm64, 25.5 Windows x64, 21.2 Windows arm64, unpacked (DOCUMENTED, npm registry) | 42 lines (VERIFIED) |
| Works in our single file | yes; built in | a `.node` file loads with `require` (DOCUMENTED, bun.com/docs/runtime/node-api); inside a compiled binary for every platform: not tried | yes, compiled and run on Mac arm64 (VERIFIED); Linux and Windows INFERRED, it is only `fetch` and `node:crypto` |
| An endpoint that never answers | **pending after 20 s, no way to stop it** (VERIFIED; bun#45492, open) | a timeout layer exists in its core (INFERRED for the binding; an open pull request adds AbortSignal, opendal#9929) | `AbortSignal.timeout` |
| Why it failed | **a 503 says only `UnknownError`** (VERIFIED; bun#45493, open) | typed errors (INFERRED) | the status and the store's own words |
| Create only if absent | not sent (VERIFIED; bun#17339, open) | yes (INFERRED) | any header; not needed by the design |
| Other stores | S3 kinds | WebDAV and Azure in every build; Google Drive, OneDrive, Dropbox and Aliyun Drive only in the "all" build, which npm carries for Mac and Linux, not Windows (DOCUMENTED, its Cargo features and docs) | S3 kinds |
| Upkeep | Bun's | Apache project, active: pushed today, at least seven Node releases since September 2026, still 0.x with a breaking section in its next upgrade notes (DOCUMENTED) | ours: one signature scheme, unchanged for years, that matches AWS's published example (VERIFIED) |

**OpenDAL, fairly.** It would buy one interface to dozens of stores, with retries, typed errors and careful
multipart. Its price: what is installed nearly doubles, a native module must load on every platform we ship (one that doesn't
stops backups, or the program), and one more 0.x dependency holds the person's keys. Multipart, its hardest
part, isn't needed: a piece is at most 8 MB, one plain PUT. Its real gain is WebDAV and the drives, whose sign-ins (OAuth)
it leaves to us anyway. A folder already covers most of that: a NAS mounts, and iCloud Drive, OneDrive and Dropbox are folders on the computer.

**Bun's client** is the least code, but a backup that hangs without an end and can't tell a refused key from an outage fails
quietly, which is the one thing a backup may not do. Worth another look when those two issues close.

**Ours**, tried: signs with the body's hash, so the store refuses a body changed on the way; path-style or bucket-in-host
addresses; one time limit per request; retries with growing random waits for 408, 429 and 5xx. No streamed ("aws-chunked")
bodies, which Aliyun OSS refuses.

## 2. The stores

| | Storage | Requests | Out | Free | Notes |
|---|---|---|---|---|---|
| **Cloudflare R2** | $0.0185/GB-month; $0.015 for subscriptions from before 2027-01-01, until 2027-03-15 | writes and lists $4.50/M, reads $0.36/M, deletes free | free | 10 GB, 1 M writes, 10 M reads a month | rounded up to whole units; a subscription is needed before a key can be made |
| Backblaze B2 | $6.95/TB-month | A, B, C free | free to 3× what is stored, then $0.01/GB | 10 GB | no minimum time |
| AWS S3 Standard | $0.023/GB-month | writes $5/M | $0.09/GB after 100 GB a month | | read from others' pages, AWS's own table didn't load: INFERRED |

R2 (DOCUMENTED: developers.cloudflare.com/r2 pricing, api/s3/api, api/tokens, buckets/bucket-locks, reference/consistency,
platform/limits; read 2026-12-28):

- Reads, lists and deletes are strongly consistent. `If-None-Match: *` on a PUT is atomic. No versioning, no S3 object lock.
- **Infrequent Access is wrong here**: 30 days minimum, no free allowance, $0.01/GB to read back.
- **A key can be held to one bucket** ("Object Read & Write"). It can also delete. Short-lived keys signed on
  one's own computer can leave deleting out, by naming the actions allowed.
- **Bucket locks**: a rule for a prefix stops deleting and overwriting for a number of days or for good, whatever the key.
  Changing the rule needs a key with bucket settings, which Ducter never holds.
- One write a second to the same name; a larger rate gets 429. Up to 5 GiB in one PUT.

Others:

- **Aliyun OSS** (DOCUMENTED): only bucket-in-host addresses; no chunked bodies; no create-if-absent header found for its S3
  door (its own `x-oss-forbid-overwrite` exists). **Tencent COS**: has an S3 door and says it doesn't promise full
  compatibility; conditional writes and prices not found. Both INFERRED to work with ours; neither tried.
- **B2** conditional writes: not found in its docs.
- **MinIO** community edition: its repository was archived in 2026 and gets no fixes (from others' reports, INFERRED in detail). A NAS's
  owner is better served by a plain folder than by being told to run a store.

So the design may not need conditional writes, versioning or object locks. It doesn't.

## 3. Is the Log really append-only? (VERIFIED in code)

| Table | Changes after it is written? |
|---|---|
| `events` | No, numbered without holes. **One exception:** `forgetIn` (`log.ts`, called from `ws.ts`) replaces a body when the person has what was read from outside forgotten. `supersedes` is a field on a new event, never a change to an old one |
| `events_fts*`, `events_bg*`, the indexes | Rewritten all the time by the search engine; made from `events` |
| `spine` | Never (a trigger refuses). `spine_attempts`, `spine_recall`, `spine_mem`: only grow |
| `session_links` | **Yes**: replaced, updated, deleted, in one step with the event it stands for |
| `home_moves` | Grows by a row for each move; events are read through it, never rewritten |

So cutting by number holds, with three duties: a forgotten row must reach the store too; the small tables must be read in
the same moment as the Log's last number, or a session's place could be older than its events; and what is left out must be
a list of names (the events and the search tables), so a table added later goes along without anyone remembering.

## 4. The four shapes

Scaled to the heavy home (3.26 GB Log file, 2.24 GB of files, about seven weeks old) from the made-up one; every figure for
that home is INFERRED. It assumes the files and the Log go on growing as they have, and that real events compress like ours
(24 MB from 66 MB).

| | (a) one full file, weekly | (b) the file in chunks | (c) the Log by number, files by content | (d) SQLite's own log shipped |
|---|---|---|---|---|
| First | 5.5 GB | 3.8 GB | **2.5 GB** | 1.6 GB, and the files need another way |
| A week, heavy | 5.5 GB | 2 GB nightly (search pages move) | **0.4 GB nightly**, nearly all pictures | 0.3 to 0.9 GB, plus 1.6 GB for each snapshot |
| A week, light (150 MB) | 150 MB | 10 to 20 MB | **1 to 12 MB** | the same as (b) |
| Requests | few | thousands | first: one for each file or 8 MB; a night: tens to hundreds | tens of thousands a month |
| R2 a month | $0.63 for 8 kept, about $6 in a year | $0 to $0.50 | **$0 for over 4 months, about $0.20 after a year** | like (b) |
| Room here | 5.5 GB and more | 3.3 GB for a still copy | **almost none** | the log grows while the line is down |
| Memory | small | small | 252 MB at most (measured) | small |
| Back, heavy | the download, 5.5 GB | the download, 3.8 GB | the download, 2.5 GB, and about 80 s to make search again | the snapshot, then every change since |
| A kill or a lost line | from the start | what was sent stays | **what was sent stays** | goes on |
| Checked by | hashes, the Log's count and last entry | hashes | hashes, no holes in the numbers, the same count and last entry | its own sums |
| Clearing old ones | delete a file | read every list, delete what none names | the same | its own rule |
| Two writers | two files | a rule is needed | **the Log itself tells**: a backup's last entry must be in this Log | not said on its page |
| Loss | up to a week | up to a day | up to a day | seconds |

- **(d) is the only one that loses seconds instead of a night**, and the wrong trade here: it must own SQLite's
  checkpoints in the process that must never stall, it holds database pages only, and its page doesn't mention encryption.
  Its defaults keep 24 hours and take a full snapshot a day (DOCUMENTED, litestream.io/how-it-works).
- **(b) is the known design** (restic: content-cut blobs of 0.5 to 8 MB in packs, a key file opened by a passphrase, delete only
  under a lock, an attacker who can write can remove backups; DOCUMENTED, restic.readthedocs.io). Its virtue is knowing nothing
  of what it stores. Ours costs that much: it must know the Log's table. What it pays for that is search pages, five
  times what matters, sent again whenever they are merged.
- **(c) is (b) with the one thing we know used.** Files are the same in both.

## 5. Measured (VERIFIED, `.shots/backup/`, not in git)

A made-up home of 30,000 events (259 MB), 60 pictures, 361 texts.

| | Requests | Sent | The file's changed pages, compressed: 64 KB / 1 MB / 4 MB |
|---|---|---|---|
| First | 432 writes, 2 lists | 106.4 MB (Log 24.1, pictures 80.1, texts 2.1) | 124 / 111 / 109 MB |
| Again, nothing new | 1 write | 0.02 MB | 0 |
| A day: 600 events | 10 writes | 3.1 MB (Log 1.2, one picture 1.9) | 19 / 51 / 75 MB |
| A week: 4,200 events | 60 writes | 13.2 MB (Log 4.6) | 32 / 62 / 96 MB |

600 events made 73 MB of SQLite's own log (9.7 compressed), 7.5 MB of distinct pages (3.5 compressed): shape (d)'s day.

- **Back:** all 34,800 rows equal in both directions, both search tables' text equal, every file equal. 1.04 GB, 132,735
  events: 5 s for the rows, 21 s for search.
- **Killed** (SIGKILL) after 202 of 495 pieces: no backup is there; the next run sent 294 writes. Together they are
  to the byte what one unbroken run sends. The unit test does this at every write.
- **One answer in five a 503:** 134 failures, the same result, 57 s instead of about 1.
- **Speed:** the 1.0 GB Log read, compressed, sealed and sent to this same Mac in 2.1 s; 8.9 s held to a quarter of the time.

**Ducter's own loop meanwhile** (1.0 GB Log; a process writing an event every 10 ms, its longest gap):

| | Took | Longest gap |
|---|---|---|
| Nothing else running | 4 s | 6 ms |
| Today's copy, inside Ducter's process | 1.6 s | **1,610 ms** |
| Today's copy, from another process | **not done after 131 s, stopped by us** (§6) | 10 ms |
| Pieces, from another process, flat out | 2.1 s | 1 ms |
| Pieces, a quarter of the time | 8.9 s | 9 ms |

The file was in memory. A disk that must be read is slower for all of them; the difference between them stays. Pieces read
only new rows after the first night, so they don't push Ducter's own pages out of memory each time (what D1190 and D1205 fought).

## 6. A fault found in what exists

`snapshotDb` (`packages/core/src/move-bundle.ts`) copies through SQLite's backup, 100 pages at a time. When another process
writes in between, SQLite starts the copy over. `ducter move --bundle` is another process. On a copy of the 300 MB Log, 30 s allowed (VERIFIED):

| Between writes | Today | With one read held open for the whole copy |
|---|---|---|
| 1,000 ms | done, 1.4 s | |
| 250 ms | **never** | |
| 50 ms | **never** | done, 1.1 s |

At 3 GB a pass takes ten times as long, so a write every ten seconds or so is enough to keep it from ever finishing (INFERRED). The move itself is not
touched: it stops the old Ducter first and sends the file as it is. The fix is `BEGIN` and one read on the copy's own
connection before `backup()`; it passed SQLite's `quick_check`. Not changed here; in `design/todo.md`.

## 7. Not known

- Nothing was run against R2 or any real store: signatures were checked against AWS's published example and our own server only.
- How fast the heavy home's events really compress, how many files it has, and how fast it grows by week.
- A cold disk; Windows and Linux; a folder on a real NAS; a synced folder whose files have been moved to the cloud and must be fetched to be read.
- Whether an R2 bucket lock answers our deletes as its page says (409).

## Implications for Ducter

1. Cut the Log by its numbers and files by content (c); one engine, and a full file only for the move and for carrying by hand.
2. Our own small S3 client behind four verbs: put, get, list, delete. The second store is a folder. OpenDAL can be the third the day
   somebody needs one that neither covers, without touching the rest.
3. It runs as a process of its own, in short reads, at a quarter of the time.
4. Nothing may depend on what only some stores have. A bucket lock is an extra for those who want it.
5. `snapshotDb` needs its fix whatever is decided here.
