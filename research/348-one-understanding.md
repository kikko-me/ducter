# 348: Can Ducter keep one true, current understanding of every matter?

Researched 2026-12-31, for the redesign of Tasks. `research/346` found that no picture of the page says what is
happening, what is stuck, or what several matters wait for together. This report asks whether a reader over
the Log can supply those words, truly, steadily and at a price we can pay.

**Labels.** VERIFIED: measured here, on the author's real Log (read-only copy, keys and card numbers masked before any
model call). INFERRED: my judgment. Examples are made up; only counts are real. Spent: about $24.2 of $25.

## Summary

- **Reading works; keeping by edits doesn't.** A cheap model that reads the record fresh is right on 86–88% of
  fields, with 4–5% of all fields wrong. The best without a reader (last report + the worker's last sentence): 64%, 12% wrong.
  The same cheap model keeping a state and patching it: 66%, 17% wrong.
- **The words move the picture.** Same page, same snapshot, only the sentences changed: "what is happening now", "what is stuck" and
  "what do several wait for" went from **0 of 12** raters each to 12, 7.5 and 12 of 12.
- **Across matters is new, not a better summary.** A stronger model over all the states found 23 of 24 shared causes, none false, once
  code supplied the dates. "The one thing you could do" was the best choice in 8 of 12 runs: not steady enough yet.
- **Steady only if it sees its own last words.** Without them nearly every sentence is reworded with nothing new.
- **A kept version did not pass the line written beforehand.** It was wrong in 8–10% of what it said (line: 5%), mostly because its last look was
  minutes too old. The fix (a fresh look when the page opens) is supported by the one-look result, not tested as a whole.
- **It is not shown to be cheaper.** About $1.9 a day (Haiku) against an estimated $1.8 for today's small readers on the busiest day.
- **"Really finished?" failed.** 8 to 10 of 24 wrong, and "can't tell" was hardly used. The page must not claim it.

## 1. How it was measured

16 real matters, 35 moments, 8 fields each: what it is for, done, now, left, what holds it, who can clear it, what it needs from the
person, what happens if nobody acts. I wrote the truth and the pass line before any output. Further sets: 12 moments for "needs you" (7 real, 5
none), 14 unseen matters (8 everyday, 6 with English-speaking workers), 3 moments of the whole home (15 to 24 matters), 24 reports that said
"done", 19 sentences about the world, 89 words from the person in one matter.

- One-look arms were graded by Sonnet. My blind hand grades agreed on 37 of 42 cells. Opus regraded both readers' 560 cells: 0.88 and 0.94,
  against Sonnet's 0.86 and 0.93.
- **The last two kept arms were graded by me by hand**, blind to which arm was which, on five fields, because the budget was nearly spent. They are less
  comparable with the rest.
- One person's Log, one week, truth written by one reader. Nothing here shows it holds for another person's work.

## 2. One matter

### 2.1 One look, no memory (VERIFIED)

| Arm | Right | Wrong cells of 280 | A look |
|---|---|---|---|
| Facts by code only | 0.59 | 35 | 0 |
| Last report's sentence + the worker's last sentence | 0.64 | 34 | 0 |
| Haiku reads the record | **0.86** | 15 (Opus: 10) | $0.0026 |
| Sonnet reads the record | **0.93** | 4 (Opus: 0) | $0.044 |

The pair without a reader is good at *now* (0.80) and poor at *left* (0.19) and *who* (0.34). Haiku: *left* 0.91, *hold* 0.79, *who* 0.73.
**D1271's milestones were not run as an arm.** Its "now" is the same idea as the pair's; its steps should be the facts a reader stands on.

**Everyday matters are no worse** (Haiku 0.93, Sonnet 0.94, 8 matters). **English-speaking workers are worse for Haiku**: 0.78 with
11% wrong; Sonnet 0.91 (6 matters).

### 2.2 Kept over time (VERIFIED)

| Arm | Right | Wrong, of what it said |
|---|---|---|
| Haiku patches its state, each claim citing an event | 0.66 | 17% (of all cells) |
| Haiku reads afresh, its last words beside it, looks at turns only | 0.66 | 18% |
| The same, also looking at plain words at most every 30 min | 0.75 (hand) | 10% |
| Haiku says whether something moved, then Sonnet reads afresh | 0.82 (hand) | 8% |

On the same five fields the one-look arms score 0.83 and 0.89 (model judge). **12 of the 16 and 12 of the 14 wrong cells sit in 5 of the 35
moments, where the last look came minutes too early.** Without those five the two arms score 0.84 and 0.91; I picked them after seeing the
grades, so this explains the failure and is no result. Only the last four looks before each moment were run, not a week-long chain.

A citation did not make a claim true: patched claims cited real events and still drifted.

### 2.3 What it needs from the person

One look found 7 of 7 real asks, 5 of which no recorded question showed, with 1 false. With a code gate (the ask is cited, unanswered, the
task open, not covered by an earlier yes) false ones fell to **0 of the 4 moments that truly had none** (one label was mine and wrong). But the gate and late looks also lost
real ones: 5 of 7 found (Haiku), 4 of 7 (Sonnet), and at least one real ask refused among the unseen matters. **The gate buys silence with misses.**

### 2.4 Steadiness

| Nothing new, asked twice | Sentences reworded (*done*) | Name changed |
|---|---|---|
| Not shown its last words, Haiku / Sonnet | 100% / 100% | 66% / 83% |
| Shown its last words, Haiku / Sonnet | 17% / 0% | 0, held by code |

So: no event, no look; the last words always beside the reader; the name kept by code. Along real chains of looks, where something had happened
each time, *what it is for* was still rewritten in 9%.

## 3. All matters together (VERIFIED)

Sonnet over all states, 4 runs at each of 3 moments:

- **Shared causes:** 23 of 24 found, none false, after one correction. Before it, Sonnet and Opus said a usage limit "had already reset",
  because a worker wrote "resets 5am" and the date was lost. **Times must come from code, with the date and the hours from now.**
- **Two sessions on the same thing:** 5 of 8.
- **The one thing to do:** the most freeing one in 4 of 4, 2 of 4 and 2 of 4 runs. The others were true but freed one matter. Code can count what each
  cause frees and choose; the model should only name causes. This is a proposal, not tested.
- **Code alone** ("the same number or wait in two holds") finds almost all of them over the *reader's* states. Over the waits
  recorded today it finds none at the first moment, 2 at the second and most at the third. The reader's *hold* sentence is what makes it possible.

## 4. The pictures again (VERIFIED)

The whole phone page of the list being built, same snapshot and build as its control; 6 Haiku and 6 Sonnet raters a picture; the same ten questions as `research/346`.

| Picture | Now | Stuck | In common | Of 10, Haiku / Sonnet |
|---|---|---|---|---|
| Control: today's words | 0 | 0 | 0 | 6.8 / 7.0 |
| Reader's words in 5 rows | 1.00 | 0.25 / 1.00 | 1.00 | 8.8 / 10.0 |
| + one sentence across matters on top | 1.00 | 0.92 / 1.00 | 0.83 / 1.00 | 9.2 / 10.0 |

Limits: one snapshot, one whose shared cause is strong; model raters, who repeat what is written; the sentences were true at
that moment. It shows that the page lacked words, not that a person will enjoy reading them. Effort stayed at 2.3 to 3.0 of 5 (control 2.0): **more to read.**
Some Haiku raters dropped a point on counting. The far and glance views were not rerun.

## 5. Three questions a board needs

| Question | Haiku | Sonnet |
|---|---|---|
| Said "done": finished, or something left? (24) | 10 wrong | 9 wrong |
| What came about in the world, from the words? (19, 12 made up with traps) | 3 wrong, 1 can't tell | 2 wrong, 1 partly |
| Which of the person's 89 words set the course? (10 such) | 10 found, 19 extra | 8 found, 2 extra |

- **Finished:** the errors go both ways: bookkeeping for others counted as left, and unsent or unanswered work called finished. A second, clearer prompt on
  the same reports still had 8 wrong. "Can't tell" was used once in 72 answers, and wrongly.
- **The world:** much better, but over the 5% line. The errors are neighbours: a "yes" awaiting confirmation read as promised, a request as a
  submission. A quote was always there and did not prevent them. A closed set with only *happened / asked / nothing yet* may be enough; untested.
- **"Can't tell" does not come by itself.** It was used twice in 110 answers here. Code has to impose it.

## 6. Price

Looks at the rhythm of the week 12-24 to 12-30, all matters, at most every 10 min on a turn and 30 min on plain words: 600 to 1,254 a day, mean 869.

| | Mean day | Busiest day |
|---|---|---|
| Haiku kept, $0.0022 a look | $1.9 | $2.8 |
| Sonnet behind a Haiku gate (open in 81% of looks) | about $26 | about $38 |
| Today's gist and next-step readers, estimated | – | about $1.8 |

The last row is INFERRED: real call counts (1,003 and 754), prices from six imitated prompts each. Sonnet across matters costs about $0.04 a call. No quiet
day was in the week, so the quiet-day line ($0.10) is untested; without an event there is no look and no cost.

## 7. Could one understanding replace the small readers?

**Not shown.** What speaks for it: one look gives in one answer what the gist, the wait text and part of the next step give in several, and those can disagree. What
is missing: contradictions between today's readers were not counted, the next-step reader's *actions* were not compared, and the price is about equal, not
lower. The way to know is to run it beside them, unseen, for some days and count where they differ and who was right.

## Implications for Ducter

1. **Facts by code stay the ground** (D1271): steps, counts, dates, open questions. The reader writes only *now*, *left*, *what holds it* and *who*.
2. **Read afresh, never patch.** Its last words beside it; the name kept by code; nothing new, no look.
3. **Look at turns, and again when the page opens** for matters with something newer than their last look. Show how old a sentence is. Measure this
   whole before trusting it: it is the untested step between 0.75 and 0.86.
4. **The page may say** now, left, what holds it, and one shared cause. **It may not say** "really finished", nor turn a reader's ask into a "needs
   you" card or a count. The recorded question does that; a reader's ask is a plain sentence in its matter.
5. **One sentence across matters** is the strongest new thing here. Causes from the model, their count and choice from code, dates from code.
6. **For any board:** everyday matters read as well as code. "Booked" and "money back" need a recorded fact, or the task's plain words.
   For English work Haiku isn't good enough yet.
7. **Don't promise savings.** Replace the small readers only after a side-by-side run.

**In short:** a cheap reader that looks afresh can say what is happening, what holds it and what several matters wait for, and that lifts the page's three
floor questions. A kept understanding is not proven yet: it was too often minutes old, and it can't tell "done" from finished.
