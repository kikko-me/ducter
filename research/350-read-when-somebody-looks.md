# 350: Read a matter when somebody looks

Researched 2026-12-31, after `research/348`: a cheap model that reads a matter's record afresh is right, a kept understanding is minutes too old. This
tests the whole of it as it would work: **nothing is read until somebody opens Tasks; then every matter with something new is read at once.**

**Labels.** VERIFIED: measured here on the author's real Log (read-only copy, masked before any model call). INFERRED: my judgment. Only counts are real; nothing here
names a matter. Spent: $17.9 of $20.

## Summary

- **It passes on truth, with one rule.** Haiku, 44 fresh cells, 88 sentences the page would show: **1 wrong of 86 said (1.2%)**, score 0.90. The rule: a
  task at work shows *now* and *left*; a resting one shows *left* and *what holds it*; "who" is never its own field. **Without the rule it
  fails**: 5.2% wrong in round one, 8.7% on the fresh cells (line: 5%).
- **It costs $0.43 a day**, $0.64 on the busiest: 1,336 reads in the week against about 6,100 for looking at every turn (348's rhythm).
- **It is steady:** where no fact changed, 3.8% of fields came back in other words for the same thing.
- **It missed two of my lines:** all new words stood after a median of 10.9 s (line: 8 s) on a badly overloaded Mac, and the author's quietest day cost $0.26 (line: $0.10).
- **The page must not open with the reader's old words where something is new.** There they are wrong in 38 of 78 shown sentences; under an hour
  old, still in 43 of 116 fields. An age beside them doesn't make them true. Show the record and the task's own last sentence instead, each with its time.

## 1. When the author looks

**Nobody recorded it.** The Log has no open of Tasks, the web server in front keeps no access log. **Stand-in:** the person's own messages, answers and taps, and the web client's read
receipts, which are sent only while the conversation is on a visible page. Ten minutes of nothing starts a new sitting, and **each sitting counts as one open of Tasks**.
That gives 173 opens in the 7 days from 12-24, 16 to 30 a day. It overstates people who sit down and never open Tasks, and misses somebody who opens it several
times in a sitting or only from the Mac app.

At an open the page holds 12 to 17 matters. **Something is new in half of them**: a median of 7, 12 at the ninth of ten, 18 at most, 7 to 16 after four hours away. No open had none.

## 2. How it was measured

The pass line was written before any output. The Haiku chain ran for real over all 1,336 reads, each with its own last words beside it.

- **Round one:** 69 cells: 44 drawn by chance (at most 2 a matter), 17 of everyday matters and 8 with English-speaking workers, some of them from 348's sets. Four arms: Haiku; Sonnet (without its last words, to
  save money); the reader's words from the open before; recorded facts with the task's own last sentence.
- **Grader:** Opus for every arm alike, blind to which is which, with a longer record than any reader had and three hours of what followed. "Out of date" is wrong.
- **Second grader:** me, by hand, blind, 14 of the 69 cells, 3 arms: same grade in 144 of 168 fields. Opus was stricter with Haiku: it called 4 fields wrong
  that I called half right or right. I called none wrong that it passed for Haiku or Sonnet.
- **Round two:** the rule came from round one's cells, so it was written down and then tried on 44 new ones. Only Haiku, only Opus grading.

## 3. Truth (VERIFIED)

Round one, all four fields (now, left, hold, who):

| Arm | Score | Wrong, of what it said | By field, wrong of 69: now, left, hold, who |
|---|---|---|---|
| Haiku everywhere | 0.87 | 14 = 5.2% | 0, 0, 6, 8 |
| Sonnet everywhere | 0.95 | 0 | 0, 0, 0, 0 |
| Haiku, Sonnet where code objects or it can't tell | 0.89 | 11 = 4.1% | 0, 0, 4, 7 |

**Haiku is wrong about holds and names, mostly while the task still runs:** it takes its own next step or an earlier review for something outside. Sending the
flagged ones to Sonnet repairs only 3 of 14, because most wrong names go against no record. It would cost about $2.1 a day.

With the rule, only the sentences the page shows:

| | Right | Half | Nothing said | Wrong |
|---|---|---|---|---|
| Round one (rule found here) | 118 | 16 | 4 | 0 |
| **Round two, fresh** | 73 | 12 | 2 | **1** |

One of 86 is a small count: the true share could be as high as about 6%. Everyday matters (17 cells) did no worse than the rest: 2 wrong fields of 68 before the rule. English-speaking workers: 2 of 29 said, over
the line before the rule, none after; only 8 cells.

## 4. Where the task's own last sentence is enough

29 running cells. The sentence is one the person can follow in about a third; the rest are fragments ("Checking the facts.").

| Age of the sentence | Right | Half | Wrong |
|---|---|---|---|
| under 5 minutes | 6 | 14 | 2 |
| 5 minutes or more | 0 | 3 | 4 |

So it is **a safe bridge while fresh, not a replacement**: Haiku's *now* had none wrong in the same cells. After five minutes it shouldn't be shown as now.
Saving the read there would save little: running matters are a quarter of all reads.

## 5. Words, time, money (VERIFIED)

- **Steadiness.** 266 re-reads had no change in state, waits, questions, pull requests or reports. 123 of their 798 fields changed; a model judged 30 to say the
  same thing in other words. The others followed what the worker had written since.
- **Seconds.** 7 opens of 5 to 18 matters, all at once: everything stood after 8.0 to 15.7 s, median 10.9. The service needed 4.9 s for a median read, 8.4 at worst;
  the rest is starting a program on a Mac under heavy load. Not measured on the home itself. Each row can change as its own words come.
- **Cost.** $0.0022 a read.

| Arm | Mean day | Busiest | Author's quietest (16 opens) |
|---|---|---|---|
| **Haiku everywhere** | **$0.43** | **$0.64** | $0.26 |
| Haiku + Sonnet where flagged | $2.1 | $3.2 | $0.85 |
| Sonnet everywhere | $7.0 | $10.5 | $4.3 |

- **A consumer (a stand-in: the author's own 8 everyday matters):** they were read 0 to 2 times on five of the days and 12 and 13 times on two: **at most $0.03 a day.** A day nobody looks costs nothing.
- **Before the morning note: no extra look is needed.** The first open of a day read 7 to 16 matters, no more than a busy open; the note has its own reading of the Log.

## 6. What several matters share

At 8 opens across the week, Sonnet over Haiku's own states named 13 causes. I checked each against the record: **12 hold, 1 is loose** (two tasks on
one subject, no outside thing between them). In 348 none was false, on states read by a somewhat fuller reader. So "none false" doesn't quite carry over.

- **Records alone** (the same open pull request, or the same recorded wait) give 10 of the 12. Two existed only in words.
- "Only if an input changed" saves nothing: some hold had changed at nearly every open. A read is $0.03, about $0.75 a day at every open.
- A pull request that holds **three or more** matters was there on 2 of 7 days. The sentence is rare, and should be.
- **Code picks:** taking the cause that frees the most, and only from three up, is right in all 12 of 348's runs, where the model was right in 8. That was tried on runs I already knew.

## 7. When the model is down, slow or out of quota

Not run as a product; what would stand on the page was graded:

| Shown where something is new | Wrong, of what is said |
|---|---|
| The reader's words from the open before | 38 of 78 |
| Its own last sentence, under 5 minutes old | 2 of 22 |
| The recorded wait or question | 6 of 35 |

Where nothing is new, the last words are as true as when they were read.

## 8. The smallest design, if it is built

Part of the facts the two faces share (D1275), not a system of its own. A proposal: no number taken, nothing built.

1. **One line per matter, kept with the open it was read at:** `{now?, left, hold?, readTo, at}`. `readTo` is the last event it saw.
2. **On open:** a matter with nothing after `readTo` shows its words at once. One with something newer shows, at once, its recorded wait or question, or its own last sentence with
   its time (as *now* only under five minutes), and is read. All reads go together; each row changes when its own words come, once, without moving. The page never waits.
3. **Code decides** needs-you, finished, counts, dates and names, and which fields show (the rule above). It drops "?" and a hold on something merged or closed.
4. **While the page stays open** a matter is read again after a turn, at most every ten minutes. Not measured.
5. **No answer in 20 s, an error, or no quota:** what stood stays, with its time. No empty row, no alarm, no retry until the next open.
6. **The shared cause: records only at first,** from three matters up, picked by code. Add the Sonnet read later if words-only causes turn out to matter.

**What it turns off.** The one-line gist of a report that doesn't say "done": 2,896 of 4,386 in the week (66%). Its users in the code are the task's row, the apps' task list and a
card's history; the history already falls back to the report's own first line, the other two would take the reader's line. It can go for good the day this ships. **The gist of a "done" report must
stay:** the next-step reader uses it (D1237). It saves about $0.17 a day (INFERRED from 348's price), so the whole costs about $0.26 a day more than today.
**Not replaced:** next step, goal checks, list checks, wait checks. They act when nobody looks.

**If it isn't built,** both faces still have milestones, recorded waits and questions, the shared pull request, and a running task's own sentence under five minutes old. What they
lose is *left* and a clear *now*, which nothing recorded gives.

## Limits

One person, one week, stand-in opens. Opus graded nearly everything and may share a reader's blind spots. Sonnet was graded without its own last words. Shown fields only were
passed; "who" may still sit inside a hold's sentence. Timings come from one overloaded machine.

## Implications for Ducter

1. Build the read-on-open with Haiku and the rule in §3; Sonnet isn't worth 16 times the price for these sentences.
2. Never show old model words where something is new, with an age or without. The record is the fallback.
3. Record opens of Tasks (a time, nothing else), so the next replay needs no stand-in.
4. Measure the seconds on the home before choosing the motion: at five seconds a row can change in place; at fifteen the person has left.
5. Watch the first weeks: keep each line beside the record it was read from, and grade a handful a day. 1 of 86 is a promise, not a proof.

**In short:** reading when somebody looks is cheap, and true enough once it says less: now and left while a task runs, left and what holds it while it rests. It is slower than hoped, and
its old words must never stand in for new facts.
