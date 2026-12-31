# On hand (任务): the conductor surface

How On hand lets one person take in 3 or 50 tasks at a glance and step into any of them. Decided
in D216 (one list), D244 (the rail beside an opened task), D261 (projects as a lens, the strip,
the folds), D702 (List's one filter, adaptive columns and keys sheet), D535 (every count a door, the overview on arrival, the header the way back; Navigation below), D287 (the partner at its head, the work as cards) and D315 (one short line, the strip of what is
there, headings with character; the review below), D467 (the board by attention: what stopped needs
you, today is today, a source is one summary card, no day beside it) and D471 (one ledger, designed on
the author's real board: the partner's one sentence, then each section one sheet of rows on one grid,
every task said once, every reason in plain words, names said whole) and D498 (alive without a
progress line, a turn's own time, rounds as Ongoing, steps in sentences, the person's own work first
in the to-do source; research/216).
Words are the glossary's (`product-model.md`); the visuals are Pebble's (`ui.md`).

## One sidebar the person owns (D966)

Decided by the author on 2026-12-10, every call at its default; built in five pieces: (a) an Auto
is one row beside an opened task (Mac and web); (b) the sidebar's model and protocol; (c) the Mac's
views; (d) the web and the phone; (e) the opened task's story. The look is the canvas
(https://claude.ai/artifact/TghTWKN7wbMLeoEJX1oQ2N); the evidence is research/308.

**On the web and the phone (d).** The web draws the Mac's sidebar from the same model
(`apps/web/src/sidebar-model.ts`, `sidebar.tsx`): beside the board from 960, and beside an opened task
where the window has the room (1120, ⌃⌘S folds or shows it); its head narrows the board to a group or a
project. On a phone, and in the pane beside the conversation, 待你处理 / Needs you keeps its cards and
the same parts follow them as the tree, each needs-you task said once; Find and a filter keep the
state sections. Drag is by pointer on a desktop; a touch screen moves a row with its ⋯ menu.
**取消任务 / Cancel task** (D1023: the glossary's word off a quiet wait's card; it was 放下 here) is in
sight wherever a task can still be put down, whatever its state (at work, waiting, an Auto's round
running): the opened task's facts end with it, and a task row's ⋯ menu has it; the toast undoes it. Before, only 待你处理's cards showed it.

**The left says what is open on the right (D1137).** One row is raised: the opened task's own, else its
pinned group's; on the board, the group or project it is narrowed to; never what was pressed last. The
opened task always has a row: one that is old, folded away or held under another stands in 最近 / Recent
while it is open, and is scrolled into sight. A task folds under the row holding its pull request only at
rest, so work, needs and failures always stand and count on their own. A pin opens what it names: a group
nobody named that is left with one task or none is that task's pin again, and a task opened again as another
keeps the pin, the group and the column.

**Filed by the partner.** When a new task plainly is more of one of the person's own groups (the model
judges from the groups' names and a few of their tasks in its world state, never the same repository
alone), `task_open` names the group and the task goes in as one more task, never held. A group Ducter made is the
person's too once they name it (D1250). The group shows one quiet line for 12 hours, **{name} 把「{title}」放了进来 / {name} put “{title}”
here** with **撤销 / Undo** (it takes the task out again, and the line goes).

**Who, what they feel, how it starts.** The heavy developer (36 on hand, 29 in no project, an hourly
Auto's rounds as 22 rows beside an opened task): before, the left changed shape between the overview
and a task, and rows jumped between state sections; after, the left is his map and stays still. The
consumer (five errands and a routine): before, 「不在项目里」 said her tasks were misfiled; after, one
calm list with the trip pinned. The fresh user (one task): one row, no heads, nothing to learn.

**The sidebar.** One column (288 at 1400), the same on the overview and beside an opened task, on the
deeper ground. At its top, Find (⌘K) and ＋ (a task or a to-do). Under it, while anything needs the
person, **{n} 个待你处理 / {n} need you** with **下一个 / Next** (⌘J), D535's door. Then, each head
only when it has rows, and no heads at all while there is one kind of thing:

| Part | What is in it | Order |
|---|---|---|
| **置顶 / Pinned** | any task, group, Auto or project the person pinned; a pinned task stays after it finishes | the person's drag |
| **最近 / Recent** | loose tasks and to-dos (in no group, no project) | drag once dragged; else newest come-back first |
| each **分组 / Group** | the person's (made by name, by a drag of one row onto another, or ⇧G; side by side) and the partner's (D360, in order) | as above |
| each project | its repository's tasks (D654), headed by its short name, a drawn repository mark and its computers | as above |
| **Auto** | one row per Auto: its lantern, its name, its next round or what it holds; never its rounds. With a round at work, its state at the right (**正在做 / 在等 / 这一轮没响应**) and a second line: what the round is doing now, with the pebble at work on the Mac (D988) | the person's drag, else newest change |

A row is one line: the state mark (flag, pebble, ring, tick, cross; a dashed ring for a to-do; the
Auto's lantern), drawn on the ground with no tile behind it, the title (the partner's short subject, cut at a word's end) and the right-hand words
(**42 分钟**, **等 Tide**, **19:27**, **下一轮 12:51**). A second line only for what asks (in the
needs-you ink) or why it stopped; never **它说：**. A state change never moves a row to another part. A
part shows its open rows, then today's finished receding, and folds past five into **还有 n 个做完的
/ n more done**; yesterday's finished stay too (D1082), what finished before that is in 做过的事, found by ⌘K. Each head folds, kept on
the home. **Every change the person makes to the sidebar shows in the frame it is made (D1036):** a
fold, a pin, a drag, a group made or renamed or taken apart, a to-do written, checked, moved or
removed is laid over the home's sidebar at once, and the home's answer (which echoes the change's
own id) settles it a round trip later (a far home takes a second or more: before, a click seemed to
do nothing, and a to-do written appeared long after). If the home refuses, or says nothing within
10 s, the change goes back and **任务栏没改成，已按原来的样子放回。 / The sidebar didn't change; it's
back as it was.** says so once. **新建 / New task** in the bar is the one way in (D1036): its card
holds **开始 / Start** and, for words to keep, **先记着 / Keep for later**, which makes them a to-do
in 最近 without starting anything. A to-do pressed opens New task with its words (one Start hands it
over, and the to-do lets go); its words are reworded from its menu. At the foot, **做过的事 ›** and **替你做过的 ›**.

**States (walked on the canvas's States board).**
- *Nothing yet:* the one line **现在没有任务。在对话里说一句，{name} 就去做。**; no heads.
- *First pin:* the only time pinning says anything, once, for 4 s: **置顶了。你的每台设备上都在最上面。**
- *First group:* a row held over another shows the drop ring; letting go makes the group with the
  cursor in its name, filled with the partner's guess (⏎ keeps it, Esc keeps the guess too).
- *Delete a group (D1023):* **删除分组（任务都留着） / Delete group (the tasks stay)**, last in the
  group's menu, asks nothing more; the tasks go back to where they were, the toast says
  **删掉了分组「{name}」，里面的任务都还在 / Deleted the group "{name}". Its tasks are all still here.**,
  with **撤销 / Undo** for 8 s.
- *Every action in sight (D1023):* each head and each row shows its ⋯ under the pointer or the focus
  (on a row, in the time's place on its right text edge, D1122; on the Mac the open row keeps it too), holding what its right-click holds, and stays while its menu is
  open; a touch screen always shows it. A group's: **置顶**, **记一条待办 / Jot a to-do**, **重命名**, **删除分组**; a project's:
  **置顶**, **记一条待办**; a task's: **置顶**, **放进分组…**, **移出这个分组**, **重命名 / Rename** (D285's name,
  its title everywhere), and **取消任务 / Cancel task** while it still runs or waits (undone by the toast);
  a to-do's: hand it over, check, edit, remove.
- *A field opened in place (D1023):* a new to-do, a to-do's words, a group's or a task's name. It has
  its ✕ (**取消 / Cancel**, Esc); ⏎ keeps it (a new to-do stays open for the next); a press anywhere
  else keeps what was written, and an empty one just closes. Esc there comes before every other Esc
  of the window. Before, a field opened by + could only be left by a press of Esc that the window
  caught first, so it could not be left at all.
- *Drag edges:* an Auto takes no drop (it dims, the row springs back); onto **置顶** pins; a group
  dropped on a group moves, never merges; past the edge the list scrolls; Esc cancels.
- *An Auto:* on, its next round as a quiet time on the right (**下一轮 12:51**); asking, the only Auto
  row with a second line, in the needs-you ink; **已暂停** or **已结束**, its lantern unlit and the row
  faded. Every Auto row is the same height unless it asks.
- *A pinned task finishes:* it stays in 置顶 with the done tick, until unpinned.
- *Long titles:* one line cut with …, the full title on hover and in the task; the right-hand words
  never cut, in English too (about 1.3 times the length).
- *Keyboard and motion:* the focus ring is the warm 2 pt ring; with reduced motion rows move without
  sliding and the first-pin line appears without rising.

**The board** in the middle keeps D467/D471's ledger; a group's or project's head narrows it, as the
lens did. The peek beside it shows from 1560 while the sidebar shows.

**The opened task.** Under the title its facts as quiet words, never chips (**来自 Slack #release**,
**你在 13:48 说的**, the agent, the computer). **现在 / Now** (one sentence in the state's ink, and its one action), then
**经过 / How it went** (its switch with **每一步** is its only heading): the person's words that started it, each checkpoint and report as a sentence
with its time, and the steps under each as **跑了 23 条命令，看了 9 个文件**, opening in place. D1037:
inside a turn too, live or finished, each run of two or more steps between the agent's words is one
such line, folded until pressed; a thought, a failure, the live step and a lone step stay their own rows. **每一步
/ Every step** shows the log, kept per device. An Auto's round opens the Auto's page.

**Widths.** Mac 1400: sidebar | board or task (| workbench from 1560, as D244). Mac 1000: the sidebar
beside the board and, since D1154, beside an opened task too; ⌃⌘S or the bar's **任务栏** button folds it. The
phone: 待你处理's cards, then the same tree, each item said once.

**Since D1154 (the Mac first)** the order is 全部任务 and Auto, then 置顶, the groups with an open task (D1245), 进行中, 最近, the other groups, projects; Auto is no part of its own.

**Keys.** ↑↓ or j k, ⏎, → ← fold, ⌥↑ ⌥↓ move, ⇧P pin, ⇧G group, ⇧T to-do, ⌘J the next that needs you,
⌃⌘S the sidebar, ⌘⇧] ⌘⇧[ in the sidebar's order, ⌘K. Listed in the keys sheet under **在任务栏里 / In
the sidebar**.

**⌘J ends in the answer (D1276).** It stops at each task that asks, also inside a group the count says once, and at each
question of no task, and puts the keyboard on the question's card. The card has it first, where Enter does nothing. It
moves onto the suggested answer when the question can be taken back and may be answered on its row (`goInRow`, D1154),
Enter and Space are both up, and the card has stood in view for 40 ms a character, between 0.7 and 1.5 s. An Enter on the
card starts that moment again; a repeated Enter answers nothing on any card. ← → go between the answers. An answer given
by key goes on to the next question; one that can be taken back waits 6 s on this device with **撤销 / Undo** (leaving the
page or quitting sends it). One that can't is never picked: its card says **→ 选一个回答 / choose an answer**. **The focus ring always
means that Enter presses this.** While the keyboard rests on the card it is a thin line on the card's own edge, in its own ink. The rule is
`ask-run.ts` on the web and `askrun.go` on the Mac, step for step.

Another question of the same task, or new words, bring the keyboard back to the card and start the moment again. The 6 s are
shorter when the question answers itself sooner (under 2 s left: the answer goes at once), and end at once when the person
goes to another partner. Settled from another device meanwhile, 撤销 goes too.

**Esc only goes back (D1276);** menus, sheets and open editors close first, also when the keyboard is no longer in them. Under a
sheet ⌘J and ⌘. do nothing. Pause is ⌘. and the button by Send.

**One menu.** A task's row and its ⋯ hold the same items for the work itself: 暂停 / Pause (while it works, or rests on its
own wait), 从某一步开新任务… / New task from a step… (one sheet on every screen, 从哪一步开新任务？ / New task from which step?: the steps, newest first, each row its own button), 重命名 / Rename (from the ⋯, typed
under the task's head).

**The fold of what finished** says **还有 n 个，你都看过了** only when every row in it was opened on this device; else
**还有 n 个 / n more**. One that didn't work out stays out of the fold until it was opened.

**What several wait for is said once (D1280).** Three or more waiting tasks on one key stand together under **都在等 #{n}：{title} /
All waiting for #{n}: {title}** (or a computer to connect, or one check), at its right **有任务正在做它 / A task is working on
it**, **检查正在跑 / Checks running**, **检查没全过，还没人在改 / Some checks failed; nobody is on it yet**, else how many they are.
A usage limit keeps its own group (D297). The sidebar's rows don't change. A row at work whose last words are over five
minutes old says **在做，{n} 分钟没有新消息 / Working, nothing new for {n} min**. Under the shared line a row says only what is its own:
its PR, and a sentence only when it waits for something besides.

**A time is a promise (D1280).** A waiting row says **{time} 回来 / back at {time}** only where the time is really known: a limit's
known reset, a round, a time somebody set. Ducter's next look is none, and neither is a task's own timer to look at a PR again.
Else it says how long it has waited for that same thing, **等了 3 小时 / waiting 3 h**, in the stronger ink from two days on, and
nothing when the records don't say. When Ducter looks next stays on the opened task's wait card.

**Where the stand-in would surface** (another design, not decided here): an answer given for the person
is a line in the task's 经过, its row's mark unchanged; nothing of its own in the sidebar.


### In progress first, and whose a task is (D1028, D1122)

**进行中 n / In progress n** (D1122) is the sidebar's first part, under what needs the person and above
Pinned (on the Mac since D1154: under Pinned, and its **n** counts its own rows): every task at work, queued, waiting, being put right, done with its pull request still open, or
still going, across projects and Autos. **你交代的 / You asked** first, then each Auto by name (no names
when one carries it all); in each, the newest started first, and a step landing never moves a row.

- *A task stands once.* While it is here it leaves its project, and its second line ends with the
  project's name where the words leave room (whole, or not at all). Finished, it goes back. A pinned task
  stays in 置顶, and 专注 keeps its order: both are the person's own.
- *A group is whole* (D1245). What is on its way in a group stands under the group's name, with the rest of
  it, and never here; a review stands where the work it reviews is. A group with an open task stands between
  置顶 and 进行中, in the home's order, its head saying how many are on their way; when all of it is done it
  goes under 最近. Compact by state stands the same work under the same names, between 待你处理 and 进行中.
- *One number for one fact:* the head's **n** counts the rows under it, the folded ones too; the overview's
  line counts everything on its way, in 置顶 and in groups as well.
- *A row uses its whole width:* the time stands on the row's right text edge, with the project under it on
  the same edge; nothing moves when the ⋯ takes the time's place.
- *The second line says where it stands:* a pull request in trouble first, in the quiet ink with the waiting
  mark (**检查没全过，正在改**, **正在重跑**, **等它接着看** or **还没人在改**, **和 main 有冲突**, **{name} 要求修改**; D1260: red is
  only for what really failed; a task at work keeps its pebble), then
  **这轮做完了**, the pull request's phase, or its own latest words and what it waits for.
- *Past eight* what waits folds to **还有 n 个 / n more**, never a fold of one. What is at work, still
  going, opened, or a pull request in trouble is never folded and keeps its place (D1234). A row that stops
  working stays, saying what it waits for, until the page is left. One task alone has no head. Nothing reorders this part.
- *An Auto:* the items handed to it are rows under its name; while it is at work on a clock round it is
  one row itself, after the tasks, opening the Auto, and it counts; at rest it is no row (D1234).

The overview leads the same way: its line counts what is on its way (**11 个在路上，3 个待你处理。**), then
待你处理, then one 进行中 section in the same order, in place of 在做, 等结果 and 还没完的. On a phone the
first question is a card and the rest are rows, then the tree, so the first running task is on the first
screen at 390 by 844. Both clients read one fixture in their tests (`packages/protocol/fixtures/in-progress.json`).

**The tasks between (D1122).** ⌘-click on a sidebar row, or **旁边打开 / Open beside** in its menu, stands it
beside the opened task; ⌘\ takes the next in the sidebar's order that isn't open yet (on the Mac since D1154: opens the list to choose from). On one pane, back from
a task goes where it was opened: Tasks in the same view at the same scroll, or the conversation.

**A task the person speaks into is theirs.** Their own words in it, typed into its composer or relayed by
the partner in a turn their message started, log `task_owner` once. From then on it is never an Auto's
item or round, whatever address it writes from (a helper's hand-off the person then gave five website PRs
to stays in their sidebar).

### Still going: a finished round is not finished work (D1099)

A person often works inside one task for days, and each round ends in the agent's "done". Such a task
stays with the open work between rounds: in the sidebar as an open row, never faded or folded; on the
overview last in **进行中 / In progress** (D1122); in List between working and waiting. It says
**这轮做完了 / Round done**.

- *It starts* by itself once the person has answered two of its done reports in the task itself, or when
  they say **还没完，留在前面 / Keep it going** in the task's menu.
- *It ends* when they say **这个任务做完了 / Mark as finished**, or by itself three days after their last
  words. One they marked themselves never ends by itself.
- What needs the person still wins: a question or a PR ready to merge stands where it always does.
- The home keeps it (`core/src/going.ts`), so every device shows the same; its working copy stays.

**Find looks everywhere (D1099).** With words in it, the project, source and filter are set aside until it
is empty again, and past tasks that match are listed under **以前的任务 / Past tasks** below the board's.

## The two axes

| Axis | What it answers | How it is shown | Kept |
|---|---|---|---|
| **Project** (lens) | Which repository, or part of my work, is moving? | D966: an automatic group in the sidebar; its head narrows the board (a group's head does too) | Per device (`OnHandLens` on the Mac, `ducter.onhand.lens` on the web) |
| **State** (filter) | What needs me, what works, what waits, what got done? | The strip: four counts, each a filter; the board's sections | Not kept: Esc or a second press lets go |
| **From** (filter, D654) | Is this work from GitHub, Obsidian, Linear? | **来自 / From** chips over any project | Not kept: Esc lets go |

**D654 (private research, 2026-11-27 §3.2): a project's identity is its repository.** Core derives
`projectKey`/`projectName` once (the normalized `origin`: `github.com/owner/repo`, `git@` and
`https` alike, `.git` stripped, case-folded; D679: a bare `owner/repo`, GitHub's shorthand a clone
Ducter made records, reads as `github.com/owner/repo`, and keys stamped before are canonicalised on
load, cards and `projects.json` alike, so one repository is never two rows) and every client reads the card. A folder with no
remote is its own project, keyed by its computer and path. A nested repository (the website inside
the mem checkout) is its own origin, so its own project. Machines and worktrees are attributes,
never projects. A task of no folder stands in **最近 / Recent** (D966; before, under **不在项目里 / Not in a
project** or **电脑上的事 / On your computers**). Projects added by hand
(D186) are still rows, before their first task. What belongs to no task (the partner's own asks,
task-less waits, calls) shows under All and 不在项目里.

## The project column (superseded by D966)

Replaced by the sidebar above: a project is an automatic group in it, **+ 添加文件夹 / Add folder**
is the sidebar's ＋, and there is no **不在项目里 / Not in a project** row. The Mac (c) and the web
and phone (d) draw the sidebar; the column's text is in the decisions log under D966's Superseded.

## The board

D679 (D677, the one row grid): every card in 待你处理, 看守中 and at work has one shape on the
board's ≤760 measure: the state mark, then the title with its own number inline, the reason on line
two, where it is and what it changed quietly under them; the mark, the time and the actions stand on
the title's first line (never in the card's middle), the last control ending at the card's right edge;
the partner's face only with several partners, before the title. 来自 / From and 概览 / 列表 share one
row under the head line; the section heads are h2 under the page's h1.

1. D287, D471: **the partner** at the head, always: its clay figure (72; 56 in the side pane and on
   the phone) in the pose for the whole (its flag when anything needs you > reading while anything
   works > on its bench while all waits > smiling when what is left came back done > idle), and
   D315: **one short line** in its voice (`onhand.line.*`, the display face 22/700): **有 n 个待你处理。**
   when anything needs you (when all of it stopped or didn't work out, each named by what it is:
   stopped **有一个停下了，要你看一眼。 / One has stopped and needs a look.**, several **有 n 个停下了，
   要你看一眼。**; failed **有 n 个没做成。 / n didn't work out.**; a mix **有 n 个停下了，m 个没做成，
   要你看一眼。 / n stopped and m didn't work out; they need a look.**); else **没有待你处理的，我在做。**
   while anything works; else, when all waits, **没有待你处理的。最早 9:06 回来。** (one wait: **等结果的那个
   9:06 回来。**; no time known (D1280): **没有待你处理的，都在等结果。**; all quiet: **等结果的都没有新动静。**); else **今天就这些，都做完了。** or
   **手上没有事。** It never repeats a count. The long sentence (`headSay`, D287) stays the menu bar's.
   D471: nothing more under it. D467's lines (刚才, 待你处理 with the first two stuck tasks, 接下来) named
   tasks the rows named again, and on the author's real board the two disagreed; every task is now its
   own row, said once. **A turn's end is checked every time** (D645, private research, 2026-11-27 §3.7): 在做 only
   while a turn runs (or a start is queued); a task told to wait for the person is 等你 with its question
   until the answer reaches it; a turn that ended with nothing running is stopped (D467's 停下了). A
   task whose GitHub read no computer can run says so on its row after half an hour, with the fix
   (装上 gh on that computer, or 在 hel 上读). **D661 (private research, 2026-11-27 §3.3): one state, derived
   once in core.** `OnHand.truth` is `{needsYou, working, waiting, stopped, done, failed}`; each
   card carries the same state in `truth`, and the head's line, the counts, the sections, the Dock
   badge, the menu bar, the phone and the partner's facts read it, so the Mac and the web cannot
   disagree. **在做** means a turn is running now or a start is queued, never a card nobody moved;
   **等你** carries `waitsFor`, one line of what the person owes it, until the answer is delivered to
   that task; **等结果** waits on a named thing that comes back by itself, says when it is blind, and
   after half an hour becomes **等你** with its fix; **停下了** is a rest with nothing running and
   nothing asked (D467). **It is 等你 only with something in it to answer or do, in words (D1286);** any other
   stop stays 停下了 however long, stands with 等结果 without the needs-you colour, says what it said last, its ways on shown on hover (on a phone in the opened task),
   while Ducter asks it once what it waits for (`self-repair.md`). A Keep's held item and a routine Ducter
   paused for a budget or a sign-in count as 等你 through the same function. D584: a row whose story
   is only the state's own word (**在做 / 做完了**, a task that said nothing yet) has no second line:
   its time (**在做 3 分钟了 / 7:52 做完**) says it. D661 turn 2: a stopped task that now needs the
   person never asks the old bare **这个任务停下吗？**; its line is the fact (**它停了 40 分钟，没说在等什么。/
   It stopped 40 minutes ago without saying what it waits for.**) and its row offers **接着做 / 放下**
   (Continue / Put down). A real question names its object; a Keep, a PR, a blind read and a call each
   name theirs. **A task put down is an ending (issue #293; D700), never a rest.** When the person
   taps **放下 / Put down** (or a successor replaces the task), it leaves Tasks at once: the usual
   toast's **撤销 / Undo** is the way back, and 做过的事 / Past tasks keeps it, findable, with its own
   **接着做 / Continue** (D285). Core's one state says `ended` (not a seventh board word); it lands in
   no section and no count, and its row never offers **接着做 / Continue** or **放下 / Put down**.
   A question it had open is aside with it (D1292): it asks nowhere, and is back, the same one, with its task. A
   second **放下** answers **它已经放下了。 / It's already put down.** The 24-hour snapshot window is
   unchanged; an open client hides it and ages it out like a finished card.
   **How a stuck task is said** (D467 round 4, D471; core-free, from what the home already knows, in one
   classifier, `onhandfix.go` `stuckFix` and the web's `stuckOf`): couldn't start (D472's line and its
   real fix, one implementation with the task's page, `cant.tsx` / `cant.go`: **拉一份到 {computer} 上**,
   **选 {computer} 上的文件夹**, a sign-in or an install there; 再试一次 only when nothing more is known); its
   agent signed out on its computer (**重新登录**); a computer gone away for half an hour (**在等 Mac mini
   连上：上次在线是 2 小时前。打开那台电脑，它就接着做。**); the person's Mac without its two switches
   (**在那台 Mac 上打开指引**); a phone taken back, from its steps or its own report's words (**停在手机上：
   要你在那台手机上重新允许访问。** with **允许好了，接着做**); a failure with words of its own (**没做成：
   {its report's first sentence}**); one with only a tool's or git's raw output, never shown: a lock git left
   behind (**没能开始：仓库被另一个 git 操作锁住了。**), else **停在了一个我没认出的错误上。**; a stop with no
   waiter is said as the partner, from the task's last words, with the honest next step (D471 rev.):
   **PR #n 已经提了，在等 CI，之后没人再看过。接着做，它先去看 CI 的结果。** (接着做 asks it to check that
   PR's CI first; D796, issue #387: once Ducter has read that PR on GitHub, only while its checks
   still run, never because the words said CI), **它提了 PR #n 就停下了，之后没再说话。** (接着做 then just carries on), **它最后说「…」，之后就停了。**, else **它停了，没留下
   话。接着做，它从停下的地方接着来。** (its whole last words are the peek's, under **它最后说**). D473: a failure
   or a stop Ducter is mending right now (its newest event a repair under way, not the partner's
   rethink; the home puts it on the card) stands under 在做 in the steps' words (**%s 上还没有这份代码，
   我先拉一份再开始**) and needs no one. A limit used up
   (D297) is its row's line (**等 Claude Code 的额度恢复**) with **现在换 Codex 接着做** when another agent
   can take it; several on one limit share D297's head.
2. D467 (rev.): no strip of counts and no counts on the sections (the line and the rows say how
   much); the filter it gave is gone, Find and the lens narrow. Under the line, on its own row, under
   a project **在这儿新建 / New task here**; Find from ten.
3. D467 round 4, D471: no forecast line; each wait's row says when it is back.
4. **One count (D517).** 待你处理's items are the person's one count: the Dock badge, the menu bar,
   each partner's number in the list of partners, the conversation's line and the head all count
   them, and each is drawn under 待你处理 with its action (a group with such a part stands there too).
   **D915: the cards are the count's items, no more and no fewer.** When the home
   sends core's one truth (D661), 待你处理 draws exactly its needs-you items, in its order, and
   nothing else: a task by its own newest word (the stream past the snapshot), a stopped line once,
   the partner's own question as its decision card, and an item that lives on an Auto (a routine
   Ducter paused, a held item with no task row) as its own question card: the Auto's name as the
   kicker (a link to its page), what is asked in one line (a paused one says **我先暂停了它，要接着跑吗？
   / I paused it. Resume it?** with the why under it, two lines at most), and the way on as
   buttons (**恢复 / Resume** first, **先看看 / Look first**; else **打开看看 / Open it**). When the
   Auto's question is itself in the conversation (a budget ask, a stall ask), that decision card is
   its one card. A failure under the truth is not a needs-you item, so it stands with that day's
   finished; a PR to merge stands in 待你处理 while the truth says so. The per-device "opened"
   rule below applies only to a home without the truth: the list never hides what the count still
   counts. Both clients carry a test that the count and the drawn items are the same set.
   A question leaves when answered; without the truth, a stop, a failure or a PR to merge leaves
   once opened on this device after it last changed, then stands with the rest (a stop in 等结果, a
   failure with that day's finished, a PR in 等结果), its action kept. Offers and questions put off
   never count.
   **The way in names the one (D915).** With one item, the conversation's line says
   **「{name}」在等你 / “{name}” is waiting on you** (the task, group or Auto's name, cut at 18) and
   lands on its card in 任务 / Tasks, found and lit (D535); with more, the count as before.
   A task that stopped asks nothing, so it reads **「{name}」停下了 / “{name}” has stopped** (D1213).
   A wait on the task's own program on its own computer (`pgrep`, `pidof`, `kill -0`) is work: **在做 / Working**, with
   **它等的程序还在跑，等{what} / The program it waits for is still running, until {what}** (D1214).
   Only while a look that ran saw it, not longer ago than two of its intervals; before the first look, after one that couldn't run, or
   when the looks stop, it is a wait like any other. From three hours on the line says how long. Who started it isn't known, so it isn't said.
   **Each needs-you card carries its own before (D722).** Above the question, one quiet
   backstory line from the Log: the person's own words that started the subject, with when, cut at a
   word's end, and how many steps happened since as its own element; a press opens the short
   timeline in place (the origin, the task's report gists, the person's earlier answers on this
   subject, the partner's lines — the newest ending just above the question). Only when it adds
   something: something happened since, or the origin isn't the message right above the card. The
   facts are core's (`Bodies["decision"].backstory`), never a model summary; a card whose title
   already says the subject still gets it, because the title cannot say how we got here. Full
   anatomy and the lens: `conversation.md` "前因后果 / How we got here".
   **The asks are calm (D586).** An ask card's question (On hand's, and the same shared card in an
   opened task and on a call) is the reading face at 18/600 (tokens `AskSize`/`AskWeight` on the
   Mac, `--ask-face`/`--ask-size`/`--ask-weight` on the web), one step under D287's 20/800 heading:
   nine of them in the needs-you wash read as a list to work through, and the partner's one line at
   the head is what stands out. The card itself (wash, ledge, radius, buttons) is unchanged.
   Sections by attention (D467): 待你处理, 在做, 等结果, D507's **你的帮手 / Your helpers**, D498's **一直在跑的 / Ongoing**, 今天做完. 待你处理 answers in place (decision cards),
   then what **stopped** and is theirs (D1286; a wait nothing brings back on its own: no waiter of any kind, not a
   question put off, not a computer that will come back, quiet for 30 minutes or more; D796,
   issue #387: when the card carries core's state, a wait core named, such as a PR on CI or a
   reviewer or the next round, is never a stop, and only core's fresh stop is aged by the clock) with
   **接着做 / Continue** and **放下 / Put down** always shown and **上次有动静是 {ago}**, then what
   didn't work out with **再试一次 / Try again** and D454's × and ⋯. 在做 cards. 等结果: fresh cards, task-less
   waits, then the quiet ones; D382: a question put off with **晚点再问我 / Ask me later** stands
   here, out of 待你处理 and its count, its line **{time} 再问你：{question} / Asking again {time}:
   {question}** with **现在就定 / Decide now** (on hover on a wide screen; the opened card always),
   until its time puts it back in 待你处理 (no default runs on it there until it is seen). 今天做完 (D467:
   finished on today's date, a done still being checked too; D508: never one whose PR is open, which
   stands under its PR, ready in 待你处理 and the rest in 等结果): new results, then the seen ones;
   what finished before today folds under **还有 n 个是昨天做完的 / n more done yesterday**, closed by
   default. Its count is D310's one number. Last, under **先停着的 / Left stopped** (D1164), what the person
   left stopped: quiet, counted nowhere, with 接着做 / Continue and 放下 / Put down beside it (on
   hover on a wide web page). One reading
   column (760; 840 beside the peek). D467 (rev.), D471: a section's name is a quiet label (12/700,
   muted, a little tracking), no count. D471's type scale, four sizes on the page: the lead 22/700, a
   title 15/600, every line and time 13, a label 12. 等结果
   D628: a task whose work was a merged PR and whose only remaining waits are timers leaves this section for 今天做完 when its hand-off settles; a timer that keeps coming back with the same words backs off, and says so once.
   D633: a loop or a wait ending is never a turn: with no turn running, a finished task is done (its
   report said done, or its PR merged/closed/let go) and an unfinished one goes back to where it stood
   (blocked/needs you), never 在做. The person's 结束任务 / keep_change stop is the same path. Anything
   Ducter holds about a PR or an issue (a task, a hand-off, a Keep's item, a wait) settles from the true
   state in `core/src/holdings.ts`; the person hears one quiet line for the batch, never one per item.
   When the settle line is the task's last word, its row and the opened task's head say it, not the
   report written while it still waited.
   D471: no time axis; each wait's time stands on its row's right edge, so the times read down one
   line. State is said by the small glyph, never a bar at the edge.
5. D467, D471: **one row shape** for every task, and **each section one clay sheet** (white, radius
   16, its ledge; the needs-you ledge when what is on it stopped or didn't work out) with its tasks as
   rows on hairlines (below); only the rail beside an opened task stays D244's rows.
6. D467: nothing beside the board. D287's day column (接下来, 现在, 今天回来的) said the column again
   and is gone; each wait's row says when it is back (D471).

### One place, laid out by the person (D1154)

*Who:* the developer who keeps three pieces of work open across repositories and goes back to them for days; the
person with two tasks, who opens one and closes it; the fresh user, who never learns a word for any of this.
*Felt before (the author):* 「还是觉得隔着一层很难受」, "I pressed the pin and nothing came", "I went into Focus and could not
get back". *What Focus was for (the author, 2026-12-25):* 「像 conductor 那样有自己的多项目，多 tab pane layout」. All of that stays.
**What goes is the mode:** the same task stood in three places (概览, 列表, 专注), and which one a press opened depended on where the person had been.

**The rule: the left is the person's map, and it never changes. The right is what they opened.**

1. **The sidebar is the same everywhere:** 找 / Find and 新任务 / New task; **全部任务 / All tasks** and **Auto**; **置顶 / Pinned** in the person's
   order; then what is under way and not pinned. Opening anything changes only what is lit.
2. **Pressing a task always opens that task,** in every list, on every device. It opens on its own, or in its group's layout if it has one.
3. **A group is a layout.** Its tasks, from any repositories, stand as tabs in one to three columns, as the person left them, on every
   device. A group's row opens the layout; ⌃1…⌃9 go to the first nine pinned things. No new word: 分组 / Group.
4. **Side by side starts from what is open,** with nothing set up first: drag a task from the sidebar to an edge or into the tabs, ⌘-click
   it, or ⌘\. Two tasks side by side become a group by themselves: pinned, named after what they share, said once with **撤销 / Undo**.
   One task alone has no row of tabs: nothing to learn until there are two.
5. **A tab is a whole task:** its words, its composer, its changes and files. A tab whose task is in another repository than its
   neighbours says which. A narrow window folds columns into tabs and never forgets the wide one.
6. **All tasks is one page** in D1152's rows. **按状态 / By state** or **按项目 / By project**, and **紧凑 / Compact** for one line each (what 列表 was
   for). The choice is kept.
7. **Nothing to go back out of.** The bar has no 概览, 列表, 专注. ⌘2 is All tasks; Esc closes what is in front, then goes there. A kept 列表 becomes All tasks, compact; a kept 专注 opens on
   the layout last in front.
8. **The phone:** Tasks is All tasks, the pinned things first as one row of tabs, **全部 / All** always the first of them. A group's layout is that row's tabs.

*Kept as they are:* `sidebar.json`'s pins and layouts, D1092's columns, tabs and drags, D1133's row. *Given up:* a view with only the
pinned things in the sidebar; folding the part under them does the same and is remembered. *Replaces* D1092 (1), (7), (8), D1106, D1121 (1)–(4) once built.
*Prototype:* `design/prototypes/one-place.html`.

**As built on the Mac** (`views/desk.go`, `deskmodel.go`, `deskpick.go`, `sidebar.go`, `onhandtable.go`; tests `desk_d1154_test.go`). The Mac and the web read and
write the same `sidebar.json`.

- *An opened task is the route.* With two tasks or more in its group, pinned or not, it draws the group's layout with that tab in front; else it stands alone.
  Back and Esc leave the layout, never walk its tabs.
- *The sidebar:* 全部任务 and Auto as two rows of one shape; 置顶, the groups with an open task, 进行中, 最近, the other groups, the projects (D1245). A pinned group's row has the two-column mark and its
  ⌃n, its tasks indented under it; its mark becomes the fold's chevron under the pointer, and folded it wears its most urgent task's mark. Auto is one row, not a part of
  the list, and the foot says only 做过的事 and 替你做过的. It stands beside a task from 960, as beside All tasks, and holds still while the page moves.
- *全部任务:* 按状态 / 按项目 and 紧凑 show from eight tasks, or once a choice is kept, so a person with a few sees neither. Compact keeps the three sections (and each group at work, D1245)
  at the usual order; another sort, or words in Find, is one run. By project never says the project again on a row, and folds three finished or more. A pinned
  group's **在全部任务里看** narrows the page to it; the crumb 全部任务 is the way back.
- *Side by side:* ⌘-click, **并排打开 / Open side by side** in a task's menu, a drag to the right edge or among the tabs, or ⌘\ and the bar's two-column
  button, which open a list with a find field, ↑↓ ⏎ and **新任务**. With three columns up, or under 800 of room, it joins as a tab; the mark on the edge says which.
  From another place ⌘\ first opens what was open last.
- *Said once, with Undo:* the group made, a task that joined, a task that left. Undo puts back the group it came from, its columns and the pins. Two tasks in one
  project take its name; else both names, **专注视图和配文章的图 / The Focus view and Pictures for the post**, each cut at a word where the two pass the
  home's 40 characters. The line stands in the middle of the room beside the sidebar.
- *A column says its task's name once,* on the tab. Under it stands one quiet line (state, agent, model), at one height in every column, then the words. Anywhere,
  the brief is left out when it is only the title again.
- *One needs-you set* (`waitsForYou`): the number in the sidebar and the sentence, the section in both arrangements and in Compact. A failure is in it only until it is
  looked at, and never where the home says who needs the person; then it stands with what ended, in its own mark.
- *Autos have no cards here.* They are on the Auto page (`standing-work.md` §0); one that asks still stands under 待你处理. The Auto row is there with none, too.
- *An opened task that waits says it once* (`waitblock.go`, the Mac; it takes the place of D279's watch card there): its title is what it waits for, its state when it is back;
  under them one muted line, each fact its own (when it looks again, how often, when it last looked, what it found), then **现在就去看一次 / Check now** and **不用再去看了 / Stop checking**.
  No ring, no track, and no wait line at the transcript's end. The day it gives up is in the line within a day of it, else in its tooltip with how many times it looked. How it checks
  unfolds from that line. A wait on a time alone is the title and the state only; one on an agent's limit keeps its own buttons and drops its ring and its second telling.
- *A group's card* wears the shared row marks for its parts (a wait is the clock). A part held in line keeps its dashed ring, a cancelled one its cross.
- *待你处理 has one shape, a row* (`askrow.go`), for a task's question, the partner's own, another partner's and an Auto's, in one sheet. Where the home recommends a Go
  that can be undone and the card is nothing but its question, the row answers it: that choice in its own words (cut at a word; a whole sentence is no button) with
  **回复… / Reply…** beside it, the field opening under the row. Every other ask (it sends, pays, fills, lets something in, shows files, has a third choice) has only
  **打开看看 / Open**: read first. The card's fields decide, never its words; the home recommends no Go that deletes or reaches people. Compact's one-line rows have no buttons.
  A question the conversation no longer draws opens whole where its row stood.
- *A carried row* stays faint in its place while its name follows under the pointer; Esc puts it back and closes nothing.
- *Keys:* ⌃1…⌃9 the first nine pinned things, ⌃Tab the tabs in a column, ⌘2 全部任务, ⌘1 the conversation. ⌘W on a task goes one step back; on 全部任务 it closes the window.
- *After the update:* nothing moves and nothing is said. A kept 列表 is Compact; a kept 专注 opens once on the layout last in front, and ⌘2 is All tasks from then on.

**As built on the web and the phone** (`desk.tsx`, `desk-model.ts`, `sidebar.tsx`, `onhand.tsx`, `ask-row.ts`; driven in a real browser by `one-place-d1154.test.ts`). The
same `sidebar.json`, words and order as the Mac; what is only the browser's:

- *A press is never lost.* What made a pinned task "sometimes do nothing" was the move itself: for half a second a view transition took every press. From task to task the
  page now changes at once and the new column fades in; a press during a move between levels ends the move and lands on what is under it (`pressThrough`, `nav.ts`).
- *Keys the browser keeps.* ⌘1 and ⌘2 reach the page in the installed app; a tab in a browser may keep them. ⌃1…⌃9 are the page's (Alt+1…9 off a Mac). ⌃Tab moves between a
  layout's columns, or a single column's tabs; browsers keep it for their own tabs, so ⌥⌘← → do the same.
- *Widths:* one column under 1040, two under 1500, three from there. Fewer than the kept ones fold into tabs, and the kept layout is not written. Under 1000 there
  is no sidebar: the pinned tabs, with 全部 / All held at the left, stand on All tasks and on every task, and ‹ 对话 / Conversation is above them.
- *The phone's groups:* pinned tasks and a pinned group's tasks are that one row. 这个任务 (⋯) puts a task into a group or takes it out; there is no drag.
- *A phone's first screen is the work.* The lit tab 全部 / All says where this is (the title is only spoken; with nothing pinned there are no tabs, and it is drawn). Under the
  sentence one quiet line: how the page is arranged as one button, **按状态 ⌄ / By state ⌄** (**按状态，紧凑** in Compact), its menu holding 按状态, 按项目, 紧凑 and its order, 筛选…, then the
  views; and Find's glyph at the right, the field opening in the line's place with 取消 / Cancel. A filter that is on keeps its own line. The first row of 待你处理 starts within 300 at 390.
  The same line stands beside the conversation. What the page is narrowed to leads it, and gives way to an ellipsis first.
- *Auto on a phone* is a place in the bar's menu, first after 任务 / Tasks, and stands at the foot of All tasks with 做过的事 and 替你做过的.
- *A group's bar* says 对话 / 全部任务 / its name from 720 of bar up, else ‹ 全部任务. A task alone has more in its bar: under 980 it is ‹ 全部任务 and the title.
- *One set of marks:* a group's card on All tasks and the Auto page's rows wear `RowMark`; a part held in line keeps its dashed ring, a cancelled one its cross. The part's number and the thread joining them stay.
- *An opened task* offers 放下 / Put down only in ⋯, and says its wait once, as the Mac does (`ui.md`, D279). Where no bar has the task's name (a phone, beside the conversation) the title
  stays the name, and what it waits for leads the block.
- *A tab in the hand* stays faint in its place while its name follows the pointer, as a row does. The chosen tab gives way to its neighbours down to 160.
- *An ask's row* (`answersInRow`): every field of a decision is placed as "row" or "read" (`ASK_FIELDS` in `open-asks.ts`), and a new one does not typecheck until it is. 「n 个都按默认」 /
  Go on all n defaults counts and answers the same set, in the conversation too. A written reply's row opens on its draft.

### A name for every task (D1226)

*Who:* the developer with fourteen tasks under way, half of them reviews of the other half; the consumer with a trip, a
letter and a doctor's visit; the fresh user, who meets a short line and learns nothing. *Felt before (the author,
2026-12-29):* every row starts the same and is cut before it says which one it is. *Felt after:* one glance.

**Two texts, two jobs.** The **title** is one whole line that says the work; it stays where there is room: the opened
task, its card, notifications, Past tasks. The **name** is what lists show: the thing first, nothing the other rows also
say, 8 Han characters or 18 letters asked for and 20 columns at most, because that is what the narrowest row holds whole
(measured: 124 to 133 points beside a time in the sidebar at 1000, 132 on a phone at 320). A narrow list
never shows both. **All tasks at its full width does, where a row has no news:** the title is its quiet second line, cut at a
word's end, because 「Slack 连接」 alone doesn't say what is being done and the room is there. News takes its place; a title that
says the same as the name, an Auto's round, the sidebar, the phone and Compact leave it out.

| The task | Its name | Its word |
|---|---|---|
| the person renamed it | theirs; nothing ever replaces it | as below |
| it reviews or tests another task's work (`task_open.checks`) | that work's, following every rename | **复审 / Review**, **实测 / Test**; from the second on **复审 2** |
| nobody said it is a check, but core's reading of the titles does | that work's where the titles say whose, else its own | the same words |
| one round of an Auto | the Auto's | **9:00 那轮 / 9:00 round**, another day by its date |
| the partner opened it | `task_open`'s `name`, changed with `task_retitle` | |
| any other door, or a task from before | one cheap call for up to 18 of one partner's tasks that have none (`task-names.ts`) | |
| none yet, or none that can be kept | the title | |

- **The word is recorded, or read, and the two weigh differently.** Whoever opens a review says which task's work it is about
  (`task_open.checks`); code checks that the task exists and is the same partner's. For the ones nobody recorded (every
  review on the first start, an Auto's, a hand-off's), the call that names a batch also answers `as` when a row's whole
  job is to check other work, and `of` when the titles say whose. Code takes `of` only for a row the call was shown, of the
  same partner, that is no check itself; two that could be it means no `of`, and the row keeps its own name with the word.
  What the opener recorded always wins. A review of a review is of the same work; what was recorded is followed only through
  what was recorded, so a reading never moves it.
- **A name the partner gave says nothing about whether it is a check**, so such a task is asked about too, once a title: only
  the word and the work, its name stays. The partner's own name stands over the one a reading would lend it, and keeps the word
  (「评审同事的 PR」 of work that is no task here is that PR's name with 复审). A later reading, of a new title, may take the word back.
- **A reading is for drawing lists, and nothing else may read it.** `TaskRole.read` marks one. No rule about who reviewed
  what, who may merge or approve, what is finished or whom to wake reads a role at all: those read their own records. The
  partner is told such a word comes from the title alone.
- **A review stands right under its work**, stepped in, in the sidebar's 进行中, groups, projects and 最近, and next to it in
  All tasks' 进行中, when both are there and the same Auto (or the person) carries both. Pinned rows stay in the person's order.
- **They move as one.** ⌥↑ and ⌥↓ on a work, or on a review under it, move the work with all its reviews, past another's whole
  block; dragging the work takes them along, also into another group or out of one. A review dragged by itself goes alone.
- **In the sidebar the word takes the time's place:** two short words fit beside a name, not three.
- **Code only guards** (`protocol/task-name.ts`): not empty, not cut, not too wide, no Han characters for a title that has
  none, and never the same as another under way: such a name is dropped and core asks once more with every name in sight (only if
  that answer repeats one too is it numbered, still inside the 20 columns). Quotes come off only as one pair around the whole:
  「继续」按钮 keeps its own. What a name means is the model's. `task_retitle` says when a name was not kept, and why.
- **Core's call** looks when a task opens or is taken up again, at a start and at a pin, 1.5 s later so tasks opened together go
  together; only for what is under way, pinned or still going, and for the work a review among them is about. **Each
  partner's tasks are asked about alone**, by the agent that partner uses, told only that partner's other rows; "taken" is
  also counted per partner. A name made from a title that changed meanwhile is dropped and asked for anew.
- **A failure waits, then tries again, for that partner only.** The first failed or cut answer ends its run, while the other
  partners' go on; its next tries come after 30 s, 2 and 10 minutes (as the gists' do), then with whatever opens or moves next.
  **Only an answer that could be read is a try:** a usage limit's own words, a cut turn or no JSON write nothing. A title three
  read answers gave no name for keeps it, counted in the Log (`none`) so a restart doesn't begin again; a new title does. The
  title stands meanwhile.
- **A name is asked for, never waited for.** `task_open` without one opens the task all the same (`TAKEN_WITHOUT`), and core
  names it.
- **It is found by both.** ⌘K, Find and @ look in the name and the title; ⌘K's row says the title under the name. In the terminal a name a work
  shares with its reviews means the work, and `ducter merge` and `ducter undo` pick among all tasks before they ask whether that one can
  be merged or undone, so they never fall to the review instead (what was only read from titles counts for nothing there); `ducter status` and the menu bar say the name too.
- `task_named` is an event of its own and does not count as the task moving. `TaskCard.title` is what it was, so an older app
  shows the title.

**Tested** (`packages/core/eval/names`, made-up tasks, haiku writes and haiku reads, a list cut at the width the sidebar has):
the reader is told which task a person wants and says the row, and every row it could be.

| The list | Right, of 54 | Rows that seemed possible | Of the 14 reviews and tests, right |
|---|---|---|---|
| titles, 26 columns (a row with no time) | 50 | 1.57 | 12 |
| titles, 20 columns (beside a time) | 43 | 2.33 | 7 |
| names from core's one call | 54 | 1.33 | 14 |
| names from `task_open`'s wording, what code refuses named by core's call | 54 | 1.26 | 14 |
| five other wordings, alone | 48 to 52 | 1.54 to 1.78 | 11 to 13 |

Two things decided the wording. A model naming one task sees only the others' names, so "not the product they share" left it in up to
10 names of 40; two examples of a title and its name took it out and kept every name inside the width. And it twice gave a
task another's name, which is why such a name is dropped and not numbered. Readers are models, one read per row and
condition: a few rows' difference between two wordings is noise, titles against names is not.

**Which rows only check other work** (`run.ts marks`, haiku, 13 lists of made-up titles three times each, no link recorded;
the last run is `results/marks.json`): of 144 reviews and tests 142 said so, all with the right word, those the partner had
already named among them; no work of 225 was called a check, also when its title speaks of tests and reviews. Where the work
could be told, it was the right one 81 times of 81; where it was not shown, or two could be it, none of 63 was guessed. Two
earlier runs, before named tasks were asked about too, told 128 and 126 of 132 and put 78 and 76 of 78 under the right work. What is
missed is mostly a test whose title also reads as work (「实测插件安装流程从零装起」): it keeps a plain name.

### One row, one budget (D1152)

*Who:* the developer with ten to thirty tasks, glancing for "what moved, what needs me"; the consumer with
three; the fresh user with one. *Felt before (the author, 2026-12-25):* 「有些乱、业余、反模式，不优雅」.
*Felt after:* calm; every row reads the same way, so the one that is different stands out.

**Why it was a mess (read in the code).** The board's card had over twenty optional pieces, each added by its
own decision with its own place and its own colour, and no limit on their sum. The sidebar, the List and the
row beside a conversation each drew the same facts in another way. So one task was a pie at the left and an
empty circle in the List, "20:19" at the left and "back at 20:34" on the right.

**The budget. A new fact takes another's place or stays in the opened task; it never adds a line.**

| | Holds | Never |
|---|---|---|
| **Mark** | one state, from one set of glyphs, the same in the sidebar, the Overview, the List and Focus | a second sign of the same state elsewhere in the row |
| **Line 1** | the name (D1226; the whole title in the tooltip), with all the room there is, and after it the one word that says what the task is to the work it is named by (复审, 实测); one time on the right edge | a face (unless the row belongs to a partner other than the one the person is with), a chip, a holder, a word like Merged floated after the title |
| **Line 2** | one sentence: what it is on, what it waits for, why it stopped, what came of it; with none of these, in the wide list, the whole title, muted (D1226). One line; two only for what needs the person or stopped | "Waiting for:" with a colon and quotation marks: the mark says it waits. zh 等 {what}, en Waiting for {what}, no quotation marks |
| **Facts** | at most **three**, on line 2's end where they fit, else on one line under it, in this order: the PR (one chip that says its state too, **#15773 Merged**), a count (**0 of 12 done**), the project or the computer when it is not the usual one | the group's own name again under its heading; a hand-off, "Try 2", jobs in the background, +/− lines, "A round every 45 minutes", By {agent} on {computer}: all in the opened task and in the row's tooltip |

- **A row is two lines, sometimes three. Every row of a sheet starts its text at one x and ends its time at another.**
- **A goal's marbles stand in the opened task only.** In a row a goal is its count.
- **Color says one thing.** The time on the right is always the muted ink, except in the needs-you ink on a row that
  needs the person. State colour lives in the mark alone (and in a failed or needs-you sentence).
- **The sidebar is for finding.** A second line only for what asks or why it stopped (D966's first rule, again).
  A waiting row shows no time there: its ring already says how long, and the title gets the room. A finished
  row keeps its time. One time never says two different things in two places.
- **The sentence at the top tells the truth in the person's terms:** "1 at work, 9 waiting. Nothing needs you.",
  never "10 on the way" over one moving row. A part that is none is not said.
- **The Overview has one Find.** With the sidebar in sight its Find anything (⌘K) is the one; the board's own
  field shows only where the sidebar doesn't. The List keeps its field, as a filter of its rows.
- **One left edge.** The sentence, the tools, the section heads and the sheets' text line up on two edges at most:
  the sheet's edge and the text's. Between a section's head and its sheet S2; between sections S5. A section with
  one group draws one head, never two.
- **The List's title is never squeezed.** Another holder of the PR leaves the title's cell. A cell with nothing to
  say is empty, never "Not in a project". A column earns its place when at least a third of the rows have
  something in it and they differ. A row is one line where it fits, two at most.
- **An Auto's rounds are one row** in the List, its latest round, with **{n} rounds / {n} 轮** opening the rest.
- **The bar.** New task and an update stand the same distance apart as any two controls. An update under way is a
  quiet fact in the bar (its glyph and word, no raised key), raised only when the person can press it to do something.

**As built on the Mac** (`views/rowsays.go`, one function for the overview, the list, the sidebar and Focus):
- Waiting wears one mark, a small clock. Its time is **back at 20:49** when a return is known, else how long it has waited (D1280): when it last changed is not when it is back.
- A task whose round is done and is still going (D1099) wears a ring with its centre lit, never the tick.
- Where the sentence is already the PR's own state (who it waits for, what failed), the chip is the number alone; else it says the state too.
- With nothing better to say than the mark does, a row at work has no sentence, only its facts; with no facts either it is one line. A tool step
  ("Ran a command") is never the sentence: only the task's own words are.
- A failed task never says "done": its report counts only when the report itself is of a failure, else the row says it stopped on an error.
- A return on another day is **back tomorrow 9:00**, without "at"; today it is **back at 15:04**.
- What a stopped task said last is its sentence, as it is, with no quotation marks.
- What the person can do stands on the sentence's line, the one to press last, ending on the times' edge; the time stays on the title's line, clear of it.
- Another partner's face stands at the title's end, so every title starts on one edge.
- The list is in the order of the marks: needs you, failed, stopped, at work, still going, waiting, between rounds, done.

**The head sentence** says what is on its way in its true parts, a zero left out: **1 at work, 6 waiting, 3 still going.** / **1 个在做，6 个等结果，3 个还在进行。** Still going waits for nothing, so it is never counted as waiting. What needs you is the second sentence, and starts its own line when it doesn't fit beside the first.

**As built on the web and phone** (`apps/web/src/row-says.ts`, drawn by `row.tsx`; the same rules as the Mac's, and these):
- A task waiting on its own PR's review says **Waiting for lina to review** and the number alone, however its wait was worded; only the table's PR column keeps the state beside it, under its own head.
- A row that asks says the question alone; the title already names the task.
- The list is a table from 860 of its own width. A column that doesn't fit beside the title (280) and the sentence (160) goes, the least telling first: agent, computer, project, then the PR. Narrower, a row is the title's line and the sentence's line; on a phone the title may take two, and the facts go under a sentence they would squeeze.
- Under 860, and for another day, a return is its time alone: **21:31**, **tomorrow 7:31**.

### The row (D467, D471)

Every task on the board is one row of its section's sheet, the sheet's full width, at least 60 high
(48 in D457's compact density), a hairline above it but the first; hover warms it within its sheet's ground (D529: never grey, never
a change of size or place), the row under the keys has the accent outline. D471's one grid: **the mark** (24), **the words**, **the time** on one
right edge (112 pt; 92 under 700), and, on a sheet whose rows carry an action (what stopped, what
didn't work out, a quiet wait, a limit with a hand-over), **one column for what to do** (252; 216, D529: two fixes and the ⋯ that joins them) so
every first button starts at one x, and its ⋯ stands last in that group (D529); elsewhere a hover's
actions come in beside the time (the Mac) or over it on the row's own fill (the web), faded in, pushing nothing. Beside the
conversation and on the phone (D471 rev., one hand, 390 to 430) a row stacks: the task first (up to
two lines), why under it (up to three), then a quiet line of where and when (the project, a computer
that isn't the usual, a PR it made, the time: each its own element, wrapping, never past the edge),
then the one fix the full width of the words at 44 high, other actions as text beside or under it. No
source chip in a row there and no ⋯ (a finished row leaves by its swipe). Never a tinted fill, never the agent's brand coin or the partner's face: who does it is a
detail, on hover and in the task.

| Part | What it shows |
|---|---|
| State mark | A 32-pt sunk round with a group part's glyph: a flag (needs you, stopped), D498's pebble (working: it beats once each time a step lands and rests between, dimmed after ten quiet minutes; research/216), Ongoing's drawn repeat (a task in rounds between rounds), the D279 ring filling toward its next look (waiting), a tick (a new result; quiet once seen), a cross (didn't work out) |
| Subject | The short title (15/600, D471: up to two lines; a title a source already cut is said to its last real word and never cut again; D508: past two lines cut at a word's end, the whole title then its tooltip, and no other tooltip; a seen result's recedes to soft ink), then where: its project when the board shows them all (never 其他 / Other), its computer when it isn't the one most tasks run on; each its own element. D661: another holder of the same PR is a fact on this row, each its own element (**作者：Mac 上的 Antigravity**, **复审：PR Babysitter**, **交给：…**), never a row of its own. +a −d and 草稿 PR / 已合并 at the end |
| Living line | What it is on now (D210's latest step or the agent's words, held by D425's dwell, up to two lines); what it waits for (D467 rev.: never the title's words again: then the report's first line, else its look); why it stopped (two lines, in the needs-you ink); what came of it. D661: when it is the report's words, the row says the person-language gist of the latest report (`gist`, one cheap-model line, D519's asker); until that exists the raw report is shown in the muted face behind **它说：… / It said: …**, never as Ducter speaking |
| Quiet (working) | D498: no progress line. After ten minutes with no step, under the living line, **上一步 {ago} / last step {ago}** in the quiet ink (a fact; the partner judges a stall, D481). The living line is D498's `saidOf`: this turn's latest line in a sentence (the agent's words, a step that said what it was for, or the unworded steps as one gist, **跑了 3 条命令，看了 2 个文件**), never a bare command; a failed step the task went past keeps the quiet ink. The client asks once for a working task's history |
| Outcome (done) | D467 (rev.): what it made, to open: a PR chip (GitHub's mark, **#1190**): D508: the PR Ducter watches for it first, else the report's evidence, the merge or draft PR, or `PR #n` in a repo task's result |
| Under its PR (D508) | A finished task whose PR is open is not done: its living line is where the PR stands (`pr-state.ts`), the phase in the state's ink and its facts each its own element: **在等 CI 跑完**, **CI 没过** (**没过的：{names}**), **在等评审** (**等 {who} 看**), **{who} 要求修改**, **和 {base} 有冲突**, **还是草稿**, **可以合了** (**{who} 通过了评审**), CI as **CI 过了 {n}/{m}** or **CI 都过了**; its mark the waiting ring at rest (ready: the flag); its right edge when it last moved. Ready stands in 待你处理 with **合并 PR / Merge PR** (D1159); every other open phase in 等结果; merged or closed in 今天做完 (**已合并** beside its +a −d). Never 合进 {base} or 开草稿 PR while a PR holds the branch |
| Right end | The heartbeat in words (**在做 12 分钟**: D498, this turn's time; a task in rounds **这一轮 7 分钟** or **下一轮 14:30**; **22:40 回来**, **14:10 做完**) or its one action: **接着做** and **放下** for what stopped, **再试一次** for what didn't work out, **现在看一次** for a quiet wait that looks; on hover, in a slot of its own inside the row (D508: never over the time, never past the sheet's edge), Pause, D454's × and ⋯ (D529: always laid out, faded in, Tab reaches them; on a row with its own action only its ⋯, last in that group); a branch with no PR has 合进 {base} and 开草稿 PR in that ⋯ |

A new result pops once the first time it is drawn (D313). A group (D360) is the same card with its
name at the head and a **track** of its parts under it (done, at work, needing you, didn't work, in
line); D498: a part at work has the board's pebble and its living line.

> D511 (built 2026-11-24, phases 1–3 of `standing-work.md` §11): helpers, routines and tasks in rounds are one object, 看守中 / Looking after (a Keep), with its own page; see `standing-work.md`. On hand's **看守中 / Looking after** takes the place of the two sections below when the home sends `OnHand.keeps` (every home from 0.1.34): each Keep one sheet, its tasks under it, what waits for the person in 待你处理 once with the Keep's name, a tap opening its page. What follows is kept for an older home's clients.

**一直在跑的 / Ongoing (D498, D427).** A task in rounds (the home's `rounds` on its card), at work on a
round or resting till the next, is a row here, never under 在做 or 等结果; one that asks or stopped stays
in 待你处理. Its mark between rounds is Ongoing's drawn repeat (at work, the pebble); beside its project
**每 {n} 一轮 / A round every {n}**; its line between rounds the last round's facts, each its own
element (health when it isn't on time, D427's words in the waiting ink; else a review's standing,
D394's **8 个请求在等你：3 个有新提交已复审，5 个没变**; else the round's own line); at its right
**这一轮 {n} / This round {n}** while a round runs, else **下一轮 {time} / Next round {time}** or
**暂停了 / Paused**. Its gestures stay on its opened task and the Ongoing tab.

**A helper (D507, D494; research/220).** Each helper that is on is its own clay sheet, never a row in a
section. *Who:* the heavy developer whose agents hand PRs on; the consumer who asked for something to keep an
eye on their PRs; the fresh user never meets it until they ask. Its **head**: its first letter on the sunken
pebble (the Settings tile: the literal mark kept, the raters' tray owed as art), its name (15/700), how it
reads at a glance (**还没收到任务 / Nothing handed over yet** with **你的 agent 在 Nowledge Mem 里搜这个名字，
就能把任务发给它**; **手头有 {n} 个**; **{n} 个在等你 / {n} waiting for you** in the needs-you ink, then **手头有
{n} 个**; its address's Settings words while not ready), **接：{about}** (two lines at most), and **这周接了 {n}
个** on the time edge; each its own element. A tap opens its row in Settings › Agent 通信. **Under it**, set in
by the mark's width (38 wide, 36 stacked; Mac 46) on the same sheet, the work it keeps, each the board's own row
(what waits for the person first): a task until it ends, and a finished one while its PR is open, its line
D508's (where the PR stands, "Under its PR" above: **评审中**, **可合并** with **合并 PR**, never 做完;
a PR ready to merge waits for the person, so the sheet stands in 待你处理); a merge or a close lets it go to 今天做完 with the helper's
name among its where-facts (as anywhere else it stands: beside an opened task, in Find, under a project lens).
**Where:** like a group (D360), at the head of 待你处理 when something on it waits for the person (the sheet on the
needs-you ledge), else under **你的帮手 / Your helpers** after 等结果. Both clients read the home's one model of
it (`OnHand.helpers`, `HelperWork`), which a helper's small app will read too.

### The peek (D467 rev.)

From 1280 (Mac pt, web px), a clay card 360 wide beside the list sits in on a task: D471: the one the
keys moved to on this board (a focus kept from a task opened before doesn't hold it), else the first
at work, else the first in the walk. Its mark, title (16/700, up to three lines) and where, its
heartbeat, the living line in full (a stuck task's reason, then **它最后说 / Its last words**: what it
reported, whole; D584: left out when it is only the state's own word, 在做 / 做完了, which the heartbeat
already says), **最近几步 / Latest steps** (D498: the last six lines of `saidOf`, newest last and in
ink; steps with no words of their own as one gist; a failed step quiet, with the small cross), a PR
chip when done, and **打开任务 / Open the task**. Arrows and j/k move it; Enter opens;
hovering a row doesn't move it. Round 4: its picture
from what exists: the phone view's last frame this device held (D248) under **上次看到的画面 / Last
seen**, and **看它用手机 / Watch the phone** or **查看浏览器 / Watch it browse** into the live views.
Owed: a live picture inside the peek (a second live stream per client).

### Folds

| Fold | What goes in | Line | Opens |
|---|---|---|---|
| Quiet waits | A waiting task that still looks on its own, whose card and looks haven't changed for 24 h (D467: one with nothing to bring it back has stopped and stands in 待你处理) | 还有 n 个，一天多没有动静 / n more, quiet for over a day | Tap (this session), Find, or 等结果 in the strip |
| Long waits (D1280) | Waiting for two days or more with no known end; never in the fold above. The oldest first, after the other waits, three in sight | 还有 n 个，也等了两天以上 / n more, waiting for over two days | Tap (this session), Find, or 等结果 in the strip |
| Seen results | Done today that isn't a new result, missed waits, ended calls | 还有 n 个，你都看过了 / n more you've seen | Tap (kept per device), Find, or 今天做完 in the strip |
| Yesterday (D467) | Finished before today, still in the home's day window | 还有 n 个是昨天做完的 / n more done yesterday | Tap (this session), Find; from one |

| Your to-dos (D357) | Open to-dos in the person's own apps beyond the three shown | 还有 n 个 / n more | Tap (this session), or a count in Settings › 待办来源 |

What needs you never folds. Folded cards are not in the keys' walk. D287: a fold folds from three;
one or two stay in sight under a quiet caption (**一天多没有动静 / Quiet for over a day**, **你看过的 /
Seen**).

D357, D467: after 今天做完, while a to-do source is on and something is open there, **GitHub 上标给你的 /
Assigned to you on GitHub** (a vault: **{vault} 里的待办**; several: **你的待办 / Your to-dos**) as a
quiet label like the sections'. Under it, with a sort (D359), **one sheet** of the board's shape, the
app's mark where a task has its state mark. D498: what is the person's own first, as its own row:
**{n} 个 PR 等你 review / {n} PRs wait for your review** with **去看看 / Take a look** (opens them in
place, behind 看看全部); then one offer in the partner's voice at a sane size (**里面有 236 个我能直接做，
先挑几个交给我吧。 / I can take 236 of them on now. Pick a few to start with.**; with none to hand over,
the first of the others) and **挑几个交给我 / Pick a few for me** (D385's sheet on the do list, the
first six ticked; never the whole pile in one press). Before a sort the card says **让{name}一个个看过，分出能交给它做的、要你定的、也许能关的。** with **理一理 / Sort them**;
while it sorts, **正在一个个看…** and its count. Under the card, **看看全部 {n} 个 / See all {n}**
(this session; **收起 / Hide**) opens the whole sort behind it: **the pile** (D359: the partner in
clay beside a stack whose height is the count's bucket, at most 88 wide, the count at heading size,
**今天替你清掉 n 个**, **在做 n 个** and **排着 n 个** apart, the sort's groups as rows with their one
button, **可以先放着的**, **还没细看的** and **已经在做的** as quiet rows, **{ago}理过** with **再理一遍**),
then at most three to-dos as cards of the board's shape, one to a row (a PR waiting for review, a
mention, a line due soon, the newest; each opens in its app and offers **交给{name}**, a review request
**在 GitHub 里打开**, a pre-read **我看过了** with its counts), then **还有 n 个 / n more** (opened in
place, Find, chips on a sunk track, pages of 30; `task-sources.md` §6). Without a sort (a vault,
several sources) the few cards and the fold stand without the summary. Nothing shows for someone with
no source, under a project's lens, with a filter on, or while finding. The source counts as something
on hand (the empty state doesn't show over it). Sheets and their Go: `task-sources.md` §9.

## 专注 / Focus (D1092)

*The separate view is superseded by "One place, laid out by the person" (D1154), built on the Mac; the web and the phone still have it. The columns, tabs, drags and what is
kept, below, are the layout a group opens as.*

Decided by the author on 2026-12-22. Built on the home: a group's columns (`SidebarView.layouts`, the
`layout` change, `focusCols` and `foldCols` in `protocol/src/sidebar.ts`) and a pinned group's working
copies kept. Built on the web and the phone (`apps/web/src/focus.tsx`, its pure part `focus-model.ts`)
and on the Mac (`views/focus.go`, `focusmodel.go`). The canvas: see `ui.md` "Prototype canvases".

*What the web's build settled:* a pinned group's row opens its desk from the overview too (an unpinned
group's head still narrows the board). In Focus the sidebar has no **+ 待办** (a to-do has no row there), and
only the desk in front lists its tasks under its row. The opened task stays the route, so a tab is a link,
and Back leaves the desk rather than walking its tabs. Esc and ⌘2 past Focus go to the conversation. With
the sidebar's room, Focus keeps it from 1000. A phone's Tasks opens on the board; 专注 or a pinned row
opens the desk. A finger scrolls the tabs; moving one takes a mouse or a pen for now.

*What the Mac's build settled:* ⌘2 rests on the last way of looking (on the web it goes on to the
conversation), ⌘1 comes back one at a time and then goes to the conversation. A task dropped on a pinned
group's row joins it. The workbench is in the tab's ⋯ (⌥⌘B) and opens as a sheet over its own column. A new
task beside a task pinned alone stands there at once, before the home has made the group of the two.

**Who, what they feel, how it starts.** The heavy developer keeps a few long-lived pieces of work (a
talk's slides, a post's draft, the team's maintenance), each a few agent sessions he returns to for
days. Before, 「找不着那些最重要的 session」: Pinned stood under 待你处理 and 进行中, the columns he
set beside a task were gone on another device, and a finished task receded. After, 专注 is his desk:
the pieces he pinned, laid out as he left them, each tab ready to type into. The consumer pins her trip
and talks to it there. The fresh user who opens it before a first pin reads **把常用的任务放在这里 / Keep the tasks
you return to here** over up to five tasks at hand, the one just open first (D1106), each with **置顶 / Pin** (D1099); the first pin says
once **你置顶的都在这里，按你摆的样子留着。/ What you pin stays here, laid out the way you leave it.**

**Two views, two jobs.** 概览 / Overview is Ducter's order by state: what is going on. 专注 / Focus is
the person's: only what they pinned, in their order; nothing in it moves by itself. 列表 / List stays
between them (D662). **The one choice between them stands in one place in every view (D1121):** at the whole
screen in the window's bar, in the trail where 任务 stood (对话 / 概览 列表 专注 / the desk or the task), whatever
the sidebar and the workbench do; on a phone, and in the pane beside the conversation, in a row of its own under
the bar that never scrolls away. Beside an opened task or an Auto's page nothing in it is chosen, and each goes
there. 专注 is offered from the first task, 列表 from eight; ⌘2 goes on to the next view and ⌘1 comes back; the
choice is kept per device, and Tasks opened again in 专注 shows the same control with the same ways out. Going from
one to another replaces the place in the history, so Back leaves Tasks. Under 960 on the Mac an opened task's bar
has room for 任务 alone, which goes to where the three stand.

**The sidebar in Focus** shows only 置顶 / Pinned, in the person's drag order, under the counts door
(**{n} 个待你处理**, ⌘J). A row there opens there: a project, or a group with no task in it, has none (D1137). A pinned group opens as its layout; a pinned task, as one column.

**A pinned group is a layout.** Up to three columns at D685's widths (three from 1500, two from 1040,
one below); each column is a row of tabs over one task's head, transcript and composer. The layout is
the group's and is kept on the home, so the Mac, the web and the phone open the same one. A group's
first open lays out one column per task the width allows and the rest as tabs in the last column, in
the group's order. Which tab is in front is each device's own. When the window narrows, columns fold into the last one's tabs in order and come back
when it widens.

**Tabs.** A tab is the task's short subject (cut at a word's end) and its state mark: the pebble while
it works, the needs-you dot (and ink) when it asks, a tick when done; the chosen tab carries the raised
ledge (D296's knob). A drag moves a tab within a column, to another, or to a column's edge for a new
column. **＋** after a column's tabs opens a new task in the group as a tab there, with the group's last
place, branch and agent (D679), composer first. A tab is never closed away from its group:
**移出分组 / Remove from group** in the tab's ⋯ takes the task out (Undo in the toast). A task added
to a layout from anywhere (⌘-click in the sidebar, a drag) joins the group; a second task added beside a
pinned single task makes a group of the two, named from the first, with D966's Undo line.

**Typing continues the same session.** Each tab's composer is there whatever the task's state: finished,
stopped, weeks old. The words resume its agent session (the runner resumes by the native session id,
else a new session from the brief and saved progress), with no Continue press first; a dropped task's
composer says so and offers 撤销取消 / Undo cancel. A pending ask docks over that tab's composer (D152).

**The words in full.** A column opens at its end: the agent's last replies in full in D949's rows, the
steps folded; D966's 现在 / 经过 stays one press up.

**Nothing pinned is taken away.** A pinned task, and every task in a pinned group, never recedes or
folds in Focus and keeps its working copy (`tidy.md` keep **pinned**).

**The phone** has one column and no sidebar, so its one scrolling row under the head holds everything
pinned (D1133): each pinned task a tab, a pinned group's tabs together between hairlines, a swipe on the
transcript stepping to the next. At the row's end **全部 {n} / All {n}** stays in reach and opens the whole
list with each task's state, then a new task and taking the one in front out.

**Phase 2.** Pinning one of the person's own outside sessions (D299: it becomes a task continuing that
session, then stands in Focus); the partner laying out Focus by words (a partner-tool change, D175).

## Groups (D360)

D471: a group draws only the parts whose tasks are on the board (one removed or gone is no row: on
the author's board it drew a lone order number); with one part left it is that task's own row.
D1257: a group the person made or named keeps its heading while anything in it is open, with one row
too (no number, no track), and counts the open checks folded under its work on its last line (2 个复审，1 个实测 / 2 reviews, 1 test), one tap away.
A group holds twelve works; reviews and tests of them don't count. What doesn't fit changes nothing and is said
(「一个分组放不下这么多任务，没有改动。」).
D535: a hand-over's group (D385) stands by one rule on every client (`handGroupStand` in
`packages/protocol`, its Go port `HandStand`, one fixture): its plan or review waiting for the person in
待你处理 as its card; with tasks on the board, by its most urgent one; with only parts held in line, in 在做,
each part saying where it waits; with nothing on the board and nothing in line, nowhere.

Several tasks that are one piece of work (登录页重做 in three tasks) stand as **one card** in the state
section of their most urgent part; a stopped line stands in 待你处理 and counts as one thing that needs
you. The partner makes a group when the person says "把这几件放一起" (`task_group`), and Ducter makes one to hold a task that follows another (below), named
after the first until the person names it. One goal told in steps is one task (D1250; before, it opened a task per part in line). What is held goes where the one before it goes
(moved, taken out), so it is never alone or unseen, and only a real done starts it; on the web the selection bar offers **放进一个分组 / Put in a group**.
Nothing is filed by hand first. A group shows from two parts; counts stay per task; while finding,
and in the rail beside an opened task, its tasks are rows of their own.

The card (D430: no counter noun, no 件 and no "part"): the group's name (display face 15/800), beads one
per part and, only while something is done and something is left, the conversation's count **好了 {k}
个，还有 {m} 个 / {k} done, {m} to go** (a part that didn't work out counts in neither; the beads say the
rest); its menu (⋯ on the web, right-click on the Mac: **改名**, **改成同时做 / 改成一个做完接下一个**,
**取消分组（任务都留着）**); then the parts on a thread, each with a quiet order number (not spoken),
its mark (a tick, three working bars, a flag, a ring, a cross, a dashed ring for **排着**), its name and
its right-hand words (the card's heartbeat words). A part's name is the person's own words when it
does one line of their message (D426), else its task's title. A part that needs you shows its question
inside the card. More than three parts fold to what is live and the next in line (**还有 {n} 个 / {n}
more**). Under the parts: **一个做完接下一个 / One after another** (or **同时做**) while something is
held; a stopped line instead names the parts by their words: **「{ended}」没做成，「{next}」在等你决定。**
(several waiting: **「{ended}」没做成，后面的都在等你决定。**; **放下了** for one put down) with **再试一次 /
Try it again**, **不管它，往下做 / Skip it, go on** and **后面的不做了 / Drop the rest**. A held part offers
**提前** on hover.

The line (core `task-groups.ts`): a task said to follow another (`task_open` `after`: that one's title or
id; "后端让 codex 写，前端让 claude 写") is held by the home (no task, no agent), wherever each works, and opens
when that one is really done, from its unmerged branch when they share a repository, its brief led by
what that one reported. When that one fails, is put down or is gone, the held one asks; when it is
opened again as another task, the held one follows the new one. The person's words drop a held task,
start it now or add to it (`task_send` on its id). Its computer away: **「{title}」还没开始：{computer} 连不上。它先排着，那台电脑回来就开始。 /
“{title}” hasn't started: {computer} can't be reached. It's held, and starts when that computer is back.** Ducter's own line for one held: **好，先排着：{title} / Lined up: {title}**. A hand-over's parts (D385) run in line by folder. Everything else runs side by side. Research and words: research/133.

D426: when one message asks for several things, the same work has three views and one state: the
lines under the person's message in the conversation (their words, a mark, a note;
`conversation.md` §Several things in one message), the group's card here when it took more than one
task, and the opened task, which shows its own lines under its head. Who does each line is named here
and in the opened task, never in the conversation (a hover on the Mac only).

D285: under the sections, On hand's last line leads on: **一直在跑的 n 个 ›** (when something keeps
going on its own) and **做过的事 ›**, where every finished task stays, findable and marked
(`past.md`). D315: the line wraps, so nothing is clipped from 900 to 1280. A Find that matches
nothing here offers **在做过的事里找「{q}」**.

## Taking a finished card off (D454)

A card whose task is done or didn't work out, and a group none of whose parts is still at work, can
always leave On hand: **×** in its corner on hover (a pointer), a swipe to the left (touch, the card
follows the finger and slides out past 96), and **⋯** with what fits it: **再试一次 / Try again** and
**看看为什么 / See why** (the task at its failure) for one that didn't work out, **打开 / Open** for one
that is done, **移走 / Remove** for both. A group's ⋯ adds them to its own menu (rename, shape,
dissolve); 再试一次 there sends each part that didn't work back to work. Removed, it leaves On hand on
every device (core `onhand-away.ts`, `<dataDir>/onhand-away.json`, the frame `onhand_away`) and stays in
做过的事 / Past tasks (nothing is deleted; Past keeps its own **接着做 / Continue**); the toast says
**移走了「{name}」，做过的事里还找得到** with **撤销 / Undo**. A removed task that goes back to work comes
back by itself, with its group; what waited in line after a stopped part is dropped with the group.
The × is quiet ink, never the failed red: removing isn't a loss. *Why:* the author on 0.1.8 had a
group card (通用设置, Macbook Pro M3, **1 ✕ 通用设置 没成**) in 今天做完 that stayed, with no way to clear it; a card the
person can't clear is noise that never ends (D36 好用, 放心).

## A row (the rail beside an opened task) (superseded by D966)

Beside an opened task the left is the same sidebar as on the overview, and a row is one line (see
the sidebar above); an Auto is one row there, never its rounds (built first, phase (a)). A row
still opens what it names (D542): an Auto's row opens its page; a task opens at its conversation,
never at another task's workbench page (`workbench.md`); on a touch screen a tap anywhere on a row
opens the row. The old two-line row and its line-two sources are in the decisions log under D966's
Superseded.

## Navigation: where things live and how you move (D535)

Three zoom levels, one header shape at each (D262, D270), one way back. The Mac at 1000, 1150 and
1400 and the web at 1400, 1000 and on a phone follow the same table.

| Level | Where it lives | In | Out | The header says |
|---|---|---|---|---|
| **The conversation** | The window's default; with two or more partners the list of them at its left (a phone: the level above it) | ⌘1, 对话 in any breadcrumb, Esc from On hand | the places' marks, a count's door, a task's line | the partner's face and name, then its counts (「n 个待你处理」 its own door, the rest a link to On hand) |
| **任务 / Tasks** (on the Mac **全部任务 / All tasks**, D1154) | The overview: the partner's line, 待你处理, 在做, 等结果, 看守中, 今天做完; the project column from 1100 (a row of names narrower) | ⌘2, the places' On hand mark, the counts line, a count's door, 任务 in a breadcrumb | 对话, Esc, a row or a sheet | 对话 / 任务 (Mac and web whole screen); beside the conversation its own name; on a phone ‹ 对话 |
| **A Keep's page** | In On hand's place; the other Keeps as one list at its left from 1100 (Mac) or at the whole screen (web), under the shared section head, the open one the knob | its sheet on On hand, the rail, a deep link (its card in the conversation, Settings' helper row, ⌘K, a push, `#keep=`) | the breadcrumb's 任务, Esc, ‹ 任务 | 对话 / 任务 / {the Keep} at every width (web beside the conversation and phone: ‹ 任务); never a back link inside the page or its column |
| **An opened task** | Its own page; beside it On hand's rail where there is room (D244) | a row, a card's 打开任务, ⌘O / ⌘K, a door's item opened, a push | 任务 or 对话 in the breadcrumb, Esc (back where it was opened from, D244) | 对话 / 任务 / {the task} (web beside the conversation: ‹ 任务; a phone ‹ 对话) |

**What persists between visits.** On hand always opens on its overview: a Keep's page lives only while
On hand is shown, and leaving On hand closes it (a deep link opens it straight). The project lens is
kept per device (D261). Find, the 待你处理 filter and the selection are let go on Esc and when a count's
door opens. The conversation keeps its place (D254) and each partner its own. An opened task keeps
its draft and the rail its lens.

**Every count leads to its items.** The person's one count (D517) is a door wherever it shows: the
conversation's 「n 个待你处理」, a partner's pebble in the list (and that partner's row while shown), the
mini window's count and the line pinned over the composer, **有 n 个待你处理 ›**, while something it
counts is out of view. A tap opens the next item in 待你处理's order (a stopped line, the partner's own
questions, another partner's, then the tasks): the partner's own question in the conversation,
scrolled to with a needs-you wash that deepens once; anything else On hand's overview with the item
focused, scrolled to the middle, its tint or edge deepening once (Reduce Motion: the colour only).
The next tap steps on; after the last, the first. The Dock badge and the menu bar's count open the
window; the menu bar's own list names each item. On hand's head line is a sentence, not a door: 待你处理
under it is the list.

**The breadcrumb is the one way back.** Every crumb but the last goes there and is a button; the last
is the place, in full ink, never a button (D270). Esc goes up exactly one level (a Keep's page to the
overview, the overview to the conversation, a task to where it came from). No page draws its own
back link where the header already has one.

## The opened task

A waiting task's headline is the row's waiting line, never its title again; under it one line, when
it looks again and since when it has been quiet. The rest is D152/D210's transcript.

D544: a task in rounds (a Keep's, or one of its own) keeps who it is while it is read. Once its head
is out of view (it opens at its end, so at once), a slim clay line under the bar says the Keep's
lantern, **看守中**, what waits for the person, **下一轮 18:49** (live) or **本轮进行中**, and **第 302
轮**, each its own element; a tap opens the Keep's page (or, without a Keep, goes back to the head).
Ordinary tasks get nothing. Rounds that changed nothing (from their structured outcome: a done or
progress-only round, nothing said to it, no PR marked `changed`) fold into one row, **又看过 9 次，都没有变化，
13:15 到 17:45**, that opens on a click; the latest round stays.

Beside the conversation (D544) On hand takes the phone's grid: the partner and its lead in the first
row (the face 56, the lead `lg`), Find on the pane's left edge at its width, a section's name and an
ask on the rows' inner edge (16), an ask's question at `lg`, a row's mark on its title's first line.

## Review 2026-11-17 (D315)

The author on 0.0.65 (Mac, 1280 and narrower), on their own evening: 「这个 on hands 各种细节、wording、
设计、flow 达到我们的情绪价值、设计性格、质感、水准和流畅要求了么 … 风格化似乎都不如我们在 readme 里的
老截图」, and the locator's focus mark 「处理的不够好」. Seen on the test renderer against the
author's evening as a seed (`demo-onhand.ts` `DEMO_STATE=author`), at 900, 1280 and 1600, zh and
en, light and dark; before and after in `.shots/d315/` (`mac-before-author-*`, `mac-after-author-*`,
`web-before-*`, `web-after-*`, `before-locator/`, `after-locator/`).

### Element by element (before)

| Element | Heavy developer | Consumer | Fresh user | What was wrong |
|---|---|---|---|---|
| The head sentence 「现在没有待你处理的。4 个等结果：最早 9:06 回来，2 个一天多没有动静；今天做完 1 个。」 | reads it once, then skips it: the strip says the same numbers | a paragraph to parse before a glance | long, bold, and the first thing; feels like a status report, not a partner | Hierarchy: a 40-character bold sentence is the loudest thing on the page and says nothing the strip and sections don't. Redundancy: every count three times (sentence, strip, section head). Wording: a report, not the partner's voice. |
| The strip 「0 待你处理 0 在做 4 等结果 1 今天做完」 | the zeros are noise to skip | "0 待你处理" in faint grey reads as disabled, or as something missing | four labels to learn on day one | Zero states drawn as faint cells take half the track; with one state there the strip filters nothing. |
| 等结果 cards | good: coin, title, ring, time | 放心: says when it's back | clear | The title cut at one line ("你能帮我准备好能 review nowledge-co 这…") lost the part that says what it is. Two cards side by side of different heights. |
| 一天多没有动静 rows | "is anything stuck?" with no way to act from here | grey rows read as broken, or as hers to fix, with no next step | doesn't know what to do | A different language from the cards above (flat rows, receded ink), no action: the board raised a worry and offered nothing. |
| 「Hetzner Server」 on every row and card | noise: every task runs there | a word they don't know repeated | same | Where was said for every task, though it only matters when it differs. 其他 / Other said on every errand says nothing. |
| 今天做完 as a plain row | fine | the good news looks the same as the stale | — | Mixed card and row styles for the same kind of thing. |
| Section names 「等结果 4」 (12/600 muted) | fine | hard to find the parts of the page | the page has no landmarks | Hierarchy inverted: the sentence shouts, the sections whisper. |
| The links 「做过的事 › 替你做过的 › 一直在跑的 1 个 ›」 | — | — | — | At narrower widths (0.0.64) the right ones were clipped: the row didn't wrap. |
| 接下来 / Next line at 900 | — | — | — | Said 「今天 20:41」 for both waits: the end of the watch, not the next look the cards say (9:11, 9:26). The same fact disagreed on one screen. |
| The locator's focus | in a long task, a dark stack where the eye lands | reads as a broken scrollbar | — | The ticks in view turned to ink at 75% and grew 2 pt on a dense rail (8-pt pitch): stacked dark bars over a faint clay pill. |
| The rail's first row | — | a cloud-like icon nobody can name | — | A wait's raised bubble (its glyph on a cloud) drawn beside the face in a 300-wide rail. |
| The default line in the conversation | — | 「我就等你登录后继续。，之后还能改回来。」 | — | The Go label's own full stop doubled the sentence's comma. |

### What the README shots had that the board lost

- **Typography with a hierarchy.** Section names were bold display headings at about 20 ("Needs you
  1", "Working 2") with the count in muted figures beside them; card titles bold and allowed two
  lines; the page had landmarks. 0.0.65 inverted it: the sentence at 18/600 shouted, sections at
  12/600 muted whispered, titles cut at one line.
- **One object language.** Everything was a white card on its clay ledge, one radius, one shadow;
  nothing was a grey line. 0.0.65 mixed cards, flat rows and receded ink.
- **Composition with air.** Fewer, larger things; each column or section started with its heading;
  a short top band (one line) instead of a paragraph.
- **Colour that means something.** The peach decision card, the orange clock coins, green ticks;
  zeros never drawn. 0.0.65 drew greyed zeros as the second thing on the page.
- **Depth.** Cards stood on a 2-pt ledge with a soft drop; 0.0.65 kept that for live cards only.
- The partner's clay figure on the task page (the done face holding its phone) gave the old shots
  their warmth; 0.0.65's head already has the figure: what it lacked was a short line beside it.

### Against the north star (D36)

| | Before | After (D315) |
|---|---|---|
| 好用 easy | the facts were there, said three times | one line, one strip of what is there, sections as landmarks |
| 顺滑 smooth | a worry (quiet waits) with no next step | Check now / Continue / Put down right on the card |
| 赏心悦目 delightful | flat grey rows under cards; inverted type | one card language, display headings, titles that keep their end |
| 放心 trustworthy | two times for the same wait (9:11 and 20:41) | every time is the next look; the line, the cards and Next agree |
| 惊喜 surprising | — | the partner speaks: 「没有要你定的，我在做。」 |

### Decided (D315), built on the Mac and the web

The line, the strip of what is there, display headings, one card language with low cards (since D467 one card shape) and their
calm actions, titles in two lines and cards of one height, where said only when it differs, the
forecast line only while something needs you and with next-look times, the links wrapping, the
rail row without the wait bubble, the locator's calm lens, the default line's one mark, and the
web's cheer swelling from rest (D313's todo).

### Proposed, not built

- The conversation's header says 「1 个待你处理　在做 2 个」: two word orders side by side. One order
  (「1 个待你处理　2 个在做」) needs the header keys on both clients and their tests.
- 今天做完's section counts the rows (a done only claimed included) while the strip counts D310's
  Done today: one task can show 「今天做完 1」 over a strip without it. Either the section says its
  claimed ones apart, or D310 counts what is listed.
- A demo with two computers, so the shots show where on the one card that runs elsewhere.
- Test with the author first, then a consumer who has never heard "agent" (research/95's next step).

## Review 2026-11-22 (D467)

The author on 0.1.10 (Mac, about 1400 wide): 「怪怪的」. Six card shapes at two widths, the finished
work loudest and the one stopped task a grey row under a head that said 没有要你定的, the day column
saying the column again, the agent's logo and the partner's face on every result, yesterday inside
今天做完 under a strip that counted 1, and GitHub's triage as a second app whose rows made 553 of 555.
The diagnosis, five layouts against a rubric and what was built are D467's. Seen against
`apps/web/demo-d467.ts` (the author's screen as a demo core) at 1000 and 1400, zh and en, light and
dark, Mac and web, before and after: `.shots/d467/`. Round 2 (D467 rev.), on the author's "better, not
yet at the bar": the partner's brief in place of the line and the strip, no counts on the sections,
the trail, the group's track and the waits' time axis, results as PR chips, the source as one offer,
the peek; `{mac,web}-r2-…` and the frame sequences `{mac,web}-r2-motion-01..06`.

## At the source

A task's `wait_for` is refused when its reason reads as notes (`shorthand` in `core/src/work.ts`)
or its check only reads the clock (`clockCheck`). The reason is shown to the person as written.

## The things behind the tasks (D1259)

`OnHand.things` is what the person asked for, over the tasks that do it: per thing its tasks, how it
stands, what is at work on it, its open questions, its pull requests with failed checks and who is on
them, and the counts: cards, but what needs the person is counted by the question, as the list and 下一个 / Next do. Each card's `thing` says which one it belongs to. Core works it out from
records (`core/src/things.ts`, whose head lists each link and what is none); a client never does.
Missing means an older home, never "nothing on hand". Nothing is drawn by it yet.

- **A join that could hide something they asked for** stands alone until the cheap model has read the titles
  twice and both times called it a part (`thing-ask.ts`). So a card may join another moments after it came:
  a client holds it where it is while somebody looks. **单独放 / Show on its own** (`thing_apart`) stands over
  everything.
- **What it waits for** (`wait`): the newest wait's own words, short (`wait-words.ts`, once per wording), else
  the last report's (`gists.ts`, in the call that writes its line); at most 24 columns, with the pull request
  and the check apart. A wait for the person is never shown as one: the task needs them (`truthOf`, D1289, so the
  list, 下一个 / Next, the counts, the things and the land all have it), it is told to
  ask (`next-step.ts`), or, when they said to leave it, 你说过先放着.
- **A long question** (`asks[].short`): its own whole sentences, word for word (`short.ts` guards them), only for
  reading; a yes that goes out, pays or can't be undone opens the whole.
- **What it needs of them** (`asks[].act`, no decision yet): a bare action after 要你 / Needs you to. A rewrite, so it only
  opens the task. **What it does now** (`doing`): from a progress report, or not said at all.
- **What they gave an Auto** is a card of its own with `via`: 交给了 {Auto} / Given to {Auto}.
- **Since they last looked** (`back`, `things-back.ts`): one time per person, across devices. A client says
  `things_look` when the page comes in front of them and when it leaves.
- **Names** (`thing-names.ts`): only one that says nothing is replaced, once; `was` keeps the old ones.

**Where a thing stands (D1287, its order by D1290).** `ThingView.place` is the one answer for the list and the land: its group
as the sidebar shows it (the person's own first, else the one of the big work it belongs to), that big work, the Auto that took
it, else its repository (its folder's, else its pull request's). An Auto's own work stands inside that Auto's
card, whatever the person answers or tells it there; only a request of their own, or their putting it in a group
(放进分组… / Put in a group…, on the thing's main task), takes it out, and it stays out.

**Sorting a heap (planned, not built).** Naming one thing gives a name; only a heap seen whole gives headings (one real board:
17 things read by themselves made 13 headings, the 16 of one repository read together made 4). So a heap is sorted, never a thing:
- only over eight open things of one repository with no heading and no group of the person's;
- read twice, in two different orders. Only what stands together both times gets a heading, two things or more; when the two
  readings call it differently, three or more, by the first name. Everything else stands apart, and that is a good answer;
- at most six headings, each a plain noun for a part of the person's world, never a step of the work, a number, a
  repository or the product they all share;
- what has a heading keeps it. No later reading moves it; the person does, with 放进分组… / Put in a group…, which stands over all;
- one that comes later joins a heading that is there or stands apart, and never makes one;
- what is left is sorted again only when it is over eight again.

Its place in the order is after the person's group and before the repository. To measure first: the two orders, on a real board
and on everyday ones (home, a trip, a small shop, zh and en), and on one where nothing belongs together and no heading may come.

## 列表 / List (D662, private research, 2026-11-27 §3.5; D702: the one toolbar, the filter-on head, adaptive columns, one PR fact, the keys behind ?, the places in the rail)

**Who.** The heavy multi-agent developer: 20 to 100 tasks over four to six repositories, three
computers and four or more agents, helpers and loops running overnight. The consumer with 3 to 8
tasks never sees it; the fresh user has 1 or 2.

**Felt before / after.** Before: 吃力 — scanning 22 cards with no way to say "all of these, end",
and the same PR or project read three ways. After: 好用 — one dense row per task, one key to end
ten finished things, and the confirmation says exactly what will and won't happen.

*Since D1154 on the Mac this table is 全部任务's 紧凑 / Compact, chosen beside 按状态 / 按项目; the web still offers it as a view, as below.*

**How it starts.** Nothing to set up. From eight tasks on, the board's head offers **概览 / Overview**
and **列表 / List** (the segmented choice in the bar, D1121); ⌘2 on the board goes on to List, ⌘1 in the
List comes back to Overview (on Overview ⌘1 is still the conversation). The choice is kept per
device and is never made by itself.

**The table.** One row per task (a card shown under another holder's PR is not a second row,
D661), 40 tall, a shared control (`tableRow` / `TableRow`): the state's drawn glyph (D661's state;
a failure in the done tier), the title (13/600, up to two lines), then in 12: project, computer,
AI agent, age (the state's own time), last step (the gist; before it, the task's own words muted
behind 它说 / It said, up to two lines), and one PR cell (`prCell` / `PrCell`): the PR's drawn
mark, `#n`, and where it stands in a word or two (**检查 2/3**, **已合并**, **可合并**). The
columns earn their place (D702): project, computer and agent are drawn only while the rows
differ; when every row is the same project, computer or agent its column steps out, and the title
and the last step take the room. A header row is drawn from four rows on; four labels over one row
are noise. Under 760 wide the computer and agent columns step out; a phone shows a two-line row
(the title, then the glyph, project, age and last step as separate facts). The list has no peek
beside it: the row is the peek, and the table takes the board's width up to 1060.

**One filter, one head (D702).** The toolbar is one line: **筛选 / Filter** (its label carries
the count, **筛选 1 / Filter 1**, when anything is on), **视图 / Views** when there are views, then
the sort in two quiet words at the far right (**要紧 / Urgent**, **最近 / Recent**, **最久 /
Oldest**), the way of looking, and Find. A menu opener's drawn chevron points down at every width
(a menu that opens in place, D421); a link that goes somewhere keeps the right chevron. 来自 / From
is one dimension of the filter, never a row of
chips of its own; its menu is two steps (a dimension, then its values) rather than a wall of rows.
When a filter is on, `filterLine` / `FilterLine` stands at the head of the list: one sunken clay
band with every active fact, the shown/total count **1 / 9**, then **清除筛选 / Clear filters** and
**存成视图 / Save as view** (only then). The partner's line above it speaks of the filtered set while
a filter is on — **筛选后 n 个，m 个待你处理。 / n after filtering, m need you.** (for one: **筛选后 n 个，1 个待你处理。 / n after filtering, 1 needs you.**), **筛选后 n 个，
没有待你处理的。 / n after filtering, nothing needs you.**, or **筛选后没有任务。 / Nothing after
filtering.** — and returns to the board's line when it clears. The line counts only **needs-you**
tasks: a stopped row (a wait that said nothing, D467/D661) is its own state, never a need. The table
draws it as its own grey ⊗ with a muted title, never the orange needs !. The filter is offered by the
unfiltered board, so it never throws the person back to Overview. **存成视图 / Save as view** keeps the filter, the sort and the
mode with a name on the home (`views.json`, the `view_save` frame), so every device has it; it is
listed under the projects as **视图 / Views**, after the three built-ins, each shown only while it
has rows: **今天要我看的 / Needs me today**, **跑了很久的 / Running long** (working or in rounds
for over six hours), **PR 在等 / PRs waiting**. Under eight tasks there are no views either.

**Many at once.** x picks a row, ⌘-click picks, ⇧-click and ⇧↑↓ extend, ⌘A picks every row the
filter shows. A picked set raises the selection bar (`selectionBar` / `SelectionBar`) at the
board's foot: **已选 n 个 / n selected**, then **结束 / End**, **暂停 / Pause**, **接着做 /
Continue**, **换到… / Move to…**, **换人做… / Reassign…**, **放下 / Put down** (each only when it
fits one of the picked), and **取消选择 / Deselect**. A press (or e, p, m, a, ⌘⌫) never acts: it
raises the one ask in the bar that names the count and what is skipped — 「8 个里 2 个正在做，会做完
这一轮再停。」 / "Of 8, 2 are working; they stop when this round ends." — with **就这样 / Do it**
and **先不 / Not now**. Core runs each task through its own path (`work.endTask`, the runner's
interrupt, reopen and drop, the loadout switch), logs one `task_bulk` record for the gesture, and
answers once; the toast says what was done with **撤销 / Undo** for ten seconds. A working task
is never cut mid-turn: its end is queued and lands when its turn ends (Undo cancels it). A Keep
that owns an ended task stops with it, on the same clock.

**Keys (D702).** j/k or ↑↓ move, ⏎ opens, Esc lets go (the ask, then the selection, then the
filter, then Find), x picks, ⇧ extends, ⌘A picks all, / finds, f the filter control (web), g p the
row's project, g s its state, e ends, p pauses, m moves, a reassigns, ⌘⌫ puts down, ? opens 键盘 /
Keyboard. They are listed in the one keyboard sheet (`keysSheet` / `KeysSheet`) under **在列表里 /
In the list**, first when the sheet is opened from the list; ⌘⌫ is written 「⌘ 退格」 / "⌘ Delete"
(⌫ is not a glyph a phone draws as text, D211). The list's foot holds at most one quiet line,
**按 ? 看快捷键 / Press ? for shortcuts**, and only after the keyboard has been used here. A row's
own right-click (Control-click) opens the one clay menu with the actions that fit it and their keys
at the end of each row. On a phone a held row starts picking and there is no standing 选择 /
Select button; the bar appears once something is picked. ⌘/Ctrl-click and x stay a desktop's.

**The rail (D702).** The rail says the same number as the list: with a filter on, **全部 / All**
is **1 / 9** and each project its shown count, never its unfiltered total. A project row names one
computer, then **+N** when it lives on more than one; the whole list is its tooltip and spoken
name. The heading **视图 / Views** is drawn only from two views on; one view is a row. The places
— **看守中 n 个 / Looking after n**, **做过的事 / Past tasks**, **替你做过的 / Done for you** — live
at the rail's foot, under a hairline and on the rail's own content edge, not as three floating
links under the list; a phone keeps one quiet line.

**The List stands on its own (D676, research/247 §5).** Five leftovers of D662, closed:
1. *Views on every board.* **视图 / Views** is also a chip in the List's own filter bar, beside
   **存成视图 / Save as view**, on every board and width: a builder with one repository has no
   project column, and the views were only there. The chip's menu applies a view; under a line,
   **移除一个视图… / Remove a view…** turns it into the person's own views in danger ink
   (**移除哪个？/ Remove which one?**); a press removes it on the home (`view_save` with
   `remove: true`) and says **移除了视图「{name}」/ Removed the view “{name}”** with **撤销 /
   Undo** for ten seconds (Undo saves it back). At 40 views Save as view opens no field: it says
   **已经存了 40 个视图，先在「视图」里移除一个。/ You have 40 views saved; remove one under Views
   first.** and (web) opens the remove list. The project column keeps its list where there is one.
2. *A PR's other holders stay on its row.* After the title, in the title's cell, each holder of
   D661 is its own muted fact (**作者：… / By …**, **复审：… / Review: …**, **交给：… / Handed to
   …**), never joined: the first keeps up to half the cell, the title the rest, each cut at its end;
   more holders give way first. At narrow widths (under 760, the computer and agent columns gone)
   they stay; on the phone's two-line row they sit in the second line after the age. The row's
   spoken name carries them.
3. *A batch's answer says what it did not do.* Core's answer carries `skips` (one group per
   reason: `finished`, `idle`, `busy`, `imported`, `refused`; they add up to `skipped`), and an end
   on a task already put down counts as a skip with nothing to undo. The toast's head is what was
   done, else **n 个正在做，做完这一轮就结束 / n are working and end when this round ends**, else
   **一个也没动 / Nothing changed**; under it, each on its own line, the tasks finishing their round
   and each group left with its reason in words (**n 个已经做完，没动 / n already finished, left
   as they were**, **n 个没在做，不用暂停 / n weren't working, so nothing to pause**, **n 个已经在做，
   没有重来 / n were already working and didn't start over**, **n 个是别的应用里的会话，没动 / n are
   another app's sessions, left alone**, **n 个没做成，原样留着 / n didn't go through and are as
   they were**). Undo is offered only when something was done or is on its way. Ending eight working
   tasks never says 「结束了 0 个」. Move and Reassign's ask names the finished it leaves: **把 n
   个换到 {computer} 上？m 个已经做完，不动。/ Move n to {computer}? m are finished and stay as they
   are.**
4. *The phone gets many at once.* No hover and no ⌘ on a phone: the filter bar ends in **选择 /
   Select**, and a finger held on a row (450 ms, a move cancels it) starts picking with that row.
   While picking, each row shows a drawn tick before it and a tap picks or lets go; the bar is fixed
   at the screen's foot over the safe area: **已选 n 个 / n selected** (with none yet, **点任务来选 /
   Tap tasks to pick them**) and **完成 / Done** on its first row, then only the actions that fit
   the picked as clay buttons 44 tall in a grid (three a row at 320 to 430); the one ask takes the
   grid's place. Done, Esc, a gesture sent, or leaving the List ends picking.
5. *One Keep per pull request.* `keep_make` takes `pr` (`owner/repo#n` or its GitHub link, the
   model's reading of what the Keep is about); core keys it (`workRef`: owner and repository in
   lower case) and, when a Keep that is on or paused already holds that key — its own `pr`, the PR
   its end reads, or a PR one of its items holds — returns that Keep (`already`), filling only what
   it lacked (until, speaks, limits), never a second Keep with its own routine and rounds. Another
   partner's Keep on it is refused with its name. A stopped Keep is not in the way.

## Keys

j/k and the arrows walk what is drawn, Enter opens, `/` finds, Esc lets go of a selection, then
Find, then the strip's filter, then goes up (D184). ⌘⇧] / ⌘⇧[ walk the lens's tasks from anywhere
(D244); ⌘O opens any task (D216).

## Review 2026-11-22 (D471)

The author on 0.1.12, on their own home at about 1400: 「感觉好乱呀」. Designed this time on the real
board first: the home's Log replayed into a demo core (`apps/web/demo-replay.ts`; the person's export
never enters the repository) and the same shapes with invented words
(`apps/web/demo-replay-shapes.ts`). Three directions (one ledger; tray and desk; the partner's note)
rendered on the real board, scored, and the ledger built on both clients; the six things the author
saw, the rethink and the rubric are D471's. Shots: `.shots/d471/{before,directions,after}/`.
