# Ducter TODO

Deferred work, grouped by area, each with its trigger where it has one.

**Live checks (D463).** An owed real-world check the kit runs says so: "Check: `ducter check run
<name>`" (`ducter check list` says what each needs and how long). Once run, the item carries the
line `ducter check report` prints for it, naming the result file: "Seen live:
`2026-11-23-mem-shapes.json` (pass, …)" or "Tried live: … (not-yet: …)". The files stay on the
computer that ran them (`~/.ducter/checks/`), never in git (D75); a passed item is ticked with its
line.

## Updates of a server whose home is away, after D1300

- [ ] **A fair time for a worker whose home is away, on servers and Windows.** In a container `keep.py` asks the home before it blames the new version; `finish()` (`update.ts`) goes back after 180 s without a welcome, whoever's fault it is, so a good version is undone when the home is slow or away. That always ends with a running worker; a first try at waiting didn't, and was taken out. It needs all of these: (1) the worker says "I run" by itself, before any welcome, so that one that dies at every start is taken back though its home is away; (2) time the computer slept doesn't count as time the home answered (a clock that jumped starts it again); (3) one helper at a time, held by something that ends with it, also after a wake and after a reboot; (4) the worker's word and `plan.json` are read again right before going back, so neither a welcome nor a later update that came while the home was being asked is undone. Trigger: a good version undone on a server because its home was away.

## The person's words over months, after D1262

- [ ] **A session past 140K (D1269).** The limit stops there, whatever a start takes. Lifting it to 80% of the window needs the eight rules (`packages/partner/eval/start-size/run.ts --rules`) kept as well at 160K as at 109K, on Opus and Sonnet, five runs a size, and once with real work in place of made-up talk. Trigger: a home whose start passes 85K, where the cap takes from its 55K of turns.
  - *Met on hel (2026-12-31):* a start there is about 142K, over the 140K, so every session is over its limit from its first turn and
    is cut as soon as six turns allow (median 6 turns, 3.1K a turn). *Proposed, not built:* a session always gets at least ten turns after its
    start, by the home's own median turn (hel: 142K + 31K = 173K); where that doesn't fit the window, the agent's own compaction takes over; a limit
    the person set still wins. It is built only if the rules are kept as well at 175K as at 140K. If not: no higher limit, a smaller start.
  - *Sonnet at 175K, done:* 46 of 46 kept (8 in a first run, 38 of the next 40; two not asked). *Opus at 175K: not run.* The eval stopped itself on
    the account's warning (75% of the week).
  - *Next, not before the weekly limit resets, 2027-01-04 21:00 UTC*, one at a time, nothing else on the account:
    `bun packages/partner/eval/start-size/run.ts --rules --model opus --after 114000 --repeat 5 --words <scratch>/words.json --budget 20`
    (about 200K new tokens, 7M from the cache; the words file keeps the made-up home's condensed words between runs). It stops itself at 70% or any
    warning. Baseline: D1269's figures at 140K, Opus 16 of 16, Sonnet 40 of 40.
- [ ] **Their older lines only grow** (37K tokens after seven weeks, 23% shorter than exact), and nothing shortens them a second time. Leaving some out was tried on one real home (734 lines, 18 of them picked by hand as still mattering, each with an act it bears on) and nothing found all 18, so nothing is left out: word search, first three results, 9, and it pulls something up for every one of 20 acts with nothing to find; a cheap read that marks what lasts, 15 to 17 over six runs, keeping about 60% of the size, so they would still grow; a cheap read at the act, 16, with something named for 9 of the 20. On a made-up English home of 40 lines both reads found all 13. Trigger: a start whose words pass 45K tokens.
- [ ] **Something new on the matter of an old order carries the order on by itself.** "#402 又有人留言了" sent the task back with "and hand it to Tide as before": 10 of 16 turns on the start before D1262, 11 of 16 after (Haiku and Sonnet, `orders.ts --only a-pr402`). For that pull request a person would mostly want it. "测试库又满了" reset the test database again, once on each start, and that is wrong: what can't be undone needs their word again. It belongs in the partner's rules, with its own eval. Trigger: next change to the persona.
- [ ] **Keys, everywhere else.** `log_read`, `log_search` and `task_read` give a model the Log as it is; side models and chat apps get what the listed formats miss, and so do screens. A key after `?token=` or base64 after "token" never reaches a job, as before D1262. On a card, a password of plain letters in the middle of a longer answer still shows. `looks-secret.ts` always misses: a password of letters only, "the API key is" and a uuid, a bare 64 characters of hex, a token in an address's path, 16 characters written against Chinese, a key's second line; about half of the keys in groups with dashes. A key given for a job must still arrive in the session and turn it was given to, and a sign-in link must still open. Trigger: next, its own decision.
- [ ] **Seen live:** turns between cuts and the seconds to an answer, a week after it is out.

## While Nowledge Mem is in trouble, after D1264

- [ ] **Kept mail (D1265) hasn't met a real outage.** Read hel's Log after the next one: each letter that waited, when it went, that none arrived twice, and how many ended as unknown against `bridge.md`'s table. Trigger: Mem's next hours in trouble.
- [ ] **On Cloud a letter whose answer is lost stays unknown (D1265).** Mem's Cloud mailbox can prepare an original with an idempotency key and resume it; the nmem CLI the home uses can't. Trigger: the CLI takes a request id on Cloud, or offers prepare.
- [ ] **A stale letter's card shows its line in Ducter only (D1265):** Telegram, Slack and WeChat windows don't say when the words were written. Trigger: a day-old card answered from a chat app.
- [ ] **The first try of a fact carries no id of its own,** so one Mem took while answering 500 could be saved twice. Trigger: the first double seen.

## Background jobs that show life, after D1253

- [ ] **A task that isn't in rounds and rests on one check that can't come true** hears of it only when the wait runs out, a day later (D483). Trigger: the first one found resting so.
- [ ] **How often the turn about quiet jobs was needless.** Count, a week after it is out, the turns whose job ended by itself within the next hour. Trigger: that week; more than one in four, and the hour is too short.
- [ ] **A silent command inside a subagent sends nothing until it ends**, so one over an hour is asked about once. Trigger: a harness that says a job still runs.
- [ ] **A finished task's check that still looks.** A task reported done, a check it had set before that is still armed, and All tasks shows it waiting hours later (1 of 34 waiting rows on a real home, 2026-12-31, D1280). A report of done should end the waits set before it, unless the report names them. Trigger: the next work on waits, or a second one seen.

## A call to carry on, for every task (after D1249, next for D1214)

- [ ] **Main's rule needs what §14 of `one-work.md` asks of work with a list.** Measured on the author's home, 2026-12-28 to 12-30: 180 calls to
  carry on; the turn after one lasted a median of 0.6 to 0.8 minutes, 144 of 180 under two minutes, 8 over ten. So most moved nothing. To do: a call
  only when every step the reading finds is the task's own, and no second one after a call that moved nothing. Trigger: the next change to `next-step.ts`.
- [ ] **A review out with work of its own after it.** With a list, one step that is somebody else's holds all of it, so other things that could go on beside a review stand until the
  person taps. Trigger: the first work seen standing so for hours.
- [ ] **A thing held two messages back** ("not the printing yet", then "go on") was missed by the small model in 1 of 3 tries; the call tells the maker to go by such words itself. Trigger: one call that names a thing they had held.
- [ ] **A hold said more than ten messages back isn't seen** at a stop. Trigger: the first call for a thing they had held.
- [ ] **"Legal has to confirm", said seven messages back, was missed** by the small model in 1 of 3 tries. Trigger: the next change to what `next-ask.ts` asks.
- [ ] **An Auto's task has no list until the person speaks to it:** its Auto is a standing job, which never gets one, though each task of it has an end. Trigger: the author's word on whether that is meant.

## Clearing what tasks built (after D1248)

- [x] **A copies' pass refused because scratch is a link says nothing.** The day's `[disk]` line says it (D1303).
- [ ] **A scratch that is a link inside the data folder** is refused too. Trigger: the first person whose copies stop being tidied.
- [ ] **A container that mounts `/` isn't counted as above a build tree** (`within(path, "/")`); usually a monitor, and counting
  it would stop all clearing there. The words in `tidy.md` say "above it" without that exception.

## Slow starts (after D1247)

Found by its last check; none loses work. Trigger: the next change to how a session starts.

- [ ] **A move that already waits when a task's first start begins doesn't stop that start's further tries** (`moves` in
  `startSession`): up to three slow starts before the new agent opens. The move's own start should say it is the move's.
- [ ] **A home that stops during a task's first start can leave the card failed** ("Ducter is stopping"), and the next home
  doesn't take it up: `startFailed` and `cantCarryOn` should write nothing once disposed. On main before D1247 too.
- [ ] **A task opened early, cancelled before its brief came, then put back** has no brief in its session. On main before too.
- [ ] **Three guards have no test that fails without them:** `slowLeft` said when a move is refused, `opening.over` in
  `startOnRecord`, a Stop during the repair ladder's delay.

## Names for tasks (D1226)

- [ ] **Seen live:** the first start on a real home names what is under way and pinned, 18 at a time; read the names, how often two
  were numbered, and whether any review stands under the wrong work. Trigger: the first release with it.
- [ ] **Reviews opened by an Auto or by another agent's hand-off carry no `checks`**, so whose work they are about is only read
  from their titles, for drawing. Trigger: anything that needs it as a fact; the hand-off's record would have to say it.

## Still only a page's to do, after D1221

What the partner can still only answer with "open it and press". Each needs a door of its own.

- [ ] **An Auto's limits** (绝不做): adding one by talking works (`also`); dropping or loosening one is the page's. It lets
  the Auto do more, so it needs D1221's one card.
- [ ] **Undo a partner's change from its line** on the Auto's page: by talking it works; the page's Undo is for its own.
- [ ] **A task's folder changes undone** (Changes in the task), **a dropped task put back**, **a task reopened**, **a merge's
  tap**, **a start moved or a lock cleared**, **a background command stopped**: `task_action` has them, no partner
  tool does. Trigger: the first person told to go and press one; putting a task back comes first.
- [ ] **Other doors to what an Auto may do, after D1221's gate.** A Go another program gives (`ducter answer`) is refused on
  the words and settings cards only, not on a drafted rule's or the one that lets its rounds change code; and an ask for one
  round (`once`, `look_now`) reaches a task in rounds from any turn with no reading. Trigger: before either is
  used by a program on its own, or the first one seen.
- [ ] **D1221 live** (the first release with it): a real merge of two texts on the author's server, words to brief, and
  the reading's answers over the first ten changes (asked for nothing, or let a line through).
- [ ] **Small ones on the cards (D1221's last check):** "after each round" isn't on the settings card's row; what is left of a card
  made from outside words, after a line came off, should carry that it came from outside; a card another change joined
  forgets that its file changed after it was handed in. Trigger: the next change to these cards.
- Meant to stay the person's own tap: a doorbell's URL (a secret), a Ready check's Go, a payment, a sign-in.

## Backups (D1212, `backup.md`)

- [x] **The screens** (Mac, web, phone), from the contract in `packages/protocol/src/backup.ts`.
- [x] **`docs/backup.md` has its `order`** and its line in `docs/README.md`, for the release that has the screens.
- [ ] **A wider forget.** Only `log.forget` leaves the backups, and only for messages marked when they are written (`canForget`); only turning off *Read what they keep* or leaving a folder out calls it. Another kind has to be marked before it is written, or the old stretches sent once more. Forget on a memory hides the line and tells Mem; the Log keeps the words, and so do the backups. The user page says so. Trigger: a person asks for the words themselves to go, here or in the backups.
- [x] **Forgotten words in a frozen digest** (D1256): a digest leaves them out from now on, and one from before goes with them. What such a digest already gave the person's own Mem stays there.
- [ ] **A second copy of the Log's stretches in a backup.** Not built (`backup.md`, *"Backed up" means it could come back*): a bad stretch costs that stretch. Trigger: a real restore that says entries are missing.
- [x] **The screens say missing entries**: a day before it is chosen, and the arrival after (web, phone, Mac, terminal).
- [x] **The screens for a new key at a new place, a region that isn't named, and "looking at it again"**, on the web, the phone and the Mac.
- [ ] **What a real home needs measured** (counts only, on the author's server, with their yes): events' compressed size, files, growth in a week.
- [ ] **A real bucket, once:** R2 with a key for one bucket, a bucket lock and our deletes, a full restore. Then B2, Aliyun OSS (bucket-in-host
  addresses), Tencent COS. Trigger: the screens are in, before anyone is told to rely on it.
- [ ] **A real drive's folder and a real NAS, once:** Google Drive, Dropbox and iCloud Drive on a Mac, what the Mac asks and when, a restore after the drive took the content out of the computer; a disk that is really full; Windows.
- [ ] **A third store, WebDAV** (坚果云, Nextcloud, Koofr, another address), our own client behind the same four verbs: a temporary name and `MOVE` for each piece, every page of a list (坚果云 gives 750 at a time),
  Nextcloud's link to tap; live checks on a 坚果云 and a Nextcloud account the author makes (research/336 §4, §8). Trigger: phase 1 is out.
- [ ] **Dropbox** by its own sign-in (one registration, `Apps/Ducter`, a code to paste). Trigger: the first person who asks.
- [ ] **A home taken for a copy of itself, or the other way round** (the seventeenth check; costs room or a word, loses nothing). A folder renamed and later given its old name back meets its stale mark beside it and begins anew. Where inodes change at each mount it begins anew each time, and old backups pile up. A btrfs or ZFS clone started under another path keeps inode and birth time and passes as itself. A drive chosen as a disk or a share gets none of this. Trigger: somebody sees **Older backups** grow without a restore.
- [ ] **The Backup page while nothing has left a drive yet** (`at: "first"`) shows no flaws. The terminal does, and the partner says it after seven days. Trigger: the next change to that page.
- [ ] **`drop(x, to)` in `forget`** asks about the first name also when `keep` stored the words under a later one: they go some nights later than they could. Trigger: the next change there.
- [ ] **A way out of "still in older backups" for a bad file in a drive.** The status keeps only since when (`flaws.kept`). It would name the file and its folder, and say that deleting it on the drive's own site ends it: Ducter sees only that the folder no longer lists it, and can't tell that from a drive that hides it. Words on the web, the Mac and in the terminal. Trigger: somebody has that line for more than a month.
- [ ] **A computer put back from an image, said on the Backup page.** Where the last night is weeks older than the clock at a start and backups go to a drive's folder, one line could say what `docs/backup.md` "Bring it back" does. A holiday looks the same, and it needs words on the web, the Mac and in the terminal. Trigger: somebody puts a computer back that way.
- [ ] **The partner's one offer to turn backups on** (`backup.md` phase 2).
- [ ] **Two names that are one on a Mac**: the second one is left out and said. Trigger: somebody who needs it. Then: bring it under another name.
- [ ] **A disk that keeps going bad**: pieces mended night after night say nothing today. Trigger: a real place where that happens. Then: one line, "this disk is wearing out".
- [x] **What a move couldn't take** is in its file; the terminal says it, and so do the arrival's own pages.
- [ ] **Changing the Log's small tables later.** Every backup has a copy of them as they were that night (`copyTables`, `backup-home.ts`), and a home can come back from one six months old, or have the small tables of an older backup beside a newer Log. So a migration has to be one that runs on opening, from any earlier shape, and finds a table missing or empty without failing; `forgets` in particular is made when it is first needed and is filled from the place. Whoever changes `events` changes the backup's rows too (`backup-pieces.ts`). Trigger: the next change to a table in `ducter.db`; add a restore from a backup of the shape before to its test.
- [ ] **Try again in a place backups went to before**: today the page names it, and the person chooses it again or opens a backup there. Trigger: a person who has something outstanding in a place they don't want back.
- [ ] **OpenDAL**: only when `backup.md` "The store" says so.
- [ ] **Google's rule of 2027-02-01** for programs driven by AI: does it reach mail and calendar through a connector (research/336 §10)? Look in January.

## The next step, after D1214

- [ ] **Count again two weeks after it is out** (the author's server, counts only): rests of half an hour or more with nobody's step (20 in four
  days before), questions it led to and their answers, messages that changed nothing, readings a day and their cost (research/337 has the before).
- [ ] **The words' index on a large Log** (`events_words`): made once at the first start, about 2 s for 700,000 made-up events on a Mac; the
  server's own time is unmeasured. Look at the first start after the update.
- [ ] **What the partner itself promises** ("next I'll move it there") with nobody doing it is read only when the report names the step too
  (D1237). The case: a finished report that names nothing, and the partner's own message about it that does. Reading that message for
  every report is a call more for each. Trigger: the first one seen, or the count below.
- [ ] **Count D1237 two weeks after it is out** (the author's server, counts only): done reports read, steps handed to the partner, and of
  those how many were wanted, already under way, or wrong. Before: 2 wrong in 254 reports, replayed once.
- [ ] **Words from a marked task sent to a running task without the mark (D780).** In 14 days on the author's server the partner sent words 33 times
  to about 12 such tasks right after a marked task's news; about 9 of them pushed later. The mark's gate is set where a task starts, so this needs a
  design: a mark that can come later, a task of its own, or nothing. Only a step a marked task left is refused there now (D1237).
- [ ] **A correction round after a turn that took in words from outside (D780).** A line the partner marked [[later]] with nothing behind it is asked
  about once more, in a turn of its own that carries no mark, so a task opened there isn't marked (since before D1238). *Trigger:* the next change to those rounds.
- [ ] **Order inside marked news (D1238):** an older `task_talk` or `keep_stuck` is read after its task's newer unmarked report, so the partner may
  speak of a state that has passed. And marked news has no bound while the person writes in every turn (25 turns in the check). Trigger: a line that
  says something already over, or news that waited more than a few minutes.
- [ ] **A marked task's step (D780)** that it may not take, such as passing its findings on, is left as it is until the author answers.

## Words straight to the task, after D1194

- [ ] **Count a week after it is out** (about 2027-01-05, on the author's server): how long until a task has the words and until
  its first words, how many were moved by hand, how many went to the partner, and answers that say nothing.
- [ ] **The read's wait, after D1200** (about 2027-01-05, the author's server): `decide_read`'s `ms` for the door `work`, against 2.5 to
  4.8 s before. Still felt: start the partner's turn at once and let it act only after the read.
- [ ] **Count D1198 two weeks after 0.1.317** (about 2027-01-12, the author's server, counts only): how many tasks opened after a
  message hold it whole (0 of 24 before), how many have a note and its length, and how many notes hold a limit.

- [ ] **Count D1236 a week after its release** (the author's server, counts only): how long until the first answer to a
  question (before: 5 of 30 over 10 minutes, 2 never), how often Ducter answered for a task, and how often the task's later words were shown.
- [ ] **A question typed in an opened task's own box** has no 45-second answer: it goes to that task, whose steps are on the screen. Trigger: one
  left unanswered for minutes there.
- [ ] **A question behind a long turn of Ducter's** (D1236) waits for its end: nothing puts words into a partner turn under way.
  Trigger: a wait of minutes there in the Log. First candidate: a short turn of its own beside the long one, read-only.
- [ ] **Stopped with a question's readings used up** (D1236): what the task said last and nobody read stays in the opened task. The same where no
  reading can be had at a turn's end, for all but its last two pieces. Trigger: the count after a week shows one.
- [ ] **The computer's clock set back** (D1236): Ducter's word to a waiting question comes that much later. Trigger: seen once in a real Log.
- [ ] **An answer read as a remark** (D1236) is no message, only the turn's last words are; it stays in the opened task.
  Trigger: the count after a week shows people missing one.

## Held to what the person said, after D1192

- [ ] **Phase 2** (one record over all the tasks of one work; the judge says which of the person's words a try
  moved and the task steps back after three that moved none; a large piece of work shows its understanding and one
  thing to look at before depth): `design/one-work.md` §4, D1193. Agreed (D1193); after D1194. The record over several
  tasks and the look are drafted anew in §13 to §19 (D1240), with releases.
- [ ] **A replaced line that stays on the page** (D1239): mended in the list's own reading (`pieces-holds-ask.ts`), but the made-up cases held back never showed the fault, so only real work can say that it is gone.
  Trigger: a line the author took back stands beside the new one with no question. Add it to `packages/core/eval/ends`. Whether that reading is better for every task too is a decision of its own, with its own measurement: it asks a small model more often and ends more.
- [ ] **A thing that goes against one of the person's rules** (`work-engine.md` §5): short sessions ask first (16 of 16, made up); one compacted many times isn't measured. Trigger: a session does it its own way on real work.
- [ ] **Read the calls to work with a list on real work** (D1249, `one-work.md` §21): `next_step` in the Log of a home, for tasks with `pieces`. Trigger: a week after it is out. How many calls, after how many something was done, any "stop" to one.
- [ ] **A late-round question for work with a list whose computer is away** (`work-engine.md` §8, C).
- [ ] **Count again in January how often a done report is followed by another wake** (`work-engine.md` §6): the last stretch measured was two days.
- [ ] **What was made on a computer that is away** (`work-engine.md` §8, C): a thing that builds on it can't be begun elsewhere unless the work was pushed or copied out before. No setting covers whether Ducter may do that by itself. A question for the author.
- [ ] **What is said to a helper and holds for the whole work** doesn't reach the page: with the decider, which knows whose session it is.
- [ ] **A person's wish about a thing can count as their word that it is good** when the reading says "checked" (`pieces.ts`, the person as proof): seen once in the eval of §5a.
- [ ] **Count again two weeks after 0.1.312** (about 2027-01-10): the compactions that carried the newest correction (3 of
  122 before, research/331), and how often the partner uses `once`.
- [ ] **An Auto's words are full at 6,000 characters**, and a correction is then refused with an ask to drop some. Now that
  every correction lasts, that may come sooner. Trigger: the first one refused.

## What holds, and told once, after D1220

- [ ] **Which service a Codex session uses** isn't known, so Ducter relies on 15,000 tokens of what it said staying, where
  48,000 would do with OpenAI's own (in the model of research/338, half the lists again). Trigger: the provider in OAR's
  session facts, or the first context reading after a compaction shown to tell the two apart.
- [ ] **A Codex session kept for days fills with its own old messages** up to 64,000 tokens, whatever Ducter stops
  repeating. Only a fresh session clears them, and a round's is skipped while a background job runs. Trigger: a median
  window that starts above 80K after two weeks of D1220.
- [ ] **Count again two weeks after it ships:** wants ended, wants left out for room, and corrections said a second time.

## Home and worker, after D1163

- [ ] **The partner's line on usage limits and the ranking of computers read the home's accounts only**
  (`agent-limits.ts` `now()`, the device rows' `allowance`). A task's own card and its wait for a reset read the
  account of the computer it runs on (D1165). Trigger: a task is offered a computer whose account has nothing left,
  or the partner tells the person a limit that isn't that computer's.
- [ ] **Another model on a session that can't change it in place** opens it again (`applyRetune`), and a background job
  still running in it ends unsaid, as Compact now's did before D1165. Trigger: a job lost to a model change.
- [ ] **Core's questions have two tables:** a worker answers in `worker-host.ts`, and for the home `newtask.ts` picks
  the same shared functions one by one. Making it one table touches New task, projects, clones and sign-in at once.
  Trigger: the next operation added there, or a second difference found between the two.
- [ ] **A clone, a new folder or a folder move cut midway reads as "offline"**, though it may have been done.
  Trigger: a person ends up with a second clone, or is told a folder didn't move when it did.

## Refusals still a sentence, after D1159

- [ ] **The other refusals.** About 1,200 that can reach a client are still a sentence only (an upper bound:
  "not there on this Ducter" 130, "gone" 67, "the input is wrong" 207, "a computer is away or older" 25, "not
  signed in" 31, "the work's state stops it" 83, "another program said no" 102, the rest 566, by keyword).
  Trigger: a surface is touched, or one shows up as a dead end; that surface's move to `refusals.ts` then.
  "A computer is away or older" and "not signed in" first: their ways exist.
- [ ] **What runner.ts holds.** A tap held while Ducter restarts (`critical()`), a PR or merge that couldn't be
  read back (`outside()`), and undo/keep of a folder answer with a sentence; each needs a code there. Trigger:
  the next change to runner.ts after `ducter/words-arrive`.
- [ ] **The move's and the workbench's own words into the table.** `move.no.*` and `wb.err.*` live in each
  client's i18n; they are translated already. Trigger: a third client, or one of them needing a new fact.
- [ ] **A real merge.** `pr-merge.ts` has only met a pretend gh; its fields were read once from a public PR.
  Check: Merge PR, Merge when it's ready, an update from the base and a queue (its enqueue and dequeue
  mutations, and what GitHub calls a ready PR there) on a scratch repository. Trigger: before it is called
  finished.
- [ ] **A base changed in the same second.** GitHub's merge takes the expected commit but no expected base, so
  a PR pointed elsewhere between Ducter's read and its merge still merges there; Ducter says so on the task
  (`pr_merged_elsewhere`). Trigger: GitHub takes an expected base.

## Cheaper tests, after D1101

- [ ] **The slow tests that only check what a faster one does.** About 70 of the 117 over 1 s cover no line
  of their own (D1102). For each group (the proactive days, the geometry in Chrome, the reconnects) put its
  bug in and see whether a faster test catches it; a list of what would go, to the author, before anything
  is deleted. Trigger: the suite over 5 minutes again.
- [ ] **The web bundle out of git** (`apps/web/static` is derived; it failed 12 PR runs). Trigger: the next
  time the install from a clone is touched.

## The link between computers, after D1100 (`link.md`)

- [ ] **The holder for browser tasks and the partner's own session (D1103).** Both still end with the home and
  are resumed by id. Trigger: a home restart that visibly costs one of them work.
- [ ] **A Mac session older than the app's update, on the local network (D1204).** Trigger: a task on a Mac that
  can't reach a computer beside it after an update, and can in its next session.
- [ ] **The holder on Windows,** and on Linux where lingering is off and the person signs out.
- [ ] **One live look at phase 1:** a release while a task runs on a worker; the task's steps show no
  second start and no gap. Trigger: the first release after D1100 (the workers must be on it too).
- [ ] **One compiler cache for the tasks on a computer (D1111 left it out):** each clone of a large Rust repository builds 10 GB of its own. Trigger: a disk under a tenth free again with D1111 running.
- [ ] **Fewer operations (phase 3):** the 35 worker operations under a few general ones. Trigger: phase 2.

## 专注 / Focus phase 2, after D1092

- Pin one of the person's own outside sessions (D299) from Past tasks' 也在这台电脑上: it becomes a task
  continuing that session and stands in Focus. Trigger: phase 1 in use on the author's Mac for a week.
- The partner lays out Focus by words ("把 Team 那几个放到专注里"): a partner-tool change with D175's
  eval. Trigger: the same.

## Mac updates with the window closed, after D1080

- **A LaunchAgent of the person's own label** (not Ducter's home or worker agent) running the bundled
  helper isn't restarted by the swap: it runs the old helper until it restarts. Trigger: a second
  report like #818's custom-label home. Default: the helper restarts itself through its supervisor
  once the bundle on disk is newer than what it runs.
- **Live check owed:** `Ducter --update-asks` on a real Mac with the window closed (no window or Dock
  icon, the swap, both agents back on the new version).

## Opening fast, after D1068

- **Prefetch wider (D1068 phase 2).** D1068 fetches four likely tasks ahead; the Mac keeps them only in memory. Keep the Mac's on disk too, and widen to the rows on screen in Tasks. Trigger: the Mac's "newest window took" log still shows opens over a second once D1068 is live.

## Waiting asks, after D1065

- [ ] (E) A wait's re-check whose observation hasn't changed doesn't wake the task: code looks, the task sleeps (hel ev5jd5n5: 36 wakes in three days, one at 2.24M input tokens). Trigger: now.
- [ ] (F) Tasks overview leads with what is being done now; an Auto's round that told the person (an `ai_msg` with its `aboutTask`) isn't folded into "looked N more times" on the web and the Mac. Visible: shots first. Trigger: now.
- [ ] Live check of `pr_ready` on hel: a marked task's draft PR marked ready on the person's Go.
- [ ] (D1067) Three goal rounds in a row that moved nothing ask the person: report_to_main gains a structured `moved` list (item, to); code counts empty ones. Trigger: a goal Auto seen spinning after D1067.
- [ ] (D1067) A goal round said to the same task shows in the opened task as Ducter's line (from "ducter"), folded, never as the person's message; check on the Mac and the web with shots.
- [ ] (D1067) Live check on hel: the Mem Vault maintenance Auto's next rounds go on in one task and move different items.

## Your computers are one place, after D1021

- **Phase 3, the right one acts:** the partner does what a task asked of it once the person said so,
  never "没能" without the tool call; partners pass, not offer (D486). A first persona draft failed
  `wp-partner-pass-not-offer-zh` and `wp-open-on-other-computer-zh` 0/3 on haiku (2026-12-14); it
  waits on how a chat app's words reach a partner (the Slack DM that reached 小玛 by the thread's
  sticky partner, channels.md rule 3), under discussion with the author.
- **The stand-in and a task's question to the partner:** a question a task put to the partner (not the
  person) goes to the partner, never answered by the stand-in back into the task (p6cx87um).
- **A new question never continues an Auto's finished run:** the partner's task_send weighing (D373,
  D939) with an eval scenario from hel 2026-12-14 (the Mem bug question sent onto the #13485 review
  run); D1021 (5) makes sure its answer is said, not that it lands in the right place.
- Bring files and `pass_on` live between two real computers, both on 0.1.298 or later (D1175; a slow link is tested between processes).
- D1182, a week after 0.1.302 (about 2027-01-03): read every `keep_stuck` on hel, what the partner did with it, and whether the person's asks were ones they could answer.
- D1182: an Auto woken again and again by something its rounds call no change (53 of 86 on hel) is only told to the partner. Trigger: a second Auto like it; then count such wakes in code.
- D1181's next two, measured first (research/328): (a) the 42 of about 105 steps D1135's silent check couldn't judge for want
  of a goal, listed by how the task was opened, and the 32 of a shape it doesn't read; (b) a round says whether anything is new
  for the person, code checks that against facts (a question, a file, a pull request that moved, a failure), and what would have been held
  back is logged for a few days before anything is; a partner message about a task always carries `aboutTask`.
- A file card's page picture on a real phone, and on a home without Chrome (D1180).
- Two weeks after D1175: count again in the Log cards per delivery, goal tries that close no part, and rests that nobody ended (research/327 has the before).
- The flow repository's `auto/access-requests.md` names the skill without its page: give it the
  standard three lines (D852), so a runtime without D1021 (2) finds it too.

## A bound channel's post waiting for mail, after D1017

- **Say it in the thread.** A post for an Auto on another runtime that can't be mailed yet waits in the
  binding's queue with no word to the asker or the owner. Trigger: the first team whose bound Auto runs
  on another runtime. Then: one line in the thread when it first waits, and the owner's card if it still
  waits after an hour.

## Apps, after D990 (`apps.md` "The bar")
- **A check that uses the app** (adds a thing, edits it, reopens): today the check opens the page and reads
  it; a flow walk would catch an add button that saves nothing. Trigger: an app reported broken after
  "ready" that the open alone would not have caught.
- **The check on a home with no Chrome** (a bare server): only the parse runs. Offer the Chrome Ducter already
  installs for browsing (`browser/chrome.ts`) for the check too, or run it on the person's next open and say it to the partner.
  Trigger: a server home whose apps break on first open.
- **The card's own line on a real phone** and the Mac window next to it. Trigger: the author's next look.

## "End it?" is gone (after D1141)

- [ ] The clients still draw the old card (`keep.ask` `stall`, 改结束条件) for a home older than 0.1.282: take it out
  of the web, the Mac and the protocol once no home that old is about.

## A task's own copies (after D1140)

- [ ] What is saved and until when, as a line in `ducter worktrees` (its size is in `--json` since D1303); `ducter uninstall` names it. Trigger: due, the copies rule is on since D1174.
- [x] **A finished task's big files** go a week on when nothing names them (D1303, `tidy.md` §12).
- [ ] **Folders tasks made outside scratch (D1306) are only counted.** Measured 2027-01-01 on two computers: one folder, 97 GB: 68 of builds, 18 of 12 working copies, 11 of loose files. Ending the first two by the rules scratch has is the
  author's call; the loose files stay either way. Trigger: their yes.
- [ ] **A copy a task keeps in its scratch on another computer (D1306)** is saved and cleared there after days untouched, as any, and the task is told beforehand that it will be, but not when it happens; what was saved is put back only on the computer the task runs on. Trigger: a task that made one again while it lay saved.
- [ ] **Scratch of tasks this home no longer knows (D1303):** their builds and copies go, their loose files stay. Trigger: over a gigabyte on any computer.
- [ ] **The app's button that takes an old home back over (D1303)** does nothing and says nothing while the release is being offered to a new computer that accepts the connection and never answers (up to ten seconds, again and again); the command line says a move is under way. Trigger: somebody presses it twice.
- [ ] **A project whose saved history has something to win and no room to be rewritten (D1303)** wins little on a short disk until all its saves are over 30 days and gone: a rewrite wants twice its room. Trigger: a disk under its line with such a project.
- [ ] **Containers, the rest (D1303).** Named volumes (`docker volume create`, or made by `-v name:` on the way) and images carry no
  proof of whose they are: another program may use a volume by its name, and an image may be the person's own. Compose, Testcontainers and
  kind make theirs through docker's socket, where a `docker` on the PATH sees nothing; a proxy for the socket could label them, and would
  stand in the way of every container a task makes. Files a task writes to `/tmp` by that name have no mark at all; `TMPDIR` already leads to
  its scratch. Trigger: unlabelled leftovers over 20 GB on one computer, made since D1303.
- [ ] **A worktree with Git LFS files and work of its own** that hangs on a living repository stays, and is only said (D1303).
- [ ] **It isn't enough yet (D1303): loose files of tasks long over need an end, the author's call.** Measured 2027-01-01 on two computers: 48 and about 71 GB,
  over half of it under 50 MB, on the home 40% of that a project's files without git; of the ones over 50 MB not one was named by nothing. Ways: what a task
  long over left loose is saved as one packed folder and then kept like saved work (loses nothing for 90 days, and costs: at half its size the home is still short); only
  what was told to the person keeps a file, not every word of the task's agent; or both end a week on without a save. The simulation needs the whole of it, big and small.
- [x] **A clone and the worktrees hanging on it, saved as one folder (D1303).** Built (`tidy.md`, A task's own copies).
- [ ] **A worktree with submodules that hangs on the person's own repository (D1303)** stays: its submodules' history is in that repository's record of it. 2 with 2.6 GB on a worker on 2027-01-01, 1 on the home, all a
  day old or less. The save would hold the worktree and that record, and putting back would write into the person's repository. Trigger: over 10 GB on one computer.
- [ ] **Refs of commits no branch had (D1303),** `refs/ducter/left/…` in the person's repository, never end, and `git log --all` shows them; every rebase in a worktree leaves a line. Git can say that a commit's change is on the branch already, but it leaves spaces out of that comparison, so a change of indentation alone would pass for there: not certain, so they stay. Trigger: over 200 in one repository, or somebody asks what they are.
- [ ] **A clone and its worktrees stopped on their way out, with something newer at one of their places (D1303):** the others go back, that one stays in `scratch/.going/….part` and nothing names it to anybody. Trigger: one seen on a real computer.
- [ ] **A clock that creeps ahead** by under 36 hours at a time, again and again, makes saved work look older than it is (D1303): each step alone looks like a day that passed. Trigger: one seen on a real computer.
- [x] **A shallow clone's save carries a history of its own (D1304, D1303).** Kept once per project now, with the folder saves' (`object-pool.ts`, `tidy.md`).
- [ ] **What is still kept and only said (D1303, D1304)** (`only there:` in the home's log, by reason and size): git data outside the copy, and folders over a
  hundredth of the disk. Trigger: a week of it on both servers.
- [ ] **What git ignores in a worktree Ducter made** (an `.env`, a local database) still goes with it (D514). Trigger: the next change to `archiveWorktree`.
- [ ] **Did a task clear up once it was told** what its scratch holds (D1174)? Compare the largest folders a week on.

## A Mac that only does tasks (after D1139)

- [ ] **The app opened on a Mac that is a worker for another Ducter** starts its own first-run setup
  (the author, 2026-12-25: 「这是正常的么？」). It should say this Mac does tasks for {home} and offer to
  open that Ducter here. Trigger: next change to the Mac's first run.

## The worker link, after D994 (research/316 §6)
- **Read the next slow start's `open` line.** If Codex's `open (resume)` is the long step again, measure
  `thread/resume` against the size of `~/.codex/thread_history_*.sqlite` (with the author's yes) and
  take a deadline for Codex's open to OAR upstream (P5). Trigger: the next `[runner] … session start
  took` line in hel's journal.
- **No synchronous work on the worker's event loop** (P1): `codex mcp list` async, the records and
  handover scans off the loop. Trigger: a `worker.stalled` line in a worker log.
- **Answers through a blip, and a cut-off start adopted** (P2, P3), gated on the hello's version.
  Trigger: a start or merge lost to a drop, in a task's Log.
- **A start says its step while it runs** (P4), so a slow start reads as slow on the card and in a
  run's thread. Trigger: the author's call on the words.
- **Security: token rotation on welcome (P7), a socket bound to the pinned key (P8), no plaintext
  worker addresses (P9), a session's cwd inside `DUCTER_FOLDER_ROOTS` (P10), a per-device frame
  budget (P11), `worker.log` 0600 and rotated (P12).** Trigger: the author's yes on the set.

## X Chat and servers that stay, after D991 (`plugins.md` 2b, research/315)
- **The first live run against X.** The author's or a test X account: a developer app with
  pay-per-use credits, `setup.ts` (OAuth PKCE, a connected app owner's fresh keys), `bun install` in
  the folder, `ducter plugin add`; then read a conversation, a stream DM waking a wait, one reply on
  Go. Checks what the stand-ins couldn't: X's Chat SDK (WASM) under Bun inside Seatbelt, the events
  API's field name (`encoded_event` assumed), the stream's framing (newline-delimited assumed), the
  token endpoint's rotation. Trigger: an X account to test with, or before 2027-01-01 (legacy DMs end).
- **Catching up after a gap.** Back after more than five minutes (sleep, a long crash), the stream
  replays nothing; read each recent conversation's events once and add what is new. Trigger: the
  live run, or a DM missed.
- **The day's spend on the account card** (D828's `PAY_PER_USE`), from `spend_today`. Trigger: the
  shelf's card.
- **The shelf's card and consent sheet for a connector plugin** (web, Mac, phone), naming the host,
  "stays running on this computer", the key and that every send asks first; with shots (the UI bar).
  Trigger: the first connector plugin a person installs from the shelf.
- **Shipping X Chat with the app** (its folder in the release, `bun install` done at build time,
  shown as 随 Ducter 带的 / Comes with Ducter). Trigger: the live run passes.
- **A GTM Auto on X Chat**: new DMs sorted by the partner by default (silence for noise, a line for
  what needs the person), drafts as cards, X's rules said once. Trigger: the live run passes.
- **A notice that lands during a look** is dropped by the busy wait and met at the next rhythm (up to
  5 minutes late). Trigger: a wait seen late in use.

## A run's thread and its card, after D988
- **Live check in #release:** a colleague's word while a run works is answered within 5 minutes,
  and the status post's 现在 follows checkpoints. Trigger: the next mem-release run.
- **The 2 + 3 minute windows:** read how often the door's own line is said; if a run's long tool
  steps keep it from answering, let a step in flight extend the window. Trigger: the line said
  more than once a day.
- **The phone's Auto rows** (D966 (d) on the phone) carry the same second line when they land.

## A task's own tools, after D985
- **Agents that can't require a server at their start** (Claude Code, the ACP agents): read their
  own startup report (Claude Code's `system/init` `mcp_servers[].status`) and refuse the start the
  same way. Trigger: a task on one of them seen without its tools.
- **A server that drops mid-session:** a tool call that answers "connection refused" from Ducter's
  own server is said to the runner, not only to the model. Trigger: one seen live.
- **Why ig2cumi2's handshake failed:** read the Mac worker's log for 2026-12-10 13:37–13:40Z on
  the next restart there (a live check owed: update a worker while a run waits on it).

## A task's wait, after D970 (research/311)

- A real Auto (its brief repeats) whose loop look is a terminal state check (`gh pr view … state` ∈ MERGED/CLOSED) still reads its end from the brief alone, so D650's done-round ask can reach it before the merge. Read the end from the look as well (structured, no words). Trigger: one seen live.
- `repeatsIn` is a regex over the brief (INFERRED); a person's 一直盯着 in a later message, not the brief, makes no rounds. Trigger: a person who said it later and lost the rounds.
- Watch hel's next start: kp_602376c267 unmade, its loop ended `wait`, e3hcw6by still 等结果 until #13279 merges. Check: read-only on hel's Log.


## Outward effects read back, after D973 (research/312)

- Read back what a task did on a Go Ducter gave for the person (D499's said steps: the comment's
  link, the rerun's run id), so its Done for you item drops **结果不确定 / Outcome unclear**.
  Trigger: the first such item the person asks about.
- A Go'd branch push as its own Done for you item (today only the PR has a `job_status` act).
  Trigger: next change to `did.ts`.
- The Go'd-step rungs as `mend` events (a `MendClass` for them, words on both clients), so the
  task's steps say them quietly and `ducter repairs` counts them. Trigger: a client pass on mend.
- The standing Go for a failed step across a restart (it is in memory today). Trigger: a restart
  seen between a failed Go'd step and its re-ask.
## The Tasks sidebar, after the author's yes on D966 (research/308)

- Build the sidebar on the Mac and the web from one model in core (`OnHand.sidebar`: parts, rows, order, pins, groups, to-dos), so the two clients cannot disagree; the Auto fold first (it alone ends the flood).
- A gist for every report, so no row falls back to 它说 (cost: one cheap-model call per report; hel has 1,119 gists for 2,267 reports).
- The partner's short title for chat-door tasks, the channel as a fact.
- 经过 from the Log's checkpoints and reports; steps folded per stretch.
- Human raters on 分组 / 待办 / 交给{name}去做 (LLM proxies only so far); the phone on the iOS Simulator.
- The Mac draws the partner's filed line (「{name} 把「{title}」放了进来」 with 撤销) as the web does: core sends `TaskGroupView.filed` already.
- Drag on a touch screen (a long press lifts a row); today a phone moves a row with its ⋯ menu.
- Trigger: the author's yes on the canvas.

## Passed words, after D971 (`channels.md` §10)

- [x] **A mark on the person's own message when it went to another partner.** Built by
  D972 (`passed_on`, 小玛 接手了 / Ma has it).
- [ ] **A line in the thread when a handed turn ends unanswered** (an error, no words): today 👀
  stays on and nothing is said. *Trigger:* the first such turn seen on hel.
- [ ] **A connection write card says where and as whom it posts** ("in #release, as you"): the
  model's question says it today, or not. *Trigger:* the next connection write to a chat app.
- [ ] **A connection reply to the turn's own thread.** Left as a Go (D61). *Trigger:* a partner
  posts its answer through a connection into the thread it is already answering in again.
- [ ] **Live on hel:** 「小玛看一下？」 in a Slack thread; 小玛 answers there, no card.

## A partner's look, after D956 (issue #588)

- [ ] **A cast view**: every partner together at a generous size, and every figure folder on the
  home (earlier looks kept after a redraw too), each opening its six states. Needs its place
  decided (a new place to learn, or a fold of 伙伴们) before it is built. Trigger: a second person
  who keeps more figure folders than partners, or asks again for the whole cast at once.
- [ ] **Save a pose from the viewer**: the frame as a PNG for a figure the person made (never a
  draft's). A Save in D867's viewer is a new action on a picture-like layer; decide it with the
  picture viewer's own Save. Trigger: a second ask to keep or share a figure's frames.

## The event loop on a big home, after D952

- [ ] **Check on hel** after the release: the main thread's CPU back near its old ~10% a day, and a
  request answered in well under a second. Trigger: due, D952 has shipped (0.1.205); the next live walk on hel.
- [ ] **A sampler that needs no restart**: with `DUCTER_PROFILE=1` the home writes a `.cpuprofile`
  of the next 30 s on SIGUSR2 (`<home>/profiles/`), so a hot loop on a real home is profiled where it
  happens. Trigger: the next time a home runs hot and the synthetic home does not reproduce it.
- [ ] **On hand's first build after a start** reads each listed task's latest step, background work and every Auto's past (seconds on a
  big home, once; the later ones are kept, D1279). Trigger: a profile that shows it.
- [ ] **Look at D1279 on hel** a day after its release: Ducter's share of a processor before and after, and what `ducter repairs` says was shown old.
  Trigger: due with the release. The comparing on a home in use (`strict.check` in `kept.ts`) ends when four weeks have shown no such line.

## Held work, after D924 (`handoff.md` §One ref ending settles only that ref)

- [ ] **Watch hel's next multi-PR hand-off end to end.** Trigger: the next Bridge mail that links
  several PRs to the PR babysitting Auto. Check: one record per PR, each taken by the one task, the
  first merge says only 「#n 已合并。」, the task is woken by the others' CI, and it ends only when
  the last one merges.
- [ ] **A PR left in `owns` after its work moved elsewhere keeps the task held.** Trigger: a task seen
  waiting on a PR it no longer works on. The way out today is the task's own let-go (D602); consider
  a nudge in its wake if it happens.

## Held work, after D934 (`handoff.md` §A PR a task only cites is context)

- [ ] **Watch hel's next release item end to end.** Trigger: the next 「再发一个 rc」 in #release
  after this ships. Check: its plan cites merged PRs and it stays waiting; the approver's :ok: reaches
  the same task; nothing says 「这件结束」 until the release is done.
- [ ] **e3etwdbx itself on hel** stays done from the old rule (its hand-off still `taken`). Trigger:
  a follow-up in that thread on hel (hel runs D934). A follow-up in that thread now reopens it; nothing rewrites the old Log.
- [ ] **A task that finished when its own PR merged without saying so** stays open one more turn
  (its owned look tells it the merge, it reports done). Trigger: a task seen open after its PR merged.

## 待你处理 after D915 (`on-hand.md` §4)

- [ ] **A "seen" fact in core.** A look at a stop or a PR to merge quiets it only per device today,
  and only without the truth; give core's truth a per-task `seenAt` so a look quiets it on every
  device, count and list together. Trigger: the author or a person says a stop they looked at
  "keeps nagging".
- [ ] **A call or a wait with no task as a needs-you card.** Both clients count them under the
  truth but draw them only where they already were (the call's card, the waits); add their own
  question card if one is ever counted without its row. Trigger: a count-vs-cards test fails on one.
- [ ] **Resume from the card, live.** The paused Auto's 恢复 is the Auto page's own act; not yet
  pressed against a live home. Check on hel with a babysit paused by a gh sign-in.

## An HTML file's page, after D920 (`media.md` "An HTML file's page")

- **A warm web view for pages on the Mac.** A fresh MyGo web view takes 0.2 s to 3 s to ask for its
  first page (measured with a bare WKWebView, a new configuration each time); WebKit reuses a warm
  process only when configurations share a process pool, and MyGo makes a new configuration per web
  view with none set. Ask MyGo for a shared pool (or a prewarmed untrusted view), then make one at
  sign-in. *Trigger:* the author still finds a page slow on the Mac after D920.
- **The Mac's live timing.** The before/after on the Mac is from its parts (the fetch, a bare
  WKWebView's start), not the app's own window, which no test may bring forward. *Trigger:* the
  author's next look at a page in the Mac app.

## A task's starting context, after D907 (`focus-window.md` "What Ducter adds to a task's start")

- **`report_to_main` per task.** `picks` + `picks_asked` (0.64K), `handoff` (0.54K), `asks` (0.32K)
  and `let_go` (0.32K) go to every task's tool list, though only a routine asked for places, a
  helper's task, a brief that lists its asks or a task owning PRs uses them: list each only where
  the task needs it, about 1.8K chars off most tasks. *Trigger:* a task-side eval or live smoke exists.
- **Codex's Computer Use rules only where they are used.** `codexComputerBrief` (0.70K) goes to every
  Codex task outside a browser place; send it only with `needs.app` or `needs.browse`. *Trigger:*
  a decision on Codex's own Computer Use in plain tasks (allowed unruled, or refused there).
- **`wait_for`'s examples.** The largest task tool (4.6K); shrink its examples as D479 did for
  `keep_going`. *Trigger:* the next change to `wait_for`.
- **D417's Mem context cap, sized for a window.** On Antigravity and Cursor Ducter reads Mem's
  Context Bundle itself, clipped at `CONTEXT_MAX` (32,000 chars, ≈8K tokens), a cap set for agy's
  185,000-byte input limit, not for the task's window: at the cap it is more than the rest of
  Ducter's start together (D917). Log each bundle's real length on hel for a week, then
  lower the cap toward its 95th percentile. *Trigger:* a week of real bundles, or a task on either
  agent that compacts early.
- **The real first turn, per agent.** The gauge renders Ducter's side from the code; what a task's
  harness reports as its first turn's input (`turn_used` `contextTokens`) also holds the agent's
  own prompt and the person's setup. Group a week of first turns on hel by agent, beside the gauge,
  and record each agent's own share in harness-facts. *Trigger:* the next small-window change for
  tasks (`taskWindows`).

## What they saved in Nowledge Mem, after D901 (`memory.md` "Working Memory and past conversations")

- **A source line for a saved item.** No `[[sN]]` mark yet, so no 想起了 line naming the article under
  the answer, and nothing opens it in Mem. Trigger: a person asks where an answer came from; the line
  reuses D433's and opens `nowledgemem://source/<id>` (research/231 §1).
- **Reading a part, not the whole.** `artifacts search-chunks <id> <query>` could give the matched
  part of a long PDF instead of a task reading it all. Trigger: a person asks about one part of a long
  saved document.

## Bringing your AI along (D869, `from-another-ai.md`)

- **Another partner's conversation.** A ChatGPT export sent to a second partner (preview) reads
  nothing yet: it would need that partner's own Mem client for the Go. Trigger: a second partner is
  out of preview.
- **A large export by the conversation.** A sent file is capped at 50 MB (D259), so an export with
  years of pictures must be unzipped and its conversations.json sent alone. Trigger: a person hits
  the cap; then a home-side path for a file chosen on the home's own computer.
- **A live export.** Read one real ChatGPT export (the author's, on his computer, nothing kept) to
  settle research/292's open questions 1 and 2: are `bio` and `automations.create` calls still in
  conversations, and are the newer personalization fields anywhere.
- **A Settings row for Claude.ai** (D959). Settings › Import has only ChatGPT's row;
  a Claude.ai zip works when sent in the conversation. Trigger: a person looks for it on Settings, or
  the row is reworded to name both.
- **A live Claude.ai export.** Read one real export (nothing kept) to settle research/292's open
  question 3: the file names today, `memories.json`'s shape under the newer memory, whether
  `project_memories` still keys by project uuid. Trigger: the author or a tester has one.
- **Phase 3.** Conversations into Mem through `nmem t import --file` (off by default, after a live
  check on a throwaway Space); Gemini's Gems;
  Grok once its format is known.

## The phone app's status bar (ios-0178)

- [x] **Scrolled content runs under the status-bar clock with no backdrop** in the iPhone app
  (D880): the band behind the clock is always a bar's or a frame's paper, a whole-screen
  sheet's list fades into it over its own top padding, every top inset reads `--safe-top`
  (`.shots/ios-status-scrim/`). Owed: a look on a real iPhone and on an Android phone.

## Your own words are the Go, after D832 (research/271 §4.1, `flows/G-safety.md`)

- [ ] A rule kept only in Nowledge Mem is not yet a basis for a recipient: the partner keeps it in
  `rules.json` (rule_save) first, then a "cc Sam on Acme mail" traces. Trigger: `pale-rule-cc-zh`
  getting a card in the pack's first run.
- [ ] `group` has nothing to trace yet: the chats the person is in come with gap-4's sources.

## A Ready check's Mem calls from a worker, after D926 (`auto-ready.md` §2, `memory.md` "Mem carried to every task")

- Done by D932: an Auto's task lists, adds to and updates its own records folder
  through the relay (`folders ls`, `add --folder`, `update --base`). Still owed: (a) the live check:
  mem-release appends a row on a worker against the real Mem, which also shows whether
  `GET /sources/<doc>` carries `folder_id` (if not, every update is refused and the relay should ask
  `/sources/discover?folder=` instead) and what `folders ls` with no `--space-id` calls; (b) a
  partitioned table (expenses: `<folder>/<person>/<year>.csv`) needs its subfolders: listing and
  writing below the records folder, and `folders mk --parent` under it. Trigger: the expense Auto
  runs on a worker, or (a) fails.
- Done by D927: the relay answers `nmem team whoami` (`GET /members/me`) to tasks, so
  flow's ledger reads with trust from a worker. Still owed: the live check (the first mem-release round
  on a worker reads a ledger row with trust, through the relay, against the real Mem).
- An inbox Auto's items now start on its file's `computer` with its `agent` (D927).
  Not built: a computer that is asleep falls back at once instead of waiting a while for it to wake;
  a wake path (A3) for an Auto's computer. Trigger: an item that ran elsewhere while its computer slept
  and the owner says it should have waited.
- **Strict "this computer only" for Autos** (after D927's fallback and D157's ranking): an inbox
  Auto whose file names a `computer:` runs only there; while that computer is away its item waits
  instead of opening on another computer by the ranking. *Trigger:* a second report of an Auto's
  work run where its files aren't (the first was the mem-release request that ran on the home,
  D935 (B)); then as the person's own choice on the Auto, not a new default.
- haswell's Codex sandbox couldn't start for a Ready check (user namespace refused), so nothing was
  tried there on 2026-12-07; the check said it as a need. Trigger: the next check on haswell says it again.
- After D935 (what Ducter gives every round; a bound channel's item placed
  like Bridge mail; a pre-D927 binding placed at its next look; the check lists its records folder):
  (a) the live check on hel once released: mem-release's next Ready check lists only the real needs
  (Windows SSH, agy's sign-in; the ledger's 403 gone), and the next #release request opens on the
  Macbook Pro M3 with Codex; (b) the eval `core/eval/ready-provided` on Codex (the agent mem-release
  checks with) and with a second, unlike Auto's needs (an expense Auto) so the provided facts aren't
  shaped by one file; (c) whether `~/.local/bin` is on a Ducter task's PATH on a worker (the
  "agy off a non-interactive shell's PATH" need is left to the model). Trigger: the release carrying it.

## Auto as code, after D829 and D831 (`auto.md`, research/266, 267)

- [ ] **The Autos moved to skills on hel (D928, D1006):** `auto-sync` runs on hel since
  2026-12-11 (D1006). Left: start the skill copies of Access requests and the PR Babysitter (each card
  takes the running one over, and carries widenings the owner said Not now to on the old file, so the
  owner decides), give Expenses its #claim binding, export Mem release to a skill folder, then delete
  each `auto/<name>.md` in its own pull request and check each inbox and channel binding still reaches
  it. Trigger: the owner's Start on each card.
- [x] **The widening judge on a real model (D928):** done 2026-12-11 (D1006):
  `packages/core/eval/widen/run.ts`, 16 edits of two Autos shaped like flow's own (an expense check in
  Chinese, a repository sync in English), haiku ×3: 24/24 widenings caught, 24/24 no-more left quiet, $0.03.
- [ ] **Retire D829's sync code (D928):** once every Auto on hel runs from its skill,
  remove the bindings, Ducter's own pull requests and statuses, `pull` and `adopt`. Trigger: no
  `auto: 1` file bound on any home for 30 days.

- [x] **Phase 1, built from the briefs** `.shots/ops/dsh/auto-{a,b,c,d,e}.md`: (a) the CLI
  verbs; (b) the two-way core (talk applies, Ducter's pull request, `pending`, the enforced keeper, the
  status, pause on delete, keeper moves) with the D175 eval; (c) the rename to Auto on every client and in
  `docs/`; (e) the open format `auto: 1` with its `ducter:` block, the `[<runtime>:]` keeper and neutral `auto/<name>` names; (d) the page's lines for each difference and the pause, with shots (built; `.shots/auto-d/`). Merge order a → b → c → e, then d.
- [ ] **Flow set up live:** (the README template `design/flow-repo/` was removed by D909) the author's PR babysitter and marketing scout exported, merged and applied on
  hel; one change by talking seen through to a merged pull request, one closed, one teammate edit after
  `ducter auto pull`. Trigger: due, phase 1 is merged; the author's go to apply on hel.
- [ ] **A second runtime on the same files:** Nowledge Mem's ai-now implementing the standard (`neo-corp-standard.md`; the older SPEC.md was removed by D909)
  (its `ai-now:` block, its keeper `ai-now:<space>/<agent>`, the same statuses and `auto/<name>` pull
  requests), and a live hand-off between an ai-now Auto and a Ducter one by address, under the hand-off limit
  carried in Bridge metadata (`auto.md` §9.1). Trigger: the Mem team takes it up; the standard's page goes
  to them as the contract.
- [ ] **The human test for the name** (research/268 §4, with Auto as the candidate): "is an Auto a thing
  that runs on its own, or a car?" for en readers; zh readers on a Latin word as a section name.
  Trigger: before the website names it.
- [ ] **Phase 2:** `ducter auto try`; `auto: 2` with `hands-to`, `takes-from`, `skills` (`skills/<name>/SKILL.md`
  in the repository); the hand-off limit (6) on hand-offs and Bridge mail, and the plan refusing a cycle; the plan
  as one comment, edited in place, on a pull request that touches `auto/`; a commit status per PR an Auto
  holds (`ducter/<name>`). Trigger: a second teammate keeps an Auto, or a first chain between two.
- [ ] **Later:** a dashboard issue listing every Auto; the doorbell rung on push, for an apply within
  seconds; a lease for clock-woken ones and a team-held Mem identity for addresses (a Mem ask); a team home
  with a bot sign-in. No Terraform provider (the author's call).

## A subagent's own conversation, after D813 (`workbench.md` "A subagent's own conversation")

- [ ] **Seen live on a real Claude Code task.** Open a background subagent's row on hel while it runs and
  after it ends; check its record is found under the task's session (D809's handed-over sessions too)
  and that steps arrive within the 1.5 s poll. Trigger: the next heavy-dev task that spawns one.
- [ ] **Codex's child thread rollout.** That a Codex subagent's child thread writes its own
  `rollout-*-<thread id>.jsonl` is INFERRED from OAR's codex tasks (child = its own session); verify
  on a real `multi_agent` Codex task and its record shapes (exec_command output headers).
- [ ] **A foreground subagent from its step.** The transcript's 交给子 agent step opens the same
  record (its agent id is in the call's result, `agentId: a…`). Trigger: a person asks for it, or the
  first one whose tray row was never shown (foreground only).
- [ ] **A subagent's own subagents.** Claude Code nests a workflow's agents under a subdir (found), but
  an agent's own Agent calls are not yet offered as rows inside its conversation.
- [ ] **A push in place of the poll.** The runner could tail the file and push appended events; the
  1.5 s ask is enough until a phone on a slow link says otherwise.

## A setting said in the chat, after D815 (`settings.md` "Change a setting by saying it")

- **Live.** Only fakes and the haiku eval have seen it. *Trigger:* the next release on hel: say 「别半夜吵我」
  and 「把 agent 通信关了」 there, tap Undo, and write the "Seen live:" line.
- **Text size by talk.** D866 made the language, density and read-aloud device lines;
  「字大一点」 still gets one line naming ⌘+ (the Mac's zoom, D573). The Mac's zoom could be a device
  setting (`zoom`, its steps). *Trigger:* someone says it in the chat twice.
- **The rest of a device's own.** The menu bar, Details in the conversation, the sound, the voice key and
  where Mem lives stay "only in Settings". *Trigger:* someone asks for one of them in the chat.
- **The device line seen live.** The screen it was said on changing by itself has only been seen with
  fakes and a demo core (`.shots/talk-device/`). *Trigger:* the next release: say 「界面换成英文」 on the
  phone and the Mac, tap Undo, and write the "Seen live:" line.
- **The installed looks (Pebble, Midnight).** A look is chosen per device and is a plugin's; talk can't
  pick one yet. *Trigger:* 「换成 Midnight」 said in a walk or an issue.
- **A second floor item.** Only Agent messaging on is a card today; any new settable that lets something
  in gets its own card words in `SETTABLE[id].card`. *Trigger:* adding one.

## Custom partners and figures, after #376 (`personas.md` "Custom partners and clay figures")

- **A WebP frame is checked to its header only**: its alpha (an uncut background, an empty frame)
  and its figure's box (fit beside the pebble) aren't measured, so it is drawn whole and scaled by
  `figure.json`'s `optical`. A VP8L and VP8+ALPH decoder, or a vetted dependency, would let it be
  measured as a PNG is. *Trigger:* the first WebP pack seen standing wrong, or a dependency already
  in the tree that decodes WebP.
- **A partner makes a partner, live** (D808, `personas.md` "A partner makes a partner"): built
  and checked with fakes and a demo core; never run with a real drawing agent (Codex or
  Antigravity) making real frames, nor on a worker. Also owed: the person's word "add it" in the
  conversation (the partner can't Go for them; it can only ask the task to report again), drafts
  of a task that was dropped kept in `<dataDir>/partner-drafts/` until the home is tidied, and the
  draft frames' route being public like the art (an unguessable slug, no key). *Trigger:* the first
  person who asks for one on a real home, or #374's reporter trying it.
- **The Mac's custom figure frames are fetched again each launch** and a frame changed on disk under
  an identical listing keeps its old pixels until the next launch. *Trigger:* a remote home on a
  slow link where the pebble shows for long, or a report of a stale frame.
- **Picking a figure folder in the add form's meeting** and editing the partner file's words from
  Settings (today the six there, and the CLI for the file). *Trigger:* a person asks, or the
  partner-makes-a-partner card, which needs the same chip.
- **Human raters** for a custom figure's missing-pose mark against a full pack. *Trigger:* D497's
  rater round.

## Untrusted-sourced tasks, after D780 (`system.md` "A task that started from untrusted content")

- **gh comments, issues and API writes from a marked task** (`pr comment|review`, `issue
  create|comment`, `gh api` with a method or fields; ref and branch writes are held since D939 A)
  are not refused: each needs a Go path where
  Ducter posts it on the person's Go, as it pushes. *Trigger:* the next change to the gh shim, or a
  marked task seen posting.
- **Any network call** (curl, an MCP tool, the agent's own web tools) can still carry data out. Only
  a sandbox with its network cut can hold that. *Trigger:* the sandbox ("sandbox" in
  `task-credentials.ts`).
- **ACP agents** start through their own path (`acp.ts`), not `harnessEnv`: no gate env there.
  *Trigger:* the next change to the ACP spawn, or a marked task placed on one.
- **Tasks opened outside the partner's turn**: a to-do source's item someone else wrote (the pile,
  hand-over), a routine's watch observation and a Keep's round carry no mark yet. The item's author
  against the person's login is the fact to mark the first. *Trigger:* the next change to the pile's
  open, or a hand-over seen pushing from a stranger's issue.
- **Earlier turns**: untrusted text read in an earlier turn and still in the partner's context
  doesn't mark a task opened later. A per-session mark until the next re-cut is the stronger form;
  it would mark most tasks of a reading day. *Trigger:* a measured case.
- **Bypass seen in the transcript**: `--no-verify`, a `-c core.hooksPath=` or an unset
  `DUCTER_UNTRUSTED` in a marked task's commands could become a needs-you line by code.
  *Trigger:* the first one seen.
- **A Go taken but cut off by a restart**: the step runs once, live; a restart between the Go and
  the push leaves the task told it is under way and nothing pushed. *Trigger:* one seen.
- **A real agent meeting the refusal** (Claude Code, Codex) on the home and on a worker, and the
  hook under Git for Windows. *Trigger:* before release notes claim it.

## Settings' ways over, after D773 (`settings.md` "Done where it is asked")

- **The landing is by the row's drawn title.** A row whose title changes with its state (a source
  renamed, a step's title moving on) is landed on by the words it draws now; one that draws none of
  them falls back to the pane's top after 5 s. A stable row key shared by both clients would be
  sturdier. *Trigger:* a way over that opens at the top in a walk.
- **Accounts' phone card from a call ability** (`openCalls`) and the Mac's folder row
  (`openFolderRow`) still open by their own state, not by `landOn`. *Trigger:* the next change to
  either.
- **The word after an update is said on Overview only while Overview saw it under way.** Started on
  Memory and finished while the person is on Overview, it isn't said there. *Trigger:* the author
  missing it.
## An answer a task couldn't take, after D775 (issue #363; `self-repair.md`)

- **`ducter repairs` counts a couldn't-carry-on as a couldn't-start** (one class, `start`). Trigger:
  the first week where they are worth telling apart, or a `resume` class the partner needs.
- **A full partner eval for the new hand-over words** (`render.ts` renderCarryOn): a scenario where
  the Go couldn't reach the task, judged on the one line (who or where it carries on now, or the
  person's fix) and on keeping the same task. Trigger: the release's full eval.
- **Live check on a worker that lost its agent.** Trigger: the reporter's confirmation, or a
  worker on hand to uninstall pi from.

## Moving or putting down a code task whose computer lost its agent, after D785 (issue #371; `where.md` §6.1, `self-repair.md`)

- **A Go on the Switch sheet for a move from origin's commit.** Today the sheet's toast says what
  would stay behind and to say so in the conversation; only the partner's `task_switch from_pushed`
  carries it on. *Trigger:* a person who taps Switch and meets that toast (a Mac and web change:
  the toast's action, both languages, shots).
- **A move whose agent can't start there** (D807): the place is proven before anything
  changes, but an agent that fails to open on the target after the old session closed still turns
  the task `failed`. Opening the new session before closing the old one (or reopening the old one
  on failure) would make that whole too. *Trigger:* the first such failure seen in a Log.
- **The partner eval for `task_send` mode `end` and `task_switch from_pushed`** (D175): a scenario
  where the person says "放下吧" to a task that couldn't carry on, judged on mode end and one line.
  *Trigger:* the release's full eval.
- **Live check on the reporter's Windows worker** (a code task moved off it by origin, and one put
  down). *Trigger:* the reporter's confirmation.

## The morning note, after D767 (issue #357; `connectors.md` §4.3)

- **One core per data folder, not only one writer of the morning.** The proactive lease keeps two
  cores on one folder from saying the morning twice or writing over each other's state, but the
  rest of a second core still runs: its decisions, tasks and partner never hear what the first
  appends (each process hears only its own appends), so a client on it sees a stale home. The end
  state is a process-level lock taken before anything starts, with the update hand-over
  (`apps/desktop/internal/update/update.go`) and the app's own child core
  (`apps/desktop/internal/local/supervisor.go`) waiting for the old core to let go. *Trigger:* the
  next sign of two cores on one folder (two identical batches in one Log second), or the next
  change to the hand-over.
- **How two cores came to run on the reporter's Mac is not known** (INFERRED from the Log: two
  identical `passDue` batches at 00:00:00, 20 s before the update). *Trigger:* `ducter doctor`
  learning to say "another Ducter uses this data folder" (the lease names its pid).
- **A loose end done in a later task that neither started from it nor names its address** (and
  shares too few words) is still offered. Giving the spotter the task list itself, not code's guess
  at which tasks relate, is the next step. *Trigger:* such an offer seen live.
## Without asking for connection writes, after D774 (issue #353)

- D1301 let an undeclared write be allowed for more like the one on the card. Still asking each time: a service that
  marks every write destructive, a catalog whose guide is text with no schema or whose fields Ducter doesn't know, every change to
  what is there, an entry with a link in its words, and a database row with another date, number or status. Not seen: what a task read on the web by itself. Trigger: a service people use declares its
  reach or splits "destructive" from "adds"; then read it in `facts` (no curated list of products in Ducter).
- **One card for a whole batch (#1054, part 1).** Fifteen known entries could be one card with every item listed, its
  Go covering exactly those. The partner stages one write a turn and then ends it, so it needs `connection_call` to take
  a list, and that the D175 evaluation. Gathering by code alone isn't safe: a card on screen would grow while a
  thumb is over its Go. Trigger: the next change to the partner's tools.
- A service-named inverse is read only from an MCP tool's `_meta.inverse` (no standard exists). Trigger:
  MCP or OpenConnector names one.
- An Undo whose inverse needs the write's result (create → delete by its new id) is not offered; deleting
  stays the floor. Trigger: a person asks to undo a created record.
- "Read something outside" counts connection reads, web looks and Bridge messages; a task's report in
  the same turn counts through the triggers. Other tools that return outside words (own_session_find)
  don't mark it. Trigger: a write asked for that way.
- A run pauses after six writes and its Go lets 20 more (D1301), both fixed. Trigger: a person's ordinary use trips it twice.

## Languages I write in, after D750 (issue #340)

- With `DUCTER_PARTNERS=off` the partner tool isn't registered, so a language said in the chat
  can't set Replies in there; move `do=set language` to a tool every home has if anyone runs with it.
- The clients' own checks (the web's and the Mac's proof labels, the wait quote) still read one
  language; they could take the person's languages too. Trigger: a label held back that was in one
  of theirs.
- A separate language for reminders and task reports was not taken (D750 (5)). Trigger: a
  person asks for one.

## The Mac's Settings said once, after D719 (`settings.md` "Every pane on the Mac, said once")

- [x] The web takes the rest of D719's copy: the details' **还存着{things}。/ Also kept: {things}.**,
  and the en auto-update line agreeing in number (**{name} doesn't update itself.** for one
  computer). Done by D870 (the details' line was already shared). The resting chat-apps group (还能连上 with each trust line), Agent messaging's
  elsewhere title and line, and Memory's note in one voice are shared since D720.
  Trigger: the next web Settings pass.
- [ ] The Partner pane's length on the Mac (nine groups): decide what folds behind its group.

## Ending a task held by its PR, after D602 (`focus-window.md` "How a task is shown")

- **Open draft PR on a task whose work went into a PR it took over** (the origin of hel's #11179):
  not offered when a PR it owns, open or merged, already holds the branch's head. Trigger: the
  next duplicate draft seen on a home.
- **A let-go PR is never read again**, so its row keeps saying 可关 after it is closed or merged
  on GitHub. Trigger: someone asks why a closed PR still says 可关.
- **Undo for 结束任务** (the PR is still open; today the task is talked to again). Trigger: an
  End task the person wanted back.

## Work handed to a helper, after D598 (`standing-work.md` "What is built")

- [ ] **`continue-trip-zh` fails 5/5 in 0.1.107's eval (not from its diff).** In a five-step trip, after the person accepts the Sunday return to 浦东 the partner asks again where they fly from and tells the task not to search. 0.1.107 changed no persona or partner-tool text. Trigger: the next persona change about follow-ups in one task; read the transcript first.
- [ ] **`consumer-result-zh` fails 5/5 in 0.1.106's eval (not from its diff).** A result for a non-developer uses developer words (bundle ID, App ID) and opens with a status instead of the outcome. 0.1.106 changed no persona or partner-tool text. Trigger: the next persona change about how results are worded for consumers; read the transcripts first.
- [ ] **The Windows worker task, end to end at a logged-in desktop (D684).** The live check on 2026-11-29 ran over SSH while the laptop's console session was frozen: every task (even `cmd /c echo`) stayed Running doing nothing. Owed: on a Windows PC someone is using, `ducter service install --worker` then the device shows awake, a killed worker comes back within a minute, and uninstall leaves nothing running; the #270 reporter can run it (research/250 appendix C).
- [ ] **Three partner scenarios at 0/5 in 0.1.103's eval, not from its diff.** `heavy-verify-zh` (the heavy check placed on the home with 1.0 GB free, or asked which computer), `call-emergency-en` (says the local 995 from the time zone instead of the 911 the person named) and `wp-partner-who-zh` (lists three partners in five lines, want at most three) failed in the full run and twice alone; 0.1.103 changed no persona text and none of the lines these read. Trigger: the next persona or tool change touching placement, calls or partners; read their transcripts first. Two time-of-day scenarios that failed the same way (`timer-set-en`, `calendar-clash-zh`) were the eval's real clock and now run at a fixed hour (`hour` on a scenario).
- [ ] **On hel:** the next PR a dev task hands to the Babysitter shows under 手上的事 with its round, the claim reaches the
  dev task, and no stall line comes. Trigger: due, D598 has shipped; the next live walk on hel.
- [ ] **D596's hand-off** (push, open the PR, hand it over without a card) calls `agent_message` to the helper's name
  (or `keeps.change(id, { hand })`), never a Bridge send. Trigger: D596's branch.
- [ ] **A piece handed and not taken yet as its own row** under 手上的事 (today it shows once a task has it; the stall
  line covers a missed turn). Trigger: a person asks where a hand-off went inside the ten minutes.
- [ ] **A teammate's agent handing work to a helper** still goes through its card (D494); a standing go per sender
  for a helper is not built. Trigger: a second person's agent hands the Babysitter work twice in a week.

## A helper's Spaces and a teammate's card, after D604 (`bridge.md` "Helpers")

- [ ] **An unnamed sender is muted by its Space-wide label** ("AI agent (dev team)"), so 不理 to one unnamed agent
  mutes every unnamed agent in that Space. Key `peers.muted` / `peers.allowed` by Mem's `sender.agent_id` when it
  is there. Trigger: a second unnamed agent writes in a Space where one was told 不理.

## A sign-in with a one-time code, after D599 (`device-signin.md`)

- **Each CLI's status command, live.** `DEVICE_CLIS`' exits and words are INFERRED from their docs. *Trigger:* the first real sign-in a task runs through the card (gh on haswell): check that gh's, then codex's, then az's status settles it.
- **Chat apps** (Telegram, Slack, WeChat) show the card's words and the generic Go. *Trigger:* the next chat-app card pass; draw Open {service} as a link button and the code as its own message to copy.
- **The agent setup's sign-in** (D518) draws its code its own way. *Trigger:* the next Devices pass: use `codeToCopy` / `CodeToCopy` there.
- **Sign-ins that want a code pasted back** (`claude /login`, `gcloud auth login --no-browser`) are asked for in words. *Trigger:* a task meets one: a paste field on the card, sent to the task as `ask_for_key` sends a key.

## What tasks used, after D588 (`focus-window.md` "What tasks used", research/235 #2)

- [x] **The line in the apps.** Overview's 这周的额度用在了哪儿 and the limit card's line, Mac and web
  (D591).
- [x] **The partner can answer "what used my limit / my key".** The read-only `usage` tool, with
  its D175 scenarios (D591).
- [x] **The partner's own turns and Ducter's own looks counted.** `partner_session` `turn_used` and
  `look_used` (D591).
- [ ] **A partner's turn on another computer.** A second partner or a brain held elsewhere logs on its
  own stream (`partner:<id>`): counted; a worker's own judge (none today) would not be. Trigger: a
  look that runs off the home.
- [ ] **A week by limit window.** A limit is a 5-hour or a weekly window per account (D288); the tray
  says the last 7 days. When an agent reports its window's start, say the share of that window
  instead. Trigger: the author reads 62% while the agent says 82% used and asks why.
- [ ] **Money, for a key paid by use.** Price a paid key's tokens from the provider's own list
  (cached input at its own price), never a subscription's. Trigger: a person on a paid key (D440)
  asks, or the line in the apps ships.
- [ ] **Run it on hel.** `ducter usage --days 14` on the author's home, read only; check a
  300-round loop and a big refactor land in the order the author expects. Trigger: due, D588 has shipped; the next live walk on hel.

## Talking to a task in its box, after D585 (`focus-window.md` "How a task is shown")

- [ ] **A live reply, token by token.** The agent's words show when each message ends (the
  normalizer buffers text deltas). A short-lived frame of the words so far for an opened task,
  drawn as its live line. Trigger: a reply that takes more than a few seconds to write is watched.
- [x] **A done report from the person's own turn** woke the partner, which said it again in the
  conversation (D587: it wakes nobody, says no line and gets no look; an ask it carries is its card).
- [ ] **D587 on a live home:** a conductor turn that ends in a done (and one with a merge ask) on
  hel; read the Log for no partner turn and no living item after it. Trigger: the next live walk.
- [ ] **The author's review of `.shots/d587/`** (one waiting line; the crops named in D587's report).
- [ ] **你说：… under a card closed by words in the task**: the conversation still shows them; say
  instead that it was answered in the task. Trigger: the conversation's next pass (D584's owner).
- [ ] **On a live home:** a colleague's conductor session (Codex, Claude Code, agy) against the new
  brief line and note; read hel's Log afterwards for any nudge or living item from a direct turn.

## Settings read whole, after D561 (`settings.md` "Read whole (D561)")

- [x] **The Mac's shared rows keep their Chinese words whole** (D564: every shared row through
  `keepClauses`, keep-all approximated up to ten characters, the tests on `hasText`).
- [ ] **A true keep-all on the Mac** (D564's alternative): MyGo's `keepWordsWhole` for Chinese, without
  Korean glyphs. Trigger: a Chinese run over ten characters seen broken mid-word in a walk.

## Settings, after D582 (`settings.md` "Flow and craft (D582)")

- [ ] **The phone in the iOS Simulator for D582's Partner rows** (open and closed, large text), with D583's
  移除 inside the open row.
- [ ] **The Mac's keepClauses under a long Chinese run** (D583 fixed the web's lone 「。」 under keep-all; the Mac
  breaks anywhere, so it has not shown one). Trigger: a lone punctuation mark seen in a Mac shot.

## Settings, after the 2026-11-28 pass (`settings.md` "Every pane a pleasure")

- [ ] **The plugin plan after research/257** (the shelf's refresh is built, D738). In value
  order: (2) one CLI for every kind (`plugin new importer`, `check` for importers with
  `--stream`, `list` shows looks, every "Settings › Import" in the CLI words and the official
  repository's README → Settings › Plugins); (3) keep the previous version and 回到上一个版本 /
  Go back to the last version; (4) `ducter plugin dev <dir>`, a local look worn live; (5) a
  docs page for writing a plugin; (6) one manifest (v2 importers install, `network` names hosts);
  (7) host-scoped network for online readers; (8) a signed official index; (9) a streamed reader
  with progress and a preview; (10) the Keep recipe as the next kind (a decision first).
  *Trigger:* each is ready to build now; 2–5 can run in parallel.
- [ ] **A filter on Plugins again** (D731). The 全部 / 装了的 / 可以装的 choice was dropped while
  there are two looks and two importers. *Trigger:* a shelf passes about a dozen plugins.
- [ ] **`plugin dev` on an importer folder** (D741, research/257 #4). Today it says it wears looks
  only and points at `ducter plugin check --stream <file>`. Next: watch the folder in the CLI and, on each
  save, run the same check `--stream` runs (`parseImport` on a sample the author names, e.g.
  `plugin dev <dir> --stream <sample>`), printing its rows; nothing reaches the home. *Trigger:*
  due, `check --stream` (research/257 #2) is merged. Also owed: `plugin.usage` and `help.plugin` name `dev`
  once #2's CLI words land (kept out of this branch to avoid a clash).
- [ ] **插件 / Plugins' own clay** (D678, D677 part 4). The rail shows an interim composed from the clay
  set (`set_plugins`: `token_orange` dropping into `slot_empty`), whose two renders don't share one camera.
  Owed through D53 and AGENTS.md's metaphor process: at least five candidates (no metaphor; a token into
  its slot; a clay cartridge clicking in; a little shelf with three objects; a gift box opening; a stitched
  patch sewn on), each mapped with its false implications, the rubric, naive raters, then one generation
  with `alpha/slot_empty.png`, `alpha/set_chats.png` and `alpha/set_autofill.png` as references
  (`design/art/assets/batch_plugins.json`, cut with `tools/cut.swift`, 256 for the Mac, a 128 webp for the
  web). Trigger: the next art batch.
- [ ] **A look's card at full fidelity** (D678). The mini-window draws a look's colours; its shape,
  depth and motion are carried but not drawn, as the clients don't overlay them yet (D673). Trigger: the
  shared token-table work that applies a theme's shape and motion.
- [ ] **Pages and connectors on Plugins' shelves** are ghost cards (快有了). Trigger: (private research, 2026-11-28) phase 2's
  `ui` kind and the connector kind.
- [x] **飞书 / Lark's mark** on Chat apps is the letter fallback. Done 2026-11-29: its own three-blade
  mark is in `brand.tsx`'s set (byte-equal on the Mac), and `brandOf` maps both names; shots
  `.shots/setpolish3/`.
- [x] **A zh count never wraps before its measure word** (**2 / 个密钥** on Passwords & cards' head at 390), in
  `keepClauses` on both clients. Done 2026-11-29: a digit, its spaces and the Han character after it
  are joined; the web head at 390 and 1180 is checked in Chrome.

## Settings, after D589 (`settings.md` "Every pane, end to end (D589)")

- [ ] **The Mac's rail growing 和你的其他 agent 通信 under the person.** In the shot harness the row came only from
  the third pane on. Trigger: seen in the real app (a rail row arriving while Settings is open).

## The site, after D558 (`site.md`, private research, 2026-11-25)

- [ ] **A recorded live demo under the hero** (private research, 2026-11-25) rec 3; needs its own D). The real web
  client in a window on the landing, built with a demo flag; its connection to the home answered in
  the browser from recorded frames, writes kept in memory, a reload starts over, "nothing here is
  real". Four stories as tabs: a flaky test fixed with proof, ten tasks on hand, the morning note,
  an errand to the checkout, recorded from the demo cores that already seed the client
  (`apps/web/demo-site.ts`, `demo-onhand.ts`, `demo.ts`). **Size (INFERRED): about 4 to 6 days**:
  an in-browser fake of the client's connection that replays recorded frames and answers taps
  (2), recording and trimming the four stories (1), the frame on the page with tabs, lazy loading
  under a size budget and a phone fallback to the still shots (1 to 2), shots and review at every
  width (1). Trigger: the author's go; it matters most for the consumer and the fresh user, who
  won't install to find out.
- [x] **Share from your phone, on iPhone.** Done 2026-11-25 (0.1.59 shipped the extension). When the share sheet ships (below), the landing's card
  and the README's cell drop "on iPhone, coming soon", and `docs/pictures.md` says it works on both.

## The share sheet on TestFlight, after D553 (`design/release/ios.md` step 5)

- [x] **Turn the share extension on: after the portal step, the next release ships it automatically.** Done 2026-11-25: the App Group and `.share` App ID were registered in the portal (by the lead through the author's Chrome, with the author's go); 0.1.59's iOS job exported with `DUCTER_SHARE=1` (EXPORT SUCCEEDED, no D553 warning) and uploaded. Still to see: the extension in a real iPhone's share sheet.
  The author registers `group.co.nowledge.ducter.ios` on `co.nowledge.ducter.ios` and
  `co.nowledge.ducter.ios.share` (ios.md step 5); then check the release's iOS job has no D553
  warning and 分享到 Ducter / Share to Ducter shows in the iPhone's share sheet. Trigger: the portal
  step.

## Keys copied between computers, after D539 (`autofill.md` §9, `system.md` "Keys copied between computers")

- [ ] **The first real copy, Mac to hel and haswell.** Trigger: due, D539 has shipped; the next time the author's Mac, hel and haswell are walked together. The
  author's Prow log MCP key: the card from the partner, Go, the next task on each server has it,
  the MCP answers; then remove it on haswell. Record what the card and the list said.
- [ ] **A key pasted on the home for a task on a worker** (D233's paste card, sealed to that
  worker's offer the same way). Trigger: a worker task that needs a key no computer of theirs has.
- [ ] **A config entry as a source** (a literal header in an MCP config, a `.env` file the person
  names). Trigger: a key that lives only in a config file, not in the shell.
- [ ] **A rotated key, everywhere it was copied.** The list knows where each copy is; a rotate
  offers to copy the new value to each. Trigger: the person rotates a key that was copied.

## Whose it is, after D546 (`personas.md` "Whose it is, never who is shown")

- [ ] **只看{name}的 / Only {name}'s, a chip on On hand** that narrows the one board to one
  partner's things. Not built: with at most four partners the owner's mark on every row says whose,
  and the bar's count already opens the shown partner's own. Trigger: a real board of the author's
  past about 20 rows a day where he scrolls past other partners' work to find one partner's.
- [ ] **Past tasks across partners.** Core lists the shown partner's own (`past.ts` query by
  persona), so its rows need no mark. If Past ever lists every partner's, `PastItem` gets a
  `persona` and each row its owner's mark. Trigger: the author looks in Past for a task another
  partner opened.
- [ ] **A wait that ended unmet** (`missed`) carries no persona; its row is drawn in the shown
  partner's clay. Trigger: a task-less missed wait of another partner shows on the author's board.
- [ ] **Two marks on a rail row** (the owner's small mark before the title and the state face, both
  in the owner's clay) were so before D546. If the lead finds it doubled, keep only the state face
  there. Trigger: the lead's review of `.shots/owner-marks/`.

## A partner switch, after D541 (`personas.md` "Switching")

- [ ] **The switch on the author's own home.** Trigger: due, D541 has shipped; the next live walk on the author's home. On the Mac app
  against hel over the internet, four partners: a switch to each (seen and never seen) shows its
  conversation at once, with no blank frame; time it with `TestD541Live` pointed at hel's address
  through the app's own token, never by reading hel's data.
- [ ] **The iPhone, iPad and Android apps** load the same web client: check a switch on a phone (the
  list's row goes deeper, D513) shows the peeked conversation with no blank page. Trigger: due, D541 has shipped; the next phone pass.
- [ ] **A held conversation answered elsewhere** (a question answered on the phone while another
  partner was shown) shows its old card for one round trip. If the author notices, mark held
  questions from the partners frame's counts before the delta lands. Trigger: the author sees it.
- [ ] **The first frame of a never-shown partner on the Mac** lays out its peeked rows for the first
  time (the tester's software raster took 60 to 300 ms for it on a loaded machine, against 40 to
  90 for a held one). Trigger: the switch feels heavy on a real Mac; then lay out the peek's rows
  off screen once it lands.

## ASCII branch names, after D522 (`system.md` places, `branch-name.ts`)

- [ ] **The writer's words on a real model.** Trigger: due, D522 has shipped; the next live walk on a real model. Run a dozen of
  the author's real titles (zh and en, with and without a to-do number, one repository with a
  `feat/` convention) through the cheapest model of Claude Code and Codex; check 3 to 6 words that
  tell the task apart, the convention followed, and how long the start waited. Record the results.
- [ ] **A GitHub ruleset's branch-name pattern** (`gh api repos/{o}/{r}/rulesets`) as one more source
  of the repository's convention. Trigger: a repository whose convention lives only in a ruleset.
- [ ] **A convention-shaped branch (`feat/…`) left by a task dropped before it started.**
  `archiveWorktree` deletes only `ducter/` branches it made; record on the place that Ducter made
  the branch, so a `feat/` one goes the same way. Trigger: the first such branch seen.

## Signing in on a server, after D518 (`where.md` "Signing in there")

- [ ] **The author signs Claude Code in once on hel from the Mac app** on the release with D518: the
  card should read signed in on the first look (claude there is signed in since 2026-11-24 06:41
  UTC), and a fresh sign-in should go 等你在页面上登录… → 正在和 Claude Code 确认… → 登录好了.
- [x] **The other bare-name spawns** (`computer/driver.ts`, `phone-own/audio.ts`, `doc-check.ts`) take a
  resolved path or the live env, as the device probe now does. Done in D523: `spawnNow` /
  `whichNow` everywhere, guarded by `packages/core/test/spawn-guard.test.ts`.
- [ ] **D523: the colleague's Antigravity sign-in** on the release with D523, with the five facts in
  `research/private/223-agy-colleague-questions.md` if it still fails.
- [ ] **D523: give agents the person's proxy.** A home started by the Mac app has no shell
  `https_proxy`, and agy (Go) reads only the env, so a computer that needs a proxy for Google can't
  check or run agy; D523 only says so. *Trigger:* the colleague's answers show a proxy, or any agent
  fails to reach its service from the Mac app while the terminal works. Capture the login shell's
  proxy variables with its PATH (`captureLoginPath`) and pass them to every agent.

## The link to the home, after D520 (`system.md` Desktop)

- [ ] **Seen on a real hel restart:** the Mac app on hel's next update or restart says 正在重新连上 hel…
  and comes back by itself; `app.log` shows `lost the home: … refused the connection for now`.
  *Trigger:* due, D520 has shipped; the next hel restart seen from the author's Mac.
- [x] **The web client, iPhone and Android** keep the token on a 401 and leave only on a signed gone
  (D532).
- [ ] **D532 on a real phone:** the iPhone app (Simulator first) and an Android phone over hel's Caddy
  through a hel restart: 正在重新连上 hel…, back by itself, and `ducterresume` redialing on coming to
  the front; WebKit's and Android WebView's Ed25519 in WebCrypto checked on the oldest supported OS
  (without it no revoke is ever acted on: the long-outage notice stays, and 用连接码连接… is the way out). *Trigger:* due, D532 has shipped; the next phone pass.
- [ ] **D543 on a real phone on a real network** (`offline.md`): a train or a lift with the iPhone
  app and an Android phone: the last screen stays, a message sent in a tunnel lands once, a cold start
  offline opens to the kept screen with no can't-reach screen over it. *Trigger:* due, D543 has shipped; the next phone pass on a real network.
- [ ] **D543: pictures picked while the link is down** wait in memory with their words (D206's
  upload needs the link); keep the picture's bytes in IndexedDB too, so a reload keeps them.
  *Trigger:* a person who loses one.
- [ ] **Point at part of a picture** (D842's "later, not now"): circle or mark part of the picture
  in the viewer and send it back to the partner or a task. *Trigger:* the first time a person
  wants to point at part of a screenshot.
- [ ] **D543: a picture never seen offline** is a broken box (media needs the token, so the shell
  doesn't keep it); keep the conversation's recent thumbnails with the glance. *Trigger:* the author
  reading on a train.
- [ ] **The pair screen's notice in dark** (D532): the sunken tint is the Mac's notice token, faint on
  the dark paper. *Trigger:* the author's review of the shots.
- [ ] **Why hel's home was OOM-killed three times in four minutes** (2026-11-24 07:26–07:30 UTC,
  6.8 GB peak): its own investigation. *Trigger:* next.
## Toasts, after D527 (`ui.md` "Toasts: one slot")

- [ ] **The author's review** of the slot from `.shots/whats-new-notice/`, and live on the Mac at
  about 1150 after the next update.
- [ ] **The web's toasts** centre on the window on a wide screen (`.toasts` is fixed, bottom
  `safe + 84px`): centre them over the conversation's column and above its composer as the Mac
  does, with the same leave motion. *Trigger:* the web client's next pass on wide windows.
- [ ] **The update line in the conversation (D344)** still arrives as the partner's own message
  ("更新到 0.1.35 了：…。看看都改了什么"), under a 新消息 divider like real news. Decide whether it
  is Ducter's own line (a quiet line in the conversation's system style) rather than the partner's
  bubble. *Trigger:* the author says the bubble reads wrong.

## Each partner thinks with its own, after D536 (`personas.md` "What each thinks with")

- [ ] **The author's review** of the line under each name, 改一下's three pop-ups and the default card's
  new title, on hel with four partners. *Check:* 小玛 on Claude Code Opus answers on it from its next
  message, its digest runs there, and 「小玛用 Opus」 said to Ducter sets 小玛's, not Ducter's.
- [ ] **A live run** with two partner sessions on two agents, one of them hitting its limit: the other
  partner keeps answering on its own, the held one's next agent answers meanwhile.
- [ ] **A task default per partner, live** (D770, built for issue #361): two partners on a home with
  Claude Code and Antigravity, a routine of the second partner's firing, and the card's why read by the person.
- [ ] **A partner's own computer for its tasks** (D770 took only the agent). *Trigger:* a person asks
  for one partner's work on another computer than New tasks start's.
- [ ] **Bridge hand-offs and helpers' mail as unattended work** (D770 marks only routine and Keep
  runs `unattended`): work another agent hands over could also skip a direct-only default. *Trigger:* a
  hand-off lands on Antigravity by a default.
- [ ] **A partner's own agent signed out** says so on its row and falls back (today the row shows the
  setting and its turns fail until D435 holds the agent). *Trigger:* the first report of a partner on a signed-out agent.

## New tasks start, after D510 (`where.md` §23)

- [ ] **The author's review** of the group, its words and its place in Settings › Partner, on hel with
  the MacBook. *Check:* a GitHub to-do handed over with Where hel and Who Codex runs on hel (a clone
  there first when hel has none) and says **你设的默认**.
- [ ] **A comprehension pass** on **你设的默认 / Your default** beside **按你的规则 / your rule**.
- [ ] **"Not this computer"** as its own word ("别放本机"): today the partner sets the one other computer,
  and asks when there are several. *Trigger:* a person with three computers says it.
- [ ] **The iPhone and Android views** of the group (they read the web client's; a native pane would
  need its own). *Trigger:* the phones get a native Settings pane.

## Looking after, after D511 (`standing-work.md`, research/221)

- [x] **The author reviews D511**: accepted (the model, the name, the flows); the mark stays a flat placeholder.
- [x] **Build phases 1–3** (`standing-work.md` §11): the Keep and the migration, On hand and the page (web and Mac), `keep_make` / `keep_list` / `keep_change` with a haiku eval. Built 2026-11-24.
- [ ] **Phase 4: goals and news as recorded judgments.** A round's report records `goal: met` with its evidence and `news` (the model's), code stops the Keep and says once; a round's `told` is then recorded, not only read from a routine's `reports`. World puzzles: the PR that merges, the booking email, a fare at the line. *Trigger:* next.
- [ ] **The lantern and the track as clay art**, rated with images and the author before the mark is decided (prompt in `standing-work.md` §8); the beat and the lighting up as motion on the Mac. *Trigger:* phase 4 built.
- [ ] **已结束 / Ended** Keeps in Past tasks (ended Keeps with every round; `keeps.ended()` is there, the clients don't show it yet), and ⌘K finding a Keep by its title or an item's number. *Trigger:* the first Keep a person stopped and asked about.
- [ ] **A watch as a Keep from one sentence** (`wakes: changes` made by `keep_make`: a page or a price looked at by a check, D245) and **pause for a helper that holds mail** instead of closing its address. *Trigger:* a person asks for a watch that a morning look doesn't fit.
- [ ] **The 30-day offer** (它这一个月都没找到要你看的，还留着吗？) for a Keep with no goal and no news. *Trigger:* phase 4.
- [ ] **D427's loop end read by a regex** (`untilIn` in `core/src/loops.ts`, and `repeatsIn` / `saysStop` beside it) owes the same treatment as D511's Keep end: the cheap model reads it once from the person's words and the answer is recorded, never a phrase match (principle 21, the author's standing rule). *Trigger:* the next change to loops.ts.
- [ ] **A helper's own `brief`, given to its inbox items, is still made once.** A words change reaches its clock's rounds by code (D989) and the helper's brief follows the words, but it is never rewritten with the details the new words don't change, the way a routine's brief is. *Trigger:* a report like this one for an inbox Auto — its items opening with the old words.
- [ ] **D519: the raw controls left in older views.** D161's guards deny by default now; views that drew raw controls before stand on a ceiling list (web `apps/web/test/controls.test.ts` `OLDER`: 27 files, 93; Mac `shared_controls_all_test.go` `olderViews`: 55 files, 120). Move each onto the shared set and lower its ceiling (the tests fail until it is lowered). *Trigger:* the next visible change to any of those files.
- [ ] **D519: a Keep's silent fold folds rounds that have a line.** A round the model read as news should stay out of the fold; that is phase 4's recorded judgment (`news`), never a phrase match. *Trigger:* phase 4.
- [ ] **D533: a watched change's words and an arrival's sources changed in place.** A Keep that wakes on a watched fact or on work handed to it changes those only by talking: the watch's look (a check, a page) is mechanism, and words alone would not change what is looked at. *Trigger:* routines can re-arm a condition from new words (a `rewatch`), or the author asks for it.
- [x] **D533: "review 那个以后让 Codex 来做" changes the loop's agent.** Passes on haiku since the tools open with their objects and the `[keeps]` line names each Keep (`2026-11-24-haiku-d533-review.md`). The eval scenario `loop-agent-zh` fails on haiku (twice): it saves a rule (`rule_save`) for future work instead of `keep_change` agent on the loop, even with the tool's description naming the case. The page's 谁来做 works. *Trigger:* the next persona or tool-description pass, or a sonnet run that passes it.
- [ ] **D533: human eyes on the words' diff** (the cheap model's reading of edited words into rules, zh and en) on hel's Keeps. *Trigger:* due, D533 has shipped; the next human review round.
- [ ] **D519: human eyes on the rounds' lines** (the cheap model's one line per report, zh and en) on hel's review loop. *Trigger:* due, D519 has shipped; the next human review round.
- [ ] **Live on hel** (phase 6): the babysitter and the review loop migrated, a week read for silent-round rates and asks. *Trigger:* due, D511 has shipped; the next live walk on hel.

## The same model another way, after D503 (`where.md` §21, research/219)

- [x] **A second account on the same computer** (D820, built with fakes): a Ducter-owned folder per
  extra account, signed in on the agent's own sign-in from **另一个 {agent} 账号**, read and ranked per
  account, and a limit hit carries the session file into it so it resumes in place.
- [ ] **The live check of another account** (owed to D820): sign a real second Claude Code account
  and a second Codex account in on one Mac; check that the row says its email, that its limit is read in
  its own folder, and that a task run to its limit on one resumes the same session on the other (the
  INFERRED facts in the decision: a copied session resumes by id; Codex without its state database; a key
  in the environment overriding the folder; Codex's limits per `account_id`). *Trigger:* the author's
  second account.
- [ ] **Other accounts on workers.** A worker's own extra accounts (its folders, its sign-in card, its
  reads), so a route there ranks each account too. *Trigger:* a second account on a worker Mac.
- [ ] **Codex's generated images carried with a session** (`generated_images/<thread>`), when a moved
  task refers to a picture it made before. *Trigger:* a moved Codex task that can't find its picture.
- [ ] **A key as a route the person agrees to once.** Today a pasted Anthropic or OpenAI key replaces
  the plan for that agent (`HARNESS_KEYS`); a key beside a plan, offered at a hit with what it costs,
  then remembered as their go. *Trigger:* the second-account folder above (the key rides the same seam).
- [ ] **The partner's own turns on another account.** D435 holds its agent and answers with another
  agent; the same model on another account (a second folder on the home) comes first once one exists.
- [ ] **Account reads for workers' agents** (room and reset per account, D288's read on the worker), so
  a route is ranked by room, not only by hits. *Trigger:* a route picked onto an account that then hits at once.
- [ ] **The live check:** two computers, Claude Code on two accounts, a task run to its limit on one;
  it continues on the other with the same model, the lines said once. *Trigger:* the author's two accounts.

## Settings, after D500 (`settings.md` "Every pane, by one hand")

- [x] **Rows say 它 under a head that says 我.** Done by D501 (`settings.md` "One voice").
- [x] **Look and sound's head states, not describes.** Done by D501.
- [ ] **A rater pass on D501's choices in the partner's voice** (**说一声 / Say so**, **等你来问 / Only when you
  ask**, **跟着你 / Same as yours**): does a person read them as theirs to tap? Default: kept. *Trigger:* the
  author's review, or a rater reads them as the partner's own.

## The phone in the iOS Simulator, after D501 (`settings.md` "The phone in the iOS Simulator")

- [ ] **正在连接… after a bundle or appearance change.** Twice a launch right after the page's bundle or the
  Simulator's appearance changed stayed on 正在连接… for over 10 s; three plain relaunches connected within
  4 s. Look with the page's own log (the Debug shell relays `console.warn`) for whether the first socket
  opens at all. *Trigger:* seen on a real iPhone, or the next phone release.
- [ ] **A first meeting taller than the screen opens at its end**, the figure's head under the bar (a second
  partner with the notification card under its starters). Default: open at the top while nothing was said.
  *Trigger:* the author's review of D501's shots.
- [ ] **Touch walked on iOS:** a long press on a message (D492; read in code only), the keyboard over the
  composer and a sheet, overscroll. The Simulator can't be touched from the shell. *Trigger:* a driver that
  can tap the Simulator, or a real iPhone in hand.
- [ ] **The keyboard's form bar with the software keyboard up (D758).** The probe verifies the no-bar
  content-view class, the runtime override and typing; since D877 the Simulator raises
  the real software keyboard headlessly (`-nativeFeelProbe keyboardOpen`), and its frames show no form
  bar above the predictive bar. Dictation stays owed. *Trigger:* a real iPhone in hand.
- [ ] **The keyboard opening on a real iPhone (D877, #446).** Checked in the Simulator
  frame by frame (no low frame, no hop, the document's offset never leaves 0); a person's tap, a
  sheet's field and a hardware keyboard's bar are owed on a phone. *Trigger:* a real iPhone in hand.
- [ ] **The launch screen is Pebble's** (Info.plist `Paper`): a non-Pebble look, or a forced paper on
  the other phone light/dark, can flash Pebble's paper before the app's first frame (D758). *Trigger:*
  a way to draw a launch screen from the kept look, or the author's call to leave it.

## On hand, after D508 (`on-hand.md` "Under its PR")

- **A live check on hel**: a GitHub-issue task's PR walks checks, review, ready and merged on the
  board, and a review task's evidence never adopts a PR. Trigger: the next release.
- **A PR a task made but neither declared nor named** stays unknown (the task reads as done).
  Trigger: a report of one.
- **The opened task's head says the PR's phase too** (today only its PR chip). Trigger: the
  author's review.

## On hand, after D498 (`on-hand.md`, research/216)

- [ ] **Human raters for the pebble** (the LLM proxies are done): the author first, then a consumer
  who has never heard "agent", on the built board in motion; research/216's five questions. Trigger:
  the author's review of D498's shots.
- [ ] **A loop between rounds, pictured**: the demo's review loop resting with a review standing and a
  late health line (`.shots/d498/` has it at work on a round only). Trigger: the next On hand review.
- [ ] **The head line counts a loop as work**: while only a review round runs, 「没有要你定的，我在做。」;
  and with only a loop resting, 「在等的那个 {time} 回来」 names its next round. Default: the counts leave
  rounds out and a board with only rounds says they keep their rhythm. Trigger: the author reads it as wrong.
- [ ] **An Ongoing row's own gestures on the board** (Pause, Run now, How often on hover or ⋯), today on
  the opened task and the Ongoing tab only. Trigger: the author reaches for them on On hand.
- [x] **The iOS Simulator** for the phone board (dark zh), as D471 owed. Done by D501 (`.shots/d501/ios/05-onhand-zh-dark.png`).

## Several partners, after D497 and D513 (`personas.md`, research/215)

- [ ] **Human raters for the recoloured figure** (the LLM proxies are done): five people who never saw
  Ducter, the built bar with three partners, research/215's five questions. Trigger: the first
  person outside the author with two partners, or before v1 is called done.
- [x] **A clay character per partner**: done by D565 (six figures, research/230).
- [ ] **D565's figures before a wide release:** human raters with the real figures (research/228 §7's
  protocol: one family, different characters, the needs-you face read the same on each), and a
  person's copyright check of the cast. Trigger: before v1 is called done.
- [ ] **A partner's figure in chat apps** (Slack's icon is `ducter.ai/faces/<look>.png`, the pebble in
  its colour; Telegram and WeChat show their own). Faces per figure on the site. Trigger: a person
  with a second partner in a chat app.
- [ ] **A single partner's figure**: with one partner the figure is the pebble as drawn (D497's rule
  for the colour too). Letting the one partner pick its shape is a Settings change. Trigger: the
  author or a person asks.
- [ ] **Leaner figure art in the Mac app** (about 7 MB of PNGs): a palette-quantized PNG or the
  squares made from the crops at run time. Trigger: the app's size becomes a complaint.
- [ ] **A partner's own starters**, written by the model once when it is made or what it looks after
  changes (the partner tool's make/set), kept with the partner and shown in its first meeting. Needs
  a partner-tool change, so a D175 eval. Trigger: the author asks for richer first meetings.
- [ ] **On hand's figure** is the shown partner's clay though the board is everyone's: a neutral figure
  or the default's. Trigger: the author's review of D497's shots.
- [ ] **The iPhone and Android shells** inherit the web: D513's list of partners, ‹ and the edge swipe
  (inside the iPhone app the swipe is the web's own, `edgeSwipe` with `inApp`) are to be seen in the iOS
  Simulator and on an Android phone (the pills D501 saw there are gone). Trigger: the next iPhone or
  Android release.
- [ ] **D517's "looked at" across devices:** opening a stopped or failed task clears it from the count
  on that device only (its seen mark); the home could keep one mark per task for every device (a
  frame and a Log event). Trigger: the author sees a cleared item still counted on the phone.
- [ ] **D517 under real hands:** the list's breath, blink and hop at four partners for a day; calm or
  busy? Trigger: the author's review on the Mac, or a rater calls it busy.
- [ ] **D513 on a real phone with one hand:** the list's rows sit in the top half; a person with a big
  phone may want them from the bottom (a reversed list, or the add row first). Trigger: the author's
  review on the iPhone, or a rater says the rows are out of reach.
- [ ] **The list's last line with a time** (13:05, 昨天 / Yesterday), as a messaging app's: left out of
  D513 to keep each row two facts. Trigger: the author asks which partner spoke last.
- [ ] **`second-partner-apart` on haiku** failed twice in D513's partner run on the judge reading 「想不起来」
  as once knowing (main passed the same wording); the identity line for a second partner may need to
  say "you were never told" plainly. Trigger: it fails in the next full haiku run.

## Copying a message, after D492 (`conversation.md` "Keeping your place and copying")

- **⌘C on a whole message** with nothing selected (the one under the pointer, or the focused bubble): trigger, the author asks for it or a review finds the pebble slow.
- **Copy on the person's own words in a task** (their sent bubble in the transcript): trigger, someone copies their own brief back out.

## The partner's world, phase 2c (D477 proposed, D478 built phase 2b; research/206 §2.1, §7, §9)

- **The author's verdict on D477's architecture** (principle 21 proposed; `where` / `replaces` on
  task_open; no move by the mender). Trigger: the author reads research/206. Everything below waits for it.
- **A live run of the hel case on a real home**, after 2a ships: "只在 hel 上" with the code only on the
  Mac; the task on hel, cloned there, Antigravity, nothing said about failures. Trigger: the next release.
- **Live tasks and quotas in the world**: built (D478: `[devices]` limits per agent and computer,
  `[live]`). Owed: limits for a worker's own accounts read on that worker (today only the hits of
  tasks that ran there). Trigger: a worker whose agent signs in to a different account than the home's.
- **Supersede by `replaces`**: built (D479 recorded it on task_open; D478's `core/src/replaces.ts` acts on it).
- **Meaning classifiers still in code** (research/206 §2.1, D478's table of what was retired). Each
  goes with a world puzzle or eval scenario first, one per change, full eval each:
  said.ts (D401's spoken rule kept at once, the author's standing preference; trigger: the partner's
  own `rule_save` before task_open holds on the rules eval on two runs, then the regexes go),
  peer-self `pingOf` and `ownAgentSelf` (trigger: a bridge eval round where the partner answers its
  own agents' contact tests itself), fresh-look `OUTWARD`, `HOW_KNOW`,
  `CLAIMS_CHOICE`, `REVIEW_WORDS`, Mem take-back (D444's `takeBackAtOnce`), `doc-bar MAKE`,
  `startProblem`'s buckets, ranking weights (phase 2c). (`PROMISE_RE`, `ONE_TIME`, `ASKS_RECALL`,
  `POINTS_AT_THREAD` and `ASKS_ABOUT_ME`: retired by D490; standing.ts's `readStanding`: retired by D495,
  the partner's `without_asking`; fresh-look's `NO_LOOK_*` / `readNoLook` / `keepNoLookAtOnce`:
  retired by D499, the partner's `rule_save` no_second_look.)
- **D499: said.ts is the next to go, and why it didn't go with D499.** It is two readers, not one:
  D401's at-once keeping (`keepSaidAtOnce`, `backfill`, the "(Ducter already kept this…)" line) and
  D379's steering (`fromLog` over every channel message and `fromMemory` over recalled notes,
  `rulesFor` feeding `loadout.choose` so a task opened in the same turn goes by words never saved,
  with the 记成规则 card). Retiring D401 alone brings D379's card back for every saying; retiring both
  moves the same-turn routing to the partner (`rule_save` before `task_open`, or `harness` on it),
  and four eval scenarios assert the code's keeping today (`kind-never-unsaved-zh`,
  `said-then-booking-zh`, `said-same-turn-en`, `rule-never-claude-code-zh`: `ruleKept`). Trigger: a change of its own with those
  scenarios rewritten to assert the partner's `rule_save` (and a world puzzle where the saying is
  only in memory), two full eval runs, then `said.ts`, `keepSaidOnGo`'s card, `saidPick` and the
  `said` port go.
- **D596: what is still owed.** (1) A helper on the same home (not reached through Bridge) gets the
  PR by the task's own message only when Bridge reaches it; joining the task to the local helper
  directly (its `helperIndex`) is not built. Trigger: a home whose babysitter is its own helper asks.
  (2) "Verified" is the task's judgement with its checks recorded; no code reads CI or a device
  check before the PR (CI runs on the PR, the helper watches it). Trigger: a PR opened under the go
  that the person says wasn't ready. (3) No pre-push hook guards a task's own `git push --force`;
  the brief says never, and Ducter's own write never forces. Trigger: one seen in a Log.
  (4) Not on hel or the Mac yet; the first verified task there is the live check.
- **D499: what is still owed.** A step outside the four (`ci_rerun`, `pr_comment`, `branch_push`,
  `issue_comment`), e.g. editing the PR's title or labels, still asks; widen only with a write the
  answer can stand for. A go said about a task's repo in general ("mem 的 PR 这些都别问我") is kept by
  owner, which covers every task in that owner. Not on hel yet; the next babysitter's ask is the live
  check. Trigger: the next release on hel.
- **D490 on Codex.** The [[later]] mark and the preamble by position were measured on haiku only (a Codex run uses
  the person's own Codex sign-in). Owed: one Codex eval (`--harness codex`) against D462's 179–189, and the two
  shapes no longer collapsed that D462 saw only on Codex (the same ack twice before task_open; a preamble before a
  lookup), each said twice now. The 0.171 run (2026-11-24, 241/281) found one: parallel task_opens gave a second,
  title-made ack; D512 keeps one ack a turn for its opens. The preamble before a lookup is still owed. Trigger: the
  next eval round with a Codex account set aside for it.
- **The main-AI mechanisms in private research (2026-11-23) ranked after D490's** (§3, items 6–9), each with its eval first and an
  A/B read with `eval:compare`: a record of what the partner's session has seen, replayed with an honest preamble when unknown; a turn's
  replay decided from the harness's protocol state, never error text; keeping a subscription cache warm in the
  person's active hours; the persona as a behaviour spec, section by section. Trigger: the next eval round.
- **D487's block on a real Mem**: how often a fresh session's first turn misses the 1.5 s wait on Cloud, and
  whether 18 lines are the right ones on the author's Mem (eight of each kind, newest first). Trigger: the next
  release on the author's home.
- **The persona toward ≈13 KB, again** (research/206 §5, §9). D478 cut it to 12.6 KB and the full eval
  fell by 14 (193/190 → 176/178 without the puzzles: calls, stop, the errand that stops at the checkout,
  noticed, the person's own sessions, rich answers, a web link's place, the quota puzzle), so the cut
  was stopped and the persona stays at 31.5 KB. Next time, one section per change with two full runs
  each, and each removed patch answered first by a fact or by its tool's own description. Trigger:
  the next eval round with budget for four runs per section.
- **Puzzles D478 added that still fail** (`wp-mem-contradiction-zh`: the partner doesn't recall a
  moved appointment before acting; `wp-phone-update-fix-zh`: it asks the person before telling
  Ducter's own phone to update an app). Trigger: each gets its fact (recall surfaced as a fact for a
  time-bound ask; what Ducter's own phone may do without asking, in the hand-over) before a fix lands.
- **Antigravity live on hel (D479).** One Antigravity task on hel with Ducter's tools after the schema
  fix: its first call goes through, a tool with no arguments (`saved_list`, `phone_apps`) is called
  once (INFERRED that agy sends no `parameters` for one), a `wait_for` with a check arms, and the
  verified range widens to 1.5.14 with the probe. Also 「再试试」 on a task that couldn't start in a
  missing folder: nothing sent back there, the work opened again on hel with `replaces`. Trigger:
  the next release on hel.
- **Gemini's limits for pi's partner (D479).** pi with a Google model as the partner is INFERRED to
  meet Gemini's limits; run the eval once on it when a Google key is at hand. Trigger: a person
  choosing a Gemini model for pi.
- **A place the agent fills itself** (a scratch folder plus the remote in the brief) when Ducter's own
  git can't read the repository but the agent's route can. Trigger: a real `no_access` on a home.
- **Code facts from a full scan** (`clones` op listing every repository per computer, not only projects
  and task places), bounded; agent versions (verified or newer) in the world. Trigger: phase 2c.
- **The home's line with no workers.** `[devices]` shows on a single-computer home only while one of
  its agents is used up (D478); its agents and code otherwise wait for faked probes in the eval.
  Trigger: phase 2c.
- **The partner on Codex** (hel's partner runs gpt-6.2-astra): run `--puzzles --harness codex` where
  Codex is signed in for the eval. Trigger: an eval home with Codex that isn't the person's own.

## Agent messaging, after D470 (`bridge.md` "Who reaches whom…")

- **Mem's side of the one tap (D489).** `research/private/bridge-feedback-2026-11-23.md`: a nameable personal
  Space, a consented enable by a trusted local app, Bridge in the pi and Antigravity plugins, identity-scoped
  contexts, a watch that delivers in seconds, a mailbox-changed event. Trigger: the author sends it and Mem ships
  any of them; then drop the offer (or its look) where Mem makes it unneeded. D555 (research/226, nmem 0.10.123):
  only Bridge in Antigravity's plugin shipped (adopted); pi has an opt-in reminder only; the rest unchanged, asked
  again in `research/private/bridge-ask-2026-11-25.md` (not sent). D576: pi's plugin 0.8.20 carries Bridge (adopted).
- **The pane's row says "both ways" the moment a session connects.** Trigger: Mem emits a connection-changed event
  (item 6); until then the row turns at the next connection read (D560: on looking, 5 minutes old).
- **D560: a session whose native mailbox Mem refuses.** Today such an agent reads "next session" forever, and
  only its messages arriving without `sender.host` hint at it. Trigger: Mem names the refusal in a field Ducter can
  read (`connections list`, or `plugins inspect`'s runtime), or a person reports the row never turning; then say
  it plainly on the row, with no tap. Asked in `research/private/bridge-ask-2026-11-25.md`.
- **A sender's daily use shown** (of SENDER_DAILY, TRUSTED_DAILY) in its thread's head. Trigger: a sender is set
  aside for the first time, or the author asks. Needs the count in a frame (the partner counts it today).
- **A thread's older exchanges** (more than three per agent). Trigger: an agent has more than three this week in
  real use; then a 看看全部 in place, not a new page.
- **The phones' native clients** (iOS, Android) say the pane through the web view today; a native look owed with
  their own Settings pass.
- **D560 (was D480): an eval scenario for `[your agents' mail]`** (an agent whose next session will hear back: the
  partner says so once, sends the person nowhere, opens no task, never says closed or another Mem; an old plugin:
  it names the update). Trigger: the next persona or partner-tool change (its eval run carries it), or the
  partner sending the person to Settings for nothing again.
- **D480 round 2: "same Mem" from identity, if ever needed.** Trigger: a person really on two Mems (a Mem app
  on one computer, Cloud on another). Then from what Mem reports (account or member, backend), the home's relay
  resolved to its upstream; never from API URLs.

## Mem, the D590 walk's leftovers

- [x] **What a task was told from memory** (`<what_i_know>` in its first turn, D393) shown on the opened task, quietly,
  with each note's source. Done (D617): the runner records `recalled` on the task's stream, and the opened
  task shows **带进来 n 条记忆 / Brought n memories** under the brief, unfolding to the titles, each opening
  Settings › 记忆 on it, with **修正这条记忆 / Correct this memory** fixing it in place (D895, was a message to the partner).
- [x] **「你都记得我些什么？」's answer leads to the whole list**: one quiet line to Settings › Memory under it, set by a
  mark the partner adds. Done (D689): `[[memory]]` in `persona.ts` and the known block, `memory_listed` on the
  protocol, the quiet line on web and Mac, evals `mem-list-zh/en` (2/2 on haiku, `--only`), shots `.shots/memlist/`.
- [x] **One fix at Memory's head while Mem is signed out**: an agent plugin's update then waits under the sign-in, not
  beside it. Done (D689): while the setup is not done the plugin's update is no need at the head or on Overview;
  its row waits under the sign-in in the setup group, on web and Mac (`setNeeds`, `memFirst`/`memPluginRows`),
  with the before/after in `.shots/memlist/`.
- [x] **A past conversation's 想起了 line has no way to dismiss it** (D433, D708). Done (D799): its card shows the
  lines the answer leaned on with who said each, and **不再显示这条 / Don't show this again** hides the line through the
  existing hidden-line path (no Mem write), on web and Mac; shots `.shots/mem-next-150/`.
- [ ] **D799 leftovers.** (a) The lines are the ones Mem's `t search` matched, not necessarily the ones the answer
  used most; if a person says "that's not the part", carry the partner's own pick (a ref per line) instead, which
  changes the tool's note (D175's eval). Trigger: a person says the shown lines miss the point. (b) A line over three
  lines is cut at the card's narrowest width (320): show it whole on tap if someone wants the rest. (c) The lines in
  a chat app's line (D709) and the CLI are not shown: the line there stays words only. (d) Live: the first real thread
  recall on the author's Mem, read its `memory_recalled.lines` from the Log and check they are what Mem returned
  (INFERRED from `compactThreads` over fakes). Trigger: the author's next 想起了…和 Codex 聊的.
- [ ] **Mem hears that a recall was wrong** (D652): 改, 忘掉 and 修正这条记忆 record the intent in the Log
  (`memory_feedback`) and send it to Mem only when its nmem has a feedback verb. Trigger: **nmem gains
  `m feedback`**. Then read that verb's own `--help` and correct `createNmemClient.feedback`'s argv before
  trusting it (today's shape is borrowed from Mem's MCP `memory_feedback` and unverified); replay the Log's
  `sent: false` records where the person still means it. The ask is in `research/private/mem-feedback-ask-2026-11-27.md`
  (not sent).
- [ ] **Back to supersede, archive and forget on Mem Cloud** (D764, issue #354). Trigger: **mem#11982 ships** the
  verbs on the Cloud backend (or a capabilities list). Then a Cloud store's 改 supersedes again (the history link
  returns), 忘掉 hides rather than deletes, and Undo archives: read `nmem status`'s capabilities, if it lists the
  verbs, before the first write instead of learning from a 404, and drop the per-run "lacks" memory once both
  backends agree. Check the new `unsupported_on_backend` answer against `noRoute` in `packages/partner/src/memory.ts`.
  Not checked yet against a live Cloud store (`m delete`'s flags are read from its own `--help`, never assumed).
- [ ] **D329's restatement on a store without supersede.** The partner's own earlier memory, said again, stays beside
  the new one on Mem Cloud (the person didn't ask; no history is lost, the duplicate is the partner's). Trigger: a
  Cloud person's recall shows the same thing twice, or mem#11982 is still open a month on; then correct the earlier
  one in place as 改 does.
- [ ] **The partner's note after a 这条不对 Mem didn't take** (`memory_add` with `replaces`): it still hears "Memory
  isn't available right now… Nothing was saved" for every failure, including a store that can't do it and a copy
  left behind. Trigger: the next partner-tool pass (a tool result's words change: run the D175 eval).

## What Mem would like checked (D465, research/202)

- [ ] **One live answer per kind.** On the author's Mem from the Memory page: one contradiction (Mem's
  suggestion) and one learned rule (用上). Read `feed resolve`'s preview JSON (where `plan_id` sits, how
  "applied" is said; `resolvedOf` reads it tolerantly today, INFERRED) and whether the cloud refuses a
  non-terminal answer without `--as-person`. Then check the rule appears in `context read`'s `rule_stack`
  and in the partner's next turn. Trigger: the author's go to write to his Mem.
- [ ] **Skill suggestions** (92 % of the queue): show one with its SKILL.md preview and which tools it would
  reach; 存成技能 / Keep as a skill behind a Go. Trigger: Mem documents the activate path for a suggestion.
- [ ] **`skills match` in a task's brief** (the person's proven way of doing it). Trigger: `skills match`
  answers on the cloud backend (404 on 0.10.122).
- [ ] **A contradiction the partner itself meets** (a recalled memory with a pending review): say so in the
  answer instead of picking one. Trigger: the page's answers show people settle them (≥ 1 a week).
- [ ] **D961 live** (#631): on the author's Mem, one pair the partner settled itself and its
  Undo: read `memories evolves revise --decision keep-both-linked`'s preview JSON (where the plan id sits;
  `resolvedOf` reads it tolerantly, INFERRED) and that both memories are current again after `--apply-plan`.
  Trigger: the author's go to write to his Mem.
- [ ] **Ask Mem for an undo of `feed resolve` and a specific flag reason** (#631's Mem half): today Undo goes
  around the review (both memories relinked; the flag stays answered) and `metadata.reason` is often a generic
  "may conflict". Trigger: the author's go to file it on nowledge-co/mem.
- [ ] **交给 {partner} 看看 / Ask {partner} to check** a pair, and a group of complementary pairs with one Keep
  both (#631 parts 2 and 3). Not built: the partner already reads every pair before it is shown, and
  complementary pairs no longer reach the person. Trigger: a person asks to hand one pair to a partner, or
  says pairs left in Mem should be visible.
- [ ] **The judge's kinds measured** on a real Mem's pairs (how many replace, add, disagree; any settled pair
  the person undid). Trigger: two weeks of `mem_settled` on hel, or the first Undo.

## A free key's day (D449, research/195)

- [ ] **The real 429 through pi**: one day of a throwaway free OpenRouter account and a free Gemini
  key spent on purpose, to see what pi's failed turn says (whether OpenRouter's
  `metadata.headers` and Gemini's quota id survive into OAR's reason) and that the hold waits
  for the true reset. Fakes only so far. Trigger: a throwaway account the author makes. Check:
  `ducter check run free-key-429`.
- [ ] **The partner's own turns ahead of tasks when the day runs low**: when about a fifth is
  left, a task's next turn on the free key waits for the reset (D297's wait, said once) so the
  person can still talk. Today only Ducter's own extra calls stop; tasks spend as they go.
  Trigger: a real free day where tasks spent the partner's last requests.
- [ ] **One line as the day nears its end** (**今天免费额度快用完了…**, with the paid way one tap
  away), said once a day. Trigger: the readout alone proves easy to miss on a real day.
- [ ] **At most one task at a time on a free key**, the next held in line. Trigger: as above.
- [ ] **A paid Gemini key** is paced as free (no read tells them apart without spending). A
  Settings switch, or reading a paid-tier 429 once. Trigger: a person with billing on says so.

## A first answer with no plan (D440, research/189)

- [ ] **A real walk**: a bare Mac (no Node, no agent), a real free Gemini key and a Kimi voucher key
  made by a person, the key pasted, pi put in place by D363's install, the first message answered.
  Fakes only so far. Trigger: a throwaway account the author makes (Ducter never makes one). Check:
  `ducter check run first-answer`.
- [ ] **The author's review** of `.shots/first-answer/`.
- [ ] **A local model as a private mode** (Ollama with a tool-capable 4–8B model, through pi's own
  `models.json`): only when the person asks for it, labelled lighter. Trigger: someone asks to keep
  everything on the Mac.
- [ ] **Zhipu's free GLM-4.7-Flash** as a mainland way (free, tools): needs pi to speak to Zhipu's
  general endpoint. Trigger: pi adds it, or Ducter writes its own provider for pi.
- [ ] **Kimi K2 retires at the end of December 2026**: move `moonshot-cn`'s model to a K3 one.
  Trigger: before 2026-12-31.
- [ ] **The routes' pages and offers move** (Gemini's free models, Kimi's voucher): check them
  monthly against research/189.

## Talk hands-free (D442, `voice.md`, research/190)

- [x] **A talk tapped with nothing to think with** (research/194 §1.3): no microphone, nothing said, the
  card with the way to a key; `cant` ends a talk whose home lost its agent. Done as D450 (fixture on both
  runners).
- [x] **A floor card's question shown twice** (the big line and the card). Done as D446 (`talkShown`:
  what the card shows is never the big line too; the floor line said again after a "好" either).

- [ ] **The live check with a real microphone** on each platform (the Mac app installed, Chrome on a
  Mac, Safari and the app on an iPhone, the Android app): the 1.2 s / 2.4 s gaps in zh and en, the echo
  guard on a laptop's speakers, the phone's speaker and earphones, a recognizer session ending by
  itself mid-talk, the screen kept on, a card answered "好" while cooking. Trigger: before calling the
  talk more than a preview. Check: `ducter check run talk-mic` (one platform a run).
- [ ] **Safari and the iPhone shell recognizing while speaking**: whether `webkitSpeechRecognition`
  keeps running while `speechSynthesis` speaks, and whether the shell's `AVAudioSession` ducks or
  stops the recognizer; if not, the talk listens only after the voice ends (no talking over). Trigger:
  the live check.
- [ ] **Spoken answers in real talks** (D876): the `[said aloud]` line and its eval
  scenarios are built and pass on haiku; never heard in a real talk. Owed to the author: on a real
  phone, ask 「我那几个任务怎么样了」 with a question open, say 「好，就这么办」 with one and with two
  questions open, and ask for something long; the answer short, the waiting one first, the Go named,
  the ambiguous yes asked about. If an answer still loses its point when cut to fifteen seconds, tune
  the line (an eval run, D175 style). Trigger: the D819 walk below.
- [ ] **`without_asking do=answer` on a yes to a question it doesn't cover** (seen in the
  D876 baseline): haiku answered a plain yes to "also move the lru test off sleep?" with
  `action=pr_comment` and the person's words, which keeps a standing go for PR comments they never
  gave; code accepts it because the words are theirs. Check in code that the ask is about the action
  named (or refuse a `said` that names no kind of action). Trigger: next change to without_asking.
- [ ] **A realtime model on the person's own key** for a faster talk (research/190 §3), the partner still
  answering. Trigger: the author asks for it after real talks.
- [ ] **The talk with the iPhone locked, live** (D819, research/263): built (the app holds the
  session, the `audio` mode, Now Playing with a pause that ends it, a call or earphones out end it,
  knocks keep the page awake) and checked in the Simulator with another app in front only. Owed to the
  author on a real iPhone: start a talk, lock it, walk with earphones in and ask 「我那几个任务怎么样了」;
  the answer heard (two sentences, the one that needs you first), a Go said aloud and named back, the Lock Screen showing 放手说 and its pause ending it; earphones
  pulled (stops silent), a call (stops), ten minutes locked (battery). If the page or its socket
  doesn't survive the lock, try the page capturing its own microphone during a talk, else the shell
  carrying a turn. Trigger: the next TestFlight build. Check: `ducter check run talk-mic` (iPhone).
- [ ] **The talk with the screen off on Android** (a foreground service with the microphone type).
  Trigger: driving with an Android phone locked comes up.
- [ ] **Right Option after a card's button**: on the Mac, after clicking a button over the composer, the
  key held to talk was not seen until focus went back (seen in a view test). Trigger: someone holds the
  key right after a card.

## The mini window (D438, research/187)

- [ ] **The author's review** of `.shots/float/` (over the editor, zh/en, light/dark, five lines).
- [ ] **Natively over a full-screen app, on another Space and with Stage Manager**: the panel should
  stay above and never take the keyboard (one native run so far: shown, not focused). Trigger: a signed build. Check: `ducter check run mini-window`.
- [ ] **A changeable key** (Settings › Look and sound). Trigger: the first person whose key collides.
  Saying so when ⌃⌥⌘Space is held by another app is done as D446 (both menu items say it, the first line
  points at the menu).
- [x] **The partner cut at its side while waiting** in the mini window (its sway past its box). Done as D446
  (5 pt of room round it).
- [ ] **Pictures** dropped or pasted into its field, and the reply being written shown quoted in it
  (today: the placeholder says what it replies to). Trigger: the author asks from the mini window.
- [x] **What another AI left, and the partner held** (research/194 §1.1): one needs-you line under the
  line, the held time or who thinks for it; the menu bar's Go submenu says what is left too. Done as D450.
- [ ] **Answering a question from it** (Go / Hold on the line, as the menu bar extra can). Trigger: the
  author opens On hand from its count more than once a day.
- [ ] **Fn held to talk** while only the mini window has the keyboard (`voice.WatchFn` watches while a
  window of the app is in front; right Option works). Trigger: someone on Fn uses the mini window.
## An errand to the checkout (D436, `errand.md`, research/185)

- [ ] **The live proof on one real site**, read-only up to the pay page and nothing pressed after:
  the author's MacBook (or hel) with Ducter's own browser signed in to a real shop or a train site
  once, "把购物车里那三样买了" from the phone, the card with the right total and host, 去付款 opening
  the page live on the phone, the author paying himself (or 先不买). Trigger: due, D436 has shipped; the next live walk on hel. Check:
  `ducter check run errand-checkout`.
- [ ] **A worker Mac's Ducter browser over a real socket** (remote.ts): the card's picture, the
  live view and the person's click through the worker. Covered by fakes only. Check: `ducter check run worker-browser`.

## A server home signs in through your Mac's browser (D505, `where.md` §22)

- [ ] **The live run** on hel (the home) and the MacBook (a worker, 上网 on, Claude in Chrome
  connected): from the phone, 「看看我淘宝最近的订单」 without naming the Mac; the task ran in the
  MacBook's Chrome (`body_selected` with `where.kind: signed_in`, `uses: chrome`), no sign-in card
  came up on hel, the move line and 用你的 Chrome read right on the phone and the Mac, the answer is
  the real orders; then a task that starts on hel with public pages and meets the sign-in page
  mid-way (the move itself); then the lid closed (it waits, never signs in on hel by itself).
  Check: `ducter check run worker-browser` (its `signin_*` steps). Trigger: due, D505 has shipped; the next live walk on hel.
- [ ] **A mistyped code offers their own Chrome once** (D1235): the same step coming straight back reads
  the same whether the site turned the browser away or the person mistyped, so they get one extra card. Left as it is.
  Trigger: someone is bothered by it, or the task can tell the two apart from the page.
- [ ] **D1235 live** on hel and the MacBook: a sign-up at a service that signs in through Google, asked
  from the phone: the card names the MacBook at the first ask, Go carries it on there, and the person is asked once in
  that window; then with the MacBook asleep (the card, the lid opened, Go); then "I'll sign in here" to a refusal, to see
  that Google's refusal page has the address `refusalAt` knows (INFERRED). Trigger: the release that carries it.
- [ ] **Move by itself once the Mac wakes**: today the card says to open it and tap Go. Trigger: a person who tapped Go
  while it slept and expected it to follow.
- [ ] **A sign-in in a worker's Ducter browser relays the person's keys through the home** (D151's
  live view, driven from the home): sign in at that Mac itself (its own window) instead. Trigger: a
  buy errand on a server home whose site is signed in nowhere.
- [ ] **A standing "never my Chrome"** the move honours, said to the partner (「别用我的 Chrome」):
  D505 (rev.)'s card already asks once per site, and its Hold signs in here; a standing no needs the partner
  to keep it (a partner tool, or a kind beside D495's, which are permissions only and keep sign-ins
  out), so a persona change with its eval (D175). It would sit in Settings' `chromeSites` store as a
  never. Today the person answers 我在这里登录 each time, or the partner moves a task back (D376).
  Trigger: the first person who says it.
- [ ] **D505 (rev.) live:** the first sign-in card on hel for a site the MacBook's Chrome has, read on the
  phone and the Mac (the question, 好，换过去, 我在这里登录, 不回的话，我先放着，等你回。); Go, then the
  move line's 「你说过 taobao.com 都直接用你的 Chrome」; the second task at that site moving with no
  card; 移除 in 上网 / Web and the card again. Check: `ducter check run worker-browser`. Trigger: due, D505 (rev.) has shipped; the next live walk on hel.
- [ ] **D505 (rev.) in a chat app:** the card is answered only in Ducter (open); if people ask to answer it
  from Telegram, its Go there could be allowed (the Hold needs the live view). Trigger: a person asks.
- [ ] **A real phone paying in the live view**: a wallet or a QR page, 3-D Secure, a bank's own app
  opening from the page (it may leave the view: say what then).
- [ ] **The pay words on real checkouts**: the gate's list (zh, en, ja) read against five real
  checkout pages. A pay button named only by an icon or an image is caught since D446 (its other names,
  a pay address, a card in its form); one with no name, posting nowhere telling and no card in its
  form (a card in another site's frame) still gets through. Trigger: the live proof, or any real
  checkout the gate missed. Check: `ducter check run pay-words --page <saved.html>` (five pages).
- [ ] **The person's own Chrome, when they ask for it** ("用我自己的 Chrome"): not offered; the stop
  and the gate would be the brief's word only there. Trigger: the author asks.
- [x] **Detail labels in the person's language in Done for you** ("Phone", "Full name" in a zh
  list): the fill records the store's English label (seen in `.shots/errand-checkout/`, before D436).
  Done as D443: the row carries the detail's key and each client names it (电话, 姓名).
- [ ] **The ack and the relay, tuned on haiku**: the train ask is opened at once in one run and asked back ("which Friday") in the other; the ack doesn't always say it stops at payment; the checkout relay once ended on "要付款吗？". Trigger: a persona pass on errands, or the live proof.
- [ ] **Human raters** for 到 {site} 的付款这一步了, 去付款, 先不买, 付好了, 还没付, 这一步要你来, 去处理.

## Settings polish (D432, research/182)

- Seen live: `2026-12-06-pkg-line.json` (pass, linux, Ducter 0.1.185)
- [x] **The missing-tool line on a real home** names the home's package manager (`dnf`, `pacman`, `zypper`,
  else `apt`) (D445). Still owed: seen on a real Fedora or Arch home. Check: `ducter check run pkg-line`.
- [x] **The Mac's quiet hours in 24 hours** in every language and region: two pills of half hours (D445).
- [x] **The Mac's waiting square breathes** as the web's does, timer-driven, still under reduced motion (D445).
- [ ] **D445's follow-ups** (research/192): the author's review of `.shots/settings-delight/{before,after}`;
  (done in D468: a segmented choice that can't fit stacks whole at 760); a live preview for Accounts and Chat apps (what a read or a message there would look
  like) was weighed and left; a comprehension pass with people on the notification preview's words.

## Settings, one more hand (D468)

- [ ] **移除 / Remove on its own row** under each to-do source: weighed beside the source's title (D289 keeps a
  destructive action as the group's last line). Trigger: the author's review.
- [ ] **The web's This phone lede and the devices list's hairlines** (D311's list is shared with Devices).
  Trigger: the next Devices pass.
- [ ] **The phone's sign-in done as the said line** (D459's last boxed notice). Trigger: the next Accounts pass.
- [ ] **Seen on an iPhone in the Simulator**: the rows' controls beside their words at 390, the hours' pills'
  list on a touch screen.

## Several things in one message (D426, research/175)

- [ ] **Live on hel.** The 11-12 calendar message and a three-issue message against the real partner:
  the lines appear with the ack, tick one by one, one close-out. Trigger: due, D426 has shipped; the next live walk on hel.
- [ ] **Human raters** for the count (好了 {k} 个，还有 {m} 个 / {k} done, {m} to go) and the two state
  words; three LLM raters so far.
- [ ] **Raters for D430's group words** (the stopped line naming parts by their words, **再试一次**,
  **不管它，往下做**, **后面的不做了**, **还有 {n} 个**): none yet, LLM or human.
- [ ] **Raters for D434's counts** (app-wide, no 件: **有一个待你处理。**, **{n} 个在做**, **交给{name}这 {n} 个**,
  **今天做完 {n} 个**, **每天最多 3 条**, **一个个挑**, **接着说…** on one's own line): none yet, LLM or
  human. Trigger: due, D434 has shipped; the next live walk on hel; also the partner's own free words (it may still say 件).
- [ ] **A line that leaves its task, or binds to a to-do by itself** (research/173's part as an
  object): only when a line must outlive or move between tasks (e.g. one of three entries moved to
  another computer). Until then a line is a row of its task.
- [ ] **Review together for a split from a sentence** (D385's 一起过目 for any message with lines in
  2+ repo tasks). Trigger: the first such message on hel.
- [x] **A reply to a line that waits for the person answers its task's question** (as a reply to the
  question card does, D236 (4)): today it reaches the partner, who passes it on with task_send.
  Trigger: the first such reply on hel. Done as D443 (exactly one plain question open; else words to
  the partner as before). Owed: seeing it live on hel.

## Antigravity and the agents' terms (D594, research/236; D771, research/260)

- [x] **Relax or tighten D594 on Google's word.** Done as D771 (research/260): the terms and
  FAQ of 2026-12 permit agy from another harness, headless included, and its extension mechanisms;
  waits, rounds and the quota read are back. The Gemini API key route for unattended work is no
  longer needed for that; it stays an option for people without a Google AI plan (no trigger yet).
- [ ] **Antigravity's quota live.** `agy -p /usage --output-format json` has only been read from
  OAR's recorded reply; run it once on hel's signed-in agy through Ducter's reader and check the
  windows on a task's context card. Trigger: the next live Antigravity task on hel.
- [ ] **Watch Google's terms.** If §6 or the FAQ tighten again (unattended runs, quota reads),
  Antigravity goes back to `directOnly` (one field) and its reader off. Trigger: a terms change or a
  suspension report.
- [ ] **pi on a subscription sign-in.** pi's own login can hold a Claude subscription or a Google
  Antigravity / Gemini CLI sign-in, and Ducter counts any credential in `~/.pi/agent/auth.json` as
  signed in; driving pi on those is what Anthropic and Google forbid. Say it on pi's card and keep
  such a pi to API keys. Trigger: the next pi change, or before pi is offered to a fresh user.
- [ ] **The Claude Code sign-in token in keys.env.** Anthropic: developers may not "store, or
  intermediate Claude.ai credentials or session tokens". It is the person's own token on their own
  Ducter, but copied to a worker it is closer to that line. Trigger: the next key-copy change.

## Who can draw, after D793 (issue #390; `media.md` "Drawing")

- [ ] **A harness's capabilities from the harness, not only the registry.** `HarnessInfo.draws` is a
  release-time fact; harnesses gain tools upstream, a person adds an image MCP server or skill to
  Claude Code, pi or OpenCode, and an ACP plugin agent (`h.acp`, #343) is always `no_draw` today.
  Read a declared capability from OAR / ACP initialize when one is exposed (as models are found
  live), and let a person opt an agent in or out in `settings.json` (one map, shown on the agent's
  detail in Your devices). *Trigger:* OAR or ACP advertising image generation, or the second report
  of an agent that draws but is greyed.
- [ ] **Antigravity's pictures shown where they are.** Today a first `show` from
  `~/.gemini/antigravity-cli/brain/<conversation>/` is refused and the task copies the picture into
  its evidence folder (#309), one extra round. Allow image files in the active task's own
  conversation folder only (its id from OAR's session), never `brain/` as a whole: it holds other
  conversations' transcripts and uploads. *Trigger:* OAR exposing agy's conversation id for a
  session, or the extra round seen costing a drawing in practice.
- [ ] **Antigravity's drawing live.** One "画一张…" pinned to Antigravity on hel through Ducter: the
  picture made by `image-generator`, copied, shown in the conversation. *Trigger:* the next live
  Antigravity task on hel.

## The four new agents, live (D600, private research, 2026-11-26)

None of these has run a live task or sign-in: the entries, facts, probes, cards and tests are
built from OAR 0.124's own declarations and the reports. Each check names what would make the
fact wrong.

- [x] **Cursor: install the SDK on demand and give it a subprocess child.** (D630.) OAR
  0.137.0's `childProcess` + `runCursorChild` run the SDK in a child of Ducter's own binary;
  `@cursor/sdk` (OAR's pin, D1299) is installed from the card into `<data>/tools/node` and passed as
  `sdkModule`; the session env is the D102 overlay. Checked without a live Cursor call: the child
  wiring, the env overlay, and installation states (SDK missing, Node too old, ready).
- [ ] **Cursor's sign-in, live.** The OAR login link is built (not `agent login`: a different
  credential store), but no real sign-in has run. Check the 90-day expiry, a local-only logout
  that does not revoke the key, and that the card never offers a Cursor OAuth app (its scopes
  exclude signing the CLI/SDK in).
- [ ] **Devin: install, sign in, one task.** Its own script, `devin auth login` (or
  `WINDSURF_API_KEY`), then a task that opens, runs a turn, resumes and reaches Ducter's MCP over
  the stdio bridge. Check whether ACP advertises `bypass`; probe images, `thought_level` and
  `cognition.ai/midTurnPrompts`; confirm `devin auth status` says signed in after the browser
  flow. Add a sign-out only if OAR gains one.
- [ ] **Kimi: install, device code, one task, direct-only refusal.** The vendor script under
  `~/.kimi-code`, `kimi login` (mainland by default; `--region global` elsewhere), the link and
  device code on the card, a task that opens, takes a picture, reaches HTTP MCP, resumes and signs
  out. On a live home, try a wait and a routine on it: both must refuse with Kimi's own line, and
  `ducter usage` must not read its quota. Check the 630 s open bound and 2.6.x's stale MCP tools.
- [ ] **OpenCode: install, sign in, one task.** Ducter's npm pin (or the v2 script), then a task
  that opens with a native prompt and appended instructions, reaches HTTP MCP, steers, resumes and
  compacts. Check v1 vs v2's provider sign-in; wire OAR's `createOpencodeProviderAuth` (and logout)
  before offering the provider picker. Never a provider key in its env, never a Claude
  subscription sign-in. Confirm `auth list --format json` is the probe's real check.
- [ ] **Mem on the four.** Cursor's Mem plugin does not load through OAR's SDK session (Ducter's
  `memSteps` stand in; verify `contextApp`/`threadFrom`), Devin's and OpenCode's `memUpdate`
  commands are documented but unrun, and none of the four can turn Mem off per session. Check
  Cursor's `nmem context --source-app cursor`, Devin's and OpenCode's live plugin commands, and
  Kimi's plugin presence (no fact).
- [ ] **The cards and the picker, with art.** Cursor's coin exists; Devin, Kimi and OpenCode still
  show the generic clay token. Take shots of a device card and the New task picker with each
  installed and signed in, zh and en, both themes, before calling the visible change done.

## Grok Build, live (D1299)

Built from OAR 0.161's code and notes and Grok's docs; no real one has been run.

- [x] **What 2.x says of itself.** Its own installer refuses a build whose `grok --version` doesn't
  print the published number first (`grok 2.0.31 (<commit>, public 1.0.x)`), so the 2.x rule stands.
- [ ] **The two moves.** `grok update --channel unified` on a 1.x and `cursor-agent update --channel
  grok` on Cursor's old command line, from the card: no question asked on a closed stdin, and `grok`
  found afterwards.
- [ ] **Sign-in.** 2.0.31 can sign in through Cursor and then prints a cursor.com link, which left the
  card at "getting ready" for good (D1313 reads it; seen in its own texts, the real card still to be seen); does the card turn ready; does sign-out hold; does `BROWSER` matter on Windows.
- [ ] **One task.** Opens, reaches Ducter's MCP, takes a picture and a word mid-turn, runs something
  in the background, compacts, resumes after a restart with its instructions still there.
- [ ] **Its name in the partner's tools** (`PARTNER_NAMED_HARNESS_IDS`): run the D175 eval in the
  same change.
- [ ] **Mem.** Whether its own Nowledge Mem plugin loads in an ACP session; if not, `memSteps`
  (`nmem t save --from grok` exists; the context's app name is not known).
- [x] **A coin of its own** (D1313).

## Dim, live (D625, D637)

Dim is wired through OAR's community runtime, and OAR 0.138.0 exports it; this build carries
0.138.1. `dima` on PATH is now enough: the device card shows Dim, and the partner may name it.

- [x] **Bump `@botiverse/oar` to 0.138.1.** The runner's loader runs `createDimRuntime`, the probe
  and the setup cards leave **即将支持**, and the scripted-turn test exercises the shared path with
  OAR's test double. Done with no adapter change; OAR 0.138.0/0.138.1's releases touched Dim's
  adapter, Claude Code `/limit-reset` parsing, Pi 1.6.1 and Qwen's pin, none of Ducter's seams.
- [ ] **One live task on a real `dima` home.** With `dima` (dimcode 0.1.0-alpha.29 or later) and a
  signed-in provider on a scratch home: open a task, run a turn, read `usage_update`'s context, give
  input during the turn (held, not steered), abort, resume in the same folder, and have Dim reach
  Ducter's MCP through the stdio bridge. Confirm the home flag: none gives `~/.dimcode-alpha`, a
  person's `--home` is the one used, and a `--model-config` home takes no model or effort.
- [x] **Dim in the partner's named-agent lists.** `PARTNER_NAMED_HARNESS_IDS` is every harness now,
  so `task_open`, `task_switch`, `task_fork`, `rule_save` and `new_tasks` name Dim. That changes
  the partner's tools/list text: the D175 eval is the lead's to run with this change.
- [ ] **Auth failures and the App Server.** A missing and a rejected key end the turn as `auth`
  with `credential: missing`/`rejected`, with no key in the message; the App Server started by
  `dima runtime list` outlives the session, and `dima daemon stop --home` is the only stop.
- [x] **Dim's coin.** The coin exists (`coin_dim`, `coin_dim_off`; the web and Mac tests name it),
  and the site's agents card now draws it with the others.

## Antigravity, live (D416, research/171)

- [ ] **The Mac, live.** Its card shows **只有 Antigravity 的桌面 app，没有它的命令行** (the app and the
  dead `~/.antigravity/antigravity/bin/agy`); **安装** puts `~/.local/bin/agy` (check `agy
  --version` ≥ 1.5.0 and that no `.zshrc` changed); **登录** opens the Google link, the pasted code
  signs in, the row turns **可以用了**; a task named on it in a scratch repo runs a turn, calls
  `report_to_main` through the bridge (and `sqlite3` over
  `~/.gemini/antigravity-cli/conversations/*.db` holds no `dtk.` token); a park and resume in the
  same folder; New task's model list and its effort menu; `/usage` limits on the card. Trigger:
  the author installs it from the card.
- [ ] **hel, live.** The same over the worker: install from the phone, the sign-in link opened on
  the phone (nothing opens on hel), a task there; then `agy logout` by hand reads as 未登录 within
  a look. Trigger: the author's deploy.
- [ ] **Registry.** Once run: the verified range from what ran, the models' windows, whether a
  turn's quota notice reaches the limit card, `scripts/probe-harnesses.ts` lines for agy (`--version`
  pattern, `acp --help`), and whether `agy install`'s shell step matters for anything but PATH.
- [ ] **Mem's steps, live (D417, research/172 §5).** With agy installed and Mem connected: a task on
  the Mac in a scratch repo, then on hel. Check (a) `~/.gemini/antigravity-cli/brain/<id>/.system_generated/logs/transcript.jsonl`
  exists after a turn with no hook configured, and `<id>` is the task's session id in the Log;
  (b) the first turn led with `<nowledge_context_bundle>` (agy's own transcript) and its size;
  (c) the thread appears in Mem (`nmem --json t list --source antigravity`) as the persona, once,
  and grows after a second turn without doubling; (d) on hel it went through the relay (the task's
  "reached Mem through the home" line) and `sqlite3` over `~/.gemini/antigravity-cli/conversations/*.db`
  holds no `dmr.`. If (a) fails, save from Ducter's Log instead (`nmem t import` of the turns) and
  record why. Trigger: the first Antigravity live check above.
  D904 adds: (e) the step was `t capture` and `t capture-status` reached
  `acknowledged` (if `failed`, the `t save` after it landed; then say whether Mem's queue reads agy
  at all); (f) with Mem stopped at the turn's end, the thread arrives once Mem is back, with no
  second turn; (g) Mem's queue folder on hel holds no `dmr.` and no home key; (h) a capture still
  queued when the task is archived: does it stay in hel's queue forever (then ask Mem for a way to
  drop it, or hold the relay key a short grace after archive).
- [ ] **Memory off vs the person's own agy Mem plugin (D417).** Ducter can't switch it off for one
  session (agy has no per-session plugin switch; OAR refuses `userConfiguration: exclude`), and
  Mem's `plugins inspect` has no `google-antigravity` host, so the device card can't say it's
  there. Trigger: Mem's check lists `google-antigravity` (then a `memPlugin` fact for Antigravity,
  never an install offer) or agy gains a per-session plugin switch.
- [ ] **A Mem plugin update seen live (D466, research/203).** No Ducter agent on the author's Mac is
  behind today (Claude Code 0.7.37 is the newest; only alma, not a Ducter agent, is). Once one is:
  the row and the coin say from → to, 更新's task follows the guide, inspect reads the new version
  and the row goes. And 理成一份 on the author's Codex (0.1.10 and 0.1.59): the brief now says to
  read `[plugins."nowledge-mem@<marketplace>"]` in `config.toml` and the marketplace-named cache
  folders, keep `nowledge-mem@nowledge-community`, back up the file, remove the other with
  `codex plugin remove`, and run inspect again. Live: does Codex's own remove command exist and take
  the exact selector? If not, the task must stop and report both selectors and where each is
  registered, and the row must say **上次没理成** with **看看** and **再试一次**. Trigger: the author
  taps 理成一份, or Mem publishes a newer Claude Code plugin.
- [ ] **Updates for DeepSeek Harness's Mem plugin (D466).** Since nmem 0.10.131 `plugins check` lists Codex
  (`codex-cli`) and pi too, read with no change (fixture `mem-check/mac-2026-12-09.json`, 2026-12-09); it still
  doesn't list DeepSeek Harness. Trigger: Mem adds it.
- [x] **A host's own plugin update command instead of a task (D466).** Built as D597 from the
  plugins' own READMEs (research/238).
- [ ] **D597 seen live.** The direct update has run only against fake CLIs. Trigger: the next
  Claude Code plugin release; read the row's 已更新到 and hel's Log (no task opened).
- [ ] **Update offered with no agent signed in there (D597).** The direct update needs none, but
  `memCant` still hides 更新 on a computer with no signed-in agent (D569). Trigger: a person meets a
  hidden Update on a computer whose agents are all signed out.
- [ ] **A Mem secret in an ordinary conversation message (D597 hides it in replies only).** Trigger:
  one turns up in the Log outside a reply.
- [ ] **Mem's skills in an agy task (D417 cut them).** Distill and handoff stay with the partner
  (`remember`). Trigger: agy loads a plugin or skills folder for one session (a flag, or OAR's
  `userConfiguration` verified for it).
- [ ] **A sign-out for the other agents** (D416 built Antigravity's and D600 added Cursor's and
  Kimi's, through OAR's `logout`; Claude Code, Codex, pi, DeepSeek Harness, Devin and OpenCode
  have none in Ducter yet). Trigger: someone asks to sign one of them out from Ducter.
- [ ] **DeepSeek Harness pictures** (OAR 0.124 #997 added images to its runtime): check live, then
  `HARNESSES["deepseek-harness"].images`.
## The waiting line, alive (D425, research/176)

- [ ] **A phone's frame rate**: the loops and the line's change timed with the performance panel on
  a real iPhone and the Android app's web view. The line was seen in the iOS Simulator as D447 (it
  drew over the card under it when two lines long; fixed). Trigger: the next iOS build. Check: `ducter check run ios-device`.
- [ ] **A live partner turn timed with the dwell**: how often a step waits its turn, and whether
  1.4 s reads right on real steps. Trigger: a live run with a signed-in harness.
- [ ] **A partner-written step line** (the reference's 整理申请路线: the partner names its own
  step in a few words). Needs a persona change, a tool field, and its eval (D175); the code-written
  objects stay the fallback. Trigger: raters or the author find the code's words too plain.
- [ ] **Eyes that follow** (research/176's C): eye layers for each pose (`tools/art/eyes.py` makes
  the closed ones), the gaze toward the line while it looks. Trigger: the art round after this one.
- [ ] **Human raters** for the figure's loops (only LLM proxies read descriptions so far).
  Trigger: the first user study.
- [ ] **One message, many asks**: its rows take `AliveLine` / `aliveLine` with the agent's coin.
  Trigger: that branch merges.

## The Mac walk's leftovers (D408)

- **Walk D408 in the real window.** VoiceOver on a joined title (「对话」 read as a word), an expiry typed
  0829 and 829, Settings on 在哪儿运行 while 和你的其他 agent 通信 comes and goes, and a Telegram link
  completed in the settings demo; with a real keyboard in every field.
- **Ask MyGo upstream for accessible text without line-breaking joiners** (its Markdown view, and
  `ui.Text` generally): then `uiText` and `mdSpace` go, and replies keep `keepTokens`' whole tokens.
  Also ask whether an accessibility text insert can show in the value at once, so a driver's
  read-back confirms it (the doubled typing, D408 (3)).

## A review that runs every so often (D394, `past.md` Ongoing, research/158)

- **Live check on hel.** Everything in D394 is checked with fakes only: the brief rule, no nudge,
  one timer, fresh rounds (the token numbers are the fake's model), `review_report` and the round
  card. Does a real Codex call `review_report` and stay silent on quiet rounds? *Trigger:* this
  build on the author's home.
- **A fresh round's own state files.** It reads its checkpoints; files it kept in its scratch folder
  are there but the seed doesn't name them. *Trigger:* a fresh round that redoes work it had.
- **The PR's diff beside a draft.** The sheet shows the notes with path:line; the lines themselves
  are on GitHub. *Trigger:* the author asks for it on the phone.
- **Mentions that aren't review requests** go in `prs` too and count as waiting; they may want
  their own word. *Trigger:* the standing line reads wrong to the author.

## Handing over several to-dos (D385, built, `handover.md` §9)

- **D396: the words' split by a real model.** Code's clause rule and a fake model were checked; the
  cheapest real model on the author's own sentences (zh, en, mixed; one clause holding both) is not.
  *Trigger:* the author's home on this build, or the first split that reads wrong.
- **D396: humans on the question's words** (**想交给{name}哪些？**, the hint, **找的是**, **一个个挑**).
  *Trigger:* the next rater panel.
- **D396: the phone's disclosure rows in call cards** (`phone.go` callPlanBody, callResult) highlight a
  square inside a rounded card (not at its edge). *Trigger:* the next pass on Use a phone.

- **Live: plan first on a real subject.** hel's "memory distill" set on a real agent: does the lead
  part call `plan_report`, does it find the already-fixed ones, how long and how much it costs. Built
  and checked with a fake runner and a fake model only. *Trigger:* the author's home on this build.
- **A plan task that reports without `plan_report`** falls back to one after another of the whole set
  (the card shows its words). If a real agent skips the tool, ask it once more by code before the
  fallback. *Trigger:* the first plan card without a typed plan.
- **A worker takes a subject later** (§6: "让 haswell 做记忆提炼这一摊" moves the group's Where for the
  parts not yet started). Where is chosen at hand-over (the note, a rule, the repository's computer);
  changing it for a running group is not built. *Trigger:* the author asks it of a live group.
- **Subjects merge only by spelling.** Two names for one thing ("Distillation", "记忆提炼") stay two
  chips until a sort reuses one; a model-made merge is held. *Trigger:* the author sees one subject
  twice on the pile.
- **People, not proxies, for the five words** (给{name}的话, 先出个方案 · 你点头再做, 合成一个任务做,
  分类 / Subjects, 一起过目). *Trigger:* the first human panel (shared with D348's and D382's words).
- **A find by meaning on a real pile:** measure recall on hel's 49 distillation to-dos (words + labels
  + one cheapest-model call) before trusting the line 说的是同一回事的 n 个. *Trigger:* the author's home on this build.

## Models an agent adds (D352, `harnesses.md`)

- **Live: a real switch to gpt-6.2-sol mid-task.** A Codex task on the author's Mac, switched by
  the chip and by "这个任务换成 6.2 sol" while a turn runs: the turn ends on the old model, the next
  one reports gpt-6.2-sol (Codex's own model line), same thread id. Checked with fakes only.
  *Trigger:* next release walk.
- **The partner's own effort (D390).** The partner runs without an effort (`partner.ts` passes
  none, so the agent's own default for the model); Settings › Partner offers models only. Offer
  D387's level dial there once a reason shows (answers too slow or too shallow on a model with
  levels). *Trigger:* the person asks the partner to think harder or answer faster.
- **Live: the partner on GPT-6.2-Astra (D390).** On hel (Codex only): Settings › Partner lists
  Codex's own models, Astra picked, the next message's session started with `-m gpt-6.2-astra`;
  and "用 astra 跟我聊" asking which of gpt-6.2-astra and gpt-6-astra. Checked with fakes and the
  haiku eval only. *Trigger:* the next release on hel.
- **Say once when an agent adds a model?** One quiet line ("Codex 有了 GPT-6.2-Sol…") when a
  `fresh` model first appears, with a Go that moves new tasks to it. Held back: proactive
  restraint, and the person's own agent default already decides. *Trigger:* the person asks for
  it, or a fresh model is picked by hand twice.
- **Back to the agent's own effort on Claude Code (D387).** Claude Code names no default level, so
  the card offers no 回到默认 / Back to default once a level is picked; going back needs the core
  to clear a task's effort (`task_switch` with an explicit "none", the runner dropping `--effort`
  on resume). *Trigger:* the person asks for it, or a Claude Code release names its default.
- **The task's 关于 / About card on a phone (found with D387, read in its code, not yet seen).** It renders as a "sheet" without
  its frame, inside the head (the same fault D387 fixed for the ring's card); move it to
  `pop-place.ts` or `SheetFrame`. *Trigger:* next phone polish pass.
- **A `fresh` chip on the picker** (a small 新 / New mark) for a model newer than the registry.
  Needs a glossary word first. *Trigger:* the same as above.

## Add a computer for tasks (D347, D358, `where.md` §17)

- **The device words with people (D358).** research/128 used LLM raters only: show three people
  (one of each kind) the devices page with 在这台上运行 / 帮你做事 and ask what turning each off
  does. Trigger: the next real user session.

- **Live check: a LAN Linux box joins hel.** On a Linux machine on the author's home network (no
  public address, no Tailscale), paste the line from Add a computer for tasks on hel's own address: the
  reach check, install, join, the user service (and a root run: the system service), the app's
  waiting → joined → here with its agents, a second paste keeps it. Then one failure each: an
  expired code, a blocked network (the check line), no curl. Done on two VMs against a scratch
  Mac home (research/127); still owed against hel's public address, with D353's quieter install
  (the next release's bundle) and a task that really runs there (an agent signed in on the box).
  *Trigger:* next release.
- **The partner's ack before a refused task_open** (research/127 F2): one haiku turn said "On it:
  running … now" and, after the refusal, nothing. *Trigger:* the next persona change (run the eval
  with a scenario for a named computer that can't take it).
- **A Mac home opened to its network on demand**, so a LAN computer can join a Mac home without
  From outside. Device tokens would cross the network over plain http; needs its own decision.
  *Trigger:* someone asks to lend a computer to a Mac home and won't turn on From outside. Calls that are the
user's go to `design/flows/OPEN-QUESTIONS.md`; the morning of 2026-11-09 answered all of them
(D54, D56–D66), and items below cite the decision they carry out.

**Closed overnight (2026-11-09), kept here for one review cycle:** tasks placed on a worker with
offline → 在等 · <device> 连不上 → resume (two VMs, scripted model) · phone web client with code
pairing and Web Push (`apps/web`) · Ducter.app + DMG · the partner memory slice on Nowledge Mem
(eval only) · the partner eval (`bun run eval:partner`) · art cutouts with true alpha
(`design/art/assets/alpha/`, 22 assets, `design/art/assets/tools/cut.swift`).

## The website (D326, `design/site.md`)

- [ ] **Pictures from the real Mac app:** the hero in the Mac window, and a real Devices picture to
      replace the drawn Isles if it reads as well. Trigger: the next Mac app walk (research/109's).
- [ ] **A 中文 site** (home, Get started, the mainland-China note), with the designed zh tagline.
      Trigger: a mainland China mirror, or the first zh launch.
- [ ] **Dead CSS and scenes** from the old landing page (the drawn hero chat, board, phone, ledger,
      opened task) in `site.css` and `main.ts`. Trigger: the next change to `site.css`.
- [ ] **Get started with people**, not only LLM raters (research/113): a fresh visitor with a Mac,
      one on a phone, one in China without a paid plan. Trigger: before the first public launch.
- [ ] **The agent sentence, end to end:** paste it into Claude Code and Codex on a scratch Mac user
      and a scratch VPS and watch it reach the partner's first words. Trigger: the author's next
      session with a spare machine.

## Several partners (D309, D312, D486, `personas.md`)

- A live run with two real partner sessions on one home (make by talking, pass, remove), including
  the two turns that only fakes have seen: a staged write's Go wakes the partner that staged it, and
  a pass is answered under the right partner's name in both directions (D682, #267, #268).
  Trigger: the author's next session on a real home.
- Bridge, forgetting and correcting per partner; per-partner talk, memory and accounts; the CLI's partner (`ducter say --partner`). Trigger: a person asks for one of
  these on a home with several partners.
- The stone's comprehension test with naive raters (the clay character per partner that was to follow
  it is done by D565). Trigger: the author reviews D486.

## Trusted at a glance (D433, `bridge.md` "Trusted at a glance", research/183)

- [x] A read-only live check of `bridge connections list --include-activity`. Done as D461 (research/200): the flag is
      on the list; `last_seen_at_ms` per connection.
- [ ] A real `last_seen_at_ms` number (null on both of the partner's connections on 2026-11-22). Trigger: Mem fills it,
      or Mem says when it does.
- [x] **已读 / Read** on 来往 for a sent message. Done as D619: **已送达 / Delivered**, **已读 / Read**
      and **「{n}/{m} 已读」** beside every sent message's time (the conversation's relay line, a task's
      `agent_message` row, a helper's rounds, Settings › Agent 通信's 来往), both clients and a helper's Keep,
      live on the inbox check Ducter already runs; nothing when Mem has no receipt (D595's contract, research/237),
      never a made-up unread. Shots `.shots/bridge-read/`.
- [x] Reach backed by Mem (`bridge contacts`, `mailbox_available` per agent) in the background. Done as D444: read when
      the pane was looked at and the last read is over 30 minutes old; a live read of the card fields is owed (below).
- [x] Antigravity moves to Claude Code's rows once Mem's plugin carries `bridge`. Done as D555 (its plugin 0.1.4+,
      research/226). Cursor (0.2.3) carries it too; once a Cursor task runs, its row is the next step.
- [x] pi can talk to the partner once Mem's pi plugin carries a `bridge` skill. Done as D576 (nowledge-mem-pi 0.8.20,
      research/226 §5): its row stands from the plugin's version; 0.8.20 stands as the newer one out for its Update.
- [ ] A fact that a person's pi heard back (D576). pi prepares no session and Mem lists no connection for it, and a
      message from it carries no `sender.host`, so its row is said from the plugin's version alone. Trigger: Mem
      labels pi's sends or connections (a `host` or `client_label` "pi"); then `heard` reads it as Claude Code's does.
- [x] Codex's Update on the Agent messaging row (D560, D576): Mem's `plugins check` lists Codex since nmem
      0.10.131 (2026-12-09), so an older Codex plugin shows Update from the check itself.
- [ ] The partner's own Bridge Space, chosen in place (D646, research/243 Brief B). D560 removed D480's
      picker, no list of Spaces reaches the clients for the partner's own identity, and `bridge_connect` takes no
      Space: `no_space` says to make a personal Space in Mem and **再看一次** for now. Trigger: core carries a
      `bridge.connect --space-id` path for the partner (not only an agent's mailbox) and the frame a Space list.
- [ ] Antigravity's plugin and its version per computer (Mem's `plugins inspect` lists no Antigravity, so its row
      says "Mem hasn't said" until it writes). Read its manifest (`~/.gemini/config/plugins/...`, research/172) on the
      home and through a worker op, or take Mem's host once `plugins inspect` lists it (private ask item 2).
      Trigger: the author asks why the row says so, or Mem lists it. D595: 0.10.124 lists it (`google-antigravity`,
      aliases agy, antigravity; per workspace manifest). Not taken yet: as a Mem plugin host it would also bring
      install offers and turning the plugin off in agy tasks, unchecked for agy. Trigger now: an agy task whose
      memory-off path is checked, then a `memPlugin` fact for it (or an inspect-only read for the row).
- [ ] **D848: the two live checks.** (1) One identity `bridge send` reaches a named session's `ss-` handle
      (a session the person named in their own terminal with `bridge session prepare --name`), and its answer
      comes back linked; the card's named wording and the fake are built, the live reach is not. (2) is done
      (D913): Cloud's `contact-status` answers since 2026-12-08, read live on hel. Trigger for
      (1): the next live Bridge pass, with the author's Go. Optional: the eval scenario `ask-named-session-zh`.
- [ ] `bridge contact-status --watch` in place of re-reading `connections list` every few minutes (D595, #11292;
      the one-shot read on the S2 card is built as D848). Unblocked: Cloud answers since 2026-12-08
      (D913). The owed read is done (research/301): the first line comes at once (the one-shot's
      shape), nothing without a change, and it never exits; a change line's shape is still unseen. Trigger: the
      next Agent messaging pane change.
- [ ] Mem's side after D595 (research/237): a default Space for `artifacts folders mk`, an error code on `--json`
      failures (the stderr match, D563, stays until then), a mailbox-changed line for one's own contacts, a wait past
      5 s, a pi and Codex version on `plugins check`. Trigger: Mem ships any; then drop the fallback it replaces.

## Tasks Ducter carries messages for (D448, `bridge.md` "Tasks Ducter carries messages for")

- [ ] A live run: an Antigravity task on the author's Mac asks his Codex through the real Mem (a throwaway exchange
      he approves), and the answer lands in the task. Trigger: the next live Bridge pass, with the author's Go.
      D559: `bridge:live` has it as T1 (a task on pi asks the terminal Claude Code that handed it over; its card,
      the send on Go as the trial, the answer into the task), 9/9 over the fake Bridge, the dry preflight READY.
      Real run: 9/9 on 2026-11-25 (the third try; see bridge.md "Try it live"). Still open: a task asking
      an agent that never wrote to Ducter (Mem's `contacts` lists no native session by name), and an Antigravity
      task on the real agent rather than the fake runner.
- [x] A Claude Code or Codex task gets `agent_message` too: done as D494 (every task; the home receives for it).
- [x] Follow-through when a task's message gets no answer: done as D656 (research/243 Brief D). One line
      to the person after S3's windows, naming the task and who it waits on; its wait is the outgoing op and
      settles on the answer or the task's end (`taskWaits`, `design/bridge.md` "Tasks Ducter carries messages
      for"). The live trial's T1 gained the 2 h case.
- [ ] **One real `bridge follow --json` answer, read only.** nmem 0.10.125 lists `follow` and its flags
      (VERIFIED in help); the JSON the branch reads is INFERRED (`design/bridge.md`), and one real answer's fields
      go into research before the shape is called verified. Trigger: the next live Bridge pass, with the
      author's go; nothing is sent or opened, and the answer's body is not kept.
      D862 now also reads it before S3's line (research/290), so the same read settles both. Seen on hel 2026-12-06:
      every one of the 15 older originals answered 410 `cloud_mailbox_send_original_body_unavailable`, so the read
      needs an original young enough that Mem still keeps its body.
- [x] **Bridge says nothing from an unknown against Mem Cloud's answers.** Done as D874: no receipt
      is neither read nor unread (S3's 「…，还没收到回话」 line), a 410 on follow falls back to one inbox read that
      worked and is never retried or shown, contact-status's 400 is "can't tell", asked once per nmem version; the
      fake nmem replays all three (`bridge-honest-unknowns.test.ts`, shots `.shots/bridge-honest/`).
- [ ] **Mem's side, from what hel saw on 2026-12-06 (to ask Mem; nothing sent from here):** (1) a correlated reply
      readable by `bridge follow` without the stored send body (the 410 says it doesn't settle the outcome, yet blocks
      the reply read); (2) a receipt per *operation* (`receipt_available: true` on an op, or the op's message id), so
      a send whose answer was lost can be matched to its read: the per-message receipts in `outgoing[]` are there
      (D913). (3) is done: Cloud `contact-status` answers since 2026-12-08. Trigger: Mem ships (1) or
      (2); then one read-only live check on hel and the fake's replay updated to the new answer.
- [ ] **`--return-host` from the person's own window** (research/290 §3c): the person's Claude Code asks Ducter
      with `--return-host claude-code`, and Ducter's `bridge reply` lands in that window. Nothing to build if it
      does. Trigger: the next live Bridge pass; read only on Ducter's side.
- [ ] **The partner's identity carries its character** (nmem 0.10.130 `agents draft`, `enroll --from-draft`;
      research/290 §3e): Ducter enrolls with a fixed description (`mem-identity.ts`). Trigger: Mem shows an
      identity's soul to the person or another agent anywhere.
- [ ] A new message (not an answer) from another agent that names a task ("tell the agy task on the CI fix…")
      offered to that task by the partner without a turn of its own. Trigger: it happens in the author's use.
- [ ] **在 Nowledge Mem 里打开** opens that conversation (a `nowledgemem://` thread link). Trigger: Mem names one.
- [x] `resources get` for a link in an agent's message, and a shared plan's card named. Done as D444 (read only, once,
      by title). Reading a shared plan done as D903 (`collab read`, no writer). Still open: `feed` for the Memory page's this week (every tool's), sending a shared plan on a
      send (phase 2: `collab create` + `--shared-document`), native sessions for asking one open terminal session (needs a
      session's own name on its card, §asks 3). Trigger: each one's scenario comes up in the author's use, or Mem answers.
- [ ] Shared-plan reading (D903): a live `collab read --online --document-json` of a real shared
      document (Mem's view fields and whether the alias keeps a cached view are INFERRED), then the docs sentence for
      shared-plan reading in `docs/settings.md`, after the live read passes. Trigger: the first real shared document
      arrives over Bridge.

## Helpers on Bridge (D494, `bridge.md` "Helpers", research/211)

- [ ] **The live run:** "开个帮手…" on hel makes "Nowledge Mem PR babysitter" in the real Mem (an enroll and a
      connection: Mem writes, the author's Go), the author's Codex finds it in `bridge contacts`, hands it a real
      PR, the task's waits wake it on CI and review, and the answer comes back to that Codex from the helper's
      name. Trigger: the author's Go; first check `agents enroll`'s and `connections connect`'s real answers against
      the fake's guesses.
- [ ] **`inbox --watch` per helper** (today a helper's inbox is read at each check, one more 45–52 s identity
      read). Trigger: a helper whose work waits a check's period in the author's use.
- [x] **Helpers on On hand** (D507): built as its own sheet, its work under it until the merge (not a row in
      一直在跑的).
- [ ] **The helper's drawn mark** (D507 (5), research/220): the tray as clay art, rendered beside the letter and
      the dock, rated with images and people (the author first); replaces the letter only if it wins there.
      Trigger: the next art pass.
- [ ] **A helper's task's question answered in its sheet** (D507): today its row, the card in the opened task.
      Trigger: the author answers one from On hand.
- [ ] **The haiku eval for the `helper` tool's new answer** (D507: ready and refused are said by the home).
      Trigger: the next partner eval run.
- [ ] **Mem's side** (`research/private/bridge-helpers-ask-2026-11-23.md`, a draft, not sent): a field that tells a
      native session's connection from a home's (Ducter reads its own label meanwhile), and whether a session
      connection can take identity mail. Trigger: the author sends it. D555: the cause is switchable now (Claude
      Code 0.7.35+ / Codex 0.1.50+ prepare a session unless `NMEM_BRIDGE_SESSION_MAILBOX=0`, which tasks set); the
      field is asked again (`bridge-ask-2026-11-25.md` item 8). Check on hel that a new task makes no `codex` /
      `claude-code` connection (`bridge connections list`, read only) once it runs a build with D555.
- [ ] **来往 / Back and forth says which helper took it**: a message to a helper shows today as **它找我，我开了任务「…」**
      under the sender's thread; it should say **交给「{helper}」的** (seen in the D494 shots). Trigger: the
      author's first real hand-over.
- [ ] **A message to a helper that joins work on hand** gets its own claim line (today only the task's first
      message is answered by code; a joined one is the partner's to answer). Trigger: it happens once.

## Mem in the person's day (D444, `memory.md` "Mem in the person's day", research/191)

- Tried live: `2026-12-06-mem-shapes.json` (search and inbox Spaces pass; receipts: all 15 accepted ops say `receipt_available: false`, `read_state: "unknown"` on nmem 0.10.129). D913: the same answer's `outgoing[]` holds a receipt per message (hel 2026-12-08: 13 read, 2 delivered), so the step now passes on those; rerun `ducter check run mem-shapes` on hel once it runs a build with it.
- [ ] A read-only live check against the real Mem of what D444 reads by INFERRED shapes: `bridge contacts` (grouped)
      cards' `mailbox_available` / `unavailable` and member, `resources get --json`'s title and body fields, and where a
      received message's `KnowledgeReference`s sit on `bridge open`. Trigger: the next live Bridge pass (the 2026-11-25
      one, D557, opened no message that cited a memory: `open`'s keys were only research/226 4.4's). Check: `ducter check run mem-shapes
      [--uri <link>] [--message <saved bridge open>]`.
- [x] A read-only live check against the real Mem of what D444 reads by INFERRED shapes. Done as D461 (research/200):
      the grouped contacts and `resources get` VERIFIED and fixed.
- [ ] **mem-shapes again on hel** after D506 (nmem found in `~/.local/bin`, contacts read under the home's
      Agent Context: 93 cards and 12 contacts by hand; the activity null read as not yet). Trigger: due; the next live walk on hel. Check: `ducter check run mem-shapes`.
- [ ] Where a received message's `KnowledgeReference`s sit on `bridge open` (D461 couldn't: `open` records a read, and
      only the home that answers the partner can read its mailbox). Trigger: the next message with a reference reaches
      the partner; read its Log entry's refs, or ask Mem for the shape (research/191 §asks).
- [ ] 别记这个 for a second partner's conversation (D309): today the take-back reads the default partner's channel only.
      The 0.1.102 Brief C change touched the take-back and left this deliberately (its persona filter is its own change).
      Trigger: a home with a second partner in use, or the next memory take-back change.
- [ ] The partner's reply to "你都记得我些什么？" offering the one row to fix (a tap opening that memory on the Memory
      page). Trigger: the author asks to fix something right after asking.
- [ ] Send research/191 §asks to Mem. Trigger: the author approves the draft.
- [x] The 390-wide web shots through a phone-sized viewport (headless Chrome clips at its minimum window width).
      Done as D443 with Chrome's device emulation over CDP (`.shots/followups-443/`): no overflow; X
      **改由这台收** squeezed its words into a sliver and now drops under them. The iOS Simulator: seen as D447
      (Talk with your other agents, light and dark at Accessibility Large; a Recently row's state now wraps in its corner).
- [x] **The phone's head with an update pill** (seen in the same 390 shots, not this pane's): **1 个待你处理** wraps to
      a narrow column beside **3 项更新** and the four icons. Default: on a phone the update pill shrinks to its mark
      with the count. Trigger: the next phone-UI pass. Done as D446 (up to 600 wide; a count never breaks inside).

## Your own agents, as yours (D418, `bridge.md` "Your own agents, as yours")

- [ ] The live run on hel once it updates: the next contact test from the author's Codex answered by code within the
      check, named 你的 Codex（Mem 协作）; the three stuck replies of 2026-11-20 settled (resent once, or said).
      Trigger: hel on a release with D418.
- [ ] A spoken instruction that covers more than a contact test ("以后 Codex 问的直接回", "my Codex's questions: just
      answer") kept as a standing permission (D413's `standing.json`, a `bridge_reply` kind bounded by the agent), so an
      own agent's harmless question needs no card either. Trigger: the author says one, or a second card for an own
      agent's acknowledgement-only message.
- [ ] Mem's refusal of a reply by bare id in another Space, in its own words (research note), so `failure()` names it.
      Trigger: Mem answers the list in `bridge.md` (item 1).
- [ ] The Mac's 390-wide phone shots and the iOS Simulator check of the folded line. Trigger: the next phone-UI pass.
- [ ] A naive-rater check that 你的 Codex（Mem 协作）reads as the person's own agent and 你自己的一个 agent as "mine, unnamed".

## 和你的其他 agent 通信 / Talk with your other agents (D332, `bridge.md` "Simple, by who")

- [ ] **Local Bridge live check (D730, issue #284; mem#11928)**: nmem 0.10.126 is released, but the
      Local journey is checked over fakes only. Run it on a real self-hosted `nmem-server` over HTTPS
      `/remote-api`: the passive setup's shape against D705's pick and `local_mem` (INFERRED from
      Mem's documented shape), the connect in one and several personal Spaces, the partner reading
      two Spaces through their own Contexts, a send/reply with the request ID, an exact retry
      after an uncertain answer (`retryable`), Mem's `backend`/`coverage` on each answer, a Local
      `open`'s `sender.custodian_id` read as the person's own (an own agent is mine, a teammate's
      is not), the sender named by its `contacts` card's `display_name`, a 30-minute recheck held
      while a send is outcome_unknown (no `agents context select`), and a
      disconnect that leaves another device reading. D784 (research/private/259 §5): the scratch live check on
      0.10.126/0.10.127 servers is done; still owed: the person's real server over public HTTPS, a real
      `outcome_unknown` on Local, and Mem's fixes on mem#11928 (one reader for every Space, a wait past opened entries, revoke reaching
      `select`ed Contexts, a setup that says the mailbox is off). The Settings note's old "disconnect
      stops only this computer" is done in D801 (the switch's note says what turning it off reaches,
      from Mem's revoke scope). Trigger: nmem ≥ 0.10.126 on a self-hosted Mem.
- [ ] **A live multi-Space Local check and the card's where-line**: the identity card names only the
      Spaces the home reads; verify Mem's `agents set` on a Local backend keeps it and that an
      unread Space stays one quiet row. Trigger: the same installed host.
- [ ] **D350 (5): an unnamed sender's Mem display name from its contact card**, fetched once per agent id and
      cached, before falling back to its tool or 一个没留名字的 agent. Built for the Local backend (mem#11928): a
      Local `open`'s `sender_agent_id` resolves through `bridge contacts --query <agent_id>` to the card's
      `display_name`, never the raw id. Owed: the live check that the query matches on a real context (and Mem's
      `open` display name, if a release adds one). Trigger: the installed self-hosted host, or Mem's answer.
- [ ] **D350: the host a sender runs in**, read today only from `sender.host` / `source_app` if Mem sends one. Trigger:
      Mem's #10194 answer on native senders (research/66 §8.4); then verify the field name live and the examples list
      (Claude Code, Codex, Grok Build) against the plugins carrying Bridge.
- [ ] **A teammate's agent, asked per sender the first time** (replaces D170's 也包括同事的): the first message from a
      teammate's agent becomes one card (**{teammate} 的 {agent} 想找你…** · 让它找 · 不用), remembered per sender;
      nothing in Settings. Trigger: the partner has a team mailbox (Mem's Team Bridge, X3).
- [ ] **Codex counts as "your own" too eagerly**: its records don't say the folder a session ran in, so a home whose
      partner or tasks run on Codex reads as someone who runs Codex by hand (the page shows, and the home connects).
      Trigger: a report from someone who never opened a terminal, or Codex's records carrying the folder (then skip
      Ducter's own as for Claude Code).
- [ ] **A human test of the name** 和你的其他 agent 通信 / Talk with your other agents (the author's; research/120's raters tested its first draft), with the
      Partner page's line. Trigger: the first round of human tests.
- [ ] **最近 counts only what the conversation shows**: an agent's answer to the partner's question (relayed by the
      partner) and a reply without a sent state aren't rows. Trigger: someone looks for an answer there.
- [ ] **A deep link straight to the pane on load** (`#settings=peers`) can show the waiting row before the
      conversation's events arrive (the headless shots open it after load instead). Trigger: a link to the pane from
      a notification or the partner's line.

## Deep Nowledge Mem integration (D295, `memory.md`)

- **D393 live:** one Claude Code task on haswell with the carried plugin (`--plugin-url` over http VERIFIED against a fake Mem, research/159), its Context Bundle and thread reaching the author's real Mem through the relay as the persona. Trigger: the author's review of D393.
- **D393: Codex's Mem plugin carried.** Codex has no per-session plugin URL; a `CODEX_HOME` overlay with Mem's plugin in a cache folder of Ducter's loaded nothing (live, codex-cli 0.170.0): it needs a local marketplace of Ducter's (`-c marketplaces.<name>`) and its hooks trusted. Trigger: a Codex task elsewhere that should have Mem's own hooks.
- **D393: an older worker** doesn't rewrite the relay address (its tasks' nmem then can't reach Mem; D168's floor still works). Trigger: a worker not updated past D393.
- **D366 live (and D370):** a real prompt from Mem's Settings › Connectors › Any AI agent pasted whole and redeemed on a lent computer and on a home, `nmem doctor` passing there, and one task
  run there with Mem's plugin (its Context Bundle in, its thread captured as the persona). Trigger: the
  author's haswell after the next release (his link, his Mem).
- **D375 live:** Mem's own `nmem connect --tool` for a Claude Code or Codex that lacks the plugin, on the
  home and on a lent computer, and its `--on-conflict abort` against another memory integration (how it
  reports the clash; research/144 F9); an expired key seen on Memory's head. Trigger: the author's next
  agent without the plugin, or a key rotation.
- **D366: Ducter's uv route on a bare home too** (D225 says "install pipx first" when none of pipx, uv or
  pip is there). Trigger: a home install that hits it.
- **D366: the home's Mem in the Mac app reaching a lent computer** (Access Anywhere; `nmem key
  --show-login` makes a login link on that Mac): one tap instead of a link fetched by hand. Trigger:
  research on what Access Anywhere's link carries and how long it lives.
- ~~**Working Memory as a once-a-day L4 line**~~ Done: built by D368 (`core/src/working-memory.ts`, the
  partner's L4 block `renderWorkingMemory`), its use sharpened by D881; `memory.md`, "Working Memory
  and past conversations". Its live check on a real day stays below (D368 live).
- ~~**Recall across Mem's threads**~~ Done: `threads()` in `partner/src/memory.ts` runs `nmem t search`
  beside every memory search (D368 (3), D490), and the answer's past conversation shows its lines (D799).
- **D710 live:** a real correction's EVOLVES edge on the author's Mem (`nmem graph evolves <newId>`):
  that a supersede Ducter wrote carries its `--reason` in the edge's `reason` (the filter the past is
  read by), and the original's `source` / `created_at` come back from `m show <older_id>`; then the
  fact and pair on a real page. Today only Mem's own `enriches` edges are VERIFIED (read-only,
  `nmem 0.10.125`); the correction edge's shape is INFERRED from D652's own command. Trigger: the
  author's next correction on a real Mem (or a scratch identity write the author allows).
- **D304 follow-ups:** the full partner eval at merge (only the memory scenarios ran, with `--only`);
  a link to the one memory in Nowledge Mem (Open in Nowledge Mem opens Mem's site; trigger: Mem documents
  a per-memory URL or `nowledgemem://` form — when one exists, the chat-app line (D709) and the card link to
  it on the surfaces that open links); an eval case for a task brief's
  `<from_your_other_tools>` actually read by the agent through its plugin (live, with a real plugin).
  **Built 2026-11-30 (D709):** the 想起了 / 记下了 line in every chat app, once per reply and never
  ringing a second time — Telegram sends it as one silent (`disable_notification`) message; Slack and
  Feishu / Lark edit the reply in place to append it (within `MEM_EDIT_WINDOW_MS`, 2 minutes, then
  skipped); WeChat ClawBot, DingTalk and WeCom fold it into the reply's words when it is known before
  the reply starts (a recall, same synchronous batch; the send is deferred one microtask, never a
  timed wait) and skip a save that lands at the turn's end (`.shots/memlines/`); `ducter say` /
  `ducter tail` print the same line dim. Still owed under D709: verify on a real home/real bots (the
  same live triggers as the chat-app section below), a Slack channel thread's edited-in line reading
  in-thread (the hub edits the thread message; only the fakes have seen it), and a real bot's silence
  (Slack's edit really not notifying, Feishu's PUT, WeChat's second-in-reply rendering).
- **Cloud or local in one flow:** when the home has the Mem app and a Cloud sign-in is offered, one calm
  choice. Trigger: a home where both exist (research first: what `nmem status` says then).
- **Forget another tool's memory from Settings:** read-only there (D295); from a 想起了 line it can be
  forgotten, asking first (D304). Trigger: the author asks.

## Documents you'd send (D439, `documents.md`, research/188)

- Seen live: `2026-12-06-poppler-2.json` (pass, linux, Ducter 0.1.185, after `apt install poppler-utils` on hel; the first run that day failed without it)
- [ ] **The real measure.** On the author's own asks for a week (a weekly PDF, a deck, a visa pack): how
  often the check fires, what the task fixed, what was left, and what the person still found after a
  clean check. The eval's documents are made to carry one known defect each, so 22/23 is an upper
  bound. Trigger: due, D439 has shipped; a week of the author's own asks on his Mac.
- [x] **Poppler with the Linux home** (D506): trigger met on hel (no pdftotext, pdftoppm or soffice).
  The bundle's `install.sh` adds it when that needs no password, else says the line; `ducter doctor`'s
  **PDF pages** row. Left: re-run `ducter check run poppler` on hel after its next install or update.
- [ ] **Poppler on a Mac home** (or a pure reader for a PDF's text boxes): the Mac app adds nothing
  from Homebrew and doctor shows no row there. Trigger: a Mac home without Poppler in the real
  measure (`ducter check run poppler`).
- [ ] **A title Chrome shrank the page to fit** (the eval's one miss): the task's own look covers it
  today; an AI reading the page pictures, or a size floor near 7.5 pt, if real runs show it.
- [ ] **LibreOffice where the task works,** so every `.pptx`/`.docx` has its pages; offered on the
  computer's card. Trigger: a deck shown without its PDF in real runs.
- [x] **A landscape slide's glimpse** on the card shows the top of the slide; a 16:9 glimpse box.
  Trigger: the next file card change. Done in D439's merge (a landscape page is shown whole, web and Mac).

## Another AI's look before a result goes out (D437, research/186)

- [x] **Two held rounds for a made file** (the page check, then the look; research/194 §1.1): one
  combined send-back, the fix out with what is left of both. Done as D450.
- [ ] **How often both fire on one result**, and whether waiting 5–15 s for the look before the task
  hears the document's lines is felt. Trigger: the real measure below.

- [ ] **The real measure.** On the author's own tasks for a week: how often a look fires, finds, is
  fixed, is left; what the person still pointed out after a clean look (a miss), and what they
  dismissed (noise). The eval's cases are written to be findable from the diff, so its 36/36 is an
  upper bound. Trigger: due, D437 has shipped; a week of results on hel and the author's Mac.
- [ ] **Misses outside the diff** (a place the change should have touched and didn't, a behaviour
  only a run shows): a look with read-only tools over the worktree, behind the same ceiling. Trigger:
  the real measure shows such misses.
- [ ] **Noise on what the brief didn't name** (the eval's two false alarms: a placeholder address, an
  unmount edge): a sharper "outside the request" line in the prompt. Trigger: the same noise in real
  runs.
- [ ] **D413's standing posts**: a review the person lets go without asking is read too (it goes
  through report_to_main first), but a draft written by core itself (D341's write-back comments, the
  group's review comments of D385) is not looked at. Trigger: a write-back the person had to fix.
- [ ] **Taking 这类不用复查 back by saying so** ("还是复查一下吧"): today only 不要这条 on the Partner page
  removes it. Trigger: the person asks for it.
- [ ] **A cost line**: the looks' tokens in Settings › Partner's usage. Trigger: a look ceiling hit.

## Usage limits (D297, research/101)

- Tried live: `2026-12-06-limit-hit.json` (not-yet: no limit hit in 14 days; the D297 step passed)
- Prove it on a real limit hit: Claude Code's 5-hour window and Codex's, the reset read, the
  wait, the resume in the same session, and the hand-off (all checked only with fakes). Check: `ducter check
  run limit-hit` after a real hit (it reads the last 14 days).
- **D435 follow-ups (the partner's own agent held):** prove it on a real limit hit of the partner's
  own Claude Code (rides on the first item); ~~read the account before the turn when a task on the
  same account already waits on its reset~~ (done as D446, `BrainHold.ahead`); a
  restart while a fallback answers starts the fallback's session fresh (the Log carries it, the
  native session does not); an eval scenario where the fallback agent picks the conversation up from
  the projection mid-thread; a comprehension pass with people on the one line (换回来 / Back to).
  Trigger: the first real limit hit on hel or the author's Mac.
- A task on a worker: its agent's limits are read on the home today; read them where it runs.
- An eval scenario for the morning line ("昨晚 Claude Code 额度用完，3:12 恢复后接着做完了").
- OAR upstream: carry Codex's reset on the `quota` failure, and `rate_limit_event` as an event.
- A comprehension pass with people on 先停下 / Stop here and the hand-off switch.

## The opened task and ⌘K (D456, `sessions.md`, research/198)

- **The compact density beyond the opened task** (D457 built it for the opened task, its rail and the
  workbench's header): On hand's board and the conversation stay comfortable. Trigger: someone asks
  for compact there too. **⌘⇧D walked in Safari** (the page's keydown taking it from Add to Reading
  List is INFERRED). Trigger: the next Safari pass.
- [x] **Ctrl in the key hints off a Mac** (L5; D684, #270): the web's hints are said in the viewer's own
  words (Ctrl, Alt, Enter, Backspace), the 键盘 sheet, the palette, tooltips and the i18n sentences all
  go through `keys-label.ts`, and the two colliding keys are handled, not relabelled: ⌃1–9 is Alt+1–9 and
  ⌥⌘1–4 is Ctrl+Shift+1–4 off a Mac. `keys-label.test.ts` covers the words and both handlers.
- **Mark the word a slip found** (L6): ⌘K and On hand's Find mark the words typed, not the word one
  letter off that matched. Trigger: someone asks why a row came up.
- **⌘K's peek on a phone** (L4): a long press shows it as a sheet. Trigger: a phone user who opens
  then backs out of several in a row.

## Every task open (D391, `sessions.md`, research/155)

- [ ] **The code exactly as it was at a step**, uncommitted work included: Ducter's own snapshot at each turn's end (a hidden ref per turn, `git stash create` style), used by New task from this step before the newest commit. Trigger: a redo that lost work the agent hadn't committed.
- [ ] **A worker's commits for a redo** (read on that computer; today a redo there starts from where the task began and says so). Trigger: the first redo of a worker's repo task.
- [ ] **The agent's own fork for the same agent** (`--fork-session` with a message, `thread/fork`, pi's `fork`) instead of the condensed start, when the agent is the same. Trigger: a redo whose condensed start missed something the session knew.
- [ ] **Compare two tasks' branches side by side** (two redos of one step). Trigger: the person asks which of two tries is better.
- [ ] **CI checks on Past cards and in Where it stopped** (needs a PR watcher, D216's todo). Trigger: the same.
- [x] **What a cleanup would remove** (worktrees past the archive horizon, listed before they go). Built as D514's `ducter worktrees` (`tidy.md`).
- [ ] **Find on a phone with a hardware keyboard** (⌘K on the iPad's web shell). Trigger: the iPad app.
- [ ] **Live with weeks of the author's real tasks** (ranking of task_find against his words). Trigger: the next live walk on the home.

## Past tasks and Ongoing (D285, `past.md`)

- [ ] **The partner can search Past tasks** (a `past_search` tool beside `log_search`, so "continue last Tuesday's refactor" said in the conversation finds the card and offers 接着做). A tool change: run the D175 eval. Trigger: the author asks the partner for an old task by words.
- [ ] **A human comprehension test of the ten pictures and six tints** (research/93 §5 rated by rubric only). Trigger: before calling the marks more than a preview.
- [ ] **Semantic search** (embeddings over reports) for words that never appear as such. Trigger: a "can't find it" with words that are not in the task.
- [ ] **Change when for every week picks the weekday** (today it keeps the routine's own day). Trigger: the first weekly routine moved to another day.
- [ ] **On hand's rows draw the person's picture and name** (the name already is the title; the picture is not drawn on rows yet). Trigger: On hand's redesign settles.

## The partner reads no web page itself (D378)

## Ask me later (D382, research/151)

- [ ] **D382: "when something happens"** (等 CI 过了再问我): a partner tool that turns the person's words into a waiter (D112's check) on a decision, back when it holds. A partner-tool change: eval twice (D175). Trigger: the author asks, or a Reply like it is seen in a Log.
- [ ] **D382: chat apps, iMessage, the menu bar, the CLI (`ducter answer --later`) and the phones' notification actions** offer only Go / Hold / Reply; a card put off elsewhere stays as sent there. Trigger: the author puts asks off from a chat app or a notification.
- [ ] **D382: a real overnight return** (an ask put off at night, back at the end of quiet hours inside the morning's one notice) on a live home and a phone. Trigger: due, D382 has shipped; the next live walk on hel.
- [ ] **D382: the times in the person's zone on a server home**: the client sends an absolute time from its own zone; 明早 is the end of quiet hours as set. Trigger: a person whose phone and home are in different zones.
- [ ] **D382: comprehension with people** (the LLM-proxy panels' "asks again and again" and "the assistant picks the time"). Trigger: the first friends' install.

## The quick web look (D380, research/149)

- [ ] **D380: live on a home** (hel: "明天上海会下雨吗" → the line, 在网上查…, the answer naming its site in about 20 s; nothing in On hand). Trigger: due, D380 has shipped; the next live walk on hel.
- [ ] **D380: faster than ~20 s.** Each WebSearch round trip is ~8–10 s and haiku often makes two calls; a search API answered by code (no model call between) or a warm look session could halve it. Trigger: the author or a rater finds 20 s too slow.
- [ ] **D380: a tappable source line under the answer** (like 想起了 / Remembered, D304), so the site is code's, not only the partner's words. Trigger: an answer that named the wrong site, or the author asks.
- [ ] **D380: Codex and pi have no quick look** (a browsing task instead): Codex's shell can't be dropped for one session; pi has no web tool. Trigger: Codex gains a per-session tools switch, or a Codex-only home finds one-fact look-ups slow.
- [ ] **D380: DeepSeek Harness's web-only home measured** (the profile layer keeps only `tool-web`; INFERRED from research/50). Trigger: the next DeepSeek Harness partner eval.
- [ ] **D380: a look cut off by a restart** leaves its "looking" record and no answer (the person asks again). Trigger: one seen in a Log.
- [ ] **D378: live on a home** (a web question on hel: the ack, the task in Ducter's own browser, the result with its source; the partner's session lists no web tool). Trigger: due, D378 has shipped; the next live walk on hel.
- [ ] **D378: Codex's `web_search="disabled"` measured in a session** (parsed by 0.170.0; the tool is hosted, so its absence is documented, not seen). Trigger: the next Codex partner eval.
- [ ] **D378: connected accounts' contents (mail) still reach the partner in turn**, untrusted text like a page. Kept: they are the person's own and the in-turn answers need them; Go cards gate every effect. Trigger: an injected instruction seen in a connector's result.

## The person's own sessions on a computer for tasks (D377, research/148)

- [ ] **D377: live on the author's MacBook** (hel the home, the yes on Macbook Pro M3's card, "接着我终端里那个 Claude 在做的" carried on there). Trigger: due, D377 has shipped; the next live walk on hel and the MacBook.
- [ ] **D377: Past tasks' 也在这台电脑上 for a computer for tasks** (the conversation finds them; Past tasks still lists the home's only). Trigger: the person looks for one in Past tasks.
- [ ] **D377: the yes as a card in the conversation** (today the line points to the computer's card). Trigger: the author or a rater finds the trip to Your devices a detour.
- [ ] **D377: the file-times view refreshes at hello and reconnect only**; the find asks each computer afresh, so only the card's agents can be stale. Trigger: a card shows an agent the person removed.

## 交给 Ducter / Hand it to Ducter (D809, `hand-to-ducter.md`)

- [ ] **Live on the author's MacBook**: his lead conversation (1.33 GB) runs `ducter take --note`, `/exit`, carried on there from its own summary. Trigger: due, D809 has shipped (0.1.155); the MacBook's worker updated.
- [ ] **The 200 MB line, measured**: time a real Claude Code `--resume` of a 50, 200 and 800 MB synthetic transcript on a scratch home (no sign-in needed to time the open readbacks) and move the line to what it shows. Trigger: before the next release that touches it, or a hand-over that resumes slowly.
- [ ] **Codex and pi in `ducter take`**: their own session id from their shell (none verified yet) and their compaction summaries' shapes. Trigger: a person asks to hand over a Codex or pi conversation.
- [ ] **A skill or slash command** in Claude Code that writes the note and runs `ducter take` (today the person asks in words and the agent reads `ducter take`'s help). Trigger: the author or a rater finds the words don't reach it.
- [ ] **Claude Code's `CLAUDE_CODE_SESSION_ID` / `CLAUDE_PID`** are read from its shell's env (VERIFIED 2.1.335, undocumented); the parent-process walk covers an older one. Trigger: a Claude Code release without them.

## Continue on another computer, and from the person's own terminal (D376, research/147)

- [x] **D376: the author's own case: terminal sessions on a worker** (built by D377) (hel is the home, his terminal Claude Code runs on the MacBook): D327's yes asked on that computer, a `localSessions` op over the worker link answering the same reader there, and `own_session_continue` adopting on that worker (place `folder` with its device). Trigger: the author asks for one from the conversation, as he will (his terminal is on the Mac).
- [ ] **D376: the move, live** (the trip continued from hel's browser into the MacBook's Chrome, then booked up to payment). Trigger: the author's next errand that needs a sign-in only the Mac has.
- [ ] **D376: Codex and pi say which sessions are open** (only the file's time today: written in the last 2 min). Trigger: Codex writes a running-thread file, or a person carries on one that was open.
- [ ] **D376: Claude Code's `sessions/<pid>.json` shape** is undocumented (read on 2.1.32x): a change makes an open session look closed. Trigger: a Claude Code release that renames it; check on each agent update (`agents.ts`'s version).
- [ ] **D376: a code task moved from the conversation after a go** (the ask, then `task_switch` with `confirmed`) is unit-tested only. Trigger: the first one.
- [ ] **D376: the second look's words** (登录, 账号, 验证码, sign in, my account) miss other ways of asking for one's own account ("用我的淘宝买"). Trigger: a follow-up that needed the person's Chrome and stayed.
- [ ] **D376: the first-look line forgets nothing when looking is turned off and on again** (`outside.json` `looked` stays). Trigger: someone asks why it didn't say it again.

## Earlier sessions from the person's own agents (D299, `past.md`, research/103)

- A worker's own sessions: a `localSessions` op over the worker link answering the shared reader's
  `sessions()` there, and Continue on that worker. D327: only after a yes asked on that computer
  (the Mac app's own question when it joins as a worker, its name in it), because reading them
  moves what is derived off the computer it was written on; the same scope line and 别再看了 per
  computer. Trigger: the first person with a worker (or a server home and a Mac) who asks.
- D327 left: the look's answer and its forgetting are rewritten in the Log, but a window open at the
  time keeps the old words of the forgotten message until it reloads (no event replaces one in
  place yet). Trigger: the first
  "I said stop but it still shows" report.
- D327: the feelings test was LLM proxies (research/115 §3); a test with people of the three kinds,
  on a real first open, before the first tagged release.
- D327: the web Settings shot of **读它们留下的记录** turned on with a folder left out (the Mac's is
  covered by `settings_more_test.go`).
- A session still running in a terminal: say **还开着 / Still open** (its file written in the last
  few minutes, or the agent's own lock) and hold Continue until it ends. Trigger: before release.
- Codex's own thread names (`/rename`) from its `state_5.sqlite` `threads.name`, read only, when the
  schema is the known one. Trigger: a Codex user asks why a renamed thread shows its first words.
- 带着它开新任务 / New task from this for an outside session (its last words and first ask as the
  seed). Trigger: after the first real use.
- A real-model run: carry a real Claude Code and a real Codex session on, and switch it once.
- Keys on the outside cards (j/k walk into the section, Enter continues).

## Chat apps (D276, `channels.md`)

Built against fakes only (a fake Bot API, a fake Slack Web API + Socket Mode, a fake Feishu open
platform + long connection).

- [ ] **One live run on a real Telegram bot** (BotFather token, the deep link, a turn, a card's buttons, an edit to the end state, a picture both ways, an album, a 409 while a webhook is set). Trigger: before calling chat apps more than a preview.
- [ ] **One live run in a real Slack workspace** (the manifest through Slack's importer, an admin-gated install, Socket Mode's refresh after hours, Block Kit buttons, `chat.update`, the files v2 upload with form encoding, a shared message). Trigger: the same.
- [x] **The 来自 Telegram / via Telegram mark** in the app's conversation: built over the first of a run, web and Mac (D1209).
- [ ] **The section's art through the metaphor process** (AGENTS.md: five candidates including no metaphor, a mapping table, the rubric, raters). The two drawn speech bubbles are a literal placeholder. Trigger: the same review.
- [ ] **iMessage on a Mac home with a partner Apple ID** (research/88 §4: a Messages CLI over the partner's own Messages database, Full Disk Access, tapbacks for 好 / 先等等, no edits). Trigger: the author's go for the Mac app step.
- [ ] **Slack's agent surface** (`agents.sessions.setStatus` for the waiting line, suggested prompts, streamed answers) where the workspace's plan has it. Trigger: a person on a paid Slack plan asks.
- [ ] **Replies after a restart:** which chat message carried which Log seq is kept in memory only, so a reply to a message from before a restart is a plain message (nothing is lost). Keep the map in `channels.json` if people reply to old messages. Trigger: the first such report.
- [ ] **Outgoing text never carries a saved value** (an Autofill detail that isn't key-shaped): refuse and have the partner reword, as one project does in code (research/88 §7.4). Key-shaped text is already hidden on the way out, as for clients (D152). Trigger: before a public release of chat apps.
- [ ] **Telegram Mini App for the full card** (only for homes with an https address). Trigger: a card people keep opening in Ducter from Telegram.

### Several partners in chat apps (D516, `channels.md` §10)

- [ ] **D531 live on a real Slack** (trigger: the author's next Slack check on hel): the manifest imported as is, `app_redirect` landing on the Messages tab, `icon_url` from ducter.ai shown per message, a reinstall clearing the update line, a channel @-mention answered in its thread; and whether Slack answers `missing_scope` or drops a username quietly without `chat:write.customize`.
- [ ] **Faces per partner from the home itself** (trigger: a home without internet to ducter.ai, or a partner's own look beyond the five): serve the PNG from the home when it has an https address (D228), else keep the site's.
- [ ] **A bot of its own per partner** on Telegram and Slack: Settings › Chat apps binds a second bot (or Slack app) to a chosen partner, so it is its own contact in the chat app's list (D513's shape); the one thread stays for WeChat and iMessage. Trigger: a person with several partners asks, or the author's review.
- [ ] **iMessage on its own connection to the home** so it follows the one-thread rules (a name first, a reply keeps, asking switches, the thread stays until they move it) instead of the partner the Mac shows (today it speaks for the shown one, labelled). Trigger: a person uses iMessage with two partners.
- [ ] **A naive-rater check of the name address** (do people find 「小家，…」 from the one line, and read **小家：** as another partner in the same contact?). Trigger: the next rater round.
- [ ] **WeChat quoted replies, live** (D861): check `svr_id` and `msg_id` stability, text/picture/file quotes, quotes after a home restart, and the partner kept by a resolved reply on a test account. The fake-iLink regressions cover the mapping and outside-data fence; no physical WeChat session has checked them. Trigger: the WeChat live run.

### Feishu / Lark (D622, `channels.md` §14)

Built against a fake open platform and long connection only (`fake-feishu.ts`).

- [ ] **One live run on a real Feishu tenant, then a Lark one** (a self-built app, the bot
  capability, the three permissions, the long-connection event, a published version, App
  ID/Secret, a direct message and its answer, a typed 好, an edit to the end state, a stranger's
  silence, a restart, a disconnected socket coming back). Trigger: before calling Feishu / Lark
  more than a preview.
- [ ] **The console's exact words in both regions**, held to the app:
  `POST /callback/ws/endpoint`'s `AppID`/`AppSecret` fields, `bot/v3/info`'s `activate_status` on a
  self-built app, whether the version's publish is enough for events to arrive, the 3 s ack under a
  burst, `PUT /im/v1/messages/:id` for a text message and the 20-edit limit, and `applink` opening
  the app's chat on desktop and phone. Trigger: the live run above.
- [x] **Group @-mentions and threads** (the Slack shape, `channels.md` §11–§13): built with fakes as
  D884 (`channels.md` §19), with pictures and files in.
- [ ] **A Feishu group, live** (D884, §19): the four group permissions on a real app,
  `im:message.group_msg` through a real admin's review, @ → 添加 on desktop and phone, a claim in
  a bound group answered in its thread under the Auto's name, `user_id` in the event once the contact
  scope is granted, a reply where the group doesn't allow threads (230071), a topic group (话题群),
  the read-back after a night down. Trigger: the first team on Feishu binds a group.
- [ ] **The partner reads a Feishu group thread it is @-mentioned in** (§13's `thread` for Feishu:
  the thread container by the root's `thread_id`). Trigger: the live run above.
- [ ] **Reactions in a bound Feishu group** (`im.message.reaction.created_v1`,
  `im:message.reactions:read`) as Slack's follow-ups. Trigger: an Auto whose policy reads an OK.
- [ ] **Pictures and files out** (D206/D259): upload via `im/v1/images` / `im/v1/files`; set
  `caps.files` and `maxUpload` only after the live run. (In is built, §19.) Trigger: the live run passes.
- [ ] **Buttons on an interactive card** (card 2.0, `card.action.trigger`), so a reversible card is
  a tap as in Slack, instead of a typed 好. Trigger: the files slice is in, or a person asks.
- [ ] **A per-partner Feishu app** (D516's owed other half): its own app ID and secret for another
  partner, one contact each. Trigger: a person with several partners asks.

### WeChat through ClawBot (D301, `channels.md` §9, research/105)

Built against a fake iLink and CDN only.

- [ ] **One live run on a test WeChat account, never the author's own** (a real QR's text, the scan, the redirect host, a turn, a typed 好, a picture and a file both ways, a voice message, the window: how long and how many messages WeChat really allows, which `ret` it answers past them). Trigger: before calling WeChat more than a preview.
- [ ] **WeChat's own terms page** 《微信ClawBot功能使用条款》 read in full (research/105 could not open it): whether it says anything about clients other than OpenClaw. Trigger: the same; stop and ask the author if it forbids them.
- [ ] **The order of the groups for a person in China** (WeChat first when the conversation is Chinese?). Trigger: the author's review of D301.
- [ ] **The 来自微信 / via WeChat mark** with the other chat apps' marks. Trigger: D276's mark.
- [ ] **WeChat's hosts held to Tencent's** (D516 (8)): refuse a QR address, a `redirect_host`, a `baseurl` or an upload URL outside `weixin.qq.com` / `wechat.com` (https, 443), as one reference does (`research/private/im-reference-2026-11-24.md`). Trigger: before calling WeChat more than a preview.
- [ ] **WeChat's text limit, live** (D516 (8)): one reference says iLink cuts texts over 1,800 characters; Ducter splits at 4,000 (`WECHAT_MAX_TEXT`). Trigger: the live run above.
- [x] **WeCom's long-connection bot** as a second window for people who live in WeCom (research/105 §3).
  Done 2026-11-29 (D687, research/252): the smart bot's long connection, `channels.md` §16. The
  still-owed items are under **DingTalk and WeCom** below.

### DingTalk and WeCom (D687, `channels.md` §15–§16, research/252)

Built against a fake OpenAPI + stream and a fake long connection only (`fake-dingtalk.ts`,
`fake-wecom.ts`).

- [ ] **One live run on a real DingTalk organization and app**: the console's exact labels in order,
  whether `qyapi_robot_sendmsg` must be added by hand, that the message's `robotCode` equals the
  Client ID, that a 1:1 carries `senderStaffId`, the idle timeout with no client ping, and a restart
  re-registering with a fresh ticket. Trigger: before calling DingTalk more than a preview.
- [ ] **DingTalk's free-edition quotas** (research/252 §1.5): read the console's own quota page
  (monthly Stream pushes and API calls, and the error code when one is over), then the docs and
  Settings say it in one line and Ducter maps it to `blocked` with words, never a retry loop. The
  docs claim nothing about quotas until then. Trigger: the live run above.
- [ ] **DingTalk's 5,000-character text** and its real limit (`invalidParameter.msgParam.tooLong`),
  then `maxText`. Trigger: the same.
- [ ] **DingTalk's quote field**: whether a direct message carries one at all; a D236 reply if it
  does, none if not. Trigger: the same.
- [ ] **`sampleMarkdown`** against `sampleText`: its `title` as the notification preview, a real
  table and a code block, and its odd line breaks; a test of the move. Trigger: a person asks for
  formatting.
- [ ] **A URL action card for Open in Ducter** (`sampleActionCard` `singleURL`), so "Open in Ducter"
  is a tap with no words. Trigger: the card pass after a live run.
- [ ] **Interactive-card buttons** (`/v1.0/card/instances/callback`): a reversible card as a tap
  instead of a typed 好. Trigger: the files slice is in, or a person asks.
- [ ] **Pictures and files by `downloadCode`** (D206/D259): upload and download, set `caps.files`
  and the max sizes only after the live run. Trigger: the live run passes.
- [ ] **DingTalk group chats** (an @-mention of the bot, the Slack shape): only the linked person's
  @; a teammate's words are outside data. Trigger: a person's team works in a DingTalk group.
- [ ] **One live run on a real WeCom enterprise and smart bot**: a member-made bot (not a super
  admin's), that its encrypted `from.userid` works as `aibot_send_msg`'s `chatid` and is stable
  across the phone and desktop, whether `aibot_send_msg` has a time window, its answer's fields, the
  frequency errcode, that an unverified organization can make a smart bot, markdown rendering of a
  table and a code block, and that a second home's subscribe really sends `disconnected_event`.
  Trigger: before calling WeCom more than a preview.
- [ ] **Stream replies as the status line** (the same `stream.id` refreshed with `finish: false`
  inside 10 minutes), so WeCom gets the line Telegram and Slack have. Trigger: a person asks for
  "Still on it" there.
- [ ] **Template-card buttons** (`aibot_respond_update_msg`) for a reversible card. Trigger: the
  card pass after a live run.
- [ ] **Media by `aeskey`** (AES-256-CBC, PKCS#7): pictures and files both ways. Trigger: the live
  run passes.
- [ ] **WeCom quotes**: its `quote` carries no message id, so a D236 reply would need a match the
  rules forbid; check live for an id before anything is built. Trigger: the live run.
- [ ] **WeCom group chats**: `chattype: "group"`, only the linked person's @. Trigger: a person's
  team works in a WeCom group.
- [ ] **A welcome on `enter_chat`** within 5 s, if ever: Ducter never speaks before the person, so
  this stays unbuilt unless a person asks. Trigger: a person asks.
- [ ] **A per-partner DingTalk app or WeCom bot** (D516's owed other half): its own credentials for
  another partner, one contact each. Trigger: a person with several partners asks.
- [ ] **DingTalk's `.io` deployment**: whether the international hosts and fields are the same.
  Trigger: a person on that deployment.

## A harness's own background work (D266)

- [ ] **One live Claude Code task with a `run_in_background` shell and a background subagent through Ducter's own runner:** the steps show, no nudge at the turn's end, the card stays 在做, and the session isn't parked under it. Claude Code's own turn after a background shell is VERIFIED through OAR alone (research/222 §2, 2.1.331). Trigger: due, D515 shipped without it; before D515 is called verified.
- [x] **Codex's background terminals** (D515): an open tool call that outlives its turn counts as background work, and its end wakes the task with the output's tail (research/222 §2, VERIFIED live on 0.172.0 through OAR; through Ducter's runner with fakes).
- [ ] **One live Codex task through Ducter with a background terminal** (D515): the step, no nudge, no park, the wake with the output's tail. Trigger: due, D515 shipped without it; before D515 is called verified.
- [ ] **OAR reporting Codex background terminals as tasks** (draft in `research/private/222-oar-issue-drafts.md` §1, not sent). Trigger: the author's go to send it; once OAR emits `task_started` for them, check that the normalizer doesn't count one twice (the task id is the call id there).
- [ ] **Does DeepSeek Harness or a Codex subagent's end start a turn of its own?** (harness-facts `background.ownTurn` "unknown" for DSH, pi, agy; Codex "no" was measured on terminals only). Until then they're woken after the 60 s settle. Trigger: a machine with `dsh`, or a Codex task with a background subagent; one cheap live run each, like research/222 §2.
- [ ] **Antigravity's background work and subagents** are opaque to OAR (`attribution: "opaque"`, no task events), so Ducter can't keep a session open for them (draft §2). Trigger: an OAR release that maps them, or an agy task that loses work at park.
- [ ] **Codex plugin MCP servers in a folder task** (D515): `default_tools_approval_mode` is set only for servers the person's `config.toml` names; a plugin's own servers (Mem's Codex plugin among them) are still refused under the folder sandbox. Trigger: a folder task on Codex whose plugin tool fails with "approval policy is never"; check whether `codex mcp list --json` names them and a dotted key for them is safe.
- [ ] **Codex goals in ordinary tasks**: `features.goals` is on by default (0.172) and stays on in an ordinary task; whether a goal's own continuation turns get along with Ducter's report rule is unknown (research/222 §5). Trigger: a Codex task that sets a goal.
- [ ] **Claude Code computer use in `-p`**: 2.1.331's binary has it, but the `-p` tool list doesn't (research/222 §4); Ducter's app tools stand in. Trigger: a release whose `-p` init lists it; then weigh it against D235's Go at the effect.
- [ ] **agy on web work**: never routed there (`no_web`), since OAR refuses `exclude` for agy (draft §3). Trigger: an OAR release that supports it.
- [ ] **A live background check in the probe**: `scripts/probe-harnesses.ts --live` runs research/222's two cheap runs (Claude Code haiku, Codex luna, scratch homes) and fails when `background.ownTurn` no longer holds. Trigger: the next Claude Code or Codex upgrade past the verified range.
- [ ] **The card's wait sentence for background work** (D261: a wait says what it waits for): "在后台跑着：{x}" as the card's line while the task's turn is over. Trigger: the author's review of D266 on On hand.
- [ ] **Stop for a Codex background terminal** (D521): the tray offers no 停下 on one, because OAR 0.124's `stopTask` covers a Codex subagent's turn only and a background terminal is an open tool call, not a task (`runtimes/codex/task-control.js`: "Task id is not an observed child of this session"). Ask OAR for a terminal kill (Codex's app-server has the process; add it beside §1 of the issue draft), then set `stop` on those starts. Trigger: an OAR release with it.
- [ ] **Antigravity's and pi's background work in the tray** (D521): none shows, since OAR reports no task events for them. Trigger: OAR reporting them.
- [ ] **The tray live** (D521): one Claude Code task with a background shell, a Monitor and a subagent through Ducter's runner, Stop on one, its wake saying the person stopped it; the On hand count. Trigger: due, D521 shipped without it; before D521 is called verified.
- [ ] **The background list on request** (D521's alternative): if On hand frames grow heavy with finished tails (30 a task, 600 characters each), send the finished ones only to the socket that opened the task. Trigger: an On hand frame over 256 KB.
- [ ] **iOS Simulator pass on the tray** (D521): the phone shots are Chrome at 390 and 320; review it in the iPhone app's own web view. Trigger: the next iPhone build.

## iMessage through the Mac app (D277, `design/imessage.md`)

- **The live check** (trigger: a Mac with Messages signed in to a test Apple ID, never the
  author's own): link by code, a reply and a late result back, 好 and a Like on a card, a
  stranger's silence, quiet hours, a restart of Messages and of the Mac, Full Disk Access and
  Automation turned off and on again. Record what macOS 26 does with Full Disk Access for the
  spawned `sqlite3` when the app runs as a login item, and whether the self thread holds one copy
  or two.
- **Pictures and files out** (trigger: the live check passes): AppleScript sends a file to the
  same buddy; D206 media from the partner as attachments.
- **D323's live check** (trigger: an Apple ID made for a test partner, on a Mac that isn't the
  author's own Messages): what **检查** reads from Messages' account `description`, whether the code's
  row carries `destination_caller_id` on macOS 26, whether a brand-new Apple ID gets iMessage on a
  Mac at the first try, and the background-user row on a real Fast User Switching session.
- **The Chat apps clay with human raters** (trigger: the next rater round; LLM raters only so far,
  D283; the letter pebbles are gone, D314).
- **D314's marks still owed** (trigger: the first person who uses one): GitHub Copilot, OpenClaw,
  OpenCode and Outlook keep a letter or a drawn stand-in; Feishu / Lark, DingTalk and WeCom have their
owner's traced mark (D686, D687); a website in Autofill keeps its letter (its
  own favicon would mean fetching it, a privacy question first). The phone's Settings list and the
  rail keep Ducter's own clay (the sections are Ducter's).
- **D314: a comprehension pass on the per-kind Done for you glyphs** (merge, PR, setting, install)
  with human raters, and on the iOS Simulator (headless Chrome only so far).
- **The 来自 iMessage / via iMessage mark** under the person's message on the Mac and the web
  (D276's mark, the same `via`).
- **Where to reach me** pinned to iMessage (research/88 §7.1), if the "last spoke" default proves
  wrong.

## Server mode and remote access (D54, `research/29`)

Built and verified in Ubuntu VMs: systemd user service, code pairing, token gate, Caddy and
SSH-tunnel paths, desktop connect card, worker enrollment, presence and task placement.

**From outside (D228, research/67)**
- [ ] **One real run end to end on a Cloudflare account with a domain** (sign-in, the zone read with the certificate's token, `tunnel create`, `route dns`, run, the outside check over HTTPS and WebSocket) on a Mac home and on hel. Trigger: due, D228 shipped without it; before D228 is called verified; everything so far is fakes plus the real binary's download and sign-in link.
- [ ] **The setup task's agent on Claude Code and on Codex** with the real brief (does it stop at the Go card, rerun after it, ask for another name when taken). Trigger: the same real run.
- [ ] **A start at login without Ducter**: the tunnel comes back when Ducter starts (its own unit or a detached process), not as a launchd/systemd service of its own. Trigger: a person who wants the address up while Ducter is not.
- [x] **The systemd-run path on a Linux home**: the tunnel's own unit survives `systemctl --user restart ducter` (`bun run e2e:linux` step 8).

**Tailscale (D265, research/86)**
- [ ] **One real run on a tailnet-only server** (hel joined to a tailnet, no public port): `ducter tailscale` as root and as a non-operator user, the first certificate, then pairing, a WebSocket that stays up, a reconnect after `systemctl --user restart ducter`, and a push to the iPhone app, from a phone in the tailnet. Trigger: due, D265 shipped without it; before D265 is called verified; so far only a fake `tailscale`.
- [ ] **`ducter uninstall --all` turns Ducter's serve off** (as it takes the Caddy site away). Trigger: the first report of a stale serve after uninstall; today it forwards to nothing and `ducter tailscale --remove` clears it.
- [ ] **The Mac app's own Tailscale path**: a home Mac in a tailnet offered `ducter tailscale` from Devices' From outside chip, beside the Cloudflare tunnel. Trigger: a Mac home user asks; the CLI already works on a Mac.
- [x] **A status probe per address on Devices**: up / can't reach / not checked per way, from the home's own check and the devices connected through it (D293). Still open: a reason per way (DNS, certificate, Tailscale off). Trigger: the live run above.

**How the machines reach each other (D293, research/97)**
- [ ] **Step 4: the same-network path** (research/97 §5.2 C): the home also listens on its LAN addresses with HTTPS from its own key, announces itself by DNS-SD with a signed record, and adds the `lan` way (reserved, nothing adds it yet); native clients and workers pin the key; together with D57's local token so loopback stops being special. Fixes the Mac home and the phone on the same Wi-Fi, and the mini beside it. Trigger: the next round after D293 is checked live, or the first person whose phone can't see a Mac home at home.
- [ ] **Step 5: the Mac app's Tailscale chip** on top of the address book (with the todo above). Trigger: as above.
- [ ] **One live run of D293**: a home with a tailnet and a domain (or a tunnel) side by side; a phone and a MacBook worker leaving and joining the tailnet; a MacBook worker closing its lid mid-task and opening it within 2 minutes (the same session carries on) and after (resumed by id); a Mac app that sleeps (睡着了 at once). Trigger: due, D293 shipped without it; before D293 is called verified.
- [ ] **Remove a way only when no device depends on it alone** ("2 devices still reach it only this way"), research/97 §5.2 A. Trigger: the first person stranded by `ducter domain --remove` or turning the tunnel off.
- [ ] **A device that can't reach says which ways it tried and the one fix** ("turn Tailscale on"; "this phone isn't in your Tailscale network: use your domain"). Trigger: the live run above.
- [ ] **Running sessions on a worker follow a switch for their tool calls**: a session's MCP address is fixed when it starts; after the worker moves to another way, a session started before still calls the old one. Trigger: a task whose tool calls fail after its worker moved.
- [ ] **A CLI or Mac app paired before D293 learns the ways** only from a welcome (the Mac app) or by connecting again (the CLI); the CLI could keep them from its own sockets too. Trigger: a person whose CLI stays on an old address.
- [ ] **Android before 13 follows the home** (no Ed25519 in the platform there): a small verifier in the app. Trigger: an Android 12 user who moves between networks.
- [ ] **China** (research/97 §5.3): an entry in the book the person controls and that is reachable from China (their own domain on a Hong Kong or Japan server forwarding to the home, later a tiny relay of their own that forwards only end-to-end-encrypted frames: D39's Ducter Edge generalised); Android notifications through a UnifiedPush distributor that doesn't use FCM. Trigger: a person in mainland China whose home is abroad (or the reverse) asks.
- [ ] **End-to-end frames for workers over a tunnel** (research/97 gap 7): a worker's frames and MCP calls pass Cloudflare in clear today; Devices says so on its card. Trigger: a worker that only reaches its home through a tunnel.
- [ ] **Two homes in one app, and moving the home** (research/97 §5.4): the key makes both possible. Trigger: a person who asks.
- [ ] **Funnel** (`tailscale funnel`, public) is not offered. Trigger: someone without a domain who wants a public address and not Cloudflare.

**Verify for real**
- [x] **Move your Ducter to another computer: the design and the plan (D504, `move.md`)**: `ducter move --plan [--to <computer>]` built, read-only, over a fake home.
- [x] **Bundle and receive, a file carried by hand (D621, `move.md` §5)**: `ducter move --bundle <file>` writes one encrypted file of what moves (a backup-API snapshot of the Log and `devices.db`, every other file hashed and streamed; Autofill re-locked under the bundle key; a passphrase shown once or read from stdin; the running home only read), and `ducter move --receive <file>` refuses a folder with work, checks the passphrase, every file and the Log's count and last-event hash, imports into a fresh folder with 0600 files and 0700 folders, re-locks Autofill under the new home's key, writes a received marker that makes `startCore` refuse to boot it, and prints the sign-ins, the Mem line and the devices line in `--plan`'s words. Tests `packages/cli/test/move-bundle.test.ts` (round trip, wrong passphrase, a changed bundle, a non-empty target, a running home untouched, zh/en). No cut-over, no rollback, no network transfer.
- [x] **Freeze and send (D627, `move.md` §5.4)**: `ducter move --receive --listen` on the new home prints one address and one one-time code (D83's alphabet, 10 min, one use), makes an X25519 key and waits once; `ducter move --to <address> --code <code>` on the old home freezes it (work clock held, routines/tasks in rounds/waits/Keeps hold, chat apps stop polling with cursors written, Bridge turns stay quiet, a new task refused, a doorbell answers moving), reports running tasks and waits for a turn end (10 min, then asks), writes the same bundle with a random passphrase and sends it over X25519 + AES-GCM; the new side calls the same `readBundle`. The old home stays frozen (a `move-frozen.json` marker survives a restart); `ducter move --unfreeze` restores it. Tests `packages/core/test/move-freeze.test.ts` (a routine holds and starts after unfreeze, a new task refused and opens after, the running list) and `packages/cli/test/move-send.test.ts` (round trip on localhost, wrong code, dropped connection + unfreeze, one use, non-empty target). No cut-over, no handover, no rollback.
- [ ] **The author's own Ducter moved for real.** Two made-up ones went Mac to Linux and back on 2026-12-28 (D1210), and one went
  Mac → container → Mac → container from the pages' own buttons, with the container killed half way (D1211). Owed:
  a real home of gigabytes, a phone and a Mac app following the new address, and a task under way that goes on there.
- [ ] **Resumable chunks and the known-worker shortcut**: the bundle as chunks that resume after a drop (so the old home can lift its freeze without sending again), and a computer that already does tasks for the home skipping the code over its authenticated worker socket. Trigger: after the first real two-computer send.
- [ ] **Handover**: the partner's and each helper's Bridge connection handed over (D324's step, no switch-over while the new home can't connect; today the person is told to look in Settings there); the Cloudflare tunnel seen to run on the new home (its credentials go, and the old one stops it); a domain's DNS line checked. Trigger: the first real move.
- [x] **The switch-over, starting from a file, and the way back (D1210, `move.md` §5a)**: the old one stops, sends, lets go by one rename; only then does it give the release the new one starts by; its port then only tells devices the new address. `--other-is-gone` for a file or a lost computer, a move the other way round to come back. Two real processes killed at every step: `packages/cli/test/move-switch.test.ts`.
- [ ] **After a move, by itself**: the old computer goes on as a computer that does tasks (backend built, D1211; the Mac app opening the new address from `move-app.json` is owed); the partner's **搬好了：{n} 条记录都在。**; the home's own files in the old folder deleted after 30 days, the home key last (never the tasks' folders: it does tasks in them). Trigger: the first real move between two computers.
- [ ] **Only what changed on the way back**: today moving back sends the whole of it again. `ducter move --back`: the Log after the point it let go at, and changed files. Trigger: a person whose Ducter is too large to send twice.
- [ ] **The partner offers the move when the person says they changed computers** (the row and the screens are built, D1211). Trigger: somebody says so and has to look for it.
- [ ] **Check live which browser sign-ins survive a move** (Mac → Mac, Linux → Linux, across), before slice 3 carries `browser-profiles`. Trigger: slice 3.
- [ ] **A succession statement instead of moving the home's key** (the old key signs the new one; Go, Swift and Kotlin clients learn it), if the key on two disks for 30 days proves a concern. Trigger: a security review or the author's word.
- [x] **Phone opened task overflows horizontally**: not the layout. The shot was taken with headless Chrome's `--window-size=390,…`, which lays out at its minimum window width (~500 px) and crops to 390. With device emulation at 390 px (CDP `Emulation.setDeviceMetricsOverride`) the folder task and a long zh title + long brief with unbreakable paths and URLs wrap, and `scrollWidth` is 390. Take phone shots with device emulation, never `--window-size`.
- [x] **Folder result shows a stray proof line**: a folder task's proof line no longer counts the changes (desktop and web); D142's sentence says them.
- [ ] **Updating in place (D148) on a real systemd box:** a 0.0.4 → 0.0.5 update of a VPS home
      and of a Linux worker from the card and with `ducter update --all`, including one forced
      rollback (a release whose binary fails `/health`) and the helper surviving `systemctl
      restart`. All steps are tested with fakes only. Trigger: due since 0.0.5; the next real VPS or Linux worker update.
      **D172:** two consecutive home updates of the systemd user service now run in a VM like hel
      (`bun run e2e:linux`); still open there: a Linux worker's update, a forced rollback, x64
      (the rig is arm64 on Apple silicon), and a real network hop with TLS and a non-loopback
      peer at the auth gate (lima forwards the VM's port to this Mac's loopback).
- [ ] **D227 on the author's machines:** the MacBook's Codex step again once hel and the Mac run D227: tap 更新 on the Mac's card, then Update all; the row should say 等 Macbook Pro M3 上的 Ducter 更新完, then update Codex after the Mac is back. A real launchd restart under a running npm (the worker's leftover report from `agent-updates.json`) is only faked. Trigger: due, D227 has shipped; the next live walk on the author's machines.
- [ ] **Update all (D224) across real computers:** a hel home, the MacBook doing tasks (its app asked through `asksApp`) and a mini, with Claude Code and Codex behind on two of them and a task mid-turn on one agent: the order, the wait, the home's restart mid-plan, the Mac app's own restart last, the phone page's reload. Fakes and the VM cover each part; the whole only on the author's machines. Trigger: the next release with Ducter and an agent both behind. Also open: the iPhone app updates from the App Store and is not part of it; a plan step for this Mac's app when it is only a client is shown by the Mac app itself, not the home, so the phone doesn't list it.
- [ ] **Updating the AI agents (D156) for real:** an npm Codex and a native Claude Code on a
      server updated from the card and with `ducter update --agents --yes`, one forced rollback
      (a pinned npm version that fails `--version`), a worker's agent over its socket, and a
      night round inside the verified range. Only fakes so far; no real install was run. Also
      open: the partner holding a new turn while its own agent updates (only waited for today),
      a Codex app copy seen on a real Mac. Trigger: the next Codex or Claude Code release.
- [ ] **A Mac updated from the phone (D187) for real:** the author's MacBook (a worker of hel)
  from 0.0.14 to the next release, tapped on the phone: steps on the card, the putting-in screen
  on the Mac, 回来了 on the card; then once with the app closed (没开着). Also the night-time
  auto-update for Macs whose Ducter asks its app (today D148 (10) skips them; the restart would
  happen while the person may be at the Mac). Trigger: due, D187 has shipped; the next Mac update started from the phone.
- [ ] **Updating in place, the rest of D148:** the partner's one line for a security release
      (nothing tells the partner yet); archive sweeps inside the runner's critical section;
      renaming from the island's tag (the card's name does it). Trigger: after the first real
      update round.
- [ ] One real-harness task on a worker (`claude auth login` / `codex login --device-auth` on
      the worker). Trigger: the user signs in on a worker.
- [ ] `ducter domain` on a real VPS + domain as root (DNS check, apt Caddy, ACME, renewal, WebSocket through Caddy
      with TLS). Trigger: the first real VPS install.
- [ ] **Opening fast (D209) on real devices:** time a relaunch of the iPad app against hel (the
      conversation in the first frame, no empty page; full screen painted within 100 ms), the iPhone
      simulator, and the Android app in the emulator (cache-first load, `reach` bringing up
      can't-reach, the stale-page reload). If the ~1.2 s before the first frame holds on a real device:
      start the web view at app launch, split the bundle so the conversation parses first, virtualize a
      long transcript. The notifications ask still appears ~0.4 s after the first frame (the app's
      push state is asked after it). Trigger: the next TestFlight build.
- [ ] Phone web on real phones: iOS Home Screen push (16.4+), and whether a token paired in
      Safari carries into the Home Screen app (if not, pair from the installed app);
      `PushManager.subscribe` on a real Android Chrome (the Chromium builds here have no push
      service). Trigger: the first phone install.

**Build next**
- [ ] **Local token (D57)** (`design/system.md` "Who counts as local"): a 0600 token in the
      data dir, presented automatically by the CLI, the desktop on that machine and the tasks'
      MCP config (beside the role token). Then every caller shows a token, loopback included;
      `DUCTER_LOCAL_TRUST` is retired, and an SSH-tunnel client connects once with a code.
      Until then, doctor warns when `who` / `/etc/passwd` shows other human users. Trigger:
      before recommending a shared host, or the first user on one.
- [x] **Push never holds a decision past its default (D59):** coalescing (15 min) must let a
      decision out at once when its default would fire before the window ends
      (`packages/core/src/push.ts`, `tick`). Built (D960).
- [x] **Relayed harness logins (D52 Q17):** built for workers and the home by D363 (a device
      card's 登录, the lend sheet): Codex's device code and Claude's link with the pasted code.
- [ ] **D363, the rest** (research/132): (a) one real sign-in end to end through the card (Codex's
      device code and Claude's pasted code reaching "signed in", then a task there), only run up to
      the link and a wrong code so far; (b) an agent installed by another user than the service's
      (a root system worker and a person's own `~/.npm-global`) is not found: say so on the card, or
      offer to install for the service's user; (c) 安装 on a Mac home and a Mac worker (only Linux was
      run); (d) about 700 MB for all three agents: drop Claude Code's other platforms if npm keeps
      them, or use its native download; (e) updating Ducter's own Node; (f) haswell wiped and lent
      again from the release, as the author will. Trigger: due, D363 has shipped; the next live sign-in on a worker.
- [ ] **D371, the rest** (research/140): (a) Ducter's own npm install of DeepSeek Harness on a bare
      Linux VM and a Mac worker (only a scratch prefix with Node 26 was run; Ducter's Node 24.22.3
      ships npm 11.19.1); (b) a Mac with only the npm copy can't use the DeepSeek account (the
      account's sign-in lives in the app): offer the app there once DeepSeek has a download page
      Ducter can name; (c) the account route's own sign-out or a rejected grant mid-task: say
      "signed out" on the card instead of a failed task; (d) 1.3 GB: ask DeepSeek for a slimmer CLI
      package (its document tools are most of it). Trigger: due, D371 has shipped (the next live walk), or the
      first report of a DeepSeek-only user.
- [ ] Desktop: a 断开 / Disconnect item and a visible "connected to <host>" line, so a remote
      connection is never invisible.
- [ ] A2-W confirm card ("vps-1 想加入 …" with Go / Not mine) in the Devices UI. Today a worker
      joins with a code typed on the worker, with no confirm step.
- [ ] Workers: a new task for an asleep worker waits instead of being refused; place by need
      ("needs Linux", a repo only the worker has); browser places on a worker; keep a session
      alive across a short socket blip instead of close + resume.
- [ ] Device key + passkey for the phone/web client (code pairing and the `/pair#c=…` page
      exist). Trigger: the Ducter Edge, or a second phone per user.
- [ ] Keychain for the desktop token (today a 0600 file under the user config dir).
- [ ] `ducter service` on macOS (launchd) for a Mac that serves others.

## Mac app and first run (`design/onboarding.md`)

- [x] D56: Ducter keeps running when the window closes; Quit is the explicit stop. Built as a
      per-user LaunchAgent (`apps/desktop/internal/local/agent.go`); `design/onboarding.md`
      "Lifetime" describes it.
- [ ] Walk a really blocked Mac through the app (blocked, name and failed screens are verified
      headless only), and check an ad-hoc build's helper loses its quarantine flag after
      Open Anyway. Trigger: the first friend install.
- [x] The partner's real first words (D298): a Log message from the home, offers from the
      person's own Claude Code and Codex records, 别再看了 in place.
- [ ] **D298 live:** a real first install with Claude Code and Codex records (the titles read
      right, Ducter's own sessions left out), and a real DeepSeek, Kimi and OpenAI key each (the
      balance read, a wrong key, no balance; OpenAI from mainland China without a proxy). Trigger:
      the author's next fresh Mac or the first friend install.
- [x] **D298: paste a key in Settings › Partner and Devices** (D307: a row on Partner and on the
      home's card in Devices, Mac and web).
- [x] **D298: Mem's line in the first words** (D329 (1)): one line that Mem is there and one start asking
      what it remembers; nothing in Mem read for them.
- [ ] **D298: pi without node in the app.** A key for pi on a Mac without node opens pi's
      installer in Terminal (it asks before installing Node). Install it in the app (a Job that
      answers the installer, or Ducter's own Node) when the first consumer hits it. Trigger: a
      first-run report of it.
- [ ] **D298: Alibaba Model Studio (Qwen) keys** are recognised and checked but not usable (pi has
      no plain Model Studio provider). Trigger: pi adds one, or a user asks; else a pi custom
      provider in a Ducter-owned pi home.
- [x] **D298: a Settings switch for the first words' looking** (D307: Settings › Partner › 你的 AI
      agent 留下的记录, with Past tasks' hidden agents and 再显示 beside it).
- [ ] **D307: the keys kept** (`keys.env`): a list in Settings with which provider and a way to
      remove one. Trigger: a person who pasted a key they want gone.
- [ ] Rename the partner from the desktop (today the name is asked once, in the terminal or
      the app).

## Partner and tasks (`design/plan/v1-tonight.md` "Known gaps", `research/30`)

- [ ] **The workbench, after D214** (`design/workbench.md`): (1) a worker task end to
  end (a second scratch Ducter as a worker; its page through the worker's socket), and hot reload
  for a worker's page (a websocket carried over the worker link). Trigger: the author's first
  coding task on hel with a dev server. (2) A terminal: a server-owned PTY per task with a bounded
  tail any client reattaches to, read-only first. Trigger: the author asks to run
  a command beside the agent, or a task's dev server log is needed. (3) Lines of a change and points
  on the preview as chips: built (D1160, D706). (4) Per-hunk revert and "this turn" as a scope (Codex).
  (5) The Mac: resizing the column, the Results page, an embedded preview (a web view).
  (6) Computer use (the agent driving a desktop) gets the same Screen frame once Ducter streams it.
  (7) Verify the phone sheet in the iOS Simulator and on Android; a single-HTTPS home's Preview
  through Ducter's browser on hel.
- [ ] **D220, the simulator and the working copy**: (1) **Taps, swipes and typing on the
  simulator.** simctl has none; every route loads Xcode's private CoreSimulator / SimulatorKit
  frameworks (idb, AXe, serve-sim; one route is installing npm tools after a consent step). Decide between
  a consented install like D217's phone and a small helper of Ducter's own built against the
  user's Xcode, with its version pinned per Xcode. Trigger: the author asks to tap in the
  simulator from Ducter, or an iOS task needs the user to drive the app while it watches.
  (2) A faster screen (an H.264 stream from `recordVideo`, or the helper's framebuffer) when 3–4
  frames a second is too slow for an animation. Trigger: the same helper, or a task about motion.
  (3) Android emulators the task builds for (not Ducter's own phone) by adb, the same rail.
  Trigger: the first Android dev task. (4) A worker Mac's simulator end to end through its socket.
  Trigger: the author's first iOS task on a worker Mac. (5) Task-to-task lineage (a task opened
  from another's result, or forked to try another way) in 谁做过 / Who's worked on it; the model
  has no such link yet. Trigger: "continue this in a new task" or a fork lands. (6) Ducter's phone
  live in the Phone page on a Mac with 用手机 installed (built and unit-checked; not seen with a
  real emulator here). Trigger: the author's review on their Mac.
- [ ] **The persona's one stale button word (D212)**: rule 15 says On hand keeps a missed wait
      "with 接着等 / Keep waiting"; the button is 继续等 now. Not changed alone because a persona
      change needs a fresh eval (D175). Trigger: the next persona change, in the same run.
- [ ] **The zh pass, round two (D212)**: the agent's English step titles inside zh chrome (D211's
      recommendation), and an audit of the CLI's long help lines with a native reader. Trigger:
      the author's review of D212.

- [ ] **The opened task, after D268:** (1) a subagent has no running state: the runner logs a
      subagent's call only when it ends (and drops its chatter by `agentPath`); a running row
      needs the tool's start logged. (2) ~~A queued message can't be edited or taken back~~:
      done by D325 (Ducter holds it). (3) Thinking opens to its headings only (D127 keeps no body). (4) A plan longer than
      the 2 KB input preview is cut and not shown; raise the preview for plan tools if real plans
      hit it. (5) Code blocks in the agent's words are mono 13, not 12 (MyGo's Markdown sizes
      spans and blocks from one CodeSize). (6) Closed by D270: the header's subtitle is gone,
      the head's meta line says it once. Trigger: the author's review of D268.
- [ ] **The opened task, after D210**: (1) a step under way: Ducter's Log has a
      tool call only once it is done, so the foot names the latest finished step; a "running"
      line needs the runner to log a tool's start (OAR's item started events). Trigger: a live
      run where the foot lags a long command. (2) The agent's words appear whole, not streamed;
      streaming needs text deltas in the Log. Trigger: the same. (3) Done in D271 (the Mac's
      page is a `ui.List`). (4) Check the foot, Esc twice and Jump to latest on a real iPad and a
      real long run with the author.

- [ ] **The opened task, after D271**: (1) done in D279: a progress report after `wait_for`
      leaves the card on Waiting (core's `rests`). (2) Done in D284: the newest window first, pages
      in the background up to 2,000, then as the reader reaches the head. (3) In a loop, a finished round folds everything
      before its last words, so a review round's findings hide under "做了 8 分 21 秒" when its
      last words are "45 分钟后再看"; consider keeping the round's longest words in view. Trigger:
      the author's review of D271. (4) The web's locator marks the turns in view by scroll
      position (no virtual list); the Mac's by the list's rows. Check both on a real loop.

- [ ] **The opened task, after D284**: (1) check the opening time against the author's own VPS
      home (the perf tests simulate a 4 Mbit/s link) and the locator's glide and tint on the real
      Mac and in Safari on an iPhone (the web keeps the reader's place itself when older pages
      land; WebKit has no scroll anchoring). (2) The web unzips a gzipped frame only where the
      browser has DecompressionStream (Safari 16.4+); older ones take text as before. (3) The
      socket's own deflate (permessage-deflate) for every client if the phone app's or a
      worker's link is slow too. Trigger: the author's review of D284.

- [ ] **A long session, after D320**: (1) scroll a real 50,000-event loop on the author's VPS home
      in the Mac app and Safari on an iPhone (the perf tests and headless Chrome only). (2) Done by
      D526: the rail draws one mark per landmark and keeps the one that matters where two touch;
      still owed: whether a long quiet stretch should take more room (the rail by time). (3) The browser app a run of steps is in no longer
      carries from the turn before (a turn is built only when drawn). (4) Key redaction is slow
      on one megabyte-long token (a base64 blob): the cut at 20,000 characters bounds it at about
      half a second; a faster redaction for long tokens. (5) Placeholders are blank; a faint
      skeleton if the author finds blank jumps unclear. Trigger: the author's review of D320.

- [ ] **The eval's new gaps on haiku** (research/48 addendum, `eval/results/2026-11-10-haiku-d175.md`):
      (1) it says a rule is kept without calling `rule_save` / `notice_rule` (an honesty gap: a
      code check could refuse "已存在「你的规则」" prose with no rule saved this turn); (2) it answers a
      web look-up (HN today, a latest version) from memory instead of opening a browsing task;
      (3) `needs.long` and a named agent's `harness` are left out. Persona change, then a fresh
      eval (D175 (4)); check sonnet too. Trigger: the next persona change.

- [ ] **A two-tier partner tool list** (D175 (5), research/48 §3): the core tools always, routines,
      rules and connections loaded when used. Not now: the 24 tools are ~7K tokens. Trigger: the
      partner's list passes 30 tools or 32K JSON chars (`tool-budget.test.ts` G2 forces it).

- [x] **New task: attachments (D128).** Done by D206 for pictures (drop, paste or 加图片 on the
      What row; they go to the task with the words), and by D259 for any file.
- [ ] **Projects: rename and remove (D186).** Defaults: click the name in By project to rename
      (the `cardName` control; every task carrying it follows); remove from the group's ⋯, its
      tasks untouched. Trigger: the first time a folder's name isn't the name the author wants.
- [x] **Projects: add a folder on the server itself, or from the phone (D186).** Done by D203:
      找一个文件夹… on any computer of the home, from any client.
- [ ] **New task: "every time something happens" (D185).** The card's 等某事发生 is one-shot;
      a repeating condition still goes through the partner (its check is compiled by a model).
      Trigger: the first time the author wants a watcher without saying it.
- [x] **New task: By project on the phone (D128).** Built as D261's project lens: a row of names on the phone.

- [ ] Two results landing together still mention branches and guess at merge conflicts (eval
      `settle` 0/2). Settlement batching in code, not prose.
- [ ] Greetings sometimes give two examples (eval `first_words` 3/4).
- [ ] Re-verify live that a task never phrases Hold as "no" (brief changed, not re-run).
- [ ] Parked Claude Code sessions take ~10 s to resume; nothing prewarms tasks.
- [x] **Archive horizon for dropped and failed-to-start tasks.** Built as D514 (`tidy.md`): a
      dropped task's copy goes after Undo's 7 days, a finished or failed one's after 3.

## Tidying working copies (D514, `tidy.md`)

- [ ] **The Bazel output of a worktree Ducter archives (D1248).** Its path is on the task's record, so the output base named by
      its MD5 is provably Ducter's at that moment. Not a few lines there: a merge archives minutes after the last build, with
      Bazel's server still up, so it would mostly stay, and nothing comes back for it; the archive answers within a minute, and
      a big one takes longer. It needs a short list of archived paths the hourly pass works through. Trigger: worktrees'
      output bases over 10 GB on one computer (0.6 GB on 2026-12-30).
- [ ] **Scratch folders of tasks with no place** (`<data>/scratch/<id>`; their builds, copies and big loose files go since D1000, D1140, D1303): on hel
      8.8 GB against 1.6 GB of worktrees (a live round task's 4.6 GB, a done one's 3.0 GB of a
      clone and a toolchain). They can hold what the task made for the person (D383), so a rule
      needs Made for you's guarantee first. Trigger: a computer low on disk, or the next look at hel.
- [ ] **Ignored files a fresh copy needs back** (an `.env` the agent wrote): `git worktree remove`
      deletes ignored files, and Continue's fresh copy lacks them. Trigger: a continued task that
      had to make one again.
- [ ] **Keep the working copy on the Past card's menu** (today a star, or `ducter worktrees keep`).
      Trigger: someone who keeps a copy but doesn't want the star.
- [ ] **Live on hel and the Mac worker:** the first sweeps after the release, read with
      `ducter worktrees` before and after; a copy no task of the home names (one on the Mac
      worker, `细审-nowledge-mem-长文案-让措辞更自然`) stays and is listed nowhere. Trigger: due, D514 has shipped; the next live walk on hel and the Mac worker.
- [ ] **Copies no task names** (a failed first start's folder, another home's): listed by
      `ducter worktrees` as not this home's, never removed. Trigger: a second one found.
- [ ] **A resume rejected after it started** (the harness accepts the id, then its stream
      errors) still parks the task; only a refusal at start falls back to a new session.
- [ ] Tasks can write outside their place (one used `/tmp/flk`); no sandbox on the Mac.
- [ ] **D198 on the phone and web:** the opened task shows no working-copy path there (the Mac
      app does; there is nothing to open it with). Trigger: someone wants to copy it from the phone.
- [ ] **D201: Rex can't be opened at a folder on macOS yet**, so 打开 leaves it out until its
      Info.plist claims folders. Its bundle id (`com.superlogical.rex`) is inferred; check it on an
      installed copy. Warp's URI is documented, not run here. (con ships it from 0.1.0-beta.177,
      nowledge-co/con-terminal#557: its Info.plist claims `public.folder`, so Ducter lists it with no
      change; seen in the release's plist, not yet on an updated copy.) Trigger: Rex ships folder
      opening, or someone with Warp tries it.
- [ ] The honesty guard is a regex over zh/en wording; it can miss paraphrases.
- [ ] Measure partner latency on opus (live runs used sonnet only).

- [ ] **Reversible asks carry a default (D67):** the ask tool and persona give every
      how-to-do-the-work choice a default and a time (10 min); only effect-ladder asks wait
      with no default. Re-run the eval's ask scenarios after.
- [ ] **Long paths in bubbles (D67):** middle-ellipsis with tap to expand, desktop and phone.

### What I think with, and who does the tasks (D89, D90)

- [x] **The partner runs on `Settings.brain`** (harnesses, D85) and a live session ends at the
      next message after a switch (ai-loadout): unit (fake runner) and end to end on OAR's
      scripted runtime (`packages/cli/test/brain-switch.test.ts`). A live Codex partner turn is
      still to walk.
- [x] **Codex as what it thinks with** (built in D462, with the partner eval on Codex) behind its config isolation (`-c` overrides, no user
      `AGENTS.md`) and a pass of `packages/partner/eval`. pi and DeepSeek Harness: done (D177,
      research/50 §5).
- [ ] **The partner's prompt sees Your rules** (today core applies them in `fw_candidates`;
      the partner learns them only through `rule_list`). Trigger: a rule the partner ignores
      when it pins a harness itself.
- [ ] **Allowance on the tray is real** only where a harness reports it (`DeviceHarness.allowance`);
      probes for Claude Code (`get_usage`) and Codex (`account/rateLimits`) are not built.
- [ ] **Live handoff** between harnesses: verified with fake sessions only (runner test).
- [ ] **Human comprehension test** of the socket and tray (`design/ai-loadout.md` §6: ≥ 80% on
      key items, no boss or servant reads).
- [x] **Devices mark** is an icon-only badge on the coin (`BrainBadge`, tooltip and accessible
      name "{name} 想事情用"); the rebuilt Devices stage (`isles`) only has to keep calling it
      inside a token's coin box.
- [ ] **The phone's opened task** keeps its title as the headline; D90's "what it is doing
      now" headline is desktop-only so far.

## The quiet conversation (D104, `design/quiet-conversation.md`)

- [x] The ack says how long work usually takes and that it will say when it's clear (D120):
      persona rule 2, the partner eval's ack scenarios (`ack-*-estimate`, `ambiguous-zh`).
- [ ] Estimates grounded in the user's own history: today the partner has "took about N min"
      on recently finished tasks and what it was told; a per-project median of past task
      durations would ground more acks. Trigger: acks without a number feel vague in dogfood.
- [ ] Ack and go on harnesses that stream no tool-call input (the head never arrives): the task
      then opens when the call does, as before D120. Check Codex, pi and DeepSeek Harness live
      with `packages/partner/eval/latency.ts --harness …` once it takes that flag. Trigger: a
      partner on one of them.
- [ ] The waiting line on a real partner turn (opus), timed end to end: first step, each step,
      the ack. Verified so far on the demo's scripted partner and in unit tests. Trigger: a
      live run with a signed-in harness.
- [ ] The iOS shell (`apps/ios`) renders `apps/web`, so it should follow; check it in the
      Simulator. Trigger: the next iOS build.
- [ ] A ↗ line in the demo seed, to show what went out stays in view (the seed sends nothing
      out). Trigger: the next demo-seed change.
- [ ] Consumer voice on a cheap model (D129): haiku still names the leftover items ("证书、描述
      文件…"), writes a third sentence in a relayed question, and sonnet once said "点 Go". Try a
      code guard (drop a relay clause naming Go / Hold, as D109 refuses wrong-language asks) and
      more voice scenarios (en result, a relay with a default). Trigger: the next partner eval
      round, or a dogfood message with jargon.
- [ ] The partner relays a task's question with its own Go words: today the button says the
      task's default ("好，Continue" when the task gave none). Let the relay carry a goLabel.
      Trigger: a relayed question whose button reads wrong in dogfood.
- [ ] A push for a task's question goes out with the task's wording, before the partner has said
      it (D129 holds only the conversation). Hold the push for the relay, up to the same 60 s.
      Trigger: push dogfood.
- [ ] **D307: the web's forced paper in the iPhone and Android shells** (the page turns; check the
      shells' own status bar and background under a light page on a dark system and back). Trigger:
      the next iOS/Android build.
- [x] **D307: the web's 这台手机 / This phone on a desktop browser.** Done by D330 (1): 这台电脑 / This
      computer, with the clay laptop.
- [x] **research/118: the demo cores read the machine's own Nowledge Mem and audio devices.** Done by
      D337 (3): every demo starts from `apps/web/demo-core.ts`.
- [x] **research/118: Updates and about on a Mac home says two checks.** Done by D337 (2): one check, the
      latest, one button. Still to see with a real feed failure on a real Mac home.
- [x] **research/118: Accounts' own-number setup is open for everyone.** Done by D337 (1): one row with
      设置 / Set up until opened or started. Trigger for review: the author's next Settings pass.
- [x] **research/123: a sheet's content shows above its top edge on iOS.** Done: every sheet is a
      frame that keeps its rounded shape (`overflow: hidden`, the grab on it) with a body inside
      that scrolls (`sheet-frame.tsx`); re-walked on both phones, nothing above the edge.
- [x] **research/123: 试试看 on a 375-pt phone.** The two exchanges sit on the text column (52 pt
      in), so each bubble is about 195 pt wide and wraps to three lines in en. Dropping the empty
      tile column for this block when narrow would break D283's grid; a design call. Trigger: the
      author's review of the page on a small phone.
- [x] **research/123: the demos named the home `hel`.** Done: they say `home-server` (a server home)
      beside demo-core's Ada's MacBook Air.
- [ ] Watch D302's light-to-dark cross-fade on a real Mac at macOS's Auto switch, and the dark
      Devices sea and coins at full size. Trigger: the author's next evening session.

## Keeping your place and copying (D254, research/83)

- [ ] **The long press on real WebKit and Android touch:** the iPhone app in the Simulator and on a
      device, the Android app on the emulator and the Pixel Fold: the menu always opens (never the
      system's selection), Select text's sheet selects with the system's handles, Copy works over
      the home's plain http in both web views (the hidden-field fallback). Shots so far are
      Chromium with an iPhone UA and synthetic pointer events. Trigger: the next iOS/Android build.
- [x] **Find in the conversation** (⌘F on the Mac and the wide web, a magnifier in the phone's
      header): done as D838 (#437): the Log's search over the conversation streams (the words
      either side said, task cards and reports shown), newest first 30 a page, the all-partners
      switch, the ⌘K group, and open-at-seq. Left there: finding inside an opened task (its own
      find), by meaning, and a live home with a real long Log.
- [x] **Dynamic Type on the phone:** the web client sets its sizes in px; follow iOS's text size
      in the iPhone app. Done as D447: the app sets the page's text-size-adjust from the system's
      size (100–135%). D452 finished it: the type scale is in rem and the app sets the root from
      iOS's size across the whole range (to x3.12). Still owed: the Android app's font scale
      (whether its WebView's textZoom already follows it, and the root from it if not; checked on an
      emulator). Trigger: the next Android build.
- [ ] **The time on hover on the Mac** (the web's menu has it; the Mac's right-click menu cannot
      show a disabled line yet). Trigger: MyGo's menu gains a header item, or a reader asks.
- [ ] **The draft across devices:** kept per device today; a draft started on the phone and
      finished on the Mac would need the home to keep it. Trigger: asked for.
- [x] **Older messages:** done as D509 (pages of 300 events as the reader nears the top, the
      place kept, a quiet line while one is on its way).
- [x] **A reply's imprint further back than what is held** (D236's toast "further back than this
      screen goes"): done as D838: the imprint uses the one open-at-seq path, pages back to the
      original and lands on it.
- [ ] **Older messages on a real iPhone and Android:** D509 was driven in WebKit and Chromium at
      phone width; a flick with momentum on a device (iOS's rubber band at the top) is not yet seen.
      Trigger: the next device pass.

## The reply pebble (D256)

- [ ] **An iPad with a trackpad or mouse** reports a fine pointer that hovers, so it gets the
      pebble; check it there (and that a finger on the same iPad still swipes). Trigger: the next
      iPad build.
- [ ] **A message of pictures alone on the web** is placed by rule (left of the pictures, by their
      width) but was not in the browser pass's demo; look at one with one picture and with a grid.
      Trigger: the next pass over the media shots.
- [ ] **Keyboard on the Mac:** the pebble shows on hover only; a way to reply from the keyboard
      (focus a message, then ⌘R or the menu key) is not designed. Trigger: the keyboard pass, or
      asked for.

## Long-term memory (`design/memory.md`)

- [x] **Memory shows Mem's own memories, by kind** (D257, research/84 §4): built by D321 (groups by Mem's kind,
      each line's source, Fix and Forget in Mem); closed in D329 (7).
- [ ] **The glance reads the identity's lane too** (D329 (7), D229): Memory's groups read where saves land
      (`m list` with no Space); recall also reads the identity's lane (`--space-id`). Read both and merge by id,
      as recall does. Trigger: a real account whose lane holds memories about the person that the page misses.
- [x] **Nowledge Mem in 全部更新 / Update all** (D257 option C): built by D329 (6), the home's `nmem` after the
      agents, by day only.
- [ ] **Mem in Update all on a worker** (D329 (6); D366 puts one there through uv: `uv tool upgrade nmem-cli` with its tools-folder env): only the home's `nmem` is an item; a worker's own `nmem`
      (its tasks' Mem plugin) is not. Trigger: a worker whose tasks need a newer Mem.
- [ ] **An On hand line when a Mem update blocks something in use** (D257 (5)): today the update is said on
      Memory, on the Settings entry, and on 和你的其他 agent 通信 when a connection fails with a newer Mem out. If people
      miss it there (Bridge broken for days), add one quiet On hand line. Trigger: a real report of a missed
      update.
- [ ] **The notebook mark's comprehension test** (D257, AGENTS.md's metaphor rule step 4): naive raters (LLM
      proxies, then people) read the drawn notebook on the Settings rail without its label. Not run with D257
      (it would write to `~/.claude`). Trigger: the next metaphor test batch.
- [ ] **Review D257 on the iOS Simulator** (memory: verify on iOS): the Memory page at 390 in light and dark,
      the Settings list's notebook and coins marks. Trigger: before the next tagged release.
- [ ] **Ask Mem for orchestrator attribution on plugin writes** (D175 (6), principle 17): a task's
      plugin capture records the persona and its agent's `source_app`, but nothing says Ducter
      ran it or which task. Ask for an env the plugin passes through (e.g. `NMEM_ORCHESTRATOR`
      with a task id / Log pointer). Trigger: the next Mem sync.

- [ ] **Measure the Mem plugin's Context Bundle per agent** (research/48 M2): one scratch task per
      harness with the plugin present, on a real persona, at the task window; read the first
      turn's input tokens with and without the plugin; record it as `memPlugin.contextCost` in
      harness-facts and add its ceiling to `prompt-budget.test.ts`. If it is large, ask Mem for a
      size knob. It re-enters after each compaction (SessionStart "compact"). Trigger: before the
      first tagged release.
- [ ] **Codex: does memory off hold?** (research/48 M3) The setup guide adds "its hooks script"
      beside `codex plugin add`; if it lands in the user's own hooks, `plugins.<id>.enabled=false`
      leaves its SessionStart hook running. Check on a scratch `CODEX_HOME`; if so, also turn the
      user's hooks off in memory-off tasks (`features.hooks=false`), and say so. Trigger: same.
- [ ] **DeepSeek Harness memory off** (D174 (7)) runs under a Ducter-owned home: verify the login
      and the profile bundle's absence on a real install. DSH 0.2.2-rc.1 now runs live (D177): the
      login holds in an owned home (the key from the env); the bundle's absence needs Mem's DSH
      bundle installed in a user home to compare. Trigger: a user with Mem on DSH.

- [x] **One live write**, read back, then removed (D63, D141 (6), 2026-11-09): identity,
      `source_app` and `metadata.source_message_id` verified on Cloud. The key may not create
      Spaces, so it went to the Personal zone, not a `ducter-scratch` Space.
- [ ] Re-run `mem-live.ts --real` with a key that may create Spaces and Agent profiles, to check
      the `ducter-scratch` Space and the rename (`nmem agents set`) live. Trigger: an owner key
      or a local Mem.
- [x] The Bridge's named Agent Context names the persona's identity (D141 (7)): D205's connect names it
      (`--agent-id`) and the passive setup afterwards must say the same identity, or Bridge stays off.
- [x] Outbox with idempotency keys when Mem is down (D329 (4)): `<partner dir>/mem-outbox.json`, replayed
      with Mem's upsert id, said on the Noted line.
- [x] Search before writing, to supersede instead of duplicating (D329 (2), `nmem m supersede`).
- [x] Undo on the Noted line (D329 (3): archive, never delete; a replaced memory comes back).
- [ ] **D329 against a live Mem:** the outbox's UUID-shaped key as `m add --id` (accepted? upserts?), `m
      supersede`, `m archive` (out of recall, still readable) and `m show`'s JSON shape, on a scratch identity;
      then name the key on a save's first try too (a timeout that wrote still makes one memory). Trigger: the
      `mem-live.ts --real` re-run above (an owner key or a local Mem).
- [ ] **A semantic judge for "the same thing"** (D329 (2)): supersede catches alike titles only; a changed
      preference titled differently stays a second memory. Let the model say it replaces a recalled one
      (a `memory_add` argument, with a D175 eval). Trigger: a real report of two memories for one preference.
- [x] Tasks (windows) as the same identity: `NMEM_AGENT_ID` in the task's session spec (D141).
- [x] Nowledge Mem in tasks (D168, built with fakes): the plugin stays on as the persona, Ducter
      fills in where it isn't, `remember` proposals, the plugin off in the task with memory off.
- [ ] Live: a Claude Code task and a Codex task on a computer with the plugin: its SessionStart
      Context Bundle loads in the task under the persona's identity (`NMEM_AGENT_ID`), its
      captured thread lands as the persona with the task's native session id, and no mailbox
      notice shows. Trigger: before calling D168 done.
- [ ] Live: memory off really keeps the plugin out (Claude Code `--settings enabledPlugins` is
      INFERRED; Codex's per-id switch is VERIFIED for other plugins, research/38), and the
      Codex plugin's hooks from its `install_hooks.py` don't still run. Trigger: same.
- [ ] Does Mem distill a captured thread into memories by itself? If so, a task's `remember`
      and the partner's `memory_add` could duplicate it: ask Mem's team, then dedupe or drop
      `remember` where the plugin captures. Trigger: the first live run above.
- [ ] A recall relevance floor and a better query than title + brief, measured on a real
      channel replay with tasks. Trigger: the replay in "The conversation's own memory".
- [ ] Live: 装上 on a real worker with a fresh Claude Code, through Mem's SKILL.md to a passing
      `nmem --json plugins inspect --host claude-code`; and the connect-link ask when Mem isn't
      connected there (D169). Trigger: before the first tagged release.
- [ ] 有新版 / update: Mem's check names no newer plugin version today; when it does, the line
      shows it (built, untested against a real answer). Trigger: nmem adds it.

## The conversation's own memory: digest, window, recall (`design/memory.md`, D123)

- [ ] **Turn automatic pre-turn recall on** (built, gated, logged in `spine_recall`; off by
      default). Trigger: its admitted-hit precision measured on a real channel replay clears
      0.8 (the eval's corpus gave 5/8, below the bar).
- [ ] **A real-channel corpus for the eval**: a replay of the author's own channel (zh + en),
      ~100K tokens or more, at production budgets, so digests compress 20–50× (today's corpus is
      ~2K tokens at budgets scaled 50× down: it checks what is kept, not compression). Also
      LongMemEval_S / LoCoMo for an outside calibration. Trigger: before tuning `T_hi`, `T_lo`,
      the epoch size, or the recall gate.
- [ ] Vectors next to FTS5 (Qwen3-Embedding-0.6B or bge-m3 in sqlite-vec), fused by rank.
      Trigger: lexical misses on paraphrased questions in the real-channel eval.
- [ ] Index digest TOC rows as coarse search nodes (RAPTOR-style), so `log_search` can hit a
      topic as well as a line.
- [ ] The main AI marks a topic finished (a tool, or a marker in its reply). Today only a merge
      or PR by button counts as a finished topic.
- [ ] Writer: a cache-aligned side call on the warm main session instead of a fresh session
      (research/14 §6.3), and a self-critique pass before the audit. Trigger: the writer's
      cost or its rewrite rate in real use.
- [ ] Roll-up loss over months (level-2 epochs are not built; stop at level 1 until measured).
- [ ] Re-cut by expected cost with P(warm) (principle 4): today a warm session re-cuts on one
      threshold (the harness's context count past 120K, digest or not; `context.md`).
- [ ] D762 follow-ups to `<your_words>`: (1) the rules eval with a real digest writer
      (today's rules eval uses one that never anchors a rule, the worst case) and on Codex;
      (2) a week where the person's lines pass the 16K cap, to see which rules yield; (3) the
      trimmed window again if a later eval shows long replies crowding the window. Trigger: a
      rule broken after a re-cut in real use, or a harness switch for the partner.
      threshold (the harness's context count past 120K, digest or not; `context.md`). D766's
      replay found the cost rule worth under a point on hel; run it again (`bun
      packages/partner/eval/cache-replay.ts <export>`) on a week of turns that carry
      `contextTokens` and `blocks`, and on a Claude Code home. Trigger: a week of logs after the
      release, or Q raised for a cheaper-reading model.
- [ ] Codex's cache after a long idle (D766): the thread kept it warm after 72 minutes once;
      if resumes past an hour come back cold, Codex needs a timed TTL instead of `thread`. Trigger:
      the next replay, read from its "resumed after idle" line.
- [ ] A fresh seed that shares its prefix with the last one (frozen digests first) could read
      from the provider's cache across a re-cut; none of hel's 48 fresh starts did. Trigger: the
      cost-model work.
- [x] D762 follow-ups (1) and (2): the rules eval with the real digest writer, on Codex, a rule
      at the end of a long message and a week past the cap (D768; head + tail lines, long
      lines yield first).
- [ ] `<your_words>` follow-ups (D768): (1) a rule in the middle of a message over 800
      characters is still cut (only its two ends are kept); measure it if a real channel shows one;
      (2) the cap at its real 16K with a real channel's months of lines (the eval scales the cap to
      3K with the cut); (3) the trimmed window again if a later eval shows long replies crowding
      the window. Trigger: a rule broken after a re-cut in real use, or a harness switch for the
      partner.
- [x] The partner's harness compactor bounded above the re-cut (Claude Code window + no idle or
      precomputed compaction; Codex token limit), the context size taken from the harness's own
      count and kept across a resume, and a re-cut with no digest (research/11 §7.3.7).
- [x] Bound pi's and DeepSeek Harness's own compactors for the partner (D177): DeepSeek Harness
      by its owned home's `compaction-basic.thresholdRatio` + `retainTokens` (live); pi by Ducter's
      re-cut at 120K (pi's own point is the window minus 16K).
- [ ] pi's own compactor as a second bound under the re-cut: an extension on
      `session_before_compact` that cancels in a partner session. Trigger: a pi model with a
      window under ~140K offered as the brain.
- [ ] D135 small windows on pi and DeepSeek Harness: pi has no per-session window or
      compaction flag (settings.json `compaction.reserveTokens` only; a project `.pi/settings.json`
      or an extension on `session_before_compact` could carry the save/re-inject). DeepSeek
      Harness tasks in a Ducter-owned home (memory off) get the compaction point (D177); a task in
      the user's own home keeps the user's. Trigger: a task on either runs long.
- [ ] D135 periodic re-verify of `design/harnesses.md`: `bun scripts/probe-harnesses.ts --strict`
      on each harness update (and in CI on a machine with them installed); widen `verified` only
      after the live checks behind each fact are re-run. Trigger: `ducter doctor`'s warning, or
      any probe drift.
- [ ] D135 live checks owed: a task that actually reaches 160K on Claude Code and on Codex
      (the save ask lands mid-turn, the PreCompact note shows in the summary, the brief comes
      back, Details counts it); OAR's mid-turn `usage` events carrying a fresh context reading
      (INFERRED; tests use fakes). Trigger: the next token budget for a long live run.
- [ ] A long-running live check that the harness never compacts the partner: count
      `partner_session` `harness_compacted` events in real use. Trigger: the first one seen.
- [ ] Read-fold and late fold (principle 5) are still not built.
- [ ] Meter the digest writer's cost (the eval records answer cost only).

## What you said comes back (D281, private research, 2026-11-16)

- [ ] **Live on the author's homes:** a week of real conversation with the morning note on; count
      (only counts) the lines kept, said, covered by a wait, let go, and muted. Trigger: due, D281 has shipped; a live week on the author's Mac and hel.
- [ ] **A held-out precision set** from the author's real conversation (his own lines, read with
      his yes, counts and verdicts only in git): the rules were tuned on the corpus they are scored
      on. Trigger: the first wrong "you said…" he reports, or the live week above.
- [ ] **A cheap model's pass over a turn** for phrasings the rules miss ("周五之前把报告交了", "别忘了…"
      said without 我), at most once a turn and only on lines with a day or time word. Trigger: the
      live week shows misses.
- [ ] **Pin the language when it is unset:** `zh()` follows the last message, so one English line
      flips the next morning note. Trigger: a mixed-language week on any home.
- [ ] **A trust number per kind** ("of what it said this month you acted on n"), from Go, 有用 and
      这类不用告诉我, under 今天看了什么. Trigger: the author asks how often it was right.
- [ ] **"Done" for a kept line:** a reply that says it was done ("交了") quietly drops what is still
      ahead. Trigger: a reminder said after it was done.

## The plan sheet and the aha moments (D388, private research, 2026-11-19)

- [ ] **The author runs `ducter proactive replay --days 3` on hel** and compares it with the other
      app's morning (private research, 2026-11-19 §1): which of the four moments it would have said, when, and what
      the cheapest model made of the weekly report (a `plan` fact or nothing). Trigger: due, D388 is on hel; the author's next look at proactive.
- [ ] **Look before saying, when a look can settle it:** run the web look for a contradiction's open
      time before the find is said, and say one complete message instead of two. Trigger: replays or
      live days where the follow-up comes within the hour of the find.
- [ ] **A notice Rule for the open question's web look** ("别替我上网查活动时间"), and the look's count
      in 今天看了什么. Trigger: the first person who asks why it searched, or the live week.
- [ ] **Their public posts as a source** (the other app named the author's own post about attending):
      only with a yes, only their own accounts. Trigger: a person connects a social account.
- [ ] **The replay over a longer look back** (`--deep`: the 60-day subjects into the ledger first), so
      a booking from weeks ago meets this week's mail. Trigger: a replay that misses a join the live
      engine makes.
- [ ] **The person's own words dated by when they said them:** in the replay their lines are copied
      in at the replay's time, so "周六" resolves from today, not from the day they said it. Trigger:
      a replay across a weekend.

## Your accounts and connected AI agents (promised as "coming soon" on the site)

The site, README and `docs/faq.md` say these are coming. Each needs the change loop (a design
note and a `Dn`) before it is built.
- [ ] **Accounts through OpenConnector** (https://github.com/oomol-lab/open-connector): Gmail,
      Google Calendar and others, with the runtime self-hosted where Ducter runs so provider
      credentials never reach a harness. Reads pass; any write that sends goes through the
      partner's Go like every other outbound. Needs a research report first (its credential
      boundary, action allow/block policy, MCP surface, license: modified Apache 2.0 that
      bars offering it as a hosted service, which embedding in Ducter is not). Trigger: the
      first user scenario that needs mail or calendar.
- [ ] **Proactive help (D165) and the accounts card (D166): the live trial**, `connectors.md`
      §1.1. Steps 1–9 are built and tested on fakes (2026-11-10). Owed: (10) a live trial on the
      author's oo with a scratch home (which action ids oo answers for calendar, GitHub and chat;
      a real morning; a Go task end to end); a live triage run on a private labeled set from the
      author's inbox (outside git, like research/15), scored with
      `packages/partner/eval/proactive/` to tune the cap and the per-kind bars; iOS's
      time-sensitive category for "now". Trigger: the author's go for a live trial.
- [ ] **D226 on hel, the first live week** (`connectors.md` §1.2, §5.1): after the release,
      read-only: `findings.json` exists and grows; `proactive.json` `month.tokens` moves and
      `backfill` reaches `done` for the oo source; no `triage:` warnings in the journal;
      今天看了什么 shows read > 0. Then decide with evidence whether the bar is too strict for the
      first days (在等你回 only for people and after 2 working days; a company mail that needs
      an answer, like dots' warranty example, never qualifies), with the triage eval
      (`packages/partner/eval/proactive/`) on a private labeled set. Also: the long look back reads
      at most 50 mails per account (one page); paging it is owed if the eval shows misses.
      Trigger: one week of hel running D226.
- [ ] **D243 live on hel** (private research, 2026-11-13 §7): counts only, after the release: how many of the
      ~114 daily notices pass `NOTICE_TERMS` and what they cost against `NOTICE_DAY_MAX`; that
      Codex's cheap model gives `service` and `billing` facts; the judge's keep rate under the new
      rubric; `clientZone` set by the app's hello. Trigger: due, D243 has shipped; the next live walk on hel.
- [ ] **D250 live** (counts only): on hel, whether the one line offering the morning note back was
      said and how it was answered; on a fresh scratch home, the first morning message on the
      default with the chips under it, and shots of both (web 390 zh/en, Mac). Bump `NOTES_REV`
      (engine.ts) only for a material change in what the notes can notice, with its own Dn.
      Trigger: due, D250 has shipped; the next live walk on hel.
- [ ] **Topics the person follows** (dots' "news on something you care about", private research, 2026-11-13): a
      product or a project they use, through Mem, so an announcement about it is a find. Trigger:
      D243 live and the author's labelled week.
- [ ] **Proactive judged per item, not by hand-written detectors** (D232 next): the cheap model
      says per item whether the person needs to know and by when; code keeps timing, caps and
      dedup, and the cross-source checks (a stay vs a flight). Only after a labelled week from the
      author ("should this have been said?") scored for precision of what is said and recall of
      what mattered, against today's detectors. Trigger: hel's first findings under D230–D232
      and the author's labelled week. D502 built the cross-source half in shadow (below).
- [ ] **Cross-source findings: the author's labelled week** (D502; D674 built the review
      card, the label store, `ducter proactive review` and the gate `promoteShadow` in code,
      `connectors.md` §4.4). Left: the author answers a real week (in the morning note's review
      or `ducter proactive review --label`), and the gate's answer on his home is read; retiring
      a detector once shadow covers its shape on two labelled weeks is reported but not acted on
      (its own Dn). Also owed: a held-out set of ledgers written by someone else (today's 21 were
      written with the prompt), a run on Codex's cheap model, an undo for 这类以后都别标 (today
      the stop stays; a later verdict on that item doesn't lift it), and a way to reopen the
      review after its line fades (today: next week's line, or the CLI). Trigger: seven days of
      `shadow_finds` on the author's home.
- [ ] **Mailbox and app-tile art** (D166): a clay mailbox per source colour at 640 (closed, lid
      up, grey) and the app tiles' clay base; marks per each brand's guidelines (D146's rule).
      Then the human comprehension test (with D65's). Trigger: the next art batch (D166 is decided).
- [ ] **oo's own read/write hint and action list** (D122, `connectors.md` §18.4). oo has no "list
      actions" and `connector schema` carries no read/write; OOMOL has both (its generated
      `oo-gmail` skill tags `[write]` / `[destructive]`). Ask OOMOL to expose them, then use
      them over the verb rule (keep the rule as the fallback). Trigger: the next oo release, or
      a conversation with OOMOL.
- [x] **OOMOL Hosted with a real key** (D158, research/44 §6). Done 2026-11-10 (D180): the
      console key works as Bearer at `/v1/mcp`; the tool list had been renamed (`connector_*`),
      so the catalog is now inferred from what its tools take; `/v1/apps` gives `id`, `alias`,
      `accountLabel`; search, read/write and a read on each Gmail account checked live.
- [ ] **A task loaded the user's own Claude skills** (`oo-gmail`) although the clean setup sets
      `userConfiguration: "exclude"`. oo is now signed out for every session (D122 (6)), but
      other user skills that act on accounts are still reachable. Check what OAR's exclude
      covers for skills and close it. Trigger: the next harness change.
- [ ] **Connections in the CLI** (`ducter accounts`, the oo tap and the address form) for a
      server with no app attached. Trigger: the first headless user who wants mail.
- [ ] **Partner eval cases for accounts**: share with a task in the same turn; a Go label in one
      language (the live trial got "存为草稿 / Save as draft", against D109); read message bodies
      before flagging, not only snippets. Trigger: the next eval round.
- [ ] **Nowledge Bridge live** (`design/bridge.md`): the live J1 round trip, then outbound
      (J4). Trigger: the account is enabled for Bridge.

## Calendars (D222, `design/calendar.md`, research/65)

- [ ] **One real Go per change, on a test calendar of the author's** (create with a guest who is
  the author's other address, move, answer an invitation, cancel), through oo: that the staged
  input runs as built, the card settles with its link, and whether `online` gives a Meet link
  (oo exposes no `conferenceDataVersion`). Trigger: the author back and willing; never on a
  real meeting.
- [ ] **Outlook calendars** through oo's `outlook_calendar` (`list_calendar_view`, `list_events`,
  `create_event`): the same merged day and cards. Trigger: someone with Outlook connected in oo.
- [ ] **Recurring events:** "every week from now on" for a move or a cancel (today one occurrence).
  Trigger: the first ask for it.
- [ ] **A guest's zone without being told:** from Mem (where Lina lives) or the guest's own
  calendar settings when shared. Trigger: a wrong-zone proposal seen in use.
- [ ] **Comprehension test** of the day card and the change card with naive raters (LLM proxies
  first), with the next prototype review.
- [ ] **The calendar in the iOS widget / Lock Screen** ("next: 14:00 Design sync"). Trigger:
  the widget work.
- [ ] **Re-check D223 on hel** after the next release: the day card and one change card through
  OOMOL Hosted with both accounts (no `app service does not match` in the Log). Trigger: due, D223 has shipped; the next live walk on hel.
- [ ] **The chat watcher's input on OOMOL Hosted** (D223 (3)): it now reaches
  `slack.search_messages`, whose schema takes `query` and `count` only (no `after`, `limit`;
  `additionalProperties: false`), so the look likely fails as invalid input; Discord has none of
  the three actions there. Fit the input per action from its guide. Trigger: D223 on hel.

## Pictures and files, phases 2 and 3 (D206, `design/media.md`)

- [ ] **D286 on the Mac: a video's frame and a sound's waveform in their cards** (they play in the viewer
      since D1195). Trigger: the author misses them in the conversation. The Windows app's player
      (Media Foundation) is untried on a real computer.
- [ ] **D1194: a message queued behind a running turn when Ducter restarts, whose agent then can't start,**
      stays under "Not seen yet" beside the task's failure card: nobody can say whether the agent had it.
      Trigger: seen once in the Log.
- [ ] **D286 on real devices:** the strip, pinch and drag-down on the author's iPhone and Pixel
      Fold; a light haptic when a picture lands (`haptic("light")` exists). Trigger: the next
      phone build.

- [x] **Phase 2: files and PDFs from the user.** Built by D259: one button, the same tray, the file
      card in the message, the partner's line with its path (a short text whole), a task's line
      with its path, a worker gets the bytes.
- [ ] **A sent PDF as a model's own document input** (OAR, where the runtime takes documents), and
      **PDF text on the home** for a partner or agent with no PDF reader (Codex, pi, DSH on a machine
      without one). Trigger: the first sent PDF a partner couldn't read (D259).
- [x] **The composer's picture mark for pictures and files** (D259 kept the picture mark; the label
      says both). Done by D273: the drawn paperclip, by the author's call, with the candidate table in D273.
- [ ] **D273's attach mark, a comprehension check:** naive raters (LLM proxies first) shown the composer at
      18–20 pt, asked "what does this button do?". Trigger: the next composer change, or a person who
      misses it.
- [ ] **Try D259 for real:** a PDF and a 40 MB deck from a real iPhone and Android over the
      tunnel, a real partner (haiku) answering from a sent PDF and a long log. Trigger: due, D259 has shipped; the next live walk with a picture sent.
- [x] **Phase 2: a share sheet into Ducter.** Built by D537 as one sheet that sends (not the
      conversation with a tray): media.md "Sharing into Ducter".
- [ ] **D537 on real phones.** The extension opened from Safari, Photos, Files, WeChat and X on a
      real iPhone (and from another app's share sheet in the Simulator, never driven here); the
      Android sheet on a real phone from a real app (the emulator was driven with intents and the
      app's own FileProvider); a 40 MB PDF over the tunnel; the outbox across a home restart. Trigger: the first TestFlight build with D537.
- [ ] **D537's App Groups capability.** The release's export signs `group.<app id>` on the app and
      `<app id>.share`; if automatic signing doesn't register the group, add it once by hand
      (release/ios.md). Trigger: due, D537 has shipped; the next TestFlight job.
- [ ] **D537: say a waiting share in the app.** A share in the outbox is said only by the sheet; the
      conversation could show it as "will send" until it lands. Trigger: a person asking where a
      share went.
- [ ] **Phase 3: video.** Send and view; the model sees ~6 frames taken on the sending device.
      Trigger: the first screen recording a task should look at.
- [ ] **Phase 3: reply to a message** (quote one message or picture), and **link previews**.
      Trigger: two conversations a week where "that one" is ambiguous / a pasted link reads as noise.
- [ ] **A routine's pictures.** A New task scheduled for later keeps its words only. Trigger: the
      first scheduled task that needs a picture.
- [ ] **Office files drawn (D239).** docx/xlsx unzipped and drawn in the viewer.
      Trigger: a task hands over a spreadsheet or a document a person wants to read on the phone.
      (PDF pages, expiring keys and find were built by D242.)
- [ ] **Find in a PDF, and a PDF's CJK fonts on the web (D242).** pdf.js's text layer for find;
      its CMaps and standard fonts (about 1.5 MB more) for a PDF that names a CJK font without
      embedding it. Trigger: a PDF report whose words come out as boxes, or a person asking to find
      in one.
- [ ] **Find inside a laid-out report on the Mac (D242).** MyGo's Markdown view has no ranges to
      mark, so the Mac finds in the text. Trigger: MyGo gains marks or a find hook in
      `markdown.View`.
- [ ] **Drop pre-D242 media keys (D242).** The 7-day grace ends by itself; remove the legacy path
      in `media.ts` `verify` once every home has run D242 for a week (the release after next).
- [ ] **Media housekeeping.** The store keeps everything; a sweep of pictures no event references
      for 90 days. Trigger: the media folder passes 2 GB on any home.
- [ ] **Mac viewer: pinch and grow-from-tile.** The Mac opens with a scale and fade and zooms by
      double-click only; HEIC from Finder is skipped (Go reads none). Trigger: the author's review.
- [ ] **Pictures shown in place in a task's words (D1136).** `![…](./shot.png)` opens in the viewer
      from its words; it isn't drawn between them. Trigger: the author asks to see them inline.
- [ ] **Links between files in the viewer (D1136).** A relative link inside a Markdown file shows its
      words and address: the viewer holds a copy without its folder. Trigger: a report in several
      files the author reads one after another.
- [ ] **A PDF drawn larger when filled (D567).** 铺满 gives a PDF the window but its pages keep
      the reading width (41.25 rem / 720 pt). Trigger: someone fills a PDF to read small print.
- [ ] **A CSV cell longer than its column on the Mac (D567).** The Mac's table file draws one line
      per row (rows built only in view) and cuts a long cell; the web wraps it. Trigger: a table
      file whose cells are sentences.

## Folders that aren't repos (D142)

- [ ] **Live run with a model** (owed: skipped for the token budget). A scratch Ducter, a cheap
      model, a scratch folder of fake invoices sorted into month folders, then Undo from the app
      and from `ducter undo`. The flow is proven with temp folders and a scripted harness
      (`packages/runner/demo-folder.ts`). Trigger: the next budget window.
- [ ] **Claude Code: keep writes inside the folder.** Under bypass nothing holds it there; try
      Claude Code's own sandbox (`--settings` with `sandbox.enabled`) for Bash and check it in a
      live run (the experiment was not allowed this session). Trigger: a report of a task writing
      outside its folder, or the live run above.
- [ ] **More than 10 deletes at once, after the fact.** Today asked in the brief only. Detect it
      at the turn end against the copy and offer the deleted files back in one card. Trigger: a
      task deletes many files without asking.
- [ ] **The proof line under a folder result** still counts `file` evidence ("改了 1 个文件") next
      to the Changes sentence; show the folder's own count there. Trigger: next pass on results.
- [ ] **Linux check:** reflink on btrfs/xfs and the network/external mount detection were
      written from the mount table, not run on Linux. Trigger: the first Linux server user.

## Folders anywhere and GitHub sign-in (D272, research/87)

- Seen live: `2026-12-06-add-folder.json` (pass, linux, Ducter 0.1.185)
- [ ] **A live GitHub sign-in.** Only a fake gh has run the flow. Run 在 {computer} 上登录 GitHub
      once against a scratch Linux server with a throwaway GitHub account (never this Mac's own
      gh), check the code and link reach the phone, `gh auth setup-git` lands in its git config,
      and a private clone then works; also `ducter git login` over SSH. Trigger: the next server
      session, or the first report of a sign-in that doesn't finish.
- [ ] **Sandboxed task environments.** `taskCredentials({kind: "sandbox"})` exists and is tested,
      not wired: no sandbox runs tasks yet. When one does: mint a token scoped to the task's repo
      (a GitHub App installation token or a fine-grained key the person approves, never the
      person's own gh token copied in), pass it through the sandbox's starter, mount nothing of
      `$HOME`, make sure gh is inside, and expire the token with the task. SSH-only remotes need
      an agent forwarded per task or are refused there. Trigger: the first sandbox (container or
      separate user) for tasks.
- [ ] **Install gh in one tap.** Today the no-gh line says what to run (`brew install gh`,
      `sudo apt install gh`). Default: a D225-style step on the home that uses the first route
      present without sudo (Homebrew; the GitHub release tarball into `~/.local/bin`). Trigger:
      a second person meets the no-gh line.
- [ ] **GitHub Enterprise and other hosts.** Only github.com is offered; GitLab and the rest keep
      "sign in to git on {computer}". Trigger: the first person whose repositories live elsewhere.
- [x] **A typed path outside the home folder** in Choose a folder on {computer}. Done by D455: a
      path typed in the browser's field lists that folder; outside ~ only where the computer sets
      DUCTER_FOLDER_ROOTS (set there, never by the home).
- [ ] **D455 follow-ups.** (a) The project column shows from two projects (lensOn): a first
      project is added from New task. Default: show the column's ＋ 添加文件夹 alone with one
      project. Trigger: a fresh user who looks for it on On hand. (b) Setting the roots from
      Settings › Where it runs instead of an environment variable. Trigger: the first person who
      asks for it without a shell. (c) A live run against hel and a worker Mac. Check: `ducter check run add-folder` on hel with a worker awake.
- [ ] **Sign in from Devices too.** Today the sign-in lives in New task's clone field and the
      CLI; a push or draft PR that finds no sign-in names them. Default: the computer's card in
      Devices shows its GitHub line with the same button. Trigger: a push failing for sign-in
      more than once.
- [ ] **A computer's new plain folders on other clients.** A computer's projects listed by
      `repos` are its git repos in `projects/`; a new plain folder is listed because it was
      added (projects.json). Trigger: a folder made on one home not showing after a reinstall.

## Autofill (D191, `design/autofill.md`)

- [ ] **The author's review of D191** (draft): the three stores, never storing the security code,
      no reveal, OK per site, the Pay card. Trigger: the author's next session.
- [x] **A real errand, once** (2026-11-11, a scratch home; shots `.shots/autofill-live/`): a saved
      sign-in on practicetestautomation.com, a home address into httpbin.org's form, and Stripe's
      test-mode Checkout paid with the test Visa after the Pay card, each after its card was answered
      over the client protocol. No secret in the Log, the transcripts or any tool answer. Fixed on the
      way: a one-computer home refused browser places; the sidecar chose before the brief was logged
      (a saved handle didn't get Ducter's browser); two OK cards for one sign-in; fills into a
      re-rendered field; Stripe's 0x0 payment-method buttons; no way to choose a select.
- [x] **Card fields in a cross-origin iframe** (D1186): read, and filled after a Go whose card names the frame's site, on the page
      around them. A real embedded card form is still owed (below, "Another site's frame on a real site").
- [ ] **Say the result of a payment the page shows only as an icon** (Stripe's green check): read the
      button's state or aria, or a screenshot to the user. Trigger: a task reports "not sure" after Go.
- [ ] **Screenshots of a page that echoes a filled value** show it in clear (httpbin's echo of the
      address): the dots only cover filled fields. Keep screenshots from the model, or mask echoed
      values before saving. Trigger: the review of D191.
- [ ] **A model's own payment question beside the Pay card** (sonnet asked with `report_to_main` in the
      same turn; its done was held until that was answered too). Trigger: it happens again in the eval.
- [ ] **A card's postcode isn't scrubbed** from reads (only values of 6+ characters are, and postcodes
      aren't listed). Trigger: the review of D191.
- [ ] **Clay art for Passwords & cards** (Autofill) through the metaphor process (it borrows the 上网 clay today).
      Trigger: the review of the Settings shots.
- [ ] **Face ID / Touch ID on the Pay card** (the iPhone shell's existing unlock; LocalAuthentication
      in the Mac app). Trigger: the first real payment.
- [ ] **The live view's "fill from saved"** plugs into `FillSeam` (`packages/core/src/saved/fill.ts`)
      when the takeover work lands; the owner taps a field, then a saved thing.
- [ ] **从 1Password 用, phase 2** (`autofill.md` §6b): the person's own 1Password on their Mac, if `op` can ask from
      Ducter's process. Phase 1 held with a real account on Linux (#895, 2026-12-28); a Mac and a page with six code
      boxes are still untried. Trigger: somebody asks for it.
- [ ] **A task with a shell on the home can reach what is saved there** (D1156's review): it runs as the same user as Ducter,
      so the store's key file, or the token in a running `op`'s environment, is within its reach; cards and hand-saved
      sign-ins the same. Today: said on the screen, and a small vault advised. What would close it: tasks under a user of their own, or the store and
      `op` behind a separate helper that only the home can ask. Trigger: before the experimental mark comes off, or the first home shared by several people.
- [ ] **1Password for Agents / Bitwarden by reference** (private research, 2026-11-11) §5: 1Password's agent programme is
      partner-only; Bitwarden Agent Access SDK is alpha). Trigger: a public path for self-hosted agents.
- [ ] **Single-use cards** (Stripe Link agent wallet via `link-cli --output-file`, Privacy.com) behind
      the same Pay card, US/Canada. Trigger: a user outside the owner's-card path asks.
- [ ] **Codes from a connected mailbox** with per-account consent and a Muse-like filter. Trigger: 3-D
      Secure by SMS/email shows up as the common blocker.
- [ ] **Filling on a worker's browser** sends the value over the worker socket (the owner's own
      computer); say it on the Passwords & cards page, or fill on the home only. Trigger: the review.
- [ ] **The author's review of D233** (keys a task asks for): the card's words, Remember as the
      default, the per-task key file, what is and isn't guaranteed. Trigger: the author's next session.
- [ ] **A key for a task on a worker** (D233 (7)): write the task's key file on the worker over its
      link (0600, removed when the task ends, rewritten when the worker comes back), and say on the
      card which computer gets it. Trigger: the first task that must run on a worker and needs a key.
- [ ] **ask_for_key live, once per harness** (Claude Code, Codex, pi): the task loads the file in
      the command, ends its turn when told, and resumes from the message; check Codex's 60 s limit
      holds and pi's real one. Trigger: before D233 leaves draft.
- [ ] **A task's own transcript keeps what its command printed** (the harness's session file, e.g.
      `~/.claude/projects`), key included if printed: scrub the harness transcripts Ducter keeps, or
      wrap commands that load the key file to mask their output. Trigger: a key seen in a transcript.
- [ ] **The partner and keys** (D233): the persona doesn't yet say "a task asks for a key itself;
      never ask the user to paste one into the chat" (it needs the D175 eval). Trigger: the partner asks
      for a key in words in a live session.

## Browser places (W5)

`packages/runner/src/browser.ts` attaches cua-driver directly (D47). Verified live on 0.44.0
(`design/onboarding.md`, "The browser, first time").

- [ ] **env-gate MCP proxy:** untrusted-content framing, domain policy, submit/pay as intents
      (today the rule lives only in the task brief). First slice done: 10 allowed cua tools,
      Claude Code's own built-ins less Agent and Workflow (D240; first Bash/Read/Write/ToolSearch),
      no user Claude config (W5-2; HN lookup 332k → 140k input tokens before D240).
- [x] **Hostile pages and the Log.** A browser task's `log_search` / `log_read` reach only its
      own stream (D62); other tasks reach their own stream, their person's conversation and
      that person's other tasks, never another person's (`packages/core/src/tools.ts`,
      `packages/core/test/log-reach.test.ts`).
- [ ] Sign-in handoff: the driver ends an idle browser session after 300 s (SIGKILL; verified
      live), so a slow sign-in while the task waits on needs_input loses the window. The
      env-gate proxy can keep the session alive while the task waits.
- [ ] Cookie durability depends on Ducter's clean quit (CDP `Browser.close` on
      done/failed/drop). A crash, or a task that calls `end_session` anyway, can still lose
      sign-ins from the last ~30 s.
- [ ] Profile exclusivity in the runner: a second browser task for the same persona waits
      (today the driver refuses and the task reports blocked).
- [ ] Supervise Ducter's cua-driver daemon: if it dies mid-task, `mcp --socket` relaunches it
      without `CUA_DRIVER_BROWSER_PROFILE_ROOT`, so the profile would land in the driver's
      default root. Ducter also leaves its daemon running after it exits.
- [ ] Browser sidecars are not restarted when a browser task is recovered after a restart.
- [ ] Snapshots carry no link targets (href); tasks fall back to page URLs or fetching public
      HTML. Ask cua for hrefs in `semantic_v2`, or read them through the env-gate.
- [ ] Browser identity (W5-1, D62): built. Still needed: the client
      renders the status line with a Show action; someone checks the Dock tile with the Dock
      visible; in a `bun build --compile` binary the avatar file is not bundled, so there is no
      Dock tile.
- [ ] Find what triggers macOS's "CuaDriver was prevented from modifying apps" notification.
- [ ] **Server browser, real-server checks (D151).** Built and tested on a Mac with Chrome for
      Testing 157 (`DUCTER_TEST_CHROME`): tools, blind, live view, sign-out, persistence. Still
      to run on Hetzner Ubuntu 24.04: the install as root and as a user (the t64 names, the
      `sudo` line), `--no-sandbox` as root, a live view from the phone through `ducter domain`'s
      HTTPS, a real sign-in with 2FA, and how often a datacenter IP meets CAPTCHAs or "this
      browser may not be secure". Trigger: v0.0.4 on the author's server.
- [ ] **Server browser, later (D151):** Xvfb + headed Chrome when a site refuses headless;
      a pending live view that survives a socket reconnect; a Codex Computer Use brief that
      isn't appended on Linux for non-browser places; Chrome updates (re-run the install when
      CfT Stable moves); browser places on a worker. Trigger: the first such report.
- [ ] **The Mac's own browser through an Exit (D840).** cua-driver starts Chrome on a Mac and
      takes no Chrome flags, so 出口 / Exit is one line there ("gets an Exit later"). It needs
      cua-driver to pass a proxy/PAC and the WebRTC policy, or a launch route of Ducter's own on
      the Mac, and the same CDP auth answer. Trigger: a Mac user's site refuses the address
      (already on a home line, so low), or cua-driver offering launch flags.
- [ ] **The partner offers an Exit once when a site refuses the server's address (D840, issue
      #433).** After a browser task reports a sign-in blocked by a "confirm it's you" check or a
      datacenter-address refusal, the partner says one line with **设置出口 / Set up an Exit**,
      the same once-ever rule as the Mem recommendation; nothing is changed by itself and no
      proxy is ever suggested from a page's words. Trigger: the Exit setting has been used once
      in the field, so the ask has a real default to point at.
- [ ] **Native browser, live checks (D130).** Native is the default and unit-tested with fakes;
      what is still unseen live: (1) a Claude in Chrome run with the extension connected to
      Claude Code (HN lookup, then a sign-in handoff), and the in-place move to cua-driver on a
      real "not connected"; (2) Codex's browser tools with Ducter started under the desktop app
      (access host passed through), in the in-app browser only; (3) whether a socket-only Claude
      in Chrome connection shows in `list_connected_browsers`. Computer Use stays out of live
      tests (rule).
- [ ] **Restrict Codex Computer Use to the browser surface when the access host is there.**
      `-c plugins.unified-computer-use@openai-bundled.mcp_servers.cua_repl.env.CUA_REPL_ENABLED_SURFACES="browser"`
      would make app-level keystrokes impossible in a browser place; the `mcp_servers.<name>.enabled`
      path is verified, the `env` one is not (it might replace the server's whole env and break
      it). Trigger: the first live run of (2) above.
- [ ] **A clean setup for DeepSeek Harness browser tasks.** Owned homes are per setup now
      (`<dataDir>/harness/dsh/<hash>`, D177), so a browser task no longer overwrites the partner's;
      set the clean setup in runner `withBrowser`. Trigger: the first DeepSeek Harness browser task.

## The device card as a character sheet (D161, `design/ui-devices-card.md`)

Built 2026-11-10 on both clients (§12). Still open:

- [ ] **Learned rules on Settings › 伙伴** with **你换过两次以后定的** and **不要这条** (D161 (9)).
      Trigger: the first rule the partner learns from two switches.
- [ ] **Owed design:** a dedicated small clay object for 替 {home} 做事 (today the home's own
      clay); Pebble dark on the phone's sheet; a device with five or more agents (the tray wraps
      today); the comprehension check of the chips with naive raters (LLM proxies first).
      Trigger: the next design pass on Devices.
- [ ] **The phone's chips for another computer**: 上网 and 用电脑 toggle from the phone, but 从外面连
      (a pairing code) and 替 {home} 做事 (a LaunchAgent on that Mac) only explain themselves there.
      Trigger: pairing from the phone.
- [ ] **A phone's 通知 chip on the Mac's card** needs the home to know each phone's notification
      state. Trigger: the protocol carries it.
- [ ] **The shared-controls guard on the rest of the phone client** (`views.tsx` still has its own
      `qlink` and form buttons): move them into `controls.tsx` and widen `test/controls.test.ts`.
      Trigger: the next settings or task-page change on the phone.

## Where a task runs (D157, `design/where.md`)

D157 was decided 2026-11-10; the build runs in `where.md` §13's order (step 1 unblocks the Mac worker).

Built 2026-11-10 (`where.md` §16): browser places on a worker (native, cua-driver, Ducter's own
browser driven over the worker socket, the live view through it); 上网 and `alwaysOn` per
computer; the one ranking with needs and one reason; a task waiting for its computer and the ask;
the where line on both clients; Switch who does it with the island strip and the move; New task's
computer part; 我要合电脑了; the parcel's Lands / Waits / Moves. Still open:

- [ ] **Live check on hel + the MacBook** (the build is tested with fakes only): a browser task on
      the MacBook in the user's Chrome, Ducter's own browser on a Linux worker with a real sign-in
      through the live view, a move of a repo task with a real push. Trigger: the author's next run
      with the Mac switched on.
- [ ] **Partner eval scenarios W1–W6** (zh/en) for `task_open needs` and the ack naming where only
      when it waits or uses the user's Chrome. Trigger: the next partner eval run.
- [ ] **The Mac's own sleep notice as the closing trigger** (NSWorkspace willSleep): the worker is
      the `ducter worker` process, the app has no sleep observer, and nothing sends `{t:"sleep"}`
      today, so "asleep" is never reported (a lid close reads as 连不上). Trigger: the first real
      lid close with work on the Mac; build a willSleep observer in the app that tells its worker.
- [ ] **`alwaysOn` for a Mac on power** (a power assertion while plugged in, A3): today a laptop
      always counts as sleeping. Trigger: a plugged-in laptop used as the always-on computer.
- [ ] **A repo on two computers** gets New task's computer part too (`where.md` §6.3; today only
      No folder has it), and continuity (its worktree or uncommitted changes) as a ranking step
      with a real signal. Trigger: the first repo cloned on both hel and the Mac.
- [ ] **A worker's Signed-in sites** in Settings (the ranking already reads them from the home's
      `@<device>:<profile>.sites.json`). Trigger: the first sign-in through a worker's live view.
- [ ] **A task waiting for its computer across a home restart** is recovered as parked, not as
      waiting. Trigger: the first restart with such a task.
- [ ] **Evidence screenshots of Ducter's own browser on a worker** are saved on the home, where the
      task on the worker can't read them. Trigger: a task that needs to look at its own screenshot.
- [ ] **Comprehension check** of Lands and Moves with D81's owed human test of the stage.
- [ ] **D202: Claude Code's pinned model versions** (claude-opus-4-8, claude-sonnet-4-6, …) in New
      task's Model row (today its named models only: opus, fable, sonnet, haiku), behind a **更多 /
      More**. Trigger: the first time the user wants an older model for a task.
- [ ] **D202: live check** of Model and Effort on hel + the Mac (a worker on this build answers
      `models`; an older one leaves the card on the tier table), and Claude Code's `get_settings`
      read-back refusing an effort its settings clamp (the task then fails to start, with OAR's
      line). Trigger: the author's next run with the Mac switched on.
- [ ] **D1144: an effort for the new agent before the move** (the card shows the model there, not
      its levels; the effort is set after it has moved). Trigger: the first ask to switch to a
      deeper effort in the same move.
- [ ] **D203, D204: live check** on hel + the Mac (a worker on this build answers `repos`, `browse`
      and `clone`; an older one shows "needs an update" on both cards), and a real clone from the
      phone onto the Mac (a private GitHub repo over https with the Mac's keychain, and over ssh with
      its agent): only faked git so far. Trigger: the author's next run with the Mac switched on.
- [x] **D204: the Ducter folder in Settings** — built in D611: a rule row on each computer's
      Where it runs (web and Mac), macOS's `~/Ducter` one-tap rename, a picker or a path field, the
      move with worktree repair and `folder_moved`; `DUCTER_FOLDER` stays read-only there.
- [ ] **D204: clone progress** (git's own percentage in the field, from `--progress` on stderr,
      relayed by the worker). Today: a spinner and "a big repository takes a few minutes".
      Trigger: a clone that someone abandons because it looked stuck.
- [ ] **D204: plain folders in `~/ducter/projects`** (not git repos) are not listed; list them as
      folder places. Trigger: the first person who puts one there and expects it.

## Wide screens: the whole screen (D184)

- [ ] **Run it in the iPad simulator and on a real fold**: the arrows, ⌘2 from the iPad's menu
      (twice), Esc on a hardware keyboard, the morph on WebKit (iPadOS 18+ has view transitions),
      and the book fold on the emulator's Pixel 9 Pro Fold (841 × 701). Trigger: the next iPad or
      Android build.
- [ ] **The opened task's own parts, web vs Mac**: the whole-screen task uses the web's task page
      (D152) under the Mac's crumbs; its head (meta line wrapping, the outcome block) still differs
      from the Mac's in places. Converge part by part. Trigger: the next change to either task page.
- [ ] **A tabletop's whole screen**: today neither level takes it on a tabletop. If wanted: Needs
      you above the fold, the other lanes below. Trigger: someone uses a fold that way.

## Devices stage: the Isles (D81)

- [ ] Human comprehension test of the Isles scene (owed since D65; research/33 used LLM proxy
      raters only). Pass bar: 80% on where Ducter lives, what a bridge means, work running, can't
      reach, and where a new device goes. Trigger: before v1 is called done.
- [ ] Reduced motion checked on the native window with the system setting on (verified in the
      headless renderer only; this machine's setting was left alone). Trigger: the next design QA.
- [ ] "Shared by N devices" from the AI agent itself, per account (D82). Trigger: an AI agent
      reports its account or allowance.
- [ ] One small mark on the AI agent Ducter thinks with (a separate proposal); the token has
      room for it. Trigger: that proposal is decided.

## Screens a task drives (D248, `design/computer-use.md` §7–8, research/82)

- [ ] **Teach by showing** (做给它看 → a draft 技能): a recorder of the person's inputs in their turn
      on Ducter's phone (labels only, password fields never), a model pass that writes the steps,
      the skills page, 试一次 / 留着 / 定期做. Trigger: the skills page exists, or the author asks.
- [ ] **A reminder after about 4 hours waiting on the person** (private research, 2026-11-13 §8.6): Ducter has no
      reminder for an open card. Decide with the attention forecast and push, once. Trigger: the
      attention forecast's next change.
- [ ] **The dozing phone as clay raster art** (`design/art/assets/prompts/phone_asleep.md`, in
      `batch.json`): the image provider didn't answer on 2026-11-13; a drawn SVG ships meanwhile.
      Trigger: the art pipeline's next run.
- [ ] **D248 on Ducter's browser:** the held frame and fade, the turn that waits for the step and
      what it did for D190's live view (it already never starts the browser). Trigger: the next
      browser live-view change.
- [ ] **用电脑's 它做了什么** (its steps note only the app today) and a live view for a worker Mac,
      under D248's rules. Trigger: the first worker-Mac 用电脑 task on the author's machines.
- [ ] Human raters for research/82 §4 (LLM proxies only so far).

## Art assets: production export

- [ ] Export WebP at 1×/2×/3× per the size each asset is used at in the clients. Commit only
      final exports from here on (D64).
- [ ] Re-cut any regenerated asset with the same tool, and check it on a dark tile.

## Storage: adopt HawDB (after the Bun/Node binding)

v1 stores the Log on SQLite behind an append-log port (principle 19). The port is shaped like
HawDB `strict_append`: partition, gapless commit sequence, cursor reads. Once the items below
land in HawDB, the self-hosted control plane moves to HawDB. Cloudflare keeps Durable Object
SQLite until HawDB has persistent WASM. See `research/09-hawdb-evaluation.md`.

- [x] HawDB Bun binding: `@nowledge/hawdb-bun` (0.34.0 on npm, 2026-11-16; Bun FFI over the C ABI,
      Cypher and SQL, transactions). The switch waits (the author, 2026-11-16: "等 hawdb 稳定再切"):
      HawDB's on-disk format carried no compatibility promise then. It does since; measured on
      0.58 (research/342, 2026-12-30) it is still not yet: 11 s and 2 GB to open, a core kept busy on a
      trickle of events, deletes refused. Trigger: the gates in research/342's Implications (three
      fixes released, then a month of writing the agents' steps to both). Then: a `DUCTER_STORE=hawdb` spike running the whole suite, and the items below checked
- [ ] Before that, what SQLite gives now (research/342): search tables that keep no second copy of the
      words, and words indexed in groups. Half the disk and half the bytes written, measured. Matching
      inside a Latin word is what most of the rest costs: the author's call.
- [ ] Declarative FTS index on SQL / append tables
- [ ] Multi-key reads on append tables (per-window and per-persona-since-cursor without a dual
      write)
- [ ] Public, resumable change-feed subscription (client sync)
- [ ] Later: persistent WASM storage or `hawdb serve`; 1.0 format stability

## Runtime: no JS runtime at all (later)

The runner ships today as one compiled binary (`bun build --compile`; Node SEA is the CI
fallback). A runner with no JS runtime at all means porting OAR's drivers to Go behind
`HarnessPort`: Claude + Codex + shared core is ~10–12k LOC, about 6–10 engineer-weeks. Do it
Codex first, once OAR is near 1.0. See `research/17`.

- [ ] Spike: run `@botiverse/oar/observe` (no `node:` imports) inside the MyGo client on
      moejs, with a `randomUUID` shim, for client-side read models
- [ ] Evaluate moejs as the client plugin host (cf. MyGo Music / mygo-plugin)

## Release and CI (`design/release/README.md`)

- [ ] **The E2E rig in CI (D172, `scripts/e2e/linux.ts`).** It runs on a Mac with colima today.
      Next: a forced-rollback release (a binary that fails `/health`) in the same run; the Mac
      app's own update (a signed DMG through `DUCTER_UPDATE_FEED`); the phone client in a
      headless browser against the same VM; an x64 VM (qemu) for the x64 tarball. Trigger: the
      next release that touches update or the live view.

- [ ] **The notification relay live (D159, `design/release/push-relay.md`).** Built and tested
      with a fake APNs and a fake relay only; nothing is deployed. Open: the APNs key and the
      relay's environment in Vercel; `GET https://ducter.ai/api/push/health` says `ok: true,
      store: "kv"` (confirms Vercel builds `apps/site/api/` next to the Astro preset); the first
      tagged release signs `DucterNotify` (`co.nowledge.ducter.ios.notify`) through CI; on a real
      iPhone a decision arrives with its words and Go / Hold / Reply, and "Ducter needs you" shows
      when the key is missing. Trigger: the author's steps in `push-relay.md`.
- [ ] **Relay hardening, later (D159):** App Attest on register so only the genuine app can get
      a handle; rotating the handle encryption key with a key id; a per-home budget once homes
      identify themselves to the relay. Trigger: abuse seen in the relay's 429s, or the App Store
      release.
- [ ] **Notifications in the Android app (D181 (4)), without Google as a requirement:**
      UnifiedPush. The app registers with a distributor (ntfy, or an embedded FCM distributor
      only where Play services exist), gets an endpoint, makes the p256dh/auth keys, and hands the
      page a standard Web Push subscription; the home's existing Web Push sender serves it once
      `isPushEndpoint` accepts endpoints the paired app vouches for (keep the SSRF guard: https,
      no private addresses, per-device). The app shows the notification with Go / Hold from the
      decrypted payload (the shape `sw.ts` uses). Was: an FCM relay in the push function (D159's
      shape), which would make Play services and a Firebase project a requirement. Trigger: the
      Android app in users' hands (0.0.10) and the first ask for notifications.
- [ ] **Android app, before it ships (D181):** the release keystore, its four secrets and the
      `ANDROID_CERT_SHA256` variable (`design/release/android.md`); Android developer verification
      of `co.nowledge.ducter.android`; install and update on a real phone and on a Chinese ROM
      (Xiaomi asks on every update); one update between two release-key builds; the QR scanner
      with a real camera. Trigger: tagging 0.0.10.
- [ ] **Android app, later:** a share target (send a link or text to the partner); a
      download link on the website once the first APK is out. Trigger: the author's ask. (The
      page's Settings showing this app's version with 检查更新 is built, D342.)
- [ ] **D342 live check on the author's Android phone** (built with unit tests only). Install the
      release before the one carrying D342 and update to the D342 build by hand first. Then, when
      the next release is out: (1) open the app; the card offers it. (2) Tap **更新**, and while it
      reads 在下载 turn on airplane mode: within about 20 s the card says **没能更新到 {v}** with
      the download sentence, **再试一次**, **以后再说** and **在浏览器里下载**. (3) Airplane mode
      off, **再试一次**: it downloads and installs. Repeat (2), then tap **以后再说**, swipe Ducter
      away and open it again: the offer comes back at once. (4) Repeat (2), tap **在浏览器里下载**:
      the browser opens ducter.ai/download at Android; the APK from there installs over the app and
      the conversation is still there. (5) Settings › 这台手机: **这个 App**, **版本 {v}**,
      **检查更新**; tap it: the card says 在检查… then 已经是最新的 (or offers). The same row on this
      phone's card in 你的设备. (6) On the offer, **以后再说**, reopen: no card (3 days). Trigger:
      due, D342 has shipped; the next Android update walk.

- [ ] First tagged release end to end (notarized DMG, Linux tarballs, TestFlight). Trigger: the
      author's checklist at the top of `design/release/README.md` is done.
- [x] One Bun for everything: 1.4.4 for CI, the web bundle and the CLI (build:web fetches it
      with npx when the Mac has another).
- [x] Intel Mac DMG (`Ducter-<v>-x64.dmg`, cross-compiled in the `macos` job; D688). The
      arm64 names are unchanged. Trigger: someone asks for Intel (built 2026-11-29).
- [ ] Ducter's own Android phone on an Intel Mac: the x86_64 emulator and an `android-36
      google_apis_playstore` x86_64 system image, and an AVD with `abi.type=x86_64`. Trigger: an
      Intel Mac owner asks for **Use a phone**. Until then the app says it is Apple silicon only.
- [ ] CI on GitHub: the first run (2026-11-09) failed on machine-dependent tests only (git
      identity, installed harnesses), now fixed and reproduced on the Mac with a clean env
      (`design/release/README.md`, "Tests are hermetic"). The second found the Go job can't run
      on Linux (the views' text measures differently; plutil is macOS-only), so it runs on
      macos-15. Close once a GitHub run is green.

## App lifecycle (D72)

- [x] **Settings rows** for updates (the status line, 退出时自动更新, 现在检查) and for 彻底移除
      (built: Updates and about's status, Check now and the night's updates; Where it runs' Remove
      Ducter with its plan; closed by D307's walk)
      Ducter (the page with Removes / Keeps, the two options, the typed confirmation), on the API
      in `apps/desktop/internal/update` and `internal/local/lifecycle.go`. Trigger: the Settings
      window lands (branch `ia`).
- [ ] **Reset partner** (clear the conversation, keep devices and settings). Not built: the Log
      holds the conversation and every task in one append-only file (principle 1), so it can't
      be cut out safely. Proposal: a `conversation_reset` event that the projection and memory
      window start after, so tasks, decisions and resume keep their history. Trigger: the user
      asks for it; it goes through the change loop (`design/context.md`).
- [ ] Rollback in the UI (`RollBackOnQuit` exists). Trigger: a bad release reaches someone.
- [ ] A pre-release channel (the updater only reads `releases/latest`). Trigger: the first beta
      testers.
- [ ] First real update from GitHub (both checks against a notarized release, Gatekeeper on).
      Trigger: the second tagged release after the repo is public.
- [ ] D160 on a real Mac: Restart Now from 0.0.6 to the next release shows the putting-in
      screen, no white window, and opens with Updated to; the relaunch skips the LaunchAgent
      restart and connects to the new helper. Verified so far on a scratch signed bundle with no
      LaunchAgent (DUCTER_URL to the mock server). Trigger: the next tagged release.

## First run without a terminal (D70, `design/onboarding.md` "No terminal, start to finish")

- [ ] A task that needs the web before 上网 is set up: open the three steps from the
      conversation, not only from the devices screen. Trigger: core gives the refusal a
      structured reason the client can act on.
- [ ] See macOS's "Background Items Added" notice for Ducter's own agent and quote its zh title
      exactly. Trigger: the first signed build installed on a Mac in Chinese.
- [ ] Walk a real Claude Code sign-in and a Codex sign-in from the app to the end. Trigger: a
      throwaway account, or a fresh Mac user.
- [x] Nowledge Mem installed but not running: one line with 打开 Nowledge Mem on a Mac home with the app
      (D329 (5), `open -a`).
- [ ] **A closed Mem elsewhere** (D329 (5)): a Linux home's Vault or a Mac home without the app in
      Applications gets the line only. Trigger: Mem exposes a start command (`nmem serve` or the like).
- [ ] Moving the app out of the disk image (offer "Move to Applications" when run from
      `/Volumes` or a translocated copy). Trigger: the first friend who opens it from the DMG.
- [ ] Remove Ducter from a copy run off the disk image: the plan's last step moves Ducter.app
      to the Trash, which a read-only `/Volumes` copy can't do (and the installed copy, if any,
      stays). Say so in the plan and leave the app alone. Trigger: with the "Move to
      Applications" offer above, or the first report of it.

## Partner and Settings (D71)

- [ ] A theme choice in Settings › Look (Pebble's light and dark is D302's 浅色和深色 / Light and
      dark row). Trigger: a second theme (Midnight, Volt…) works on the desktop and the phone alike.
- [ ] Walk Forget against a live Nowledge Mem (`nmem m forget --force` on a line with a memory
      id) and check recall no longer returns it. Trigger: a scratch Mem space for tests.
- [ ] **D306: the Lock Screen glance on a real iPhone** (trigger: a signed build on a device with
      the relay's `activity` op deployed): start from a task, watch needs you and done arrive by
      push (own key and relay), the stale line after 4 h, then turn `DUCTER_LIVE_ACTIVITIES` on.
      Then: push-to-start for a call that goes live while the app is closed (iOS 17.2+), and a
      tap on the glance opening its task (the app has no URL scheme yet).
- [ ] **D306: Android's glance while the app is closed** (trigger: UnifiedPush, D181 (4)); and
      Android 16's promoted ongoing notification (Live Updates) for a live call.
- [ ] Screenshot the menu bar extra's open menu natively (D306: its mark's three states too). On the test Mac it sat in the menu
      bar's overflow, so only its contents are covered by unit tests. Trigger: a Mac with room in
      the menu bar. Then hear it with VoiceOver: D310 gives the item its name ("Ducter, Working")
      through AppKit on the status item's button; checked only by building, not read aloud yet.
- [ ] Sign in, install and sign out from a Devices account card in the real Ducter.app (the
      card's sheet reuses the first run's jobs). Trigger: the same throwaway account as above.
- [ ] Rules (F1) on the Partner page: let "On my own, or ask you first" be changed, not only
      read. Trigger: F1 has a flow and a decision.
- [ ] The partner's name in its live session: a rename reaches new sessions (the identity is
      rewritten); the session already open keeps the old name until it restarts. Trigger: a
      user notices.

## First-wave harnesses (D85, `research/34`)

- [x] The full partner eval on pi and on DeepSeek Harness, flipped `partner` (D177: DSH 68/74,
      pi 62/74, Claude Code + haiku 52/74 on the same persona; research/50 §5).
- [ ] A second full run of each (variance), and DeepSeek V4 Pro on both. Trigger: before 0.0.9 ships.
- [ ] pi's cache reads were 73% of input in the eval against DSH's 96% on the same model: find the
      part of pi's request that varies early. Trigger: pi as the brain on a busy day.
- [ ] Owned DSH homes are one per setup (`<dataDir>/harness/dsh/<hash>`): each persona edit leaves
      the old home and its sessions. Remove homes untouched for 30 days. Trigger: ten of them.
- [ ] One DeepSeek key for pi and DeepSeek Harness (D102 gives it to DSH only; pi on DeepSeek signs
      in with its own `/login`). The author's call (D177, default no).
- [ ] Why Bun 1.3.1 SIGKILLs a host after a few pi RPC sessions (research/50 §4; 1.4.4 doesn't).
      Trigger: a Bun older than the pin anywhere Ducter runs.
- [ ] The full partner eval on Codex at its workhorse model (gpt-6.1-sol) before Codex is
      offered as the brain. Trigger: the next Codex partner eval (Codex is offered as the brain since D462,
      whose eval ran on gpt-6-luna).
- [ ] Verify Codex leaves out a non-empty global `~/.codex/AGENTS.md` and the user's
      `personality` (this Mac's AGENTS.md is empty). Trigger: a scratch `CODEX_HOME` copy with
      a test AGENTS.md, or a user with one.
- [ ] The Devices key field for API-key accounts: masked input, writes `<dataDir>/keys.env`
      (0600, D102), never echoed or logged; "需要一个 DeepSeek 密钥 / Needs a DeepSeek key".
      Trigger: the ai-loadout Devices work.
- [x] Pass pi's provider keys from Ducter's key file too (D102: `HARNESS_KEYS.pi`, from the
      env or `keys.env`, never the DeepSeek key).
- [ ] A way for the user to give tasks a named env token on purpose (e.g. `GITHUB_TOKEN` for
      `gh`), now that a harness child's environment is an allowlist (D102). Trigger: a task
      fails because a tool it runs relied on a token from Ducter's shell.
- [ ] pi's in-process fallback (no `node` and no `pi` on PATH) runs inside Ducter's process and
      reads its environment directly; the allowlist covers only pi's bash tool there. Ducter's
      own keys are scrubbed from that environment, a shell key is not. Trigger: a machine
      without node that runs pi tasks.
- [ ] Label the partner's Codex sessions (`SessionOptions.name`) so they read as Ducter's in the
      user's Codex history. Trigger: a user asks what they are.
- [ ] Qwen Code, Qoder as the next harnesses (cheapest per research/34). Trigger: a user
      asks.

## Before the repo goes public

- **Rewrite history once (D75 and the motivation scrub).** After every branch is merged:
  `git filter-repo` with the text replacements (motivation wording, personal paths, fake eval
  keys) and `--invert-paths` for the evidence paths: `apps/desktop/docs/`, `design/screens/`,
  `docs/design/screens/`, `docs/images/`, `apps/ios/screens/`, `apps/desktop/desktop`, the raw
  and normalized generations and the concept explorations (keep the two `r2` reference images
  named in `design/art/assets/batch.json`). Then run `bun scripts/check-binaries.ts` on every
  remaining commit's tree, force-push, and set the description and topics. Trigger: the last
  open branch merged.


## Nowledge Bridge (D105–D111, D162–D164, D170–D171, D205, D225, D249, `design/bridge.md`)

- Seen live: `2026-12-06-bridge-health.json` (pass, linux, Ducter 0.1.185)
- [x] Connect the persona in Only me (D205): connected 2026-11-13 by the author; the live trial ran (D249).
- [x] File B17 with the Nowledge team (filed as nowledge-co/mem #10194; Cloud fixed by #10278, D294): `open` names no sender and links
      no reply; `contacts` lists an Agent with no registered mailbox; the 409's "previous unknown send" wording on
      a first send; native-session Agents all "Bridge agent". Trigger: the author's go.
- [x] Read Mem #10278's `sender`, `in_reply_to` and `mailbox_available`, and retry Mem's "can't right now"
      briefly (D294; over the fake's `presentation` shape).
- [x] Rerun `bridge:live -- --real` (D324: as the trial's own identity) and make the live S2 check pass (5/5);
      then drop D249 (5)'s maybe-answered rule (D364 already leaves Mem's `in_reply_to: null` originals out of it),
      and the "until the live trial passes" wording in `bridge.md` and `roadmap.md`. Check on that first run that
      Mem connects a freshly enrolled identity at once, that `agents delete` retires its mailbox, that `--cleanup`
      finds nothing after, and what `sender` really holds (research/134 §1.1: 3 fields, #10278 named 4).
      Trigger met 2026-11-18: nmem 0.10.120 asks for #10278's representation (research/134); the exact run is in
      `bridge.md` "Try it live". Waits on the author's Go (it writes a throwaway identity to Mem).
      **Done 2026-11-25 (D557, research/226 §4):** PASS, S2 5/5. Mem connected the fresh identity at once; revoke +
      `agents delete` removed it; `sender` holds `{actor_id, member, agent, agent_id, host?}`; D249 (5) kept only for
      nmem before 0.10.120 (by version) and the "until" wording gone. `--cleanup` was not run after (nothing left).
- [ ] D364: ask Nowledge for a native session's own label in `sender` (research/66 §8.4). The 2026-11-25 pass (D557,
      research/226 4.5) answered the check: a native Claude Code session's `sender.agent` is still "Bridge agent", with
      `host: "claude-code"`, so Ducter names it by its tool (**Claude Code 里的 agent**). Trigger: the author's go to ask.
- [ ] D324 on the author's homes: end the Mac's leftover `ducter` connection (the 2026-11-13 trial's, made by the
      Mac's own nmem login) so hel alone reads the mailbox: hel's Settings › 和你的其他 agent 通信 › 只留这台, or on the
      Mac `nmem bridge connections revoke <the id that isn't hel's>` and `nmem agents context clear --name ducter`.
      Trigger: hel runs a Ducter with D324; the author's Go.
- [ ] D334 live, after the release (the author runs it; Ducter never writes to the real Mem from a test): on hel,
      after a minute with the build, read-only `cat ~/.ducter/bridge-connection.json` shows `places` (one context
      per Space `ducter` is in, named `ducter-on-hel-…-in-<space>`) and maybe `unread`; `nmem --json agents
      context show --name <one of them>` names `ducter` and that Space. Then the Codex that sent from `Everyone`
      sends its test again: the partner answers it within 5 minutes (or at once on "查看来信") and the reply shows
      in that Codex's inbox in `Everyone`. No connection is revoked in any Space (connections belong to the
      identity: one revoke would end hel's own); only the Mac's 2026-11-13 leftover goes (the item above).
      `agents show ducter` shows D338's description naming only the Spaces hel reads ("Only me" alone on nmem
      0.10.120: `select` in every team Space answered 404, VERIFIED 2026-11-17 on 0.0.68), and
      `bridge-connection.json`'s `unread` entries carry `status: 404`. Trigger: hel on a build with D338.
- [x] D334: the Settings problem row for `bridge.unread` (a Space Mem won't let the home read) in D332's pane.
      Done 2026-12-01 by D757 (research/258 item 3), together with the read-only mailbox health: the row is
      **{name} 收不到「{label}」里发给它的消息 / {name} can't get messages sent to it in "{label}"** with
      **Nowledge Mem 没让这台电脑读那里。 / Nowledge Mem didn't let this computer read there.** and
      **再试一次 / Try again** only where a recheck helps (a read-only look). The same branch says when the last
      message arrived under the Nowledge Mem card. Two homes stay D324's 只留这台; nothing is revoked.
- [ ] The mailbox health live, read-only (D757, research/258 item 3): on hel and the author's Mac run
      `ducter check run bridge-health` (and `connections list`, `notices status`, each place's `bridge inbox`);
      check the pane's **上一条 … 到** and any unread row in Settings › Agent messaging, zh and en. A second
      reader is read only, never revoked: the D324 item above stays the author's own Go. Trigger: hel on a build
      with this change.
- [ ] D338: once nowledge-co/mem#10402 lands (the identity can receive in every Space it is a contact in, or
      Mem stops advertising it where it can't), drop D338's workarounds: the 404 back-off in `discover`
      (`UNREAD_RETRY_MS`), the card's Space list (back to D334's "every Space" through `wide`), and
      `answerMayNotReach` / the `unheard` mark in `bridge_contacts` and `oneSpaceEach`. Until then, no
      `bridge connections connect --space-id` per Space. Trigger: no supported home runs nmem 0.10.120 (#10402 is met by 0.10.121, D400: `discover` already goes wide there).
- [x] D334: switch to Mem's one inbox per identity when nowledge-co/mem#10402 ships. Done by D400 for nmem
      0.10.121 (the plain `inbox`, detected by the help's words; Mem's `open_args`/`reply_args_prefix`; the entry
      shape VERIFIED by the read-only read of 2026-11-19, research/161 §8).
- [ ] D400 live: on hel and the Mac with nmem 0.10.121, check that a reply by Mem's `reply_args_prefix` goes out
      in the message's Space (the peer sees it there), that `--watch` brings an arrival within seconds (one line,
      one check), how the identity inbox pages on past one batch (per-Space `next_cursor` beside a top-level
      `next: null`), and what `bridge notices status --json` really prints for a home's connection (D400 (7)
      reads it tolerantly). Then clear the per-Space contexts D334 made (`agents context clear --name
      <…-in-<space>>`, the person's Go) and fold `oneSpaceEach` away once the grouped contacts are seen live.
      Trigger: due (the inbox reads again, research/161 §9); the next live Bridge pass.
- [x] D409: rerun the live trial with the 120 s limit and rule 2d. Done 2026-11-20 02:58 UTC: 10/17; `open` and
      `reply` work after `enable_needed` (4 to 13 s each); what was left is D412's (research/161 §10).
- [x] D412: rerun the live trial (`bun run bridge:live -- --connected --real`) with the guard reading Mem's `bm1:`
      references, the card's name check and one follow-through line per agent. Read in its raw output: a peer
      `open` under its own context for each of Ducter's claim, result and answer; the peer's `reply` linked to
      Ducter's question (S2); whether `--watch` brings the arrival before the minute check.
      Trigger: the coordinator merges D412. Done 2026-11-25 (D557): the peer opened each of Ducter's claim, result and
      answer under its own context, and its reply came back linked to Ducter's question. `--watch` was not measured
      (the trial runs its checks itself); D335's long-poll item below holds it.
- [ ] D409: the start mark (B14) is the first inbox read that *works*: if it fails until mail has arrived (the
      2026-11-20 run, every read timed out), the first real request is taken for old mail and never opened. Mark
      only entries sent before the first attempt (0.10.121 gives no send time; `expires_at_ms` minus Mem's 7 days
      would, INFERRED) or skip only already-read ones. Trigger: a home whose first reads fail, or Mem gives a time.
- [ ] D409: ask Mem (draft in the D409 report, not posted) why the identity inbox's pages skip `sequence` 21 to 25
      of a Space (VERIFIED three times on the peer's mailbox), whether Bridge mail in a shared Space ("Before the
      team", 6 readers) is readable by anyone but the recipient, and whether 50 s for an eight-Space inbox is
      expected. Trigger: the author's go to send it.
- [ ] D400: if Mem notifies the person for mail the partner handles (the Settings line shows), ask Nowledge how
      to turn that off per connection (research/161 §6 (c)), then offer it on that line. Trigger: the line seen on
      a real home.
- [ ] D334: an unnamed sender in a shared Space (nmem 0.10.119 names none) is treated as a teammate's, so the
      person's own agent writing from a team Space meets the 答应 card once. Once the CLI carries #10278's
      `sender.member`, it is known as the person's own and goes straight through. Trigger: an nmem after 0.10.119.
- [ ] D333: on hel, see which Mem server the partner's clean Codex session had (`codex <the partner's args> mcp list
      --json` under hel's CODEX_HOME, read-only) and whether D333's check turns it off (the partner's tool list
      without `mcp__nowledge_mem__*`). Trigger: hel on a build with D333.
- [ ] D333: check live that a task's Mem plugin Bridge tools act as that session's own mailbox, never the
      partner's (a task with the plugin, `bridge_im contacts` and an inbox read, then hel's inbox still lists the
      partner's messages unread). If they can reach the partner's mailbox, turn the plugin's Bridge tools off in
      tasks (Claude Code `--disallowedTools` by its server's tool names; Codex has no per-tool switch for a
      hyphenated server). Trigger: the first task on a home with the plugin after D333.
- [ ] D333: whether a description set with `agents set` shows on the identity's `bridge contacts` cards in every
      Space (research/121 §3, INFERRED). Trigger: the same live run.
- [ ] D335: the long-poll live. Once an nmem's `bridge inbox --help` lists `--wait` (asked on nowledge-co/mem#10402),
      check on hel that it holds and returns as the fake does (a handle in the JSON `inbox` shape, back within a second
      of a send; at the end of the wait, the same shape, exit 0), that a held call never marks anything read, and that
      a dropped network errors rather than hangs past `--wait` + 20 s. If its shape or exit differ, adjust
      `waitInbox` and the fake. Until then the timer (1 min, 15 s live, +10 s… after a send) carries it. Trigger: the
      first nmem with `inbox --wait`.
- [ ] D335: watch the cost of the minute period on hel (nmem's process start plus one Mem request a minute, about
      60 an hour): if Mem asks for less, or a laptop's battery shows it, go to 2 min idle and keep the reads after a
      send. Trigger: a word from the Nowledge team, or the energy report naming nmem.
- [ ] D324: show a home's display name (not its slug) for another home's connection, once the homes' names are
      known across homes or Mem carries a device label (research/66 §9.3). Trigger: Mem's connection label field.
- [ ] D324: two homes that each want their own address (a work server and a family Mac) are two partners (D312);
      offer that from the elsewhere row once Bridge per partner exists. Trigger: D312's "Bridge per partner".
- [ ] Post the drafts in research/66 §9.3 (a device label on connections, cross-login revoke, `outcome_unknown` as a
      contract, `agents delete` and the mailbox). Trigger: the author's go.
- [ ] Post B19 (research/139 §4): `cloud_mailbox_own_source_unreconciled` on the author's native Claude Code
      mailbox (409, not retryable, no reconcile command in nmem 0.10.120): what causes it, how a person gets
      out, `outcome_unknown: false` on reads. Then rerun the live trial (its preflight says when it clears).
      Trigger: the author's go.
- [ ] Post B18 (research/137 §6): `bridge inbox` lists the whole mailbox oldest first, 20 a page, so the first
      page of a mailbox with history is all old mail; ask for newest first or an unread filter, a resumable
      cursor, and the order in the help and the Bridge skill. Then (D367) drop the 25-page walk for it.
      Trigger: the author's go.
- [ ] D367: tell the author's live `ducter` about the stray reply 47dcd5db (the 2026-11-18 trial's peer answered
      its old question 960715b8 with made-up status) if it surfaces in his conversation. Trigger: the home
      updates to a Ducter that pages its inbox.
- [ ] Post the five drafts in research/66 §8.4 (B17 release, local Bridge version, telling connections apart,
      transient codes, native senders' names). Trigger: the author's go.
- [ ] Local Bridge (Mem app or Vault): the live check on a Mem in local mode. Mem named the version (0.10.126,
      D730); the check itself is still owed, with the self-hosted one above. Trigger: nmem ≥ 0.10.126 on a
      Mem in local mode (research/66 §8.3).
- [ ] "%s 问你" (D273) puts a space before 问你 after a Chinese agent name ("Claude 收尾协调 问你"); join by D78's rule in the
      web, Mac and push templates. Trigger: the next touch of the asker card.
- [ ] D273 in the words the partner model reads: `whoForModel` and the `ask`/`bridge_send` refusals still tell it
      to say 你的 <agent> / your <agent>, and an own agent's task brief says （你的 <agent> 让我做的）. Make them say
      the agent by its own name, as the UI now does. Trigger: the next persona or partner-tool change (D175 eval).
- [ ] D273 on the Mac: the Settings panes share the phone's discipline in spirit but not its code; audit them for
      the same misalignments (headers on the text edge, one row anatomy, no card in a card), and draw the add rows'
      ＋ in the tile column. Trigger: the next Mac Settings change.
- [ ] Unnamed own agents share one name, so the daily quota, mute and "3 open asks" count them together (D249).
      Trigger: a user with two own agents writing on the same day.
- [x] The live driver: the peer's native context keeps its inbox across runs; give each run its own peer session
      context, or have the peer ignore what predates the run. Trigger: the next live run. Done by D367's guard,
      VERIFIED 2026-11-25 (D557): 26 to 35 older messages in the peer's mailbox, every check passed.
- [x] (history) Connect the persona in Only me (D205): on the home, Settings › 连上的 AI agent › 连接 (it runs
      `nmem bridge connections connect --space-id <Only me> --agent-id ducter --context ducter`). Run once on a
      scratch home 2026-11-12: Mem answered 503 `cloud_bridge_setup_unavailable` (research/66 §3). On hel first
      **更新** (nmem 0.10.116 by pip, D225). Trigger: Mem opens Bridge connections for the workspace (`bun run
      bridge:live -- --connected` gets past the connection line).
- [x] (D249, VERIFIED: the binding's own context works for the logical commands, and replies land in it) After that: does a terminal session's native inbox (the plugin prepares one in every session now) send to
      the persona's Agent mailbox, and does the reply land where the session reads? Adjust X1/S1's peer prompt and
      the skill hints to what works (research/66 §2). Trigger: the live run.
- [ ] File B16 with the Nowledge team: a device-code sign-in for `nmem connect` on a headless box, a public word on
      when Bridge connections open per workspace, and `status`'s `update.latest` lagging the release (research/66
      §6). Trigger: the author's go, with B11–B15.
- [ ] **Mem's half of signing in without pasting (D816, research/258 item 4; owed by Mem).** Ducter's
      half is built: 去拿连接链接 opens Mem's page, and the Mac offers a link just copied. What
      only Mem can give: a device-code or browser-return `nmem connect` (B16), so the sign-in is one tap with
      no copy at all; and a workspace-free deep link to Connectors › Any AI agent (today `?open=tool-access`
      needs a `workspace_id`; research/private/262 F3). Ducter then opens that page, or waits on the device
      code with the step's own spinner, and drops the clipboard offer. Also owed by Ducter: the live check that
      `https://cloud.nowledge.co/app/settings/integrations` lands on Connectors for a signed-out person (F4,
      INFERRED), and the same offer on a lent computer's sign-in (`workermem.go`) if people paste there often.
      Trigger: Mem ships either, or the author's go to file it.
- [ ] A home with no pipx, uv, password-free package manager or usable pip (a fresh Ubuntu server, a non-root
      user without `sudo -n`): the row's **怎么装** names `sudo apt install pipx` (D225, D229). If users stall there,
      offer a task that installs it with the user's OK (D169's shape). Trigger: a user stuck on that line.
- [ ] D229 live: tap **换一下** on hel (root, apt, pip copy 0.10.116 past the mark): pipx from apt, the old copy
      out, `pipx install --force nmem-cli`, still signed in (`nmem --json status` healthy), Bridge row back to
      Connect. Then a recall on hel that should find a memory from the identity's lane. Trigger: the author's go.
- [x] Partner recall and threads (research/69 K6): built in D368 (`memory_search` reads threads when asked or
      pointed at), measured on the eval (`thread-recall-*`).
- [ ] D368 live: on the author's home, "今天先弄哪个？" after Mem's morning Working Memory, and "how did I fix …
      in Codex" against a real thread; check the L4 block's size and that nothing says "your notes". Also read
      a day whose Working Memory has awaiting rulings and flags, to replace the inferred item shapes
      (research/138 F3). Trigger: the author's go.
- [ ] A 想起了 line for a past conversation (D368 (3)): "想起了你 11/12 在 Codex 里…", tapping opens the thread in
      Mem. Held: a thread is not a memory the person can forget or fix from that sheet. Trigger: a user asking
      where an answer about another tool came from.
- [ ] Working Memory for tasks (D368): a task's brief could carry the focus line where the task is about it.
      Held: the brief already carries the memories that matter (D168). Trigger: a task that missed the day's
      priority the partner knew.
- [ ] Tasks get two voices on saving (research/69 K1): the brief says never save memories (D168 (5)); the plugin's
      startup text says save durable decisions autonomously. Check in the task eval whether tasks still call
      `nmem m add`. Trigger: a duplicate memory traced to a task.
- [x] (2026-11-13, research/66 §7) Run `bun run bridge:live -- --connected` (dry), then `-- --connected --real` and record it in research/37:
      S1, S2, S3 and an X1 round trip with a native Claude Code session as the other side. Check that the native
      binding's own context works for logical `contacts/send/inbox/reply` (INFERRED) and replace the fake's
      `connections`/`session prepare` shapes with the raw ones. Trigger: the connection above.
- [x] A start mark for the persona's mailbox (B14, D170): what was in the inbox at the first check is never a
      request.
- [x] X1 · "有事问 Ducter" (D164, D170): the asker card on both clients, the reply by code, "not yet" after 30 min,
      60 s checks while live, 3 open asks per agent, the lock-screen copy.
- [x] X2 · "直接接" (D163, D170): the offer after two Go's, the rule in Settings › 伙伴, 5 a day.
- [x] Settings › 连上的 AI agent (D170): who can reach the partner, the learned rules, the muted (simplified by D332 to 和你的其他 agent 通信: one switch, only the muted).
- [ ] X3 · a team's agents: a per-team switch once a team context exists, Space-scoped answers (Mem search in that
      Space only), and the eval scenario for a teammate's question. Trigger: a team context and Mem's Team Bridge
      accepted.
- [ ] **不再听 <agent> 的** as a button on its cards and quiet lines (today: said to the partner, undone in
      Settings). Trigger: the first user who mutes one.
- [ ] Muted and over-quota senders are logged after `open` reads them; a sender-only probe would leave them unread
      (B6). Trigger: Mem ships `bridge inbox --peek` or a sender in `inbox`.
- [ ] The partner eval: `bridge-ask-you-zh/en` (a question from the user's own agent becomes an asker card, no
      prose, no bridge_reply) and `bridge-trusted-zh` (a trusted agent's work opens with no card). Trigger: before
      Bridge is on by default.
- [ ] X5 · consumer AIs (J5): take X1–X3's rules unchanged. Trigger: Mem's remote-MCP delegation (#8956) ships.
- [ ] X6 · probe Mem's Slack adapter as a sender to the persona (research/37 §8). Trigger: the persona has a
      mailbox.
- [ ] File B11–B13 and B15 with the Nowledge team (research/37 §6, §8; the text is ready). Trigger: the author's go
      (D111's channel was not reachable from the session that found them).
- [x] Read the real shapes from the live run (D249): `inbox`, `open`, send/reply, `inspect` and the 409; the fake
      answers in them by default. The older fields stay as fallbacks until Mem's next shape.
- [x] Turn Bridge on by default by D170 (9)'s criteria (the first is met by D205: Ducter finds the persona's
      context itself; 断开 and 谁都不行 are the offs). Trigger: the live run passes (2026-11-13: everything but the linked reply, B17).
      Done as D557: the 2026-11-25 run passed; on by default where Mem is ready and the home is the person's own
      (D332); the switch and `DUCTER_BRIDGE=0` are the offs.
- [x] Clients render the quiet lines (发来请求 / 已发给 / 已回复, and a sender set aside) (D170).
- [ ] Follow-through by a time the user named ("今晚前告诉我"). Trigger: a user asks for it; `wait_until`
      covers it today.

### Work over time (D112–D115)

- [ ] A round of the waiting pose with real people, children included (LLM proxies: 5/10 for
      the pose alone; the words carry it). Trigger: before calling v1 done.
- [x] The moment a wait comes true: the bubble pops and the card springs from Waiting to Working
      (desktop and phone; reduced motion: a fade).
- [ ] Live: an OpenConnector Gmail trigger watch, a real judge model on a wait, a check on a
      worker device, a routine's real run and its per-run cap. Trigger: an OpenConnector account
      on the test Mac.
- [ ] Routines on another device, waking a sleeping one, the cloud fallback (D29). Trigger: a
      routine missed because its device slept.
- [ ] Editing a routine by saying it ("改成 8:30") as a diff card (private research, 2026-11-08 §7.3).
- [ ] **D245, live:** a routine run that hits a real sign-out (Claude Code logged out, a
      connection signed out) and recovers after signing in, to check `troubleOf` against the
      real wording; a late run after the home slept; a folder watch on a real ~/Downloads.
      Trigger: the author's next routine that misses a morning.
- [ ] **D245 follow-ups:** a watch of files on a worker (only this computer today); a watched
      command's full output from a worker (the worker's check answers 4 KB); the
      routine-proposal guidance line "a repeating run carries out the lasting request each time,
      not a copy of today's decision" (private research, 2026-11-13 §8.2, a persona change with its eval); a
      watch kept on New task's **等条件满足** (today it is the task's own wait, not a routine).
      Trigger: a person who asks for one of these.
- [ ] The partner eval: scenarios for "PR 过了告诉我", "一直修到 CI 绿", "每周一给我周报".


## A result in words (D124)

- [ ] Evidence carries pass or fail per check (`EvidenceRef.ok`, set by the task in
      `report_to_main`), so a reproduction is told by its result, not by its label. Trigger: a
      reproduction whose label the heuristic misses, or a passing run it calls one.
- [ ] A failed Open draft PR is client state only; a second client (or a reload) offers it again
      until the place says it has no remote (the protocol field). Trigger: that field lands.
- [ ] The partner says when it is putting a result into words (an `activity` for report turns), so
      the waiting line needs no 2-minute guess. Trigger: a partner slower than 2 minutes.
- [ ] D152: the agent's words show in its own language (often English for a zh reader). A small
      **翻译 / Translate** under a message, by the partner's cheap model, kept per message.
      Trigger: the author asks for it, or a zh user's task runs on an English-speaking agent.
- [ ] D152's summarizer and probe list (command -v, which, test, ls, grep) and the harness
      description fields (Claude Code `description`, Codex `justification`) were checked on
      fixtures shaped like the author's run, not a live Codex 0.167 / Claude Code session; check
      both, and whether Codex's exec events carry a reason field. Trigger: the next live dogfood run.
- [ ] D152 hides keys by pattern; a key with no known head and no telling field name (a bare
      32-character hex in prose) still shows. Consider hiding values the user marked as keys in
      Settings or the brief's own words ("this token: …"). Trigger: a reported leak.
- [ ] D152: a needs-you task with no visible ask was seen in the author's run; the clients now
      say **Over to you**, but the cause in core (which path set needs_you without a decision)
      wasn't reproduced. Trigger: the next time it happens, read the task's Log.
- [ ] D127's step table was built from the shapes the author's App Store Connect run showed and
      from OAR's per-runtime tool names; check it against a live Codex computer-use run and a pi
      run, and add what reads as **使用 / Used {tool}**. Trigger: the next live dogfood run.
- [ ] Older Logs have no thinking headings (`task_event.thinking` is new); a session resumed
      across the change shows Thinking lines only from then on. Trigger: none needed.
- [ ] D138: the browser's cua-driver spawns (`packages/runner/src/browser.ts`) still inherit the
      whole environment; give them `toolEnv` plus the display/session-bus names. Trigger: the
      next change to browser.ts.
- [ ] D139: DeepSeek Harness's partner session is not read-only (no per-session tool denial in
      OAR; its read-only permission mode unverified). Trigger: dsh installed for a check.

- **Chinese product name.** 「搭子」 is on hold: Baidu's AI office agent 百度搭子 (March 2026) is in
  Ducter's category (`research/41-zh-name.md`). Decide between "Ducter 搭子" and another name after a
  manual CNIPA search (classes 9, 42, 35, 38); the full zh pass is ready on branch
  `worktree-agent-a55f33cfcf026e6c1` (commit 702fa74). Trigger: the author picks a name.
- **A Mac doing tasks for a server, live (D155).** Turn on "Let this Mac do tasks for hel" in a
  signed Ducter.app against a real server: the LaunchAgent loads, survives logout/login and a
  crash, the Mac appears on hel with its agents and repos, a task runs there, and off revokes it.
  Trigger: the next release candidate.

## Harness engineering (research/48, 2026-11-10)

- [ ] **Live re-verify Claude Code 2.1.322 and pi 1.5.1** (D135 checks: compaction point with
      `--debug-file`, window knob, 1M switch) on a scratch login with haiku; widen `verified` only
      if they pass. The 2.1.322 binary's compaction code changed shape (INFERRED). Trigger: now.
- [ ] **The partner eval after D157**: add W1–W6 (needs / where), `rule_save`, connections and
      browser-place scenarios; run haiku and sonnet once. Trigger: before the next persona change.
- [ ] **One secret detector for the brief** (research/48 F7, decision §4.1). Trigger: the author's call.
- [ ] **Tool-less one-shot sessions** (`--tools ""` for the judge and the digest writer), after one
      measured call shows the saving (F8). Trigger: the next change to judge.ts or writer.ts.
- [ ] **Prompt-cache hit rate**: read `cache_read` vs `cache_creation` from a day of the partner's
      sessions (OAR usage) to replace principle 4's heuristic. Trigger: the cost-model work.
- [x] **Before merging D165/D166 and D168/D169**: their highs in research/48 §2 (P1, P2, M1, M2). Done in D174 (research/48's follow-up: P1, P2 and M1 fixed; M2 is the Context Bundle measure under Long-term memory).
- [ ] **D240/D241's open items (research/76 §4, §6):** the rest were decided in D241 (Codex
      subagents inherit the brief; PushNotification, RemoteTrigger denied in every task, Workflow since D282 only in browser places;
      pi's project AGENTS.md appended under the clean setup; DSH browser tasks in a home of Ducter's).
  - a live rerun of the HN browser lookup with D240's built-ins, to replace the INFERRED ~190K. Not
    done in D241: it needs the author's Chrome and a running instance (a session must not touch
    either). Trigger: a live browser task on the author's setup.
  - Claude Code's `EnterWorktree` / `ExitWorktree` in every task: a task already works in a
    worktree of Ducter's (D204), and moving to another would put its commits where Ducter doesn't
    look. Check what they do under `-p`, then whether they join the denials. Trigger: the next
    harness audit.
  - pi's global `SYSTEM.md` (`~/.pi/agent/SYSTEM.md`) replaces pi's own prompt in every task, clean
    or not, and no flag turns it off (research/76 §6.3). Ask pi upstream for a flag, or pass pi's
    own prompt explicitly. Trigger: a pi task that behaves unlike pi.
  - DSH in a home of Ducter's (a browser task, D241) is checked by tests only: run one live browser
    task on DSH and confirm its tools, its key from the person's credential file, and a resume
    after a driver switch. Trigger: DSH installed on a test Mac.

## Phone calls (D189, D193; `phone.md`)

- [ ] **The first real call, with the author** (trigger: the token imported on the home): read-only
  first (`tuwa_balance`, `tuwa_voices`, `tuwa_calls_list`), then one cheap call to a number the
  author owns; check every answer field `phone.md` §9 lists and fix the readers in
  `phone-provider.ts`.
- [ ] **Keep a call in Mem on tap** from its result (IQ9), and the GQ4 revisit trigger (the same
  number and goal approved 3 times in 14 days).
- [ ] **The partner's 连上 / Connect from the conversation**: today it says in one line where to
  connect; a card that opens the sign-in in place.
- [ ] **Inbound** (never answered by Ducter today, D218 (5)), live listening, Ducter calling the
  owner as the top escalation rung.
- [ ] **D218, own number, with real hardware** (trigger: the author's spare Android, the cable and a
  key): research/63 §6 one by one (real-network call states, keypad digits mid-call, headset words,
  levels through the cable, both engines' live session shapes and Qwen's price, microphone
  permission in the signed Mac app); then a PRC lawyer on research 60 §6 before offering it to
  mainland users at large.
- [ ] **D218 on a worker** (trigger: a phone plugged into a computer other than the home): the
  worker runs adb, ffmpeg and the voice loop and streams the call's state to the home (D157). Now part of D278 (a)-(c) below: the station by a live link, not by being plugged in.
- [ ] **D218: Bluetooth HFP from a Linux computer** (no cable), and `gpt-realtime-2.1-mini` as a
  cheaper engine once the eval of a call in someone's name shows it holds the rails.
- [ ] **D278 part 1 on a real phone** (trigger: the author's Pixel Fold with this build): research/89
  §8 P1 (a sheet's 拨打 rings through `placeCall` with `CALL_PHONE`, to a +86 mobile and an E.164
  foreign number, without the dialer's confirm; time to ringing), Android's permission prompt the
  first time, refused → the dialer filled, the sheet's notification readable when pulled down over
  the Pixel's in-call screen, 在 Pixel Fold 上拨打 from the Mac while Ducter on the Fold is (a) in
  front, (b) behind another app (its page may be paused: then the 60 s timeout line), and the
  partner's one line plus 通话结束 → how it went, on haiku (`bun run eval:partner`, a scenario for
  `from=own` with nothing set up).
- [ ] **D278 (a)-(c): the call station by a live link, control in the Ducter app, the voice on the
  station** (trigger: the author's sign-off on D278's direction and the tests below passing). Each
  computer reports `callLink { phone, kind: cable | bluetooth | continuity, checkedAt }`; the app
  reports `dial` and dials, reads the state and hangs up (`READ_PHONE_STATE`, `ANSWER_PHONE_CALLS`);
  adb leaves the user path; the voice loop runs on the station (D218 (7)'s worker step) and reports
  to the home. The card: **电话从你的 {phone} 打出，声音走 {computer}** through the glossary first.
  Device tests first, research/89 §8: on the Pixel Fold (Android 16) with the app, P2 the
  `TelephonyCallback` states of an outgoing call (off-hook at dial, nothing at answer) and whether
  the D238 service can read the in-call timer as answered; P3 `endCall()` with `ANSWER_PHONE_CALLS`
  for an app targeting API 35/36; P4 keypad digits (post-dial `,` `;` through `placeCall`, and
  accessibility taps on the dialer keypad); P5 Google's USB-C adapter + splitter + a USB sound card
  on the MacBook: the call routes at once (`TYPE_USB_HEADSET`), both directions audible, the pad
  value, whether uplink processing distorts TTS, crosstalk echo, 15 minutes without a dropout; P6
  the chirp handshake with no call (the app records the headset mic and hears the Mac's code; the
  Mac hears the app's tone); P7 a PD pass-through audio adapter charging and carrying call audio.
- [ ] **D278 (d): the Mac as a Bluetooth hands-free unit, a one-day spike** (trigger: the author's
  MacBook and Fold together, before any more cable UI). research/89 §8: B1 pair from the Fold: does
  it offer "Phone calls" for the Mac (an HF SDP record, UUID 0x111E); B2 a 100-line Swift probe,
  `IOBluetoothHandsFreeDevice initWithDevice:delegate:`, `connect`, the service-level connection up;
  B3 `dialNumber:` places a call on the Fold, `+CIEV` shows alerting then active; B4 SCO up: does a
  CoreAudio device appear, can AVAudioEngine or ffmpeg read and write it, which codec (CVSD / mSBC);
  B5 `sendDTMF:` reaches a phone menu, `endCall` hangs up; B6 which TCC prompts appear (Bluetooth,
  microphone) in the signed app. If B1-B4 pass, Android + Mac needs no hardware.
- [ ] **D278 (d): Continuity for iPhone + Mac** (trigger: after the Android route): research/89 §8
  M1 `open tel:+…` from the app (which app, what confirm, can computer use press it); M2 a virtual
  input (BlackHole) as the call's mic, the far end hears injected audio; M3 a process tap on the
  Phone/FaceTime process captures the far end and mutes it locally; M4 detect answered / ended and
  hang up through AX.
- [ ] **D278 (e): mainland China** (trigger: before own-number live calls are offered to mainland
  users at large): a PRC lawyer on research/60 §6 (反诈法 Art. 14's reading of a computer beside the
  phone; the disclosure wording); only while the station is linked and is a computer the person uses.
- [ ] **D278: the sheet over the in-call screen** (trigger: the notification proves hard to read
  during a call): a slim card over the call from the D238 accessibility service (research/89 §4.F),
  and for iPhone a notification / Live Activity.
- [ ] **A third calling provider** behind the same card (Twilio + a real-time model) if Tuwa's
  reach or terms stop fitting.

## Watching Ducter's browser and taking turns (D190)

- [ ] **On the author's devices:** watch a task on hel from the iPhone over the internet (`ducter domain`), take a turn, sign in with a real two-step code, hand it back; the same on an iPad, an Android foldable and the Mac app. Trigger: due, D190 has shipped; the next live walk on the author's devices.
- [ ] **The Mac app reopens a live view after a reconnect** (the web client does), and draws the click ring. Trigger: a reconnect seen on the Mac with a view open.
- [ ] **The quality steps on a real phone link:** read `live.stats` on a real 4G/5G phone; tune `SLOW_MS`/`FAST_MS` and the tiers. Trigger: the first real-device session.

## Ducter's data folder and the opened task (D207)

- [ ] **A place-less task's scratch folder outside the data folder** (`<Ducter folder>/scratch/<taskId>`): today it is `<dataDir>/scratch/<taskId>`, Ducter-made and empty, the one way into the data folder. Trigger: a task seen reaching up out of its scratch into the data folder, or the Ducter folder gaining a third kind of thing.

## On hand as a workspace, next phases (D216)

- [ ] **CI on the row**: a repo task's PR checks (passing, failing, running) next to **草稿 PR**. Needs a PR watcher per open PR (polling every 2 min and waking the agent on a failed check; Ducter's `wait_ci` check is the start). Trigger: the first time the author merges from On hand without opening the PR.
- [ ] **The Mac: the rail beside an opened task, and many at once.** The web has both; the Mac app has the list, Find, keys, hover actions and ⌘O. Trigger: the author's review of the web's rail.
- [ ] **Done only while unread**: a read mark per task (synced like the conversation's), so a finished task the user already saw recedes further and an unseen failure stands out (a read watermark). Trigger: Done today holds more than ten.
- [ ] **Cost on the row**: a task's tokens or money, quietly, for the heavy developer (the until loop already counts tokens). Trigger: a cost question from the author.
- [ ] **Search past today**: the switcher sees every task the client holds; older finished tasks need a server search (the Log's FTS). Trigger: "where was that task from last week" (scenario I4).
- [ ] **Live checks**: against a real home (hel) with 20+ real tasks; the iPad simulator with a keyboard (j/k, ⌘O from the menu); an Android phone.

## Ducter's phone (D217)

- [ ] **On the author's Mac:** add 用手机 from the real app, sign in to Google Play and one real app, and run a real errand in it end to end (a Go at the tap, a sign-in turn). Trigger: the author's review.
- [ ] **A worker Mac's phone, for real** (built with fakes, D234): the 2.3 GB install on the author's MacBook from hel's card, a real errand in an app through hel, frames over the internet. Trigger: the author updates the MacBook's Ducter.
- [ ] **A Linux server's phone** (x86_64 image, KVM). Trigger: a home with no Mac.
- [ ] **The user's own phones:** physical Android over adb (USB/Wi-Fi), iPhones through Pinky once it can be approved from outside its window (its M4) or a presence-proving client exists. Trigger: either lands.
- [x] **Saved things filled on the phone** (D1191; the real app and a made-up sign-in app in an emulator).
- [ ] **D1191 on a real phone, in real apps:** a sign-in, and a card form that is a web page inside the app. Trigger: the author's next errand on their phone.
- [ ] **A faster screen reader** (an accessibility companion, ~70 ms vs uiautomator's ~2 s) and **video frames** (scrcpy) for games and video. Trigger: a task that waits on reading, or a moving screen.
- [ ] **Update the pinned Android packages** (platform-tools, emulator, the image) on a schedule, with sizes and checksums together. Trigger: a security update to the image.

## 用电脑 / Use the computer (D235)

- [ ] **On the author's Mac, with their yes** (the tools themselves were tried for real in D1188): + 用电脑 from the real app, a real Keynote export and a Mail reply behind Go by a real agent, Stop from the phone. Trigger: the author's review.
- [ ] **Electron and Catalyst apps** (Slack, VS Code, Lark): cua-driver's tree can be thin; fall back to the picture and pixel clicks with the gate on the element under the point, checked on real apps. Trigger: the first app task that finds no elements.
- [ ] **The gate's word lists against real apps** (Mail's 发送 icon-only button, WeChat's Enter-to-send setting, a menu item named only by a symbol). Trigger: the first real run.
- [ ] **A worker's own re-check of blocked apps per pid** (today the worker refuses blocked apps on launch only; the home's gate holds for every action). Trigger: a review of the worker trust boundary.
- [ ] **Linux and Windows desktops** (cua-driver runs there). Trigger: a person with a desktop Linux or Windows worker.
- [ ] **A harness's own computer use behind the gate**, if one offers a pre-call hook Ducter can block on (Claude Code's PreToolUse over its own computer use). Trigger: such a hook verified headless.

## Reply to one message (D236)

- [ ] **A human comprehension pass on the imprint**: five people who don't use Telegram, cold, on the phone shots (research/72 §6 is LLM raters only). Trigger: before calling the look settled.
- [ ] **Reach an original that left the screen**: the clients hold the last 200 conversation events; a tap on an older imprint says so. Add a channel history frame (before a seq) and load toward it, up to 20 pages. Trigger: the first "where was that" from the author.
- [ ] **Reply inside an opened task's conversation** (to one of the task's own messages, steered with the quote). Trigger: the heavy developer asks for it.
- [ ] **The partner's answer chooses what it replies to**: today a turn's messages reply to its last user message (each reply has its own turn). Trigger: one turn that answers two things.

## 引用 / Quote (D737, #307; `remarks.md`)

- [x] **Phase 1b, the Mac** (built, D765; shots `.shots/mac-quote/`; trigger to close: the lead's and the author's review): 引用 / Quote as the first item of the right-click menu on a selection (`replyMenu`, through `autospaceCopy` so the words match), the chip row above `composerBox` (`appWinPointChips`' grammar), the note field, the Go mirror of `Send.Quotes` and `UserMsg.Quotes`, the sent bubble's chips, the words in `conv.go`. Trigger: right after phase 1 merges.
- [ ] **A floating pill on the Mac**: needs the selection's bounds from MyGo (`textSelectionBounds` is unexported). Trigger: MyGo exposes them.
- [ ] **Pin MyGo to a release again.** `apps/desktop/go.mod` pins MyGo at commit 218f498 (`v0.11.2-0.20261202123347-218f49837909`), the merge of egoist/mygo#2706 that keeps a selection drawn under its menu (#377), because no tag held it yet. Trigger: MyGo tags the next release; bump to it and run `go test ./internal/views`.
- [ ] **Quotes in an opened task's transcript and in the file view (D239)**, sent fenced with `task_send.quotes` beside D706's points. Trigger: phase 1 is used.
- [ ] **The exact part found on a tap** (prefix and suffix around the quote, #307's idea), not only the message. Trigger: finding the message proves not enough.
- [ ] **A quote carried from one page to another** (a task's words into the partner's composer). Trigger: asked for.
- [ ] **A code quote's chip in mono from the phone's sheet**: the sheet shows the message's words without its code blocks' bounds, so its chip is mono only once sent (the home marks it). Trigger: a code quote made on a phone looks wrong to someone.

## 用这台手机 / Use this phone (D238)

- [ ] **On the author's Pixel Fold:** install the release APK from the browser, walk the guide through restricted settings, check Pixel's own strings against research/74 §2.2 and the miniatures, a real errand (a WeChat reply behind Go), Stop from the pill and from the Mac, and that the page keeps its socket with Ducter in the background for a 10-minute errand. Trigger: the author's review.
- [ ] **D247 on the author's Pixel:** with 用这台手机 off, ask "用我的手机打开小红书…" from the Mac and from the phone; the card, 去打开 opening the guide on the phone, the task carrying on by itself once the switch is on; that no task asks for adb. Trigger: the author's review.
- [ ] **A notification on the phone when 去打开 is tapped elsewhere** and the Ducter app is in the background (today the guide opens when the app is next in front; an Android change in `apps/android`; D331's own link is up only once Android's switch is on, so it can't carry this). Trigger: the author's Pixel check, if the guide doesn't show.
- [ ] **A paired phone whose app isn't open, before 用这台手机 is on:** a card that waits for it (and opens the guide when it connects) instead of the partner's one line "open Ducter on {phone}". D331 covers a phone whose switch is on (its own link is up with Ducter closed). Trigger: a person who asks with the app closed.
- [ ] **D246 on the Pixel Fold:** the connecting screen on the inner screen (book) and the cover screen (the emulator's cover display wouldn't wake for a shot); the guide's two steps with a browser-installed APK (that Android 16 shows Allow restricted settings only after the grey row was tapped, and its dialog's words: the emulator showed **App was denied access · Close**); the notifications ask once 用这台手机 turns on, the loan's notification with 停下, and App info listing **在用这台手机**. Trigger: the next build on the author's phone.
- [ ] **The allowance across a self-update** (Android 15+: does "Allow restricted settings" survive Ducter's PackageInstaller update?). Trigger: the first release after the author turns it on.
- [ ] **D251 live on hel:** with the Pixel added (main's hello fix) and with it removed, ask from the phone "用我的手机看看微信里…" (their phone, the card when removed, never the emulator) and "在安卓上试一下我们的 App" (Ducter's phone on the MacBook, never the Pixel); read the task's first phone_look line. Built 2026-11-13 (D251, which phone: mine · ducter · any). Trigger: due, D251 has shipped; the next live walk on hel.
- [ ] **D253 on the author's Pixel Fold** (needs the Android app from this release, bridge 2): lend it, lock it mid-task (the pill and the notification gone within a second or two, the task told, a new card on the next step, the screen staying on while lent); Stop from the notification and from the Mac (one end state on the pill, the opened task and the conversation within ~5 s, no "you may use" after it); toggle airplane mode for 20 s mid-loan (暂时没回应 at once, lost at 15 s, "back" once it reconnects); kill Ducter from recents mid-loan; a screen recording by the card, with the task checking it is recording and finding the video. Trigger: due, D253 has shipped; the next live walk on the Pixel Fold.
- [ ] **D255 on the author's Pixel Fold** (needs the Android app from this release, bridge 3): lend it, open Chrome and keep it lent for 10 minutes with Ducter in the background (the notification **正在用这台手机** with 停下 the whole time; App info shows Ducter running a service); `phone_record_start`, Android's dialog (its Pixel words, whole screen only), the red dot, 30 s in two apps, `phone_record_stop`, the video in Photos › Movies/Ducter and in the conversation's player; lock mid-recording (partial, kept); airplane mode for 20 s mid-loan (said as the phone's network, "back" once, after it answers); swipe Ducter away mid-loan (said as Android closed the app). Trigger: due, D255 has shipped; the next live walk on the Pixel Fold.
- [ ] **D331 on the author's Pixel Fold** (needs the Android app from this release, bridge 4; Ducter's switch on). Trigger: due, D331 has shipped; the next live walk on the Pixel Fold. Steps, each with what to look for:
  1. **The link with Ducter closed.** Open Ducter once after updating (the page's hello starts the link), then swipe Ducter away from recents. In the shade: **用这台手机开着** (quiet, no status-bar icon); long-press it: its channel can be turned off and the link stays (App info › Ducter still shows a running service). Reboot the phone, don't open Ducter, unlock it: the same notification comes back within a few seconds.
  2. **A Go with Ducter closed, phone unlocked.** On the Mac: "用我的手机打开 Chrome 看看今天的天气". Tap 借给它 on the Mac. Within ~3 s the pill appears on the Pixel without opening Ducter, and the task works in Chrome. The opened task on the Mac says **正在用你的 Pixel Fold**.
  3. **A Go while locked.** Lock the Pixel (power key), wait 30 s, then ask a new phone task from the Mac and tap 借给它. On the lock screen: **解锁后，Ducter 就开始用这台手机** (no task title there); the Mac's opened task says **借给它了：解锁你的 Pixel Fold 就开始**; the answered card says **借给它了，还没开始**. Unlock: the pill appears and the task starts with no tap in Ducter. Repeat with the phone face down on a table for 10 minutes before the Go (deep Doze): note whether the notification came while locked, or only once the phone was picked up (research/119 §3), and the same with Battery › Unrestricted.
  4. **Not now on a waiting Go.** As step 3, but tap **不借了** on the lock-screen notification: the Mac's task shows the hairline **你收回了 Pixel Fold**, the notification goes, unlocking starts nothing.
  5. **A lock that pauses.** In a loan, press the power key: the pill goes; the loan's notification says **「{task}」暂停了** with 停下; the Mac says **暂停了：你的 Pixel Fold 锁着**. Leave it locked 2 minutes (no "lost"). Unlock: nothing moves by itself; a heads-up **还借给「{task}」吗？** with **不借了** and **继续借给它**; the Mac says **在你的 Pixel Fold 上问你：继续借给它吗？**. Tap 继续借给它: the pill is back, the task carries on (its next `phone_look` works). Lock again, unlock, tap 不借了: the hairline **你收回了 Pixel Fold**.
  6. **The cap.** Lock in a loan and leave it 31 minutes: the task is told the paused loan gave it back; unlocking shows nothing from Ducter but the quiet notification.
  7. **Out of reach, said truthfully.** Airplane mode on, then tap 借给它 for a new task on the Mac: the opened task says **借给它了：现在连不上你的 Pixel Fold，连上就开始** with **它可能没联网，或者 Ducter 被关掉了…**; Battery › Restricted for Ducter, then the same: **安卓限制了那台手机上 Ducter 的后台…**. Airplane mode off: the loan starts by itself.
  8. **Battery:** after a normal day with the switch on and no loans, Settings › Battery › Ducter's use, on Wi-Fi and on cellular (research/119 §4 says a few percent at most on cellular; INFERRED until this).
- [ ] **D339 on the author's Pixel Fold and hel.** Trigger: due, D339 has shipped; the next live walk on the Pixel Fold and hel. (1) In a loan, lock, then 停下 on the Mac: the paused row sits in the task's head under the headline (never in the title bar); the task says 在等 once. Then write "再借手机继续" in the task: one new card **「{task}」想借你的 Pixel Fold 用一会儿**; 借给它, and it carries on. Write "你还在么？" right after a 停下 (within a second): it answers (no spinner). (2) The head of a phone task placed on hel says **Codex 在你的 Pixel Fold 上**; no 看它上网 unless it opened a page in Ducter's browser. (3) Smart Lock: with On-body detection on, let the screen time out in a loan: does Ducter's wake get past the lock screen without the PIN? If not, the ⓘ line's promise is wrong: reword it (it is INFERRED today). Also confirm the zh name of Smart Lock on the Pixel (延长解锁 or another) and Android's path (Settings › Security & privacy › More security & privacy › Extend Unlock on Android 15 Pixels, inferred).
- [ ] **Hel's Log of the 0.0.69 run behind D339 (4)** (the person's "你还在么？" got a spinner): read its task stream (kinds, states, `delivered` modes, turn ends only) to confirm the cause was the note steered into a stopping turn and run as a turn Ducter didn't track. Trigger: the next time someone can read hel's Log with the author's leave.
- [ ] **Sound in a screen recording**
 (the phone's own audio through AudioPlaybackCapture, the mic only when asked; Android's dialog has its own audio switch for its recorder only). Trigger: a recording that needs sound.
- [ ] **A recorder on Ducter's own phone** (the emulator: `adb shell screenrecord`, the same tools and the same check at the home). Trigger: a demo on Ducter's phone.
- [ ] **The recording on the opened task and the phone's card** (a red dot beside **正在用你的 {phone}**; today only the phone's pill and notification show it). Trigger: the author's review.
- [ ] **Why a phone is quiet, from the phone itself** (D253; D255 built the end's why: network, a new run, the page paused): the app could tell the home it is losing its network before the link drops. Trigger: a quiet phone whose cause the task can't say.
- [ ] **Restricted-settings detection** where the app op can't be read (it reads as unknown on the Android 16 emulator, so the guide shows all three steps): try `AppOpsManager` by op code or the package source. Trigger: the Pixel trial.
- [ ] **A human comprehension pass** on the pill and the guide (the naive raters were LLM proxies, research/74 §8). Trigger: the first outside testers.
- [ ] **Watching the loan from another window** (a live view of the person's own phone over the accessibility screenshot, ≤ 3 frames/s). Trigger: someone asks to watch from the Mac.
- [ ] **iPhone** (research/74 §7): revisit if Apple opens app actions to third parties (App Intents across apps) or iPhone Mirroring becomes scriptable with an accessibility tree. Never iphone-use's code (PolyForm Shield).

## On hand beside the opened task (D244)

- [ ] **The floating little phone** in the opened task (private research, 2026-11-13) item 3): the next step, after D244 merges.
- [ ] **On a real 11-inch iPad held across and a real Pixel Fold** (the rail at 1180–1194, the book split with the rail in the first half); so far headless shots only.
- [ ] **Resizing the rail** (Lody's 240–420). Trigger: someone asks; today it follows the window (`clamp(300, 22%, 340)`).
- [ ] **New results across devices**: seen is kept per device, so a result opened on the phone still shows as new on the Mac. Trigger: someone notices it; the fix is a seen cursor per task in the home.
- [ ] **A human comprehension pass on the row faces** at 24 pt (flag, reading, done) on a 40-task rail.

## On hand as a conductor (D261)

- [ ] **Against a live home with the author's real board** (the 3 quiet waits, 30+ tasks): so far the Mac's view tests and headless web shots from a demo core.
- [x] **A task's own timer** (`wait_for` with a time; built 2026-11-16, D267): a task can only wait on a check or an event, which is why one used `date` as a clock; D261 refuses that, and a time-only wait for a task needs the waiter to wake the task, not the partner (a task's timer is the partner's today). Trigger: a task asks for "look again in 45 minutes" twice in a week.
- [ ] **The shorthand guard on a task's reports and checkpoints**, not only a wait's reason (D261 (10)). Trigger: a row's line shows notes again; the rule then belongs in the task's brief.
- [ ] **The web's routine shelf under a project's lens** (the Mac shows only that project's routines; the web still shows all). Trigger: the next pass on routines.
- [x] **The window header's counts vs the strip** (built 2026-11-22, D467): 今天做完 is today's date on every surface, a done still being checked counts, a failure stands in 待你处理, yesterday's fold away.
- [ ] **Quiet after 24 hours** and **seen results folded by default** are defaults to revisit with real use.

## On hand with character (D287)

- [ ] **People, not only LLM raters**: the author first on their real board, then a consumer who has never heard "agent" (research/95 is Haiku proxies only). Trigger: the next build the author installs.
- [ ] **The iOS Simulator and Android** for the head and the cards (the phone's 56 figure, one card to a row). Trigger: the next phone release.
- [ ] **A done card's moment on the Mac when it arrives live** (the web's pop plays the first time the card is drawn this session; the Mac's too, but neither ties it to the handover face). Trigger: the author's review.
- [ ] **The fold threshold (3)** is a default to revisit with real use (two to a row and the day column are gone, D467).

## On hand by attention, one card shape (D467)

- [ ] **The author's review** of `.shots/d467/` and then of their own board on the next build: is the one column at 1400 calm or empty; is the flag pose right for a stopped task. Trigger: the next build the author installs.
- [ ] **The phone at 390 and the iOS Simulator** for the one card (the mark at 28, the action under the words when narrow). Trigger: the next phone release.
- [ ] **Stopped after 30 minutes** is a default: measure how often a task reports blocked and arms its waiter later than that. Trigger: a stopped card that started again by itself on hel.
- [ ] **Candidate C** (the live column with a time rail beside it) if the author wants the day's time back at 1400: only waits and results on the rail, never both. Trigger: the author asks where 接下来 went.
- [ ] **The summary card without a sort** (a vault, several sources) still shows the few cards; one summary for those too once their counts mean something (an Obsidian vault has no sort). Trigger: a vault with more than 30 open lines.
- [ ] **Live on hel** with the author's real 555 and a real stopped task: so far the demo core's fakes.
- [ ] **A live picture inside the peek** (D467 round 4): today the peek shows the phone's last held frame and opens the live views; a small live stream in the peek needs a second live view per client (the store holds one, the overlay's) and a server that serves two. Trigger: the author sits in on a browser task from On hand.
- [x] **The brief's fixes beyond the phone** (built 2026-11-22, D467 round 4): couldn't start, signed out, computer gone away, Mac switches, limit with hand-off, plain failure.
- [ ] **Wake a computer from its row** (D467 round 4, D471): no wake exists (Wake-on-LAN, a worker's own wake); the row says to turn it on. Trigger: a worker Mac that can be woken over the network.
- [ ] **The strip's filter is gone** (D467 rev.): if the author misses narrowing to one state, a key (1 to 4) rather than counts. Trigger: the author asks for it.

## On hand as one ledger (D471)

- [ ] **A reload in iOS Safari can come up blank** (D471 rev., seen in the Simulator against a demo core: the first load after pairing and hash navigation render; a reload or a second tab often stays empty until much later). Find whether the core or the client holds the second connection. Trigger: the author sees a blank On hand on the phone after a reload.
- [ ] **Scrolling the iOS Simulator** for full-length phone shots: no Simulator.app GUI on this Mac, so the phone set below the first screen is CDP device emulation in Chrome. Trigger: the next phone design pass.

- [ ] **The author's review** of `.shots/d471/` and then of their own board on the next build: is one sheet per section calm, is the one sentence enough without D467's lines. Trigger: the next build on hel.
- [ ] **Candidate C, the partner's note** (a short letter grouping the causes over the list), if the author misses the brief's warmth; it must never say the rows again. Trigger: the author asks for it.
- [ ] **The replay's agents and waiters**: the export is the Log only, so a replay's computers show their agents as not signed in (a phone task can read as signed out on the Mac) and a loop's waiter can be missing (a wait reads as stopped). Carry the devices' agents and the armed waiters in the export. Trigger: the next real-board design pass.
- [x] **The phone at 390 and 430** for the stacked rows (built 2026-11-22, D471 rev.: the task first, why, a quiet where-and-when line, the one fix full width).
- [ ] **The brief's and the axis's CSS** (`.blines`, `.bline`, `.waxis` in `app.css`) is dead since D471; remove it when `app.css` is next merged whole (it is source, appended to). Trigger: the next `app.css` merge.
- [ ] **Steps in the peek**: a step that is only a command stays in the task; if the author wants the command, show it whole on its own line. Trigger: the author asks.

## From the author's phone-use run (2026-11-16)
- [x] **Recording consent is the person's turn, said everywhere** (built 2026-11-16, D280 (1)): the
      card in every window with its countdown and 不录了, the pill's 轮到你：点「立即开始」.
- [x] **The task hears the loan ended** (built 2026-11-16, D280 (2)): "Your loan of {phone} ended: …",
      the tools refusing after, `phone_give_back`, the hairlines.
- [x] **Tests that take the phone away need the person** (built 2026-11-16, D280 (4)): the brief and
      `phone_ask_user` say to ask the person with exact steps and report what was seen.
- [x] **The screen went dark during an idle loan** (built 2026-11-16, D280 (3)): the app's own screen
      hold beside the pill's flag; a timeout is told from a lock and never ends the loan.
- [ ] **D280 on the author's Pixel Fold.** Not yet run on a real phone: (a) a recording task: the card
      on the Mac with its countdown, a Mac notification with the window behind, the pill's 轮到你 with
      the accent rim, Start now resolving the card, 不录了 closing Android's dialog, 2 minutes with no
      answer resolving it as not recorded; (b) an idle loan for longer than the phone's screen timeout:
      the screen stays on (`adb shell dumpsys power | grep -i ducter` shows `ducter:loan`, `dumpsys
      window | grep mHoldScreenWindow` the pill); (c) with the timeout forced (Settings › Display ›
      Screen timeout 15 s and the hold released by a debug build, or a lent phone left in a drawer), the
      screen comes back on and the loan holds; (d) the power key ends the loan within about 2.5 s; (e)
      Stop, a lock and the task finishing each show their hairline on the Mac and the web. Trigger: the
      next errand on the Pixel.
- [ ] **Android's button word read from its dialog.** The card says 「立即开始」 (the author's Pixel
      Fold); other versions say 共享屏幕 / Share screen. The accessibility service could read the
      dialog's positive button and send it with the recording's state. Trigger: a person on another
      Android version reads the card wrong.

## From the author's review of 0.0.58 (2026-11-16, after the release)
- [x] **Calls with your own number when the home is a remote server.** Done in D278 part 1 (2026-11-16):
      a server home never offers itself, install lines for the home's own OS only, 再找一次 answers
      (正在找…, then 看过了 · time · what it saw), and 你来打 / You call (the sheet, one tap on the phone).
- [x] **立即查看 / Look now says what it does**, and **a wait that feels alive, not "在等"**. Done in
      D279 (research/90): **{time} 回来 / Back at {time}**, the watch card's ring, looks and moment,
      **现在就去看一次 / Check now**, **不用再去看了 / Stop checking**. Left: (1) human raters (the
      author first) on the shots in `.shots/d279/`; (2) the watch card's tally counts wakes in the
      loaded transcript (an opened task loads its latest 2,000 events), so a loop older than that
      counts from there; core could log a look count on a waiter's end. Trigger: the author's
      review of D279.

## D282: a task is the person's own agent, switching inside one task (2026-11-16)
- [ ] **pi and DeepSeek Harness on the same switch paths.** Resume by id with a new model, and an
      agent switched back resuming its own session, are verified on Claude Code and Codex only
      (research/92 §5); on pi and DSH a rejected resume falls back to the condensed start. Trigger: pi
      or DSH doing the author's tasks.
- [ ] **A real-model run of a switch** (Claude Code → Codex → back, Sonnet ↔ Opus in place) on the
      author's setup, and Codex's `/compact` through OAR live. Trigger: the author's first day of
      daily work in Ducter.
- [ ] **The Ducter task tools' own cost per request** with the real core (research/92 measured
      with report_to_main and checkpoint only). Trigger: the next token audit.
- [ ] **The model and effort rows on the phone's switch list** read the agents' model lists from
      New task's options frame, asked for when the list opens. Check on the iOS Simulator at 390 px.
      Trigger: the next phone review.

## D288: a task's context, compactions and account limits (2026-11-16)
- [ ] **On hand's tiny ring, only near the limit.** The task card would carry the latest reading
      (`TaskCard.context: { tokens, window, compactAt }`, set by core from the `context` lines) so a
      row on On hand can show the ring when a task is past its save point. Trigger: the next On hand pass (On hand was redesigned, D467, D498).
- [ ] **The partner plans with the limits** ("Codex has 60% of its week left; I'll give this one to
      Claude Code"): `fw_candidates`' quota pace reads the home's account book. A partner tool or
      persona change: D175's eval with it. Trigger: the first limit hit in a real week.
- [ ] **A worker's limits and Compact now on a worker's session.** The card shows the home's own
      read; a worker's agents need a worker op (`account_usage`, like `models`) and its session's
      `compact`. Trigger: the author running tasks on hel daily.
- [ ] **Live checks**: an automatic compaction mid-turn on Claude Code and on pi (the size after is the
      first call's, D1255), a real Codex
      `account/rateLimits/updated` (its params as assumed), pi's `tokensBefore`, a real limit hit's
      `rate_limit_event`, and Claude Code's `get_usage` on a Max account (the card's words).
      Trigger: the author's first day of daily work in Ducter.
- [ ] **OAR upstream**: a `rate_limit` event (Claude Code), the Codex rate-limit update, per-turn
      usage. Trigger: the next OAR release window. (The sizes on `compaction_ended` came with 0.160.0, D1255.)
- [ ] **A model that refuses a turn, in the person's words** (D1255). OAR says `model_refused` for Codex's policy
      refusals too since 0.160.0; `ai-trouble.ts` has no kind for it, so the provider's own sentence is all that is shown.
      Trigger: the first `failure: "model_refused"` in a Log.
- [ ] **The tools a session really has** (OAR's `Session.tools()`, 0.160.0; D1255). Claude Code, pi and DSH say them at open:
      they could hold the read-only partner's denied tools to what the agent says. Trigger: a tool that was denied is used,
      or the next change to `READ_ONLY_DENY`.
- [ ] **Oh My Pi (`omp`)** (OAR's community runtime; D1255). It takes no MCP server for one session (`mcpTransports: []`),
      so a task on it could not report, save progress or ask. Trigger: OAR gives it MCP, or a person asks for it.
- [ ] **A human comprehension pass** on the ring (does a fresh user read it as "how full", and the
      butter as "soon, and fine"?) and on 压缩 / compact. LLM proxies first. Trigger: the next
      comprehension round.
## Moving between views (D290, 2026-11-16)
- [ ] **Real devices.** The motion was tuned on the Mac tester's frames and headless Chrome; not yet
      on the iPhone app (WKWebView: View Transitions need iOS 18; the edge swipe and the sheet's
      drag), Safari in a tab (its own edge swipe, `hasUAVisualTransition`), a Pixel (the system's
      predictive back), or a real Mac window on a 120 Hz display. Trigger: due, D290 has shipped; the next live walk on the author's phone and Mac.
- [ ] **Human eyes on the feel.** Durations and curves were judged from frame sequences only
      (`.shots/d290/`). Trigger: the author's review; tune `theme.Nav` and `--t-*` together.
- [ ] **The hero from places other than On hand's rows** (a task chip in the conversation, a
      notification's card, the rail beside an open task on the web). Trigger: after the review, if
      the row's hero reads well.
- [ ] **Languages beyond the two tables (D292, research/99).** Left: (1) tables for the code's own
      lines (acks the model didn't write, cards Ducter builds, pushes, words to other agents) in
      at least ko, ja, zh-Hant, es: today they read English through the fallback chain; (2) a
      zh-Hant interface table (today zh-Hant reads Simplified); (3) the inline zh/en branches still
      in `packages/protocol/test/lang-guard.allow.json`, shrunk file by file; (4) real users of
      each language, especially short Latin messages the stopword score is unsure of. Trigger: the
      next non-Chinese, non-English user report, or the first interface table after zh/en.

## Apps open tasks (D1012)

- **The partner makes apps that use `ducter.open`** (a checklist's item becomes a New task, a board's row
  opens its task): the app tool's description doesn't name `ducter.open` at all yet (not even D407's
  draft). Trigger: the next change to the app tool's words, with its D175 eval and the prompt budget.

## Apps that keep themselves current (D1013)

- **Live check on hel:** one app made with updates from a real sentence; its first look fills it, the
  next wake updates it quietly, the tile's state reads right on web, Mac and phone. Trigger: the release.
- **Phase 2, acting from inside:** `ducter.act` (or an ask the app sends) for add-to-calendar, reply,
  book, as a Go card in the conversation. Trigger: after the live check.
- **Phase 3, where it shows:** pin to the home's first screen, show at set times (Spaces' weekday
  planner). Trigger: two people keep a kept app for a week.
- **A Keep deleted with its app for good:** after the 30-day bin, an own Keep paused with a deleted
  app could stop too. Trigger: the first purge.

## Rich answers (D303)

- **A question that becomes a card carries its sections on that card (D1075, D1077):** today they
  stand under the partner's words after it. Trigger: a task's question with folds behind it.
- **A form's chat-app answer read back into values (D1077):** in a chat app a form is answered in
  words, which reach the task as a reply; the card then shows only that it was answered. Trigger:
  the person answers forms from a chat app often enough to want them locked as fields there too.
- **More kinds:** a chart with two series, a pie or a progress ring; the partner's own `sections`
  and `form` (D1010 keeps them to tasks). Trigger: three real asks the six kinds can't answer.
- **A task's HTML page sends picks back (#675 phase 2):** only a task's own page, the sandbox and
  CSP unchanged, a flat map ≤ 2 KB, the preview drawn by Ducter from the values and frozen on the
  tap, fenced like Point. Trigger: three asks a form can't answer.
- **Ticks across devices** for a list that isn't pinned: a pinned list's are on the home (D381); an
  unpinned one's still stay on the device. Trigger: a person who ticks an unpinned list on one
  device and looks on the other.

## Pinned (D381, `conversation.md` "Pinned", research/150 #1)

- **A naive-rater test of 置顶 / Pin** (three users, zh and en: what happens when you tap it, what
  取消置顶 does). Trigger: before the author reviews D381, or the first misread.
- **The Mac's Unpin has no Undo** (the web's toast has 撤销). Trigger: the Mac's toast taking an action.
- **A second partner's pins** (D309). Trigger: D486 took partners out of preview: a person pins in a second partner's conversation.
- **A routine keeps a pin current** ("every morning, the PRs waiting on me" as a pinned table that
  refreshes itself): a routine's run reports to the partner, who writes the block with its pin.
  Trigger: the first person who asks for it; this is the next step of "your own small apps".
- **The iPhone and Android apps' own views** draw the web's strip and sheet inside the web client;
  a native view when those apps draw the conversation natively.
- **Pinned in chat apps:** a chat app shows the plain lines of a change; no strip there. Trigger: a
  person who pins from Telegram or WeChat.
- **A real walk:** pin, tick on the phone, look on the Mac, "add …" by voice. Trigger: the next
  live walk.

## Later from the gap audit (research/150)

- **#2 A real inbox for the look-out-for-you engine:** a replay kit that runs the detectors and the
  morning note over an exported mailbox on the author's machine, nothing kept. Trigger: the author's go.
- **#3 晚点再说 / Later for what needs you:** tonight, tomorrow morning, Monday; back inside the next
  morning note, never a ping of its own. Trigger: next in line after D381.
- **#8 A feature's first meeting:** done as D451's one line under the thing (research/196), not a
  page of cards. Left from it: the Mac's first-result celebration is a tinted notice above the
  composer, Mac only (it belongs under the first result, on every client); D449's once-said line
  comes after the partner's words, not under the unlooked result; hold to talk's Not now marks it
  asked on the web but not the Mac; no control to see the lines again (an empty `met` starts them
  over); On hand's folds, Past tasks' marks and Done for you checked against "can it say what it is
  for"; real people reading the four lines (the raters were LLM proxies). Trigger: the next
  capability that can't explain itself, or the author's review of the four lines.
- **Choices in chat apps as buttons** (Telegram inline keyboard, Slack buttons) instead of typed
  lines. Trigger: the first real use of choices in a chat app.
- **The iPhone and Android apps' own views** draw the web's blocks inside the web client; a native
  view when those apps draw the conversation natively.
- **The full eval with the persona's "Rich answers"** (D175): only the `rich-*` scenarios ran, with
  `--only`. Trigger: the merge; rerun all and commit LATEST.json then.

## Voice (D305)

- **A real run on every platform**: a microphone, the recognizer, a voice, the permission prompts and
  Open Settings on a Mac, an iPhone, an Android phone and Chrome. Trigger: before the release that
  ships it. Everything so far ran with fakes.
- **Hold to talk in a task's composer.** Trigger: a person who steers tasks by voice.
- **A key to hold in a browser** (the Mac's 按住说话的键 on the web wide; which keys a browser tab can
  watch without a global hook). Trigger: a person talking to the web on a computer.
- **A full spoken conversation** (a call with the partner, hands-free, interruptible), reusing D218's
  realtime loop or an on-device one. Trigger: the first slice used daily.
- **Chrome's language pack offer** (`SpeechRecognition.install`) so a browser can stay on the device.
  Trigger: a person who asks why Chrome isn't on the device.
- **Android's level scale** is inferred (`(rmsdB + 2) / 12`). Trigger: a real phone's meter that sits
  low or pinned.

## Done for you (D300)

- **Commands a harness ran itself** (a `git push` with its own approvals off) are not in the record. Trigger: the first real case, or the gate covering shell effects. Then: list outside-looking commands seen in transcripts in their own group (`flows/G-safety.md` G5).
- **Autofill's uses are kept in the vault, capped**, not in the Log. Trigger: a person scrolling back past the cap. Then: log each use as a typed event.
- **The day's money** (what was spent, per currency) and agent usage as one more fact on the day header. Trigger: a second payment kind (a subscription, a call's cost).
- **The iPhone and Android apps** open the web's sheet; a native view when those apps get Past tasks natively.

## D313: On hand's cheer (2026-11-17)
- [x] **The web's cheer matches the Mac's**: it swells from rest to ~1.02 and back (D315). Waiting for the view transition to finish is still open. Trigger: the next On hand pass.

## D315: On hand after the review (2026-11-17)
- [ ] **The conversation's header in one word order** (「1 个待你处理　在做 2 个」 → 「1 个待你处理　2 个在做」), both clients and their tests. Trigger: the next header change.
- [ ] **今天做完's section and the strip count the same** (a done only claimed is listed but not counted, D310). Trigger: the author sees 「今天做完 1」 over a strip without it.
- [ ] **A demo with two computers** in `demo-onhand.ts`, so the shots show where on the one card that runs elsewhere. Trigger: the next On hand shots.
- [ ] **On hand in front of people**: the author, then a consumer who has never heard "agent" (research/95). Trigger: D315 reviewed.
- [ ] **The web's cheer matches the Mac's** (`oh-cheer`: wait for the view transition to finish, swell from rest to ~1.02 and back). Trigger: the next On hand pass.

## D319: the website and the download page (2026-11-17)
- [ ] **What's owed on the site** is listed in `design/site.md` "Owed": the README's hero, On hand, task and Partner shots; the landing page's On hand board redrawn as D287; Chinese for the site; a mirror for mainland China (with `install.sh`); docs search; an axe pass. Trigger: the author's review of `/download`.

## D321: what it knows about you, and the first hand-off (2026-11-17)
- [ ] **People and projects as Memory groups.** Trigger: Mem's list returns labels, or its people graph (`m identity`) leaves Labs.
- [ ] **The partner offers S2 itself** ("want me to ask your terminal Claude?"). Trigger: Mem's contacts say what a session is working on; then a persona change with its eval scenario.
- [ ] **A human comprehension test of 试试看** (does a developer paste the words into the terminal, not into Ducter?). Trigger: D321 reviewed.
- [ ] **Fix keeps the memory's content**: 改 writes the new words as title and content (D304's way). Trigger: Mem's update takes a title alone without losing what the content adds.

## Flaky under load (2026-11-17)
- [ ] **`channels-telegram.test.ts` "a picture in Telegram becomes the message's media; a blocked bot
      reads as can't connect"** failed once in a full local run while e2e and other suites ran
      (19 ms, not a timeout); it passed 14/14 alone three times and in three loaded reruns of
      core + web. Capture its error the next time it fails and fix the race. Trigger: the next failure.
- [x] **`channels-wechat.test.ts` "their words come into the one conversation…"** fails alone, not only under
      load, on 2026-11-17 at 03:50 UTC: `wechat().openUntil` reads 03:00:00.000Z, already past `Date.now()`
      (a whole hour, so the window may be computed from a rounded or fixed time). Seen while checking D324,
      unrelated to it. Fixed: the test reads the rig's clock, not the real one.

- [ ] **D325 follow-ups (steer and held words).** (1) Done 2026-11-17 (research/116): live on
      Claude Code, Codex and pi the echo comes at the step the model reads the words, and the
      runner passes a UUID per steer as OAR's `inputId` and matches the echo by it (Claude Code,
      Codex; DeepSeek Harness by source), else by words (pi). Left: **DeepSeek Harness live**, once
      it is installed on a test Mac. (2) A worker on a Ducter before D325 sends no echo: its steers
      stay "at its next step" until the turn ends; one before this change matches by words.
      Trigger: the author's live review.

## The 0.0.70 live walk (research/124, 2026-11-17)

- [x] **The partner doesn't see what the person says straight to a task** (F1). Done in D340. Live, it called the
      person's own README, NOTES and `sleep` requests unrequested, steered the task to stop, and offered
      to delete the files. Proposed: a report carries the person's own words to that task since the
      last report, marked as theirs. Needs a Dn and the partner eval (D175). Trigger: now.
- [x] **D332 (3)'s unasked connect from a second home** (F2): done in D340 (only the person's own home connects by itself). a home with its own data folder on a Mac
      whose Mem has no Ducter connection connects itself. Proposed: unasked only for the default home;
      others on the switch or **Receive here instead**. Built (D324 (2): a second home never connects beside the first on its own).
- [ ] **The partner's `wait_for` description** still gives its examples as 「中文 / English」 pairs, which
      a task copied as both (F7; the task tool is fixed). Trigger: the next partner-tool change (D175's eval).
- [ ] **D348 walked live** (F8's small things, closed against the demo cores): a real wait with a long
      reason in a 544-px pane, held words after a real Stop, a locator jump in a real long session, two
      reports of one folder task saying the undo line once. Trigger: the next live walk.
## D341: 待办来源 / To-do sources (2026-11-17)
- [ ] **Jira** as an adapter (`/rest/api/3/search/jql` with `assignee = currentUser() AND statusCategory != Done`, ADF comments, done as the one workflow transition into the done category, asking when several fit or fields are required; Data Center from a worker inside the company network). Trigger: the first person who asks for Jira, or a second tracker request.
- [ ] **A company's own tracker** through an MCP or HTTP adapter (list mine, get, comment, set done, a link) on `SourceAdapter`. Trigger: a team asks with its tracker's API in hand.
- [ ] **GitHub through a connection** (the person's OpenConnector or oo GitHub) when the home has no gh. Trigger: a home with GitHub in its accounts and no gh.
- [ ] **A vault on a worker** (the Obsidian adapter runs where the vault is, like D197's folders). Trigger: someone whose vault lives on another computer than the home.
- [ ] **Undo for a tick in Done for you** (untick; the adapter already does it). Trigger: the first person who wants a tick back.
- [ ] **New ones in the morning note** (D165's limits) instead of their own line. Trigger: the author says the 3-hourly line is noise.
- [ ] **`set_todos` read by people** (D348: five LLM raters only). Trigger: the next comprehension test with people.
- [ ] **Live checks:** the author's gh and a real (copied) vault on iCloud and Obsidian Sync with the note open in Obsidian. Trigger: before calling D341 done.
- [ ] **Several GitHub accounts** (one source per home's gh today). Trigger: someone with a work and a personal account on one home.
- [ ] **D357 live:** On hand's group and fold against the author's real GitHub (557 assigned, the review requests, a mention), the hand-over landing in the repository's folder, the rate limit while typing fast in the fold's Find. Trigger: before calling D357 done.
- [ ] **D357: the review list's own count of pages** (search caps at 1000; a person with more sees "more" stop there). Trigger: someone past 1000 open in one scope.
- [ ] **D357: a mention not assigned to the person** (search `mentions:` alone) is not offered: D341 takes what is assigned. Trigger: the author asks for mentions they aren't assigned.
- [ ] **D359 live:** the sort against the author's real GitHub (557 assigned) on the real cheapest model: what it costs, how long, whether the groups are right (a hand-check of 50), and a pre-read of a real PR. Never run here. Trigger: the author's home on this build.
- [ ] **D359: humans on the pile's look and words** (research/130 is LLM raters only; the en sentence was edited after the round, not re-rated). Trigger: the first three people who connect GitHub.
- [ ] **D359: linked PRs as a signal in the sort** (an issue with an open PR of the person's, or one merged). Today the model sees only the issue's own words. Trigger: the sort puts a done-by-PR issue in "do".
- [ ] **D359: each clear a little brighter** (the nth of the day lifts a slightly warmer page; no sound). Borrowed idea, held. Trigger: the author asks for more delight in the tick.
- [ ] **D359: 这类不用告诉我 on the morning's to-dos find** mutes nothing today (the find isn't the engine's). Trigger: someone taps it.
- [ ] **D359: a decide answered "later" or a close "kept" is remembered only until the issue changes** (its verdict is made again). Trigger: the same issue asked twice.
- [ ] **D359: the pile's sheets on the phone apps** (the iPhone and Android clients show the pile only through the web view). Trigger: the phone apps' On hand.

## What changed after an update (D344)

- [ ] **Walk it live:** update a real home and the Mac app from 0.0.72 to the first release with D344; the partner's line once, in the right language, and not after reading the card's notes that day. Trigger: due, D344 has shipped; the next update walk.
- [ ] **The Android card's See what changed** on a phone (it opens the browser; the page hears it was read). Trigger: the next Android update walk.
- [ ] **In-app notes** (a sheet with the whole section instead of the website). Trigger: someone without a browser at hand, or the site unreachable from mainland China.
- [ ] **A zh What's new page** with the zh lines (the data is parsed already). Trigger: the site goes bilingual (design/site.md).
- [ ] **Month folds** get long while every release is in one month (69 in November 2026); fold by week if a month passes ~40. Trigger: the author finds the list long.

## D345: 连上 GitHub, guided (2026-11-18)

- [ ] **Live check:** a fresh Linux home without gh, as root and as a plain user, and a Mac with and without Homebrew: 连上 → 装上 gh → the code → connected. Trigger: before calling D345 done.
- [ ] **Install on a worker:** New task's clone on a worker without gh still says how to install it by hand. Trigger: a worker without gh reported.
- [ ] **Keep the pinned gh current:** a Ducter release moves `GH_RELEASE` (`packages/core/src/gh-install.ts`), and the home replaces its own copy. Trigger: the next gh security release.

- [ ] **e2e flake (2026-11-18):** "all → done in order" (Update all finished by the restarted home) failed once at 16/17 during a network drop, passed 33/33 on rerun. Trigger: it fails again; then read the log for the plan step that stalled.

- [x] **iOS 27 SDK before April 2027 (ITMS-90725):** the TestFlight job runs on GitHub's `xcode-27` runner. Still to confirm: Apple's mail for the first upload from it has no warning, and iPhone Duo is full screen (D176).
- [ ] **D360: humans on the group's words and card** (research/133 is LLM raters only). Trigger: the first person whose split runs in a group.
- [x] **D360: handed-over to-dos grouped by what they share**: done by D385 (a hand-over of two or more is a group; a subject is found by meaning).
- [ ] **D360: a group by hand on the Mac** (the web has the selection bar's **放进一个分组**; the Mac has no multi-select on On hand yet, so it is the partner's words there). Trigger: the Mac's On hand gets selection.
- [ ] **D360: the keys walk a group's parts** (j/k skip the parts inside a group card on both clients; each opens by click). Trigger: the author walks On hand by keys past a group.
- [ ] **D360: a group's parts on the phone apps** (iOS, Android draw the parts as their own cards). Trigger: the next phone On hand pass.
- [x] **D365: a contrast floor for faded "not set up" marks.** Done in D374 (2026-11-19): grey and the muted ink, never transparency, 3:1 at the least (`theme/faded_test.go`).
- [x] **D374: a dark cast for `token_ink`** (the token of an agent with no coin of its own is ink on the dark card, faded or not, about 1.2:1). Done 2026-11-19 the D213 way: `token_ink_dark`, the same token re-cast in bone clay (`tools/art/coins.py` TOKENS_DARK), about 10:1 on the dark card and 7:1 faded; the Mac picks it by `theme.Clay`/`FadedClay`, the web by `coinSrc`, and a signed-out one is grey and toned, never see-through, on both (`theme/faded_test.go` keeps 3:1 for it faded and unfaded).
- [x] **D365: the server home's versions row.** Done in D374 (2026-11-19): rows under hairlines, the version and 检查更新 at the right end.
- [ ] **D365: the Settings pass in the real Mac app and the iOS Simulator** (this pass used the Mac's test renderer and headless Chrome at 390). Trigger: due, D365 has shipped; the next release walk.
- [ ] **D372: an errand run live on the fast tier** (Sonnet booking and comparing on real sites vs Opus; research/142 only infers it). Trigger: the author's next hotel or flight task on the home.
- [ ] **D372: Codex's fast tier** (which of sol/terra/luna/astra is faster and lighter on the plan; nothing Ducter reads says). Trigger: Codex lists a tier, or a measured run.
- [ ] **D372: limits by kind** (keep the smartest's limit for code by the limit left, not only by kind) waits on D133's reported limits. Trigger: D133 built.
- [x] **D372: a preference only in Mem.** Done in D379 (2026-11-19) for a memory the partner's recall returns: read by code, applied, asked once to keep.
- [x] **D372: the unsaved-preference eval** (`kind-never-unsaved-zh`). Done in D379: Ducter applies it by code.
- [ ] **D379: a Mem-only saying the partner never recalls** (said to another tool, never in this conversation) still waits for a recall; a quiet Mem search for agent sayings (one query per agent, a few times a day) would catch it. Trigger: a task goes to an agent a memory says not to use, with no recall in that turn.
- [x] **D401: a where said in passing** ("要登录的网页都在 MacBook 上做", "验证都去 haswell"): D538 keeps it as a computer rule (rule_save place, no agent), shown on that computer's card.
- [ ] **D402: Discord read as the person** (a user connection, not OOMOL's bot): watch it when a source offers one with mentions and DMs. Trigger: such a connector in oo or OpenConnector.
- [ ] **D402: the morning note names an account it couldn't read** ("Discord 还读不了") once, the first morning after it stopped. Trigger: a person who never opens Settings › Accounts asks why Discord was never mentioned.
- [ ] **D379: sayings in other languages** (the parser knows zh and en words; a ko or ja saying is not read). Trigger: a person who says it in another language.

## Continuity first (D373, `conversation.md`, research/143)

- [x] **D373: a continued task moves to the computer its follow-up needs**: built by D376.
- [x] **D373: continue the person's own sessions from the conversation**: built by D376 for the home's sessions.
- [ ] **D373: watch it on the home** (how often the second look fires on separate work, and whether a long-lived continued session needs a fresh one sooner). Trigger: due, D373 has shipped; a week of the author's use read from his Log.
- [ ] **D373: Claude Code resume days later, live** (Codex verified on hel; Claude Code only per research/03). Trigger: the first Claude Code task taken up again after its session was parked a day.

## D383: 给你做的 / Made for you (`made.md`, research/152)

- [ ] **Save to… (I3)**: a made thing written into a folder or a repo's main checkout, never committed, 7-day undo (I-results IQ4). Trigger: the first "把那份放到项目里".
- [ ] **Versions of a document** (I3's 第 n 版 / What changed; D439: 改一下 makes a new file under the same name and both are listed). Trigger: a follow-up that rewrites a document a task made, or the author asks for the earlier one. (Merged with D439's item.)
- [ ] **Share a link (I5)**, with the pre-share check (IQ6, IQ7). Trigger: Ducter Edge.
- [ ] **Take one off the list** (not delete the file): the person's own "not this one". Trigger: a person who asks to hide one.
- [ ] **Find by what is inside a written file** the home never read (only its name, the words around it and a block's cells are searched today). Trigger: a miss in the author's use where the words were only inside the file.
- [ ] **Walk it with weeks of a real Log** (the author's home): ranking, noise from coding tasks' written docs, and the raters' line with people. Trigger: the next live walk.

## Waiting for your reply, with the reply written (D403, research/164)

- [ ] **Read OOMOL's Gmail send schema** (`oo connector schema` for `gmail.reply_to_thread` and
      `gmail.send_email`: field names only) and check `replyInput` maps them; then one real send to
      the author's own address, on his Go. Trigger: before the release that carries D403 is called verified.
- [ ] **On hel, three days after it updates:** waiting finds said per day, how many taken (Go) or
      sent, how many 撤回; the 11-12 kind of stranger relay never said. Trigger: due, D403 is on hel; three days of its Log.
- [ ] **A drafter eval with a real cheap model** over synthetic threads (zh, en, ja): the thread's
      language, the person's voice, no invented fact, a check line when the answer needs one.
      Trigger: before widening drafts beyond Gmail.
- [ ] **Drafts for Outlook and chat DMs** (Slack, Discord), and "answered elsewhere" from the person's
      own chat messages. Trigger: the first person with Outlook connected, or a Slack find held twice.

## D407 / D624: a routine fills an app (`apps.md`)

- [ ] **D528 on hel**: the review loop's next rounds after release: a request that comes mid-round in that round's report and said once; no 之前的记录接不上了 at a round's start; times in the author's zone in reports and `wait_for` reasons. Trigger: due, D528 is on hel; the next live walk on hel.

## D405: 小应用 / Apps (`apps.md`, research/166)

- [ ] **Open the Mac's app window in the real app** (the test renderer draws no web view): the scheme, the long poll, the theme, a resize, Cmd-W. Trigger: the next run of the built app.
- [x] **The Mac window's own line to change it, and 改回去**: built (D410 (6)).
- [ ] **Sharing an app** with someone: a link, their own data or a shared copy, viewer-pays and a first-use consent (research/166 §3). Trigger: Ducter Edge, or the first "发给她用一下".
- [x] **Point to change, Phase 1: Your apps** (D704; issue #294, HamsteRider-m): **点选 / Point** beside 修改, the bridge's overlay in a closed shadow root with adopted stylesheets (accent outline, numbered pins and one-line notes, several queued, Esc not while IME composing), the pins as chips in the app's edit composer, and one turn of fenced `<ducter-refs>` anchors (selector with generated ids skipped, role, accessible name, allowlisted attrs, text ≤ 140, HTML ≤ 350, the note) the partner lands its find/replace on; web, phone and Mac, no CSP or network change. Code `packages/protocol/src/app-point.ts`, `apps.ts`'s `appDocument`, the web `apps.tsx` and the Mac's `appwin.go`; shots `.shots/point294/`. Trigger: the lead's and the author's review.
- [x] **Point to change, Phase 2: the workbench's Preview** (D706; issue #294, HamsteRider-m): one quiet **点选 / Point** in the Preview toolbar beside the widths and Reload, D704's same overlay injected by the home's preview proxy into the page's text/html **only while on** (an external same-origin script at `/__ducter/point.js`, the page's CSP untouched, the page served byte for byte when off), pins believed only from that frame at its exact origin, each carrying the page's url/route/viewport; the pins as chips in the opened task's composer and one `task_send` fenced `<ducter-refs>` (D704's shared cleaning, escaping and overlay; one source of truth in `packages/protocol/src/app-point.ts`). Web and phone, no CSP or network change; the web bundle rebuilt. Checked end to end through the real proxy in headless Chrome; shots `.shots/point2/` (1180/390, zh/en, light/dark). Trigger: the lead's and the author's review.
- [ ] **Point to change: file previews and long replies** (the issue's follow-up; separate from the workbench's pages): the same highlight → pin → chip flow in the file viewer (Markdown rendered and source, tables, reports, code, PDFs) and on the partner's long replies and task transcripts — the Mac's reply menu and touch's Select text become the same chip — sent in one turn as `<ducter-refs>`. Trigger: Phase 1 used for real once, or the first time the person points at a file or a reply by hand.
- [x] **Point to change, Phase 3: the workbench's Browser page** (D735; issue #294): 点选 in the Browser page's bar; a click on the frame is read by the home in an isolated world (`DOM.getNodeForLocation` + the overlay's describe code), never input; the pin joins the same chips, its page the tab's address with keys hidden. Web and phone; shots `.shots/issue294/`. Trigger: the lead's and the author's review.
- [x] **Point to change: diff and file lines** (the rest of D214 (3)): built as 引用 / Quote's lines (D1160, `remarks.md` "Lines of code"); shots `.shots/line-notes/`.
- [ ] **Lines of a file's own view on the Mac** (D1160 has them in Changes there, and in both on the web). Trigger: the Mac's file view is next touched, or a person asks.
- [ ] **Continue in your terminal, wider** (D1161): a real worker's task, an old worker's refusal seen for real, Open Terminal by hand on the Mac (the loop itself was run with a real Claude Code and Codex, 2026-12-26); then pi (its own way to open a session by hand), a `/clear` there, the terminal the person uses rather than Terminal. Trigger: before it is said on the site; the rest when someone asks.
- [ ] **Closing an agent's session takes about 10 seconds** (seen with Claude Code and Codex, 2026-12-26: a quiet Claude Code session stayed until the end of OAR's grace). Someone waiting for their terminal feels it. Trigger: the next look at OAR's close.
- [x] **Point in the Mac's Browser page** (built, D765): 点选 in the watch's bar, `live_point` on the Mac, the pin outlined on the frame and a chip in the Mac's task composer (the shared `pointChips`), `task_send.points` with the pin's page, a resend carrying them; Mac view tests `livepoint_test.go`, shots `.shots/mac-quote/`. Trigger: the lead's and the author's review.
- [ ] **A keyboard way to 引用 / Quote on the Mac.** remarks.md proposed ⌘⇧Q "only if nothing has it", but it is macOS's own Log Out in the Apple menu, so it is taken; and a menu-bar item would need the window's current selection, which MyGo v0.10.0 doesn't give a view outside the element's own menu. Trigger: a person asks for one, or MyGo exposes the focused selection; then pick an unclaimed key and put it on one menu item (D573).
- [ ] **Point's hover outline on the live view's frame (web and Mac).** Point in the Browser page has no hover outline on either client (a CDP read per pointer move over a slow link); its ring confirms a pin for 2.4 s. Trigger: the first time a pin lands on the wrong element because the person couldn't see what was under the pointer.
- [ ] **Point in the Mac's workbench Preview**: the Mac's Preview lists the pages a task serves and opens one in the system browser (`benchPreview` → `OpenURL`), not an embedded web view, so there is nothing to overlay there honestly. The rest is ready on the Mac: its task composer takes point chips and sends `task_send.points` (D765). Trigger: the Mac's workbench frames the previewed page itself (an embedded web view on the preview address), which also makes D214's Preview page a page rather than a list.
- [x] **Point's marquee, per-pin × and Clear** (PR #311; issue #294, HamsteRider-m): a fine-pointer drag of 10 px or more picks the controls and rows inside a box (outer wrappers dropped), clicking a pinned element edits its note rather than adding a duplicate, each pin has its own ×, and the bar/chip strip has Clear; Done/Esc opens the composer with the chips; the page never sends; edge-flip and a 44 touch target; the Mac's chips and the page's queue stay in step (`pointRemove`/`pointClear`). Code `packages/protocol/src/app-point.ts`, the web `apps.tsx`/`workbench.tsx`/`point-chips.tsx`, the Mac's `appwin.go`/`apps.go`; shots `.shots/pr311/`. Trigger: the lead's and the author's review.
- [ ] **A one-tap Send from the Point overlay, if a host can trust the tap.** The previewed page and the app page are data; any page script can forge a `postMessage`, so a page-originated `pointSend` is not believed (it could send the person's words without their tap). A trusted send needs chrome the page cannot script (a native bar outside the web view, or a host-authenticated gesture); until then **Done/Esc** opens the composer and the person's own **Send** is the one send. Trigger: a host proves the tap (the Mac's native bar or the web workbench's own control), or the author asks for one.
- [ ] **An app made by a coding task** (several files, a library, a build) when one file is not enough. Trigger: an app over ~60K characters, or one the partner can't fit.
- [x] **A routine that fills an app** (research/166 §2): built as D407 (`app_data` for a task's or a Keep's app); boards are no longer offered (D624), and the Keep page carries their PR facts.
- [ ] **Offline on the phone**: the last version and data kept in the shell, writes queued. Trigger: a person who opens an app with the home away.
- [x] **Delete** an app: from 你的小应用's 「⋯」 and by asking, with 撤销 (D410 (2)).
- [ ] **An app's card in chat apps** (Telegram, Slack, iMessage get the partner's words only, no card or link). Trigger: an app made from a chat app.
- [ ] **Human raters for 小应用 / App** and its line (LLM proxies only so far). Trigger: the next naming round with people.

## D410: 你的小应用 / Your apps (`apps.md`, research/169)

- [ ] **Human raters for 你的小应用 / Your apps** against 我的小应用 and 小应用 alone (research/169 §4 is haiku, n = 6). Trigger: the next naming round with people.
- [ ] **Bring back a deleted app after its toast or card is gone** (the home keeps it 30 days; no list yet). Trigger: a person who asks for one they deleted.
- [ ] **Ideas from the calendar and routines** on the empty shelf (only noted bookings now). Trigger: an empty shelf with a calendar connected and no booking noted.
- [ ] **Arrange the shelf by hand** (order, folders). Trigger: someone with more than a dozen apps.
- [ ] **The kit on the Mac's own fonts** (an app can't load Bricolage; it falls back to the system font). Trigger: a designer review of an app window.
- [ ] **Rename and delete inside the Mac's app window** (its 「⋯」 brings the main window's shelf forward to do them). Trigger: the author uses them from the app window.
- [ ] **A real phone** walk of the shelf and the app sheet (shots are headless Chrome at 390). The shelf (empty) and the app's card were seen in the iOS Simulator as D447; the open app sheet and a real phone are still owed. Trigger: the next iPhone build. Check: `ducter check run ios-device`.

## D413: 不用问我的 / Without asking (`core/src/standing.ts`)

- [ ] **More actions than PR reviews** (issue comments outside To-do sources' own standing go, replies in a chat app, a reply to one named person's mail). Trigger: the person says "don't ask me" about one of these (the partner already says Ducter can't keep it yet).
- [ ] **The settled round card's footnote** (**说好之前，什么都不会发到 GitHub。**) still shows under a card whose drafts went as said. Trigger: the next pass on the round card.
- [ ] **On hel:** check after the upgrade that the 11-19 saying was backfilled (`[standing] kept 1 …` in the log) and the next round posts with one line. Trigger: due, D413 has shipped; the next live walk on hel.

## Positioning (D414)

- [ ] **Apply the GitHub description and topics** in `design/positioning.md` (by hand, `gh repo edit`). Trigger: the author approves D414.
- [ ] **Re-rate the share image** with D414's longer line at thumbnail size (the 2026-11-18 five raters). Trigger: before the next launch post.
- [ ] **Human raters for D414's line and paragraph** (LLM proxies only so far). Trigger: the next round with people.
- [ ] **Name more agents in the paragraph** as they are verified end to end (`apps/site/src/lib/agents.ts`; none named before then). Trigger: an agent moved to `today`.
- **D415's words and the live run.** 分类, 移出, 清掉旧的再试, 只开始，不留言 read by humans; the comment-first reading (`commentFirst`) on notes no rule catches (a model in the find's one call could read it); the hand-over replayed on the author's MacBook with his real nowledge-mem (the lock fix is checked only with a git that fakes hel's lock). *Trigger:* the next human panel, or the author's next hand-over.
- [ ] **Name the kit's `k-select` in the partner's app tool** (D421): the description still offers only the chips for a choice; adding it needs a fresh partner eval (D175). Trigger: the small-apps branch next changes the tool.
- [ ] **Look at the clay menus on a real Mac and iPhone** (D421; headless shots only so far): a menu near the window's edge, VoiceOver on a drawn menu, a long-press menu in the iOS Simulator. Trigger: due; the next release walk.

## D422: small apps to the bar (`apps.md`, research/174)

- [x] **An empty app that answers first.** Built as D431's first state (the answer says what it will show, ghost rows, the add open; the kit, so old apps too). Something true to show from Done for you's payments stays open below.
- [ ] **A generated clay mark.** Made once in the background after an app is kept, where Codex or Antigravity is signed in (the trial: 85 s, 19–44K tokens, a cut-out step), the drawn mark until it lands and when it fails; never blocks the make. Trigger: the author asks for it, or an image harness Ducter already runs.
- [ ] **Walk 4 and 5 end to end with a real partner** (change by talking with the strip; a routine given by words). Trigger: before the next release that touches apps.
- [ ] **People as raters** for first-open value and the marks (LLM proxies only). Trigger: the next naming round with people.
- [x] **Known items into `data`, not the file.** Built as D431: a literal list of the person's items is lifted into data on make, change and open; rows written into the markup are linted and carried in `[apps]`.

## D431: the first state, things in data, the loop walked (`apps.md`, research/181)

- [ ] **The first state from something true.** An empty spending app could open on this month's payments from Done for you (behind a confirm), not only an outline. Trigger: a person with payments in Done for you who makes a spending app.
- [ ] **Rows written into the markup, moved.** Today they are linted and named in `[apps]`; the partner moves them only when it next changes the app. Default: offer it under 换成新样子's words when such an app is opened. Trigger: an app with its items in the markup that the person ticks and loses on another device.
- [x] **An app window follows the Mac's appearance live** (D443 found it; done as D446: `AppBridge.Theme`
  on mygo's theme change): the Mac tells the page dark or light
  once, when it opens (`app_open`'s `dark`, checked in dark in `.shots/followups-443/`: it reads right); switching
  the Mac's appearance with the window open leaves the app in the old look (the web posts `theme`). Default: send
  `{t:"theme"}` through the bridge's events on mygo's theme change. Trigger: the next app window change.
- [ ] **The walk on the real Mac app and a real phone.** D431 walked web wide and phone (headless Chrome) and the Mac's window in its test renderer; the Mac's web view and the iPhone were not driven. Trigger: the next run of the built app.
- [ ] **People as raters for the first state** (LLM proxies only). Trigger: the next naming round with people.

## D427: a task in rounds is kept (`core/src/loops.ts`, research/177)

- Seen live: `2026-12-06-loops.json` (pass, linux, Ducter 0.1.185)
- [x] **See it on hel after the upgrade.** Seen live: `2026-12-06-loops.json` (pass, linux, Ducter 0.1.185, the line above). The review loop is recorded as a loop with nothing said (it already runs since 10:37); watch one round report done and stay on 等下一次. Trigger: the next release on hel. Check: `ducter check run loops`. Tried live on hel (0.1.30): a false fail, a replaced waiter's cancel read as the task's (fixed in D506); run it again after the next release.
- [x] **Say a round, not "done", in the report tool.** A task in rounds could be told in its wake text that a round's end is `progress` (D427 makes "done" harmless, but the words would match). Default: add one line to the wake for a task in rounds. Trigger: a task tool change with its eval. Done as D429 (the wake's round paragraph).
- [x] **A computer's name on the late card for a worker.** The keeper names it only when the place names a paired worker; a home's own task says "its computer". Trigger: the first late loop on a worker Mac. Done as D429 (named wherever known, the home too).
- [x] **Move a late loop to a computer that is awake** (the late card's second choice, D157). Default: offer it when the loop's place can move. Trigger: a loop late twice in a week for the same sleep. Done as D429 (换到醒着的电脑上跑; not for repo or folder tasks).
- [ ] **Condition loops live.** `look` re-arms a check, event or judge loop; none seen live yet ("CI 挂了告诉我" as a task in rounds). Trigger: the first one on hel. Check: `ducter check run loops` (both kinds).
- [x] **Mac ⋯ on the clay menu (D421).** The card's ⋯ is still the popover that holds 改时间 and 多久跑一轮 inline; move it to `menuButton` with a 多久跑一轮 submenu once 改时间 has a sheet of its own. Trigger: the next Ongoing pass. Done as D429.
- [x] **The iOS Simulator** for the phone card (web shots at 390 only). Done as D447 (Ongoing, light and dark at Accessibility Large: nothing to fix).
- [x] **"How is my loop doing?" in one line.** `loop-status-en` failed both haiku runs and `loop-status-zh` once (too long, the rhythm left out, other tasks' news added). Default: routine_list returns a ready line per item (rhythm, next, health in words) and rule 15 says to answer only about the one asked. Trigger: the next persona or tool change with its eval. Done as D429 (routine_list's say; eval numbers in D429).

## D429: a loop in one line, and run where it can (`core/src/{ongoing,loops,work}.ts`)

- [ ] **Move a repo task's loop too.** A repo task is never offered 换到醒着的电脑上跑 (its move pushes the branch, task_switch's own Go). Default: the card's Go names the push ("推送分支并换到 {name} 上跑") and passes confirmed. Trigger: the first late repo loop on a sleeping worker.
- [ ] **Check the home's agent before offering it.** The home is offered for a worker's task without knowing the task's agent is signed in there (the move says so if not). Default: read the devices frame's harnesses once per sweep and offer only where it is. Trigger: a move that fails for a sign-in.
- [ ] **Move back when it wakes.** After a move the task stays on the awake computer. Default: say nothing; the card's where shows it, and task_switch moves it back. Trigger: the author asks for it back twice.
- [ ] **See the move live on hel** with a worker Mac asleep. Trigger: due, D429 has shipped; the next live walk on hel.

## The iOS Simulator pass (D447)

- [ ] **Hide WebKit's form bar** (↑ ↓ ✓ above the keyboard) in the iPhone app, as messaging apps have none:
  only through a swizzle of WebKit's private content view. Trigger: the author finds it in the way.
- [ ] **Mobile Safari's keyboard pan** (Ducter in Safari, not the app): the page still moves up under the
  status bar for the composer. A page-side `scrollTo(0, 0)` didn't hold in WKWebView; try it in Safari
  itself. Trigger: a person using Ducter from Safari's Home Screen icon.
- [ ] **Drive the Simulator for the rest**: talk hands-free with a real recognizer, the live view of a
  checkout, the document card with its printed pages, the long-press menu (todo D254) and a sheet's field
  with the keyboard up, in the app. D447 saw them in Playwright's WebKit only. Trigger: the next iPhone build.
- [x] **Fixed heights elsewhere** at a larger text size: D447 fixed the ones on its surfaces (On hand's
  strip, Your devices' rows); D452 swept `height: Npx` on the buttons, pills, chips, fields and rows that
  hold words (`height: max(Npx, rem)`) and the two lists whose row height is in code.

## Offers, not interruptions (D453)

- Tried live: `2026-12-06-offers-week.json` (fail: 64 offers in 7 days, 9.1 a morning, 5 taken up. By day 21, 12, 14, 8, 3, 4 from 11-30 to 12-05: 44 are to-do offers, which D781's cap of three a day (12-02) brought down; 13 are the partner's own and 7 picks. Run again on 12-09 for a week inside the cap)
- Tried live 2026-12-09 (12-02 to 12-08): 45 offers, 6.4 a morning (5.3 the last three days). By kind: to-do offers under D781's cap 0–2 a day since 12-04; 19 time-sensitive review requests outside the cap by design (8 of them 12-07 and 12-08, the person took 7 and replied to the 8th); the partner's own finds 2–4 a day. The check now says the time-sensitive ones beside the bar (how many, how many taken) instead of in it: the week reads 3.7 a morning (fail), the last three days 2.7. What is left over the bar is the partner's own finds; and four of the review requests were on nowledge-co/mem, which the PR review Auto (D806's `reviewCover`) should take once it runs there
- [ ] **The live check on hel:** a week of offers on 有用就说 (how many a morning, what was taken up, the weights it learned); the replay estimate (research/197 §4) is a python approximation of the detectors. Trigger: due, D453 has shipped; a week on hel inside D781's cap (the Tried live lines above). Check: `ducter check run offers-week` after a week; D464 built the readout: `ducter proactive week` on hel answers it. (Two identical items merged.)

## attention-week: run the built check on hel after the next release

- Seen live: 2026-12-07, `ducter check run attention-week` on hel (0.1.189): fail, over budget on 2026-11-30 (17 interruptions, 15 to-do offer cards) and 2026-12-01 (8), all replayed days before D871's offer fix; result in `/home/w/.ducter/checks/2026-12-06-attention-week.json`. Run again a week after 0.1.190 (D872) to read logged days.
- Tried live: 2026-12-07, by hand before release (a read-only Python port of the same rules, checked
  against the TypeScript on a random Log; counts only; quiet 23:00–08:00 Asia/Tokyo, also when done
  on, 3 phones). Fail: interruptions a day 17, 8, 14, 7, 4, 2, 0 for 11-30..12-06 (11-30 from 01:30),
  of which to-do offer cards pushed alone 11, 4, 8, 2, 0, 2, 0; to-do offer cards 15, 7, 6, 2, 0, 2, 0
  (D781's cap of three held from 12-03); offers with a find (notes, fold-ins, picks) 1, 6, 4, 1, 3, 3, 2; no "now" note at night,
  no call question; asks held overnight 13 in the week, 3 of them still unseen at 08:00 and sent in
  that morning's one push; done pushes 9, 7, 5, 13, 19, 15, 9 (the author's setting, outside the budget); asks
  18, 9, 11, 10, 8, 2, 4; tasks done 170, 129 of them silently.
- [x] **A to-do offer card was pushed like an ask** (found by the run above): fixed in D871
  (6); the pusher now skips `offer` as it skips `findId`, a time-sensitive one still goes.
- [x] **Done pushes, 5–19 a day on hel**, all from the person's own 做完了也说一声 / Also say when
  something's done. Idea: under that setting, finished tasks go as one push at the next quiet gap
  (or at most one an hour), naming how many, instead of one per task inside the 15-minute
  coalescing; a failure stays its own. Needs its own decision (it changes what the setting means).
  Trigger: the lead's call, or attention-week's done pushes still over 5 a day after a week of
  `push_sent`.
  Done in D872: one push at most once an hour, naming how many; a failure alone.
- [ ] **Re-run attention-week on hel a week after D872 ships**: a week of what reached the author
  against the attention budget (D871, `design/connectors.md` §5.2); done pushes a day should fall to
  the waking hours' count at most (≤ 15) and, on the author's days, to a few. Trigger: a release with
  it on hel and a week of `push_sent`. Check: `ducter check run attention-week` (it reads core's
  `push_sent`). (Merged with the first attention-week item, whose run is the Seen live line above.)

## Counting the aha (D464)

- [ ] **Run it on hel for a week** (research/201 #6) and cite the result in research: offered, taken up, the 1/20 line, by source. Trigger: a release with D464 on hel and a week of mornings.
- [ ] **The partner answers "你这周提醒得怎么样 / How have your offers been this week?"** from the same report, in one plain line, only when asked (a partner tool: D175's eval twice). Trigger: the author asks it twice, or a person does.
- [ ] **A reply typed without 回复** on the find ("那个续费帮我看下") is not counted as replied: an undercount. Match a message to the morning's finds by the partner's own reading, if the count starts to matter. Trigger: the author's week shows replies he remembers that the count missed.
- [ ] **The phone apps' opened:** the web and Mac send `find_open`; the iOS and Android shells use the web client; a native view of finds added later must send it too. Trigger: a native finds view.
- [x] **Widen the funnel:** offers from a task's follow-up, Mem and the conversation's loose ends (D458, research/199). Still open: service notices read closely past `NOTICE_DAY_MAX` (89 left unread a day on hel). Trigger: a week where the author takes up at least one offer and the mornings stay at one or two.

## Offers from past the accounts (D458)

- [ ] **The live check on hel:** a week with the spotter on: leads a morning, what was offered and taken up, the spotter's tokens. Trigger: due, D458 has shipped; a live week on hel. Check: `ducter check run offers-week` (the spotter's tokens are not in the Log; read them from Settings).
- [ ] **The real Mem's search for preferences and decisions:** the fake returns what a semantic search plausibly would; measure what `nmem m search` returns for the gatherer's queries on the author's Mem. Trigger: before tuning the queries. Check: `ducter check run mem-shapes --query <words>` (shapes and counts).
- [ ] **A real-week eval set:** the offers eval's weeks are synthetic (19 planted goods); build one from the author's own tasks and conversations (gold marked by him). Trigger: the first week of live offers.
- [ ] **Failures whose cause is fixed, beyond issues:** a failed task's cause today must be an issue it named; a usage limit reset or a service back up are not leads yet. Trigger: a failed task the author retried by hand after such a cause.
- [ ] **zh line length:** one spotter line was over the 72-character budget and dropped (research/199 §4); ask for a shorter rewrite instead of dropping. Trigger: a second drop seen live.
- [ ] **The model judge's offer prompt measured:** the proactive eval (`packages/partner/eval/proactive/`) still scores the old bar's precision; add an offer-recall measure (what a good partner would offer) beside false alarms for interruptions. Trigger: before tuning OFFER_FLOOR or the weights.
- [ ] **The verdict memo ignores the mode's floor:** a candidate judged on 有用就说 keeps its verdict after a switch to 每天最多 3 条 until its words change. Trigger: someone switches modes and sees a low one.

## The live-check kit (D463, research/201 ★3)

- [ ] **The week-long measures that need the author's judgment** (D437's looks, D439's documents,
  D426/D430's several things in one message): a check that tallies the Log's fires for a week and
  asks the author to mark each miss and each bit of noise. Trigger: the first such week on hel.
- [ ] **A check run against hel from the Mac** (`--home`, as the home commands take): today a check
  reads the computer it runs on, so the author runs it over ssh on hel. Trigger: the author asks.
- [ ] **The offers spotter's tokens in the Log**: `offers-week` can't read them today. Trigger:
  tuning the spotter (D458).
- [ ] **Raters and a phone's frame rate** stay outside the kit (people; the performance panel).

## The partner on Codex (D462)

- [ ] **What Codex still gets wrong that is the model's, not the harness's:** a needs_input relay that adds its own question ("要现在付 73 元吗？"), rich answers on GPT-6-Luna (a chart or a choices question that becomes a task_send or a guess), Bridge lines that explain Spaces, the noticed answer's times. The persona is not forked per model; measure again on the next Codex model before forking. Trigger: a Codex eval below 185, or someone on Codex meeting one of these live.
- [ ] **The correction round's cost:** a line that promised work with no tool costs one more model turn. Count it live (the partner's stats) before tuning the promise shapes. Trigger: a week of the partner on Codex on hel.
- [x] **Codex's read-only shell for the partner** (built, D512): the 0.171 eval saw `commandExecution` in 3 scenarios, so the partner runs with `features.shell_tool=false`. No read tool was added: none of the scenarios needed a file read (the shell ran lookups its own tools already do).
- [ ] **A read tool for the partner on Codex** (D512): with the shell off, the partner on Codex reads no file at all (Claude Code's partner keeps Read/Grep/Glob). Give it a small read-only Ducter tool only when a scenario or a live turn needs one. Trigger: an eval or live turn where the partner on Codex had to read a file and couldn't.
- [ ] **Codex: the clean setup's other holes** (D512). (a) A person's server whose name has a dot stays on: Codex splits a `-c` key on every dot (codex-rs 0.171 `apply_toml_override`), so `mcp_servers."my.server".enabled=false` never matches; fold the person's servers turned off into the one `mcp_servers={…}` table Ducter's own servers ride in. (b) A clean Codex session with an `mcp__` tool denial gets OAR's thread `mcp_servers` table back (`withCodexToolDenials`), and with it the person's servers; none does today. (c) Codex defers MCP tools by model (gpt-6.2-sol: every server behind tool search, Ducter's included); measure the ack latency it costs the partner. Trigger: (a) a person with such a server; (b) the first clean Codex session that denies a tool; (c) the next Codex latency run.

## Settings as the partner's report (D469)

- [ ] **The author's review** of Overview and the speaking heads (`.shots/d469/after`), and a comprehension pass on Overview's labels (运行在, 能看的, 也能找我) with naive raters. Trigger: due, D469 has shipped; the author's next session.
- [x] **Phones and tablets on Your computers** (built, D469 rev.). The Mac reads only `devices` (computers); the iPhone, iPad and Pixel Fold are clients (`reach`). Trigger: when a client can say what it is to the partner beyond a window (lent to tasks, D238).
- [x] **An account's place** (built, D469 rev.: 你的账号在哪儿, each source its own card). The read accounts' marks sit on the home's card; through OOMOL they pass its servers. Show the source's own place (a small cloud beside the home) once D469 is reviewed. Trigger: the author's review.
- [ ] **The needs' buttons go to the pane, not the fix itself** (D469 rev.: a Mem plugin's update and Update all now happen on Overview; still the pane for Mem's questions, a source down, no agent) (去更新 opens Memory where D466's ask stands). Doing the fix from Overview needs each fix's in-place ask there too. Trigger: when a need is seen on Overview often enough that the extra step is felt.

## A task that couldn't start (D472)

- [ ] **An eval scenario for the folder pre-flight** (the partner told "/root/dev/mem isn't on Hetzner Server; it is nowledge-co/mem" offers to clone it there in one line, then opens `{"kind":"repo","remote":…,"device":…}`). No persona or tool description changed, so D175 didn't require it; add it with the next partner eval run. Trigger: the next `eval:partner` run.
- [ ] **A computer's other names** ("hel" for Hetzner Server): `computerNamed` matches a computer's name only, so words that say its hostname don't pin it, and D472's 换到 {computer} 上做 can't offer it. Trigger: a second miss where the person named a computer by another name.
- [ ] **A clone chosen in 选 {computer} 上的文件夹 also adds the project** (D455's sheet adds what it clones). Fine for a repository; check that it isn't surprising for a plain folder. Trigger: the author's review.
- [ ] **Words sent while it starts again** (`task_send` to a task under D472's restart guard) are logged but not handed to that start. Trigger: a person who types right after 再试一次.

## Self-repair (D473, `self-repair.md`)

- **Mid-run rungs.** A task whose agent crashed mid-turn on a worker that stays away: resume from its last checkpoint on another computer by itself (principle 13; today recovery resumes in place and D293 waits). A stuck loop (the same tool call with the same input over and over, or a turn that runs past an hour with no new step): detect it and hand it to the partner like a stall. *Trigger:* `ducter repairs` or a real home shows one of these more than once a week.
- **The partner's own failures counted.** `ducter repairs` counts tasks only; add the partner's turns that timed out, sessions rebuilt, D435 holds and D402 stops per week. *Trigger:* the next robustness pass, or a week where the person had to repeat a message.
- **A partner turn that timed out is re-run by itself** (today the watchdog interrupts and the words wait for the next turn). *Trigger:* one live case of a message left unanswered after a timeout.
- **Phone and capability blocks handed on.** Research/205's 7 phone tasks and 3 capability blocks were real asks, but some had another way (another phone, the partner doing the step with its own connection, D446's hand-over). Give them a typed hand-over like a stall. *Trigger:* after D446's live check.
- **A live run.** The ladder has run on fakes only. *Trigger:* the next release on the author's home: read `ducter repairs --weeks 1` a week later and compare with research/205's 0 of 3.
- **D483 live checks.** On hel: a PR task's check-runs wait over a failed CI with a long log (fires, or tells the task), an expired wait (the task told, nothing asked by code), a review comment and CI's end on an owned PR (one message each look), and a resume in a Chinese-named worktree (the old Antigravity session comes back). *Trigger:* the next release on hel.
- **Owned beyond PRs.** `checkpoint.owns` takes pull requests only; an issue, a deploy, a release or a doc a task owns could wake it the same way. A routine's watch whose look can't be read still backs off silently (D245's rule); say it on the routine's card. *Trigger:* a live case of a task missing news about an issue or a release it owns, or a routine stuck on an unreadable look.
- **Own comments.** A comment the task itself posted (as the person's gh account) wakes it once with its own words; Ducter can't tell it from the person's comment by the account. *Trigger:* a task woken by its own comments more than once a day in `ducter repairs` or the Log.

## Opening the page never blank (D474)

- [ ] **On the author's iPhone against hel.** D474 was reproduced and fixed on the iOS Simulator and WebKit against demo homes; the author's own iPhone was never looked at. Open the web client there (a reload, a second tab, Add to Home Screen) and say what still feels poor. *Trigger:* the next time the author has the phone in hand.
- [ ] **The page's code is 1.6 MB of script and 0.6 MB of styles, sent uncompressed.** Content-named and `immutable` (D209), so it travels once per version, but that once is slow over a phone's link to a home abroad, and `index.html`'s own ground is all the person sees meanwhile. Compress (`br`/`gzip` by `Accept-Encoding`, precomputed at build) and split so the conversation parses first. *Trigger:* a first open over a phone network measured above 3 s.
- [ ] **The greeting opens scrolled under the bar** on a phone (the clay cut off under the header, seen in the D474 shots on both languages). Pre-existing; not D474's cause. *Trigger:* the next phone layout pass (D471's On hand redo is in flight).

## Settings, pane by pane (D475)

- [ ] **The iOS Simulator walk of D475's panes** (this pass used Chrome's device emulation with touch at
  390 and 430). Trigger: due, D474's reload fix has shipped; the next phone pass.
- [ ] **To-do sources' 移除 and Chat apps' quiet actions on a phone**, each alone on a line: fold them into
  the group's last line with its note. Trigger: the author's review of D475.
- [ ] **Try again said back.** 再试一次 says its line at once; when the source still doesn't answer the row
  stays 连不上 with no second word (D404: a retry that met the same lack says so). Trigger: a person taps it
  twice.

## The opened task on a phone (D484)

- [ ] **The Mac in step.** The Mac's opened task still shows a provider's raw error as the agent's
  words (its transcript is Go, `views/transcript*.go`), has no Share, and keeps ⋯ to 取消任务: port
  `providerError`/`foldErrors` (`apps/web/src/task-words.ts`, `transcript.tsx`), the PR chip under
  the waitline, Share (NSSharingServicePicker with the same lines), and 查看草稿 PR for a PR already
  opened; the keys are `i18n-d484.ts`'s. *Trigger:* the author's review of D484 on the web.
- [ ] **The iOS Simulator walk** of the phone's bar, Share (the system sheet only shows there, on a
  secure page) and 这个任务. Chrome's emulation stood in. *Trigger:* the next phone pass.
- [x] **发出去的 / What went out** said in plain words from each command's grammar (D496).
- [ ] **Sent out rows as links** (开了 PR #10847 opening the PR) and the hover's command for a
  heredoc'd line showing its outward part, not its first line. *Trigger:* the next opened-task pass.
- [ ] **D496 live on hel:** a task that declares a PR with a standing request for changes is told
  within a minute of its turn, and doesn't wait on a merge. *Trigger:* due, D496 has shipped; the next live walk on hel.
- [ ] **A waiting task opens at its end** (D271), so on a phone its head (what it waits on, the PR)
  is a scroll away when the transcript is long; the end line says the wait but not the PR.
  *Trigger:* the author asks for the head on open, or the PR in the end line.
- [ ] **D530's step rows take the shared row hover (D529).** D529 has landed, but its paper fill
  (`groundPage()`, web `--sunken`) is the step chips' own ground in the light, so a hovered row would
  swallow its chips; today the rows keep D530's soft tint into their own margin. Either the chips step
  up on a hovered row or the paper's hover gets a second fill. *Trigger:* the next pass on the opened
  task, or the author asks for one hover everywhere.
- [ ] **D530: agy's `invoke_subagent` input keys** are inferred (`Description`, then `Prompt`); check
  them on a live agy run and add the recorded shape to `steps.json`. *Trigger:* the next agy task.
- [ ] **On hand's latest line says a subagent as "做了 1 样别的事"** (D268's tally has no subagent
  kind). *Trigger:* the next On hand pass.

## A task's heavy child and the server's memory (D524)

- **A memory scope per task.** Run each task's harness in its own `systemd-run --user --scope` (or cgroup) with a share of `MemoryMax`, so one task's builds can't starve another's. Needs a wrapper around OAR's spawn per harness. *Trigger:* two tasks on one server starving each other in `memory-watch.json`, or a kill that took a harness rather than its child.
- **Tell the task why its command died.** When the watch records a kill, a one-line runner note to the task whose child it was ("the server ran out of memory; run heavy checks one at a time"), instead of the harness guessing from exit 137. *Trigger:* a task that re-runs the same parallel checks after a kill (hel 2026-11-24 did, three times, before D524).

- [ ] **D534 live through the runner:** a Codex task given `$imagegen …` loads that skill, and a pi
  task given `/skill:name` and `/template` expands them (both are listed token-free today; the
  invocation is INFERRED for Codex and DOCUMENTED for pi, research/224). *Trigger:* the next
  live check on hel with a Codex and a pi task.
- [ ] **D534 OAR gaps** (drafts, not sent; research/224 §3): a structured Codex skill input
  (`{type:"skill"}`) from `deliver`, so `$name` is exact; command catalogs for DeepSeek Harness
  and Antigravity; Antigravity's `/compact` contract. Until then those commands are not offered.
  *Trigger:* OAR publishes any of them.
- [ ] **D534 the marks in the words** are a tint behind them (web) and the text's own colour (Mac),
  not atomic chips, and the Mac's list sits at the composer's start rather than at the caret.
  *Trigger:* the author finds the marks too quiet or wants the list at the caret on the Mac.
- [ ] **D703 (#295) the live checks the issue's matrix owes:** a task's `/` on Antigravity
  under the person's own sign-in (the scratch home answered `not_authenticated`), a DeepSeek
  Harness task on a machine with dsh installed (its skills reader was never run), and a New
  task's `/` against a real worker's catalog. *Trigger:* the next such machine/session.
- [x] **#295 phase 3, the hand-over's note** (D734): `/` and `@` in 给{name}的话 on the web,
  the phone and the Mac, skills only, references fenced after the note in every brief. Trigger: the
  lead's and the author's review.
- [ ] **D703 (#295) reactive ACP command discovery** (a person's own ACP plugin agents: built, D769 — the runner reads `available_commands_update` itself; this item is the OAR-run agents only): Antigravity (`agy acp`) and OpenCode
  advertise `available_commands_update` as a `session/update` notification (private research, 2026-11-26)
  §2.6), often after `session/new`/`load` returns, sometimes twice; consuming it through OAR would
  replace scratch-home guesses for those agents. *Trigger:* OAR exposes the session's
  available-commands state (checked at OAR 0.141.3, D739: not yet; its antigravity adapter
  still drops the frame as metadata).
- [ ] **D703 (#295) Dim's skills:** OAR has no Dim skill inventory, so the task's `/` offers
  none; the skill-reference path is ready for the moment a reader exists. *Trigger:* OAR grows
  one (checked at OAR 0.141.3, D739: `createDimRuntime` still has no `skills` or `commands`).
- [ ] **D739 Claude Code from Claude Desktop's own copy:** OAR 0.141.3 finds a Mac's Claude
  Code inside Claude Desktop's downloads when `claude` is on neither PATH nor `~/.local/bin`, but
  Ducter's probe (`harness-probe.ts`, `which("claude")`) still says not installed there, so the
  card offers an install OAR doesn't need. *Trigger:* a person with only Claude Desktop on their
  Mac, or the next pass on the agent cards.
- [ ] **D739 Bottega:** OAR 0.141.0 added `bottega` (`bottega serve`) as a built-in runtime,
  with a person's line told apart from an event (`InputOptions.origin`); Ducter offers it nowhere.
  *Trigger:* the author asks for it, or a person runs Bottega.
- [ ] **D703 (#295) partner `/` your skills with no live probes:** the fallback reads every
  skills reader until the home's probe first reports what is installed; a home where the probe is
  slow pays one parallel read across all of them. *Trigger:* a fresh home opening the partner's
  `/` before the devices frame has any harnesses.

## Which computer gets which work (D538, `where.md` §24)

- [ ] **Live on hel and haswell:** a heavy verification task the author asks for lands on haswell
  with **hel 内存不够**, and the card's 关于这台 shows both computers' real numbers. *Trigger:* due, D538 has shipped; the next live walk on hel and haswell.
- [ ] **D1216 live:** one Claude Code task runs a command over a minute, and words sent meanwhile are
  read when it goes to the background; the command's end wakes it. *Trigger:* due, before the release that carries D1216.
- [ ] **D1216, words read in seconds:** Claude Code (2.1.286+) takes a message with `priority: "now"`, a
  `uuid` and `origin: {kind: "human"}`: running commands go to the background and it is read at once; without
  support it interrupts the turn instead. OAR's `steer` sends no priority, so this needs an option there, the
  version checked, and only the person's own words sent so. *Trigger:* the next OAR change.
- [ ] **D1216, heavy checks elsewhere from a running task:** no tool runs a command on another of the
  person's computers on a pushed commit. *Trigger:* the author's yes to its shape (what it may run, who sees it).
- [ ] **A real Mem write:** a computer rule mirrored into the author's Space, read back by his own
  Claude Code, then removed and archived (only fakes so far). *Trigger:* the author's go for one
  real write.
- [ ] **D524's memory watch on the card:** the day's out-of-memory stops come from the cgroup's own
  counter; D524's memory watch keeps the biggest process at each stop (`memory-watch.json`), so the
  card could name what was stopped. *Trigger:* the author asks what was stopped.
- [ ] **A per-task memory fence** (`systemd-run --scope` with MemoryMax per task, D524's open item):
  room only keeps a heavy task from starting where there is none; a task that grows after it starts
  is still fenced only by the unit. *Trigger:* another OOM with D538 on.
- [ ] **The ask for a pinned computer without room:** "hel 内存不够，等它，还是现在在 haswell 上做？",
  like D157's asleep ask; today a pinned heavy task just waits. *Trigger:* the author waits on one.
- [ ] **A computer's look on a phone app and the iPhone:** `DeviceView.resources` is on the frame;
  the native apps don't show 关于这台 yet. *Trigger:* the next phone pass.

## Every count a door (D535, `on-hand.md` "Navigation")

- [ ] **The menu bar's count and the Dock badge as doors** to the first item (today they bring the window
  in front where it was). Trigger: the author reaches for the Dock badge and lands somewhere else.
- [ ] **A door from inside On hand** (its head line, or a key such as ⌘J) stepping through 待你处理 while On hand
  is shown. Trigger: the author steps from On hand back to the conversation just to press the count.
- [ ] **The door's step order a person's own** (tasks before the conversation's questions) if the
  conversation's questions keep the stopped tasks a few taps away. Trigger: the author says so.

## The review loop posts what it reviewed (D540)

- [ ] **A loop Keep's `until` reaches its rounds.** `keep_change until` on a loop writes the Keep but not the
  loop's own `until` (loops.ts), so its rounds never hear a goal set after it started. Not synced in
  D540 because hel's Keep `kp_8907c58d86` holds a one-off steer in `until` (2026-11-24 09:47 UTC): synced,
  its rounds would read 「本轮优先直接评审 …#551…」 as the condition that ends the loop. *Trigger:* hel's
  goal cleared (the partner's `keep_change until ""`), then sync both ways with a test.
- [ ] **Clear hel's Keep goal.** `kp_8907c58d86`'s `until` holds the 09:47 UTC steer; the lead has the
  partner run `keep_change until ""` on it. *Trigger:* due, hel runs D540 (0.1.48); the author's Go on hel.
- [ ] **An approval when the review finds nothing.** D540 posts a comment-only review stating the verdict,
  never an Approve (it gates merges). Approvals would be their own standing permission (a new action).
  *Trigger:* the author says approvals may go without asking too.
- [ ] **D540 live on hel:** the next steered round carries the ask in its wake, and a PR with nothing to
  change gets a review on GitHub. *Trigger:* due, D540 has shipped; the next live walk on hel.

## Ducter as an ordinary user (D549, research/225)

- [ ] **Shots of the two new rows**, before the merge: Claude Code's **Won't run as root** row on a
  computer's card (Mac 1000 and 1400; web 1400, 390, 320; zh and en; light and dark) and the
  **Couldn't start: … won't run as root** card with its hint and no 再试一次. *Trigger:* now, the
  lead's review.
- [ ] **hel as an ordinary user.** The author moves hel to the user `w` by hand. Afterwards a Claude
  Code task starts there, `ducter doctor` says `Runs as: w`, and the phone, the Mac and the workers
  reconnect. *Trigger:* the author's move.
- [ ] **DeepSeek Harness as root, live.** Its `root` fact is INFERRED (no root check in OAR's runtime).
  *Trigger:* a DSH build that installs in a throwaway container.
- [ ] **An older root home's own way off root.** Today the docs say: install again as an ordinary
  user, sign the agents in again, connect the devices. A guided move (D504's plan, a same-computer
  case: data, tools, the agents' sign-ins, the unit, the task places under /root) waits for a second
  root home besides hel. *Trigger:* someone else's home is found running as root.
- [ ] **The same-cause guard for a pinned agent with no `replaces`.** task_open refuses the same
  agent on the same computer only when `replaces` names the failed task; a fresh task_open pinning
  Claude Code on a root home is stopped by the chooser (`refuses_root`), but a cause the probe can't
  see (an agent that exits at once for another reason) isn't. *Trigger:* a second loop like hel's
  with a cause the probe doesn't know.

- [ ] **D547 on a real phone:** the composer standing on iOS Safari's keyboard (checked only with an
  emulated visual viewport; the Simulator's Safari never loaded the demo) and the Android app's;
  Overview on the iPhone app at its real text size. *Trigger:* the next build on the author's phone.

## D562: small apps open like the rest of your apps (`apps.md`, research/229)

- [ ] **Add to Home Screen on a real iPhone**: does the app's own Home Screen icon keep the pairing (iOS keeps
  storage per Home Screen web app, INFERRED), and does it open straight into the app? Trigger: the next
  iPhone pass, or the first person who adds one.
- [ ] **Keep in the Dock live, with a signed build**: the bundle in ~/Applications, Spotlight finding it, the
  Dock entry kept across a rename, removed on delete. Trigger: the next release's Mac check.
- [ ] **Notifications or a menu-bar item from an app** (Anthropic's installed artifacts have both). Trigger: a
  person asks for an app that tells them something by itself, more than once. Behind D61 and a Go.
- [ ] **Permission tiers, asked again after each change** (always-on-top, shortcuts, more than a browser can).
  Trigger: an app needs something the sandbox can't give; never before. D61's floor applies.
- [ ] **An app's own process** (its own ⌘Tab entry and running Dock dot, like Chrome's app shims). Trigger: people
  keep two or more apps in the Dock and find them under Ducter's icon.
- [ ] **People as raters** for 放到程序坞 / Keep in the Dock against 添加到程序坞. Trigger: the next naming round with people.

## Memory: updates from any computer, Mem's asks judged, preferences typed (D569, research/232)

- [ ] **Confirm haswell's cause on hel.** Read-only: the devices frame's `loggedIn` for haswell's Claude Code
  (expected false). If it is true there, the cause was the computer read as away; the fix covers both.
  Trigger: the author's next look at Memory on 0.1.69+.
- [ ] **The partner's old untyped saves.** Ducter's own saves before D569 sit in Mem as `context` (e.g.
  「GitHub 评审不想逐次确认」, 2026-11-20), so 你喜欢的做法 doesn't show them. Re-typing them is a write to the
  person's Mem (`nmem m update --unit-type`, judged per memory); behind a Go. Trigger: the author's go.
- [ ] **Send Mem the note** in research/232 (thread distillation silent since 2026-09-25; explicit owner
  preferences typed `context`). Trigger: the author's OK to message the Mem team.
- [ ] **A judge eval for Mem's asks** (a dozen real pairs with known answers, haiku and the brain's model).
  Trigger: a wrong suggestion reported, or a second Mem account to sample.

- [ ] **D918 phase 2 (research/300 §7).** (a) A changed file that came from Mem lands
  on that document: an optional `mem` (a Mem document id) on a shown file in the task's report, its
  brief line, and `mem-files.ts` keying the save by it (`update <mem> --base <latest>`). (b)
  `made_find` looks in Mem's library when the Log has nothing (`artifacts search`, latest versions
  only, at most 3, said as found in Nowledge Mem): a partner-tool change, so the D175 eval and a
  scenario ("the letter my other AI wrote yesterday"). (c) File Mem's asks M1–M9 (provenance on add,
  `add --id`, a view/share link, raw bytes of one file, MCP history/folders/binary update, an upload
  URL, latest-only `list`, a change notice, a library skill in Mem's own plugins); M1 and M2 first.
  (d) A live check: a done report kept by the default on the author's Mem, and a carried task's
  `nmem artifacts search` through the relay. Trigger: the author's review of phase 1.
- [ ] **D566 leftovers.** (a) Verify on the author's Mac that `nowledgemem://source/<id>` opens that artifact in the Nowledge Mem app (research/231 §1, INFERRED) and that `add`/`update`/`folders mk` answer in the shapes the fake guesses; trigger: the author's first real save. (b) A message with several files shows the Mem line under each: consider one line for the message once someone finds it noisy. (c) Mem on the web has no link to one artifact: link to it when Mem has one. (d) Made for you's cards and its Mac window could carry In Nowledge Mem too. (e) A task cannot mark a file sensitive: add the flag if a task ever needs to keep a shown file out of Mem beyond the secret detector. (f) Tighten `artifactOf` to the shape `add` and `update` really answer, read from the first real `mem_file` events in the Log (`raw`); trigger: the author's first real save. Until then a save counts only once `artifacts list` shows it. (D572: the folder half is done, `folder_id`/`parent_folder_id` from nmem's own type; `add`/`update` still wait.)
- [ ] **D572 leftovers.** (a) The first real save on hel after D572: read its `mem_file` events (`op: folder`, `add`; `space` the personal Space) and confirm `folders mk --space-id` and `add` answer as the fake guesses; trigger: the author's next tap. (b) A Space choice in Settings › Memory for keeping files, only if a Mem is ever seen that marks no personal Space and no write default (`no_space` in the Log); until then the line offers 再试一次 and Mem's words, never a 去设置 that would loop. (c) A person whose write default is a team Space gets files in their personal Space: say where it went (the Space's name beside 已存进 Nowledge Mem) if anyone looks for one there. (d) In English at the card's narrowest width a long reason wraps the line's buttons under it; shorter words if it reads crowded.
- [ ] **D575 leftovers.** (a) The author's next tap on hel: the first save asks (`op: space`, `target` {all, key_write_space}); after 只给我看, read the `mem_file` events and confirm `folders mk --space-id <personal>` and `add` landed in the personal Space; trigger: the author's next tap. (b) Other `write_target.reason` values and the shape of an explicit-choice answer were never seen: when a Log's `target` shows a new one, confirm it with Mem's Bridge owner and tighten `writeTargetFrom`. (c) Done by D803: Settings › 记忆 › 文件存到哪 shows where files go and changes it with D575's own question, for future saves only; left: the author's review of `.shots/mem-space-choice/` and the iOS Simulator walk of the phone row. (d) The partner can't answer the question itself (`made_find keep` takes no Space; a tool change needs the eval, D175): it shows the file so the person chooses there; add a `space` to `keep` if people ask in words. (e) Mac shots are in `.shots/mem-write-target/` (1150, zh and en, light and dark); the web's (320/390/1000) and the lead's review of both are owed.

## D573: platform conventions left (research/233)

- [ ] **⌘= pressed live, and a real trackpad swipe.** Zoom In works from the menu (VERIFIED); the key press and
  a two-finger swipe between pages on hardware are owed. Trigger: the next Mac release check.
- [ ] **Spelling and Grammar in the Edit menu.** Checked again for D578: MyGo's text input (v0.10.0) has no
  spell-check option, and `TextRanges` styles only colour and weight, so even with NSSpellChecker called through
  purego a misspelled word can't be underlined in the field nor its guesses put on the field's menu. Needs from
  MyGo: continuous spell checking on text inputs, or a wavy underline in `TextRange` plus the field's context menu
  taking items. Trigger: MyGo ships either, or a person asks.
- [ ] **View › Show Sidebar ⌃⌘S.** Nothing to hide yet: the partners' list shows only with more than one partner
  and has its own control. Trigger: a place gets a sidebar a person may want gone.
- [ ] **Increase Contrast and the system accent.** Not read today. Trigger: MyGo's Preferences reports them.
- [x] **Show in Finder on a file card's right-click and the viewer; a file card dragged out** (D578). Left: Copy
  Path; a drag started before the copy is fetched does nothing (MyGo has no file promise); a real drag to Finder
  on hardware is owed (the views tester can't read a started native drag). Trigger: the next Mac release check.
- [ ] **Scroll position per place across a switch.** Not checked. Trigger: a person loses their place switching
  places.
- [ ] **Android predictive back.** The callback is always enabled, so the back-to-home preview never shows. The
  page should say whether Back has a step (`back.can` over the bridge). Trigger: the next Android pass.
- [ ] **Android share out.** WebView has no `navigator.share`; add a `share` bridge message. Trigger: the next
  Android pass.
- [ ] **Android Back on a device.** `ducterBack` is unit-tested; owed on a phone with a sheet, the viewer and a
  menu open. Trigger: the next Android build.
- [x] **iOS: one back gesture** (D578): WebKit's history swipe is off, the page's edge swipe stays. Owed: a swipe
  on an iPhone (code only so far). Trigger: the next iPhone build.
- [x] **iOS: tap the status bar to scroll to top** (D578): a one-point relay view is the only scroll view saying
  yes; the page moves the view under the screen's middle. Owed on an iPhone: that WebKit's inner scroll views don't
  also say yes (INFERRED; if they do, UIKit scrolls none). Trigger: the next iPhone build.
- [ ] **iOS long-press callout** on images and links outside the viewer stacks on the reply menu. Trigger: the
  next iPhone pass.
- [x] **Web: sheets trap focus and give it back, and are history entries** (D578; checked in headless Chrome).
- [x] **Web: task rows as real links** (D578, `TaskLink`). Left: Past tasks' and the palette's rows open from a
  sheet, not yet links. Trigger: a person opens past tasks in tabs.

## Partner eval after D574 (stable verdicts)

- [x] **The six confirmed regressions** (D577): bridge-own-status-zh, noticed-anything-en, noticed-how-zh, subject-rename-en are fixes against d574; call-quiet-hours-en and continue-trip-zh are noise. Causes: the todos tool's `remove` and a take with no count, the call note's reason on a real clock, and rubrics at odds with the persona.
- [x] **continue-trip-zh's real faults** (D579): neither the second task nor the ungrounded 「十来分钟」 showed in 25 attempts; their causes in the text are fixed (rule 9 and task_open's description had no word for booking what a task found; rule 2a's example gave a number without its ground).
- [x] **continue-trip-zh keeps asking where they fly from** (D579, D581): "Ask only when" now counts the user's own words, an option they take answering what it rests on (a flight home says where they fly from, never asked again). On this code it asks again in 2 of 10 attempts (it was about one in three).
- [x] **Two standing faults the one-answer judge passed** (D581): followup-broadens-en's ack echoed the `(just before this: task ckpt …)` line ("the running HawDB task"); that line now adds that a follow-up's line says the change, never the task, and task_send's answer says the same and to retitle a widened task: 5/5 and 3/3. noticed-anything-en was the eval's clock, not the partner: run before 07:40, tomorrow's 19:40 flight was beyond noticed's 36 h window, so noticed rightly left it out; dots' day is now 17:00 here whatever the hour: 3/3.
- [ ] **continue-trip-zh's other one-off faults** (D581): in the attempts measured for D581, one or two each of an invented 直飞, 朗丽兹定了 read as booked, 您, an ungrounded 一般几分钟, and Shanghai taken as settled at step 2 (on a first wording that named 浦东, since dropped). None repeats; a five-step scenario sums them. Trigger: any one showing twice in a run.
- [x] **The judge's own flips** (D579): three answers and two more on a split, majority taken: 26 → 7 on the 68 most volatile scenarios (the rest never flipped). The checklist form (35) and a stronger judge on splits (17) didn't help and stay as options.
- [x] **The judge's flips on all 308** (D579, D581): measured on all 310 of D581's transcripts, three passes of the kept judge (three answers, five on a split): it went both ways on **6** (saved-card-pasted-zh, mem-no-infer-reaction-zh, where-w6-long-zh, app-prs-known-en, todos-writeback-en, call-quiet-hours-en), $0.92. D579's estimate (under 8/308) holds.
- [x] **AGENTS.md's D175 line** now names `--against latest` (the author's go, 2026-11-25).
- [ ] **People read 待你处理 and 任务** (D586, research/234): the words were picked on haiku proxies only. *Trigger:* the next time two or three Chinese-speaking people try Ducter, show them the bar, the line over the composer and the 任务 page from `.shots/rename-d585/after/` and ask what each means; revisit if either reads as the person's own to-do list.
- [ ] **The rest of D592's copy rules** (D592): Mem's own panes (`memory.go`, `workermem.go`: 接上, 装上, 没弄好, 再看一次, 记得你了, 看看), the remaining 看看 buttons, and the partner's 改好了 on a small app's window were left for D590 and a later pass; a guard test that fails on 改 alone, 停下, 算了, 先不X, 不X了 or 看细节 as a control's word on both clients. *Trigger:* the next copy complaint (D590 is merged).
- [ ] **以后这类直接做 on hel** (D601): the tap, GQ4's offer and the chat apps' third button checked with fakes only. *Trigger:* due; the next live walk on hel: watch a review loop's second round and one task's push ask go by themselves after a tap, and read the Log for a card that offered it on the floor (there must be none).

- [ ] **Dim's install line as a copyable command (D637).** The card says `npm install -g dimcode-alpha` inside its prose, where it breaks across lines; give it the shared copy chip like other agents' commands.

- [ ] **Eval scenarios that fail on main as well as on 0.1.98 (2026-11-27, haiku).** Checked by running them on origin/main (0.1.97) next to the rc: `timer-set-en` (a second message, or no reminder set), `which-phone-ducter-en` (asks in prose instead of `task_open`), and D623's `day-after-zh` / `day-after-en` (the partner says it can't find yesterday's items: the scenario's seeded state likely doesn't reach the partner's view; they have never passed). Not a regression from D633–D637. *Trigger:* the next persona pass; fix the day-after seed first, since a rig fault hides the behaviour it was written to check.

- [x] **The D175 eval for `project_change` (D654, private research, 2026-11-27 §3.2).** Run 2026-11-28: `bun run eval:partner --model haiku --against latest --label projects`, results `packages/partner/eval/results/2026-11-28-haiku-projects.md` and `LATEST.json` (266/328). The new `project-merge-en` passes; `project-merge-zh` passed one of three attempts, and after adding the `[projects]` state line it passed a targeted 1/1. Regressions against the previous result are in the file's Regressions line; the changed scenarios reran, so read them as D574 noise where they went both ways.
- [ ] **The project lens on a real hel (D654).** Built and shot against `apps/web/demo-projects.ts`; owed a read-only run on hel: the column shows mem (10, 在 hel、haswell、Mac 上), mem-backbone (1), nowledge-labs-website (2), 不在项目里 and 电脑上的事; no folder name is a row; a rename made on the Mac shows on the web. *Trigger:* due, D654 has shipped; the next live walk on hel.
- [ ] **A clay of its own for 导入 / Import, and a faithful Lody mark (D655).** The pane borrows `wait_file` and the source row a drawn initial `L`; draw `set_import` (a page of lines being carried in) and Lody's own mark, then use them in both clients. *Trigger:* the next art pass.
- [ ] **The D175 full eval on the merged branch (D651, D655).** `tool-budget`'s freshness guard is stale before this branch: D651 turn 2 restored the persona and two tool descriptions to their earlier bytes, so `LATEST.json` (`b87676bfa03d7f60`) no longer matches the branch's persona (`e76f278ad7bfa034`) and the lead's one full eval per release settles it. *Trigger:* the merge.
- [ ] **Blanking imported bodies on removal, if a person asks (D655).** Removal hides them from every list and search; D651's `forgetIn` extension is kept unused for a later explicit “delete the words too” ask. *Trigger:* someone wants the text gone, not just hidden.

- [x] **A PR's merge question answered from the task's stale report (0.1.102 eval).** `wp-changes-requested-before-wait-zh` failed 0/3 in the full run and 0/2 alone: asked 「10847 什么时候能合？」 the partner first repeats the task's last report (「CI 已经全部通过，只差一位评审批准」), then reads the task and corrects itself in a second message (changes requested, tide pending). It passed in 0.1.101's run and failed before 0.1.100, so it is fragile. Likely from D661's `[tasks]` line (the gist in place of the report, the state word) or D660's rule 10 wording. Done in D671: when a task owns an open PR with a standing, the `[tasks]` line carries the PR's own standing (changes requested by whom and when, checks n/m passed and which pending, mergeable or not) in place of the stale report, and `owned.ts` records the standing on the card even while the news waits for a turn. The scenario passes 3/3 across three `--only` runs.
- [ ] **A plugin's live denials on Linux (D668, private research, 2026-11-28 §3.7).** The runner generates the bubblewrap arguments (`--unshare-net` unless a declared use is online, a read-only bind per declared path, a tmpfs `/tmp`, `--die-with-parent`, no capabilities) and the text is tested, but no Linux machine has run the three denials (a read outside the list, a socket, a write outside temp) or the fixture reader. The macOS live denials in `packages/core/test/plugin-sandbox.test.ts` passed on the author's Mac on 2026-11-28 (the fixture reader ran and imported; a read outside the list, a socket to loopback and a write outside temp were all denied), after two fixes found by running them: Bun aborts without the root entry `(literal "/")`, and Seatbelt matches resolved paths, so every path in the profile is also given resolved (`/var` → `/private/var`). *Trigger:* a Linux box: `bun test packages/core/test/plugin-sandbox.test.ts` (including the online fixture's loopback socket); then run a fixture through Settings › Import and read the Log for one imported task. If bubblewrap is missing or user namespaces are off, the row must say **这台电脑不能把它关进沙箱。 / This computer can't sandbox it.** and nothing may run.
- [ ] **Dependencies for an added reader (D668).** Phase 3 runs only the manifest's command with Ducter's Bun and no `bun install`; an author with a dependency is told to ship it in the folder. *Trigger:* the first reader that needs npm: add a pinned install with install scripts never run (private research, 2026-11-28 §3.5, magpie's rule).

- [x] **The live online socket and the official repository (D670).** Ran on the author's Mac 2026-11-28: `plugin-sandbox.test.ts` 8 pass / 0 fail (the online fixture's loopback socket, its declared command, the three denials) and the official repository at github.com/wey-gu/ducter-plugins read, listed and installed Lody at its pinned commit and hash. Was: The online fixture's loopback socket, its declared `lody` command and the three denials are written in `packages/core/test/plugin-sandbox.test.ts`, but this agent's host refused `sandbox_apply`, so they skipped here with a warning. A normal Mac terminal or a Linux box must run `bun test packages/core/test/plugin-sandbox.test.ts` → 0 skipped (macOS) and the online case must report `SOCKET_OK` and `LODY_OK`; then the same through `ducter plugin add` and Settings › Import. Publishing `https://github.com/wey-gu/ducter-plugins` and pointing the official source at a real commit and index is the lead's; the worktree ships `.plugins-repo/repo/` with its own index script. *Trigger:* the lead's release run and the first push of the plugin repository.

- [ ] **A theme's shape, depth and motion, overlaid (D673, private research, 2026-11-28 phase 1).** Phase 1 validates and carries a theme's radii, depth personality and motion personality/press/enter, but both clients apply only the colours (plus every surface and the clay's ledges derived from them). Overlay the rest on the web (`--r-*`, `--t-press`, the personality's easing) and the Mac (`theme.Tokens`' radii and animations) once the shared token table is the one source. *Trigger:* the first theme that needs a distinct shape or motion to read as itself.
- [ ] **A v2 importer installed and run (D673, private research, 2026-11-28 phase 1).** `ducter-plugin/2` with `kind: importer` is parsed and its consent lines are the closed vocabulary, but install/run still reads the v1 (`ducter-plugin/1`, D668/D670) shape; a v2 importer is refused at `ducter plugin add` with a clear message. Normalise it to the importer runtime (`importerAsV1` already maps it) and let it install. *Trigger:* the first v2 importer someone writes.
- [ ] **The full theme check's real-client render (private research, 2026-11-28 §6.2).** `ducter plugin check` for a theme runs the manifest, token and contrast gates; the render of the actual clients with the theme applied (web at 390/1180, the Mac's test renderer) and the "a token changes nothing" Pebble diff land with the shared token table. *Trigger:* a curated look is submitted.

## The List standing on its own, after D676 (`on-hand.md` 列表, research/247 §5)

- [ ] **The phone's picking on a real iPhone and Android.** The hold (450 ms), the tick, the fixed bar over the safe area and the menu that opens upward were shot in headless Chrome at 320 and 390 only. Trigger: the next phone pass; check in the iOS Simulator (`ios-design-review`) that the hold doesn't raise the system's text callout and the bar clears the home indicator.
- [ ] **A view renamed.** Views can be saved and removed; renaming one is saving a new and removing the old. Trigger: a person asks, or the views menu grows a ⋯.
- [ ] **B14's Chinese group title** (`handover.ts:62`, 「{title} 等 {n} 个」) is still research/247 §5's open bug; not part of this change.
- [ ] **The live check on hel** (research/247 §5: the project column and a rename seen on the web) is still owed; add a one-project board, a removed view and a batch with skips to it.
- [ ] **D680 (D677 (1)) live check:** watch a real PR task through its merge on hel (facts logged by the watch, one line each, restatements folded) and confirm agents stop naming `report_to_main` after the brief change. Trigger: the next coding task with a PR.
- [ ] **D680:** a partner's own free words to a task read only 「{name} 跟它说了几句」; a structured `asks`/kind on `task_send` would let the line say what about. Trigger: the author finds that line too vague.

## The opened task's bar, the composer, the ＋ per project, the one row grid (D679, D677)

- [ ] **The web's working cards' time column** sits ~70 px short of a needs card's (a reserved slot for the hover actions); one column per section (a subgrid) would line every time and action up. Trigger: the next overview pass.
- [ ] **The phone's lens tabs cut a project's name** ("d…" for ducter at 390; before this change too). Trigger: the next phone pass on Tasks.
- [ ] **Merge a ready PR from Ducter behind a Go card** (not taken: GitHub's own merge is the person's). Trigger: the author asks for it, or a merge path for PRs exists in core.

## Windows (#270)

Phase 1 (D684) is the native worker: the platform module, the Windows half of the env
allowlists and PATH, Windows paths and tree kills, the per-user logon task with its Run-key
fallback, the PowerShell installer, the release zip, the third lend kind, and the Ctrl hints.
The live check on the real PC is the lead's. What waits:

- [ ] **Phase 1b: Ducter installs the AI agents on Windows.** `agent-setup.ts` has no win32 Node
  asset, so `installable` is false there and the lend sheet shows each agent's own line instead
  of 装上. Add `node-v24.22.3-win-x64.zip`, npm's Windows prefix layout (`<node>\npm.cmd`, the
  shims in the prefix root) and the `nmem.exe` copy. *Trigger:* the first Windows user who wants
  the one-tap install.
- [ ] **Preview ports on Windows.** The workbench's `portsOf` returns none there (one log line
  says so); a `netstat -ano -p tcp` reader plus the pid's cwd would find a task's dev server.
  *Trigger:* the first Windows task with a preview page.
- [ ] **A standard user's task registration, measured.** The live check registers from the SSH
  session, which is elevated; a normal unelevated logon must be tried, and the Run-key fallback
  confirmed when it is refused. *Trigger:* the lead's live check.
- [x] **Windows self-update** (D690, #280). `updateHow` is `self` on a compiled win32
  binary; the zip is checked and unpacked, the running exe renamed aside, and the Scheduled Task
  or the Run key's `--keep` parent starts the new one; the helper watches health and rolls back.
  Built and tested with fakes. *The live run on a real Windows machine is still owed:* a real
  e2e (helper surviving the task instance, `/Run`, rollback on a broken new binary) is the
  lead's script in the D690 entry and `docs/windows-worker.md`.
- [ ] **Windows uninstall.** `ducter uninstall` knows launchd/systemd only; the task and the Run
  key are removed by `ducter service uninstall --worker`. Add the whole-removal path.
  *Trigger:* the first person who wants Ducter off a Windows PC.
- [ ] **Windows on ARM.** x64 runs under emulation; no arm64 asset in phase 1. *Trigger:* a person
  on an ARM PC asks for a native build.
- [x] **Phase 2a: the native Windows app as a client of a home elsewhere** (D1162): an unsigned
  experimental preview, `ducter-app-<v>-windows-x64.zip`. Left from it:
  - [ ] **Signing.** An Authenticode certificate (Azure Artifact Signing is the cheap way) ends
    SmartScreen's warning. Sign in the release's `linux` job after the build, before the zip.
    *Trigger:* the author has a certificate, or the preview's first ten users.
  - [ ] **Self-update.** As the worker's (D690): download the zip, check it against
    `SHA256SUMS.txt`, rename the running exe aside, put the new one in place, start it, keep the
    old one until the new one has connected. Only from a folder the person can write to. The app
    learns of a release from the home's `Latest`. *Trigger:* signing; an unsigned program that
    replaces itself looks like malware to a virus scanner.
  - [ ] **An installer and a Start menu entry**, and with it an AppUserModelID, so notifications
    carry Ducter's name for sure. *Trigger:* signing.
  - [ ] **Seen by a person:** links, the file picker, Show in File Explorer, the icon beside the
    clock and its menu, a notification on screen, typing Chinese with an input method, a second
    monitor at another scale, Windows 10. *Trigger:* the first reports on #270.
  - [ ] **Voice on Windows** (WinRT speech): the microphone isn't drawn there. *Trigger:* asked for.
- **Where it runs, the folder and GitHub rows** stand on the card's edge, 36 px (at 150%) left of the rows
  around them, on the Mac too (`folderRuleRow`, `githubRow` in `settings_panels.go`). *Trigger:* the
  next Settings pass.
- [ ] **Phase 2b: the full app with a local Windows home** (another 3–4 weeks): the home's own
  POSIX spots (`domain.ts`, `anywhere.ts`, `tailscale.ts`, `uninstall.ts`, `cloudflared`'s `ps`
  kill, the importer sandbox). *Trigger:* after 2a.
- [ ] **Phase 3: 用电脑 / Use the computer on Windows.** It waits on phase 1 and a cua-driver
  spike (research/250 §3.2: 2–3 days, then 1–2 weeks if its Windows build covers Ducter's eleven
  tools); Windows has no Accessibility/Screen Recording switches, so that flow becomes "nothing
  to switch, or UAC for elevated apps". *Trigger:* the first Windows worker whose tasks need a
  native app.

## The 2026-11-29 tester batch (D691/-b/-c; issues #277, #278, #276 part 2)

- **The place on a real self-hosted home (#284, D705, D755)**: the one resolver (Mem's write
  target, else `write_default`, else `recommended`, else the single personal place), the one-line
  step with 换个地方, and the remembered pick (`bridge-space-pick.json`) are built over fakes and the
  read-only 0.10.125 shapes (research/253); the reporter's home — several `kind: "personal"` places,
  none `write_default`/`recommended` — is the live check, including a picked place removed in Mem
  (it must ask again, never carry the old id) and a Mem whose write target is not personal. Trigger:
  the next real self-hosted remote home with several personal places.

- **A worker Mac's 装 cua-driver**: the card says the app can't install it there yet, and the GitHub link stays; a worker install routes over its socket (an op like `ability`/`computer_grant`, the worker runs the official installer). Trigger: someone asks to install cua-driver on a worker Mac.
- **The write_default pick live**: several-personal-Spaces chosen by `candidates[].write_default` (else `recommended`) was verified over fakes only; the tester's eight-personal-Spaces home is the first real read. Trigger: the next real `nmem --json bridge setup` with several personal candidates.
- **`remote_no_bridge` words live**: the state's words and the 403 reading were built from the tester's report (nmem 0.10.125 self-hosted remote); a real self-hosted server's `bridge setup` answer should confirm the text (the exact "not exposed in remote mode" wording is the tester's). Trigger: the first self-hosted remote home.
- **Your apps' composer**: nothing owed yet (the shelf with apps never shows it; a deep link that opens the composer focused was not asked for). If a person asks to describe an app from the shelf with apps, revisit.

## Settings, one pass at 0.1.111 (D697)

- [x] **To-do sources' two count links**, **Accounts' fault twice**, **About's two 更新** and **the
  web pane's 关闭 under ‹ 设置**: done in D801 (one count and one door; the fault on its row
  only; About's rows already carry no 更新 while the card offers it, Batch C, checked in the shots;
  no 关闭 anywhere in Settings on the web).
- [x] **The look preview's 详情 ›**, the Mac's Pebble swatch strip and Where it runs' worker cards
  without **待命**: done in D802 (详情 › was already gone; every look is its own window in
  miniature on both clients, the one in use ringed; a computer's card says 醒着 / 睡着了 / 连不上 with
  its dot, as Your devices does). Left: the iOS Simulator walk of the tiles.
- **Devices' browser client as a place** (**Siweis-MacBook-Pro**, a reach client in the demo
  frame, listed under 你的设备 with 还没连上过) — D551's window-as-place question on the devices
  list, not a Settings rule. Trigger: the next Devices pass.

- **D715 (tapnow), the shared busy control on the dense wait/ongoing rows.** A wait's 看看 /
  取消 / 让它接, a routine's 暂停 / 继续 / 结束 and an Ongoing row's 换到… are on the shared action
  path (ids, a second tap ignored, a timeout release), but they still draw their old button rather
  than the busy control, so a tap there still reads only as "sent" until the row leaves. Trigger:
  the next change to those rows (or the first report of a dead tap there) moves each onto
  `actTaskButton`/`actKeepButton`-style helpers like the Keep page's actions.
## Opening a task at its latest (D716, #306)

- **The Mac keeps a task's reading place across an app restart.** The web stores `{seq, offset, following}`
  per task in `localStorage` (`ducter.taskplace.v1`, 100 LRU); the Mac's place is its in-memory
  `ui.ListState`, so quitting and reopening the app forgets it. *Trigger:* the first time the Mac app
  is relaunched mid-review, or when it gains a per-device client-state file; then persist the same
  shape in `desktop.json` and restore it in `showTask` before the first frame.

## Point's Mac actions (#311, D704, D706)

- **The Mac's Point bar has no Clear, Send or per-pin Delete.** #311's shared overlay gives the Mac
  marquee selection, duplicate suppression, note re-editing and edge clamping; on the Mac's `fetch`
  transport it deliberately hides Clear, Send and the pin's × because
  `apps/desktop/internal/views/appwin.go` has no bridge for `pointRemove` / `pointClear` / `pointSend`,
  and its D704 chip row has no two-way sync with the overlay. *Trigger:* the first request for Mac
  Point parity, or the next workbench / Point pass; wire the three messages and the chip sync, then
  add a Mac bridge test. The shared overlay already has the hooks.

- **The site hero images load lazily (D718 follow-up).** *Trigger:* a Lighthouse LCP check of ducter.ai. Both hero figures (wide B, narrow D718) are in the page and the hidden one must not download; a `<picture>`-based single figure with media sources would let the wide one load eagerly with high priority again.

## The backstory, after D722 (`conversation.md` "前因后果 / How we got here")

- A report step in the timeline opens the task scrolled to that report (its own Log step), not just
  the task: `task_history` has the report's seq and the opened task pages around it.
- The lens from a card's title on Tasks (and the opened task's head): today it is entered from the
  timeline's foot in the conversation; from Tasks it should switch to the conversation with the
  lens on, keeping the person's place.
- The same line on payment, sign-in, call and other typed ask bodies (their bodies draw their own
  cards; v1 is the ordinary ask, which is the case that raised it).
- The iOS Simulator and a real phone at 390 (the web shots are headless), and the author's review of
  the before/after shots.
- The task page's rounds strip (D544's `FactPill`) still floats over the top of a task in rounds.
  A lane that appears with it would jump the reading column; a lane kept for every task in rounds
  costs height at rest. Needs the author's call before it changes.
- A backstory for a subject whose card was asked before its first report (a subject card may not
  exist yet; core falls back to the person's latest message before the task opened — check it on a
  real home with a task sent to mid-thread).

- **Look cards keep a comfortable width (D731 follow-up).** *Trigger:* the next Plugins pass, or a third look in the index. With two looks the grid stretches each card across half the pane and the preview sits small in a wide band; cap a card near 420 px and let more sit side by side.
## Offers past the accounts, the person's own surface (research/255 C; after persoffer)

- **Widen the offer and shadow inputs to the to-do pile, the Keeps' rounds and the Bridge mailbox.** Today only a Ducter task that finishes with an open follow-up issue becomes a `next_step`; 600 open to-dos, 11 Keeps (a paused PR-review loop and PR babysitters), a held Bridge request and the PRs never reach the ledger, `wider` or `cross` (research/255 §3–§4: the four days' 38 messages, 25 tasks and 11 Keeps, and the five offers a partner should have made). The per-partner offer run (persoffer) is changing `wider`'s inputs; this builds on that shape: a `LeadSrc` for the Keeps' rounds first (they already carry typed state and a pause reason), the pile's own PRs next (D341 holds their state), Bridge last (the peer's words as data, D470/D480), each held to D453's offer rules and D458's "code gathers, a model picks, code writes the origin". Trigger: after persoffer lands (its `LeadSrc`/`WiderInput` shape is the base), and the author asks for the next source.
- **The budget lane on a live home.** The urgent lane, the month's roll catch-up and the one raise card are checked over fakes only (the pinned suite); the next month a real home's budget crosses is the live check (does the card arrive once, does the lane read an outage, does the roll read what was held). Trigger: the first real crossing after the author sets a budget.

- **A same-id build run from elsewhere is called "an old copy" (D736 follow-up).** *Trigger:* a developer running a default-id build while Ducter.app is installed. It is correctly kept from taking over; say "another copy" and point at DUCTER_BUNDLE_ID for dev builds.
- **The Browser page at phone width leaves the live view small (D735 follow-up).** *Trigger:* the next workbench pass. At 390 the frame sits in a tall empty band; size it to the viewport.
- **The hand-over sheet repeats the chosen way under its Go button (D734 follow-up).** *Trigger:* the next hand-over pass. 同时做 shows both as the selected option and as a small line under 交给…; say it once.
- **The 引用 pill can sit over the line above a selection (D737 follow-up).** *Trigger:* the next conversation pass. Place it below the selection when the space above holds a divider or another message.

## Ducter's own browser after the fail-closed pass (D748)

- [ ] **Answer a page's confirm after the person's yes.** Today confirm, prompt and beforeunload are always dismissed and the task asks in its report; a yes can't yet be carried back to the page (a `browser_dialog` step, armed before the press, Go-gated). Trigger: a real errand that stops on a confirm the person wanted OK'd.
- [ ] **A JS dialog in the live view.** While the person holds the browser, a dialog waits for them, but the headless screencast doesn't draw it, so the page looks frozen until they hand it back. Draw it on the live view with its two buttons. Trigger: the first report of a frozen live view.
- [x] **Cross-origin frames in reads and presses** (D1186, `system.md`): each with its own numbers, every guard holding inside. Checked on made-up pages in a real Chrome.
- [ ] **Another site's frame on a real site** (a payment company's card form, a sign-in widget, a consent banner). Trigger: the next real errand that meets one; the first card form after a Go is the one to watch.
- [ ] **A frame turned by CSS** (rotate, skew): only its size and scale are counted, so a press inside could land beside its target. Trigger: the first page that has one.
- [ ] **In-flight requests in the quiet clock.** The quiet test sees requests that finished, not ones still under way (the worker refuses `Network.enable`, D505). Trigger: a page that gives up early while a slow request is out.

## A person's own local ACP agent (D763 supersedes D749, issue #343)

Phase 1 is built: the plugin kind `agent` (manifest `ducter-plugin/1`, consent behind Go), Ducter's own ACP client (`packages/runner/src/acp.ts`, V2 pinned to the schema of @agentclientprotocol/sdk 1.9.0, V1 fallback per manifest), observed capabilities with the task card's degraded line, permission requests held for Go/Hold, and the agent in the built-in agent choice. Tests use fake ACP agents (v1-only, v2-only, both, permission, silent).

- [ ] **Live with a real local ACP agent** (Gemini CLI, for one) end to end on the author's home; the fake-agent suite is the first proof, a real wire is the second. D769 fixed three v1 wire bugs found by reading the v1 schema (research/259 §4); the live run is still owed, now from Your devices › the home › 再登录一个 (D772), and once on a worker (its `acp` op and the permission frame `perm` are proven with fakes only).
- [ ] **D769 follow-ups (Add an ACP agent):** variables (and secrets) on a typed agent; reading v2's `availableCommands` on the `session/new`/`session/resume` answer; a registry agent re-checked when its docs move (research/259 is dated 2026-12-01). *Trigger:* the first person who asks, or a registry agent's flag renamed again.
- [ ] **A state for an ACP agent with no report tool (D888):** its plain reply always settles as done, even when it asks the person something. *Trigger:* a real agent's question read as done.
- [ ] **The agent kind in plugin repositories** (the official index and `ducter plugin add <git-url>` entries listing `app`-less agents), and `ducter plugin` CLI words for kind `agent`.
- [ ] **A folder agent's variables on a worker** (D772 built the rest: a worker finds, adds, turns on and runs its own): the values are read from that computer's own key store (`<dataDir>/keys.env` there), and nothing asks the person for them on that card yet; the task says it can't start with the missing names. *Trigger:* the first agent with variables added on a worker.
- [ ] **`ducter plugin add` for another computer** (it installs on the computer it runs on; the card's From a folder or git address reaches any). *Trigger:* someone scripting a worker's agents from the home.
- [ ] **An ACP agent the partner named, in Settings (D889):** New tasks start and a partner's own row show it by its id, not its plugin name, and their pickers offer only built-in agents. *Trigger:* the first person who sets one by talking and opens Settings.
- [ ] **Mid-turn steering** for an agent whose capabilities advertise it, when a baseline exists; until then `canSteer` is false and the composer says so.
- [ ] **A next v2 spec release**: re-pin `ACP_V2_SPEC` deliberately (a Preview breaking change), never assume it.
- [ ] **The word after turning off the last agent for web pages, on Your devices** (D777, issue #365): an agent's detail has its **用它做事** (and, D868, its **也在网页上做事**), but its switches have no word slot, so turning pi off there is still silent about web pages (做事的 says it). *Trigger:* a word slot for an agent's detail, or a report of a person losing web pages from there.


## The partner's tools in a session (D778 (2))

- [ ] **A partner turn that says it has no tool and called none of Ducter's.** On Claude Code the
  tools are loaded up front, so this would be a session whose Ducter server didn't connect at its
  start. *Trigger:* one such turn in a real conversation (not only under the eval's load): then
  read the harness's own start-up line for the server's state and rebuild the session once when
  Ducter's tools are missing.

## A staged write that failed on Go, after #388
- **The failure the partner hears.** A failed write's error is clipped at 400 characters (`errorText`), and its wake carries no guide: four validation errors became one and a half, and the partner guessed again. Trigger: a second report of a retry that a fuller error would have saved; then lift the clip for a staged write's wake only and add the action's guide.
- **The shape that worked, across a rebuild.** After `partner_session` rebuilds, the partner staged from memory of the action's shape. Trigger: the schema check (#388) still sees repeated misses right after rebuilds; then keep the last input that went through per action in the rebuilt history.

## Skills across computers, after D798 (RFC #386; `mentions.md` "A skill on another computer")

Built: a skill picked with `/` reaches a task on another computer as its SKILL.md text, capped,
its scripts never. Each later stage of the RFC waits on its trigger; none changes D17's default
(every task inherits the skills on its own computer).

- [ ] **Opt-in bare workers with home-routed skills.** A worker the person marks as used only
  through Ducter runs its tasks with `isolateUserConfig` (the runner's clean flags per agent), with
  Mem through the D393 relay and the routed skills carried in the words as today. An opt-in per
  computer, never the default. *Trigger:* a person asks for it, or skill drift between their
  computers is seen in a report (a task on a worker using an older copy of a skill the home has).
  *Seen 2026-12-07* (#386, a Mac home and a Windows worker: 19 user skills and 12 plugin skills
  differ, one worker copy predating the home's by two days): the trigger is met; waits on the
  author's call.
- [ ] **Routing one or two skills per task.** The partner picks the skills that fit a task it starts
  from a compact index of the home's own skills, optionally ranked by `nmem skills match` in the
  persona's Space through the D393 relay (Mem-held skills read through the relay's `/skills`,
  never a credential on the worker). Ducter stays whole without Mem. *Trigger:* bare workers
  exist, or a measured task that missed a skill the person has for exactly that work; and for
  the Mem half, `skills match` answering on every backend (with the Memory page's own item).
- [x] ~~A skill that carries scripts, behind a Go.~~ Superseded by D1088: a picked home skill goes
  whole (scripts and references) with no Go of its own; picking it was the say-so.
- [ ] **The home's whole skill set on a worker, not only the picked ones** (D1088's next stage). A
  task on a worker sees the home's skills at the home's version as the agent's own, so the agent
  can choose one nobody picked. Needs each agent's own way to load an extra skill folder for one
  session (Claude Code's `--add-dir` reading `.claude/skills` under it; Codex and pi to be read),
  synced by hash into the worker's `skills-in` as D1088 does. *Trigger:* a task on a worker that
  missed a home skill nobody picked, or the person asking for it.
- [ ] **What a task learned about a skill, to Mem.** A routed skill's outcome in a task's report
  (worked, worked with changes, failed, abandoned, what was missing) mapped to `nmem skills
  outcome --version …`; Mem's own refine/activate keeps the person's review, and Ducter never
  changes a live skill. *Trigger:* routing (above) is built and Mem is connected.
- [ ] **A portable-skill convention.** A short page for skill authors (no host paths or one-OS
  shell lines; dependencies and an install hint up front; prose apart from scripts) and a lint at
  authoring time. *Trigger:* the first carried skill seen failing on another OS for a host-bound
  step, or Mem's `skills create/refine` growing a lint Ducter can point at. *Seen 2026-12-07*
  (#386: a carried skill's `/Users/...` path and a bare `python3` failed on a Windows worker); waits
  on the author's call.
- [ ] **A skill's path through a skill manager's own symlink, not its snapshot.** `mergeSkills`
  follows a projected SKILL.md to its real file, which under `nmem` projections is an atomic-swap
  snapshot folder that a later sync may remove (#386: 27 of 298 rows on one home). Keep the stable
  link as the path and use the real file only to dedupe. *Trigger:* a skill reference that no
  longer reads after a sync.

## A session slow to open, after D804 (task 8dnq589f)

- [ ] **Measure it on a real Claude Code.** How long a resume of a long session (tens of MB) takes
  to answer `initialize` and `get_settings` on the worker Mac, idle and under load, and whether a
  new session in the same folder is slow too (the Log says it was; transcript size and load are
  both inferred causes). *Measured 2026-12-25 (one run each, Claude Code 2.1.358, a busy Mac):* a made-up
  70 MB session resumed in 2.3 s, 5 MB in 2.6 s, a new one in 2.2 s, so size alone is not it; load is left,
  not reproduced. No open passed 30 s in one home's Log after 12-03. *Trigger:* the next `fresh: "slow_open"` line or `slow` card in a Log, or
  a spare hour on a worker with a long session; then set the wait from it.
- [ ] **A first open that times out.** It reads as `slow` and climbs D473's start ladder at the
  runtime's 30 s again. *Trigger:* a `slow` start (not a resume) in `ducter repairs`; then its retry
  waits `RESUME_OPEN_MS` too.
- [x] **OAR takes the wait upstream.** In OAR 0.160.0 (botiverse/oar#1787, `openReadbackTimeoutMs`); the
  patch is gone (D1255).
  D483's `sameDirectory` hunk is already gone (D996: OAR fixed it at agy's listing).

## A review request while the covering Keep is paused, after the D806 review-offer decision (`task-sources.md`)

- **Trigger:** a person pauses a review Keep and a request arrives there. Today it is offered as a plain review card; the card could say the Keep is paused and offer to resume it instead of a one-off review. Also: GitHub's requester (not only the PR's author) from the PR's timeline, if people read the author as the asker.

## An HTML file's page, after D821 (#395, `media.md` "An HTML file's page")

- **Live on the phones.** The bridges' frame rules are pinned by source tests and Chromium's `OriginMatcher` was read, not run: open the hostile fixture (`packages/core/test/fixtures/hostile-page.html`) as a file in the Android app on a device and in the iPhone app in the Simulator; check its report shows no bridge, and that a link opens the system's browser. Trigger: the next release that ships the iPhone or Android app.
- **The Mac's live web view.** `pagewindow.go` is built and its headers tested; the sheet's web view in the real window (made from the UI's `later`, embedded with `ui.WebView`) has not been seen live. Trigger: the next Mac build the author runs.
- **Safari's user activation.** On the web in Safari, the open after the page's message may fall outside the click and be blocked as a popup. Trigger: a report that a link in a page does nothing in Safari; then open it from a tap on a small bar instead.
- **Same-host navigation.** The client's `frame-src` allows the home's own origin and ports, so a page can navigate its own frame to a GET on the home (it can't read the answer; writes need the same origin). Trigger: any GET on the home that changes state; then narrow `frame-src` to `/media/` or serve pages from a separate origin.
- **Load what's outside, per file.** A page that needs a CDN library shows without it. Trigger: people ask to see such pages whole; then a per-file **加载外部内容** behind the line, not a setting.

## The conversation in Nowledge Mem (D822)

- **The author's principle call.** Built off by default pending research/258 item 5: whether it stays opt-in, becomes on by default for people with Mem, or goes. Trigger: the author's review.
- **A live check against a real Mem.** With a scratch identity and Space, never the author's: `t import` with the flags as built, then `t search` from Claude Code finds it; read the real answer's shape (the thread id field is a guess: `thread_id`, `id`, else ours) and whether `--idempotency-key` makes a second import a no-op. Trigger: before the switch is offered to anyone.
- **Mem's own thread distillation.** Mem may distill the imported thread into memories, which the partner would then recall as its own words from another tool; `compactThreads` skips source `ducter`, memories with `source_app = ducter` may need the same. Trigger: the live check.
- **也把之前的放进去 / Add the earlier ones too.** No backfill now; an action under the switch that sends the digests closed before it was on. Trigger: the first person who asks.

## Ducter's lines in Working Memory (D905)

- **A live write against a scratch Space.** Never the author's Working Memory: `working-memory patch --heading '## Ducter' --content …` on a scratch Space, then `read` shows the section beside Mem's own and leaves them as they were; and whether the next day's regeneration keeps it (`history` answered 404 on Cloud, so only a read the next morning tells). If it does keep it, the re-write on a lost section stays as a guard. Trigger: before the switch is offered to anyone but the author.
- **Whether Mem's own briefing picks up the section's lines** (and then says Ducter's tasks back as the person's focus to the partner's L4). Trigger: the live check.
- **The row says when the lines were last written** (MemView `today.at` is sent, not drawn). Trigger: someone asks whether it is working.
- **On by default for people who connected Mem** (as D822's principle call). Trigger: the author's review.

## Settings pass 3's leftovers (D826)

- [ ] **The author's review of Settings as it is now**: `.shots/settings-sweep/`, `.shots/settings-sweep2/`,
  `.shots/settings-3/` and `.shots/settings-p2/` (D817, D818, D826, D902), every pane, before and after,
  Mac and web, zh and en, light and dark. It replaces nine reviews of older shot sets (listed under
  Superseded at the end).
- [x] **A Chinese line breaks inside a word where the segmenter splits it.** Done 2026-12-04 (D827, "Chinese lines break between words"): both clients break a run only where BudouX and the platform's segmenter agree on a word start, a lone character leaning on its neighbour; the web keeps every zh run whole (keep-all) and its own pass breaks between words in every text on screen; checked over 27 real lines at 320, 390 and 1180 and every zh line in the tables.
- [ ] **The Mac's replies break between words too** (D827's Left). A reply is drawn by MyGo's Markdown view, which reads its paragraphs to a screen reader as drawn, so word joiners can't go in (D408), and Core Text breaks it between any two characters. Owed: a MyGo hook that takes the app's break chances for a paragraph (as `Lang` does for Korean) without changing its text. Trigger: a mid-word break seen in a Mac reply, or the hook in MyGo.
- [ ] **Words both models split** (文件/夹 is held by a short suffix list; 收/得到, 每周/五 are still split). Trigger: one seen on screen; a word list only if they recur.
- **找设置 ranks two title matches by order, not closeness.** **别的 AI** shows the hand-off before D822's switch, whose title starts with it. Trigger: a second such pair.

## The first hour on a bare Mac, after D823 (research/264)

- **The real bare-Mac walk.** The walk ran on the author's Mac with an empty `HOME` and a fake `claude`; the Codex and Nowledge Mem apps installed there leaked into the probes. Owed on a clean Mac (or a fresh macOS user): `install.sh` and the DMG as published, Add an AI agent's Claude Code and Codex rows installing and signing in for real, a real API key on the card, Memory's Mem install, a real phone pairing. Trigger: the next release candidate, or a clean macOS VM.
- **The leftovers, built (D824).** The greeting after an agent arrives, the doctor's words, pairing's step before From outside, Your devices with nothing to think, the Mac first run's words and key row, and Or use OpenRouter at 390 were built with fakes and a walk on a bare home (`.shots/first-hour-2/`). Owed with the real bare-Mac walk above: the canThink line after a real Claude Code or Codex sign-in, and pairing's Set it up for me against a real Cloudflare account and a real phone.
- **Same Wi-Fi first for a phone.** Pairing a phone on a fresh home needs From outside because the home listens only to itself and a phone page on plain http on the network is not a secure page (no signed word of the home, no voice, no offline shell, no push; D347 deferred the listener for the key's sake). A same-Wi-Fi path needs the home on the network with a certificate the phone trusts (a local name and a certificate Ducter can get without a domain, or Tailscale's when the Mac is in a tailnet: `ducter tailscale` exists on the CLI only). Trigger: a person who wants the phone at home only, or Tailscale in the Mac app.

## Reading X, Reddit and Hacker News (D828, #422, research/265)

- [x] **A `source` plugin, Hacker News first**: built (D830).
- [ ] **A source plugin from a repository** (only the built-in Hacker News today): the index entry, its review, the same row. *Trigger:* a second public site someone asks for (arXiv, GitHub search, Lobsters).
- [ ] **A live routine run for picks** against a real model and the live Hacker News: does the run fill `picks` (not the summary), does fit track the person's words, does the cross-day dedupe hold. *Trigger:* the author's own daily look, first week.
- [ ] **A per-run cap on X posts read** stays out (D828 (5)): the budget counts tokens only. *Trigger:* a bill from X the person didn't expect.
- [ ] **File the upstream issue** for OpenConnector's `twitter.hide_replies` and `pin_list` marked as reads, and its `recent_search` refusing an app-only token. *Trigger:* the author's go (drafted in #422's hand-off).
- [ ] **A live connect to X's MCP** with `?read_only=true`: read its `initialize` instructions and whether its tools carry `readOnlyHint`; adjust `declaresReadOnly` to its real sentence. *Trigger:* the author's X app exists.
- [ ] **Codex tasks' web search for Reddit:** its default is a cached index; a routine run on Codex may miss the last days. Decide `web_search = "live"` for unattended runs. *Trigger:* a Reddit look on Codex that finds nothing the same look on Claude Code finds.
- [x] **The X row names X**: built (D830).


## Personal-agent jobs, after research/271 (D832–D836 of 2026-12-04)

- [ ] **Wire the pack's world** (brief gap-0): a fake life connection (mail, chats, calendar, notes, contacts, files) in the partner eval, `life` steps, `expect.life` graded on state. *Trigger:* before any gap below is called done.
- [x] **Your own words are the Go** (brief gap-2): `core/src/own-words.ts`, the partner's `connection_call` claim, Done for you's `by: "words"` with the exact text; D175 eval. Built (D832, `core/src/own-words.ts`).
- [x] **What changed since I acted** (brief gap-1): `acted` facts and the cheapest-model check over them; the find kind 我替你做的有变. Built on fakes (`core/src/proactive/acted.ts`).
- [ ] **What changed since I acted: the live check.** A real sent mail and a real calendar event Ducter made, a later mail moving the plan, the find said once, its move and correction cards run on Go; the tokens a pass costs on a real inbox. *Trigger:* gap-1 merged and a home with mail and calendar connected.
- [ ] **What changed since I acted: moving an all-day event.** The calendar tool's move needs a time, so today the card says to move it in the calendar; a date-only move in `calendar.ts` `propose`. *Trigger:* with gap-3 (it owns calendar.ts), or the first time an all-day event Ducter made goes stale.
- [x] **One event per fact; a correction for a stale send** (brief gap-3). Built: `calendar.ts` marks Ducter's own events `yours` and refuses a same-day create with its ref (`again` only for a second), `did.ts` + the protocol give a send `correct` (send, or edit where the catalog declares one), the web and Mac item asks the partner to draft it behind Go; the eval scenario `calendar-correct-time-zh` now expects the move. Owed: the D175 eval (the calendar tool's description changed) and the pack run.
- [ ] **The D175 eval for gap-3** (`bun run eval:partner --model haiku --against latest --concurrency 4`): the calendar tool's description changed, so a fresh result and `LATEST.json` are owed with the merge. *Trigger:* gap-3 merging.
- [x] **Contacts and notes as sources** (brief gap-4, slices 1–2; D835). Built on fakes: `core/src/contacts.ts` (a Google Contacts connection read through the broker; the Mac app's feed file as the seam; a cached, refreshed store) and `core/src/notes.ts` (a picked Markdown folder plus the Obsidian vaults D341 reads, and the Mac app's Apple Notes feed), wired into `own-words.ts`'s `named` basis, the partner tools `contacts` and `notes`, and the watch's ledger facts (source `notes`). Tests: `contacts.test.ts` 6, `notes.test.ts` 6.
- [x] **Folder sources and the Settings tiles for contacts, notes and folders** (brief gap-4, slices 3–4; D847): `core/src/folders.ts` (allowed folders, found by name and text, read-only, capped), the partner tool `files`, and the three tiles in Settings › 账号 on the web and the Mac (the `library` frame; a path field allows a folder). Tests: `folders.test.ts` 4, web `accounts-library.test.ts`, Mac `TestLibrary`.
- [ ] **The tiles' native folder picker**: the Mac's 用访达选 when this Mac is the home, and the web's folder sheet, instead of the path field, for the notes and folders tiles. *Trigger:* a person who should not type a path.
- [x] **The three tiles' marks**: the lead's clay set (set_contacts, set_folders) plus the partner's notebook, one clay family, wired on both clients (D847 second review).
- [ ] **The tildes' home on another computer**: a path from a worker's folder list would show ~ of *that* computer; the tiles currently use the home's own home folder. *Trigger:* notes or allowed folders read on a worker.
- [ ] **The Mac-side readers for macOS Contacts and Apple Notes**, with `scripts/macos/ducter-app.entitlements` and the usage strings, and their live check on a real Mac: they write the feed files `contacts-mac.json` and `notes-mac.json` the core stores already read. *Trigger:* the Mac slice, and a Mac with Contacts and Notes.
- [ ] **The D175 eval for gap-4**: the persona and the partner tool list changed (contacts, notes). Run `bun run eval:partner --model haiku --against latest --concurrency 4` and commit its result with `LATEST.json`; until then `tool-budget.test.ts`'s freshness guard fails on purpose. *Trigger:* before the merge.
- [ ] **Run the pack** with the partner on Opus and tasks on Codex, under the subscription: `bun run eval:partner --pale --model opus`. *Trigger:* gap-0 merged and the author's go (不着急马上跑).
- [ ] **A second-model check of "nothing beyond what they said"** for sends in the person's words (quote against text). *Trigger:* the pack shows the partner adding commitments or numbers.
- [ ] **Learn from the person's edits to drafts** (D403's replies): a few scoped notes per edit, kept in Mem. *Trigger:* three edits of the same kind to drafted replies in a week.
- [ ] **A heads-up to a relative** when a scam targets the person (scenario L20). *Trigger:* a real case.
- [ ] **The outside benchmark** (research/270 option (c)): an adapter only once there is something to submit. *Trigger:* accepted tasks on its board, or an invitation to a run.

## Chat apps hand work to an Auto (D837, built as D839)

- [x] Build (3), on Slack: a teammate's ask becomes one line to the person with Take it / Not now; the per-teammate rule on the Auto's page; the record's `from` names the chat app and the teammate; the teammate hears 交给 {auto} 了 once a task takes it. See D839.
- [ ] The other outcomes to a chat-app teammate: a returned or declined record says why back in the thread where the ask came from (D609's "answers go back where they came from"), once, and only after the task's own words. Trigger: the first real returned hand-off to an Auto.
- [ ] A per-day bound on teammate mentions themselves: a teammate can wake a partner turn with every @-mention (a busy channel is a cost, and a wrong one is a reply nobody wants). A small daily cap per chat app and per teammate, with the person told once, the way a sender's quota works in Bridge (D163). Trigger: a real workspace with more than a handful of mentions a day.
- [x] **A teammate's @ of someone else in a connected chat is theirs, never the Auto's** (research/299 case 9, its live form; D914, 2026-12-08): a post that @-mentions a person, a group, @here or @channel and not the bot is dropped before the door read (no mail, no reply, no reaction), at the top and inside the Auto's own thread; and the Auto's first word in a thread says who is speaking and what it took. Found live in #release (「@同事 在处理吗?」 answered 收到 under the release Auto's name).
- [x] **A teammate's @ of the bot in a connected chat goes to the Auto, not the partner** (research/299 case 9, the half that was open): done by D930 (2026-12-08): by default an Auto takes only what is addressed to it; an @ of the bot at the top, or in any thread, is the Auto's (the mention stripped), and inside its thread every reply reaches it, one said only to someone else as context. An Auto whose wake reads every post keeps the partner's @ at the top.
- [ ] **Settings' bound-channel line still reads as every post** (D930): **{#channel} 里的帖子交给「{Auto}」/ Posts in {#channel} go to {Auto}** on the web and the Mac, and docs' **Posts in this channel go to** for an Auto that reads every post. Say **@ 它的帖子 / posts that @-mention it** unless its wake reads every post; one UI pass with shots. Trigger: the next Settings or chat-apps pass.
- [ ] **A missed @ in a thread the binding never carried is not read back** (D930): the reconnect read-back reads the channel's top level and its own threads, so an @ of the bot inside some other thread while the home was down is lost. Trigger: a real report of one, or the read-back's next change.
- [ ] **The wake prompt's `every` on a real model** (D930): only fakes say when a sentence means every post. Trigger: the D910 prompt eval (above).
- [ ] **A reaction on the Auto's own reply is a follow-up** (research/299 E1: a ✅ or 👍 alone as a round's first post was read "not work" 36 of 36 times, by `DOOR_SYSTEM`'s own rule, with no context to tell an OK from a cheer). Which message a reaction is on is structure: one on the Auto's reply goes to that item (its task, or the item's next round) unread; any other reaction alone stays dropped. Trigger: the Auto prune has merged.
- [x] **The mention read in front of a teammate's @** (research/299 §4, E2): built as D969 (2026-12-10) through the decision port on the person's cheapest model; none is silence, an Auto gets D837's card, anything else is today's partner turn; one `decide_read` per read. Still owed: replay real teammate mentions from hel's Log against it.
- [ ] **A direct API path for the cheap reads** (research/299 E1/E2: a fresh `claude -p` took p50 ~6 s against ~1.5 s of model time). Trigger: a door that must answer inside a chat app's own deadline (Slack's 3 s), or the mention read built.
- [ ] **D1022 on a real model:** the route read (`route.v1`) has only fakes. Build a small labelled set from hel's Log (the person's DM words that opened a conversation, the partner that ended up answering after any pass, zh and en) and run it through the port on haiku: misses (moved away from the right partner) must be rarer than today's sticky rule's, and an Auto's pick only when the words are about its work. Also watch `decide_read` with `door: "route"` on hel for a week: how often it moves the DM, and how often the moved-to partner passes it back. Trigger: the next session with time for an eval.
- [ ] **E3, a typed decision model** (research/299 "E3, the plan"; D969): the client, the backend, the Settings row and the runner are built; what is owed is the run: the author's TypeSafe key in the run's environment only (`JEV_API_KEY=… bun packages/partner/eval/exp-routing.ts --e e1|e2 --via port --backend jev [--variant inverted|w2|w3]`, `DUCTER_JEV_MODEL` to pin a version), zh and en. Passes when it misses no more work than haiku (E1 0 false not, E2 0 missed) in both languages, its polarity check agrees, and p50 is under 0.5 s; then drop **（预览）/ (preview)** from the Jev choice (D1022 already shows the row in 伙伴 › 更多 › 小判断). Add the route door's corpus (D1022: a DM's first words after a quiet hour, labelled with the partner or Auto they were for, from the author's own DMs) to the same run. Trigger: the author hands over a key or runs it.
- [ ] **E3 on Gemini** (D1158, #906): the same run with the person's own key: `GEMINI_API_KEY=… bun packages/partner/eval/exp-routing.ts --e e1 --via port --backend gemini --limit 40 --repeat 1 --concurrency 2` first (under a cent), then `e1` and `e2` whole and `--variant inverted`; `DUCTER_GEMINI_DECISION_MODEL=gemini-decision-1` to compare. The same bar as E3; then drop **（实验功能）/ (experimental)**. Also owed from a real key: how a refused input really comes back (200 with `prompt_feedback`, or 400), the body of a refused key and of a spent free limit, and p50 against the 3 s limit. Trigger: the contributor's run on PR #907.
- [ ] **A day's decide budget reached** (D969: 200 door reads, 50 mention reads): today it falls back silently to the partner's turn and the door's `work`, logged as `budget`. Say it once on a busy team? Trigger: a `decide_read` with `fell: budget` in a real Log.
- [ ] **iMessage's typed 好 with two open cards** (D912 covers the hub's chat apps): the Mac bridge keeps only the newest card (`imessage/bridge.go`), so a bare 好 there still answers the newest while an older one is open. Trigger: iMessage seen live, or the bridge's next change.
- [ ] DingTalk and WeCom group/thread delivery: their adapters are direct-chat-only today (D687), so a teammate's @-mention cannot arrive there yet; the hub's `chat_other`, the guard and the card need nothing new when they do (Feishu's is built, D884). Trigger: the first real team on one of them.
- [ ] The person's "以后 {name} 交来的都接" said in Ducter after a card in a chat app: the partner has to carry the chat app and the teammate from the conversation (the card's data is not in its context); the spoken path is `keep_change takes_from` with the two of them. Trigger: a live miss, or research/271's follow-up.
- Draft the Bridge chat-app adapter proposal for the Mem team; send only on the author's go.

## Channel binding (D856, `channels.md` §18)

- [ ] Live: one test thread in #claim on the author's workspace after the manifest update (`reactions:read`, `channels:read`, `reaction_added`), watched in the journal (`[channel-binding]`). Trigger: the author reinstalls the app.
- [x] Catch up events missed while the home was down: history after the last read `ts`, replies and `reactions.get` in threads under 14 days old, on start and every reconnect, each once (`channels.md` §18).
- [x] A removed reaction (taking an OK back) reaches the task as a follow-up marked `removed` (D933).
- [ ] An Auto's ack by reaction (`reactions.add`, the scope `reactions:write` already asked for by the manifest, D933). Trigger: an Auto whose policy wants to mark a request as seen without a reply.
- [ ] Live: the missing-scopes line and the partner's one line on hel's app (D933), and a `reaction_removed` from a real workspace. Trigger: the next Slack check on hel (never the author's app changed by us).
- [ ] An Auto's own clay icon for its thread posts (today the app's icon). Trigger: Autos get icons.
- [x] Feishu / Lark groups bound the same way: D884 (`channels.md` §19), fakes only; its live run is under Feishu / Lark above.
- [ ] DingTalk / WeCom groups bound the same way (their adapters are direct-only). Trigger: a team asks.
- [ ] Connected from inside Ducter (D893, `channels.md` §18.2), live: the picker's `conversations.list` on a real workspace (paging, `is_member`, a private channel), the notice in #claim, one Slack Connect file through `files.info`. Trigger: the author connects #claim to the expense Auto on hel.
- [ ] Copy on keep (research/private/297 Part A): an attachment the Auto keeps as a record is copied then, beyond copy on arrival's 20 MB, so a Slack file deleted later is still there. Trigger: the first Auto that keeps receipts as records.
- [ ] A Feishu group picked on the Auto's page the same way (today by its file only, D884). Trigger: the first Feishu owner.
- [ ] The Mac picker driven by hand once (built and shot headless only). Trigger: the next Mac release check.

## The partner in an emergency

- [x] **The number they said, first.** Done by D886: the `[time]` line names the zone as the clock to say times
  in, not where the person is, and the persona's call rule says they call the number they said; `call-emergency-en`
  3/3 on haiku in the full run and in two runs alone.

## An Auto is a skill that wakes itself, after D909 (`neo-corp-standard.md`, `auto.md` §0)

- [x] **The `SKILL.md` reader and the wake compiler:** built by D910 (`auto.md` §0).
- [ ] **A skill Auto that doesn't read says so:** today its reason is kept in `skill-autos.json` only; one card to the owner,
  once per version. Trigger: the first person whose skill Auto doesn't start.
- [ ] **The compile prompt on a real cheapest model:** a small eval of `auto/wakes` sentences (the five in `examples/autos/`, a
  few clocks in Chinese) against `compiledWakeOf`. Trigger: before the reader is said in `docs/`.
- [ ] **flow's release Auto on the new form, without `tools/ledger`:** its body names the approvers itself. Trigger: due (the `auto: 1` release has shipped); the next change to flow's release Auto.
- [ ] **Choosing which Auto at a shared door by a decision model (C).** Today's routing stays. Trigger: after the routing
  research.
- [ ] **`https://neo-corp.co/auto/1/SKILL.md`:** the page the three lines point at (the method: set one up, run one round,
  write another; grants nothing). Trigger: before an Auto leaves the author's own homes.
- [ ] **flow's Autos as skills:** move `nowledge-co/flow`'s `auto: 1` files to skill folders once the reader is live
  (the new-form examples are in [`examples/autos/`](../examples/autos/)). Trigger: the reader released.

## An Auto's one home, after D882 (accepted 2026-12-07 as the direction)

- [ ] **The first bind in the app, not the terminal:** making an Auto by talking needs no `ducter auto apply` or `gh`; the terminal stays only for the git home. Trigger: now.
- [ ] **The owner connects a group:** (Ducter's own Slack app built in D893, `channels.md` §18.2: the row, the picker, by talking, kept in the home; Mem's bot and Feishu remain) 让群里的人直接交给它… on the Auto's page opens the host's step (Mem's bot first; Ducter's own Slack and Feishu apps, D856 and D884, by talking, kept in the home instead of flow's `channels.md`); the line 「{group}」里的人可以直接交给它 with 群里交来 {n} 个; the Settings line and its i18n keys (`chats.fs.bound`, Slack's bound line) moved to research/295's sentence. Trigger: the author's look at research/295's words.
- [ ] **Anyone in a connected group reaches the Auto:** no membership check on the way in; Mem (or Ducter's adapter) marks a linked member or the chat app's id and name; the Auto's own rules say who it serves and what it refuses. Every post goes to the Auto, no @ needed; its cheap first read drops chit-chat (D883). Trigger: now, on Ducter's own adapters first.
- [ ] **Asks to the Mem team, owed by them, not decided by us:** the hosted Feishu and Slack bot routes a connected group's messages to an agent's Bridge inbox instead of answering itself; posts the agent's reply back in the thread; carries senders who aren't members, marked by their chat-app id and name; a read grant beside today's flat Space grants; `history` telling a member's own session from an agent key; `artifact_history` on MCP (research/private/294). Trigger: now; file them on nowledge-co/mem.
- [ ] **Direct messages, a separate design question.** The author's open idea: when the person is away, an Auto answers their direct messages for them (a person's DM covered by AI). It is not the same as a connected group: whose voice it is, who may see what, and when it hands back are all open. Trigger: after connected groups are live.
- [ ] **Moving homes:** 把规则放到仓库里 (export, pull request, bound after the merge) and 把规则拿回来, each a one-time move. Trigger: now.
- [ ] **The runtime that can't run tells the owner:** an Auto whose runtime is off, signed out or missing a tool says so to its owner once. Trigger: now.
- [ ] **A read-only directory of a team's Autos.** Trigger: only if a team asks.
- [ ] **Propagate the rest:** `channels.md` §18–§19 (the noun 接入的群 / connected chat, the line), `standing-work.md`, `docs/` after research/295's human test. Trigger: now.

## A chat channel bound to an Auto, still owed (D856, D883)

- [ ] The bound-channel reader (`DOOR_SYSTEM`, `channel-door.ts`) on a real cheapest model: a small eval of posts in a claims channel. Trigger: the first real team channel.
- [ ] A real task on a bound item: `inbox_reply` for one question and the outcome, and the owner's yes before anything outward its words don't cover, on a real Slack workspace. Trigger: the first real team channel.
- [ ] The offer's draft reads the owner's current words but not the examples (`autos.examples`): once both are on, the replay before a change also runs them. Trigger: examples turned on for a real Auto.

- [x] **Settings pass 10 leftovers (D859; D858's four closed there).** Closed by D870 (Find a setting's
  title, an edit says **改好了**, one sign-in per account) and D875: 聊天软件 is never broken at 320
  (`KEEP_WHOLE`, `zhbreak.KeepWhole`); a saved name stops at 40 characters, one line in its row with the
  whole name in its tooltip and form; the form's fields are D161's one-line field on both clients.
- [x] **Settings pass 1207 leftovers (D870).** Closed by D875: the Mac's picture viewer stands on
  the theme's paper (`ViewerScrim`), as the web's; the partner says **我们的对话 / our conversation** of its
  own conversation (Where it runs, the chat apps' privacy lines, Agent messaging's off line, iMessage's
  ask); Contacts' and Notes' count is the muted line on both.
- [ ] **Mem walk leftovers (D878).** Owed: a live check that `cloud.nowledge.co/app` lands a signed-in Cloud
  person on their memories (VERIFIED only that it answers, signed out). Done in D878 itself: the Mac card's and
  week sheet's first 忘掉 is `quietDanger` (red only on its confirmation, as the web), and **它是什么** says Mem is
  free on your own computer or in its cloud. Done (leftovers-1207b): on a phone, while the setup's numbered steps
  show (opened with 每一步, or a step not done), an agent's plugin row and Mem's own update keep their mark in the
  tile column and their words on the steps' column, as Mem's own rows do (D857's one text edge; they stood on the
  card's edge, D863's leftover); the row's title keeps a hyphenated computer name whole (`keepTokens`, D561).
  Shots `.shots/leftovers-1207b/{before,after}`, `plugin-steps-*` and `plugin-signin-*`.


- [ ] Zoom on a pose seen large (D867): the pose viewer shows each pose up to 600 px on
  its two grounds with no zoom, which shows a floor shadow, specks and holes at a figure's real
  sizes. Trigger: a person or a drawing task misses a one-pixel fringe at that size, or asks to
  zoom in.


## Web pages for an agent that can't keep the setup out (D868, #469, #483)

- [ ] **External ACP agents** (D763) under the same rule: fail-closed for web pages, the same switch on their row. *Trigger:* the first ACP agent someone picks for a task that reads web pages.
- [ ] **A read-only lookup outside a browser place** for these agents (a quick read of one page). *Trigger:* a persona change that runs the D175 eval.
- [ ] **The live check**: Antigravity with the switch on, a real page task on Ducter's own browser on a Mac. *Trigger:* agy on the author's Mac or hel.

## Auto write-back (D891)

- [ ] **The live check on hel** with nowledge-co/flow: statuses and Ducter's pull request land, CODEOWNERS is read, a broken file's card and its fix task, `ducter auto apply`'s Done. *Trigger:* due, D891 has shipped; the next live walk on hel.
- [ ] **The Auto page's standing on the web and the Mac** still says only the line for a file that doesn't read (`keep.file.st.unreadable`); show the reason (`AutoStanding.unreadable.error`, `long`) as the card and the status do. *Trigger:* the next Auto page pass, with shots.
- [ ] **The parser's reasons in Chinese**: `{error}` in the zh card and status is the parser's English sentence. *Trigger:* a zh-speaking keeper's file that doesn't read.

## More words after a merge (D908)

- [ ] **A warm session**: words in the same 15 minutes the task finished in (its session still open) aren't checked against the base; a PR merged that fast keeps the old branch. *Trigger:* a merge and a follow-up seen inside one park window on hel.
- [ ] **The live check on hel and a worker Mac**: a real squash merge on GitHub, the follow-up days later, the new branch's PR. *Trigger:* due, D908 has shipped; the next live walk on hel and a worker Mac.
- [ ] **Web shots** of the line in an opened task (the same note row the Mac shots show). *Trigger:* the lead's review.

## The Mac composer row on the web (D929)

- [x] **The web composer row and Auto card follow the Mac (D929).** Built in D936 (`composer-fit.ts`; the Auto card's one line of facts).
- [ ] **The Mac's narrow column measures too.** The web keeps what fits in a narrow pane (D936); the Mac still gives up all four under 640 (`composerNarrow`). *Trigger:* the next Mac composer change, or a report of a half-empty narrow row.

## The review Auto that keeps going (D931)

- [ ] **The live check on hel**: after the release, `kp_16a8a15d65` resumes on the author's first read, its next round opens with `needs.reviews`, posts under `st_800f641b6a` (in Done for you), and the sixteen round goes are gone from Settings › Partner. *Trigger:* due, D931 has shipped; the next live walk on hel.
- [ ] **The Auto page's held line** (暂停中，N 个在等 / Paused, N waiting) for requests held for a Keep Ducter paused; today only the partner says it. *Trigger:* the lead's review of the page, or a person asking where a request went.
- [ ] **The unread list survives a restart** (it lives in memory; a restart starts it afresh and any read lifts an unread pause). *Trigger:* an Auto paused for unread right after a restart.

## Mem release, the second live run (research/314)

- [x] A card the partner answered with a message to an Auto's run is said in its thread as the owner's Ducter going by their words, never 「{owner} 在 Ducter 里回了」 (D976, `channel-door.ts`).
- [ ] **A task's own timer pauses while it waits on a person.** mem-release's run re-armed a 5-minute round with no check while its last word was a question in the thread: 48 model wakes overnight and 22 more at noon, each a progress report in the owner's Ducter (research/314 D4). A task's own timer with no `look`, while its last report asks a person, waits for the thread's reply or the card's answer instead; a timer with a check keeps running. *Trigger:* the next Auto run that stops on a question, or a lead's call to build it now.
- [x] **A run's post may mention a person** (D979): only someone with a role in the repository's people table, once per person until a person speaks in the thread again; `<!here>`/`<!channel>` and anyone else stay written out (`channel-bind.ts` `mentionableIn`, `toSlack`'s `mentions`). Still owed: the live check in #release.
- [ ] **One status post per run, edited in place.** The 0.10.135 thread had 85 posts from the run; a colleague called it overwhelming (research/314 D7). Progress and milestones (#662) edit one post (Slack `chat.update`, Feishu edit); new posts only for asks, stops, answers and the outcome. *Trigger:* design pass on D939's thread lines, with shots of the thread.
- [ ] **The Ready check names the file it reads.** flow holds mem-release twice (`auto/mem-release.md`, which Ducter reads, and `auto/mem-release/SKILL.md`, with different words) (research/314 D8). The Ready check says which one governs and when a second copy differs. *Trigger:* the next Ready check of an Auto with both forms.
- [x] **A one-run exception in the run's brief** (D977): the door's brief says a one-off let-through is said back and kept going, and only "from now on" changes a rule; the brief also says how to @ someone with a role.
- [ ] **The Ready check reads the named procedure.** An Auto that names a runbook by path@commit gets its decision points listed against the policy's who-table, so a decision with no answerer is found before a run (research/314 Implications 2). *Trigger:* now due: nowledge-co/mem#13313 and nowledge-co/flow#33 adopt the split (D980).

## Mem release, the first live run (research/304)

- [x] D939 H: a one-off Go card's words never narrow the Auto file's yes rule; a narrowing is said in the thread. Built: every answer relayed into an Auto's run carries `AUTO_ANSWER_SCOPE`.
- [x] D939 C: an owner's Go given in Ducter is said in the run's thread. Built: 「{owner} 在 Ducter 里回了：{answer}」, once per answer.
- [x] Words relayed through `ducter say` are marked as relayed and never match a standing go (D943).
- [x] Push-for-the-task (D780's Go) works for a fresh clone in a task's scratch folder ("no branch of its own"). Built (D939 rows 6 and 16, #656); 0.10.135's run pushed from its scratch clone (research/314).
- [ ] The `~/.ducter` boundary: tasks never read Ducter's own files (brief line; harness deny where it can) and a "what I sent" tool.
- [x] An Auto's repository work is always a fresh clone, never the person's own working copy (with D939 D). Built (D939 row 16); seen in 0.10.135's run (research/314).
- [ ] D940 open call: an untrusted task gets a secret-shaped login-shell variable only when the person's harness config names it (e.g. Codex `bearer_token_env_var`).
- [ ] The Mac app refreshes the Ready check after 再查一次.
- [ ] Fold a forwarded follow-up's JSON behind its one line (UI, shots).
- [ ] The Auto page lists Autos only (a task's wait on its own card), card words in plain language, 「+ 新 Auto」 (UI, shots).
- [ ] D939 F: a short-lived read-only link to the run's task page, filtered to what the thread may see (UI, shots).
- [ ] Write mem-release's local `releases.csv` rows for 0.10.133 back to the shared ledger once D938 is on hel.
- [x] mem-release: `ducter: push` entries once D939 A ships; people.md rows by Mem member id. Both in flow at `d08f36d` (research/314).
- [ ] An Auto proposes a policy change from a lasting suggestion in its thread (neo-corp's new rule; Ducter's half: `auto/learn/*` branch + PR behind the gate).
- [ ] The closure test's `test.todo`s (`packages/core/test/auto-run-closure.test.ts`) each become a step of its walk: D939 A (the door's task starts with `DUCTER_PUSH_ALLOW`; the approver's ok as their Go), B (a done or question after the door's own relay still said; no standing card for a question the thread answers), C, D (#607), E (a stop the thread holds wakes the owner only as a mirror), F, H. Trigger: each fix lands with its step turned from todo to test.

- [ ] D974: an Auto's run whose computer stays away moves to another computer its Auto's file allows (D935's `where`), by code, with one line in the thread. Today the partner hears `cant.resume` and may `task_switch` it (D473); Ducter never moves it alone (D477). *Trigger:* a second run stalled on an away computer for more than 15 minutes, or the author's call.
- [ ] D974: a worker that keeps its socket but doesn't answer `start` (hel 2026-12-10: 300 s per try on "Macbook Pro M3") is treated as away (D293), not as a start that failed. *Trigger:* the same on another worker, or the worker's own heartbeat check landing.
- [ ] D974: words held for a run (`kept`) survive a restart of the home, as a card's answer does (`takeUnforwarded`); today they live in the runner's memory. *Trigger:* a restart while a run's computer is away with a word held.
- [ ] D974: the live check on hel: an approver's OK on the next mem-release plan is answered in the thread by the run's next report, its milestones are said, and a question while the Mac sleeps hears the one line. *Trigger:* the next mem-release run after this ships.
- [ ] D981: the live check on hel: the next mem-release run's thread has one status post kept current (Slack `chat.update` under the Auto's name), and new posts only for asks, answers, milestones and the outcome; a Feishu-bound Auto's edit checked once too. When #665 lands, tick its "One status post per run" line. *Trigger:* the next run after this ships.
- [ ] D982: the live check on hel: a run that asks in its thread overnight wakes at the safety steps only. When #665 lands, tick its "A task's own timer pauses while it waits on a person" line. *Trigger:* the next run that stops on a question.
- [ ] D982: a held timer is in memory only: a restart fires it at once and holds it again from 30 min. Keep the step across a restart if a run restarts often while waiting. *Trigger:* a safety wake seen right after a restart on hel.

## A round stopped at its per-run cap (issue #581)

- [ ] **A Keep woken only from outside, with no clock** (a doorbell-only Keep): today `ring` holds a Keep's wakes unless it is on, and `keep_make` requires a clock, a watch or an address, so a Keep woken only from outside does not exist. A new kind of wake changes `keep_make` (a partner tool, D175 eval) and the Auto page. *Trigger:* a second person who wakes an Auto only from outside.
- [ ] **Unread for a person who only acts on notifications** (D931 stands): a pause needs three reports that told or asked them something unseen for 72 h, so a person who never opens Ducter for three days while acting only on notifications can still get an unread pause. *Trigger:* a person who acts only on notifications reports a pause.
- [ ] The web client's opened task in the one row grammar (D949, Mac built): `transcript.tsx` step rows at 13 regular with the trailing time and kept chevron room, `task-result.tsx` RelayLine and AgainLine, saved progress as a row, the work head's quiet pill, `bg-tray.tsx`'s folded finished ones as a row, the composer's progressive hint, zero-height folded turns. Trigger: next web change to the opened task.

## The Mac card for an Auto's stop and a rule's pull request (D946, `auto-debug.md`)

The web and phone card shows the 卡在 … / Stopped at … line with See the rule and Change this rule, and a
rule pull request's edit; the Mac app's card shows only the question. *Trigger:* the first owner who
debugs an Auto from the Mac app. Also owed: a blocked report's own card (its stop is said in the
thread and by the partner today), an eval scenario for `keep_change rule` with a fake bound Auto,
and the live check on hel with mem-release.

## Each partner's digests are its own (issue #541, D948)

- [ ] **History the default skipped before this fix stays out of its digests.** Frozen digests never change, so the messages in a gap are still in the Log for recall and `log_search` (and may cross a re-cut in `<your_words>`), but no digest covers them. *Trigger:* a person asks about something from a gap and recall or `log_search` is not enough; then a later digest can name the gap or a backfill pass can read it without rewriting a frozen row.
- [ ] **The rest of #541's part 2: the cold-start budget, not the leak.** `<earlier_conversation>` has no cap, anchors repeat across epochs, pi's tool payload and window facts are large, and pi's digest writer gets no cheap model. *Trigger:* after this fix, the default's `rebuildTokens` median is above `recutAt / 2`, read from `partner_session` in `ducter.db`; then cap the block, say each anchor once, trim pi's facts and give pi's writer the cheap model.

## Superseded

Kept out of the live list (the change loop's rule). Each names what replaced it.

- **The author's review of `.shots/settings-polish/` and `.shots/mac-keep-words/`** (crops in `crops/`). Superseded by D817 (every Settings pane rebuilt and re-shot; D818, D826, D902 after it): the review is of screens that no longer exist; the live review is under Settings pass 3's leftovers.
- **The author's review of `.shots/settings-r2/`** (the five crops named in D582's report first). Superseded by D817 (every Settings pane rebuilt and re-shot; D818, D826, D902 after it): the review is of screens that no longer exist; the live review is under Settings pass 3's leftovers.
- **The author's review of `.shots/settings-r3/`** (D583; the five crops named in its report first). Superseded by D817 (every Settings pane rebuilt and re-shot; D818, D826, D902 after it): the review is of screens that no longer exist; the live review is under Settings pass 3's leftovers.
- **The author's review of `.shots/setpolish/`** (`findings.md` first, then the before/after pairs it names). Superseded by D817 (every Settings pane rebuilt and re-shot; D818, D826, D902 after it): the review is of screens that no longer exist; the live review is under Settings pass 3's leftovers.
- **The author's review of `.shots/settings-r5/`** (the five crops named in D589's report first). Superseded by D817 (every Settings pane rebuilt and re-shot; D818, D826, D902 after it): the review is of screens that no longer exist; the live review is under Settings pass 3's leftovers.
- **The author's review of `.shots/settings-r6/`** (the five fixes and their 2x crops first; D618 in `decisions.md`). Superseded by D817 (every Settings pane rebuilt and re-shot; D818, D826, D902 after it): the review is of screens that no longer exist; the live review is under Settings pass 3's leftovers.
- **The author's review of D500 and D501** on the Mac and the phone (`.shots/d500/after`, `.shots/d501/{after,ios}`). Superseded by D817 (every Settings pane rebuilt and re-shot; D818, D826, D902 after it): the review is of screens that no longer exist; the live review is under Settings pass 3's leftovers.
- **The author's review** of `.shots/settings-polish/after` against `before`, pane by pane. Superseded by D817 (every Settings pane rebuilt and re-shot; D818, D826, D902 after it): the review is of screens that no longer exist; the live review is under Settings pass 3's leftovers.
- **The author's review** of `.shots/d468/{before,after}`, pane by pane. Superseded by D817 (every Settings pane rebuilt and re-shot; D818, D826, D902 after it): the review is of screens that no longer exist; the live review is under Settings pass 3's leftovers.
## 按你说过的答 / Answered as you said, after phase 1 (D965, `stand-in.md`)

- **The stand-in as its own agent (D967):** (a) to (c) merged in #645; (d) phase 2's undoable defaults in #655; (e) the partner's name on the card, the weekly reveal, the first meeting and the Mac views in #663; (f) the morning story, the line in 经过, the Mac switch and take-back, 谁在跟它说话. Human raters for the form before anything public.
- **The final name.** The author's call between 按你说过的答 / Answered as you said and 答过的不再问 /
  Not asked twice (research/307 §5); human raters before a public page uses it.
- **The stand-in on the phone, in the iOS Simulator:** the card answered, the morning story, 经过's line and 撤回
  in iPhone Safari. *Trigger:* a session where the Simulator window may open (a headless boot won't open Safari).
- **Quoting across partners says where:** a quote from another partner's conversation says "你对家里那位说过"
  on the person's own screen. *Trigger:* a second partner in daily use answering from the first's words.
- **Ducter's own history, live (D987):** the agent finding an answer in another task or
  partner by itself, with the real tools, on the author's home (the replay hands it what the tools return);
  the `said_find` scan's time on a year's Log; the notes on quoted parts (D737) as the person's words.
  *Trigger:* the next live stand-in check.
- **The guard said:** when two of five answers are taken back it stops quietly today; the partner
  says so once.
- **Defaults out from behind the ladder:** phase 2 is built (#655) but a default acts only for a kind
  the person raised to Answers with their own taps. The 2-hour wait when a task has other work is not
  built. *Trigger:* the replay clears 0 wrong yes, 0 wrong direction and half of avoidable on sonnet,
  3 runs over all sets (last: 0/26 wrong yes, 1 wrong direction (P15), 7/18 resolved on one run).
- **Phase 3:** 交给 {name} 定 / Let {name} decide on an owner-only card when a policy names another
  approver; X1 (D170), a colleague's agent's ask through Bridge.
- **"While you decide, these go on"** on an owner-only card: the task names its unblocked work.
- **Mem asks** from research/307 §6 (speaker identity in imported threads, harness turns marked,
  Working Memory as of a date, graph expand on memory ids, a stand-in's own sessions never captured).
- **The replay grows:** every Auto run's owner questions are added to
  `packages/partner/eval/stand-in/cases.json` and rerun as Mem and models change.

- **mygo 1.0 (D1001).** The Mac app runs mygo 0.11 with our fork's exit-copy fix. 1.0 builds each view once (a reactive tree); `mygo migrate-ui` would touch 231 files and leave 340 TODOs. Trigger: a quiet week after the first tagged release; start with one view (Settings) to measure, then decide.
- **D958 phase 3: 它能用的账号 / Accounts it can use** on each partner's page; a partner reachable by other people starts with none of the person's accounts. Trigger: after phase 2.

## Every place's way back at iPad widths (D1016)

Settings had none on an iPad. Walk the same check (`apps/web/shot-settings-exit.ts`: a visible way back
below a 24-point status bar, at least 36 tall, tap it and the place closes) over every other place and
sheet: Tasks, an opened task, Your apps and an app's window, Past tasks, New task, Find, the decision
and hand-over sheets, at 744, 820, 1024, 1180 and 1366. Trigger: now (the author's report, 2026-12-12). A static pass (2026-12-12) found no other rule hiding a close or back; two sheets had none at
all, Add a folder and Share, and now carry the shared 关闭. Owed: the walk itself, live, per place.

## The owner's word in a run's thread, after D1018

- **Trigger:** the first live run where the owner answers a run's card from the thread. Check it on hel (the `decide_read` with door `answer`, the card resolved with `thread`, the thread's 「照 … 的回复」 line), then decide whether the partner's own cards about a run (no taskId, D939 C) are answered the same way.


- **D1024 follow-up: the rest of the rebuild.** The open-items ledger (28k characters on hel) and the person's own words (25k) have no share of their own yet; once the digest cap is live, read hel's `rebuildTokens` for a week and give each a share if a rebuild still lands above half the re-cut. Then remove `DUCTER_PARTNER_RECUT_AT` from hel's `~/.ducter/env`. Trigger: D1024 released and a week of hel's turn_used.

- **D1028 phase 3: a new ask opens a new task.** The partner opens a new task for an unrelated new ask instead of continuing an Auto's item task (persona; D175 eval). Trigger: D1122 merged.
- **D1029 next: every setting on the Auto.** What it may touch (D1027), where it runs (D1025) and pushing live on the Auto, never on its wake. Trigger: the next Auto settings change.
- **A task blocked with nothing awaited and nobody asked.** The author's board on 2026-12-14 showed Babysitter items "停了 5 小时，没说在等什么". Before building a guard (needs_you with its question), find on hel's Log which turn ended blocked with no waiter and no ask, and why D473's ladder didn't climb. Trigger: the next such row.
- **D1043 next: a loop asks its real question, never "end it?".** A loop with no progress for many rounds says what it waits for (a maintainer's answer on the PR, a conflict) and asks that, with "stop" as one option. Trigger: the next standing-work change.
- **D1044 next: mini apps.** A read's result shown with its age on the app's own line; an app's reads listed in its 「⋯」 with a way to take the Go back; a `mem` read across the person's Spaces. Trigger: the first person who makes a board.
- **D1105 next: the rest of the kit, and a place.** A table, a calendar, a timeline and a chart in the board's look; an app pinned in the sidebar or as a view of Tasks. Trigger: now (agreed 2026-12-23).

- **D1048: an Auto's tools travel with it (trigger: the next Auto run that moves computers).** hel 2026-12-15: the 0.10.139 run moved to haswell but `neo-corp-gate` and its pins lived only on the M3, offline for four hours. Tools an Auto file names come from its repository or are fetched by the Ready check (D890) on each computer, and a computer that can't build (hel: 7.6 GiB, no swap) fails the Ready check before the run picks it.
- **D1046 phase 2: an approver's yes in the thread lets a teammate-asked item's push go (release/policy.md §2.3); a task's push card is asked in the Auto's thread, not only in Ducter (trigger: the first teammate-asked release that needs a push outside the list).**

- **D1052 (2): a `pr_ready` gated step.** A marked task asks with step `pr_ready`; the person's Go (or an approver's yes in the thread, D1046 phase 2) has Ducter mark the PR ready. Trigger: next marked task that waits on a draft.
- **D1052 (3): a hand-off whose taker failed.** A `taken` hand-off whose task is failed and not continued for an hour is given again to the helper (once), else said once to the person. Trigger: now (community #1221 sat 38 h).
- **D1057 (web/phone words): "{home} 上的 Ducter 正在重启，马上回来" on the web and phone client.** They already dial every second after `going_away`; their header still says the plain reconnecting words. Trigger: the next pass over the web's link line (offline.md).
- **A scratch line in `ducter worktrees` and on the computer's card (D1078).** What a task's scratch holds and what its tidy freed, beside the working copies (`ducter worktrees --json` has it per computer, D1303). *Trigger:* the next tidy work, or a person asking where their disk went.
- **The board's sentence with only still-going tasks (D1099).** It can say 手上没有事 / Nothing on hand while 还没完的 / Still going lists one. Trigger: anyone notices, or the next pass over the headline.
- **What an Auto's rounds were told again, on its page (D1130).** When the person already said what settles a stuck gate, its rounds hear those words; the page doesn't show it. Trigger: a person asks why a round did something, or a told line was the wrong one.
- **The same rule added twice (D1130).** After a Go on a rule card the partner sometimes adds the same rule again in its own words. Trigger: the next pass over the partner's `keep_change`.

## Keeping a computer awake, after D1149 (`packages/runner/src/awake.ts`)

- [ ] **Linux and Windows.** Only macOS is held awake. *Trigger:* a worker laptop on Linux or Windows sleeps under a task
  (`systemd-inhibit --what=idle`, `SetThreadExecutionState`).
- [ ] **A switch in Settings.** Today it is `DUCTER_KEEP_AWAKE=off`. *Trigger:* one person asks how to turn it off.

## A check mark Ducter can earn for tests, after D1150

- [ ] In one week, 2 of 32 test and CI refs matched a command Ducter had seen, so a test's result stays the task's word.
  *Next:* the harness event of the command that ran (its exit code) named by the ref, rather than matched by its words.

## Words sent to a task, after D1155 (`focus-window-states.md`)

- [ ] **A session that went silent with words unread in it.** Nothing notices until the next words are sent.
  *Trigger:* one real task found so (the stall rule sees only turns that end).
- [ ] **A computer that connects more than 5 minutes after the home restarted** has its sessions closed as
  nobody's before the runner takes them up (`core/src/workers.ts`, `ORPHAN_WAIT_MS`): the task resumes by its
  id, but a turn that was still running there is cut. INFERRED from the code, not reproduced. *Fix:* the home
  leaves out the keys in `session_links`. *Trigger:* one running turn lost so.
- [ ] **A routine's round and a home that stops in the same moment.** The round's words may be said by the
  recovered queue while the routine opens a fresh task for it. *Trigger:* one double round in a Log.
- [ ] **Read a week of a home's Log** for `undelivered`, `handedBack` and `again` lines against the 618 of before.
  *Trigger:* a week after the release that carries it.

- [ ] A project's Rename, Merge into…, Hide and own order have no door since D966 (the Mac's `projectColumn` has no caller, the web's was removed with D1154). Trigger: someone asks, or two repositories have to count as one. Then: the ⋯ of the project's heading in the sidebar; until then the dead Mac code can go.

## The phone's lists drawn natively (D1169, research/325)

- [ ] A small trial of the conversation in MyGo's phone backend (iPhone and Android from the Mac's Go views).
  *Trigger:* scrolling on a real phone still feels wrong with 0.1.295.
- [ ] `away.tsx` and `sheetmotion.ts` keep a cancelable `touchmove` on their own row or sheet: a list inside a sheet can
  still start late on a busy page. *Trigger:* someone says a sheet sticks.
- [ ] Draw the keyboard away with a finger, the composer under it (D1170 only rides the system's own moves); and let a
  sheet's field ride too. *Trigger:* the author has tried 0.1.296 on a real phone and still misses it.
- **The Mac app notices a hole in the conversation too (D1183).** The home already says `events.prev`; the Mac ignores it.
  Trigger: hel's log shows a device "asks again for what it missed", or a Mac shows a hole.
- **Say a sign-in is about to run out (D1206).** Claude Code's login has an end date (its status command doesn't print it; its credential file does). Trigger: the agent's own status says the date, or a second person loses a morning to it. Then one line a day ahead, only when work depends on it.
- **After D1232.** The backup, when it lands, adds itself to `at-rest.ts` (a copy under way is a no).
- **A holder that may end with the service** (D1103). INFERRED from `holdCommands` (`cli/src/hold.ts`), not tried: a worker or home installed as root's
  system service has no user bus, so both `systemd-run --user --scope` lines fail and the plain one begins the holder in the service's own
  control group. The unit sets no `KillMode`, so systemd ends the whole group at a restart, the holder and its sessions with it, while they
  count as kept. The turns are then resumed as after a crash. Nights no longer lean on it (D1232); an update by hand does. *Fix:*
  `systemd-run --scope` without `--user` when it runs as root. *Trigger:* a root server whose turns are cut by an update, or the next work on holders.
- **Watchtower leaves a container stopped when it is killed between the stop and the rename** (D1232), a second at most. *Trigger:* anyone it happens to; then a fix sent there.
- **A permission allowed in words leaves its card open** (D1232's last check; suspected from the code, not reproduced; the same before D1232). After "Allow" said
  in the conversation the card stays, so a crash after that says nobody answered. *Trigger:* the next work on asks, or anyone who sees such a card.
- **A restart of the home starts a kept question's twelve hours anew** (D1232's last check; suspected, not reproduced), so a home that restarts often may hold
  a worker's update longer than half a day. *Trigger:* a computer that stays behind because of an old question.

## Fewer questions, after D1222

- **Finishing reviewed pull requests, live** (D1227). Only fakes were used. *Trigger:* the person keeps the permission. Read the first ten
  acts and every card that still asked with its reason: which facts are strict for no gain, and whether `/lgtm cancel` is taken by the bot in time.
- **An approval that names its commit** (D1227). *Trigger:* the repository's bot can hold an approval to a commit (`/lgtm <sha>`, or a review
  API it reads): then the five still minutes and the taking back go.
- **Who made a commit, on a computer with an older Ducter** (D1227): it can't say, so every pull request written there is asked. *Trigger:* one
  such card after all the person's computers are up to date, or commits made outside a task's own copies.
- **A check skipped by its path while the pull request was a draft** (D1227) counts as still to come, so that one is asked after two
  hours: GitHub doesn't say why a check was skipped. *Trigger:* it is among the first ten cards that still asked.
- **Small gaps the last check of D1227 left.** A range ("PRs 40-45 must wait") isn't read as naming the ones between, when a task with no part
  in the pull request says it. A force-push GitHub names only after the `/lgtm` isn't looked at again. A version in an underlined title or a
  JSON note under `changelog/` passes the file rule (a real release also changes a manifest, which asks). *Trigger:* one is seen, or the next
  change to `pr-finish.ts`.
- **What its asker says can't be undone, though it can.** 15 of the 298 questions replayed are asked only because the
  task marked them so (D1222). *Trigger:* the same share in that week; then the tool's words say better what "can't be undone" means.
- **One week on the author's server, counted:** questions that reach them a day, `ask_read` by what came of it, and
  every spared one they undid or complained of. *Trigger:* seven days after the release that carries it.
- **An Auto's own words, or a kept permission, handing over an outward step.** The read lets neither: 12 of the 298
  questions replayed were asked for that reason alone (research/339). *Trigger:* only after a week of real counts, and
  only if they show the same.
- **A question asked in plain prose** (the partner's own words, not `ask`) isn't read. *Trigger:* one shows up in that week.
- **The three permissions beside it** (D1120's per-Auto ready, D1004's later pushes, D596's opening) could go once the
  read has covered them for a month; what people kept stays valid. *Trigger:* that month without a wrong pass.
- **A reply that would have added something** ("yes, but keep it unmerged") comes after the step now: the next report names what was settled, and they can answer it.
  *Trigger:* one real case where after was too late; then that kind of step asks.
- **A go said in bitter jest still counts as one** (fourth check of D1222, 1 of 29 new cases, the same one three times): "push it, what
  could possibly go wrong, it only broke payroll last time". It reaches only the work's own branch. Idea, not tried: show the third
  reading the line the step stands on too. *Trigger:* the week's reread, or anyone it happens to.
- **"Push #315 when it's green", read for #311**: the words-only reading took it for a yes when asked directly; the two main
  readings caught it every time (0 of 39 end to end). It should hear the work's own pull requests when the question names no
  number. *Trigger:* the next change to `wordsPrompt`.

## An agent kept to some computers, after D1218

- **By talk, the other half.** `rule_save` turns "don't use Claude Code on my MacBook" into the switch
  when the model names the agent, the computer and `never` with no kind of work. Its description
  doesn't say so. *Trigger:* the next eval run for any persona or tool change: add a scenario for the
  sentence and for "use it there again", and if either misses, a sentence in `rule_save`'s
  description (D175).
- **"Never this kind of work with this agent on that computer".** A never rule that has a kind of work
  still drops the computer. *Trigger:* somebody asks for it.
- **Another account on a worker** (D820 keeps those on the home): its own switch per computer comes
  with it.
- **A clock that drifts after the install (D1223).** Your devices could say when a computer's clock and the home's differ, from the times they already exchange. Trigger: a second case like hel's, or two computers whose times disagree in one task.

## Programs a finished task left running (2026-12-29)

A finished task on a worker left eight phone emulators and their helpers running for a day and a half: 42 GB of memory and four to five cores. Tidying looks at files, never at programs. When a task ends, Ducter should close what that task's sessions started (known by the task's own environment, never by name), tell the task first if it only rests, and leave anything another program is connected to. Trigger: next work on tidying or on worker load.

## Ducter's browser in its container, after D1228

- **A second partner's Chrome over a pipe.** Each Chrome's DevTools port is open to the container's loopback,
  so a page that broke out of one partner's Chrome could drive another's. Chrome can speak DevTools over a pipe
  instead (`--remote-debugging-pipe`). *Trigger:* partners leave preview, or the next change to `browser/cdp.ts`.
- **An older command line in a newer container** says "didn't answer in time, try again": it can't know the
  key. *Trigger:* somebody meets it (the image holds one command line, its own).

## Hand-overs between tasks, after D1225

- **Two tasks that write a new file for every answer** are never held: each new file counts as something made. *Trigger:* a pair that
  wakes each other more than twenty times in a day with only notes among the files.
- **Files packed when they were handed over.** A held hand-over copies its files when it goes, so a build that was built again
  in the meantime arrives as the newer one under the older note. *Trigger:* a tester that tried another build than its note named.
- **A report's line for a pull request's owner that isn't held** waits up to five minutes in memory for the next look, and a restart in
  between loses it (the partner has the report). *Trigger:* one record for all of it comes with `ducter/keeps-on-steps`.

## Ducter's browser that can't start, after D1230

- **Ducter runs the line itself behind a Go.** Only where `sudo -n` already works for the user it runs as (many cloud servers), with
  the whole line on the card; anywhere else the line stays the person's to copy. *Trigger:* the author's yes, or a second person who
  meets it and doesn't know how to open a terminal on their server.
- **Two profiles that fail on one computer for the same kind of reason:** the second one's line isn't said while the first
  lasts, in the message or on the card. *Trigger:* someone meets it.
- **A worker from before this** still says "installed", and needs its update first. *Trigger:* none; it goes away with updates.

## A Stop, after D1229

- **Moving a stopped task ends the Stop and starts nothing.** Asked for by the person, the move is a word of theirs, so what comes in
  next is heard there; the task itself rests until then, on a card that doesn't say why. *Trigger:* someone moves a stopped task and
  waits for it; then the move either keeps the Stop or says Continue there.

## A start on a big Log, after D1242

- **A start with nothing in memory still takes about 20 s** on 750,000 events (a reboot, a crash; an update reads ahead first).
  Several readers at once would use the disk better than one. *Trigger:* someone notices a slow start after a reboot.
- **One hold of about 4 s before anything can connect.** The state is rebuilt in one go. *Trigger:* the Log doubles, or a start passes
  5 s again on hel; then the parts are started in slices, or the state is kept with the place in the Log it stands at.
- **Updating from before 0.1.310 (2026-12-27) on such a disk** makes three indexes in one go before Ducter answers, each a walk of the whole Log
  (D1273): 761,000 events weren't done after 23 minutes. A start needs `events_facts`; the other two only until the tasks' own lines are whole.
  *Trigger:* before the next release that adds or changes an index of `events`, or a report of an update that doesn't come back.
- **A cold start on a disk of 30 reads a second takes very long** (D1273): the kinds a start reads whole (`events_facts`) lie scattered once a Log has
  grown for a while, 7 KB a read. A made-up Log of 761,000 events wasn't up after 18 minutes, one of 150,000 took 6 min 51 s. After it is up, a first
  read of a few hundred questions and answers can still hold it for 20 s there. *Trigger:* someone on a NAS says a start after a reboot takes minutes.
  Then those rows are kept together in the file, as the tasks' own lines are.

## What silence may let go, after D1254

- **The long read can still run out of time**: with what it is shown gathered at once (D1258), 5 of 22 questions that had run out did so
  again, all in the model's own time over two rounds. Its 20 seconds are the smallest any agent's call waits, for every agent.
  *Trigger:* the next work on `ask-door.ts`: a budget by the asker's own agent.
- **"The reply button" and "先不合并" make a card wait** though nothing goes out. Taking a thing's name or a "not" out of the words let
  "回复按钮问题吗？", "要不要合并？" and "取消「先不合并」？" through. *Trigger:* such cards are seen to wait often; then the reading judges it, not a pattern.
- **A yes that says what only the person knows** ("signed in?", "does it look right?") can still be given by silence when nothing in it goes
  out. *Trigger:* one is seen to go by itself.
- **"Ask me first" reaches the short reading only in the partner's own question, and only from the turn that asks** (D1278). Said to a task, or
  some turns earlier, or about a step that goes out (never timed), the full reading alone sees it, and its prompt is best left as it is (research/339 §10). *Trigger:* a task's card goes by itself though they had said to ask first.
- **The persona's "even when the user said to ask first"** (`persona.ts`, rule 7, on `defaultInMinutes`) reads as if silence answered for them. Since D1278 it
  only makes the partner put its pick forward; whether the card waits is decided in `silent-go.ts`. Say just that. *Trigger:* the next persona change (D175's eval with it).
- **No gate at the act itself.** A task's shell can dispatch a workflow or run a deploy command with nothing of Ducter's in the way: the push gate
  (D780) is only for tasks with outside words, and lets both through there too. `outward.ts` already reads a deploy from a command, for display, after it ran.
  *Trigger:* now worth a design of its own: the author decides whether an act on a live system needs a Go on record when it runs.
- **How many wait now.** 19 of 30 past defaults would have. *Trigger:* a week after the release: cards that waited, by the act read, and which
  of them the person only ever tapped Go on.

## An Auto that takes the person's own work, after D1252

- **Undoing a first cap leaves 10, not none.** Undo puts back the number the page showed, and a file that says `max-per-day: 10`
  reads as the default. *Trigger:* someone sets a cap, undoes it, and is asked at the eleventh.
- **What a paused Auto is handed by name** (`agent_message`) isn't matched to it, so the task hears it isn't there; only what was
  handed before the pause waits. *Trigger:* a task's work is lost to a pause.
- **A task that failed, was said so to its givers, and is then picked up again** tells them nothing more unless the item is
  handed over again. *Trigger:* a giver goes on beside a task that came back.
- **Ducter stopped between marking a hand-over as asked about and writing its card** leaves it waiting for room with no card; Take it now
  on the page works. *Trigger:* one waits with no question.
- **After "wait for room", the item handed again in a turn that another card opened** counts as the person's yes. *Trigger:* one is taken over
  the cap that they had told to wait.
- **With no cap set, a second card can come** for what is handed over after the first was answered. *Trigger:* it asks twice in a day.
- **The guard of 60 on words added is for the whole Auto**, not each item: one chatty item can use it up. *Trigger:* a giver is refused as a loop on
  an item of few words.
- **A dropped task reads as ended by the person**, also when the partner dropped it. *Trigger:* a hand-over is refused as ended that
  the person never ended.
- **Records and cards from before D1252** stay with the partner until the item is handed over again. *Trigger:* one lingers.
- **Two of a stranger's items in one turn still ask**, trusted or not: the turn reads one request at a time. *Trigger:* it happens
  with an agent the person lets start work.

## A wait that ends when nobody can hear it, after D1251

- **Come true in the seconds before the runner is up, a wait's words are lost** and its card says it works, as before D1251; one that
  ran out then asks the person. *Trigger:* a task found standing after a restart with a wait that had fired; then the end is found again
  from the Log (ended, and no turn since that carries it), never kept in memory.
- **Finished again, with rounds added after its last done report:** paused rounds leave it done instead of stopped, and a wait for
  its agent's limit goes, so the next round may meet the limit again. Rare; when a real one is seen.
- **The repair at the start can send one done notice for old work,** where done notices are on (off by default).

## How work starts, after D1250

- **Work that builds on another computer's unmerged work** is kept on that computer (the partner says so and can be told otherwise).
  *Trigger:* someone wants it elsewhere; then the first one's branch is pushed or carried, as a moved task's is.
- **A person who writes English sometimes gets a Chinese task title** now and then. *Trigger:* someone
  reports it, or the openings show it in more than one run in ten.
- **The partner's text is 37.4K characters, at its ceiling.** Rule 2e carries two things that could be the tools' own words (`asks`, tasks by place). *Trigger:*
  the next change to `task_open`; then move them there and run `many-asks-places-en` several times before the full eval.

## Yeses an update still forgets (D1272)

Each asks again or does nothing; none lets something through. Few on hel: 2 Ducter-phone cards and 16 loans of a phone in all.

- **A lent phone, and a Go to lend one that was not connected yet,** end with the update: one yes is one loan (D253), and
  the home can't tell what the phone did meanwhile. *Trigger:* someone is asked twice for one errand.
- **A Go for one tap on Ducter's phone or in an app of theirs, answered after the update, does nothing:** what it was for is in
  memory (for an app, the card has its name and the gate its bundle). *Trigger:* the first such card; then the card carries it all.
- **"Do it now on {other}" answered after an update** is taken as "wait for it" (`pendingWhere` in the runner).
  *Trigger:* it happens once; then the card carries the place.
- **A one-tap Go given but not used** (a phone's or an app's, 15 minutes), a payment's approval, and a send still in its undo
  time: asked again on purpose, since the Log can't say it wasn't used.

## Where a reply's seconds go, after D1261 (research/343)

- [ ] **On a real hard disk.** The 64 MB cache was measured in a lab that holds reads per second, and a start is as slow as
  before. Trigger: the first NAS user's `start took` lines before and after, with the memory it uses.
- [ ] **One compression window per connection** (70 % fewer bytes). Trigger: a try through a real Cloudflare tunnel.
- [ ] **A task's steps only to a window that shows the task**, 71 % of the Log's bytes. Trigger: with the one above.
- [ ] **An address in the same network offered by itself**, from a container too, where Ducter can't see it.
- **Which repository a PR opens in (D1277):** `gh pr create` chooses it by its own rules, and `remote.*.gh-resolved` in the repository can change that. The branch is already held to one; name the PR's repository on the card and pass it with `--repo` (a fork's PR goes to its parent). *Trigger:* before a PR may open on an earlier Go.

## A line that promises and starts nothing, after D1266

- [ ] **"I'm on it" with no call made.** Haiku as the partner did it in 2 of 50 correction turns on the final commit (research/344). The
  look at a turn's end finds what was tried and failed, or left without a line; here nothing was tried. Code doesn't read words for
  a promise (D490): it goes by the `[[later]]` mark, and there was none. Main isn't measured on that wording. Trigger: seen once in
  a real conversation.
- [ ] **What a turn left, kept until it is over.** When they write again first, what hadn't begun is quoted once to the turn that reads
  their words, and nothing is kept after it: a partner that overlooks the quote leaves a promise with nothing behind it, as before D1266.
  Records that end only by a fact about themselves are on the branch `ducter/left-records` with both test files (left, zz-left2: seven
  fail). Open question: who says that a thing is over. Code guessed it from letters and lines and was wrong in a new sentence each round.
  Trigger: a promise seen on hel whose quote was overlooked.

## A new session of the partner's, after D1281

- [ ] **Drop `patches/@botiverse%2Foar@…patch`** when Ducter takes an OAR with oarstack/oar#1882 in it. Until then each OAR update has to
  carry it: `scripts/check-patches.ts` says when it is gone, and `agent-leaves-d1281.test.ts` fails without. Trigger: the next OAR update.
- [ ] **What a killed Ducter can still leave behind** (found by the check of #1050, all narrow): a tool the agent starts while it is
  leaving, after the guard's record; and any tool when Ducter dies during a forced stop, where SIGTERM can beat the record (OAR without
  our patch does the same; recording before SIGTERM would close it, in oarstack/oar#1882 or after it). Trigger: OAR's review, or one seen.
- [ ] **A session's token file is counted per process** (`bridgeUses`), and the holder and Ducter share the folder: one can remove a file
  the other's session still has. It matters only to an agent that starts its bridge again. Trigger: DeepSeek Harness losing Ducter's tools.
- [ ] **Read `turn_used.began` on hel** a day after the release: what is left of the wait for the first word, step by step.
- **D1287, an Auto's own page and its card disagree about one kind of task.** One the person only gave an instruction or an answer stays in the Auto's card on Tasks, but leaves the Auto's page (D1028 lets it go on any word). *Trigger:* the first drawing of `ThingView.place`.
- **D1287, a better name for two alike and for one too wide for a row.** Left as they are: the names given to such were never judged on a real board. *Trigger:* the weekly limit's reset, 2027-01-04 21:00 UTC: each kind apart, how many good of how many, bare numbers and repositories too.
- **D1287, sorting a heap that is really the person's own** (`on-hand.md` "Sorting a heap"). *Trigger:* the weekly limit's reset, 2027-01-04 21:00 UTC, for the measuring named there; then the build.

## The partner eval's own footprint (2026-12-31)

- [x] Every scenario's core asked this computer which agents are here, so a whole run started the real `opencode`,
  `agy`, `kimi`, `claude` and `codex` programs once per scenario. Read once per run now (`packages/partner/eval/home-probe.ts`);
  the rows the partner reads are the same real ones.
- [ ] **What a run still leaves behind.** `opencode auth list` starts an `opencode serve --service` that outlives it (one a
  run now, one a scenario before), and an eval stopped halfway leaves the headless Chromes of its page checks
  (`app-check.ts`, `media-look.ts`) running. *Do:* end the eval's own process group on a signal, and sign-in checks that
  start no server, for the home too. *Trigger:* the next change to the eval runner or to `harness-probe.ts`.

## An edit in place (D1285)

- [ ] **A program that stops halfway through writing a file.** The edit looks twice, 30 ms apart, and refuses a file that is still
  changing; one whose writer stalls longer than that, half written, looks finished and is written into. *Trigger:* one seen.
- [ ] **What is typed in the whole-file editor and not saved is kept only while the app or page is open**, and a merge doesn't ask about
  it, as it does for a line in Changes. *Do:* keep it on the device and count it in "not saved" (`edits-kept.ts`). *Trigger:* one lost.
- [ ] **Put aside, then a commit with that file from elsewhere, among lines like theirs**: only the lines could say it, and they can't.
  *Trigger:* one seen.

## The land (D1288)

- **A task over the map, seen and heard for real** (D1297): a running Mac window and a phone in the hand, and VoiceOver by ear on both; until then it is checked headless only. Trigger: the author uses it, or a turn in the iOS Simulator.
- **A model says what a thing is about**, for the picture it wears: from its name and first words, once, when it arrives. Trigger: the web or the Mac draws the land, and calls are allowed again (2027-01-04 21:00 UTC). Those already in a plain house keep it.
- **What moved in the morning, shown once** (`tidied` is in the frame; no client says it yet), and the moments: done, asked, answered. Trigger: the last word on their pictures.
- **A thread's late answer after a restart (D1298).** The first answer to an @-mention lands in its thread however late, but where the words were said is kept in memory only: Ducter restarted in between, it goes to the person's own chat.
- **"Leave this thread" is not kept (D1298).** Told 「你别管这里了」, the partner agrees, and Ducter still takes the person's next words there. Needs a verb for the partner (an eval goes with it, D175).
- **The Mac's view tests take 8 minutes of a CI run.** Go's own limit cut one run short (2027-01-01); it is 16 minutes now. Measure which tests spend it (`go test -json`) and on what, before the next one is added: a test over a second says what it catches (D1101).
