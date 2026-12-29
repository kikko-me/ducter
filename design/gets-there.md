# Work gets there

How work handed to Ducter reaches what the person asked for without the person pushing it. (D1215, draft; §3.1 is D1214,
being built; §3.4 (D1217) and §3.5 (D1216) are built; the rest is not.) Extends `one-work.md` (who does the work) and `self-repair.md` (what breaks).

## 1. Who, and what they feel

- **A heavy developer** hands over six things and looks in the evening. Today they open a task, find it "working", and learn that
  the piece everyone waited for was finished an hour ago and never sent. They become the scheduler.
- **A consumer** asked for a trip. They will not open the task. If it rests on a question nobody asked, it is simply dead.
- **A fresh user** gives Ducter one try with one thing.

The feeling to earn is *I can stop thinking about it*. Being busy doesn't earn it. Arriving does.
It starts with nothing to set up: no option, no new word, no page.

## 2. What we saw (2026-12-28, counts and times only)

One pull request, a maker on a laptop and an independent checker on a server:

- The merge conflict was solved in a local commit at 08:50:35 and pushed at 10:07:27: **77 minutes ready and not out**. It was
  held for unrelated rework. The person asked three times in that window.
- The checker had found what was wrong with the maker's tests by 09:38. It could only write that in its own report: handing it
  over was refused, because a task opened by another task carries the mark for a stranger's words (D780).
- The maker ran browser tests seven times, 3.5 to 10 minutes each, on a laptop with load 58 to 77 on 8 cores. The server had
  72 cores. Ducter measures load and shows it on the device's card; placing work reads memory only.
- Two plain commands ran into the 10-minute limit. Words sent during one waited until it ended (5.8 and 3 minutes).
- The screen said "Reconnecting" and "2 running in the background". It never said what the work was held by.

Over four days, 157 rests of 30 minutes or more on a still-open pull request followed a "done" report with no question and nothing
armed. (Rough; research/337 corrects it.)

Every guard worked as built, and each looked at one session. Nobody looked at **the result**.

## 3. The design

**Work handed over is always in one of three states: moving toward the result, waiting for something named that will wake it, or
asked of the person once.** Anything else is a fault of Ducter's, found by Ducter.

1. **Every stop has a next step and someone who takes it** (D1214; a report that says done as well, D-PENDING-DONE). Its own: carry on. Another task's: delivered now. A
   machine's: an event wakes it. The person's: one card. Nobody's: said once.
2. **What is ready goes out first.** A finished piece that others wait for never waits for the next piece. Inside what the
   person already allowed, no new question; outside it, the card is raised when the piece is ready, not when all of it is.
3. **Progress is a change outside the session**: a push, a check's result, an answer, a file delivered. Tool calls are not progress.
   When a stretch of work changes nothing outside, one cheap read with fresh eyes looks at the record and asks: is something ready
   and held, is it on the wrong computer, is it going round, or is it simply long? It says so to the task; it doesn't take over.
   Time only starts the look. The model judges (principle 21). The same look isn't repeated until something is new.
4. **Making and checking are one piece of work.** The checker's findings go straight to the maker, at once, and "fixed" goes straight
   back. The checker stays independent in what it reads and decides. The maker stays the only one who writes. *Agreed
   2026-12-28; built (D1217): work passed between the person's own tasks is theirs, mail, pages and strangers' words aren't.*
5. **Heavy work runs where there is room, in memory and in load.** A task sees how busy its computer is and which of the person's
   others are free. Editing may stay where the files are while tests run elsewhere on the pushed commit. A long command goes to the
   background early, so words are heard within a minute and a drop in the link stops nothing. (D1216, `where.md` §24.
   Still open: a task has no way of its own to run a command on another of the person's computers.)
6. **One honest line.** Where it is, what holds it, what happens next and when. A lost link is shown only if it holds the work. "Checked
   again, nothing new" is not shown at all.

What stays: sending, paying, merging and anything irreversible still ask as they do; no permission is widened by 1, 2, 3, 5 or 6.

## 4. Walks

- *The pull request above.* 08:50 the conflict is solved and pushed. The checker reads the new commit; its two findings reach
  the maker in the same minute. Browser tests run on the server. One line: "Conflict solved. Fixing the counts, then a second check."
- *A trip.* Two hotels are ready, flights aren't. The hotels are shown now, with the one question that needs a person.
- *An hour of real research.* The look finds it long, not stuck, and leaves it alone. The person sees nothing.
- *The laptop sleeps.* What was pushed is safe elsewhere; the line says what waits for the laptop, or it goes on on another one.

## 5. How we know

Measured on the Log, weekly, and by replaying recorded days before each release of a part:

| Measure | Today | Aim |
|---|---|---|
| Starts of a stalled piece that needed the person's push | counted by research/337 | near none |
| From ready to out | 77 min in the case above | minutes |
| Rests with no named next step | 157 in four days (rough) | none |
| Cards the person needn't have seen | measured before 1 ships | no more than today |

The last row guards the others: a Ducter that asks about everything never stalls and is useless.

## 6. Order

4 (built) → 1 → 2 and 3 (one read, used at a stop and in the middle) → 5 → 6. Each ships alone and removes what it replaces:
timer rounds that only look again, and the separate stall watchers.

## 7. What was weighed

- **A supervising agent over each task.** It would know the work second-hand, and the partner already failed at that role: it retold
  words, late (one-work.md). Rejected. A look at the record is cheaper and holds no state.
- **Stricter instructions to the agents.** The maker had been told not to run heavy tests there. The words were lost at a compaction. Kept
  as help, never as the guarantee.
- **Cost.** Small pieces pushed early mean more CI runs, and looks cost cheap reads. A wrong look costs a sentence in a session.
  Both are to be counted before 2 and 3 turn on.
