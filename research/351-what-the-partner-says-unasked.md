# 351. What the partner says when nobody asked (2026-12-31, for D1284)

**Question.** Ducter promises "hear back only what needs you". On a real home, on 2026-12-31 from 07:00 to
12:30 UTC, the partner wrote 204 messages. The person typed 4 and tapped 35 cards. Why so many, and what should
have been said, when and where?

**Method.** Read only on the home's Log. Counts come from code (VERIFIED). What each message was *for* is one
reader's judgement of its first 200 characters (JUDGED); a second, separate reading is further down. What woke a turn is
worked out from the order of the Log (INFERRED; 17 of 204 stayed unknown). The quieter day is 2026-12-22, all
24 hours, read at about 100 characters a message, so its split is rougher. No text is kept here.

## What they were for

| | 12-31, 5.5 h | 12-22, 24 h |
|---|---|---|
| Needed them: a choice, or a step only theirs | 26 (13%) | 14 (13%) |
| Answered their words or tap | 12 | 25 |
| A result they asked for | 2 | 13 |
| Changed something said before | 6 | 1 |
| Progress: a step they'd find in Tasks | 88 | 42 |
| The same said again, nothing moved | 52 | 6 |
| No news at all | 18 | 10 |
| **All** | **204** | **111** |

- **158 of 204 (77%) were for nobody**; on the quieter day 58 of 111. 64 of the 204 say in words that there is
  nothing for the person to do.
- Three pull requests lead 54 of the messages (19, 18 and 17, over 1.8 to 4 hours); 28 of those 54 said the same
  again. One standing round said "nothing changed" 10 times in 4.3 hours. Two fixes to one main branch, which
  everything else waited for, are named in 41 messages: one cause, told once per task that waited for it.
- It grows with the work: 39 messages on 12-20, 239 on 12-26, 465 on 12-31.
- **The phone was not the trouble.** 15 notifications went out in the window, 12 for questions and 3 for finished
  work. The partner's messages never notify. What is flooded is the conversation.

## What woke it

| Woken by | Messages | Needed them |
|---|---|---|
| A task reported *blocked* | 87 | 3 |
| Done: a review round, an Auto's round, a piece of work | 34 | 0 |
| A task's question | 25 | 17 |
| The person's words or tap | 21 | 4 |
| Asked by Ducter to look into something | 12 | 0 |
| A wait that came true or ran out 3, a clock 3, a picture 2 | 8 | 0 |
| Unknown | 17 | 2 |

**The blocked ones were not stuck.** 129 such reports came from 24 tasks (one sent 21). None carried a question; a
card followed within 15 minutes for 7. Ducter's own reading of the next step (D1214) exists for 128: 64 waited only for something
outside (checks, a merge queue, a reviewer), and a step of the person's is named in 8. For 109 the next thing
that happened was words from Ducter or the partner to the task, and the median time to whatever came next was
1.8 minutes. "Blocked" here means "waiting for a machine".

**The turns were worth having; the words were not.** Of 89 turns opened only by blocked reports, 65 did something
(told a task, opened one, set a wait), and 82 spoke. So the fix is not to stop waking the partner.

## What should have caught it, and why it didn't

1. **D653, one card per subject: "the same one said again does not wake".** The test is that the report's first
   sentence is *equal* to the last (`subjects.ts`, `wakeFor`). Of 96 blocked reports that directly followed a
   blocked one, 1 was equal and 95 were worded anew. The rule has in effect never held for an agent that writes.
2. **The same rule counts `blocked` as needs-you.** That was a guess about the word. The facts say otherwise.
3. **D1214 knows whose step it is, too late.** Its reading comes a median 44 s after the report (90% within
   139 s); the partner was woken at once and has spoken by then.
4. **Persona rule 12, "may get no reply at all".** Permission, not a default: all a model writes in a turn is
   posted. 197 of 222 turns spoke. Some messages only say that it will now be quiet.
5. **The card and the living message did their part**: 2,378 card updates for 76 subjects, 1,556 of the living
   message. Nearly all of the 158 repeated what a card already showed.
6. **D1222 (questions that earn attention) guards questions**, not statements. 7 of the 26 needed ones say the
   person had already allowed the step; that belongs to the work on earned Gos, not here.

## Proposal (D1284, one page)

**Who.** Somebody who handed over ten things and looks again after five hours. *Before:* a hundred lines to
scroll, and the fear that one of them mattered. *After:* one screen, and trust that the silence was true.
*How it starts:* by itself; no setting, no new word, no new place.

**A turn the person didn't open is silent unless the partner says why it speaks.** What it writes there goes to
the subject's card as its newest line. To reach the conversation, it names one of three reasons:

1. **It needs you.** Only with a card. A question in prose is handed back once to be made a card; if that fails
   it is shown as it stands.
2. **It is what you asked for.** The goal itself, once per goal; not each pull request on the way.
3. **What I told you is no longer so.** It names the earlier message, and only if that would mislead them now.

*The model judges* which reason holds and whether a change matters. *Code holds:* the person's own words and taps
are always answered as today; a card, a file shown for the first time and Ducter's own notices (no AI, a letter
that didn't go) always pass; reason 2 once per goal; reason 3 needs a real earlier message about the same
subject; when the reason is missing or the check fails on a turn that holds a question, it is shown.

**Blocked is not needs-you.** The partner is still woken, but with D1214's reading in hand (up to two minutes
later), and a card says **等你 / Needs you** only when a step is the person's; otherwise it is waiting, and for what.

**Coming back.** The living message, already last and revised in place, gets what it lacks: after the asks, the
goals finished and what changed since they last read, a line each, then one line for the rest ("14 going on,
9 of them wait for the same fix"), leading to Tasks. The morning note takes the night's. Nothing else is written.

*Main cost:* somebody who likes the running commentary loses it from the conversation; it is on the card.
*Not chosen:* waking the partner less (65 of 89 turns did real work); at most n messages an hour (would hold back
a needed one); a digest every hour (more no-news); comparing sentences better (the class is wrong, not the match).

## Replayed on both days

| | Before | After, as judged here | After, if everything code can't rule out stays |
|---|---|---|---|
| 12-31, 5.5 h | 204 | **46** | 57 |
| 12-22, 24 h | 111 | **53** | not run |

- **Needed ones hidden: 0 of 26 and 0 of 14, but this proves little.** The same reading that called them needed also
  chose what stays. It is the upper bound of the rule, not a test of the model that would apply it.
- **What the replay does test:** the code part alone (a card, or their own words) keeps 40 and **hides 5 of the 26**,
  all questions asked in prose without a card. Hence the hand-back in reason 1; without it the rule is not safe.
- Of the 46, 26 are asks and 12 are answers to somebody who was there. Left for someone really away: the open asks, one shown
  at a time with a count, and 8 lines.
- About a dozen of the 88 told of a piece finished (a pull request merged) inside larger work. The rule puts them
  on the card and in the coming-back lines, not in the conversation. That line is a matter of taste.

## The second reading: the bar is not met yet

**How.** The partner's own model (`opus`), run on the home itself, no session kept, codes and counts only
(VERIFIED counts, JUDGED readings; $8.41). Reading A names the reason, as the rule would. Reading B never sees A or
the rule: had this message not been in the conversation and stood only on its card, would the person have missed
something: something to do, an answer or outcome they waited for, or a wrong belief they'd act on? When unsure it
says yes. Only the main conversation is read, so 12-22 has 80 messages here, not 111: a second partner wrote the
rest. "Kept" is what A names plus what code passes: a card, their own words or tap, a clock, a file, a question mark.

The first wording of the reasons hid 6 messages with something to do. Two were questions in prose; four were a
step nobody had taken up, a reminder of an open choice, a fault about to go out, and a computer out of reach. The
wording was widened to cover them, so the first three days below are the ones it was tuned on. 12-30 was not seen
before, and B read it twice.

| | Messages | Kept | Of these by code | Hidden though B would miss it | Something to do | Wrong belief | Waited for |
|---|---|---|---|---|---|---|---|
| 12-31, 5.5 h | 204 | 78 | 64 | 8 | 0 | 1 | 7 |
| 12-22, 24 h | 80 | 32 | 23 | 3 | 0 | 1 | 2 |
| 12-26, 24 h | 220 | 138 | 122 | 9 | 0 | 0 | 9 |
| **12-30, 12 h, unseen** | 223 | 121 | 109 | **15** | **1** | **1** | 13 |

- **Bar: 0 needed ones hidden, by either reading. Result: 35 of 727 hidden, 15 of them on the unseen half day.**
- **Where they disagree, by shape** (one reader, from cut lines): most are a step inside larger work (a pull request
  merged, sent back, or waiting for its checks) that B counts as waited for. A few are real: a step only
  the person could do, at the end of a long status message; a thing they asked for that had gone public; an answer
  to an earlier question; why a promised release had not come. A long message that mixes news with one needed line gets one
  reason, and the needed line loses.
- **A second look before hiding would catch them.** On 12-30, had B's first reading been asked about each message A
  would hide, 14 of the 15 are shown (135 kept instead of 121) and the one left is a "waited for". With B's second
  reading as the look, the same: 14 of 15. This is the same question asked twice, so it shows B is steady (it differs from itself on 7 of
  223), not that B is right.
- B imagines words that stand only on a card nobody opens. The coming-back lines are not in its picture, so
  its "waited for" is stricter than the design.
- The saving is smaller than the first replay said: 78 of 204, not 46, and 121 of 223 on a half day with much sent by the
  person. The first replay counted what was *needed*; this counts what may not be *hidden*.

**What follows.** Hiding is a second decision, not the lack of a reason: before words are held, a separate reading
that doesn't see the stated reason is asked what the person would miss, and any yes, doubt or failure shows them. Not tested
in place yet; the shadow release records both answers and hides nothing.

## Folded, not hidden: measured again

A judge will be wrong now and then, so held words are not hidden: each subject has **one line** under 你不在的时候 /
While you were away, brought up to date in place, its earlier ones behind it. Two things are counted. **Folded:** it is in its
subject's line. **Lost:** the person would have missed it and no line they'd see on coming back says it (bar: 0).

**How.** What the partner names as needed, a changed belief or a result, and what code passes, is shown at once. The
rest is asked about once more, with its subject's line beside it: would they miss something if they only saw that line?
Any yes, doubt or failure shows it. Then a reader (`opus`, its own wording) goes through the finished view and says what is lost.
Run on the home, no session kept, codes and counts only (VERIFIED counts, JUDGED readings; about $14).

**Same subject, same facts, no judge.** A message is a repeat when the facts held (the pull request's state and
checks, the task's end, its hand-off) are what they were at the last line. This alone takes **24 of 204** off 12-31 (2 of 80, 5 of 220
and 9 of 223 on the other days), not half. Four of those 40 would have been missed by the second reading, so
it may save the look, never overrule a reason the partner gave.

| | Look by | Messages | Own message | Folded | Lines at the end | Lost |
|---|---|---|---|---|---|---|
| 12-22, 24 h | opus | 80 | 41 | 39 | 24 | 0 |
| 12-22 | haiku | 80 | 65 | 15 | 11 | 0 |
| 12-31, 5.5 h | opus | 204 | 81 | 123 | 41 | 2 |
| 12-31 | sonnet | 204 | 83 | 121 | 41 | 2 |
| 12-31 | haiku | 204 | 144 | 60 | 26 | 0 |
| 12-30, 12 h | sonnet | 223 | 126 | 97 | 33 | 1 |
| 12-26, 24 h | sonnet | 220 | 145 | 75 | 22 | 1 |

- **Every loss has one cause: a newer line took the place of an outcome nobody had read yet.** None is a wrong "fold it". On these runs
  12-30's and 12-26's lines were kept by every subject they named; 12-31's by one subject each.
- **So a line that is still unread is asked about before it goes:** would they miss something if it were gone? Only a
  plain "gone" lets it go; else both stand. With `sonnet`: **12-30: 0 lost** of 223, 43 lines over 33 subjects;
  **12-26: 1 lost** of 220 (something is working again, replaced by a notice about the same helper), 25 lines over 17
  subjects. That one is behind its line, one tap away.
- **The bar of 0 is met on two of four days** (12-22, 12-30) and not on 12-26. 12-31 was not run again with the last
  rule. No day is clean for that rule: it was written after seeing the losses of 12-31, 12-30 and 12-26.
- **Price.** A look costs $0.017–0.022 with `opus`, $0.002–0.011 with `sonnet` (less when its prompt is cached), $0.0004–0.0006 with
  `haiku`. `sonnet` and `opus` agreed on 100 of 102. `haiku` is too unsure to be of use: it showed 144 of 204. With `sonnet` and the
  question about unread lines, a busy day costs about $1.3–1.4 (12-30: $1.32, 12-26: $1.37); a calm one like 12-22 about a third of that
  (INFERRED, not run).
- **Lines:** 24 on a calm day, 25 to 43 on busy ones. More than one screen, so they need an order and a "more".

## Before anything is hidden

Three days in shadow on a real home: the reason and the second look are recorded, everything is still shown, and each
line that would have been held and that the person then acted on or asked about counts as a miss.

## Implications for Ducter

- The promise fails in the conversation, not in notifications, and it fails by default: what a model writes is posted.
- A state must never be compared by its wording. Whose step comes next is a fact Ducter already reads.
- One stated reason is not enough to hide words on: a separate look has to agree that nothing would be missed.
- Fold, never hide: a wrong call should cost a glance, not a loss. With one kept line per subject and the last rule, 1 of 443
  messages was lost on the two days replayed (VERIFIED). The earlier 35 lost in 727 was another rule read by another reader on
  other days, so the two numbers are not a before and after.
- Facts alone catch few repeats: over five days (two of them half days) 43 of 937 messages came with nothing newer in what
  Ducter holds, counted without a model (VERIFIED, a dry run). Too few to be a change of its own.
- **Summary:** 204 messages in 5.5 hours, 46 worth saying by one reading; a stricter one keeps 78. Keep the partner's turns; let unasked words fold into
  their subject's one line unless they need the person, are the result, or correct what was said.
