# Done for you (替你做过的): the record of what Ducter did on the person's behalf

The calm place that lists, day by day, every outward action Ducter took for the person: what it
sent, paid, called, signed in to or filled, changed, deleted, and which accounts it looked at
(counts only). Decided in D300; it builds scenario G5 (`flows/G-safety.md`) and principle 18
("gate the effects": the record is what makes no per-call approvals acceptable). Words are the
glossary's (`product-model.md`); visuals are Pebble's (`ui.md`). The evidence is
`research/104-did-record.md`.

## The person first

- **The heavy developer** ends a day of eight tasks: "did anything merge, did anything touch an
  account, what did the routine send?" They open it from On hand's end or ask the partner, filter
  to **改动 / Changed**, and see the two merges and a folder task's files with **改回去 / Undo**.
- **The consumer** gave it their mail, a card and a phone: "what did it send in my name, what did
  it pay?" They see one card per action in plain words (付给 hotel-okura.jp USD 128.00), who asked,
  the Go they gave and when, and on which phone or computer. Most days the page says nothing was
  sent or paid; that is the point.
- **The fresh user** never looks for it. The first time they meet it, it is a quiet line at the
  end of On hand, under the morning note, or the partner's answer to "你今天替我发了什么？". The
  first page they see is usually the empty one: the clay character with its notebook, and one
  sentence that nothing went out today.

**Felt.** Before: "I gave it rope; what happened out there?" After: "Everything it did in my name
is in one short list, each with the Go I gave. Nothing I didn't allow." 放心 above all; 好用
(filters and a search, one tap to the task); 顺滑 (no setup; the page is just there); 赏心悦目
(day sections like a diary, drawn glyphs per kind, the clay character on the empty day); 惊喜
(the partner answers from the same list, and the empty day is reassuring, not blank).

**How it starts.** Nothing to set up and nothing to learn: every action already goes through
Ducter's gate and the Log (principle 1); this place only reads them.

## What counts

Only what left the task's own place or used something of the person's. The transcript (every
tool call) is not the record.

| Kind | What | Read from |
|---|---|---|
| 发出的 / Sent | D341: a comment on a GitHub issue for a bound task (`source_write` comment, with its Go or "allowed before" under the standing go); mail and messages sent through an account (connection writes that send), a message or post tapped in an app on a phone or a computer after its Go, a message to another agent (Nowledge Bridge) | `connection_call` (write, done), `decision.phone` / `decision.computer` (effect send, post) + its Go, `bridge_msg` out |
| 付款 / Paid | a saved card after Pay; a tap that pays or buys in an app after its Go; an order the person paid themselves at the checkout an errand stopped at (D436, **你自己付的 {time} / You paid yourself at {time}**) | `decision.pay` + Go, the Autofill use `approved`; `decision.phone` / `decision.computer` (effect pay, buy); `decision.checkout` + 付好了 |
| 电话 / Calls | every call Ducter placed, from a line (Tuwa) or the person's own number, with how it ended | `phone_call` (the latest snapshot of each call that was placed) |
| 登录和填写 / Sign-ins and fills | a saved sign-in or private detail filled on a site, a key given to a task, a sign-in tap in an app | the Autofill uses (`filled`, `ok`, `given`); `decision.phone` / `decision.computer` (effect account) |
| 改动 / Changed | D341: a GitHub issue closed or an Obsidian line ticked for a bound task (`source_write` close, tick); a calendar change (add, move, answer), a merge, a draft PR, a folder task's files, a setting or an install in an app, any other write to an account | `connection_call` (write, done) with `decision.cal`; `job_status` (act merge / open_pr, done); `report.folder`; effects setting, install, confirm |
| 删除 / Deleted | a calendar event cancelled, anything deleted through an account or tapped in an app | `decision.cal` cancel; connection writes whose action deletes; effect delete |
| 看过的 / Looked at | each account it read from, counted per day and per task. **Never what it read** | `connection_call` (read, done) |

**Only what came back (D973; research/312).** An item is a fact only with what the
far side gave back: a merge's commit, a PR's or a comment's link, the service's answer to a write, a
call's snapshot. A merge or a PR whose `job_status` has no such ref isn't listed. A step a task
took itself on a Go (D499's said steps, a payment with a saved card, a tap on a phone or a
computer) is something Ducter didn't read back: it carries **结果不确定 / Outcome unclear** until the
task reported done after that Go. A Go'd step that failed is never an item: the person hears one
honest line from the partner instead.

Not in it: the partner's own replies to the person, tasks' work inside their own place (a repo
branch before merge), anything that failed before it went out (a held card, a refused send), and
the values of anything saved (principle 18; `autofill.md`). A send whose answer never came back is
listed with **没确认送到 / Not confirmed**, never counted as sent: the day's head counts it apart (**没确认送到 {n} / {n} not confirmed**), and a
letter to another agent then reads **写给 {to} / Written to {to}** (D1265); a letter to another agent that Nowledge Mem hasn't taken yet
(D1265) reads **写给 {to} / Written to {to}** with **写好了，还没送出去 / Written, not delivered yet**, in no
count of what was sent, until it goes, and carries **撤回 / Take back**, after which it is no longer listed; a call no one answered with **没人接 / No answer**.

**Honest about coverage.** The record lists what went through Ducter's gate. An agent running
with its own approvals off could still run a command directly; the page says so once, at its end:
**这里记的是经过 Ducter 的事；任务在电脑上直接跑的命令不在这里。/ This lists what went through
Ducter; commands a task ran directly on its computer aren't here.** Commands seen in transcripts
are `todo.md`.

## One item

Every item is a card: a drawn glyph on a clay pebble whose tint says the kind and whose shape says what exactly it was (D314: a mail, a message, a post; a calendar event, a merge, a draft PR, a folder's files, a setting, an install; a detail; an event cancelled), one table for both clients (`packages/protocol/src/did-glyphs.ts`), the line, and its facts, each
its own element (D291: never joined with " · "):

1. **What**, in plain words from a table by kind and sub-kind (below), with the thing's own words
   under it when it has them (the card's sentence, an event's title, a message's start, at most
   140 characters).
2. **Who asked**: **你让它做的 / You asked** (in the conversation, or the person's own tap),
   **任务「{title}」/ Task "{title}"**, **例行「{name}」/ Routine "{name}"**.
3. **The Go**: **你点了好 {time} / You said Go at {time}**, **没人回，按默认做了 / No answer; went by
   the default**, **之前允许过 / Allowed before**. Nothing when it needed none (a read, a task's own
   folder).
4. **Where**: **在 {device} 上 / On {device}**, **Ducter 的手机 / Ducter's phone**, **用 {line} 的号码 /
   From a {line} number**, **用你自己的号码 / From your own number**, **通过 {account} / Through
   {account}** (an account's own interface, from the home).
5. **The task**: **打开任务 / Open the task**; **看结果 / See it** when the action gave a page (the
   event, the PR).
6. **Undo, only where one truly exists**: a folder task's changes while their copy is kept
   (**改回去 / Undo**, D142, until **{date} 前可以改回去 / Can be undone until {date}**). Nothing
   else offers Undo: a sent message, a payment, a call or a merge cannot be taken back, and the
   page does not pretend. D774 (#353): a connection write done without asking shows its go
   (**你说过不用问：「…」**, or **你点过「…」 / You tapped “…”** for a tap) and **撤销 / Undo** only when
   an inverse exists (the service names it, or the person did when allowing; `write_undo` runs it
   once, then **撤回了 / Undone**); with none it says **这里撤不回 / Can't be undone here**.
   D961: two memories the partner settled itself (one plainly replaced the other,
   as Mem suggested; `memory.md` "Read before asked") carry what differs as their line, the fact
   **我读过两条，按 Nowledge Mem 的建议理的 / I read both and went with Nowledge Mem's suggestion** in
   place of a Go, and **撤销 / Undo** (`mem_undo`: both memories current again, linked), then
   **撤回了 / Undone**.
7. **A send in the person's own words** (D832, research/271 §4.1; built: the go, the whole text,
   撤回了 / Undone when taken back in its window; the correction below is D834's, built): its
   go is **按你的原话发的：「…」 / Sent in your words: "…"** (their quote), and the item carries the
   exact text that went out, whole, not clipped to 140 characters, so they can see what the partner
   made of their words and correct it. A send offers **补一封更正 / Send a correction** (and
   **改那条 / Edit that message** where the service can edit a sent message), drafted by Ducter and
   behind Go.

### The words per kind

| Kind · sub | zh | en |
|---|---|---|
| sent · mail | 发邮件给 {to} | Mailed {to} |
| sent · message | 发消息给 {to} (no one named: 发了一条消息) | Messaged {to} (Sent a message) |
| sent · agent | 发给 {to} | Sent to {to} |
| sent · post | 发了一条帖子 | Posted |
| paid · card | 付给 {to} | Paid {to} |
| paid · buy | 在{via}里付了款 | Paid in {via} |
| paid · checkout (D436) | 在 {to} 下了单 | Ordered on {to} |
| called · call | 打给 {to} | Called {to} |
| filled · signin | 登录了 {to} | Signed in to {to} |
| filled · detail | 在 {to} 填了保存的信息 | Filled a saved detail on {to} |
| filled · key | 把密钥 {to} 给了任务 | Gave a task the key {to} |
| filled · account | 在{via}里登录 | Signed in in {via} |
| changed · calendar | 加了日程 · 改了日程时间 · 回复了邀请 | Added an event · Moved an event · Answered an invitation |
| changed · merge | 合并了 {to} | Merged {to} |
| changed · pr | 开了草稿 PR | Opened a draft PR |
| changed · files | 改了 {n} 个文件 | Changed {n} files |
| changed · setting | 在{via}里改了设置 | Changed a setting in {via} |
| changed · install | 在{via}里装了东西 | Installed something in {via} |
| changed · write | 在{via}里改了东西 | Changed something in {via} |
| changed · auto (D850) | the act itself, e.g. 把 {person} 的报销 {claim} 记为同意 | Marked {person}'s claim {claim} agreed |
| changed · auto (D1222, a step inside handed-over work) | what was decided, then **问的是：{question} / The question: {question}**; or a step, as done only when Ducter took it (**把 {pr} 标成了可以审查 / Marked {pr} ready for review**), else **放行了：… / Allowed: …** or **没有做：… / Not done: …**; with **你交代过：「…」 / You handed this over: “…”**, **你之前说过行 / You said Go to it before**, **你上次就是这么答的 / Your own answer when asked before** or **做法它自己定的 / Its own choice of method**; then **要改回：… / To undo: …** or **不合适就说一声，照你说的改 / Not what you wanted? Say so and it gets changed** | |
| changed · merge, approve (D1227, a pull request Ducter finished on the kept permission) | **合并了 {pr} / Merged {pr}**; **给 {pr} 发了 /lgtm，等机器人答复 / Posted /lgtm on {pr}, waiting for its bot**, then **机器人收下了，还没合并 / its bot took it and hasn't merged it yet**; or, as it ended: **后来不是机器人合并的 / then someone merged it by hand**, **后来它没合并就关了 / then it was closed without a merge**, **收回了给 {pr} 的 /lgtm / Took back the /lgtm on {pr}**, **机器人没收下 / its bot didn't take it**, **带上了没复查过的新提交 / with a newer commit nobody reviewed**, **还没读到 GitHub 的结果 / GitHub hasn't confirmed yet**. Then **「{task}」独立复查通过 / “{task}” reviewed and passed it**, **你说过不用问：「…」 / You said not to ask: “…”** and **不想再这样，去设置的「不用问我的」里收回 / To stop this, take it back in Settings, under Without asking**. One item an act, from the moment it is asked of GitHub (`pr_finish`) |
| changed · memory (D961) | 理顺了两条记忆 | Settled two memories |
| deleted · calendar | 取消了日程 | Cancelled an event |
| deleted · item | 在{via}里删了东西 | Deleted something in {via} |
| read · account | 看了 {via} | Looked at {via} |

A read's facts are its count (**{n} 次 / {n} times**) and who asked; never what it read.
An Auto's act for a teammate (D850) has its own facts, each its own element: **Auto「{auto}」 / Auto “{auto}”**, the rule **按「{doc}」第 {v} 版 / By “{doc}” version {v}** (or the person's Go), and for an act whose last step is a person's, **付款还是你来 / Paying stays with you** and **付款前都能撤回 / Can be withdrawn until it's paid**; never "can't be undone here", since a mark is a record.
While its record is `decided`, the card offers **撤回同意 / Withdraw agreement** (the shared text button, D850 addendum). The tap is the person's own act, so nothing asks again: the mark is withdrawn in the system where it was recorded, a `withdrawn` record cites the act, the colleague hears one line on the same Bridge thread (**{owner} 撤回了对 {about} 的同意。**), and the card fades by colour (D374) with **已撤回 {time} / Withdrawn {time}**. A second tap does nothing. Once a person writes back that it was paid, there is no withdrawal here: **已经付了款，要退回得找银行 / Paid already; to undo it, go to the bank**.
The amount is its own element in one place on every card: the trailing slot level with the title (on the web the card's second column, its ways on under it; on the Mac before the time).

## The place

**替你做过的 / Done for you**: on the Mac a whole-window place (like Past tasks); on the web a
sheet, a centred panel when wide, the whole screen on a phone. Not a Settings pane.

| From | How |
|---|---|
| On hand | Its last lines: **替你做过的 ›** next to **做过的事 ›** |
| The morning note | Under the partner's morning note (finds rung `morning`), one quiet line **替你做过的 ›** |
| The Mac's menu | **替你做过的… / Done for You…** (⌘⇧Y) in the same menu as Past Tasks |
| The partner | "你今天替我发了什么？" answered from the same list (the `did_list` tool), in one or two lines |

The top: the title; one large field **按人或任务找 / Find by person or task** (searches as you type); one row of filters on a sunk track (the chosen
one the knob, D270): **全部 / All · 发出的 / Sent · 付款 / Paid · 电话 / Calls · 登录和填写 /
Sign-ins and fills · 改动 / Changed · 删除 / Deleted · 看过的 / Looked at**, each with its count
for the range, and only those there is something of. With one kind only there is no row: it would filter
nothing (a chosen filter stays, so it can be left).

Then the days, newest first: **今天 / Today · 昨天 / Yesterday · {weekday, date}**. Each day's
header has its counts as separate small facts (**发了 {n} / {n} sent · 付了 {n} 笔 / {n} paid ·
打了 {n} 个 / {n} calls**), then its cards. A day with reads only says so under its header. The
last seven days come first; **更早的 / Earlier** adds seven more.

**The empty day.** Today with nothing sent, paid or called: the clay character with its notebook
(`idle`), **今天没有替你发出、付过或打过什么。/ Nothing sent, paid or called for you today.**, and
under it what did happen, as facts: **看了 {n} 个账户 / Looked at {n} accounts**, **下面有 {n} 处改动 /
{n} things changed, below** (the cards follow; the day's header then says no counts of its own),
**替你定了 {n} 个问题 / {n} things decided for you**, or **其他也没有 / Nothing else either**. A filter or
words with no match: **没有找到 / Nothing found** and **全部 / All** to clear.

**What was settled without asking (D1222)** says only what is known:
- A step Ducter took itself (it marked a pull request ready, pushed or opened one for a task) is **sent**, on
  one card; a pull request it opened for it isn't listed twice.
- A step a task was only told it may take is **放行了：{step} / Allowed: {step}**. Nobody saw whether it was
  taken, so it is counted as decided, never as sent or changed, and a day that has one doesn't claim that
  nothing went out: no character, only the cards and **替你定了 {n} 个问题** on the day's header.
- A choice of method, an answer given before and a no change nothing outside: decided, and the claim stands.

Esc clears the field, then goes back to where it came from.

## The partner

`did_list` (partner role, read-only): items in a range (`today` by default, `yesterday`, `week`,
or ISO times), optionally one kind. It returns the same items the page shows, in compact form, and
the counts. The partner answers in one or two lines and offers the page; it never reads out a
read's content (there is none to read) and never invents an item the list doesn't have. A day
with nothing outward is said plainly: 今天没替你发过或付过什么。

## Protocol

`packages/protocol/src/did.ts`: `{ t: "did", id?, query: { since?, before?, kinds?, q?, limit? } }`
answered with `{ t: "did_result", id?, items, counts, since, before, more? }`. Items are derived on
the home from the Log and the Autofill uses at read time (`packages/core/src/did.ts`); nothing new
is stored. Undo is the existing `task_action` `undo`.
