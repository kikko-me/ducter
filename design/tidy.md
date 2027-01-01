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

Files in a scratch folder outside any working copy (downloads, installers, a shared build folder), a toggle for keep on the Past card, a disk budget per computer, and ignored files a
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
container mounts; one another copy leans on (borrowed objects, a worktree hanging on it), until that one is gone; one git
is halfway through something in; one with over 200 MB of files git doesn't have and no build is known to make; one with files marked so status hides
them; one with a repository inside that isn't a plain submodule (its files and commit as the copy's own history
names them, nothing more, cloned by git or by hand, and that commit on its remote or given by the address in `.gitmodules`, D1196); one git can't read;
and one that holds anything not accounted for (below). A computer that can't say what is in use (Windows) keeps all of them.
Everything is read again right before a copy goes, and a save that can't be checked keeps it. Where `<data>/scratch` is a link out of
the data folder, none goes (D1248): what is there may be the person's.

**Accounted for** (D1304, asked only of a copy whose time has come): each thing in a copy is made again by a build (proven by the mark its tool leaves, not
by the folder's name), or at its remote, or in the save and compared. Anything else keeps it, counted in the home's log by its word:

| In the log | What is only there, and not saved |
|---|---|
| `submodule`, `inner_repo` | work in a submodule's git folder after it was put away; a repository that is no submodule, or too deep for the search |
| `partial` | a partial clone with stashes, tags, staged files or commits beside its branches |
| `unborn` | branches beside one begun from nothing |
| `big_files`, `locked` | Git LFS files beside commits of its own, git-annex's; a locked worktree |
| `mount` | a disk, a share or another folder mounted inside. Checked again right before removing, which never enters another device; so too for build folders, Bazel's output and D514's worktrees |
| `odd_name` | a file, a branch or a tag whose name isn't UTF-8, unless a build made it: read as text it is another name |
| `no_answer`, `unreadable`, `not_compared` | git or a remote that didn't say; a folder that can't be read; a save that isn't the same as the copy |

An error is never a no: only git's own "there is none" counts as one. The save is put together again beside the copy and compared byte for byte; then what is
in use is asked, and the copy is read once more and must be as it was. It is moved aside in one step, then removed: a removal that is cut off never leaves half
a copy where its task looks. Every program asked is ended, with all it started, at its time, so a silent remote costs one copy its turn and no other.

**Saved work** is `<data>/saved-work`: one bare repository per computer, so ten copies of a project cost one, with
`refs/keep/<id>/HEAD`, `/heads/*`, `/stash`, and since D1304 `/stashes/*`, `/left/*` (commits only a reflog named), `/staged` and the refs its remote doesn't
have; and beside it per copy the uncommitted changes, the untracked files and the
ignored ones no build makes (an `.env`), the hooks and `info/` files somebody wrote, and its `config`, readable by its owner only. One save never takes another's place, and each is put back once. Kept **30 days**. A remote that is a folder on the same disk
doesn't count as elsewhere: its commits are saved.

**Whose history is whole stays whole** (`save-store.ts`). Git writes where a shallow clone's history ends into one list for a whole repository, and then
fetches anything later only down to there. So a shallow clone is saved into `work.git` in its own save, and nothing is added to a shared one that is shallow:
where an earlier Ducter made `copies.git` so, it stays for the saves that rest on it and full copies go to `copies-full.git` (`repo` in `copy.json`). Proven after
each fetch: the same names, the same parents behind every commit, and a walk over every object.

**On the disk first.** A save is begun with room free for twice its size, compared, synced with its folder, and only then named; `copy.json` has each file's SHA-256.
What a pass gave back is the copy less its save, so a low disk isn't thought better than it is. A copy left aside is removed with its task's next tidying only while
its save can be read, commits and all; without one it stays as long as the save would have. Where a save can't be read, its task hears which part, and where the copy still lies.

**The settings** (`config`) hold its remotes, the name it commits under, and maybe a key in an address. They go back into the copy before its files do. What is said to a
task, in `copy.json` or in a log has no key. Not saved: what git keeps for one worktree alone (`config.worktree` of a linked one), and extended attributes.

**A partial clone** (`--filter`, D1177) never had everything, so nothing can be fetched whole out of it. Its remote is
asked what it has now; every commit after that goes into one small `work.bundle`, and the copy comes back as a partial
clone with it. A remote that doesn't answer keeps the copy.

**Carrying on** puts back every copy that held work, where it was: its branch, commits, stash, uncommitted files. The
task hears that, which clean ones went and from where to clone them: the remote that has its branch, when that isn't origin (one with an `.env` or the like of its own is put back, D1304), and where the work is if one couldn't be put back.
A copy made again meanwhile is left alone. Work nobody asked for in its month leaves a note of a few bytes: if the task is opened after all, it hears once that it is gone.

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
a tenth of it stays free, 10 GB at least and 100 GB at most (`diskKeep`, one line for every part that asks).

| When | What happens |
|---|---|
| A computer falls under its room (its own reading, every 15 s; looked at every minute) | Builds idle an hour go, Bazel's outside the copies too, then copies idle six hours, the longest untouched first, until there is half as much again. At most every half hour |
| A task still going has 20 GB or more in its scratch (5 GB on a low disk; measured four times a day and at a clear-out) | It hears so before its next words, with its six biggest files, and clears what it doesn't need. Again only when it is half as big again |
| A task finished three days ago has files of 50 MB or more, as old, named in none of its reports | Counted in the home's log. Nothing is removed (`todo.md`) |
| A task is to be placed | A low computer comes after the others, under what the work needs and what the person said |
| A clear-out has been, and under 10 GB is left | The partner says it once: which computer, what is left, what of it is from tasks. Again only after there was room |
| Under 2 GB | A start clears first, else says the disk is full (D1111) |
