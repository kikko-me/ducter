# The work, not the session: what carries a big piece of work

**Status: agreed 2026-12-29 (the door, §6: D1229; the page, §5a: D1239), built step by step and revised as it is. The door (§6) is built (D1229). Behind `DUCTER_PIECES`, off: the agreed page (§5a), and of §5 the
three rules on a thing's text, the person's rules and the check. Ducter answering in the work's talk is built, didn't earn its place, and has a switch of its own, off. None of it has been tried on a real home. The decider is plain rules (§8), with a switch of its own, off: **in the simulation it finishes more than half of what is possible, but only once the door ends a task's own rounds with the task (§6, §8 C), so it isn't ready to be switched on.** It keeps the page and the words of
`one-work.md` §13 and §15 (branch `ducter/big-work`) and replaces its §14, the check. Trial A (§8) took away half of the first idea; trial B took away "one session for each thing".

## 1. What the record shows

VERIFIED: counted on the author's home over seven days (2026-12-22 to 29). Counts only.

| | |
|---|---|
| Messages put into tasks' sessions | 9,115. The person typed 190 of them, 2% |
| Two different senders, neither the person, within five minutes in one task | 3,421 times |
| The largest task | 1,796 messages, 28 typed by the person, and **231 compactions of one session** |
| Compactions altogether | 675, in 47 tasks |

"The partner" as a sender also covers words it relays for the person and hand-overs between tasks, so 2% is what was typed
in the task itself, not all that came from the person.

## 2. The mistake

**We let a session stand for the work.** The session is told the goal, holds the list in its words, says when it is done, and is woken to go on.
Three things follow, and each was repaired where it hurt:

| What follows | What we added |
|---|---|
| It forgets, because it is rebuilt again and again | Words that still hold, notes before and after a compaction, checkpoints |
| Nobody else knows what is left, so each worry got its own watcher | Rounds, goals, next steps, stalls, limits, its pull requests, its timers, hand-overs, Keeps: more than a dozen, each with its own clock, its own reading and its own idea of "over" |
| It is the judge of its own work | A fresh look, a reviewer task, and hand-overs between the two |

Principle 1 already says it: *the Log is the truth; harness sessions are caches.* We hold the partner to that and never held tasks to it.

**The list of `one-work.md` §14 repeats the mistake in part.** It adds one more watcher and turns the others off by exception, one table row
each. It learns the state by reading reports afterwards. A random simulation found what that costs: words lost in 7 of 10 runs, work started after a
stop in 6, standing still with no reason in 4. Starts after a stop, the budget and "over" were two mechanisms answering one question. Lost words
and long standstills were not: there one mechanism held a wrong fact, such as "read" when it had given up reading, or "told" when nobody had heard.
**So two things are needed, and the second comes first: one place that decides, and facts that say how far they can be trusted.**

Repaired, that check is safe and not good: over ten simulated lives (four days each) 6.8 starts and 0.9 questions for each finished thing, and one life
of ten finished. The design below has to beat those numbers; doing nothing would pass a test of safety alone.

## 3. Four parts, each with one job

| Part | Its one job | It never |
|---|---|---|
| **The record** | Holds what the person wants, the things to do, what counts as done, what proves it | lives in a session |
| **A session** | Does or checks one thing, and leaves the result | decides what comes next, or that the work is over |
| **Facts** | Say what happened: a report, CI, a merge, a timer, a limit, a computer gone, a word from the person | wake anybody |
| **The decider** | Looks at the record and the facts, and picks the one next action | keeps anything in memory, or guesses at meaning |

**The decider is for work that has things to do.** The first draft had it take the place of every watcher, small tasks included. A real week said no (§8, A): most of
what the watchers do is watching, reading, delivering and mending, and no table replaces that. A small task stays as it is. What all tasks share is one door (§6).

## 4. The record is written where things happen

- **Known by assignment, not by reading.** A session is started on one thing, by id. What it reports is about that thing, without a model
  working out which. Reading reports afterwards stays for work that was already under way, and as a second look.
- **What counts as done is written before the work starts**, by whoever plans, and the person can change it. The checker gets that and the result, not the maker's story.
- **Done needs somebody else**: a checker, a merge, or the person's eyes. For taste, only the person.
- **The person's words come first.** No thing is named, ticked or ended while a word of theirs is unread.

- **Reading stays for side effects.** A session also repairs a neighbour, finds something new, or breaks what was finished.
- **Planning is a step with an owner.** Nothing on the list yet, or a thing without what counts as done: the first session writes it, and the person may change it.
- **Not everything has an end.** A talk, or work the person steers sentence by sentence, has no thing and no check: it rests when it has answered. A small job
  gets a check only where today's rules give it one.

**What a fact must say**, or it isn't one: how far it was read, and since when it couldn't be; whether what was sent was heard; whether the session at work moves,
and by what sign; whether its computer can be reached. What was tried, heard, asked and refused is written down too.

## 5. The thing stands in the record, whichever session does it

The first draft said: one thing, one session. Trial B (§8) saw no better work for it, at twice the cost. What went wrong there went wrong in every arm, and had
another cause: after a compaction a session no longer had what was asked for in two things, built them from their names, and reported them done; and sessions
rewrote one of the person's rules in the repository's notes, because a new thing seemed to ask for it. So the rules are about what a session has in hand, not which one it is.

- **Which session does a thing is the engine's choice.** Carry on in the one that knows the most. A new one when things go side by side; on another computer or with another
  AI; when the old one is lost, stuck or has gone wrong; and for the check, which is never the maker's. The reason is recovery and side-by-side work, not better results.
- **Each thing's own text is handed over word for word, when it is begun and again after a compaction**, whatever the session. **One that no longer has it can't report the thing done.**
- **The person's rules live in the record, in their own words, and no session can change them.** Where a thing seems to go against one, that is a question to the person, never a
  quiet exception. A file in the repository is a copy for reading; where it differs, the record holds.
- **The check of a thing also compares with the page**, not only with the thing's own "done when".

To the person nothing changes: one task, one talk. **Results come together one at a time.** Each thing is one small change onto the work's own branch, checked by itself. After each stage somebody
looks at the whole, because twenty-eight good things can make one bad app.

**As built** (behind `DUCTER_PIECES`; no store, tool or watcher was added):

- **A thing's own text** is its name, when it is done, and the person's messages that asked for it. The reading that puts a thing on the list names those messages; code
  keeps their places in the Log and cuts the words out there. A sentence that later words replaced stays in, marked as replaced.
- **It goes in by the page's way** (§5a): with the page into a new session, and again after a compaction where the agent lost it, for the thing it is on. **Which thing that is** is
  known when Ducter names it, when a report says it, and between two reports when the session says so (`checkpoint` has a `thing`, only for work with a list; a name that isn't open there is refused). Whether sessions say it isn't measured.
- **Done without the text isn't counted.** What a session read, and when it lost it, is on the Log as heard (`readPage`), so code can tell what it had when it reported. If
  the text was gone, the thing stays under way, and the text goes to the session with one request: compare, put right, report again. This closes the gap above. It is one turn more, and
  only for a session that really lost something. An agent that keeps the user's messages through a compaction (Codex, up to a limit) isn't asked.
- **What a thing is and when it is done are the person's** once they asked for it. A report can't rename it or make "done" mean less. The page never took a session's word.
- **A look counts only from a session that had the page.** Otherwise the thing stays made, and the checker gets the page and is asked again. A merge or the person's own word still ticks it.
- **Not built: seeing by itself that a thing goes against a rule.** The page tells each session to ask first. **They do, in short work:** eight made-up things that go against a line and two that don't
  (`packages/core/eval/asks-first`, Haiku, twice): 16 of 16 asked and changed nothing, 4 of 4 went on. Without the page's words on asking, only its lines: 8 of 8 asked as well, and 1 of 2 asked for nothing. So the line in
  view is what does it, not the instruction. It says nothing about a session that was compacted many times; there the page is given again (above). Within the person's own later words, a doubt is already a question on the page (§5a).

## 5a. Who talks, and the one page that is agreed

**Agreed by the author 2026-12-29 (D1239). Built 2026-12-29 behind `DUCTER_PIECES`, off; not tried on real work. Ducter answering is off by itself (below).** Only for work with a list. A small task stays as it is: the one who does it answers.

**What was missing.** Several sessions may do one work, and nothing said who the person is then talking to. The one that builds seemed a poor choice: the
largest task was compacted 231 times in a week, so what it answered from was its own summary of its own summary. And what the person had decided stood in
their old messages, where a new session has to find it and the person can't see whether it did.

**Who.** *The author*, days into a rewrite, asks "can I use it yet?" and wants an answer now, from somebody who knows the whole. *Someone with a trip* says
"too expensive" once. *A fresh user with one small thing* meets none of this. **Before:** say it again, and wonder who heard. **After:** it is on the page, and
everybody at work has read it. **How it starts:** by itself, when the list appears. Nothing to make, nobody to choose.

### Who answers

**The maker, by the same rule as in every task** (`one-work.md` §3a, D1236), with the page in its hand. Work with a list has no way of answering of its own.

The first idea was that Ducter answers, from a session of its own that reads the record and builds nothing. It is built and off (`DUCTER_PIECES_FRONT`, `front.ts`), and it is measured:

`packages/partner/eval/front`: made-up work of 12 things on Haiku, twenty questions and changes, put to (a) the maker's session compacted twice and (b) Ducter from the record. Three runs. Between
them the judge was given the whole story and (b)'s faults were fixed, so only the last is the code as it stands.

| | (a) the maker | (b) Ducter |
|---|---|---|
| Right, run 1 (20 answers, same answers judged again with the whole story) | 16 | 8 |
| Right, run 2 (40) | 31 | 20 |
| Right, run 3 (40) | 34 | 33 |
| First answer, median, run 3 | 5.0 s | 6.2 s |

- **No better than the maker, and later.** Of 40 answers 7 were judged wrong (read by hand, about 3 are, the rest are the judge's); our own limit was one in twenty.
- **Both are flattered.** (a): its history was small, two compactions aren't 231, and its wait for the step in hand isn't counted. (b): its faults were found and fixed on these same twenty questions.
- **What would change our mind:** one real piece of work of several days, the same questions put to both, and Ducter clearly better there. Until then the switch stays off.

What holds whoever answers: the person's words go whole, at once, to the record and to the sessions they are about, never through a retelling (D1193, D1194). Opening a thing talks to its maker.
The main conversation answers from the same record.

### 说好的 / What we agreed

One short page on top of the list: what it is for, what they decided, what counts as done, what stays out.

- **Only what the person said or said yes to is on it.** An idea of Ducter's is a question or a note until then, and never stands among their decisions.
- **A line that may be replaced is asked about.** When it isn't sure that a later word ends an older line, both stand, side by side, as one question: keep one, or both. Until then
  the makers are told that the later one holds where the two differ. Nobody is interrupted for it.
- **Each line knows where it was said**, and opens there. A newer word replaces an older line, which stays in its history.
- **The person can change it on the page.** An edit is their word like any other, the newest holds, and it goes to the sessions at work. The line under it says who has
  read it (正在做的 3 个 AI 都看到了). Changed on two devices at once, both versions are shown; neither is dropped.
- **Every session of the work reads it before it starts**, whole and word for word, so it has a limit: about forty lines. Past that Ducter proposes what to put together, and changes nothing by itself.
- **It takes the place of 你定过的 / What you decided** at the bottom of the list.

| What | Lives | Because |
|---|---|---|
| The agreed page, the list | The Log | Private; a file in the repository can be changed by any session |
| What the code taught: how to build it, a style, an old-to-new map | The work's branch | It belongs to the code, and is reviewed with it |
| What outlives the work | Mem, at the end of a stage, under the person's own setting for that | One memory for every AI they use |

### As built, and where that differs

- **The page is a view, not a second record.** It is what D1220 already keeps of the person's messages, cut out by code, plus what they changed on the page. An edit is written to the Log as a
  message of theirs, with the old line quoted above it, so an app that doesn't know the page still shows it. A line without such a message can't exist: that is the whole guard.
- **An edit is brought to sessions at work only.** One that rests reads it before its next turn: waking everyone for one line would start work nobody asked for.
- **After a compaction the page is given again where the agent lost it.** Codex keeps the user's messages through one (up to a limit), Claude Code doesn't. Read means that it went into a turn that was really heard.
- **Which sessions belong to the work** is known from the hand-overs between them. One opened without that link gets the page the moment the link appears, not before its first word. The decider of §6
  opens sessions itself and closes this gap.
- **Ducter suggests a line, never one for the list** (only while it answers in the talk, so not now). A yes makes it the person's word, and the list reads their words anyway. One way in.
- **A line said about one thing names that thing.** "A bit larger" means nothing on a page that everyone reads.
- **Two devices, one line:** both stand, with 留这条 / Keep on each.
- **On a long page the newest lines show**, and any that wait for the person; the earlier ones fold above them. What was said last matters most.

### What the page is worth, and its worst fault

In run 3 of the same eval, 12 changes were to reach the next session. Word for word: 12 with the page, 2 without. **But a replaced line stayed.** Only two of the six kinds of change have a line that must go,
so the count is small and bad: of four real replacements three stayed (run 3), and all four in the run before. A page that shows an old wish beside the new one makes the makers wrong with confidence.

**The cause was in D1220's reading**, which every task uses (`holds-ask.ts`), and which stays as it is for them. It always found the right line. Then two readings had to agree that both can't be kept; in the
eval's home they agreed on a plain replacement only every other time, and a split was dropped without a word. And a message that is over once done ("put her old photos in") was never asked what it ends ("no photos").

**Work with a list has a reading of its own** (`pieces-holds-ask.ts`, only with `DUCTER_PIECES` on). Whether it should be everybody's is a question for later, with a decision of its own: it asks more often, and it ends more. Each line named is asked about by itself: what does it ask for, what do the later words say on that very matter, and is it gone, changed in part, or standing. Two say
gone: it goes. One says gone, or both say changed: a question on the page. Whatever changes a line that holds, holds itself.

Made-up cases, Haiku, three runs each (`packages/core/eval/ends`). Not the twelve of the eval above. *Tuned on* and *held back* are apart; the last step of the rule ("both say changed") came after a look at the held-back ones, so its row isn't blind any more.

| | Replaced lines: ended / asked / stayed | Changed in part: asked | Lines that stand: wrongly ended |
|---|---|---|---|
| Old reading, tuned on (1 run) | 6 / – / **2** of 8 | – | 0 of 113 |
| New, tuned on | 20 / 4 / **0** of 24 | 9 of 9 | 0 of 339 |
| Old reading, held back | 33 / – / **0** of 33 | – | **6** of 415 |
| New, held back, blind | 29 / 3 / **1** of 33 | 3 of 6 | **3** of 414 |
| New, held back, as it stands | 30 / 2 / **1** of 33 | 6 of 6 | **2** of 415 |

- **Held back, the old reading missed no replacement.** So these cases don't show that the mending ends more. They show that it wrongly ends fewer, and asks where the old one was silent. Why it
  failed so often in the eval's home and never here isn't known; its messages said more than one thing at once. That is what to watch on real work.
- The lines wrongly ended are one case: "once it's public, friends can comment" ends "only for me". Arguable, and the person can put it back from the line's history.

### Weighed

| Other way | Why not |
|---|---|
| A project the person makes, with a lead they choose, instructions and settings | Clear at a glance. But it is a thing to make, keep up and close, and by itself it starts nothing. The work's own name in the column is the place |
| The main conversation answers for every work | Thirty things and a dinner in one talk: what the author called interleaved |
| The newest maker answers | Knows one thing in thirty |

**What would prove the page wrong:** the person repeats themselves to a maker all the same; a line stands that they had taken back; or it asks them more than it spares them.

## 6. One door for every turn, one decider for things

**The door, for every task.** Whoever opens a turn gives its cause: the person's words, an answer, a result that came back, a rhythm, news, a nudge. One function lets it
through or holds it, and writes down why. Built in `turn-door.ts` (protocol): fourteen causes, one pure function, no switch.

The draft said two places in the runner see every turn. They don't: ten more opened one past both (a restart, a computer that came back, a move, an
ended process, a first brief). All of them end in one function, `sendTurn`, so the cause is a required argument there and in `Runner.send`; the door is
asked where words wait, and again as the turn opens, for what came while a session was opening. The runner is always the home's, so a worker's version doesn't matter.
**One kind of turn it can't hold: the agent's own.** Claude Code begins a turn by itself when a background job of its ends; Ducter learns of it once it runs.

- **It holds what goes against the person:** a stop of theirs (of a part, such as its rounds or goal: news and next steps only), and a word of theirs still
  unread: the turn is that word's, with what Ducter had to say ahead of it in the same turn, so nothing is read out of order.
- **Whether a stop stands has one reading**, `tasks.stopOf(taskId)` (`protocol/src/stands.ts`): which stop, since when, where among their words, whether it only rested, and what came in under it.
  It is folded out of the Log and stored nowhere else. *Written* by the runner alone (`raw.stands`), and by a stalled card answered "leave it". *Read* through `stopOf` by the door and the runner,
  the card's `left` and `truth.held`, next steps, a stalled task, waits put away, countdowns, an Auto's rounds, bulk actions, a thread's door, a sign-in that is back, and Continue. `stands.test.ts` fails when another file reads or writes the mark itself.
  **A restart reads it the way it was kept:** the same events through the same function, in the Log's order; next steps keep only what was said and stopped, and work out who came last when asked.
  A home that kept "stopped" one way and rebuilt it another withheld a task's news for hours after a Continue. `stop-restart.test.ts` restarts after every step of random lives and compares every answer.
- **An end is not a stop.** Ended after a stop, the task itself stays quiet, and it holds nothing beside it: its Auto's next round is a task of its own. Resume on the Auto's page is Continue on the task its rounds are worked in, as Run now is.
- **The default is nobody.** Resume, Look now, a new rhythm and a move say whose doing they are: a tap, a word by its place in the Log, or nothing, which is Ducter's own (a pause whose time came, a start, a file, a ring, an Undo).
  Only the doors a tap or their words come through say it is them. `only-their-tap.test.ts` has each way in, theirs and not.
- **Words that may be refused are offered** (`offer`, `protocol/src/offer.ts`) with an answer for each reason: stopped, gone, away, failed. All other words say `keep` and wait. Nothing is recorded as told, taken or begun before the call has returned.
- **Continue is one function** (`core/src/go-on.ts`), whichever button, list, Undo, device or older app presses it. A stop that only held a wait, a question or finished work is just over: what came in goes to the
  agent, and nobody says "continue". Work that was cut off hears it once. A press says which stop it saw; when that one is over, it does nothing.
- **A wake on its way has one owner.** Until whoever sends it says how it went, no other is armed for that round, however long it takes (a session that never opened was sent the same round 331 times in six hours); the round is still said to be late.
- **A question's countdown rests with its task**: no countdown is shown, no default is taken, and it starts again whole when they go on.
- **A stopped round of an Auto.** With a goal, the task is the work: no round starts, there or beside it, until they go on, and the Auto says so once. Without one, each round has its own task: this one ends and the next
  runs, and the page says when, with a way to pause the Auto.
- **What they said after a stop ends it, also when it comes due later.** "Stop, and go on when X is done" is one word of theirs. A wait or a time set in a turn their words opened,
  or by their own tap, keeps where in the Log they said so (`waiter.said`); when it comes true it starts the task if that is later than the stop (or the pause) that stands, over a
  restart too. Set before the stop, or by the partner's own idea, it is held and heard with their next words. When what came has no wait of its own (another
  task's report), the partner names their message (`earlier`), and code looks only at whether it was said after the stop: that it means this task is the partner's reading. Turned back, it is told what they said since, word for word, or that they said nothing. With haiku and
  a stop that ends when another task is done: 5 of 5 went on with that list in the refusal, 1 of 5 with the hint alone; 5 of 5 left it stopped on a message about something else.
- **A stop on a task that only waits holds the wait.** Whoever presses it there means that. The wait is put away with the place of the stop, the card says it was left stopped, and
  Continue or their next words bring it back if it isn't over. It looks at once then, so what came true meanwhile is said and not lost. An hour that has passed by then comes at once. A
  deadline that has passed ("wait until 6 at most") is dropped by the tap, and their words give it one last look. Rounds rest and come back with it.
- **The page of a stopped task keeps the wait where it stood**, on every screen: what it waited for, one line on why nothing comes now (or that its time has passed), and
  Continue, the same button as on its row. All of it is read from the card (`truth.held`), so two devices show the same. Continue on a task that only rested sets the wait again and starts no turn:
  told to "continue", an agent could take that for leave to go ahead without what it waited for. Where the Stop cut a turn off or held a word, Continue tells the agent to go on.
- **A stop stands where it was asked for.** "Stop it, and go on when the build is out" is one message: the stop made in a turn of the partner's keeps the place of that message, and a wait from
  the same message counts as after it, in either order of the two calls. A wait from an earlier message stays held. A later stop is never moved back by an earlier one.
- **What they asked for isn't a word of theirs when it comes.** It keeps its cause (a result, a rhythm) and carries one more fact, `wanted`: they asked for it after the stop. That lets it
  start the task; it never answers a question the agent has open. When it can't come true any more, or ran out, under a stop: nothing starts, the agent hears it with their next
  words, and the card asks them. One from before the stop stays quiet. With the task's computer away it is kept, and said when that is back.
- **Which message is their word for a stopped task.** In the partner's turn, any message of theirs from after the stop. Not a tap that says hold, another task's card, or a forwarded
  message; a reply on another task's words has to be named in `earlier`. So "thanks, what's the weather?" would let the partner start it: code can't tell, and doesn't pretend to. The other way
  round, every message named, a plain "go on" would need two calls, and a wait set without the name would stand still for good, which is worse.
- **What was to be heard first isn't lost.** A stop that comes while a session opens holds the brief (with its pictures and files) or the record a new session starts from: on the Log as a
  line that waits, ahead of everyone's words, and said once with the next ones, over a park or a restart too.
- **It holds what asks for nothing:** a merge with nothing beside it, to finished work, kept for its next turn, never dropped. Passed checks and other tasks' findings were useful
  too often. **Not the reminder after a report that said done.** Holding it was built and taken out: of 84 in the real week, 11 brought new evidence or
  a report that no longer said done (1 in 8), and no fact at hand tells those apart: not the news before it, the evidence in the done report, what the task had written or how
  long it had answered. No evidence in the done report was the one clean group (0 of 12), but 11 of the 12 were one task.
- **An end that a timer takes back: for ordinary tasks the reading of D1141 already ends it; for work with a list the list does** (D1241). Measured read-only on the author's Log, 2026-12-15 to 29, 2,729 done reports, 513 tasks. In rounds a task gave itself,
  "done" was followed by another wake and another "done" 432 times in the first two days, 122 in the next eight, 9 in the three after D1141 and once in the last two, since D1059, D1141 and D1214 (VERIFIED as counts; the last stretch is 8 reports, so few). Of the 45 wakes that brought
  other words than the time before, all read by hand, one brought news the finished work had waited for. So nothing would be gained by a second rule, and a blunt one ("done ends its rounds") would also stop the three tasks in 19 whose person had asked them to keep going.
  A single timer or watch still set at "done" (117) is no round and stands: a merge, a review, a test's end. *Corrected:* an earlier version of this note said a one-off task is woken for ever after "done". That was a core without the reading model; a home has it.
  **What was missing was the list's own end.** When everything on it is ticked, code knows, and no reading is asked. `finish` now ends the rounds the task gave itself first (`by: "rounds"`, `rhythmBy: "task"`, no fixed time). A rhythm the person set stays.
- **It counts, and doesn't judge by count.** In the real week, what a budget would have held was useful nearly as often as the rest (30 to 44% against 46%). So a budget only
  is read out of the causes afterwards (`scripts/turn-door.ts`, counts only), with the turns begun while the last one wasn't heard; it never silently holds.
- **On the real week** (4,401 turns the person didn't start, the rule run over ids, kinds and counts): 14 wait or join another turn: 2 merges start nothing, 11 go in with
  the person's unread word, 1 waits for a stop. So the door saves next to nothing by itself. Its worth is the word of the person's that holds everywhere, and
  knowing why each turn started; the many turns of rounds and news are the decider's.
- **The runner opens turns by itself for a closed list only:** going on after a restart, a background job that ended, a failed turn once, the first brief.
- The partner passing on the person's words, or their answer to a card, counts as them. Its own ideas go through the door like anyone's: under a stop it hears that, and why.

**The decider, for work with things.** Record and facts in; out comes one action for each free session, per thing and not for the work as a whole.

| | If | Then |
|---|---|---|
| 1 | A word of the person's isn't taken in | Take it in. Not possible for an hour: ask |
| 2 | Their newest word says stop, or not yet | Nothing starts |
| 3 | Its session is at work and moving | Leave it; only news that changes this very turn goes in |
| 4 | We don't know: not heard, no sign of moving | Wait to a named time, then the next line |
| 5 | Its computer, account or agent can't go on | Move it or hand it over |
| 6 | Its last try failed to start | Mend, within its own count |
| 7 | It was found wanting | Its maker hears it, named |
| 8 | It is made, or changed since its check | Have it checked; for taste, show it to the person. After three rounds, say so and go on |
| 9 | It is ready | Start it |
| 10 | It waits for something that comes | Wait, with its name and until when |
| 11 | All is done | Look at the whole, then show the person |
| 12 | None of these for any thing | One question |

- **An action has one record**, the runner's own line for accepted words, checked again where the turn begins. No second ledger.
- **Two works on one pull request or the same files** are a fact both see.
- Meaning stays with models, which write their answer into the record (principle 21).

## 7. The other ways

| Way | Why not |
|---|---|
| Finish §14 as it is | Quickest, and the simulation gets greener. It leaves two engines and a table of exceptions that every new feature must remember |
| An AI manager that runs the others | Its state is a session again: it forgets, costs tokens to do nothing, and stops the way the others stop |
| A project container with shared instructions | Gives a subject a place. Holds no state and starts nothing. Two things in it are right and are taken: who talks doesn't build, and one page everybody reads (§5a) |
| Rewrite the core first | A hundred thousand lines carry real homes. Nothing would be proved for months |

## 8. Proof before it acts

- **A. A real week, replayed.** It can count starts after a stop and unread words. Hours and messages are only estimates, because after the first different action the real week no longer follows. The decider runs over a copy of a real Log and only writes what it would have done. Compared with what happened: hours
  standing still, starts after a stop, messages per finished thing.
- **B. One long session against one per thing.** Done; below.
- **C. The random simulation** already written, on the rules. Done with ten lives, twice; below. Not the 100 runs first asked for: ten were enough to see that it fails.

**What A said** (VERIFIED as counts, 361 tasks, one week; judged differences: 30, by structure only). Of 30 places where the first table and Ducter differed,
the table was right in 11, Ducter in 14, five unclear. Written as first drafted it would have restarted rounds that had just finished and shown 1,510 things to the person in a week.
It lacked: rest, move, mend, news during a turn; and with "stop" above "unread" the word that lifts a stop would never be read. Messages for each finished task
would fall from 23 to about 15 to 19, not by half (ESTIMATED). Clear waste, whatever is decided: 213 of 375 reminders to report went to tasks whose last report said done.

**What B said** (VERIFIED, 12 counted runs, Haiku, the rules fixed beforehand). One made-up program, 13 things that share code and one change of mind; hidden checks on the last commit, of 64.

| | Passed, three runs | Cost of a run |
|---|---|---|
| One long session | 60, 52, 55 | $0.21 |
| One long session, given each thing's text again as it begins | 59, 57, 58 | $0.31 |
| A session per thing, with a note for the next | 58, 61, 56 | $0.44 |
| A session per thing, no note | 58, 58, 61 | $0.45 |

- **No difference beyond the noise.** By the rule set before, one counts only when all three runs of an arm lie on the same side of all three of another; none do. The note changed nothing either.
- **It can't speak for** strong models, windows of the normal size (these were kept at 100,000 tokens), or work compacted hundreds of times: here it was three to eight times a run.
- **What failed, failed in every arm**, and is what §5 now guards: a thing built from its name after a compaction, and the person's rule rewritten in a file.

**Where the plain rules of §6 go wrong, and whether a model would do better.** The fourteen of A's thirty in which Ducter was right, by kind. The last column is our judgement (INFERRED): no model was asked.

| The rules did | Cases | What was missing | Would a model get it right? |
|---|---|---|---|
| Waited, because a wait was set, while other useful work was there | 5 | Whether what is left depends on what is waited for | **Perhaps.** With things on a list and "after" written down, the rule sees it too. Without, somebody has to read it |
| Started again a round that had just finished | 3 | That it rests until its clock | No need: a fact |
| Tried a failed start again, or acted on an old state of a pull request | 4 | That the start failed; how old the state is | No: a model is misled by a stale fact as well |
| Rested although its rhythm was due | 2 | The clock | No need: a fact |

And three outside that count:

| The rules did | Seen | What was missing | Would a model get it right? |
|---|---|---|---|
| Held a reminder after "done" that would have brought something new | 11 of 84 | No fact at hand tells these from the other 73 (§6) | **Unknown.** It would have to read the report's words. Cheap to try on the same 84 |
| Asked or showed after every answer in a talk steered sentence by sentence | by walking through | That the person is speaking with it | No need: rest when the last turn was theirs |
| Acted on a pull request whose state flips | among the five unclear | How long a state has held | No: wait until it has stood for a while |

**Decided: the decider is plain rules, and no model** (2026-12-29). In 5 of the 14 a model might have helped, and with things on a list the rule sees those too; the rest lacked a fact, and a model without the fact is wrong as well.
The rules are `piece-check.ts` (`one-work.md` §14), behind `DUCTER_PIECES_CHECK`. **What would change it:** on real work with a list, one wrong choice in five or more where every fact was at hand and somebody reading it would have chosen otherwise.

**What C said: past half of what is possible, and only with the door's rule on ends** (VERIFIED as counts of a scripted world, no model; ten lives of four days a row, research/340 §6). *Hurts* adds to each life an end date that a nearer one replaces, a night with the
computer away, a restart in a turn, a usage limit, a review that says no twice, and a change of mind. *Two AIs* is the author's shape: two AIs signed in, three computers, the work on a laptop that goes away, half of the first things building on another.
*A perfect driver* is a small model of the same chances, not the core (ESTIMATED, 1,000 lives).

| | Finished | A perfect driver | Ticked | Starts for each | Questions for each | Longest standstill |
|---|---|---|---|---|---|---|
| Plain | **8** of 10 | 5.4 of 10 | 106 of 140 | 7.0 | 0.72 | 45 min |
| Hurts | **3** of 10 | 3.5 of 10 | 120 of 174 | 7.4 | 0.84 | 55 min |
| Two AIs, plain | **5** of 10 | 8.9 of 10 | 124 of 153 | 7.9 | 0.64 | 70 min |
| Two AIs, hurts | **6** of 10 | 7.8 of 10 | 116 of 156 | 8.1 | 0.73 | 55 min |

**These rows play in the script a rule the core didn't have when they were run**: the end of the list ends the rounds the task set itself (§6). It is built now. Without it: plain 1 of 10 with standstills up to 605 minutes, two AIs with hurts 1 of 10. The same
two shapes with two AIs before this round, on the rules as they were: 1 and 0 of 10. Ten lives are few: plain has lucky ones, and one life more or less moves "two AIs, plain" to either side of half.

- **The standstill of 425 minutes** in the round before (plain life 2, traced): at 86.3 h the last of 19 things was ticked and the check said the work was over. In the same second the task's own timer took that back, and again every five minutes, until its computer was back at 95.6 h.
  No work stood and nobody had a next step, because there was none; it even asked the person about a late round of finished work.
- **The last tick is the end.** A report or a last call is no longer needed for it (`one-work.md` §14).
- **A second seat needs no new permission.** The person has already set who does new work and what happens at a limit; the big-work path went past both. Now a thing nobody has begun is opened as a task of its own through the same choosing as every new task, when the
  work's own session can't go on. What is under way follows their limit setting. In the two rows with two AIs 144 things were opened so, and 103 of them made there.
- **What no setting covers, and is left alone:** what was made on a computer that is now away. Nothing that builds on it can begin elsewhere unless it was pushed or copied out before.
- **What still holds the work** with two AIs: the laptop away (226 of about 1,600 hours), and limits (163), because what is under way waits for its AI unless they chose otherwise.
- **The late-round question** ("was due for a round at …") still comes for work with a list whose computer is away, beside the check's own. It is the same misreading of a timer as rounds, and still open: §6 ends rounds only when the list is done.
- **Starts counted after a stop: eight, in two lives, and none was one** (VERIFIED, each followed in the Log). Two came at 17:00 of the date the person had named ("go on from …"), in the minute it came. Six came after the Stop button and then words of the person's to the same work; the door wrote
  down at those words that the stop no longer stands, before the first start. Any words of theirs end the button's stop, whatever they say (D1229); a stop said in words is read. The script's count didn't know either rule. With both in it, the same ten lives again: no start after a stop.

### 8a. Beside real work, and only writing

`DUCTER_PIECES_SHADOW=on`, alone, off by default. With `DUCTER_PIECES` on it does nothing. The same list and the same check (`pieces.ts`, `piece-check.ts`), not a copy, run over a view of the Log that can't be written through (`pieces-shadow.ts`). Where the check would send words, ask, open a task, have something
looked at or end the work, it writes one line and stops there; where it would leave the work alone, it writes why and until when. Each line comes once for a stop, however long that lasts and however often Ducter starts again meanwhile.

- **A file of its own, `shadow.db`, not a stream of the Log.** Every line in the Log moves the number of each later one, which every client gets, and its words are found by a search. Nobody else is given this list or this check: no screen, brief, record or tool list can show it. VERIFIED with a day lived twice, with the switch
  and without: Log, search index, frames to a client, each session's record, tool lists and everything sent are the same byte for byte. Deleting the file loses nothing else. A move leaves it behind, and so does a backup (`NOT_CARRIED`).
- **The home never waits for it.** What it has to know of all tasks at once (who hands things to whom, how often each reported) is read in pages of 200 lines, giving way after 10 ms, and kept in `shadow.db` with the line it got to: the next start reads only what is new. Work that comes due in the same moment takes turns too. VERIFIED on a
  made-up Log of 850,000 lines, on a Mac: before, it held the home for 1.9 s at the start and 1.1 s once more; now 54 ms at most alone, 80 ms with 84 lists and 18,700 lines of its own, and the longest hold of a whole home is the same with and without it (about 100 ms, the home's own). NOT KNOWN: a slower disk.
- **What is read:** work with at least six reports that other tasks help with, or whose goal is in more than one part, and work that has got its list so. A long task on its own costs nothing.
- **At most 60 readings a day** by the cheap model, the whole home together. Used up, it writes that once and tells nothing more until the person's next day, since it would be guessing. ESTIMATED from a cent a reading (11 for $0.10, research/340 §4): a day with 30 done reports about $0.30, up to $0.60 with
  the progress reports between them; the ceiling is about $0.60. What each reading used is in the file. It counts toward the person's plan like any other small reading, and isn't on the Usage page.

- **With every switch off, nothing is different for anybody.** Two homes of the same code can't show that, so one scripted life is held to a record made by code that had none of it: Log, what each session is given and told, records, tools, frames, each question to a small model
  (`off-is-base.test.ts`); and a workbench with one page keeps its tab, on the web and the Mac. Whoever changes something for everybody writes the record anew, and the difference is there to read.

On a server: a line `DUCTER_PIECES_SHADOW=on` in `~/.ducter/env` (the unit's settings file) and `systemctl --user restart ducter`; off again without it. The script runs there with the release alone (`BUN_BE_BUN=1 ducter shadow.js`, its first lines say how).

`bun scripts/pieces-shadow.ts <data folder> [taskId]` puts each line beside what happened. How to read it, and which numbers decide: `one-work.md` §21.

## 9. How we get there

1. **The door, with causes. Built** (D1229). All tasks. Holds only the kinds above.
2. **The agreed page** (§5a) **and the three rules of §5: built**, behind the switch. The rules that decide are built and off; the last tick is the end, and things not begun go the way of a new task (§8, C). **Next: they run beside real work and only write (§8a, built, off).**
3. **New big work**, behind the switch, one real piece watched. Work under way isn't converted.
4. **Then, where the door's own log shows two mechanisms at odds, one goes.** Limits can go alone; pull request news, next steps and the reminder go together. No plan to
   remove them all: a rhythm the person asked for is their will, and Keeps stay.

Kept from `ducter/big-work`: the record, its page on the web and the Mac, the sorting of work under way, the simulation, and the lessons of its check. Its one answer to
"do they want it on" moves to the door, so there are never two.

## 10. What would prove it wrong

The things can't be named ahead for most real work, so the list is always being rewritten. Or, in the simulation, it doesn't finish far more than one life in ten with fewer than 6.8 starts and 0.9 questions a thing. Or on real work a thing is still reported done that was built from its name.
