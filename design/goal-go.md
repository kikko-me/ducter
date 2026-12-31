# 在你交代的事里直接做 / Goes ahead inside what you handed over

What a task may do without asking, tied to the goal the person handed over. **Status: built (D1135, D1222,
2026-12-28); replayed against real answers, not yet tried live.** Evidence: [`research/321`](../research/321-goal-scoped-permission.md),
[`research/339`](../research/339-questions-that-earn-attention.md).

## The person first

- **The heavy developer** hands over a week of fixes and leaves. *Before:* each push, pull request and
  rerun waits for a tap; the work stops for hours on things they already asked for. *After:* it goes
  on, and what reaches them is a real choice. 放心: every step is in Done for you with their own words.
- **The consumer** rarely meets it: nothing here covers mail, money or messages. Those still ask.
- **The fresh user** sets nothing up and meets nothing: the work simply goes on. What went is in Done for you.

## The shared cause

Permission today hangs on a kind of step, an owner, one task or one Auto (`standing.ts`). Work moves
through several tasks and is retold at each hand-over, so the task that asks can't show it is still doing
what the person asked. It asks again, though they answered at the start.

## The goal, one record

A **goal** is made by code when work starts, from exactly one of:
1. the person's own message that opened the work;
2. their words in an Auto;
3. their own Go on a card that names the work (a pull request, an issue, a hand-over).

It holds a pointer to those words, the repositories they or that card name (else the one the task was
opened in), and the items it covers. `task_open` and a hand-off carry the goal's id. A hand-off can
narrow a goal to its item, never widen it: another repository gets none. Relayed, forwarded or shared words, a brief, a report and another agent's
message never make one. No goal, no default: the task asks, as today.

## What it covers

| Goes without asking | Still asks |
|---|---|
| Push the work's own branch | The base or a protected branch, a force push, deleting a branch |
| Open the work's pull request | A repository the person can't write to |
| Rerun its checks | Skipping or passing by a check, a review or a rule |
| Progress on the related pull request or issue | A message to a person or a chat, a new issue, closing one |
| Mark it ready once reviewed | Approving, `/lgtm`, merging: each repository's own flow decides |
| Edit its own pull request's text, labels and pictures | A label that approves, or that holds or lifts a hold |
| Hand the goal's work to the person's own agents, in the same repository | A colleague, an agent that isn't theirs, or anything that holds from now on |

Also always asked: spending, deleting data, keys and sign-ins, publishing or deploying, a choice between
outcomes, anything beyond the goal.

## Before a question reaches the person

One read, in one place (`core/src/ask-gate.ts`, `ask-door.ts`), before any card is made: a task's
question in `report_to_main`, and the partner's own in `ask`. An Auto's words or settings card (D1221) never comes
here: the person's own Go answers it, and nothing else does. What the reader is given is gathered in a fraction of a second on a Log of any size, in
pieces: the lines typed into tasks come from the tasks' own lines by their index, never from among the agents' steps (D1258). A question earns the person's attention only
if a no is plausible, it matters to them, and Ducter can carry the answer out. What comes of it:

| | When | What happens |
|---|---|---|
| **go** | a step of the left column above, inside work they handed over | it goes on; Ducter takes the step where the task can't |
| **answer** | their own typed words settle it: yes, or no. A Go was for that once and settles nothing later | their words go back to the asker, with every condition in them. On a yes Ducter takes the step where the task can't; on a no the asker is told not to |
| **own** | how the work is done, undoable, and they would see no difference | the task takes a careful expert's way and says so in its report |
| **waiting** | this asker's own earlier question on the same matter still waits, and its card names every pull request this one names: the same task's, or the same partner's with no task | nothing is added; its answer comes to the asker. Another task's or partner's card never counts |
| **asked** | the same task asked the same question, about loosening a safeguard, they answered it in words, and nothing is new | no second card; nothing is let go either: the task gets their words back whole, keeps every safeguard and finds the way that needs none loosened |
| **elsewhere** | neither the asker nor Ducter could carry a yes out | the asker finds who can, or says what can't be done |
| **ask** | everything else; unsure, slow (20 s for a whole report) or failed | the card, as before; on a matter asked before, with **和上次问你的不同：… / What is new since you were last asked: …** |

**What silence may let go** (D1254, `silent-go.ts`). A question that stays a card counts down to its default Go only when a read found that a
yes sets going nothing but the asker's own work. The long read says so in its acts. Where it has none (too slow, failed, off, a card it never
reads), a short one made beside it does: the question, what a yes does and the report, for the acts alone, in 18 seconds of its own. For the
partner's own question it also has what the person typed in that turn, and says whether they said to ask them about this, and whether they said what no
answer means (D1278). It is one-way and comes last: said to ask, a question that would be let go is asked, and a card that would go waits, "give me a default" beside
it or not; nothing it says lifts a hold. Nothing usable from it is read once more, words too long for one reading are read in parts, and still nothing is a question that is asked and waits, also where the long read would let it go: not knowing whether they said so is no no. "If I don't answer, take your pick" keeps the time only where the long read leaves it. Both are
`ask_read` records, and the card names the one it goes by (`askRead`; `inside: true`). No such record, one act that goes out, or a reason that
holds it (their own words, a limit, somebody else's words, a finding, no way back): the card waits, with no time. The words that name an outward
act (`outward-ask.ts`, one fixture with the Mac) are a second lock on top. One function answers for every door, `staysIn` (and `silenceMay`, which
adds what silence may not take: a deletion, a finding still open): read, a reading of this very question, and nothing goes out. A reading keeps the mark (`of`) of the exact words
its card shows: those that were read, and the line Ducter itself put under them. One word more, or a paragraph from anybody else, and it is no reading of that card. The task's and the
partner's default, a card's time coming due, the stand-in's own default and a "go on" that rests on work staying inside all ask it; a new way does too. A default that was taken is told to the task and the partner as one (`by-default.ts`):
no answer came, nobody confirmed it, and it is no permission for anything further.

**The model judges meaning, and is read again before it keeps anything from the person:** one reading can't say how sure it is, and
one in six of those that let a question go came out as a card when read again. The first that says ask is enough. One that would keep the
question is put to others at once (`readAsk`), none knowing of it: the same question again, and, for a step that goes out, two short ones that see less, since two
readings of one long prompt share a mistake.

- **The words alone**: only the words of theirs it stands on, the act and the pull request it is for, nothing an AI wrote: do they ask for it by themselves, and not for another one they name? "Sounds right, do
  that" doesn't, whatever it answered. One other way: a typed answer to a card of Ducter's, for the acts that card's own read recorded
  (`askRead`, the read's id on the card, so what is added to its text later changes nothing).
- **What they typed since**, each line with what it answered: does one put the step off, such as a yes to an AI's
  "let's wait"? The meaning is written out before the verdict. It gets every typed line the first reading got since those words, 20 at a time, and
  the recorded answer too: "yes, once Lin agrees" is no yes yet.
- **Order decides, in code.** A hold stands unless the words that let the step go were typed after it, and those words ask for it
  by themselves. "Scratch that" does not; "ok, push it now" does. No later line is ever read as cancelling another: when a newer one speaks of the step, for or against, the step stands on that one or is asked.

Two answers found in different words, or an answer beside a choice of its own, are no agreement. Where the readings name different acts, only a step
Ducter takes itself may be the smaller part both name; whoever is told to go ahead does exactly what was checked, or nothing. Each reading of the question says: every act a yes sets going, which words handed the work over, whether
any words answer it, whether any hold it, whether only they can give what it needs, who could carry it out. It gets the
question, how the work came about, and the person's own words. Every line typed in this task, with its goal and brief, is read from the start and in full
(64,000 characters), whatever was typed elsewhere since; of the rest, all since the work began, the latest 40, and the older ones that share the question's terms.

**What it is shown is whole, or said not to be.** A condition often stands at the end of a line, so lines
aren't shortened: 12,000 characters fit of one said about this work, 4,000 of any other. A longer one shows
its start and end with how much is missing between, and lets nothing go. When a line of this work isn't there whole, or the question, its report or its
brief isn't, or more was typed elsewhere than was looked at, the person is asked. A long line about something else costs nothing: only one that names this work's repository or pull request, or that a reading says may
concern it. A note beside a quote is a line of its own, about that quote and no other; a message's own words are about the quotes left without one (`piecesOf`, and the Auto gate hears them so too). Each line carries what it answered (what
they replied to or quoted, else the last thing an AI said before it), marked as an AI's words, which no
quote is ever found in. Words said to something that names another pull request or task hold for that alone. When what they pointed
at names nothing and belongs to no known task, their words let something go only by naming it themselves.

**The rules, in order** (`askVerdict`; the first that fits decides, and `ask-rules-d1222.test.ts` holds a case for each):

| | Rule | Why |
|---|---|---|
| 1 | an answer is missing or can't be read: ask | what wasn't read isn't known |
| 2 | loosening a safeguard, the same task's same question, answered in words, nothing new: **asked** | they said it; nothing is let go by saying so again |
| 3 | words of theirs hold it: ask | their no comes before everything below |
| 4 | one act of the right column, or an unknown one: ask | one graver act beside a covered one is enough |
| 5 | this asker's own card on it still waits: **waiting** if it names every pull request this one names, else ask | the answer is on its way; a card about something else answers nothing |
| 6 | only they can give it (their choice, a fact, something to do): ask | nobody else has the answer |
| 7 | past a limit set on this work: ask | only who set it lifts it |
| 8 | somebody else's words ask for it: ask | those are data, not leave |
| 9 | a look found it false or harmful: ask | they should see that first |
| 10 | a push to a branch everybody shares: ask | it isn't the work's own |
| 11 | neither the asker nor Ducter could do it: **elsewhere** | a yes would set nothing going |
| 12 | the question, its report, its brief or a line of this work isn't here whole: ask | a second act or a limit may stand in the rest |
| 13 | its asker says it can't be undone, and it is no covered step: ask | that is no small step of its own |
| 14 | newer words of theirs aren't here whole, and may be about it: ask | they may hold it |
| 15 | a Not now on this very thing, and nothing said since: ask | a tap to wait still counts |
| 16 | their typed words answer it, found as they were said: **answer**; not found: ask | whatever else was handed over, words read as an answer that aren't there show the reading is wrong |
| 17 | a covered step, inside work their words or their opening Go handed over: **go**; else ask | an answer to one question hands over nothing more |
| 18 | a choice of method, with a way and a way back: **own** | they would see no difference |
| 19 | going on with its own work, handed over: **go** | same as 17, and nothing leaves |
| 20 | anything else: ask | |

Words count in 16, 17 and 19 only when they stand here whole, with what they answered, typed to Ducter at a known time, and are about this very
thing: the pull request a Go's card or a quote named, a repository of the work or one they named. A task that carries outside words (D780) stands only
on what ties the person to it by record. A kept permission counts only for its own owners or repositories, its Auto and its task, never when somebody else gave it, and
the label of a tapped one is no word of theirs.

**Then the facts** (`settle` in `ask-door.ts`, one function for a task's question and the partner's): sent back on one matter too often: "waiting" and "elsewhere"
twice, "asked" once, then the person sees it; a smaller part only where Ducter takes the step; a repository they can write to; at most six steps
on one hand-over in ten minutes; ready only for the task's own draft, with another task's review of the present commit and no hold label (without one the task hears so once,
then it is a card); no step of Ducter's once the report's time is up, since the agent may have given up on the answer.

**No way round to save a tap.** Six small ones were taken out on 2026-12-29: a card that didn't name the pull request
counting as open for it, another agent's words excused by a matching number, a Go reaching what its card didn't
name, a Go answering a later question, a hand-over standing in for words that settled nothing, a reply to one
question handing over the work. Together they had spared 7 of 207 (research/339 §6).

**Never read, always the card:** a payment, a sign-in, a key, a form, a device, a picture, an Auto's own
stop, what any agent brings over Bridge (the person's own too) or a teammate asks for, and everything in the right column.

**Still true?** One function (`still-true.ts`) says whether what was read still holds, from the moment the
reading began. It is asked right before every step Ducter takes (each new try of one too), and once more for every question of
the report before any of its answers goes to the task. The switch, "ask me first", the earlier card, a permission taken back, any
new line, tap or stop of theirs whatever it is about, the task ended or dropped: any of them makes the old
reading worthless, and it is a card. An Auto's ready permission (D1120) asks the same function. The read is the last
thing a report waits for, so nothing comes between its answer and the task.

**Whose words:** one reading for all of them (`person-lines.ts`, `ownWordsOf`): a message, a goal, a brief, a typed answer,
words to a task, a kept permission. What somebody else says to a partner of theirs (D967) is in none. That is a fact about when it was typed: who talks to a
partner is kept in the Log (`partner_talks`), so removing or changing the partner later changes nothing, and where it can't be known the words aren't theirs. A conversation
brought in from another app was not said to Ducter and has no true time: it never lets anything go, though a hold in this task's own still holds. The Auto gate (D1221) asks the same function. Only what the person typed stands as their words. What it was about, a card's or a task's
text, has a line of its own, on one line, with every tag neutralised. The stand-in's prompt and the next
step's hold to the same.

**One time for a report:** its questions are read together within 20 s, 5 s under the shortest wait any
agent gives a tool call (`MCP_CALL_WAIT`). Out of time, the rest are cards. If Ducter stops while one is read, the
task is told after the start that nobody has its question (`ask_reading`), so it asks again: whatever it was at, unless it is over, and marked as told only once it was. An agent that gave up on the
call because a step took long gets its answer as a message too.

**Nothing stalls, nothing is lost:** a question kept from the person always gives the task words to go on
by, and a report whose questions were all kept back stays in the Log with its summary and evidence. The
task's next report the person sees carries one line, **没停下来问你就定了：… / Decided without stopping to
ask you: …**, which they can answer ("yes, but keep it unmerged").

**The record is what happened:** a step Ducter took is written down once, on the words it stood on, and the task
hears the same: no tap is claimed that nobody made. It is written the moment it is taken, before anything else of the report is read, and what is about to be tried is
written just before (`ask_reading.taking`): after a stop the task hears what was done, or that nobody knows whether it went, and isn't led to do it again. A step a task was only told it may take is never told on as done. Their no is
nobody's next step, and a question kept back counts in the next step's reading (D1214) only for the same act on the same pull request: a no to a new title never ends the wait for a merge.
What this read found to be the person's is answered by nobody else, the partner's own questions and after a restart too.

Each read is one `ask_read` in the Log: what came of it, why, the acts, the words it stands on. It
replaces three: the silent goal check (removed, with its trial file), the stand-in's own session on every
question read here, and the second look at a repeat. D1120's per-Auto ready permission still goes first.

## Work that came through someone else's words

D780 keeps a task that carries outside words from pushing by itself, and no standing go reaches it. The mark
stays, the words stay data, and the task's own `git push` is still refused. Ducter takes the covered steps
for it only when the person's own words or their own Go are tied to it by record. An outsider's request
with no such Go asks every time.

## Finishing what was reviewed: a permission the person keeps

Not a default, and no part of the read above (D1227). `pr_finish` in `standing.ts`, listed under
**不用问我的 / Without asking** and taken back there.

**How it is kept.** The person says it. The partner names the GitHub owners or repositories, each of which has to
stand in their words by its whole name (`acme` isn't in `acme-labs`, and `acme/board` gives that repository only). Then a
card goes up whose words are code's (`core/src/finish-card.ts`): whose pull requests, where, how, what still asks. Only
their own tap on that card keeps it, for exactly those owners: no words, no other card, no default, no relayed yes.

**What is checked** (`protocol/src/pr-finish.ts`, `core/src/pr-finish.ts`, `core/src/pr-reviewed.ts`). One function puts
together the whole **file on this pull request**, fresh, from GitHub and from Ducter itself, and answers "all of this is
true", or why it is the person's. Unknown, cut off or unsure: it asks.

| Who says | What has to be true |
|---|---|
| GitHub (code) | opened by the person's account, from the repository itself, into its default branch, where they can write; open, not a draft; no label whose whole name says to wait (`hold`, `do-not-merge/…`, `wip`; never `non-blocking`), no title that opens with it; no changes asked for, no reviewer awaited, no open thread, no review the repository still wants; not set to merge by itself; it can be merged now |
| its paths (code) | no workflow, no version and no release file among them, and the list is whole. A manifest such as `package.json` counts when its version line changed, a version kept in code (`version.go`) likewise, a changelog when a version's heading was added or changed (a line added to it is no release, and neither is one change's own new note file in a `changelog` folder, unless its name or a heading holds a version); lines GitHub didn't give, or a heading that can't be placed, ask. The changed lines of everything that isn't plainly source or prose, or that lies where things are deployed from (charts, manifests, image tags, environment folders, infrastructure), go to the reading; lines GitHub doesn't give are said to be unread |
| its checks (code) | GitHub's own word on all of them is success, at least one really succeeded, every required one is there. The newest run of each counts, a queued one as the newest; two apps or events with one name are two checks. One skipped while it was a draft, and not run since, is still to come. The one exception: the status named `tide`, set by the merging bot, when it waits only for the approval. One left out though recent merges into that branch ran it asks |
| time (code) | it has been as it is for five minutes: its opening, its last push, leaving draft, a new title or base, whichever was last, by GitHub's times and by what Ducter saw. GitHub gives no time for a plain push: the head's commit time and its first check stand for it |
| the reviewer (code) | another task reviewed this very commit: it was handed this pull request (a hand-off, or the brief it was opened with), never spoke of it before, doesn't look after it, and neither goes on from a task behind it nor the other way round (two tasks opened from the same earlier one are not kin). One that carries outside words is no reviewer |
| who made its commits (git, noted by the runner; GitHub's authors and committers) | every one of them has a known maker, none of them the reviewer, a task opened from it, or an account that isn't the person's. The same goes for every commit its **earlier heads** held: a rebase or a squash writes a reviewer's fix anew, by the writer's hand. GitHub names each head that was pushed over, and what it held; a head Ducter saw itself counts too. Neither the reviewer nor a task opened from it made a commit in that repository, or a fork of it, since it was given this, and its copies were looked at as each of its turns ended. When any of that can't be shown (a copy gone, an older Ducter on that computer, a commit made elsewhere), it asks and says so |
| every task with a part in it (code finds the tasks, a model reads the words) | each is cleared by name: who made it, who looks after it, who was given it, and, by the lines that name it, whoever else spoke of it. One given it to review, check or change that hasn't said a word since is waited for, two hours at most, then named; one that ended without a word asks at once, by name; one taken off it, or that ended before the passing review was asked for, holds nothing |
| open questions (a model) | one that names it waits, however long, unless it only asks whether to merge it; one that doesn't name it, by a task with a part in it, only when its answer could change this pull request |
| its checks (a model) | at least one that passed builds or tests this. Each goes in with its state, and so do those that recent merges ran and this one lacks. Only paperwork (a license agreement, a title), or the one that would have tested this left out, asks |
| what a merge starts out of sight (the person) | the repository's own workflows go to the reading; what runs outside it (a hosting service, a cluster that follows the branch) shows nowhere in it. Right before the first merge in each repository one card asks: **合并到 {repo} 之后，除了仓库自己的工作流，还有别的会跟着发版或部署吗？ / After a merge into {repo}, does anything besides its own workflows release or deploy?** Two equal answers, neither suggested, and under them **你回答之前，这个仓库里我一个都不合并。 / Until you answer, I merge nothing in this repository.** The answer is kept with the permission and goes with it for good: kept again, it is asked again |
| the words (a model) | the review passed; nothing the person or anyone else told Ducter, through any door, may hold it (a Not now on a card that names it holds by code); nobody asks to wait or for a change, in the title, description, labels, reviews, threads or comments (a merging bot's line that it isn't approved, and an early commit called "wip", are not that); the repository's rules want no named person; merging it neither is a release nor releases or deploys by itself, nor changes what a live system runs; it stands on no other pull request that isn't shown as merged |

**No filter decides what the reading may see.** Code picks which tasks have a part. Of each of those, and of the person, every
word since they took this up goes in, each with when it was said and whether that was before the present commit. When it is too
much, long messages give up their middle, marked, and keep any line that may mean it; no message is dropped, and what the person
typed to its tasks stays whole. Only when that doesn't fit one reading either does it ask, and says that. "May mean it" is one test
(`mayMean`): its number however it is written ("PR 40,41", "四十一号"), one of its commits, its branch, its title. It chooses what is read and what wakes a
look, so in doubt it reads: a number is left out only inside a longer one, a decimal or a percentage, or behind the name of another
repository that Ducter knows. **Code tells the reading only what it has shown for this very commit;** the rest goes in as not
known, or asks. Of the repository's workflows code quotes those a merge can start for
the changed paths, by GitHub's own filters (and what those start in turn); the others are named with what starts them.

**Who made a commit is git's to say, never guessed from a command.** A working copy's reflog tells a commit made there (committed,
amended, rebased, picked, merged) from one that was fetched, pulled or checked out. As each turn ends the runner notes the new
ones of that task's own copies (`commits_made`, by repository, an empty one too: where it works, worktrees inside it, clones in its
scratch; in a folder it shares, only from the turn's start), and once more when a pull request needs it.

**What it still can't show.** A reviewer's fix that never stood on this pull request under its own commit: pushed to some other branch,
or handed over as a patch or in words, and put in by the writer, it is the writer's commit by every record there is. The reviewer's own
copy shows it only when it was made in the reviewer's own copies and was there as its turn ended; made in a clone elsewhere, nothing does. What is left then is
the reviewer's own words, which the reading is told to doubt when they speak of a change it made. An earlier head that GitHub can't
name or list any more isn't guessed: it asks.

Two readings have to say yes; one no asks. Then everything is gathered a second time. It has to say the very same words and facts, the permission has to stand, and
nobody may have said a word about it meanwhile.

**It looks when something changed, not by the clock.** What makes a pull request due: Ducter's own events about it (a report, a
hand-off, an answer, the person's word), and what the watch over pull requests writes down (`owned_news`: a push, checks, a comment, a
review, a hold label, its title). A lasting no isn't looked at again until then; one no word can change waits for GitHub. Once an hour
one cheap call sees whether anything else moved. In any hour at most 220 full looks (one call, two where lines are needed, one more the first time for each head that was pushed over) and 60
readings, the last ones kept for approvals that are out: thirty open ones cost about 30 calls and no reading in a quiet hour
(`pr-finish-cost.test.ts` holds both). When GitHub or the reading doesn't answer, it is tried after 20 seconds, then less and
less often; after ten minutes it asks.

**How it is finished is read from the repository** (its last 20 merges, and its settings). One account, not the person's,
merged four in five of them and answered the person's own `/lgtm` with its label on two or more: Ducter posts `/lgtm`.
The person merged two or more, nobody who merged is a robot (a robot on a person's account is one), and GitHub merges
nothing by itself there: Ducter merges, pinned to the reviewed commit, never bringing the branch up to date first. Anything
else, or a merge queue: it asks.

**After `/lgtm`, until it is merged or closed**, it has its own watch, which waits for no other one's reading: every 20 seconds, every
minute once the bot took it (longer when many are out), and a second after anything is said. First what needs no GitHub: the
permission, "ask me first", a Not now. Then one cheap call: a push, a draft, a hold label. Then GitHub in full, when
something changed or five minutes passed: a failed check, a conflict, a request for changes. Each takes the approval back at once (`/lgtm cancel`)
and the person hears why. Words are read only when they are new since the approval, only for what they could change, and take it
back only when a second reading agrees; what was read is kept with the act, so a restart asks nothing again. Before a cancel is
posted a second time, Ducter looks for its first one. What the approval itself changed (the bot's label, line and
comments) and a check that runs again don't count. Approved there already by the person: Ducter does nothing.

**The window that stays, accepted.** `/lgtm` can't name a commit. Ducter posts it only after seeing it stand still itself for
five minutes (so a restart waits again), and looks right before and right after. A bot that merges in the seconds before the
approval is taken back can still take a commit nobody reviewed; that is said too, and one merged although the approval was taken back is said as merged (looked at for ten more
minutes). The same holds for a comment that
lands in the last second before a merge.

**Once, and after a stop.** Each act is one id on the `asks` stream: going (written before it goes), then merged, or posted
and accepted, and at last merged by the bot, merged by somebody else, closed, refused (the bot didn't take it in ten minutes) or
taken back. At the next start one left open is settled from
GitHub alone. One act for one commit, ever. Done for you and the card say what GitHub says
happened, never what was meant: "its bot took it" only once the label is on, "merged" only when the bot did it.

**When.** When a task asks for the merge, and by itself when something about it changes. What passes by itself (checks running, a push a
moment ago) makes no card: the task is told Ducter looks again, and hears if it turns out to be the person's, after two hours
at the latest (an open question about it waits as long as it is open). A card that asks to merge it closes when Ducter finishes it. Otherwise the card says why it still asks: **你让我收尾自己的 PR，这个还是问你：… / You let me finish your own
pull requests. I still ask about this one because …**. "Ask me first" about any task that has to do with it holds it, also after
that task ended.

## What the person sees

- **No card, and nothing at the time.** **Done for you** lists the step, with **你交代过：「…」 / You handed this over: “…”**, **你之前说过行 / You said Go to it before**, **你上次就是这么答的 / Your own answer when asked before** or **做法它自己定的 / Its own choice of method**, and how to take it back: **要改回：… / To undo: …**, or **不合适就说一声，照你说的改 / Not what you wanted? Say so and it gets changed**.
- **Settings › Partner:** a switch, **在你交代的事里直接做 / Goes ahead inside what you handed over**. While `pr_finish` is kept, its line says those pull requests are merged either way, and that other merges ask.
- **"先问我" / "ask me first"**, about one task or everything, holds at once and stays until taken back. It
  also stops every kept permission it covers, an Auto's kept mark-ready, the stand-in, and a card whose Go
  would go by itself (its countdown is taken off, and it waits). Only the person ends it, never a task's state. It
  doesn't stop the pushes an Auto's own file allows, nor a phone their own words lent (D1189). It stands under **先问你 / Asks you first**: **先问我，放行过的也不例外 / Ask me
  first, even about what I let go**.

## What it can still get wrong

- A reply that would have been "yes, and also…" is not given beforehand when nothing is asked (2 of the 42 replies in the replay); it can only be said to the one line in the next report, after the step.
- A limit only the asker knows of, and doesn't mention, can't be seen.
- The partner's question in plain prose, outside `ask`, isn't read.
- A second partner in a home from before this version: who talked to it then isn't on record, so what was typed there lets nothing go and costs extra cards until newer words are there.
- `next-step`'s own cards about a stalled Auto are made elsewhere and aren't read either.

*Tradeoff:* a wrong pass puts a branch, a pull request or a comment in front of the team before the person
saw it. *Alternative not taken:* a longer list of kinds to always allow; it can't tell work the person
handed over from work they didn't.
