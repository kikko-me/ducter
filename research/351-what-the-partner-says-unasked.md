# 351. What the partner says when nobody asked (2026-12-31, for D1284)

**Question.** Ducter promises "hear back only what needs you". On a real home, on 2026-12-31 from 07:00 to
12:30 UTC, the partner wrote 204 messages. The person typed 4 and tapped 35 cards. Why so many, and what should
have been said, when and where?

**Method.** Read only on the home's Log. Counts come from code (VERIFIED). What each message was *for* is one
reader's judgement of its first 200 characters (JUDGED); nobody checked it a second time. What woke a turn is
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

## Before any build

1. The model's part on its own: Haiku or the partner's model names the reason for these messages in turn, held
   against a second, separate reading of both days. Bar: 0 needed hidden, and at most 1 in 20 kept for nothing.
2. A few days in shadow on a real home: the reason is recorded, everything is still shown, and each held line that
   the person then acted on or asked about counts as a miss.

## Implications for Ducter

- The promise fails in the conversation, not in notifications, and it fails by default: what a model writes is posted.
- A state must never be compared by its wording. Whose step comes next is a fact Ducter already reads.
- **Summary:** 204 messages in 5.5 hours, 46 worth saying. Keep the partner's turns; let unasked words land on the
  card unless they need the person, are the result, or correct what was said.
