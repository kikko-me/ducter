# 344: What belongs to what, by record instead of recency

2026-12-31, for D1266. The question: where does Ducter attach one thing to another because it was the
latest, what went wrong from it, and what record should each place read instead?

Method: the code of core, partner, web and Mac read for "latest / last / most recent" that decides what a
thing belongs to (sorting, language and "are they here now" are left alone); a read-only replay of 14 days
of one busy home's Log, ids and kinds first, the words read only to label. Made-up openings for the
folder read. Every number is **VERIFIED** (measured) unless marked.

## 1. What happened

One evening, within an hour: a request for a status watch; Ducter's own repair task for it in a
repository we call A; and a research task about product B that the person opened themselves from New task.
The research ran in repository A and was pushed there; its card hung under the watch request, which was
printed on it as how it began; its result came in one message with a paragraph on the watch, and
its report was said twice.

One cause: belonging was guessed from recency.

## 2. The places that guessed

| # | Place | Guessed | Went wrong | Reads now |
|---|---|---|---|---|
| 1 | a task's card, `subjects.ts` | the latest message before the opening | 211 of 492 cards under a message that isn't their recorded start | the task's `cause` |
| 2 | how it began, `backstory.ts` | the same | somebody else's sentence quoted as the origin | the cause, or the task's own words |
| 3 | New task's folder (home, web, Mac) | the folder any task used last | Ducter's own repair picked the person's folder | their pick, else their words, else none |
| 4 | the message a report turn answers | the first report's task | a line about two tasks under one of them | the message, when all the reports share it |
| 5 | "you asked X two hours ago" for a message to an agent | the latest message before the card | another matter's words quoted | the message the card was asked on (`askedOn`) |
| 6 | a partner's card in a chat thread | the person's latest message, 15 minutes back | a card in another matter's thread, seen by others | the turn's own message, else the person's own conversation |
| 7 | handing words to a second partner | the latest message | the wrong words marked as passed on | the turn's message that holds them |
| 8 | how a phone call went, with no known call | the latest call | an outcome written on another call | the only open one, else it says which are open |
| 9 | the lines of a many-things message; an app's ask | the last of the turn's messages | lines under the wrong one | the message the lines were copied from |
| 10 | a correction by a tap | any recent "that's wrong" | could correct another memory | this turn's tap |
| 11 | the messages a task is given as its words | all the turn's messages | another matter's words given as its own | the messages the call names (§7) |

Kept, as they attach nothing: the order of lists; the computer a new folder is offered on first (shown,
one tap to change); a project's New task taking the branch and agent used there last.

## 3. Labelled by the words

Of the 211 cards of row 1: 97 are timed rounds of Autos, none of them started by the message they hang
under. Of the other 114, about 16 really were started by it, about 11 hang under a later message that took
the same work up again, about 3 are unclear and about 84 are about something else. So some 181 were truly
wrong and some 27 the same matter. "Not its recorded start" alone would have overstated it.

With the new rule on the same 492 openings: 27 have a message, 2 their own words, all read as right, and
none is wrong; the other 463 say nothing. Counted again at the end, by ids only, on a window a few hours later: 497
openings, 23 with a message, 2 with their own words. Openings from before the record can't say more with certainty. A
partner's acknowledgement is no proof: it answered the last message beside whatever else woke the turn.

## 4. The folder, read from the words

A small model gets the words and the known folders' names and paths, nothing else, and has to copy the
words that name the folder; code checks they are really there. Anything else is "no folder".

| Openings | Reads | Wrong folder | None where one was named |
|---|---|---|---|
| 51 made up (zh and en, developer and consumer, two matters interleaved) | 153 | 0 | 0 |
| 32 real ones, clipped, on that home's 10 folders | 96 | 4, see below | 55 |
| The same 32 with the second wording (computers, quoted words) | 96 | 3, see below | 57 |
| 16 made up: a computer named, only talked about, a folder only quoted | 48 | 0 | 0 |

**What they get in all, on the 96:** the folder they picked, or rightly none, without a tap in 89; with one tap on the offered folder
in 7; a wrong one in none. 60 of the 89 are to-dos of a GitHub repository, which start in that repository by the to-do's
record, with no read: every wrong read and 50 of the 57 "none" are among those, so no read is made there. (An earlier count of the first run said 0 wrong; it had taken those four for right.)

Half answered within 3.4 s. Nearly all of the 57 are titles from to-do lists that name no folder.
The research opening of section 1 reads as product B, 6 of 6. A first wording took "install or update X on a computer"
for work in X's repository, 14 of 64; using a finished program isn't work on its files.

## 5. One message about two matters: turns or messages?

3,441 partner turns in 14 days, from about 100 to 571 a day. 615 (about a fifth) held news of two or more
asks; 480 of those spoke. A sample of 45, read: about one in ten mixed them, some four messages a day.

| | A turn for each ask | One turn, each message under one ask |
|---|---|---|
| Extra model turns | about 58 a day, +24% | one correction, only when a message can't be placed |
| Input read again | about 217,000 tokens a turn (median) | the same, for the corrections only |
| Longer until the later news | about 49 s (median) | none |

The second is cheaper, and code can hold it: the message names its ask, code sends them apart.

## 6. Can another matter's words reach a session as its own?

- **A task:** yes, in one way, row 11: two messages read in one turn both went to each task opened in it.
  No opening of these 14 days was recorded with two messages, so it was waiting to happen. Otherwise a task's words are taken by seq, and a reply or a quote on another task's words stays there.
- **The partner:** it reads every matter in one conversation, by design. The state of its tasks comes under each
  task's own title and id, and asks and marks by task id. What it lacked is which matter each piece of news belongs to
  when several arrive at once, which is section 5.
- **An asked question or a stand-in's answer:** reads the task's goal and own words, never the latest message.

## 7. Several messages in one turn, after

The first version gave a task the messages its lines were copied from and, when nothing said, all of them. An independent check found
4 of 6 such tasks on Haiku holding another matter's words. Now the call names them (design/context.md). 22 made-up turns,
12 with two things and 10 with three (new ones, words for running tasks, a task's news beside a message, one ask about two tasks
beside something else; zh and en), each run twice, every run graded by itself:

| | Haiku | Opus |
|---|---|---|
| Runs | 44 | 44 |
| Tasks opened or messaged | 71 | 78 |
| Holding another matter's words | 0 | 0 |
| Calls that came back for not naming one | 1 | 0 |
| Messages about two asks | 0 | 0 |
| Told the same thing twice | 0 of 150 answers | 0 of 152 answers |

Before the last fixes a thing was acknowledged twice in 7 of 52 on Haiku and 31 of 61 on Opus: Opus calls first and writes its
line after, by which time code had said one of its own.

**Main on the same turns (2026-12-31).** The branch now also takes one more look, unseen, when a thing has no line or a call came
back and was never made again. Same 22 turns twice, same grader; correction turns are 5 new ones where the last message corrects
the first, four times each. Main is 0.1.369's partner with only this eval copied in.

| Turns with no fault | Haiku, branch | Haiku, main | Opus, branch | Opus, main |
|---|---|---|---|---|
| Several things | 44 of 44 | 0 of 44 | 44 of 44 | 2 of 44 |
| The last corrects the first | 20 of 20 | 0 of 20 | 20 of 20 | 0 of 20 |
| Lines that promise with nothing begun | 0 of 153 | 0 of 99 | 0 of 152 | 1 of 105 |

- Main fails nearly all of the first row because its tasks hold the other thing's words and one message tells of both; that is
  what this work set out to change, so the row measures the rule, not the quality of the answers.
- **The correction grader was changed after its first results.** It first asked only that some task hold the correction: branch 19 of
  20 and 16 of 20, main 18 of 20 and 20 of 20. Read by hand, Opus on the branch had asked "Friday morning, which salon?" before opening
  anything, which is right, and main had passed by putting the haircut's correction into the task about slow tests. It now asks
  that no other task hold it, and takes a line about the thing when no work on it has begun.
- An independent check saw a thing told twice in 6 of 8 correction turns. Its cause was in code: a line about two letters
  counted for neither alone. None in these 40; the grader knows a thing by its words, and missed one Haiku line that said
  the gifts were "all under five hundred" after listing them.
- Earlier turns of this branch, before the look, had a promise with nothing begun in about 6 of 165 on Haiku, 0 of 119 on Opus. None
  in the 44 here is too few to say it is gone.


**Which commit each was measured on.** The table above ran before three later fixes to the look and the lines (951ad57e7, d87e26206,
9e7eabbdb) and the merge of 0.1.376. After an outside check the correction grader was written anew: it goes by task (id, title and
words) and by the message each line stands under, and is held to that check's nine wrong and five right transcripts
(`promises.test.ts`). The saved correction runs, graded again by it: 0 of 40 with a fault on the branch, 40 of 40 on main.

**Corrections on the final commit (a45d3312f).** The same five turns.

| | Haiku, 10 each | Opus, 3 each |
|---|---|---|
| A task holding the other thing's words | 0 of 50 | 0 of 15 |
| Work begun without the correction | 0 of 50 | 0 of 15 |
| A line with the old value, or the same thing told twice | 3 of 50 | 0 of 15 |
| "I'm on it" and nothing started | 2 of 50 | 0 of 15 |

41 passed as first graded. All nine others were read by hand: four were the grader's or the judge's miss ("the budget is 500 now" right
under their correction had counted as nothing said of it, now fixed and tested). In the last row Haiku made no call at all. Two of
Opus's 15 were marked for a promise and are none: "Friday morning then. Which salon?", asked before anything can begin.

**"Nothing needs you" with an offer open.** `offers-let-be-en` passed 1 of 5 on the branch and 2 of 5 on main. The partner's input was the
same on both, character for character: the window starts at the person's first message, so an offer made before it was only a line
"not shown". One line now says it stands. After: en 5 of 5, zh 5 of 5 (main: en 2 of 5, zh 4 of 5).

**A Slack thread about a pull request.** `wp-slack-thread-pr-zh` passed 7 of 10 on the branch and 6 of 10 on main (Haiku, two rounds of five
a side): alike, so the run stopped there.



## The whole partner eval on the final commit

VERIFIED (2026-12-31, Haiku, `2026-12-31-haiku-own-context.md`): 395 of 465, against 385 of 455 before; `matters` 5 of 5. Eleven
scenarios went from failing to passing every time, five the other way (0 of 3 each): a long answer said aloud, "what do you know
about me", a sign-up, a task that stopped partway, "back after lunch". None is about whose task something is. Run five times each
on this branch and on a tree without this change, they passed 13 of 25 on both, so they are coin tosses the first run had won, not
an effect of this change.

An earlier whole run, before the last rewording of the branch's lines, had 391 of 460. Its ten regressions, five times each: 25 of 50 on the
branch, 34 of 50 on main, so not all of it was chance then: `offers-let-be-zh` was 0 of 5 against 5 of 5 and `wp-slack-thread-pr-zh` 2 of 5
against 5 of 5. After the rewording and the line above they are as given there. The correction turns are not part of the whole eval.

## Implications for Ducter

- Record what started a thing when it starts; one reader; "no record" is an answer and shows nothing.
- A default taken from the last use is a guess about somebody's intent. Read the words, or leave it empty.
- Where a wrong attachment reaches other people or states a fact about the world, refusing beats guessing.

**Summary.** Eleven places attached things by recency. Each now reads a record or says nothing. On 14 days
of real openings the origin is right or absent, never wrong, no opening got a wrong folder, and in 88 runs of turns with several
things no task got another matter's words.
