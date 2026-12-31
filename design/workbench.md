# The workbench (工作台 / Workbench)

> Design note for D214 and D220 · Evidence: `research/64` · Code: `apps/web/src/workbench.tsx`,
> `apps/desktop/internal/views/workbench.go`, `packages/runner/src/workbench.ts`,
> `packages/core/src/{preview,workbench}.ts`, `packages/protocol/src/workbench.ts`.

The opened task's control surface beside its conversation: what a developer looks at and works
with while an agent works, hidden until asked for.

## Who, what they feel, how it starts

- **The heavy developer** opens a coding task and wants what Conductor or Codex give
  beside the agent: the diff, the files, the page it is building. Before, the task showed counts
  and an inline diff per edit (D210) but not the whole change, nothing to open or fix by hand, and
  no way to see the site the agent runs, least of all when it runs on a server abroad. After, one
  key (⌥⌘B) or one button puts the work beside the conversation (the panel mark in the task's bar
  on the Mac and on the web down to a pane's 560-wide bar, and a row in the web's ⋯ menu; D679
  brought the web's mark back from D635's menu); they fix a line themselves, the
  page reloads, and the agent is told. They feel in control without leaving Ducter.
- **The consumer user** never meets it unless they look for it: the button is a small drawn
  panel mark in the task's header, and it appears only when the task has something to show (a
  folder or repo it changed, a page it serves, Ducter's browser it uses). Opening it shows one
  plain list of what changed, in their words.
- **The fresh user** sees nothing new. No setup, no ports, no concepts: Preview finds the page
  the task serves by itself.

## Shape

- **Wide** (the D184 whole screen): a column at the right, 42% of the window by default
  (380–760 px), resizable from its left edge (kept on the device), the task's column keeps its
  measure. From the two panes, opening it takes the task to the whole screen and closing it gives
  the screen back. Its header lines up with the crumbs.
- **Two or three tasks beside one another (D685; D677 (2))**: a sheet over the focused
  column alone, never over the whole row and never taking the rail's place. The sheet is that
  task's; closing the column or focusing another puts it away with the task it belongs to. One
  column keeps the D214 column as it is.
- **Phone, iPad in a narrow size, foldables folded**: a sheet over the task. A compact strip of
  pages at the top (tap or swipe; the strip follows the page in view), a close button. A list alone
  (one-work.md §13) has nothing to choose between, so its name stands as the title; any other page alone keeps its tab. Pages next
  to the one shown are drawn, the rest wait.
- **Mac (MyGo)**: the same column, 520 pt by default and dragged from 380 to 760 (kept on this Mac), the same pages, MyGo's own code editor and diff view. With On hand's rail (D244) it stands at the window's right: all three from 1560 pt; narrower, it takes the rail's place (task | workbench), and the rail comes back when it closes. Both slide their width in and out (260 ms; snap under reduced motion).
- **Its edge (D244)** paints nothing at rest: the workbench's deeper ground (`bg-deep`) is the edge. Hovered, a 4 × 40 grip in `line-2`; dragged or focused, `ink-muted`. The arrows move it with a keyboard.
- **Nothing to show (D244):** when the workbench is open and its pages go (the preview stopped, the browser or the phone was put down), it does not close by itself or go blank: it shows a launcher, **这里会出现什么 / What shows up here**, the pages it can hold as clay tiles with their drawn marks and when each appears (**它在文件夹里做事时 / When it works in a folder**, **它开了网页时 / When it serves a page**, **它用 Ducter 的浏览器时 / When it uses Ducter's browser**, **它用手机或模拟器时 / When it uses a phone or simulator**, **它做出图片、文件或链接时 / When it makes pictures, files or links**). A page that has something is raised and opens; the rest are dashed outlines.
- **Open or closed, and the page shown**, are this device's own (localStorage), never synced: a
  workbench open on the Mac doesn't open on the phone. **It is one task's (D542)**: at every width,
  on the web and the Mac, it is open for the task it was opened on, at that task's own page, never
  beside or over the next task opened (a row in the rail, ⌘[ ⌘], j/k), which opens at its
  conversation with the rail beside it. A task that couldn't start has no Changes or Files (its
  folder may not exist).

## Pages (each only when it has something)

| Page | Shows | Acts |
|---|---|---|
| 改动 / Changes | Files changed, against where the branch left its base (D471's fork point: the newer of the merge bases with the local base and origin's) (repo) or the copy kept before it wrote (folder, D142): every file in one scroll, in the order worth reading (D1285, "The changes page" below) | 还原 / Undo one file, asked first (repo: back to that fork point, a new file removed; folder: D142's per-file undo); 查看完整文件 / See the whole file. Not while it works |
| 文件 / Files | The working copy as a tree, listed a folder at a time, windowed (thousands of rows draw only what is in view), changed files in their status ink, dependency folders muted and listed only when opened | A file opens with its colours; 编辑 / Edit, 保存 / Save (⌘S). Pictures show; binary and files over 1 MB say so |
| 预览 / Preview | The page the task serves: its title, its computer and port, the page itself in a frame; 手机 / 平板 / 全宽 widths (wide only) | 刷新 / Reload, 在浏览器中打开 / Open in browser; when this device can't reach the page directly, 在 Ducter 的浏览器中查看 / View in Ducter's browser; **点选 / Point** (D706, #294 Phase 2 — its own bullet below) |
| 浏览器 / Browser | Ducter's own browser while the task uses it: the D190 live view, inside the workbench. D339: a task on the person's own phone (it asked for it) shows this page, and the header's 看它上网, only once it opened a page in Ducter's browser; a phone task that never browsed has none. The person's phone keeps no screenshot in the Log, so there is no phone page for it either | 接手 / My turn, 还给它 / Hand it back, as in D190 |
| 手机 / Phone | Ducter's phone while the task uses it (the live view, D217, registered through `workbench-screens.ts`); an iOS Simulator booted on its computer when that is the task's business (D220, below); a choice of screens when there are two, and **并排 / Side by side** (D244: both screens in one row, each in its own frame with its own label and driver line; kept on the device) | Ducter's phone: its own turns. The simulator: Home, dark/light, text size, open a link, a screenshot into the composer; view only |
| 成果 / Results | Pictures and files it showed (D206) and the links of its result | Open them: a picture in the picture viewer, a file it showed read inside Ducter (D239, `media.md`), a link to its working copy in Files |

Browser, Phone and later Computer share one frame (**Screen**): a chip that says who is driving
(**它在用 / It's driving** in the working tint, **你在用 / You're driving** in the waiting tint,
a clay bead before the words), then the screen on a raised surface. No metaphor: the screen is
shown as it is (D190's rule).

D248 ([research/82](../research/82-computer-use-presence.md)): opening the page never wakes a screen
(asleep, Ducter's phone dozes under its blanket with **叫醒 / Wake**, and the chip is idle); a page
shown again starts on the last frame and fades the stream in; the chip follows the turn (the web's
Phone page had it fixed to 它在用); **接手** mid-step reads **这一步做完就轮到你**; under the screen,
**它做了什么 / What it did**.

### The simulator on the Phone page (D220)

- **When:** a booted iPhone or iPad simulator on the task's computer, and the task touched one
  (its output names `simctl`, `xcodebuild … Simulator`, "iOS Simulator"; the home reads its Log)
  or its working copy holds an iOS app (an `.xcodeproj` / `.xcworkspace` or `ios/` at its top or
  one level down, or under `apps/*` / `packages/*`). Looked for once when the task opens and every
  7 s while the workbench is open; off a Mac or without Xcode the answer is "none", at once.
- **The screen:** `simctl io <udid> screenshot --type=jpeg -`, made small by `sips -Z <edge>`
  (the edge the client asks for, 480–1600 px), one frame asked after another lands, 90 ms apart,
  only while the page is shown and in sight: ≈250 ms and 35–70 KB a frame (research/64). Shown at
  its own shape with an iPhone's corners in proportion, on a hairline ring; no drawn device.
- **The rail** (beside the screen, under it on a phone), drawn marks named on hover and to screen
  readers: Home (`simctl launch <udid> com.apple.springboard`), dark/light (`simctl ui
  appearance`), text size in four steps (`simctl ui content_size`), open a link (`simctl
  openurl`, `file:` refused), Screenshot (the full PNG into the task's composer, D206). The
  settings read back after each act, so the rail shows what the simulator has.
- **View only**, said under the screen. Taps need Xcode's private frameworks (todo); rotation has
  no reliable route.
- **Where:** `wb` ops `sims`, `sim_frame`, `sim_act` on the computer holding the working copy
  (`packages/runner/src/sim.ts`); a worker serves its own simulator through its socket.

## 工作副本 / Working copy at the task's top (D220)

On a wide screen a button in the task's header shows the branch (repo) or the folder's name
(folder) with a drawn mark, and opens a popover. D679 (D677 part 3): a task that holds a pull
request shows the PR there instead, as a chip pressed into the bar: the PR mark, **#11230**, where it
stands in a word or two (**检查 11/12 / Checks 11/12** · **检查没过 / Checks failed** · **等复审 / In review** ·
**要改 / Changes asked** · **有冲突 / Conflict** · **草稿 / Draft** · **可合并 / Ready** · **已合并 / Merged** ·
**已关闭 / Closed**), and **+n** when it holds more; its tooltip and spoken name carry the PR, its phase in
full and **分支 {branch} / Branch {branch}**, and the popover opens with a **PR** row listing each PR,
where it stands and **看 PR / See PR**. Beside the chip the one verb the task's state calls for, each an
existing path: **合并 PR / Merge PR** when the PR is ready (the person's own tap is the Go; "Merging a PR"
below), **看改动 / See changes** when there are changes
and the workbench isn't already on them. The verb is the bar's one clay button; 开草稿 PR / Open draft PR stands once, by the result. A phone's one-column
task shows the chip and its verb in its head, under the meta line, 44 tall. On the Mac, 打开 / Open's
places (D198) moved from the bar into ⋯ as the submenu **打开它的工作副本 / Open its working copy**. On a phone (under 700) the bar holds only the
task's own actions, each 44 points (D484): **分享 / Share**, the workbench when it has something, and
**⋯**, which opens **这个任务 / This task**, a framed sheet with the task's name, these same rows, then
**查看 PR #{n}** (a PR the agent opened), **打开工作台**, **换谁来做** and **取消任务**; the places are one
Back away. (The branch mark alone read as a share glyph, and its sheet, a bare `.sheet` without
research/123's frame, drew as a sliver in the header.) The rows, each only when it has something: the computer; the folder (`~/…`, selectable, Copy path; on the Mac, Open in the
editor used last, D198); the branch and the base it came off (a new task's branch is ASCII words
the cheapest model wrote, `ducter/11028-embedding-one-model`, D522; the header still names the task
by its title); the changes against the base
(opening the workbench's Changes; the workbench's live list when loaded, else the card's count);
Open draft PR / Merge into {base} under the result card's rule, or what became of them; and who
has worked on it when that changed (each body, D89). No task-to-task lineage: Ducter has none yet.

Considered and left out of this pass: a terminal (the transcript already shows every command
and its output, D210; a server-owned terminal is a phase of its own, todo), the plan/todo (no
harness reports one Ducter can show faithfully yet). Lines of a change are quoted into the task's
message since D1160 (`remarks.md`, "Lines of code").

## When the answer is no (D1159)

*Who:* someone who tapped Merge or Open draft PR and expected it done. *Before:* "Your branch has
uncommitted changes", in English, and no way on. *After:* it is done; or one line in their language
says what is in the way, with the thing that clears it as a button.

A refusal is a record, `{ code, facts, ways }` (`packages/protocol/src/refusals.ts`):

- **code** is what it means (`key_files`, `gh_signed_out`, `pr_failing`); **facts** are what the
  sentence names (files, a branch, a computer). Never a sentence in a fact, except what git or GitHub
  itself said (`said`).
- **ways** are what can be done now, the best first. A way is something the client could already do:
  `act` (the same tap, with `how` it goes on), `ask` (words sent to the task as the person's own),
  `sign_in` (GitHub, on that computer), `open` (an https page), `changes`, `update` (Ducter there).
- **One table** says each code, each way and each ask in zh and en. The web reads it; the Mac embeds
  the same table (`internal/i18n/refusals.json`, written by the table's test) and passes the same cases.
- **Older sides.** `message` always carries the English made from the record: an older client shows it.
  A code or a way a client doesn't know falls back to that sentence, never to a dead button. A worker
  that lacks an op is "runs an older Ducter" with 更新那边的 Ducter / Update Ducter there. Agents and the
  partner read the same sentence.

It is said once, where the tap was (the result, the working copy's panel, the task's page): the line,
then the first way as a clay button and the rest quiet. Where that line isn't in view, a toast says it
with its first way. The workbench's own refusals to read (`wb.err.*`) and a move's (`move.no.*`) keep
their words and gain ways.

**What a tap does instead of refusing** (`packages/runner/src/integrate.ts`). Open draft PR and Merge into
{base} commit what is left on the task's branch under its title, new files too, by one function:

- **Staged first, then judged.** Everything is staged and the staged list is what is checked, so a file the
  task staged itself is read like any other. New files that look like keys stop it (the way on leaves
  them out); so does a file over GitHub's 100 MB, a repository inside this one, and a file whose conflict
  isn't resolved. Refused, or stopped by a hook, the index is put back as it was found.
- **Only the task's own branch, between its turns.** HEAD on another branch or on none is refused. So is a
  task in the middle of a turn, also one that waits on a question inside it; a turn asked for meanwhile
  waits in the task's one list like any other (`focus-window-states.md`, "Words sent to a task") and starts
  when the commit is over, however it ended. A session being opened, a message on its way in and a move count
  as a turn. A worker looks too: a turn there that this home doesn't know of (it restarted, or let go of a
  session while that computer was away) refuses the commit, its holders' sessions included. Tasks on one
  working copy count as one here: while another is at work the commit is refused with that task's name, and
  while one is committed the others' turns wait too, a task just starting in it as well.
- **It never waits for ever** (`long-git.ts`). A commit, a merge and a push run the repository's hooks, a
  signature and the network, so each has ten minutes here, and a whole tap on a worker four (its answer
  has five). Past that everything it started is stopped, the index or the merge is taken back, and only
  then can the task go on. git and gh have no terminal to ask on. A hook that hangs once the commit or the
  merge is made doesn't undo it. A signature that didn't work is said as that.

Open draft PR then joins what GitHub's branch has that this copy doesn't, pushes and opens it. Commits the
task had and rewrote away are never joined back: that is refused. Merge into {base} merges into the
person's checkout beside their other edits (never with git's autostash, in a git old or new), or moves {base} without touching
their files while they are on another branch. The two commits are looked up once and used throughout, so
a {base} that moves meanwhile is worked out again, never overwritten. It refuses when both sides changed
the same lines, when an edit of theirs would be overwritten, while a merge or rebase is under way there
(also one that rebases {base} in another working copy), and while another task works in that checkout or a
folder of it. No push is ever forced, and one that names a submodule commit no remote has is refused.

## The changes page (D1285)

**Who:** the heavy developer with ten finished tasks, who wants to know in a minute whether one is
right. *Before:* a list of paths by the alphabet, a press for each, and a lock file as loud as the
one line that matters. *After:* one scroll that starts with the code, and what was asked over it.

`protocol/src/read-order.ts` puts the files in order where the task works; `apps/web/src/changes-page.tsx`
and `apps/desktop/internal/views/changespage.go` draw it.

- **What was asked stands first:** 你要的 / You asked, and the person's last words since, so the change
  is read against it with the conversation scrolled away.
- **The order, by rule, from the patch alone:** a file with a conflict; code; notes and settings; tests;
  then, closed, the files with one and the same change and those a tool wrote. In each part the most
  changed lines first. It says what to read first, never where a mistake is.
- **Closed, and why:** three files or more with exactly the same changed lines *and* the same lines
  around them are one row that shows the change once. It says when another file has that change and
  something besides; that file stays above. Lock files, snapshots, packed files and files that say they
  are generated each say which they are. Nothing is hidden: a press opens it. A person's fold stays.
- **A file's head stays at the top** while its lines go by: name, folder, what happened to it, its counts,
  ⋯ (see the whole file, copy path, undo). On a phone the folder shows only where two files share a name,
  as the shortest part that tells them apart.
- **A long file shows both its sides.** Over 300 lines, a removed block shows its first 40 and an added one
  its first 80, each saying how many more, so a file written anew shows what is new without a press. One
  with lines of one kind alone shows its first 120.
- **States said in place:** new, empty, deleted, renamed, moved, a picture (shown), another binary (said),
  a conflict. A patch neither viewer can read is drawn by the lines there are, never as "the same".
- **Colour isn't the only sign:** + and − stay, and the changed words in a line are marked. Comments keep
  4.5:1 on the green and the red, in light and dark.
- **Merge is raised only where it can go through.** With a conflict, a PR in the way or its folder gone, the
  raised button is the way on (D1159) and one line says why. Merge comes back when that is over.

**Notes and keys (the second part).**

- **By keyboard from the first line to the last.** ↑ ↓ go line by line, over a removed line too, and on into the
  file beside; N and P go by file; ⇧ takes more lines; Return writes a note there and comes back to the line; ⌘Return
  sends. A closed file is stopped at by its name, where Return opens it. Esc closes a note, then is the way back. The
  keys are listed under 看改动时 / In the changes (⌘/). Opened by a press, the page has the keyboard.
- **A note stays until it is sent:** over a restart and a switch of task, on the web, the phone and the Mac, with its
  code. What looks like a key is not written down. Lines that changed meanwhile say so (D1160).
- **The end of the scroll has what comes next:** 把 {n} 条发给它 / Send {n} notes, or, with none, the result's own
  buttons. From the moment notes go out, by the button, ⌘Return or the message box, there are none, also while they are
  on their way or were refused: Merge must not come up under a second press, for work they just said isn't right. They
  are back once it has worked on it.
- **On a phone** the foot says {n} 条，还没发 / Not sent yet: {n}, with 发给它 / Send, and the task opens on the
  message. With something begun in the message box it is 回去写 / Back to your message instead: words that can't be seen
  from here never go along.

**Since you looked (the third part).**

- **Who:** the person who read it, sent two notes and is back ten minutes later. *Before:* the whole change again, to
  find what moved. *After:* the few lines that did, and one line for all the rest.
- **你看过之后 / Since you looked | 全部改动 / All changes** stands over the change only when something moved since the
  last look, and then the first is shown, with **你 {when} 看过 / You looked at {when}**. Nothing moved, or a first look:
  no choice, nothing said.
- **What it shows:** a file seen before, against what it was *then*, not against the base; a file **新改的 / Newly
  changed**, and one **还没看过 / Not seen yet**, whole; a file **改回原样了 / Back as it was**, as a row; all the others
  folded in **{n} 个文件，你看过之后没再变**. A removed line there is in neither the file nor the base, so it takes no
  note, and the arrows pass over it. A note's chip that points at a line of the base opens the whole change.
- **A file is seen** once its end was on the screen for 0.8 s, with the window in front and a touch in the last two
  minutes. Counted by time, not by standing still: slow reading scrolls all the way, a flick past the end is no look.
  A closed file is seen only when opened. There is no tick to keep.
- **A look is one stay.** A minute away, or notes sent, begins the next one. Two devices share the looks: the home
  keeps them.
- **At the end, what was passed by, and only where there was something to miss** (more than one screen): **还有 {n}
  个文件没翻到 / {n} files you haven't reached**, which leads to the first; else **每个文件都翻到了 / You've been through
  every file**, or **打开着的文件都翻到了 / You've been through every open file** where some are closed by rule. It says
  what was on the screen, never that it was read: it stands beside Merge. A file with lines folded at its end counts as
  reached there, and is still not seen: the next look says 还没看过.
- **Kept on the home** (`core/src/seen.ts`): `<home>/seen/<task>/`, the last two looks and the text of the files seen,
  readable by the person's own account only, at most 20 MB a task; gone a day after the task is closed, or a month after
  the last look. It is never sent anywhere, so a move and a backup leave it out:
  there the next look shows the whole change once. A text that was not kept shows the whole change of that file.
- **Never claimed:** a task on a computer with an older Ducter has no versions to tell by, so the page is the whole
  change, with no choice and nothing at the end, also when they looked before. One file that can't be told is shown. In
  a list cut short, a file past its end is not called back as it was.

**Editing in place (the fourth part).**

- **Who:** someone who sees one wrong number and would rather fix it than explain it. *Before:* a sentence, a turn, a
  wait. *After:* the number is right, and the task knows.
- **E** on a line, or **直接改 / Edit** in its note's box, opens the line, or the picked lines, to type in. ⌘Return
  or ⌘S saves, Esc closes. Not on a phone, where a note does it; not on a removed line, nor on conflict marks.
- **It is the person's edit, in the task's own working copy.** No commit of its own. The task isn't woken. At its next
  turn it is told which files the person changed, and to keep those changes; that is rebuilt from the Log, so a
  restart between the two loses nothing.
- **The task may be writing in the same second.** The home sends the whole file as the person had it; the computer that
  holds it places the lines in the file as it is now, compares the bytes just before writing, and replaces the file
  whole, with its mode, byte mark and each line's own ending kept. Lines changed elsewhere stay, and the box says so
  while they type. On the same lines nothing is written: both versions are shown, with 用它的 and 用我的 (raised). A
  file that is still changing is looked at twice, and refused while it moves. Nothing inside `.git` is edited.
- **A save is written once per id.** The computer that writes notes it first, on disk: the id, the file, and its hash
  before and after. The same id again finds the file at *after* and answers that it is saved, or at *before* and writes
  it; anything else shows both versions, unless the lines already say what was wanted, which is saved. A request about the
  file as it is now is no retry, whatever an old note says: 用我的 is a new decision, under an id of its own.
  Undo is the same, and puts back the exact bytes when nothing else changed. So a lost answer, a restart between the
  write and its record, and Try again never write twice. The home notes the file before it sends, so an answer that
  never comes still counts as an edit.
- **The file's lines stand still while its box is open**; the rest of the page goes on.
- **Written over later**, the page says 它又改了你改过的这行 / It changed the line you edited, with both.
- **撤销 / Undo** stays under the line until they leave the page, and is another edit by the same rules.
- **Nothing typed is lost, and nothing is called saved until that computer said so.** Typed on while a save is on its
  way, the rest stays in the box, not saved. Closed with something typed:
  没保存 / Not saved, with 接着改 / Keep editing, also after a restart (the words, never the file, and nothing that
  looks like a key). A computer, or Ducter itself, out of reach is said in the box at once; no answer in 45 seconds is
  said as not knowing.
- **What was checked is not what will be merged.** The end says 你改过之后，还没让它检查过 / It hasn't checked your
  edit yet, with 让它跑一遍测试 / Have it run the tests, until the task has worked on it again. Whether tests ran is
  not known, so it isn't said. Merge isn't blocked. A pull request already open doesn't hold the edit:
  你改的只在工作副本里，还没进 PR, with 放进 PR, which goes through the task and its usual permissions. Each is their
  own words to the task, on their press only.
- **No merge leaves their edit behind in silence.** Merge into main and Open draft PR commit what is in the working
  copy, theirs too; nothing can be saved into it while that goes on. An open pull request merges what GitHub has, so
  "is it in?" is asked of git **by file, never by line**. The home remembers every file the person touched in a copy, by
  an edit or an undo, with no limit, for as long as the copy is there: a task put down can be put back. Such a file is in when the copy has no uncommitted change
  to it and its commit is in the pull request's head, or when its content is the head's. A renamed file is followed.
  Agreeing without theirs isn't in: when the file isn't as they left it and no commit in the copy has touched it since,
  the task put theirs aside (a checkout, a stash); and when the page says 它又改了你改过的这行, the merge says so too.
  Anything else, and anything that can't be told, is refused aloud: which file, that putting it in is a new commit and
  the checks run again, with 放进 PR and 不带它，继续 / Go on without it, which covers what was named and nothing
  saved later. It can refuse once too often, when the file holds the task's own unpushed change: that isn't in either.
- **The whole-file editor and 还原 / Undo of a file count the same**, and neither goes into a merge under way. What the
  home noted and can't read is never "nothing edited": it can't be told, and says which files the Log names.
- **Every way to merge asks it, of every task's copy on that pull request**: the tap, the merge that waits, and Ducter's
  own finishing, before it acts and while it waits after its approval, which it takes back. Left in another task's copy,
  that task is named and asked. When GitHub merged first, the page says the edit isn't in it, with 放进新的 PR /
  Put it in a new PR. The page's own 还没进 PR comes from the same question.
- **Following an edit by its lines is only for showing it** (where it stands, that it was written over), for the last 50.
  Lines can't say whether it is in: equal lines, a deleted line, a file renamed and half an edit each looked like "in".
- With something still 没保存, a merge or a pull request says it first: 去保存 / Go and save it, or 不带它，继续. Only
  this device knows what is typed on it.
- **Why it didn't go is said where it was pressed, and only there**: under the result, at the end of the changes, in
  the task's details. When that place is gone, wherever the steps are (`why-place.ts`, `whyPlaces` in `refusal.go`).
- A computer with an older Ducter, a file over 1 MB: no E; 查看完整文件 / See the whole file still has its editor.
- Built in `runner/src/edit-in-place.ts` (writing, `editsIn`; its notes in `<data>/edits-written/<task>/`),
  `core/src/edits.ts` (what was touched and what stands, `<home>/edits/<task>/`), `pr-merges.ts`, `pr-finish.ts`,
  `line-edit.tsx`, `changesedit.go`. `edits-random.test.ts` runs them in any order against real git.

**How the order was chosen.** 30 merged pull requests of this repository, each with a later fix that shows
which file held the mistake. Where that file stood: its middle place, and how often in the first 3 and first 5.

| Order | Middle | First 3 | First 5 |
|---|---|---|---|
| by path | 24 | 0 | 1 |
| most changed lines | 6 | 7 | 13 |
| the same and generated last, then lines | 6 | 8 | 14 |
| **code first, tests after, then lines (built)** | **4** | **14** | **19** |
| what the others import first | 7 | 7 | 10 |

One repository, and larger files hold more mistakes in any order: a start, not a proof.

**Measured** in headless Chrome at a phone's size, 60 files: a middle frame of 16.7 ms; with the processor
slowed four times, 2 of 368 frames over 50 ms, the worst 117 ms. Not measured on a real phone or in Safari.

## Merging a PR (D1159)

**合并 PR / Merge PR** stands wherever a ready PR is said: the task's head, its page, its result, its row.
While checks or a review are missing, the task's page offers **能合并时就合并 / Merge when it's ready**;
asked for, it reads **能合并时就合并，在等 / Merges as soon as it can** with **不等了 / Stop waiting**.

`protocol/src/pr-merge.ts` reads the PR and decides one step; `core/src/pr-merges.ts` runs it with the
home's `gh`, else with the `gh` of the computer the task works on (`prMerge`).

| The PR | The tap |
|---|---|
| can merge | merged the repository's own way (squash, merge or rebase), read back as merged |
| behind its base | GitHub brings it up to date; its checks start again, so the merge is the next tap or a wait |
| checks running, a review missing | refused with Merge when it's ready; with it, waits, also for a review somebody was asked for that no rule requires |
| goes in through a merge queue | put in the queue once, when everything is ready, at that commit; out of it without merging, the wait ends |
| at another commit, or going into another base, than the one shown | refused, naming what is there now; 合并这个提交 / Merge this commit covers that one |
| a draft | refused with 标为可评审并合并 / Mark ready and merge |
| conflicts, failed checks, changes asked for | refused; Ask the task to fix it, or see it on GitHub |

- **Only the person's tap starts one,** and it covers what they saw: the client sends the PR, its head
  commit and its base, and a wait keeps all three and ends when one changes. `--match-head-commit`
  always. The one new head accepted is GitHub's own merge of the base into that commit, asked for at
  that commit, its second parent checked to be on the base; the wait remembers it asked, so one GitHub
  shows late is still accepted.
- **Pointed at another base in the moment it merged.** GitHub checks the commit as it merges, never the
  base. The base is read back: when it isn't the one tapped, the task says so for good (`pr_merged_elsewhere`),
  the partner hears the same, and it isn't written down as the person's merge.
- **Ducter does the waiting.** GitHub's auto-merge is never turned on: it would take commits pushed later.
  The cost: nobody looks while Ducter is off, and the wait goes on when it is back.
- **不等了 / Stop waiting is Ducter's own word:** written down before GitHub is asked anything, so it can't
  fail, and read again right before a merge. A PR in the merge queue is taken out after that; when
  that doesn't go, the task says it is still there. Only what Ducter put in the queue is taken out; a
  place somebody else gave it stays, and the task says it may still merge. Two tasks can carry one PR:
  the last to tap holds the wait, and Stop on either ends it.
- **A passing error isn't an end.** "Base branch was modified" and a server error are tried again. A merge
  GitHub took that couldn't be read back says so, and the next look finds it.
- **Never `--admin`.** What GitHub's rules don't allow is refused as theirs.
- **A wait** lives in the Log (`pr_merge`), so it outlives a restart; it is looked at each minute, and
  given up after 7 days (counted again from each tap), or when the PR can no longer merge. One that ends
  without a merge puts the task back in 待你处理 / Needs you with why, until that is over (another commit, the
  check passes) or the next tap.
- D780 is unchanged: it governs what a task may push by itself. These are the person's own taps.

## In the background, over the composer (D521)

What the task's own agent still runs beside its turn, in the opened task (the conductor depth),
always in view while it runs: not a workbench page (that is hidden until asked for), a tray just
above the composer. Code: `packages/protocol/src/background.ts` (the fold, the types),
`packages/core/src/background.ts` (the index on the Log), `apps/web/src/bg-tray.tsx`,
`apps/desktop/internal/views/bgtray.go`.

- **Who:** the heavy developer whose Claude Code task runs a 40-minute bench, two subagents and a
  Monitor on the log at once, and wants to see and stop one without stopping the task; the
  consumer whose task said "running it in the background" and wants to know it is still going;
  the fresh user, who meets it only when an agent goes to the background, as one plain row.
- **Felt before:** the transcript said 在后台跑着 once, far up; nothing said what still ran, how
  long, or let one be stopped; the composer's Pause stopped the whole turn. **After:** 放心 (what
  runs, always in view, quietly), 好用 (one runaway stopped in one click), 顺滑 (folds away).
- **Where it comes from:** the runner logs each start and end as a system `task_event` with
  `raw.background` `{ id, act, type, tool?, what?, exitCode?, output? (its last 600 chars),
  summary?, stop?, by? }` (D515's normalize.ts; Claude Code's background shells, Monitor and
  subagents, Codex's background terminals and subagents, DeepSeek Harness's jobs, any agent OAR
  reports tasks for). Core folds a task's acts into `TaskCard.background` `{ jobs, done }`: every
  job still running and the newest 30 finished, each `{ id, kind (shell | agent | watch | other),
  title (its own words, else its command, cut at a word end at 72), at, state (running | done |
  failed | stopped | unknown), endedAt, exit, tail, stop }`. Read once per task from its stream,
  then kept as the Log grows. A job whose session went (Ducter restarted, the session was let go,
  the 12-hour ceiling) is **unknown**, never running forever.
- **Shape:** a sunken tray (`SurfaceSunken`, a `LineSoft` hairline, `RadiusMD`) on the composer's
  measure, built from the shared `TrayRow` / `trayRow` and `IconBtn` / `iconButton`. Its head:
  **后台 {n} 个在跑 / {n} running in the background**, how long the oldest has run, the chevron.
  One row per job: the kind's drawn mark (the transcript's prompt for a shell, its hand-off arrow
  for a subagent, an eye for a watch), the title on one line (its whole in the tooltip), the
  time in tabular figures (not mono: mono spaces 1 小时 20 分 apart), and 停下 / Stop, a small
  muted square, only where the agent can stop that job. The finished fold **{n} 个做完了 / {n}
  done** with the done tick; opened, newest first, a word only where it did not simply end well
  (**退出码 2 / Exit 2** in the failed ink, **停下了 / Stopped**, **不知道结果 / Result unknown**),
  how long it ran, and a row opens to **最后的输出 / Last output**. The list scrolls past 320.
- **States:** nothing in the background: no tray; running: open by default on a computer, folded
  on a phone (each device keeps the person's choice); only finished: the head is their fold
  (**后台 {n} 个做完了 / {n} done in the background**), folded until opened; 在停… after Stop
  until its end arrives; a refused stop says **它没能停下这个，还在跑。** for a moment.
- **Motion:** the tray and its rows enter by the 220 ms rise and fade; hover warms a row to
  `Surface`; press 70 ms; nothing glows or pulses; reduced motion: none. Times tick each second
  in a job's first minute, then every 15 s.
- **Stop:** `task_action` `stop_background` with the job's id → the runner → the session's
  `stopBackground` (OAR `Session.stopTask`; a worker's session through its `stopBackground` op).
  Claude Code (TaskStop), a Codex subagent (its turn interrupted), DeepSeek Harness's jobs
  have it (OAR's `stopTask` capability); **a Codex background terminal has none in OAR 0.124** (it is a tool call, not a
  task), so its row offers no Stop rather than a fake one (`todo.md`). The agent hears it: its
  end reaches it as a stopped job, and D515's wake says the person stopped it from Ducter.
- **The transcript says less (D266's lines):** with the tray in view, a job's start draws nothing
  in the transcript and an end that simply went well draws nothing; only an end that mattered is
  one quiet line among the steps: a failure, **后台的事出错了：{x} / Failed in the background: {x}**
  (a non-zero exit too; the error ink, no separate 出错 tag), a stop, or
  **后台的事不知道结果：{x} / Result unknown in the background: {x}** for one the runner stopped
  hearing of (its ceiling). Before, a busy task listed every job twice (started, then finished),
  repeating the tray and running past a phone's edge.
- **On hand:** a running task's row carries one quiet fact, **后台 {n} 个在跑 / {n} running in the
  background**, among its facts (D291).

### A subagent's own conversation (D813)

Code: `packages/protocol/src/subagent.ts` (the op, its answer, who opens), `packages/runner/src/subagent.ts`
(finding and reading the record), `apps/web/src/agent-view.tsx`, `apps/desktop/internal/views/agentview.go`.

- **Who:** the heavy developer whose Claude Code task fans out to subagents and wants to see what
  one actually did, not its 600-character tail; the consumer who sees "a helper" and is curious;
  the fresh user, who never has to open it. **Felt before:** a subagent was a title, a state and
  its last lines: what it read, ran and got wrong was out of reach (motivation: every background
  session fully open). **After:** 放心 (nothing it did is behind a summary), 好用 (one tap from the
  row, one tap back), 顺滑 (the same transcript, steps folded as the task's).
- **Where it comes from:** the record the harness keeps on the task's computer, read on demand, never
  copied into the Log (the Log is what Ducter said and did; the partner's context is unchanged).
  Claude Code (VERIFIED, 2.1.335's own path builder and id function): `<config>/projects/<project
  key>/<session id>/subagents/[<subdir>/…]agent-<agent id>.jsonl`, and the agent id is the task id OAR
  reports, so the tray's job id finds it under the task's sessions (its live one and the ones before a
  switch). Codex (OAR 0.141: a child thread is the task id and its own session): the child's rollout
  `rollout-*-<thread id>.jsonl` (its existence for a child thread is INFERRED). The runner (a worker's,
  for its tasks) says the records as task_event-shaped events: the prompt and each later message from
  the task's agent (`from: "agent"`), its words, each call with its result (the task's own step shape),
  its thinking's headings, an interruption; a harness's own setup lines never.
- **The op:** `wb` `{ op: "agent", job, size?, running? }` → `{ op: "agent", job, size, events? | same,
  cut? }`. While it runs the client asks every 1.5 s with the size it holds; an unchanged record answers
  with nothing; a call under way waits for its result (as the task's steps are logged at their end); a
  finished one is read whole once more so a call it left open is said. Past 16 MB, its first prompt and
  its newest part, and **太长了，中间有 {size} 没显示。/ Too long: {size} in the middle isn't shown.**
- **Shape:** a subagent's tray row (running or done; Claude Code and Codex) goes on (its chevron points
  on; spoken **打开它的对话 / Open its conversation**); the open one is warmed (Surface, ink) and selected.
  Its conversation stands in the task's place with no new look: on the web a `BackRow` **回到「{task}」 /
  Back to “{task}”**, on the Mac the bar's crumbs (任务 / {task} / {subagent}, the task's crumb goes back;
  with several columns a back line in its head); its head on the task head's edges, the hand-off mark at
  the title's size where the partner's face stands, its title cut at a word end, its state's Tag
  (**在做，{t} / Working, {t}** · **做完了，用了 {t} / Done in {t}** · **{state}，用了 {t} / {state} after
  {t}**) and **子 agent / Subagent**; then the task's own turns: **{agent} 交给它的事 / What {agent} asked
  it** as the prompt card, its words, its steps under the turn's work head, the working line while it
  runs. The tray stays; where the composer stood, one muted line: **这是它自己的对话，只能看。要它改什么，
  回到任务里说。/ Its own conversation, to read. To change what it does, say so in the task.**
- **States:** reading (**正在读它的记录… / Reading its record…** with the shared spinner); nothing yet
  (**它还没开始说。/ Nothing from it yet.**); no record (**{agent} 没留下它的记录。/ {agent} kept no
  record of it.**); its computer away (the workbench's own words); cut; live; finished.
- **Keys and readers:** Esc, a phone's Back and the edge swipe take it back first (a layer, D573); Tab
  reaches the back row and every step as on the task; the open tray row is said as selected.
- **Motion:** it enters by the 220 ms rise and fade; none under reduced motion.
- **Not yet:** opening a foreground subagent from its 交给子 agent step in the task's transcript (the same
  record; its id is in the call's result), and a subagent's own subagents (a nested record).

## Editing and the agent

- **The whole-file editor keeps D1285's rule: a save is written once per id (D1293).** It sends the file as it was opened, the
  text, and a word of its own. The task's computer holds them three ways against the file as it is. What each changed on
  its own stays, and the editor shows the file as it became: **已保存。它也改了这个文件的别处，两边都留着。 / Saved. It had
  changed other lines of this file, and both are kept.** On the same lines nothing is written: each place is shown as in
  Changes, its version and theirs, with 用它的 / Use its and 用我的 / Use mine; after the last one it is saved, under a new
  id. 接着改 / Keep editing goes back to the text.
- **Each place says where it is**: its line numbers, and the nearest line above and below with something on it, quieter. The
  numbers are those of the file as what they have chosen so far makes it.
- **A line both put in is there once**: lines put in beside a change of the other side that begins or ends with the same ones
  are one change with it; when only some are the same, they choose. An edit in Changes follows this, too.
- **The lines are compared by Ducter itself** (`line-diff.ts`), never by asking git: a git that fails says nothing, which reads as
  "no changes". Saved is said only after the file was read back.
- **The task deleted or renamed the file while it was open**: that is said, what they typed stays, and **放回原处 / Put it back**
  makes the file again where it was, with their words, never over one that is there by now.
- Typed while a save is on its way: that stays in the editor and says 未保存 / Not saved. An answer that never came: the same
  save sent again is known by its id, and there is something to save even when the text is back at what was opened. Going back to the files, or to another file, keeps what was typed until the app or
  the page is closed.
- **A note of a write that can't be read** (a whole file's, or an edit's in Changes) counts as "may have been written": the
  file is looked at, theirs is said to be saved when it is there, else both versions are shown. It is never written again.
- An app from before D1293 names the version only, and is refused when the file changed. A computer from before it refuses,
  too, and the editor says that Ducter there has to be updated. While the task works, editing shows **它还在做，可能也在改这个
  文件。** once.
- Writes are atomic (a temporary file renamed over), keep the file's mode, and are capped at
  1 MB of text.
- **The agent hears it with its next turn**: the runner keeps, per task, the files the user
  edited or put back, and puts one line before the next thing said to the agent ("Since your last
  turn the user edited a.ts, b.css themselves, in Ducter. Read those files again before you
  change them; keep their changes unless they ask otherwise."). Said once, never logged as the
  user's words; the Log keeps the edit itself as a system event that draws nothing (D207). A task
  that is idle is not woken for it (proactive restraint): the note waits for the next turn.

## Where it is read, and what is allowed

- Every op runs on the computer that holds the working copy: the home itself, or a worker
  through its socket (`wb`, `wbFetch` worker ops); an older worker says it can't.
- **Confinement**: a path is resolved with its links and refused when it lands outside the task's
  working copy (its worktree, its folder, or its own scratch folder), or in Ducter's data folder
  (D207). A folder task over the home folder never lists `~/.ducter`. `.git` is never listed.
- Caps: a folder lists at most 2000 entries, a read 1 MB (pictures 2 MB), a diff 400 KB, a
  changes list 1000 files, a worker's page answer 16 MB.

## Preview, and why an address of its own

- **Finding the page**: listening TCP ports whose process works inside the task's working copy
  (lsof on macOS and Linux, `/proc` where there's no lsof), and local addresses the task's own
  output named (`http://localhost:5173/`), each checked to answer as a web page on that computer
  (its `<title>` read once). Ducter's own ports are never offered. Looked for once when the task
  opens (to know whether Preview exists) and every 7 s while the workbench is open and in sight
  (20 s for a finished task).
- **Showing it**: a dev server expects to be the whole origin (absolute paths like
  `/@vite/client`, its own storage, its hot-reload socket), and it must never share Ducter's
  origin (its scripts would read the device token). So each previewed page gets **a port of the
  home's own**, on the interface the home listens on: an origin of its own, absolute paths and
  hot reload kept. The home forwards to the page where it runs (this machine's loopback; a
  worker's through its socket, HTTP only for now: no hot reload there yet). Nothing is public:
  the client gets the preview's token only over its authenticated socket; the first request
  trades it for an HttpOnly cookie named for that port; anything without it is refused; the
  cookie never reaches the page. Ducter's page lets only its own host's ports be framed and
  pinged (CSP `frame-src`), and frames the page sandboxed (scripts, forms, popups; its own
  origin). Previews close after 30 minutes unused.
- **点选 / Point (D706; #294 Phase 2, HamsteRider-m).** One quiet text toggle in the Preview
  toolbar, beside the width controls and Reload, with D704's shared pressed state; at rest nothing
  else stands over the page. On, the home's preview proxy injects **the same overlay** (D704's,
  `packages/protocol/src/app-point.ts`: a closed shadow root with adopted stylesheets, the accent
  hover outline, a numbered badge at each pin's corner and a quiet ring, the one-line note, Esc not
  while an IME composes, 完成 / Done on touch) into the page's **text/html answers only**, as an
  external same-origin script at `/__ducter/point.js`; the page's own CSP is never touched and its
  source never edited. Off, nothing is read, rewritten or added — the page is served byte for byte
  as its dev server sent it. The overlay talks to the workbench at **one exact origin** and takes
  its orders back only from it; the workbench believes a pin only from that frame, that origin and
  its marker. Each pin can be removed on its own (its ×) or all at once
  (the chip strip's **Clear**), both ways in step; a drag of 10 px or more on a fine pointer picks
  the controls and rows inside a box without grabbing outer wrappers, and clicking a pinned element
  edits its note instead of adding a duplicate. Each pin carries the page's url, route and viewport.
  **Pins are chips in the opened task's composer** (the shared ref chip, with its number, label,
  note, × and the strip's Clear), and one send carries them all as `task_send.points`: the home
  cleans them and appends one fenced `<ducter-refs>` block after the person's words — page
  url/route, viewport, selector, role, name, text, html, attrs, note — saying the text/html is the
  find text to land the edit exactly once. The url is the page's route on the task's own dev-server
  port (`http://localhost:<port>…`), never this home's preview address. A send with only pins is
  allowed (the notes carry the ask). **The page never sends**: any page can forge a `postMessage`,
  so `pointSend` is not believed; **Done/Esc** leaves the overlay; the pins stay as chips in
  the task's composer, and the person's own Send there is the one send. The Mac's Preview is not an
  embedded web view yet (it lists pages and opens one in the system browser), so the Mac has no
  Point here (`todo.md`, with its trigger). The opened task's composer on the Mac does take point
  chips now (the shared `pointChips`, D765), so the Preview's Point needs only the framed page.

- **点选 / Point in the Browser page (D735; #294 Phase 3).** The live view is frames, so the
  same quiet toggle in the Browser page's bar (beside the turn button) makes a click or tap on the
  frame a question to the home instead of input, in either turn: the home finds the element under it
  (`DOM.getNodeForLocation`) and describes it with the overlay's own describe code in an isolated
  world the page can't touch. The pin is cleaned like any other, its page is the tab's address with
  keys hidden, and it joins the same chips in the opened task's composer; the fence says it was seen
  in Ducter's browser. Each pin dropped is outlined with its number for a moment; nothing there says
  **那里没有能点选的东西 / Nothing to point at there**; Esc or the toggle lets Point go, the chips stay.
  No hover outline and no note on the frame (the words carry the ask). Web, phone and Mac: on the Mac
  the workbench's Browser page opens the watch of the task's tab, whose bar carries the same toggle,
  and the pins are chips in the Mac's task composer (D765).

- **When the device can't reach that port** (a home behind one HTTPS address, an SSH tunnel of
  one port): the client checks first (a ping with a 2.5 s limit; an https page never tries) and
  offers **用 Ducter 的浏览器看 / View in Ducter's browser**: Ducter's browser on the task's
  computer opens `http://localhost:<port>/` and the live view (D190) streams it, a
  screencast. Fidelity is a screencast's, but it reaches anywhere.

## Performance

- Nothing is asked for while the workbench is closed, except the one look for pages when a task
  opens (so the toggle knows whether to show Preview). Closed, the task opens exactly as fast as
  before (D209).
- Lists are windowed; the changes page draws a file's lines as it comes near (D1285); highlighting is one pass per
  line (`apps/web/src/hl.ts`, plain past 300 KB); the editor is a textarea over its coloured copy
  (no editor library; the Mac uses MyGo's editor).
- Measured on a scratch home, Bun dev server on the same Mac: a save to the page reloading in
  the preview 42 ms (Bun's hot reload through the preview's socket).

## Keys

⌥⌘B (Ctrl+Alt+B elsewhere) shows or hides it: the right panel's key in VS Code, Zed and
Codex. ⌘S saves in the editor. Esc in the editor doesn't leave the task.
