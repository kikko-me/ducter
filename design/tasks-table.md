# The table: what you asked for, laid out

**Status: draft, 2026-12-31 (D1275). A prototype drawn from data; no product code.** Evidence: research/346 (games), research/347 (the
first two rounds). Everything shown is made up. Pictures: `.shots/tasks-world/r4-*.png` (the place it stands in, §2) and `r3-*.png` (every board, before that).
The list is `tasks-page.md` (D1263); this page changes nothing there.

**D1275: the table and the list are two faces of the same facts, equal, and neither is a fallback.** One arrangement says what stands where
and in which words; each face only draws it. What one can say, the other can. A thing opens the same opened task from both.

## 1. Who, what they feel, how it starts

| Who | Before | After |
|---|---|---|
| Somebody with twenty things under way, back after lunch | "What are they all doing?" | They see the few that move, the one thing that holds six others, and what is theirs to decide |
| Somebody with a trip, a present and a bill | A page made for developers | Three things on a table, each itself |
| A new person | An empty page | One dish, one sentence, three things they could say |

It starts with the first thing they ask for: it stands on the table. Nothing to turn on, no word to learn, no tour.

## 2. What stands on it

**The place.** One scene in a rounded frame, as Your devices has: the same sea and sky behind (`Isles` tokens), home's island in the distance, a slab
of the island's clay with its rolled rim in front, one light from the upper left. Ducter stands at the rim. **The Autos are lanterns on the rim**, one
label for all (3 个 Auto，下一轮 18:00), lit while on duty (D1185); they light the slab in the evening. One with a round at work, or with news, is a dish.

- **A dish** for what needs you, didn't work out, is being worked on, or said something new since you looked. While everything fits in two
  rows, everything has one.
- **A road behind a barrier** for two or more things that wait for the same recorded thing (three or more while all fit in two rows): one
  pull request, one check, one computer. Said once over it, with when it ends (明天 9:00 接着做) or whether anyone is on it. At most three roads; two short ones share a row.
- **A tray** for what else waits, each with its name and what it waits for.
- **The shelf**: what was handed back today, each with its proof.
- **A name is never left out.** What doesn't fit is a number with a way to the list (还有 74 件 / 74 more).

**Seats.** A thing keeps its seat while it is on the table; the newest takes a gap. Rows fill from the middle. With three things or fewer the
table stands nearer; the fourth moves the view back and changes no order. In a made-up fortnight (300 runs) this moved nothing between looks and left
1.4 seats empty; closing every gap moved 43 % of what stayed, sorting by state 71 %.

**What a dish carries.** Its picture when the model is sure and no other thing here has it; else a pebble with a character (zh) or a short
word (en) from its own name, never a number, never the same one twice. A pull request nobody named takes its title's
words, and without a title the plain pull-request shape; **never an empty tile**. Picture, character and borrowed name are chosen once and kept. **At most three
colors:** the largest project is plain clay, the next two lavender and slate, the rest plain; the project is said in words when opened. The list puts the same
picture at the head of its rows, by the same rule.

## 3. The fact each part needs, and what is drawn without it

| Part | Fact, and where from | Absent | Old or uncertain |
|---|---|---|---|
| The flag, "needs you" | `ThingView.state` needs_you | no flag | home out of reach: no helper at all, words stay |
| The question and its button | `asks[].short`, `yes` | 有个问题等你看 / Has a question for you, with 回复… only | home out of reach: no card |
| A helper hammering | state working, and a sign of life within ten minutes (`PathNow.at`) | working, no sentence: 在做 / Working, a helper standing still | over ten minutes: standing, 在做，47 分钟没有新消息 |
| What is done now | `doing`, or `PathNow.text` with its time | 在做 / Working | as above; the old sentence is not shown as now |
| What it waits for | `wait.what`, `line`, `at`, `aside` | 没记下在等什么 / Nobody noted what it waits for | `long`: 在等 / Waiting, the rest inside |
| The barrier | two or more `wait.pr` or `wait.check` alike, or one computer asleep | no road; each says its own wait | two waits that only read alike are never joined |
| The helper at the barrier | a task at work that holds that pull request (D1260) | "nobody is fixing it" only when the home says so | not known: nothing is said about it |
| New | `back.changed`, with a milestone or a sentence with its time | no mark | – |
| Stones | milestones (D1271), last three kinds, runs folded; your own answers are never a stone; wide only | none | a path only grows |
| The shelf's proof | `released`, `merged`, `outside` | 它说做完了 / Says it is done | – |
| Its picture | a model's noun, once | the pebble | a wrong one: change it, §5 |
| Counts | `ThingCounts` | no number; a zero is left out | home out of reach: as it stood at {time} |

**The shelf says 今天交回 / Handed back today, not "finished".** "Done" is the task's own word, and about 4 of 18 had work left. The list should say
the same; today it says 今天做完 / Done today.

**The return** plays only milestones and sentences that have a time, one after another, then stops; a tap ends it. With nothing to tell it doesn't
play. "Booked" and "money back" aren't facts yet, so neither is ever drawn; a letter that went out is 发出去了 / Sent.

## 4. The hard boards

| Board | What broke | Now |
|---|---|---|
| 14 stuck on one cause, nobody on it | the head said 没有等你的事 / Nothing needs you | the head says 14 件停在一处, with one button, 让人去修 / Have it fixed |
| A quiet day, 16 waiting | the same sentence under almost every name | said once: 其中 n 件到点自己接着做; the table is no better than the list here |
| 40 and 120 | small things with no name | two rows with names, then a number. At 120 the list is the better page |
| Twelve need you | twelve flags say no more than one | the card goes through them, 1 / 12; the table only shows which |
| One repository, colliding pictures | twelve magnifying glasses | the first keeps it, the rest get their own character |
| All finished | an empty table | the handed-back things take the dishes |
| Nobody's first day | nothing to look at | one dish, one sentence, three examples |
| English, long names | two letters cut names | two columns on a phone; words wrap, nothing is cut |
| No model | – | all pebbles, picked by code; nothing else changes |
| Home out of reach | a helper that hammers at a photograph | gray, no helpers, the time it stood so, no answers |
| Two partners | whose is it? | one table, each partner at the wall, the second one's face before its names |

## 5. When the person changes something

Right-click, a long press, or the menu key on a dish: 打开 / Open · 改名… / Rename… · 换个样子… / Change its look… · 放到最前 / Put it first ·
先放着 / Leave it for now · 和另一件放在一起… / Put together with…; and 拆成两件… / Split… when it holds more than one task. Each can be undone.

- **Dragging a dish** gives it that seat, on this device. **What travels between devices is only "first"** (the pin there is today): a phone
  has three seats across and a Mac five, so the same seat can't exist on both.
- **A look** they chose stays through renames. **Together and apart** are the home's facts, so the list shows them too. Apart exists
  (`thing_apart`); together doesn't yet.
- **Answering** is on the card, never on the dish: a yes that sends something needs its whole sentence. After an answer the next question
  comes to the same place, and the dish changes where it stands.

## 6. For every eye and hand

- **Read order is the list's**: what needs you, what failed, what is being done, news, what waits, what came back. Checked: the table
  has everything the list has. Each thing is one button named by its name and its sentence; pictures are silent.
- **Arrow keys** go by seats, Tab by the read order, Enter opens, the menu key changes.
- **Color is never alone**: seen without red and green, and in gray, flag, hammer and words still tell the states apart.
- **Lines break between words**: a Latin word, a number or a hyphenated name stays whole. (`text-wrap: balance` over such spans hung Chrome in the prototype.)
- **200 % text**: one column, picture beside its words. **320 to 1720** wide: two to five columns, nothing runs out.
- **On a phone** names are 16.5 px and sentences 15 px: about 21 minutes of arc for a Chinese character at 40 cm (computed); the 13 px of
  round two was 18. The question's card is part of the page, so it covers nothing.
- **Reduced motion**: before, one fade, now; nobody breathes. Otherwise only the light on the water drifts, and whoever works.

## 7. What it costs

Measured in headless Chrome on one fast Mac, not on an old phone. The 19 board on a phone: 48 pictures from 29 files; 9 ms to lay out; a steady 60 frames with
eight things moving. The prototype's files are far too big (52 MB decoded); at the size drawn, three pixels a point, they need under 10.
Only what works or needs you may move, at most four at once.

**The Mac app is native** (MyGo), and Your devices already draws clay pictures there, places them freely, and moves them
30 times a second without rebuilding (`isles.go`, `motion.go`). So dishes, hops and breathing can be built. Not free: the arrangement
must be written once and shared or come from the home; the characters pressed in a pebble lean there as flat text would, unless drawn
ahead; the return needs its own timeline in Go. Not tried yet.

## 8. The switch

One button at the top right, where the list keeps its own: on the table it says **列表 / List**, on the list **摆开看 / Laid out**. Each device
remembers. It is in no settings page. "桌子 / Table" is out: 6 of 8 model readers expected rows and columns (all four in English); all eight
expected 摆开看 or Laid out to spread the tasks out in some way. **Until §10 passes the list opens first for everybody.**

**What both faces share** (agreed with the list's design, D1276): that button; one question block (the first open with its answers, the rest as rows; after an
answer it keeps its height and the next opens in its place), at the right here and at the head of the list there; the composer at the foot of the right side.
Choosing a thing opens its task on both.

## 9. What we won't draw

Percent, a bar, time left, difficulty, a stage nobody recorded, "booked" or "paid back", a cause guessed from words that look alike,
a thing with no name, a second alarm for one cause, points or streaks, guilt for being away, somebody working whose last word is old.

## 10. When we don't ship it

It is tried by the author on their own board first: a read-only page on their own Mac, beside the list. Any of these stops it:

1. After ten days they open the list first on more than half of the days, without being asked why.
2. Asked "what is going on?" after five seconds, they do no better from the table than from the list, over ten boards of their own.
3. One helper hammers at work that had stopped, or one flag flies for nothing, and the drawing was the cause.
4. On more than half of the days the table holds two dishes or fewer and a tray: then what we need is a better sentence, not a table.
5. The list gets worse, or waits, because of it.
6. Five people who never saw Ducter can't say what a dish, the barrier and the shelf are, without help, four times of five.
7. An old phone drops under 50 frames a second, or the page opens later than the list.

**Where it stands.** On seven made-up boards, four model readers each, the table answered 10.4 of 11 wide and on a
phone, the list 9.5 and 9.5. Nearly all of the lead is the shared cause: said once, counted, with whether anyone is on it. On four of the seven
boards (14 stuck, twelve asking, facts missing, forty things) they are about equal. A list with that one line would likely close most of the gap,
and should get it. What the table must win on its own is the pleasure of looking, which only people can say.
Model readers found every English sign (word or two letters, 12 of 12) and none by color alone.

## 11. What is still missing

- From the home: whether anyone mends a cause, for every kind of cause; "together"; the model's noun and character for each
  thing (one short call beside D1259's names); a computer's sleep as a wait's cause, by record; a seat kept on the device.
- **Why each thing waits, sent as a key.** Read on the author's home (2026-12-31, read only): 15 things waited; the wait's sentence said nothing for 6 of them, yet
  the home had written a reason for all 15: 12 as a record (the latest next step, or an armed wait with its check or its limit), 3 only as words. Asked of
  the list's builder: `wait.key`, `what`, `at`, and `causes[key]` with `own` and `mend`. Its rules: next step first, then the armed wait, never the
  sentence every wait shares; the key must stand in that thing's own record; two or more make a cause.
- By `#number` in the wait's sentence no cause was found on that board; by record there are two, three things each. Others wait for a new build or an outside
  test, but not the same one, so they stay apart.
- `ducter status --json` also came back without its board in some reads; the page asks again.
- Words to settle in the glossary with D1263's: 摆开看, 今天交回, 它说做完了, 停在一处, 换个样子.
