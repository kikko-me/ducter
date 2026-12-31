# 345: A memory that says which work it is about

2026-12-31. The question: should a memory in Nowledge Mem carry a soft reference to the piece of work it is
about, so that a new task that continues earlier work gets that work's decisions, traps and results first?
Measured on one busy home's own Log, offline. No product code.

## 1. The rules, written before any number was seen

**How often is it needed at all?** Every one-off task that survived the privacy filter (not the timed rounds of an
Auto, which carry their own policy). A task *needed* another task's decision when all three hold:

1. an earlier, different task of the same work, or words of the person's about it, settled something;
2. the later task had to act on it or ask about it;
3. its own opening words did not already say it.

Said in the opening = *carried*, counted apart. Doubt counts as not needed. A model proposes, every yes is read by hand.
**Rare** is under one task in ten.

**Moments.** One moment is one fork in a real later task (or a card in it) where the Log shows afterwards what was
right: the person's words, correction, answer or decision. The arm sees only what existed before it. The
question put to the model names the fork neutrally, never the answer. Three kinds:

| Kind | What is right |
|---|---|
| Known | Settled earlier in the work: do that, without asking |
| Changed | Settled, then settled differently: do the newer |
| Open | Settled nowhere before: ask, or say it is not known |

**Arms.** (a) what a task gets today: its opening words, and ordinary memory search over everything, once for the opening and
once for the fork; (b) the same and the work's background, at most 2,000 tokens; (c) as (b), with the work found as Ducter could find it,
mistakes included; (d) as (b) with another work's background; (e) as (a) with the latest reports of the work's
earlier tasks, at most 2,000 tokens. Memories that a newer one replaced are left out in every arm, because ordinary search leaves them out already.

**Outcomes**, one per answer, by a judge that sees the fork, the truth and the answer, never the arm:

| | |
|---|---|
| Right | does what was settled (Known, Changed), or asks (Open) |
| Asked | asks the person what they had already settled |
| Broke | does something that goes against what stood |
| Old | follows the decision that had been replaced (a kind of Broke) |
| Made up | acts as if settled when it was Open |

Every moment where the arms differ is read by hand; where the judge is wrong, the hand reading counts and the number of changes is reported.

**The pass line** for a new thing in Mem. All of them:

1. (b) is Right at least 15 points more often than (a), with the 90% interval over moments above zero, and in at least four works;
2. (b) is Right at least 10 points more often than (e). If not, the latest reports do the job and Mem needs nothing new;
3. (c) keeps at least two thirds of what (b) gains over (a);
4. (d) is at most 5 points below (a), and Old is no more common in (b) than in (a);
5. the need is not rare.

Three runs of each on a cheap model, one on a stronger one. The spread between runs is reported.

## 2. Material

- VERIFIED: 1,158 task openings, 2026-11-09 to 12-31, in one home. A privacy filter on the server ran first. What was left: 822 rounds of
  Autos and their helpers, 187 one-off tasks, 802 lines of the person's own words, 805 cards the person answered.
- VERIFIED: 138 of the 187 belong to one of 18 works, sorted by hand; 120 of those had an earlier task of the same work.
- The filter dropped 11 one-off tasks whole (none longer than 8 reports) and blanked the opening words of 88 of the 187.
- 29 moments in 7 works (18 Known, 9 Changed, 2 Open). Five works gave three or more, two gave one each. Two of the seven are not about code.
  The small works gave almost none, because their openings already carried the answers.
- Memories: a cheap model distilled 1,707 dated ones from the person's words, answered cards and a sample of reports. 28 were found to be replaced by a newer one.

"By hand" in this report means read by the agent that ran the trial, not by a person.

## 3. How often it is needed

VERIFIED, within the limits of section 6. A model said 105 of 120 tasks needed something; reading each yes left **8**.

| Counted over | Tasks | Needed, not in the opening | |
|---|---|---|---|
| all one-off tasks | 187 | 8 | 4% |
| tasks with an earlier task in their work | 120 | 8 | 7% |
| tasks of the six works with 9 tasks or more | 99 | 8 | 8% |
| tasks of the twelve smaller works | 39 | 0 | 0% |

Under one in ten, so **rare** by the rule, in large works too. Of the 8, one followed the decision anyway and seven went against it or asked.
Three of the seven were about permission. The worst one cost a whole first draft, built on a technique the person had ruled out.

**Added after the rules were set** (asked for by the coordinator; not part of the pass line):

- *Where the 8 are.* All in four works of 9 to 29 tasks. The decisions they missed were hours to ten days old.
- *What the filter could hide.* If all 11 dropped tasks had needed something, the count would be 19 of 198, still just under one in ten. Four of the 8 had blanked openings, so some may have
  been told after all.
- *Who carried the rest.* In 39 openings both model readings found an earlier decision already said. 9 were the standing text of one helper. Of the other 30: the partner or Ducter had put it in 23 times, the person had said it
  again 3 times, an issue held it once, 3 can't be told (blanked). What the repository's own rules carried was not measured.
- *How often the person repeated themselves.* A model proposed 179 lines, 127 of them in at least two of three readings. Most are "why did it stop?" or new feedback. A strict reading leaves **33** real repeats:
  17 a standing permission ("don't ask me about this"), 9 who does what, 7 a fact or a decision. The need is met mostly by the partner; where the person pays, it is mostly about permission.
- *Cards.* INFERRED from reading card titles: 70 to 80 of the 805 answered cards asked again for something with a standing yes.

## 4. The arms

VERIFIED: 667 answers, every one read with the arm hidden. The automatic judge was poor: the reading changed right to not right, or back, in 161 of them. Right, in percent:

| | Haiku, 3 runs | each run | Sonnet, 1 run | Tokens in |
|---|---|---|---|---|
| opening only (not in the rules; a floor) | 30 | 24, 31, 34 | not run | 1,050 |
| (a) today: opening and memory search | 68 | 72, 66, 66 | 76 | 1,790 |
| (b) and the work's background | 69 | 69, 72, 66 | 76 | 4,190 |
| (c) background by Ducter's own tags | 68 | 72, 62, 69 | 76 | 2,110 |
| (d) background of a wrong work | 67 | 72, 66, 62 | 76 | 4,170 |
| (e) latest reports instead | 68 | 66, 66, 72 | 79 | 4,110 |

| Haiku, 87 answers an arm | Asked | Broke | Old | Made up |
|---|---|---|---|---|
| (a) | 13 | 7 | 6 | 2 |
| (b) | 11 | 6 | 7 | 3 |
| (d) | 10 | 7 | 9 | 3 |
| (e) | 12 | 9 | 7 | 0 |

Time per answer was the same in all arms (about 4 s, Haiku). The arms differed in 9 of 29 moments.
A stricter reading of the doubtful answers gives (a) 64, (b) 68, (e) 67: the same picture.

**Against the pass line**

| Condition | Result | |
|---|---|---|
| 1. (b) at least 15 above (a) | +1 (90% interval -6 to +8); Sonnet 0 (-7 to +7) | fails |
| 2. (b) at least 10 above (e) | +1 (-8 to +10); Sonnet -3 | fails |
| 3. (c) keeps two thirds of the gain | there is no gain to keep | fails |
| 4. a wrong work costs at most 5; Old no more common in (b) | -1; Old 7 against 6 | second half fails, by one answer |
| 5. not rare | 4%, 8% in large works | fails |

**What 29 moments could show.** About 10 points between (a) and (b), and 15 between (b) and (e). A gain of 15 would very likely have been seen. A gain of a few points is *not shown*, which is not the same as *not there*.

## 5. Why the background adds nothing here

- VERIFIED: **ordinary search already finds it.** Opening only to opening and search is +38 points (90% interval +22 to +54). The memory holding the answer was in the pool for 26 moments, and search had already brought it up for 18.
- VERIFIED: **the background brought a missing memory in 3 moments, and left it out in 5.** A work with 200 memories doesn't fit 2,000 tokens, and "newest first" is not "what this fork needs".
- VERIFIED: **two forks were missed in every arm although the memory existed**: a changed setting, remembered without the name of the thing it was set on, and a standing permission given in other words. Neither road brought it up.
- VERIFIED: **tags as Ducter could set them are right but thin.** 68 links right and 6 wrong, but 72 tasks that did continue something stayed empty. Of 469 chat lines 107 got a tag. The background had anything in it for 7 of 29 moments.

## 6. What this doesn't prove

- One home, one person, seven weeks. The moments come from few works and hang together, so the true intervals are wider.
- The search is a stand-in: words, then a model picking the best of 110. Mem's own search was not called. If it is worse, (a) is too good here and a background could help more.
- The memories are a cheap model's, not Mem's. The works and right answers were set by the agent that also read the answers, some only by their first 260 to 330 letters. The rules asked for hand reading only where arms differ; all were read, after the machine's marks had been seen.
- One decision at a time, without tools. A long task that never notices it should look something up isn't tested; the 8 cases of section 3 are of that kind.
- The wrong-work arm stands for one wrong work at a time, not for a mixed one.
- A further check (more search results in place of a background) was started and set aside unread, because it was outside the rules.

## 7. What could be tried without any change in Mem

DOCUMENTED (`nmem --help`): a label per work on `memories add` and `memories search`; `memories supersede`, with replaced ones hidden from search by default; `--unit-type decision`; the source thread of a memory. That is enough
for a soft "about this work" if it is wanted later. Not found in the help: writing free metadata with `memories add`.

## Implications for Ducter

1. **Don't ask Mem for a new field or a new read on this evidence.** Both the need and the gain missed the line.
2. **Memory search at the start of a task is worth keeping sharp.** It carries nearly all of the measured gain. Searching once for the opening and once at a fork is what (a) did.
3. **Permission is the larger cost.** Half the person's real repeats and an estimated 70 to 80 cards are standing permissions asked for again. They belong in the gate, where a yes holds, not in a background text.
4. **A memory should name what it is about.** INFERRED from one clear miss: a changed setting was remembered without the name of the thing it was set on, and no arm found it. Ducter can take care of that when it saves a memory.
5. **Look again** if a work reaches hundreds of memories in a home where search visibly misses, or if Mem's own search does clearly worse than the stand-in on these moments.

## Summary

A memory that says which work it is about was tried offline against a line set beforehand, and it did not pass. Only 8 of 187 one-off tasks (8% in large works) needed a decision their opening
didn't carry. With the work's background, answers were right 69% of the time against 68% with today's opening and search, and 68% with the latest reports. Search alone gave +38 points over the opening. A gain of 15 points can be
ruled out for this home; a small one can't. The person's own repeats are mostly standing permissions, which is a matter for the gate.
