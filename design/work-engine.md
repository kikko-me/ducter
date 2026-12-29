# The work, not the session: what carries a big piece of work

**Status: draft for the author's yes (2026-12-29, D-PENDING-ENG). Nothing here is built.** It keeps the page and the words of
`one-work.md` §13 and §15 (branch `ducter/big-work`) and replaces its §14, the check. Two trials (§8) come before any code that acts.

## 1. What the record shows

VERIFIED: counted on the author's home over seven days (2026-12-22 to 29). Counts only.

| | |
|---|---|
| Messages put into tasks' sessions | 9,115. The person typed 190 of them, 2% |
| Two different senders, neither the person, within five minutes in one task | 3,421 times |
| The largest task | 1,796 messages, 28 typed by the person, and **231 compactions of one session** |
| Compactions altogether | 675, in 47 tasks |

"The partner" as a sender also covers words it relays for the person and hand-overs between tasks, so 2% is what was typed
in the task itself, not all that came from the person.

## 2. The mistake

**We let a session stand for the work.** The session is told the goal, holds the list in its words, says when it is done, and is woken to go on.
Three things follow, and each was repaired where it hurt:

| What follows | What we added |
|---|---|
| It forgets, because it is rebuilt again and again | Words that still hold, notes before and after a compaction, checkpoints |
| Nobody else knows what is left, so each worry got its own watcher | Rounds, goals, next steps, stalls, limits, its pull requests, its timers, hand-overs, Keeps: more than a dozen, each with its own clock, its own reading and its own idea of "over" |
| It is the judge of its own work | A fresh look, a reviewer task, and hand-overs between the two |

Principle 1 already says it: *the Log is the truth; harness sessions are caches.* We hold the partner to that and never held tasks to it.

**The list of `one-work.md` §14 repeats the mistake in part.** It adds one more watcher and turns the others off by exception, one table row
each. It learns the state by reading reports afterwards. A random simulation found what that costs: words lost in 7 of 10 runs, work started after a
stop in 6, standing still with no reason in 4. Starts after a stop, the budget and "over" were two mechanisms answering one question. Lost words
and long standstills were not: there one mechanism held a wrong fact, such as "read" when it had given up reading, or "told" when nobody had heard.
**So two things are needed, and the second comes first: one place that decides, and facts that say how far they can be trusted.**

Repaired, that check is safe and not good: over ten simulated lives (four days each) 6.8 starts and 0.9 questions for each finished thing, and one life
of ten finished. The design below has to beat those numbers; doing nothing would pass a test of safety alone.

## 3. Four parts, each with one job

| Part | Its one job | It never |
|---|---|---|
| **The record** | Holds what the person wants, the things to do, what counts as done, what proves it | lives in a session |
| **A session** | Does or checks one thing, and leaves the result | decides what comes next, or that the work is over |
| **Facts** | Say what happened: a report, CI, a merge, a timer, a limit, a computer gone, a word from the person | wake anybody |
| **The decider** | Looks at the record and the facts, and picks the one next action | keeps anything in memory, or guesses at meaning |

**A small task is the same with one thing in it.** No second engine and no moment where a task "becomes" big. The person sees a list from five things on;
that is a matter of drawing. This is what lets the watchers go, where a mode for big work would keep them all.

## 4. The record is written where things happen

- **Known by assignment, not by reading.** A session is started on one thing, by id. What it reports is about that thing, without a model
  working out which. Reading reports afterwards stays for work that was already under way, and as a second look.
- **What counts as done is written before the work starts**, by whoever plans, and the person can change it. The checker gets that and the result, not the maker's story.
- **Done needs somebody else**: a checker, a merge, or the person's eyes. For taste, only the person.
- **The person's words come first.** No thing is named, ticked or ended while a word of theirs is unread.

- **Reading stays for side effects.** A session also repairs a neighbour, finds something new, or breaks what was finished.
- **Planning is a step with an owner.** Nothing on the list yet, or a thing without what counts as done: the first session writes it, and the person may change it.
- **Not everything has an end.** A talk, or work the person steers sentence by sentence, has no thing and no check: it rests when it has answered. A small job
  gets a check only where today's rules give it one.

**What a fact must say**, or it isn't one: how far it was read, and since when it couldn't be; whether what was sent was heard; whether the session at work moves,
and by what sign; whether its computer can be reached. What was tried, heard, asked and refused is written down too.

## 5. One thing, one session

A session begins from the record: the words that hold, its one thing with what counts as done, the work's branch, and the shared files that hold what
earlier ones settled. It stays with that thing through its corrections. The next thing starts a new session.

- A crash, a limit, a sleeping computer or another agent costs one thing's progress at most.
- The window stays small, where models work best. 231 compactions become none or a few.
- To the person nothing changes: one task, one talk. The session behind it is changed today too, at every compaction, and says so nowhere.
- **The risk is real:** what a session learned and never wrote down is lost. So each leaves a short note of what the next should know, in the
  repository when it is about the code. Whether that is enough is trial B, not an opinion.

**Results come together one at a time.** Each thing is one small change onto the work's own branch, checked by itself. After each stage somebody looks at the
whole, because twenty-eight good things can make one bad app.

## 6. The decider

One function: record and facts in; out comes at most one action for each session that is free, up to a limit, and never two on the same files. The first line that holds is the answer.

| | If | Then |
|---|---|---|
| 1 | The person said stop, or not yet | Nothing starts |
| 2 | A word of theirs isn't taken in | Take it in, before anything else. Not possible for an hour: ask |
| 2b | We don't know: sent and not heard, its computer away, no sign of moving | Wait to a named time, then try the other way, then ask |
| 3 | A session is at work and moving | Leave it alone |
| 4 | A thing was found wanting | Its maker hears it, named |
| 5 | A thing is made, or changed since its check | Have it checked. After three rounds of that, say so and go on |
| 6 | A thing is ready to start | Start it |
| 7 | All is waiting for something that will come | Wait, with its name and until when |
| 8 | All is done | Look at the whole, then show the person |
| 9 | None of these | One question to the person |

Rules that hold by construction, not by care:

- **Every work is moving, waiting for something named, or asked.** "We don't know" is a wait with an end (2b), so it can't hide inside "moving".
- **Only the decider sends, starts, ends and asks.** Others hand it facts. The one exception is the person: their words go to the session at once.
- **An action is written down first, with what it was based on, and checked again when it is sent.** The check is made where the turn begins, on
  that computer. If the person spoke in between, it is dropped. A restart neither repeats nor loses it.
- **It looks at how things are, not at events.** A missed event is made good at the next look.
- **One budget** of starts for all causes, reset only by something finished or by the person.
- **It can be replayed.** The same Log gives the same decisions, so a real week can be run through a change before the change ships.

Meaning stays with models: what a sentence asks for, whether a result meets its line. They write their answer into the record; the decider reads that (principle 21).

## 7. The other ways

| Way | Why not |
|---|---|
| Finish §14 as it is | Quickest, and the simulation gets greener. It leaves two engines and a table of exceptions that every new feature must remember |
| An AI manager that runs the others | Its state is a session again: it forgets, costs tokens to do nothing, and stops the way the others stop |
| A project container with shared instructions | Gives a subject a place. Holds no state and starts nothing |
| Rewrite the core first | A hundred thousand lines carry real homes. Nothing would be proved for months |

## 8. Proof before it acts

- **A. A real week, replayed.** It can count starts after a stop and unread words. Hours and messages are only estimates, because after the first different action the real week no longer follows. The decider runs over a copy of a real Log and only writes what it would have done. Compared with what happened: hours
  standing still, starts after a stop, messages per finished thing.
- **B. One long session against one per thing.** The same made-up work of about twelve things that share code, a cheap model, three runs each: things that pass hidden
  checks, contradictions between things, tokens, and what was lost between sessions. **If the long session wins, §5 is wrong** and the rest stands without it.
- **C. The random simulation** already written, on the new decider: at least 100 runs, and it must catch old faults put back.

## 9. How we get there

1. **One gate for every start, first.** Whoever wants to start a turn, the runner included, passes the same four questions: does the person want it now, is a word of
   theirs unread, is there budget, was the last one heard. Small, good for every task, and useful even if nothing after it is built. The runner may finish or resume a turn
   it was given and never opens a new one.
2. **Beside.** The decider runs on real homes and only writes. Nothing a person sees changes.
3. **New big work only**, behind the switch, one real piece watched. Work under way isn't converted.
4. **One watcher at a time becomes a source of facts**: limits and own timers, then pull requests and next steps, then goals. Each step deletes code, ships alone and is
   replayed first. A rhythm the person asked for ("every morning") is their will and stays; Keeps come last and may end as something that only opens work.
5. **Done when one place starts turns by itself**, in the core and in the runner.

Kept from `ducter/big-work`: the record, its page on the web and the Mac, the sorting of work under way, the simulation. Replaced: its check, and
the exceptions that hold the others back.

## 10. What would prove it wrong

Trial B goes to the long session. Or the things can't be named ahead for most real work, so the list is always being rewritten. Or messages per finished thing don't fall by half.
