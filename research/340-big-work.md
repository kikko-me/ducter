# 340: how a big piece of work lives in Ducter

**2026-12-29, for D-PENDING-BIG.** Counts from the author's own mobile work (given as counts; no words or titles were
read), the code of 0.1.336, readers played by a small model on a made-up app, and made-up long work with a known truth. No
person outside has seen the screens.

## 1. What three days of big work looked like

VERIFIED (counted in the Log by the coordinating session; not recounted here).

| | The task making it | The task reviewing it |
|---|---|---|
| Events | 41,000 | 9,200 |
| Reports | 660 | 211 |
| Gaps over 20 minutes, of 52 hours | 2.6 h | 12.4 h |

About 1,560 checkpoints, 85 pushes, 1,265 build or test commands. 579 file hand-overs between the two. 463 self-checks started, 298
looks by a waiter, 124 next-step nudges (D1214).

INFERRED: it was busy 95% of the time, and its author still said it stops and can't be made out. So more waking isn't
the answer. What was done, left and next existed only in one session's words, and the reviewer stood beside it as a stranger.

## 2. Why the nudges weren't enough

VERIFIED (read in `next-step.ts`, `until.ts`, `quiet-wait.ts`, `task-groups.ts`): D1214 looks at one task when it stops. It has no
clock of its own; a restart takes up stops of the last hour only; dropped, superseded and failed tasks are left out; a
reading that fails three times is silence; and it can name only steps found in that task's words. A group holds at most twelve
tasks and waits for the person whenever a member fails. Nothing knows of a thing nobody has started.

## 3. The readers

VERIFIED as what a small model (Haiku) answered from screenshots, each a fresh session told nothing about the app. These are proxies: they read
patiently and never get tired. Eight of each twelve were given as developers, four as people who don't write code, with a trip in place of the app.

| Asked | List beside the talk, run 1 (12) | Run 2 (12) | List in the middle, talk beside (6) |
|---|---|---|---|
| Must set up or choose something | 0 | 0 | 0 |
| The big task is the same kind of page as the small one | 10 | 10 | 1 |
| "做完 10，还剩 18" understood | 12 | not counted | 6 |
| Named the one box as the place to speak | 7 | 8 | 5 |

- **Run 1 failed** where the open list covered the box on the phone: two of them found nowhere to speak. The box now stays under the list.
- **The question was changed after run 2.** "Point at the one place" made four of twelve point at the hotel or a coloured
  bar. Twelve new readers were asked what they tap and type, and whether they must pick something first: 12 of 12 type in the box,
  one taps the row first, none thinks they must pick. Asked how sure they were, five said unsure, mostly because no
  colour setting is to be seen. So the target ("at most one unsure") is met by what they do and not by what they say.
- In run 1, 4 of 12 called a row "a separate task". Nothing on the page depends on it.
- Words changed because of readers: "10/28" was read as a date; 说好的 meant nothing, 你定过的 was guessed; 撤销 after the line was taken
  for undoing the work, now 不要清单; "one more after these" hid the only one left, now shown; the arrow on the phone got 看清单.
- An earlier round: with "starts by itself when …" on the next things, every reader who saw them knew nothing had to be done.

## 4. Sorting a list out of running work

VERIFIED on made-up work (`pieces.ts` with Haiku; 60 to 660 reports, 16 things asked about: 14 real ones, 2 that must not appear; new wants on the way, one thing taken back, one finished thing rejected).

| | Runs | Things found with the right state | Shown as done and wasn't | Extra |
|---|---|---|---|---|
| Every report names its thing in quotes | 6 | 96 of 96 | 0 | 0 |
| No quotes, half the names in other words, checks that give only a pull request's number, the plan in one report | 6 | 96 of 96, two of them under the other word | 0 | 1 thing twice under two words |

- **Cost:** 1 to 3 readings, $0.002 to $0.014 and 20 to 74 s to catch up. ESTIMATED from that: under a dollar for three days like those in §1, at one reading every ten minutes.
- **It never touches the session.** It reads the Log. A test counts what is sent during a catch-up: nothing.
- **Where it fails, seen:** two words for one thing become two things. **Where it will fail, not measured:** reports that never say which thing they are about; plans
  that change shape halfway; things that are a feeling, not a feature. Real reports are longer and messier than these. The made-up work
  was written by the one who wrote the prompt, so the figures are an upper bound.
- **When unsure** it says so on the thing and counts it as left. A line that proves something is chosen by the model and checked by code: the maker's own word never closes a thing.

**Over real work, once.** VERIFIED (counts only; the text was read in place, kept outside the repository and deleted): a history of about 670 reports, 228 of
them the reviewer's, and 48 of the person's own lines. 11 readings, about $0.10 and ten minutes. 19 things: 13 begun, 2 made and not checked, 3 not started,
1 let go, none done. No false tick; 2 things missing; 1 too broad. The run before it had 2 of 3 ticks wrong, which is why a tick can now be taken back.
The final version ran once, over the history in one go: how it does day by day is not known.

**With the prompt that keeps notes true when nobody is working** (made-up work again): 300, 300 (hard) and 160 reports: 16, 14 and 15 of 16 right, no false tick,
one thing twice under two words. The misses: a finished thing still shown as going, and twice one that the person took back and that was never put on the list.

**A night with a scripted agent through the real core** (ten hours of a fake clock; it stops after each thing without a word, its session dies for an
hour and a half, the home starts again once). Before: 4 of 8 things done and standing still from 3:11. Now: 8 of 8, one question that went
away by itself, the line on top never untrue for two minutes running, 20 minutes the longest standstill outside that question.

**After the second independent check** (2026-12-29). It found that the check acted on a record it hadn't finished reading, and that it knew the
person's will only from a button. Both were made one rule each (one-work.md §14). VERIFIED, all with a scripted agent and a fake clock:

- 20 of the first 22 new tests failed on the code before; all pass now. The other two describe what already held. Twenty-five faults put in one at a time: twenty-four caught; one, whether the row in the task list is redrawn when only the standing
  changes, has no test.
- **A fixed script of 38 hours**: the reader away five hours while the person speaks, a stop by words, go on through the partner, a restart with the question open, one thing
  that no session begins and nobody answering for ten hours, one more wish and a finding after the end, work that only adds to its list. 14 of 14 points; the line on top
  never untrue for two minutes running; three questions; 59 minutes the longest standstill, while it wasn't known whether the person wanted it to go on.
- **Random lives** (the checker's script, up to four days each). The code before, 18 lives (seeds 3 to 20): a start after their stop in 15, standing still with no
  reason in 14, words lost in 11, 23.5 hours the longest standstill. Now, seeds 1 to 10, with a reader that also says whether to go on: none lost, no start after a stop, no finish with something
  unread, never over four starts an hour. One standstill of 75 minutes, when the reader and the agent were away one after the other. The script still flags
  two lives for "away three hours and no card"; both had their card, answered within the hour before, with the computer still away. The two runs aren't a clean comparison:
  other seeds, and a changed reader.
- **What is still poor in those ten lives:** 590 starts and 75 questions for 87 things ticked of 159. Only one of the ten was all done within its four days.
- **Switch off**: the same scripted work on the base and here gives the same 314 Log lines and the same 13 messages to the task, word for word.
- **The reading, with haiku**, twice each on 13 made-up cases (a maker posing as a checker, open findings under "looks good", a rewrite after the check, somebody
  else's merge, a question, a pause, a pause with an end, "go on" through the partner, several begun at once, one thing put off, instructions inside a quoted issue): all as they should be.
- **Sorting with the changed prompt**, made-up work of 60, 14, 160 (hard), 300 and 660 reports: 15, 15, 16, 15 and 14 of 16 right, no false tick.

## 5. The three shapes

The table is in `design/one-work.md` §16, walked over the same nine moments. INFERRED from the designs, not tried: a container with shared
instructions and files keeps the tone and the sources of a subject, and holds no state and no next step; groups count tasks and stop with the first that
fails. Neither answers "it stops".

DOCUMENTED in general terms only: such containers in today's assistants share instructions and files between conversations.
We didn't try one for this report.

## 6. The simulation again, on the merged code (2026-12-30)

VERIFIED as counts of a scripted world on a fake clock, no model. The script of §4 with three corrections: the door of D1229 is played (without it a stop that a tap ended seemed to stand for good), the
reviewer can be asked and let go by Ducter, and the hours are counted by what held them. Seed 6 of the unchanged script gave the figures of §4 exactly. The table is in `design/work-engine.md` §8, C.

**The ten lives with hurts, now.** The cause is the largest block of hours outside work; *one seat* is a limit, a computer away or a session that wouldn't open.

| Life | Ticked | Cause | Hours |
|---|---|---|---|
| 1 | 14 of 24 | one seat | 44 |
| 2 | 19 of 22 | the person had stopped it | 26 |
| 3 | 15 of 18 | one seat | 36 |
| 4 | 11 of 15 | one seat | 53 |
| 5 | 7 of 13 | one seat | 37 |
| 6 | all | the end was taken back by its own timer | |
| 7 | 7 of 14 | one seat | 35 |
| 8 | 8 of 13 | one seat, and nearly as long stopped by the person | 20 |
| 9 | 10 of 18 | one seat | 31 |
| 10 | 7 of 13 | one seat | 31 |

Of the plain lives, five of ten had everything ticked and the same end taken back. Counting such lives as finished, plain goes from 2 to 5 and hurts from 3 to 1: ten lives are few, and one changed start changes all that follows in a life.

**The nearer date** was followed within two hours in seven of ten lives; in the other three (12 to 17 hours) other holds stood in the way; which ones wasn't looked into. The review that says no twice, the restart and the change of mind lost no words.

**A perfect driver** (ESTIMATED: a small model of the same chances, not the core; 1,000 lives): one AI and one computer, plain 54 of 100, with hurts 35; two AIs and three computers, 89 and 78. With hurts and one of each, 66 in six days, 85 in eight.
The script's session also takes any thing left, not the one it was named: doing what it is told gives 70 and 45, 95 and 84.

**The last round** (VERIFIED as counts, the same ten lives, then the same with two AIs and three computers). Changed in the script: a limit is a real hit, so the person's setting decides; a question about a late round no longer counts as one about the work.

| | Finished | Hours the computer was away | Hours at a limit | Hours made elsewhere |
|---|---|---|---|---|
| Plain | 8 | 84 | 106 | |
| Hurts | 3 | 158 | 119 | |
| Two AIs, plain | 5 | 88 | 76 | 34 |
| Two AIs, hurts | 6 | 138 | 87 | 45 |
| Two AIs, plain, before | 1 | 102 | 104 | |
| Two AIs, hurts, before | 0 | 198 | 99 | |
| Plain, without the door's rule | 1 | 124 | 111 | |
| Two AIs, hurts, without it | 1 | 138 | 95 | 46 |

The first four play a rule that wasn't built when they ran: the end of the list ends the rounds the task gave itself. It is built since. Ordinary tasks need no such rule: a reading ends theirs (D1141), measured in `design/work-engine.md` §6.
In the script the reader of words is never out of usage when there are two AIs, which is kinder than life.

**Limits.** The world is made up, its chances are guesses, and nothing here says how good the work is.

## Implications for Ducter

1. A thing on the list must be Ducter's own record, and who does it another fact.
2. One check in code, with a budget, in place of the three that wake such work today.
3. The opened task stays the same page. The other layout lost clearly.
4. Trust in the count rests on who may close a thing. That is code's.
5. Before the switch is turned on for anyone: the list of one real long task read beside its author.

**Summary:** big work was busy and still couldn't be made out, because its things existed only in a session's words. Kept as records, sorted out by a cheap
reading and moved on by code, they give one line and one next step. Readers took it for the page they knew. All of it is measured on made-up work.
