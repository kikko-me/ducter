# Focus Window State Machine

> Design note for principle 10 · 2026-11-08 · Evidence: private research (2026-11-08) on delegation, handoff and orchestration platforms.

A window has two independent axes. **Attention** is what the human sees on the card.
**Residency** is what the machine is doing, shown only in the power view. Every transition is a
Log event recording `actor` and `reason`.

**Actors:**
- **C**: the control plane, deterministic.
- **M**: the main AI.
- **W**: the window, which only *proposes* changes through `report_to_main`.
- **U**: the user.
- **T**: a waiter firing.

Only C and M set attention states. W's report is an input to them, never a state change on
its own.

## Attention

| From | To | Actor | Trigger |
|---|---|---|---|
| (none) | `queued` | M | opens a job that needs a window (principle 6) |
| `queued` | `working` | C | the first turn starts. A queue reason is always recorded: machine waking, lease busy, quota |
| `working` | `needs-you` | M | W asks a blocking question that M can't answer from the Log (12). If M can answer, it steers the answer in and the window stays `working` |
| `needs-you` | `working` | U / C | U answers, in the window or in the channel. Or the deadline passes and C applies a *reversible* default |
| `working` | `blocked` | C | W reports a typed wait (CI, external party), or the harness reports quota exhausted. C registers the waiter |
| `working` | `blocked` | C | the task (or M for it) arms a condition wait (`wait_for`, D112): the reason is what it waits for |
| `blocked` | `working` | T | the waiter fires; for a task's own check or event, C wakes the task with what it saw (the partner is not woken) |
| `blocked` | `needs-you` | C→M | the waiter's deadline passes (`expired`): C sets needs-you with the reason and wakes M, which tells the user once |
| `working` | `working` | C | an `until` loop's try ends (D113): the report is judged; not yet → the next try is sent, and a `done` report does not move the task to `done?` |
| `working` | `done` / `needs-you` | C | the `until` condition holds (`done`), or the loop stops short at max tries (`needs-you`). No progress and circles are `blocked`: the partner looks first (D1225) |
| `working` | `done?` | W→C | W reports done with evidence refs |
| `done?` | `done` | C + M | C checks the refs mechanically (CI green, artifact exists, diff non-empty); M judges whether they meet the done-criteria in the brief |
| `done?` | `working` | M | evidence is insufficient but fixable, so M sends a follow-up |
| `done?` | `needs-you` | M | verifying needs human judgment (taste, product call) |
| `done` | `working` | U / M | a follow-up arrives, even days later. The window reopens; it is not a new one |
| active¹ | `failed` | C / W | the circuit breaker trips on the same error N times, the environment is unrecoverable, or W reports failed. A task that never started starts again in place (D395, D415) |
| `failed` (never started) | `queued` | C | D473's ladder: Ducter retries or repairs its place by itself, within budgets (`self-repair.md`), before anyone else sees it |
| `failed` (never started) | `superseded` | C | after D473's hand-over, M opens the same work again (on its repository, another agent or computer) |
| any non-terminal | `dropped` | U / M | "never mind", or M's plan changed. M records the reason |
| any non-terminal | `superseded` | C | handed off to a successor window (13). Points to the successor |

¹ active = `queued · working · needs-you · blocked · done?`.
Terminal states: `failed · dropped · superseded`. `done` is resting, not terminal.

## The board's one state (D661, private research, 2026-11-27 §3.3)

Attention above is the event-sourced machine. The board's six words are its projection, derived once
in core from facts and read by every surface; a client never sets one.

| Word | Facts |
|---|---|
| working | a turn is running now (its residency `hot`) or a start is queued |
| needs_you | it asked (a decision, a question in its report), it was told to wait for the person, or it stopped and there is something in it for them to answer or do (D1286: the step read from its record is theirs, or, while nobody has read it, its blocked report says what it is stuck on); always with `waitsFor`, one line of what that is |
| waiting | a named thing that comes back by itself (CI, a timer, a computer, another agent's answer), with its name; a read that fails is blind, and after 30 minutes becomes needs_you with its fix |
| stopped | nothing is running, nothing waits, nothing asked (D467's 停下了), however long; Ducter asks it once what it waits for (D1286) |
| done, failed | as attention says |
| ended (not a board word) | the person put it down (`dropped`) or a successor replaced it (`superseded`); never a rest, never in a list or a count, off Tasks at once |

A task told to wait for the person stays needs_you until the answer is delivered to that task; a turn
that ends leaves working at once; a resume with no delivery cannot move it, whatever the partner says.
`OnHandTruth` (the snapshot's `truth`) carries the six lists; a Keep's held item, a paused routine, a
partner's own ask, a live call and a task-less wait are items in the same lists.

**An answered ask leaves at the answer (D712).** `needs_you` drops the moment the person answers
(`decision_resolved`), never when the task's report says the work went out. A report's question
becomes a decision the moment the report lands, so once that decision is resolved the old report is
not a second ask (`reportAnswered`, cleared by the next report). The task then reads `working` while
it carries the answer out, even before its next turn is hot and even when the D633 parked guard kept
its old attention: the answer leaves an `acting` fact, cleared by the task's next report or by a
state that stops it (a waiter armed, a question, an end). `acting` never outlives the answer it
belongs to: a stalled turn is `stopped`, not 在做.
An answer the task can't take (#363, D775: its session can't come back, its agent gone from
that computer) is such a state: the task goes `failed` with `cant.resume` (没能接着做 / Couldn't
carry on), the answer is held by the task and goes first with the next words that reach it, and a
worker that is away holds it through its grace and delivers it when it is back (D293).

**Put down and superseded are endings, not rests (issue #293; D700).** `truthOf` answers
`ended` for attention `dropped` or `superseded` before it reads a question, a waiter or a stop; an
ending is the newest fact. `onHandTruth` leaves an ended card out of all six lists and every count
(its card still carries `truth: ended`), and both clients map it to the hidden lane — so Continue /
Put down are never offered for it. It leaves Tasks at once with the usual Undo moment and stays
findable in Past tasks. The home's 24-hour snapshot window is unchanged, so an open client ages an
ended card out like a finished one and can remove it if a surface ever draws it.

**Stall rule (D473):** a turn that ends with no report gets one nudge; a second miss sets the
window to `needs-you` and C hands it to M with a typed `mend` (rethink). M climbs the read ladder
(8), then steers (one clear next step), switches its agent, or tells the user in one line; it never
asks the window to redo anything outward. Ducter never retries a window that ran. The second in a row says so
in the hand-over; the third pauses the window (`needs-you`, with one card) until U's word, a tap, or a report
(D1164, `self-repair.md`). A turn that ends on a wait of its own is not a stop.

**`done?` as built** (`done_claimed`, shown as Done). When a done report lands, the runner
checks each ref where that is cheap and reliable and sets its `check`: a commit sha (`diff` /
`log` ref) must exist and be on the task branch; a `file` path inside the place must exist;
tests, CI lines, URLs and logs are the task's word and stay unchecked (a task can't set `check`
itself). A ref verified and none missing → `done`. Otherwise the task stays `done?` until the
partner's result turn confirms it: it read the report and neither sent the task back nor asked
(no tool call; "M judges" is implicit). A ref Ducter found missing is never confirmed so; the
partner sees it marked and sends the task back. A worker's refs are not checked yet.

**Missing report:** if a turn ends without `report_to_main`, C sends one cheap nudge ("report
status"). If there is still no report, the stall rule applies.
**The person's own turn (D585):** a turn U opened with their own words in the task's box is a
conversation with U, answered under their words; ending with no report it is neither nudged nor a
miss, and C puts the card back where it stood when they wrote (`done`, `done?`, `failed`,
`blocked`, `needs-you`). A task that stood at `working` still owes its report on its own work.
U's words closing its question (`inTask`) wake nobody and leave the card to the runner. A `done`
reported in U's turn (`direct`, D587) moves the card as any done does and wakes nobody; an ask it
carries becomes its card at once (`needs-you`), in the task's own words.
C never guesses `done`. **Resting on its own wait (D394):** a turn that armed a wait of the
task's own (`wait_for`) and ends with it still armed owes no report: it is neither nudged nor a
miss, so a repeating round that found nothing new stays silent instead of being pushed into a
"nothing new" line. A task has **one timer of its own**: arming the next replaces the armed one
(`replacedBy`, which never wakes the task out of Waiting), so a round started by another wake (a
nudge, a compaction, a restart's re-run of a cut-off turn) moves the next round, never adds one.

**Background work (D266).** A harness can leave work running past its turn: Claude Code's
background shells, Monitor and background subagents, Codex's subagents and background
terminals, DeepSeek Harness's jobs and subagents. C counts them from
the harness's own task events (OAR `task_started` / `task_ended` at the root, ambient upkeep
left out; a task still running when its turn ended counts, flagged or not). While any runs:
a turn that ends without a report is neither nudged nor a miss, and the window stays `working`
and `hot`; when the last one ends between turns and the task isn't finished, C wakes it with
what ended, how, and its output's tail (D515). An agent that takes a turn of its own for it
(Claude Code, VERIFIED) is left to that turn; one that takes none (Codex) is woken at once; one
not known to, after `backgroundSettleMs` (60 s). Harness-facts `background.ownTurn` says which.
A Codex background terminal is a tool call still open when its turn completed (D515).
Each start and end is a step of the opened task. A background task the harness has said
nothing of for 12 h (`DUCTER_BACKGROUND_CEILING_MS`) stops counting, said once in the task.
A job holds the task at `working` and `hot` only while it shows life (D1253): a subagent's steps, passed
on at most every five minutes and never logged. An hour with none of any job (`DUCTER_BACKGROUND_QUIET_MS`,
from the last sign or the last turn's end) gives the task one turn naming the quiet jobs and the checks
that have seen the same for as long; another hour, and the window goes to `blocked` and `warm` with what
it waits for. The process stays open until the 12 h, and a later step or end still counts.
A worker whose hello doesn't say `life` is from before this: its jobs hold up to the 12 h. A task in rounds
whose own checks have all seen the same for three hours or three rhythms gets one round that names them.
Jobs under way when the process went (a restart, a death) went unheard: the next process's first turn
names them, once, and the Log closes them (D1203).

## Residency

| From | To | Actor | Trigger |
|---|---|---|---|
| (none) | `provisioning` | C | the window enters `queued`: wake or pick a machine, prepare the environment, take the write lease |
| `provisioning` | `hot` | C | the process is up and the session has started |
| `provisioning` | `offline` | C | the machine is unreachable after backoff |
| `hot` | `warm` | C | the turn ended and the process is alive and idle: no turn and no background work (D266; with background work the window stays `hot` until its last task ends, or has shown no life for two hours, D1253) |
| `warm` | `hot` | C | input arrives: steer, queue, answer, follow-up |
| `warm` | `parked` | C | idle ≥ max(cache TTL, 15 min) and no background work inside the window (D266: counted from the harness's task events; the park timer re-arms while any runs). Kill the process; keep the session ref and environment |
| `parked` | `hot` | C | input arrives. Resume by session ref. If the harness rejects the resume, start a new session in the *same* window from brief + checkpoint |
| `parked` | `archived` | C | attention is terminal, after a grace period; or the window is `done` and idle ≥ the archive horizon (D514: 3 days; a dropped one 7). Reclaim the environment: remove the worktree directory, keep the branch, the transcript, and the Log. Blobs age out (1) |
| `archived` | `provisioning` | C | a follow-up arrives. Rebuild the environment from the branch, then resume from brief + checkpoint |
| any | `offline` | C | the machine heartbeat is lost |
| `offline` | (previous) | C | the machine is back. Reconcile with the harness's own state |

C may wake a sleeping machine when input arrives for a parked window on it.

**As built (runner).** A rejected resume, and a task moved to another agent (D89, no session
there yet), start a new session in the same task: the brief stays in its system prompt, the task's
record is its history (D1146, `carry.md`), the waking message is its first turn, and a system line says so
(`raw.fresh: "resume_rejected"`), only once that new session has really started (#363); when it
can't start either, the old session id is kept to resume once the cause is gone. A resume waits
longer for the agent's opening readbacks than a fresh open (D804: 3 min, not 30 s); one
that runs past even that is not waited for again: the new session above opens with the same
3 min wait and says so as **接上次的会话太慢 / Picking up the last session took too long**
(`raw.fresh: "slow_open"`). The archive horizon is a sweep at start and hourly: a
`done`, `done?`, `failed` or superseded task idle 3 days (`DUCTER_ARCHIVE_IDLE_MS`), or a
dropped one after Undo's 7 (`DUCTER_DROP_UNDO_MS`), is archived and its working copy tidied
(D514, `tidy.md`): a copy that matters (uncommitted files, commits nowhere else, a wait, a Keep,
an open PR, the person's star or keep, another task in it) is kept and the task stays parked,
never force-removed. Neither the horizon nor the
archive after a merge closes a session with background work running (D266): the merge's archive
says so in the task and happens when the last one ends (or at the next park).

## Words sent to a task (D1155)

Everyone who says something to a task (the person, the partner, an answer, a hand-off, a wake, an
Auto's round) goes through `runner.send`, and all of it waits in one queue. The queue is the Log
(`owed.ts`): each state below is a raw line of the task's stream, so a home that starts finds it.

| State | On the Log | Next |
|---|---|---|
| accepted | the words, `owed: true` | delivered in the order accepted, one delivery at a time |
| in the session | `carried: [seqs]`, `unread: <input id>` | unread until the agent shows it has them |
| read | `settled` (a turn's own words: their echo, or that turn's first output, tool or end) or `read` (words into a turn: their echo; the "Seen" mark), else `settled` once every turn since is over | arrived |
| given back | `handedBack`: its session ended, or a Stop came, before it read them | accepted again |
| not worth a turn of finished work | `held: "asks_nothing"` on its own line | said with its next turn, whoever opens it |
| held by a Stop | `waits: [seqs]`, and `stands: true` for the task | `goOn: [seqs]`, `stands: false`: the person's or the partner's next words came (or the Stop couldn't be made), and they are said first |
| never opened | `unsent`: no session could be opened for them | accepted still; the agent surely never saw them |
| let go | `letGo`: the sender heard the error, or the task is over (done, replaced, archived, cancelled) | nobody says them; one line when the person's own are among them (a cancelled task shows each as not delivered) |

A `line: [seqs]` says their order where it isn't the Log's.

- **One list, one holder.** Ducter never puts a word in an agent's own queue (OAR's, or one in its ACP
  client): there a Stop can't hold it, and nobody can take it back or keep its order. While a turn runs, a
  word goes into it (a steer) or waits in this list for its end. A turn that can't take one now says so
  (`NotNowError`: the turn is just over, an image into a Cursor turn): that is no failure, the word is the
  next turn, and later words don't pass it.
- **While words wait for a turn's end, its session is asked whether it still is** (`HarnessSession.gone`):
  nothing is said to it, so nothing else would notice that its process ended without a word.
- **An ACP agent's permission request** is answered by what somebody asks (the person's words, an answer,
  the partner's own words): one of the agent's options, or the request is cancelled and the words are its
  next turn. What Ducter says by itself waits. A worker from before D1155 still hands unmatched words to its
  agent's own queue.

- **Session gone** (typed, never matched by its words): it is let go of, residency `parked`, and the
  same words wake it. Once per delivery; gone again is `cant.resume`, the words kept.
- **An idle process killed as it takes a turn's words** (a laptop asleep, an OOM kill) took them and never
  read them. They go to the next session with the "may have had them" line, once by itself; dying again
  before it finishes a turn is `cant.resume`.
- **After a failure Ducter opens nothing by itself** (`stuck`). A send, a retry (the person's or the ladder's),
  a move, or its computer coming back does. The person's own answer (#363) is also tried once by each start
  of the home. Under that, a ceiling: 8 sessions with no turn finished and nobody asking.
- **A Stop** has its own part below.
- **A session that takes words and never answers** holds nobody up: the wait ends with the session, with the
  stopped turn, 2 s into a move, or after 3 min with its computer connected. The words may have been had.
  A turn's own words then go to a new session. Words into a running turn never cost it that session (it may
  be deep in one long command): they are its next turn, unless their echo or the late answer comes first.
  The next send asks them again before its own words, which is how a session that is gone is noticed.
- **Words a working session refuses** are one line; the task goes on working. Kept ones are its next turn.
- **While it starts,** all words are on the Log at once, the person's own too. An app doesn't send them again
  after an orderly restart: the home that stops answers "Ducter is stopping", and the web and the Mac show
  that message as failed. The person's are then its next words, not held ones they can still change (D325).
  Only their commands (`/model`, `/effort`, `/compact`) wait unlogged and are refused by a home that stops.
  Cancelled there: on record as not delivered.
- **A session that ends in the middle of a turn** (`midTurn`: it said it was in one, and no end of that turn
  came) is cut off, whatever its exit code says, or if it says nothing: resumed once by itself, and ending so
  again before it finishes a turn is `failed`. Not one Ducter closed (idle parking, a Stop, a move, a
  shutdown), nor one that ended between turns.
- **Cancelled while its computer is away:** its session there is closed when that computer connects again
  (D778: it names the sessions it holds, and one no task listens for is nobody's).
- **Computer away:** they wait with it (D293's grace, then 等 {computer} / Waiting for {computer}).
- **Stopping, starting, asking about its folder:** they wait until that is over.
- **Its work being committed on the person's tap** (`integrating`, D1159: Merge into {base}, Open draft PR):
  they wait until that is over, whether it worked, failed or ran out of time. Another task's tap on the same
  working copy counts. A Stop meanwhile holds them, a cancel lets go of them, a move waits for the commit and
  they are said there. A turn of Ducter's own (a nudge, a resume, its computer back) waits too, and is asked
  again whether it is wanted. The commit is refused while a turn runs or is about to.
- **Lent to the person's terminal** (D1161): they wait until it is back.
- **One place says why words aren't said yet** (`notYet` in `runner.ts`). A new reason is a line there, and
  whoever ends it calls `drain`.
- **Moving to another agent, account or computer** (`moving`, over the whole move): what is on its way ends
  first, what comes meanwhile waits, and it is said there. Two moves at once run one after the other.
- **Home restarts:** what is accepted and not in a session is said then, once a session the last home was
  still closing has ended (its link row goes only when its computer says so, and
  asking for it waits there; a question or a close nobody answered is asked again, and nothing opens for the
  task meanwhile, D1165). After a minute the card says which computer it is still open on
  (`device:closing:<name>`), and Try again asks at once. A worker or holder that keeps count (D1100) is asked again under the same id and answers instead of doing it twice. One from
  before D1155 answers without naming the words it had: the first is sure, the others carry the note.
- **A home that stops** opens no session and says nothing failed; what it had under way is the next home's.
  A start that fails after another took its place (its process ended, a move) says nothing either.
- **May have had them:** where nobody can know, they are said again with a line that says so.
  A `/compact` is never said again.
- **A turn's end settles only words it could have heard.** A session says how many of its events were
  still unread as it took the words (`behind`; a computer names the last event in its journal, `since`); a
  turn end among those is from before them. A worker from
  before D1155 doesn't say: words into a turn there, with no echo by its end, are said again with the note.
- **An older home with a newer computer** (a Mac's app is updated before its home): that home has no list for
  words that can't go into the turn, so the computer keeps them (`session-host.ts`), each its own next turn.
  After that home's Stop they go with the next words; a session that ends first says which it didn't hear.
  A home from D1155 on says `keeps` with each send, and hears "not now" instead.
- **What Ducter says by itself** (a nudge, a note, the restart's "carry on") also finds a session gone: it is
  opened again as for anybody's words (`byItself`, `foundGone`). A send never forgets the session in silence:
  its card doesn't say 在做 / Working with nothing running.
- **An echo names its words by their id.** One whose id is none of them is another input, whatever text it
  holds (a moved task's record quotes waiting words). Only an echo with no id is matched by its text, from
  its start.
- **One line per cause.** The first failure is a line in the steps; the same cause again is on
  record only (`again: true`). One start that fails answers everyone waiting on it.
- **`keep: false`** is for a sender with another way (a routine opens a fresh task, a look lets the
  result go): it hears the throw and the words are let go. The partner's own `task_send` is so by default.

### What a Stop holds

A Stop is one act with three parts, each kept where it belongs.

- **The turn that runs then** ends (`interruptRequested`): from the Stop until that turn or its session is
  over, however either ends. Its card stops saying 在做 / Working.
- **The words given before it that the agent hasn't shown it read** are held, each marked by itself
  (`waits`): in line, in the session unread, or still at the door. What the person holds (D325) stays held.

- **What Ducter says by itself afterwards** (a watch, a wait that came true, a nudge, a CI note, a colleague's
  words in a chat thread) joins the held words while the hold stands (`stands`, on the Log). Otherwise something nobody
  asked for would start again what the person stopped.

It is over for the turn when the turn is. The hold ends only when somebody asks the task to run again: the
person's own words (in a chat thread too), what came of their tap on a card, the partner passing their words on (its
own idea is turned back, D1229), what they asked it to wait for after the Stop coming true, a retry, a
start somewhere else, or a move to another agent or computer. Then everything held is said in the order it was
given. Another model or effort (`/model`, `/effort`), a move of Ducter's own (another account, a stronger agent, a
sign-in) and a move that is refused end nothing. A Stop is
what the person wants, so it is on record whatever the task is doing: at work, waiting on something of its own, on
a review or on them, resting with nothing ahead, or on a computer that is away. The card says it was left stopped,
what is held if anything (`truth.held`), and offers Continue (D1229). A sender with another way (`offer`)
hears that the task was stopped, and has an answer for it: an Auto with a goal waits, and never opens a second task instead. Ducter's own stop (`own`: a time limit, a routine's budget) holds
the words given before it, not later ones.

| Meanwhile | What the Stop does to it |
|---|---|
| what the opening session was to hear first (the brief with its files, the record) | on the Log as a line that waits, before every word; said with the next ones, and never alone (D1229) |
| words at the door (the task still starting) | asked before the Stop: accepted and held. Asked after it: they end it, and take the held ones along |
| the held list | the end of a stopped turn never releases it, not even one that says it completed |
| the task's own waits, asked for before it | put away, each with the Stop's place. Only waits that would start this task (`wakesTask`, `waiters.ts`): a reminder to the person or a wait the partner is told of still comes; Continue, Resume or the person's next words bring back what isn't over, with a look at once (D1229) |
| a wait asked for in the same message as the Stop, or later | stands, and starts the task when it comes true: a Stop the partner makes keeps the place of the message that asked for it (D1229) |
| a question's countdown | rests, and shows none; the question stays open. It starts again whole when they go on (D1229) |
| finished work | it stays done or didn't work out. Its page says they left it stopped, how many things came in, and has Continue (D1229) |
| another Stop on its way | each is undone or made by itself. One that didn't get there releases nothing a later one covers |
| an ACP permission request | answered `cancelled`, as the protocol asks of a client; its card's question is over |
| the turn's end | is the Stop's end whatever outcome it names, or none. No nudge for a report follows |
| the turn's process dies first | nothing is resumed |
| words the agent or its session gives back | still held: the mark is on the word |
| a turn the agent starts by itself later | it runs (Ducter learns of it once it does) and owes no report. Cut off, it isn't taken up again: the next words open it, and say so (D1229) |
| Ducter's own ask (for a report, a background job's end) meeting a session that is gone | nothing is opened for it; a move does the same. With its session there, a job's end is held and no report is asked for |
| a session still opening, or a move under way | it opens there or not, and does nothing; what it was to hear goes with the next words |
| its computer is away | the Stop stands, since the door is at home. What runs there may go on until it is back, and the card says so (`held.away`); then its turn is stopped there, after a home restart too, unless they said to go on first (D1229) |
| the Stop fails on a turn that is running | undone whole, on the Log too; whoever pressed it hears so |
| the session is already gone | the Stop holds: there was nothing left to stop |
| Cancel | lets go of all of it: in line, unread in the session, at the door and held, each on record as not delivered |
| a home restart | the marks are on the Log, on each word; the card stopped saying 在做 / Working as the agent took the Stop, so its turn isn't taken up again. Nor is one whose card was still at work as the home went (D1229) |

In code this is `holdForStop` and `endHold` in `runner.ts`; every way to run again goes through `askedToRun`; everything else asks `sayable`. Whose words end a hold, and what of Ducter's own waits, is the door's (`turn-door.ts`, `work-engine.md` §6).

## Cross-axis invariants

1. Residency never changes attention, with three explicit exceptions (D52 adds the third):
   a device asleep for more than 2 minutes sets its working tasks to `blocked` with reason
   "设备睡着了 / device asleep", and they return to `working` on wake. The other two: a failure to
   provision becomes `failed` (D472: always with its `cant`, the reason and its fixes, on every path
   a never-started task fails by, and kept through On hand's snapshots; one start again at a time), and `offline` past its limit while `working` notifies M, which
   may hand off to another machine (→ `superseded`).
2. Waiting is free. `needs-you` and `blocked` windows park like any idle window. A human who
   answers hours later doesn't cost a running process.
3. A terminal attention state always leads residency to `archived`.
4. One writer per write set. The lease is held from `queued` to a resting or terminal state
   and taken again on reopen. If the lease is busy, the window stays `queued` with reason
   `lease`.
5. The card shows attention and the queue or block reason. Residency is visible only in the
   power view.
