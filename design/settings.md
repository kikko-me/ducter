# Settings, pane by pane (D296)

How each pane of Settings feels to the person in it, and the small pieces every pane shares. The
grid and its rows are D273's and D289's (`ui.md`, `settings_rows.go`, `set-grid.tsx`); the
words are the glossary's (`product-model.md`). 记忆 / Memory is D295's and Agent 通信 / Agent messaging (the rail and pane title; its full name 和你的其他 agent 通信 is its lede) is
your other agents (short in the list: Agent 通信 / Agent messaging) is D332's (`bridge.md` "Simple, by who"); neither is covered here, except where D459 made them one hand with the rest and D470 gave Agent messaging the partner's voice (below).

## Who is here, and what they feel

Three people open Settings (AGENTS.md): **H** a heavy multi-agent developer, **C** a consumer
personal-AI user, **F** a fresh user who has never heard of a subagent.

| Pane | Who is here, mostly | Before | After | How it starts (first time, nothing to learn) |
|---|---|---|---|---|
| 伙伴 / Partner | H (which AI agent, which model, who does tasks); C renames it | "Is it on the smart one? Is it using up my limit?" | It is itself, on the model they chose, and they can see what is left in plain sentences | The partner's face and name at the top; one line where it lives and what it thinks with, as a phrase (住在这台 Mac 上，用 Claude Code 的 Opus 想事情) |
| 通知 / Notifications | C and F: "will it bother me at night?" | Unsure when it will interrupt | Quiet hours and the default wait are set, and the partner says in one line what that means | Notifications on, quiet hours 23:00–08:00 offered with one switch |
| 账号 / Accounts | C most (what it may read; whether it may call); F next | A wall of rows each saying the same green word | Calm: the place says how it reads, a row speaks only when it differs; flipping a switch gets one word back from the partner | The one tap (oo) or the add row; nothing read until they say yes |
| 聊天软件 / Chat apps | C (Telegram, Slack, Feishu / Lark, DingTalk, WeCom), H (Slack, Feishu, DingTalk, WeCom) | Connected, but to what? | "在 @bot 等你": it is waiting there, by name | One group per app, resting as its row with 设置 / Set up and a four-word where-line (在钉钉里找我 / Find me in DingTalk) until pressed (D365, Batch E); its privacy sentence waits in the first step; nothing connected until they paste a key |
| 密码和银行卡 / Passwords & cards (D336) | C booking travel | Unsure what it can see, and what "autofill" even keeps | Each saved thing is a row with its mark; what it can and cannot read said once | Its list line says what it is for and where it is kept (登录、付款、填地址时用，锁着存在你的电脑上); three add rows, one per kind; the uses section says none yet |
| 外观和声音 / Look and sound | Everyone, briefly | — | The preview smiles back at a choice (D150); a look changes the whole app at once and 换回 Pebble is one tap | The preview stage, the installed looks as tiles, each its own window in miniature with the one in use ringed in accent (D802; Plugins' cards show that same window larger with its words, the ring and 正在用 once), 更多外观 opens Plugins, then the light/dark, language and sound groups |
| 插件 / Plugins (D673) | H adds a look; C uses a friend's | "Someone else's code, but which part of me?" | The lede says it plainly, and a theme's card says it reads nothing and only changes the look | The shelf: the looks as cards (a real conversation preview in each look's tokens; the chosen one ringed in accent with 正在用 once), the importers as rows, and the repositories; the privacy sentence waits in an importer's sheet |
| 在哪儿运行 / Where it runs | H (a server home), F once ("does closing the window stop it?") | Afraid closing the window loses work | This Mac (or hel) as the group's first row, small clay in the tile column, and one sentence that it keeps working; each computer's card says its state as Your devices does (醒着, 在做 2 个任务, 睡着了, 连不上) with its dot (D802) | The row and its sentence; Rest, data and Remove further down, quiet |
| 更新和关于 / Updates and about | H checks versions; C reads Help | "Up to date · checked…" read as two facts | One phrase per computer (刚看过，已经是最新的) under a name that says what it is to the partner (Ducter 住在这儿); on a Mac home one check and one button for the app and the home (D337); one update is one hero line and one 更新 (Batch C); a computer that can't be updated from here says why, and every such computer shares one copyable line under the group (D690, Batch C), and 自动更新 names the computers it covers (D690) | The About card; the versions card; help links |

## The flows walked

Each pane was walked at Mac 1280 and 900 and web 1400 and 390, zh and en, against the demo core
with the author's accounts laid over it (`.shots/d296/before`, `.shots/d296/after`):

- **First run / empty:** Passwords & cards' three add rows and its empty uses header; Chat apps with
  nothing connected (each app's steps); Accounts with only the offer.
- **Connected:** Accounts with OOMOL (eight services, two calendars), Tuwa connected and own
  number on a server home; Telegram linked.
- **Error:** a source unreachable (every row says 连不上 in the failed ink: a row that differs);
  Tuwa signed out (its first row says so, with 重新登录).
- **Destructive confirm:** 停用 OOMOL, 断开 Tuwa, 删除我的声音, Chat apps' disconnects: quiet
  until hovered, asking in place (D289), unchanged.
- **Long names:** accounts are one line and cut with an ellipsis on the phone; a state word at the
  right edge now appears only for the exceptions, so the account has the room.
- **Narrow:** at 900 the rows keep two edges; at 390 a row's control drops under its words
  (D273) and a group's first row keeps its state at the right edge.

## Shared pieces (D296)

| Piece | Mac | Web | Use |
|---|---|---|---|
| A row that goes elsewhere, with its tile | `tileLinkRow` (`settings_rows.go`) | the list rows of the phone's Settings | AI accounts → Devices (the agents' coins); Your devices and AI accounts (a clay laptop) |
| A switch alone at a row's right edge | `switchControl` in `tileRow` | `Switch` (`controls.tsx`, D295) | Use my voice; a service's 自己留意 |
| The partner's one word after a change | `say` / `saidLine` (`settings_rows.go`) | `say` / `Said` (`set-grid.tsx`) | Quiet hours, the default wait, a service's watch switch, To-do sources' choices and removal, Agent messaging's trust changes, a rule's removal, a folder move |
| A setting said in the conversation, under the reply (D815) | `setLine` (`setsaid.go`), the Noted line's look | `SetLine` (`set-said.tsx`), `proof noted-line` | 改好了 with 撤销, 改回去了, a device's own (这台改好了 with 撤销 where it was said, a tap elsewhere; D866), 在设置里打开 |
| A list of names of one kind | `listWords` (、 / , ) | `t("acct.sep")` | oo's accounts; your details |
| A thing never set up, resting until chosen (D337, D365) | `chatHeadWith` + `chatSetUp` (`chats.go`); the own number's group | `RestRow`, the rows of one 还能连上 / You can also connect group (`channels.tsx`, D720 setpolish-web); `own-phone.tsx` | Chat apps (Telegram, Slack, Feishu / Lark, WeChat); calls from your own number |
| A choice of a few as a row, the choice at the right edge (D432) | `tileRow` with `choices` | `chat-row` with `Seg` | 等多久再按默认做, 每天最多, To-do sources' 新的来了 and 做完以后 |
| A pane still being read (D432) | `paneWait` | `Waiting` | Partner and Notifications (Mac), To-do sources, Chat apps (web), Passwords & cards |
| A line to copy (D432; one look D459) | `lendCopy` (kind `line`, `check`, `ask`) | `CopyLine` | Memory's and Agent messaging's missing tool |
| A pane's one switch (D459) | `headRow` with the switch, `footRow` for where it shows up | `GHead` with `Switch`, `GFoot` | Memory, Agent messaging |
| A live preview stage on the paper (D150, D445) | `lookPreview`, `notifyPreview` | `LookPreview`, `NotifyPreview` (`settings-delight.tsx`) | Look and sound / This phone, Notifications |
| A choice of many as one pill (D445) | `pill` + `listPanel` (`modelPill`, `timePill`) | `Select` | Replies in, Codex's models, quiet hours (Mac) |
| Several of many as one pill (D750) | `pill` + `listPanel` + `menuTick` (the list stays open) | `MultiSelect` (`menu.tsx`) | Languages I write in |
| A group's note: under its heading, never under the card (D289, D365) | `group(…, note, …)` | `<p class="g-note">` after the heading | To-do sources' empty line; what your AI agents keep; the trust lists |
| The rail's chosen tab | the knob under the tabs, sliding (`railKnob`, `Nav.Across`) | — (the phone's list pushes, D290) | Every move between panes |
| A pane coming in | `paneEnter`: a short rise from the side the knob came from | the pushed page from the trailing side, the list back from the leading side (D290) | Every move between panes |

### Languages I write in (D750, issue #340)

Under **回你用的语言 / Replies in**, in the same card: **你用的语言 / Languages you write in** (Batch D: the group reads as one voice), its pill
at the row's right edge with the languages by their own names (**Português (Brasil)、English**), and
while they are inferred **按你写过的话猜的 / Guessed from what you've written** under the words. The
list ticks several and stays open: **按我写的话猜 / Guess from what I write** (back to inferring),
the person's own, another form of one of theirs, the common ones, then **更多语言 / More languages**.
The last one can't be unticked. The partner's word after it: **好，以后认你写的语言，只在 {list} 里
挑。/ Got it: when I read what you write, I'll pick from {list}.**, or **好，以后从你写的话里看你用哪些
语言。/ Got it: I'll tell your languages from what you write.** On a phone the pill drops under the
words as Replies in's does (D468). Shots: `.shots/issue340/`.

### The partner's word after a change

Only where the change has a consequence a person might not guess from the control itself, and
only once per change: quiet hours (**好，23:00 到 08:00 我不吵你，结束时一起告诉你。/ Got it: I'll
stay quiet from 23:00 to 08:00 and tell you everything after.**), quiet hours off (**好，有事随时找你。
/ Got it: I'll find you whenever something comes up.**), the default wait (**好，你没回的话，1 小时后我按
默认做。/ Got it: if you don't answer, I'll go with the default after 1 hour.**), a service's watch
switch (**好，Slack bot 我自己留意着。/ Got it: I'll keep an eye on Slack bot myself.** · **好，
Slack bot 你问起来我再看。/ Got it: I'll look at Slack bot only when you ask.**), a partner's new
figure (D565: **好，我现在是{figure}了，还是我。/ There: I'm {figure} now. Still me.**, said by that
partner, its small figure in its new shape where the pebble pops in). D296's later changes say what
will now happen, never "done" for the tap: **新的来了** and **做完以后** on To-do sources (**好，新来的待办
我会直接开任务做。**, **好，做完以后我会在 GitHub 上留言并关掉。**), a source's removal (**好，移除了
{name}。已经接下的事还在；它们在那个软件里的变化，我不再看了，也不会再写回去。**), Agent messaging's
**改成先问你 / 不再听它的 / 恢复**, a rule's removal (**好，以后不按「{rule}」了。**) and the Ducter folder's
move (**好，以后的活儿都在 {path} 里做。**). Each is said only after the home's own frame shows the change.
It is a 12-point
clay pebble on the done ink that pops in on Bouncy's spring (web `--t-pop` on `--spring-soft`)
and the line in the soft ink rising 4 on Across's spring, under the group on the text edge; it
goes after 4 s. Reduced motion: it appears and goes without moving. Never a toast; never for a
choice whose control already says everything (the theme, the language).

### Per-service state on Accounts

A source's first row says how it reads (在留意 / Keeping an eye out, 你问起来才去看 / Reads only when
you ask, 已暂停 / Paused, or what went wrong). A service row says its own state only when it
differs from that: under 在留意, a row with its switch off says **你问起来才看 / Only when you ask**;
under 你问起来才去看, a row watched on its own says **自己留意着 / Watching**; **不看 / Not read** and
**连不上 / Can't reach** always speak, except when the source itself is down: then its first row says it
once with **再试一次** and its rows are quiet, their marks faded (D475). The switch says the rest.

## The rows other choices left behind (D307)

A choice made on a card (a limit card's hand-off, 别再看了 under the first words, 不再显示 in Past
tasks) or a thing that had only one door (a pasted key: the first run and an empty conversation)
also lives in Settings, so it can be seen and undone in one place:

| Where | Row | Same setting as |
|---|---|---|
| 伙伴 / Partner, in **再添一个 AI agent / Add another AI agent** (D322) | **贴一个 API 密钥 / Paste an API key**, its button opening D298's card in place (no title, no card in the card) | the first run's and the conversation's key card |
| 伙伴 / Partner | **额度用完的时候 / When a limit runs out**: **直接换别的 AI agent 接着做** and its one line | the switch under a task's limit card (D297) |
| 伙伴 / Partner | **你的 AI agent 留下的记录 / What your AI agents keep**: **读它们留下的记录 / Read what they keep** (D327: one switch for Past tasks and a look the person asked for; off forgets; D377: off at the home means no computer for tasks is asked either, each of which also keeps its own yes on its card), each hidden agent and each folder left out with **再显示** | 别再看了 / 还是看吧 (D298, D327), Past tasks' 不再显示 (D299), 这个文件夹别看了 (D327) |
| Devices, the home's card | **或者，贴一个 API 密钥 / Or paste an API key**, a flat row under the AI agents' tray | the same card |
| 这台手机 / This phone (web) | **浅色和深色 / Light and dark** | the Mac's row under Look (D302) |

Each change gets the partner's one word (D296) where it has a consequence the switch doesn't show:
the hand-off, the looking, an agent shown again. A key pasted in Settings is answered there only.

## 伙伴 / Partner, as one story (D322, 2026-11-17)

The author on v0.0.65's pane: "你仔细审视过整个 UX flow 视觉细节各方面么？" It was assembled from five
decisions (D89's socket and tray, D150's header, D296's lines, D307's key and hand-off rows), and
it read that way: the same "another AI would help" said three times in three shapes (the tray's dashed
未安装 coin, 谁来做事's one sentence with a button floating over empty space, the key card); a
sunken tray and a 128-pt coin breaking D289's grid; three stacked lines under the coin (用它默认的模型 /
**自动选的：只有 Codex 登录了** / 已登录), two of them saying nothing; the reassurance
**换了以后……都还在** shown when there was nothing to switch to; and no order a person could follow.

### Who comes, with which question

| Who | What they came to find out | What they feel before → after |
|---|---|---|
| **H** heavy developer | Which agent and model it thinks with; which agents get tasks and how it picks; whether a second agent or a key would keep overnight work going when a limit runs out | Hunting through art for facts → each answer is one row, in the order they'd ask |
| **C** consumer | "Is it on something good? Do I need to pay for more?" | A shop of coins they don't own → one row of what it uses, one place that says what another would give |
| **F** fresh user | "What is all this?" Usually arrives from 改名字 | Vocabulary (AI agent, 额度, 密钥) all at once → name, one line where it lives and what it thinks with; the rest only says what is true for them |

### The cases, and what the pane says in each

| Case | 想事情用 / What I think with | 做事的 / Who does the tasks | 再添一个 AI agent / Add another AI agent | 额度用完的时候 |
|---|---|---|---|---|
| **First run, none signed in** | One row: **还没有能想事情的 AI agent**, **在下面登录一个，或者贴一个 API 密钥。** | Not shown (nothing to say that the row above didn't) | Its note says what it unlocks (**…就能开始想事情、做事**); a row per agent to install or sign in, then the key | Not shown: no limit can run out |
| **One agent** (the author: Codex on a server) | The agent, its model (or **用它自己默认的模型**), its limit when it reports one; no Switch, no reassurance | One line on the paper: **现在每个任务都由 Codex 来做。** (its row would repeat the one above) | **有了第二个，Ducter 就能按事情挑；一个的额度用完了，另一个接着做。**; Claude Code **去安装** / **去登录**; the key | The switch, and **现在只有一个 AI agent 能做事：额度用完时，等它恢复再接着做。** |
| **Several agents** | The agent with **换一个 AI agent** (the others listed in place, each **用它**), the model's choice with its one phrase, the reassurance as the group's last line | A row per signed-in agent (limit, **Ducter 想事情也用它** on the one it thinks with) with its **用它做事** switch; how it picks as the section's note; the rules; **打开任何一个任务，都能换别的 AI agent 接着做。** | **多一个，我挑的时候就多一个选择。** (D551) and the key | The switch |
| **On a server** | Same rows; the header says **住在 hel 上**, sign-in rows say **在 hel 上登录** | Same | The buttons go to Devices, where the server's card signs it in | Same |
| **A pay-per-use key only** | The agent the key runs (DeepSeek Harness) with **用你贴的 API 密钥，按用量付费** | One line, as with one agent | The subscription agents, and the key row again (a second key) | As with one agent |
| **A free key** (D449: OpenRouter's free models, a Gemini key) | pi with **OpenRouter 的免费额度，今天还剩约 12 次** (Gemini without a cap said: **Gemini 的免费额度，每天有上限，用完了到它的时间就恢复**) and **结果不再做独立复查，额度先留给你自己的事**, in place of **按用量付费**; spent: **OpenRouter 的免费额度今天用完了，明天 8:00 恢复；想不等的话，充 $10 就能多很多。这期间发来的消息到时按顺序回** | pi's row **用免费额度，和伙伴共用** (with two or more agents) | As with a key | As with one agent |
| **Its own agent held** (D435: out of credit, too busy, or failing) | Another answers: that agent, its first line **Claude Code 的额度用完了，这会儿先用它，20:53 换回去** (D150's **你选的…现在用不了** not said on top); none: the held agent with **额度用完了，20:53 恢复。别的 AI 也接不上，这期间发来的消息到时按顺序回** in place of its limit line. The header: **这会儿先用 Codex 想事情** / **20:53 接着回你** | Unchanged (the one answering is marked **Ducter 想事情也用它**) | Unchanged | Unchanged (D297 is about tasks) |

### The order, and why

1. **The partner** (the pane's header, on the paper like every pane's: the clay partner at 64, the
   name, **住在 {home} 上，用 {agent} 想事情**). Its art lives here only.
2. **想事情用** — what it is (the question every user has first).
3. **做事的** — who does the work, and how it chooses, in one sentence; per-task override last.
4. **再添一个 AI agent** — the one place that answers "should I add another, and what do I get":
   signing in an agent and pasting a key are the same move, so they are one group, said once.
5. **额度用完的时候** — only meaningful once something does tasks.
6. Then how it talks, what your agents keep, and the trust lists (unchanged).

Rules: coins at the 40 tile size (D289), no sunken panels or art inside groups; a line that says
nothing (已登录 on a signed-in agent, 自动选的 when there was no choice) is not shown; the
reassurance and any control appear only where a change is possible; a change is answered once in
the partner's voice under its group (D296: **好，从你的下一句话开始，我用 Codex 想事情。**, **好，挑谁
做事的时候我会算上 Codex。** / **好，Codex 先不接新的事了。**; D777: when that switch leaves no AI agent
that can work on web pages, signed in on a computer that browses and can be reached, **好，pi 先不接新的事了。
这样网页上的事就没有 AI agent 能做了，需要的话再打开 pi 或 DeepSeek Harness。 / Got it: pi won't get new tasks
for now. That leaves no AI agent for work on web pages; turn pi or DeepSeek Harness back on if you need it.**),
never a floating toast. An agent that never takes work on web pages (D416: Antigravity, Cursor, Devin CLI,
Kimi Code CLI, OpenCode, Dim) says **不在网页上做事 / Doesn't work on web pages** as a muted line on its row here
(D43: the limit shown where the switch is, from the device view's `noWebTasks`) until the person turns on its own
**也在网页上做事 / Work on web pages too** (D868, #469). That switch is on the agent's row in its
computer's card on Your devices, under its **用它做事**, with one line: **打开后，它替你上网时也带着你自己的 MCP
服务器、技能和钩子。 / Turned on, it browses for you with your own MCP servers, skills and hooks still loaded.** Off by
default; on, the person's choice of that agent holds for web pages, in Ducter's own browser only, and the
unprompted pick still puts the agents that keep the setup out first. The tray, the socket
and the token's flight stay where they belong, on Devices (D89's game moment moves there whole).

Shots: `.shots/d322/before`, `.shots/d322/after` (Mac 1280 and 900, web 1400 and 390, zh and en, light
and dark, each of the five cases).

## The walk of 0.0.67 (research/118, D330)

Every pane walked in the real Mac app (cua-driver, scratch bundle id and HOME) and the web at 1400 and
390, zh and en, light and dark, as each of the three users (`.shots/settings-0067`). What changed:

- The web's **这台手机 / This phone** in a browser on a computer is **这台电脑 / This computer**, with
  the clay laptop (D330 (1)); the phone and iPad keep theirs.
- **回你用的语言 / Replies in** on the web is one pop-up at the row's right edge, as on the Mac, not
  fourteen rows.
- The Settings list's hero says what the partner thinks with only when it can (it said Claude Code with
  none signed in); the partner's face is no longer repeated in the Partner page's title on the web.
- With none ready, the group is **添一个 AI agent / Add an AI agent** (D330 (2)).
- Accounts: the Tuwa row is **用 Tuwa 打 / Call through Tuwa** under 打电话 / Phone calls (the section's
  name was said twice), with its foot line on the Mac too; nothing yet is said on the add row on the
  Mac, as on the web; the own-number foot is one sentence pair with no stray space; the looked time says
  what it is (**14:07 找的 / at 14:07**).
- The web's version line is one phrase as on the Mac (**刚看过，已经是最新的**); the night-update note
  says **一台一台地更新 / one computer at a time** on both (the web said "in the same order", a phrase from
  the update-all card); the Mac's versions note sits under its title like every group's.
- 要不要先问's note and Passwords & cards' 你的资料 note sit under their headings on the web, as on the Mac.
- **不用问我的 / Without asking (D413)** sits under 要不要先问 on the Partner page once the person has
  said one: each row says what (**评审写完直接发到 GitHub**) and their words, the owners only when it is
  bounded (D424), with **收回 / Take back**; the word after it is said under the group. Nothing shows
  before the first one; until then 要不要先问's note says how one is made (**评审想直接发，跟它说一声就行。**, D424).
  D499: a task's own steps can be rows too (**重跑 PR 的检查不用先问**, **在它的 PR 下留言不用先问**,
  **推送它自己的分支不用先问**), bounded **在 {owners}** or **只在「{task}」里** (kept for one task, listed
  while that task is open); the word after a take back is **收回了：以后这类先问你。**
  D596: the dev flow is a row too, **开发做完、验证好，直接开 PR 交给帮手 / Verified work goes straight to a PR
  and your helper**, bounded **在 {owners}** (the owners or repos named, else where the person's tasks
  work when it was said), their words under it, **收回** as every row. Shots `.shots/standing-dev/`.
  D601: a row kept by a tap on a Go card's **以后这类直接做 / Always do this** says so in place of words,
  **你点了「以后这类直接做」 / You tapped “Always do this”**, with its day as its own element, bounded **在 {owner}**
  (where that card acted); **收回** as every row, and the next card of that kind asks again. Shots `.shots/always-do/`.
  D774 (#353): a connection write is a row too, **「{action}」直接做，做完告诉你 / “{action}” goes without
  asking, and you're told after**, bounded **在 {connection}** (or **在 {connection} 的 {account}**), with whether
  it can be undone (**能在「替你做过的」里撤回** or **这里撤不回**), their words or their tap, and **收回**. A write
  set to Never is a row with a drawn ring and stroke, **「{action}」从不做 / “{action}” never runs**, and **收回**
  (it asks again; said **收回了：以后这个先问你。**). {action} is the action as its service names it (an MCP tool's
  `annotations.title` or `title`, an OpenConnector guide's title), never its id; with no name the row says what it
  does there by Done for you's classification (**在 {connection} 里改东西…**, **在 {connection} 发消息：从不做**). The three
  lists under 要不要先问 are groups: each header stands S6 off the list above it, on the web and the Mac.
  Shots `.shots/without-asking-writes/`.
  D1301 (#1054): one whose service says nothing of itself adds its place (**只管「{place}」这一处 / Only in “{place}”**, **这个账号里的所有地方 /
  Everywhere in this account**) and, as its own line in place of **这里撤不回**, **{connection} 没说谁能看到，也没说能不能撤回。 / {connection} doesn't
  say who can see it or whether it can be undone.** Shots `.shots/many-writes/`.
- The records switch speaks of the partner as 它 / it, like every Settings line; Passwords & cards' kept line
  says 解锁用的密钥在 Mac 的钥匙串里 (密钥 alone read as the API keys right above it).

## Follow-up on 0.0.68 (D337)

research/118's three open items, closed (`.shots/settings-0068`: Mac test renderer at 1280, web at 390,
zh light, demo cores on fresh data folders):

- Accounts: **用你自己的号码打 / Call from your own number** is one quiet coming-soon row — its
  clay, the title, and **即将推出 / Coming soon** as the quiet second line (Batch E; was a feature
  description with a tag, then a second row repeating the title) — with no setup steps on a server
  home. On a computer beside the phone the setup still rests as one row with **设置 / Set up** until
  the person presses it or has started it (a phone plugged in, the live-voice key, a test call);
  what the home finds by itself is not a start. Both clients share the rule (`ownStarted`).
- Updates and about on a Mac home says one check, the latest of the app's feed and the home's, with
  one **检查更新** that reads both; this Mac's versions row keeps only an update's news. The web
  already had one.
- Every demo core starts from `apps/web/demo-core.ts`: pretend `nmem`, Mem plugin check, speakers,
  adb, agent sessions and computer name, so no shot shows this machine.

## 通讯录、笔记和文件夹 / Contacts, notes and folders (D847)

The three tiles live under 账号 / Accounts, after the account sources and before 打电话 — 通讯录 /
Contacts, 笔记 / Notes, 文件夹 / Folders — each one group in the same world as the account tiles
(D43: where it lives, what it does). A tile shows its sources (a Google Contacts connection or the
Mac app's feed, the picked notes folders, the allowed file folders), its Reads / Asks pair, and its
one action: **重新读一遍** for contacts, **移除** per folder and an add row with a path field for
notes and folders (the Mac's 用访达选 when this Mac is the home, later). Read-only everywhere: a
write to any of them is a card, an attachment is content Ducter chose, and a note is evidence, never
a permission — the tiles say so in their own words. The frame is a view only (`library` in
`packages/protocol/src/library.ts`): sources, states and counts, never a contact's note, a note's
text or a file's words. Each tile's head wears the one clay family as the accounts (the lead's
`set_contacts` and `set_folders`, the partner's `notebook` for Notes), so its title, the 会看 /
先问你 labels and its rows share one text edge; 只读 is said once, in the section's note. A folder's path shows with ~ for home, folded in the middle when long, the whole
path in its tooltip.

## 待办来源 / To-do sources (D341)

A new pane after 账号 / Accounts, for the developer with issues and the consumer with an Obsidian vault;
the fresh user sees what it is and nothing happens until something is added. Each source is one group
(its own mark, whose or which folder, counts apart), two segments (新的来了, 做完以后), the standing line,
a quiet 移除 that asks in place and says what stays; then 还能加上 (the home's gh, the vaults Obsidian lists
there, a folder by path; Jira's coming-soon line is out (Batch E)). A failed source is one
sentence in the person's language, the app's own words behind **详情**, and **再试一次**. Flows and words:
`task-sources.md` §6.

## The pass of 0.0.79 (research/135, D365)

Every pane scored (hierarchy, alignment, contrast, states, words, flow, delight) on the Mac's test
renderer and the web, both widths, zh and en, light and dark, the three users (`.shots/settings-pass`).
The two weakest, and what changed:

- **聊天软件 / Chat apps** (21/35): every app never connected showed its whole setup. Each now rests as
  its first row with **连上 / Connect** (Settings P2; was 设置 / Set up) and its privacy line; the steps open in place. A refused key or a
  connect on its way keeps them open. Feishu / Lark joined later with the same shape (D622, below).
  `docs/chat-apps.md` says **Set up** first.
- **待办来源 / To-do sources** (22/35): with nothing added the add group says
  **还没有加上的。在下面挑一个。** under its heading (no card holding one line); the web's add rows are
  rows at 15/700 and the vault path is the shared add row, as on the Mac; who owns a to-do sits under
  the lede on both.
- Smaller, one each: Where it runs has no group title repeating the page's and **加一台做事的电脑** has its
  clay (a server) on the shared text edge; the records note sits under its heading; the web's trust lists
  carry the Mac's drawn check and ask bubble; the web's 这台电脑 says what each choice does; the web's
  night-update line is its switch's line; 「今天有什么安排」 in 「」.

Left then, done in the second pass (D374): the versions row, the faded marks, 按住说话的键's line.

## The second pass (D374)

- **A faded mark keeps a contrast floor.** "Not set up" (or down, or coming soon) takes the colour
  away, never the shape, and never by transparency: a drawn mark is its shape in the muted ink with its
  white holes the tile's ground; a picture is grey, its tone times the theme's `Faded` token, so its
  middle keeps 3:1 on the card in both themes (`theme/faded_test.go`). The tile keeps its clay. One
  token on each platform (`Tokens.Faded`, `--faded-art`, `--faded-ink`); every faded tile uses it.
- **Updates and about's versions card is rows** (the shared `stateRow`): each computer under a
  hairline, name, line and its one state on the left; its version and the home's **检查更新** at the
  right end. The night switch is a row under its own hairline. The web's version line is a row the same
  way, titled **各台电脑上的 Ducter**.
- **按住说话的键** says what the key does (**Ducter 在最前面时，按住它说话，松开就放进输入框。**); Fn adds
  the dictation line; 不用键 points at the microphone.

## Updates and about: a row that can't act says why, and the switch says whom it covers (D690, #280)

A computer that is behind and cannot be updated from here is never a dead end. Under its row,
in the row's own words: why (连不上, another Mac's app **在那台 Mac 上更新一次**, **太旧**, 从源码运行)
and **the one line to run on that computer**, as the shared copy line (Mac `lendCopy` kind `line`,
web `CopyLine kind="line"`): a platform's installer (`curl -fsSL https://ducter.ai/install.sh | sh`,
or PowerShell `irm https://ducter.ai/install.ps1 | iex`), `git pull` for a checkout
(another Mac's app takes the installer too: it puts the new app in place and opens it). A Windows worker from before this release reports `source` although it is a
compiled zip install, so its row says 太旧 and offers the installer; after that it updates itself.
A remote Mac `.app` worker whose Ducter can ask the app (`fromHere`, D187) now gets 更新 in this card
too, not only on its device card.

**自动更新 / Update automatically** says what it covers: the computers that update themselves
(`how === "self"`: the home and each self worker), named on the switch's own line, plus, when some
aren't in it, that those rows say how they update (**「MacBook」不自动更新，那一行说了怎么更新。**);
with nothing self, it says no computer updates itself. The night's default window is D399's quiet
hours, or 3–5 am (**免打扰的 {start} 到 {end} 之间，一台一台地更新：{names}。**, no bracket a line can break
after). Off, the switch's line describes no night and says what off means: **关着：有新版本时，等你点「更新」再更新。/
Off: a new version waits until you press Update.** (Settings P3; D900's 「看它那一行」 pointed at rows that said
only their version).

## An update is said once: one hero line, one 更新, one installer block (Batch C)

One update is never announced five times. On the Mac, **关于 / About**'s update card, under the brand card, says it
**once** — **有一项更新可以装。 / One update is ready.** (or **有 n 项更新可以装。 / n updates are
ready.**) with one **更新 / Update** button (the shared primary; **全部更新 / Update all** when
several wait) that starts the same D224 plan. On the web the same line and button are the update
card at the top of **你的设备 / Your devices**. The titlebar's **更新** pill still points there
(About; on the web the Settings list's 你的设备 row is the quiet way in). **Overview** no longer
carries an update need with a second button, and the update card below the hero has no title or
button of its own: what will update, the order and the computers that can't take part are its
detail (D224, D707 unchanged).

A computer's row says its version, and speaks only when it differs from the hero: one the hero
can update from here (`how self` awake, or an app that asks its app from here) says nothing more;
one that can't says **有新版本** and why (D690's words). Every such computer shares **one installer
block under the versions group**, one entry per distinct line (the shared `lendCopy` /
`CopyLine`), the note naming all the computers it is for (**在 MacBook Pro M3、MacBook Air 上各运行
一次。 / Run this once on each of MacBook Pro M3, MacBook Air.**): two Macs behind the same way are
one slab, never two. The line block is a dark surface in both papers — the ink's slab in the light,
`surface-sunken` with the ink in the dark, never the ink inverted to cream (Batch C;
`codeLineColors`, web `--cmd-ground` / `--cmd-ink`).

**The Mac titlebar pill** (`placeNav`'s 更新, with its count) still opens 关于, where the one line
and button are; a phone or the wide web gets there from the Settings list. D690's one notNow line
per reason and the plan's stop / retry / done states are unchanged.

## The third pass: the person's real counts (D399)

Every pane walked with the author's own shape, read off his home (nine devices, seven accounts, 557
to-dos, Codex's six models, two chat apps linked, two cards, three sign-ins, two keys, long names), on
the Mac at 1000 and 1400 and the web at 1400 and 390, zh and en, light and dark (`research/163`,
`.shots/settings-pass3`). `apps/web/demo-settings-real.ts` is that shape on fakes; the Mac replays the
frames it sent in `TestSettingsRealShapeFits`, which fails on a text off the window, squeezed, or
drawn over another. The grammar it settled, for every pane:

- **What is true of the whole pane is one small line under its lede**, never a paragraph under the last
  card: who owns a to-do, where saved things are kept, what reaches a chat app.
- **A row speaks only when it differs**: a saved thing never used says nothing; a computer as current as
  the home says nothing in the versions card (the home's row says it once).
- **A destructive action asks in place on every client** (the web's chat-app 断开 now does).
- A line names the person's own setting, not the default's rule (automatic updates in **23:00 到 08:00**).

## The fourth pass: flows, and the phone (D404)

Each pane walked as flows, not pages: connect, the state in between, connected, disconnect, a wrong
input, a retry, on the web at 1400 and 390 (the words read at +80 ms, +600 ms and +2.5 s after every
tap) and the iPhone Simulator's Safari (`research/165`, `.shots/settings-pass4`, three flows recorded:
a chat app disconnected and set up again, a card added on the phone, the partner renamed). The rules it
settled, for every pane:

- **Every tap is answered.** Either the state changes in words the person reads at once, or the partner
  says its one line where the consequence isn't shown: a source stopped, a chat app disconnected, a
  retry that met the same lack. A retry never just repeats the same paragraph.
- **Warmth where the moment earns it, once.** A chat app becoming linked (**连上了。以后在 Telegram 里找我也行。**)
  and a new name (**好，以后我就叫小满。**) get the said line with the pebble's pop; on the change only,
  never on opening the page. Nothing else is added: no confetti, no new art.
- **A field takes what the phone's keyboard can type.** A card's expiry reads 0829 as 08/29; an add form's
  first field takes focus; a rename selects the old name.
- **The home's own words are translated, not shown raw**; a service's own words still follow its line.
- **On a touch screen every control is 44 pt**, by size or by an invisible margin, the drawn size kept;
  **a bottom sheet stands on the iOS keyboard** (`keyboard.ts`, `--kb`).

The partner's word after a change (above) now also covers: a source stopped
(**好，OOMOL 停了：它连着的账号我都不看了。想再用，重新连上就好。**), a chat app disconnected
(**好，Telegram 断开了。我们的对话还在这里。**), linked (**连上了。以后在 Telegram 里找我也行。**), and a new name.

## Pass 4 follow-up: the real Mac app (D406)

The Mac app built from source, run against demo cores on their own ports and data folders
(`demo-settings-real.ts`, `demo-bridge.ts` failed, `demo-apps.ts`, `demo-handover.ts`), driven in the
background with cua-driver at its own 1280 × 860 window, light and dark, zh and en (`.shots/mac-real-walk`).
The test renderer had passed every one of these flows; what only the real window showed:

| Flow | Seen in the real window | Now |
|---|---|---|
| Accounts, a watch switch on the fourth of seven rows | the partner's line said under the group's last line, ~400 pt below the fold, gone after 4 s; two switches named **日历, 自己留意** alike | said under the row that moved, naming app and account; the switch's name too |
| Web, every said line (seen beside the Mac's) | no style at all: the body's ink, flush to the card edge, no pebble | the Mac's pebble and soft ink |
| Passwords & cards, add a key | Save with the variable name empty did nothing (its placeholder **DO_TOKEN** reads like a value) | **「变量名」还没填好。** under the form |
| Agent messaging, 改由这台收 → failed | connecting hid the page from the rail: the window jumped to Partner and the failure was never said | the page stays once opened; **没连上：…** with **再试一次** |
| Memory, 再试一次 then Agent messaging | **刚又试了一次** followed to the other page minutes later | only on the page it was tried on |
| On hand, no task and 571 to-dos sorted | **手头没事** while the partner said "都放在任务里了": the board asked for the to-dos only once it had a task | the pile, its groups and the hand-over sheet |
| ⌘K, a small app | a pencil mark | the small window mark its card and Made for you use |
| Accounts with no source | **让 Ducter 帮你看…** under a page that says **小满能看的…** | the partner's name |
| Add a computer, a kind chosen | title and back row the same words (pass 4's leftover) | titled by the kind: **加一台 Linux 服务器** |

Same in both (no change): rename (old name replaced on typing, **好，以后我就叫小满。**), Codex's six models
and the switch line, Telegram disconnect asks in place then says its line, a wrong bot key clears the
field with **这串密钥不对，再拷贝一次试试。** (as the web), a card typed 0829 saves as 08/29, quiet hours by
the arrow keys with **好，22:00 到 08:00 我不吵你…**, the language switch in place, dark mode on every
page walked, the small app's window and its ask answered both in the app and in the conversation,
⌘K by keyboard, the hand-over sheet words first with the subject's 117 found.

Not changed, noted: a pile's partner sentence and the demo's repeated issue titles are fixture data.
The walk's other leftovers are D408 (below).

### D408: what the walk left

- **Read as words, drawn whole.** The views draw every text through `uiText` (`views/type.go`): a text
  holding the word joiners `keepWords` and `keepTokens` put in for line breaking keeps them on screen
  and gives assistive technology its words without them, so 「对话」 is read as a word, not spelled.
  Markdown (the partner's replies, a task's report) is drawn and read by MyGo's own view, which has no
  hook for its accessible text, so it gets the Chinese–Latin gap without the joiners (`mdSpace`): a
  short token there (`ducter/fix-ci`) may wrap at its slash or hyphen. The tray's line has none either.
  `TestNoJoinersInAccessibleText` walks every place and settings page in zh and en against the mock
  home; `TestViewsDrawTextThroughUIText` keeps `ui.Text` out of the views.
- **An expiry shaped as typed, on the Mac too.** 0829 and 829 read 08/29 as the last number goes in,
  the caret after it (the web's `shapeExp`, which now also takes 829). 129 waits for a fourth number
  (1/29 or 12/9…); Save still reads it as 1/29.
- **Doubled keys were the driver's.** The fields take a key once: the key down, its text, the key up
  (`TestKeysTypeOnceInFields`, an input method's composition too). cua-driver's `type_text` sets the
  field's selected text over accessibility first; MyGo applies that on its next frame, so the value the
  driver reads back at once is still the old one, the driver takes the write as failed and types the
  same text again with CGEvents (inferred from the driver's documented read-back and MyGo's
  `setAccessibilitySelectedText:` posting an event; not run against the driver). `set_value` doesn't
  double. A real keyboard was not tried.
- **The window doesn't change page by itself.** The 关于 jump reproduced in a test: the settings rail
  dropped Agent 通信 when a frame no longer called for it, every tab under it moved up one row,
  and a click meant for 在哪儿运行 landed on 关于. The rail now keeps a tab it listed for the session. A
  restart into an update that fails opens Updates and about only after the person's own Restart to
  update here (within two minutes); one asked from the phone or by an Update all plan leaves the page
  as it is. `TestFramesNeverMoveThePage` lets the mock home's frames arrive on every place and settings
  page and checks the page stays.
- **The settings demo links a chat app.** `demo-settings-real.ts`'s Telegram stub sends `/start` with
  each new code 2.5 s after it is shown, so **连上了。以后在 Telegram 里找我也行。** can be reached
  (checked over the demo's socket: forget, connect, code, linked).

## Your devices, a card trimmed (D420)

The author on 0.1.0 with his worker Mac chosen read three lines about Nowledge Mem saying one thing,
**帮 Ducter 做事** twice, and two outline icons beside a negative sentence. The same grammar as the
passes above, on the device card:

- **One line per fact.** Mem is its title and one line (carried: **和 {home} 用同一份记忆，不用设置**);
  a second, soft line only when something asks for the person (an agent to connect, their own
  sessions, trouble), and trouble comes first so the line matches the button beside it.
- **Trust as a sentence, not a list.** What a device uses and never sees is one or two plain sentences
  in the card's soft tray, no marks: the computer for tasks, the phone lent to tasks, and the home
  (**你和 {name} 的对话都存在这台电脑上。**). A phone that is only a window has none.
- **The role once.** The chip that says **帮你做事** (D556; was **帮 {name} 做事**) is the role; the line under the name then
  says **醒着 / Awake** while idle (D802; was 待命).

## A computer's own ACP agents (D772)

A person's own ACP agent is added on the computer it is on, where its other agents are (the author:
"acp agent 不是应该在 devices 里增加么？"). The card's **再登录一个 / Add an AI** is on every computer's
tray; its panel lists what isn't on it yet, then, under a rule, **{device} 上的 ACP agent / ACP agents on
{device}**: what D769's registry finds on that computer's PATH (nothing runs), each row the ACP coin,
its name, the exact command in the mono chip and **添加 / Add** (**已添加 / Added**), then the quiet
**用命令添加 / Add by its command** opening in place (**名字**, **命令** in mono, the note, **添加**; a
refusal under it), with **从文件夹或 git 地址添加** as the quiet second way. A computer that can't
answer says so (away; a Ducter there too old), never the home's agents. An add answered moves the
panel to the new tile, which is D763's sheet in the panel's look (it will, it won't, who wrote it,
then **删掉 / Remove** and **打开 / Turn on**); on, it says what it runs and how it speaks, with **关掉 /
Turn off**. Plugins says nothing about agents. Shots `.shots/acp-devices/{web,mac}`.

## Read at a glance (D424)

The author on 0.1.1's Partner page: "这里好多文字啊，我完全看不进去". Five paragraphs on one page, the
trust lists wrapping onto two lines an item, and the same thing said twice (the language under a picker
that names it; **请你评审的 PR** under a title that means it). The rule, on every pane:

- **A row is its title and at most one short line.** A group's note and a pane's lede note are one
  clause. A line the control already says is dropped (the language picker, 浅色和深色).
- **An explanation a careful person may want sits behind 怎么做到的 / How it works ›**, a quiet link
  under the row or note; pressed, the words open in place in the muted ink and it reads **收起 / Hide**.
  Used for: what the records switch reads and forgets; when a chat app is written to; where WeChat's words go after its day; where a saved
  thing's key is kept; what the details' fields it can read; which versions the night's update takes.
  Never for a word the control already says, never a ⓘ or a popover. Mac `how`, `explainedRow`,
  `groupHow`, `ledeHow` (`settings.go`); web `How`, `Toggle`'s `how` (`controls.tsx`), outside the
  switch's label so a tap never flips it.
- **Lists are short phrases** (4–8 characters in zh): 改副本，不动原件 · 读项目和文件 · 查资料、看网页 ·
  能撤销的按默认做; 发给别人的东西 · 改不回来的事 · 登录网站 · 付钱.
- **Said once.** 要不要先问's note is one clause on how a review stops asking (**评审想直接发，跟它说一声就行。**),
  only until one is standing; a standing permission is its title and **你说：「…」**, the owners only when
  it is bounded.

Before and after, per pane, are in D424; shots `.shots/settings-trim/{before,after}` (Mac 1000, web 390,
zh and en, light and dark; `-open` with the tap pressed).

## Polished pane by pane (D432)

After D424 the words were short; what still made a person think was shape (research/182, every pane on the
Mac at 1400 and 760 and the web at 1400 and 390, zh and en, light and dark). The rules it leaves:

- **A choice of a few is a row.** Its title on the text column, the segmented choice at the right edge, a
  standing go or a consequence as the row's line: 等多久再按默认做, 每天最多, and now To-do sources'
  **新的来了** and **做完以后** (Mac `tileRow`, web `chat-row` with `Seg`). On a phone a choice that drops
  under its words takes the text column's width.
- **A step outside Ducter is one line to copy**, for the person's system, never two systems in a sentence:
  Memory's and Agent messaging's missing tool (**{home} 上还缺一个小工具。在它的终端里运行这一行，再点「再试一次」。**
  over `brew install pipx` or `sudo apt install pipx`, the bridge view's `cmd`), with **复制 → 已复制**
  (Mac `lendCopy`, web `CopyLine`).
- **A setting lives on one pane.** **发现了就说** is Notifications' (with **每月看多少** and 今天看了什么);
  Accounts starts with **它能看的**. **每月看多少 / How much I read a month** (Batch D: a share of a month, never a bare token count — **少一些 / 平常 / 多一些 / 不限**, Light / Normal / Generous / No limit, 平常 by default — D729, research/255 A; the title says how much, as its choices do, D900): the same choice row as 发现了就说,
  drawn only while noticing is on; a cap's one way up is the card in the conversation, and the row
  follows it at once.
- **A waiting pane keeps its shape**: its first group with a soft sunken square in the tile column and the
  word on the text column (Mac `paneWait`, web `Waiting`), never a bare grey line on the paper.
- **One text edge.** Under a pushed page's lede, 怎么做到的 keeps the lede's edge (web).
- **A title is not said again under its card.** This phone / This computer lost **只改这台手机上的样子。**; its
  voice switch lost the **语音** heading; where the voice goes is behind 怎么做到的 while it works.
Where it runs and About already read in a look and are unchanged. (The Mac's quiet hours then followed the
region's hour cycle; D445 made them 24-hour pills everywhere.)

## Delight and flow, pane by pane (D445)

The author on round two: every pane loved, full of feeling, easy and smooth. D432 fixed shapes; this pass
walked each pane's flows (connect, change a choice, recover, undo) as H, C and F on the Mac at 1400 and 760
and the web at 1400 and 390, zh and en, light and dark (research/192, `.shots/settings-delight/{before,after}`).
The rules it leaves:

- **Show what a setting does, live (D43).** Where a choice's consequence is a thing a person can picture,
  the pane draws it and it follows every pick at once: **Notifications** opens with the notification itself
  (the partner's face, its name, **现在**, a real ask **CI 有两种修法，先试改动小的那个？**, the person's own wait
  **30 分钟内没回，我就先试它。**, and under it the quiet hours **23:00 到 08:00 不响，到点一起告诉你。**, or
  **随时会响。**, or with notifications off the card sunk into the paper and **不弹出来：它在「任务」里等你。**);
  **This phone / This computer** has Look and sound's stage, as the Mac (web `LookPreview`); **回你用的语言**
  shows its voice, the preview's reply in the language picked (日本語 → **はい、明日の 9:00 にお知らせします。**,
  `languages.json`'s `samples`); **To-do sources'** rows say what the chosen one does in the source's terms
  (**做完先问你，再在 issue 下留言。**, **做完在笔记里勾掉；想撤回，把勾点掉就行。**), a standing go still speaking
  for itself. Mac `notifyPreview`, `talkSample` (`settings_delight.go`); web `settings-delight.tsx`.
- **A success is felt on the thing it changed.** The partner on a preview smiles for a moment after a change
  on its pane (`cheer`, 1.6 s, the Mac's Look did already); the said line stays the one word (D296).
- **A choice of many is one pill at the row's right edge** opening its list, as the reply language:
  Codex's six models (never a tray wrapping one model onto a second line), the quiet hours' two ends (the
  half hours, 24-hour in every language and region, the chosen one brought into sight). Mac `modelPill`,
  `timePill`; web `Select`.
- **A row's words keep their width.** At the Mac's narrowest a row's control drops under its words on the
  text edge once the words would have less than 160 (`wordsThenControl`, for `row`, `tileRow`, `headRow`);
  To-do sources' choices had squeezed their titles to a letter a line at 760. On the web a choice whose own
  words overflow it stacks (`Seg`). Every row is at least 64 tall, `row` and `tileRow` alike.
- **Waiting looks alive.** The Mac's waiting square breathes as the web's (1.6 s, still under reduced motion);
  the web's Notifications waits in its shape too.

## One hand, every pane (D459)

After D424, D432, D441 and D445 (Settings) and D433, D444, D448 (Memory, Agent messaging) landed from
different branches, every pane was walked again side by side: the Mac at 1400 and 760 and the web at 1400 and
390, zh and en, light and dark, against demo cores in first-run, connected, problem and busy states
(`demo-settings-real.ts`, `demo-mem-bridge.ts` relay/away/boxes, `demo-memory.ts` on/fresh/unreachable;
`.shots/coherence-459/{before,after}`). What one round had done one way and another round another, and the
one shape kept:

| Seen | Kept |
|---|---|
| Memory's switch is its first group's head row; Agent messaging's sat in a last card of its own, its words pushed in by an empty tile column, its title the lede again | **A pane's one switch is its first group's head row** (Memory, Agent messaging): its mark, who it is about, this week in a few words (**这周新记了 5 条**, **这周来往了 3 次**, done ink when there is any), the switch at the right edge, and where it shows up as the group's last line; the said line under that group |
| Who can reach the partner came after Recently | **Who, then what happened:** 能找到我的 before 最近, then 试试看 |
| Every memory row a 10-point dot and **你跟我说的**, six times | **A row speaks only when it differs (D399):** what the person told it is said once in the section's note; a row from another tool says so with that tool's coin; a lone 别的 / Other is not titled |
| A row's title ending in 。 (全部的都在 Nowledge Mem 里。) | A title is a phrase, never a sentence with a full stop |
| A line to run: a sunken tint on the Mac, the ink's slab with **$** on the web | One look (`lendCopy` kind `line`, web `CopyLine kind="line"`): the ink's slab, the accent's $, bold mono; a check and a sentence to say stay on the sunken tint |
| The web's Memory, Notifications and Accounts had no lede; Agent messaging drew its own | Every pane's lede sits under its title on both clients (web `PANE_LEDE`); To-do sources, Chat apps and Passwords & cards keep theirs with their lede note |
| Forgetting or fixing a memory in Settings said nothing (every other change has the partner's word) | **好，忘掉「…」。 / 好，改成「…」。** under the section, D296's said line |
| On a Nowledge Mem Cloud store, 改 left two copies live and 改 / 忘掉 said **连不上** while Mem answered every other call (issue #354) | D764: a store without supersede corrects the memory in place (one memory left, its id kept); without forget, 忘掉 deletes; a store with neither says **这个 Nowledge Mem 还做不到这一步。** (`unsupported`), never 连不上; a copy that couldn't be taken back is said on its own line; Mem's own words are logged (`design/memory.md`, "A store without supersede, archive or forget") |
| Memory's notes two sentences each (D424 says one clause) | One: **哪条不想让我记，说一声「别记这个」就好。**; off: **记下的都还在 Nowledge Mem 里，一条没删；再打开就接着用。** |
| Memory and Agent messaging read as two products of one Mem | Memory's Nowledge Mem group says **你的其他 agent 也通过它找到我** with **查看 ›** whenever Agent messaging is shown |
| The Mac's `explainedRow` kept its control beside squeezed words at 760 | It drops the control under the words as `row` and `tileRow` do (D445) |

## One more hand (D468)

Every pane but Memory, Agent messaging and On hand rendered against `demo-settings-real.ts` on the Mac at
1280 and 760 (`TestD468Shots`) and the web at 1280 and 500, zh and en, light and dark
(`.shots/d468/{before,after}`). Findings per pane, ranked, are in D468. The rules it leaves:

- **A control stays beside its row's words on every width** while the words keep about 160; then it drops
  under them. The Mac's rule (D445, `rowWordsMin`) is now the web's on a phone too (`.chat-row`, `.chat-foot`,
  the language's row): 贴密钥, 换一个 AI agent, 预览 and the model's pill no longer open a line of their own. A group's
  last line on the Mac (`footRow`) follows it, so its note never squeezes to a word a line beside two actions.
- **A choice of a few is one track or one clean stack.** When its options can't stand in one line even
  under the words, they stack across the text column, one per line (Mac `choices` measures, web `Seg`); four
  that fit two by two sit two by two (web), as 发现了就说 on a phone.
- **The hours are pills on both clients.** The web's quiet hours are a row titled **时间段 / Hours** with two
  pills of the half hours (`Select`), as the Mac's; a pill's list opens with the chosen one in sight.
- **An added source is the partner's said line** under the sources (**加上了 OOMOL，现在能看：Gmail、日历**),
  where a stopped one is answered; a refusal keeps the failed look.
- **Two actions never say the same thing.** A linked chat app's account row says **换个账号 / Use another
  account**, not 解除连接 / Unlink above 断开 Telegram.

## New tasks start (D510)

**Who:** H with a server and a laptop who wants work off the lid; C with one favourite agent. F with one
computer and one agent never sees it. **Where:** Settings › Partner, its own group **新任务默认 / New tasks
start** right under 做事的 (who does the tasks), because it is the answer to "and which one by default?".
Two rows, each a segmented choice (a pop-up past three on the web): **在哪儿做 / Where**
(**自动 / Automatic**, then each computer that runs tasks by name; phones never) and **谁来做 / Who does
it** (**自动**, then the signed-in agents; the chosen one's coin on the row). A row shows only when it
has a choice. D690 (#276): with a computer named, **谁来做** offers only the AIs installed and
signed in *there* (the devices frame's own list, as its card shows); a pinned AI that isn't on the
newly chosen computer is dropped with the partner's line (**{agent} 不在 {device} 上，谁来做换成了自动。**),
and **再添一个 AI agent** below reads the same computer. Each line says what the choice does in one or two clauses (**能做的都在 hel 上做。它连不上，
或者要用别处才有的（你的 Chrome、某个 App），就换一台。**); the foot says it can be said in the conversation
too. The said line after a tap: **新任务默认在 hel 上做 / New tasks now start on hel**, **新任务默认交给 Codex**,
back to automatic **新任务在哪儿做，又由 {name} 来挑**. While an agent is set, 做事的's built-in rows (errands,
code and the rest) step aside: the default speaks for them. Shots: `.shots/d510-new-tasks/` (Mac 1280,
web 1400 and 390, zh, light and dark). `design/where.md` §23 has the mechanics.

## What each partner thinks with (D536)

**Who:** H with several partners who wants one of them (小玛, the growth one) on another agent or model;
C with a partner per family member; F with one partner, who sees the page exactly as before. **Where:**
two places on Settings › 伙伴, one meaning each. **伙伴们 / Your partners**: each partner's one quiet
second line carries its agent's coin and **想事情用 {agent} 的 {model} / Thinks with {model} in {agent}** as one
phrase (Settings P3; **想事情用 {agent} / Thinks with {agent}** with no model of its own) and **思考：{level} /
Effort: {level}** as its own fact (Settings P2: the default's carries no bare 默认, which read as
the model's name); a partner with none of its own says **想事情跟 {default} 一样 / Same as
{default}** in the muted ink, no coin, so the ones set apart stand out. **Opening its row** on another
partner adds three small pop-ups under its colours, indented as they are: **想事情用 / Thinks with**
(**跟 {default} 一样 / Same as {default}**, then each agent the home can think with), **用哪个模型 /
Which model** (only with more than one) and **思考深度 / Effort** (only where the model names levels;
**默认 / Default** first). A pick applies at once, as a colour does; **好 / Save** is for the words only.
**The default card**, with more than one partner, is titled **默认用什么想事情 / What partners think
with by default**, its note under the heading **{default} 和没单独选的伙伴都用这个。每个伙伴可以想得
不一样。/ {default} and every partner without its own choice use this. Each partner can think
differently.**, and gains the **思考深度 / Effort** row
(the said line **好，从你的下一句话开始，思考深度用「{level}」。/ Got it: from your next message, I use
{level} effort.**). With one partner the card keeps **想事情用 / What I think with** and no note. **做事的**:
an agent another partner thinks with of its own says **{name}想事情也用它 / Also thinks for {name}**.
Shared controls only: the web's Select, Facts and Field (the name and its line, 44 tall with one
accent ring), the Mac's pill (`pickPill`, D445's model pill made general, opening the one clay menu
above it over its own group, never down over the next heading; it flips where the window has no
room), `lineField` and facts. Shots: `.shots/partner-model/` (Mac 1150 and 1400, web 390, zh and en, light and dark).

## A task default per partner (D770, issue #361)

**Who:** H with several partners and agents who wants one partner's work on its own agent (the issue's
小玛 on Antigravity); F with one partner never sees it. **Where:** in another partner's opened row, under
想事情用, one more pop-up from the shared Select (web) and `pickPill` (Mac): **任务交给 / Tasks go to**,
**跟新任务默认一样 / Same as New tasks start** first, then each agent that does tasks; shown only with two
such agents (or one already set). The first partner has none (its tasks are New tasks start's). The
resting row is unchanged: a fact on its quiet line wrapped it to two lines at 390, against D759's one
normal row, so the choice is read in the opened row and on 做事的's agent row (**{name}的任务默认交给它 /
Takes {name}'s tasks by default**, beside 想事情也用它). **The partner's word after it** (D296), under the
row once the home's partners frame has it: **好，以后{name}的任务交给 {agent}。**; for an agent that works
only when asked, **…它只在你发话时干活，定时和重复的事我交给别的 AI。**; back, **好，{name}的任务又跟新任务默认
一样了。** Shots: `.shots/partner-task-default/` (web 390 and 1280, Mac 1000/1150/1400, zh and en, light
and dark, the pop-up, 2x crops of the new pick and of the resting rows).

## 小判断 / Quick calls (D1022, D1158)

**Who:** H with chat apps linked or several partners, who asked where the decision model is set and why
it was named after one backend; C with a partner per family member; F never sees it (one partner, no
chat app). **Where:** one row of 伙伴 › 更多 / Partner › More, after 额度用完的时候 / When a limit runs
out, the last of the rows about which AI does what. Not Chat apps: the calls are about partners and
Autos too. Not Your devices: Jev is a service reached with a key, nothing on a computer (if it ever runs
on one, its card on that computer carries it, D43). Not onboarding: the default needs no choice.
**Closed:** **小判断 / Quick calls** with **你最便宜的模型 / Your cheapest model**, **Jev（预览）/ Jev
(preview)** or **Gemini（实验功能）/ Gemini (experimental)** (D1158). **Opened:** **交给谁 / Made by** with the
three (web `Seg`, one per line where they don't fit; Mac `fewOrPill`) and, under them at full width, what
the chosen one means: the calls it makes (which partner a DM is for, a group @ for an Auto, a thread
reply's yes), or whom the messages go to, and for Gemini that Google may use them to improve its products
when the key is a free one. Picking a typed one with no key changes nothing yet: its line says so and its
key field opens with **存好并使用 / Save and use it**, which keeps the key and switches at once. Each kept key
has its own foot with **移除密钥 / Remove key**, asking in place; removing one not in use leaves the choice
alone. An older home (no `backend` in its settings) is offered Jev alone. 更多's rows
carry no tile column, so the foot and the ask start on the text edge (Mac `bareCol`). Settings search
finds it by 判断, Jev, TypeSafe, Gemini, Google, 私信给谁. The word after a change is said under it (D296). Shots:
`.shots/gemini-quick/` (Mac 1000, 1150, 1400, zh and en, light and dark: closed, the model, Gemini with no
key, Gemini on, the ask; `web/` 320, 390, 390 at large text, 1000 and 1400).

## Not done

- D459's leftovers: the phone's sign-in still answers with a boxed notice at the top (`partnerToast`), not
  the said line; the web titles a memory kind inside its card (`g-cap`), the Mac above it; Agent messaging's
  problems are bold sentences, not a title and a line.
- D468's leftovers: 移除 / Remove stands alone on its own row under each to-do source; the web's This phone
  has no lede; the web's devices list has no hairlines between devices (D311's list); the Partner page's
  peers line has no chevron on the web (`memory.tsx`); the notification preview's 现在 sits mid-card at 500.
  (移除 and the chevron: done in D500.)

## The partner reports on its own world (D469)

The author after D459, D465, D466 and D468: Settings 「还是原来的样子」. The rows were one grammar; what was
missing was On hand's language (D467): a partner who reports, state carried by its art, what needs you first
with its fix. Candidates, rubric and diagnosis are D469's; what it leaves, on both clients:

- **Settings opens on 概览 / Overview** (Mac: the rail's first tab, the home computer's clay; web: the head of the
  Settings list). **The brief**, On hand's form: the partner at 88 in its pose (flag, smiling, napping), one lead
  (**都好好的，我在这儿。**, **有一处要你看一眼。**, **有 n 处要你看一眼。**, first run **还差一步，我就能想事情了。**; over a line of trouble **我在这儿。**, out of reach of the home **连不上 {home}，正在重试**, D1264), then
  labelled lines in its voice, each opening its pane: **待你处理** (each need with the button to where its fix is),
  **运行在**, **想事情用**, **能看的**, **记得**, **也能找我**.
- **What needs you, everywhere it is** (`setNeeds`, the web's twin): no agent to think with (Partner), a source
  that can't be reached (Accounts), Mem's own states and any Agent messaging problem that stops the partner
  hearing from the person's agents (D646), a Mem plugin behind that can be updated from here (D466, D569)
  (Memory), updates (About on the Mac, Devices on the web). Mem's own questions (D465) never are (D569). The
  brief names each with its button; the pane's head names its own.
- **Mem's line is Mem's state, the same on Overview and the pane (D646).** **记得** says **Nowledge Mem
  没开着** when the app is closed (never **还没连上**), too old when it is, and the same out-of-reach line the
  pane uses; Settings' needs carry those states with the pane that holds their one action. A plugin's update
  is its own need, not Mem itself. The states, their lines and their one action are one table
  (`bridge.md` "Mem's states, one table").
- **你的电脑 / Your computers:** each computer one clay card of one width, its clay in its state, its name and what
  it is to the partner (D551: **我在这台上运行**, **这会儿连不上**; D556: **帮你做事**, true with one partner or four); the home's card carries what
  lives there: the partner's face, Mem's notebook while memory is on, the read accounts' marks (four, then +n).
  On Overview and on Where it runs; a card opens Devices.
- **Every pane's head is the partner speaking** (Mac `paneSpeaks`, the web the same): the pane's name, then the
  partner at 40 and one sentence of what is true there (Accounts counts what it keeps an eye on; Where it runs
  says where and that closing the window doesn't stop it; Memory by its state), then that pane's needs in the
  needs-you ink with the partner's flag. A pane with nothing computed says its old lede in the first person.
  D563: on Memory, a need that is Mem's own trouble (signed out, out of reach, too old) has its fix right under
  it: the Nowledge Mem group with 登录 / 再看一次 / 更新 comes first, never a page below.
- **Said once:** a row under a head that says the same is dropped or speaks only when it differs (Where it runs'
  computer row; Memory's first-run hero).

### Round 2 (D469 rev.)

- **A fix here when it is safe:** a Mem plugin behind says **更新** and starts it on that one tap (D1089: the
  sentence names the version, **Claude Code 里的 Nowledge Mem 可以更新到 0.7.37 了。**); updates waiting are Devices' one tap **全部更新**. Mem's questions, a source down
  and no agent go to their pane.
- **你的电脑和手机:** computers, then phones and tablets (a window on a known computer is that computer's),
  one card width, the clay at 64, what each is to the partner and what it does now, only when true (tasks under
  way, asleep, connected now, last here); the home says **对话和记忆在这儿**.
- **你的账号在哪儿:** each source its own card (its mark, **邮件、日历和消息经过它** or 连不上, its accounts' marks,
  **读和起草；发出去、花钱的先问你**); a calling source **替你打电话，每通先问你**. The accounts no longer stand on
  the home's card: they live with their source, and the home reads them through it.
- **The last word:** **想改什么，直接跟我说也行。**
- **Partner** says its head in the first person (**我在 {home} 上运行，用 {model} 想事情。**). **Notifications**'
  发现了就说 is a row (title and the choice's meaning on the text column, the four choices at the right edge,
  D432), cheering the preview on a pick; every other row already had the right control. **Look and sound**
  needed nothing (its rows are one choice each, a switch and the live stage; the sound on open has 再看一遍欢迎).
  The web's quiet hours are the 24-hour pills, as the Mac's.
- **Where it runs names the home this window talks to** (its device, a server or another machine) in its head
  and its row, never 这台 Mac beside a home with another name.
- Shots: `DEMO_NEEDS=1` on `demo-settings-real.ts` shows every need at once.

## Agent messaging in the same voice (D470)

Since D557 (the Bridge live trial passed, 2026-11-25) the pane's switch is simply on by default: where the
home's Mem is ready and the person runs agents of their own, the home connects by itself (D332) and nothing
on the pane says "preview" or waits on a trial. Off is the switch, or `DUCTER_BRIDGE=0` for the whole home.

Who: H wants who reaches whom at a glance and what came of each exchange; C wants to know nothing can
make the partner act without them; F sees the page only once they run an agent, and before any exchange
meets an invitation, not an empty list. The pane now reads top-down as the others do: the partner's
sentence (who reaches it; a one-way link in the needs-you ink, and a 待你处理 on Overview with **打开它的信箱**),
the switch, **谁能找到谁** (a picture per agent: coin, both ways drawn and said, the partner's pose, the fix
under a link that isn't whole), **来往** (a thread per agent, each exchange with what came of it), **谁能让我做什么**
(the rules in code and the muted), then **试试看**. Overview's **也能找我** adds the agents after the chat apps,
each part opening its pane. Full words in `bridge.md` "Who reaches whom…" and D470.

D489 (the author: 「这个 bridge 是什么情况？」): **谁能找到谁** is now **agent 插件 / Agent plugins**, a literal row
per agent saying what it can do as what the person gets (no arrows, no red); pi and Antigravity one quiet row (D555: Antigravity its own row, pi alone in the quiet one);
the one-way agent's offer under its row with the Space already in it (**让它收到回话**, **换一个空间**; D560: gone, an agent whose next session will hear back says so with nothing to tap, an old plugin's update is **让它也能收到我的回话**). The head
says it in the plain ink (the pane carries no needs line; Overview's 待你处理 stays), and the switch's last line
says what the pane is for. `bridge.md` "Your agents, said as what you get…".

The mailbox health (D757, research/258 item 3) is read-only and quiet. Under the Nowledge Mem card
the pane says when the last message arrived, in words (**上一条 3 分钟前到 / Last message arrived 3 min ago**, or
**还没有消息来过 / No messages yet**), and nothing else: a fact, not a count and not a needs-you. The two real
failures are the rows the pane already has. Two homes reading one mailbox is D324's 只留这台 row; a place Mem
won't let this home read (D334's `unread`) is one quiet row, **{name} 收不到「{label}」里发给它的消息 / {name}
can't get messages sent to it in "{label}"**, under it **Nowledge Mem 没让这台电脑读那里。 / Nowledge Mem didn't
let this computer read there.**, with **再试一次 / Try again** where a recheck helps (a 404 or a refusal that
named no code); the tap only looks again, read-only. A per-place reader is not a home, so it never raises
只留这台. Nothing here revokes or writes: ending a leftover connection stays the person's own tap.

## Pane by pane, again (D475)

The author's bar: every pane loved, full of feeling, easy, smooth, elegant; and the phone first-class.
Every pane but Overview, Memory and Agent messaging rendered against `demo-settings-real.ts` (and
`DEMO_NEEDS=1`) on the Mac at 1280 and 760 (`TestD475Shots`) and the web at 1280, 390 and 430 with touch,
zh and en, light and dark (`.shots/d475/{before,after}`).

| Pane | Who, and what they felt | What was wrong | Now |
|---|---|---|---|
| 伙伴 / Partner | H: which agent, which model, who does tasks | Done in D322 and D469; on a phone the model's pill drops to a line of its own | Unchanged (kept in step) |
| 通知 / Notifications | C and F: "will it bother me?" | The head described the pane; the preview didn't follow 发现了就说; on the web 发现了就说 was a heading over an untitled pill | The head says how it reaches you now; a second, smaller notification follows 发现了就说 (the urgent one now, the morning's note, or none with its line); 发现了就说 a row on the web too |
| 账号 / Accounts | C: what it may read; everyone when something broke | A source down: **连不上** seven times, the head still counting six watched, no way to try again | The source's first row says it once with **再试一次**; rows quiet and faded; the need alone in the head |
| 待办来源 / To-do sources | H with issues, C with a vault | The head described the pane; on a phone each choice stood three rows tall | The head counts what is open where; on a phone a choice takes the card's width, one track |
| 聊天软件 / Chat apps | C, H | The head described the pane | The head names the apps it waits in |
| 密码和银行卡 / Passwords & cards | C booking | The head described the pane; the Mac's globe and card outlines where the web drew the site's letter and the card | The head counts what it keeps; both clients draw each as itself in the 40 column |
| 外观和声音 / Look and sound | Everyone, briefly | Already a live stage and segmented rows | Unchanged |
| 在哪儿运行 / Where it runs | H with a server home; F once | A lone card naming the home under a head that named it | Gone when there is nothing to do here; the head and the home's card say it |
| 关于 / About | H checks versions | No word on how the versions stand | The partner in its pose with **每台电脑上的我都是最新的。** or the update waiting |

The rules it leaves, for every pane:

- **A head is the state, never the purpose.** What is true now, counted where there is a count, the
  pane's old lede only until it is known.
- **A fault is said once, where it starts, with its fix.** The rows it reaches stay quiet and fade.
- **Show the consequence of every choice a person can't picture** (D43): Notifications draws what each
  pick of 发现了就说 sends.
- **A thing kept for the person is drawn as itself**, in the 40 tile column, the same on both clients.
- **On a phone, room goes to the control.** A choice under its words takes the card's whole width.

## Every pane, by one hand (D500)

The author's standing ask: 「每一个设置页面的打磨和 flow/视觉设计，我们要让人爱不释手，充满情绪价值，无比好用顺滑优雅」.
Agent messaging (D480, D489, D494) and On hand (D498) had just been re-seen; this pass took every other
pane: Overview, Partner (with D497's colours), Memory, Notifications, Accounts, To-do sources, Chat apps,
Passwords & cards, Look and sound, Where it runs, About. Shot on the Mac at 1400 and 760 (`TestD475Shots`,
now with Overview) and the web at 1400 and 390, zh and en, light and dark, against `demo-settings-real.ts`
(the author's real shape), `DEMO_NEEDS=1` and `demo-first.ts` (a fresh home with no AI agent):
`.shots/d500/{before,after}`.

**Who, and what they feel.** H opens a pane to change one thing and wants the row where they expect it;
C opens Partner, Notifications or Chat apps and wants calm; F opens Partner first, from 改名字 or from the
first run's 去登录, and must meet only what is true for them. The pass looked for what breaks the
feeling of one hand: a group out of the story's order, a line that repeats its title, a word the pane's
own head contradicts, an edge a few points off, a control alone on a row.

### The audit, ranked (most felt first)

| # | Pane | What was wrong | Fix |
|---|---|---|---|
| 1 | 伙伴 / Partner | With one partner, **伙伴们 / Your partners** led the pane: a fresh user with no AI agent to think with was first offered a second partner (personas.md: with one partner nothing about partners shows but the offer). On the Mac its add row was a bare text button with no ＋ and no line; on the web its note sat under the card | With one partner the group is the pane's last, after the trust lists; with several it leads (who is who). The Mac's add row is the shared add row (＋, **再加一个伙伴**, **比如一个管工作、一个管家里，或者家里每人一个。**); the note sits under the heading on both |
| 2 | 伙伴 / Partner | Rules read as code: **跑腿的事 → Claude Code（Sonnet）**, **写代码和别的事 → Codex**, and a rule the partner wrote (**后端的事 → Codex**) | The defaults in words: **跑腿的事交给 {agent} / Errands go to {agent}**, **写代码和别的事交给 {agent} / Code and everything else goes to {agent}**; a rule's arrow is said as **：/ :** on screen (the partner's tool text is unchanged) |
| 3 | 聊天软件 / Chat apps | Slack, never set up, stood between Telegram and WeChat, both linked: the pane read as linked, not, linked | The apps in use first, then those resting until chosen; the order is fixed when the pane opens, so an app being set up never jumps |
| 4 | 待办来源 / To-do sources | **移除** stood alone on a row of its own under each source (D468's and D475's leftover); **新的来了**'s line began **新的来了，…**, **做完以后**'s **做完…**: the line said its title again | The source's last line says when it last looked (**刚刚看过 / Looked just now**, **10 分钟前看过**) with **移除** at its right edge; the lines say only what the choice does (**在对话里跟你说一声。**, **先问你，再在 issue 下留言。**, **在笔记里勾掉；想撤回，把勾点掉就行。**) |
| 5 | 通知 / Notifications | 发现了就说's card was the only one without a heading, between 什么时候找你 and 你没回的时候; its line wrapped one character onto its last line (说。); on the web 今天看了什么 was a small link indented past the row above | The card's heading **自己发现的事 / What I find**; the lines shorter (**早上一起说，最多 3 条；急的随时说。**); 今天看了什么 a row on the web as on the Mac (its title on the text edge, the chevron at the right edge) |
| 6 | 概览 / Overview, 在哪儿运行 / Where it runs | The card grids' headings (你的电脑和手机, 你的账号在哪儿) sat 16 points left of every other heading, in the muted ink; on the web the home card's face stood on a line of its own above **你们的对话在这儿** | The headings on the text edge in the soft ink, as every group's (`sectionHead`); the face and its words on one line on the web, as on the Mac |
| 7 | 关于 / About | The versions card's note said its title again (**Ducter 和帮它做事的电脑，各自是什么版本。** under **各台电脑上的 Ducter**); the home's row said **10 分钟前看过，已经是最新的** under a head that had just said **每台电脑上的我都是最新的。** | No note; while every computer is current the home's row says only when it looked (**刚看过**, **10 分钟前看过**); with an update waiting it says as before |
| 8 | 账号 / Accounts | Its first group was **它能看的** under a head in the partner's own voice (**我在留意 6 个账号…**): 它 and 我 for the same partner a line apart | **能看的 / Can read**, Overview's own label |
| 9 | 外观和声音 / Look and sound, 这台电脑 / This computer | Lines of two sentences that wrapped a character onto a line of their own on a phone (改。, 听。); **⌘⇧D** offered on a touch screen; **只在这台设备上生效** under a pane titled 这台 | One clause each: **只改这个窗口；回你用的语言在「伙伴」里。** (naming the row it means), **紧凑：头像缩到标题旁边，一屏多看几行；⌘⇧D 随时切换。** (without the shortcut on a touch screen), **按住说话发的消息，回复会念给你听。**; the web's lines wrap without an orphan (`text-wrap: pretty`) |
| 10 | 密码和银行卡 / Passwords & cards | 铁路 12306's pebble said **1** (the first character of 12306.cn) beside a name starting with 铁 | A sign-in's pebble is the first letter of the name beside it |
| 11 | 伙伴 / Partner | The last line (**你自己用的 agent 也能把事交给 Ducter。 看看**) was a card's foot on the paper: a hairline over it and its words pushed in by an empty tile column (Mac); no chevron and its button beside the words (web, D468's leftover) | A line on the paper on the text edge, **看看 ›** at the right edge, on both |

Looked at and kept: Memory (its own pass, D459 and D465–D466; one shape with the rest); Where it runs'
cards; Look and sound's stage and rows; Accounts' per-service state (D296, D475); the Overview brief; the
dark theme on every pane (no finding of its own).

### Not changed, noted

- The web lists a computer that is only a window on Overview (Siweis-MacBook-Pro) where the Mac doesn't. (Done in D551.)
  (Rows under a first-person head, Look and sound's head and the web's device hairlines: D501, below.)

## One voice (D501)

Every pane's head is the partner speaking (D469). D501 makes the whole pane one speaker:

- **我 / I is the partner, and only the partner.** Heads, ledes, lines and group titles that speak of it say
  我 / I: **想事情用 / What I think with**, **怎么说话 / How I talk**, **什么时候找你 / When I come to you**,
  **自己发现的事 / What I find**, **我能看的邮件、日历和别的账号**, **你在 Telegram 里说的，我就在那儿回。**,
  **日历连上了，可以问我「今天有什么安排」。**, **护照、生日、住址我只替你填，看不到。**, **我知道的关于你**.
- **你 / you is the person, and only the person.** A choice or a button they tap names the act and, when it
  needs a person, says 你 / you: **说一声 / Say so**, **直接接下 / Take it on**, **不用说 / Stay quiet**,
  **先问你 / Ask you first**, **仍然先问你 / Keep asking you**, **等你来问 / Only when you ask**,
  **跟着你 / Same as yours**, **录好了 / Done recording**, **查看 / View**. Never 我 / me meaning the person.
- **它 / it is never the partner.** An account, a calendar, a key, a phone, a connection still are.
- **Kept as they are:** a line the person sends (the preview's **明天早上提醒我看 PR**) is their own words; pane
  names are the glossary's (**在哪儿运行 / Where it runs**); a line naming the partner among others keeps
  the name.
- **Look and sound's head states the pane** (D475): **这台 Mac 上是 Pebble，深浅和语言都跟着系统。**; with a
  choice made, **这台 Mac 上是 Pebble，一直是深色，界面用中文。**; the web's own page **这台设备上是…**. It
  changes the moment a choice does.
- **Nothing to draw, no tile column:** the fresh Partner pane's **还没有能想事情的 AI agent** sits on the text
  edge on the Mac as on the web.
- **你的设备 / Your devices on the web:** a hairline between devices from the name's edge, as every list.

### The phone in the iOS Simulator (D501)

The iPhone app built for the Simulator (iPhone 17 Pro, iOS 26.3), each demo core paired on its own port,
light, dark and accessibility-large text (`.shots/d501/ios/`): the conversation with several partners, a
second partner's first meeting, On hand, every Settings pane, the decision card in a task and in the
conversation. Fixed: the first meeting's repeated starter, and the bar's partner faces under a finger's 44.
Kept: safe areas, dynamic type, no glyph drawn as an emoji, 44-tall text buttons on the decision card. Owed
(`todo.md`): a launch that once sat on **正在连接…** after the bundle or the appearance changed; a long first
meeting opening scrolled past the figure; a long press, the keyboard and overscroll, which the Simulator
can't be touched for from the shell.

## 上网 / Web: Straight to your Chrome (D505 rev.)

*Who:* a server-mode person whose Mac is a worker, back in Settings after saying 换过去 / Move it
there on a site's first sign-in card, or wondering why a task went to their Mac without asking.
*Felt:* they want to see what they agreed to and take it back in one tap. Under **已登录的网站 /
Signed-in sites** in the home's 上网 / Web, and only when there is one: **直接用你的 Chrome /
Straight to your Chrome**, one line (**这些网站要登录时，任务直接换到你 Mac 上你自己的 Chrome 接着做，不再先问。**),
then one compact line per site on the head's left edge with a quiet **移除 / Remove** (as Your rules'). With a Mac whose Chrome can take a sign-in, Signed-in sites' empty line says the ask that comes first (**还没有。任务要登录哪个网站，会先问你：换到 {computer}，在你自己的 Chrome 里接着做，还是在这里登录。**). Each site in the list says what is known (D1235): signed in and when, **{when}去过，登录还没确认 / visited {when}; sign-in not confirmed**, or that the site doesn't accept this computer's browser, with **移除 / Remove** in place of Sign out (it is tried again after). Removed, the next sign-in there asks again. No
switch, no empty state: the list is made only by the card's Go (`where.md` §22). Built on web and
the Mac; shots in `.shots/d505-ask-once/v2/`.

## Overview on a phone (D547)

*Who:* any of the three, Settings opened from the phone with a thumb, mostly to see whether
something needs them. *Felt before:* lost: the wide brief squeezed into one column (the fixes 36
buttons under their sentences, the lines 23-tall links), then seven computers as seven 150-tall
cards (a later D469 rule had overridden the phone's two columns), the list far below. *After:* one
column, read in one glance, every row a target for a thumb. Under 600 wide, on the web:

1. **The partner and its lead on one line** (the face at 48, the lead in the display face, 18).
2. **What needs you**, only when something does: one card on the needs tint, each sentence with its
   fix as a full 44 button at its right (it drops under the sentence when they don't fit).
3. **The partner's last word**, then **the panes' list**.

**D754 (Batch A):** the labelled lines (运行在, 想事情用, 能看的, 记得, 也能找我) as rows, and the
**你的电脑和手机** / **你的账号在哪儿** maps, are gone from the phone's Overview: the facts repeated the
list's rows right under them and the devices and accounts already have their panes. The lead and the
needs stay first; the panes' list (and the partner's last word under it) follows. The wide Overview
from 1000 shows the facts as the brief's body, as on the Mac (see "Batch A"). Shots:
`.shots/composer-polish/{before,after}/overview-*`, and Batch A's `.shots/settings-place/`.

## Swept again (D551)

The author's standing ask once more, after D547 redid Overview for a thumb. Every pane shot against
`demo-settings-real.ts` on the Mac at 1000, 1150 and 1400 (`TestD475Shots`, now with Memory and Agent
messaging) and the web at 390, 768, 1024 and 1400, zh and en, light and dark (`.shots/settings-sweep/`,
before and after per pane). Opened most often first:

| Pane | Who, and what they felt | Found | Now |
|---|---|---|---|
| 伙伴 / Partner | H choosing who does what; F from 改名字 | Four lines named the partner in its own pane (**每个任务 Ducter 挑…**, **多一个，Ducter 挑的时候…**, **跟 Ducter 说一条规则…**, **其中 10% 给 Ducter 留着**); on the Mac 新任务默认's **谁来做** as a track of five squeezed its line to **那 / 个。** at 1150 | In the first person (**每个任务我挑…**, **跟我说一条规则…**, **其中 10% 留着回你**); past three choices the row's control is the one pill (`fewOrPill`), as the web's Select |
| 记忆 / Memory, Agent 通信 | C first meeting Mem | **…Ducter 会自己找到。**, **…Ducter 会自己连上…**, **…把事交给 Ducter。** under a head in the first person | **我会自己找到**, **我会自己连上**, **把事交给我** |
| 通知 / Notifications | C and F: "will it bother me?" | The web's **等多久再按默认做** stacked its four choices under its words at every width (the old `set-item`); the preview's question left **个？** alone on a line on a phone | A row (`GRow`, `flat`), the choice at the right edge as on the Mac; the preview wraps without an orphan |
| 你的设备 / Your devices (web) | H checking versions; C after a new phone | Rows 56 tall with 36 clay, unlike every other pane's 64 and 40; the home's row **Ducter 在这台上运行** under **我在 Hetzner Server 上运行…** | 64 tall, the clay at 40, the hairline from the name's edge; **我在这台上运行** |
| 概览 / Overview, 在哪儿运行 / Where it runs | All three, to see whether something needs them | The web's sheet put seven devices two across in 200-tall cards (D547 had made the phone one glance, the wide view a long scroll); on the Mac at 1000 the computers stopped 145 short of the card under them; the cards said **帮 Ducter 做事** under **都好好的，我在这儿。**; the web listed a browser window as a place | Three across on the web (172); the Mac's grids share their row (`gridCardW`), one right edge; **我在这台上运行 / 帮我做事 / 随时找我** (帮你做事 since D556); a window on a computer is not a place (as the Mac) |
| 账号 / Accounts | C | Tuwa's **录好了** before **去 Tuwa 录** (D543: the primary first); **Ducter 在 Tuwa 上替你关了**, **现在用 Ducter 自己的声音** | **去 Tuwa 录** then **录好了**; **我在 Tuwa 上替你关了**, **现在用我自己的声音** |
| 待办来源 / To-do sources | H, C | **待办还是那个软件的，Ducter 只管做完。** | **…我只管做完。** |
| 聊天软件 / Chat apps | C | **Ducter 不登录你的微信…** | **我不登录你的微信…** |
| 密码和银行卡 / Passwords & cards | C | **让任务向我要密钥**: 我 meaning the person (D501 forbids) | **让任务向你要密钥 / Let tasks ask you for keys** |
| 外观和声音 / Look and sound, 这台电脑 / This computer | Everyone, briefly | The web's four choices stacked under their words at every width, where the Mac sets them at the right edge | Rows, as Notifications' wait |
| 关于 / About | H | Nothing new | Unchanged |

Left, with a recommendation (closed by D556 but the last):

- **The web's partner rows** still put the model's pill on its own line at 390 (D475's choice, kept).

## The leftovers closed (D556)

Shots `.shots/settings-leftovers/` (before and after; Mac 1000, 1150, 1400 from `TestD475Shots`, with a
device's card as `devices:<name>`, and `TestD556Shots` for New tasks start's pick as frames and Memory's
offer with one agent and two; web 390 and 1024 over CDP; zh and en, light and dark; 2x crops in `crops/`).

- **About's versions card (Mac):** **检查更新 / Check now** (and **在查…** in its place) moved to the card's last
  row beside the night switch (`versionsCheck`); every computer's version now ends on the card's one right
  edge. With no switch (no settings yet) it stays on the home's row. The web's card already had no version
  beside its button.
- **What a computer for tasks is, said truly with several partners:** **帮你做事 / Does tasks for you**, and
  **在帮你做 n 个任务 / Doing n tasks for you**, **在这儿做着 n 个任务 / Working on n tasks here** on the home,
  on the device card and its chip, the list, Overview, Where it runs and About's versions card, Mac and web.
  A computer serves the person; whichever partner is shown, 我 would be false for the others' tasks.
- **The preview's sentences keep their words (Mac and web):** `keepClauses` (Mac `type.go`, web `format.ts`):
  keepWords' short runs whole, a longer run's last four characters before a clause's end together (as keepTail, D493), and Latin's last two words, so the morning
  note never reads **…后天到 / 期，**. Memory's offer to connect an agent, New tasks start's lines and the night switch's
  note use it too (never **上。** or **running.** alone).
- **Memory's offer takes the count:** one agent **…你自己用它时也记得你…只改它自己的设置**, two or more
  **…它们…**; en **it / its** and **them / their** (`mem.health.plugin.why.one`).
- **New tasks start without an empty column:** while both are **自动** there is no tile column; the words of
  both rows and the foot sit on the text edge, as every group with no tile (D501). Picking an agent opens
  the column for the whole group: the words slide 52 over with the Across spring, the right-edge controls
  stand still, and the coin comes in 120 ms later, once the words have cleared its place (Mac `pickCol`,
  `choiceRow`, `pickFoot`; web `.g-group.picks`, `Tile enter`). Never on opening the page; at once under
  reduced motion. Why not a neutral glyph in the slot: **自动** has no object to draw, and a made-up mark
  for "automatic" is a new concept visual (the metaphor process) standing in every default view, which
  most people never change, to save one 52 move they cause themselves and see happen.

## Read whole (D561)

The author's standing ask once more, after D560 reworked Agent messaging. Every pane shot against
`demo-settings-real.ts` on the Mac at 1000, 1150 and 1400 (`TestD475Shots`, with Memory and Agent messaging)
and the web at 390 and 1000, zh and en, light and dark (`.shots/settings-polish/{before,after}`, 2x crops in
`crops/`). What a person met most was not a shape but a sentence torn in two. The rules it leaves:

- **A Chinese line breaks only between words.** On the web every Settings page breaks a Chinese line only at its
  punctuation or a space (`word-break: keep-all` on `.set-page` and `.pane-says`; a clause too long for its line
  still wraps). A short Latin token keeps its hyphens (`keepTokens`: GPT-6.2-Sol). On the Mac every shared row
  (title and line, a group's heading and note, a pane's lede and note, a foot, a setup step, the pane's head) draws
  its words through `keepClauses` (D564): MyGo's text has no keep-all for Chinese, so a run between punctuation, a
  space or Latin of up to ten characters is joined whole (**急的随时说**, **再回来登录**), a longer one keeps its last
  four, and only a Latin sentence (with its stop) keeps its last two words. The views tests find words with
  `hasText`, which reads a text as said, joiners out.
- **A pane's note under its lede sits on the group headings' edge** (Mac `ledeNote`, `ledeHow`), as on the web.
- **Two rows never say one sentence.** New tasks start's 谁来做 while automatic says **按上面「做事的」来挑。**, not
  做事的's own note again.
- **Plain words, in the partner's voice:** About's home row **我在这台上运行**; the preview **发现了什么，会这样告诉你**;
  the phone's Chat apps row **在你常用的聊天软件里也能找我** (true before any is set up); To-do sources' hint
  **写成「用户名/仓库名」，几个用逗号隔开**; the own number's line ends with its consequence (**…是服务器，接不了。**);
  Memory's list line **我记得的关于你的事，和帮我记的 Nowledge Mem**; an accessible name never reads **。，**.

The audit, ranked, and what was left are in D561.

## Flow and craft (D582)

The author's standing ask once more, after a week of features landed in Settings (figures D565/D568, Agent
messaging D560/D576, Memory D563/D569, Save to Mem D566/D572/D575, chat apps D571/D580). This pass looked
at flow and visual craft, not words: every pane on the Mac at 1150 (`TestD475Shots` against
`demo-settings-real.ts` with `DEMO_PARTNERS=1`, and `demo-d569.ts` for a connected Memory) and the web at 390
and 1000, first screen and full, zh and en, light and dark (`.shots/settings-r2/{before,after}`, 2x crops in
`after/crops/`). The question at each first screen: does it say what this is and whether it is OK?

| # | Pane | Found | Now |
|---|---|---|---|
| 1 | 伙伴 / Partner | Every row held the six figures and the colours open: four partners made the group about 1,300 points at 1150, two and a half phone screens; **想事情用** below the fold. On a phone 改名字 squeezed the head's line to four short lines | A row rests as its figure, name, what it looks after and thinks with, and **换到 / 改一下 / 移除**. **改一下** opens the row in place: the fields, **它的样子** over the six, **它的颜色** over the colours, what it thinks with, **好**; D290's enter. The figure's word sits under the row's actions, so it stays after **好**. The head's 改名字 beside the name on the web, as on the Mac |
| 2 | 概览 / Overview (web) | **能看的** said **还没有** over six watched accounts until Accounts was opened | The accounts are asked with Settings; the line waits for them |
| 3 | 记忆 / Memory | **你喜欢的做法** beside an empty tile column (a third edge); the web titled the kind inside its card | A list with nothing to draw has no tile column (`openRowOn` `bare`; web `MemRow` without a tile), a tool's row brings it back for its list; the kind titled above its card on both |
| 4 | 记忆 / Memory, Nowledge Mem | The count squeezed to four lines by its way at 390; the Mac's files row 52 left of its card's rows, and in another place than the web's | The ways under their words on a phone; the files row the card's own shape, right after the count, on both |

Kept: Memory's order (the switch, what it knows, Mem's asks, Mem itself) and its fact rows; Notifications,
Accounts, To-do sources, Passwords & cards, Look and sound, Where it runs, About. Left, and closed by D583: Agent
messaging saying **接上 Nowledge Mem 的 agent** three times on its first screen; Chat apps' quiet actions on a
phone (D475's). Still left: a lone **改一下** keeping its text button's padding.

## Said once, and the review pass (D583)

D582's leftovers, then the review D582 skipped, on every pane at Mac 1150 and web 390, zh and en, light and dark
(`.shots/settings-r3/{before,after}`, 2x crops in `crops/` and `mac2x/`).

| # | Where | Found | Now |
|---|---|---|---|
| 1 | Agent messaging | **接上 Nowledge Mem 的 agent** in the lede, the picture and the switch | Said once (Batch D: the picture is drawn with no labels). Lede **你的其他 agent 能和我互相发消息。**; switch title **让它们能找到我**, its accessible name whole; **你的其他 agent** for 你别的 AI in its rows |
| 2 | Partner, en at 390 | **Switch to Dobby / Change / Remove**: Remove wrapped to a line of its own | At rest **换到 / 改一下**; **移除** inside the open row, at the far end across from **好**, the shared quiet destructive action asking in place; the ask's **移除** in the danger ink |
| 3 | Chat apps, phone | **换个账号** and **断开** each on a line of its own | One group in the card's last line, as Accounts' connection: one line when they fit; **Switch account** in en |
| 4 | Accounts, phone | **去 Tuwa 录 ›** and **录好了** on two lines | One group, one line |
| 5 | Every pane, zh at 390 | A lone 「。」 or 「，」 on a line (keep-all's emergency break) | `keepClauses`: a long run breaks only between its words (`Intl.Segmenter`), its kept tail starts at a word, punctuation glued; group feet kept as rows |
| 6 | Memory, phone | **了解 Nowledge Mem** in a 150-wide column beside its button | `act-under` |
| 7 | Partner, open row | Placeholder cut at 390; **正在聊** between the fields | **Like home, the doctor, the kids**; 正在聊 hidden while open |

Rejected in review: flattening the clay (ledges, shadows, stones, the sunken picture); the slop scanner's hits
outside Settings; labels over the open row's fields; centring the picture's labels.

## Every pane, end to end (D589)

The author's standing ask once more: every pane on both clients in every state, not only the filled one. The
Mac's twelve at 1150 and 1400 (`TestD475Shots`), the web's eleven at 390 and 1000 (headless Chrome, first screen
and full), zh and en, light and dark, each filled (`demo-settings-real.ts`, `DEMO_PARTNERS=1`), with needs and
errors (`DEMO_NEEDS=1`) and empty (a bare demo core): `.shots/settings-r5/{before,after}`, 2x crops in
`after/crops/`.

**The walk, as the three people.** H (four partners, a server home, OOMOL down) opens Overview: three needs, each
with its way, in one column now; Accounts says OOMOL once with 再试一次 and its rows fade; Partner's rows are one
height. C opens Passwords & cards on a phone: their details read as three things, the number whole. F on a Mac
with nothing set up: To-do sources offers 可以加上这些 (never 还能加上 over nothing); Where it runs names this Mac once.
The partner's word after each change (D296) was walked where it exists (quiet hours, the wait, a watch switch, a
figure, the files switch) and held.

| # | Where | Found | Now |
|---|---|---|---|
| 1 | Overview with needs (Mac, web 1000) | **查看 / 更新 / 更新** each right after its sentence: three x | The words take the line; the ways sit at one right edge, as the phone's |
| 2 | Partner, the one you're talking with | **正在聊** a third line; its **改一下** alone below, off the actions' edge | **正在聊** the shared state word (`tag` on) where the others have **换到**; **改一下** after it |
| 3 | Passwords & cards › Your details, phone | **+86 / 138 0000 0000** | A phone number never breaks at its spaces |
| 4 | Where it runs, a home on this Mac this window didn't start | A card with only **这台 Mac**, over the map naming it again | The group shows only with something to do |
| 5 | To-do sources, nothing added | **还能加上** over **还没有加上的** | **可以加上这些** |
| 6 | Accounts, nothing connected, phone | **连接 Tuwa** squeezed **用 Tuwa 打**'s line to a five-line strip | A group's head row drops its button under its words as every row does (D468); a switch never |

Left, with reasons, in D589.

## Not done

- D475's own: Where it runs'
  cards say what each computer is doing only when the home reports it (the demo reports none); the
  author's review.
- D469's owed: a comprehension pass on Overview's labels; the author's review; Mem's questions answered on
  Overview (they need their two memories read: Memory's job for now).
- D459's leftovers: Accounts' connection added and the phone's sign-in still answer with a boxed notice at the
  top (`partnerToast`), not the said line; 发现了就说's four choices stack into a tall block on a phone; the web
  titles a memory kind inside its card (`g-cap`), the Mac above it; Agent messaging's problems are bold
  sentences, not a title and a line.
- A comprehension pass with people on the said lines and on a row with no state word.
- The web has no AI accounts row on Accounts (the phone has no Devices page of its own there);
  its Partner page keeps the tray-less lists (D89).
- The iPhone keyboard over a sheet seen with a real keyboard (the Simulator can't be tapped from the
  shell).
- The Mac: typing into its fields with a real keyboard (the doubling was the driver's, D408); the
  accessible text and a chat app's link walked again in the real window.

## The next pass after D589 (D618)

Every pane again at the web's 390 and 1000 and the Mac's 1150 and 1400, zh and en, light and dark,
against `apps/web/demo-settings-real.ts` (`DEMO_PARTNERS=1`): `.shots/settings-r6/{before,after}`
before/after pages, `after/crops/` the 2x crops named in the report. Five leftovers D589 listed,
fixed on both clients where they apply, and held by geometry tests (`settings_r6_test.go`,
`settings-r6.test.ts`):

| # | Where | Found | Now |
|---|---|---|---|
| 1 | Passwords & cards, Mac | no state on a saved sign-in or key, where the web has dots and **已存** | the same dots after a sign-in, and the key's hint or **已存** after a key, its words on the switches' edge |
| 2 | To-do sources, both | right-aligned choice tracks of different widths: their left edges staggered | one column per source: the widest track's width, its options sharing the extra, at 700 and up on the web; both rows start and end on one x |
| 3 | Notifications, phone | **发现了就说**'s dropdown squeezed its explanation into a 160-ish strip | a shared 12rem floor on a row's words (about 160 of real text after English line breaks): below it the control drops under the words at the right edge, as D589's head rows do |
| 4 | Every card's foot, both | the last quiet action's words sat inside its tap padding, 7–8 from the switches' right edge | the row takes that padding back (`quietDanger` / `dangerText` on the Mac; `--end-pad` on `.chat-foot`): the words end on the switches' edge, and D582's padding still stands |
| 5 | Rule rows, Mac | a Space's name broke at a space; a long path wrapped at a slash | names are no-break (`wholeName`), so a list wraps only between names; a path is one line, cut in the middle (`TruncateMiddle`) |

Left as before: D589's rail timing and the web's 800-tall sheet on a computer. The author's review of
`.shots/settings-r6/` is the open item (`todo.md`).

## 记忆 › Nowledge Mem: files (D566)

One row in the Nowledge Mem group, after how much Mem holds: **做好的文件也存进 Nowledge Mem / Also
keep files I make in Nowledge Mem**, a switch, on by default (D918; on only by default
it keeps only in the person's own Space and never asks); its line says what goes (a done
task's reports and documents, to the 「Ducter」 folder) and what never does (logs, code,
screenshots, a file with a key). The partner's word after a change (D296): **好，以后做好的报告和文档我都存一份到
Nowledge Mem。/ Got it: from now on I'll keep a copy of the reports and documents I make in Nowledge
Mem.** When the last one it should have kept didn't go, the line says so in the failed ink,
**上次「{name}」没存进去：{why}**, until the next one goes. Who: the developer who wants every report
where their agents look; the consumer who never opens it (their own Space only, so on is right for
them too, D918); the fresh user without Mem never sees the group.

Under it, once a file is in play (one kept, the switch turned on by the person, D575's question met), **文件存到哪 /
Where files are kept** (D803): where future files go by Mem's own name and who reads it; where
Mem's target is shared and the person has their own Space, **换个地方 / Switch place** opens D575's own
question under the row (the current answer pressed in), before the first answer the row is that
question, open. A change is for future saves only, and the partner's word says files already kept stay
where they are. Mem not read: the real reason with **再试一次 / Try again** (a read-only read again).
Mac `memplace.go`, web `mem-place.ts`; `memory.md` "Files in Nowledge Mem". 找设置 / Find a setting
finds it by its words (D812; `memplace` in both indexes); before a file is in play the row
isn't drawn, so the find lands on the group's heading **Nowledge Mem**, always drawn while Mem is on.

## 记忆 › Nowledge Mem: the conversation (D822)

One more row in the Nowledge Mem group, after the files' rows: **让你别的 AI 也能找到我们聊过的 / Let
your other AI tools find what we talk about**, a switch, **off by default** (pending the author's
principle call, research/258 item 5). Its line says what goes and where, and what never does:
**每聊完一段，就把摘要存进你的 Nowledge Mem，聊天记录本身不存。有别人说的话、像有密钥的那段，整段留在这儿。
/ After each part of our conversation, its summary goes to your Nowledge Mem; the chat itself never
does. Parts with someone else's words, or anything like a key, stay here.** The partner's word
after a change (D296): on, **好，从现在起每聊完一段，我把摘要存进你的 Nowledge Mem，你别的 AI 搜得到。之前聊的不放进去。
/ Got it: from now on, after each part of our conversation, its summary goes to your Nowledge Mem,
where your other AI tools can find it. Earlier ones don't go.**; off, **好，不再存了。已经存进去的还在
Nowledge Mem 里；要删，就在 Nowledge Mem 里删掉来自 Ducter 的那些对话。/ Got it: nothing more goes.
What's already there stays in Nowledge Mem; to remove it, delete the conversations from Ducter
there.** Who: the developer who asks a terminal Claude Code about a plan they talked through with
the partner; the consumer for whom one memory across their AI tools is the point; the fresh user
without Mem never sees the group. How it starts: the one offer under the first 想起了 from another
AI tool (`memory.md` "The conversation in Nowledge Mem"), or here. Mac `memtalk.go`, web
`memory.tsx` `MemTalkRow`. In 找设置 / Find a setting as `memtalk` (settings pass 3), landing on the Mem group's heading when the row isn't drawn.

## 记忆 › Nowledge Mem: what I'm working on (D905)

One more row after D822's: **让你别的 AI 知道我手上在忙什么 / Let your other AI tools know what I'm
working on**, a switch, **off by default**. Its line: **每天早上、有事等你时，在你的 Nowledge Mem 里写几行：
在做的、等你的、刚做完的，只写任务名。你别的 AI 一开始干活就读得到。/ Each morning, and when something
starts waiting for you, a few lines in your Nowledge Mem: what I'm doing, what waits for you, what
just finished, by task name only. Your other AI tools read them when they start.** When the installed
nmem has no `working-memory patch` (MemView `today.cant: "old_nmem"`), the switch is drawn disabled and
the line says **你装的 Nowledge Mem 还写不了这几行。更新 Nowledge Mem 以后就能打开。/ Your Nowledge Mem
can't keep these lines yet. Update Nowledge Mem to turn this on.** The partner's word after a change
(D296): on, **好，从现在起每天早上、有事等你时，我把手上的任务名写进你的 Nowledge Mem，你别的 AI 一开始干活就知道。
/ Got it: each morning, and when something starts waiting for you, I'll put my tasks' names in your
Nowledge Mem, so your other AI tools know when they start.**; off, **好，不再写了。那几行我改成了一句“已停止更新”，
你别的 AI 不会再当真。/ Got it: I've stopped. Those lines now say they're out of date, so your other AI
tools won't take them as current.** Who: the developer whose terminal agent reads Working Memory each
morning; the consumer whose other Mem-connected AI should know what waits on them; the fresh user
without Mem never sees the group. Never by talk (`setting-talk.ts` `memtoday`: what leaves for Mem is
the person's own switch). Mac `memtalk.go` `memTodayRow`, web `memory.tsx` `MemTodayRow`; 找设置 /
Find a setting as `memtoday`. Mechanics: `memory.md` "Ducter's lines in Working Memory".

## Memory: the update that can be found, Mem's asks as one quiet row, the newest preferences (D569)

The author on 0.1.67, home on hel: Overview said 「待你处理 · Claude Code 里的 Nowledge Mem 有新版本。[去更新]」; 去更新
landed at Memory's top, and at the bottom haswell's row 「Nowledge Mem 0.7.37，有新的 0.7.38 了」 had no button
(「更新我还是没看到，即使拉到底」). Overview also counted 「Nowledge Mem 有 4 处想请你确认」 as 待你处理.

- **Who:** the heavy developer with a worker (haswell) whose Claude Code is signed out there; the consumer and the
  fresh user who meet Mem's asks without knowing what Mem's graph is.
- **Why the button was missing:** both clients offered 更新 only when the row's own agent was signed in on that
  computer (`h.loggedIn`) and it was awake, while the home runs the update with any AI signed in there (core
  `mem-plugins.ts` `openSetup`). haswell's Claude Code reads signed out there (INFERRED from the code: the only
  gate that hides it on an awake computer whose Codex is signed in); the Overview then fell back to 去更新, a
  way to a row with nothing to press.
- **Now (`memCant`, Mac and web, one rule as core's):** the computer awake and any AI signed in there. Then every
  outdated row on any computer carries **更新 / Update**; the need is the update itself, on the Overview and in
  Memory's head where it is said (one tap, busy, done), never 去更新. A computer that is not the home is
  always named (**haswell 上 Claude Code 里的 Nowledge Mem 可以更新到 0.7.38 了。**). Can't run from here: no need at all,
  and the row says why in one line (**haswell 这会儿不在线，等它回来就能更新。** / **haswell 上没有登录着的 AI 能替你
  更新，在那儿登录一个就行。**).
- **Mem's asks:** never a need; one quiet row with 看看; open, the partner's suggestions and 按建议都处理
  (`memory.md` "What Mem would like checked").
- **你喜欢的做法:** newest first stays; what was stale was Mem's data (no preference typed since 2026-09-24) and
  Ducter's own saves going in untyped; memory_add now says its kind (`memory.md`, research/232).

## Where this week's allowance went (D591)

*Who:* the heavy developer whose limit ran out midweek with a review loop and a big refactor both
running; the consumer on one plan who wants to know why a task stopped; the fresh user, who never
sees it until something was used. *Felt before:* the count existed (D588) only in a terminal.
*After:* one glance on the page they already open says which work spent it, in the partner's voice.

- **Where:** Overview, after **你的账号在哪儿** and before the partner's last word; the Mac and the web
  alike, the phone's one column too. Nothing at all before the first counted turn, or while the home
  hasn't answered (no waiting square: it is a footnote, not a pane).
  *(D754, Batch A: the tray moved to 伙伴 / Partner, under **想事情用 / What it thinks with**;
  see "Batch A" below. This paragraph is kept for D591's record, superseded in the decisions log.)*
- **What:** the head **这周的额度用在了哪儿** on the text edge (the places' head); one quiet tray (D521's
  tray: the sunken surface, the line-soft edge): the agents' shares as facts (**Claude Code 占 62%**
  **Codex 占 35%** — in English **Claude Code took 62%**; up to three, none under 1%, each share said in
  words, never a bare % beside an agent's name, so it can't read as quota left; D754, Batch A),
  then the three tasks that used most as tray rows, the
  title cut at its end and its share at the right edge, each opening its task (`goes`: the chevron
  points on). **更多 / More** folds the rest: the other two of the five, **我回你的消息** and **我做的检查**
  with their shares, **按模型** only when one agent ran on two models, **你开的任务 n%** **我开的任务 n%**,
  and the one honest note **只算用量，不算钱；缓存的输入便宜得多，按十分之一算。**
- **Never:** token counts (the context meter and `ducter usage` keep them), a chart, a price, " · ".
- **The count:** D588's, the last 7 days in this computer's own days, asked when Overview or a limit
  card shows and at most once a minute (`usage_days`, top 5).
- **The limit card** (an opened task resting on its agent's limit, D297) adds one muted line under
  its reset: what used most of that agent this week, or that it was this task.

Built on the Mac (`views/usage.go`) and the web (`usage-week.tsx`); shots in `.shots/d591/`.

## The Ducter folder, on each computer (D611)

**Who.** The author, whose macOS home holds Desktop, Documents, Downloads and one lowercase
`~/ducter`; every developer whose folder should say what it is; the fresh user who never sees a
path until they look for it. **Feel before:** 别扭 (one lowercase folder among proper names), and
"where does Ducter keep my work?" had no in-app answer. **After:** 放心: the folder is a rule row on
its computer, with its real path everywhere.

- **The row.** Each computer's Ducter folder is one shared rule row (D592's `editRow` / `EditRow`):
  **Ducter 文件夹 / Ducter folder**, its real path in mono (`~/Ducter`), the whole row the button.
  On the Mac it stands in Settings › 在哪儿运行 / Where it runs under the computer's name, and on
  every computer's card in 你的设备 / Your devices; on the web, on each computer's sheet in Your
  devices. With `DUCTER_FOLDER` set the row says **由 DUCTER_FOLDER 设定 / Set by DUCTER_FOLDER**,
  has no chevron and doesn't open.
- **The sheet** (the row open in place): **改成 ~/Ducter / Change it to ~/Ducter** first on a Mac
  whose folder is still lowercase (a case-only rename, two renames on APFS; it asks in place first:
  **把 Ducter 文件夹搬到 ~/Ducter？**, then **搬到 ~/Ducter / Move it to ~/Ducter**),
  **选一个位置… / Choose a location…** (macOS's own folder picker on this Mac; a path field for
  another computer), **搬过去 / Move it there**, and **在访达中显示 / Show in Finder** for this Mac.
- **States.** While it moves the row says **在搬… / Moving…**. Refused because tasks are working in
  it (`tasks_running`), it lists their titles and **等它们做完再搬 / Move it once they're done**.
  Other refusals are one plain line: another disk (**要搬到另一块磁盘，先自己挪过去，再在这里选它**),
  a target holding things, a folder inside itself, Ducter's own data folder, a computer away or too
  old. Done, one line under the row: **Ducter 文件夹搬到 {path} 了，{n} 个项目和 {m} 个工作副本
  一起搬过去。 / The Ducter folder moved to {path}, with {n} projects and {m} working copies.**
  The partner's word follows the home's answer, under the row: **好，以后的活儿都在 {path} 里做。 / Got it:
  from now on the work lives in {path}.**
- **The wires.** `folder_change {path, device?, clientId}` →
  `folder_change_result {ok, from?, path?, projects?, worktrees?, repaired?, tasks?, reason?}`.
  `DeviceView.folder {path, why}` carries the real path; `DucterFolderView.why` says `env`/`chosen`.
  A worker answers `moveFolder {path}`. A success also pushes a fresh settings frame (`folderPaths`)
  and a devices frame.
- **What a move does.** `projects/` and `worktrees/` move together; `git worktree repair <path>` runs
  from each main repository and from each working copy, so both `.git/worktrees/<name>/gitdir` and
  the worktree's `.git` file point at the new place. A `folder_moved {from, to, device}` Log event is
  the prefix mapping every place lookup applies; `projects.json` follows. A cross-disk move is
  refused rather than copied. The New task clone field's **会放在 {path}** line links here.
- **Not chosen:** a field under Data (it belongs to a computer, not to the home's data), a lone
  `改` beside the path (D592), copying a tree of repositories across disks.


## Feishu / Lark, the fourth chat app (D622)

**Who.** A person whose team lives in Feishu (China) or Lark (abroad) and already has it open all
day; the heavy developer whose team hands work over there; the fresh user who has never made a
work app. **Before:** the partner is only in Ducter. **After:** 顺滑, it is one more contact in an
app the team already uses, with its own name; 放心, nobody else can talk to it and it asks for
nothing but a direct message.

- **The card.** One group in the chat apps grid, after Slack (Telegram, Slack, Feishu / Lark,
  WeChat, iMessage), in the same shape D283/D365 settled: the app's mark on the small white clay tile
  — Feishu has no faithful mark in the repo yet, so it keeps the letter **F** (the letter tile
  todo.md owed) — its name **飞书 / Lark** (**Feishu / Lark** in en), one line of how it stands, the
  steps as numbered rows, one sentence each, and the group's one primary at the right of its last
  line.
- **The steps** (`apps/web/src/channels.tsx` `FeishuSetup`; `views/chats.go` `chatConnect`):
  1. choose **飞书（中国）/ Feishu (China)** or **Lark（国际）/ Lark (global)** first; the one link
     under it opens that console (**打开飞书开放平台 / Open Feishu's console**, or
     **打开 Lark 开放平台 / Open Lark's console**), where the person creates a
     **企业自建应用 / Custom App** and adds **机器人 / Bot** under **应用能力 / App Features**;
  2. **开发配置 › 权限管理 / Development › Permissions**: the three exact names
     `im:message.p2p_msg:readonly`, `im:message:send_as_bot`, `im:message:update`, each a mono chip;
  3. **事件与回调 › 事件配置 / Events & Callbacks › Event Configuration**: choose
     **使用长连接接收事件 / Receive events through a long connection**, then add
     `im.message.receive_v1`, a mono chip;
  4. **版本管理与发布 / Version Management & Release**: create and publish a version, with the person
     in its availability;
  5. **凭证与基础信息 / Credentials & Basic Info**: paste **App ID** and **App Secret**.
- **The test.** **连上 / Connect** checks the App ID and App Secret (a `tenant_access_token`), the
  bot (`bot/v3/info`, including `activate_status`) and the long connection
  (`POST /callback/ws/endpoint`) before it says connected; a missing bot capability, permission,
  event or published version is **cant_connect · setup** with the steps still open and
  **应用还没设置好：按上面的步骤检查权限和事件。/ The app isn't set up yet: check the permissions
  and events in the steps.** under them, never a refused key. A wrong key keeps the fields open
  with the shared line.
- **The pair.** **获得口令 / Get a code** then **在飞书里打开 / Open in Feishu** (or **在 Lark 里打开 /
  Open in Lark**) opens the app's chat through `applink`; the code is pasted there. The linked row
  says **和你的飞书连着 / Linked to your Feishu** (or **Lark**) because Feishu's event carries no
  display name and the card asks for no contact scope; **换个账号 / Switch account** and **断开 {app} /
  Disconnect {app}** are the other apps' quiet actions, the disconnect asking in place.
- **The states.** off (resting row), starting, unlinked (the code), linked, cant_connect · token |
  network | setup; the once-a-day stranger line; **在 {bot} 等你 / Waiting for you at {bot}** uses the
  app's own name. The privacy line says what it is: **这是你在飞书里自己的应用：我们的话经过飞书，
  Ducter 不替你给别人发消息。/ This is your own app in Feishu: our messages go through Feishu. Ducter
  never messages anyone as you.**
- **One setting, two consoles.** The same card covers feishu.cn and larksuite.com; the choice is the
  open platform, and the name, code, link and privacy line follow it. No second Feishu card, no
  separate Lark card.
- **Words** are in both tables (D292: no inline zh/en branches): `apps/web/src/i18n-channels.ts`
  `chats.feishu`, `chats.fs.*`, `chats.cant.setup`, `chats.bad.setup`; the Mac's
  `internal/i18n/channels.go` has the same keys. The product-model glossary has the new words
  (企业自建应用, App ID, App Secret, 长连接, 权限, 事件).
- **Shots.** `.shots/feishu/after/`: Mac 1280 and 900, web 1400 and 390, zh and en, the resting card,
  the steps open, connected waiting for the code, and the setup error. The card is new, so there is
  no before pane; the "before" is the page without it.
- **Not verified:** a real tenant and app (the console's exact labels in both regions, `activate_status`,
  the first handshake, the ack under load, the text edit's 20 times, the applink on desktop and
  phone, Lark's English labels). Owed: group @-mentions, threads, pictures/files, card buttons, a
  per-partner app. See `channels.md` §14 and `todo.md`.

## DingTalk and WeCom, the fifth and sixth chat apps (D687, research/252)

**Who.** A person whose team lives in DingTalk or WeCom and has it open all day; the developer whose
work is handed over there; the fresh user who has never made a work app. **Before:** the partner is
only in Ducter. **After:** 顺滑, one more contact in the app the team already uses; 放心, nobody else
can talk to it, it sends nothing as them, and there is no public address to open.

- **The cards.** Two groups in the chat apps grid after Feishu (Telegram, Slack, Feishu / Lark,
  DingTalk, WeCom, WeChat, iMessage), in the same D283/D365 shape: the app's own traced mark on the
  small white clay tile (`design/art/LOGOS.md`), its name **钉钉 / DingTalk** and **企业微信 /
  WeCom**, one line of how it stands, the steps as numbered rows, and the group's one primary at the
  right of its last line. Both use one table-driven `twoPaste` setup (`channels.tsx` web,
  `chats.go` Mac: `TWO_PASTE` / `twoPastes`), since their flow is Slack's with two fields instead of
  a manifest and a domain.
- **DingTalk's steps** (`channels.tsx` `TwoPasteSetup`; `views/chats.go` `twoPastes["dingtalk"]`):
  1. open the developer console (`https://open-dev.dingtalk.com`), choose the organization, create an
     app under **应用开发 / App Development**; the aside says an admin's developer access, or a team
     of one's own, is the way in;
  2. **机器人与消息推送 / Bot & Message Push**: turn on the bot, choose **Stream 模式 / Stream mode**,
     publish it;
  3. **权限管理 / Permissions**: `qyapi_robot_sendmsg`, a mono chip;
  4. **版本管理与发布 / Version Management & Release**: publish a version with the person in its
     visibility;
  5. **应用信息 / App Info**: paste **Client ID** and **Client Secret**.
- **WeCom's steps**: 1. in the WeCom app, **工作台 › 智能机器人 / Workbench › Smart bots**: create a
  bot, **手动创建 / Create manually** if an AI page opens first, then **API 模式创建 / Create in API
  mode** (the aside: an admin can do it in the console under **安全与管理 › 管理工具 ›
  智能机器人**); 2. name it and add the person to **可见范围 / Visible to**; 3. **API 配置 / API
  settings**: **使用长连接 / Use a long connection**; 4. paste **Bot ID** and **Secret**.
- **The test.** **连上 / Connect** checks the key and the transport before it says connected: for
  DingTalk the access token, then `gateway/connections/open` for the bot topic; for WeCom the socket's
  `aibot_subscribe`. A refusal of the key is **token**; DingTalk's missing bot, permission or
  published version is **cant_connect · setup** with the steps still open and its own line
  (**应用还没设置好：检查机器人是不是 Stream 模式、权限和版本都发布了。/ The app isn't set up yet:
  check that the bot uses Stream mode and that the permission and version are published.**). WeCom's
  other readers are **cant_connect · conflict** with the existing line and **Connect** again.
- **The pair.** **获得口令 / Get a code**, then the code is sent to the bot: DingTalk has no applink,
  so the card says where to find it and offers no Open button; WeCom says where the bot is in
  **通讯录 / Contacts**. Linked: **和 {name} 连着 / Linked to {name}** with DingTalk's
  `senderNick`, **和你的企业微信连着 / Linked to your WeCom** for WeCom (its callback has no name).
  **换个账号 / Switch account** and **断开 {app} / Disconnect {app}** are the other apps' quiet
  actions, the disconnect asking in place.
- **The states.** off (resting row), starting, unlinked (the code), linked, cant_connect · token |
  network | setup (DingTalk) | conflict (WeCom); the once-a-day stranger line; the state line
  **在 {bot} 等你 / Waiting for you at {bot}** falls back to the app's name because neither bot's own
  name is fetched.
- **Words** are in both tables (D292): `chats.dingtalk`, `chats.dt.*`, `chats.bad.setup.dt`,
  `chats.wecom`, `chats.wc.*`; the Mac's `internal/i18n/channels.go` has the same keys, and
  `setfind.ts` / `setfind.go` find both by name in either language. The product-model glossary has
  the new words.
- **Shots.** `.shots/cnchats/`: web 390 and 1180 and Mac 1000 and 1400, zh and en, light and dark,
  the resting rows, the setup steps, and connected, plus 2× crops of the two cards; `.shots/dingtalk/`
  and `.shots/wecom/` keep the per-app sets.
- **Not verified:** any real organization, app or bot; see `channels.md` §15–§16 and `todo.md`.

## The web pass (D644, 2026-11-27)

Every pane again on the web/phone client at 390 × 844 and 1180 × 820, zh and en, light and dark,
filled with `demo-settings-real.ts` (`DEMO_PARTNERS=1`), plus `demo-first.ts DEMO_STAGE=nobrain`
(empty) and `DEMO_NEEDS=1` (a source down, a Mem plugin waiting): `.shots/settings-polish/{before,after}`,
`states/{before,after}-{empty,needs}`, `after/320`, 2× crops in `after/crops`. The pane table is
`.shots/settings-polish/README.md`; the decision is D644.

- **A bare switch is bare in a pushed page.** `.set-page.pushed .switch` had been padding and
  sizing it as a 56-tall row, so a 320 agent row's 40 coin sat at x = −44 and its title lost its
  first letters. The bare box is 44 × 26 again (the finger's 44 square under coarse), and a switch
  row is start-aligned with 10rem of words at ≤ 360.
- **A choice of a few is one track before it is a stack.** `Seg` first takes the words' own widths
  (`sized`); an English "Follow the system / Light / Dark" and "Ask you first / Comment / Comment and
  close" fit one line again. A line that still spills folds; a fold has a hairline between its rows
  and never runs past the card (the full-width phone track is capped).
- **A head's state stays at the right edge**, the words wrapping beside it: Tuwa's **No calls today**
  is no longer a second line under **Ready to call** in en.
- **Copy, in both languages**: empty **能看的**'s full stop; the Partner notes and **Picked by Who
  does the tasks**; Memory's en head and step 2's real sign-in path (both clients, with the home);
  Notifications' **I send a notification to your devices**; Accounts'
  **I turned these off for you on Tuwa**; To-do sources' **I say a word in the conversation**; Chat
  apps' **You can also reach me…** and **I never message anyone as you**; the details as **Wey Gu**,
  the email and phone as separate facts, and a key's **kept** as a readable `g-state`; This phone's
  **Folded keeps the conversation…** and its voice help.
- **Held**: Devices (64 rows, 40 clay, hairlines, versions, the night switch), Agent messaging (the
  picture names Ducter among an agent's words, D501's exception). The 640 form sheet stays from 700 to
  999; from 1000 it is the whole-window page with the rail (D754, Batch A); a phone or a split
  pane under 700 is now full height (D644 amendment, below).
- **Proposed, not built**: per-computer version rows on the web; a live D296 flow walk of every
  said line and ask. (Built since: the Settings find/jump, D663, "Find a setting" below; one shared
  Mem setup group with live steps, D664 below.)
- **Checked**: `bun run build:web`, both `tsc` gates, `bun test apps/web/test` 1286 / 0, the new
  `settings-polish-geometry.test.ts` (3 / 0: no control under 44 on touch or 36 on a desktop, no
  overflow at 320–1180), the settings suites 178 / 0, and the Mac's Mem-step test.


### Full height on a phone (D644 amendment)

The lead's review: the phone's Settings opened as a bottom sheet at its content height, so the
first screen was **‹ 设置** and the pane title over the conversation. On a phone-width screen and a
split pane under 700 the Settings frame is **`top: 0; height: 100dvh`**, square-topped, no grab,
the content below `--safe-top`, the conversation not visible; the list has **‹ 对话 /
Conversation** and each pane keeps **‹ 设置 / Settings**. The body resets to its top on every page
change, so a list scrolled to its last row opens the next pane at its head. Dragging down at the
top and the back rows close; from 700 to 999 the wide form sheet stays (D754, Batch A makes
1000 and up the whole-window page with the rail). Checked by `settings-polish-geometry.test.ts`
(top 0 ≤ safe + 16 at 390, full height at 390 and 320, 1180 the whole-window page with no scrim)
and shots `.shots/settings-polish/fullheight/` (every pane's first screen at 390 × 844 and 320 ×
640, before and after, wide samples and 2× top crops).

### One way back at every width (D1016)

The author, on an iPad: 「进入设置完全没法退出」. Two faults, one cause. From 700 to 999 Settings was
the 640 form sheet with **‹ 对话** shown only under 700 and 关闭 removed (D801), so an iPad upright
had no exit but a 24-point strip of scrim. From 1000 the rail's **‹ 对话** was hidden by the list's
own `.set-back.list-back { display: none }`, a rule of equal weight later in `app.css`, so an iPad
laid flat had none either; on a Mac or a desktop browser Escape hid it. Each decision removed a
"second" exit at one width and nobody walked every width.

- **Below 1000 Settings is the whole screen** (a phone, a split pane, an iPad upright): the frame
  as under 700 before, the list's **‹ 对话**, each pane's **‹ 设置**; from 700 the list and its
  panes keep a 720 measure, centred. The form sheet and Plugins' 780 cap are gone.
- **From 1000 the rail's ‹ 对话 shows** (`.settings-rail .set-back.sr-back`, three classes) and the
  rail and pane stand below `--safe-top`.
- **The rule:** a place has exactly one way back that a finger can see and reach at every width,
  below the status bar, at least 36 tall. `apps/web/shot-settings-exit.ts` walks it at 390, 744,
  820, 1024, 1180 and 1366 with a 24-point status bar (tap it, the conversation is back; a pane's
  way back too); `settings-exit-d1016.test.ts` holds the cascade. Shots `.shots/settings-exit/`.

## 导入 / Import (D655, D668, D670; private research, 2026-11-28 §3.10, §3.11, §4)

Leaving an app shouldn't mean leaving the months of conversations in it. Settings › 导入 / Import
brings what the person did elsewhere into 做过的事 / Past tasks, read only. A reader is a **plugin**
from a **plugin repository**: Ducter's official one (`https://github.com/wey-gu/ducter-plugins`) or
one the person adds. The conversations themselves are written only by the import service (D651).
Bringing the partner itself along from a consumer AI (what it noted, the custom instructions, its
scheduled tasks) is not this: it is one row here, **从 ChatGPT 带进来 / Bring in from ChatGPT**, and
its card in the conversation (`from-another-ai.md`, D869).
The pane sits beside 待办来源 / To-do sources, after it in the rail, and is built from the shared
pieces: a group per installed source (`a.group`), its first row (`a.headRow`), the shared clay menu
on its ⋯, the in-place confirmation (`a.confirmRow`), the shared text field, and one literal read
list in a `textBlock`.

- **Who is here.** The consumer leaving Lody (C), the heavy developer moving between agent GUIs
  who wants their own tool's history in (H), and the author who wants one place to review what
  ships. Before: the work is stuck, or a review meant a Ducter PR, or an added reader could never
  use the vendor's own command. After: one repository URL, an Available list with every app's own
  icon, one tap to install, and one literal consent card; nothing is pushed, nothing in the other
  app changes.
- **A plugin repository** is a git repo with an `index.json` at its root:
  `{ "format": "ducter-plugins/1", "plugins": [{ "id", "path", "version", "commit", "hash",
  "app", "icon" }] }`. The hash is the content hash D668 pins (every file's path and bytes,
  sorted). Ducter knows one official source and the person's own: `ducter plugin source add
  <git-url>`, `source list`, `source remove`, and **插件仓库 › 加一个插件仓库 / Add a plugin
  repository** here. The official index **is** the reviewed list: a version is **Ducter 查过这个版本
  / Ducter checked this version** only when the official index lists the same id, version and
  content hash (and commit when it has one); anything else says **没有人替你检查过 / Nobody has
  checked it for you**. The old shipped `plugins.json` is gone. The last good official index is
  cached, so an offline start doesn't relabel a checked version.
- **An installed row.** The app's own icon (from its plugin) and name, and its state — **装好了 /
  Installed**, **带进来的 {day} / Brought in {day}** after a run, **有新的 {k} 段 / {k} new** when
  the source has conversations Ducter doesn't. It keeps the Available row's two-line rhythm: the
  name and state on one line; on the next, where it comes from (**官方仓库 / Official repository**
  for the official source, never its URL, or the repository's short name `owner/repo`, the full
  URL as the tooltip and on the row's ⋯), plus **你加的 / Added by you** (never the official one)
  and the check line, each its own element. **带进来 / Bring them in** before the first run,
  **再带一次 / Bring in again** after; ⋯ **看看它读什么 / What it reads** and **删掉这个来源 /
  Remove this source**. **更新 / Update** appears when the source's index lists a newer version; the
  update runs on the home, never in the app, and a widened read list opens the consent card before
  anything runs. A source that can't run says why in its state line: needs a newer Ducter, its
  files changed after they were pinned, its manifest can't be read, this computer can't sandbox
  it, it printed nothing; a reader's own refusal (not signed in, a workspace it may not read) is
  said in the reader's words, and readable workspaces still come in. **Every** state but ready and
  looking (**正在看…**) carries **再试一次 / Try again** (D666), a plugin row as much as any, not
  only a failed read.
- **The app's icon.** `app.icon` (and the index's `icon`) names a PNG or SVG inside the plugin, at
  most 256 KB; the host checks the path, the bytes and the size, and sends one data URL. Web and
  Mac draw it in the same clay tile as an app with a faithful mark (D622); a missing or bad icon
  keeps the letter tile.
- **What can be brought in lives on Plugins (D678, D677 part 4).** D670's quiet Available list
  under the installed rows moved to 插件 / Plugins' **带进来 / Importers** shelf (below): each plugin a
  card, detected apps first, locked when its files don't hash to the index's pin. Import keeps the
  installed rows and ends with **想从别的 app 带进来？插件里有。 / Another app to bring in? Plugins has
  them.** and **插件市场 / Plugin marketplace ›**. A source that can't be read still says **读不到这个仓库 / That repository
  can't be reached** on its repository row, never a silent empty shelf.
- **插件仓库 / Plugin repositories** (drawn at the foot of Plugins since D678). The official repository as one quiet row (its URL, **{n} 个
  插件 / {n} plugins**), the person's sources with **删掉这个仓库 / Remove this repository** (it asks
  once; installed plugins stay), and the one field that adds another: **仓库地址 / Repository
  address**, **加进来 / Add it**. Adding doesn't install anything; its plugins appear under
  Available. Each repository is looked at again at most hourly while Plugins is open, fetched as it
  is now, so a plugin added later and a newer version (**更新 / Update**) arrive by themselves;
  offline, the last look is kept (D738, research/257).
- **The consent card**, once per read list and again if it widens, all literal: **它会读： / It will
  read:** then every declared path, one line each (a glob stays literal); every command the reader
  starts (`uses`), the command in mono and the manifest's own `why` in the person's language — an
  online use's sentence already says it goes online, and an offline use adds **它不能上网，也不能改
  那些文件。 / It can't go online or change those files.**; **带进来的会出现在「做过的事」里，只读。
  / What it brings in shows in Past tasks, read only.**; who made it (**{author} 写的，不是 Ducter。
  / Made by {author}, not Ducter.** or **Ducter 自己写的，官方仓库里的。 / Made by Ducter, from its
  official repository.**); **带进来 / Bring them in** and **先不 / Not now**. An unreviewed online
  reader also shows the second, explicit line **它会联网，没有人替你检查过 / It will go online, and
  nobody has checked it for you**, and **带进来** is disabled until it is ticked. The card is a
  group in the pane, never a dialog, never a decision card.
- **Lody is the official plugin now.** Its app name ("Lody") and account ("lody") are unchanged,
  so a person who already brought Lody in keeps every imported task, its thread ids and its
  messages; the plugin's row counts them, and importing again appends only new messages. The
  built-in reader, its row and its test are gone; the reader is `plugins/lody` in the repository,
  with `uses: lody online` and reads `~/.lody/**`, `~/.lody-oss/**`.
- **Going online.** A `uses` entry with `online: true` is the only reason a run gets outbound
  network: macOS Seatbelt gets `(allow network-outbound)` instead of `(deny network*)`, Linux drops
  `--unshare-net`; the command's real path, its interpreter and its package/install folder are
  readable and executable, and its folder leads `PATH`. Reads stay exactly the declared list. A
  declared command that isn't on this computer refuses the run.
- **When the run is over**, one quiet line where it started: **带进来了 {n} 段对话，最早的是
  {date}。** plus **{k} 张图片和附件没有带过来。** when anything was skipped, and **中途停了，前面的都
  带进来了。** when the stream stopped early. Nothing new: **没有新的对话。**
- **Removal** says what will be hidden before it asks, once: **删掉这个来源？它带进来的 {n} 段对话会
  从「做过的事」和搜索里藏起来，不会删掉。** Then `import_removed` hides those tasks from Past tasks,
  ⌘K and the partner's `task_find`; the streams stay in the Log, never a silent delete. The line
  saying it is one quiet line under the sources where the source was (`role=status`), never a
  toast (D666); the next run that goes through, or coming back to the pane, clears it. Bringing
  the source in again after it puts them back. The consent is owed again.
- **The words** are in both tables (`apps/web/src/i18n-imports.ts`,
  `internal/i18n/imports.go`) and in the product-model glossary: 导入, 带进来, 再带一次, 删掉这个
  来源, 看看它读什么, 可以带进来的, 官方仓库, 插件仓库, 加一个插件仓库, 仓库地址, 加进来, 你加的,
  没有人替你检查过, Ducter 查过这个版本, 更新, 它不能上网，也不能改那些文件, 它会联网，没有人替你
  检查过.
- **The CLI and the index.** `ducter plugin add <git-url|path>` still installs one reader directly
  at a pinned commit and content hash; `ducter plugin source add|list|remove` manages repositories;
  `list`/`update`/`remove` stay. `scripts/index.ts` in the plugin repository is the one writer of
  `index.json`: it hashes every plugin folder exactly as the host does and pins the commit. Nothing
  is run at install or update time. Every pointer the CLI prints names **设置 › 插件 / Settings ›
  Plugins**, where installing and consent happen (D740).
- **One CLI for every kind (D740, research/257 #2).** `ducter plugin new theme|importer <dir>`
  writes a plugin that passes its check (an importer: a `ducter-plugin/1` manifest, a reader that
  prints `ducter-import/1`, a README, a `bun test`, a `fixture/` laid out as a home).
  `ducter plugin check <dir> [--stream [<folder>]] [--json]` checks a look (manifest, tokens, both
  papers, contrast) or an importer (manifest by the home's parser with the failing `field`, the
  entry file, the icon ≤ 256 KB, the declared paths, the Ducter range, the content hash);
  `--stream` runs the reader through core's `runReader`, the home's own sandboxed run, with `~` as
  the fixture or the folder, and reports what `parseImport` would bring in. Exit 0 nothing to fix,
  1 something to fix, 2 nothing checked, 3 no sandbox. `ducter plugin list` says the look in use,
  then installed looks and importers with their states. An importer has one manifest,
  `ducter-plugin/1`; a v2 manifest of kind importer is refused at `format`.
- **The sandbox.** macOS runs the reader under `sandbox-exec` with a generated Seatbelt profile
  (deny default, read the plugin folder, Ducter's Bun and system libraries plus the declared
  paths, write only the temporary folder, exec the reader, its declared commands and their
  interpreters, network denied unless a use is online). Linux uses bubblewrap (`--unshare-net`
  unless online, a read-only bind per declaration, a tmpfs `/tmp`, `--die-with-parent`, no
  capabilities). Where neither can run, the source is refused with **这台电脑不能把它关进沙箱。 /
  This computer can't sandbox it.** and is never run unconfined. The profile text, the denials (a
  read outside the list, a socket, a write outside temp), the online socket and the fixture reader
  are in `packages/core/test/plugin-sandbox.test.ts`; the live run is owed where the host refuses
  a nested Seatbelt profile (`todo.md`).
- **Not done here:** signing, dependencies, a worker running a plugin where its store is (D377;
  phase 4), and the `reader` kind. The per-computer detection when the home is a server waits for
  phase 4. Live Linux sandbox denials are still owed.

## 找设置 / Find a setting (D663)

A person who wants one switch (免打扰, 通知, Telegram, the hand-off when a limit runs out) types
it, instead of opening pane after pane.

- **Who.** C first ("will it bother me at night?"), F who doesn't know the panes' names, H who
  wants Codex's model in three keys. Before: 找不着, three wrong panes before 通知. After: the switch
  itself with its value and its pane, one press, there with it lit.
- **Where it starts.** The web's list: a field under 设置, in the flow (never sticky, so it never
  covers the list), 44 under a finger. The Mac: the rail's first thing, over the tabs; the knob
  under the tabs moves down by the field (`railFindH`). ⌘F anywhere in Settings focuses it with the
  words kept (the Mac's Edit › Find while Settings is in front).
- **What typing shows.** Settings, never panes, in place of the brief and the list (web) or of
  the pane under the title **找设置 / Find a setting** (Mac): the pane's clay at 32, the setting's
  words, the pane apart (not repeated when it is the setting's own name), the value at the right
  edge, a chevron; **找到 {n} 个设置** over them. ↑↓, Return, Esc (clears first). On the web the
  words stay while a found pane is open, so ‹ 设置 comes back to them; on the Mac a tab chosen puts
  the results away and a click in the field shows them again.
- **Matching.** Every term somewhere; a title (either language) over a synonym
  (`setfind.syn.<id>`) over the pane's name; a Latin word of five letters or more forgives one
  slip (D456). Never a model: meaning beyond the words is the partner's, in the conversation.
- **The jump.** The pane opens, the row its own words draw is scrolled to the centre, tinted with
  the conversation's find colour over 2.2 s (reduced motion: no scroll animation, the tint without
  the fade), and its control takes the focus (never a text field under a finger). A row that isn't
  drawn (quiet hours with notifications off) lands on its group's heading.
- **Nothing found.** The partner's face, **设置里没有「{q}」。**, **跟我说想改什么，我来改。** and
  **去对话里跟{name}说**: the conversation with the words in the composer, unsent.
- **The index** (`apps/web/src/setfind.ts`, `apps/desktop/internal/views/setfind.go`) names each
  setting by its pane and the key that pane draws; tests fail when a pane has none, a key is no
  longer drawn, or a new switch is neither indexed nor named as not a setting.
- **⌘K** offers up to three settings the words name, as **设置 / Settings** before **去 / Go to**.
- Shared pieces: `findBox` / `FindField`, `findHitRow` / `OptionRow` (`set-row sf-row`).
- Shots: `.shots/setfind/web/` (390 and 1180), `.shots/setfind/mac/` (1150), zh and en, light and
  dark: empty, typing, a pane's name, nothing found, landed, settled.

## One Nowledge Mem setup, its steps live (D664)

D644 proposed it; D664 built it on both clients. Memory and Agent messaging draw **one** Nowledge Mem
group (web `MemSetup` in `mem-setup.tsx`, Mac `memSetup` in `views/memsetup.go`), never two copies.

- **Who:** F meets Nowledge Mem cold on Memory and needs to know what to do next and nothing else; C
  whose sign-in lapsed or whose app is closed; H on Agent messaging asking why Claude Code can't reach
  the partner.
- **The steps, each its live state in words** (`mem-setup-view.ts`, the Mac's `memSetupOf`):
  **Nowledge Mem 装好了 / Nowledge Mem is installed** (**在 {home} 上，版本 {v} / On {home}, version {v}**;
  a Mem of the person's own: **你自己的 Nowledge Mem 服务器上，版本 {v} / On your own Nowledge Mem server,
  version {v}**, D691), **已登录 / Signed in**
  (where it is kept), **记在只有你能看到的地方 / Kept where only you can see it** («Only me» in Nowledge
  Mem; on Memory only once Mem names it), on Agent messaging **你的 agent 找得到我 / Your agents can reach
  me**, and last **在 Nowledge Mem 里我叫「{name}」**. A problem's words and action are D646's table.
- **The next step carries the one action** (Install, Update, a line to copy, Open Nowledge Mem, the
  sign-in field in place, Check again, Connect, or, D705 #284, the places as a choice); every step
  after it is muted and claims nothing.
- **The sign-in step goes to Mem and comes back (D816, research/258 item 4).** Its line says where in
  Mem the link is made (**在 Nowledge Mem 的 Connectors 里选 Any AI agent，点「生成连接链接并复制提示」，再回到这里贴上。**;
  that Mem is on the home is step 1's line, never said again here).
  Its first action, a secondary button, is **去 Nowledge Mem 拿连接链接 / Get a connect link from Nowledge Mem**.
  It opens Mem's own page for where Mem is: Cloud's Connectors, the person's server's `/app`, or the app on
  the home (`bridge.md` "Signing in without pasting"). The field and **登录** follow. On the Mac only, when the
  window comes back with Mem's link or prompt on the clipboard, the button's row becomes **用刚复制的链接登录 /
  Sign in with the link you just copied** (primary) with **不用 / No thanks** (quiet), and 登录 steps down
  to secondary, so the step keeps one primary. The offer is one tap and never redeems by itself. A dismissed
  or used clipboard is not offered again, and typing in the field puts the offer aside. The web and the phone
  never read the clipboard. Shots `.shots/mem-signin/{before,after}/{mac,web}` (Mac 1150 at 2x with the
  offer row's crops; web 390 and 1180 at 2x; zh/en, light/dark).
- **One place, Mem's own answer first (D755, amends D705 (4)).** Memory files, the 「Ducter」
  folder and the Bridge anchor use one resolver (`packages/core/src/mem-place.ts`, read-only): Mem's
  `context` write target when it is the person's own place, else the one personal candidate marked
  `write_default`, else the one marked `recommended`, else the single personal candidate. With an
  answer the place step is done and says one line **你的 agent 在「{label}」里找我 / Your agents reach
  me in “{label}”** with **换个地方 / Switch place** behind it; the list of the other places appears only
  behind 换个地方, each place one quiet choice row (D161's `selectRow`/`SelectRow`): its name — Mem's
  own label, never a bare id — and under it the one real fact that tells it apart (Mem's own
  description, memory count, last write or readers; a private one says **只有你能看 / Only you can see
  it** in words; identical names with the same fact fall back to the short id as the second line
  only); at its trailing edge the shared choice mark (D161 `ChoiceMark`/`choiceMark`). A tap writes
  the pick for this home (`bridge-space-pick.json`) and the step shows the new place; **接上** is
  still the go. The person's remembered pick is their explicit choice and wins over any default.
  The pick is not an Overview need: Bridge is optional, and nothing is lost while it waits.
- **Several personal places, none marked (D705, #284)** — Mem gives no answer at all (no `write_target`
  personal, no mark): `pick_space`, never `no_space`: the place step is the next one (`now`, not a
  failure — Mem is healthy and the choice is the person's), its line says several places exist and
  none is marked the default, the choice rows as above; **挑一个 / Pick one** is the only
  instruction. A picked place gone from the list asks again. Shots `.shots/spacepick284/` (web 1000
  and 320, Mac 1000, zh/en, light/dark; before, after, marked and after the pick, with 2x crops of
  the step).
- **Done, one calm line:** **已连上，在 {home} 上 / Connected, on {home}**; for a Mem of the person's own
  **已连上你自己的 Nowledge Mem 服务器：{host} / Connected to your own Nowledge Mem server: {host}**
  (no host: without 「：{host}」), its server from `status`.api_url, never the home computer
  (D691), with **每一步 / Steps** to reopen. Not done: **还差 n 步 / n steps to go** or **有一步没走通 / One step didn't go through**; on
  Memory the group then comes first.
- **Live, no loop:** looked at again when the pane opens, when the person comes back to it, and on
  **再看一次**, with the shared spinner on the next step's mark until the home's settings frame answers.
- **One thing at the top (D689, D590's leftover 6).** While the setup is not done, an agent plugin's
  update is not a need beside the sign-in: the head's needs and Overview's say nothing of it, and its row
  waits under the sign-in in the setup group (`MemPluginRows` / `memPluginRows`). The sign-in is the one
  thing to do first; the plugin's update is the next thing after it. Done, it is a need again.
- Shots: `.shots/memsetup/` (web 390 and 1180, Mac 1150; zh and en; light and dark; fresh, half done,
  a failed step, done and folded, done and open), and D689's `.shots/memlist/` (before/after, the head
  signed out with an agent plugin's update).

## The whole list under the answer (D689, D590's leftover 5)

*Who:* the consumer who asks "你都记得我些什么？" and wants to see the whole list, not only the few things the
answer names; the developer whose wrong memory is somewhere in it. *Before:* the answer named a few things, and
there was no way from it to the list where each one can be fixed or forgotten. *After:* one quiet line under the
answer, **记得你的都在 设置 › 记忆，能改也能忘掉。/ Everything I remember is in Settings › Memory — change
or forget any of it.**, opens Settings › 记忆 with the whole list. The partner adds the mark `[[memory]]` only
when it answers what it remembers about the person; code hides it and draws the line, and no unrelated answer
carries one. The Memory page itself is unchanged; the line is the way to it from the conversation. Shots:
`.shots/memlist/` (web 390 and 1180, Mac 1150; zh and en; light and dark; 2x crops of the answer and its line).

## A connection says what is true (D666, research/247 Brief D)

Three places said something that was not so. **Who is here:** the consumer tapping a call from a
phone; the person who just linked Feishu / Lark and looks at Overview or the Chat apps head; the
person removing an Import source. **Felt before:** 不放心 — **能打电话了** while Tuwa could not be
reached, **也能找我** omitting the app they had just linked, a removal floating over the page.
**After:** 放心 and 顺滑 — a connection that cannot work says so with its one fix, every linked app
is named, and a change says its word where it happened.

1. **One readiness table for calls.** The web's `PhoneCard` treated only `unauthorized` as not
   ready, so `unreachable` fell into the ready branch with **能打电话了 / Ready to call** and
   today's count. `phoneReady` (`apps/web/src/phone.tsx`) makes only `ok` ready; `unauthorized`
   says **需要重新登录 {provider} / Sign in to {provider} again** with **重新登录 / Sign in again**;
   `unreachable` and any state a newer home adds say **现在连不上 {provider} / Can't reach
   {provider} right now** in the failed ink, with **再试一次 / Try again** and no count. The Mac's
   card already read `sourceDown` for its line but kept the count and had no action for an
   unreachable connection; it now reads the same table (`cv.State == "ok"`) and offers the retry.
2. **One table of chat apps.** The Mac's `chatsSay` and `homeReach` had their own switch over
   WeChat, Telegram and Slack, so a linked Feishu / Lark was missing from Overview's **也能找我**
   and from the Chat apps head. Both read `a.chatName`, the pane's own table in `chats.go`; the
   web's one table is `chatName` in `channels.tsx`, read by the pane's head, Overview and the list
   of linked apps. No per-kind switch can drift again.
3. **Import says it where it happened.** On the Mac the head is the state (`importsSay`: what was
   brought in), never the pane's purpose once its frame is here; the web keeps its own lede. On
   both, every source that is not ready and not looking (`signed_out`, `needs_authorization`,
   `missing`, `failed`, and a plugin row that can't run, D670) has **再试一次 / Try again**, not
   only a failed read, and a removal says its line under the
   sources (`IM.notice` / `.import-notice`), never a toast.
4. **44 at a finger.** **用地址和密钥添加 / Add with an address and key**, **怎么连 / How to
   connect** and a device's name (the rename) reach a thumb's 44 at 390, and stay lean on a pointer
   screen.

## Every pane a pleasure (D675, 2026-11-28)

Every pane shot again on both clients as they were on rc/0.1.104 (theme plugins D673 included): the
web at 390 and 1180, the Mac at 1000 and 1400, zh and en, light and dark, against
`demo-settings-real.ts` with `DEMO_NEEDS=1` (`.shots/setpolish/{before,after}`, the ranked list in
`.shots/setpolish/findings.md`, 2x crops in `crops/`). The newest panes had not been brought into the
grammar every other pane keeps; the fixes are in the shared pieces where one existed.

**Who is here, and what they felt.** H opens 插件 / Plugins after `ducter plugin add` and C opens it
because a friend said "there are looks now": both met a card with nothing in it and a stray line on its
edge naming Pebble **卵石**, and no way to anything (不放心, 卡住). On the web, 导入 / Import read as a
different app: no partner, its own card with a border, a full-width **带进来** bar per row on a phone, and
its repositories as loose text under a hairline. F meets Overview's **随时找我** under a phone that has
never connected.

| # | Where | Found | Now |
|---|---|---|---|
| 1 | 插件 / Plugins, both | An empty card, **卵石是 Ducter 自带的外观。** on the card's edge, the head the pane's purpose, no way forward | The head is the state (**还没装别人做的外观；现在是 Ducter 自带的 Pebble。** / **装了 n 套别人做的外观；现在用的是{name}。**); the purpose and its limit are the pane's note; **外观 / Looks** is a group titled above its card with **Pebble** first (in use, or **换回 Pebble**), each installed look after it; with none, the card's foot says **别人做的外观装好以后会在这里，换上之前先问你。** with **怎么装 ›** (the docs' Plugins page) |
| 2 | 导入 / Import, web | No partner head; the lede and the note on their own edges; Available a bordered box of its own; **带进来** a full-width bar at 390; the repositories under a hairline with a large title, the add as a bare text button, the official address breaking inside a name | The head is the state, as the Mac's (D666): **还没从别的 app 带进来什么。**; **在这台电脑上读…** is the pane's note; **可以带进来的** and **插件仓库** are groups (title and note above the card); an Available row is the shared row (the app's tile, its words, **带进来** and ⋯ at the right edge, under the words on a phone as every row's control, D273); a repository is a row with its count at the right edge; **加一个插件仓库** is the shared add row that opens the field in the card; removing one is the quiet destructive action that asks in place (D289); an address wraps only after a slash |
| 3 | 外观 / Looks on the web's 这台手机 / This computer | The group's title drawn as an empty row inside the card | Titled above its card, as the Mac's Look and every other group (D582) |
| 4 | 导入 / Import, Mac | **加一个插件仓库** a quiet text button in a text block; the official repository's name, address and count as three stacked lines | The shared add row; the official repository as one row, its count at the right edge |
| 5 | 密码和银行卡 › 你的资料 / Your details, Mac | **Wey Gu、ada.l@example.com、+86 138 0000 0000** as one bold title (D291) | The name is the title; the email and the phone stand apart under it, as the web's (D644) |
| 6 | 伙伴们 / Your partners, both | **改一下 / Change** starting 10 right of the text edge (its tap padding) | Its words start on the text edge under the name (the web's `--end-pad`; the Mac's `textPad`) |
| 7 | 和你的其他 agent 通信 / Agent messaging, web | 49 between the picture and the first card, twice any other pane's | The page's one rhythm (24) |
| 8 | 概览 / Overview, both | A phone paired but never connected read **随时找我** alone, while Your devices said **还没连上过** | Its now line says **还没连上过 / Hasn't connected yet** |

Held: the rows' grammar (a control under its words on a phone, D273), the needs' order, the Pebble
tile's width (it is the look's own preview, D673). Left, ranked in `findings.md`: 插件's clay is still
To-do sources' (it needs its own art, D53).

**The five leftovers closed (2026-11-29, D686).** The pass listed findings 10–14 and left
them; none is a pane's own rule now.

1. **A count keeps its measure word.** `keepClauses` (both clients) joins a digit, its spaces and
   the Han character after it with a no-break space, so **2 个密钥** can never break as
   **2 / 个密钥** in any head line and the gap stays; the Mac does it after `unjoin`, so the
   no-break space survives. Tested with the Passwords & cards head at 390 and 1180 in Chrome, and
   in the Mac's view tests at 1000 and 1400.
2. **飞书 / Lark has its own mark.** `brand.tsx`'s set gains `feishu.svg` (`apps/web/src/brand`,
   copied byte for byte to the Mac's `art/brand`): the bird of three sweeping blades in Feishu
   blue **#3370FF**, its teal **#00D6B9** and its navy **#133C9A**, traced from the product's own
   256 px favicon (Lark's favicon is the same mark), at the set's 24. `brandOf("feishu" | "lark")`
   maps to it, so Chat apps' head, an account's service rows and Overview's account marks show it;
   the letter fallback stays for the marks the set still lacks (Outlook, …).
3. **One update is not a list.** The web's update card draws its state ring only when the plan or
   offer has more than one item; with one item the row is a single column and keeps its own name
   and version. The Mac's update card is value rows and never had a marker.
4. **Memory's empty page is calm.** 「我还不太了解你」 takes the partner's idle figure at 40
   (`Avatar` / `a.avatar(theme.Idle, 40)`), never the noted line's accent pebble; Mem out of reach
   is a real state and keeps the pebble.
5. **A vault's name is one line.** The bracketed name is one element (`SourceName`, title and
   spoken label the whole name) with an ellipsis at a phone's width, never broken inside （…）;
   the Mac's `headRowOneLine` / `tileRowOneLine` do the same with `SingleLine` and `Tooltip`.

Tests: web `settings-setpolish3.test.ts` (the unit rules and the 390/1180 rendering) and Mac
`setpolish3_test.go` (the same words at 1000 and 1400). Shots: `.shots/setpolish3/{before,after}/`
(web 390/1180, Mac 1000/1400, zh/en, light/dark).

## 插件 / Plugins as a marketplace (D678, D677 part 4, research/249)

The author's screenshot (`user-1`): 插件 was one Pebble row wrapped in five sentences, 待办来源's clay on
the rail, and **怎么装 ›** leading to a CLI page, while what could be added sat under Import as rows.
The pane is now the one place for what other people made, by kind, each card showing the work itself.

**Who is here.** C, told "there are looks now", wants to see one and feel it before deciding; H wants
their old tool's history in and to know exactly what the reader touches; F opens it out of curiosity
and should meet something to look at, never an empty page. *Before:* 卡住, 无聊. *After:* 惊喜 (a look on
the whole window in one tap, gone again by itself) and 放心 (a sheet that says 它会 and 它不会 before
anything reads).

**The pane, top to bottom** (D731, after the author's critique of D678's tiles and words).

1. The head is the partner's state (`marketSay` / `pluginsSay`), each fact its own sentence from real
   counts: **你在用 {look}。** then **还有 1 套外观、2 个导入能装。** (one count alone; **能装的都装上了。**;
   **官方仓库现在连不上，装了的照常用。**; **正在看仓库里有什么。** while it is read). No note under it.
2. **外观 / Looks**, its note **只换颜色和手感，不读任何东西。**, then one grid of cards: Pebble first,
   installed looks, looks on offer; the partner's said line under it (D296).
3. **导入 / Importers**, its note **把别的 app 的对话带进「做过的事」，只读。装之前先给你看它读哪些地方。**,
   then one card of rows: installed first, then on offer.
4. Nothing about agents (D772, superseding D769's shelf): a person's own ACP agent lives on its
   computer's card (Your devices › a device, below), one installed from a folder included.
5. One line on the paper: **以后还能装页面和连接。**
6. **插件仓库 / Plugin repositories**, the same group Import had.

No filter: with this few, **全部 / 装了的 / 可以装的** filtered nothing a glance doesn't (it returns past
about a dozen on a shelf, `todo.md`).

**A look's card** (`PluginCard` / `pluginCard`, ui.md's shared set): the grid gives each card at least
260, and two or more cards share the whole width (no empty third at 1180, no empty half at 1000); one
column on a phone. The preview (132) runs to the card's top edge inside its radius, the look's own
paper as its ground and its mini-window (in its own tokens for the current paper) rising from the
stage's foot. Then one inner grid on every card: the name row (36) with ⋯ when installed, the
character line (24, one line: **暖色，默认** for Pebble; for a look, measured from its light paper and
accent: **深色**, **素色**, **暖色** or **冷色**), a trust tag beside it only for a look from outside the
official repository (**Ducter 查过**, **你加的仓库**, **你自己加的**), an optional status line, and the
actions at the foot on one baseline across the row. In use, the card is ringed 2 pt in the done tint
(drawn over the card) and the foot says **正在用** with a drawn check. A locked card fades its preview
under a drawn lock, drops its trust tag, and says why in the failed ink, with nothing to tap.

**An agent's row** (`tileRowTone` / `GRow` with `tone`, issue #343): its coin in the clay token, its own plugin name (never its id), one fact, and **打开 / Turn on** or **已打开 / On** with ⋯; the sheet is the consent (above), and a removed agent's line waits for the frame that no longer lists it.

**An importer's row** (`tileRowTone` / `GRow` with `tone`): the app's own mark, its name, one fact
(**这台电脑上有它** / **这台电脑上没找到**; **带进来 {n} 段对话** / **还没带进来**; or locked, can't run,
withdrawn, **有新版本**) and the action (**装上**, **更新**, **带进来**, or **已装** with ⋯). What it reads is
on the sheet, never on the row.

**Try it.** For a look on offer, installed and not worn, or Pebble while another is worn. The web
injects the look's tokens (D673's `applyThemeTokens`) under a 320 ms colour cross-fade on the root;
the Mac's `activeThemeFor` overlays the try's tokens so `followAppearance` blends to it. The home's
themes frames don't undo a try in progress. Ten seconds, **换回 {look}**, Esc, or leaving the pane
restore the worn look; **留着** installs (`theme_install`) or wears (`theme_set` / `theme_consent`).
Reduced motion: no cross-fade, no draining track.

**Install.** A look: `theme_install` installs at the index's pin, keeps the consent, wears it, and the
home appends the partner's line to the conversation (**换上{name}了。想换回来，在设置 › 插件里点 Pebble
就行。**). An importer: its sheet first, then `import_install` with `consent` (and `online` when the
second line was ticked) installs, keeps the consent and runs, and the partner says how many came in.
The button fills with the accent over 700 ms and holds until the frames show it installed; a failure
says **装不了：{why}** on the card.

**Remove.** The card's or row's ⋯ (the one clay menu): the repository's address as its head, **在导入里看**
for an importer, **删掉**. The status line (a card's) or the fact (a row's) becomes the ask in place (a look: **删掉{name}？**, **…会换回 Pebble。** when
worn; an importer: Import's own words with how many conversations will be hidden), **先不** and the
destructive **删掉**; after it, **删掉了{name}。** under the shelf.

**Go back (D742, research/257 #3).** An update keeps **上一个版本 / the previous version**: the
installed folder is renamed aside to `<home>/plugins/.previous/<id>` (bytes as they were) and the
ledger keeps its old record, pinned by its commit and content hash; nothing loads it. One per plugin:
the next update prunes the older one, **删掉** removes both folders (never the conversations an
importer brought in, which stay in the Log, hidden as before), and a kept folder no record names is
pruned at start. Then the card's or row's ⋯ has **回到上一个版本 / Go back to the previous version**
above **删掉**. Choosing it sends `theme_rollback` / `import_rollback` through the D715 book: the foot
or the row's action turns to the shared busy control **正在换回… / Going back…** in the frame it lands
in, a second tap sends nothing, and it ends with the answer, a no (**没能换回上一个版本：{why}** in the
failed ink, tappable again) or the 15 s gentle line. Core checks the kept folder still hashes to its
pin, swaps it in by renames, brings back its record and its consent (the person's current yes when
it already covers the older read list; for a look, its yes), drops the version gone back from and
offers it again as **更新**. A look keeps its id, so one in use stays worn and the next themes frame
carries its previous tokens: the usual cross-fade on the web, `rememberTheme` on the Mac, never Pebble
in between (D721). After it, **换回了{name}的 {v} 版。 / {name} is back to {v}.** under the shelf.
**The failed first run.** When an importer's new version fails its first run since the update (its
own failure, not a missing yes or sandbox), its fact is **新版本没能带进来 / The new version didn't
work** in the failed ink and its action is **回到上一个版本**; a run that works clears it. The CLI
says the same with `ducter plugin rollback <name>` (an id or the name the person sees). On the web the
card's ⋯ is portaled above the Settings sheet (z 80, as Import's), which it wasn't before.
Shots: `.shots/plugins-rollback/` (Mac 1180 and web 390/1180, zh and en, light and dark: the ⋯ open,
the failed first run, busy, after).
**A local look while it is written (D741).** While `ducter plugin dev <dir>` wears a folder's
look, one quiet row stands between the looks' note and their grid: **正在试本地外观：{name} / Trying a
local look: {name}** over **每存一次就换上一次。停止后换回{look}。 / Each save shows here. Stop goes back
to {look}.**, with **停止 / Stop** (`theme_dev_stop`). The whole window wears it on every client and
the head says **你在用{name}。**, but it is never a card or a Look and sound row, no card says in use,
and a device doesn't keep it for its next open. Stop, the CLI's Ctrl+C or `--stop`, or a look picked
here take it off; the look before was never changed. Only the CLI on the home's own computer, with the
home's dev key, can start it. Shots: `.shots/plugins-dev/`.

**Shots:** `.shots/plugins-redesign/{before,after}` (D731: Mac 1000/1180/1400, web 320 to 1400);
`.shots/market/web/{before,after}` (390 and 1180, zh and en, light and dark; market,
looks, offline, mismatch, withdrawn, the try bar, reduced motion, the consent sheet, Import after),
`.shots/market/mac/` (1000 and 1400). **Left:** the rail's clay is an interim (`todo.md`); a look's
shape and motion aren't drawn on its card until the clients overlay them.


## Every pane, one pass at 0.1.111 (D697)

The standing ask again, and the first pass that shot **both** a fresh home (`demo-first.ts
DEMO_STAGE=nobrain`) and the author's real shape (`demo-settings-real.ts DEMO_PARTNERS=1
DEMO_NEEDS=1`: four partners, three agents, Mem connected, accounts, three chat apps) on both
clients: Mac 1180 at 2x (zh light, zh dark, en light), web 390 and 1180 at 2x (the same three plus
zh dark at both widths), cropped to the pane and split where taller than the review limit. The
ranked per-pane critique and every crop name are in `.shots/setpass/critique.md`; the before and
after are `.shots/setpass/{before,after}/<pane>/`. What it changed, and the rule it leaves:

- **One update per act.** A pane's head never repeats the row's button: on Memory a Nowledge Mem
  plugin's update is the head's sentence and one **更新 / Update** on its row. (On Overview the
  same update is now done in place, D773: "Done where it is asked" below.) Accounts'
  source-down need was already this shape. (Mac `setNeed.row`, `needFix`, `paneSpeaks`; web
  `SetNeed.row`, `NeedLine`, `PaneSays`.)
- **An empty page says what it is for and the one way on.** Import with nothing brought in is a
  group (**可以带进来的 / What can come in**) with the page's clay, one line and **插件市场 /
  Plugin marketplace**; the paper link below it is gone while the card says it. The saved things' empty **使用记录 / Use history** is a card with one row, not a heading and a note on the paper. Memory hides
  its search until there is something to find.
- **A head never contradicts its page.** A connected Mem with nothing kept says **Nowledge Mem
  连上了；我还没记下什么…** instead of **我都记在 Nowledge Mem 里**; a Partner row with no usable
  agent says **想事情用 {agent} 还没登录 / Thinks with {agent}, not signed in** with the off coin.
- **One baseline across a grid.** A plugin card's plain line holds two lines' height, so the trust
  tag, the touches line and the foot line up across a row (web `.plug-does`, Mac `doesbox`).
- **A short state keeps its control beside it at 390.** The head row's word floor is 10rem (about
  160, D468's rule), not 12rem, so OOMOL's **再试一次 / Try again** is on the title line and the row
  is its neighbours' height.
- **One clause, once.** The Notifications note no longer repeats its chosen option; the auto-update
  note no longer restates the rows; the Agent messaging switch foot lost its third clause; the
  To-do add row is **Obsidian 库…** under **还能加上**; a card's line is **Wey Gu，08/29 到期**, not
  **Wey Gu 的银行卡，…**; the quota line is **留了 10% 回你的消息**, and Look and sound's menu-bar line is **有事要你定的时候，旁边有个小点。**.
- **The setup steps stay short.** The Mem account step, the missing tool and the unseen app are one
  clause each; the sign-up link and Copy carry the how.
- **A connected Mem says where it lives (D691, D697).** The done line is **已连上 Nowledge Mem Cloud
  / Connected to Nowledge Mem Cloud** for a cloud Mem, the server's host for the person's own
  server, **已连上，在 {home} 上** for a local app, and **已连上 / Connected** when no `where` is
  known — never a guessed home. The nmem step's fact follows the same rule.
- **The 拿不定 row is one phrase at 390 (D697).** Its title is **{n} 处 Nowledge Mem 拿不定 /
  {n} things Nowledge Mem can't settle** (number first); the shared `act-under` puts **看看 / Look**
  under the words at a phone's width, so the title never breaks mid-phrase, and en keeps
  **Nowledge Mem** whole.

Left, with reasons: the two count links on To-do sources (D357 made both counts links); the
Accounts fault said in the head and on the row (D475's shape); About's top **更新** and a computer
row's **更新** (two scopes); the web pane's **关闭** under **‹ 设置** (two exits); the look preview's
stray **详情 ›** (out in Batch E); the Pebble swatch strip on the Mac (Batch E's preview); Where it
runs' worker cards without **待命**; the Mem note's accent pebble (D295's `PebbleTile`, not a status
dot) and the own-number **即将推出** (now one quiet row, Batch E). Each wants its own structural
decision.

Tests: web `settings-pass-276.test.ts` (9), `mem-setup-d664.test.ts` (a case each for cloud, the
person's own server, local and no `where`), `mem-check`, `mem-remote-277`, `d469`, `setfind`,
`settings-r6`; Mac `setpass_test.go` (5), `TestMemSetupNamesWhereMemLives`, `todos_test.go`; the
review set 78 pass / 0 fail, the earlier settings set 287 / 0, `internal/views` touched set. Shots:
`.shots/setpass/{before,after}` and the critique.

## Every pane, calm (D707, 2026-11-30)

The standing ask once more, after D697 and D702: every pane shot on both clients (web 390 and
1180, Mac 1150, zh and en, light; dark in the final set), against the author's real shape
(`demo-settings-real.ts DEMO_PARTNERS=1 DEMO_NEEDS=1 DEMO_USAGE=1`), and ranked in
`.shots/setcalm/critique.md`. D697 had fixed most of the pane grammar; this pass removed the last
places where one act was said twice, a page had two exits, a card had a state-shaped hole, or a
note repeated its cards. Five changes, shared pieces only:

- **关于 / About and 你的设备 / Your devices: the update offer is one calm card.** Two computers
  behind the same way are one line naming both — **MacBook Pro M3、MacBook Air 上的 Ducter 要在
  那台 Mac 上各更新一次。 / On each Mac, update Ducter once: MacBook Pro M3, MacBook Air.** —
  never the same sentence twice with a different name; the order line reads before the exceptions on
  both clients (the Mac had it after them). The offer card is the state, the order and the one
  **更新 / Update**; each remote computer's version row still carries its own why and the one line
  to run (D690). The fixture's second worker is a MacBook Air, not the Linux haswell under a Mac's
  name, so the sentence is true of both computers it names. The hero's state and the card's section
  title keep their two scopes, and the installer line stays under each row.
- **A pushed Settings page has one exit.** On the web the sheet's **关闭 / Close** is no longer
  drawn at the foot of a pushed pane; its **‹ 设置** is the way back. The list keeps it, where a
  wide sheet has no back row. (Mac: the rail is the way back; nothing changed.)
- **An idle computer for tasks says its state.** (Its word is now **醒着 / Awake** with its dot, D802.) **待命 / Ready** under **帮你做事 / Does tasks
  for you**, on Overview's and Where it runs' cards on both clients — the same word as its row in
  Your devices and its chip; no card ends in empty paper under its role.
- **Two notes stop repeating.** Plugins' 外观 / Looks note drops **不读你的任何东西** (every look
  card already says **只改外观，不读任何东西 / Changes only the look; reads nothing**); the
  partners note is one clause pair (**每个伙伴的对话是分开的；设备、账号和任务大家一起用。 / Each
  partner's conversation is private; devices, accounts and tasks are shared.**), not three lines
  at 390 in English.
- **One left edge inside every card.** A card's left-aligned clay action starts its face on the
  card's text column: `textRow` was pulling a clay button left by a text button's padding, so the
  About offer's **更新** began 12 pt left of its title (and the device update card's **更新/重启**
  and the laptop's **合上之前搬走** did too). The shared **`actionRow`** places clay actions with
  no pull; `textRow` stays for text buttons, whose words are their edge. The web's clay faces were
  already on the column; a leading **text** button (the imports consent's lone **先不 / Not now**)
  had its words 12 px right of it, so one scoped rule pulls its hover padding into the row. The
  Mac test holds the face to the text column within 1 pt at 1000, 1150 and 1400, zh and en; the web
  Chrome probe at 390 and 1180 holds the update card's face, a card's clay face and a leading text
  button's words.

Left, with reasons in `critique.md`: the update hero and the card's section title both say the
update is ready; the two identical installer commands (D690's per-row action); To-do sources' two
count links (D357 made both links, and separating them needs a new control); Accounts' fault in the
head and on its row (D475's shape); Memory's head when the glance hasn't arrived (D697's fuller
line needs it, and claiming "nothing kept" early would be false); the look row's state plus the
choice mark and the preview's **详情 ›**; Pebble's own card line above its **自带** tag;
Agent messaging's four statements of the mutual channel; the Devices stage's sky; and the web
Overview's list of all panes (the web's only navigation, the Mac's rail's twin). Docs are
unchanged: `docs/plugins.md` quotes the look card's trust line, which did not change; the
partners note and the grouped exception are not quoted there. Shots:
`.shots/setcalm/{before,after}/` and `after/crops/` (2×).

## Every pane on the Mac, said once (D719, 2026-11-30)

The standing ask on the native Mac app alone (the web had its own pass in parallel): every pane
shot headless from the real-shape demo core (`demo-settings-real.ts DEMO_PARTNERS=1 DEMO_NEEDS=1
DEMO_USAGE=1`) at 1000, 1180 and 1400, zh and en, light and dark, with true 2x crops of the
titlebar corners and each pane's first card (`TestSetPolishMacShots`). The ranked critique is
`.shots/setpolish-mac/critique.md`; before and after in `.shots/setpolish-mac/{before,after}/`.

**Who is here.** H scrolling Chat apps to find the one app they use; C opening Passwords & cards to
check what is kept; F opening Notifications for the first time. *Before:* four identical cards that
each said 还没连上, a sentence said twice in one card, the partner suddenly speaking of itself as
"Ducter". *After:* 顺滑 (the pane reads top to bottom once) and 放心 (every line is said once, in
one voice).

| # | Where | Found | Now |
|---|---|---|---|
| 1 | 聊天软件 / Chat apps | Each app never set up was a card of its own: its mark, **还没连上**, 设置, and its trust line as a foot; four such cards were most of the pane | One group **还能连上 / You can also connect** under the apps in use (**可以连上这些 / You can connect these** when none is in use; the web's name, D720): a row each (the app's mark, its name, its trust line, **设置 / Set up** at the right edge). Set up opens that app's own card with its steps, which then says how it connects (WeChat's **用微信自己的 ClawBot 连**) |
| 2 | 密码和银行卡 › 密钥 / Keys | **让任务向你要密钥**'s words on the card's edge, the key names 52 pt in on the text column: two left edges in one card | The switch row is a `tileRow` with no tile: its words on the text column with the key names |
| 3 | 密码和银行卡 › 你的资料 | The group note **…只用来填表。** and the row's **也替你存着住址，只用来填。** | The row only adds what else is kept: **还存着住址。/ Also kept: Home address.** |
| 4 | 密码和银行卡, en | A card's line **Wey Gu's card, expires 08/29** while zh says **Wey Gu，08/29 到期** (D697) | **Wey Gu, expires 08/29** |
| 5 | 通知 / Notifications | Quiet hours said three times: the head, the preview's **23:00 到 08:00 不响，到点一起告诉你。** and the switch row's **这段时间里不发通知，结束时一起告诉你。** | With quiet hours on, the row has no line (the live preview above says the hours and what happens after); off, the row says what it would do |
| 6 | 导入 / Import, nothing brought in | **在这台电脑上读，用的是这台电脑上的 app 和命令。** under the head, about a reader nobody has | The note shows once something has been brought in; empty, the card says where things come from and the way there |
| 7 | 关于 / About › 自动更新 | **「Macbook Pro M3、MacBook Air」不自动更新。**; en **MacBook Air don't auto-update.** for one computer | **Macbook Pro M3、MacBook Air 不自动更新。**; en **… don't update themselves.** / **MacBook Air doesn't update itself.** |
| 8 | 和你的其他 agent 通信 / Agent messaging | Another home receiving was one bold sentence over two lines with no line under it | A title **我的消息在 {home} 上收 / My messages go to {home}** and its line **这台不用再收。/ This computer doesn't need to.** (Batch D: the partner's own voice) |
| 9 | 记忆 / Memory | Under **我知道的关于你 / What I know about you**, **Ducter 从你说过的话…那里知道的。** (the partner in the third person) | **来自你说过的话、你别的 AI 和 Nowledge Mem。/ From what you said, your other AI tools and Nowledge Mem.** (D501) |
| 10 | 插件 / Plugins, en at 1400 | The Pages ghost card's **A page someone made** cut to **A page someone m…** in a four-across card | **Someone's page** |

Held: the rows' grammar (D273), the update hero and its section title (D707's two scopes), the
Look card's swatch strip and **正在用** with its check (Batch E: the conversation preview, the
accent ring and the word alone), To-do sources' two count links (D357), Accounts' fault in the head
and on the row (D475), the usage tray (D591's sunken tray; moved to 伙伴 by D754), the own-number
card's one quiet row (Batch E). Left, ranked in the critique: the Partner pane's
length (nine groups; it wants a structural decision about what folds), the installer command said
under each Mac in About (D690), Agent messaging's picture and its foot saying the channel twice.

Tests: `setpolish_mac_test.go` (8: one card for resting chat apps, the keys' one edge, the details
and quiet hours said once, the empty Import, the plain auto-update names, the short elsewhere
title, Memory's one voice); `wechat_test.go` and `bridge_test.go` follow the new words. Shots:
`.shots/setpolish-mac/{before,after}/` and `crops/` (2x).

## The web, calm (D720, setpolish-web, 2026-11-30)

Every web pane shot at 390 and 1180, zh and en, light and dark, against the author's real shape
and a fresh home (`demo-first.ts`), ranked in `.shots/setpolish-web/critique.md`, in parallel with
the Mac's pass above; where the two named one thing differently, both now use one name (below).
What changed, as rules:

- **What was never set up is a row, not a card.** Chat apps' apps never connected are rows of one
  group under **还能连上 / You can also connect** (none connected yet: **可以连上这些 / You can connect
  these**): its mark, its name, its one trust line under the name, **设置**, the same rows as the
  Mac's; pressed, one opens as its own card where its row was. iMessage, not on, is that group's
  last row (**在 Mac 上的 Ducter 里设置**). Supersedes D365's resting card on the web.
- **A choice most people never make waits behind its state.** A to-do source's filter is one
  `OpenRow`, **我看哪些 / What I look at**, its state the scope (**所有仓库**, **整个库**, a repository,
  **{n} 个仓库**, a folder, a tag); it opens D348's fields in place.
- **The lede and the preview are not repeated by the rows.** Notifications' two switches, on, are
  their titles alone.
- **One left edge, one choice column per card.** `Toggle col` puts a switch's words on the mark
  column of the rows around it (Passwords & cards' keys); `choice-col` gives a card's choice tracks
  one width (This computer), as To-do sources' two already had (D618).
- **Coming soon is named.** On a server home, calls from your own number are one quiet row: its
  clay, the title, and **即将推出 / Coming soon** as the quiet second line, not a squeezed foot and
  not a second row.
- **A name stays whole.** In a Chinese line, Nowledge Mem, Claude Code, Hetzner Server, Ada's
  MacBook Air never break at their spaces (`keepNames`, through `keepClauses` and `GRow`'s title;
  the Settings list's lines too).
- **A bold sentence is a title and a line.** Agent messaging received elsewhere: **{name} 的消息在
  {home} 上收** over **这台不用再收。**, the same words on the Mac.
- Small: an importer's art fits its stage in a phone's two-column grid; the auto-update line names
  the computers that don't update themselves without 「」.

Left, with reasons in the critique: the update head and card title (D707), Partner's ten groups
(D322's story) and its quota said twice, To-do's two count links (D357), Memory's 3 setup steps
against Agent messaging's 5 (D664), the 拿不定 pebble (D295) and the plugins filter's width. Tests:
`apps/web/test/settings-setpolish-web.test.ts` (names whole, said once, the chat runs, the scope
state, the coming-soon row, the elsewhere row, and a Chrome probe of the keys switch's edge and the
shared choice column at 390 and 1180). Shots: `.shots/setpolish-web/{before,after}/`,
`after/crops/` (2×).

## Batch A: the place — Overview lists the panes, and from 1000 the web is the Mac's rail (D754)

The 2026-12-01 review's ranks 1 and 4 (its "The five a person feels most" 1 and 5), built on both
clients. Shots: `.shots/settings-place/` (before and after; web 390/1180/1400, Mac 1000/1180/1400,
zh and en, light and dark).

- **Overview is what needs you, then the panes.** The web's brief is the partner's line and the
  needs; below 1000 the fact lines (运行在 / 想事情用 / 能看的 / 记得 / 也能找我) are not drawn — the
  panes' list right under the brief says them — and the devices and accounts maps and the usage tray
  moved out: the devices and accounts live on their own panes (你的设备 / Your devices, 账号 /
  Accounts), the usage tray on 伙伴 (below). The first pane row (伙伴) is within the first screen at
  390. The Mac's 概览 keeps the brief with the needs first and the facts as its body, each line the
  link to its pane (the rail is not a second copy); nothing else is drawn above the partner's last
  word.
- **From 1000 the web is a page with the Mac's rail**, not a phone sheet over a dimmed app: the
  frame is the whole window, square, with no grab and no scrim (the conversation behind it is not
  dimmed — Settings is a place, the Mac's RouteSettings), the left rail is 264 wide in the Mac's
  order (概览 first: the list is the Overview and its tab is the way back; then 伙伴, 记忆, Agent 通信,
  通知, 账号, 待办来源, 导入, 聊天软件, 密码和银行卡, 这台电脑, 插件, 你的设备), each tab 56 tall with the
  clay at 40 and the chosen one standing on the sliding knob; 找设置 sits at the rail's head and the
  version at its foot, as on the Mac. The pane keeps the Mac's 820 measure; the rail is the way back
  (a pushed page keeps its title, not its ‹ 设置 row; the sheet's own 关闭 is gone). The pane's
  scrollbar is styled from tokens — `scrollbar-color: var(--line-2) transparent` and a 10-wide thumb
  in `--line-2` on a `--bg` edge (Firefox and WebKit), never the browser's grey. Below 1000 the sheet
  stays: full-height under 700, the 640 form sheet from 700 (D644 amendment). The phone list's order
  follows the Mac's too: one `SECTIONS` table feeds the list and the rail (web `set-sections.ts`);
  the Mac's `settingsTabs` is the source order (setfind.test.ts holds the two together).
- **The usage tray lives under 伙伴's 想事情用 / What it thinks with** (web `usage-week.tsx` on the
  Partner page after `ThinksSection`; Mac `usageWeek` after `thinksGroup`), each share said in words —
  **Claude Code 占 62% / Claude Code took 62%** — never a bare `Claude Code 62%`, which beside
  Partner's **额度还剩 n% / n% left** read as quota left. The rest of the tray (the three tasks that
  used most, 更多 / More, 按模型 / By model, 你开的 / 我开的) is unchanged, and `usage.why` on the limit
  card keeps its own words.
- **Shared control (D161):** the web's rail tab `RailTab` (`controls.tsx`) with `railTab`
  (`settings.go`) on the Mac; the ui.md table row names both. The web rail's bars carry the states the
  list carried (devices' updates, Memory's Nowledge Mem update) as badges.

## Batch B: 伙伴 is three tiers — the partner, one card each for thinks and does, then 更多 for the
## agent-only rows (D759)

The 2026-12-01 review's rank 2 ("Partner is a pane of machinery, ten groups long"), built on both
clients. Shots: `.shots/settings-partner/` (web 390 and 1180, Mac 1180, zh and en, light and dark;
a fresh home with no agent, and the author's heavy home; 更多's rules and 要不要先问 open, the web's
trust view in `-more-trust`).

- **Three tiers.** Top, everyone: the partner (face, name, Rename, the one line), 伙伴们 (with
  several partners; with one it stays the last group, D500), and 回你用的语言 / Replies in (the
  怎么说话 card with the person's languages). **Thinks and does**: one card each — **想事情用 /
  What it thinks with** and **做事的 / Who does the tasks** — collapsed to its state line
  (**用 {agent} 的 {model} 想事情 / Thinks with {model} in {agent}**; **现在每个任务都由 {agent} 来做。 /
  Every task goes to {agent} for now.** or **每个任务我挑最合适、额度最够的那个。/ For each task I pick
  the best fit with the most limit left.**), the row itself the act: tapping the row opens the
  card in place (the model, the effort, the other agents; the per-agent rows with their switches).
  An agent's switch here is every computer's; a computer's own is in its card, and the row says where
  when the agent works on some only (D1218).
  The week's usage tray stays under the thinks card (D754). **更多 / More**: the rows for a home
  with AI agents of its own, one `OpenRow` / `openRow` each, opening in place — **做事的规则 /
  Task rules** (the person's rules, the built-in defaults, the way to add one), **新任务默认 /
  New tasks start** (its rows; the row is drawn only when there is a choice), **额度用完的时候 /
  When a limit runs out**, **你的 AI agent 留下的记录 / What your AI agents keep** (its switch and
  the hidden agents and folders), **要不要先问 / On my own, or ask you first** (the two lists and
  不用问我的), and **你自己用的 agent 也能把事交给我 / Your own agents can hand me work too** (one
  quiet row to 和你的其他 agent 通信). 更多 is hidden until an agent is signed in: a fresh home
  meets none of it (the review's "things with no subject"). 再添一个 AI agent stays a group of its
  own, after 更多.
- **The quota is said once, on 做事的's row.** The thinks card says only the model: its state
  line and its opened rows carry no allowance (额度还剩 / 留了 10% 回你的消息 / 恢复了 moved out,
  including the other agents' lines in 换一个's list). Each ready agent's allowance sits once on
  做事的's collapsed line, its name on it (**Codex：额度还剩 64%… / Codex: 64% of the limit
  left…**); the opened rows say the billing (按用量付费 / paid per use) and 想事情也用它, never the
  allowance again. The D449 free-key budget stays a thinks fact.
- **伙伴们's rows are one normal row each.** Its stone, its name, one quiet second line (what it
  thinks with, else **想事情跟 {default} 一样 / Same as {default}**), and **正在聊 /
  Talking now** (when it is) with the row's chevron at its trailing edge. There is no 换到 and no
  **修改 / Change** button on a line of its own, and no blank band under the row: **the whole row
  opens its edit** (the shared row-is-the-act control: `RowAct` on the web, `actRow` on the Mac,
  in ui.md's table). **默认 / Default** is folded into that quiet second line; the full **新伙伴
  默认的样子 / What new partners get by default** is said in the opened edit, never as a line or
  tag of its own.
- **更多 has one left edge.** A row with no art starts on the card's text edge (the Mac's bare
  `openRowOn` / `tileRowBare`, the web's no-tile rows); a row with art keeps the art column. Inside
  an opened row the note and the two lists start on the row title's edge — never indented further
  and never at the card's edge (on the Mac the note 「评审想直接发，跟我说一声就行。」 had sat at the
  card's edge). 要不要先问's heading keeps its ink; both lists use the shared quiet check (as
  自己就做), never the needs colour.
- **The instructing notes are out.** 新任务默认's 谁来做, still automatic, says only **自动 /
  Automatic** (`newtasks.who.auto` deleted from both tables); 做事的规则's note under the heading
  is gone with it. 要不要先问's card needs no "点它的「修改」" — the structure says it (D752 already
  said the outcome under the card).
- **Tests:** web `settings-partner-tiers.test.ts` (the tiers in order, 更多 as one OpenRow group
  hidden without an agent, the quota once on 做事的's row, the instructing notes gone, 伙伴们's
  one row that opens its edit, 更多's one left edge, 先问你's quiet glyph) and
  `settings-partner-geometry.test.ts` (rendered at 390 and 1180: every partner row is one normal
  row; More's no-art row, note and both list headings share one x), with the review's web tests
  (settings-pass-276, d469, the #340 languages tests) and the Mac's partner suites
  (`partners_d309`, `partners_d536` shots, `brainmodels`) held; Mac
  `settings_partner_tiers_test.go` (the thinks card's own code draws no allowance; 更多 hidden for
  a fresh home and present with an agent; the same geometry at 1180; 先问你's quiet glyph). The
  partner-tool words are untouched: no persona or tool string moved, so no eval (D175).

## Batch E: plugins, look, import, and the craft list (2026-12-01 review, ranks 6, 9, 10)

The review's ranks 6, 9 and 10, built on both clients. Shots: `.shots/settings-craft/` (web 390 and
1180, Mac 1180, zh and en, light and dark).

- **Plugins' looks are real previews, and the chosen one is not green.** A look's card draws the
  same conversation as the Look pane's stage (the partner's clay stone from the shared art, the
  person's line, the partner's reply, what it noted) in that look's tokens. The miniature is inset
  evenly on all four sides (`S3`) and centred, so it is whole and never cropped; both clients use
  the same proportions. The look in use wears the shared selected ring in `accent` and the word
  **正在用 / In use** once; the done green and the second check are gone. In each card the title, its
  one line, **正在用 / In use** and the **预览 / 安装** row share the words column's left edge; a
  text button keeps its hit area while its words align with the title. A Look row in use is the
  check alone (no **正在用** beside it), and **更多外观 / More looks** at the end of Look opens
  Plugins' shelf — choosing a look stays in Look.
- **Import lists its importers itself.** The same rows Plugins shows (the app's mark, name, the
  fact, the trust tag) are on Import, each with **安装 / Install**, opening the same shared consent
  sheet (`ImportSheet` in `imports.tsx`, rendered by both panes). An app not on this computer is a
  quiet row saying **这台电脑上还没有它 / Not on this computer yet** and offers no install; the head's
  count of installable importers counts only those that would bring something.
- **Chat apps rest short.** A never-set-up app's row says where to find the partner
  (**在 Telegram 里找我 / Find me in Telegram**, **在钉钉里找我 / Find me in DingTalk**); its privacy
  sentence moved to the setup's first step, where the person is deciding.
- **Accounts group by service.** A row's title is the account (**weyl@example.com**) and the service
  is its mark, so two Gmail addresses never read **Gmail** twice. The unbuilt own-number act is one
  quiet row — its clay, the title **用你自己的号码打 / Call from your own number**, and **即将推出 /
  Coming soon** as the quiet second line — with no second row repeating the title; Jira's
  coming-soon line is out.
- **The craft list.** A sign-in carries no password mask (the secret is never shown) and a key has
  no constant **已存 / kept** column (its state speaks only when it differs); an empty use history
  is the group's note under its title, not a card with an empty tile. A row without a tile loses
  the tile column at 480 and under (web). A pane's head has one left edge: the lede, its note and
  **怎么做到的 / How it works** all start on the lede's text column, past the face. The Mac's
  To-do sources fold their filters behind D720's **我看哪些 / What I look at** `OpenRow`, and the
  pane's head says what is asked (**GitHub 有 PR 等你 review**) while the card says the open
  count once.

## Done where it is asked; every way over lands on its row (D773)

The author, 2026-12-01: Overview said a Nowledge Mem plugin had a newer version; its button opened
Memory at the top, and the row with **更新** was at the very bottom. The person had already said
"update" once.

- **Who and what they feel.** The heavy developer with a plugin a version behind on the home or a
  worker; the consumer and the fresh user who meet the line on Overview and have never opened
  Memory. Before: the flow broke where they acted (a jump, the need said again, no button, a
  scroll). After: one place, one act, the same ask that says what changes and where, then the
  partner saying it took.
- **In place on Overview.** A plugin need's button is the row's own **更新 / Update**. Tapped,
  the Memory row's ask (D466) opens under the sentence as a card; its **更新** sends the update, the
  button reads **更新中… / Updating…**, and when the home's check says it took the need goes and
  the partner's word after a change is said there: **已更新到 {v}，重开 {agent} 就用上了 /
  Updated to {v}; start {agent} again to use it**. A refusal says why under the line; a stuck one
  says **这次没更新成，可以再试一次** and **更新** stays. (Mac `needFix`, `homeMempUnder`,
  `homeMempSaid`, `memAskBlockOn`; web `NeedLine`, `homeMempSaid`, `.sb-ask`, `.sb-why`.)
- **Memory leads with it while it is pending.** The head says the sentence alone (one button per
  act); the plugin's row leads the Nowledge Mem group and the group leads the page, as an
  unfinished setup does, so **更新** is in the first screen (Mac `memPluginPending`, web the same).
- **One landing (`landOn`).** Every link that opens another pane for one row uses the find's
  landing (D663): the row whose title the pane draws is scrolled to the centre, tinted on the
  find's curve for 2.2 s, its control focused; reduced motion: no scroll animation. Checked and
  wired: Overview's unreachable source (its card on Accounts), Overview's Nowledge Mem needs (the
  setup group on Memory or Agent messaging), a file card's **去设置 / 去登录** for Nowledge Mem (the
  files switch when it is off, else the setup group), Agent messaging's **去「记忆」**, a plugin's
  **在导入里看** and the Mac's **带进来** (the importer's row), and ⌘K's and 找设置's found
  settings. Opened at the top on purpose (a pane as a whole, no one row): Overview's fact lines,
  **你的其他 agent 也通过它找到我**'s way to Agent messaging, Import's way to Plugins, a helper's
  row to Agent messaging, a recalled memory's line to Memory (D617 opens its row itself), and the
  Partner sign-in need (its fix is the pane's top). Mac `views/setfind.go`, web `set-land.ts` and
  `SetLanding`.
- Shots: `.shots/mem-update-flow/mac/` (1150) and `web/` (1280, 390), zh and en, light and dark:
  the Overview before, the ask, updating, done, Memory pending, Accounts landed.

## D697's leftovers, decided (D801, settings-pass-150)

Four things D697 and D707 left "for a structural decision", each decided from who is in the moment.

- **To-do sources: one count, one door.** *Who:* the developer opening the GitHub card to set how
  new issues are taken, and the vault user with three open to-dos. Before, the card's row read
  **558 个没做完 › 1 个 PR 等你 review ›** (with **2 个在做** between them when tasks were taken): two
  links touching, two chevrons, and the review said a second time under a head that had just said
  **GitHub 有 PR 等你 review；想先看哪条，说一声就行。** Now the row is the open count alone, a link to
  the source's to-dos on Tasks (D357); the PRs waiting are the head's sentence, and Tasks' own source
  row (**{n} 个 PR 等你 review** with its button) and the review chip are where they are acted on;
  what is being done is on Tasks. No new control: the count is the one door. (Mac `todoSourceGroup`;
  web `CountLink`, `countWord`.)
- **Accounts: the fault said once, on its row.** *Who:* anyone whose OOMOL went quiet, usually
  arriving from Overview's **查看**, which lands on the source's row (D773). The pane's head said
  **OOMOL 连不上了，它连着的账号我先看不到。** and the row under it said **连不上** with **再试一次**: the
  same fault twice, a hand's width apart. The row is the one place: the thing that failed, its fix,
  and the landing all meet there, and every line stands alone when the landing scrolls past the
  head. So the row says **连不上了，它连着的账号先看不到 / Can't reach it; its accounts are out of
  sight for now** with **再试一次**, its accounts' rows stay quiet and faded (D475), and the head says
  nothing while a source is down (never a count it can't keep, D475). Overview still lists the need
  with its way there. (Mac `paneSpeaks` drops Accounts' needs, `sourceStatus`; web `PaneSays`,
  `status`.)
- **About: the two 更新 were already one.** Batch C made a computer the hero's one **更新** covers
  say its version only (`covered`), and a computer it can't reach says **有新版本** and why, with
  the shared installer line; a row's own **更新** shows only when no card offers the update, and a
  failed one says **再试一次**. The shots over the real demo (Ducter 0.0.94 out, two Macs that must
  update by hand) show one **更新** on About and none on Your devices' rows on the web.
- **The web: one exit at every width.** D707 hid the sheet's **关闭** under a pushed pane; the
  phone's list still had **‹ 对话** at its head and **关闭** under its last row. It is gone from
  Settings everywhere; a swipe down, the scrim and Escape still close the sheet (`app.css`,
  `.settings-sheet .sheet > .sheet-close`).
- **Agent messaging on a Local Bridge: what turning it off reaches, in Mem's word.** The switch's
  note said **断开只停这台电脑，你别的电脑和服务器上的信箱都还在。** That held for nmem 0.10.126, whose
  revoke clears this device's Context; on 0.10.127 the connection list is the server's own inventory
  and the revoke ends this computer's connection on the server (research/private/259 §5.8). It also
  named a mailbox, a word the glossary keeps off this pane, and a **断开** the pane doesn't show (its
  control is the switch). Core now passes Mem's word as the view's `revoke` (`server` from a
  `server_connection` list, `device` from `this_device_context`, nothing before a list is read), and
  the note follows it: **用的是你选的「{place}」。关掉后，Nowledge Mem 不再给这台电脑传话；别的电脑照常。 /
  Using your picked place “{place}”. Turn it off and Nowledge Mem stops passing messages to this
  computer; your other computers carry on.**, **用的是你选的「{place}」。关掉只停这台电脑；Nowledge Mem 和
  别的电脑照常。 / … Turning it off stops only this computer; Nowledge Mem and your other computers carry on.**,
  or the place alone (**用的是你选的「{place}」。**). (Mac `peersOnNote`; web `peersOnNote`.) **Nowledge
  Mem**, not 你的服务器: the server's own name broke as 服务 / 器 at 390, and the glossary's product name
  is the thing that passes the messages.
- **Found on the way:** at 390 a to-do source's two choice tracks were pulled to the card's left edge
  (the phone rule for rows with a tile column), so the chosen pill sat flush left with a 16 inset on
  the right; a to-do source's rows have no tile column, so the track now spans the card's inset on
  both sides (`app.css`, settings-pass-150).

Shots: `.shots/settings-pass-150/{before,after}/` (web 390 and 1000, Mac 1000 and 1400, 2x, zh and
en, light and dark, with a 2x crop of each changed row), from `apps/web/shot-settings-pass-150.ts`
and `TestSettingsPass150Shots` over `demo-settings-real.ts DEMO_NEEDS=1` and `demo-memory.ts
DEMO_MEM=local_on|local_on127`. Tests: Mac `settings_pass150_test.go` (3), `todos_test.go`; web
`todos-count.test.ts`, `settings-390.test.ts`; core `bridge-link-284-local.test.ts` (the revoke's
word). Not reviewed by the author; not in the iOS Simulator.

## Where it runs and Look, the structural calls (D802, settings-pass-151)

The two leftovers D697, D707 and D801 named as structural, decided and built on both clients. Shots:
`.shots/settings-pass-151/{before,after}/` (Mac 1000 and 1400 against the real-shape demo core and
`TestSettingsPass151StateShots`' fixtures: four computers in their states, Pebble beside Midnight,
a look that can't be worn; web 390 and 1000; zh and en, light and dark, 2x crops).

- **A computer's card says its state in the glossary's words.** Under the role (**帮你做事**), the
  line is the computer's state exactly as its row in Your devices says it (`listWord`): **醒着 /
  Awake**, **在做 2 个任务 / Doing 2 tasks**, **睡着了 / Asleep**, **连不上 / Can't reach**, **在更新 /
  Updating**, drawn as the sheet's state word with its dot (D291), awake in the done ink. The role
  never turns into the state (no red **这会儿连不上**); the home's card adds nothing while awake and
  idle; a phone's last seen stays a plain line. Your devices' list says **醒着 / Awake** where it
  said **待命 / Ready**, on both clients. The web has no place cards (its Where it runs is Your
  devices), so there the word is the change.
- **A look is shown one way.** Look's looks are tiles (`lookTiles` / `LookTiles`): each the look's own
  window in miniature, the name under it, the one in use ringed in accent, nothing else saying it
  (the head names it). Pebble first, the way back in one tap (spoken **换回 Pebble / Back to
  Pebble** while another look is worn); a look not yet agreed to opens its consent card under the
  tiles; one that can't be worn is grey by colour with its why. Plugins' cards draw the same
  window larger with its words; the web's two share one paper (`miniVars`). The swatch strip, the
  trailing check and **正在用** on Look are gone. The look preview's **详情 ›** was already gone.

Walked: both themes, zh and en at real lengths (**Midnight** / **午夜**, **它需要更新的 Ducter** under a
tile), Mac 1000 and 1400, web 390 and 1000 (the tiles two to a row under 480), keyboard (the tiles
are one radio group: Tab reaches the chosen one, arrows move, Enter or Space wears; the focus is the
ring at half strength), reduced motion (no lift or sink; colours still change).

## 说一声就改 / Change a setting by saying it (D815)

「别半夜吵我」, 「换成深色」, 「把 agent 通信关了」, 「发现什么别主动说了」 said in the conversation. Find a setting
(D663) already promised **跟我说想改什么，我来改。**; until now the partner could only keep rules, Without
asking, what it thinks with, New tasks start and projects, and for every other row it gave directions.

- **Who and what they feel.** F most: they should never learn where a setting lives. C ("will it bother
  me at night?") says it the way they'd say it to a person. H says it mid-flow instead of opening a pane.
  Before: a menu path in the partner's words, then three panes. After: it is changed, said back in one
  line, and one tap takes it back.
- **One verb, one index, one write.** The partner's `setting_change` reads Find a setting's index: the ids
  both clients' indexes share (web `setfind.ts`, Mac `setfind.go`), each said once in protocol
  `setting-talk.ts` as how talk changes it. A call with no id returns, as facts, each setting the home
  can set by talk (id, what it is, its value now, its values), the settings each device keeps, the
  settings another verb keeps (brain_switch, new_tasks, the partner tool, without_asking, rule_save,
  peer_rule) and the ids only Settings changes. The model picks by meaning; no code reads the person's
  words. A change goes through the settings store's own `set`, the write the panes' `settings_set` makes.
  Tests fail when either index gains an id the table doesn't say (core `setting-talk.test.ts`).
- **What changes at once:** notifications, quiet hours, 发现了就说 / When I notice something, its month
  budget, how long a question waits, memory, the hand-off when a limit runs out, updates at night, and
  Agent messaging off. A value outside the setting's own choices changes nothing.
- **The line under the reply** (the Noted line's look, D329/D444: `notedLine` / `proof noted-line`, SM in
  the muted ink, one quiet action), shown only until the person speaks again, then gone (Settings holds
  the rest): **改好了「免打扰」** with the value now apart and **撤销**; Undo puts the value back through the
  same write (`setting_undo`), no question asked (it is the undo), and the line reads **改回去了「免打扰」**.
  The partner's own words say what will now happen, in one line (D296's partner word); the line names
  the setting, so the words never carry a menu path.
- **D61's floor is a card.** A change that lets something in (Agent messaging on: other agents reach the
  partner) is never applied from words: the verb puts a card in the conversation, **让你的其他 agent 通过
  Nowledge Bridge 找到我？** with **打开 Agent 通信** and **先不要**, no default, and core applies it on the
  person's own Go. Without asking stays its own verb's (D495), which checks the person's words.
- **Each device's own (D866).** Light and dark (D302), the interface language, an opened
  task's density (D457) and reading replies aloud (D305) are kept by each device; protocol
  `DEVICE_VALUES` holds their values as both clients have them. The home never reaches in. The screen
  the words were said on (the client whose own `clientId` the message carries) changes through its own
  Settings write as the line arrives, once, and the line reads **这台改好了「界面语言」** with the value
  apart and **撤销**, which puts this screen's value back (**这台改回去了「界面语言」**). Anywhere else,
  after a reload, or for words from a chat app, the line offers it: **「界面语言」每台设备各自设** with
  **这台用英文** (one action per value), and reads **这台：English** once it is. A value a client doesn't keep
  opens Settings instead of a tap. Text size is not a setting: the partner says ⌘+ on the Mac, the
  browser's or phone's own elsewhere. The partner's word says what is true: this screen changed, or,
  from a chat app, nothing yet.
- **Never by talk.** Sign-ins, keys, cards, pairings, chat apps, connecting accounts and to-do sources,
  plugins and the device's own choices: the partner says so in one line and the line under it, **「Telegram」
  要你自己在设置里弄** with **在设置里打开**, opens the pane landed on that row (D663's jump, `jumpTo` /
  `setJump`).
- **Only the person's words.** The verb changes nothing in a turn the person didn't start with their own
  message: a task's report or another agent's message never changes their settings.
- Shared pieces: the Noted line's look on both clients (`set-said.tsx` `SetLine`, Mac `setsaid.go`
  `setLine`), `jumpTo` / `setJump`, `setPaper` / `SetAppearance`.
- Shots: `.shots/setting-by-talk/web/` (1180, 390 and 320, zh and en, light and dark; the line taken
  back; the look tapped) and `.shots/setting-by-talk/mac/` (1150, zh and en, light and dark: changed,
  taken back, the look and a chat app); `.shots/talk-device/{web,mac}/` (D866: 1180 and
  390, zh and en, light and dark; another device's lines, this screen changed, Undo).

## The settings sweep (D817, 2026-12-04)

Every pane on both clients, shot before and after (`.shots/settings-sweep/`), against the ducter-ui
checklist. What it settled:

- **A row's line may hold several facts, one per line.** `OpenRow` (web) and `openRowOn` (Mac) split
  the line on a newline; each fact is its own line, never joined (D291). 做事的's allowance uses it:
  one agent per line, each under its own name.
- **Two rows that read alike say their app** (`rowApp`): Accounts' rows are titled by the account, so
  when two of a source's rows share a title (one Slack workspace as Slack and as Slack bot; one
  address as mail and as calendar) each says its app as its line. A row whose title is its own says
  nothing more.
- **更多's rows say where they stand while closed:** 额度用完的时候 says **直接换别的 AI agent 接着做**
  or **等它恢复，再接着做**; 新任务默认 with nothing set says **每个任务我来挑**; 要不要先问 says
  **发出去、改不回来、登录和付钱的先问你**, and **你说过不用问的有 {n} 个** under it when there are some.
- **On a phone (≤480) a choice under an untiled row spans the words' column** inside the card (the
  general form of D801's to-do source fix), and the card's last line stands on the rows' edge. A
  state row's short quiet action stays beside its words at ≤520 (D443 drops only long buttons).
- **About on the Mac says a Mac once:** the hero leaves out a Mac the versions group's line to run
  names, as the web does.
- **Import says a fact:** an app not on this computer reads **这台电脑上还没有它 / Not on this computer
  yet**.

Left: the update hero's button above what it updates (Batch C's shape).

### Pass 2 (D818)

- **More's one order, both clients:** 做事的规则, 新任务默认, 额度用完的时候 (which agent does a task, in
  the order a task meets them), then 你的 AI agent 留下的记录, 要不要先问, and the way to Agent
  messaging. A test reads both clients' order.
- **An open row drops its closed-state line** (`OpenRow` / `openRow`): what opens says it. A line that
  names the row (Slack / Slack bot) or is said nowhere under it (做事的's allowance) stays (`keep`,
  `openRowKept`).
- **做事的规则 closed:** one rule per line, two at most; with three or more the second line says
  **还有 {n} 条 / {n} more**. 新任务默认's computer and agent are one per line.
- **做事的's head mark:** the partner's own figure when it picks among two or more agents; the agent's
  coin when one agent does every task.
- **Memory's 详情** has the text action's chevron; **the web Partner pane's title** carries the
  partner's figure as every pane's title carries its art; **the wide web pane** grows with its
  content instead of squeezing its cards to the window; **a version** (0.7.34) never breaks at its
  dot in iOS Safari: under keep-all WebKit breaks after **0.** whatever joins it, so a row's line
  draws each version as one nowrap piece (`Kept`), and a version is its own word (`keepNames`).

### Pass 3 (D826)

Shots `.shots/settings-3/{before,after}/{web,mac}` (`apps/web/shot-settings-3.ts`, Mac
`TestSettings3Shots`).

- **The one 更新 after what it updates.** About's hero (Mac) and Your devices' offer (web): the hero
  line, the steps with from → to, the order note, then 更新; then what it can't reach (the computers
  updated by hand, their line to run). Still one line and one button (Batch C).
- **D822's switch is findable** (`memtalk` in both indexes), and its zh line is short clauses so it
  never breaks inside a word: **每聊完一段，就把摘要存进你的 Nowledge Mem，聊天记录本身不存。有别人说的话、像有密钥的那段，整段留在这儿。**
- **An add row's why only while its list is empty** (Passwords & cards' sign-ins and cards, both
  clients, `afWhy`); the lede says the trust once.
- **A computer's name stays whole** in the night's updates line on the web (`keepNames`); Where it
  runs' two way rows both end with a stop; a line to copy (`CopyLine`) breaks only after a path's slash.

Left: a Chinese line can still break inside a word where the platform's segmenter splits it
(Notifications' lede at 390, `todo.md`).

## Another account (D820)

**Who:** H with two Claude subscriptions on one Mac; a consumer with two Codex plans. **Felt before:**
the task waits for a reset while the other subscription sits idle. **After:** nothing to set up beyond
one sign-in; the task carries on on the other account and says so once.

- **Partner › 做事的, opened:** after the agents' rows, one add row per agent that can keep another
  account here (Claude Code, Codex; on a plan): **另一个 {agent} 账号 / Another {agent} account**, the
  why said once, on the first (**一个账号的额度用完了，就换另一个接着做。**). A tap runs the agent's own
  sign-in in place (the shared sign-in card, `AgentRow`/`agentRow`); once signed in it is a row of its
  own after the agent's, each of the two rows' lines saying whose it is (its email; the person's own
  without one: **你自己登录的那个**), each with its own **用它做事** (keyed `agent@n`). The closed line
  keeps D817's one account per line, each named.
- **Your devices › the home › the agent's detail:** another account is a row of its own (the agent's
  name, its email on its own line, **可以用了**) with **移除 / Remove**, then the same offer.
- **One column under the agent:** on the agent's detail the offer stands on the agent row's geometry
  (`agentAddRow`, `AddRow flush`): its ＋ centres on the account row's coin and its title starts on
  that row's name, held within 1px by `TestSecondAccountOfferGeometry` and
  `second-account-geometry.test.ts`. **Left:** workers have no other accounts yet.

## 出口 / Exit on a computer's card (D840, issue #433)

Under **上网 / Browse**'s ⓘ, after **Signed-in sites** and **Straight to your Chrome**, on every
computer whose Browse is Ducter's own browser and on (a Linux home, a worker that browses with
Ducter's own browser): one block, all shared controls, one left edge, a hairline rule above it
(the `dev-web` column as the sites list's).

- **The choice:** a segmented **直接 / Direct** · **走代理 / Through a proxy** (Direct the default,
  as it was). Through a proxy, in order: **代理地址 / Proxy address** (the shared one-line field,
  `http`, `https` or `socks5`; a user name may ride in it, `http://me@proxy.example.com:8080`),
  a segmented **只走这些网站 / Only these sites** · **所有网站 / All sites**,
  and for **Only these sites** the words box **这些网站 / Sites** (one domain per line,
  `github.com`; subdomains count) with one line under it; for **All sites**, one line saying every
  site goes through it. Then one **保存 / Save**.
- **The password is never here.** When the address carries a user name, one small line: its
  password is kept (**它的密码已经存在密码和银行卡里。 / Its password is kept in Passwords & cards.**)
  or it needs one (**它要密码：在密码和银行卡里加上。**), with the quiet **打开密码和银行卡 /
  Open Passwords & cards** that opens that pane. The password itself is typed only in 密码和银行卡,
  where the group **代理的密码 / Proxy passwords** (Settings P2; was 出口的密码 / Exit passwords; after 密钥 / Keys) keeps one row per proxy
  (address, user name, last used) with add, edit (an empty password field keeps it) and Remove —
  the same forms as the other saved things, never showing a value.
- **Answers and states:** saved (**好了。 / Saved.**); a refusal in the failed ink with its own
  words (a socks5 proxy with a password — Chrome can't send it; a password written in the address;
  an empty or over-50 site list; a computer not connected; a Ducter too old there); while the
  browser runs, one quiet line **浏览器开着，下次打开时生效。 / The browser is open, so this applies
  the next time it opens.**; always one quiet line **这个设置只存在这台电脑上。 / This setting stays
  on this computer.** On a Mac (cua-driver starts that browser and takes no flags) the whole block
  is one line instead: **Mac 自己的浏览器以后支持出口。 / The Mac's own browser gets an Exit later.**
  Nothing shows while Browse works in the person's own Chrome, is off, or is installing.
- **How it is asked:** the block asks the home when it opens (`browser_exit`, at most once a
  minute as the sites list); the answer carries the computer's own setting (a worker's, from that
  worker), whether a password is kept, and whether its browser is running. A save sends
  `browser_exit` with the whole choice; the setting is written on that computer only (a worker's
  own Ducter writes its own file, through its socket).

Shots: `.shots/d840/{web,mac}` — zh and en, light and dark, web 390 and 1180, Mac 1000 and 1400:
direct, through a proxy with the recommended scope, all sites, saved, each refusal, the
next-time line, the Mac's one line, and Passwords & cards' Proxy passwords with one row and empty.

## Memory and Agent messaging, one more pass (mem-pane, 2026-12-05)

Every state a person meets, walked on the web at 390 and 1180 and the Mac at 1000 and 1400, zh and en,
light and dark (`apps/web/shot-mem-pane.ts`, `TestMemStateShots` with `DUCTER_SHOTS_WIDTHS`,
`DUCTER_SHOTS_TABS`, `DUCTER_SHOTS_SCALE`; `.shots/mem-pane/{before,after}`). No new object or name.

- **Install says its button's word:** the step's line said 点「装上」 beside **安装**; now 点「安装」.
- **The sign-in step said it three times:** its line opened with Mem being on the home (step 1's line)
  and then 还要登录 (the step's title), and under the field **这一步要一个 Nowledge Mem 账号（在 {home}
  上登录）** a third time. Now the line is only where in Mem the link is made; under the field **还没有
  Nowledge Mem 账号？ / No Nowledge Mem account yet?** with **去注册 Nowledge Mem**. A step still waiting
  its turn keeps **这一步要一个 Nowledge Mem 账号（在 {home} 上登录）**.
- **Mem's own update sits with the things to do:** **Nowledge Mem 有新版本 {v}** stood under eight rows,
  after the facts and the switches, with a primary **更新** while an agent plugin's **更新** near the top
  was secondary. It now follows the plugin rows the head names (D773), before 记在哪儿; a newer version
  is a choice, so its **更新** is secondary like theirs. **Needed** (Mem too old to work) keeps primary.
- **One right edge:** a row's and a group head's trailing quiet action (**查看 ›**, **每一步 ›**, **停用**)
  stood 10px in from where the switches, the dates and the foot's **详情 ›** end (web; D618's end-pad,
  extended from the foot to rows and heads). The Mac already ended them there.
- **Rules on the text edge:** **你的 AI 都照着做的** has nothing to draw, yet its rows and foot sat beside
  an empty tile column; now bare like the memory list (D589 #3), on both (Mac `settings.bareCol`).
- **Agent messaging doesn't claim what it hasn't seen:** with every agent's plugin still unread (each row
  **还不知道它有没有安装 Nowledge Mem 插件**) the head said they all had to install it first. Now
  **你的 agent 装没装 Nowledge Mem 插件，我还没看到；看到了就写在下面。** Once a row is read, the head is
  D470's as before. **say.peers.next** reads **你下次打开它** (whose next session), as its row does.
- **A long step button stays in the step** (web): **Get a connect link from Nowledge Mem** at 390 ran
  past the field's edge; it now wraps inside it.

Left, noted: a reply that didn't go (**发送失败**) has no way to send again from Agent messaging; the
Mac's remembered rows carry a chevron the web's don't; on a phone, rows without art drop the tile
column while plugin rows keep theirs (two text edges in Mem's group at 390).


## Chat apps, Notifications and Accounts, one more pass (settings-pass4, 2026-12-05)

Every state a person meets on the three panes, walked on the web at 390 and 1180 and the Mac at 1000 and
1400, zh and en, light and dark (`apps/web/shot-settings-pass4.ts`, 18 states from the demo cores;
the Mac's `TestD475Shots` against the same cores; `apps/web/demo-cnchats.ts` gained `DEMO_STATE=bad`:
Telegram's key refused, DingTalk unreachable, WeCom linked; `.shots/settings-pass4/{before,after}`,
the critique in `.shots/settings-pass4/CRITIQUE.md`). No new object or name: **以后再说 / Not now** is the
glossary's put-off verb.

- **Steps fold back.** An app's steps opened by **连上 / Connect** (was 设置 / Set up) had no way back but a reload. The setup's
  last line now has **以后再说 / Not now** (quiet) beside **连上**: the app rests in its row again. Hidden
  while connecting; a refused key keeps the steps open as before. On a phone the two share one line (an
  empty words column takes no room).
- **A key that stopped working asks only for the new key.** A Telegram bot whose key was refused
  showed the whole /newbot path and only **连上**, and its head said **重新贴一次就好** (a revoked key can't be
  pasted again). Now its steps are the two that get a new key (**在 BotFather 里发 /mybots，选这个机器人，再点
  API Token，拿到它现在的密钥。**, then the field) and the head **{app} 不认这个密钥了，在下面贴一个新的。/ {app}
  no longer takes this key. Paste a new one below.** Every app that was connected and stopped working
  keeps **断开 {app}** (asks in place) before **连上** in its last line: never a card whose only way out
  is a new key. Telegram's two new-key steps carry no trust line, so **Telegram 会存一份我们的聊天记录。**
  stays in that last line.
- **One more step is said once:** the head says **还差一步 / One more step**; the row under it says
  **连上你的账号 / Link your account**.
- **No "also" with nothing in use:** opening one app's steps no longer turns the resting group's head into
  **还能连上 / You can also connect**; it counts connected apps only (both clients).
- **The head names apps as a sentence does:** **Telegram 和微信 / Telegram and WeChat** (`andList` on the web,
  the Mac's shared `andList`), never **Telegram, WeChat**.
- **One left edge on a phone** across cards: a card with only its head and last line (an app that
  stopped working) puts that line on the card's inset, as its neighbours whose rows dropped the tile
  column do (Batch E). A card with tiled rows keeps its note under their words.
- **Quiet hours' pills share one line** (web): the generic `.pick` padding reached into them, so **23:00**
  stood 6px above **08:00** and the row grew.
- **Notifications says when once** (Mac): the switch's line repeated the lede (**有事要你定**); it now
  says only where: **发到这台 Mac 和你连上的手机上。/ Sent to this Mac and the phones you connected.**
- **Accounts says the trust promise once:** the empty pane said it in the head, again in the group's
  note, and the note's first clause again on the add row. The note is now only what it can read:
  **邮件、日历和 GitHub，我都能帮你看。/ Mail, calendar and GitHub: I can read them for you.**
- **The calls offer in the partner's voice:** **让我替你打电话 / Let me make calls for you** (was 让 Ducter).
- **No offer that can't work:** a source it can't reach no longer offers **在 OOMOL 里再连接一个**; its fix
  is the head's **再试一次**. On the web **我读到的内容会给你的 AI 账号看** stands apart from the card
  above it; the Mac's Tuwa card says **I turned these off for you on Tuwa** as the web does.

Left, noted: Slack's reinstall row is four lines (each a real step in Slack's own page); on the Mac the
zh list joiner keeps a space before a Chinese name (**Telegram 和 微信**, the shared `list.and`).

## The fifth pass (settings-pass5, D845, 2026-12-05)

Partner, Passwords & cards, To-do sources and Import, every state a person meets, walked on the web at
390 and 1000 and the Mac at 1000 and 1400, zh and en, light and dark (`apps/web/shot-settings-pass5.ts`,
13 states from the demo cores: a home with no AI agent, a first home, the author's heavy home with
partners and usage, More open, Passwords & cards empty and full, To-do sources empty, without gh,
the demo sources and the author's 558; Import empty and with importers whose apps are away; the Mac's
`TestD475Shots` against the same cores; `.shots/settings-pass5/{before,after}`). No new object or name.

- **Partner with no AI agent says what to do once.** The hero said there was none, the thinks card said
  so and **在下面登录一个，或者贴一个 API 密钥。**, and the add group's note said it a third time with the
  payoff. The thinks card's line now carries the payoff (**在下面登录一个，或者贴一个 API 密钥，我就能想事情、
  做事了。 / Sign one in below or paste an API key, and I can think and do tasks.**); the add group has no
  note while nothing can think (both clients).
- **The tasks card's title is a title:** **每个任务我挑最合适、额度最够的那个** and **现在每个任务都由 {agent}
  来做** lost the full stop that stood before their chevron (the thinks card's title never had one).
- **Proxy passwords says where once:** the note says the password stays here; the add row says what it is
  for: **代理问用户名和密码时，我替浏览器填上。 / When a proxy asks for a user name and password, I fill them
  in for the browser.**
- **Your details says "only for forms" once** (web): the row's other facts read **还存着住址。 / Also kept:
  address.**, as on the Mac; the group's note already says they are only for filling in.
- **To-do sources with nothing added says why to add one:** under **可以加上这些** the note was **还没有加上的。
  在下面挑一个。** (the head again). Now **加上一个，那里的待办就会出现在「任务」里。 / Add one, and its to-dos
  show up in Tasks.**
- **The vault row says what it adds:** **Obsidian 库…** stood alone under GitHub's two-line row; it now
  has **库里没勾掉的待办，按文件夹加上 / The unticked to-dos in a vault, added by its folder**.
- **The count stands at the head's right end** (web): **558 个没做完 ›** had a row of its own under the
  source's head, 4px off the text edge, on a hairline of its own. It now ends the head, as on the Mac;
  its words end on the card's right text edge, 44 tall.
- **One left edge under the lede** (web): **待办还是那个软件的，我只管做完。** sat on the page edge while
  Passwords & cards' and Import's line sat on the lede's text edge; it is a `lede-note` now.
- **Import says its card once:** with nothing brought in, the head said **还没从别的 app 带进来什么。** and
  the card under it **从别的 app 带进来**. The card's title is now the value: **把以前的对话带进来 / Bring
  your past conversations in**. **在这台电脑上读…** shows only once something was read (web, as the Mac).
- **No promise with nothing to choose:** over importers whose apps aren't on this computer (each row
  **这台电脑上还没有它**), **选了会先给你看它读什么、运行什么。** promised a choice none offered; it shows only
  when one can be installed (both clients).
- **The foot line matches its link:** **插件仓库在「插件」里。** sat beside **插件市场 ›**; it now asks
  **还有别的 app 要带进来？ / Another app to bring in?** with the same link.

Left, noted: the partner list's row for a partner whose agent isn't signed in reads **想事情用 Claude Code
还没登录** (the hero and the thinks card already say so); the details form's **怎么做到的 ›** sits between
the group's note and its card on a phone; the hero repeats the thinks card's model.

## The sixth pass (settings-pass6, D851, 2026-12-05)

Overview, Memory, Notifications, Chat apps, Look and sound / This computer (with Voice), Where it runs,
Your devices, Plugins, About and Find a setting, every state a person meets, walked on the web at 390 and
1000 and the Mac at 1000 and 1400 (Find at 1150×860), zh and en, light and dark
(`apps/web/shot-settings-pass6.ts`, 13 states from the demo cores: the author's home with its needs, a
first home, Find with hits and with none; the Mac's `TestD475Shots` and `TestSetFindShots` against
`demo-settings-real.ts` with `DEMO_NEEDS=1`; `.shots/settings-pass6/{before,after}`). No new object or name.

- **Why it can't be updated from here, said once, with its line.** The computers the one 更新 can't reach
  share one block (Batch C); when they are behind for the same reason (an older Mac app, or a Ducter too
  old), the block says it once in place of 在…上各运行一次: **{names} 上的 Ducter 版本较早，还不能从这里更新。
  在每台上运行一次下面这行，以后在这里点更新就行。 / {names} have an earlier Ducter that can't be
  updated from here. Run the line below once on each; after that, Update here works.** (one computer: **在它上面运行一次
  下面这行**; too old: **…太旧，没法从这里更新；在每台上运行一次下面这行就好。**), and each row keeps only
  **有新版本 {v}**. Before, About on the Mac said the why under every Mac and the block a third time; the
  web's offer said only the line, never why (Mac `installerLines`/`sharedWhy`, web `installerLines`).
- **The page's reload is said with its 更新** (web): **这个页面会在最后重新载入。** stands before the button,
  not after the line to run on another computer.
- **一直开着 / always on only when it is.** Your devices' head and Overview's fact line say it of a server or
  a computer that says it is always on; a laptop home reads **我在 {home} 上运行；这个窗口是你看我的地方。**
  (both; `homeAlwaysOn`).
- **The rail never cuts a tab under the version.** The Mac rail's tabs fade where more are scrolled out of
  view (`railFade`, a wide table's fade turned on its side); the web's tabs fade over their last 32px,
  which is only padding once the last tab is scrolled up.
- **Find a setting lights no tab.** While its rows stand in the pane, the rail's knob is away (概览 was lit
  over them); 概览 shows the Overview again (both).
- **One text edge in Memory's Nowledge Mem card on a phone:** with an agent's row (its coin) in the card,
  the other rows and the foot keep the words column, as on the Mac.
- **Overview's 待你处理 stands on its first need's line** (Mac): it is centred on the need's button height,
  as the need's words are.
- **Plugins promises nothing it can't install:** **以后还能装页面和连接。 / Pages and connectors come later.**
  is gone from the pane on both clients (pages and connectors are reserved kinds a manifest is refused
  for, `RESERVED_KINDS`); the docs keep their own "come later".

Left, noted (all four closed by the seventh pass, below): the two pills on a phone, 再看一遍欢迎's
place, the To-do sources line at 390 and Notifications' preview caption.

## The seventh pass (settings-pass7, D855, 2026-12-05)

D851's four leftovers, then the panes the last passes walked least (Agent messaging, Accounts, This
computer), with Overview and Notifications again: the web at 320, 390, 1000 and 1400 and the Mac at
1000, 1150 and 1400, zh and en, light and dark (`apps/web/shot-settings-pass7.ts`, 8 states from the demo
cores; the Mac's `TestD475Shots` against `demo-settings-real.ts`; `.shots/settings-pass7/{before,after}`).
No new object or state; two control words change (below).

- **One rule for a row's pill on a phone.** A pill (one choice, D469 round 2) stands on its title's line at
  the row's right edge, and the row's note runs under both at the row's whole width. Before, D618's 12rem
  floor measured each pill against its own note, so 发现了就说's wider **每天最多 3 条** dropped under its
  words with a hole to its left while 够用多久's **平常** stayed beside (web, `.chat-row.pro-row` as a grid
  on a phone; the pill's height is pulled into the title's line, its tap area kept).
- **A Latin name keeps the Chinese after it.** The space between a Latin word and the Chinese that follows
  (**Obsidian 里**, **ducter.ai 的**, **Server 上**) never breaks, so a line ends at its clause:
  **GitHub、Obsidian 里的待办，/ 我能接过来做** (it read **GitHub、Obsidian / 里的待办，我能接过来做** at 390), and
  the preview's **第一条：/ ducter.ai 的域名…** (both clients, `keepClauses`). On the web a short quote
  (**「今天有什么安排」**, at most ten characters) is said whole: a line breaks before it, never inside.
- **The preview's caption stands apart from the notes.** **23:00 到 08:00 不响…** sat as close under the
  second note as the notes sit to each other; it is S2 further now (both).
- **再看一遍欢迎 / Watch the welcome again is in About's Help**, after the docs: it shows the product's
  own first moment, as the docs do, and Find a setting finds it there (Mac). Under 声音 it said the same
  words twice, once as the row and once as the sound row's button, which only plays the sound: that
  button is **试听 / Play** again.
- **A pane whose tab isn't in the rail lights none** (web): Agent messaging opened from a link before
  its tab is shown left the rail's knob on 概览.
- **了解 Nowledge Mem keeps 查看 beside its line on a phone** (Memory and Agent messaging, web): D583
  dropped the button under its words when it was the long 打开看看; with the short 查看 the shared 12rem
  rule holds, and the row is no longer a line of words over an empty line with a button.
- **Credits says the sound's name:** **打开时的声音用到的录音和混响 / The recordings and reverb in the sound on
  open** (it said 开场的声音, the internal word D752 retired) (Mac, and the docs).
- **Calendar's first line asks with a control word:** **日历连上了，可以问我「今天有什么安排」。** with
  **去问 / Ask** (was **试试 / Try it**, D592's retired word, in Accounts and the calendar card).

Left, noted: the Mac's `keepClauses` doesn't keep a short quote whole (Core Text never broke one at the
Mac's widths); This computer's second card (浅色和深色 to 对话里的细节) has no heading on the web while
the Mac titles 外观 and 语言和对话; Agent messaging's and Accounts' notes cards keep two text edges on a
phone (Batch E's choice: the tile column drops, the number tiles of the steps stay).

## The eighth pass (settings-pass8, D857, 2026-12-06)

D855's three leftovers, then the panes and sheets the passes walked least, on the web at 320, 390, 1000
and 1400 and the Mac at 1000, 1150 and 1400, zh and en, light and dark (`apps/web/shot-settings-pass8.ts`,
16 states from the demo cores; the Mac's `TestD475Shots` against `demo-settings-real.ts`,
`demo-cnchats.ts` and `demo-slack-setup.ts` with `DEMO_SLACK=bound`; `.shots/settings-pass8/{before,after}`).
No new object, state or name.

**Coverage map.** Which pass walked each pane and sheet since the settings sweep (D817 walked every pane
once; D697 and earlier are above). A later pass starts from the shortest lines.

| Pane or sheet | Walked by |
|---|---|
| 概览 / Overview | D817, D851, D855, pass 10, pass 1207 |
| 伙伴 / Partner | D817, D818, D845; another account D820; a partner's edit pass 9, pass 1207 |
| 伙伴 › 更多 / More | D817, D818, pass 8, pass 9, pass 1207 |
| 记忆 / Memory | D817, D818, D826, mem-pane, D851; the setup at 320 pass 9; every state mem-r1, pass 1207 |
| Agent 通信 / Agent messaging | D817, mem-pane, D855, pass 8, mem-r1, pass 1207 |
| 通知 / Notifications | D817, pass 4, D851, D855, pass 1207 |
| 账号 / Accounts | D817, pass 4, D855, pass 8, pass 1207 |
| 待办来源 / To-do sources | D817, D845, pass 8, pass 10, pass 1207 |
| 导入 / Import | D817, D845, pass 8, pass 9, pass 1207 |
| 聊天软件 / Chat apps | D817, pass 4, D851; Slack's bound channels (D856) pass 8, pass 1207; Feishu's group line and bound groups (D884, `.shots/feishu/group-after`) |
| 密码和银行卡 / Passwords & cards | D817, D826, D845; Proxy passwords D840, Settings P2; every form pass 9; a saved entry's name and the word after a save pass 10, pass 1207 |
| 外观和声音 / This computer | D817, D851, D855, pass 8, pass 1207 |
| 插件 / Plugins | D817, D851, pass 8, pass 10, pass 1207 |
| 在哪儿运行 / Your devices | D817, D826, D851; a computer's Exit D840; a computer's card pass 9, pass 1207 |
| 关于 / About (Mac) | D817, D818, D826, D851, D855, pass 1207 |
| 找设置 / Find a setting | D851, pass 8, pass 10, pass 1207 |

Least walked after this pass: a computer's card in Your devices (its Exit block walked only by D840),
Passwords & cards' add and edit forms, and a partner's edit in 伙伴们.

What it changed, most felt first:

- **An open row's chevron never runs into its switch** (web, every `OpenRow`): at 320 an address wider
  than the words column (**ada.l@example.com**) pushed its › over the switch's edge in Accounts. The
  title is its own piece that wraps inside a long word (`.g-open-t`), so the chevron stays beside it.
- **One text edge in a card whose head or steps keep their mark** (web, on a phone; D855's leftover 3).
  Batch E drops the tile column from a row with no mark, but the Nowledge Mem setup's steps keep their
  numbers, and Accounts' contacts, notes and folders and the call card keep their art: their untiled
  rows (了解 Nowledge Mem), the 会看 / 先问你 pair, the note and the last line now stand on that words
  column, never on a second edge at the card's inset.
- **To-do sources' count is one line under the head's words on a phone** (web): GitHub's **558 个没做完 ›**
  dropped to the right edge under a long line with a hole beside it, while a vault's shorter count stayed
  beside a title cut to 「个人知识库（工作、…」. Both heads now read name, line, count on one edge (the
  count still 44 tall), and the name keeps its width.
- **This computer's second card has its heading** (web; D855's leftover 2): 浅色和深色 and 打开的任务 join
  the themes under **外观 / Look**, as in the Mac's group, and the language, the details, the voice switch
  and the Android app's row stand under **语言和对话 / Language and conversation**.
- **A bound channel's 解除 / Unbind is a quiet destructive action** (both): it ends on the card's one
  right edge where **断开 Slack** ends (on the Mac it stood a text button's padding in from it) and takes
  the failed ink only under the pointer, as 断开 does (D289).
- **The Mac keeps a short quote whole** (D855's leftover 1, `keepQuotes`): inside 「…」 of at most ten
  characters every break is shut, with a digit, a Latin word or a space in it too (「3 点提醒我开会」); an
  all-Chinese quote was already one run. The web's short quote keeps its spaces too.

Looked at and kept: Find a setting with no match (the button names the person's partner, D663); Plugins
on both clients; Import with nothing brought in; More's order and lines; To-do sources with nothing added.

Left, noted: Import's head **可以带进来的** stands over importers whose apps are all away; at 320 **了解
Nowledge Mem** breaks before the name; More's **你的 AI agent 留下的记录** line ends with a stop where its
neighbours' lines don't; More's two colleague switches (D846) describe what they do while no Auto is live
at the home.

## The ninth pass (settings-pass9, D858, 2026-12-06)

The panes the coverage map listed as least walked, in every state (empty, first time, real data, long
values, many items, error), then D857's four leftovers: the web at 320, 390, 1000 and 1400 and the Mac at
1000, 1150 and 1400, zh and en, light and dark (`apps/web/shot-settings-pass9.ts`, 22 states from the
demo cores; the Mac's `TestSettingsPass9Shots` against `demo-settings-real.ts`; `.shots/settings-pass9/`).
No new object, state or name.

After this pass the shortest lines in the coverage map are Overview, To-do sources and Plugins (three passes
each); the next pass starts there.

What it changed, most felt first:

- **Changing a sign-in or a card keeps the name it goes by** (the home; both clients). The edit forms never
  send the name (**United MileagePlus**, **招商银行信用卡**), and the home read a missing name as "clear it":
  a new user name or expiry turned the card back into **Visa •••• 0002**. Now a field the form doesn't send
  is kept, and an empty one clears it (the postcode too).
- **What is wrong is said under the field, in the person's words** (both). A refusal read **格式不对 (that
  card has expired)**, the home's English in a Chinese form, under the whole form. The home now names the
  check it failed (`code`, `SavedErrorCode`: 19 of them, from **site_missing** to
  **proxy_password_in_address**) and each client says it at its field: **这张卡已经过期了**, **卡号对不上，再核对一下**,
  **PATH 会改变程序怎么启动，放不了密钥；换个名字，比如 PATH_KEY**. A refusal no field owns says **没能保存** or
  **这一项已经不在了**, never the English. The form's own checks speak as the person types: a card number
  once it has 16 digits and its check digit fails (the home's Luhn), an expiry once it has four digits
  (**写成 08/29 这样**, or expired). On the web **Save is never a grey button that says nothing**: a tap names
  every field still empty under it (**写上用户名或邮箱**), as the Mac named the first one.
- **A form's Save and Cancel stand on the form's edge** (web): they took the generic clay `.row`, so every
  Passwords & cards form (and Accounts' form for adding an account) held a card inside its card, the buttons 18 in from
  the fields.
- **A partner's edit labels its fields and has a Cancel** (both). The name field had no label and the second
  field only a placeholder (**比如：家里的事、看病、孩子**), so a person couldn't tell what it was once typed in;
  now **叫它什么** and **它管什么** stand over them, as in the add form, the stone beside the name, and
  **取消 / Cancel** leaves without keeping what was typed (Esc was the only way out, none on a phone).
- **A computer's card keeps one text edge** (both): its **Ducter 文件夹** row stood on the card's inner
  edge while **或者，贴一个 API 密钥**, **关于这台** and **Ducter 存着的密钥** stand a fold row's inset in, and its
  chevron ended further right than theirs.
- **D857's leftovers.** (1) Import's head over importers whose apps are all away says **装上这些 app 后能带进来的 /
  Can come in once their apps are here** (both). (2) At 320 and below, the Nowledge Mem setup's **查看** drops
  under **了解 Nowledge Mem**'s words, so the title is one line (web). (3) More's closed lines end without a
  stop, as their neighbours do: **它们的对话在「做过的事」里，点一下就能接着做**, and with one agent **只有一个 AI
  agent 能做事，额度用完就等它恢复** (both). (4) **The two colleague switches (D846, D850) show once an Auto has
  an inbox here** (a Keep with an address, or an older home's helper), or while either is on so it can be
  turned off; Find a setting finds them only then (both, `colleaguesShown`). Before, a person with no Auto
  read two switches about colleagues' partners that could do nothing. Saying 停 still turns standing yes off.

Looked at and kept: a computer's card for a worker and for a fresh home (the hero, the coins, the chips,
the guard, the folds); the details form (twelve fields, private ones say only that they are kept); the
lock line (**锁着存在 … 上，不会同步到别处**) and 怎么做到的; every payment still asks on its Go card (the
security code is never kept); the remove pair (删除, then 删除 in the failed ink); a partner's figures and
colours, which take at once.

Left, noted: the Mac names only the first empty field after a Save (the web names each); a sign-in's or
card's own name (**United MileagePlus**) can't be set or changed in the forms yet; the Exit password's
note and its address error both show the example address.

## The tenth pass (settings-pass10, D859, 2026-12-06)

D858's three leftovers, then the panes the coverage map listed as least walked (Find a setting, Overview,
To-do sources and Plugins) in every state, and what makes a pane feel answered: the web at 320, 390, 1000
and 1400 and the Mac at 1000, 1150 and 1400, zh and en, light and dark (`apps/web/shot-settings-pass10.ts`,
16 states from the demo cores; the Mac's `TestSettingsPass10Shots` against `demo-settings-real.ts`;
`.shots/settings-pass10/{before,after}`). One new user-facing word, the name field's **叫它什么 / Call it** (zh the partner edit's own label; en
not "Its name", which stood under **Name on card**); no new object or state.

After this pass every pane in the coverage map has at least three walks; the shortest line is Find a
setting (D851, pass 8, pass 10).

What it changed, most felt first:

- **A sign-in or a card can be given its own name in its form** (both). **叫它什么 / Call it** stands last
  in the sign-in and card forms, optional: empty, the list shows what it showed before (the site; the
  network and last four, **Visa ••0002**), and the field's placeholder says that name as it is typed
  (**github.com** once the site is in, **Mastercard ••4444** once four digits are; before either, **比如：工作邮箱 /
  Like: Work email**, or on a card **比如：差旅卡 / Like: Travel card**). On a card it stands under the
  security code's note, after the card's own fields. An edit opens with the
  entry's own name only when it has one (**United MileagePlus**, **招商银行信用卡**), sends what is there
  (empty clears it, D858's rule), and a new entry sends a name only when one is typed.
- **The partner's word after a save or a removal** (D296; both): under Sign-ins or Cards, once the home's
  frame shows it, **好，以后在 github.com 登录时我替你填上。/ Got it: I'll fill this in when I sign in to
  github.com.**, **好，以后付款时可以用招商银行信用卡了。/ Got it: I can pay with … from now on.** (the
  promise that every payment asks first is the lede's, said once), **好，删掉了 …，以后不会再填它。/ Got it: … is gone, and I won't fill it in
  again.** The form used to close with nothing said, and the only proof was a row moving.
- **The Mac names every field still empty after a Save** (D858's leftover 1): `missingFields` keeps each,
  and each says it under itself, as the web's.
- **An example is said once** (both; D858's leftover 3): the Exit password's note says the rule (**用户名写在地址里；
  密码只写在上面，不会写进地址。**) and leaves the example to the field's placeholder (shown while it is
  empty) and the address error (shown once it isn't); a sign-in's empty-site words are **写上网站 / Add the
  site**, under a placeholder that already says **github.com**.
- **A card's line reads the same on both clients** (web, en): **Wey Gu, expires 08/29**, the glossary's
  words, where the web said **Wey Gu's card, expires 08/29**.
- **Find a setting's nothing-found line stands on the title's edge** (Mac), as every pane's head does;
  it stood a card's inset in with no card around it.
- **A whole vault says what it brings** (Mac): the source's line was **整个库 / The whole vault**, the same
  words as **我看哪些 / What I look at** under it; it now says **整个库里没做完的待办 / Open to-dos in the
  whole vault**, as the web's (which now reads it from its own key, not a phrase put into 「%s 里」).

Looked at and kept: Overview at every width (the brief, the fact lines, the calm foot); To-do sources with
nothing added, with GitHub missing, and with a long vault name; Plugins with the market and with a fresh
home; Find a setting's hits in both languages; the motion of the said line (the pebble on Bouncy, the line
on Across, gone after 4 s, still under reduced motion), which the new words reuse.

The after shots went through impeccable's critique (a design review and the detector, run apart; the
detector found nothing in the changed files) and kill-ai-slop (three drawn glyphs in the forms, older
than this pass and the project's own rule for icons, kept). From them: the en label became **Call it**,
the card's word dropped the promise the lede already makes, the card form's name moved under the
security code's note, and an empty name field gets an example.

Left, noted: on the web Find a setting's nothing-found state has no page title while the Mac's has
**找设置**; a form's fields are filled on the Mac and outlined on the web (older than this pass, most
visible on this form-heavy pane); after an edit the sign-in's word reads as after an add; adding a sign-in for a site and user name already kept makes a second row, not a change of the first (the shot `af-signin-saved` saves once per width and shows it); at 320 a zh list line can break between two words of one name (**聊天 / 软件**), which the
phrase model allows; the name field has no length limit beyond the row's own cut.


## Memory and Agent messaging, every state said once (settings-mem-r1, D863, 2026-12-06)

Deep Mem integration is a priority, so this round walked only 记忆 / Memory and Agent 通信 / Agent messaging,
in every state a person meets: no Mem on the home, installing, signing in, connected (with what it noted,
with nothing yet, with a newer Mem), Mem's app closed, out of reach, refused, stuck, memory off; Bridge with
no agent read yet, one agent, several (Claude Code, Codex, Antigravity, pi), a question that didn't go and
one still being confirmed, off. The web at 320, 390, 1000 and 1400, the Mac at 1000, 1150 and 1400, zh and
en, light and dark (`apps/web/shot-settings-mem-r1.ts`, 19 states; the Mac's `TestMemStateShots` against
`demo-memory.ts` and `demo-mem-bridge.ts`; `.shots/settings-mem-r1/{before,after}`). No new object, state or name.

**Who is here.** F, the fresh user, meets Memory cold: the partner's one line of what memory gives, then
one Nowledge Mem card whose next step carries the only button. C, whose Mem is already theirs (Cloud or the
app), comes to see what is kept and that it stays theirs; their Mem is sometimes closed or out of reach. H,
the multi-agent developer, opens Agent messaging to see which of their agents reach the partner and what came
and went. *Before:* each of them read the same thing two or three times on one screen, and two read
something untrue. *After:* every fact is said once, where it belongs, and nothing claims what isn't so.

What it changed, most felt first:

- **No sign-up offer to a person who already has Nowledge Mem** (both). The sign-in step, waiting its turn,
  said **这一步要一个 Nowledge Mem 账号** with **去注册 Nowledge Mem** under a closed Mem app, a Mem out of
  reach or one too old, while the card below said **这周新记了 5 条**. The line and its link now wait only
  while Nowledge Mem isn't on the home yet (amends D554's "even before its turn").
- **A question not yet confirmed isn't called failed** (Mac). Agent messaging's 来往 said **我替你问的，没送出去**
  in the failed ink beside **确认送达中**; the Mac now says the wait (**我替你问的，在等它回话**), as the web did.
- **A question that didn't go says so once** (both): its line says **没送出去** in the failed ink and the
  right edge keeps its time, where it said **发送失败** a second time. A reply that didn't go still says
  it at the edge, since its line is the reply's words.
- **Memory's head says what it keeps once the list is there** (both). With the noted lines on the page but
  Mem's glance not yet read, the head said only **Nowledge Mem 连上了。**, which the Nowledge Mem group's
  line says too; now **你说过的偏好、定下的事，我都记在 Nowledge Mem 里；随时能看，也能让我忘掉。**
- **The memory switch keeps its name** (both): off, the row read **现在不记新的事 / 不回想，也不记新的**
  under the head **记忆关着，我不记新的。** (three times), and the switch's own label changed with its state.
  The row is **记得你 / I remember you** either way; off, its line is **关着：不回想，也不记新的 / Off: I
  don't recall or note anything new**.
- **Agents not read yet are names** (both): the head says **你的 agent 装没装 Nowledge Mem 插件，我还没看到** and
  each of the three rows said **还不知道它有没有安装 Nowledge Mem 插件** again. While every agent is unread the
  rows are their coin and name; once one is read, every row says its own state as before.
- **Nothing-come-yet is said in 来往 only** (both): the Nowledge Mem card's foot said **还没有消息来过** under
  来往's **还没有 agent 找过我。照着说一句试试**. The foot now shows once a message has come (**上一条 {ago}到**).

Looked at and kept: the setup's steps and their one button; the sign-in step's link, field and Mac clipboard
offer (D816); Mem's own update as a secondary row; the 试试看 pair; the rules group; the off foot.

Left, noted: inside the Nowledge Mem card the name is said in nearly every step (**安装 Nowledge Mem**,
**登录你的 Nowledge Mem**, **去 Nowledge Mem 拿连接链接**, **把 Nowledge Mem 复制的整段贴在这里**, **我在 Nowledge
Mem 里的名字**), eleven times on the sign-in screen; the step titles are glossary words and shared with Overview's
needs, so trimming them is its own change. On the web the waiting sign-in step's **去注册** stands on its own 44
row, so the gap before step 3 is larger than between the other steps. The **同事的 agent** row's tile is a drawn
glyph beside clay coins.

## The Nowledge Mem card, its name once; clay beside clay; the phone's status bar (settings-mem-r2, D865, 2026-12-06)

D863's three leftovers and one found on the phone, Mac and web together. Shot before and after at 320, 390,
1000 and 1400 on the web and 1000 and 1400 on the Mac, zh and en, light and dark
(`apps/web/shot-settings-mem-r2.ts`, which also draws an iPhone's 47-point status bar over a scrolled
Memory; the Mac's `TestMemStateShots`; `.shots/settings-mem-r2/{before,after,compare}`). No new object, state
or control.

**Who is here.** F, meeting Nowledge Mem cold on Memory or Agent messaging, reads the card top to bottom
while it walks them through installing and signing in. *Before:* the card said **Nowledge Mem** eleven
times on the sign-in screen (its head, 了解 Nowledge Mem, the line under it, every step's title, the
button, the field, the sign-up line and link, the foot), so the steps read as the brand repeated rather than
as things to do. *After:* the head names it once and every step says what F does.

- **The name once, at the head** (both). Under the **Nowledge Mem** head: **它是什么 / What it is** with
  **一个免费的记忆工具… / A free memory app…**; the steps **装上它 / Install it** (done: **安装好了 /
  Installed**), **登录 / Sign in**, **我在 Nowledge Mem 里的名字 / My name in Nowledge Mem** (done: **在 Nowledge Mem 里我叫「{name}」/
  In Nowledge Mem I'm “{name}”**), the place **在「{label}」里 / In “{label}”**; the sign-in's **去拿连接链接 / Get a
  connect link**, **把复制的整段贴在这里 / Paste everything it copied**, **还没有账号？去注册 / No account
  yet? Sign up**; the foot **已经在用它的应用？/ Already use its app?**. Lines that told where to click in
  Mem say **它的 Connectors / its Connectors**. **Nowledge Mem Cloud** stays where it names the place the
  memory lives (a place's own name, as a computer's). The page's own head line, Overview's
  **记得：还没连上 Nowledge Mem**, the needs and the partner's words stand outside the card and keep the
  name: none of them reads a step title (checked: the step titles' keys are the card's only).
- **去注册 / Sign up ends its line** (web; the Mac's sign-in step too). The waiting sign-in step's link stood
  on its own 44 row, so the gap before step 3 was larger than between the other steps. It is now running
  words at the end of the line that says an account is needed, the shared `TextLink` in the step's ink,
  with an invisible 44 box (D311). The Mac's quiet link already had text height; its 还没有账号？ and
  去注册 now share one line as on the web.
- **A colleague's agents are clay** (both). **同事的 agent / Colleagues' agents** wore a drawn line glyph
  beside **你自己的 agent**'s clay coins. It now wears the same overlapping pair in the generic clay token
  any agent without a coin of its own wears (coin.tsx, coins.go: `token_ink`, with its dark rendition); an
  agent that left no name in 最近 wears the one token at a coin's size. The drawn agent glyph is gone.
- **Nothing passes under the clock** (web, phone). Below 700, Settings opens at its top detent; the safe
  area was the scroller's padding, so a scrolled pane slid its cards under the status bar's clock with
  no paper behind. The safe area is now the frame's padding on its own `--bg`, as Past tasks' and the
  hand-over sheets do; the scroller starts under it, in both themes.

Looked at and kept: the steps' order, marks and single button; the failure titles (**Nowledge Mem 没开着**,
**Nowledge Mem 太旧了**), which say what is wrong with the thing itself, as the panes' needs say it.

## A fresh-eyes pass, every pane (settings-pass-1207, D870, 2026-12-07)

Every pane walked again as the three people (H, the heavy multi-agent developer; C, the consumer who
wants the same powers; F, the fresh user who has never heard of a subagent): the web at 390 and 1400
(`apps/web/shot-settings-pass1207.ts`, 15 panes and states from the demo cores plus the fixes' own
states: Find a setting with no match, a sign-in's edit saved, the same sign-in added again) and the Mac at
1000 and 1400 (`TestSettingsPass1207Shots` against `demo-settings-real.ts`, every tab; `TestPoseViewerShots`
for the pose viewer), zh and en, light and dark; `.shots/settings-pass-1207/{before,after,compare}`. One new
partner's word (**好，{name}改好了，下次就用新的。/ Got it: {name} is updated, and I'll use the new details
next time.**) and one token (`ViewerScrim`); no new object or state.

**What was felt, most first.**

1. *F on Agent messaging* reads the Nowledge Mem card's **它是什么 / What it is** and gets **免费，你的 AI
   也会记得同样的事。/ Free, and your AIs remember the same things.**: a price and a claim, never what the
   thing is, while Memory's same row says it. Confusing at the first moment of meeting Mem.
2. *C editing a sign-in or a card* changes a user name and hears **好，以后在 booking.com 登录时我替你填上。**,
   the word after an add, as if a new one had been saved; and adding a sign-in for a site and user name
   already kept made a second row of the same account (D859's leftover). Not 放心.
3. *Anyone on a phone* in Accounts: Contacts' last line **刚刚读过** stood alone with **重新读一遍** dropped to a
   line of its own under it, a hole beside a two-word note (the 12rem words column reserved for a note that
   needs a quarter of it).
4. *H on the Mac* sees Contacts wear a drawn person glyph in a white tile beside Notes' and Folders' clay,
   while the web wears the lead's clay set_contacts (D847's set was wired on the Mac's Notes and Folders only).
5. *Anyone opening a pose large on the Mac in the light theme* (D867) is dropped into a near-black lightbox
   while the web opens the same pose on the light paper: the two clients disagree and the light figure's
   ground reads as a different place.
6. *F on Memory on the Mac* sees the waiting sign-in step's **去注册 ›** on a line of its own, so the gap
   before step 3 is larger than the others; the web ends the line with it (D865 did this for the step's own
   **还没有账号？** but not for the waiting line).
7. *H on the web from 1000* types in Find a setting and the answer has no title (the Mac's says **找设置**),
   D859's leftover (1).
8. *Your devices in English*, one computer that doesn't update itself read **MacBook don't auto-update.**
   (D719's words were the Mac's only).

**What changed.**

- **Agent messaging says what Nowledge Mem is** (both): **一个免费的记忆工具；消息经它来往，你的 agent 也记得
  同样的事。/ A free memory app. Messages travel through it, and your agents remember the same things.**
  It opens as Memory's row does and then says why this pane needs it.
- **An edit says it changed** (both): after an edit of a sign-in or a card, under its group,
  **好，{name}改好了，下次就用新的。** ({name} the entry's own name or what it goes by). An add keeps its words.
- **One sign-in per site and user name** (the home, `saved/store.ts`): adding a sign-in for a site and user
  name already kept (the user name in any case) changes that one, keeping its own name and its sites' OKs,
  as a key's variable and a proxy's address already do. Another user name on the same site is its own.
- **A short last line keeps its action beside it on a phone** (web, every `GFoot`): a note under about
  160 wide (`shortNote`: ten Chinese characters or twenty Latin ones) takes its own width, not the 12rem
  column, so **刚刚读过 … 重新读一遍** is one line; a sentence keeps D618's rule.
- **Contacts wears its clay** (Mac): the head is `libTile("contacts")`, the lead's set_contacts, as Notes
  and Folders and the web.
- **The pose viewer follows the theme** (Mac; leftover (a) of D867): it stands on `ViewerScrim`, the
  theme's paper (light: the paper at 0.97; dark: Pebble dark's lightbox ground; a look's own from its
  paper), the web's `--viewer-scrim`; its count, close, arrows and the state line take the theme's Ink and
  InkSoft (`viewerInk`). The two grounds (PoseLight, PoseDark) are unchanged. The picture viewer keeps the
  dark Lightbox.
- **去注册 ends the waiting sign-in's line** (Mac): `setupStepTail` lets a step's line end with a quiet
  link, wrapping under it only when it doesn't fit.
- **Find a setting's answer has its title from 1000** (web): **找设置 / Find a setting** over the count or
  the nothing-found line, as the Mac's; a phone keeps the field right above it.
- **One computer agrees in number** (web, en): **{name} doesn't update itself.**; several **don't update
  themselves.** (D719's words; the details' **还存着…** was already shared).

Looked at and kept: Overview's **都好好的，我在这儿。** with **记得：还没连上 Nowledge Mem** under it (not
connecting Mem is a choice, not a need); the Partner pane's order; Notifications on both clients (the web's
**这台电脑** row is the browser's own permission); Chat apps; Passwords & cards' two **怎么做到的** (each
leads to its own page); Plugins; To-do sources, whose foot already kept **移除** beside **刚刚看过**.

Left, noted (`todo.md` "Settings pass 1207 leftovers"): the Mac's picture viewer is a dark lightbox while the
web's stands on the paper; **你们的对话** in the partner's voice in three places; Contacts' and Notes' count is
bold ink on the Mac and the muted line on the web.


## The leftovers closed: one paper, our conversation, one field (settings-leftovers-1207, D875, 2026-12-07)

Who: anyone opening a photo on the Mac in the light theme; the consumer reading the partner's own lines
about their chats; a fresh user on a phone at 320; the person naming a sign-in at length. What changed:

- **The Mac's picture viewer stands on the theme's paper** (`ViewerScrim`, the web's `--viewer-scrim`), as
  the pose viewer already did (D870): a photo is judged on a neutral ground, and the paper is the app's own.
  Its count, close, arrows, **拷贝 / Copy**, **保存 / Save** and the line to its task are the theme's Ink. Dark
  keeps the dark ground it had.
- **我们的对话 / our conversation** wherever the partner speaks of its talk with the person (D501): Where it
  runs' home card, the chat apps' privacy lines (**Telegram 会存一份我们的聊天记录。**, **我们的话经过飞书**),
  the line after a chat app is disconnected, Agent messaging's off line, iMessage's disconnect ask.
- **A count under a title is the muted line** on Contacts, Notes and Folders (Mac), as on the web (ui.md "A
  count or a time"); Contacts' empty line, which asks, keeps the ink.
- **聊天软件 is one word** at every width (`KEEP_WHOLE` on the web, `zhbreak.KeepWhole` on the Mac).
- **A saved name stops at 40 characters**: the field stops typing there, the home cuts a longer one, and the
  row shows it on one line with an ellipsis, the whole name in its tooltip and in the form.
- **The sign-in and card form's fields are D161's one-line field** on the Mac (surface, hairline, the one
  accent ring while typing, the control height), as on the web.

Shots: `.shots/settings-leftovers-1207/{before,after,compare}` (web 320, 390, 1400; Mac 1000, 1400; zh and
en, light and dark).

## Nowledge Mem, walked as three people (mem-polish-1207, D878, 2026-12-07)

Every place a person meets Nowledge Mem, on the web at 390 and 1400 and the Mac at 1150, zh and en, light and
dark (`apps/web/shot-mem-polish.ts`, 15 states: Memory in each Mem state, Agent messaging's sign-in, and the
conversation's 想起了 line, D822's offer and the card; the Mac's `TestMemJourneyShots`;
`.shots/mem-polish-1207/{before,after}`). No new object, state or name.

- **Open in Nowledge Mem opens the person's own Mem** (both). For Nowledge Mem Cloud, Memory's **查看** and the
  card's **在 Nowledge Mem 里打开** opened Mem's product page; the card did so for any Mem. Both now open Mem
  where it lives: Cloud's own app (`cloud.nowledge.co/app`), a server's page, the app on the home. **了解** and
  **去注册** keep the product page.
- **A lapsed sign-in says its how once** (both): the failed step's line is the first sign-in's own (where in
  Mem, then back here); the loss is the page head's, and the second how-to under it is gone.
- **D822's offer on one text edge** (web, phone): **打开** stands on the offer's words' edge when the pair wraps.

Left, noted: the Mac card's red 忘掉 against the web's quiet one; **它是什么**'s "on your own computer" read
by a Cloud user; a plugin update row's edge on a phone (D863).

## Settings P2: one chevron edge, one count, lines that say what to do (D902, 2026-12-08)

The second batch of the 2026-12-08 read-only audit, on the web at 320, 390 and 1000 and the Mac, zh and en,
light and dark (`apps/web/shot-settings-pass1207.ts` with `SHOT_TOPIC=settings-p2`;
`.shots/settings-p2/{before,after}`). Two words change (below); no new object or state.

- **Partner's chevrons on one edge** (both). 默认用什么想事情, 做事的 and every 更多 row end in the chevron at
  the row's trailing edge, on the partners' rows' line, never right after the title (`OpenRow end`,
  `openRowEnd`). Another partner's line is **跟 {name} 一样 / Same as {name}**; the default partner's line
  drops its bare **默认**, which read as the model's name.
- **One setup, one count** (both). Agent messaging keeps Memory's count for the shared steps and says its
  own two as its own: **还差 3 步，互发消息还要再两步**, then **再两步就能互发消息**. The step that hands
  over a line to get pipx says what pipx is: **它要先有一个小工具 pipx：在 {home} 的终端里运行这一行。**
- **The Mac's switch has a disabled form** (`switchControlDisabled`): Memory held off by how the home started
  is drawn by the shared set, not a raw switch.
- **Accounts:** an address in a row's title breaks after its **@** at 320; the line under 再连一个账号服务
  says **或别的账号服务** (no MCP).
- **To-do sources:** with exactly one waiting the head asks **要我接手吗？ / Want me to take it?** (Settings 3 replaced the question: it says how to hand it over, with a way to see it.)
- **Import:** **还没有导出 / No export yet?** is the note under the group heading **ChatGPT**, before its card.
- **Chat apps:** a resting app's button is **连上 / Connect**.
- **Passwords & cards:** the group is **代理的密码 / Proxy passwords** (word change; 出口 stays the computer
  card's word).
- **Devices:** **任务能借用它 / Tasks can borrow it** (word change from 能借给任务 / Can be lent); a device that
  never connected says **在它上面打开 Ducter 就能连上 / Open Ducter on it to connect**, and on the Mac
  Overview that line stands in place of 随时找我. The Mac's Where it runs line under 你的设备和 AI 账号:
  **连上手机和别的电脑，在那里登录 AI 账号。**

Already right, left as they were: the web hides ⌘⇧D on a touch device; **Passwords & cards** keeps **&
cards** together at 320.

## Settings P3: a model said with its agent, no word that points at nothing, one text edge on a phone (D906, 2026-12-08)

Every pane walked again as H, C and F: the web at 320 (zh light), 390 and 1000 (zh light, en dark;
`apps/web/shot-settings-pass1207.ts` with `SHOT_TOPIC=settings-p3`), the Mac at 1000 and 1400 (zh light, en
dark; `TestSettingsPass1207Shots`); `.shots/settings-p3/{before,after,view}`. No new object, state or
glossary word.

- **A model is said with its agent** (both). Another partner's line is **想事情用 {agent} 的 {model} / Thinks
  with {model} in {agent}**, the default's own order (it read 「想事情用 Claude Code Opus」, the model as part
  of the agent's name); the effort stays its own fact.
- **Folders has no last line** (both). **先问你 发附件** says it; 「发附件是卡片」 named a card the person never
  meets. Notes keeps **日期、到期、金额会进到我注意的事里**.
- **自动更新 off says what off means** (both): **关着：有新版本时，等你点「更新」再更新。/ Off: a new version
  waits until you press Update.**
- **发现了就说 is one pill at every width** (web), as on the Mac; **每月看多少** keeps its four short choices.
- **A notes or folders path folds its middle by the row's width** (web, `GRow lineTail`): the head ends in …
  only when it must, the last folder stays whole (it was folded by a count, then cut again at 390).
- **The call card keeps one text edge on a phone** (web): **每天最多** and **你的声音** stand on the tile
  column with **我在 Tuwa 上替你关了** and the last line; the $5–$50 choice runs from there to the right edge.
- **移除 stays beside a short folder at 320** (web): those rows stand on the tile column, so they take a
  tiled row's 7rem basis.

Left, noted: Memory's 它是什么 beside 查看 runs five lines in English at 390 (D855); 做事的 breaks inside a time
at 390; a look's card spacing on the web; WeChat's last line beside 断开微信 at 390; the repository URL's
break at 390; To-do sources' 「要我接手吗？」 has no answer on the pane; 加一个文件夹 and 允许一个文件夹 for
one act. Proposed for an information-architecture pass: Agent messaging as its own row under Memory once
Nowledge Mem is connected; one name per device pane across the two clients (the web's 这台电脑 / 你的设备,
the Mac's 外观和声音 / 在哪儿运行 / 关于).

## Settings 3: words that keep their clause, a question with its door, one verb for one act (D925, 2026-12-08)

Every web Settings pane, Partner's 更多 and a fresh home's Overview, walked as H, C and F at 390, 1000 and
1400, zh and en, light and dark (`apps/web/shot-settings3.ts`; `.shots/settings3/{before,after}/web`), starting
from D906's leftovers. Web and phone only; the Mac's twins are owed (D925). No new object,
state or glossary word.

- **What Nowledge Mem is** (Memory, Agent messaging) takes the row's width; its way out is a quiet link under
  the words, **去它的网站看看 › / Visit its site ›**, as the sign-in step's 去注册 › (`MemWhat`). Beside a button
  it was a column of four or five lines on a phone.
- **A clause's short opening word keeps what follows** (`keepClauses`): after ，。；：？！、」） up to three
  Chinese characters stay with the name or number after them, so a line ends at the punctuation, never on a
  lone 在 or 还有 (Memory's foot, Plugins' head).
- **A long last line takes the line on a phone** (`.chat-foot`): its actions stand under it at the right edge,
  as Telegram's two did; WeChat's 「也不替你 / 给别人发消息」 no longer breaks beside 断开微信. A short note keeps
  its action beside it (D870).
- **To-do sources' head has its door:** **GitHub 有 PR 等你 review；想交给我，跟我说一声。** and under it **看看是哪个 ›**
  (several: **看看是哪些 ›**), opening Tasks' review list. The question 要我接手吗？ had nothing on the pane to
  answer it.
- **Accounts says one verb for one act:** **加一个笔记文件夹… / Add a notes folder…**, **加一个文件夹… / Add a folder…**.
- **Plugins:** the repositories stand `S5` after Sites, as every shelf; a look's card reads as one block.

Checked and left: the Mem icon waits for #561; Overview at 1400 (its column is already about 40rem wide). Left, noted: Partner's 做事的 title breaks inside 「额度最够」 at
390 zh; a look's 试试 before 安装 (the same on the Mac; primary-first would move both); the repository URL's
break at 390.
