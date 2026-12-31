# Focus Windows: Handoff, Report, Checkpoint, Body

> Design note for principles 9, 11–14 · States: `focus-window-states.md` · Evidence:
> `research/07`; (private research, 2026-11-08) on delegation and handoff.

## Brief: the push (principle 11)

**Two voices, never mixed (D1198, `protocol/src/marked-note.ts`, `partner/src/own-words.ts`).** Whatever the partner
opens a task with or sends it is one text with its parts marked:

| Part | Who writes it | What it is |
|---|---|---|
| `<user-words at="…">` | code, from the Log | The person's words of this turn, whole and as said, with the lines they answered or quoted. `earlier`: a message from before that these rest on, which the partner names by its first words and code finds. `tap`: the card's question and what they pressed |
| `<came-in>` | code | What came along and is somebody else's: a forward, a share. Data, never the person's words |
| `<partner-note>` | the partner | What it knows that the words don't say and the task can't see (`task_open`'s `facts`, a list and usually empty; `task_send`'s `text`): a path, what was settled, which part is this task's. Its first line says it is the partner's |
| after them | code | What a helper's rules, words typed into the task it carries on (D1181) and the asks to tick off add |

- A note never holds the words retold, nor a limit, ban or step the person didn't give. One that slips in is read as the
  partner's suggestion, and nothing in a note is ever the person's permission.
- No facts to add: no note. Words with nothing beside them are the usual brief.
- Two replies read together, or one message quoting two tasks: each task gets what was said on its own words.
- The words go to a task once a turn; a second send in the same turn is a note alone. A start no message has comes back to
  the partner as not passed on, never guessed.
- No text inside can open or close a mark, so a note, a mail or a page can't write words of the person's.
- A hand-off from an agent or a helper, with no words of the person's in the turn, is as before (D609).
- Every reader takes the voices apart: the record of what holds (D1192), the fresh look, over-asking, past tasks, the
  opened task, a move and a restart.

**What memory brought in (D617, D590's leftover).** When Ducter's own recall fills a task's
first turn with `<what_i_know>` (no Nowledge Mem plugin there, D168), the runner also records what it
gave the task: each memory's id, its one-line title, its Space and whether it is one of the person's
stated preferences or a search hit, never its text again. The opened task shows one muted line under
the brief card, **带进来 {n} 条记忆 / Brought {n} memories**, unfolding into the titles; each opens
Settings › 记忆 on that memory (Mem has no per-memory deep link), and **修正这条记忆 / Correct this memory**
fixes it in place: the row becomes the 想起了 card's editor (D708), the words go back to Nowledge Mem,
which retires the old memory, and the row reads the new words with **你改过 / You fixed it** (D895).
Nothing shows
when nothing was brought in.

The brief gets no skills list, because windows inherit the user's harness config
(principle 17).

The runner's frame around the brief also names **the language the user reads reports in**
(`task_open.language`: the Partner-page setting, else the user's words that turn, else their
last message). The task writes its summary, questions and evidence labels in it, whatever
language the code or tool output is in; those labels show on On hand as they are (D125).

**What it may do without asking (D499).** The frame also lists the steps the person already
allowed this task (`goesBrief`: a kept 不用问我的 for this task, or for its repo's owner, in their
words): rerunning its PR's checks (`ci_rerun`, a `/test` comment or `gh run rerun`), commenting on
its PR (`pr_comment`), pushing its own branch (`branch_push`, never the base or a protected branch,
never a delete or a merge), commenting on the issues it works on (`issue_comment`). The task does
these without a `needs_input`, says them in its report, and still asks for everything else that
reaches other people. A go kept mid-task reaches it with the first answer given under it.

**An ask already answered (D499).** A task may still ask about such a step (an older session, a
brief from before the go). The partner sees the ask's id and what the person allowed under the
report (`its card: ask d_…`, `the user already allowed, without asking: …`) and judges whether the
question is that step; if it is, `without_asking` `answer` (with their words when nothing is kept
yet: kept for that task first). Code checks the invariants (`core.answerFor`, `plainAsk`): a task's
open plain question, no card of its own kind (a payment, a checkout, a key, a sign-in, a fill, a tap
on a phone or computer, a lent phone, where it runs, a message to another agent, a call), nothing
another AI still flags in what it sends, no delete (D340), a task step, and a kept go covering it
(`standing.covers`). Then the ask resolves Go `by: "said"` (`said`, `action`, `standing`); the task
hears **Go** with the words and that the step needs no question from now on; the card reads
**按你说过的，没再问你 / Went ahead, as you said**; Done for you lists it with the words; no partner
turn wakes on it. The person's words are only theirs: their messages, card replies, words typed to a
task, never a report's or another agent's. Merging stays the person's (their Merge, or a card).

**What the person typed into another task comes too (D1181, `partner/src/carried-words.ts`).** When a task
`replaces` one, or its brief names one, code adds the lines the person typed there or had passed on to it (D1198), word for word, that task's last
report when it is the one replaced, and where to read the rest (`log_read`). Only the person's lines are marked as
theirs. The partner writes what changes now, never a retelling.

### What Ducter adds to a task's start (D907)

A task's window is for its work. What Ducter itself puts in front of every task (not the
partner's brief, not the harness's own prompt, not the person's own setup) is measured from the
real code and held under a ceiling, as the partner's tool list is (`tool-budget.test.ts`):

- **Instructions:** `taskBrief` appended to the harness's own (`--append-system-prompt` or its
  equivalent), after `withBrowser` and `adaptSpec`; Codex adds its Computer Use rules
  (`codexComputerBrief`) to every task outside a browser place. pi's project files and Codex's or
  Claude Code's skill listings are the person's own and not counted. Every agent a task can run on
  is measured (D917), with its runtime's own refusals as the runner passes them: an
  agent with no prompt channel takes the same brief at the head of its first message ("They ride
  in"), which is sent once, not on each resume.
- **Task tools:** the `tools/list` a task gets from Ducter's MCP endpoint (names, descriptions,
  schemas): `report_to_main`, `wait_for`, `wait_cancel`, `checkpoint`, `log_search`, `log_read`, `ask_for_key`,
  `sign_in_with_code`, `memory_search`. Under Claude Code, Ducter also *removes* nine built-ins
  (`DISALLOWED`).
- **First turn:** `kickoff`, with Ducter's own memory block at its cap (`<what_i_know>`, 4 notes,
  `KNOWN_MAX`) where the Mem plugin is absent, or at most three of the person's other tools'
  memories by title (`othersTurn`) where it is on. The plugin's own Context Bundle is Mem's, not
  counted here.
- **Mem context (D417):** where Mem's plugin can't load in a session (Antigravity, Cursor:
  harness-facts `memSteps`), Ducter reads the Context Bundle itself and puts it at the head of the
  first message, clipped at `CONTEXT_MAX` (32,000 chars). Counted at that cap: the real bundle is
  the person's own size, usually smaller.
- Ducter carries **no skills** by default: only one the person picked with `/` from another
  computer (#386, capped at `SKILL_CARRY_MAX`).

Today (2026-12-08; a repo task on the home, Chinese, a time zone, the larger of the two memory
modes; chars, estimated tokens in brackets: chars / 4, a CJK character one):

| Harness | Instructions | They ride in | Task tools (tools/list) | First turn | Mem context (D417, at its cap) | Total |
|---|---|---|---|---|---|---|
| claude-code | 12.2K (3.1K) | system prompt | 17.1K (4.3K) | 1.8K (0.4K) | 0 | 31.2K (7.8K) |
| codex | 12.9K (3.2K) | system prompt | 17.1K (4.3K) | 1.8K (0.4K) | 0 | 31.9K (8.0K) |
| pi | 12.2K (3.1K) | system prompt | 17.1K (4.3K) | 1.8K (0.4K) | 0 | 31.2K (7.8K) |
| deepseek-harness | 12.2K (3.1K) | first message | 17.1K (4.3K) | 1.8K (0.4K) | 0 | 31.2K (7.8K) |
| antigravity | 12.3K (3.1K) | system prompt | 17.1K (4.3K) | 1.8K (0.4K) | 32.2K (8.0K) | 63.4K (15.9K) |
| cursor | 12.3K (3.1K) | first message | 17.1K (4.3K) | 1.8K (0.4K) | 32.2K (8.0K) | 63.4K (15.9K) |
| devin | 12.2K (3.1K) | first message | 17.1K (4.3K) | 1.8K (0.4K) | 0 | 31.2K (7.8K) |
| kimi | 12.2K (3.1K) | system prompt | 17.1K (4.3K) | 1.8K (0.4K) | 0 | 31.2K (7.8K) |
| opencode | 12.2K (3.1K) | system prompt | 17.1K (4.3K) | 1.8K (0.4K) | 0 | 31.2K (7.8K) |
| dim | 12.2K (3.1K) | first message | 17.1K (4.3K) | 1.8K (0.4K) | 0 | 31.2K (7.8K) |
| bub | 12.2K (3.1K) | system prompt | 17.1K (4.3K) | 1.8K (0.4K) | 0 | 31.2K (7.8K) |

| Section only some tasks get | Adds |
|---|---|
| memory section (Ducter's own memory) | 0.9K (0.2K) |
| memory section (Mem plugin) | 1.1K (0.3K) |
| Mem context bundle note (memSteps) | 0.3K (0.1K) |
| goes (one kept go, pr_open) | 1.0K (0.3K) |
| untrusted (one source) | 1.0K (0.3K) |
| agents (Bridge relayed): brief section | 1.7K (0.4K) |
| agents (Bridge relayed): agent_message tool | 0.9K (0.2K) |
| doc (a document to send) | 1.9K (0.5K) |
| phone | 6.0K (1.5K) |
| apps (Use the computer) | 2.0K (0.5K) |
| a picture, not the user's turn (phone or apps) | 0.7K (0.2K) |
| frugal (free key) | 0.5K (0.1K) |

About 6.4K tokens of a 200K task window (`taskWindows`), 3% of it, before the brief. The largest
parts: the brief's "How you report" section (6.3K chars), `report_to_main` (4.7K) and `wait_for`
(4.6K). The frame is above focus-window's 2K-token target for the brief alone; the target is for
the partner's words, the frame is Ducter's. On Antigravity and Cursor, Ducter's Mem steps can add
up to 8K tokens more, more than the rest together: a full bundle takes a task there to about 14.5K
tokens, 7% of the window (a smaller cap waits on the real bundles' sizes, `todo.md`).

**The rule.** `packages/partner/test/task-startup-budget.test.ts` renders all of it per harness
(`startup-context.ts`) and fails when any line (each harness's instructions, tools, first turn, Mem
context and total, and each optional section) passes its ceiling, today's size + ~10%, naming what grew and
each tool's size. Growing is fine with a reason written next to the ceiling; this table moves in
the same change (`bun scripts/task-context.ts` prints it).

**Trimmed.** The brief's `show` bullet repeated `report_to_main.show`'s description almost word for
word (568 chars beside 539): it now points at the field and keeps only what the field doesn't say
(where an image tool saves a picture, the user's own pictures need no showing back), -0.32K.

**Where it could shrink next** (each changes what a task reads; in `todo.md` with its trigger):
`report_to_main`'s fields few tasks use, listed per task (`picks` + `picks_asked` 0.64K, `handoff`
0.54K, `asks` 0.32K, `let_go` 0.32K); Codex's Computer Use rules (0.70K) only with `needs.app` or
`needs.browse`; `wait_for`'s examples (4.6K, the largest tool) shrunk as D479 did for `keep_going`.

## Pull tools

Windows get the same `log.search` / `log.read` tools as the main AI. Scope: the persona's
channel, sibling windows, and memory. A window that is missing context fetches it itself
instead of asking the main AI.

As built (`packages/core/src/tools.ts`): a task's `log_search` / `log_read` reach its own
stream, its persona's `channel` events and that persona's other tasks; any other stream is
refused with one line. A browser task reaches only its own stream (D62). The partner's tools
read the whole Log.

## Before spawning

- **Dedupe on the work key** (PR, branch, artifact, thread). If a window already holds that
  key, reopen it or send it a follow-up instead of spawning.
- **Forks.** Fork only window→window, on the same harness. The main AI's channel is never
  forked into a long job.
- **Verifiers** always start from a clean context.
- **Depth cap.** Delegation is capped in depth and must not form cycles.

## Report (principle 12)

`report_to_main` has these fields:
- `state`: `progress · needs_input · blocked · done · failed`
- `summary`: at most 600 characters, **written for the person** (D349): in their language, the
  result first in one plain sentence, then at most a few short lines; ordinary spacing, numbers
  with their units; none of the task's own bookkeeping (round numbers, counters, ledger or note
  file names, ids, hashes) unless the person needs one to act; only what changed since the last
  report. Work that repeats (a watcher, a review round) and found nothing new **doesn't report**
  (D394): it re-arms its own timer and ends the turn, owing no report (the runner doesn't nudge a
  turn that ends resting on its own wait). When it does report, it says what still stands, never
  "nothing new" alone while requests wait on the person. What would reach other people (a PR
  review) is drafted to files and asked once per round, all drafts in one `needs_input` (Go posts
  them, D61 GQ10). A summary that reads as notes (two or more runs of letters
  and digits glued in turns, such as `5requests4mentions`) is sent back once, unlogged, to be
  written again; the second one goes as it is
- `questions[]`: each has `blocking`, a `default`, and whether the default is reversible. The
  home keeps the task's `reversible`, but it is no proof: a Go default stays only once a read
  found that nothing in it goes out (D1254, `goal-go.md`). Else the card holds, with no time: unread,
  another AI's look still has findings open on the result (D984), or the Go would reach other people
  or a live system (its words, or a step among `branch_push`, `pr_open`, `pr_comment`,
  `issue_comment`, `ci_rerun`), whatever was read
- `evidence[]`: refs such as CI run, artifact, diff, URL

Ducter adds two fields when a done or failed report is logged, never the task: `branch` (what
a repo task's branch holds, D125) and `folder` (what a task changed in a non-git folder against
the copy kept before its first change, and until when it can be undone, D142). A task in such a
folder that can't be copied cheaply gets a runner-written `needs_input` report before its first
turn (Hold by default); its first turn waits for the answer.

A wait is not a report field: the task calls `wait_for` (D112). The transcript is the task's
own stream in the Log (`task_history`), not a pointer in the report.

The report is the only way a window wakes the main AI. Reads never wake anyone.

**Another AI looks it over first (D437, research/186).** A done report that changed code or files
beyond a trivial edit, and a `needs_input` whose question would send something outward, are read
once by a verifier with a clean context before they are logged (`core/src/fresh-look.ts`, handed to
`report_to_main` by `main.ts`): another agent signed in on the home than the worker, on its
cheapest model, tool-less (else a fresh session of the worker's own). It reads the brief, the
person's own words in the task, the summary, what the Go sends and the diff from the workbench, and
answers ok or at most three things that must change, in the person's language. Something found: the
report is held, the task hears it once as Ducter's words, fixes what is right and reports again; that
report is checked on the same points only and goes on with `look` (`found`, `left`). Clients say only
`left`: **独立复查 / Independent check** under the result and on the Go card. Every
failure fails open; 40 looks a day; the person's 这类不用复查 is a rule the partner keeps (D499: `rule_save` no_second_look with the kind it points at; no code reads the words) (D165 notice kind
`fresh_look`, `second_look` before D443 still read; the Log step is `raw.freshLook`, `raw.secondLook` before). The task's `report_to_main` tool and its words are unchanged.

**One held round per result (D450).** When the page check (D439) finds something on a report the
look will also read, the task hears nothing at once: the look sends one message with its points
(under its own opening) and the document's lines (**Ducter also checked the document page by page
and found:**), or the document's own words alone when the look finds nothing or can't read it. The
held report carries what the document check would leave, so a missing fix, a failure or a restart
still goes out with both lefts; the fix is checked once on the look's points, and the document
check never sends back twice. A document first found wrong while a look waits for its fix rides on
that round. When the look won't read the report, the document's words are the tool's answer, as
before.

## Checkpoint (principle 13)

The window writes a checkpoint after each meaningful step, while it is still healthy. It
records where the work stands, what is done, what comes next, open questions, and any
intents in flight. It is **the task's own note** (D349): what it carries on from after a
compaction, never a report. The person never reads its words: the opened task shows only
**保存了进度 / Progress saved** where it saved (under the words it just said, else alone, a
run of them as one), and the On hand line never quotes it.

**Small windows and compaction (D135).** A task runs on a 200K window with a standard-window
model, and its harness compacts it at 160K (`Settings.windows.tasks`, env `DUCTER_TASK_WINDOW`
/ `DUCTER_TASK_COMPACT_AT`). Around each compaction:
1. **Before.** Once the harness's context reading passes 140K, the runner asks the task once to
   call `checkpoint` now (steered into the running turn, else first in the next one). On
   Claude Code a `PreCompact` hook (through `--settings`, so the worktree stays clean) adds
   compact instructions: keep the ask, the latest checkpoint, files and commits, the next step.
2. **After.** On `compaction_ended` the runner sends the latest checkpoint (steered, else as the next turn's prefix,
   logged as the runner's own input), and only what the agent no longer has: the brief where its instructions are gone,
   what the person has said since where the message holding it is (D1220, "Said once per memory" below).
3. **Logged.** Each compaction is a `task_event` (`raw.kind: "compaction_ended"`,
   `compactions: n`, `before`, and `after` when the agent says the whole context's size: OAR's
   `tokensBefore`/`tokensAfter`, D1255; Claude Code and pi say only the one before); otherwise the
   main agent's first call after it is a `context` line with `after: true` (D288), never the turn's end, which
   may be many calls later (D1255). The transcript's hairline says
   **压缩了上下文 · 152k → 31k / Context compacted · 152k → 31k**.

**What the person has said that still holds (D1192, D1220; `core/src/said-so-far.ts`, `holds.ts`, `holds-ask.ts`;
research/331, research/338).** A task is held to what the person has said, not to its first brief and not to whatever was
said last. The words are read from its Log, each with its time:
- their own words in the task (typed there, or a reply on its card);
- their words that the partner passed on whole (D1198), as their own, by when they said them;
- what the partner or a teammate thread's owner said for them (before D1198, every `task_send`), marked **passed on**:
  it says what the work is to be and is never a permission;
- the partner's own note beside their words, marked **note**: it may help, and a limit in it the person didn't give is
  not theirs. The judge and the check on over-asking never read notes;
- what was added to an Auto the task runs or ran in.

Never in it: Ducter's own wakes, tries, news and notes, a command to the agent, and the opening brief. Words
sent with `once` count only until that turn of work ends (a report that isn't progress, or a rest).

*Each message is read once, as it comes.* The cheapest model gets the message alone, as numbered sentences, and answers
with numbers: which ones the work is still held to after this step. Then, for the person's own
words also when none are, it is asked with the list so far which earlier ones they take back, and of those alone, by two readings, what is left of each: gone, changed in part, or standing. Two that say
gone end it. One that does, or two that say changed, are written down as a doubt (`maybe`): both stand, the later one holds where they differ, and work with a list asks the person (`work-engine.md` §5a). Code cuts those sentences out of
the message, so nothing is ever retold. A line that quotes ("> ") is shown to the reader without a number: it is somebody
else's words, never picked, and stays above an answer to it, as quoted. The answer is one line in the
task's Log (`said_read`: where the pieces are, and what they end); a restart, a move and every reader have it, and a run
can be replayed. Rules that keep a wrong answer cheap:
- "nothing holds" is asked twice before it is believed; an answer that can't be read leaves the message whole and
  holding, and it is tried again with the next one, three times in all;
- a piece is shown whole to the two readings that may end it, and one over 4,000 characters is never put up;
- a message taken back (it was meant for other work, D1194, or its agent never had it and the partner has it now) ends
  nothing any more, and a session that was told of the end is told that the words hold again;
- only words that themselves hold can end an earlier piece, the piece alone and not its message, only on a clear "both
  can't be kept", and the person's own words are ended only by their own. An old want kept too long costs a line, and the
  list says the newer one holds; one ended wrongly is what the work then forgets;
- the same words by two doors are read once; said again later, they are read again and hold again;
- `once` words, notes and an Auto's words are never read: their end is known already.

*One reader for the whole home*, one message at a time, whatever the number of tasks. Only a task under way is read. What was
said outside Ducter (a conversation brought in, their own terminal) is on the record whole and is read only once the
record no longer fits. A start reads at most 40 messages from before it. When the agent itself can't be had, all reading
stops and tries again after a minute, then two, up to an hour; the words stay whole meanwhile.

*As an agent hears it* (`saidText`): the rule in one paragraph; the newest three messages whole, whatever they are, up to 16,000
characters for the newest and 4,000 for the second and third; a longer one is its start, its end and what holds between them.
Of every older one the pieces that hold, "……" where something is left out, cut at 1,200
characters, at a sentence's end, with the `log_read` that gives the rest; 6,000 tokens for them together, each line's date and
marks counted, of which the second and third newest take a third at most. Measured on made-up messages (research/338): 3,000
short ones are 6,100 tokens, 400 of 300 characters 6,300, 400 of 4,000 characters 13,200, nearly all of it the newest three. Where they don't all fit, the longest are cut shorter
first, all to one length and never under 240 characters, before any is left out. After that, the read ones go before the unread,
the person's own before what was passed on, and then the oldest first (what was said lately is the likeliest to be in the
agent's memory still); the rest is counted, with the numbers to read them by. One closing line says of
how many messages something, or all of it, was left out because a quick reading took it to be over or replaced, that the
reading can be wrong, and where they are: a want it missed can still be found. Notes have 1,200
characters of their own, newest first, and one falls out once its step is over and the words it came with don't hold.
What came from an Auto is never cut: a task can't read that stream, and an Auto's words have a ceiling of their own.
An Auto's end, limits and when it speaks, and a changed brief of a goal's work, are part of the record. One that is paused or
over keeps its words and its limits there; "no longer there" is said only of a rule the person took away: what a session
was told is kept by what the rule is, whatever language the app speaks, and one that was also said to the task holds from there.
A line of the opening brief that was taken out of its Auto is said to be out, line by line, in the list and as news, and said to
hold again when it is put back: that brief stays in the Log as it was, so silence would leave a permission standing (0.1.332).
Messages are read as they were said, up to 60,000 characters; a longer one is a pasted file and is never read.

*The pictures they gave* (with the opening, or with words that hold) are named with the list, by a path on the
computer the agent works on (a worker's session gets the bytes, as for files, D259): at most 6 and 12 MB. One that is no
longer there is left out.

**Said once per memory (D1220, `runner/src/told.ts`).** The record goes into a session whole once for as long as the
session remembers it, and one place decides: every input goes through the runner's `deliver`, which puts it first
when the session lacks it.
- *Another session object* (a restart, a drop, a park, a move, another model, account or agent) has not heard it.
- *A compaction* loses it where the agent keeps no messages, or once more has been said since than it keeps
  (`harness-facts.ts` `afterCompaction`): Claude Code keeps none, Codex the newest 20,000 tokens at least, relied on to three
  quarters; an agent nothing is known of is told again each time.
- *An input that may not have arrived* (its send failed, or the agent dropped it at a Stop) counts as not told, and what
  Ducter itself had put into it (the saved progress after a compaction) goes with the next one.
- *A conversation that was emptied*: `/clear` and the commands like it, or a context that shrank by half with no
  compaction said. The list, and the brief where the instructions don't hold it or may have been its first message, come
  with the next words.
- *Another home taking up the same process* knows only what the one that opened it noted down in its link: whether the
  instructions hold the brief, and whether the words that follow a compaction (the saved progress, and the brief where it was
  lost) were still waiting: then it says them. The list is told again.
- A list that can't be built never keeps the words themselves from the agent: it comes with the next.
- Otherwise an input carries only what no message of its own brought: a rule added or gone, words that ended others.

A round's wake says that the list holds and names this round's ask; it repeats neither the list nor the brief. The
brief is in the session's instructions, which both agents keep through a compaction; it is sent again only where they
don't, or where the session began before its brief was written.

| Who hears the record | Where |
|---|---|
| the task's own agent, any session | `told.ts`, `runner.ts` `deliver` |
| the goal's judge, after each try | `until.ts`, `judge.ts` (`whatHolds`) |
| the fresh look, the next step's reading, the readings of an Auto's rounds | `fresh-look.ts`, `next-step.ts`, `keeps.ts` |

A reader of a report still counts the `once` words that turn was asked. Each word names its task, so the
words of several tasks can be read as one record (`newestFirst`; `one-work.md`, D1193, phase 2: not built).

**The context meter (D288, research/94).** The runner logs a `context` reading
(`contextTokens`, `contextWindow`, `compactAt`) as the context moves: every 5% of the window,
across the save point, and the first after a compaction; each turn end's usage carries the
window, the compaction point and `turn` (this turn alone, the running totals' difference). The
clients read the task's Log into one meter (`protocol/context-meter.ts`, the Mac's port on the
same fixture): a ring by the task's composer (the compaction point a tick; butter once past the
save point, never red) and its card (window used, last turn, this task in all, compactions with
the last sizes, **现在压缩 / Compact now**, the agent account's limits). Compact now is the
person's `/compact`: Claude Code's own as typed; every other agent's is OAR's
`Session.compact()`, run when the turn ends if one is running. Account limits come from the agent
itself (OAR `accountUsage`, no model call), read on the home at most every 5 minutes and kept
current by what sessions say (Claude Code `rate_limit_event`, Codex `account/rateLimits/updated`).

Knobs per harness: Claude Code `CLAUDE_CODE_DISABLE_1M_CONTEXT=1`,
`CLAUDE_CODE_AUTO_COMPACT_WINDOW=200000`, `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=88.8889`
(threshold = (window − 20K) × pct = 160K); Codex `model_context_window=200000`,
`model_auto_compact_token_limit=160000`; pi and DeepSeek Harness none yet.

A handoff never depends on the old model still working. A new window is seeded from the
brief + latest checkpoint + Log on the *same* environment, and the old one becomes
`superseded`. Triggers: quota exhausted, a failure, a machine going offline, or a deliberate
switch.

**A usage limit (D297, research/101).** The runner reads a failed turn OAR classes `quota` (or a
throttle, `rate_limited`) as a limit and its reset (OAR's `resetsAt`, else the used-up window the
session said, else the agent's words). By default the task waits for the reset on a timer of its
own (D267) and carries on in the same session, resumed by id; tasks on one account share the
reset; with no reset known it tries again (10 min after a throttle, else hourly, for a day).
**Hand it to {agent} now** moves it through D282's in-task switch with its progress; the person
can choose, on that card, to hand off right away every time (`Settings.limitHandoff`). The turn the
limit ended left nothing running, so the task reads `blocked` (D645); the runner keeps that it
stopped on a limit until its next turn or the person's Stop, and a move to another agent, account
or computer meanwhile carries on there by itself. The
partner is told only when no reset is known and nobody else can take it. The partner's own turns
are read the same way (D435, `system.md` "The brain held"): the next signed-in agent answers, or
the message waits for the reset.

**What tasks used (D588, research/235 #2).** The meter above is one task's; nothing added the tasks
up, so a limit that ran out never said which work spent it, and a paid key never said how much it
had used. `ducter usage [--days 7] [--json]` counts it from the Log alone (protocol `usageReport`,
core `usage-days.ts`): each turn end's `turn` (else the difference of the session's running totals,
the meter's own rule, `turnTokensOf`), attributed to the task's agent and model at that turn (its
`task_open`, then each `body_selected`), to who opened it (`origin: "you"` is the person; everything
else is the partner's, routines and Keeps included), and to the person's own day (the asking
computer's offset). Totals, by agent and model, by who, the five tasks that weigh most (cache reads
at a tenth, as the judge budget counts them) and day by day; read only, no store of its own, no
model call. D591 counts what D588 left out: the partner logs each turn's `turn` as `partner_session`
`turn_used` on its own stream (the agent and model it ran on), and every one of Ducter's own looks
(core's `createHarnessAsk` and `createHarnessJudge`: the judge, second looks, the proactive reads, a
Keep's checks, branch names) logs `look_used` on the `looks` stream; the report keeps them apart from
the tasks (`talk`, `looks`) and gives every part its share of the whole by weight and every agent the
task that used most of it. Only money is left out (and turns from before D591, which logged no
count). The same count is said where people look (D591): Settings › Overview's
**这周的额度用在了哪儿** (`settings.md`), the limit card's line naming what used most of that agent
(**这周 Claude Code 用得最多的是「…」（48%）**, or **…就是这个任务**), and the partner's read-only
`usage` tool for 「这周谁用掉了我的额度」, each agent's limit windows as last read with it. What is left
is in `todo.md` "What tasks used".

## Choosing a body (principle 14)

`fw_candidates(TaskSpec)` is deterministic:
- **Filter on hard constraints**: environment needs, installed and logged-in harnesses,
  machine availability, user pins.
- **Rank**: tier fit for the task kind (D372: the partner names the kind at `task_open`; errands
  go to a fast tier the table knows, every other kind to the smartest; `ai-loadout.md` "Kinds of
  work"), cache continuity, quota pace (readable for Claude via
  `get_usage` / `rate_limit_event`, Codex via `account/rateLimits/*`, Grok; estimated from
  Ducter's own ledger otherwise), wake cost, API spend, and outcome history.
- **Return** the top 3 with reasons.

The main AI picks one, and gives a reason if it overrides the ranking. A user pin always
wins, and there is no silent fallback. The choice is logged as `body_selected` and shown as a
one-line subtitle on the card.

Capability tiers are curated, versioned data refreshed weekly. There is no learned router;
LLMRouterBench found routers rarely beat the best single model. When a user repeatedly
overrides a choice, Ducter proposes a rule and the user confirms it.

**Steering it: zero config by default, conversation first, a file for power users.**
- **Default:** Ducter decides. Tier data ships with Ducter and is refreshed from tracked
  evals. The user never maintains a table.
- **In the moment:** "do this one with Codex", or a tap on the card subtitle, pins that
  window. If the window is already running, the switch goes through a handoff (principle 13).
- **Semantic rules in plain language:** e.g. "backend refactors on Codex, UI work on Claude,
  translations on something cheap". Ducter restates the rule in one line and asks for
  confirmation, then stores it as a binding ledger constraint. It is compiled into
  `fw_candidates` filters and boosts, and the rule's ID appears in the selection reason.
- **Learned suggestion:** after 2–3 overrides in the same direction, Ducter asks once: "make
  this the rule?"
- **Power users:** an optional rules file with the same schema. Conversation and file are
  two views of one rule set.
- **Precedence:** window pin > the most specific rule (words over a kind; newest wins a tie) >
  Ducter's default by kind. A rule may say never (D372): that agent is filtered out for that kind
  unless the window is pinned to it. D379: a saying never saved as a rule (explicit: an agent, a
  never or always, a kind) counts as a rule below the saved ones; when it changes who does it, the
  task says so in the person's words and Ducter asks once to keep it (`ai-loadout.md`).
- **Safety net (D372):** an errand on a fast tier that fails or stalls carries on on the smartest,
  once, by itself, said on the task; only a second miss reaches the person.
- **When a rule can't be satisfied** (no quota, logged out), Ducter never falls back silently.
  It posts one line with a default, e.g. "Your rule says Codex, but its quota resets in 40
  min — wait, or use Claude?"
- **Card subtitle:** "Codex · gpt-x — your rule: backend refactors", so the reason is always
  visible.

A quota reserve is kept for the main AI: **10% of its own account** (D89; fixed in v1). A task
never draws on it: at the reserve that account is a hard filter for tasks, and a task that
would have gone there moves with the reason said ("Claude Code's limit is low"). Kimi's
host-side token reader stays disabled (principle 17).

**v0 as built (D89).** `fw_candidates` in core (`packages/core/src/candidates.ts`): hard
filters are installed, signed in, **用它做事 / Use it for tasks** (per account, on by
default), the reserve, and a model picked (pi); then the person's rules (a rule names words
that mark its kind of work, matched in the title and brief, newest first); then the shipped
tier table (Claude Code Opus and Codex "smart", Sonnet and the per-use agents "fast"); then
the most limit left, plan before pay-per-use. The pick is logged as `body_selected {harness,
model, why}` with `why` one of default · rule · limit · unavailable · you · partner, and the
card, the conversation's task line and Details say it. The pick's model goes with it (a
default pick's gives way to `DUCTER_TASK_MODEL`), so the card names what runs. A rule or the
partner's pin that can't run moves to the next best with the real reason: `limit` only for
the partner's reserve, else `unavailable {from, blocked}` (signed out, off, not installed;
"{X} 现在用不了 / {X} can't take it now"). The person's own pick (New task, `--agent`) never
moves: the open fails with one line, "Codex can't take this task: it isn't signed in. Pick
another AI agent, or fix that first." Nobody left: the open fails with one line the partner
says, never a silent fallback.

**Switching (换谁来做 / Switch who does it).** First the agent doing it, its **模型 / Model** and
**思考深度 / Effort** (D282): a pick changes them in place. The native session reopens by its id
with them before the next turn (at once when idle, after the running turn otherwise): Claude
Code `--resume <id> --model --effort`, Codex `thread/resume` with the model; lossless, logged as
`raw.retuned {harness, model, effort}`. `/model` and `/effort` typed in the task do the same, and
so does asking the partner ("这个任务换成 6.2 sol": `task_switch`, the model matched to the agent's
own list as said, D352). The row is the agent's live list; the model a task is on is always a
chip in it, even past the row's first eight. **Under the task's composer (D354, D387)** the same two
are always in sight while the task can switch: one quiet chip, the model in its own words
(**GPT-6.1-Terra**) in ink and, where the model has levels, the effort (**低 / Low**) muted with a
small level mark. It opens one clay card kept inside the screen: the effort big, a stepped control
(a dot per level that model takes, a thumb; a tap or drag switches on release, the arrow keys once
they rest), **回到默认 / Back to default** where the model names its default, and **模型 / Model
{name} ›** turning the card to the live list. A
choice is this in-place switch, said once in a quiet line for 8 s: **下一轮起用 {model} / From
its next turn: {model}**, **下一轮起思考：{effort} / From its next turn: {effort} effort**. No
live list, or a task that can't switch: no chip. The agent itself is switched only here.
Then the list: the top three others with why and the limit each, and the ones that can't, greyed
with why. **换到 X 接着做 / Continue on X** closes the old session (kept by agent) and starts the
new agent from the brief, the last six checkpoints and the carry-over (the last report and its
questions, the person's words since, the agent's last words, what the branch holds; D282); a
waiting or finished task keeps its state and the next message (an answer, a follow-up, reopen)
starts it there, the seed and then that message. Switching back to an agent that worked on the
task resumes its own session, told what happened since. The switch is logged as
`raw.switched {from, to, model?, effort?, back?}`; a restarted runner resumes the new agent's own
earlier session when `back`, never the old agent's. Each switch of agent leaves a hidden note
for the partner; after the second switch the same way (from → to), the partner is woken once
to offer a rule: it names the kind of work in a few words and asks with Go / Hold, default
hold, and saves it with `rule_save` on Go.

**Rules as built.** Said in the conversation and saved by the partner (`rule_save`, after it
restated the rule); kept in `rules.json` in the data folder; listed on Partner as **你的规则 /
Your rules** with **删除 / Remove**. No rule editor.

**When quota runs out mid-task:**
1. Wait, if the reset is soon.
2. Otherwise switch to another model in the same harness.
3. Otherwise hand off to another harness (checkpoint above).

## How a task is shown (D74)

What the window writes is what the user reads when they open the task, in one column:
- the latest **report** is said once, at the top: a finished task's report is its outcome
  (with its evidence as a line of proof and what went out), an unfinished one's is the line
  of where it stands. Its PR is one control: when the outcome's actions offer it (看 PR / 看草稿 PR,
  or the merge beside them), the proof line does not repeat the same PR as a bare link; with no PR
  action the bare link stays (D685 (9)). Earlier reports stay in What it did as "Told {name}" lines;
- the **transcript** is a conversation with the window, turn by turn (D210, after D152): a turn
  opens with what was said to it (the brief, the user's words, the partner's) and holds its
  answer in order (`turnsOf(blocksOf(…))`, `packages/protocol/src/transcript.ts`): its own words,
  and each tool call one line between them: a sentence (the agent's own words for it, with the
  command beside them, else a verb and a short summary, the same kinds on every harness:
  `packages/protocol/src/steps.ts`; a connected service's tool keeps its service as `via`),
  thinking as its headings with how long it took, a probe that found nothing in neutral
  words. D530 (`packages/protocol/src/stepview.ts`, its Go port
  `views/stepview.go`; the rows in `views/taskrows.go` and `transcript.tsx`): a turn's work
  (everything before its last words; all of it while it works) sits under one quiet head,
  **12 步，3 条消息 / 12 steps, 3 messages** with a small × and how many failed (`workOf`), the
  shared spinner while it works (D585: in a turn the person opened with their own words, the
  fold holds the steps only, **4 步 / 4 steps**; the agent's words and reports to them stay out,
  in order, `saidOut`); it is folded once the turn is done and open while it works (a
  click folds or opens it). A report the agent's last message directly precedes (no step, no
  other message between) is drawn as that card alone, its own words one tap away under **它的原话 /
  Its own words** (D680). Inside, the agent's words at their own size and one 28-tall row per
  step: a drawn mark by kind (shell, read, edit, search, web, subagent, a service's plug,
  thinking), a plain verb in 13 regular (D949), and its object: a command or pattern in a mono chip cut
  at a word's end, its heredoc left out (`chipText`), a file as a file chip that opens it in
  Ducter's viewer (D356; the row carries the tool's whole `path`), a query, a subagent's task or
  a thought's first line in muted words. A connected service's tool is said by the service and
  what it did (`toolAct`: `get_pull_request` is **GitHub：读取** `pull request`); Ducter's own
  tools stay hidden however a harness names them (agy's `mcp_ducter_log_read`, D124). Two or more
  file reads in a row are one row, **读了 3 个文件** with their chips (`itemsOf`). A stretch past
  8 rows shows its last 8 under **前面还有 n 步**, which opens the rest in place. A verb never
  stands alone (**读了一个文件 / Read a file** when the tool named none). The live step is its own
  row in the present tense (**在跑**, **子 agent 在做**) with the spinner and its own clock; D268's
  summary lines (`linesOf`, the tally) now only feed On hand's latest line; output that says nothing ("Action
  completed.") is dropped; the harness's plan (TodoWrite, update_plan) is one `plan` block
  holding its latest items; a compaction and an interruption are notes drawn as dividers, a
  retry a note kept only while it is the latest thing. An edit carries its diff, read from
  the edit tool's own input (`packages/protocol/src/editdiff.ts`, at most 60 lines); a real
  failure carries its words (`failOf`: the service's JSON message and its HTTP status, a stack
  frame never the telling line) and its output on a click (40 lines kept);
- the **runner's own lines** (D207) are said in the user's words from a key (`note.<say>`,
  `noteOf` in `transcript.ts` and its Go port): the stall (**它停下了，没交回结果 / It stopped
  without reporting back**), a computer going and coming back, a fresh session, a switch, an
  effort left out, the browser guard and fallback, and four kinds of failure under **出错 /
  Error** with the line as logged on hover; every other line the runner logs (session started,
  memory recalled, a retry, archiving, a restart) says nothing;
- **the person talking to the task in its box (D585)** is a conversation with that agent, never
  with the partner. Their words reach it as typed, then one line in its input only (`DIRECT_NOTE`,
  `runner/src/direct.ts`: who wrote them, and that they read the reply under them; never after a
  slash command; the Log keeps their words alone); the brief says a reply there is not a report.
  A turn they opened (`personTurn`) that ends with no report is never nudged, and its card goes
  back to where it stood (Done, Done · checking, Didn't work, Waiting, Needs you; a task that stood
  at Working still owes its report). Their words closing its card are `inTask` (wakes nobody, moves
  nothing); a report made in their turn is `direct`, and a direct progress report stays out of the
  living message. A direct **done** (D587) only updates the card: it wakes nobody, says no line in
  the conversation and gets no fresh look (D437), since they read it as it came; one that carries
  an ask (merge it?) is its own ask card, asked in the task's words with no partner relay
  (`decision.direct`), and is still read once by another AI. A direct failure, block or question
  goes to the partner as before; asked there to close, end or drop the task (D602), the agent ends
  it in that turn: finished work is `done` with `let_go` for each open PR the work no longer goes on
  in (a duplicate, not needed), unfinished work is `dropped` with its reason (accepted only in such
  a turn; a `task_state`, never a report; the runner drops it as Cancel task does once the turn
  ends); it says what becomes of each open PR it owns and closes one on GitHub only when their
  words asked for exactly that. A finished task an open PR still holds has **结束任务 / End task**
  in its ⋯, asked in place under the meta line (`GConfirm` / `confirmLine`);
- a **message the user sends** (D325) carries a receipt only when it says something: **在发… /
  Sending…** or **没送到 / Didn't get through**, and for a steer what the agent did with it.
  **Idle**, Return sends it as the next turn. **While it works**, Return steers (`task_send`
  `mode: "steer"`; the placeholder **插一句，它做到下一步就会看到… / Add something; it sees it at
  its next step…**; the send's menu holds **插一句 / Tell it now** (↩) and **等它做完再说 / After this
  turn** (⌥↩); D542: no row of keys under the box, at rest or on focus): the runner
  writes it into the running turn and keeps it as unread until the agent's own echo of it comes
  (OAR's `user_message`, mapped to `user_echo` by the normalizer; matched by the UUID the runner
  passed as OAR's `inputId` where the agent echoes it, else by its words, and every steer before
  it counts as read too; live per agent in the table below), then logs `{role: system, from: runner, raw: {read: [seq…]}}`.
  Under the bubble: **它做到下一步就会看到 / It'll see this at its next step** (a small working dot)
  while it works and unread, **✓ 它看到了 / Seen** on the newest one read; nothing otherwise.
  **⌥ Return, or 等它做完再说 / After this turn in the send's own menu (right-click; a long press on
  a phone; D530)** holds the words **at the home, never in the agent's own
  queue**: the runner keeps `held` (logged whole as `task_held` on each change; the card's
  `held`, so every window shows the same queue and a restart keeps it), and the composer shows them
  as chips above it under **这一轮做完再说 / After this turn**, in order: a click edits one in place
  (Return saves, Esc cancels), **现在就说 / Say it now** turns it into a steer (or the next turn
  once idle), **×** (**不说了 / Take back**) drops it (`task_held` frame, ops edit / drop / now; an
  id already gone is an error the client says as **这句已经发给它了**). When a turn ends completed,
  everything held goes as the next turn, each logged as the person's own words in order (after a
  Stop, a failure, a limit or a compaction it stays held); a send while idle carries what is held
  first. **An agent that can't steer** (`HarnessInfo.steer` false; by OAR 0.95.1 all four can:
  Claude Code's stream-json user message replayed with `--replay-user-messages`, Codex's
  `turn/steer` with its userMessage item, pi's SDK `steer`, DeepSeek Harness's bridge `steer`)
  has Return hold as well, and says so: **{agent} 做事时不能插话，发出的话会等这一轮做完**, the chips'
  head **{agent} 这一轮做完就会看到**, no 做完再说 and no 现在就说 while it works. The partner's and
  Ducter's own queued words still go through the agent's queue.

  The echo per agent (research/116, live 2026-11-17 unless said):

  | Agent | When the echo comes | Its id | Matched by |
  |---|---|---|---|
  | Claude Code | when the tool call already chosen before the steer ends; the next model call acts on it (VERIFIED) | the stream-json `uuid` = Ducter's `inputId` (VERIFIED) | id |
  | Codex | as Codex records the words into the turn, at the next sampling, even while a shell runs under its exec cell (VERIFIED) | the userMessage `clientId` = Ducter's `inputId` (VERIFIED) | id |
  | pi | when the tool call already chosen ends (VERIFIED) | none | words |
  | DeepSeek Harness | not run (not installed) | the bridge's message id = Ducter's `inputId` (OAR source) | id |

  **它看到了 / Seen** means the agent read the words, not that it did what they say (one Codex run
  read the steer and kept to the brief). A worker on a Ducter before the id was passed matches by
  words;
- **what Ducter itself says to the window** (D271) is never the user's words: a wake of its own
  wait opens a turn as a `wake` block (`wakeOf`, the text core's `work.ts` sends), drawn as a
  hairline with its time and the reason on hover; everything else Ducter tells it (the user's
  phone lent or back, its browser handed back, a Stop, a reopen) goes with `from: "ducter"` and
  is a `told` block (`toldOf`; older lines logged as from the user are known by their words),
  a hairline in the user's language. A wake's text leaves out what the check saw when it is a
  bare number;
- **the end line** (D271) says only what the state proves: `inTurn` (something happened since
  the last `turn_ended`) and a working card is a turn under way: D530's foot, a hairline then On
  hand's working pulse, the state's word (**在做 / Working**, or the retry) and the turn's clock at
  the right, in the meta line's 12 (never a floating coloured word); no turn and an armed wait of its own is **等 {what} · {time} 回来** (D279), how it checks
  opened under it; otherwise nothing. Since D279 a progress report after `wait_for` leaves the
  card on Waiting (core's `rests`); the wake puts it back on Working;
- **a long session** (D320; 10,000–100,000 events) is read through its **session index** and a
  **window**. The home keeps one small row per turn (`packages/protocol/src/session.ts`: where it
  starts and ends, when, what opened it cut to 200 characters, about how tall it draws in 16 px
  steps, its compactions, switches, moves, reports and first plan), made once from the stream and
  then grown by every append (`core/src/session-index.ts`, the 64 tasks asked about last), sent
  with `task_index` when a task opens (from its last turn after a new socket) and grown live by
  each client with the same `indexAdd`. The page lays out every turn of the index; a client holds
  only `WINDOW.keep` (1,500) events around what is on screen and always the newest
  `WINDOW.tail` (200): `nextAsk` asks the next page of 300 (`task_history` `beforeSeq`, or
  `afterSeq` for a far stretch growing down), 600 events ahead of the scroll and 300 behind,
  one at a time; `keepFor` lets far ones go (two thirds of what is kept ahead of the scroll); a
  turn is built from its own events only when it is drawn and kept until they change
  (`slotsOf`), so a page or a live event builds only its own turns; a turn with nothing held is
  a blank of the index's height; a turn of more than 1,000 events is built from its newest.
  The locator draws the whole session from the index (D526: one mark per landmark, by what it is
  and whose; `ui.md` "The locator's marks"); a click on a turn far away goes there at
  once, its blank first, and it is tinted when it lands (a near one keeps D284's glide). A task
  nobody has open keeps its newest 2,000. A text over 20,000 characters (an output over 8,000)
  is cut, with **显示全部（{n} 字）/ Show all ({n} characters)** opening the whole, read from its
  event, as plain text;
- **checkpoints** are a quiet **保存了进度** where the window saved, never their words (D349;
  was D152's "said once"); a progress report stays where it was said, even the latest (only
  an outcome is said above the transcript);
- **keys** in the brief, a command or its output never leave the home: the projection hides
  them in every frame and push it sends; the Log keeps them for the task (D152);
- the diff of the worktree is a list of files; a diff shows only when the user opens a file.
- **where it works** is the header's branch and place control and 看细节 / Details; the
  transcript never prints the working copy's raw path (D530, was D198's path over the changes).

## Several tasks beside one another (D685; D677 (2), research/249)

Each column of the several-column depth is its own focus window: its own state, its own pending
ask over its own composer, its own draft, its own header and its own transcript. Opening beside
changes nothing about a task's state and never starts or stops one. The focused column is the one
the route names: its head carries the raised clay ledge (D296's knob), ⌘L goes to its composer, and
‹ › (and ⌘⇧[ ⌘⇧]) step it through On hand's order, replacing that column as a plain open would. An
ask in another column stays where it is, waiting; focusing that column brings its ask over its own
composer. The widths and the folded chip are `sessions.md`'s.
