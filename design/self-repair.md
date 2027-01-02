# Self-repair: what fails, who mends it, what the person sees (D473)

> Evidence: research/205 (one real home, 13 days: 8 failed task starts, all reached the person,
> none mended; 2,866 failed watch reads nobody counted). Built: the start and stall ladder in
> core (`packages/core/src/mend.ts`), the hand-over to the partner (`packages/partner/src/render.ts`
> `renderMend`), the quiet steps line, and `ducter repairs`. The rest of this note is design;
> what isn't built is in `todo.md` with its trigger.

## Who, and what they feel

- **The heavy developer** hands off ten things and walks away. Before: a task 没能开始 because
  a folder was on another computer; they find out an hour later and have to ask why. After:
  they never see it; at most a quiet line in that task's steps says Ducter cloned the code on
  the server first. 放心: silence means it worked, not that nobody looked.
- **The consumer user** never learns the words folder, clone, session, harness. When Ducter
  truly can't go on, the partner asks once, in one line, with the one thing they can do (which
  folder, sign in on that computer), and nothing else.
- **The fresh user** meets this feature only by not meeting it.

## Taxonomy

Six classes, by where the failure happens. Each row says whether a retry is safe (nothing went
out yet), which rungs apply, and who acts at each.

| Class | Failures | Idempotent? | Rungs |
|---|---|---|---|
| **Start** (never ran) | no folder; no copy of the repository; a clone that failed; git busy (a lock); the computer away or the wrong one; its agent missing or signed out (D363), or refusing to run as root, or exiting the moment it starts (D549); its session coming up without Ducter's own tools (D985: Codex requires Ducter's server, so the start is refused; started once more after 5 s, then `cant.tools` as its agent's failure, and an Auto's thread hears it once); its limit out (D297) | Yes: nothing ran, nothing went out | retry, repair, rethink, ask; a cause that holds there goes straight to rethink (D549). **Built** (limit: D297's own) |
| **Mid-run** (it ran) | an answer or words its session can't come back to take (#363: its agent gone from that computer; failed with `cant.resume`, the answer held); the agent's process gone (crash, restart); a stuck loop (a long round is never judged stuck from the time alone: D481 hands its facts to the partner, `cls: "round"`, never shown as mending or counted as a failure; a routine's run that runs long gets the same hand-over, D947); context overflow (compaction failed); tool errors; a phone or computer that went away (D293's grace); a network blip; the limit mid-turn (D297) | **No**: it may have sent, posted or paid; never resend a turn blindly | resume from the session or checkpoint (built: recovery, principle 13); hand over (D297, D446); the stall rule's nudge then **rethink** (built, D473); ask |
| **Finish** | claims done but isn't (D450's checks, `done?`'s ref check) | n/a | the task sent back by the partner (built); asked when it needs judgment |
| **A Go'd step** (D973; research/312) | a push or a PR Ducter takes itself on the person's Go that didn't go out: gh or git refused, or nothing came back from GitHub (no PR link, the remote not at the commit) | yes: a push is never forced, a PR already open for the head is found | retry the same way once, then the other way (the task's own branch ↔ the clone its question named); then the task hears it is Ducter's to mend and what was tried, the partner one `job_status` failed line; the person's Go stands for that step and target (24 h): asked again, it is taken on that Go with no new card, once; never a second Go |
| **Partner** | its turn stuck; its harness session gone; the prompt cache expired; a tool call failing; a Bridge or connector error; update all failing; a bad turn (D462's promise-only line) | Its outgoing messages: yes by D106's outbox; its turns: re-run only before anything went out | the turn watchdog (10 min, interrupt); a gone session rebuilt from the Log (principle 1); D435's hold and re-run; D402's back-off and stop for a watched account; D462's settling line. **Counting** is D473's (below) |
| **Data and state** | a Log inconsistency; a duplicate open (D472); a card out of step with the runner | n/a | repaired at the source (D472); invariants checked by the soak (`packages/soak`) |

Outward actions are never in a retry: D61's floor and D106's write-ahead outbox hold for every
rung. A rung that would repeat a send is not a rung.

**A turn that fails on its own (D1206)** is mid-run too. Its agent signed out: `cant` signed_out with `resume`
and `midway`, handed to the partner to carry on elsewhere, and carried on by itself when the sign-in is back
(`core/src/signed-back.ts`). Any other error: the session is told once and goes on; twice is a stop (the
stall rung) with the error among its facts. Before, all of these rested at `blocked` and nobody was told.
Work that was finished before is not work (D1251): its last report said done with nothing left open, and only Ducter
spoke since (`protocol/src/finished-again.ts`). When that turn failed before it used a tool or said anything, and no
pull request of it is open, it goes back to where it stood, with no stop and nobody told: at once when its agent's
plan or sign-in had run out, else after the one retry. A turn that ended by itself, or with words, is a stop as ever.

## The ladder

Cheapest first; each rung is one `mend` event on the task's stream, logged before it is tried
(the write-ahead record), so a crash mid-rung never repeats it and `ducter repairs` can count it.

1. **Retry** (start class only): the same start again, fresh, after a short wait: 5 s for "went
   wrong as it started", 30 s for a busy repository or a download that broke off, 60 s for a computer
   that went away. The place is asked again (D395's 再试一次) on the same computer, never another one
   (D477, D1127): when making the working copy is what failed and that computer has another copy this
   task has not tried, the try is there, at once.
2. **Prepare the place**, the way the card's buttons would: fetch the code where the work was put
   (拉一份到这里, only when that computer has no copy of it at all, D1127; when the task recorded which repository: its clone, its to-do, its
   `place.remote`), clear the lock git left (清掉旧的再试, only while no git runs), then the
   retry. **Never a move by Ducter alone (D477):** a copy on another computer (在 X 上做) is a fact
   in the hand-over and a button on the card, not a rung; the person's recorded word on where
   (`task_open.bound`) holds every rung. Not by Ducter alone either: an agent that can't start
   (its program or sign-in: the partner picks another agent; signing in is the person's, D363), a
   clone that failed, a folder that isn't there with no repository recorded (which repository a
   folder name means is the partner's judgment from [devices], never a name match in code).
3. **Rethink** (the partner): a typed hand-over with the cause, the computer, the path, what was
   tried, what is still possible, and the facts (D477: the agent and where it ran, how long it
   ran, the tool calls that ended, its last words, the person's recorded word on where). The
   partner judges what code doesn't: the repository the person meant, another agent, another
   computer the person allows. It opens the work again with `replaces` (which carries the person's
   word) on a repository (`place.remote`, never a guessed path) or another agent or computer, and
   Ducter sets the task it names in `replaces` aside (superseded, when it had failed; a finished one leaves On hand, D478) so On hand
   keeps no failure that was mended (D479: by the recorded `replaces`, no longer by titles that
   look alike; D747: on the real open, whatever its origin, once per open, the same partner's
   task only, and a routine's safe retry records it too). A task that couldn't start on its place is never sent back to that same place:
   task_send checks the place first, as task_open does, and when it still doesn't hold the partner
   hears the facts and opens the work again with `replaces` (D479). A stall comes here directly with the same facts, never classified by a threshold: the
   partner judges whether it did the work and only didn't report, stopped partway, or never really
   started, and sends one clear next step, switches its agent, or opens it again; it never asks the
   task to redo anything outward. The same facts go for a routine's run that runs long
   (D947): past its look budget it is handed to the partner once, then every six
   hours, and the partner judges; code never interrupts it by time.
   A stall that isn't the first in a row says so (D1164, below).
4. **Ask the person, once** (the partner): the second time a task comes back, or when no other
   way can work: one short line in their language, the one real fix as the choice. No error
   text, no list of what failed.

**A task that ran and can't carry on (#363, D775).** The person's Go (or a reply, or words)
reached a parked task whose session can't come back: its agent isn't on that computer any more,
isn't signed in, or errs as it starts. The card goes failed with the cause (`cant.resume`:
没能接着做 / Couldn't carry on), the answer is held and goes first with the next words that reach
the task, and code never retries it or starts it again from the brief (it ran). The partner hears it
at once, however old the task (no quiet line in the steps: nothing was switched yet; the digest leaves it to the partner's one line): it keeps this same task (`task_switch` to another agent there or a
computer the person allows, then one line to carry on; never `task_open`) and says in one line who
or where it carries on now, since the Go chose what, not who or where; with no other way, one line
with the person's own fix (install or sign in, then Try again). A restart's re-send or a Try again
that meets the same cause tells nobody again. A computer that is away is not this: the answer waits
through D293's grace and goes when it is back.

**A session that is gone (D1155).** A parked or idle task's session can end with nobody watching
(its process killed, its computer's holder restarted). The first words that meet it find out by the
error's type; the runner opens it again by its id, or anew from the brief and saved progress, and
says those same words, once. After a failure nothing Ducter does by itself opens one again (no
start per waiting message, no loop): the ladder's retry, the person's, or new words do. No line for the person: they arrived. Only when that fails too is it
the case above. The queue and its states: `focus-window-states.md`, "Words sent to a task".

**A session slow to open (D804).** An agent can answer its opening readbacks late (task
8dnq589f: Claude Code past OAR's fixed 30 s on a resume of a 68 MB transcript, on a Mac at load
60–100; which of the two caused it is inferred). Nothing has reached the agent before those
readbacks, so this rung is safe inside the runner, before anything above: a resume waits 3 min per
readback (a fresh open keeps the runtime's 30 s); one that still runs past it is not waited for
again: a new session of the same agent, model and effort carries on from the brief, every
checkpoint and the last report, with the same 3 min wait, and one line: **接上次的会话太慢，换了个新会话，从保存的进度接着做 / Picking up the
last session took too long; carrying on in a new session from its saved progress**. Never another
agent or model by code. Only when that fails too is the task failed with `cant.why: "slow"`
(**没能接着做：{agent} 在 {computer} 上接上次的会话太慢 / Couldn't carry on: {agent} took too long
to pick up the last session on {computer}**, about 6 min at worst, 8 with D1247's starts before it) and handed to the partner as above, told what was
tried and that nothing points at its model or settings. The wait rides `SessionSpec.openWaitMs`
to OAR's own `openReadbackTimeoutMs` (since 0.160.0; a patch of ours before, D1255). On a worker the open of an agent with no
readback wait of its own (Codex's `thread/resume`) is bounded by the worker itself (D1005): it gives
a start up 20 s before the home's own wait runs out, in the same slow-open words, so this rung
carries on in a new session instead of the home failing the start and the mend ladder starting the
same slow resume again; a session that opens after that is closed there.

**An agent too slow to start at all (D1247, #980).** On a busy hard disk an agent's first start can run
out of time only because its files were never read before: DSH is 44,000 small files, about 2,600 reads
cold; at 30 reads a second it was killed at OAR's 60 s, and an immediate second start was ready in 23 s,
from the page cache. So the answer is the same start again, at once, before any rung above:

- *What counts* is told in one place, `protocol/src/start-again.ts`: OAR's structure where there is some
  (an ACP `timeout`, a command's own `timeoutMs`), else the fixed head of OAR's sentence, from one table
  each of whose rows is held to the installed OAR by a test. A missing program, a refused sign-in, a process
  that exited, a computer that didn't answer and a turn gone silent are none of it. The port marks it with
  the code `slow_start`, which crosses the link to a worker or a holder.
- *How often:* one opening has three starts, shared by every way it takes: a resume gets two, then its record
  as a session or a new session gets the last (D804's rung). The same start is never begun again once 150 s went
  into them, so D804's 3 min wait is never waited twice by one session; the new session after it is always begun,
  once, with that wait: 3 + 3 min, or just under 150 s + 3 + 3 at the very worst. The one retry for Ducter's tools
  (D985) may be a fourth, and isn't begun again if it is slow.
- *Only the opening.* A first message with no answer in time has the same words from some agents ("Pi RPC prompt
  did not reply"), and may have arrived: it is asked by the code alone, and is a failed delivery as before.
- *Who does it:* the caller (the runner, the partner), not the port: only it knows that the start is no
  longer wanted, and a worker of an older version gets it too. Nothing is sent before a session is open, so
  nothing is said twice.
- *A Stop, a cancel, a move or another agent chosen meanwhile (a task):* no further start is begun, and the one
  under way ends as a start always did, waited for by whoever waited before. If it then fails slow: a move goes on
  where it was moved to, with the brief, and the failure is said only when nothing moved after all; a cancel stays
  a cancel; a Stop leaves the card **启动太慢** with 再试一次, since there is no session to rest in, the brief and
  every word kept, and neither the ladder nor the partner starts it (`mend.ts`).
- *The partner* lets go of a second start at once, as somebody waits for its answer; a session that opens after
  that is closed.
- *What is seen:* **第一次没开起来，我又开了一次 / It didn't start the first time, so I started it again** in the
  task's steps; still not started, **没能开始：{agent} 在 {computer} 上启动太慢**. The home's log has one line
  per slow start: which try, how long, and on Linux what processes waited for (`/proc/pressure`, avg60).
- *Looking at the agents* (`harness-probe.ts`): `--version` or a sign-in check that runs out of time is
  asked once more, and then says nothing: what the agent itself last answered fills in that part
  (`agents-answered.json`, read row by row), so a busy disk never makes it not installed or signed out, nor changes
  what the partner thinks with. What was read in time, its program, a file, a key, is as read now. The check after a
  sign-in never uses it: **{agent} 说登录完了。那台电脑这会儿太慢，还没查出登上没有，过一会儿再看。**

**Moving it or putting it down (#371, D785).** A code task moves to another computer like
any other (its branch pushed behind the person's Go; the Switch sheet offers the other computers,
and only a folder stays, D142). The computer it leaves may be unable to push (away, its disk gone):
when origin already has the branch at the commit that computer holds, it moves; when origin may be
behind (that computer away, commits or changes not on origin), the move says exactly what would
stay there and waits for a second Go to carry on from origin's commit, and the steps say what
stayed. Nothing moves until the place there is proven (D807): a move that can't be made there
leaves the task where it was, in its own state, and says so in one line. When the person asks to stop or drop it instead, the partner puts it down through D633's
one end (`task_send` mode `end`): its agent is never woken, a failed task becomes dropped, and the
steps say the person put it down through the partner.

**A clone is whole or it isn't there (D1126).** A clone is made in a `.cloning-…` folder and renamed
when git finished, so a reconnect or another task never starts in half of one: it waits for the
clone being made and starts from that.

**A task that keeps stopping pauses at the third (D1164, `core/src/stalls.ts`).** Code counts the turns in
a row that ended with no report after their nudge, from the Log. The person's word (typed there, answered
on a card, or carried by the partner in a turn their message opened), a report, and the end of a pause start
the row over; the partner's own words, a task's own timer and another agent the partner chose don't, and
work opened again with `replaces` counts on. The first goes to the partner as before. The second says it is
the second, since when, and that being told to go on didn't change it, so the partner picks something else:
another agent, a narrower ask, one short question. It also says what to do when the task's last words show it
waits for something outside (CI, a PR, a build, somebody's answer): set that wait with `wait_for`, so the task
sleeps until the result wakes it. At the third the task pauses and the person gets one
card:

- **Paused**: words Ducter keeps for it wait with it (`notYet` says `paused`), a round with another way to go
  starts as a task of its own, its own timers wait without the D982 safety wakes, and the partner's
  `task_send` and `task_switch` are turned back unless the person's message opened the turn.
- **The card** says how many times, its last words, and offers **换 {agent} 接着做 / Hand it to {agent}** (the
  agent D297 would choose there now, moved over with D1146's whole record; with no other, **再试一次 / Try
  again**), **先停着 / Leave it stopped** and Reply. It never goes by itself, and neither a stand-in nor a
  standing go answers it.
- **It ends** at any word of the person's, a tap on a way, Run now or Resume of its rounds, another agent
  chosen, or a report. What waited is said then. Continue, one task or many, is the person's word too. A turn
  that ends resting on its own wait starts the row over like a report. A task that is over (done, put down,
  replaced) closes its card.
- **Leave it stopped** keeps the pause without the card, rests a task's rounds, and is one state everywhere
  (`leftStopped` in `protocol/src/truth.ts`): 你让它先停着 / You left it stopped, quiet, not waiting, not the
  person's to answer, in a last section of its own on All tasks.
- **An Auto's round** left stopped is over: it counts as a round that didn't work, with no retry, and the next
  one is a new task. The third such round pauses the Auto as any failure does (`routines.ts`). The card says
  which of the two it would be.
- **Somebody else's word** in its chat thread is kept, and they are told there, once a pause, that it has
  stopped and whose decision it is (`channel-door.ts`).

**A download that broke off is its own cause (D1127).** Git losing its connection, or nothing arriving
for five minutes, is `clone_failed` with `cant.download`: the card and the partner hear that this
computer's connection to the Git host broke off, never that the agent failed. One more try there, on
its own copy when it has one, then the partner with the copies elsewhere (where.md §18.1).

**A cause that holds is never tried again by the same agent there (D549).** Some start failures
are facts of that computer, not luck: its agent refuses to run as root, isn't installed, isn't
signed in, or Ducter there is too old (`SAME_CAUSE_WHYS`). Those skip retry and repair and go
to the partner at once, marked `same`. The hand-over says the same agent there will fail the same
way, so the partner opens the work on another agent there or another computer the person allows.
task_open with `replaces` on that same agent and computer is refused, with the cause. A start
the agent ends at once is one of these failures with the agent's own words: hel's Claude Code as
root (research/225) read as a TypeError before, and was reopened on Claude Code three times.

**Budgets and loop guards** (code, `mend.ts`): two automatic tries per task a day, never the same
one twice; six on the whole home an hour, past which a failure goes straight to the partner
(`budget`); two hand-overs a day for work that couldn't start, counted across the tasks that replace one another
(`replaces`, D549), then the card and the partner's one question stand;
nothing at all while the person is on that task (they wrote to it or tapped a fix in the last 10
minutes); nothing for a task opened more than a day ago (a restart failing an old task again is left to its card). An errand D372 retries on the smartest is left to D372.

## Silence and telling

| Rung | The person sees | Where |
|---|---|---|
| A retry or repair that works | Nothing. One quiet line in the task's steps, never an error: **第一次没开起来，我又开了一次 / It didn't start the first time, so I started it again** · **{computer} 上还没有这份代码，我先拉一份再开始 / {computer} didn't have the code yet, so I'm cloning it there first** · **改到 {computer} 上开始，那里有这份代码 / Starting on {computer} instead, which has the code** · **清掉 git 留下的锁，再开一次 / Cleared the lock git left behind and started again** | the opened task's steps (full depth, on demand) |
| Handed to the partner | Nothing yet; the steps say **这样开不起来，我换个办法 / That way didn't work, so I'm finding another** (a stall: **它停下了，没说做得怎样，我来看看怎么接着做 / It stopped without saying how it went, so I'm working out how to carry on**) | the steps |
| The partner found another way | Its ack for the new task, if any (and D395's clone line); the old task is gone from On hand | the conversation |
| The partner asks | One line with the fix: an interruption, so it is rare by construction (D453): it spends attention only when no rung could | the conversation; the brief's 待你处理 (D467) |

The card's 没能开始 and its buttons (D395, D415) remain the truth while a task is failed; a
mend that lands within the push batch is never pushed (D372's note). A failure the partner
couldn't fix is a 待你处理 in the brief, with the partner's fix as the button (D467's grammar).

## Waits and what a task owns (D483)

A task that rests is mid-run: the failure that hurts is silence, a wait that can never end or news
that never reaches it (hel, task b7gw6r2e, 6 h 22 min, research/208). Four invariants, in code:

- **A look reads the whole answer.** A check's output is read and evaluated whole (up to 16 MB,
  `CHECK_READ_MAX`); only what is passed on or logged is cut (64 KB, 4 KB, a 200-character summary).
- **A look that can't be evaluated is a fact, not "unmet".** An answer that isn't JSON for its path,
  one too large, or a command that can't run where it looks ends the wait (`cantTell`) and wakes the
  task with what happened, its check and what its last looks saw. Only a computer that couldn't be
  reached is looked at again (D1251): not connected, not connected yet after a start, gone midway. What
  failed says so (`CheckResult.away`), never its words. One that is connected and doesn't answer is asked once
  more. A goal's check waits the same way for a day after the report it judges. A routine's watch backs off as before.
- **Every wait ends, and whoever waits hears why.** A check, event or judged wait with no until of
  its own lasts a day for a task, a week for the partner. When it runs out, the task is told (the
  same facts) and decides: wait again with a look that reads only what it needs, carry on, or report
  needs_input. Code never asks the person; the partner hears the task's report. The keeper of a task
  in rounds (D427) never re-arms a look that ran out or couldn't be read: that is the task's choice;
  the rounds go on as a round at their rhythm, which wakes the task.
- **What a task owns wakes it.** A task declares a pull request it opened or took over
  (`checkpoint.owns`, `owner/repo#123`); Ducter looks at it every 5 minutes where the task works
  (its gh): new comments, reviews, CI ending on the head, a push that isn't one of its checkpointed
  commits, merged or closed (then the watch ends), and another task's report whose evidence names
  the same PR. What is new goes to the task as one message of facts, after its turn when it is in
  one (`owned_news` keeps the cursor across restarts). The partner's `[live]` line says what each
  task owns.
- **Where its PR stands goes with it (D496).** Each look also reads where the PR stands, whenever
  things were written: each reviewer's latest decisive review (a request for changes that still
  stands, with who, when, on which commit and its gist), approvals, reviews asked for, its checks
  by name (passed, failed, pending), and whether it can merge. A standing request for changes is
  told once, the first look included (a review from before the task declared the PR is not
  "old"); a failed check is news before the others end (a merge bot's status may wait on an
  approval and never end). The standing goes with every piece of news, with the task's own wake
  (its wait fired, ran out, can't tell or can't come true) and with its `wait_for` answer, and to
  the partner's `[live]` line as short facts ("changes requested by …, told to the task; checks
  9/10 passed, pending: tide"). Code says GitHub's rule (while a request stands the PR isn't
  approved, so a wait for its merge can't come true); the task judges what to do within its
  brief, and the person hears only what the task reports. The first look comes 30 s after a PR is
  declared; news held for a turn goes a minute after it.

- **What matters reaches it in the middle of its turn (D1214).** Another task's report that names its PR, and
  a conflict on it (once for each head), go into a running turn after 5 seconds, at most every 4 minutes, never over an open
  question. Everything else still waits for the turn's end.

A resume refused because the session store spells the folder differently (agy lists a workspace
URI, percent-encoded) is a start that lost its session; the directory's identity now holds every
spelling (raw, percent-encoded, a file URI, NFC/NFD), in a patch to OAR until OAR has it.

## The next step, and whose it is (D1214)

Everything above watches for one kind of stop. None says where the work stands, so work could rest with every watcher
content: said done, its pull request open, the person's yes the only thing left and never asked for (research/337).
The rule: **work that isn't finished never rests without one next step and who takes it.**

Who meets it: anyone who handed something over and went away. Before, they come back to push it; after, it is done, or the one
question that needs them is waiting. There is nothing to turn on.

**When.** A task leaves its turn, 30 seconds pass (most stops go on by themselves), and it still holds open work: a pull request it
looks after, a wait, commits nobody else has, a last report that isn't done, or a done one that names a step still to do. Not when a question of its holds everything (on a card or in
its chat thread), a goal drives it, the person has it in a terminal, or its agent's limit holds it. Not after the person's Stop, pause or
end, on any route, until their next words. A question beside the work leaves the rest to be read.

**What is read** (`next-ask.ts`): what was asked, what the person said since and answered, its last three reports, each pull request
as GitHub has it, commits and files only in its own copy, other tasks on the same pull request, what it waits for. The answer is the
steps left, each with whose it is, or that this is standing work. It assumes no stop: D1215 may ask it in the middle of a turn.

| Whose | What happens |
|---|---|
| its own, finished and only not out | told to send that piece first, on its own, within what it may already do; where it may not, to ask |
| its own | told to carry on at that stop, whatever timer it set for itself, unless it comes within two minutes; a step that needs a check or an event it set (`after`) waits for it, work beside it doesn't; not a round of an Auto's clock (that clock asks the same reading) |
| the person's | told to ask them now, one question: what is done, what Go does, the link |
| another task's, or something outside, on a pull request it looks after | nothing is said. Its own timer is held at the steps of a wait on the person (30, 60, 120 min); news of the pull request wakes it |
| another's or something outside, with no pull request watched and no wait set | told once to set a wait, or to say who has it |
| nobody's: nothing is left, no pull request is open, no wait is set, and it never said done (D1286) | asked once to say done, or what it waits for, or to ask the person its question. Resting again just so (a report or none): done, about ten minutes later, when every pull request it had is merged, it said done itself after the person's last words, and nothing of it is open (a step, a wait, a reminder, a hand-off, an item on its list, a change only in its copy); otherwise the partner looks, once, and it stays stopped |
| nobody's | nothing is said; for an Auto that says done, this is its end |

**One judge (D1312).** What a report's one line says of the person is a guess until this reading is there, and never outlives it: the
reading stands for its report whatever a check, a wait or a look at a pull request does later. No reading within two and a half
minutes, and the line counts. Continue on a task that says it needs them always reaches it, as their wish that it goes on, never as approval.

**Done, and nothing open (D1237).** A done report is read too, in two steps. The line the small model writes for its row (`gists.ts`)
also says which step of what was handed over the report leaves, if any. Only when it names one, the partner's own model reads it with the
whole record, what the partner said and the tasks opened since (`when: "done"`). It copies the person's words that ask for that step and the
report's words that say it isn't done, and says who has it; code finds both quotes, or there is no step. What is left for another task or
computer goes to the partner at that stop (`next_step.left`), which sees it done instead of announcing it; the task is told nothing about it.
The task's own step and the person's go as in the table.
Whoever is told, it is once for one piece of work since the person's last own words (`act.done`): not again for a new report, a new file, another wording, their earlier
words passed on again, or a task opened after it for the same words. Own words are the marked ones of a brief or a message (D1198), what they typed to the task and typed
answers, without what they quote. For a brief in one voice they are the message it was opened on (its goal's, or the one the partner's line about it answered);
work an agent handed over, or a Go, has none. With none on record nothing is read. What they said in the conversation since it opened goes into the reading, up to 6,000 characters (what names or quotes the task first, then the newest), and only holds a step back; said while it reads, it is read again.
The turn a marked task's step wakes is a marked turn (D780). A routine's round and a Ready check are not read, and get no longer question in
their line. A report under an hour old whose line a restart lost is read once without it.

**Guards, in code** (`next-step.ts`). That the facts were read and that something was done about them are kept apart, both in the Log
(`next_step`), so an Auto's reading of its end never hides a step. The same facts are read once; the waits are part of them, so a timer set
later is never held by an older reading. A stop with a new report is read at that stop, twelve an hour for one task; with nothing new, one in ten minutes. Three side by side. A reading that fails is tried again after ten
minutes, three times at most; one that hasn't answered in two minutes has failed and gives its place back. After a restart, a newest report under an hour old that nobody read is read then, 20 seconds apart.
What happens while it is read wins. The person's step is told once for the same heads and words of theirs: a check or a conflict that comes and
goes asks nothing again. Two messages while nothing moved, counted anew after four hours, then eight, sixteen, and once a day while still nothing moves; a pull request, a commit in its copy, a new result
or file in a report, and the person's words are moves, a new report of the same thing is none. Then the partner looks, at most once a day for the same, and also when the
message can't reach the task. However much its own files and commits move, it hears at most twelve in a day while nothing has left its computer
(no push, no review, no word of the person's); then the partner looks. What the person ended, as done too, is never pushed on. Every message says
it may be wrong, and that a piece held on purpose stays held.

**Between two tasks on one pull request** (`owned.ts`). The 5 seconds are for an owner in the middle of its turn. A finding, the answer to it and
the answer to that go straight through. From the fourth in a row on, with nothing made, they go late (D1225, `talk.ts`): gathered, ten minutes after the last one, then
thirty each time, since one may be the finding its owner rests on. The partner looks at both once. The same guard counts the hand-overs
of `pass_on` between the two, held from the thirteenth. Something made frees both and sends what was kept: a new commit (named
by the task, seen in its copy when it hands something over or stops, or on its pull request), a file it has not handed over before (another path, size or
time), a review or a check, a part of a goal done. So do the person's words to one of them; the partner's own word does it once, until something is made; and so does a day without a word between them. What is kept is a `bring` record (`system.md`), so a restart loses none.

**A goal that keeps getting stuck (D1225).** No progress and circles go to the partner, which looks for another way. The third such stop
since the person last spoke to the task, or since a part of the goal was last done, counted from the Log, is the person's (`until.asks`): what
holds it, and what they can do.

**The person's Run now is their word.** On a task in rounds they had stopped, it starts the round and ends the Stop. The clock's own rounds
start nothing there: they come again at their rhythm, with no retry and no card. Run now and How often are never read as a stop.

**What it never does.** Give a permission or loosen a gate or a mark (a marked task still can't push or pass its words on: D780); ask to
end or pause anything (D1141, D1182); end an Auto on an empty list (only on a plain "over"); write the person's card itself, since the task's own question already goes through every gate.

**What it took away.** Two readings that did part of this for Autos only: `keepGoOnAsk` (D1115) and `keepOverAsk` (D1141). And the timer
rounds that only looked again at a pull request Ducter watches.

## The partner's own robustness

- **Its reply is never lost or doubled**: D106's outbox (pending, sending, sent) for every
  outgoing operation; D470 shows one line per delivered reply.
- **A stuck turn**: the turn watchdog interrupts after 10 minutes of silence; the message waits
  for the next turn. **Its session gone**: a stream that ends with nothing drops and rebuilds the
  session from the Log (principle 1: sessions are caches). **Its agent failing the turn**: D435
  holds it, runs it again at the reset or on another agent.
- **Cache expiry** is not a failure: principle 4's re-cut.
- **It hears its own tasks' failures**: a task that never started, or stopped without a report,
  reaches it as a typed hand-over (D473) instead of waiting for the person to ask.
- **Owed** (todo): a partner turn that times out is not yet re-run by itself; a watchdog for the
  partner's process as a whole (outside the turn) is the supervisor's (launchd, systemd).

## Observability for the builder

`ducter repairs [--weeks N] [--json]` (D473, `packages/core/src/mend-week.ts`) counts from the
Log, per UTC week: failures by class (couldn't start, stalled); how each ended (Ducter mended it
by itself, the partner found another way, it reached the person: they wrote, tapped a fix, or it
is still failed); hand-overs and the guard's holds; each repair tried and how often it worked;
start failures by cause. On the home of research/205, before D473: 3 failures, 0 mended, 3
reached the person. The line to watch: the share mended without the person, week over week.
It also counts the times Tasks showed something kept too long, by what it was and what it had missed (D1279), and the times the
person's older words couldn't be made shorter for the partner (D1262; `words_whole`, at most one an hour with its tries): until that works they
stay whole and each of its sessions begins larger, which nothing else says.
