# 349: the Conductor interface, walked by somebody with 20 to 40 tasks

2026-12-31, for D1276 (reserved; nothing is decided or built here). Step one of two: walk what is
released, measure it, draw what should change. The author's condition: this interface is always part
of what Ducter is, always in reach, and must not rot because Tasks also has a picture.

**Who:** a developer who works eight hours a day in here, 20 to 40 pieces of work open, mostly in two
repositories. **Before:** they manage the list. **After:** one look says what is theirs to do, why the
rest stands still, and the hands stay on the keyboard. **How it starts:** with nothing to set; the
list is what Tasks shows once the switch is pressed, and with three tasks it is three lines.

## How it was walked

- Release 0.1.367 (`a04c70c40`), the web client at 1400, 1000 and 390 in a headless Chrome, and the
  Mac's own views headless against the same home. zh throughout; en and dark looked at on the list.
- A made-up board, `apps/web/demo-conductor.ts`: the same matters as research/347's, 20 open (40 with
  `DEMO_MANY=1`), two repositories, a real git repository behind the workbench. Three ask, four work,
  six wait for one pull request in six different wordings, six wait for other people, one stopped,
  seven reviews and tests opened beside them.
- **Presses** were counted by the walker (VERIFIED). **Seconds are an estimate (INFERRED)**: 1.3 s a
  click, 0.3 s a key, 1.35 s a choice, 8 Chinese characters a second. No person was timed.
- Limits of the board: no model read the questions, so in most runs each showed only 打开看看 / Open
  on the list; in one run 登录改用手机号 also offered its answer. On a live home a question that can
  be taken back is meant to offer its answer there. The six wordings are mine, copied from the way agents write.

## What each job costs today

Presses, then estimated seconds. "None" means no way was found.

| Job | Mac | Web, wide | Phone | What went wrong |
|---|---|---|---|---|
| Answer all three | 6, 16 s | 6, 20 s | 8, 21 s | Web ⌘J never reaches the one in a group; no key answers |
| The same, keyboard alone | not reached | none (over 90 Tabs) | | After ⌘J the focus is on the page, not the question |
| What each is doing | scroll | 2.2 screens, 1,140 characters | 2.6 screens, 723 | One at work stands under ten waits; the names appear twice |
| Why is it not moving | 6, 12 s | 6, 12 s | 6, 14 s | The reason is a number with no link; six rows never say they share it |
| What changed while away | leave Tasks | leave Tasks | leave Tasks | Only the conversation says it |
| Yesterday's task, go on | 5 keys and the word | the same | 3 | Good. Then its row leaves the sidebar's sight |
| Say one more thing | ⌘L, 1 | ⌘L, 1 | 1 | Good |
| See a change, fix a line | 2 to the change | 4, then find the line again | 3 to the change | One file at a time; the line must be found twice; long lines cut |
| Two side by side | 1 | 1 | not offered | Makes a pinned group nobody asked for and moves two pins |
| Start one | 1 (⌘N) | 1 | 1 | The button forgets the repository you are in |
| Another from an earlier step | in Find only | 3, Find only | not found | In no menu of the task itself |
| Pause, rename, pin, group | 2 each | 2 each | 2; no rename | Three menus, three different sets of verbs |
| Back to where I was | Esc | Esc, scroll kept | 1 | On a task at work Esc asks to pause, a second Esc pauses it |

The first wide screen shows 7 of 20 tasks on the page; a phone's shows the questions and one group.
With 40, 23 are folded behind a line.

## Five causes, in the order I would fix them

### 1. The list knows sessions, not what the person asked for and what holds it

Seen: six rows say 检查没全过，等它接着看 and none says that the six wait for the same fix, or that it
is being fixed one row away. 搬到新数据库 is at work and stands under ten waits. The head says 6 at
work and 17 waiting, counting reviews. "15:36 回来 / back at 15:36" is when Ducter looks again, and
reads as when the thing returns. A stopped task (its key expired) sat inside "还有 5 个，你都看过了 /
5 more, all seen" on a browser that had never opened it: the fold's own words are untrue for whatever
finished before this device began to keep track (`isNewResult`, `seen.ts`). Sidebar and page are two
lists of the same names.

Drawn: **one list, once.** With nothing open it is wide; with a task open the same list, in the same
order, is the narrow column. The person's own groups and pins stand first, untouched. Then what is at
work or stopped, then the waits by cause: **6 个改好了，在等主干的测试 / 6 are ready and wait for
main's test**, with who is fixing it and how far it is, said once. Each row stays a row you can open.
Reviews are part of the thing they review. All 20 fit one 1400 by 900 screen in 732 characters; 40
take 1.2 screens with nothing folded. The right side is the table's own: the questions, what changed
while you were away, and a line to Ducter.

### 2. A question can be reached but not answered

Seen: `nextNeeds()` (`sidebar.tsx`) passes over a question whose item has only a `groupId`, so on the
web ⌘J goes round two of three and misses the one that can't be taken back. After ⌘J no key answers.
A question in a group is a large card with steps, any other a slim row (against D1152's one row). The
list never says what happens if you say nothing. Esc goes back on a resting task and pauses a working
one.

Drawn: every question one shape, in the same place, with its answer and its silence line (**不回的话，
我不会传。 / No answer: I won't upload it.**). ⌘J puts the focus **on the answer**; Enter gives it and
the focus goes to the next. Where it can't be taken back, the focus is on the question and no answer
is chosen until → is pressed. Three questions: 5 keys, about 13 s, nearly all of it reading. **Esc
only ever goes back.** Pause is ⌘. and the button.

### 3. An opened task that waits says less than its row should

Seen: 同步偶尔丢一条笔记 opens with its name replaced by 等 #482 合进主干, #482 is not a link, its last
report (改好了，也复查过了，就差端到端测试) is not on the page. (Corrected: the stop button there is not dead, as first written; it rests the
wait itself, D1229.)

Drawn: its name stays; one block says what it waits for, that it is being done, by which task (one
press opens it), that five others wait with it, and that nothing is asked of you. Under it, what the
person said and what came of it.

### 4. Reading a change is a detour out of the conversation

Seen: file list, one file, back, next file. Editing opens the whole file at the top, so the line is
looked for twice. Opening the changes hides the sidebar at 1400. Long lines are cut. 还原 / Revert, the one
act that loses work, is the raised button. On a phone the changes are behind ⋯ and then 打开工作台.
Telling the agent about a chosen line exists already (D1160, DOCUMENTED; not walked).

Drawn: **改动 5 / Changes 5** in the head of every task that has some, one press on every size. All
files in one scroll, lines wrapped, a key for the next file. Press a line: it is edited where it stands, or
told to the agent. Revert goes into the file's ⋯. The words stay beside it.

### 5. The person's arrangement moves when they only wanted to look

Seen: ⌘-click for two side by side makes a pinned group named after the repository, takes two tasks
out of their own places and says so in a toast over the composer or the answer buttons. 新建 from an
open task starts in the last used repository, not this one (⌘N takes this one). The menus on the row, the task and the phone
differ; "another task from a step" is in none of them.

Drawn: side by side is a look; keeping it as a group is one press more. A toast never covers an
answer or a composer. One list of verbs, in one order, from every menu. New takes the open task's place.

## List and table: one press, the same facts

One control, between Find and New, in the same place on both faces, showing the other face; kept per device.
Research/347's table has it there already. Both are fed by the same five facts: what the person asked
for, who is at it and what they last said, what holds it, what changed, and what silence does. Which is open, selected
or being answered survives the switch. Only the left side changes; the right is one component.
With a task open there is no table, only the narrow list. Decided with the table in one entry.

## The two parked branches

**#1024** (draft; the data). *Take:* the thing as the unit, the counts by thing, tasks joined by
record (which opened which, which pull request), `doing`, `failing.on / next`, `back`. *Not yet:* names and
waits a model words anew: they were unsteady and never ran on a live home; until research/348 holds,
a name is the task's own title, and a wait its record. *Missing:* two waits for one thing have no
shared identity. A wait needs a key (the pull request, the person, the account) taken from the record
or, where only words exist, resolved once and kept.

**#1028** (draft; `bun test + tsc + web bundle` fails). *Take:* one list beside what is open, weight by
material, reviews as sentences inside the thing, answers in place, an order that holds while you look.
On this board at 390 its question cards read better than today's. *Not:* rows that say only 在做 / At
work where today's say what is being done (the names' model did not run here, so this may be the
board); six waits still worded six ways; and it leaves the depth for later (columns, tabs, keys, the
changes), which is what this interface is for.

**D1271** (`ducter/happenings`) gives "what changed while you were away" and "cause found" as facts. Use it as it is.

## Build order proposed

1. Small and safe, no new data: ⌘J reaches groups, the focus lands on the answer, Esc only goes back,
   the seen fold tells the truth, New takes the place, toasts off the answers, one menu. (Built: D1276, first part.)
2. The wait's key, and the cause said once: in the list and the opened task.
3. One list in two widths with the shared right side, and the switch, together with the table.
4. The changes in one scroll with editing in place.

## Pictures

In `.shots/conductor-up/` (never git). Side by side: `pair-1-list.png`, `pair-1b-forty.png`,
`pair-2-asks.png`, `pair-3-held.png`, `pair-4-changes.png`, `pair-5-beside.png`, `pair-5b-new.png`,
and `pair-6-same-place.png` (left the table, right the list). The walk is `now/`, the drawings
`after/`, their source `proto/`. The drawings use Ducter's tokens but are not its components.

## Not checked, and still open

- No person timed, and no reader test of the drawn list. Nothing ran on a live home. The Mac app's
  look was judged from headless views, the phone's from a browser at 390, not a device.
- The Mac's menus and its new task from a step were pressed later, in the headless view (`askrun_test.go`): the `/` way to it
  opened nothing on an opened task, and now does.
- The drawing leaves out Auto, to-dos, past tasks, done for you, by project and filters. They need a
  place before step 3; my default is a quiet foot of the list, and Find.
- Hiding reviews inside their thing must keep each one openable and findable by ⌘K.
- Grouping by cause moves a row when its cause changes. It should move only when the list is not being used.
- If only words say what is waited for, a wrong join is worse than none: then leave the row alone.

## Implications for Ducter

- The list and the table are two faces of one set of facts. The shared cause and the silence line belong in the data, not
  in either face.
- Holding a row's height steady matters less than saying a cause once: that alone turns 2.2 screens into one.
- A keyboard path counts only if it ends in the act. Reaching a question is half of it.
- A key that sometimes goes back and sometimes stops work can't be trusted. One key, one meaning.

**Summary.** Finding a task and speaking to it are already fast. What is slow is understanding: 1,140
characters over 2.2 screens for 20 tasks, six waits that never say they are one, and questions no key can answer.
Fix the shared causes in the order above, small safe things first.
