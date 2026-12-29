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

## 5. The three shapes

The table is in `design/one-work.md` §16, walked over the same nine moments. INFERRED from the designs, not tried: a container with shared
instructions and files keeps the tone and the sources of a subject, and holds no state and no next step; groups count tasks and stop with the first that
fails. Neither answers "it stops".

DOCUMENTED in general terms only: such containers in today's assistants share instructions and files between conversations.
We didn't try one for this report.

## Implications for Ducter

1. A thing on the list must be Ducter's own record, and who does it another fact.
2. One check in code, with a budget, in place of the three that wake such work today.
3. The opened task stays the same page. The other layout lost clearly.
4. Trust in the count rests on who may close a thing. That is code's.
5. Before the switch is turned on for anyone: the list of one real long task read beside its author.

**Summary:** big work was busy and still couldn't be made out, because its things existed only in a session's words. Kept as records, sorted out by a cheap
reading and moved on by code, they give one line and one next step. Readers took it for the page they knew. All of it is measured on made-up work.
