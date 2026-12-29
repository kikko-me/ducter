# The work, not the session: what carries a big piece of work

**Status: agreed 2026-12-29 (D-PENDING-ENG; §5a D-PENDING-FRONT), built step by step and revised as it is. The door (§6) is built (D1229); the agreed page and Ducter in the work's talk (§5a) are built behind a switch that is off. Neither has been tried on a real home; nothing else is built.** It keeps the page and the words of
`one-work.md` §13 and §15 (branch `ducter/big-work`) and replaces its §14, the check. Trial A (§8) has run and took away half of the first idea; trial B is running.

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

## 5. One thing, one session

A session begins from the record: the words that hold, its one thing with what counts as done, the work's branch, and the shared files that hold what
earlier ones settled. It stays with that thing through its corrections. The next thing starts a new session.

- A crash, a limit, a sleeping computer or another agent costs one thing's progress at most.
- The window stays small, where models work best. 231 compactions become none or a few.
- To the person nothing changes: one task, one talk. The session behind it is changed today too, at every compaction, and says so nowhere.
- **The risk is real:** what a session learned and never wrote down is lost. So each leaves a short note of what the next should know, in the
  repository when it is about the code. Whether that is enough is trial B, not an opinion.

**Results come together one at a time.** Each thing is one small change onto the work's own branch, checked by itself. After each stage somebody looks at the
whole, because twenty-eight good things can make one bad app.

## 5a. Who talks, and the one page that is agreed

**Agreed by the author 2026-12-29 (D-PENDING-FRONT). Built 2026-12-29 behind `DUCTER_PIECES`, off; not tried on real work.** Only for work with a list. A small task stays as it is: the one who does it answers.

**What was missing.** §5 gives each thing its own session and never said who the person is then talking to. The one that builds can't be it: the
largest task was compacted 231 times in a week, so what it answered from was its own summary of its own summary. And what the person had decided stood in
their old messages, where a new session has to find it and the person can't see whether it did.

**Who.** *The author*, days into a rewrite, asks "can I use it yet?" and wants an answer now, from somebody who knows the whole. *Someone with a trip* says
"too expensive" once. *A fresh user with one small thing* meets none of this. **Before:** say it again, and wonder who heard. **After:** it is on the page, and
everybody at work has read it. **How it starts:** by itself, when the list appears. Nothing to make, nobody to choose.

### Ducter itself answers

- **The same partner, in this work's talk**, with a session of its own that starts from the record: the agreed page, the list, the last reports. It answers, splits the
  work, and says what stands. It has no tools that write code, so it is never busy when the person speaks, and its window stays small.
- **It is no go-between.** D1193 came from words that were bent on the way. So the person's words go whole, at once, to the record and to the sessions they are
  about (D1194's reading), through the door as their words. Ducter answers beside that. What it adds is its own marked note (D1198), never their sentence said again.
- **Opening a thing is talking to the one who makes it**, directly. What is said there and holds for all reaches all (`one-work.md` §15 on `ducter/big-work`).
- **It says what it knows and from where.** A question only the maker can answer goes to the maker, and Ducter says that it asked. It never guesses a detail of the code.
- **It is woken by the person, and by what the decider hands it**: a stage is done, a question that is theirs. Reports, checks and merges don't wake it.
- **When it changes over.** The task's own agent goes on as the maker of its thing. The talk says so in the line that announces the list, and the box then says 跟 Ducter 说.
  With 不要清单 / Don't keep a list it goes back.
- **The main conversation knows the same.** Asked there, the partner answers from the same record, so there are never two accounts of one work.

### 说好的 / What we agreed

One short page on top of the list: what it is for, what they decided, what counts as done, what stays out.

- **Only what the person said or said yes to is on it.** An idea of Ducter's is a question or a note until then, and never stands among their decisions.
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
- **Ducter's answer is a fresh session each time, not one long one.** It is given the page, the list, the reports and the last of the talk, and has no tools. A session that lives for days
  would be compacted like the maker, which is what this is to end; and nobody has to renew it. The cost is reading the record each time.
- **An edit is brought to sessions at work only.** One that rests reads it before its next turn: waking everyone for one line would start work nobody asked for.
- **After a compaction the page is given again where the agent lost it.** Codex keeps the user's messages through one (up to a limit), Claude Code doesn't. Read means that it went into a turn that was really heard.
- **Which sessions belong to the work** is known from the hand-overs between them. One opened without that link gets the page the moment the link appears, not before its first word. The decider of §6
  opens sessions itself and closes this gap.
- **Ducter suggests a line, never one for the list.** A yes makes it the person's word, and the list reads their words anyway. One way in.
- **A line said about one thing names that thing.** "A bit larger" means nothing on a page that everyone reads.
- **When Ducter can't answer within a minute, the maker does**, as in a small task.
- **Two devices, one line:** both stand, with 留这条 / Keep on each.

### What the eval showed (2026-12-29)

`packages/partner/eval/front`: made-up work of 12 things on Haiku, twenty questions and changes, put to (a) the maker's session compacted twice and (b) Ducter from the record. Three runs; between
them the judge was given the whole story and (b)'s faults were fixed, so only the last is the code as it stands, less one later line about the answer's language.

| | (a) the maker | (b) Ducter |
|---|---|---|
| Right, run 1 (20 answers, same answers judged again with the whole story) | 16 | 8 |
| Right, run 2 (40) | 31 | 20 |
| Right, run 3 (40) | 34 | 33 |
| A change reaches the next session word for word, run 3 (12) | 2 | 12 |
| ... and the line it replaces is gone, run 3 (12) | 2 | 9 |
| First answer, median, run 3 | 5.0 s | 6.2 s |

- **The page earns its place.** Words arrive whole with it and almost never without it.
- **Ducter's answers do not, yet.** They are no better than the maker's, and later. By our own measure below this half fails: 7 of 40 were judged wrong (read by hand, about 3 are, the rest are the judge's), where
  one in twenty was the limit, and the first answer comes a second later. (a) is flattered: its history was small and two compactions
  aren't 231, and its wait for the step in hand isn't counted. (b) is flattered too: its faults were found and fixed on these same twenty questions.
- **So the two are not one decision.** The page can go on without Ducter answering: the maker answers with the page in hand, as in small work. Before Ducter answers in anyone's big work, compare the two
  on one real piece of work that has gone on for days. If it isn't clearly better there, leave the answer with the maker.

### Weighed

| Other way | Why not |
|---|---|
| A project the person makes, with a lead they choose, instructions and settings | Clear at a glance. But it is a thing to make, keep up and close, and by itself it starts nothing. The work's own name in the column is the place |
| The main conversation answers for every work | Thirty things and a dinner in one talk: what the author called interleaved |
| The newest maker answers | Knows one thing in thirty |

**The cost** is one more session, and one more voice that can be wrong. **What would prove it wrong:** the person repeats themselves to a maker; Ducter's answer differs from what the
record says in more than one of twenty; or an answer in the work's talk comes later than it does from a maker today.

## 6. One door for every turn, one decider for things

**The door, for every task.** Whoever opens a turn gives its cause: the person's words, an answer, a result that came back, a rhythm, news, a nudge. One function lets it
through or holds it, and writes down why. Built in `turn-door.ts` (protocol): fourteen causes, one pure function, no switch.

The draft said two places in the runner see every turn. They don't: ten more opened one past both (a restart, a computer that came back, a move, an
ended process, a first brief). All of them end in one function, `sendTurn`, so the cause is a required argument there and in `Runner.send`; the door is
asked where words wait, and again as the turn opens, for what came while a session was opening. The runner is always the home's, so a worker's version doesn't matter.
**One kind of turn it can't hold: the agent's own.** Claude Code begins a turn by itself when a background job of its ends; Ducter learns of it once it runs.

- **It holds what goes against the person:** a stop of theirs (of a part, such as its rounds or goal: news and next steps only), and a word of theirs still
  unread: the turn is that word's, with what Ducter had to say ahead of it in the same turn, so nothing is read out of order.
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
- **B. One long session against one per thing.** The same made-up work of about twelve things that share code, a cheap model, three runs each: things that pass hidden
  checks, contradictions between things, tokens, and what was lost between sessions. **If the long session wins, §5 is wrong** and the rest stands without it.
- **C. The random simulation** already written, on the new decider: at least 100 runs, and it must catch old faults put back.

**What A said** (VERIFIED as counts, 361 tasks, one week; judged differences: 30, by structure only). Of 30 places where the first table and Ducter differed,
the table was right in 11, Ducter in 14, five unclear. Written as first drafted it would have restarted rounds that had just finished and shown 1,510 things to the person in a week.
It lacked: rest, move, mend, news during a turn; and with "stop" above "unread" the word that lifts a stop would never be read. Messages for each finished task
would fall from 23 to about 15 to 19, not by half (ESTIMATED). Clear waste, whatever is decided: 213 of 375 reminders to report went to tasks whose last report said done.

## 9. How we get there

1. **The door, with causes. Built** (D1229). All tasks. Holds only the kinds above.
2. **The agreed page and Ducter in the work's talk** (§5a, built), and **the decider beside**, which runs on real homes for works with things and only writes. All behind the switch.
3. **New big work**, behind the switch, one real piece watched. Work under way isn't converted.
4. **Then, where the door's own log shows two mechanisms at odds, one goes.** Limits can go alone; pull request news, next steps and the reminder go together. No plan to
   remove them all: a rhythm the person asked for is their will, and Keeps stay.

Kept from `ducter/big-work`: the record, its page on the web and the Mac, the sorting of work under way, the simulation, and the lessons of its check. Its one answer to
"do they want it on" moves to the door, so there are never two.

## 10. What would prove it wrong

Trial B goes to the long session. Or the things can't be named ahead for most real work, so the list is always being rewritten. Or, in the simulation, it doesn't finish far more than one life in ten with fewer than 6.8 starts and 0.9 questions a thing.
