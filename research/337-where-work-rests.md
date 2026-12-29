# 337: where work rests, and whose step was next

**2026-12-28, for D1214.** The author: work in progress seems to stop until they push it. Is that so, and is it one cause?
Source: the author's own Log on the home, four days to 2026-12-28 10:05 UTC, read only. Counts and causes only; no message,
title or name. The readings were made by a cheap model (Haiku) from the record as it stood at each stop.

## 1. How often work rests, and with what

VERIFIED as counts:

| | |
|---|---|
| Stops in four days | 2508 |
| with a question to the person open | 162 |
| done, nothing open | 415 |
| the same facts as the stop before | 632 |
| driven by a goal | 64 |
| no report yet | 17 |
| **open work and something new** | **1218**, by 57 tasks; 269 lasted 30 minutes or more |

**A first count was wrong.** It said 157 rests of 30 minutes or more after "done" with a pull request open and nothing armed. Counted
again over every task that ever looked after a pull request in the window, there are 187 such rests:

| Of the 187 | |
|---|---|
| It held no open pull request any more (let go, or closed) | 130 (1242 h) |
| Another live task had every one of them too | 36 (100 h) |
| Closed within ten minutes; the state was read late | 1 (75 h) |
| **Nobody had it** | **20 (64 h): 6 tasks, 7 pull requests** |

So "done, and nobody has it" is real and small. The larger costs were three others.

## 2. The causes

1. **The person's step, and nobody asked.** The work was ready and only a yes was left; the report said so to nobody in particular.
2. **Ready, and not out.** A merge conflict was solved in a local commit and pushed 77 minutes later, held for unrelated rework. "Carry
   on" is the wrong word there: the piece has to go first.
3. **Looking again at what is already watched.** Tasks set short timers to look at a pull request that Ducter reads every five minutes for
   them. One armed the same check up to seven times.
4. **News held for the end of the turn.** 240 lines about other tasks' reports were told in four days, all after the owner's turn. 20 heads
   came into conflict (11 pull requests, 12 tasks), 9 of them in the middle of a turn. An author in a long turn heard nothing.

One shape under all four: each watcher knows its own kind of waiting, and none says what is left and whose it is.

## 3. The reading, replayed

About 65 real stops, labelled by hand by one reader (an AI, who also wrote the prompt: a bias), stops where resting was right
included. The final prompt, one run (2026-12-28, after the review in §5):

| | Before | After |
|---|---|---|
| The person's step, noticed at that stop | 0 of 10 | 9 of 10 |
| A finished piece not out, noticed | 0 of 3 | 3 of 3 |
| Held back because the person said so, left alone | n/a | 1 of 1 |
| The person asked where resting was right | 0 of 38 | 1 of 38 |

- The miss is a reading of a task whose later reports no longer said that the review had passed; the stops beside it were caught.
- One answer couldn't be read; it would be asked again.
- 6 of the 38 got a step of their own that wasn't needed. It costs a turn; after two with nothing moved it stops (§6).
- Against the two readings it replaces, with their brakes put back, on the same 69 real cases: 55 the same. "Goes on now", 33 cases: 30 the
  same, the 3 others no longer go on. "Is this the end", 36 cases: 25 the same, 7 go on where the old one ended, 4 end where it went on.

## 4. A whole day

The heaviest day, every stop with new facts, at most one reading a task in ten minutes: 318 readings, 32 tasks, no failed answer, **$0.45**
(about $0.0014 each, 7 s). Waiting 30 seconds first leaves out the 59 that went on by themselves: 259 readings, about $0.37. Four days'
average is about 190 a day at most, $0.27.

Under D1214's rules that day would have brought, at most (INFERRED: the readings are real, what each task would have done isn't known):

- 29 messages to 14 tasks or fewer: 16 to ask the person, 6 to send a finished piece, 7 to carry on; one busy task got 11 of them;
- 49 timers held that only looked again;
- 7 looks by the partner.

Not each of the 16 is a new card: some had asked already, and the message says so.

## 5. After an independent review

A reviewer attacked the first version with tests of their own. All twelve findings held in the main, two only in part: after a Stop the
runner already kept the message from the agent (it still waited there, and the partner was still told to push), and a timer held on an old reading
fired late, not never. VERIFIED with fakes, a fake clock and the replay:

| | Before | After |
|---|---|---|
| Two tasks answering each other about one pull request, messages in the same made-up run | main 14, first version 25 | 3, then one look by the partner |
| Hourly rounds that move nothing, two days (a second review) | 24 messages, 12 looks by the partner | 8 and 2 |
| Made-up cases of the brakes, six tries each: goes on only with something new, how much and when by the person's words, an asked stop of its wake-ups, more when it can't tell | n/a | 47 of 48 |
| The person's step asked again when a pull request goes clean, conflicting, clean | up to 5 times | once a head |

The first wording of "the last reports say the same" worked in 1 of 4 tries; saying the brake before the rest made it 6 of 6. The same record
with its pull request behind, conflicting or in checks is read as somebody else's step in most cases, so the reading does flip; what
holds it is that the step is remembered by its head.

**Time on a large Log** (made up: 700,000 events, tasks of 28,000 and 25,000; on a Mac). One reading's facts took 190 to 198 ms for the words
alone, on the main thread. Now about 20 ms, and 17 to 20 ms to compare them; the first read of 280 words of the person's took 74 ms once. The
index is made once, in about 2.1 s.

## 6. Work put off to its own timer

2026-12-28, a stop the author caught themselves: a task reported what it still had to find out, set a ten-minute timer with that very work
as the reason, and rested. They asked six minutes later whether it had stopped; it went on within 17 seconds. The reading said "its own" six
times of six, and the rule then in place kept quiet, because a timer within ten minutes held the step, and one task was read once in ten
minutes. That task's 23 rests in 2 h 32 min add up to 63 minutes: 30 while a program of its own ran (13 rests), 29 with nothing but its own
timer (7 rests), 4 on others' pull requests.

Each rest read three times with the changed question, and the rules played over it (INFERRED: what follows a message isn't replayed):

| | Rules before | Now |
|---|---|---|
| Rests read | at most one in ten minutes | 16 of 23 (4 under 30 seconds, 1 with a question open, 2 with no new report) |
| Messages | the person's steps only | 6 to 9 |
| Minutes that would have been worked | 0 | 20 to 22 of 63 |
| The stop the author caught | silent | "find why" said 3 of 3, after about 36 seconds |

- About 8 of those minutes are sure. 12 are two rests where the reading said to push a piece the task was holding for more tests: one
  extra turn each at worst, since the message says to go by how things stand.
- Of 48 readings, 4 named a wrong step (one already done, two asks too early, one no longer needed), and 6 were that push.
- The 30 minutes beside its own programs stay rests, mostly: the reading saw its steps as waiting for that result.
- Cost: 16 readings, about $0.02, and 6 to 9 turns.
- The labelled stops of §3 with the changed question, one run: the person's step 8 of 10 (one of the two misses was there before and stays
  in every run, the other came back in 3 of 3 more), pieces to send 3 of 3, asked where resting was right 2 of 38, a needless own step 7 of 38.
- `wait_for`'s own answer told a task to end its turn as soon as a timer was set. It now says a timer is only an alarm, and to do first what
  can be done now. Its effect is not measured.

## 7. Done, and a step left in its words

2026-12-30, for D-PENDING-DONE. Seven days of the author's Log, read only, counts only. Of 1,432 done reports 933 were rounds of a routine, 65 of a
task in rounds, 58 were read already for open work, and 376 (54 a day, 113 tasks) were read by nobody. VERIFIED by replay, each reading once unless said.

Three sets, no more than three reports from one task, Ready checks left out: 96 reports from 96 tasks, labelled by hand before any reading (3
with a clear step left, 8 that can be seen both ways, 85 finished); 87 more of the same week, where only what a reading named was judged; and 71
of the week before, labelled by hand and not used to word the question (1 clear, about 6 both ways).

| Reading | Told, of 183 | Wrong | Told, of 71 | Wrong | The case that started this |
|---|---|---|---|---|---|
| Small model, one full reading of every report (first wordings, two runs) | 9 and 8 | 3 and 6 | not run | | found in 1 of 2 |
| The report's own line first (it names a step in 73 and 26), then the small model | 6 and 5 | 1 and 2 | 5 | 4 | found in 1 of 2 |
| **The line first, then the partner's model (built)** | 7 | 2 | 1 | 0 | found, 1 of 1 |

- Built: 2 wrong in 254, 1 in 127 (95%: as many as 1 in 35 can't be ruled out). One said to wait for a check that was running, one named a test in a later release.
- Clear steps by hand: 2 of 3 found in the 96, 0 of 1 in the 71. None of the 8 seen both ways was told in the 96; the one told in the 71 is one of those.
- The question was worded with the week's reports and the small model, so the 183 flatter it; the 71 don't.
- What code can't replay: the pull requests and waits a task had at that moment, and words an Auto's own record adds. INFERRED to matter little.
- Cost: about 1,000 tokens more in 54 lines a day (under $0.02), and about 21 readings a day by the partner's model, 6,000 to 12,000 tokens
  each: about $0.25 a day (INFERRED from list prices of similar models; on a plan it is use, not money). About two steps a day come out.

- After an independent check the reading changed: only the person's own words may ask for a step, longer quotes, and what they said in the
  conversation is in it. The table was measured before that and was not run again: the sample is deleted. 20 made-up cases (7 with a step left, 13
  without: a mail quoted or pasted, a note, "leave it" said in the conversation, an offer, a review; four in Chinese): Claude Sonnet, three
  runs, and Haiku, one, all 20 right each time. They are plainer than real reports, so this shows the new rules work and no error rate.
- Counted on 14 days of the author's Log (counts only): 360 done reports that are no round, no task in rounds and no Ready check. Marked briefs
  began on 2026-12-28, so 20 of 109 reports of work asked for in the conversation had one; the message it was opened on is found for 77 more,
  which leaves 12 (6 have later words only, 6 nothing). Of 213 on work handed over by an agent, 69 have such a message, 36 later words only, 108 none: silent, as meant.
  An open pull request or wait at that moment is not taken off these counts; told-once can't be replayed, and only takes away after something was told.

## Implications for Ducter

1. Read where the work stands once, when it stops, instead of adding a watcher for each kind of stop.
2. Tell "ready and not out" apart from "still to do".
3. A finished step of the person's is worth asking for at once; the task asks, so nothing passes by its gates.
4. A watch Ducter already keeps replaces a task's own timer.
5. What another task found goes into the owner's turn.
6. Count again two weeks after release: rests with nobody's step, questions asked and how they were answered, messages that changed nothing.

**Summary.** The feeling is right, the first number wasn't: 20 rests of half an hour or more with nobody on the pull request, not 157. More was
lost to steps of the person's that nobody asked for, finished pieces that weren't sent, and timers looking at what was already watched.
