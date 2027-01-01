# 整理工作副本 / Tidying working copies (D514)

A repo task works in its own git worktree, which Ducter makes in the Ducter folder
(`~/ducter/worktrees/<repo>/<branch slug>`, D204, D198). Each one holds a full checkout and,
after a build, the project's dependencies: 210 to 540 MB each on the author's computers. Once the
work is finished and nobody can need that folder, Ducter removes it by itself, never loses work,
and says so quietly. This note is the mechanism; `decisions.md` D514 is the decision.

## Who, what they feel, how it starts

- **The heavy multi-agent developer** (the author): forty tasks a week across a laptop and a
  server. Before: 不放心 two ways at once: the disk fills with copies he never asked for, and he
  can't tell which of them still hold something, so he deletes none, or deletes one by hand and
  wonders whether it was the one with the uncommitted fix. After: 放心: what is finished goes,
  what matters stays, and one command says which and why.
- **The consumer** who asked for "fix the typo on my site": never thinks about copies. Before: a
  laptop that slowly loses gigabytes to something it can't name. After: nothing to do, and one
  line on the computer's card if they look: 整理过 12 个用完的工作副本，腾出 3.4 GB.
- **The fresh user**: meets it never, or as that one line. No setting, no prompt, no concept.

It starts by itself: the first sweep after start, then hourly. There is nothing to turn on.

## What stays (the keep-rules)

`packages/protocol/src/tidy.ts` decides from facts, in this order; the first that holds keeps the
copy, and is what `ducter worktrees` says:

| Keep | When | Read from |
|---|---|---|
| **live** | the task is working, waiting, needs the person, queued, or a turn or a start is under way (a `hot` session) | the runner |
| **waiting** | a wait of the task's own is armed | core's waiters |
| **looking_after** | a Keep (D511) holds the task, on or paused | core's Keeps |
| **pr_open** | a PR the task owns (D483, D508) is still open | core's owned PRs |
| **pinned** | the person pinned the task or a group it is in (D966, D1092), is still going with it (D1099), or said to keep its copy (`ducter worktrees keep`) | the marks, the sidebar's pins |
| **shared** | another task that stays works in the same folder | the runner |
| **not_ours** | the path is not under a worktrees folder Ducter made (`worktreesRootOf`): the person's own folders, anyone else's | the computer |
| **mid_operation** | git is busy in it: a rebase, merge, cherry-pick, revert or bisect halfway (its progress and any autostash live only there), or its index locked | `git rev-parse --git-path …` there |
| **other_branch** | HEAD is on another branch than the task's (Continue would come back on the task's) | `git symbolic-ref HEAD` there |
| **uncommitted** | files changed or untracked; files marked assume-unchanged or skip-worktree outside a sparse checkout (status never shows their changes); a repository inside an ignored folder (a removal deletes ignored files) | `git status --porcelain`, `git ls-files -v`, `git status --ignored=matching` there |
| **unpushed** | commits on its HEAD or branch that no remote branch and not its base holds | `git rev-list --count HEAD <branch> --not --remotes <base> origin/<base>` there |
| **cant_tell** | git couldn't say, or an older worker doesn't know `copyFacts` | the computer |
| **away** | its computer isn't connected now | the worker link |
| **recent** | inside its window (below) | the card's last change |

The copy's facts are read twice: once for the plan, and again on the computer that holds it, by
`archiveWorktree`, right before anything goes. Reading a copy takes time, so the task is read
again after it: a message, a turn or a wait that came meanwhile cancels the removal. A worktree with commits nowhere else is kept
although `git worktree remove` would leave the branch: the copy is where the person would look.

## When: the windows, from the Log

- **Merged by Ducter** (Merge, `ducter merge`): at once, as before; the work is in the base.
- **Finished** (done, done · checking, failed, superseded): **3 days** after its last change.
- **Dropped**: **7 days**, Ducter's one Undo window (D142 keeps a folder's copy 7 days too).

Why 3 days: the cost of tidying a clean, pushed copy too early is one `git worktree add` (seconds)
plus the agent installing its dependencies again; the cost of keeping it is 0.2 to 0.5 GB a copy.
The question is how late people come back. On hel's Log (2026-11-24, 51 tasks over two weeks), 17
tasks were taken up again after they finished: 16 within 6 hours, the last after 52 hours, none
later. Three days covers every one of them and a weekend; the 14-day horizon before it covered
nothing more. The data is two weeks deep, so a return after weeks is unmeasured; it still loses
nothing (Continue makes a fresh copy). `DUCTER_ARCHIVE_IDLE_MS` and `DUCTER_DROP_UNDO_MS` change
the windows.

## How: only what Ducter recorded making

- `git worktree remove <path>` in the task's repository, never `--force` on a folder that is
  there, never `rm -rf`. The repo's folder under `worktrees/` goes once empty (D198).
- Only the path the task's own record names (its `place.worktree`, under a worktrees folder Ducter
  made). A folder in `worktrees/` that no task of this home names is never touched: it may be
  another home's, or from before.
- A copy whose folder is already gone: only its own record goes (`git worktree remove`, then
  `--force` only while nothing is on disk). Never `git worktree prune`: the person's other
  worktree records are theirs (D415).
- On a worker, through the worker protocol: `copyFacts` (read-only) and `archive` (which checks
  again). A worker from before D514 answers neither copyFacts nor the new checks; its copies stay.
- The branch stays. A branch only made for a task that never started goes as before (`-d` only).

## Said, quietly

- **The Log**: one `copy_tidied` event per removal on the task's stream (`taskId`, `device`,
  `path`, `branch`, `bytes`, `why`: merged / finished / dropped, `gone`), and the runner's line in
  the task (`Removed the worktree; ducter/x stays.`).
- **The computer's card** (Settings › 在哪儿运行 › that computer; web and Mac): one muted line,
  **整理过 {n} 个用完的工作副本，腾出 {size} / Tidied {n} finished working copies, {size} freed**,
  only after the first. No dot-joins (D291).
- **Past tasks**: the preview says **工作副本已整理，接着做会重新拉一份 / Its working copy was tidied
  away; Continue makes a fresh one** while the task stays archived.
- **`ducter worktrees [--plan] [--json]`**: per computer the line above, then each copy with
  **会整理 / Will be tidied**, **{date} 起会整理 / Tidied from {date}**, or the reason it stays.
  Changes nothing. `ducter worktrees keep <task>` / `release <task>` set the mark.
- Never a notification, never a line from the partner: silence is success.

## Continue on a tidied task, or after a merge

接着做 (D285, D391) adds the worktree back from the branch without asking (the runner's
`provision` with `again`): the local branch when it is there; when it was deleted since but is on
origin, from `origin/<branch>`, never a fresh branch off the base. Undo on a dropped task whose copy
went keeps it archived, so its next words add the copy back the same way.

**Unless its work is already in its base (D908).** Words to a finished task (done,
done · checking, failed, or archived) first ask where its work stands, on the computer that holds
the repository (`runner/src/fresh-base.ts`, through `provision` with `fresh`):

1. **The base** is the task's own base branch (else origin's `HEAD`), fetched from origin right then
   (60 s at most; a fetch that fails uses what this computer last fetched and tells the task to
   fetch before it pushes). The newer of `origin/<base>` and the local `<base>` is the start point:
   the local one only when it holds what origin doesn't (Ducter's own merge, not pushed yet).
2. **Finished work:** Ducter's record says merged (its PR merged as GitHub said, D633, a merged PR
   on the card, or Ducter's own merge), or git sees the branch's tip inside the base (a merge
   commit Ducter never heard of). Anything else carries on as above, unchanged.
3. **The copy there and clean:** it moves onto the base in place, so the agent's own session
   resumes in the same folder: a new branch `<branch>-2` (`-3`, …, never a name here or on origin)
   once the old one was shared (merged or pushed); a branch nobody else saw is fast-forwarded under
   its own name. The old branch stays exactly where it was.
4. **The copy tidied (or gone):** a new one at its old path, on that new branch, from the base.
5. **Kept as it is**, never reset, forced or stashed: uncommitted or untracked files (and files
   marked so status hides them), commits made after the merge that are on no remote and not in
   the base, a git operation halfway, or HEAD on another branch (or detached). The task is told
   what to keep and to bring the work up to the base itself, without discarding anything.

The card's place takes the new branch (a `task_open` with the new place), and the task's Steps get
one line (`raw.freshBase`): **之前的改动已经合并了，这次从最新的 {base} 接着做 / Its earlier work
was merged, so this carries on from the latest {base}**, or when kept **之前的改动已经合并了，没提交的改动原样留着，没有重置 /
Its earlier work was merged; its uncommitted changes stay as they are, nothing reset** (unpushed
commits and the rest have their own words, `product-model.md`). The agent hears the same before
the person's words: where it works now, that the earlier PR is done and a new one comes from the
new branch, and that its history and saved progress still hold what it did. An older worker
ignores `fresh` and answers nothing: the task carries on as before.

## Not here (todo)

Loose files under 50 MB in a scratch folder (an unpacked toolchain), a toggle for keep on the Past card, a disk budget per computer, and ignored files a
fresh copy needs back (an `.env` the agent made goes with the copy): `todo.md`. The size said is
`du -sk`, so dependencies hardlinked to a package store count though removing them frees little.

## A task's scratch (D1000, D1078)

Besides its working copy, a task has a scratch folder (`~/.ducter/scratch/<task>`) on the computer
it runs on: its downloads, and for a task with no repository place (an Auto's round, a release
run) its clones and their builds. Past 6 idle hours, a finished or dropped task's scratch sheds
what a build makes again: Cargo's tagged `target`, `node_modules`, a Bazel output base and a Bazel
disk cache. That holds whatever keeps the task itself (an Auto, a star, an open PR, uncommitted
work): sources, git data and anything else stay. A task that builds again is looked at again. The
folder itself goes only with the task's archive, under the rules above.

A task that stopped without ending (it waits on a person or a review) sheds the same after a day (D1107): carrying
on the same afternoon stays quick, and nothing it wrote is lost. When its computer has under a tenth of its disk
free (at most 100 GB, at least 10), both waits are one hour. **The hours are the build folder's own** (D1111), read
where it is: how long nothing was written in it, never how long the task was quiet, since one that looks at its PR
every 45 minutes is never quiet for long. A sweep its computer didn't answer is asked again.

A task's temporary files (`TMPDIR`) are in its scratch too, and its brief says to keep clones and builds there, since
the tidy reaches nothing outside it. Before a start on a disk with under 2 GB free, the hour-old builds there go
first; still no room, and the card says the disk is full.

A build folder written to within the last hour is somebody's running build and stays; the next
sweep looks again. Next.js's `.next` counts as a build folder.

**Left on another computer (D1196).** A task that moved is asked about only where it is now, so the look at sizes
(four times a day, and when a disk runs low) also clears what a task built on a computer it has left, once nothing
was written there for six hours. Its files stay.

## A task's own copies (D1140)

A task clones into its scratch, and makes worktrees of those clones, for a build, a comparison or a
review. Nothing above touches them beyond their build folders. Measured on haswell, 2026-12-25, after a clean-up by
hand: 225 copies, 156 GB, the middle one 660 MB, and about 100 GB made in the last day.

| Last touched | Copies | GB |
|---|---|---|
| under 6 hours ago | 56 | 63 |
| 6 to 24 hours | 61 | 46 |
| 1 to 3 days | 63 | 32 |
| over 3 days | 45 | 14 |

186 of the folder's 244 GB were in tasks touched that same day. **So a task's end is the wrong clock: each copy has
its own.**

- **Nothing in it is only there** (clean, every commit on a remote): it goes **a day** after it was last touched.
  Cloning again is a minute; there is nothing to lose.
- **Something is** (commits on no remote, changed or untracked files): saved first, then it goes after **three
  days**, D514's window.
- **A nearly full disk** (under a tenth free, D1107): from six idle hours on, the longest untouched first, only until
  there is room again.

"Touched" is read where the copy is: its folders five deep, git's own marks (HEAD, index, the fetch), its changed files.

**What stays, whatever its age:** a task with a turn or a job under way; a copy a program holds open or works in, or a
container mounts; one another copy leans on (borrowed objects, a worktree hanging on it), until that one is gone. A computer that
can't say what is in use (Windows) keeps all of them. Everything is read again right before a copy goes, and a save that can't be checked
keeps it. Where `<data>/scratch` is a link out of the data folder, none goes (D1248), and the day's line says so: what is there may be the
person's.

**Accounted for** (D1304, asked only of a copy whose time has come): each thing in a copy is made again by a build (proven by the mark its tool leaves, not
by the folder's name), or in the save and compared. Anything else keeps it from that save, counted in the home's log by its word, and a week on it is saved as the folder it is (below).

**No answer from a remote is ever proof, neither by number nor by branch (D1303).** A commit a server gives by its number may be held by no branch there; a branch that has it today
may be merged and deleted the day after the copy went; and what the copy itself remembers of its remote (`refs/remotes/…`) is older still. Only saved history is. So everything is saved, pushed or not.
What a remote says decides two other things only: how long a copy waits (a day when its own record says every commit was pushed), and whether its task gets it back unasked or is told where to clone it and where the save is.

| In the log | What is only there, and not saved |
|---|---|
| `cant_tell`, `submodule`, `inner_repo` | a submodule, checked out or put away: its history is in no save but this one; any other repository inside, or one too deep for the search |
| `partial` | a partial clone (`--filter`): it never had everything, so nothing can be fetched whole out of it |
| `unborn` | branches beside one begun from nothing |
| `big_files`, `locked` | Git LFS's and git-annex's files; a locked worktree |
| `mount` | a disk, a share or another folder mounted inside. Checked again right before removing, which never enters another device; so too for build folders, Bazel's output and D514's worktrees |
| `odd_name` | a file, a branch or a tag whose name isn't UTF-8, unless a build made it: read as text it is another name |
| `no_answer`, `unreadable`, `not_compared` | git that didn't say; a folder that can't be read; a save that isn't the same as the copy |

An error is never a no: only git's own "there is none" counts as one. The save is put together again beside the copy and compared byte for byte; then what is
in use is asked, and the copy is read once more and must be as it was. It is moved aside in one step, then removed: a removal that is cut off never leaves half
a copy where its task looks. Every program asked is ended, with all it started, at its time, so a silent remote costs one copy its turn and no other.

**Saved as the folder it is (D1303,** `folder-save.ts`**).** On one worker 41 of 81 copies stayed for the same reason hour after hour, and nothing
ever came back to them. Rather than one more case for each, whatever the usual save can't carry (the table above, a merge or rebase halfway, a
history git can't read, over 200 MB of files git doesn't have) is packed **a week** after it was last touched, three days on a nearly full disk: every
file, folder and link, git's own data among them, without what a build is proven to make again. Nothing in it is sorted by kind, so there is no kind to
forget. It is unpacked beside the copy and compared name by name and byte by byte, and comes back as it was, halfway through its merge.

- **Refused, and it stays:** a disk mounted in it, something that can't be read, git data that lies outside the folder (a worktree of a repository that
  lives on, borrowed history), unless it lies in what is saved with it (below), a name that can't be written down, or more than a hundredth of the disk (2 GB at least, 10 at most).
- **Written down first:** one pass names it (`would go`), a later one takes it, 50 minutes on at least, if nothing in it changed.
- **Why it still stays** is tried again after an hour, then two, four, at most a day, and at once on a low disk. What took over five minutes and came to nothing
  isn't looked at again for a day, low disk or not: each such look holds up all the others. After a week it comes before whoever can do something (§12).
- **Its price:** what git doesn't have in it, packed. Its history is kept once for all copies of the project (the pool, below).

**A big build with no mark of its tool** (`dist`, `out`, a CMake folder) goes this way too, never as something made again. Git ignoring it, a build file naming
it and nothing in it being older than the checkout were weighed as proof; a release, or data a task wrote into `out/`, passes all three. `CMakeCache.txt` says who set
the folder up, not that all in it was made there. So it costs room for a while: one app's build output packed to 133 of 200 MB.

**Saved work** is `<data>/saved-work`: one bare repository per computer, so ten copies of a project cost one, with
`refs/keep/<id>/HEAD`, `/heads/*`, `/stash`, and since D1304 `/stashes/*`, `/left/*` (commits only a reflog named, or only a remote's branch this copy pushed), `/staged`, and every tag, note
and other ref; and beside it per copy the uncommitted changes, the untracked files and the
ignored ones no build makes (an `.env`), the hooks and `info/` files somebody wrote, and its `config`, readable by its owner only. One save never takes another's place, and each is put back once. A remote that is a folder on the same disk
doesn't count as elsewhere: its commits are saved.

**How long it is kept** (`saved-tidy.ts`; the author's yes, 2027-01-01): one rule for all of it, whatever its copy was. It stays while its
task isn't over, or something holds the task (as for loose files, §12). After that it goes for good:

| This computer | Goes |
|---|---|
| has its room | after 90 days |
| is under its room | the oldest first, only until there is room again, and nothing before it was kept 30 full days |

**Its days count** from the later of its own date and the first time a clock that is believed (six hours without a jump) saw it here; `tidy-book.json` has that. A jump of over 36
hours may be a clock put right or a computer that was off, nobody can tell which, so those days count for nothing: a laptop that is off every weekend keeps its saves longer.

It is looked at last in a pass, when what can be made again has gone. It is written down first (`would go`, from its 30th day on, so a low
disk needn't wait for that) and goes with a later pass. It stops at what it took itself, too: a disk whose snapshots still hold what went
never shows the room, and would cost every save. One whose age can't be read, or that a clock from before Ducter or in the future wrote,
stays; so does all of it while a home doesn't say which tasks are over, and that of a task the home doesn't know. Both repositories saves share count, and both are cleared of what
nothing names any more. A task that goes on later hears once that it went.

**Whose history is whole stays whole** (`save-store.ts`). Git writes where a shallow clone's history ends into one list for a whole repository, and then
fetches anything later only down to there. So a shallow clone is saved into `work.git` in its own save (its objects in the project's pool), and nothing is added to a shared one that is shallow:
where an earlier Ducter made `copies.git` so, it stays for the saves that rest on it and full copies go to `copies-full.git` (`repo` in `copy.json`). Proven after
each fetch: the same names, the same parents behind every commit, and a walk over every object.

**A worktree Ducter made** (D514, `integrate.ts`) goes with git's record of it, which may be the only thing that names a commit: made on no branch, or left behind by a reset. So first every line of commits only that
record names gets a ref in the repository, `refs/ducter/left/<number>`, whatever HEAD is on by then, pushed or not. The same before the record of a folder somebody deleted is cleared. Git's newer store of refs (`reftable`) has no files to read, so git is asked. A record that can't be read or isn't there, a ref that can't be written, or a
submodule's history in it keeps the worktree, or its record.

**What a second repository costs (D1303).** Where `copies.git` is shallow (2 to 10 GB on three real homes), a project's history is stored once more in `copies-full.git`,
until the last save resting on the first is gone: 90 days, 30 on a low disk. Measured on one project (a 211 MB history, copies of 375 to 469 MB): the first full
copy added 209 MB, the next one nothing, a shallow one 122 MB of its own each (before the pool, below). Three rules keep that from surprising a nearly full disk: a save starts only
with twice what it adds free; what a pass gave back is counted less what its saves took, in either repository; and on a low disk a copy isn't saved before its ordinary time if
its save would take as much as it gives. Letting the second borrow from the first was not taken: a cut history would be offered as whole.

**A clean copy is saved like any other.** Where the shared repository has its history already it costs nothing, so such a copy goes even from a full disk; else it waits for room.

**On the disk first.** A save is begun with room free for twice its size, compared, synced with its folder, and only then named (its refs in one file: 3,000 tags synced one by one took a minute); `copy.json` has each file's SHA-256.
What a pass gave back is the copy less its save, so a low disk isn't thought better than it is. A copy left aside is removed with its task's next tidying only while
its save can be read, commits and all; without one it stays as long as the save would have. Where a save can't be read, its task hears which part, and where the copy still lies.

**The settings** (`config`) hold its remotes, the name it commits under, and maybe a key in an address. They go back into the copy before its files do. What is said to a
task, in `copy.json` or in a log has no key. Not saved: what git keeps for one worktree alone (`config.worktree` of a linked one), and extended attributes.

**Partial clones and submodules** go as the folder they are, a week on. A bundle of what came after the remote's own branches (D1177) rested on those branches, and a submodule
that went along because its remote had its commit (D1196) was lost when that branch was; a bundle an earlier Ducter made is still put back.

**A clone and the worktrees that hang on it are one save (D1303).** A worktree of a partial clone, or one with submodules, has its git data in the clone, so neither can be saved
alone. Where they lie in the same task's scratch, they go together:

- **Only when all of them may:** each untouched for the week, none in use, and nothing from outside hanging on any of them (another task's worktree, one elsewhere on the disk). Else all stay, and say which one it is.
  A worktree the usual save can carry still goes on its own before that.
- **One save, an archive each,** under the clone's name; `folder.json` names the others (`with`). All are unpacked beside each other and compared as one folder is, and read again right before they go.
- **All or none, whenever Ducter is stopped.** They are moved aside one by one into a folder called `….part`, which nothing removes; it gets its real name when the last is in it. What is found
  in a `.part` later goes back to its place, and the save made of it is dropped. Putting back is the same: all are built beside their places, then a mark is set, then they move in, and a mark that is found is carried on from, by the next pass when the task itself doesn't go on. What was only half built beside them goes, once the save has been read through.
- **Each at its old path,** so a worktree and its clone find each other by the links they had. If anything stands at one of those paths, none is put back, and the task is told where the save is.

**What git has isn't packed twice.** In a folder's save, a file whose very bytes are in the history that goes along is only listed: path, rights, and the object. Git's word on which files is only where to
look; each is read and its number compared, so one with other line ends, or a filter's, is packed as it is. They are written out of the unpacked history again, by the same code when it is proven and when it is put back. *Measured* (a
worker, 2027-01-01): such files are about three quarters of these copies, and a save is about a quarter of them before packing, where it was about half.

*What still stays* (the same worker): a worktree with submodules whose clone is **not** in its task's scratch
(the person's own repository), and it is brought to the partner: 2 of 28 worktrees with 2.6 GB there, 1 on the home.

**Histories are kept once (D1303,** `object-pool.ts`**).** Ten copies of one project hold nearly the same history. *Measured* on a worker, 2027-01-01: 158 repositories in the partial and shallow copies standing there
held 15.7 GB of objects, and 1.7 GB of different ones. Packed for real for the four biggest projects, a project's first took up to 0.25 GB and each later one 18 MB on average (0 to 120). So a save keeps objects, not repositories:

- **One pool per project** in `saved-work/pools`, and in the save the plain list of every object its repositories had (`ids-…`), beside their small files (refs, records, settings, where a shallow history ends). Saving adds only what the pool
  lacks. Putting back packs exactly the listed ones out again, and the ones a partial clone had from its remote are marked so again.
- **An object's name is the hash of what is in it, and that is the proof.** Every object of a save is read back out of the pool and hashed before its copy goes, those other saves brought too. Nothing asks what an object
  leads to: one a partial clone never had isn't missed. No two saves share a list of where histories end, so none can cut another short. Git never tidies a pool.
- **A damaged pack** is a loss many saves share, so no copy goes on its word: a save that can't read all of its objects back begins a second pool with all it has. Older saves of the project look there, too, and have back what both had; what
  was only theirs is lost, and the task hears that its history can't be read.
- **One at a time, of all Ducters on the folder** (`saved-lock.ts`): a save, from asking what the pool has to having its name, a clearing, and an expiry with the `git gc` after it. Two can share a data folder: homes on two ports, a home and a
  worker. What one finds in the pool and takes for its own, the other's older list may call unneeded. A second lock is shared by all ways back and had alone by whoever takes something away, so nothing goes while a task is given its copies; a third
  keeps one Ducter from putting back the parts another is moving out. And one per task (256 files for all of them) covers its way back from the first look at its saves to the mark that they were put back, and the move of its copies out of their
  places: whoever comes second reads the saves anew. A task that goes on writes that down first, so that another Ducter's pass that began before leaves its copies. They are SQLite's locks on empty files in `saved-work/locks`, which the system lets go when a process ends, killed or not, on all three systems. Each is waited for two
  minutes at most. Without it a copy stays, nothing is cleared or expires, and a task hears that its work is safe and has it with its next message. On a disk that gives no locks, or where a lock's file can't be written, nothing is saved or cleared, and ways back go on, since there nobody
  takes anything away. An older Ducter on the same folder knows nothing of them.
- **What stood in its place once is its task's.** Copies saved together go back one after the other. Where one can't follow, those that did are never moved out again or removed, whatever the lock did: the rest waits beside and goes in with the next
  message or pass. Only where something else stands by then does that one stay out, and the task hears where its work is.
- **Stopped halfway:** the lists are written before the objects, and a pack counts only once its index is there. So a stop leaves objects nobody lists, or half a pack, and the next clearing takes both.
- **When saves expire,** packs nobody needs go at once. Once over a quarter of a pool's bytes are for nothing (an index says where in its pack each object begins), and the disk has twice its room, what the remaining saves list is written anew and hashed, every one of those saves is built again out of the new pack
  alone, the way it would come back, and only then the old goes. Where one can't be, or any save's
  list can't be read, or names an object no pool of its project has, nothing of that project goes; the others are cleared (each save says its project in a file's name, too, for when the rest can't be read). The log says which save it is, once a
  day, and since nothing would be won there, no save of that project goes before its 90 days however short the disk. A damage only a rewrite shows is noted and tried again a day later. What a pass couldn't clear because another Ducter was at it, the next one does.
- **Where a history can't be read through** (half a pack, a damaged object), the copy's own files go along instead, as before.
- **A shallow clone's usual save** has its history there as well, and keeps only its own names and where its history ends. Whoever reads it (the proof before the copy goes, each later look, the way back) first puts the repository together
  beside it, out of all the project's pools there are then. Its `objects/info/alternates` also names them, for an agent told to look there and for an older Ducter; nothing here goes by it, since it was true when it was written.
- **A Ducter from before** can't put such a folder back, and says so; it never makes half of one.

**Carrying on** puts back every copy that held work, where it was: its branch, commits, stash, uncommitted files. The
task hears that, which clean ones went and from where to clone them: the remote that has its branch, when that isn't origin (one with an `.env` or the like of its own is put back, D1304), and where the work is if one couldn't be put back.
A copy made again meanwhile is left alone.

**On since D1174.** `DUCTER_TIDY_COPIES=plan` only writes in the home's log what would go and what stays and why; `off`
stops both. A file the copy had deleted is saved as its name (`deleted.txt`), never as its text.

*Not taken:* a size to set per computer. It asks the person to choose a number for something they never made, and full is
the only size that matters.

## What Bazel keeps outside a copy (D1248)

Bazel writes a workspace's output not in the copy but in `<cache>/_bazel_<user>/<MD5 of the workspace's path>`, so nothing
above reached it. On one worker 34 such folders held 133 GB, 23 of them for copies long gone. The copies' pass
(`tidy-here.ts`, hourly and on a low disk, on the home and every worker) looks at them first (`tree-tidy.ts`):

| Its workspace | Goes after its last write |
|---|---|
| gone, or going in this same pass | an hour |
| there | a day; an hour on a nearly full disk |

**Whose it is must be proven:** `DO_NOT_BUILD_HERE` names the workspace, the folder's own name is that path's MD5, and the
path, every link resolved, lies in a task's scratch folder (`<data>/scratch/<task>/…`), which itself is no link out of the
data folder. Everything else stays, always: every copy outside scratch, whoever made it, what can't be told, and the parts
all workspaces share (`cache`, `install`, a disk or repository cache). So the output of Ducter's own worktrees stays too
(`todo.md`): a person can put a checkout there by hand, and the path can't tell them apart.

**In use, it stays:** a program has the folder's name or its workspace's path in its command line (the server does, and
what is run through `bazel-bin`), or holds a file in it; a container mounts it, something in it, or a folder above it; or the
server it wrote down lives and can't be read. While the workspace is there, so does one whose task is at work, or with a
program standing in it. All of it is read again after measuring, right before it goes. No server is stopped: Bazel's
ends after three idle hours.

It is renamed (`….ducter-gone-<its own mark>`) before it is removed: a build that starts meanwhile gets a new one, and one
that can't be removed is in nobody's way. What is left of a removal is taken up again a day later. The home's log says how
many went and their size; `DUCTER_TIDY_COPIES` covers it too. A task's scratch size counts its folders. A worker from
before says none.

**Where:** `$XDG_CACHE_HOME/bazel`, else `~/.cache/bazel` (Linux) or `~/Library/Caches/bazel` (macOS), and
`/private/var/tmp` for Bazel 8 and earlier on a Mac; `$TEST_TMPDIR` when set
([Bazel's docs](https://bazel.build/remote/output-directories)). Not one put elsewhere by a `.bazelrc`, nor Windows.

## 11. The disk itself (D1174, 2026-12-27)

Every rule above clears one kind of thing by its age. This one answers for the disk: on every computer that runs tasks
a tenth of it stays free, 10 GB at least (a quarter of a disk under 40 GB) and 100 GB at most (`diskKeep`, one line for every part that asks).

| When | What happens |
|---|---|
| A computer falls under its room, or, once within twice of it, would within an hour at the pace of the last quarter of one (its own reading, every 15 s; looked at every minute; D1303) | Builds idle an hour go, Bazel's outside the copies too, then copies idle six hours, the longest untouched first, until there would still be half as much again an hour on; saved work last. Every half hour; sooner, after five minutes, when 2 GB or a tenth of its room went since (8 GB went in a quarter of an hour on one worker). One download is no pace: both halves of the quarter must say so. Each computer by itself: one that takes long holds up no other |
| A task still going has 20 GB or more in its scratch (5 GB on a low disk; measured four times a day and at a clear-out) | It hears so before its next words, with its six biggest files, and clears what it doesn't need. Again only when it is half as big again |
| A task finished a week ago left files of 50 MB or more | They go if nothing names them (§12) |
| A task is to be placed | A low computer comes after the others, under what the work needs and what the person said. With nearly nothing left (under 10 GB, or half its room on a small disk) it takes no heavy work: that goes elsewhere, or waits there for room |
| A clear-out has been, and under 10 GB is left | The partner says it once: which computer, what is left, what of it is from tasks. Again only after there was room |
| Under 2 GB | A start clears first, else says the disk is full (D1111) |

## 12. It lasts (D1303, 2027-01-01)

*Who:* somebody whose computer runs tasks for months and who never thinks about its disk. The author: "I just want it
guaranteed that, without us maintaining anything, Ducter's built-in clean-up is organic, healthy and sustainable, so that a
user's own computer never blows up." Rules for one kind of file each had left gaps between them. So: an account of everything,
an end for every reason to stay, and a start ahead of the line. No setting, no card.

**The account.** For each computer, from what the sweeps read anyway (`disk-account.ts`): tasks' scratch by kind (copies, builds,
loose files), worktrees, Bazel's output, saved work, on the home the Log and its media; what goes by itself and when; and what stays,
with its reason and since when. One `[disk]` line per computer and day in the home's log, and `disks` in
`ducter worktrees --json`.

**What a finished task left loose** goes for good without being saved (the author, 2027-01-01): a file over 50 MB in the scratch
of a task finished at least 7 days ago, as old itself, outside any working copy.

- **Never one that something names**, read generously (`left-over.ts`): its name, its path, a folder it is in or a pattern that
  fits it, however it is written (other case, a link's `%20`), in anything its task said or reported, in any message, card, picture, record or hand-off anywhere, or in what was said to any
  task; or its task's scratch named in a task still going. Markdown's backslashes and HTML's `&amp;` are undone first.
- **Nor one in a folder where anything is named.** What its own task or the conversation says keeps every big file of a folder as soon as it has one word of
  a file's name, or the name of anything else in there; a file with no word in its name (`0001.7z`) goes only if nothing was said at all. `clip-{1,2}`, "1 to 3", "the following parts": nobody
  can read for all of them. A folder with more than 200 names stays. On two real computers this costs nothing more: every such file stayed already (below).
- What Ducter told the task itself of its biggest files (D1174) is no word of anybody's, and is left out before the rest is read.
- Named once is named for good. Where a task's last words end at a folder or at its whole scratch, all of it stays. Only an agent's own steps don't count. The whole Log is read, in short stretches.
- **Never where its task may have gone on unheard.** A backup put back brings an older Log: a task long finished in it may have gone on and handed a file over, and those words went with the old home. So whatever a task left whose
  Log came back that way, or from a move that can't show it lost nothing (`log-came-back.json`, `move.md`), stays for good; the Log's file copied over the running one's counts too, where the tidy had read it further than it now goes; and so does all of a task's with a big file newer than its end as the Log has it, which also holds where nothing marks the copy. Its containers too. Saved work stays 30 days from then.
- **Never while its task is held:** pinned, kept by an Auto, waiting, a PR open, its group not over, or a task opened from it still
  going or just finished. Its age is the newest of its three times, so a file copied in yesterday with its old date isn't old.
- **Written down first** (`would go`, with its path and size), gone with a later sweep if it is the very same file: its place, its
  number on the disk, size and last write. Its computer reads all of it again right before (`left-tidy.ts`): no link on the way to it, no other
  name for it elsewhere, nothing that looks like a repository or saved work around it, no program or container with it, its task not at
  work. Moved aside, read once more, removed.
- **Told:** the home's log, the task's own record, and the task before its next words if it goes on.

**What a task's containers leave.** A `docker` first on a task's PATH (`docker-mark.ts`, where docker is) labels what `docker run` and
`docker create` make with the task and this home. One with that label that ended a day ago, never restarts by itself, and
whose task is long over (a week, and nothing holds it) is named by one sweep and removed by a later one with what is only in it (the author's yes,
2027-01-01): `docker rm -v`, never forced: docker refuses one that runs, and takes only the nameless volumes nobody else uses. Never one the Log names, by its name or its number; nor one made after its task ended, which is how a container from an image that took the label along shows itself. Never one without the label, never `prune`. Named
volumes, images and what Compose or a library makes through docker's socket carry no label: `todo.md`.

**What still stays after a week** comes before whoever can do something, when it adds up to 1 GB, once a week per computer:
the task itself before its next words if it goes on, else the partner (`disk_kept`), with paths, sizes and reasons. The partner has the work
put where it lasts and says nothing; it asks only when something real would be lost. A finished task's worktree kept for uncommitted or unpushed work
counts here too, and is looked at again every day. Never deleted unproven.

**One folder never stops a computer in silence.** What a folder borrows from stands in its own files. Where those can't be read (no rights, no answer in five minutes), it may lean on any copy here, so those stay until it can be: all but a
worktree with no repository in it, which has no objects to lend. A path that leads through a file is no such folder, there is nothing there. *Measured* on a worker, 2027-01-01: three old folders whose `.git` is a file, with submodules still pointing
through it, had kept all 103 copies since 0.1.404, with no word of why; read right, the same pass takes 14 of them. So the log names the folder, the reason and how many stay for it, and after **a day**, however
small it is, it goes the way above. The same when the computer can't say what is in use (but for Windows, which never can), or the whole pass breaks off.

**Folders a container left as another user** (1 GB in all, there for a week): Ducter can't move or save them. The partner names them to the person once ever, with
the one line to run there (`sudo chown -R …`); after it they go like any other. Never where a disk is mounted in such a folder: the line would reach into it.

**What a task puts on another computer by itself (D1306).** A task on one computer may use another one of the person's over plain `ssh`, and nothing here saw it: one made a folder of 98 GB in a worker's home folder,
named after its own id, because its own computer was overloaded. Who is there: somebody with two computers who never thinks about either disk.

- **A task has one place of its own on every computer: its scratch there,** `<data>/scratch/<task id>`. Builds there go by their own age, and copies are saved first, as anywhere (§11, and above).
- **It hears so when it matters, not in its brief** (`work-elsewhere.ts`): once per computer, when a command of its own names one of the person's computers over `ssh`, `scp`, `sftp` or `rsync`, by its name or its host name; and in the note that
  says its computer is overloaded and which ones are free (D1216), which comes before the first command. Most tasks never leave their computer, and read nothing more. The worker says where the folder is; an older one doesn't, and then nothing is said.
  A name only the person's ssh settings know isn't recognized.
- **A folder that was made beside it is counted:** right in the home folder, with the whole id of a task this home knows in its name, nothing of a word next to it, never by the look of a name. It is measured on every connected computer, one no task
  runs on too, with the sizes, and stands in the account and the day's line apart from scratch (`outside`).
- **Nothing in it is cleared.** Everything else here rests on a folder being Ducter's; the person, or the task on their word, may have meant this one to stay. Ending builds and saved copies in it is the author's call (`todo.md`).

**One way to turn it off:** `DUCTER_TIDY_COPIES=plan` only says what would go, `off` does nothing: copies, saved work, loose files and
containers alike.

**Does it last? Not as the rules are.** Two real computers were read on 2027-01-01, sizes and kinds only: the home (150 GB) and a worker (937 GB, 142 of its 296
tasks, scaled up). What was cleared comes from the home's log of six days, what stays from what stood there by age:

| GB | The home | The worker |
|---|---|---|
| Not a task's: the system, other programs, Ducter's Log and worktrees | 68 | about 637, Bazel's output in it |
| Builds cleared, a day | 0.9 | 73, 13 of it Bazel's |
| Copies cleared, a day | 3 | 47, two of three with work of their own |
| A save, of such a copy | 3% | 18%: a shallow clone's own history, about 140 MB each (before the pool) |
| Copies with a repository inside, a day | 0.4 | 1.6 |
| Loose files over 50 MB: there now, and more a day | 23 and 1.8 | 34 and 3.3 |
| Loose files under 50 MB: there now, and more a day | 25 and 1.5 | 37 and 3.8 |

Most of all, **every loose file over 50 MB on both was named somewhere** by the generous reading above (39 GB looked at): today the rule for them would free nothing.

`disk-lasts-sim.test.ts` runs the real deciding code for 180 days on these numbers, on a made-up clock:

| | Least free | Time under its line | No room for heavy work |
|---|---|---|---|
| The home, as it is (line 15 GB) | 7 GB | 98% | 97% |
| The worker, as it is (94 GB) | 5 GB | 98% | 87% |
| The home, if every loose file of a task long over ended | 15 GB | 6%, 20 minutes at once | never |
| The worker, the same | 5 GB | 95% | 28% |
| The worker, the same, and shallow saves with no history each | 60 GB | 40%, 12 h at once | never |
| The rules before, 90 days | 359 and 965 GB over full | | |

**What it shows:** no disk is filled, saved work keeps its 30 days, and what may go levels off. But loose files nothing ends fill what is left, from then on heavy work goes
elsewhere or waits, and the partner says so once. Ending only the large ones or only the small ones isn't enough on either. What could end them is the author's call (`todo.md`).
**What it doesn't:** what containers hold and what a folder packs to weren't measured (0 and four fifths here), and a week of much work may not be every week. At the slower
pace of the last month the home ends the same.

An earlier mix was guessed. Furthest off: loose files, guessed at 3.4% of what is written, are 43% of it on the home; that some big ones would be named by nothing, and
none was; and that four fifths of a small disk would be somebody else's, where it was under half.
