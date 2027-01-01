# Connectors and Restrained Proactive Help

> Draft 5 · 2026-11-21 (D453: offers, not interruptions; §2, §3, §5, §6, §8 rewritten) · Status: **D96, D122, D158 decided and built** (the broker, the oo one
> tap, OOMOL Hosted with a key; Part B). **Proactive work is redone from first principles as
> D165**, and the accounts card as **D166**: designed, prototyped, and **decided 2026-11-10**
> (the author: "按建议", all eight defaults of §15); **built 2026-11-10** in §14's order, steps
> 1–9 (§1.1), with fakes and recorded triage; the live trial (step 10) and a live triage run are
> owed. D165 supersedes the proposals D97–D101 that Draft 3 carried (moved to the
> decisions log's Superseded section). Evidence: private research (2026-11-09) on proactive help and connectors; `research/46` (Gmail's nudges,
> Microsoft's Briefing email, Apple's interruption levels). Builds on principles 6, 7, 15–18,
> D43, D61, D104, D114 (routines), D59 (quiet hours), D159 (push), D161 (the character sheet).
> Prototype: `design/prototypes/accounts.html` (open from the repo; shots in `.shots/accounts/`,
> outside git, D75).
>
> Labels in Part A: **VERIFIED** read in code this session · **DOCUMENTED** a doc says so ·
> **INFERRED** judgment.

**Part A** is the design: what the author asked ("基于这个的设计我们做到什么程度？精心设计各种
proactive 机制和第一性原理思考的应该有的东西了么？"), answered honestly, then redone.
**Part B** is the broker as built (unchanged mechanisms, kept for reference).

# Part A. Proactive help, from first principles

## 1. Where we are, honestly (VERIFIED 2026-11-10, this branch at `0450367`)

The broker is real and safe. **Nothing proactive exists.** After the author added oo, Ducter
reads his accounts only when he asks; it never looks on its own, never says anything first, and
the card that shows the accounts is a settings row.

| Mechanism (Draft 3 name) | Designed | Decided | Built | Tested | Live |
|---|---|---|---|---|---|
| Read on request, writes behind Go, every call logged (D96/D122) | yes | yes | yes: `packages/core/src/connections.ts` (`policyAllows` :319, `allowedFor` :436), `oo-link.ts` | yes: `packages/core/test/{connections,oo-link}.test.ts`, `packages/partner/test/connections.test.ts` | yes: live trials 2026-11-09 (Part B §22) |
| Harness children can't reach oo around the gate (D122 (6)) | yes | yes | yes: `packages/runner/src/oar.ts` (`OO_CONFIG_DIR` to `<dataDir>/oo-signed-out`) | yes | yes (found in the live trial) |
| **The cascade** watch → rules → cheap triage → partner (D97) | prose (§5.1 of Draft 3) | no | **no**: no triage, no stage-1 rules, no partner judge over finds anywhere in `packages/` (`grep triage` → 0) | no | no |
| Watching a connection | prose | no | **partly**: an *event wait* or a routine's condition can read OpenConnector Provider Triggers (`connections.ts:811 readTrigger`, `waiters.ts` `event`), only when the user asked for a wait or a routine. **oo can't be watched at all**: `OO_NOT_WATCHABLE` (`connections.ts:383`, refused at :807) | waiters: `waiters.test.ts`, `work-over-time.test.ts` (fake triggers) | never against a live OpenConnector |
| The attention bar (three tests) | prose | no | no | no | no |
| At most 3 a day, batched into a morning message | prose | no | **no** for finds. What exists: the push coalescer sends **早上好。{n} 个待你处理。** for *decisions* left waiting over quiet hours (`push.ts:283`, `deliver` :486) | `push.test.ts` :267 | yes (decisions only) |
| Quiet hours | yes (D59) | yes | yes: `push.ts:135` (23:00–08:00 default), `inQuiet` :254; hold everything, release one push at the end | yes | yes |
| Per-kind exception at night ("wake me for flight changes") | prose | no | no | no | no |
| Opt-in watching at sign-in, one question with a default | prose | no | **no**: adding sends `connection_result` and a toast; the partner says nothing (`ws.ts:544–553`) | — | no |
| First find within a minute, 14/60-day look-back (D101) | prose | no | no | no | no |
| 有用 / 这类别再说 under each item; per-kind learning | prose | no | no (the ledger constraint "don't tell me about this kind" is principle-7 prose, not code) | no | no |
| Pause after 3 unread | prose | for routines (D114) | **for routines only**: `routines.ts:27 UNREAD_TO_PAUSE`, "还要吗？" :240 | `work-over-time.test.ts` | yes (routines) |
| Per-watcher budget | prose | for routines (D114) | **for routines only**: `routines.ts:28 DEFAULT_MONTH_TOKENS = 2_000_000` | yes | yes (routines) |
| Finds composed into Go-gated tasks with abilities | prose (§5.4 table) | no | the pieces exist (decisions D61, `task_open`, 上网), nothing proposes them from a find | no | no |
| Mem "what matters to this person" | prose | no | no recall or write tied to connections | no | no |
| Trip-and-renewal ledger (typed facts for joins) | prose | no | no | no | no |
| Watcher text never holds a body | — | — | yes: `connections.ts:388` (subject, sender, snippet) | yes | — |
| Rules per connection (`policy.allow/deny`) | yes | yes (D96) | yes, **no UI** | yes | — |
| Mailboxes on the island, a 3-slot tray (D100) | prototype | no | the small mailbox only: `partner.go` `drawMailbox`; `HomeMailboxes()` has no caller | — | — |

**What the author sees after adding oo** (`.shots/accounts/current/`, a scratch core with a fake
`oo`: two Gmail accounts, Discord, Google Calendar, GitHub; no real credentials):

- **Mac, Settings › 账号** (`mac/oo-added-zh.png`): one row, a 30-pt mailbox, **oo 里的账号**,
  **Gmail (2) · Slack · Discord bot**, **经过 oo · 邮件和登录经过 OOMOL 的服务器**, a text
  **移除**; under it **加一个** as the page's only primary button, and the honest line.
- **Phone, the same page** (`phone-3-added-zh.png`): the same row in a sheet; the source line
  wraps "服务 / 器"; the toast said **加上了 oo，现在能看：Gmail、Discord、Google Calendar、
  GitHub**: the record name "oo", not what the row calls it.
- **The conversation after adding** (`phone-4-conversation-after-zh.png`): unchanged. The first
  screen's starters ("这周没回的邮件，挑要紧的说说") are the only hint that the accounts matter.

Why it reads as "缺乏设计": it is a list row describing a connection, with no hero, nothing
about what Ducter *will do* with the accounts, no state ("is it looking?"), and a primary
button that invites adding *another* one. And there is no moment: adding accounts is the most
trust-heavy thing a person does in Ducter, and the partner stays silent.

**Bugs fixed in this pass** (product code, small): (1) **移除 / Remove** removed a connection on
one tap with no confirm, on the Mac and the phone; it now asks in its row first (**移除 oo 里的
账号？Ducter 就看不到这些账号了。** · 算了 · 移除), the shared destructive pattern (D148, D161).
(2) The added line named the oo kind by its record name ("加上了 oo"); it now says **加上了 oo
里的账号，…**. Tests: `apps/desktop/internal/views/oo_connect_test.go`
`TestAccountRemoveAsksFirst`.

### 1.1 Built (2026-11-10, after the decision; VERIFIED by tests, not yet live)

The table above is the audit before the build. Now, in `packages/core/src/proactive/`:

| Step (§14) | Built | Tested |
|---|---|---|
| 1. Watching, oo by polling | `watch.ts`: per app, code only, mail/GitHub/chat every 10 min and calendars every 15, a checkpoint per app (`watch.json`, 0600), only after yes; reads as the broker's read-only `watch` caller, logged on the `watch` stream (`connections.ts`) | `proactive-watch.test.ts` (a fake accounts source; the real broker over a fake oo) |
| 2. Rules and the facts ledger | `stage1.ts`; `ledger.ts` (`findings.json`, 0600, typed facts with pointers, never a snippet; 30-day expiry; dropped with the account) | `proactive-ledger.test.ts`, `proactive-cascade.test.ts` |
| 3. Triage, and its eval | `triage.ts` (the cheapest model of the partner's harness, ≤ 20 per batch, fenced, checked field by field); the eval set `packages/partner/eval/proactive/` (seven synthetic inboxes; per-kind misses and false alarms; how often the cap bites) | `proactive-cascade.test.ts`, `packages/partner/test/proactive-bar.test.ts` (recorded answers; no model) |
| 4. The bar and the morning note | `judge.ts` (code's tests, then the partner's model in one call; falls back to code with no model); `engine.ts` (the note at the end of quiet hours, a quiet day changes only the header, one passive notification) | `proactive-deliver.test.ts` |
| 5. The first account and the chips | `engine.ts` `added`/`answer`; `settings.proactive`; the chips on Accounts and Notifications | `proactive-first.test.ts`, `proactive-core.test.ts` |
| 6. Learning | `react` (有用; 这类不用告诉我 → a notice Rule in 你的规则), per-kind bars, the 3-unread pause and 早上那条还要吗？, the monthly budget | `proactive-learn.test.ts` |
| 7. Follow-through | a find's step is a decision (`findId`, default Hold, never pushed alone); Go opens one read-only task with its needs (D157 places it); 过了 | `proactive-follow.test.ts` |
| 8. The cards | Mac `views/accounts.go`, `finds.go`; phone `accounts.tsx`, `finds.tsx`; the shared `appTile` / `AppTile` (design/ui.md) | `accounts_test.go`, `controls.test.ts`; shots `.shots/accounts-built/` |
| 9. Meeting prep and "now" | `detect.ts` `meetingPrep` (a 5-minute tick, 10 min before, only with something open); "now" time-sensitive inside the cap; at night only kinds in a wake Rule (`notice_rule`) | `proactive-detect.test.ts`, `proactive-deliver.test.ts` |
| Mem | through the partner only: its history shows the notes and reactions; its instructions say when to `memory_add` a distilled gist | `regressions.test.ts` snapshot |

Not yet: the live trial on the author's oo (step 10); the action ids oo really answers for
calendar, GitHub and chat (`watch.ts` tries a short list; mail's `gmail.fetch_emails` is
known, research/68); a live triage run on a private labeled set; the clay mailbox and tile art, the lid
lifting while it looks and the equip snap; iOS's time-sensitive category on the app.

### 1.2 The first live days (D226, 2026-11-12, VERIFIED on hel read-only, counts only)

Two days of watching on the author's home said nothing at all. End to end:

| Stage | What hel showed | Why | Fixed |
|---|---|---|---|
| 0. Look | Gmail (two accounts) and Slack read every 10 min, calendars every 15 (after 0.0.30); 152 mails looked at today | working; calendars' checkpoint never moves by design (a window, not a cursor) | calendars now read two weeks ahead, not three days |
| 1. Rules | nothing counted as notices or marketing | the mails all passed to triage | — |
| 2. Triage | ~60 `harness claude-code is not installed` in two days; `month.tokens={}`; no `findings.json` | triage (and the bar, and D112's cheap judge) asked `settings.brain`, whose unset default is Claude Code; the partner thinks with Codex there (D150's fallback) | one `brainInUse` for all three |
| 3. Judge | `judgeRuns.day=""`: never ran | nothing reached the ledger to judge | — |
| 4. Say | no finds | 只说急的 was chosen in Settings: no morning note and (then) no 开会前; and the first look and the 60-day look back never ran (`backfill={}`) | a mode set from Settings catches up (§11); 只说急的 has 开会前; a failing read is said once and shown in 今天看了什么 (§5.1) |

Lessons: a watcher that silently reads nothing is the one silence that is not success; a
setting chosen outside the first-add moment must still do what the moment did; and every model
call the partner's side makes runs on what the partner really thinks with.

**After 0.0.33 (the same day, research/68).** Triage worked, and still nothing was noted: the
catch-up look back read 157 mails and kept none. Through OOMOL, `gmail.search_threads` answers a
thread id and a snippet only, so every mail was undated and had no subject; the look back keeps
a facty subject or the last 3 days by date, so it kept nothing and called itself done, and a fact
from such mail would have been dated 1970 and swept the next morning. Fixed (D226 follow-up):
- mail is read with `gmail.fetch_emails` (`detail: "summary"`: sender, To, subject, labels,
  date; 100 a page, up to 5 pages), `search_threads` the fallback; an action a source doesn't
  have is remembered and skipped, so a better one is never hidden by the last one that answered;
- an item is **seen** only once triage read it or a rule left it. One whose reading failed
  waits in `watch.json` (its id and date only, up to 3 days), the checkpoint stays before it, and
  the next look brings it again, across restarts (the in-memory retry list was lost at each one);
- a look back that ran before this (`lookBackRev` < 2) runs once more as a catch-up;
- the look back's subject search is a few short searches; if one is refused it reads the newest
  mail instead and logs `[watch] … subject searches refused …`; each look back logs one line,
  `[proactive] look back: read N, kept M, noted K`;
- a look back that no source answered stays pending, like one whose every read failed.

### 1.2b A watch that can't read is never silent (D402, 2026-11-19, research/162 gap 4)

On hel the watch called `discord.list_mentions`, `discord.search_messages` and
`discord.list_direct_messages` 767 times each between 11-12 and 11-17, every one "unknown action",
and nothing said so (VERIFIED, hel's Log, counts only). Two causes: OOMOL's Discord is `discordbot`,
a bot whose catalogue reads the channels and guilds the bot is in and nothing addressed to the
person (no mentions, no DMs; DOCUMENTED, the connector's own action list); and `watch.ts`, when
every action was remembered missing, asked again from the best one on every look. Now:
- `discordbot` is not watched at all (no call); its row says **读不了 / Can't read it**, its detail
  **这个连接还读不到 @你 和私信，所以 Ducter 没在看它。是还不支持，不是你哪里没设好。**
- An app whose every action answered unknown stops by itself (`watch.json` `broken`, why
  `unsupported`), logs one line, and is tried once more after 7 days.
- A source that says the account must be connected again (`connection_required`, `app_not_found`,
  `credential_expired`, `scope_missing`, `unauthorized`…) stops at the first such answer (why
  `reconnect`): its row says **要重新连接 / Connect it again**, the detail names the place and
  **去 OOMOL 重新连接**; tried every 6 hours, and within a minute once its connection was seen signed
  out and is fine again.
- Any other failure (a timeout, a busy service) backs off: each failed look doubles the wait from
  the app's own interval, up to 3 hours; the first read that works puts it back on pace and clears
  any trouble. A passing failure is never shown as broken.
- What it couldn't read is never counted as read (今天看了什么 counts only reads that came back).
Since 11-17 the Log has no other connector failing this way: Slack's `list_mentions` was unknown 4
times on 11-12 and the next action read (the missing-action memory); Google Calendar's
`list_calendars` and the "write outside the Go path" denials of 11-10 to 11-12 were fixed then.

### 1.3 The day dots spoke four times (D243, 2026-11-13, private research, 2026-11-13)

dots told the author about a billing change, Saturday's flight (asked), a correction to a
shutdown it had mentioned, and production database maintenance before the flight; Ducter said
nothing. On hel (counts only): 114 mails a day skipped as notices unread, no flight fact, no
meeting fact, `只说急的` with no quiet hours and the server in UTC. Lost at stage 1 (every no-reply
or list mail left out, also in the look back), at the detectors (no kind for a trip coming up,
maintenance, money changing or a correction), at the zone and the mode, and in the partner's
answer (no access to what the pipeline knew). The fix is D243: notices reach triage (§10), three
more kinds (§4), "now" in its own room and ripening by time (§5), the person's zone, and `noticed`
for the partner. Replayed day: 1/7 → 7/7 said in time, no false alarms.

### 1.4 Another app's morning, and Ducter's week (D388, 2026-11-19, private research, 2026-11-19)

The author showed another personal AI's messages of 2026-11-19: a weekly report that put his AGI Bar
talk on Friday against the calendar's Saturday hold, said before he booked trains, with the time
named as unknown and a 95 % quota mail beside it in the same message; two hours later, unprompted,
the time from the event's site (19:00, the doors, not his slot); and, asked, its sources in order,
each linked, with what it didn't know and that it hadn't touched the calendar. On hel over 11-12 to
11-19 Ducter said 13 things by itself, 11 of them waiting-on-you finds, all held; three "now" notes
in one second; nothing about the trip, the quota or renewals (VERIFIED, counts and the partner's own
words). In code: an all-day hold without a place was no fact; the only calendar-vs-mail join wanted
a confirmation; the person's own words never joined; nothing kept a question open; 怎么知道的 had no
source kinds, no "what it says", no links. D388 is the raise: the plan sheet (§4.1), open questions
closed once, near-limit quotas, one message for one look, provenance composed by code, and
`ducter proactive replay` for the author's real days. The rebuilt week: 2/5 → 5/5 in time, no false
alarms (`packages/partner/eval/proactive/aha.ts`).

## 2. User first

| | Heavy multi-agent developer (the author) | Consumer personal-AI user | Fresh user |
|---|---|---|---|
| **Who** | Two Gmail accounts, a work calendar, Discord, GitHub with PRs waiting; twenty sessions open; an inbox he avoids | One Gmail, one calendar; used dots or Muse and liked the "aha" | Has never connected an account to an AI |
| **Before** | Teammates wait on PRs; a renewal or a flight mismatch slips through because the two halves sit weeks apart | Loved the magic, disliked the lock-in and the opaque notes | Doesn't know an AI can watch for a bill, and is wary of letting it read mail |
| **After** | One quiet note in the morning with whatever might help, three in full and the rest folded, each with a next step he can tap, none needing an answer; only what can't wait calls him (D453) | The same, on his own Mac and models, every note readable and forgettable | Within a minute of adding an account, one useful thing (or "nothing needs you") and the feeling that it is careful |
| **Feels** | 放心: someone minds the edges. 惊喜: it joined two things he couldn't | 好用 without lock-in; 放心: he can see what it read | 惊喜 first, then 放心: it asked before it watched, and said what it won't do |
| **How it starts** | He adds oo (one tap); the partner offers a first look right there | Same | Same, or he says "帮我盯着邮箱" and is led to the one tap |

## 3. First principles

**The job.** Motivation.md: a partner that *reports to you and needs your attention only when it
truly matters*. Reading is cheap and private. **D453 (research/197) splits what saying costs:** an
*interruption* (a sound, a lock-screen line, a needs-you count, a card that waits to be cleared)
spends attention and trust; an *offer* (a quiet line in the morning note that needs nothing and fades)
costs a glance. Ducter can't see the person's whole life, so most offers won't land and silence is the
natural answer; one in twenty landing is the aha (the author, 2026-11-21). So: **interruptions stay
rare, offers are generous.** Ducter may look often; it interrupts rarely; it offers what might help,
in one place, with evidence and a next step, and never minds being left alone.

**When a find may interrupt** (all four, each judged by the partner; the first three are Draft 3's
bar, the fourth is new). **An offer** needs only (4), (3), and to be plausibly news and worth a glance
(cost ≥ 35, D453 §5):

1. **They likely don't know it yet.** A receipt whose subject says it all fails. So does a CI
   failure GitHub already pushed to them.
2. **Missing it costs something, soon.** A deadline, money, someone waiting on them, a plan
   that no longer fits.
3. **There is something to do or decide**, or it **joins two things** they couldn't easily join
   (the aha class).
4. **It can show how it knows.** Every find carries 怎么知道的 / How I know: the mails, events or
   threads, with dates. A find it can't ground is not said (Apple's summary lesson, private research, 2026-11-09).

**What it may do on its own:** read; extract typed facts; keep a small ledger of them; prepare
(a draft kept inside Ducter, a looked-up page, a summary); decide whether to speak.

**What it must never do** (structural, enforced by the broker, not by prompts):

- **Never send, reply, accept, decline, pay, delete, archive, label or move anything** on its
  own. Background work runs with a read-only caller (built: writes outside the Go path are
  refused). A draft lives in Ducter until Go; putting it in the mailbox is itself a write.
- **Never change what the person sees in their own apps.** No "mark as read", no snooze, no
  label: reading through the API must leave the inbox exactly as it was.
- **Never act on what mail says.** Mail is other people's words (D96 prompt rule); an
  instruction inside a mail is data.
- **Never keep the mail.** Only typed facts with pointers (§9); Mem gets only distilled,
  durable things, with 记下了.
- **Never invent urgency or nag.** No counts of unread mail or of offers left unanswered, no streaks,
  no "you still haven't…", no "why didn't you reply", no pause that asks whether to go on (D453). A
  find said once and let be is not said again unless something changed.
- **Never wake the person** except for a kind they asked to be woken for.
- **Never keep quiet about watching.** Connecting an account is consent to read it (D250): a
  home that never chose is on **有用就说** (D453; 每天最多 3 条 until then), the first add still asks once with that default
  shown, and the first morning message on the default carries the chips. Restraint is in what is
  said (D243), never in whether it looks.

## 4. What it notices: eleven kinds

Each find is typed (stage 2 extracts, stage 3 judges; 你说过的 is read by code from the conversation, D281). The kind is what the person reacts to
("这类不用告诉我"), so each kind has a plain name.

| Kind (zh / en) | What it is | Sources | When it is said | Next step it offers | On by default |
|---|---|---|---|---|---|
| **两处对不上 / Two things don't match** (the aha) | Two facts that contradict or leave a gap: a flight lands the night before the hotel starts; a renewal notice with no payment after it and the card expired; an invoice with no matching bank mail; a meeting during a flight; two meetings at once in any of their calendars, today or tomorrow (D222); the calendar and a confirmation mail naming the same thing on different days, within two weeks (D226); any two of one plan's sources on different days: the calendar's hold or event, a confirmation, a mail that mentions it, the person's own words, a public page (D388, §4.1) | mail + calendar + the conversation, joined through the ledger (§9) over 60 days | the morning note; **now** only if it costs something today | a 上网 task that looks it up (Go), never the change itself | yes |
| **在等你回 / Waiting on you** | A real person asked you something (a question, a request, a review) and you haven't answered in 2 working days, or they asked again; D403: only when worth a tap (§4.2: not a relay or a stranger's role address, an ask with words, last asked within 10 working days, nothing sent them since) | mail, GitHub review requests, Discord DMs and @-mentions | the morning note (never "now" by itself; 只说急的: one who asked again or waited 3 working days) | mail: the reply already written in the card, editable, **好，发出去** after 30 s with **撤回** (§4.2); GitHub: read it first (a task, Go) | yes, people only (no lists, no bulk, no noreply) |
| **你在等别人回 / You're waiting on someone** | You asked a question or made a request, and nobody answered in 3 working days, and it mattered (a deadline, money, a person who matters, Mem) | your sent mail | the morning note | a short follow-up draft (Go) | yes |
| **你答应过的 / Something you promised** | A commitment in your own sent mail or messages ("我周五前发给你") with nothing showing it was kept | sent mail (14 days, research/46) | the morning of the due day | find the related draft or files; a draft reply (Go) | yes |
| **快到期和要花钱的 / Deadlines and money** | A renewal, a price going up, a trial ending, a bill or a form due; a quota or allowance nearly used up, saying what the mail leaves out (D388) | mail (+ Mem: the last price) | the morning note, a few days ahead; **now** the day before if unpaid | open the renewal page in Ducter's browser (Go); paying is the person's | yes |
| **计划变了 / A plan changed** | A flight changed or was cancelled; a meeting moved into a clash | mail, calendar | **now** if it affects today or tomorrow, else the morning note | look up options (Go) | yes |
| **开会前 / Before a meeting** | 10 minutes before a meeting with people you have something open with: their last thread, the open item, what you promised them | calendar + the other kinds | in the conversation 10 min before; a silent notification if you aren't in Ducter | — (it is the prep) | yes, only with something open; never for a meeting with nothing open |
| **快到了 / Coming up** (D243) | A flight or a train within 36 hours: when, from where, when to be there (2 h for a flight); a booking confirmed by mail for a time today | mail + calendar (a flight in the calendar is a booking) | the morning note; **now** within 30 h | check the flight's status (Go) | yes |
| **你用的服务 / A service you use** (D243) | Maintenance on their production within 48 h, joined with their trip that day; an outage now; a job failing twice in three days, or once on production; a product they use shutting down within six weeks; a security alert (the bar decides). A building's or a shop's routine notice stays below the bar; one CI run failing on a branch is not a find | service notices in mail | the morning note; **now** for production within 30 h, an outage, a job failing three times | read the notice and say what to prepare / what is failing (Go) | yes |
| **之前说的有变 / An update to what I told you** (D243) | A later notice undoes or changes something already said (a shutdown called off, a flight moved after the heads-up) | mail + the finds already said | **now** | — | yes |
| **你说过的 / Something you said** (D281) | In the conversation, not the accounts: a reminder they asked for (提醒我… / remind me…) that no wait of the partner's keeps; something they said they'd do on a day (我明天要… / I need to … on Friday); the partner's own promise to remind, in answer to the person, with no wait behind it. Never: a recurring ask (a routine's), a question, a guess or a state, the past, a forwarded message | the person's own lines and the partner's (`proactive/said.ts`, code, no model) | at its minute when it has a time (**提醒你：{what}。 / Reminder: {what}.**); else first in that day's morning note, outside the 3 (**你昨天说今天要{what}。 / Yesterday you said you'd {what} today.**); an ask with no day the next morning. An ask goes in every mode, 等你来问 too; a thing they'd do never with it. Not said within 12 h of its moment: let go | — (How I know is their own line: **你说的：「…」 / You said: "…"**) | yes |

Kinds left out on purpose: newsletters, receipts, shipping updates that say it all in the
subject, "you have N unread", social notifications, anything GitHub or the calendar already
pushes. They go to the **没说的 / Left out** count, which the partner says only when asked (D173).

### 4.1 The plan sheet: one coming plan, every source side by side (D388)

*Who:* the heavy developer whose colleague's weekly report puts his talk on the wrong day; the
consumer whose calendar and confirmation disagree; the fresh user who just wants to know which day.
*Feels:* 放心 (two of my sources disagree and it says which says what, before it costs me), 惊喜 (it
came back with the time it said was missing). *First time:* a find in the morning or "now", its
怎么知道的, and maybe one line later; nothing to set up.

- **The sources** (`proactive/plans.ts`, code, no model): within two weeks, every word on one plan:
  the calendar's hold (an all-day event with no place: a `plan` fact, time open) or event, a
  confirmation mail (`booking`), a mail that mentions it without confirming it (triage's `plan`: a
  weekly report, an agenda), what the person said in the conversation (said.ts, their day), and a
  public page a web look read. The same plan by name ("AGI Bar" is "agibar"; three Chinese characters
  past generic words and city names), on days at most three apart.
- **A contradiction** is two sources on two days, said with each source and the weekday, and the next
  step when it costs: **日历上「AGI Bar 北京分享」是 11/21（周六），Lina 的周报写的是 11/20（周五）。时间也没定，
  订票前先跟主办方确认。** Not said when only their own words disagree with their own calendar.
  **Cost of a miss:** sooner first day, travel booked near it, raise it; their words agreeing with the
  calendar lower it; within three days it is "now" (never at night).
- **What it doesn't know** rides the find (**还不知道：几点开始**), and **日历我没改。** when it rests on
  the calendar.
- **The open question** is kept once said and closed by a later source on the sheet (a mail, the
  calendar moved, a page): said once, **补上刚才缺的时间：「AGI Bar 北京分享」11/21（周六）19:00 开门
  （agibar.example.com）。你几点上场页面上没写。**, inside "now"'s room; let go silently when its day
  passes. A quick web look (D380) may close it: no sooner than 30 min after it was said, at most twice
  3 h apart, at most 3 a day, plans within 10 days, and only the plan's name, place and the two days
  leave Ducter. Nothing open: no look, no follow-up.
- **How it knows**, as data: each 怎么知道的 line is one source (**日历 / 邮件 / 你说的 / 网上**), what it
  says, its page; the `noticed` tool's `why` is composed from those lines, so "你怎么知道的？" is
  answered with one line of the partner's and, under it, those lines as code wrote them (D388 (11)).
- **Two precision fixes from hel (D388 (9), (10)):** a first-time sender the person never wrote to,
  asking for a meeting, a call, a link or a deal, is not 在等你回 (asked again or not); and only the
  person looking (a read receipt) assembles the morning note early, never an app reconnecting after
  an update.
- **The replay** (`ducter proactive replay [--days 1–7] [--no-web]`): a second engine in a dry mode on
  the home (scratch folder deleted after, no pusher, no runner, nothing in the person's Log) over the
  last days of the real accounts; it prints what it would have said, with sources, what it held and
  why, and how it knew.

### 4.2 Waiting for your reply: worth a tap, with the reply written (D403, research/164)

*Who:* the developer whose users' mail waits while he codes; the consumer whose friend asked twice;
the fresh user who just wants to answer. *Feels:* before, a chore per find (hel: 11 of 11 held, one
answered by hand two minutes after holding it); after, 放心 (only the ones that matter) and 惊喜 (the
reply is already there, in their language). *First time:* a morning note; under the find, the reply.

- **Said only when worth it** (`detect.ts`, code): a person writing, not a relay (GitHub's and other
  services' notification senders, no-reply, mailers: the service says it, and a mail reply reaches no
  one) nor a role address (sales@, events@, …) they never wrote to; an ask with words (an ask triage
  couldn't name is nothing to answer); last asked within **10 working days** (first seen weeks later
  with nothing since: handled elsewhere); nothing the person sent them since on any service (a reply,
  a new mail asking them, a promise). D388's pitch filter stays.
- **The morning note's, never "now" by itself;** 只说急的 still says one who asked again or waited
  three working days (D232's test, kept as `pressing`).
- **The reply, written before the note is made** (`reply.ts`): the thread with them and up to five
  of the person's own sent mails, read as the watch (in memory, kept nowhere); the cheapest capable
  model, tool-less, writes at most five sentences in the thread's language and the person's voice,
  never a fact the thread doesn't give (an honest holding reply, and **发之前确认：{what} / Check
  first: {what}**), never a code, key or address from the thread. A bracketed blank or no answer is
  no draft; a minute at most; without one the find is as before (**拟个回复** opens a task). Gmail
  only for now; GitHub keeps **先帮我读一遍**.
- **The card:** **回给 {name} / To {name}**, the words in a sunken well (a field while Go is open,
  `lang` set to the thread's), the check line, **好，发出去 / Go: Send** · **先等等 / Hold**.
- **Away from the card** (On hand, a sheet): the reply's first line, quiet, one line, and **先等等 /
  Hold** · **看草稿 / See the draft**, which opens the conversation at the card (it glows once); the
  ask's own `goLabel` is 看草稿 and it carries `draft.first`. Never a Send there: a Go away from the
  card carries no words, and one that does arrive anyway never sends (the card asks again).
- **Go sends once, after 30 seconds (D61 GQ3):** **{n} 秒后发出 / Sending in {n} s** with **撤回 /
  Undo**, then **已发给 {name} / Sent to {name}**. The text as edited rides the Go
  (`decision_resolved.text`); the home stages it (`connections.stage`) and runs it
  (`runApproved`), so it is in 替你做过的. The send action comes from the account's catalog
  (`gmail.reply_to_thread`, else `gmail.send_email`), its input from that schema's own field names
  (recipient, subject `Re: …`, body, thread). 撤回, a refused send (**没发出去，回复还在这里。**), no
  send action (**这个账号现在没法从这里发信。**) or a restart inside the window asks again under a new
  decision (`find_state` `unsent` / `send_failed` with `decisionId`). Never sent unseen; never
  saved into the mailbox.
- **Measured** on the aha week with hel's eleven rebuilt (`aha.ts three --waiting`): waiting finds
  said 8 → 5, false positives 3 → 0, on "now" 4 → 0, every worth one with its draft; the aha six 6/6.

### 4.3 Offers from past the accounts (D458, research/199)

The kinds above read the accounts. Three more places hold what a good partner would offer, and the
morning note reads them too (offers only, never 只说急的, never needs-you, fading like any offer):

| Kind (zh / en) | Place | A lead when | Where it came from (under the words) |
|---|---|---|---|
| 接着可以做的 / A next step | finished tasks (3 days; failures 14) | a merge whose follow-up issue is still open; a report that noticed and left something; a failure whose named issue closed after it; a routine whose last two runs differ | 从 {date}做完的「{task}」想到的 · 从 {date}没成的「{task}」想到的 · 从例行「{name}」最近两次的结果想到的 |
| 记得的 / Remembered | Nowledge Mem (read-only: ≤ 6 memory reads and 2 conversation scans a morning) | a preference meeting a trip, meeting or plan in the next 4 days; a decision whose condition a done task, a closed issue or its date now meets; a conversation with another AI tool (2–21 days old) that stopped with something left | 从你 {date}记下的想到的 · 从 {tool} {date}记下的想到的 · 从你和 {tool} {date}的对话想到的 |
| 你提过的 / You mentioned | the conversation (20 h to 14 days old) | the person said they'd get to something, with no day and no ask to be reminded (those stay D281's reminders) | 从你 {date}说的话想到的 |

Code gathers the leads (`proactive/wider.ts`) and drops what a later task took up or a later line
says is done; the cheapest model (the spotter) picks among at most 24 once a morning and writes
each line and its Go; code checks the words and writes the origin line itself. A "no" is not asked
again for 14 days. With no model, only the two joins code can word (a follow-up still open, a
cause closed now). Go opens a task with Ducter's own instruction; the lead rides along as data; a
task's lead runs where that task ran. Measured with `packages/core/eval/offers/` (research/199 §4).

**What came of a loose end is a fact the spotter reads (D767, issue #357).** Code drops a line
only on what the Log links: the task those very words started (the partner's ack answered that
message), or a later task naming the same web address (identity: host, path; query and `www.`
dropped; twitter.com is x.com). The partner's own answer to those words goes with the lead as
`since`; whether that answer already looked into, researched or settled it is the spotter's to say.
The loose-words pattern is a recall prefilter only, never the judgment. Code never guesses relevance
from shared words for the model (it misled haiku into dropping a good offer). Every date the spotter
reads, and every date in a Go's brief, is the person's own day: the same day the origin line names.

**One writer per data folder (D767, issue #357).** The proactive state (`proactive.json`,
`findings.json`, `watch.json`) has one writer: the engine holding `proactive.lease` (pid, token, a
beat). Another core on the same folder stands by (no pass, look or save) until the lease is free
(its holder stopped, its pid is gone, or no beat for 20 minutes), then reads all three files again
before anything runs. The morning said today is also read from the Log, so a lost state file never
says a second note.

**With several partners (D713 persoffer), a partner's own material is its own leads.** The
gatherer is asked once per partner and reads that partner's tasks (a Keep in rounds is a task, so
the rounds it runs are among them), its own conversation, and — for the default partner only — the
home's to-do pile and Nowledge Mem. The offer is spoken by that partner in its own conversation:
its note, its finds' Go decisions and the tasks those Go cards open are all that partner's. A
routine's own runs stay excluded from offers as before; the fix is that the partner offers from
everything else it owns, never that a routine announces itself.

Asked the way Mem searches (D461, checked live and read-only, research/200): a preference meets an
event only when the memory names that kind of thing (seat, 航班, hotel, 会议 …), or is Mem's own
`preference` sharing a word with the event; decisions by kind (`--unit-type decision`) with the
condition's short words (`once`, `以后再`) and the focus; conversations one cue word at a time
(`下次`, `next time`: Mem's thread search wants every word and ranks by match, not date), 20 deep,
the most recent first, at most three. A source names a tool only when it is an AI tool the person
knows; Mem's own distillers and connectors are the person's own line.

### 4.4 Cross-source findings, in shadow (D502, research/218 #2)

The motivation's two stories (a flight that doesn't match the hotel, a domain that can't renew) are
caught today by detectors written for one shape each (§4: `mismatches()`, `planMismatches()`, a
renewal's `cardExpired`). Principle 21 says what conflicts with what is the model's to judge. So,
beside the detectors and changing nothing they do, a **shadow pass** asks the general question:
*which of these facts contradict each other, or together put something at risk?*

- **What it reads:** the ledger's open facts (§9), the types that can meet (booking, renewal,
  payment, commitment, change, meeting, service, billing, plan; not the asks and replies the
  waiting kinds own): those whose own date is at most a day behind, the soonest first, then news
  of the last 14 days about something past (a payment that failed on Sunday bears on next week's
  renewal), the newest first; 160 at most. A `service` fact whose `what` is `resolved` stays out
  (D729, research/255 B): a resolved incident is not a risk, and the detectors already use it
  to mark `undone`; on hel 30 of 39 shown rows were one stale ALERT/RESOLVED storm. Each fact as
  its id, type, source, label, sender and typed fields: exactly what the detectors read, never a body.
- **Who reads:** the cheapest model of the agent the partner thinks with (`createHarnessAsk` cheap,
  tool-less, its own folder `cross/`), one call (`proactive/cross.ts`).
- **What comes back:** records, no kind: `{facts: [ids], text, why, next, confidence}`, the text in
  the person's language.
- **Code guards invariants only:** a finding citing any id it wasn't shown is dropped (a made-up id
  is a made-up reason), as is one with no facts or no words; one finding per fact set; at most 8 a
  pass; a fact set logged once in 30 days; at most 3 passes and 150 k tokens a day. Nothing outward:
  the pass returns records and has no tools, no task, no message, no push.
- **When:** once a day, after that day's morning note (any mode but 不用主动找我), never awaited;
  a daily pass whose shown fact set is identical to the last one's is skipped (`skipped:
  "unchanged"`; the same rows cannot contradict differently — D729, research/255 B), while an
  asked pass always answers; and on asking: **`ducter proactive cross [--json]`** on the home
  (counts against the day's 3).
- **Where it goes:** the Log only, as `shadow_finds` on the partner stream (no client shows it).
  Each finding carries which detectors' candidates rest only on facts it cites (`alsoBy`; a trip's or
  meeting's heads-up doesn't count) and whether a find on its facts was already said; the pass also
  lists the detectors' joins no finding touched.
- **The comparison:** `ducter proactive week` (§8.1) gains a line per week: passes, findings, how
  many a detector also has, how many only the model has (quoted, with its confidence), how many
  joins only the detectors have.
- **Measured:** `bun run eval:findings --model haiku` (`packages/core/eval/findings/`): 21 ledgers
  (13 true conflicts: the two stories in the detectors' shape and their variants; 6 look-alikes
  that are fine; 2 of noise), each with everyday facts beside its story, scored on the facts cited.
  On haiku: 13/13 found and 0 false findings in both zh and en (D502 for the runs; the ledgers
  were written with the prompt, so this is an upper bound).
- **The verdict (D674, research/247 Brief B; `proactive/shadow-review.ts`):**
  - *The review:* every item the passes recorded since last week's Monday: each model finding
    (with `alsoBy` when a detector has it too) and each detectors' join no finding touched, once
    (a stable id from its source and fact set), with its words, the facts it joined (source,
    header, sender, day: the finding's `rows`, logged with the pass) and what it would do first.
    Once a week the morning note (its first with something unanswered and unsaid) carries
    `shadowReview {count, until}`: one quiet link at the note's foot (D482's row) that fades at
    the next morning. It is never in the notification, never needs-you, never a card of its own;
    a quiet morning with only this offer shows the note unpushed, like D304's. The same list is
    **`ducter proactive review [--week] [--label id=yes|no|stop]`** (frames `shadow_review`,
    `shadow_label`, answered with `shadow_review_result`).
  - *The verdicts:* 应该早说 (yes), 不该说 (no), 这类以后都别标 (a "no" that stops its sort: a
    finding's fact types, or a detector's kind), each a `shadow_labels` event `{runId, findingId,
    verdict, stop?, at}` on the partner stream; the same verdict twice is one event, the latest
    counts, a stopped sort's unanswered items count as "no". Nothing wakes the partner.
  - *The gate (`promoteShadow`, code):* on the weeks that are over (Monday to Sunday in the
    person's zone) with a pass and every item answered: detectors flagged = their joins plus the
    findings they also have; shadow flagged = its findings; found = flagged and 应该早说. It
    passes only when together they found more than the detectors alone and shadow's precision is
    at least theirs (with nothing of theirs answered, theirs counts as 1: the strict reading). A
    detector's shape is *covered* when shadow found all its yes items on two labelled weeks; that
    is reported (`proactive review`, `proactive week`), and the detectors keep running. The Log
    alone reproduces the answer; the model never decides it.
  - *After the gate, and only then:* the morning's candidates gain the fresh (≤ 2 days) shadow-only
    findings not said, not answered 不该说 and not of a stopped sort, as kind `mismatch` offers
    (never urgent, D453's lane), with one read-only look-up step whose data is the finding's words
    fenced as data. Before the gate no finding becomes an `ai_msg`, a need or a task.

## 5. When it speaks: one ladder, one switch

The existing escalation (principle 7: badge → message → push → call) with proactive rungs:

| Rung | What reaches the person | Which finds |
|---|---|---|
| **Left out** | Nothing on screen (D173). The partner knows it and says it only when asked ("还有别的吗？" → "没说的：12 封通知和收据，看标题就知道；1 封像推销。") | everything below the bar |
| **The morning note** (offers, D453) | One message in the conversation at the end of quiet hours; one **silent** notification (Apple's passive level; research/46); the first 3 in full, the rest under **还有几条 / A few more** | up to 6 (有用就说), 3 (每天最多 3 条) |
| **Fold-in** (offers) | While the person is in Ducter, a find that is timely today joins the open living message (principle 7, revised in place, never re-notifies) | today's finds after the morning, up to 10 offers a day in all |
| **Now** | A notification that may come through (time-sensitive, which the phone lets them turn off per app); what one look found is one message and one notification (D388) | only "costs something if it waits a day": a flight changed today, a domain that lapses tomorrow unpaid, a flight or production maintenance within 30 h, a correction (D243). Its own room of 3 a day, not inside the note's 3 (D243); the detectors run every half hour, so a trip ripens without new mail; with no quiet hours set, what can wait six hours waits for 08:00 in the person's zone |
| **Before a meeting** | A line in the conversation; silent notification when away | 开会前 only |

**Quiet hours** (D59, built) hold everything. The only way through at night is a **per-kind
exception the person said** ("航班改了，夜里也叫我"), kept as a Rule in 你的规则 (D89's list,
"删除" removes it). Ducter never proposes one.

**The proactive switch: one chip row** (single choice), on Settings › 账号 above the cards and
mirrored in Settings › 通知 (什么时候找你):

| Chip (zh / en) | Means |
|---|---|
| **只说急的 / Only urgent** | Only the "Now" rung and 开会前 (D226); no morning note |
| **每天最多 3 条 / Up to 3 a day** (a restraint the person chose) | Morning note with ≤ 3 offers at the old floor (50), plus "Now" in its own room of 3 (D243) |
| **有用就说 / Whenever useful** (default, also before the person chose: D250, D453) | Offers batched into the note and fold-ins: up to 6 a note (3 in full), 10 a day, ranked by what was taken up; "Now" in its own room of 3 |
| **等你来问 / Only when you ask** | Nothing proactive; it reads only when asked. Watching stops (no cost) |

**Where the mode came from (D250)** is kept with it: `default` (never chosen; the chips say
**你还没选过，先这样：…**), `chosen` (any chip, in a note or in Settings, even the one already on),
`keep_note` (不再需要 to the morning note, §8). Only `keep_note` is ever offered back.

Why the default is not a cap of 3 any more (D453, research/197): false alarms are the main failure
*for interruptions* (ProactiveBench, KnowU-Bench, private research, 2026-11-09); for a quiet line that needs nothing the
cost is a glance. On hel the cap never bit (the most on a morning was 5, on 有用就说); what bit was every
find being a needs-you card (13 of 17 cleared by hand) and the Holds raising the bar. 3 in full still fits
one phone screen; the rest fold.

**Offers vs interruptions (D453).** Every find said in the morning note or a fold-in is an *offer*: its
decision carries `offer`, so no client counts it as needs-you or lists it on On hand, the mini window,
the menu bar or the talk's cards; it has its one Go and no 先等等 (letting it be is the hold); at the next
morning (or its date) it fades: resolved hold by default, its words in the muted ink, no button, no
已跳过, nothing said. A "now" find stays an ask. An urgent find of a kind whose interrupt bar the
person's Holds raised past its cost comes as an offer instead (folded in, never pushed).

### 5.1 Why it stayed quiet: 今天看了什么 / What I looked at today (D226)

*Who:* anyone who chose a mode and has heard nothing; the heavy developer checking it works.
*Feels:* before, "is it even on?"; after, 放心: it looked, and here is why it said nothing, or what
is broken. *First time:* under the chips in Settings › 通知 / Notifications, one quiet button.

- **Closed:** the button **今天看了什么 / What I looked at today** only. If reading closely is
  failing, one line shows above it without opening, in plain words: **没法细读你的信：这台电脑上没装
  {agent}，现在只看得到标题。** (also `signed_out`, `no_agent`, `failed`).
- **Open** (in place, the sunken panel 看了哪些 uses), counts only, one line each, only lines
  with something: **看了 152 封信、3 个日程** · **12 封通知和收据，看标题就知道** · **细读了 20 封，记下 4
  个任务** · **跟你说了 0 个** · what is held now, each under its one reason (**不急，没说（你选了只说急的）**
  · **留到早上 08:00 那条** · **不值得打扰你** · **今天已经说满 3 条** · **你说过这类不用告诉你的** ·
  **这个月的额度用完了** · **急的在免打扰时间里**) · **手机和浏览器都没开通知** · **正在补看之前的信** ·
  the honest line **这里只有数字，不留信的内容。**
- The reasons are computed live by the same tests the note uses (`engine.ts` `day()`), so the
  panel never disagrees with what happens next. Never a subject, a sender or a find's words.
- **The partner says it once** when reading keeps failing (3 failures in a row over ≥ 30 min),
  and nothing when it works again.
- What dots surfaced for its first users (public hands-on reports, Sept–Oct 2026, DOCUMENTED):
  a speaking engagement on one date in the calendar while the confirmation said another (Fast
  Company), and a warranty mail that needed an answer (The Neuron). The first is now one of
  两处对不上's joins (§4, D226); the second is 在等你回 only when a person wrote (unchanged until
  the eval shows the bar is too strict).

### 5.2 The attention budget, measured (D871)

Every rung above has its own cap; the promise is the sum of them, as the person feels it on one day
(motivation.md: "a handful a day at most, batched into one message instead of a stream of pings,
and held overnight"). One budget holds the sum, and `ducter check run attention-week` measures it on
the home's last 7 days (the day in the quiet hours' zone):

| Line | Budget | Why |
|---|---|---|
| Interruptions a day (a push that asks, a "now" note, a live call's question) | ≤ 5 | a handful: three "now" finds (D243) and a couple of task asks fit; a stream does not |
| A "now" note in quiet hours | 0 | quiet hours hold everything (D59); only a kind the person said may wake them, which the check can't see, so it names the day |
| Asks raised at night | one morning push | held to the end of quiet hours and sent as one (counted: held, delivered later) |
| Ordinary to-do offer cards a day | ≤ 3 | D781 |
| Offers with a find a day (the morning note's, fold-ins, the picks) | ≤ 10 | D453 |

A push of finished tasks alone is the person's own **做完了也说一声 / Also say when something's done** and stays outside
the five (shown beside them). It is one push at most once an hour, saying how many finished and naming the first
one or two (D872); a failed task still pushes on its own, with the asks. Tasks that end done with no ask on the way are counted next to the
interruptions: silence is what the budget protects. Core logs each notification it sends
(`push_sent`: why, how many, never words) and the check reads those; days before them are replayed by
the pusher's rules. An offer card is never pushed (D453); a time-sensitive to-do offer (D781) is.

## 6. The morning note

- **When:** at the end of quiet hours (08:00 by default), in the person's zone. If they open
  Ducter earlier, it is assembled then. Never at a fixed time that could wake them.
- **What:** one partner message, the partner's own voice, first person, plain, dates and
  amounts exact, no exclamation marks:
  1. a greeting at most: **早。 / Morning.** It never says what or how much it read (D173):
     restraint is what makes it trustworthy, not a count;
  2. up to 3 finds, each **≤ 2 sentences** (zh ≤ ~60 characters; How I know and the two learning buttons share one row), most costly first, each with
     its one next step as a Go button (D73 labels), **先等等 / Hold**, and **怎么知道的** folded;
  3. no **没说的** line: what was left out is the partner's to say when asked (D173).
- **Length:** the whole note fits one phone screen at 390 × 844 without scrolling.
- **Silent days:** when nothing clears the bar and Ducter holds nothing for today there is **no
  message, no notification and no line anywhere** (D173): silence means success. The partner knows
  it looked, and says so if asked.
- **Ducter's own side (D281):** after the greeting, one line only when it holds something: the
  reminders the partner set for today (**今天 15:00：提醒你交水电费。 / At 15:00 today: remind you to
  pay the utility bill.**) and cards waiting on the person for over 12 hours (**还有 {n} 个等你定，最早的是
  {when}的。 / {n} things are waiting on you, the oldest since {when}.**), each card named once,
  never again. A day with only this line still sends the note (passive). What finished overnight is
  not repeated: the partner said it when it happened.
- **It always comes, once (D281):** a home that wasn't running or awake at the hour (a restart, a
  night update, a Mac asleep at 08:00) makes the note at its next tick, up to 4 hours late; later
  than that the day is skipped rather than sent as a "morning" note in the afternoon. A home that
  never had a morning (just set up) starts with tomorrow's.
- **With several partners (D713 persoffer), each partner's own offers are its own note.** A
  partner with something to offer posts its short note (**早。 / Morning.** and its finds) in its own
  conversation, under its own name; a partner with nothing posts nothing; the home's own questions
  and the to-do pile stay the default partner's. Attention is the person's: the day's one budget
  (OFFERS_A_DAY, or the chosen 3) is split round-robin over the partners with something, and there
  is one notification for the morning — its title is the partner with the most offers (or their
  names on a tie); when several partners speak, each one's name leads its clause in the body, and a
  tap opens the partner with the most at its first offer (D497 (4)). Quiet hours, rules, weights and
  learning stay per person; every event about an offer is recorded with the partner whose it is.
- **On the lock screen:** the notification's title is the partner's name, its body the finds'
  own first clauses ("ducter.dev 11/16 到期还没续费；11/21 那晚还没订到住处"), never an "N things"
  summary (D173). It goes
  through D159's encrypted path; previews follow the phone's own "显示预览" setting (no new
  Ducter setting). Tapping opens the note.
- **Let be (D453):** an offer nothing came of fades at the next morning (or its date, if sooner): its
  words stay, muted, with no button and no word about it; it never sat on 任务. It is not said
  again unless something changed (a later notice on it is still news). A "now" find not acted on
  quietly becomes **已跳过 / Passed** at its date, as before.
- **Answered by a reply (D767, issue #357; D258):** 回复 on a find with words settles its card
  as answered (`reply`: the find passes, a hit); the words go to the partner as they are, and doing
  what they ask is work like any other. A drafted reply's card (D403) and the to-do picks keep
  theirs. A find's card with no find behind it (lost, or past its 45 days) fades the next morning;
  an offer is never counted among the things waiting for the person.

## 7. Following through: a find becomes a task only on Go

Every find offers at most one next step, as a decision (D61's effect ladder):

| Step | Effect | Default | After Go |
|---|---|---|---|
| Look it up (the hotel's site, the registrar, rebook options) | reads the web | **Go** label names it; default **Hold** (background-raised asks never auto-run) | a task with 上网 on the device that has it (D157), reports back in the conversation |
| Read it first (a PR, a long thread) | reads | Hold | a task; its report is the write-up |
| A draft (follow-up, a form) | writes nothing outside Ducter | Hold | the draft is shown whole in the conversation; a second Go **存成草稿 / Save as draft** or **发出去 / Send** writes once (D96) |
| A reply to someone waiting (D403, §4.2) | sends one mail, on Go | Hold | already written in the card; Go sends it after 30 s with **撤回 / Undo** |
| Pay, accept, change a booking | the person's own | — | Ducter opens the page and stops (takeover, D48) |

Asks raised by background work **expire into Passed** with the find's date (the Grok bot's
30-minute expiry is too short for a morning note; the find's own deadline is the honest limit).

## 8. Learning from reactions

- Under each find, two quiet text buttons: **有用 / Useful** and **这类不用告诉我 / Don't tell
  me this kind**. The second becomes a Rule in **你的规则** worded in the kind and the sender
  ("Cloudflare 的续费提醒不用告诉我"), removable with **删除**. One tap, said back once:
  **好，这类以后不说了。** No settings page for kinds.
- **Implicit signals rank, never gate (D453).** Per kind and per sender, a weight: Go, 有用 and a
  reply about it ×1.5; Hold ×0.85; an offer that faded ×0.95; within [0.5, 3]. The morning orders
  offers by urgency, the person's focus (D368), then cost × weight. One slot goes to the costliest find
  of a kind not offered for three days when every kind picked was offered lately (silence never ends a
  kind); at most two of one kind among the three shown in full. Only 这类不用告诉我 stops a kind.
- **The interrupt bar per kind:** three "now" finds of a kind held or left in 14 days raise it +10 (to
  90); Go and 有用 lower it 5. An urgent find under it comes as an offer.
- **Nothing pauses for silence (D453).** The three-unread pause and 早上那条还要吗？ are retired; a
  home the old rule paused resumes. `keep_note` homes (only urgent by 不再需要) hear the morning note
  offered back once (NOTES_REV 3). The partner never brings up an offer left alone (persona).
- **Offered back once (D250)** when what the notes can notice changed materially (`NOTES_REV`; 1 =
  D243): a home on 只说急的 by `keep_note` hears, the next time the person writes, **现在我能提前告诉你
  航班、维护、扣费这些了。要每天早上说几条吗？** with **好 / Yes** · **不用 / No thanks**. No answer keeps
  只说急的; 好 restores the mode before; either answer is a choice and is never offered again. A
  mode the person chose is never re-offered.
- People: who the person answers fast, who reviews whose PRs, what money they watch, goes to Mem
  as distilled facts only when the partner is sure (§9).

### 8.1 Counting the aha (D464, research/201 ★4)

D453's bar is "one offer in twenty taken up is the aha". Ducter counts it itself, from the Log,
read-only: **`ducter proactive week [--weeks N] [--json]`** (N 1–12, default 2) on the home the
CLI follows. Per week (Monday to Sunday in the person's zone; the current one to today), a find
counted once, in the week it was first said, with everything that came of it later:

| Column (zh / en) | From the Log |
|---|---|
| 提了 / offered | the first `finds` note that held it (a fold-in's repeat is not a second) |
| 打开 / opened | `find_opened`: 怎么知道的 opened, or 还有几条 brought it into view |
| 好 / Go | `decision_resolved` go by the person, or `find_state` go / sending / sent |
| 有用 / useful | `find_state` useful |
| 回了 / replied | a `user_msg` replying to that find (D236), or its card answered by a message |
| 先等等 / hold | Hold (a chat app, an old client) |
| 不用说 / muted | 这类不用告诉我 |
| 淡了 / faded | passed or faded (`find_state` passed, a default Hold) with none of the above |
| 还在 / live | none of the above yet |

**Taken up** = Go, 有用 or a reply; the line compares taken up ÷ offered with 1/20. **Any
response** (opened, taken up, held, muted) is shown under it, never against the line: opening is
curiosity or doubt, not an aha. Offers are cut by where they came from (**账号 / Accounts** for
the D165 kinds, **任务 / Tasks** next_step, **记忆 / Memory** remembered, **对话 / Conversation**
said and loose_end, **待办 / To-dos** todos) and by kind; **interruptions** ("now", 开会前: each a
time-sensitive notification) are counted apart; the finds taken up are quoted by their words; the
weights now (§8) close it. `find_opened` is logged by core once per find and what, only for a find
it said, from the web and Mac clients' `find_open` frame; it never moves a weight and never wakes
the partner. A reply typed without 回复 on the find is not counted (an undercount, said so).

It stays the author's instrument: no line in Settings, no partner answer yet. A count of what the
person answered, shown to the person, reads as a scorecard of them, and D453 promised Ducter never
minds being left alone (放心). The partner answering "你这周提醒得怎么样" from the same report is in
`todo.md`.

## 9. Privacy

- **Mail itself is never kept.** The broker logs action, read/write and a ≤ 200-character
  summary (built). Triage sees headers and a 2 KB snippet in a batch; the full body is read only
  by the stage-3 judge or a task the person approved, and is never written down.
- **The findings ledger** (`<dataDir>/findings.json`, 0600, on the home): typed facts only, each
  with a pointer (message id, event id) and the date it stops mattering: bookings (kind, place,
  dates), renewals (what, expiry, amount), payments, commitments (to whom, what, by when),
  waits (thread, since). Facts expire 30 days after their date. Removing an account drops its
  facts. This is how two mails weeks apart can meet without re-reading the inbox.
- **Mem** gets only durable gists the partner is confident about ("Lina 在 mem 组，PR 常找你
  review"), with the usual **记下了 / Noted** line and provenance, under the existing **记住事情**
  switch. Never a quote from a mail.
- **Per account:** each app in the card has **自己留意 / Watch on my own** (on by default for
  mail, calendar, GitHub; Discord and Slack watch only @-mentions and DMs). Off, it is read only
  when asked. **不让 Ducter 看这个 / Don't let Ducter read this one** excludes an account
  entirely (the existing `policy.deny`, now with a control).
- **Reading is logged and visible on asking:** the card's status line says only the plain state
  (D173), and **看了哪些 / What I read** under ⋯ opens today's reads (the `connection_call`
  summaries) in place; counts live only there.
- **The honest line** stays on every card: where mail passes (OOMOL's servers, or your own
  machine) and **它读到的内容会给你的 AI 账号看，别人拿不到。**
- **Personas:** accounts are the person's; only the first persona watches them by default
  (product-model §5).

## 10. Cost: the cascade, with oo

| Stage | Runs | Cost |
|---|---|---|
| 0. Look | **oo:** a model-free scheduled read through the broker (`gmail.fetch_emails` newer than the last look, with what waits from a failed reading, every 10 min; calendar every 15 min, the coming two weeks (D226); GitHub notifications every 10 min; Discord mentions and DMs every 10 min), because oo has no triggers (`OO_NOT_WATCHABLE`). **OpenConnector:** Provider Triggers with a checkpoint (built for waits). | no model; oo or OpenConnector calls |
| 1. Rules | code: drop bulk (`List-Unsubscribe`, Promotions/Updates) except a service's notice whose subject or sender says it may need the person (maintenance, outage, failing job, security, billing change, shutdown, booking, delivery; D243: at most 60 a day, receipts and Promotions never), the person's own sends (kept for the waits/commitments ledger only), already-read-elsewhere, muted senders and kinds | none |
| 2. Triage | the cheapest capable model over batches (≤ 20 items, headers + snippet), only when stage 1 passed something: kind, typed facts, who's waiting, confidence | ~5–15 small calls a day for a typical inbox, plus at most 3 batches of notices (D243; ≤ ~24K tokens a day, INFERRED) |
| 3. Judge | the partner's model over at most 10 candidates (urgent first), once before the morning note and, during the day, only for what can't wait (urgent, or due today); at most 4 runs a day, a verdict remembered per candidate and content hash; past that, or with the sources over budget, code's tests (D174) | ≤ 4 calls a day; 8 in a synthetic busy 24 h of 144 looks (`proactive-cost.test.ts`) |
| 4. Say | the morning note, fold-ins, "Now", rendered from typed finds | none |

**Budget (D729, research/255 A):** each source has a monthly model budget, the person's
setting — Settings › Notifications › **每月额度**: 2M, 4M, 8M or 不限, **4M by default**. This
home's own heavy mailbox spent 2M in 21 days (~95k a day → ~2.9M a month), so 4M keeps a heavy
month inside one default, the urgent reserve included; the old code-only 2M died on the 21st and
froze the funnel. Triage and the judge both count; a judge call is shared by the sources its
candidates came from, and cache reads count at a tenth (D174). The card's detail shows **这个月用了 3%**
(0% with 不限). At 90% of the budget that source drops to **只说急的** for the rest of the month
(the others don't): the normal funnel stops, but a real lane keeps reading — stage1's code rules
pick the mail that can be urgent (a notice, a booking, a renewal, a payment), at most 20 items and
20k tokens a day, and only urgent finds are said from it; the reserve's end stops reads too. Nothing
is marked seen unread: what the cap does not read waits (pending) and, when the month rolls, a
source the cap silenced gets the D226 catch-up look so what it held back is read. When the budget
runs out the person hears it **once, plainly, with the one action** — the cap line and a card whose
Go raises the month's budget to the next clean number (D650's shape) and sets it; Hold leaves the
month on 只说急的. "Only when you ask" costs nothing.

**Paced by day (D958).** A month is not spent in its first week: a source's day has room for what
its month has left (to the soft cap) over the days left, so a quiet day's room carries forward, and
each watched account of the source gets an equal part of that room, so a busy Slack never eats the
mail's. An account past its room reads only the urgent lane until tomorrow, silently (tomorrow reads
again); what it did not read waits, never marked seen. Measured: hel's 8M December was spent by the
8th at about 0.9M a day before this.

## 11. The first account: one moment, one question

1. The person taps **用这些账号** (oo) or **检查并添加** (a key). The card lands (§12), and
   **the partner speaks in the conversation**, not a toast:
   **已经能看你的 Gmail、日历、Discord 和 GitHub 了。要不要我现在看一眼最近两周，挑出要你管的？**
   · **好，看一眼 / Take a look** (the default) · **以后再说 / Not now**.
2. Go: a read-only look (stages 1–3 over 3 days), said within about a minute:
   **有 1 条要你管：Lina 周一问你 #2141 什么时候能 review，今天又问了一次。**
   (with its next step), or **最近两周没有要你管的。** Never how much it read (D173). Meanwhile, silently, the
   60-day backfill fills the ledger with bookings, renewals and commitments (no message).
3. Right under the answer, the one question, with a default:
   **以后我自己留意着：可能有用的，每天早上放在一条里，看不看都行；等不到明天的才叫你。这样行吗？**
   · the chip row, with **有用就说** already selected (D250, D453).
   The answer is the chip row's value; the partner says nothing more about it.
4. **Silence is yes (D250):** watching starts when the account is added (new mail only), on
   **有用就说** (D453). The quiet look back waits half an hour for the offer's answer, so a yes runs
   the look the person is waiting for first; then it goes on its own. What can't wait may be
   said "now" meanwhile. A home that never saw the question gets it once, under its first
   morning message.
5. **Chosen elsewhere** (the chips in Settings, or "Not now" to the look): each source that never
   had its look back gets it at once, silently: the last 3 days in full and 60
   days of subjects that may hold a booking, a renewal, a payment or a promise (the mail
   service is asked only for those; calendars a month ahead) (D226).

Saying it works too: "帮我盯着邮箱，有要紧的告诉我" with no account leads to the one tap (oo
signed in) or the add form, then the same three steps.

## 12. The accounts card (D166): a character sheet for a source

D161's language, for where accounts come from. One card per source: **oo**, **OOMOL** (Hosted),
an **OpenConnector** of your own, or **another MCP server**. Nothing new to learn: the
mailbox (private research, 2026-11-09 §5's unlabeled winner, 5/5), app tiles, chips and the in-place detail are
existing parts; the app tile is literal (an app's rounded square), not a metaphor.

1. **Who:** the source's clay mailbox at 120 (phone 104) on the sunken oval, its colour saying
   where it runs (OOMOL's accent orange for oo and Hosted, the working blue for your own
   OpenConnector, muted for another server). The lid lifts a little while it looks; asleep (only
   when asked) it is still; signed out or refused, grey in mist. Its name under it: **oo 里的账号
   / Accounts in oo**, **OOMOL**, the name you gave your OpenConnector, the server's name.
2. **How it is: one status line** (D161 (2), muted ink; exceptions in their ink):
   - watching: **在留意 / Keeping an eye out**; the morning note paused itself: **已暂停 / Paused**
     (D173: the plain state, never a read count; counts are under ⋯ 看了哪些);
   - only when asked: **你问起来才去看 / Reads only when you ask**;
   - signed out of oo: **oo 退出登录了 · 在终端里运行 oo login** (failed ink);
   - refused key: **密钥失效了 · 换一个** with **获取密钥** (failed ink, D158);
   - nothing connected there: **OOMOL 里还没连账号 · 去连一个** (D158).
3. **What it can read: a tray of app tiles.** Each connected account as a small clay tile
   (rounded square, 48; phone 52) with the app's printed mark (official marks where their
   guidelines allow, as D146), the app under it (**Gmail**, **日历**, **GitHub**: the service's name,
   never the account's own display name, D192) and, when the app has more than one account here,
   whose it is in a few letters (**weyl.gu** at a mail provider, **nowledge-labs** at a company; the
   whole address when two would read the same). A tile not watched sits flat and a little faded; a
   tile oo or OOMOL can't reach is grey; a tile the person said not to read says **不看**. A
   dashed tile at the end, **在 oo 里再连接一个 / Connect another in oo**, opens oo's or OOMOL's
   page (accounts are connected there, not in Ducter).
4. **Tap a tile → its detail in place** (never a floating layer), in three bands (D192): the app's
   mark, **Gmail**, **ada@our.example · 最后看过：2 分钟前** (nothing when it never looked); then
   **会看** · **新邮件的发件人、标题和开头几行；要细看才读全文** and **先问你** · **发信、回复、存草稿、改标签、
   删除** as a label column beside the words; the **自己留意 / Watch on my own** switch (Discord: **只看 @你
   和私信**); **这个月用了 3%** when watching; at the foot, quiet: **不让 Ducter 看这个** (and for
   oo: **要退出登录，去 oo 里**). A calendar tile adds a fourth band, **看哪些日历 / Calendars it
   reads**, one switch per calendar in that account (D222, `calendar.md` §4).
5. **The proactive chips** (§5) sit once above the cards, titled **发现了就说 / When
   it notices something**; with a single source the page reads as one sheet.
6. **One connection line, last:** where what it reads passes, worded by what the card holds
   (**经过 oo · 邮件和消息会经过 OOMOL 的服务器 / Through oo · your emails and messages pass through
   OOMOL's servers**, D192), then one row: **看了哪些 / What I read** (opens in place: today's reads,
   one line each, and the honest line about the AI account) at the start and the foot's stop at the end.
7. **Foot:** one destructive text button, **不用 oo 里的账号了 / Stop using the accounts in oo**,
   confirmed inline: **不用了以后它就看不到这些账号；记下的事还在「记忆」里，可以忘掉。** ·
   **取消** · **停用**.
8. **Default text: five lines** (name, status, tile labels, the connection line, the foot).
   Everything else is one tap away.
9. **Phone:** the same sheet in one column; tiles wrap four to a row; the detail opens in place.
10. **Add one:** **添加 / Add one** steps back to a quiet text button under the cards (adding
    a second source is rare; the primary button no longer invites it).
11. **Motion** (ui.md tokens; reduced motion: none): the card lands with the mailbox's equip
    snap (D65) on the first add; the lid lifts 3 pt for 600 ms when a look runs (at most once a
    minute on screen); tiles enter one by one (40 ms stagger, 220 ms enter); chip squish (D161).

### 12.1 Prototype review (2026-11-10, against D36)

Shots in `.shots/accounts/` (headless Chromium, 1340 wide, still, zh and en): `01-before-after`,
`02`–`04` the first account, `05-morning` (lock screen, the note, a quiet day), `06`–`07` the
aha find, its task and the new rule, `08-kinds`, `09-mac-page` (four sources, Gmail's detail and
看了哪些 open), `10-mac-stop`, `11-phone`; today's real views in `current/` (Mac headless from
the desktop's own renderer, phone from a scratch core with a fake oo).

- **好用:** the one decision a person makes (how it tells them) is one chip row with a default;
  everything about an app is one tap on its tile. The first add asks two things in a row
  (look now? then the cadence); each has a default, but it is two taps, not one. Acceptable,
  because the first answer is the reward that makes the second question make sense.
- **顺滑:** the first add flows from the tap into the conversation without leaving it; the
  aha find goes find → Go → task line → result in one column. The morning note with three
  finds fits one phone screen only after folding How I know and the two learning buttons onto
  one row and keeping each find to two short sentences (first draft overflowed by a third of a
  screen); the build must hold that budget (zh ≤ ~60 characters a find).
- **赏心悦目:** the mailbox hero gives each source a character, and the four colours read as
  four places at a glance; the app tiles read as apps, unlike the round tokens in private research (2026-11-09) (read
  as letters). The drawn mailbox and glyphs are stand-ins; real clay art and marks are owed
  (`todo.md`). The English connection line wraps on the phone ("…OOMOL's servers"); the build
  needs a shorter en form.
- **放心:** restraint (D173): it speaks only when something needs the person, and a quiet day is
  silent everywhere; 看了哪些 under ⋯ shows each read for whoever wants to check; every next step
  waits for Go; "这类不用告诉我" lands in 你的规则 where it can be undone. Not shown and owed: what a person sees in Mem after a find (记下了).
- **惊喜:** the first look answers within a minute with a real person waiting; the flight/hotel
  join and the task that comes back with the price are the moments the author named. Owed: the
  mailbox lid lifting on a real look, and the equip snap on the first add, at full motion.

## 13. Words (zh / en; D78 spacing; ★ new keys)

| Key | zh | en |
|---|---|---|
| ★ `proactive.title` | 发现了就说 | When I notice something |
| ★ `proactive.urgent` · `.three` · `.useful` · `.off` | 只说急的 · 每天最多 3 条 · 有用就说 · 等你来问 | Only urgent · Up to 3 a day · Whenever useful · Only when you ask |
| ★ `note.open` | 早。 | Morning. |
| ★ `note.left_out` (the partner's, said only when asked; never on screen) | 没说的：{list}；还有 {n} 条没说 | Left out: {list}; {n} more not said |
| ★ `find.useful` · `find.mute` | 有用 · 这类不用告诉我 | Useful · Don't tell me this kind |
| ★ `find.muted` | 好，这类以后不说了。 | OK, I won't mention this kind again. |
| ★ `find.passed` | 过了 | Passed |
| ★ `kind.*` | 两处对不上 · 在等你回 · 你在等别人回 · 你答应过的 · 快到期和要花钱的 · 计划变了 · 开会前 | Two things don't match · Waiting on you · You're waiting on someone · Something you promised · Deadlines and money · A plan changed · Before a meeting |
| ★ `first.offer` | 已经能看你的 {apps} 了。要不要我现在看一眼最近两周，挑出要你管的？ | I can read your {apps} now. Want me to look through the last two weeks for anything that needs you? |
| ★ `first.go` · `first.no` | 好，看一眼 · 以后再说 | Take a look · Not now |
| ★ `first.ask` | 以后我自己留意着：每天早上把值得说的放在一条里，最多 3 条；急的随时说。这样行吗？ | From now on I'll keep an eye out: one note each morning with up to 3 things, and anything urgent right away. OK? |
| ★ `note.pause` | 早上那条还要吗？ (retired by D453; never asked now) | Keep the morning note? |
| ★ `find.more` · `find.fewer` (D453) | 还有几条 · 收起 | A few more · Show fewer |
| `note.keep` · `note.no_more` | 保留 · 不再需要 | Keep · No more |
| ★ `proactive.note.default` (D250) | 你还没选过，先这样：早上把值得说的放在一条里，最多 3 条；急的随时说。 | You haven't chosen yet, so for now: one note each morning with up to 3 things; anything urgent right away. |
| ★ the re-offer (D250; core words) · `note.again_yes` · `note.again_no` | 现在我能提前告诉你航班、维护、扣费这些了。要每天早上说几条吗？ · 好 · 不用 | I can now tell you about flights, maintenance and billing changes ahead of time. Want a few each morning? · Yes · No thanks |
| ★ `card.status.watching` · `card.status.paused` | 在留意 · 已暂停 | Keeping an eye out · Paused |
| ★ `first.answer` | 有 {k} 条要你管： · 最近两周没有要你管的。 | {k} things need you: · Nothing in the last two weeks needs you. |
| ★ `card.status.asked` | 你问起来才去看 | Reads only when you ask |
| ★ `card.oo_out` | oo 退出登录了 · 在终端里运行 oo login | oo is signed out · run oo login in a terminal |
| ★ `tile.reads` · `tile.asks` | 会看：{what} · 先问你：{what} | Reads: {what} · Asks you first: {what} |
| ★ `tile.watch` · `tile.mentions` | 自己留意 · 只看 @你 和私信 | Watch on my own · Only @-mentions and DMs |
| `tile.trouble.unsupported` · `tile.trouble.reconnect` (D402) | 读不了 · 要重新连接 | Can't read it · Connect it again |
| `tile.trouble.unsupported.chat` | 这个连接还读不到 @你 和私信，所以 Ducter 没在看它。是还不支持，不是你哪里没设好。 | This connection can't read @-mentions or DMs yet, so Ducter isn't watching it. It isn't supported yet; nothing is wrong on your side. |
| `tile.trouble.reconnect.note` · `.go` | {source} 说这个账号要重新连接一下才读得到。连好以后 Ducter 会自己接着看。 · 去 {source} 重新连接 | {source} says this account needs connecting again before it can be read. Once it's connected, Ducter picks up watching by itself. · Connect again in {source} |
| ★ `tile.exclude` · `tile.signout_oo` | 不让 Ducter 看这个 · 要退出登录，去 oo 里 | Don't let Ducter read this one · Sign out in oo |
| ★ `tile.more.oo` | 在 oo 里再连一个 | Connect another in oo |
| ★ `card.read_list` | 看了哪些 | What I read |
| ★ `card.stop` · `card.stop.ask` | 不用 {name} 了 · 不用了以后它就看不到这些账号；记下的事还在「记忆」里，可以忘掉。 | Stop using {name} · Once stopped, it can't read these accounts. What it noted stays in Memory, where you can forget it. |
| ★ `card.budget` | 这个月用了 {p}% | {p}% of this month's budget used |
| `acct.remove.ask` (built) | 移除 {name}？Ducter 就看不到这些账号了。 | Remove {name}? Ducter won't read these accounts anymore. |

Retired by D166 when built: the row's **{apps} (2) · …** line and the source line as a second
line (the tray and the connection line say them), **加一个** as the page's primary button.

## 14. Build steps (for `todo.md`; each a small PR with tests; 1–9 built 2026-11-10, §1.1)

1. **Watch for oo** — a system watcher per source on the routine engine (D114: budget, unread
   pause, review): model-free scheduled reads, checkpoints by newest id/time in the waiter table.
2. **Stage 1 rules + the findings ledger** (`findings.ts`, 0600, expiry, drop on remove).
3. **Stage 2 triage** on the cheap model, typed output per kind; **the triage eval**: built
   on synthetic inboxes (`packages/partner/eval/proactive/`); a labeled set from the author's
   real inbox, private, outside git (like research/15), is still owed for a live run.
4. **Stage 3 judge + the morning note** as a typed `finds` report rendered by the core (like
   the living message), nothing on a silent day (D173), the passive notification (D159 path).
5. **The first-account moment** (§11) and the chip row (settings: `proactive`).
6. **Reactions:** 有用 / 这类不用告诉我 → rules; per-kind bars; the 3-unread pause.
7. **Follow-through:** each find's one next step as a decision; drafts kept in Ducter.
8. **The card** (D166) on Mac and phone; `policy.deny` control; 看了哪些.
9. **Meeting prep** and **Now** (time-sensitive) last, after the eval shows the bar holds.
10. Live trial on the author's oo with a scratch home, like the 2026-11-09 one.

## 15. The author's calls (decided 2026-11-10: "按建议", every default below)

1. **Seven kinds**, all on by default except as noted (Discord/Slack: mentions and DMs only).
   **Default: yes.** Alternative: start with three (two things don't match, deadlines and
   money, waiting on you) and add the rest after the eval.
2. **Cap 3, one morning note, silent on nothing days** (D173: no header line either). **Default: yes.** Alternative: a one-line "nothing today" message every morning.
3. **"Now" only for "costs something today and needs you"**, time-sensitive, inside the cap;
   night only by a per-kind rule the person said. **Default: yes.**
4. **Watching starts at the default when the account is added, and the one question stays with
   that default shown** (D250, 2026-11-13: "默认策略需要有主动 ai"; this call's first answer is in
   the decisions log).
5. **The first look: 3 days for "waiting on you", plus a silent 60-day ledger backfill.**
   **Default: yes** (replaces D101's 14/60).
6. **oo is watched by model-free polling** every 10 min (15 for calendars). **Default: yes.**
   Alternative: wait for oo to grow triggers (then nothing proactive for oo users).
7. **The card** as §12: mailbox hero, app tiles, chips above the cards, one destructive.
   **Default: yes**; the human comprehension test of tiles and mailbox still owed.
8. **Meeting prep 10 min before, only with something open.** **Default: yes.**

**Still open** (carried from Draft 3): the triage eval set (build step 3); a Linux home without
a desktop for self-hosted Google consent; several personas reading the same accounts (default:
the first persona only); a watcher over a browser profile (v2); the human comprehension test of
the mailbox and the app tiles (with D65's).

# Part B. The broker and the setup, as built

Unchanged mechanisms (D96, D122, D158), kept for reference. Proactive words in this part
(watchers, the cascade) now mean Part A's.

## 16. Where connections live

- **Ducter doesn't hold provider accounts. The user's OpenConnector does** (D96). It is either
  OOMOL Hosted or their own self-hosted OpenConnector. Ducter attaches to its MCP endpoint
  through Ducter's own broker in the control plane on the computer Ducter lives on:
  - OOMOL Hosted: `https://connector.oomol.com/v1/mcp` with `Authorization: Bearer <API key>`,
    the key made at `console.oomol.com/api-key` (D158, research/44);
  - self-hosted: `<base>/mcp` with a Bearer runtime token from its Access page.

  Any other MCP server attaches the same way.
- **Or the user's oo does** (D122). With OOMOL's `oo` CLI signed in, Ducter reads the accounts
  connected there by running oo itself (§18.4). There is no token at all on Ducter's side for
  this kind: oo's sign-in stays in oo.
- **The token lives only in Ducter.** It is kept in `<dataDir>/connection-tokens.json` (0600).
  It never appears in a harness's config, env, args or files, never in the Log, and never in
  a client frame.
  - The one rule for every secret (D102): a 0600 file in the data folder, read only by the code
    that uses it. `keys.env` holds the keys a harness itself needs (each passed only to that
    harness), and the token file holds what only the broker needs. Nothing loads either into a
    process environment, and every harness child's environment is an allowlist that strips
    any other key or token, so the token can't leak through one either.
  - macOS Keychain is a later option for both.
- **Shown in Settings › 账号 / Accounts** (D150), one card per source (draft D166, §12); the
  devices stage may later stand the mailboxes on the home's island through `homeMailboxes()`
  (web) / `HomeMailboxes()` (desktop), not called yet.
- **Workers never hold a token.** A task on a worker reaches a connection through the main's
  tool server.

## 17. Architectures compared

| | A. Harness-native MCP | B. Ducter embeds a connector engine | C. **The user's OpenConnector behind Ducter's broker (D96)** |
|---|---|---|---|
| Shape | Vendor or community MCP servers, with their tokens, in each session's `mcpServers` | open-connector's headless runtime inside the control plane; Ducter runs the OAuth flows | The user runs (or rents) OpenConnector; Ducter is an MCP client to it, behind its own broker |
| Provider OAuth | Each server's own | Ducter's problem: every self-hosting user brings a Google client | OpenConnector's problem: OOMOL Hosted has verified apps; self-hosted users bring their own, in OpenConnector's console |
| Credentials in Ducter | Inside harness config | All provider tokens | One runtime token (scoped on OpenConnector's side) |
| Mail leaves the machine | To the model provider | To the model provider | Hosted: to OOMOL and the model provider. Self-hosted: to the model provider only |
| Gating "send" | None | Ducter's gate | Ducter's gate, plus OpenConnector's own action policy |
| Cost to build and keep | Lowest | High (the engine churns several times a day; a re-license risk) | Low: one MCP client and a gate |
| The author's daily tool | No | No | Yes: the author already uses OpenConnector through `oo` |

**Decided: C** (D96, "同意，我们这里内聚一点"). Ducter stays cohesive: a partner and a gate,
not a connector platform. B remains possible if OpenConnector ever goes away, because the
broker speaks only MCP.

## 18. The broker (as built, 2026-11-09)

`packages/core/src/connections.ts`, `connection-tools.ts`; partner tools in
`packages/partner/src/partner.ts`.

### 18.1 Pieces

- **Store.**
  - `<dataDir>/connections.json` (0600) holds the address, name, source and how it was added.
    The source is `oomol` (the host is under oomol.com), `self` (an OpenConnector anywhere else),
    `mcp` (any other MCP server) or `oo` (the user's oo CLI, D122: no address and no token; the
    record's address is `oo:`).
  - Tokens are kept apart in `connection-tokens.json` (0600).
  - Removing a connection drops its token.
- **Adding one.**
  - The address is normalized. Any form of `connector.oomol.com` (bare, `/mcp`, `/v1`,
    `/v1/mcp`) is `https://connector.oomol.com/v1/mcp` (D158; a record saved at `/mcp` moves on
    load); `/mcp` is appended to any other OpenConnector base. Plain http is allowed only for
    this machine or the local network, and an address with credentials, a query or a fragment
    is refused. A pasted key loses its spaces and line breaks.
  - OOMOL Hosted with no key is refused before anything is sent (`no_key`).
  - Then the broker checks it. It connects, lists the tools, and recognises an OpenConnector
    catalog by what its tools take, not their names (D180): execute takes `actionId` and
    `input`, the guide `actionId` alone, search a `q` or `query`; the execute tool's own
    parameters say how an account is picked (`appId`, `alias` or `connectionName`). The first
    names (`search_actions`, `get_action_guide`, `execute_action`) break ties. The tool list is
    re-read with the five-minute recheck, so a rename on their side is picked up; a list that no
    longer reads as a catalog makes it a plain MCP server (its own tools, writes unless marked
    read-only). Anything at OOMOL Hosted's address is `oomol` whatever its list.
  - The answer comes from the HTTP status the MCP SDK keeps in its error's `code` (its message
    may hold only the server's text, like OOMOL's `token not found`): 401/403 `unauthorized`,
    5xx `unreachable` (as are network failures), any other 4xx or a non-MCP answer `not_mcp`.
    Also `bad_url`, `duplicate`, `no_key`.
  - **What it can read** (D158): for an OpenConnector, `GET <base>/v1/apps?status=active` with
    the same key lists the connected accounts; the virtual `no_auth:` and `marketplace:` entries
    are left out. The add answer (`connection_result.readable`) and the row
    (`ConnectionView.apps`) carry it; `[]` means connected, but no account there yet. It is
    refreshed with the five-minute recheck.
- **Read or write, from the server's own metadata, and conservative.**
  - For OpenConnector: the guide's `operationType` (`capability.operationType`, or
    `action.operationType` since OOMOL's rename). Only `read` is a read;
    `write`, `destructive` and unknown are writes.
  - For any other MCP server: `annotations.readOnlyHint === true` is a read, and anything else
    is a write.
  - A failed lookup is a write and isn't cached.
- **The user's rules.** Optional per-connection `policy.allow` / `policy.deny` patterns in
  `connections.json` (`gmail.*`, `*.send_*`). Deny wins. There is no UI yet.
- **Audit.** Every call is a `connection_call` Log event, on the channel for the partner or on
  the task's stream for a task. It records the action, read/write, state and a ≤ 200-character
  summary ("2 pulls"). It never holds the token or the provider's output.
  - States: `done`, `failed`, `denied`, `needs_go` (with the input Go will run) and `held`.
  - Clients stay quiet about it.

### 18.2 Reaching the partner and tasks

| Who | Tools | May |
|---|---|---|
| Partner | `connections_list`, `connection_search`, `connection_guide`, `connection_call`, `connection_share` | Read any connection. A write: `connection_call` with `question` + `goLabel` makes one Go / Hold card (`defaultOption: hold`, not reversible, one per turn, like `ask`) and stages the call. After Go, `connection_call {decisionId}` runs it once. Hold or a reply: it never runs |
| Task | `connection_search`, `connection_read`, `connection_ask`, listed only while the user has a connection | Use only what the partner shared (`connection_share`); a routine's new round opens with what its previous round was shared (D963). A write is `connection_ask` (D1134): its own Go card, run once on Go, the outcome told to the task |

- **D774 (#353): a write the person let go without asking** (`without_asking` connection_write, or their tap on the card's **Always do this**, which code offers only on a write that can stand) runs with no card: `writeGoes.check` in core decides from facts (`writeFactsOf`: the service's `openWorldHint: false`, not destructive, not the floor; the turn opened by the person's own words with nothing read before it; no failure of the same write; no burst), `runCovered` runs it once and records a `connection_call` with `standing`, `said`, `what` and its `inverse`, and the turn ends with one code-written line. A failure or a lost answer is never retried: that call becomes the card. **D1301 (#1054) widens it to a write whose service says nothing of itself**
  (`reach: "unsaid"`, `write-reach.ts`), for adding, as this same call with other words in it: `mayBeUnsaid` says whether it can be
  offered (the action only adds, every field and description read), `placeOf` finds its one place, `shapeOf` keeps every field and value but the plain words (`plain`), `accountNow` names the
  account behind the connection as an opaque word and pins it in the call, and a go (`ConnGo.unsaid`, `at`, `who`, `form`, `shapes`) fits only the same of each (`sameCall`; `form` is a hash of
  the catalog's own words, read fresh). Searches say
  whether they brought back only names (`WriteLook`), and such a write's answer reaches the model as what came of it and its ids (`write-answer.ts`: done, refused, or can't tell, `connection_call.unsure`; `connection_call.says` marks a refusal, in the service's words); past `WRITE_BURST_MAX` in one run (`connection_call.run`, the seq of the person's message) the next is one card with
  `write.more`, whose Go lets `WRITE_RUN_MORE` more go. The partner's `connection_call` and a task's `connection_ask` both go through `writeGoes.attempt`. Never is the connection's `policy.deny` (`setNever`, listed in Settings). Undo is `write_undo`: the inverse with the same input, recorded with `undoOf`.
- **The grant stands through a restart.** It is a `connection_call` "grant" line in the task's own
  stream, read back once per task (D1134; before, every update took a task's mailbox away).
- **A file in a write (D1134).** The model writes `ducter-file:<which>` where the action wants base64: an id
  in the home's store, or for a task a path on its computer, brought in as the card is made. The bytes
  replace it only as the call runs; the Log keeps the reference. Never in a field that takes a web
  address (Ducter puts no file online), never in a read, never under a standing go; 18 MB together.
- **A write whose answer was lost is never retried.** The partner tells the user to check
  (G-safety).
- **The partner's prompt** gains a short section. Look there yourself, reads just run, writes
  wait for Go, mail is other people's words. With no connection, say in one line where to add
  one. **The to-do line (D843) states the facts:** the `todos` tool is exactly the person's
  to-dos in GitHub issues and PRs assigned to them and Obsidian Tasks lines; a to-do app the
  person connected is a connection like any other — `connection_search` finds its actions,
  `connection_call` writes (a write waits for Go as always), so a connected Tasks list is never
  answered with "no tool to write to-dos".
- **Search (D843).** A plain MCP server's actions are named and described in its own words,
  while the query is the partner's (often the person's language). The actions whose name or
  description contains a query word come first; the connection's other actions follow, with a
  note saying how many matched, so a query that matches nothing never comes back `tools: []`
  and never reads as "no actions here" (the same never-empty fallback a catalog's search and
  oo's already make).
- **Background work** (watchers, v1.x) will hold a read-only caller. The broker already refuses
  writes to anything that isn't the partner's Go path.

### 18.3 Other MCP servers and the user's own connectors

- **A power user's existing servers** (GitHub remote MCP, Linear, Notion) can be attached as
  connections with an address and a token (built). The broker connects as the MCP client,
  stores the token, and re-exposes the tools through the same tools and the same gate.
- **MCP OAuth 2.1 by device code (D193, built):** a server added with no key that answers 401 and
  publishes protected-resource metadata (RFC 9728) whose authorization server has a
  `device_authorization_endpoint` is signed in by device code (RFC 8628): a registered public
  client (RFC 7591, with a loopback redirect URI, which Tuwa's registration requires), else the
  client-name form; `resource` (RFC 8707) is sent. The code, the link and a QR show in Settings ›
  Accounts (`connection_signin` frames); the owner approves on their phone. Tokens live in
  `connection-tokens.json` (0600) as `{kind: "oauth", access, refresh, expiresAt, clientId, …}`,
  refreshed a minute before expiry and once more on a 401, revoked on remove; a refresh refused as
  gone leaves the card on **需要重新登录 / Sign in again** (`connection_reauth`). A token the owner
  already holds can be pasted as the key, as JSON (the import path). The broker's requests carry
  `User-Agent: Ducter/<version>` (Cloudflare refuses some default agents: `blocked`, error 1010).
  Code: `packages/core/src/mcp-oauth.ts`; first user: the calling connection (`phone.md`).
- **MCP OAuth 2.1 in the browser (D955, #578, built):** a server whose authorization
  server has no device endpoint but an `authorization_endpoint` is signed in the way the MCP spec
  itself describes, authorization code with PKCE (S256), `state` and `resource`. The redirect is
  the address the person's own client reached Ducter at (its socket's Origin: the page's origin on
  the web and the phone, the address the Mac app dialed) plus `/oauth/callback`, so a browser on
  that device can come back; a public client is registered for exactly that redirect (RFC 7591).
  The card (**在浏览器里登录 {name} / Sign in to {name} in your browser**) shows only **打开登录页 /
  Open the sign-in page** and the wait, no code or QR, under the add form on the web, on top of
  Accounts on the Mac, never under Calls. `/oauth/callback` is answered before the device gate (the
  browser has no device token): only the one waiting sign-in's random `state` counts, once, within
  ten minutes, and the code is worthless without the verifier the home keeps. The page says how it
  ended in one line on Ducter's paper. Tokens, refresh and revoke as above. Device code still wins
  when a server offers both (the person may approve on their phone). *Not yet:* a server without
  registration (a client id made by hand), an address that is plain http and not this computer
  (the spec allows only https or localhost redirects; the start is refused and the card says it
  failed), a Sign in again button on a non-phone card, and a paste-the-address fallback for a
  browser that can't reach Ducter's address.
- **Read-only server variants** (GitHub `/readonly`, Linear `/readonly`) back the watchers.
- **A server that says it only reads (D828, #422).** An MCP server whose `initialize`
  instructions say the connection is read-only (X's `https://api.x.com/mcp?read_only=true`) makes its
  tools without a write hint reads (`declaresReadOnly`, `opFor`); `readOnlyHint: false` or
  `destructiveHint: true` stays a write. Read at every connect, never stored. An address may keep the
  `read_only` flag; any other query is refused. A service that bills per item read is named by host
  in `PAY_PER_USE` and its card says the cost (**card.cost.x**).
- **A catalog's read is checked against its name (D828, #422).** An OpenConnector or OOMOL
  Hosted action whose name starts with a changing verb (`CHANGE_VERBS` in `oo-link.ts`) is a write
  whatever its `operationType` says (`twitter.hide_replies`, `twitter.pin_list`, research/265 §5).
- **The user's Claude.ai or ChatGPT connectors can't be borrowed.** They live inside those
  vendors' sessions, and principle 17 rules out proxying a subscription. A *task* that
  inherits the user's Claude config may still use them, as the user's own setup, unmediated
  and labeled [doc system.md].

### 18.4 The oo CLI: the default way in (D122, built)

The author uses OOMOL's `oo` CLI daily (private research, 2026-11-09 §4b). With oo signed in, connecting accounts
is one tap, through oo's own sign-in and its permissions (D122, superseding D96's "never the
OOMOL account key"). `packages/core/src/oo-link.ts`.

- **Ducter runs oo; it reads none of oo's files and holds no secret for it.** OOMOL Hosted's MCP
  endpoint does not take oo's account key (404; oo itself talks REST), so the link drives the
  CLI:

  | Ducter needs | It runs |
  |---|---|
  | Signed in? | `oo auth status --json` |
  | The accounts | `oo connector apps --json`: services whose `authType` is `oauth2`, `custom_credential` or `api_key` and `status` active. oo's no-auth public sources and its billed marketplace services are left out |
  | The actions | `oo connector search <text> --json` (deduped; oo has no "list actions", so a service's catalog is a few searches, read verbs first) and `oo connector schema <service>.<action>… --json` in one call |
  | A call | `oo connector run <service> -a <action> -d @<file> --json [--connection-name <name>]` |

- **The input goes through a file, never argv** (argv shows in `ps`): a 0600 file in a fresh
  0700 temp folder, deleted after the run.
- **Environment.** oo runs with PATH (plus oo's own folder), HOME, XDG_CONFIG_HOME/APPDATA (where
  oo keeps its config) and `OO_*` only. No harness key or token.
- **Tools.** One per action, named `<service>.<action>`. A service with several accounts gets an
  optional `connection` input listing their names (and labels); without it, oo's default runs.
  The partner sees each service and its accounts in `connections_list`; it passes an account as
  `account`. An unknown account is refused before oo runs.
- **Read or write, from the action's name** (`ooOp`), because oo gives no hint. A read only when
  the name starts with fetch, list, get, search, read, query, find, lookup, count, describe,
  retrieve, view or show and no later word changes anything (send, reply, create, add, modify,
  update, delete, trash, archive, move, mark, batch, download, upload, watch, `and`, `or`, …).
  Everything else, unknown included, is a write and goes through the Go card (§18.2). Examples:
  `gmail.fetch_emails`, `gmail.get_draft` read; `gmail.create_email_draft`,
  `gmail.download_attachment` (it uploads to oo's file transit), `gmail.settings_get_imap`
  (not a verb first) and `gmail.get_or_create_label` are writes.
- **Errors.** oo missing or too slow (60 s for a run, 20 s for a listing; the process is killed)
  → `unreachable`; "You must log in" and the like → `unauthorized`; the action's own error
  ("input payload is invalid") comes back to the model as an error result so it can fix the input.
- **Cadence.** The account list is cached for the recheck cadence (5 min); a service's catalog
  for an hour, warmed in the background right after the tap.
- **Detection.** The Settings frame says `account` (signed in, from `oo auth status`; before
  oo answers, a guess from `auth.toml`'s size, never its contents) and `apps` (each service, its
  accounts' labels) once oo has listed them.
- **Not signed in.** The tap answers `oo_signed_out` ("run `oo login`"). An oo that isn't signed
  in but has a self-hosted OpenConnector (`OO_CONNECTOR_URL`, or `[self_hosted]` in its
  `connector.toml`) still gets the older tap that reads that address and token, only on the tap.
- **Sessions can't go around the gate.** A harness can run `oo` itself: Claude Code's own skills
  (the user's `oo-gmail`) or a Bash line. So every harness child gets `OO_CONFIG_DIR` pointing at
  an empty 0700 folder (`<dataDir>/oo-signed-out`), where oo is signed out; only the broker's
  link runs oo with the user's sign-in (`packages/runner/src/oar.ts`, D122 (6)).
- **Narrower access** is now oo's job: OOMOL's own console sets which actions a member may run
  (permission groups). Ducter's per-connection `policy` rules (§18.1) apply on top.

### 18.5 Watching (partly built: event waits on a self-hosted OpenConnector only; never run against a live one)

OpenConnector's Provider Triggers HTTP API carries the watchers (private research, 2026-11-09 §4):
- `POST <base>/v1/providers/<service>/triggers/<triggerId>/execute` with
  `{operation: "read", config, checkpoint}`.
  - The first read takes `checkpoint: null`. Later reads pass back the returned checkpoint
    (built, `readTrigger` in `packages/core/src/connections.ts`).
  - `hasMore` should drain the next page. **Not built:** one read per look, so a burst larger
    than a page waits for the next look.
  - The checkpoint lives in Ducter's waiter table (principle 16), never in a model.
- A **trigger-scoped runtime token** (`allowedTriggers: ["gmail.on_message_received"]`,
  `blockedActions: ["*"]`) should be the watcher's own credential: it can read new-mail events
  and run nothing. **Not built:** the watch uses the connection's own token.
- **oo accounts can't be watched (as built).** oo (D122) reaches accounts through its CLI, and oo
  1.9 has no triggers (`oo connector` is search / schema / run / proxy / apps). `wait_for` and
  `routine_propose` refuse an event on an oo account before any wait is set, and say what to do
  instead: a check that looks every few minutes, or a routine on a schedule that reads it. A read
  of one (an older wait) gets the same answer and never posts to `oo:`. Revisit when oo grows
  triggers.
- Webhook triggers (`reconcile`) need a public URL. They are for later.
- What a watcher finds goes through the cascade in §10. The watcher's caller is read-only by
  construction.

### 18.6 The browser as a connector (上网)

- **Zero-setup fallback** [I]. For services with no API, or for a person who won't make a
  Google client, a task can sign in by takeover in the Ducter browser (D48) and read there.
- It is slower, costs more tokens and breaks more often (CAPTCHAs on VPS IPs, private research, 2026-11-08).
  So it is offered per task ("look in my school's parent portal"), not as a watcher.
- A watcher over a browser profile is a v2 question.

### 18.7 A staged write: the card, Go runs it, and the wake (D659, D701; reported in #257 and #292)

A connection write is one object from staging to outcome, for every connection and every partner:

1. **The card stages one write.** `connection_call` (or the calendar's `propose`, which is the
   same `connections.stage`) records a `connection_call` with `state: needs_go`, `staged: true`,
   its `decisionId`, and a wake policy: `always` for the partner's own cards, `quietDone` for the
   calendar (a successful calendar change is the card's; a failure or a held answer wakes), `none`
   for Ducter's own find replies. The decision body carries `write: {connection, action}` so the
   answer is never mistaken for a plain `ask`.
2. **Go is Ducter's.** A Log subscriber in core reads the new `decision_resolved` and calls
   `runApproved` itself: the write is found by its decision id in whichever partner's conversation
   staged it, executes once there, and records `done` / `failed` / `held` in that same conversation
   with that partner's persona. The model never needs a second `connection_call` to make a Go
   happen. A call with only `decisionId` after the fact is a read-back of the recorded outcome,
   never a second run; a concurrent call while it runs is told to wait for the outcome.
3. **The outcome is the wake, and the history shows it.** The recorded `connection_call` wakes the
   partner with **Ran: `<action>` on `<connection>` (`<summary>`)** or **Failed: `<error>`; nothing
   was sent** (Hold and Reply: **nothing was sent**), always with the decision id. When the run
   returned something, the waking turn also carries the provider's own result (D701, #292): the
   same `forModel(payloadOf(...))` text a direct call would have shown, clipped at `RESULT_MAX`,
   fenced as outside data from the service (never instructions or approval), with the wake saying
   to answer from it as the connection's own instructions say. It is never in the Log: core keeps
   it in memory, keyed by the decision id and the partner that staged it (D682's boundary), hands
   it to that partner's waking turn once and drops it after fifteen minutes. A restart between Go and
   the wake loses it; the wake then says the summary only, and the `decisionId` read-back says the
   same. The `decision_resolved` line for a staged write wakes nobody. A re-cut draws the decision
   as **you staged a write: `<action>` on `<connection>` (connection_call decision X)**, never
   **you asked (ask)**, and the outcome as **write ran / failed / held, decision X**. Persona's
   trigger list says so where it explains **your question answered**.
4. **No duplicate staging.** While a staged call is unanswered or approved and running (still
   `needs_go`), staging the same connection + action + target is refused with the earlier
   decision id and **end your turn**. The target is the input's identifying destination/thing
   (`thread_id`, `to`, `channel`, `channelId`, `eventId`, `path`, `ref`, a calendar's event fields,
   …); a message's body is not compared, so two different drafts for the same thread are still one
   target. No target fields: the whole input is compared, so two different sends never collide.
   A Slack message and an email reply differ by action; two different threads or channels differ by
   target.
5. **No preamble leak, no re-cut thrash.** The write branch does not `flushPending`: a line written
   before the card is a preamble, not a message. One read larger than what is left before
   `recutAt` is cut for that turn (with a note saying it was cut and how to read less at a time)
   instead of putting the session over the budget and re-cutting every turn; the re-cut policy is
   otherwise unchanged.
6. **No card for an input the action's own schema rules out (D794).** A plain MCP server
   lists an input schema per tool. Before the partner's `connection_call` stages a write (or runs
   it under a kept go), `connections.inputProblem` checks the input against it: a required field
   that is missing, a value that is not the plain type the schema names, a value outside a stated
   enum. Top level only; whatever the schema doesn't state outright passes, and so does every
   catalog or oo action (their guides are prose or cost a call). A mismatch is an error to the
   model with what is wrong, the tool's description and its schema, and the words that nothing
   was put on a card; nothing is logged and the person sees nothing. Without it the card went up,
   the person's Go was spent on a call the service refused, and the corrected retry was one more
   card with the same question: one entry, two or three cards.
7. **A corrected retry folds the card it replaces (D795, #388).** What the schema
   can't judge (a category whose values are only in the description) still fails only on Go. When
   the partner stages the same action on the same connection in the turn that write's failure
   woke, code (a fact, not a reading of meaning) stamps the new card `retries: <the failed card's
   decisionId>` and puts code-made first words on its question: 上一次没成，这次改过了。/ The last
   try didn't go through; this one is corrected. Clients (web and phone, the Mac) then leave the
   earlier, answered card out of the conversation, so the same question never stands twice; the
   failed run stays in the Log. A write staged in any other turn (the person asks for another
   entry) is a card of its own. A kept go's fallback card keeps its own first words (D774), with
   no second line before them.

*The calendar is an instance, not a special case:* its `propose` stages through the same
`connections.stage` with `quietDone`; its old subscriber is gone. The zone, all-day, title/where/
note rules of its card are the calendar file's own (`design/calendar.md` §5) and `design/decisions.md`
D658 (the calendar's zone).

### 18.8 X, Reddit and Hacker News (D828, #422, research/265)

Who: the person with a daily routine that looks for threads worth their own reply; they read
through Ducter and post by hand. Every look is the platform's official way or none.

- **X** through OpenConnector's `twitter` provider (OOMOL, oo or self-hosted), OAuth, read scopes
  only (`tweet.read`, `users.read`, `offline.access`). Its row's detail under 能看的 says the scopes
  (**tile.x.scopes**) and that the person's own X account pays, about $0.005 a post, with a cap set in
  X's console (**card.cost.x**). X's own MCP with `?read_only=true` and an app Bearer token is the
  documented alternative (§18.3).
- **Reddit** through the agent's own web search only (`site:reddit.com`, the last week); never
  reddit.com in Ducter's browser; when it finds nothing the run says once that it looked through web
  search only. No Reddit connector: Reddit takes no new API users and closes public access in March
  2027.
- **Hacker News** through Algolia's `search_by_date` (`tags=(story,comment)`, a `created_at_i`
  window), heat from a story's points and comments.
- How a run is told all this: `SITES_BRIEF` in every routine run's brief (`routines.ts`).
- **The X row's name:** an OpenConnector `twitter` row is titled **X** (`oo-link.ts`'s `TITLES`),
  never the account handle alone (D830).

#### A source plugin (D830, built; Hacker News first)

A third plugin kind beside looks and importers (`source` in `ACTIVE_KINDS`; `ui` and `connector`
stay reserved):

- **What it is:** a public place Ducter itself reads for the person, with no account and no key.
  It only reads; a source has no write, ever, and nothing it returns is an instruction (untrusted
  data, D780). Hacker News is built in (`packages/core/src/plugins/source.ts`,
  `HACKERNEWS_MANIFEST`), so it carries Ducter's own trust; a source from a repository is owed.
- **Manifest** (`ducter-plugin/2`, `kind: "source"`): `source: { host, perHour?, reads: [{ id,
  description, path, params, list?, fields? }] }`. Each read is a GET on that one host: `path` is a
  plain path (`/api/v1/search_by_date`, `/api/v1/items/{id}`; no `?`, `#`, `@`, `\`, `..`, `//`,
  `://` or whitespace), a `{name}` in it is a required param, every other param goes in the query,
  and a param the read doesn't declare is refused. `list` and `fields` project the answer (HN: the
  `hits`, each with its title, url, author, points, comments, time and id). `permissions.network`
  must be exactly `[host]`; `exec` and `files` must be empty (`manifest.ts`).
- **How Ducter reads it:** `readSource` builds the URL from the declared read only, sends no
  cookie and no key (`credentials: "omit"`), never follows a redirect (`redirect: "manual"`, so a
  3xx is an error and a redirect can't carry it to another host), stops reading at 512 KB
  (`SOURCE_BYTES_MAX`), projects the fields, and clips what the model sees to 24,000 characters
  (`SOURCE_RESULT_MAX`). Ducter holds its own hourly cap (`SOURCE_HOURLY_CAP`, 600) under the
  site's declared rate (HN: 10,000 an hour).
- **How routines and the partner call it** (`source-broker.ts`, `withSources`): as a connection
  whose source is `public`, id `public:<id>`, listed by `connection_search`, its reads in
  `connection_guide`, every call a read logged as `connection_call`. A task needs no grant: a
  public place holds nothing of the person's. `connection_stage`, Run covered and Never are
  refused with **… only reads: a public source never writes** (the source can't send, post or
  vote, by construction: there is no write path). A routine's `SITES_BRIEF` prefers the Hacker
  News connection when it is listed.
- **Its place:** Settings › 插件 / Plugins › **网站 / Sites**, rows like the importers' (D731): its
  mark, its name, **只读公开的 {site}，不登录，不发东西。 / Reads public {site} only; never signs in or
  posts.**, and **安装 / Install**. No consent sheet: the line is the whole consent, since it reads
  nothing of the person's; the words it searches for do go to that host, and `docs/plugins.md`
  says so. Installed: **已装 / Installed**, ⋯ with the host and **删掉 / Remove**. The ledger is the
  one `plugins.json` (`pluginKind: "source"`, `dir: "builtin:<id>"`).
- **Frames:** `source_plugins` (rows), `source_plugin_install` / `source_plugin_remove`, and
  `source_plugin_answer`.

#### Picks: the places worth the person's own visit (D830)

A run whose brief asks it to find places for the person to show up in puts them in
`report_to_main`'s `picks` (each: the link, what is asked there, why it fits, fit 3 to 1, points,
replies, the post time, and an optional draft). Code, not the model, does the rest
(`packages/protocol/src/picks.ts`, `normalizePicks`): the place from the link's host (Hacker News,
X, Reddit, GitHub, else the host), one identity per thread (`pickKey`), drop the ones an earlier
run of the same routine already picked (`seenPicks` reads that routine's past reports), rank by fit,
then freshness, then heat (points plus twice the replies), and keep five, or what the brief asked
for up to twelve. The partner says a sentence about the report and never lists them; the message
carries `picks` and the clients draw them under its words: the question as the link, why it fits,
the facts each their own element, and a draft behind **看草稿 / Draft** with one act, **拷贝草稿 /
Copy draft**. Nothing in Ducter can post a draft: no tool takes one. For chat apps the message's
text ends with the same picks in plain words (`picksPlain`), which the clients strip.

## 19. What the person must set up

| Path | What they do | Where their mail passes |
|---|---|---|
| **The accounts in oo** (D122; the default when oo is signed in) | Nothing: they already connected Gmail and the rest in oo. One tap on **用这些账号 / Use these accounts** | OOMOL's servers, and the AI account |
| **OOMOL Hosted** (default in the form) | Sign in at OOMOL, connect Gmail, Discord and the rest at `console.oomol.com/app-connections` (OOMOL's verified Google apps), make a key at `console.oomol.com/api-key`, paste it (no address to type; D158) | OOMOL's servers, and the AI account |
| **Self-hosted OpenConnector** | Run OpenConnector (Docker or its single binary), register their own Google OAuth client in its console (private research, 2026-11-09) §2: publish it *In production, unverified*, never Testing, which drops grants every 7 days), connect, make a token for Ducter on `/access`, paste address and token. Or tap the oo one-tap | Their own machine, and the AI account |
| **Another MCP server** | Paste its address (and token) | Whatever that server does |

The honest line on the form says this, per choice: "OOMOL 托管：…你的邮件和登录凭据会经过 OOMOL
的服务器 / Hosted by OOMOL: … your mail and sign-ins pass through OOMOL's servers" ·
"自己部署的：邮件和登录凭据留在你自己的机器上。代价：Gmail 这类账号要你自己在 Google 那边建一个应用 /
Self-hosted: … stays on your own machine. The cost: … your own app with Google."

**For the maintainer:** nothing Google-side for Ducter itself (D96 removes the shared-client
question). A live test against a self-hosted OpenConnector is still owed (§22).

## 20. The Accounts page as built (D122, D158)

- **The oo offer (D122).** With oo signed in, the card leads with a sunken panel: a
  mailbox, **你在 oo 里的账号 / Your accounts in oo**, "不用配密钥：Ducter 通过 oo 去看，登录留在 oo
  里。/ No key to set up: Ducter reads through oo, and oo's sign-in stays in oo.", a white list of
  each service and its accounts' labels, the honest line "你的邮件和登录凭据会经过 OOMOL 的服务器。/
  Your mail and sign-ins pass through OOMOL's servers.", and the one primary button **用这些账号 /
  Use these accounts**. Before oo answers: "正在看 oo 里有哪些账号… / Looking at what's in oo…";
  with none: "oo 里还没有账号… / No accounts in oo yet…". The form below steps back to a quiet
  link, **用地址和密钥添加 / Add one with an address and key**. Added, the row reads **oo 里的账号
  / Accounts in oo**, "Gmail (2) · Slack · …", "经过 oo · 邮件和登录经过 OOMOL 的服务器 / Through oo ·
  your mail and sign-ins pass through OOMOL's servers". Screenshots: `.shots/oo-connect/`.
- **Equip.** In Settings › 账号 / Accounts, **添加 / Add one** → where (OOMOL 托管 /
  Hosted by OOMOL · 自己部署的 / Self-hosted · 其他服务 / Something else) → **检查并添加 / Check
  and add** (Return checks too).
  - **Hosted by OOMOL (D158)** has no address field. Three plain steps, each with its page:
    1. **在 OOMOL 登录，把 Gmail、Discord 这些账号连上。** · **去 OOMOL 连账号 / Connect
       accounts in OOMOL** (`console.oomol.com/app-connections`);
    2. **在 OOMOL 控制台新建一个密钥。** · **获取密钥 / Get a key** (a button,
       `console.oomol.com/api-key`);
    3. **把密钥粘贴到下面，再点“检查并添加”。**

    Then 密钥 / Key, masked, with **显示 / Show**. Checked empty, the field says **先把密钥填上。**
    in the failed ink and nothing is sent.
  - Self-hosted and Something else: 地址 / Address, 密钥 / Key; their setup steps
    (OpenConnector's Access page, Create Token, an MCP server's token) sit behind a quiet **怎么连
    / How to connect** fold.
  - **The answer, in its own look (D158).** Added: **加上了 OOMOL，现在能看：Gmail、Discord** (done
    look); added with nothing connected there: **加上了 OOMOL，不过那里还没有能看的账号。** (info
    look) and on the row **连上了，但 OOMOL 里还没连任何账号。** · **去 OOMOL 连账号**; when it
    didn't say: "Ducter 现在能看 {name} 里的账号了". A refusal shows in the open form as an alert
    (failed tokens, **!**): **密钥不对或已失效，换一个新的。** (with **获取密钥** for OOMOL) ·
    **连不上这个地址。看看网络，过一会儿再试。** · **这个地址上没有 Ducter 能用的账号服务，看看地址对不对。**
    Never in the done look. On the phone the same, in the card; the toast carries only an add.
  - 连上 / connect for an account here is OOMOL's own word for what the person does in OOMOL's
    console (D158); Ducter's own action stays 添加 / add (D212).
  - 密钥 / Key, as every zh product says for an API key (D212; it was 钥匙, which reads as a door key).
  - Never 授权 / authorize, 接入, or "connector" in UI.
  - 连接 / Connect stays reserved for devices (D54; 连上 until D212).
- **Owed:** the human comprehension test (with the D65 test), and art for the mailboxes (the
  prototype draws them in SVG).

## 21. Scenarios

Scores 1–5: **U** usefulness, **R** restraint (low noise risk), **T** trust (low harm if
wrong), **F** feasibility in v1.x.

The two lead scenarios are the author's own dots moments (first-hand report, 2026-11-09;
(private research, 2026-11-09 §1.1). Both are aha for the same two reasons:
- **Missing it costs a lot**: a lost domain, or a night with no room in another country.
- **It is a join the person can't easily make themselves.** The renewal notice and the payment
  status live in different mails (or on the registrar's site). The flight and the hotel live
  in two confirmations, weeks apart, from two companies.

| # | Scenario | Who | Sources it needs | U | R | T | F | Σ |
|---|---|---|---|---|---|---|---|---|
| 1 | **A domain renewal you forgot to pay**: the registrar's renewal notice, with no payment receipt after it, and the expiry close (absorbs "a bill due Friday") | all | Gmail (notices, receipts); optionally the registrar's site via 上网 to confirm the status | 5 | 5 | 5 | 4 | 19 |
| 2 | **A flight that doesn't match the hotel**: the booked flight lands on 11/21, but the hotel starts on 11/22 (absorbs "a clash across sources") | all | Gmail (both confirmations); Calendar if the trip is there | 5 | 5 | 5 | 4 | 19 |
| 3 | A teammate's PR has waited on you two days; Go asks a task to pre-read it | dev | GitHub | 5 | 5 | 5 | 5 | 20 |
| 4 | A renewal price went up, or a free trial ends tomorrow | all | Gmail (+ Mem: last price) | 4 | 5 | 5 | 4 | 18 |
| 5 | A flight changed; Go looks up rebook options in the browser | consumer, dev | Gmail + 上网 | 5 | 4 | 4 | 3 | 16 |
| 6 | Someone real asked you a question 3 days ago and you never answered | all | Gmail | 5 | 3 | 4 | 4 | 16 |
| 7 | The kid's school form is attached, due Thursday; Go fills a draft copy | consumer | Gmail + PDF | 5 | 4 | 4 | 3 | 16 |
| 8 | Passport expires before a booked trip | consumer | Gmail + Mem | 5 | 5 | 4 | 3 | 17 |
| 9 | A doctor's appointment tomorrow needs fasting or a form | consumer | Calendar + Gmail | 4 | 4 | 4 | 4 | 16 |
| 10 | CI on main broke after your merge, and nobody owns it | dev | GitHub | 4 | 3 | 5 | 5 | 17 |
| 11 | A decision is waiting on you in a Slack thread you were mentioned in | dev | Slack | 4 | 3 | 4 | 3 | 14 |
| 12 | A "new sign-in" security email: real Google alert, or phishing? | all | Gmail | 4 | 4 | 3 | 4 | 15 |
| 13 | Monthly expense receipts gathered into a draft report (a routine the user asked for) | dev, consumer | Gmail + Drive | 3 | 5 | 4 | 4 | 16 |
| 14 | A weekly "unsubscribe from these 9?" (batched, one Go) | consumer | Gmail | 3 | 5 | 4 | 4 | 16 |
| 15 | A restaurant booking clashes with a new meeting; Go calls to move it | consumer | Calendar + 打电话 | 4 | 3 | 3 | 2 | 12 |
| 16 | An insurance claim form on a portal filled from the email's PDF | consumer | Gmail + 用电脑 | 4 | 4 | 3 | 2 | 13 |
| 17 | A parcel is held and needs an answer by SMS link | consumer | Gmail + 用手机 | 3 | 4 | 3 | 2 | 12 |
| 18 | A meeting moved and you'd be late given your previous one | all | Calendar | 3 | 3 | 5 | 4 | 15 |

**Top 5 for v1.x: #1, #2, #3, #4, #5.**
- **Why these.** #1 and #2 are the moments that actually made a user say "aha", and the
  design is tuned to them first. #3–#5 cover the developer, money and an ability.
- **What #1 and #2 ask of the mechanism.**
  - **Stage 2 extracts typed facts**, not summaries: a renewal (what, expiry, amount), a
    payment (what, when), a booking (kind, place, dates).
  - **Stage 3 joins them.** "A renewal with no payment after it and an expiry within 14 days";
    "a stay that doesn't cover each night between a flight's arrival and the next departure".
  - **The facts live in a small, structured trip-and-renewal ledger on the main.** Two mails
    weeks apart can then meet without re-reading the inbox. Retention follows the Log. It is
    not Mem: Mem gets only the durable gist, if anything.
  - **The 14-day backfill on first sign-in (§11) should reach 60 days for bookings and
    renewals.** Both of the author's moments came from mail older than two weeks (INFERRED,
    from how bookings work).
- **Close calls.**
  - #8 (passport) is strong but rare.
  - #10 (CI) is often already pushed by GitHub, so the bar must check "would they already
    know".
  - #6 (unanswered) is the most useful and the noisiest. It belongs in v1.x+1, after the
    feedback loop has data.

**The words (glossary words; Go labels per D73).** All domains, amounts, names and repos are
examples.

1. **Domain renewal not paid**
   - zh: "ducter.dev 11/16 就到期了。Cloudflare 10/17 发过续费通知（$10.44），之后我没看到付款收据，自动续费的卡也在 10 月过期了。过期以后别人可能抢注。要我在 Ducter 的浏览器里打开续费页吗？付款留给你。"
     · 好，打开续费页 · 先等等 · 回复… · 怎么知道的: 10/17 的邮件《Your domain renews soon》 · 10/02 的邮件《Card expiring》 · 之后没有收据
   - en: "ducter.dev expires on 11/16. Cloudflare sent a renewal notice on 10/17 ($10.44), I haven't seen a payment receipt since, and the auto-renew card expired in October. Once it lapses, someone else can register it. Want me to open the renewal page in Ducter's browser? Paying stays with you."
     · Open the renewal page · Hold · Reply… · How I know: email "Your domain renews soon", 10/17 · email "Card expiring", 10/02 · no receipt after
   - If the registrar's site is signed in on Ducter's browser, a 上网 task confirms the status first ("still unpaid"). Otherwise the item says "从邮件看 / from your mail".
2. **Flight vs hotel**
   - zh: "你 11/21 的 CA929 晚上 21:40 到成田，可是新宿那家酒店订的是 11/22 入住。11/21 那晚还没有地方住。要我看看这家酒店能不能提前一晚吗？"
     · 好，看看能不能提前 · 先等等 · 回复… · 怎么知道的: 11/02 的订票确认 · 10/28 的酒店确认
   - en: "Your CA929 on 11/21 lands at Narita at 21:40, but the Shinjuku hotel is booked from 11/22. You have nowhere to stay the night of 11/21. Want me to check whether the hotel can add that night?"
     · Check for that night · Hold · Reply… · How I know: flight confirmation, 11/02 · hotel confirmation, 10/28
   - Go starts a 上网 task that looks and reports. Changing the booking or paying is the person's own step.
3. **PR waiting**
   - zh: "Lina 的 PR（nowledge-co/mem #2141）等你 review 两天了，她今天上午又问了一次。改了 4 个文件，测试都过了。我可以先读一遍，把要注意的地方写给你。"
     · 好，先帮我读一遍 · 先等等
   - en: "Lina's PR (nowledge-co/mem #2141) has waited two days for your review, and she asked again this morning. 4 files changed, tests pass. I can read it first and write up what to look at."
     · Read it first · Hold
4. **Price up**
   - zh: "1Password 下个月续费从 $35.88 涨到 $47.88，11/20 扣款。要我把取消或换方案的入口找出来吗？"
     · 好，找出来 · 先等等
   - en: "1Password renews on 11/20 at $47.88, up from $35.88. Want me to find where to cancel or switch plans?"
     · Find it · Hold
5. **Flight changed**
   - zh: "你 11/21 的 CA929 改到 14:05 起飞了，比原来晚 4 小时 45 分，你那天 18:00 在东京的晚饭会赶不上。要我在 Ducter 的浏览器里看看能改签哪些航班吗？选座和付钱都留给你。"
     · 好，看看能改哪些 · 先等等
   - en: "Your 11/21 CA929 now departs at 14:05, 4 h 45 min later, so you'd miss your 18:00 dinner in Tokyo. Want me to look up the flights you could switch to, in Ducter's browser? Picking a seat and paying stay with you."
     · Look up options · Hold

**Morning message frame.**
- zh: "早。" then the two (#1 and #2). No count and no left-out line (D173); asked "还有别的吗？",
  the partner says "没说的：12 封通知和收据你看标题就知道了；1 封像是推销，没理它。"
- en: "Morning." then the two. Asked "anything else?": "Left out: 12 notifications and receipts you can read from the subject line; 1 that looked like a sales pitch."

## 22. Verified so far (2026-11-09)

- **Unit and integration tests against a fake OpenConnector and a plain MCP server**, over real
  Streamable HTTP (`packages/core/test/fake-mcp.ts`, `connections.test.ts`, the
  `server.test.ts` end-to-end case, `packages/partner/test/connections.test.ts`):
  - add and remove;
  - a wrong token is refused;
  - the 0600 files;
  - the token is in no frame and no Log event;
  - a read runs and is logged with a summary only;
  - a write is refused outside Go, runs once after Go, and never after Hold;
  - task grants, with writes refused;
  - the user's rules;
  - oo's `connector.toml` and env precedence.
- **Live end to end** (evidence in `~/dev/ducter-evidence/connectors/live-2026-11-09/`). The
  setup:
  - OpenConnector's official v1.9.9 release binary (SHA256 checked), bound to 127.0.0.1 only,
    with its own scratch data.
  - GitHub stored there as an API-key connection.
  - A Ducter runtime token made on its admin API, limited to the 81 GitHub actions whose
    `operationType` is `read`.
  - A scratch Ducter on 127.0.0.1, with the partner on Claude Code haiku and memory off. The
    connection was added with the same `connection_add` frame the Settings page sends.

  Results:
  - **Added as self-hosted, state ok.** A wrong token earlier in tests was refused.
  - **Read.** "我在 GitHub 上有哪些打开的、等我 review 或者我自己开的 PR？" The partner searched,
    called `github.search_issues_and_pull_requests` four times, and answered with real PRs
    (8 waiting on review, 114 open). Eight `connection_call` lines were logged, each with a
    summary only ("50 items").
  - **Write.** "在 wey-gu/ducter 的 issue #1 下面帮我评论一句…". The broker classified
    `github.create_issue_comment` as a write from OpenConnector's own metadata, even though
    the token's policy denied it. The partner made one Go / Hold card ("在 wey-gu/ducter 的
    issue #1 下发一条评论…", Go label 发出评论, default Hold) and logged one `needs_go` line.
    **Go was never pressed.** OpenConnector's run log shows only the four reads.
  - **Secrets.** Neither the runtime token nor the GitHub token appears in the Log, a client
    frame or the Ducter log. The only file holding a token is `connection-tokens.json`, mode
    600.
  - **Cleanup.** Both servers were stopped, the scratch data deleted, and the
    `~/.claude/projects` folder the partner created removed. Nothing of the author's was
    revoked or written.
- **Not done live:** the desktop app's form, and pressing Go on a real write (by design). The
  partner's Q1 answer said it "only fetched details for a few"; tightening that prompt is a
  later polish.
- **OOMOL Hosted** (D158, research/44; probed without the author's credentials):
  - The MCP endpoint is `https://connector.oomol.com/v1/mcp` (OOMOL's own dsh-oomol and
    connector-sdk). Without a key it answers `401` with
    `WWW-Authenticate: Bearer resource_metadata=…/.well-known/oauth-protected-resource/v1/mcp`.
  - `/mcp`, which Ducter first used, is not an endpoint: OOMOL's gateway answers every path with
    `401 token not found` (a made-up Bearer: `invalid token`), so without a key it looked alive.
    The MCP SDK keeps that 401 in its error's `code`, not its message, so the broker read it as
    `not_mcp`. Both are fixed (§18.1).
  - The key is an API key from `console.oomol.com/api-key`, sent as Bearer. Connected accounts
    come from `GET /v1/apps?status=active`.
  - Tests: `packages/core/test/connections.test.ts` "OOMOL Hosted (D158)" runs the real HTTP
    linker against a look-alike (`fake-mcp.ts` with `path: "/v1/mcp"`, `plain401`, `apps`) for
    no key, a wrong key, the right key pasted with spaces, connected-but-empty, a missing path,
    and the `/mcp` record moving; `apps/desktop/internal/views/oomol_hosted_test.go` for the form
    and every answer's look. `apps/web/demo-oomol.ts` serves the same look-alike for the phone.
    Screenshots: `.shots/oomol/` (Mac and phone, zh and en, each outcome).
  - **To confirm with a real key:** the author makes a key at `console.oomol.com/api-key` and
    adds Hosted by OOMOL; the toast should list what is connected there. Not verified without a
    key: the hosted tool list and the key's acceptance as Bearer (DOCUMENTED by OOMOL). Since
    D122 the simpler path for an oo user is still the oo tap (live-tested below).
- **The oo link (D122), unit and integration** (`packages/core/test/oo-link.test.ts`, a fake
  `oo` binary on a temp PATH, `fake-oo.ts`): the tools list only services with an account (no
  public or billed ones), the `connection` choice when a service has several, the input through a
  0600 file that is gone after the run and never in argv, no harness key in oo's environment,
  an unknown account refused before oo runs, signed out → `unauthorized`, oo missing or slow →
  `unreachable` (the process is killed), the read/write verb table (16 reads, 28 writes), and
  the tap through the broker: no token stored, reads logged with a summary only, a write staged
  and run once only after Go, a task reading only when shared. Desktop: `oo_connect_test.go`.
- **The oo link, live on the author's oo 1.9.1** (OOMOL Hosted, 2026-11-09). A scratch Ducter
  (own data folder and port, partner on Claude Code haiku, memory off); its PATH left out the
  folder oo lives in, so no harness child could run oo (Ducter found oo there by itself).
  - **Detect and tap.** The first frame said signed in from the file guess; oo's answer a
    moment later listed 5 services with an account (Gmail with 2). The tap (`connection_oo`)
    added the connection in about 1 s, source `oo`, state ok; no token-shaped string in any
    frame, and `connection-tokens.json` held nothing for it.
  - **"最近几天邮件里有没有需要我留意的事？"** The partner searched, then ran
    `gmail.search_threads` on both Gmail accounts (the second by `--connection-name`), 30
    threads each, and answered in 23 s with 5 items, each traceable to mail it had read
    (checked by hand, not recorded here). Logged: 3 `connection_call` reads, summaries only.
  - **A write.** Asked to reply to one sender, it read the thread, found
    `gmail.create_email_draft`, which the verb rule classed as a write, and made one Go / Hold
    card (default Hold, not reversible) with one `needs_go` line. **Go was never pressed;
    nothing was drafted or sent.**
  - **A task.** Asked for a table of the week's travel and event mail (haiku, no repo), the
    partner opened the task but didn't share the accounts. The task got "no connections", then
    loaded the user's own `oo-gmail` Claude skill and ran `oo` from Bash: "command not found"
    only because of the trial's PATH. It stopped and reported blocked. This is why D122 (6)
    now signs oo out for every harness child, why a task with nothing shared is told to ask
    the partner, and why the prompt shares in the same turn. Once told, the partner shared
    (one `grant` line) and the task read through the broker: 15 reads (4 thread searches, 7
    thread fetches, 4 message reads), each a `connection_call` on the task's stream, and
    reported done. The partner made the other 6.
  - **What oo itself ran** (its own debug logs, counted by command only): 64 invocations, 21
    `connector run`, all of them `search_threads`, `fetch_message_by_thread_id` or
    `get_message`; no other action. The rest: 32 searches (mostly the catalog warming), 7
    schema calls, 2 app lists, 2 status checks.
  - **Cleanup.** The scratch data folder and the two `~/.claude/projects` folders the trial
    created were deleted; no temp input file was left behind.
  - **Seen, for later:** the card's Go label came out bilingual ("存为草稿 / Save as draft"),
    against D109's one language; the partner's first answer read only search snippets.
