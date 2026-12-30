# Auto (was 看守中 / Looking after): one object for work Ducter keeps on for the person

> **D890 (2026-12-07, built):** before a real round needs it, an Auto's **准备好了吗 / Ready
> check** walks its file read-only on each computer it would use and puts one card on its page:
> see [`auto-ready.md`](auto-ready.md).

> **D909 (2026-12-08):** an Auto is an ordinary Agent Skill that wakes itself
> ([`neo-corp-standard.md`](neo-corp-standard.md)); Ducter's runtime for it is [`auto.md`](auto.md) §0. The folder
> package (D864) and the layer of D846 (policy, records, the standing yes) are removed.


> **D831 (2026-12-04, designed, not built): the object is called Auto, in zh and en, and a team
> keeps each Auto's rules in one repository, changed from Ducter or from git. The name, the two-way
> mechanics, the CLI (`ducter auto plan | apply | pull | export`) and the team's method are in
> [`auto.md`](auto.md); its words replace §5's section name, life chip and End below.**

> **D511: accepted; phases 1–3 of §11 built 2026-11-24. D620 adds its doorbell (a secret URL
> that wakes a round now), built 2026-11-27. D650 (private research, 2026-11-27 §3.8) makes every Keep say a
> testable end, its rounds and age, end by itself, ask once when it stalls, and end on stop.
> D711 gives a Keep one owner of its cadence: a run is one round, never a second clock, and
> the page says 等你 once and folds the skips behind it.** The Keep store and the migration
> (`core/src/keeps.ts`, `protocol/src/keeps.ts`), On hand's 看守中 and each Keep's page on the web and the
> Mac (`apps/web/src/keep.tsx`, `apps/desktop/internal/views/keeps.go`), and the partner's `keep_make` /
> `keep_list` / `keep_change`. Phases 4–6 (goals and news as recorded judgments, the clay mark, live on
> hel) are in `todo.md`. Evidence and raters are in `research/221-standing-work.md`. The prototype is
> `apps/web/demo-standing-work.html` (shots `.shots/standing-work/`); the built screens' demo is
> `apps/web/demo-d511.ts` (shots `.shots/d511-built/`; D75: not in git).

### What is built (phases 1–3)

- **The store and the migration.** A Keep is a `keep` snapshot on stream `keep:<id>`, rebuilt on start.
  On every start (and whenever a `task_loop` or `routine` snapshot or `helpers.json` changes) every
  loop, every routine past its Go and every helper without a Keep gets one, with its life; their own
  records are never changed, so an older Ducter still reads them and nothing is lost. The first start
  marks what it carried over (`migratedAt`). A proposed or dismissed routine was never kept. Its rounds
  are read from the history its mechanism already wrote: a loop's wakes and reports (and the questions
  each round asked, from the channel), a routine's runs, a helper's mail and its tasks' reports.
  Tested from fixture copies of each older shape (`core/test/fixtures/keeps-old.ts`).
- **Life follows the mechanism**, and the person's gestures go to it: pause (until a time), resume, look
  now, stop. A helper paused holds its address closed and keeps the Keep paused (not stopped).
- **What waits for the person** is in 待你处理 once, naming the Keep; the sheet says the count.
- **Three scopes, three places (D540, D593, D1192).** What the person says about the work is one of three, and
  the partner's `keep_change` judges which (no phrase matching). **From now on** is `also`, and it is what a
  correction is unless said otherwise: added to the person's words (`said`), which every round goes by; a
  round under way hears it at once. **This round only** ("这轮先审 #551") is `also` with `once` (and `look_now` to
  start now), kept as `next`, taken at that round's wake into `now` (said again if the round's context is
  compacted) and gone at the next wake; a round under way hears it at once. **When it all ends** ("盯到 #10932 合并")
  is `until`; a round that finds it holds reports done, and that stops the Keep for good. A round's ask or a
  standing rule is never `until`.
- **Its words are rewritten by Ducter, never pasted by the person (D1221).** `keep_change words`
  puts in a file a task reported, read by code (the exact path, else the one marked for this Auto),
  or a piece of its words replaced. A task that only reads writes the new text to a file and names it in
  its report's evidence with `auto`; the partner puts it in that turn. Every change a partner makes to what an Auto is told, `also`,
  `until`, `speaks` and its name too, passes one gate (`auto-words.ts`): a cheap reading compares the
  words before and after with the person's own messages since they last said no, and names each line
  that lets the Auto do more. What they asked for in so many words goes in with one line said; what
  they didn't, and whatever can't be read, is one card that shows those lines whole under their
  headings, then the rest of the change, and its Go does it. Code may only turn a yes into an ask: only
  words they typed count, a yes to one question lets one thing through once, and what their own hand took
  out stays out until they ask again. A second change joins the card that waits, or the partner is told
  what waits. More often, more pieces a day, another agent or computer in a turn that isn't theirs is a
  card of its own. Words changed after the task
  began are never written over: it is handed them and merges again. The change is recorded with the
  words it replaced before anything waits, so 改回去 puts those back whole. **Nothing goes round the
  reading to save a tap.** Taking back the last change, by 改回去 or by naming the line, is read like any
  other change; the reading is given one fact, what that change was, by whom, and what else changed
  since, and for those lines only what the person said after it counts. When something of another kind
  changed since, 改回去 asks which they mean. Any change by their own hand ends an older yes, one letter
  or not. What they type on the card about how it runs counts for how it runs alone. A line taken off a
  waiting card puts back the line it stood in for; what is left is read and asked again, and nothing left
  closes the card. Whoever changes the
  words, a round under way or each piece a helper holds hears them whole.
- **Every round goes by the Keep first (D593, D1220).** A round's wake is one line naming the Keep (the transcript and
  the keeper read it as a wake), then **「{title}」现在的要求**: the list the session was given of what the person said that
  still holds, and what they said after it, over the brief and over the agent's own earlier notes and checkpoints (work
  the person doesn't ask for is not done any more), and this round's ask. The list itself, with the Keep's end, when it
  speaks and its limits (its words and limits also while it is paused and after it ended), is said once for as long as the session remembers it, and before anything else in a new one
  (`focus-window.md`, "Said once per memory"). Then the round's protocol and the person's clock, then the agent's own note from its last round, as
  its note, then what the person allowed without asking and, for a review Keep, the review requests the to-do
  sources saw. A fresh round's seed (D394)
  comes after the wake, so the agent's notes never sit above the person's words. Hel showed why: the agent's
  own note ("…100gle 分派、Backbone 生产部署及 Cloud 小时门禁") opened every wake for two days after the
  person said "only reviews". Rolling to a fresh session every N rounds was not added: D394 already starts
  each round fresh; what carried the old work was the state, now the Keep first.
- **An Auto made for work under way starts from what was said (D1192).** Its record is its task's: what they said
  before it was made counts as much as what is added to it, and what was added still holds for the task after the
  Auto ended. Its `said` keeps the brief the task opened with, dated when the task opened; the reading of its rounds
  (D1130) never says that brief back as something the person said since.
- **D598, work handed to a helper is held, or said as not taken.** A task on this home hands a helper work with
  `agent_message` to its name, or the partner with `keep_change` `hand`: either writes the arrival at the helper's
  address here (`bridge_msg` in, `local`, `fromTask`), never through Nowledge Mem and never behind a card (making the
  helper was the go). The person's own work opens the helper's task by code, with no partner turn (D1252, `handoff.md`
  §3). Any other wakes the partner at once, which opens the helper's task for it (`task_open` forMessage, the
  helper's words first in its brief, with the task that handed it) or joins the helper's task already on the same
  work; that is when the helper has it: the item is under 手上的事, its arrival a round, and the claim and later the
  outcome go into the task that handed it. Until then the partner's facts say handed, not taken, and it says
  交给了，等它接手, never that the helper is on it; after `HELPER_TAKE_MS` (10 minutes) with no task on it, the
  partner says so once and offers to run it directly. `also` on a helper reaches every piece of work it holds, at once.
- **D609, one hand-off record.** A hand-off is one `handoff` record in the Log (`protocol/src/handoff.ts`,
  `core/src/handoffs.ts`), keyed by sender + receiver + item ref: given → taken (only a claim by one of the receiver's
  tasks) → done | returned | declined, plus unclaimed after ten minutes, said once; a waiting one the person stops
  following becomes withdrawn, and the sender hears it once. Every door makes the same record —
  `open_pr`'s `hand_to`, `keep_change hand`, a task's `agent_message` to a helper, and Bridge mail to a helper in any
  Space — and a second hand-off of the same item joins the open record (its new words in `adds`), never a second one.
  A helper's task hands work back through `report_to_main` `handoff` (`returned`: it tried; `declined`: out of scope)
  with why; the outcome is said where it came from: into a task by `task_send`, to another agent in the Space its
  message came from (D595's route). Whether Bridge mail is work is read from our own outbox, never the thread: it is
  work unless it answers a question one of the helper's own tasks asked (`helperQuestions`); a reply under its claim
  or outcome is work (hel: mem#11393 came back under the babysitter's #11070 outcome). The records are checked by
  `core/test/handoff-d609.test.ts`, the partner's `handoff-d609-states.test.ts`, and hel's sequence replayed in
  `handoff-d609-replay.test.ts`. **The UI (D616):** the sending task's one line under its last report follows the
  record (交给…，等它接手 → 接手了 → its outcome or 不用 {helper} 跟了); the helper's page draws 手上的事 as one card,
  with a small section head inside it per state (等接手 with who gave it and when, 在做, 退回了, 没接; an empty
  group draws nothing). A waiting row has 让它现在接 (a fresh arrival wakes its round) and 不用跟了 (withdraws the
  record and says so back once); a row with a task keeps D602's actions. A hand-off arrival round never ends on the
  head's colon (`arrivalDid`). Both clients read the facts on the existing frames (`TaskCard.handoff`,
  `KeepPage.handoffs`); the web and Mac tests, the geometry at 390/1150, and `.shots/handoff/` cover them.
- **D628, one truth for a PR.** A hand-off about a PR settles when the PR merges or closes
  (`settled`, why merged/closed, never a reminder). A task whose work was that PR and whose only
  remaining waits are timers is done: its waits are cancelled, it leaves 等结果, and a wake it
  still gets says the hand-off is over. A wait that keeps re-arming the same words with nothing
  new backs off after six same-reason re-arms (30–45 min → hours), says so once to the person, and never polls
  for ever at the old pace.
- **D633, a finished Keep's task is done.** A loop's end or a wait's end is not a turn: with
  nothing running, the task's card says what is true (its report said done, or its PR merged/closed/let
  go → done; otherwise where it stood), and the partner's 别跑了 / the card's 结束任务 ends the task
  rather than only its loop. A Keep whose task finished is 已完成, never 已停止. Everything a Keep holds
  about an outside thing (a helper's item, a loop's PR, a routine's watch) settles from its true state in
  `core/src/holdings.ts`; the person hears one quiet line for the batch, never one per item.
- **D620, the doorbell.** A Keep that runs a round (a task in rounds or a routine) can be rung
  from outside by a secret URL (`/doorbell/<token>`): a CI job, a GitHub webhook, a cron on another
  server or a phone shortcut says "something changed, look now". The event is only a doorbell: its
  body is never read, kept or shown to the model; at most the caller's own `X-Ducter-About` header
  (60 printable characters) is kept on the round's line for the person, marked as the caller's words,
  never an instruction. Many rings within a minute are one round; a round under way absorbs them; a
  valid token is rate-limited (20 a minute); a wrong token and a path that doesn't exist are the same
  404, with the same work done. The token is a hash in `<dataDir>/doorbells.json` (0600), never the
  Log (a task can read the Log); a page reveals the plaintext once. Regenerate kills the old URL at
  once; Turn off closes it, and so does the Keep ending. A helper has none: its address is how work reaches it, so it has no round
  for a doorbell to start. The URL uses the address the home already has (its primary way, else the
  address the client reached it at); it opens no new tunnel. It is not a hand-off (D609): it carries
  no work and no owner, and a ring never asks for an outward act, so D61's floor is untouched.
- **D650 (private research, 2026-11-27 §3.8), its end is testable, read once.** A Keep's end is `{sentence, look}`
  or noEnd, read once from the person's words by the cheap model: an end Ducter can test with one read it
  can run itself (a PR merged or closed, an issue closed, a date passed). A standing rule (仅 Tide
  批量合并), a one-round ask (本轮先审 #551) and "until I stop" are not ends; a rule stays in the person's
  words (`said`), where every round reads it, and a failed or untestable reading says 没有说什么时候结束
  rather than guess. Every standing Keep without an end is re-read once at the first start, the old
  `until` texts included; the old snapshot stays in the Log. A date is checked by the clock; a PR or an
  issue by the home's own read, on the minute and whenever a holder already read it, so it ends the
  minute the sentence holds: the Keep is 已完成, its mechanism ends, and its task hears it once and
  finishes. **Nothing guessed ends unfinished work (D1225).** The reading tells three things
  apart. A day it is to stop on, whatever is left ("until Friday", "stop on Jan 3"), ends it, work or watch (`end.stops`). A day it
  should be ready by is kept as `end.due`: the partner hears it once, with the person's words and how far the work is, and the work goes
  on. A length of time is no date, and a day that only the brief or the set end holds beside it is somebody's arithmetic. A day
  ends at its end in the person's time zone, or at the time they said; one to be ready by is looked at as it begins. A routine's words are read with their
  days too, and with what was said to its rounds. An end set on a card, on its page or by the partner (`end.given`) stays there; a reading only adds
  how Ducter can test it, and one that names no stop ends nothing. A date read before Ducter asked this is read again before it counts.
  Three readings at once; one that fails changes nothing and is tried again after 10 minutes, then 20, 40, a day at most, and not while it is paused. An end
  counts only while the person has said nothing to the work since it was read (`end.seq`); else it is read again from all their
  words first, and a reading that fails ends nothing. It fires once (`end.spent`). The task is told whose reading the end is,
  and that newer words of the person win. Only somebody's own words bring a loop back after its end, never Ducter's line about it.
  Work that has a list of its own (`listed`) is left to that list. The head says the end, `第 N 轮` and `跑了 …`; a no-end Keep says 没有说什么时候结束.
  **It never asks whether to end** (D1141). A round is told to report done only when the whole of it is
  done, so a done report is read as that, once, by the one reading of D1214 (`self-repair.md`): what was asked,
  the last three reports, its pull requests and what the task itself still waits for. A plain *over* from it ends the work; an empty list of steps never does. *Over:* its rounds end, the task is done, its
  result was already relayed. *More:* the next round comes as before. *Standing* (asked for with no
  end): it goes on, and is not read again until its words change. No answer is *more*. A wake or
  someone's words since the report, or a question of its own still open, leave it going. Rounds with
  nothing new ask nothing: for something watched that is the good news, and work that isn't getting
  finished has its own card (D1114). Stop (别看了 /
  别跑了 / 结束看守) ends it, never pauses it; pause is only 暂停到…. A round stopped at the per-run
  cap is spend, never a failure and never a pause: one plain line on its task says it stopped at the
  cap and its next round runs as usual. A system pause (the month's budget) is an ask in words with
  its number, never a reason code. A review standing belongs only to
  a review Keep and only to its current round; a PR a task only reviewed is never its `owned` PR.
  D924: a review never lets go of a PR the task holds (its latest checkpoint `owns`,
  or a hand-off it took), and a later checkpoint that lists a PR in `owns` takes a review's let-go
  back; only the task's own let-go or the person's stays.
- **D1113, what it works toward.** Apart from its end, the same reading says what its rounds work toward
  (`end.work`), when they carry work on item after item; it needs no look. Either one makes its rounds work
  (D1067): they go on in one task, finish what is open before starting more, and never count a draft or a
  local commit as an end. It is read again when the words change. A round that changes files may send out
  what those words ask for (its branch, its pull request, a comment), and asks for the rest.
- **D1114, when that work isn't getting finished.** Every six finished rounds a model reads their reports:
  did anything reach the end the person asked for? If not, it says what holds it. After a card it isn't
  asked again for a day. One question of an Auto at a time.
- **D1175, a task kept going until something holds** (`until.ts`). The judge splits the person's condition once into its
  parts and marks each done, open or waiting on someone after every try, by what the person has said about the work
  and not the goal's sentence alone (D1192); a part closed is progress. The next try names
  the open part to do first, and after five that closed none says to stop polishing. When all that is left waits on
  others, no try is sent: the task says what it waits for and looks again after 30, 60, then every 120 minutes. The
  partner hears of a report that asks something of someone else, of a rest, and of ten tries that closed nothing. The
  task's own timer holds while a try is under way.
- **D1130, what it does about it.** The model reads the rules in force (its own, and those of the Auto it
  works for) and the person's own recent words, each with its time; the later one holds. Then, in this order:
  - *They already said it:* no card. Each round hears those words, with their time, until the next reading.
  - *It can't come true as written:* the card says why, with the rule that opens the way if there is one.
  - *They never said:* the card offers one rule (加上这条 / Add the rule, 先不改 / Not now). When it takes an
    older one's place the card shows both, and 换成这条 / Replace it replaces that sentence.
  - *It waits on something outside:* nothing is asked the first time.
  Twice in a row with nothing asked and nothing finished, or a wait that can never come with no rule to offer: the
  partner looks into it (D1182), never a card. It does what it or a task can, asks once for the one thing only the
  person can do, names the one cause in the Auto's own rules, or says nothing when it waits on others. Not again for
  three days. "Pause it?" is gone: asked 9 times, taken 0 (research/329).
  A rule joins the Auto's words only on their tap. A card is taken back when the rules change, or when a
  newer word of theirs settles it.
- **D1115, it goes on until nothing can move.** The clock restarts work that stopped; it never says when to
  stop. When a round of such work (`end.work`) reports done, the reading of D1214 says from its last reports whether
  a step is its own now. Reports that say the same with nothing new between them, and the person's words on how much a round does or when,
  leave it to the clock; so does their Stop. Then the next round starts at once in the same task. Otherwise the clock starts it, as it does
  after a question that holds everything, a round under 2 minutes, or on a rhythm counted from a round's end.
- **D1117, a question about one item stops only that item.** Such work may ask with `blocking: false`: the card
  waits for the person, the rounds go on with the rest and are told what still waits. `blocking: true` holds the rounds.
  A later round reports done with that question still open (D1119).
- **D1120, reviewed pull requests leave draft on their words.** Said about one Auto and named repositories, it is
  kept for exactly that. The task that finished the review asks with step `pr_ready`; code checks the hand-off, the
  reviewer, the present commit and holds, a model reads whether the review passed, and Ducter marks it with no card. A question may name merged PRs or the issue in passing: it is about the one named that is still a draft, and other questions in the same report go to the person as usual (D1123). One hand-off that names several PRs, each with its repository, covers each of them (D1125).
- **D931, a review Auto that keeps going.** (1) *Unread is attention, in time:* only a
  round that told or asked the person something counts (it asked, it reports every round, or the
  partner said something after it); it pauses when 3 such reports sit unseen for 72 h. Seen is a read
  in its conversation, a word written there (a chat app too), or opening its page or a round; Ducter's
  unread pause lifts by itself, in one line, once they are read. (2) *Its rounds are review tasks:* a
  routine Keep whose rounds review pull requests (`reviews` at keep_make / routine_propose, or the
  person's go to post reviews said on one of its rounds) opens each run with `needs.reviews`, so
  `review_report` and the audited post reach it; the run's scope names the kept go as the exception,
  never a bare "send nothing out". A go said on a round binds to the Keep's work, never that round;
  goes kept for single rounds before this are lifted on start. (3) *Paused by Ducter, it still holds
  its requests:* a review request where it reviews is held for it (no offer card); words on an older
  offer card that hand the reviewing over resume it. Paused by the person, it holds nothing.
- **D711, one owner of the cadence.** The mechanism a Keep runs on owns every wake: a
  routine's clock opens a fresh task each round, a task in rounds rests on the one timer Ducter
  keeps, a helper wakes on arrivals. A run is one round: its brief says Ducter's clock starts the
  next and never to arm a wait for it, and it ends by reporting its result as done (the whole thing
  done only with evidence). A bare timer a run arms for "the next round" is cancelled at once, and
  the round ends at that run's report (progress or blocked; a `needs_input` keeps the round open —
  the person's answer is this round's) or at its turn's end when it never reported. hel 0.1.117's
  hourly review Keep showed why: its run reported progress and armed its own 45-minute wait, the
  run task became a loop that woke itself (it kept reviewing and posting after the person's Go),
  and every hourly firing was recorded as 上一轮还在跑 — the work happened, the page said nothing
  ran, and two clocks owned one Keep. The page now tells the truth about both: a run waiting for
  the person says **等你：{要你定的事}** once on its round (never a skipped row per hour) — but when
  that ask is the one the page already shows in 待你处理, the round says only **问了你** and its
  **详情 ›** (or a tap on the row) finds that card (centred, deepening once) — and consecutive
  skipped firings with the same reason are one row, **跳过了 15 次：上一轮还在跑，昨天 18:51 到
  今天 9:22**, opened in place. A loop is never kept on a routine's run task (its old one is
  ended at the first start), so an upgraded home recovers by itself: the old run's next self-wake is
  a plain wake, its next report ends the round, and the next firing is fresh. Tests with the fake
  clock: `core/test/keep-round-cadence.test.ts`; the fold and the 等你 line on both clients
  (`apps/web/test/d550.test.ts`, `apps/desktop/internal/views/keepcadence_test.go`).
- **D1206, a round that stopped is no long round.** Resting at `blocked` with nothing running and nothing
  awaited, its facts go to the partner when the next one is due, not after three rhythms; and a round held
  back by a sign-in runs as soon as that sign-in is back.
- **D947, a round that runs long goes to the partner (D481 for routines).** A
  routine's run that stays at work is never skipped in silence: at a firing that would skip as
  上一轮还在跑, once its run has gone past its look budget (three rhythms, at least two hours; a
  condition routine's own `everyMs`), and then at most every six hours, its facts (when it began,
  its rhythm, its steps, what it waits on, its latest report) go to the partner as a `mend` of class
  `"round"` on the run's task stream, the same hand-over a long round of a task in rounds gets
  (`core/src/round-facts.ts`, shared by both). The skip is still said, and code never interrupts or
  fails the run by time: the partner judges (a nudge, a stop, a line to the person). A run waiting
  on the person (等你, or it asked) is theirs to answer and is never handed over.
  `core/test/routine-long-round.test.ts`.
- **Code reads facts only**: what woke a round, what it reported, whether it asked. A round is
  `told` only where a rule says so (a routine that reports every run). Goals and news are phase 4.
- **D519, the page polished to the bar.** The talk box is the conversation's composer (`ComposerBox` / `composerBox`,
  `design/ui.md`), with its sending state and one line once the partner has the words. A Keep in rounds is its one
  task, never an item: it holds the PRs that task keeps open, each named by the PR's own title, and its question is
  the Keep's. A round shows what happened in one line to the person, read once from its report by the cheap model
  and recorded (`keep_round`); the report stays behind 详情. Every wake is a round (the timer is written on the
  channel; a wake with no report is a silent round). The time column (`TimeCol`) is today's clock or the day alone;
  the rail gives each title two lines cut at a word's end, rows of one height, the open one the knob.
- **D533, changed in place.** Each rule in 怎么做 is itself the button (D592: the whole row, the drawn chevron at its name's right, never a lone 改) and opens its own control (`EditRow`
  with D536's `Field`, `NumberField`, `Seg` and D510's pickers; Mac `editRow`, `lineField`, `numberField`): a
  rhythm in minutes, a clock (every day or weekdays, a time), the goal in words, when it speaks as three
  choices, a helper's cap a day (1–30, `Helper.daily`, read by the partner's start-without-asking count; with none set, 10 for work from elsewhere and none for the person's own, D1252), where and
  who, the name in Bridge. A change applies at once with **撤销 / Undo** under the card, and stands among the
  rounds in words, **你把每 45 分钟一轮改成了每小时一轮** (`keep_edit`; an undone change leaves no line, changes
  within ten minutes are one line with the net change). **你的原话** is editable words (D592: the whole well is the button): saving them
  asks the cheap model once which rules they change, shown as a diff for one Go (**照这样改**), or **只改说的话**.
  One path: the page's `keep_change` frame and the partner's `keep_change` tool are `keeps.change(id, c, { by })`,
  checked in code (ranges, lengths, a field the Keep has; nothing in a change can touch D61). Once changed, every
  run of a routine is told its rules as they are now (`rulesFor`); a loop's round hears the whole Keep every
  time (above). D989 (issue #579): the routine's brief follows the Keep's words too —
  `Routines.rebrief` writes it (a file's words whole, by code; the person's or the partner's rewritten by the
  cheap model, else the new words themselves, never the stale brief), so `rulesFor` stops repeating the words as
  a 600-character clip once the brief carries them (`KeepBody.briefAt`; Keeps edited before keep the line), and a
  paused Keep's Look now hears its rules too. A change is said as what changed (D593 `cutEdit`: the part that differs, with a few characters
  around it, never both full texts: **你把…看板规则；不巡查100gle分派、部署或生产。改成了…看板规则；不部署或生产。**),
  and words added from now on as **你加了一句：…**.
- **D535, the way in and out.** The page lives only while On hand is shown (leaving On hand closes it; a deep
  link opens it straight); the way back is the header's breadcrumb **对话 / 任务 / {the Keep}** (‹ 任务
  beside the conversation and on a phone), never a link in the page or its rail, which is one list under the
  shared section head. `on-hand.md` "Navigation".
- **D715 (tapnow), a tap answers in the frame it lands in.** The page's actions (an item's
  不用跟了, a hand-off's 让它现在接 and 不用跟了, the Keep's 暂停 / 恢复 / 立即运行 / 结束看守, the receipt's
  撤销) go through one busy path on both clients (`actions.go`, web `acts.ts`): the tap's own id in the
  request, the pressed control busy at once, its siblings held, a second tap ignored; released by the
  outcome that echoes the id, the item leaving, one line of why, or 15 s with a gentle line. A dismiss
  (不用跟了) closes its ask at once and keeps the row busy until core answers. Core settles 结束任务 / 不用跟了
  and acks before the agent's session is dropped (the measured 1508 ms wait with a 1500 ms drop was that
  await; it is now 6 ms), so the row leaves when the person taps, not when the agent lets go. The same
  book carries every action frame a view sends (the guard fails one built outside it). Shots
  `.shots/tapnow/`; the record is D715 in `design/decisions.md`.
- **`keep_make`** makes one at once for times on the clock (a routine, `run: fresh`) or an address
  (a helper, `run: perItem`); a first look now is the model's call (a fare has a value today, a weekly
  report doesn't). D1043: the clock takes a rhythm as well as a time (`every: minutes` with `minutes`,
  and an optional `window {from, to}`: "every 30 minutes, 09:00–19:00"), and `computer` names where its
  rounds run (an unknown name is refused in words). The wake is how often it works; a report time is
  `speaks`, never the wake. Its answer carries the next round and where, and the partner's line says
  them back in one sentence (when the next round runs, how often after that, where it reports), so a
  wrong reading shows at once and is fixed with `keep_change` before it runs. Rounds that would act outward unasked still go through `routine_propose`'s Go.
  A Keep in rounds on one task (`run: same`) is still made by a task in rounds (D427): its brief says it
  repeats, its hand-over said it keeps going, or it re-armed its own timer after a wake. A task that
  re-arms a wait for something outside (its PR to merge) is a task waiting, 等结果, and never an Auto
  (D970, research/311); one made that way before is unmade on start, without a word.
  Its owner is the partner whose conversation made it (D631, #243): its receipt card, `[keeps]`
  line and `keep_list` are that partner's, and `keep_change` refuses another's in words. A start
  repairs an old Keep whose routine carries another partner, once, as `keep_owner_repaired`.
- **D829 (research/266 phase 1), its rules in a file in a repository** (D831 amends three parts, not built yet: talk and the page change a bound Auto at once and Ducter opens the pull request; a deleted file pauses; `auto: 1`, an open format other runtimes read too (`flow-repo/SPEC.md`), with an enforced `runs-on` and plain-English field names (`task`, `when`, `inbox`, `max-per-day`, `tells-you`, `never`, `accounts`) that replace the `keep/1` names below, which still read; see `auto.md`). A team's Keep (the PR
  babysitter) can follow a reviewed Markdown file, `keep/1` (`protocol/src/keep-spec.ts`): front matter for
  the rules (`title`, `run`, `keeper`, `until`, `speaks`, `limits`, `needs`; per-item `address`, `a-day`;
  same `every` or `watches`, `agent`, `where`; fresh `at` or `watches`, `agent`, `where`), the prose for the
  words every round hears first. Ducter reads it with its own strict reader: unknown fields, tabs,
  duplicates, anchors and out-of-range values are refused with their line, a secret is named in `needs`
  and never written. `ducter keep export <keep>` prints a Keep as its file (a helper's address, cap and
  brief included) and the file reads back equal; `ducter keep adopt <repo> <path> [<keep>]` shows the file
  and what following it changes and binds on one yes (`KeepBody.spec`, in the Log; nothing is written to
  the repository). Then the file is read one way (`core/src/keep-specs.ts`), at each wake and every 10
  minutes, through the home's `gh api`: the same blob does nothing; a change that only narrows applies
  through `keeps.change(by: "file")` with one line naming the commit; one that widens is one ask for the
  keeper's Go that only the person's own tap answers (D61); a file that doesn't read keeps the last good
  version running with one ask; a deleted file stops the Keep with one line; a read that fails changes
  nothing. On a bound Keep a rule said in talk or edited on the page is refused with where the rule lives,
  and the partner offers to draft the pull request; pause, resume, look now, this round only, a hand-off
  and the doorbell stay instant (D540). The page's first rule is the one fact **规则写在 / Rules live in**:
  the repository, the path and the commit, opening the file. Phase 2 (the plan as a comment on the spec PR,
  a commit status per held PR) and later are in `todo.md`.

## 0. The Auto page is who is on duty (D1153)

> **Built 2026-12-25** on the home, Mac, web and phone. Which sheets are Autos, the order and each row are decided
> once in `packages/protocol/src/auto-roster.ts` (the Mac's port `protocol/autoroster.go`, both on
> `fixtures/auto-roster.json`); the page is `apps/web/src/auto-roster.tsx` and `views/autoroster.go`.
> `KeepSheet.duty` is the home's word (`dutyOf` in `core/src/keeps.ts`): `standing`, or `following` for a loop with an end to
> reach; absent (an older home) reads as an Auto. One change from point 3, made on the real screen: the one fact stands
> directly under the name and what it last brought comes after it, because "the backup restores fine" read before "today's
> round failed" said the opposite of the truth. What it is for shows only when there is neither.

*Who:* the developer with a handful of standing jobs and a dozen pull requests being followed; the consumer with one
daily digest; the fresh user with none. *Felt before (the author, 2026-12-25):* 「看起来总感觉乱，不知道都在干啥」.
*Felt after:* "these seven work for me, this is what each brought me, nothing is wrong."

**Why nobody could tell what they do (read in the Log).** The page said 17. About seven were Autos: a daily digest, a weekly
maintenance, a release that starts when asked. The others were single tasks following one pull request until it merges,
kept in the same object (`from.kind: "loop"`). Ordered by the next look, the five-minute followers always stood
first and the Autos far below. Each card answered "when does it look, on which computer, with which agent" and never
"what is it for, what did it bring me". Every one had the same clock.

**On the Mac (D1154)** an Auto at rest wears its lantern, a paused one the same lantern dimmed; what needs the
person, went wrong or is at work wears D1152's own mark. The lines between rows run the sheet's
full width, and a time that is a return says so: **Back at 19:00**, **Back tomorrow 9:00** / **明天 9:00 回来**. The page stands beside 全部任务, so its
crumb is 对话 / Auto and Back goes to the conversation. The web's rows don't say "back" yet.

**The page answers four questions, in this order:** who is on duty; does one need me; what did it last bring me; when is it back.

1. **An Auto is a standing job: it outlives any one result.** It wakes on a clock, on a change, or on work handed to it, and
   goes on until the person says otherwise. **A task that follows one thing until it is done is that task, waiting.** It stands in
   Tasks alone, with its rhythm, pause and rounds on its own opened page, and is never counted as an Auto. The home decides which is which
   (one field on the sheet), from what it is made of and whether it ends by itself; clients only read it.
2. **An order that stays.** What needs the person first, then the ones on duty in the person's order (else by name), then paused, folded. Never by the next look.
3. **A row** follows D1152's budget. **Mark:** its state, from the one set. **Line 1:** its name, and on the right when it is back
   in the person's words (**明早 9:00 / tomorrow 9:00**, **有人交活时 / when work arrives**, **正在做 / at work**). **Line 2:** what it last brought, as a
   sentence, with when. Before a first result: what it is for. **At most one fact:** what waits for the person, or what is wrong with it.
4. **Never on the row:** the computer, the agent, "Looks every 15 minutes", the squares of past rounds, a raw answer
   (`state: OPEN`), the same clock on every one. They are on the Auto's own page.
5. **Health speaks only when it is bad,** in words: **昨天没跑成 / Yesterday's round failed**. All well is said once, in the sentence at the top.
6. **The top** is the partner's one sentence: **7 个 Auto 在岗，一切正常。/ 7 on duty, all well.** or what needs the person. Beside it
   **新 Auto / New Auto**: the page had no way to make one.
7. **Its place.** Past and Made for you look back; an Auto is now. The Auto page stands alone, reached from the sidebar's **Auto {n}**, without those two tabs.
8. **None yet:** one sentence on what an Auto can do for them and three examples to press, never an empty list.

## 1. The ask, and what is wrong today

On hel (0.1.31), On hand showed **你的帮手** with "Nowledge Mem PR Babysitter". Tapping it opened Settings ›
Agent 通信 (tooltip 在设置里看…). A second section, **一直在跑的**, held the review routine 「持续评审
nowledge-co，并处理 100gle 分给你的待办」 (每 45 分钟一轮, 下一轮 10:52, 9 个请求在等你). The author asked
for one abstraction for this kind of work, babysitters and routines alike, with a complete visual design and
flow, and said a jump to the mailbox or Bridge is wrong.

Today one idea, "keep doing this for me until …", is spread over five partial objects in three places:

| Today | Decided in | What it covers | Where it shows | What it lacks |
|---|---|---|---|---|
| Routine (例行) | D114, D245 | a time or a condition, each firing a run | Past tasks › Ongoing | an end goal, held items, a page |
| A task in rounds (a loop) | D394, D427, D429, D481 | one task resting on its own timer, kept by Ducter | On hand › 一直在跑的 (D498), Ongoing tab | event wakes, held items, a page of its own |
| `until` and waits | D113, D483, D496, D508 | a task's waits on CI, reviews, a PR's standing | 在等, a PR's line under its task | a person's goal across many wakes |
| Helper (帮手) | D494, D507 | mail at a Bridge address, a task per piece | On hand › 你的帮手, and Settings › Agent 通信 | its own page (it opens Settings), rounds, rules |
| Board app | D407, D410 | a routine writes a small app each round | Your apps | retired (D624): it was a second picture of the same state; its PR facts are on the Keep page, and an app the person already has stays theirs |

The person thinks one thing ("Ducter is minding this for me"); the product shows five, and the one tap that
should open it lands in Settings.

## 2. Who, and what they feel (User first)

| Who | The moment | Before | After (D36) | How it starts |
|---|---|---|---|---|
| **H**, the heavy multi-agent developer (the author) | His agents hand PRs to a babysitter; a review loop runs every 45 min; he checks between two other things | 不放心 and 找不到: the babysitter opens Settings, the loop sits in another section, its PRs scatter across 在做 / 在等 / 今天做完, a round's state is only in the latest message | 放心 at a glance (each kept thing one sheet, its light on, what waits for him in 待你处理); 好用 one tap into one page with its items, its rounds and its rules; 顺滑 change it by talking | He already has two: on upgrade they appear under **在照看的 / Looking after**, his helper's and his loop's state carried over, with the one first-time line |
| **C**, the consumer | "Keep an eye on the Dec 20 Tokyo fare; tell me under ¥2,000; stop when I book" | a chat promise with nothing to see; or an alarm app's "check" that only rings | 放心: a card that says when it looks, when it speaks and when it stops; 赏心悦目: a lantern lit; 惊喜: the first look done at once (¥2,340 now) | One sentence. The partner's reply and the card are the first meeting. No setup, no form |
| **F**, the fresh user | Has never heard of a loop or an agent | — | Meets it only by asking "remind me until …" or "watch this"; plain words, no new concept | The same one sentence; the card explains itself in its four lines |

The original intent holds for both kinds of user: a partner that reports to you and needs your attention only
when it truly matters (silent rounds, one line on a change, a question only when the person is needed), with
full control whenever you want it (one page with every round, every item, every rule, Pause and Stop).

## 3. First principles

Standing work is defined by one fact: **the person asked once, and Ducter must act again later, more than once
or until something holds, without being asked again.** Everything else is a parameter:

- *What brings it back* is a time, an arrival (mail at an address, a webhook, an account event), or a change
  in a fact it watches (a PR's CI, a fare). These differ in mechanism, not in what the person asked.
- *When it ends* is a goal ("until it can merge", "until I book"), the person's stop, or never.
- *What it holds* is zero, one or many items, each with its own standing (a PR, a fare, a to-do).
- *Who does each round* is Ducter's choice: the same task again (a loop), a fresh task (a routine), or a task
  per item (a helper).

So helpers, routines, loops and babysits are **one object seen with different parameters**. The person's
attention runs on that one object: one place, one page, one set of gestures. The mechanisms under it (waiters,
timers, Bridge, owned PR looks) stay as they are, as code (principle 16).

**Principle 21 splits the judging.** Code owns the facts and the invariants: a timer fired, mail arrived, a
check's answer changed, a PR merged, the budget is used, every wait ends. The model owns meaning: whether a
round's result is news the person wants, whether "the flight is booked" holds (it reads the booking email),
which task a message joins, whether the goal is met. The model records each judgment as structured data
(`goal: met` with its evidence; `news: true` with the line), and code enforces what follows (stop, say once).
No regex or threshold decides meaning.

## 4. The model: 看守中 / Looking after (code name `Keep`)

**One paragraph.** A *Keep* is something the person asked Ducter to look after over time. It holds the
person's own words; what wakes it (times, arrivals, watched facts); the goal that ends it, judged by the model
on facts; the items it holds, each with its standing and the task working on it; its rounds, one per wake,
each recording what woke it, what it did and whether it spoke; what waits for the person; its rules (when it
speaks, limits, where and who, what it may touch); and its life (on, paused, done because the goal was met,
stopped). Ducter keeps it, not the agent: a Keep outlives any task, session, harness, restart or upgrade, and
only the person or its goal ends it.

| Field | What it is | Who sets it | Who judges it |
|---|---|---|---|
| `said` | the person's words, verbatim (D427's brief words) | the person | — |
| `title` | a short name in the person's language (a helper keeps its own name) | the partner, renamable | — |
| `wakes[]` | each one of: `every` (a rhythm, D427), `at` (times, with the time zone, D114), `arrives` (mail to its address, a webhook, a To-do source item, an account fact; D494, D341), `changes` (a watched fact: a PR's CI or reviews, D483/D496; a page or a price: a check, D245) | the partner from the words; the person by talking | code fires it; a `changes` wake fires only when the fact changed |
| `until` | the goal in words (每个 PR 能合并; 你订了这一天的票), optional, per Keep or per item | the person's words | the model, after each round, on facts; recorded as `goal: met` with evidence |
| `items[]` | what it holds: a PR (D508's `TaskPR`), a fare, a to-do, a task; each with its standing, its task, its own until | rounds add and close them | code reads each item's facts; the model reads meaning |
| `rounds[]` | one per wake: when, what woke it, what it did in one line, items touched, `spoke`: silent / told / asked, its cost, the task it ran in | code records; the round's line is the model's | — |
| `asks[]` | decisions waiting for the person, each with a default (D61 for anything outward) | a round | the person |
| `rules` | `speaks` (when it speaks: on news the person asked for; asks only when needed; never "nothing new"), `limits` (a round's time, items a day: D494's 10; a month's spend), `where` and `who` (D510's defaults apply), `mayTouch` (D61), standing go's (D413) | defaults from the words; the person by talking | code enforces |
| `run` | how a round runs: `same` (one task across rounds, D394's fresh-session rule), `fresh` (a task per round, D114), `perItem` (a task per item, D494) | the partner | — |
| `address` | optional: its Bridge name, so other agents can hand it work (D494). A detail inside the Keep, never its home | made with it | — |
| `app` | optional: a small app it fills (D407); a second view of `items`, never a second state. No app is offered (D624); an existing one is left as it is | the person asks for one in words | — |
| `bell` | optional: its doorbell (D620), a secret URL off the home; the token is never on the Keep, only in the home's 0600 file | the person, or the partner asked in words | code (a ring wakes; a wrong token is a 404) |
| `life` | `on` (with `health`: on time, late, a computer asleep, out of allowance, D427/D429), `paused` (until a time or a resume), `done` (goal met, with evidence), `stopped` (by the person) | — | code, from the person's gesture or the recorded goal |

**One owner of the cadence (D711).** Whichever mechanism a Keep runs on owns its wakes: a
routine's clock starts each round as a fresh task; a task in rounds rests on the one timer Ducter
keeps; a helper's rounds come from arrivals. A run is one pass and ends by reporting its result as
done (or the whole thing done, with evidence); it never sets a wait of its own for "the next
round" — such a wait is cancelled and the round ends there, so one clock and one cadence stand. A
run left waiting for the person is said once as **等你：…** — only when its ask is not the one the
page already shows in 待你处理 (then the round says just 问了你, and its 详情 goes to that card); the
firings that skipped behind it fold into one row (**跳过了 n 次：上一轮还在跑**, from the first to
the last). The fold row is the shared work head, and that head ends at its chevron: no row draws a
rule after it.

**An inbox and its own times: one Auto, two wakes (D892).** "Take claims as they come, and
export last month's on the 1st" is one Keep. Its address takes each item handed in (`perItem`, as above),
and its `clock` (the routine under it, marked with the Keep, never a routine or a Keep of its own) wakes a
fresh round at its times with its own words (`does`: 导出上个月的记录) in the Auto's context. Each wake
has one owner of its cadence, so D711 holds for both. One card, one owner, one page: its rounds, items,
asks and next time are the one Keep's; pause, resume, Look now and stop act on both wakes. A file says it
as `inbox` and `when` together (`auto.md`).

**Life.** `on → paused → on`, `on → done` (the model recorded the goal as met; code stops every wake, keeps
the record), `on/paused → stopped` (the person). A round never ends a Keep (D427 holds: a round's done is the
round's). Nothing else ends it either: a crash, a lost wait, a restart or an upgrade brings the next round back.
A Keep with no goal and no news for 30 days gets one offer, never an interruption: **它这一个月都没找到要你看的，
还留着吗？ / It hasn't found anything for you in a month. Keep it?** (D114's review date, as D453's offer).

**Items carry their own end.** A babysitter has no end; each PR it holds ends at "can merge" (its line **能合并了，
等人合并**) and leaves at the merge or close for 今天做完 with the Keep's name among its where-facts (D507, D508).

### How existing objects map into it

| Existing | Becomes | Kept as mechanism |
|---|---|---|
| Routine (D114) | a Keep with `wakes: at/every`, `run: fresh`, no until | the scheduler, catch-up and retry rules (D245) |
| Task in rounds, loop (D394, D427, D429, D481) | a Keep with `wakes: every`, `run: same`; `task_loop` is migrated into it | the one-timer rule, the watchdog's facts to the partner, the move to an awake computer |
| Helper (D494, D507) | a Keep with `wakes: arrives (its address) + changes (its PRs)`, `run: perItem`; the helper's name is the Keep's title; D892: plus an `at` wake when it has its own times (`clock`, fresh rounds) | `helpers.json`'s address and Mem identity, now `address` on the Keep; its clock's routine |
| A babysit said in words ("盯到 #10932 能合并") | a Keep with one item and its until | D483/D496 looks |
| A task's own `until` and waits (D113, D483) | **unchanged**: inside one task, not standing work. A task with one PR open stays D508's row | — |
| Board app (D407) | **no longer offered** (D624): the Keep page carries its PR facts; an app the person already has is left as it is | `app_data` writes from the same model, for an app the person asked for |
| On hand's **一直在跑的** (D498) and **你的帮手** (D507) | one section, **看守中 / Looking after** | the rows' facts and lines |
| Past tasks › Ongoing tab (D285) | the same list, with ended Keeps under **已结束 / Ended** | its gestures |
| Settings › Agent 通信 › 你的帮手 (D494) | only the address row, a link back to the Keep's page | the connection |

**Not a Keep:** a one-off task (even a long one), a question put off (D382), a task's own wait. The test is
the first-principles one: will Ducter act again later without being asked?

## 5. Words (proposed for the glossary)

Raters read six names (research/221 §3). Totals were close; the blind reads decided it: **照看 / look after**
was read by all three as "tends it and follows through until it is settled", the true model (acts, holds,
has a goal). Its weakness, a 45-minute review read as a weaker fit, is covered by each Keep's own wake line.

D525 (the author on the built page: 「在照看」 reads as AI, not as a product's status): the labels name the state,
**看守中**, the way a Chinese product names an ongoing state (进行中, 评审中); 看守 alone is never a label (as a
noun it reads as a guard). 照看 stays the partner's verb in its own sentences, where research/221 read it best.
The other states are crisp: 已暂停, 已完成, 已停止, 已结束.

| Thing | zh | en |
|---|---|---|
| the section on On hand, the list in Past tasks | **Auto** (D831; was 看守中) | **Auto** (was Looking after) |
| the page's kicker | **{partner} 的 Auto** (D831; was {partner} 看守中) | **{partner}'s Auto** |
| the partner's acknowledgement | **好，我来照看：…** | **Done, I'll look after it: …** |
| life | **运行中 / 已暂停 / 已完成 / 已停止** (D831; was 看守中) | **On / Paused / Done / Stopped** |
| the page's parts | **你的原话 · 待你处理 · 手上的事 · 每一轮 · 怎么做** | **In your words · Waiting for you · What it holds · Rounds · How it runs** |
| its rules | **什么时候做 · 做到什么时候 · 什么时候告诉你 · 限制 · 在哪儿做、谁来做 · 别的 agent 怎么找到它** | **When it runs · Until · When it tells you · Limits · Where and who · How your agents find it** |
| a round's outcome | **没打扰你 / 告诉了你 / 问了你**; one under way **正在做** | **Kept quiet / Told you / Asked you**; **Working** |
| a run waiting for the person (D711) | **等你：{要你定的事}** | **Waiting for you: {what it asks}** |
| skipped firings folded (D711) | **跳过了 {n} 次：{why}，{from} 到 {to}** | **Skipped {n} times: {why}, {from} to {to}** |
| quiet rounds folded (D550) | **又看过 {n} 次，都没有变化，{from} 到 {to}** | **Looked {n} more times; nothing changed, {from} to {to}** |
| the wake line on a row | **随叫随到 · 下一轮 {time} · 明早 {time} · 这一轮正在做** | **On call · Next round {time} · Tomorrow {time} · Working on a round** |
| gestures | **暂停 ▾ · 恢复 · 立即运行 · 结束** (D592: last and apart, the destructive one; D831: was 结束看守) | **Pause ▾ · Resume · Run now · End** |
| change by talking | **想改什么，直接说：「…」** | **Say what to change: “…”** |
| the end | **做完了：{goal, met}。 / Done: {goal, met}.** | |
| ended, in Past tasks | **已结束** | **Ended** |

Retired as user-facing words once built: **一直在跑的 / Ongoing** (the section), **你的帮手 / Your helpers** (the
section; "helper" stays the word for a Keep with an address in Bridge's own rows), **例行 / Routine** as an object
name. "每 {n} 一轮 / A round every {n}" stays.

## 6. Where it lives

**Its own place, not Settings, not Bridge.** A Keep's home is its page; On hand shows it; Settings and Bridge
only link to it.

**The page is asked once and waited for.** A client asks the home for a page when it opens and again when
the sheet's own facts change (its items, asks, life, latest line, lines, next round), one ask at a time: an
ask is asked again only after its answer, a new socket, or 8 s without one. The pointer resting on an Auto's
row in the sidebar asks its page ahead (once a minute at most), so the click usually finds it there. Before
(2026-12-14), a missing page was asked every 1.5 s and the web asked on every change of the sheet; to a far
home (a second or more each way) the asks piled up and a first open waited for all of them.

### On hand, at a glance

Sections by attention, as D467: **待你处理, 在做, 在等, 看守中, 今天做完**. Each Keep is one clay sheet in **看守中**:

- its **lantern** (40; §8), lit while on, a beat when a round did something, dim when paused;
- its **title** (15/700) in the person's language;
- its **facts**, each its own element (D291): what it holds (**手上 3 个 PR**), what waits (**1 个在等你** in the
  needs-you ink), its rhythm (**每 45 分钟一轮**), its goal when short (**降到 ¥2,000 以下告诉你**);
- its **line**, the last change in one sentence (**上一轮 10:07：2 个有新提交已复审，7 个没变**; **今早 ¥2,340，比昨天低
  ¥120**); health when it isn't on time (D427's words) takes the line's place;
- at the right, **when it wakes next**: **随叫随到**, **下一轮 10:52**, **明早 8:00**, or **暂停了**;
- items that are tasks at work nest under it, set in by the mark's width (D507's shape): up to three, then
  **还有 {n} 个 ›**. A held item whose round is at work says what it is doing now (D988): its mark is
  the pebble at work (D498: a beat when a step lands, dim after 10 quiet minutes), the waiting dot while it
  rests on its own wait, or a quiet dot while its computer doesn't answer; under its title the newest of
  its checkpoint, report and wait reason, with the time; at the right **正在做 / 在等 / {computer} 没响应**
  (**Working / Waiting / {computer} isn't answering**; a narrow card says **没响应 / Not answering**). A
  report older than its latest checkpoint is never shown as now. While a held round moves or rests, the
  wake words say **这一轮正在做**; while it is away they say **这一轮在 {computer} 上，它没响应** (**这一轮没响应** on a
  narrow card), never **随叫随到** beside a row that says it isn't answering.

**What waits for the person is in 待你处理, once.** A Keep's ask is a row in 待你处理 with the Keep's name among its
where-facts; the Keep's sheet stays in its own section and says **1 个在等你**. It never jumps between sections
(D507 moved the helper's sheet to the head of 待你处理; a thing that moves is harder to find, and the ask is what
needs the person, not the whole Keep). Counted once: the ask is the needs-you item; the sheet's fact is a fact.

The partner's line at the head is unchanged; it may say **看守中的都按时** only when asked (silence is success).

### Its page

Tapping the sheet opens the Keep's page in the board's place (the rail beside it lists the other Keeps, as the
rail beside an opened task, D244). Wide (≥ 1120): a reading column and a side column of 320. Phone: one column,
the side column after the rounds.

1. **Head**: the lantern (64), **{name} 看守中**, the title (28/800), its life as chips (**看守中**, **1 个在等你**,
   **11 月 24 日 08:47 起**, **这周接了 3 个**) and, when it has a testable end, its end as one more chip — one
   line, clipped to the reading column with an ellipsis, the whole sentence on hover (D650's end; D715,
   tapnow: it used to run across 怎么做, whose 做到什么时候 says the whole sentence anyway).
2. **你的原话 / In your words**: the person's words, verbatim; editable (D533), the rules they change shown as a diff for one Go.
3. **待你处理 / Waiting for you**: its asks, answered in place (the same card as in 待你处理).
4. A picture only when the Keep has one number that moves toward its goal (the fare: one point a morning and
   the goal as a dashed line). Never a progress bar for work that has no measure (D498).
5. **手上的 / What it holds** (D519: a Keep in rounds holds the PRs its task keeps open, each named by its own title;
   the loop's task is never an item): each item with its standing (a PR: its phase, its CI, a draft when
   another phase won, the problems it names — a conflict, changes requested — and the head commit it was
   last read at, each its own element; D508's words), **打开 PR ›**, and its task one tap away. D602: an item is released when its task
   ends (done with no PR going on, or dropped) or when its task lets the PR go (`let_go`: a duplicate, not needed;
   or the person's 结束任务); while its task still works, a let-go PR reads **重复草稿，可关** or **不再跟了，可关**,
   never the CI it no longer waits on. Each item has **不用跟了 / Stop following** (on this page, asked in place; from a
   quiet ⋯ on the sheet): a finished task lets its PR go, one still at work is put down with it.
6. **每一轮 / Rounds**: newest first; each round its time in the time column (today the clock, else the day alone),
   what woke it (D560, a sentence: **#11030 有新提交** from its wait's command, a condition as it stands **PR #11070 推上回应评审的新提交**, **Codex 交过来一个活**, **按计划（每 45 分钟一轮）**), what happened in one line
   to the person (D519: the cheap model's reading of the report, recorded once; never the report's words to Ducter),
   and **没打扰你 / 告诉了你 / 问了你**; **详情 / Details** shows the report as written and the way to its task. A run
   waiting for the person says **等你：{要你定的事}** once, in the needs-you ink, with its round (D711) — unless
   that ask is the one already shown in 待你处理 above: then the round says only **问了你**, and its **详情 ›** (or a
   tap on the row) scrolls to that card and deepens it once. Consecutive rounds that were skipped for the same reason
   are one row, **跳过了 15 次：上一轮还在跑，昨天 18:51 到今天 9:22** (D711), opened in place, never one row an
   hour; the fold row is the shared work head and ends at its chevron. D550:
   every run of two or more quiet rounds, anywhere in the list, is one row, the work head the opened task folds them
   with (D544): **又看过 3 次，都没有变化，20:55 到 22:25**; a click opens its rounds in place under it. Quiet is the
   round's structured outcome only (protocol `quietRound`, the Mac's `keepRoundQuiet`): its rhythm woke it, it ended
   done, said nothing and changed nothing (no `review_report` marked a PR changed: the round's `changed`). The newest
   round, one under way, a lone quiet round and any round that spoke, asked, changed, failed or is a change (D533)
   stand as they are. Every wake is a round, reported or not.
7. **Change by talking**: the conversation's composer under the rounds (D519), its placeholder an example from this Keep
   (**想改什么，直接说：「ducter 仓库的 PR 也接」**). What is typed goes to the partner with the Keep attached; the
   partner changes it with one tool (`keep_change`) and says the change in one line. While the home takes the words
   the send stays pressed in; then the box empties and one line says **{partner} 收到了，改好会在对话里说一声。**
8. **怎么做 / How it runs** (the side column; each rule changed in place with **改**, D533): when it wakes, until, when it speaks, limits, where and who, and
   for a Keep with an address **别的 agent 怎么找到它** (its Mem name, D604 **在这些 Space 收信：{the Spaces}**, and **已连上**; the Bridge details one more tap
   in, never the page's subject), and for a Keep that runs a round **门铃 / Doorbell** (D620): off at first; on, the URL shown once with Copy and
   a curl example, one quiet foot with **换一个地址 / Make a new URL** and **关掉门铃 / Turn it off** (quiet danger), and **好了 / Done** as the one primary that folds it; and for a helper **群 / Chat groups** (D893, `channels.md` §18.2): 「#报销」里的人可以直接交给它 with 群里交来 {n} 个 as its own quieter line, opened **让群里的人直接交给它… / Take requests from a group…**: find a Slack channel, pick, **连上 / Connect**; one connected here is removed with **移除** that asks in place. At its foot **暂停 ▾** (暂停 1 小时, 暂停到明天早上, 暂停一周, 一直暂停，直到我恢复), **立即运行**, and last and apart **结束看守** (D592; in the
   failed ink, asks once).

### Phone and Mac

- **Phone** (390): On hand's sheets stack, the right-edge time moves under the line; the page is one column;
  the composer stays pinned above the keyboard; Pause and Stop sit at the foot of How it runs. The lantern art
  is the same file at 2x.
- **Mac**: On hand's section as on the wide web; the page opens in the main window's board area with the rail;
  the menu bar's count includes a Keep's ask like any ask. ⌘K finds a Keep by its title or an item's number.
- **Widget, Watch** (later): a Keep is the natural unit for a glance; out of scope here.

## 7. The flows

### Made from one sentence (C, F, H)

1. The person says it in the conversation.
2. The partner reads the words into a Keep (`keep_make`: said, title, wakes, until, speaks, where), the model
   judging meaning (principle 21), and makes it at once: making it is reading and drafting, not an outward act.
   Anything outward still waits for a Go per round (D61).
3. The first round runs now when it can (a look at the fare; for a helper, the address is registered).
4. The reply is one sentence, then the **Keep's card** in the conversation (the first-made moment):
   the lantern lighting up once (1.6 s; none under Reduce Motion), **看守中** and its title, four lines
   (**什么时候 · 出声 · 到什么时候 · 在哪儿**, each its own row), the first round's result in the done ink
   (**第一次：现在 ¥2,340，还没到 ¥2,000**), and **打开 · 改一下 · 撤销**.
5. The first time ever, one line under it in the partner's words (D451's pattern): **它在任务的「看守中」里，
   一直亮着灯。平时不出声，有变化才说一句，要你定的时候才问你。**

D114's proposal card with a Go before activation is superseded for Keeps whose rounds only read and draft:
the card is a receipt with Undo, which is smoother and as safe. A Keep whose rounds would act outward without
asking (a standing go, D413) still asks once, with the act named.

### Made from a repeating task (H)

A task that rests on its own wait after a wake (D427's rule) **is** a Keep from that moment: no offer, no
question. The first time, the conversation's one line says where it went. Its task stays its round's body
(`run: same`).
Its timer rounds stay quiet while the task waits on a person (a card open, an Auto run's unanswered ask
in its thread): the answer wakes it, and a safety round comes after 30, 60, then every 120 min
(D982, `past.md`). Rounds that wait on a machine keep their rhythm.

### Made from a helper (H)

"Make a babysitter in Bridge that my agents hand PRs to" makes a Keep with an address. The address is a
detail of the Keep; the partner's ready line (D507) becomes the card's **Nowledge Mem 里登记好了，你的 agent 现在就
能找到它**. Settings › Agent 通信 lists the address with **打开** to the Keep's page.

### How it reports

- **A silent round** writes its round (the page's folded line) and beats the lantern once. No message, no push.
- **A change the person asked to hear** ("降到 2000 以下告诉我"; "能合并了说一声"): one line in the conversation
  as the partner, folded into the living message while unread (principle 7), and the sheet's line.
- **A change the person didn't ask about** (a new review request, a fare a little lower): the sheet's line
  only. The model judges which is which from the Keep's `speaks` (principle 21); code only enforces "at most
  one line a round".
- **Something needs the person**: one ask in 待你处理 with its default (D394's one card per round for drafts).
- **It can't keep time** (a computer asleep, out of allowance): D427/D429's health line and its one fix.
- **Places worth the person's own visit** (D830; a routine that finds threads to join, papers to read,
  mentions to answer): the run puts them in `report_to_main`'s `picks`; code drops the ones an earlier run of
  the same routine already picked, ranks them (fit, then freshness, then heat) and keeps five unless the brief
  asked for more; the partner's line is about the report and the picks stand under it (`connectors.md` §18.8,
  "Picks"). Never what was read; a draft is copy only.

### A gap after each round, and a rest after a report (D1054)

- **"一轮做完隔 30 分钟开下一轮"** is a wake of its own: counted from the end of the last round, never while
  one runs, however long it takes or waits on the person. Its words are 每轮结束隔 30 分钟 / 30 min after each
  round ends. A report time said beside it ("每天 8 点报告") is when it speaks, never its wake.
- **"报告后等我回「继续」"** is the Auto's own rest: the round that wrote the report rests it (`keep_rest`), Tasks
  shows it waiting for the person (报告发了，等你说继续 / It reported; waiting for you to say go on), and no
  round opens meanwhile. Their go-ahead resumes it and its next round starts at once.

### How it ends

- **Goal met**: the round that sees it records `goal: met` with its evidence; the Keep says one line,
  **做完了：你订了 12 月 20 日的票（东航，¥2,180）。**, its lantern goes out with a tick, it stays a day under 今天做完,
  then lives under 已结束 in Past tasks with every round.
- **Stopped** (shown **已结束**): **结束看守** (asks once: **结束后不再开始新的一轮，正在做的会做完。**), or "别看了" through the partner.
  An address is closed (Mem tells senders), held items' tasks finish their turn.
- **Paused** is not an end: its wakes are held, its items' tasks rest, the time it resumes is shown.

## 8. Visual concept: the lantern

The metaphor process (AGENTS.md) ran in research/221 §4: eight candidates including "no metaphor", a mapping
table with false implications, the rubric, three haiku raters (an LLM proxy for the three users).

| Mark | Mean of 25 | Blind read |
|---|---|---|
| **B. A clay lantern** | **19.3** | "a status light: on, idle, finished" (3 of 3) |
| E. A track with a pebble going round | 18.3 | "a repeating routine with laps" (3 of 3) |
| F. A fence ring with a gate | 16.7 | "a queue; items leave through the gate" |
| D. A pot with a sprout | 16.0 | "a habit tracker" |
| H. Ducter on a bench with a telescope | 15.3 | "the app's mascot; decoration" |
| A. A pebble with the repeat sign (no metaphor) | 13.3 | "a repeat setting, a cron job" |
| G. A kettle on a low flame | 13.3 | "a timer that whistles" |
| C. A string on a finger | 9.3 | "a one-off reminder" |

**The lantern** (decided, D1185). Rated again with real clay renders (nine naive reads, six ratings, models as
readers): 37.0 of 50 against 26.8 for the track and 26 for the repeat sign, first in five of six. Why it fits
beyond the scores: a light left on is the oldest picture of someone looking after something while you are
away (留一盏灯); it says nothing about time, so an arrival-driven helper and a 45-minute loop read the same;
its states map without a legend.

| State | The lantern |
|---|---|
| on | lit |
| a round running | the flame stirs and the glass brightens; still under reduced motion |
| paused | dim, the flame faint |
| stopped | out |
| ended well | out, with the tick |
| needs you, trouble | not the lantern's to say: the needs-you and failed marks stand in its place |

False ideas named by the readers, and what was done: "dark means broken" (an ended one always carries the tick
or its word), "a light means online" (the words carry health), "a drop of oil" (the flame has two tongues). The
Auto place's own mark goes out when no Auto is on.

Art: `design/art/assets/alpha/auto_lamp.png` (its prompt beside it in `prompts/`), split into body, glass glow and
flame by `design/art/assets/tools/lamp-layers.py`, so the states and the motion are drawn from one render.

## 9. The prototype

`apps/web/demo-standing-work.html`, a static page over the web client's tokens (`static/app.css`), no core.
Views: `view=onhand` (On hand at a glance with the babysitter, the review loop and the flight among the
author's ordinary work), `view=page&keep=babysitter|review|flight` (the opened page), `view=made&keep=flight|
babysitter` (the first-made moment); `lang=zh|en`, `theme=light|dark`. Data: hel's babysitter in D507's busy
shape (#11030 fixing lint, #10932 asking for /test, #10847 can merge, hawkingrei approved), the 45-minute review
loop (9 requests, 2 drafts), and a consumer's fare watch (illustrative fares). Shots in `.shots/standing-work/`:
every view at 1400 and 390, zh and en, light and dark, plus the three marks side by side.

## 10. Open questions (each with its default)

1. **Make at once, or a Go first?** Default: at once with Undo for Keeps that only read and draft (§7).
2. **Does a Keep's ask stay in 待你处理 or move the sheet?** Default: the ask in 待你处理, the sheet stays (§6).
3. **One Keep or two for work handed in and a time of its own?** Decided (D892): one Keep, two
   wakes, as the person said it (§4).
4. **The lantern or the track?** Default: the lantern, after the rendered-image round (§8).
5. **The section's name**: 看守中 / Looking after (D525; was 在照看的). Alternative: keep 一直在跑的 / Ongoing (no relearning; read as
   "never ends, always busy").

## 11. Build plan, in phases

1. **The model and its store** (core, protocol): `Keep` and `KeepRound` on the Log; `keeps.ts` builds them from
   today's `task_loop`, `helpers.json` and routines (a migration with no loss: every loop, helper and routine on
   hel becomes a Keep with its history); `OnHand.keeps` replaces `OnHand.helpers` and the card's `rounds`.
   Fakes: hel's loop and babysitter replayed.
2. **On hand and the page** (web and Mac): the section, the sheet, the page with its five parts and How it
   runs; Settings › Agent 通信 links to the page; Past tasks › Ongoing becomes 看守中 / 已结束. Shots against a
   demo core.
3. **The partner's verbs** (`keep_make`, `keep_change`, `keep_list` replacing `routine_list`/`routine_change`
   and the `helper` tool's make; one `say` line each, D429): persona rule, eval scenarios for the three users
   and a fresh haiku run (D175).
4. **Goals and speaking judged by the model**: `goal: met` with evidence and `news` per round, recorded by the
   round's report; code stops and says once. World puzzles: the PR that merges, the booking email, a fare at
   the line.
5. **The lantern as clay art**, rated with the track; motion (the beat, the lighting up); the phone's widget.
6. **Live on hel**: the babysitter and the review loop migrated, a week read for silent-round rates and asks.
