# Where a task runs: picking the computer, saying it, changing it

> 2026-11-10 · **Decided (D157): the author took every default in §14.** Build status: §16. Evidence:
> `research/43`. Prototype: `design/prototypes/where.html` (open it from the repo so the clay
> art loads; shots in `.shots/where/`, outside git, D75). Builds on D89 and D128 (who does it),
> D130 and D151 (the two browsers), D152 (the meta line), D155 (one tap makes a Mac do tasks for
> a home elsewhere), E3 and A3 (moving, sleeping).

The author asked: "AI 涉及到选择不同的环境和 harness 这部分我们设计有了么，优雅高标准顺滑自然么？"
Choosing **who** does a task is designed and mostly built. Choosing **where** is not: the
partner names a device or the task runs on the home, New task infers the device, and a worker
can't run browser tasks at all (research/43 §2). This note designs where, and how it joins who.

Labels: **VERIFIED** (code or a vendor page read this session), **DOCUMENTED** (another design
note says so), **INFERRED** (my judgment).

**Words.** "Computer" here is the glossary's 设备 that runs tasks: the home, or another
computer doing tasks for it (D84). Phones reach Ducter but never run tasks. In copy the
computer is always called by its name ("hel", "MacBook"), never 机器 / machine (glossary).
This note is not Settings › 在哪儿运行 / Where it runs (D150), which is where *Ducter itself*
lives.

## 1. The author's setup, and five real moments

hel: a Linux server and Ducter's home; Codex signed in; Ducter's own browser (D151); no Mac
apps; never sleeps. MacBook: Claude Code (and Codex); the user's Chrome, signed in to their
sites; Keynote and other Mac apps; local repos; sleeps when the lid closes on battery; does
tasks for hel after one tap, **让这台 Mac 也替 hel 做事** (D155). Phones: clients. D155 keeps browser
and computer use on such a Mac "the home's only (roadmap)": this note is that roadmap item's
design.

| # | Moment | What should happen |
|---|---|---|
| W1 | "帮我查一下 HN 今天关于 OAR 的讨论" (public pages) | Runs on hel in Ducter's own browser at once. No question. Line: **在 hel 上 · 用 Ducter 自己的浏览器**. A task: a page to read and sum up. The partner has no web tools of its own (D378); only ONE live fact (the weather, a version) is a quick web look with no task (D380) |
| W2 | "看看我淘宝上那单到哪了" (needs the user's sign-in) while the MacBook is awake | Runs on the MacBook in a window of the user's Chrome. No question; the line says **在 MacBook 上 · 用你的 Chrome** |
| W2b | The same while the MacBook sleeps | One line with a default: **MacBook 睡着了。等它醒了用你的 Chrome 查（默认），还是现在在 hel 上查？hel 那边没登录淘宝，得你登一下。** |
| W3 | "把这份周报做成 Keynote" while the MacBook sleeps | No alternative exists, so no question: it waits, said once in the partner's ack: **得用 MacBook 上的 Keynote，它醒了我就开始。** The task shows **在等 · MacBook 睡着了** |
| W4 | "修一下 ducter 的 CI" (the repo is on both) | Runs where it can start now and keep going: hel. If the user just said "我刚改的那些" (a read-only task about uncommitted work), it reads the MacBook's checkout, because only there do those changes exist |
| W5 | "用 Claude Code 重构这个" (Claude Code is only on the MacBook) | The pin decides the computer: MacBook. The line says **在 MacBook 上 · Claude Code，是你选的** |
| W6 | A two-hour translation starts, then "我要合电脑了" | It never needed to move: a long task starts on the computer that doesn't sleep (hel). If one is on the MacBook, the partner moves what can move in one decision and names what can't |

## 2. The three people (AGENTS.md "User first")

| | Heavy multi-agent developer (the author) | Consumer personal-AI user | Fresh user |
|---|---|---|---|
| **Who, in this moment** | A server home, a MacBook worker, repos on both, Claude Code only on the Mac, a phone. Starts five tasks an evening, some from New task | One Mac at home, plus (later) a small server the partner suggested so it stays up; one AI subscription; uses Ducter for errands on signed-in sites and for Keynote | One computer. Has never heard of a worker |
| **Before** | "Did it run on the Mac or hel? Will it die when I close the lid? Did it use my Chrome, where I'm signed in to the bank?" Today the answer is in a log, or found by failure (research/43: Cursor's silent cloud default) | "Can it do this while my laptop is off?" and "Is it logging in as me?" | Nothing. Any mention of "which computer" would be a concept to learn |
| **After** | 放心: every task says where in three words; the pick matches what they would have done; one tap moves it, with the cost said. 惊喜: closing the lid doesn't stop the work, because long work was never on the lid | 好用: errands that need their sign-ins just happen in their Chrome; when the Mac sleeps, one plain question with a sensible default. 放心: it never quietly uses their Chrome when it didn't need to | 顺滑: nothing changes. No device word appears anywhere until a second computer exists |
| **How it starts** | The moment they turn on D155's **让这台 Mac 也替 hel 做事**, the switch's confirmation line adds **以后每个任务都会写明在哪台电脑上做。** From then on the meta line shows **在 hel 上** on every task | The first errand that needs a sign-in, or the first time the Mac sleeps with a task that needs it. The question is the lesson | Never; or the day they add a second computer, as for the developer |

**North star check** (INFERRED, to be judged on the prototype): 好用, the default is right and
needs no choice in W1, W2, W4, W5; 顺滑, one quiet line, no new place, no new picker in the
common case; 赏心悦目, the islands the user already knows, a parcel that lands and travels; 放心,
whose sign-ins act is always said, access never widens without them; 惊喜, the closed laptop
that doesn't matter (W6), the agent coin that brings its computer along (§6.2).

## 3. First principles: what about "where" does a person feel?

Strip away the machinery and a person feels three things about where a task runs (INFERRED,
checked against research/43 §1):

1. **Whose sign-ins act.** In the user's Chrome the task can do anything they are signed in
   to; in Ducter's own browser it can only use what they signed in to there. This is the
   identity question, and the only one that is about trust.
2. **When it can start, and whether it keeps going.** A sleeping computer means waiting; a
   laptop means the work stops when the lid closes.
3. **What it can reach.** A folder, a checkout with uncommitted work, Keynote. Only one
   computer may have it.

Everything else (CPU, which of two equal checkouts, cache warmth, how the bytes travel) is
invisible to them and is Ducter's to decide, silently. So:

- **Decide silently** when the candidates differ only in invisible ways.
- **Say where, always,** once there is more than one computer: three words, never a question.
- **Ask** only when the choice changes whose sign-ins act, or trades "now" for "wait".
- **Never widen access without the person**: the least access that does the job wins a tie.

**Where is part of who.** Principle 14 already lists "machine availability" and
"environment needs" among the hard filters of choosing a body; the code ranks agents on one
device (research/43 §2). The body is really **(computer, agent, model)**. One ranking over
those pairs, one pick, one reason. No second picker, no second mechanism.

## 4. The mechanism

### 4.1 What the task needs (from the partner, or from the New task card)

| Need | How it's known | Hard or soft |
|---|---|---|
| **A place**: a repo, a folder | the place, as today | hard: the folder's computer; a repo's computers, or one that can clone it (C1's ask, once per repo) |
| **Browse** | the partner's judgment from the words (a URL, "查一下网上") | hard: 上网 on that computer |
| **Browse as you** (sites you're signed in to) | the partner's judgment ("我的订单", "我的 Gmail 网页版", a site with no public view); names the site when it can | hard: the user's Chrome on that computer through a native driver (D130), **or** Ducter's own browser already signed in to that site there (Signed-in sites, D151) |
| **A Mac app** (Keynote, Xcode, Figma) | the words name it | hard: a Mac with 用电脑 on; the app's presence is asked of that Mac when needed, never listed in advance |
| **A picture to make** (D206, `needs.draw`) | the partner's judgment from the words ("画一张…", "draw…") | hard: an agent that makes pictures (`HarnessInfo.draws`: Codex; Antigravity, D793); others grey with **画不了图 / Can't make pictures**. Antigravity is picked, not chosen: it draws when named, ruled, switched to, or the only one there |
| **A specific agent** | a pin (yours or the partner's) or a rule | hard: installed and signed in there (as today) |
| **Long or ongoing** (a long job, a keep-going loop, a routine, a wait) | the partner's estimate, or the task's kind (D112–D114) | soft: prefer a computer that doesn't sleep |
| **Continuity** (a follow-up, a resumed task; a read-only look at uncommitted work) | the task's history; the place | soft: prefer where its worktree, session or the dirty checkout is |

The partner passes needs, not a computer name (`task_open {needs}`); "在 MacBook 上做" from the
user is still a pin by name. This replaces today's "place.device = its name" (research/43 §2).

### 4.2 What each computer can do (already known to Devices)

From the devices frame (`DeviceView`): kind, home, state (醒着 / 睡着了 / 连不上), its agents and
whether they're signed in, abilities (上网 with `where: chrome | ducter`, 用电脑), plus two facts to
add: **doesn't sleep** (a server; a Mac on power with the power assertion, A3) and **Signed-in
sites** for Ducter's own browser on it (D151 already lists them on the home). Nothing new is
asked of the user: every fact comes from a computer's hello or its ability state.

### 4.3 One ranking over (computer × agent)

`fw_candidates` takes every computer that runs tasks, not one device's harnesses. For each
(computer, agent, model):

1. **Hard filters**: the needs in §4.1; the agent's existing filters (installed, signed in,
   Use it for tasks, the partner's reserve). A failed filter keeps the row, greyed, with why.
   **Use it for tasks is per (computer × agent)** (D1218): one value for every computer, and the
   computers that differ. It is a filter, not a preference: no rule, pin, move for a sign-in or a
   limit, switch or retry gets past it. A task already there goes on; its next move obeys it.
1b. **The person's 少放 / avoid rule** for this work (D538, §24): an avoided computer takes it only
   when no other can; a computer named in the moment passes it.
2. **Can it start now?** A computer that is asleep or can't be reached keeps its rows, marked
   **waits**, ranked under every row that can start now. D538: for heavy work (`needs.heavy`), a
   computer without **room** (3 GB free, its heavy tasks under its share) waits the same way. Load is
   never a reason to wait (4b).
3. **The person's word**: your pin, then the most specific rule (a rule may name a computer:
   "要登录的网页都用我 Mac 上的 Chrome"; D538: a 多放 / prefer computer rule), then Ducter's default.
   As principle 14; a pin of an agent that lives on one computer pins that computer too.
4. **Least access that does the job**: among rows that meet the needs, Ducter's own browser
   over the user's Chrome; a computer with only the site's sign-in over one with all of them.
4b. **A core to give** (D1216, §24): for heavy work, a computer whose cores are all taken comes after
   one that has room. Under the person's word and what the task needs, over every default below.
5. **New tasks start** (D510, §22): the computer the person set as the default, then their default
   agent. Under what the task needs, so a default never sends signed-in work away from their Chrome.
5b. **Keeps going**: for long or ongoing work, a computer that doesn't sleep.
6. **Continuity**: where the task's worktree, session or the user's uncommitted work is; where
   the repo already is over one that must clone it.
7. **The agent's own rank**, as today (rule, tier, plan before pay-per-use, the limit when
   reported, D133).
8. **The home before another computer** (one hop fewer), as a last tie-break.

The pick is the top row. Its **one reason** is the highest step above that set it apart from the
best row on another computer, in plain words (§8): **一直醒着，合上 MacBook 也不停** · **要用你登录着的淘宝**
· **只有 MacBook 有 Keynote** · **MacBook 睡着了，hel 醒着** · **改动在 MacBook 上** · **Claude Code 只在 MacBook 上，是你选的** · **hel 内存不够** (D538) · **MacBook 现在很忙** (D1216).
When only one computer exists the reason is the agent's, exactly as today.

The partner may override the ranking with a reason, as today (principle 14).

### 4.4 When it asks (and when it never does)

| Situation | Ask? | What happens |
|---|---|---|
| Two computers can both start it, differences invisible (W1, W4) | never | the top row; the line says where |
| The only computer that meets the needs is asleep, and **no** other computer could do it (W3) | never | it waits (`queued`, **在等 · MacBook 睡着了**), said once in the ack; **叫醒它 / Wake it** only where a wake path exists (A3) |
| The best computer sleeps, another could do it **with a visible difference**: other sign-ins, or the user must sign in there (W2b) | **one line, default wait** | **等它醒（默认）** · **现在在 hel 上做**; not answering waits; no countdown (waiting is free, A3) |
| The other computer would **widen** access (your Chrome instead of Ducter's browser; a computer signed in as you) | **always** | never automatic, never by a rule-free fallback; one exception (D505 and its rev., §22): a sign-in a task asks for on a server goes to your Chrome on an awake Mac after one card per site (换过去 / Move it there, then remembered), said in its line |
| Your own pick can't run (the agent's computer can't be reached) | one line | **Claude Code 只在 MacBook 上，它现在连不上。等它，还是换个来做？** (D128's "never moves silently") |
| The computer you named has no agent that can take it (a lent server with none signed in) | one line | no task opens; the partner says so and offers to sign one in there or do it elsewhere (D353) |
| An inbox Auto's item, its file naming a `computer` and `agent` (D927, `auto.md` §4.2) | never | the item opens there with that agent; a computer that is asleep, can't be reached or isn't Ducter's falls back to this ranking (the agent kept where another awake computer has it), an agent not ready there falls back to the ranking's pick on that computer; either way one line on the item says what of the file didn't hold. Nobody is there to answer an ask, so it never waits on one. The same from every door the item comes through: Bridge mail through the partner's `task_open`, and a bound chat channel's post through the door that opens the Auto's task itself (D935; there the line is the brief's first line). A binding applied before D927 picks both up from its unchanged file at its next look, with no re-apply |
| The repo isn't on the only awake computer | C1's clone ask, once per repo | — |
| The picked computer drops before the task started | never | re-picked by the same ranking; the line says why (**MacBook 连不上，换到 hel 上了**) |
| The picked computer drops while it works | A3 | wait by default; one decision per computer when it matters |

Every ask has a default and fits in one line. Quiet hours: never pushed (A3).

## 5. Saying where

**The rule:** with one computer, never. With two or more, **always, on every task**, because a
phone has no "this machine" and because the Cursor complaint (research/43) is exactly a place
nobody said. This amends D152 (2), which says the device only "when it isn't this machine".

| Surface | What it says |
|---|---|
| The opened task's meta line (D152) | {state} · {clock} · {agent} · {model} (no coin, D213) · **在 hel 上** (repo: **ducter · main · 在 hel 上**) · **用你的 Chrome** / **用 Ducter 自己的浏览器** / **用 Keynote** when that is the point |
| On hand | unchanged when it runs; a waiting row says why (**在等 · MacBook 睡着了**, built) |
| The conversation | nothing extra in the task line when the pick is plain (D104 quiet conversation); the ack says where only when it waits or uses the user's Chrome ("我用你 Mac 上的 Chrome 看一下。") |
| The Devices stage | the parcel on the bridge to that computer while it works (D81, built), now also landing at start and travelling on a move (§9) |

The hover (desktop) or a tap on the where part (phone) shows the reason in one sentence: **为什么在
hel 上：一直醒着，合上 MacBook 也不停。**

## 6. Changing it

### 6.1 In words

"在 Mac 上做" · "换到 hel 上" · "用我的 Chrome" are pins, restated in the ack. After two
moves in the same direction, the existing rule proposal: **以后要登录的网页都在 MacBook 上做？**

D376: a task already going moves the same way. A follow-up that names a computer, or asks for the
person's own account ("用我的携程账号") while another computer browses in their Chrome and this
one doesn't, moves the task there first (the partner's `task_switch` with `device`; the brief,
checkpoints and last report go with it), then gets the follow-up, under one line naming the
action and where: **我到你 MacBook 的 Chrome 上用携程比一下价格，顺便看机票。** Code asks the
partner back once when the words want the account and the task's computer lacks it. A code task
moves only after the person's go (its branch is pushed); a folder never.

#371 (D785): a code task's ranking for a move (`candidates(taskId)`, the Switch sheet and
`task_switch`) never blocks another computer as `elsewhere`; only a folder does (D142), and new
work on a repository still starts where its copy is. Its place there is that computer's copy of the
repository found by its origin (`PlacesPort.moveTarget`, repo-where's resolver; a clone there when
none and its git can read it), never the path it had: `C:\Users\…` on a Windows worker means
nothing on a Mac (with no origin known to core, the home folder is carried as `~`, used only as a
repository of the origin the computer it leaves has, D807). The computer it leaves
pushes the branch; when it can't (away, its disk gone), the target reads the branch on origin: the
same commit as that computer's moves; origin without it refuses; origin possibly behind returns
`behind` (what would stay there, in words) and moves only with `task_switch from_pushed` after the
person's second Go, the steps saying what stayed. Ducter's own moves never push a branch without a
Go: D503's limit move skips a code task; 我要合电脑了's card is the person's Go for its moves.

### 6.2 The card at the composer: who, model and where together (D1144)

The action stays **换谁来做 / Switch who does it** (D89). It opens the one card on the composer's
chip, whichever door it came from (the task's menu, `/`, a stuck task's fix). The card says a line
each for **模型**, **谁来做** and, with two or more computers, **哪台电脑**; a line turns the card to
its list.

- **Who**: the agents on the computer it is set to, one row each: coin, name, one reason;
  **现在 / Now** on the one doing it; one that can't is greyed with why.
- **Computer**: every computer that runs tasks, with its own clay. A row means the same agent
  there, on the same model, or another agent when only that one can (**在那边由 {agent} 接着做**).
  Asleep or away is greyed with that word: the home refuses such a move until it is back.
- **Another agent or computer is set, then moved by one Go.** Above it: **从最近保存的进度接着做；
  分支会先推上去。**, a sign-in needed there, and when it widens access **会用你的 Chrome，你登录着的
  网站它都能用。** Go reads **换到 MacBook 上接着做**.
- **Said.** Done: the chip's quiet line. Refused: in the card, what was set still there.
- **只这个 / 以后这类都用** stays (pin or rule), now able to name a computer.

### 6.3 New task: the machine appears only when there's a choice

The card keeps its three rows (D128, D144). The Where row's chips gain a **computer part**, like
the branch part, only when the choice is real:

- a repo on two computers: **ducter · main · hel ▾**;
- **不用文件夹 · hel ▾** when two or more computers run tasks;
- a repo, too (D1142): the computer its chosen copy is on; another one takes its copy there, or gets
  the code first (**先把代码拉过去 / Gets the code there first**), greyed when there is no address to
  clone from (**代码只在 {device} 上，没有能拉取的地址 / The code is only on {device}, with no address
  to clone from**); a plain folder has no computer part (it can only run there).

The computer part opens **在哪台电脑上做 / On which computer**: one row per computer with its
picture (`server_awake`, `laptop_asleep`…), its name, what sets it apart in a few words
(**一直醒着** · **有你的 Chrome 和 Mac 应用**) and its state; the default marked **推荐 / Suggested**
(the ranking for "no particular need": can start now, doesn't sleep, the home first). A computer
that can't be reached is greyed.

The Who row lists the agents that can on the chosen computer, then each agent that can't there
but can **on another computer**, tagged **在 MacBook 上 / on MacBook** (D690, #276: Settings ›
新任务默认's 谁来做 and 再添一个 AI agent follow the same rule — a computer only makes its own AIs
a choice) (D202: also when the folder is
on the chosen computer; an agent greyed here because it isn't installed gives way to the same agent
there). Picking one moves the computer part with it (the chip's text slides to **MacBook**): one
combined pick. For a folder (D202) it moves the folder: to the same repo's copy on that computer
(same origin; neither knowing one, the exact folder name; D204: among the projects in that
computer's Ducter folder, `~/ducter/projects`, too), else the folder list on that computer's places,
with 添加文件夹… for that computer: a new folder there, one chosen there, or a clone there (D204, D272; never this Mac's picker for another computer). On hand's 添加文件夹 (D455) asks the computer first, then looks through that computer's folders there; a computer may set DUCTER_FOLDER_ROOTS to allow other folders than its home folder. If that computer is asleep, the chip says **睡着了 · 醒了就开始** and Start still works (the
task waits).

New task never parses the words for needs (it is the power path, words unchanged, D128); the
user who wants their Chrome picks the MacBook.

**Which folder (D1266).** The card opens on **不用文件夹 / No folder**, never on the folder used last.
700 ms after the typing stops, the home reads the words against the folders it knows (names and paths
only, the cheap model behind every small read) and the Where pill takes the answer; the pill turns
while it reads. A folder picked by hand, or a computer picked for No folder, is never overruled. Start never
waits: pressed first, `task_new.find` lets the home settle the place before the agent opens
(`task_open.placing`, then `placeBy: "words"`), at most 15 s, and the opened task says, under the
words, **在找你的话里说的那个文件夹… / Finding the folder your words are about…**, then **照你的话，在
{folder} 里做 / Working in {folder}, from your words** with **换文件夹 / Change** (the folder sheet, with
No folder in it). Unsure, no model, no known folder: no folder, and nothing is said; beside **No folder** the folder most of
their own work was in stands as a question (**tinycart？**), one tap away, never chosen. A to-do of a
repository Ducter knows starts in it, without a read. ⌘N in a task takes that task's place.

- **The computer is part of it.** The reader sees which computers hold each folder; a computer their words name
  as where to work wins, and one they only talk about ("mem crashes on haswell") doesn't. No copy there: no folder,
  on that computer, never another's copy. With more than one computer the line says it: **照你的话，在 {computer} 的
  {folder} 里做 / Working in {folder} on {computer}, from your words**.
- **Only their own words count.** A folder named only in what they quote or paste chooses nothing.
- **A folder that is gone** never refuses Start: **{folder} 这个文件夹不在了，先不用文件夹做 / The {folder} folder isn't
  there any more, so this works without one**, with Change.
- **An older app** sends the first folder it was offered with no sign that anybody picked it (`task_new.picked`):
  the words decide, and the line says so.
- **Changed after work began:** the task starts over there from its brief; the sheet says that what it already changed stays where it is.

## 7. Moving (E3, reconciled)

A repo's branch moves by being pushed (E3); its conversation and what isn't committed go along by
themselves (D1146, `carry.md`). What this note adds:

1. **Targets come from the same ranking**, with the task's needs. A folder task, a task that
   needs a Mac app, or one that needs the user's Chrome can't move to hel; the sheet greys hel
   with why, so the person never picks a move that would fail.
2. **"我要合电脑了"** (the user says it, or taps **合盖前转移 / Move before closing** on the
   MacBook's island card): one decision for the whole computer, default **move**, because the
   user stated the intent: **合上之前：「修 CI」「英译」搬到 hel 上接着做；「做 Keynote」只能在
   MacBook 上做，醒了接着。** Go moves the movable ones; nothing that would widen access moves.
3. **The lid closes with no warning**: A3 as written (wait by default, one decision per
   computer when it matters).
4. **Prevention beats moving**: long or ongoing work starts on a computer that doesn't sleep
   (§4.3 step 5), so W6 rarely needs a move at all. This is the 惊喜.
5. **Never toward more access without the person**: a move to the user's Chrome or a computer
   signed in as them always comes from their tap, their Go, or their words asking for their own
   account (D376), or (D505 and its rev., §22) from their 换过去 / Move it there on a site's first
   sign-in card on a server (remembered for that site), where the alternative is typing a password
   into a browser the server relays.
6. **The session it left can't speak for it** (D778, built): a session still running on the
   computer the task left (it was away when the task moved) is refused if it reports late, and
   closed there when that computer is back (design/system.md "Workers").
7. **Whole or not at all** (D807, built): the place there is planned and made ready (a
   repository of the task's origin, its branch fetched and caught up, its working copy made) while
   the computer it leaves still has the task; only then does its session close. When it can't, one
   line says why and that it stays where it was, as it was; its state is untouched, so a move that
   didn't happen never reads as work that didn't. A computer that still holds the task's working
   copy takes it back on its own branch, never a new branch name. A place names its computer by
   id, never by its name. The why travels as a code (`MoveRefused`: `no_repo`, `other_origin`,
   `no_origin`, `diverged`, `unreachable`, `older`, `not_here`, `other`, with the computer it was
   going to and the one it stays on) on the switch's `action_result`; each client says it in its
   own language (`move.refused`, `move.no.<why>`, D812). The runner's English, with git's or
   the worker's own words, is a step of the task's and the partner's tool result, never the sheet's.

## 8. Copy (zh + en, from the glossary; D78 spacing: a space where Han meets Latin or a digit)

| Key | zh | en |
|---|---|---|
| `where.on` | 在 {device} 上 | on {device} |
| `where.your_chrome` | 用你的 Chrome | in your Chrome |
| `where.ducter_browser` | 用 Ducter 自己的浏览器 | in Ducter's own browser |
| `where.app` | 用 {app} | in {app} |
| `where.why` | 为什么在 {device} 上：{reason} | Why {device}: {reason} |
| `where.reason.always_on` | 一直醒着，合上 {laptop} 也不停 | Always awake; keeps going when {laptop} closes |
| `where.reason.signed_in` | 要用你登录着的 {site} | Needs your signed-in {site} |
| `where.reason.only_here` | 只有 {device} 有 {thing} | Only {device} has {thing} |
| `where.reason.awake` | {other} 睡着了，{device} 醒着 | {other} is asleep; {device} is awake |
| `where.reason.changes_here` | 改动在 {device} 上 | The changes are on {device} |
| `where.reason.agent_here` | {agent} 只在 {device} 上 | {agent} is only on {device} |
| `where.reason.moved` | {other} 连不上，换到 {device} 上了 | {other} couldn't be reached, so it's on {device} |
| `where.ask.asleep` | {device} 睡着了。等它醒了用你的 Chrome 做，还是现在在 {other} 上做？ | {device} is asleep. Wait and use your Chrome there, or do it on {other} now? |
| `where.ask.asleep.signin` | {other} 那边没登录 {site}，得你登一下。 | {other} isn't signed in to {site}; you'd sign in there. |
| `where.ask.wait` | 等它醒 | Wait for it |
| `where.ask.now` | 现在在 {other} 上做 | Do it on {other} now |
| `where.ask.default` | 不回的话就等它醒，什么都不会丢 | If you don't answer, it waits. Nothing is lost |
| `where.waits.only` | 得用 {device} 上的 {thing}，它醒了我就开始。 | This needs {thing} on {device}. I'll start when it wakes. |
| `where.pin_blocked` | {agent} 只在 {device} 上，它现在连不上。等它，还是换个来做？ | {agent} is only on {device}, and it can't be reached. Wait, or have someone else do it? |
| `where.first_line` | 以后每个任务都会写明在哪台电脑上做。 | From now on, every task says which computer it's on. |
| `move.refused` (in `who.failed`, D812) | {why}。它还在 {from} 上，原样没动。 | {why}. It stays on {from}, as it was. |
| `move.no.no_repo` | {to} 上没有它的代码 | {to} has no copy of its code |
| `move.no.other_origin` | {to} 上那份是别的仓库的代码 | the copy on {to} is of another repository |
| `move.no.no_origin` | 看不出它的代码是哪个仓库的，在 {to} 上找不到对应的那份 | Ducter can't tell which repository its code is from, so it can't find the copy on {to} |
| `move.no.diverged` | 它的分支在 {to} 上和 origin 上各自改过了，没法直接接着做 | its branch moved on both on {to} and on origin, so it can't simply carry on |
| `move.no.unreachable` | 这会儿连不上 {to} | {to} can't be reached right now |
| `move.no.older` | {to} 上的 Ducter 太旧，先在那边更新 | {to} runs an older Ducter; update it there first |
| `move.no.not_here` | {to} 已经不在你的电脑里了 | {to} isn't one of your computers now |
| `move.no.other` | {to} 没能接手，原因写在任务的步骤里 | {to} couldn't take it; the task's steps say why |
| `newtask.computer` | 在哪台电脑上做 | On which computer |
| `newtask.computer.always_on` | 一直醒着 | Always awake |
| `newtask.computer.chrome_apps` | 有你的 Chrome 和 Mac 应用 | Has your Chrome and Mac apps |
| `newtask.computer.asleep` | 睡着了 · 醒了就开始 | Asleep · starts when it wakes |
| `newtask.agent.elsewhere` | 在 {device} 上 | on {device} |
| `newtask.agent.copy` (D202) | 会换到 {device} 上的 {folder} | Switches to {folder} on {device} |
| `newtask.agent.needsfolder` (D202) | 文件夹要在 {device} 上 | The folder must be on {device} |
| `switch.computer.head` | {device} · {state} | {device} · {state} |
| `switch.cant.chrome` | 要用你的 Chrome，{device} 上没有 | Needs your Chrome; not on {device} |
| `switch.cant.app` | 要用 {app}，这台没有 | Needs {app}; not on this one |
| `switch.cant.folder` | 文件夹在 {device} 上，搬不走 | The folder is on {device}; it can't move |
| `switch.move.explain` | 从最近保存的进度接着做；分支会先推到 {remote}。 | Continues from its last saved progress; the branch is pushed to {remote} first. |
| `switch.move.widens` | 会用你的 Chrome，你登录着的网站它都能用。 | It will use your Chrome, with every site you're signed in to. |
| `switch.move.go` | 换到 {device} 上接着做 | Continue on {device} |
| `move.closing.button` | 合上之前搬走 | Move before closing |
| `move.closing.line` | 合上之前：{moved} 搬到 {dst} 上接着做；{stay} 只能在 {src} 上做，醒了接着。 | Before you close it: {moved} move to {dst} and carry on; {stay} can only run on {src} and continue when it wakes. |
| `rule.where.restate` | 规则：{kind} 都在 {device} 上做。对吗？ | Rule: {kind} runs on {device}. Right? |

Existing keys reused unchanged: **睡着了 / Asleep**, **连不上 / Can't reach**, **叫醒它 / Wake it**,
**在等 · {device} 睡着了**, **换谁来做**, **现在 / Now**, **推荐 / Suggested**, **只这个 / 以后这类都用**,
**搬到 {dst} 上接着做了** (E3 `move.done`), D151's sign-in card.

## 9. Motion: the parcel on the islands

No new thing is drawn. The Devices stage (D81) already says "parcels crossing a bridge = a task
running on that computer now", "bridges only from home", "asleep under its blanket", "can't
reach in mist". Where adds three moments to the parcel:

| Moment | Motion | Reduced motion |
|---|---|---|
| **Lands** (a task starts on a computer) | a parcel with the task's short title on a clay tag leaves home's grass, crosses that bridge (0.9 s, ease-out), lands with the equip's squash (1.08 × 0.94, 120 ms) and a soft tock; the tag fades after 1.2 s; then the usual steady crossing (40 pt/s) while it works. A task on the home drops onto home's grass beside Ducter (a 0.4 s hop) | the parcel appears on the island; the tag shows 1.2 s |
| **Waits** (its computer sleeps) | the parcel stays at the home end of that bridge, still, its tag **在等**; the island breathes under its blanket. It hasn't gone there yet, and the picture says so | same, still |
| **Moves** | the parcel lifts off the old island, crosses back to home (0.7 s), rests 150 ms beside Ducter (the hand-over), crosses the other bridge (0.7 s), lands with the squash; the old bridge's flow stops | the parcel fades out on one island and in on the other (200 ms); the tag says **搬到 hel 上了** |

Routing a move **through home** is literal: there are no bridges between islands, the work
goes home and out again (the branch through the remote, the brief through the home). A direct
arc across the water would say the computers talk to each other, and that sign-ins or files go
along (false).

**The same strip in the switch sheet** (§6.2) plays Lands and Moves at the sheet's scale.

## 10. Visual vocabulary: reused, nothing new

AGENTS.md's metaphor process applies to a new visual concept. This note introduces none: the
islands, bridges, parcels, coins on islands, blanket and mist are D81's (research/33's 96
rater calls), and the coins are D146's. Two new *states* of existing things: a parcel carries
its task's title on a clay tag for a moment (words on tags is ui.md's rule for the stage), and
a parcel waits at the home end of a bridge. Considered and rejected: a new "task pebble" token
(E3 and A3's older wording, from before the Isles): it would collide with the Pebble theme and
the partner's pebble face, and its "skip in an arc" from island to island implies a direct
path that doesn't exist. E3 and A3's motion lines now point here. Owed: the human comprehension
test of the stage (D81's open item) should include one Lands and one Moves clip (todo).

## 11. Failure and offline

| What | Shown | Then |
|---|---|---|
| The only computer that can do it is asleep | **在等 · MacBook 睡着了**, parcel waiting at the bridge | starts on wake, no push (A3) |
| It can't be reached past 2 min | **在等 · MacBook 连不上**, mist | A3: one decision per computer when it matters |
| The agent was signed out there since | greyed in the sheet: **没登录** | re-ranked at start; your pin asks (`where.pin_blocked`) |
| Ducter on that computer is too old for browser or app tasks | greyed: **{device} 上的 Ducter 旧了，更新一下就能用** with **更新** (D148) | — |
| The site needs a sign-in in Ducter's own browser | D151's card **需要你登录一下 {site}** | the user signs in themselves; the agent is blind meanwhile |
| A move can't push the branch | E3 `move.need_push` | ask |
| Nobody can do it anywhere | **现在没有 AI agent 能接这个任务。** (D128) | the reason per computer in the sheet |

## 12. Safety

1. **A worker never reads the conversation.** It receives the brief (the user's words, the
   decisions, scope) and read tools scoped to its own task through the home's `/mcp`
   (system.md "Placement"; D155 (3): a worker reaches only `/worker` and `/mcp`, never the
   conversation). The Log, the partner and Mem stay on the home. Unchanged, now said plainly
   because more tasks will run on the Mac worker.
2. **Sign-ins stay on their computer.** No browser profile, cookie or harness login is ever
   copied between computers (private research, 2026-11-08), research/29). A task that needs the user's sign-ins
   runs where they are, or the user signs in again there themselves (D151).
3. **Never widen access silently.** Picking or moving toward the user's Chrome, or a computer
   signed in as them, needs their pick, their rule or their Go. A tie goes to the least access.
4. **The user's Chrome is used in a window of its own** (D130 (4)), and D62's Go for submitting,
   posting, booking and paying holds everywhere.
5. **Uncommitted work crosses through the home**, never through origin (D1146, `carry.md`).
6. **Honest isolation** (principle 18): the where line says **用你的 Chrome** whenever it is the
   user's signed-in browser.

## 13. What to build (built 2026-11-10 in this order; status in §16)

1. Lift "browser places run on this machine only" for workers (`runner.ts:924`; D155 (3) keeps
   it on the roadmap): a worker's 上网 reports `where: chrome | ducter` like the home's. **First**,
   since a MacBook switched on by D155 otherwise loses "your Chrome" for every task.
2. Devices frame: `alwaysOn`, and a worker's Signed-in sites.
3. `fw_candidates` over (computer × agent); `Candidate.device`, `waits`; `BodyWhy.where`.
4. `task_open {needs}`; the partner's `[devices]` line gains abilities and sleep; persona rule:
   pass needs, name a computer only when the user did.
5. Meta line "在 {device} 上" whenever two or more computers run tasks (both clients).
6. The switch sheet's island strip and grouped list; New task's computer part.
7. Queue a task for a sleeping worker instead of refusing it (system.md "Not yet").
8. "Move before closing", the move hop on the stage.

## 14. The author's calls (decided 2026-11-10: every default taken)

The author's answer: "按建议，第一性原理把事情都做好，给用户最优雅体验和情绪价值". Each default below
is now the rule, and the rest of this note already follows it.

1. **Public browsing when both are awake:** Ducter's own browser on hel (least access, and it
   never types into the user's windows, research/38 B2) or the MacBook through Codex's native
   tools (D130's "make the most of Codex")? **Default: hel's own browser**; the user's Chrome only
   when the task needs their sign-ins. D130 stays the rule *within* a computer.
2. **Saying where:** on every task once there are two computers, or only when it isn't the home?
   **Default: every task.**
3. **"我要合电脑了":** default **move** (the user stated the intent) or **ask**? **Default: one
   decision, default move**, moving only what doesn't widen access.
4. **New task:** a computer part on the chip (this note) or a fourth row? **Default: the chip part**,
   shown only when the choice is real.
5. **Long work prefers a computer that doesn't sleep**, even when a laptop is awake and would be
   faster to start? **Default: yes.**
6. **The island strip in the switch sheet** (§6.2): it makes "where" something you see and tap,
   at the cost of about 270 px of sheet. Or the grouped list alone, islands only on Devices?
   **Default: the strip on the desktop when two or more computers run tasks; the list alone on
   the phone.**

## 15. Prototype review (2026-11-10, against the north star)

Shots in `.shots/where/` (full pages zh/en at 1×, zh at 2×, `isles-sequence.png` for Lands and
Moves, the switch sheet with a MacBook row picked, New task with the computer list open).

- **好用:** the common cases (W1, W2, W4) need no choice; the New task card for one computer is
  identical to today's. Good.
- **顺滑:** one line on the task; the coin that brings its computer along reads naturally. The
  English chips wrap to a second line on the 540 px card (`No folder · hel` alone); the real card
  is wider. Watch it in the build.
- **赏心悦目:** the islands are the real clay; the prototype's bridges are flat SVG planks, not
  the stage's clay bridges, and the parcel is small at the sheet's scale (about 13 px). The build
  should draw the parcel at the stage's own size and let the title tag carry the moment.
- **放心:** the widen line ("会用你的 Chrome，你登录着的网站它都能用。") is the most important
  sentence on the page and reads clearly in the accent ink. The ask's default line under the
  buttons is quiet enough.
- **惊喜:** the move that goes home and out again reads as one continuous hop; the "never needed
  to move" moment (W6) is only told, not shown. A later prototype pass could show the lid closing
  over a stage where nothing stops.


## 16. Build status (2026-11-10)

Built in §13's order, one commit per step, tested with fakes (fake workers over an in-process link,
a fake Chrome behind the CDP tunnel, fake clocks); not yet run on hel and the MacBook (todo).
Shots: `.shots/where-built/` (Mac `mac-*-{zh,en}.png` from `TestWhereShots`; phone `phone-*` from
`apps/web/demo-where.ts` driven headless), outside git (D75).

| Step | Built | Where | Left (todo) |
|---|---|---|---|
| 1. Browser places on a worker | the worker builds the browser (D130 native first, cua-driver, D151 Ducter's own); Ducter's own browser on a worker is driven over the worker socket (CDP down, events up), so tools, blind rule and the live view's frames are the home's code; 上网 and `alwaysOn` per computer, set on that computer; `worker_old` for an older Ducter | `core/src/browser/remote.ts`, `core/src/worker-browse.ts`, `runner/src/worker-host.ts`, `runner/src/remote.ts` | live check; a worker's Signed-in sites in Settings; evidence screenshots land on the home |
| 2. Needs and one ranking | `task_open needs`; (computer × agent × model) ranked as §4.3; one reason (`BodyWhy.where`); a named computer holds even asleep; the `[devices]` line says how each browses and whether it sleeps; a rule may name a computer | `core/src/candidates.ts`, `core/src/loadout.ts`, `partner/src/partner.ts` | partner eval W1–W6; continuity as a real signal; a repo on two computers |
| 3. Say it | the where line on the opened task (both clients) with what it uses; why on hover (Mac) or tap (phone); On hand rows name the computer; the switch-on line | `apps/desktop/internal/views/where.go`, `apps/web/src/where.ts` | — |
| 4. Ask only when it matters | a task waits for its computer (在等 · MacBook 睡着了) and starts when it is back; the one-line ask with Hold (等它醒) as the default, no countdown; Go re-places it; the user's own pick that waits; widening said on the card | `runner/src/runner.ts` (`waitThere`, `askWhere`, `moveWaiting`), `core/src/decisions.ts` | waiting across a home restart |
| 5. Change it | the card at the composer (D1144): 哪台电脑 and 谁来做, one Go; the move (no repo: free; repo: push, fetch on the target; folder: never) | `runner.moveTask`, `steer.go`, `composertune.go`, `steer.ts`, `composer-tune.tsx` | — |
| 6. New task | the computer part on No folder; 在哪台电脑上做; an agent on another computer brings it along | `newtaskwhere.go`, `views.tsx` `NewTaskSheet` | a repo on two computers |
| 7. 我要合电脑了 | one card, Go (move) by default after 90 s, never toward more access; `move_before_closing` for the partner; 合上之前搬走 on a working laptop's card | `core/src/closing.ts` | the Mac's willSleep as the trigger for this card (D293 sends `{t:"sleep"}` at willSleep, so the computer reads 睡着了 at once, but nothing offers the move then yet) |
| 8. Motion | Lands (0.9 s, squash, title tag 1.2 s), Waits (still at the home end, 在等), Moves (home, a rest, out again); reduced motion shows the parcel where it is with its tag | `isles_where.go`, `isles.go` | the human comprehension test (D81) |

Copy as built: `apps/desktop/internal/i18n/where.go` (the web client's table is generated from it),
with §8's keys and these added in the build: `where.reason.no_signin` (用不着你的登录，{device} 自己的
浏览器就够了), `where.reason.home` (Ducter 就在 {device} 上运行), `where.reason.you` / `.rule`,
`where.ask.*` (the ask's question, Go, Hold, the default line), `where.waiting` ({device} 睡着了),
`switch.cant.web`, `switch.waits.away`, `switch.move.plain` / `.signin`, `move.closing.*` (搬走 · 先不搬),
`isles.tag.*` (在等 · 搬到 {device} 上了). `switch.move.explain` says "推上去" without the remote's name
(the client doesn't know it).

D161 (2026-11-10) restyles two of these surfaces in its coin language: 换谁来做 with two or more
computers says **换谁，也可以换一台电脑 / Someone else, or another computer** under its title, and
each group head is the device's mini card (its clay, name and state; asleep in dusk ink), on the
Mac and the phone (`design/ui-devices-card.md` §6, §12).

## 17. Adding a computer for tasks (D347; entry, look and name D358)

Where a task can run is only as wide as the computers Ducter has. Adding one is its own moment:
**加一台做事的电脑 / Add a computer for tasks** (was 借一台电脑来干活 / Lend a computer: 借 read as
"handed over, no longer yours", research/128).

**Who.** The author: the home is hel, a public server; a Linux box on the home network has no
public address and no Tailscale. The consumer: a NAS, an old Mac. The heavy developer whose beefy
machine is a Windows PC (issue #270). The fresh user never reads "worker". **Felt before:** possible (a worker dials out, so it only needs outbound access to the
home's address) but four manual steps and no sign it arrived. **After:** one line, the app
waiting for it, the computer arriving with its name, system and signed-in agents.

**The address.** The home offers the address the other computer can dial: its public one
(domain, tunnel, tailnet) when it has one, which also serves a computer on the same home network;
else its own network address when it listens on the network (`sameNetwork`: both on one
network); else none, and the sheet asks for 从外面连 first. A Mac home listens only to itself by
default, so a Mac home without From outside has nothing to offer (todo: opening it to its network
on demand).

**The flow** (web and Mac, the same): 你的设备 › **加一台设备 / Add a device** › **让 {name} 在上面做事 /
For {name} to do tasks on** (D358), or Settings, or the partner's card → **是哪种电脑？/ What kind of computer?** (A Mac:
the app's own switch on that Mac first, else the line; A Linux server: the line; A Windows PC: the
PowerShell line, after Git for Windows) → the line with Copy, what it does, the code's minutes
left, the same-network note, **让你的 AI agent 来装 / Let your AI agent do it** → **在等它连上… / Waiting for it to connect…** (`lend` `waiting`) →
**连上了，正在开好… / Joined. Starting up…** (`joined`: the code was traded) → **{name} 来了 /
{name} is here** (`here`: its worker said hello) with 改名字 / Rename. **没连上？/ Didn't connect?**
folds the four failures. A code that lapses while waiting shows **这个码过期了。/ This code
expired.** with **换一个新码 / New code**.

**Where it starts.** 你的设备's one **加一台设备** row (its sheet asks what the device is for, D358),
Settings › 在哪儿运行, and the partner's lend card (a ```ducter-ui `{"type":"lend"}`
block) when the person asks to add a computer. The partner says nothing as it arrives.

**The line** (`apps/site/public/install.sh` `worker` mode → `ducter worker … --service`): reach
check, install unless this version is there, join (kept if the saved one still works), the
service (a system unit as root; on Windows, a per-user Scheduled Task, with the per-user Run key
as the fallback when Windows refuses the task). Safe to paste twice.

**A Windows PC (D684, #270; research/250).** The third kind, 一台 Windows 电脑 / A Windows PC,
is native Windows (not WSL): tasks run in the person's Windows folders with their Windows tools.
It needs Git for Windows (`winget install --id Git.Git -e`) and one AI agent installed the normal
way; the sheet says both. The line is PowerShell, run as a string so no execution-policy change is
needed: `& ([scriptblock]::Create((irm https://ducter.ai/install.ps1))) worker <address> --code
<code>`. It installs under `%LOCALAPPDATA%\Programs\Ducter`, checks SHA-256, adds that folder to
the user's PATH once, and joins. The worker starts at logon from a per-user Scheduled Task
(LeastPrivilege, InteractiveToken, Priority 4, `conhost --headless`); if Windows refuses
to register it, Ducter detects that and writes the per-user Run key instead, starts it at once
(hidden). Both run the worker under its `--keep` parent, which restarts it after a non-zero exit
and records its pid (Task Scheduler's RestartOnFailure covers only a launch that fails, never the
program's exit code; research/256). `ducter service status --worker` and `uninstall --worker` read and remove
both. Because Ducter cannot install agents on Windows yet (no win32 Node asset), the sheet shows
each agent's own install line rather than 装上; the agent is found within seconds once installed.
A compiled Windows worker updates itself from 0.1.109 on: the card's 更新, Update all and the night
reach it like a Linux worker, and a row that can't says why with the one line to run (D690).


**Its AI agents (D363, research/132).** A computer that just joined usually has none. The sheet's
last step asks **装上哪些 AI？/ Which AIs should it have?** (Codex and Claude Code checked, pi not),
**装上 / Install** or **以后再说 / Later**; then each agent as a row arriving (正在装上… / 等着装), its
**登录 / Sign in** in place (Codex's link and code; Claude's link and the code pasted back; pi's line
for that computer's terminal), and **{name} 可以干活了 / {name} is ready for tasks** once one is
signed in. Every device card has the same rows (安装 in Add an AI's detail, 登录 on a coin not signed
in). Ducter installs into `<data>/tools` there (its own pinned Node, each agent's npm package at the
version it verified; no sudo), and finds the person's own copies: the worker's PATH is widened with
the login shell's PATH and the usual per-user folders, and it looks again within seconds of a
change (a fingerprint every 5 s, a real probe when it moves, and when a card opens).

**Signing in there (D518).** The sign-in in a row is two numbered steps in the agent's own words
(open the link; the code pasted back with **确认登录 / Confirm**, or Codex's code entered on the
page) and one alive line with the agent's coin that says what it waits for and how long it still
waits (**等你在页面上登录… · 还剩 15 分钟**). When the agent's sign-in ends well Ducter asks the agent
itself (`claude auth status`, fresh, never the card's cached probe): **正在和 Claude Code 确认…**, then
**登录好了** and the row, its coin and the island read signed in at once, or **{agent} 说登录完了，但它
自己查还是未登录。** with 再试一次. A wrong code asks again; a pasted code with no answer stops after
90 s, a sign-in left waiting after 15 minutes, each saying so with 再试一次. Every probe of a home runs
with the PATH as it is now, so an agent Ducter put in its tools folder while running is seen (hel,
2026-11-24: it never was, and read 未登录 although claude was signed in).

**Antigravity's sign-in (D523, research/223).** It runs on the agy the card trusts: the first copy
whose own `--version` is a release at or above OAR's floor, never the desktop app's old editor link
that may come first on the shell's PATH. A copy older than 1.5.9 runs its own `agy update` first.
agy opens no browser by itself on either a Mac or Linux (a do-nothing `open` / `xdg-open` goes first
on its PATH); the link is opened wherever the person is. The sign-in keeps the desktop session's bus
(`DBUS_SESSION_BUS_ADDRESS`), so agy keeps its sign-in where the card and every task look, and
passes `--gemini-dir` when `GEMINI_HOME` is set. Its confirm is `agy models`: signed in, signed out
(not_seen), or no answer from Google, which ends **{agent} 登录完了，但它连不上自己的服务来确认，多半是网络或代理。看看那台电脑的网络，再试一次。** with 再试一次, never a bare 未登录.
Each step leaves one `[sign-in] <agent>: …` line in that computer's log (never the link or a code).

**DeepSeek Harness (D371, research/140).** Found inside its Mac app too (the `dsh` it carries, never
on PATH; such a copy **随 DeepSeek Harness app 更新** and Ducter never updates it), and the home looks
every 5 s like a worker, its fingerprint including DeepSeek Harness's own credential file. Signed in
means a DeepSeek key or the DeepSeek account its app signed in with; with only the account its
sessions run the account's model route, and a home of Ducter's reads the person's own credential file
where it is. Its 登录 opens the app on that Mac (when there) and takes a pasted DeepSeek API key,
checked and kept only on that computer; the row turns ready by itself either way. 安装 puts its
command line in Ducter's folder (about 1.3 GB, said before the tap); the lend sheet offers it unchecked.

**The look (D358).** The sheet is clay, not a form: the kind question as two clay cards; the computer's
own clay over every step, its pose the state (asleep under its blanket while the line is made, a ripple
under it while it is waited for, awake with one swell as it joins, floating once here, grey when the code
ran out or nothing outside reaches the home); the three steps **复制这一行 · 粘到它的终端里 · 它会自己连上来**
as a numbered row; the line in the app's ink code block with Copy; the agent's way and 没连上？ as folds;
each failure one sentence and one button under the clay (D353's 没有回应 / 没能给出一个码 with 再试一次).
Back is an arrow, one step. Reduced motion keeps the clay still.

**The words for the computers (D358, research/128).** The home: **{name} 在这台上运行 / {name} runs here**;
a computer that does tasks: **帮你做事 / Does tasks for you** (D556: it serves the person, whichever of
several partners is shown; was **帮 {name} 做事**), never a machine's name. Where a computer is added or switched on, one line says it never sees the conversation.

## 18. A repository is named by its remote, never guessed by path (D395)

**Who.** The author's first real hand-off (hel, 2026-11-19): a GitHub to-do on `nowledge-co/mem`,
「10559 帮我用 codex astra 仔细做一下」. The partner guessed `/root/dev/mem` on the home (a server
with git and no clones); the task failed at once with 没成 and a bare worktree path, and 再试一次
would have failed the same way. The fresh user has never cloned anything and should never need to.
**Felt before:** let down on the very first try, then asked "以后…直接接下？" beside the failure.
**After:** the task starts where the code is, or Ducter clones it first and says so in one line.

**One resolver** (`packages/core/src/repo-where.ts`), used by task_open's pre-flight, a to-do handed
over from On hand (`task_new` `handed`), the pile's hand-over, 再试一次 on a task that couldn't
start, and D385's hand-over of several (the sheet's Where default, and the place each of its tasks opens in; `HandWhere.clone` when it is cloned there first). Its order generalizes D385's:

1. a computer the person named, as the partner recorded it (task_open's `where`, D477), or the
   place's own device when the partner set one; when that computer can't read the repository the
   facts go back to the partner (which computers have a copy), never a quiet move elsewhere (D477);
2. a where-rule (a rule with a computer whose words match the work);
2b. (D510) the computer **新任务默认 / New tasks start** names, when it is awake: its own copy, else a
   clone there when its own git can read it; otherwise the next step decides, as before;
2c. (D538, §24) a 多放 / prefer computer rule's computer for this work (it has room when the work is
   heavy); a 少放 / avoid rule's computer, and for heavy work a computer without room, is passed over
   in the steps below while another can take it;
3. with no computer named, a computer that has a clone: the one that builds first (a Mac 2, a
   worker 1, a server home 0), then the most recently touched copy (which of several on
   one computer: §18.1); for heavy work whose only copies
   are where there is no room, a fresh clone where there is (D538); where it went is said back to
   the partner as a fact (the tool result's `where`, D477), so its words match what happened;
4. no clone anywhere: clone it on the best computer whose own git can read it (`git ls-remote`, its
   own gh sign-in or credentials, no prompt) into that computer's Ducter folder
   (`place.clone`, provisioned by the runner before the worktree);
5. no computer can read it: no task; the partner asks once (sign in to GitHub on a computer, or say
   where the code is).

A place the caller gave stays when it checks out on its computer (it exists, is a git repository,
its origin is the repository); a worker that is away keeps its place (D157 waits). A path the model
guessed never wins over a copy found.

**Which clones of <remote>** is one cheap question to every computer: the home answers itself, a
worker by its `clones` op (`protocol/src/clones.ts`). It looks in the Ducter folder's projects and the
folders people keep code in (`~/dev`, `~/code`, `~/src`, `~/projects`, `~/work`, `~/repos`, `~/git`,
`~/github`, `~/Developer`, `~/workspace`, `~/Documents/GitHub`, `~/go/src/<host>/<owner>`, two levels
deep, and the home folder's top), reads only `.git/config`'s origin, and sends back only the copies
whose origin is the asked repository: the rest of the disk never leaves the computer. Answers are
kept 10 minutes; 再试一次 asks again.

**Pre-flight.** task_open resolves the repository from the place's `remote`, the to-do taken this turn,
or a GitHub address in the words, and checks the place before the task exists. A place it can't fix
returns an error the model can act on ("give the repository as remote, or ask"), never a task that
fails at start. D120's early open happens only for a place on the home that is that repository now.

### 18.1 A computer that has the code never downloads it again (D1127)

**Who.** The author, 2026-12-24: a task on `mem` failed on a Mac that has three copies of it. **Felt
before:** four tries, a 940 MB clone over a slow line each time, each stopped at ten minutes, and "do we
not have this here already?" **After:** it starts in seconds from what is on the disk; on a bad line it
still starts.

What went wrong was not one step but one missing idea: nothing in Ducter knew what a copy *holds*. A
copy made with `--filter=blob:none` is a full project to look at, and may still have to fetch files
the moment a working copy is made. So the idea is stated once, on the computer that has the copy
(`protocol/src/copy.ts`), and every step below uses it:

- **Start point:** the newer of the local base and origin's base *as this computer last saw it*
  (D908's rule for follow-ups, now for new work too): origin's when the local one is behind or
  absent; the local one when it holds commits origin lacks. A base said as a commit, a tag or
  `origin/x` is used as said; a branch said by name stays that branch. In a shallow copy, whose cut
  history cannot say which contains which, the one committed later. **New work fetches nothing
  first:** a fetch would tie every start to the line, and in a partial copy it makes a complete base
  incomplete.
- **Complete:** every file of that start point is on the disk
  (`git rev-list --objects --missing=print`, which never touches the network; the author's
  three real copies, the largest 50 GB with 718 working copies, are all looked at in 1.5 s on a busy Mac).

**Seen at all.** A copy is found by its `.git/config`, read up to 16 MB. The author's main copy had
passed the old 256 KB (git keeps a section per branch, and Ducter makes a branch per task), and from then
on Ducter did not know it was there.

**A name already there.** A start that failed leaves its empty branch behind, at the commit that was new
then. The next start uses that name again and begins it at today's start point, only when the branch is
Ducter's own (`ducter/…`), was never pushed, has no commit of its own and is checked out nowhere; this is
checked again as the working copy is made. Any other branch of that name is left as it is, and the work
takes the next free name. A folder is the same: `projects/<name>` that holds another repository of that
name is never taken for the clone's; the clone goes to `<name>-2`. The other copy a computer named
after a failure is where the next start goes, without asking again by address which repository it is (a
git config may reach the host by another one).

**Which copy on a computer.** That computer orders its own copies, and the home keeps its order:
complete ones first, then the later start point, then the one touched last. A complete copy whose
start point is more than 14 days behind the freshest one there does not count as complete: old code
is not worth a download saved. All copies are looked at together, within 4 s; one that did not answer
in time counts after the complete ones. An older worker answers in its own order, last touched first,
as before. Which *computer* is still §18's order. When Ducter picks the copy and nobody named a base,
the base is the project's default branch, never whatever happens to be checked out there.

**The computer has the last word.** Asked to clone what it already has (the home's question timed out,
or an older home), it uses its own copy. Only a Git address added by hand clones as asked.

**Making the working copy.** Files the start point still lacks are fetched first, as one download git
reports on, then the working copy is made from the disk. So a line that breaks is known as that
(`cant.download`), and never blamed on the agent.

**A start that failed** (self-repair.md's ladder): where the computer has a copy, a clone is neither a
rung nor a button. The next try there is another copy of its own that this task has not tried, else
the same one again; then the partner, with the facts. Ducter's own retry never leaves that computer
(D477).

**A download ends when nothing arrives, not when it takes long.** Git's own progress is the sign: five
minutes with none and it is stopped, however long it ran. The worker tells the home it is still
getting somewhere (a `going` frame for that request, at most every 15 s), and the home's wait starts
again from there: ten minutes without word, not ten minutes in all. A worker from before says
nothing and gets the ten minutes it always had.

## 19. The partner places work from a true world, and records what the person said (D477, proposed)

**Who.** hel, 2026-11-22: 「用 hel 上的 agy 细审 Nowledge Mem 的长文案，只在 hel 上做，不要用 Mac」. The
code was only on the Mac; hel could clone it; Antigravity was signed in on hel. A thoughtful partner
clones it on hel and starts. The partner instead saw no code facts, and code then decided three
times for it (a missing folder reopened, a copy found on the Mac won, the rethink moved the work),
and it told the person something false. D476 patched it with regexes over the person's words and
name matching; both were reverted. **After:** the partner sees the world and decides; code holds
what it recorded.

- **What it sees** (`[devices]`, every turn while there are other computers, ≈180 tokens for two):
  each computer with its state, its agents (signed in, or installed but not), and the code Ducter
  knows is on it with origins (the person's projects, the repositories tasks worked in; never a
  place that turned out not to be there), the home included (`codeOn`, `homeDevice`).
- **What it records** (task_open): `place.remote` (the repository it judged the person means),
  `place.device` (the computer the words or the facts settle), `where` (what the person said about
  computers: `on`, `only`, `not`, by name), `replaces` (the task whose work it opens again).
  Core checks the names exactly against the home's computers (an unknown name goes back), keeps
  the bound on the task, and enforces it in pre-flight, the chooser, a failed start's card, the
  mender and every task that replaces it. No code reads the person's words for it.
- **Preparation, not failure:** code not on the computer the work belongs on is cloned there first
  (the recorded repository); a folder missing with no repository recorded goes back to the partner
  with the pointer to `[devices]`, never a guessed path and never a name match.
- **Never a move by itself:** Ducter's own mends no longer start the work on another computer that
  has a copy; that is the partner's call, from the facts, within the person's word.
- **A retry goes through the same placement (D479).** hel, 2026-11-22: 「再试试」 replying to an old
  task (opened before `where` was recorded) that couldn't start in /root/dev/mem: task_send sent it
  back to that missing folder, it failed again, and the partner said hel had a Mem repository (it
  had none). Now a task that couldn't start on its place (`no_folder`, `no_repo`, `clone_failed`)
  is checked like a new open before anything is sent; when its place still doesn't hold, nothing
  is sent and the partner hears the facts and the verb: task_open with `replaces` (the old task's
  word on where carries over), `place.remote` and `place.device`. The task it replaces is recorded
  on the new one and, when it had failed, set aside as superseded (no title comparison). Every
  task_open result says where it opened, as a fact (`opened`: the computer by name, the folder,
  what is cloned there first), and a send to a finished task says where it goes back to work
  (`backTo`), so the partner has nothing to claim beyond them.

**When it still can't start** (a folder removed between the check and the start): the runner asks
core why (`places.cantStart`), and the card says **没能开始：{computer} 上没有 {repo} 的代码 /
Couldn't start: {computer} has no copy of {repo}** with what fixes it: **在 {computer} 上做 / Do it
on {computer}** (another copy), **拉一份到 {computer} 上 / Clone it onto {computer}** (D472); with neither, **再试一次 / Try
again** re-resolves. 换谁来做 opens the card at the composer (D1144). The living line says the same cause.
The clone, when it happens at open, is said by Ducter's code under the ack, once: **{repo} 的代码还
没在哪台电脑上，我先在 {computer} 上拉一份。**

**Every start failure has a card (D415).** hel, 2026-11-20: a hand-over's task failed on the MacBook
with git's own text (`fatal: Unable to create '…/.git/worktrees/通用设置/index.lock': File exists`)
and the card said only 没能开始 and a path. The runner now reads every start failure into a word
(`startProblem`): the place's three above, **busy** (another git kept the repository's lock the whole
time), **agent** (its agent didn't start: its program, a sign-in, a session), **away** (its computer
went away), **other**. Each has its line, a muted line under it (the agent's own words; what the fix
does), and its taps: **清掉旧的再试 / Clear it and try again** for a lock git left (removed only when
no git is running on that computer), **在 X 上做** when another computer has the copy, and **再试一次**,
which asks the computers again, fresh. The raw message stays in the task's own steps.

**The real reason, the real fix (D472).** hel, 2026-11-22: an Antigravity task opened in
/root/dev/mem on Hetzner Server, which had no such folder; the page said 没成 with 再试一次, each
attempt only 没能开始, and the author had to ask the partner why. The reason was known and hidden: an
On hand snapshot rebuilt the task's state without its `cant`. Now the snapshot keeps it, and one
source per client (`apps/web/src/cant.tsx`, `apps/desktop/internal/views/cant.go`) gives the page,
each attempt's step and D467's brief the same line and fixes, the real one first: a missing folder
offers **拉一份到 {computer} 上** (the repository known from the words, the to-do, or a project of
that name with an origin) and **选 {computer} 上的文件夹** (D455's sheet on that computer; the folder
chosen there is where it starts, `task_action start_in`); **not_installed**, **signed_out** and
**old** (that computer's Ducter) have their own words with 装 / 登录 / 更新 there; words that named
another computer offer **换到 {computer} 上做**; **other** names the agent and the computer, the first
line under it and **看看为什么** for a few lines more. Before the task exists, task_open's pre-flight
looks for a folder place's folder on its computer (4 s at most; offline goes ahead and waits) and
returns an error the partner turns into one line: clone it there, or which folder. One start again
runs at a time (a second tap while it starts is the same start; each client holds a tap for 2 s),
and an early open that failed before its brief keeps the brief for the start again.

**A worktree is made so it can't collide (D415).** Its branch names its to-do: `ducter/<issue
number>-<slug>` (several: their numbers first), never a group's subject; the slug is ASCII words
the cheapest model wrote from the title (D522, `ducter/11028-embedding-one-model`), and the number
alone when no model answers. A branch already there is used again only when it carries nothing (no commit past
its base, checked out nowhere: what a start that failed left); one with work on it, or checked out,
gets the next free `-2`, `-3` (the folder the same). A `git worktree add` that meets another git's
lock is tried again (four times, waits growing); a lock older than ten minutes with no git running
is one a dead git left and is cleared; a fresh one that stays is the card's busy. Ducter's own reads
of a worktree (the Mac's changes, the workbench) run with `GIT_OPTIONAL_LOCKS=0`, so a diff never
takes the index lock, and the Mac reads nothing while a task's place is still being made: hel's lock
was the Mac app's own changes pane reading the new worktree while git was filling it. Nothing else in
the person's repository is touched (no `worktree prune`, no other lock).

**Words to a task that never started start it (D415).** hel's 改进 Mem 常规设置页 failed yesterday on
a path the partner guessed; the author's reply today was taken as a resume of a session that never
existed (`Codex session directory does not exist`). Now a message (or 再试一次) to a task whose agent
never started asks the computers again (as 再试一次 does) and starts it there: its brief first, the
person's words after it as the latest message.

**Effort in words.** 「仔细」「认真」「好好做」/ "carefully", "thoroughly" open the task at high
effort (D387's highest level that isn't extreme; a model without it takes medium), and its brief
asks it to check its work before reporting; 「快速」「随便看看」/ "quick look" open it at low.
Only the person's words count, as the partner reads them: it sets task_open's `effort` (D478); no
code reads the words for it.

## 20. The world line grows: usage limits and live work; replaces retires by id (D478, D477 phase 2b)

**Who.** The developer whose Claude Code ran out at 21:40 with Codex signed in on the same Mac
(`wp-quota-switch-zh`): before, the partner saw a failed report and nothing else, and waited for
23:00 or asked. **After:** it sees the limit and who has room, and carries the work on itself.

- **Usage limits per computer** (`core/src/agent-limits.ts`, `api.agentLimits`): each agent on each
  computer is **used up until {time}** (or with the reset unknown) or has **room left**, from three
  true sources only: the runner's own limit hits on the computer the task ran on, the armed limit
  waits (a task resting until the reset; they outlive a restart), and the home's account reads as
  last read or heard (D288; never a read per turn). A hit on the home asks its other signed-in agents
  for their accounts once (the book caches each read). In `[devices]` after the agent's name:
  `claude-code (used up until 23:00), codex (room left)`. A home alone shows the line only while one
  of its agents is used up. The reset said is the reset itself, never the wait's wake a minute later.
- **Live work** (`[live]`, every turn while any task is at work, at most 8): each live task's id,
  title, agent, computer (named only when there are other computers) and what it waits on (**resting
  until {agent}'s limit resets ({time})**, **waiting on the user**, queued, working). A warm session
  sees the same truth a fresh one does.
- **The user's setting, said with it.** While an agent is used up, `[devices]` says what the user
  chose (D297): its task is handed to another signed-in agent at once, or it waits for the reset and
  handing it on is theirs to choose, so the partner offers once rather than deciding for them.
- **Nothing switches by itself.** D297's limit wait and the person's own **limitHandoff** setting
  are unchanged; a carry-on with another agent the person didn't choose is the partner's judgment
  from these facts (task_switch), never a rung in code.
- **replaces retires by id** (`core/src/replaces.ts`, `api.replaced`): a task opened with
  `replaces: <id>` sets that one aside when it didn't work out (superseded) and takes a finished
  one off On hand (D454's Remove, with its undo; Past tasks keeps it). One still at work is left as
  it is, and the tool result tells the partner so (task_stop it if this one takes its place). The
  mender's title-overlap supersede is gone.

## 21. The same model another way: a limit is one account's (D503)

**Who.** The developer with Claude Code signed in on the MacBook and on hel to two different
accounts, whose task runs out at 21:40. **Before:** the task rested until 23:00 while hel's account
sat empty. **After:** it goes on on hel at once, with the same model, and the task's lines say so
once. Research: research/219.

- **Who is signed in, per computer.** Each computer's probe keeps a fingerprint of each agent's
  account (`DeviceHarness.account`, `core/src/harness-probe.ts` `accountPrint`): Claude Code's
  `auth status` email and org, Codex's `auth.json` account id, hashed; nothing else leaves the
  computer. A worker sends it in its hello; an older worker sends none and is never a route.
- **The routes** (`core/src/routes.ts` `sameModelRoutes`): the same agent on another awake
  computer, signed in to a different known account that no computer said is used up, not paid
  per use, offering the model when it lists its models, and taking the task by D157's own ranking.
  Most room left first, then the soonest reset.
- **At a limit hit** (`core/src/limits.ts`, OAR's `quota`; a throttle is not moved): the first
  route takes the task by §7's move, before D297's wait or hand-off; with none, D297 is unchanged.
  The task's lines say it: **{agent} 的额度用完了 / {agent}'s limit ran out**, then
  **换到 {computer} 接着做 / Continued on {computer}**. The partner gets a hidden note.
- **The partner's headroom** (`core/src/loadout.ts` `keepForPartner`): a new task the ranking put
  on the home's account the partner thinks with, while that account (as last read) has only D89's
  reserve left, goes to a route instead when there is one; the person's own pick, a computer they
  named and a folder task stay where they are.
- **Another account on the same computer** (D820, built with fakes): an extra Claude Code or
  Codex account is a folder Ducter keeps (`<dataDir>/accounts/<agent>/<n>`, named by
  `CLAUDE_CONFIG_DIR` / `CODEX_HOME`, `protocol/src/harnesses.ts`), signed in on the agent's own
  sign-in from **另一个 {agent} 账号 / Another {agent} account** where an account already shows. Each
  account is read in its own folder, is a row of its own in the ranking (its own room), and at a
  limit hit comes first: the session file is copied into the other folder and the same session
  resumes there (`runner/src/account-carry.ts`), with **换到 {who} 接着做 / Continued on {who}**.
  The home only; that a copied session resumes in the other folder is INFERRED until the live check.
- **Not yet:** other accounts on workers, a key as a route the person agrees to, the partner's own
  turns on another account (`design/todo.md`).

## 22. A server home signs in through your Mac's browser (D505 and its rev.)

**Who.** The author: hel is the home (a server, Ducter's own browser, none of his sign-ins), the
MacBook a worker whose Chrome is signed in everywhere. Every server-mode user is in the same
place. **Before:** a task on hel that met a sign-in page asked him to sign in on hel, typing a
password through a live view the server relays. **After:** the task goes on in the MacBook's
Chrome, where he usually is signed in already; the cookies stay on the Mac,
and one line says where. Ducter asks once per site before it uses his own Chrome (D505 rev.), then
never again for that site.

- **Who judges.** The model: the partner's `needs.signedIn` (signed in there, or signing up) from the person's words at the start
  (§4.1, W2), or, mid-task, the task's own `browser_ask_sign_in`. Code reads only facts: awake or
  not, which computers browse in the person's own Chrome (`web.where: chrome`) and with which
  agents (`web.agents`), what is known of the site in each Ducter browser (below), whether the
  task's computer is a Mac, which computers the person ruled out.
- **What counts (D1235).** Signing in, signing up, choosing an account, an "are you
  human" check, any step of theirs with a site. It stays in this browser only when the task names
  what would be lost elsewhere (`only_here`), and not even then once the site turned this browser
  away.
- **What is known of a site, per browser** (`core/src/browser/sites.ts`, one record): **seen** (a task
  back on the page quoted words that show the account, `browser_sign_in_result`, checked against the
  page), **refused** (right after a step they did at that site in the task, by its refusal page's address or
  the task's word), or not known (they said Done, or a visit left cookies). An address alone records
  nothing, since any page can lead there, and a refusal never takes the place of an account seen. One
  site's refusal on the way into another (Google's, signing in to a service) is kept for neither: that
  task's cards remember it, from the Log. A name many owners share is not a site: `me.github.io` is one
  of its own. Read by the offer, by `browser_open` (one line,
  so the next task doesn't try the same wall) and by Signed-in sites. A refusal is forgotten when an
  account is seen, the browser's major version or Exit changes, after 30 days, or on the person's word.
- **Where it goes** (`core/src/candidates.ts` `signInRoute`, `loadout.ts` `signInElsewhere`): a
  sign-in asked on a computer that is not a Mac goes to another awake computer that has it: a
  Ducter browser there signed in to the site first (least access), else the person's Chrome on a
  Mac. The task **moves** by §7 (the same agent and model when it is there). Not a remote
  browser step: their own Chrome is reachable only by an agent on that Mac, and driving their real
  profile from the server would put every session one command from leaving it.
- **Asked once per site** (D505 rev.), only when the route is the person's own Chrome: the first
  sign-in at a site is one go/hold card, in the task's language: **{site} 这一步要用你的账号。换到 {computer}，
  在你自己的 Chrome 里接着做？ / This step at {site} needs your account. Continue on {computer}, in your
  own Chrome?** Go **换过去 / Move it there** moves the task and remembers the site (Settings'
  `chromeSites`); Hold **我在这里登录 / I'll sign in here** puts the sign-in card below up where the
  task is; unanswered it waits (A3, no countdown). Later sign-ins at that site move with no card.
  A Ducter browser elsewhere already signed in to the site takes it with no card (nothing widens).
  Never answered on a standing word (D499), a reply or a chat app's button.
- **Turned away**: the same card, opening with **{site} 不接受 {here} 上的浏览器。 / {site} doesn't accept the
  browser on {here}.**, or **通过 Google 登录 {site} 被拒绝了：… / Signing in to {site} through Google was
  refused: …**, its Hold **还是在这里试 / Try here anyway**.
- **A step done is not a failed try.** A password, then a code, then a slider are three steps, each asked
  for here, however many. Only the same step at the same place coming back within ten minutes of the
  person doing it opens the offer again: **你刚在 {here} 上做过这一步，{site} 又要了一次。 / You just did this
  step on {here}, and {site} asks for it again.**, never as a refusal. A step that isn't plainly signing
  in is named in the task's words (**{site} 有一步要你来做：{step}。 / {site} has a step only you can do:
  {step}.**), never as needing their account.
- **A card outlives the task's session.** What its answer needs is on it and in the Log (the page, the
  step, why), never in a running task: after a restart Go still moves it, and whatever goes wrong ends in
  a card, not in a task that waits on nothing.
- **No Mac to go on in now**, said once: asleep (**把它打开，再点「换过去」**, Go looks again and moves it),
  no agent there with their Chrome (what to connect, or which agent to sign in there), or no Mac at all (**请在你自己的浏览器里做完这一步，再点
  「我做完了」**, their word to the task). One or two sentences; only when all the work is after an account or a
  key (`gets`, the task's word) one more says any browser will do, and that a key goes in 密码和银行卡 /
  Passwords & cards, never in the conversation. Asleep is offered before a first try here; the other two only
  after a refusal.
- **Their turn** ends when they say so: the live view closed with the card open wakes nobody, a
  second ask shows the page as they left it, and the task's timer waits (`quiet-wait.ts` `theirTurn`). Work in rounds (an
  Auto) is held only while the page is in their hands; a card left open slows its rounds as any card
  does (30, 60, then every 120 minutes).
- **The remembered sites** are listed in 上网 / Web under Signed-in sites as **直接用你的 Chrome /
  Straight to your Chrome**, one row per site with **移除 / Remove**; a site removed asks again.
- **Still the sign-in card** (D151, as before): a task on a Mac; a step with `only_here` (a code sent for
  this page's form); buying or booking with no Ducter browser elsewhere already signed in to the
  site (D436: never in their Chrome, the pay gate is code only in Ducter's browser); no computer
  that has it; a move that fails.
- **What they see.** The task's move line **换到 {computer} 接着做 / Continued on
  {computer}**, its meta **在 {computer} 上 · 用你的 Chrome**, and on a tap **要用你登录着的 {site} /
  Needs your signed-in {site}**, or for a remembered site **你说过 {site} 都直接用你的 Chrome / You said
  {site} goes straight to your Chrome**. The partner gets a hidden note and answers "why is it on the
  MacBook?" only when asked.
- **The sign-ins stay where they are.** In their Chrome by construction (the agent runs on that
  Mac; reports, page text and evidence come back). In a worker's Ducter browser the worker's relay
  holds it whatever the home asks (`browser/remote.ts` `staysHere`): cookie reads come up without
  values; network traffic, posted form data, response bodies and page storage are refused. The
  briefs say never to read, copy or report cookies, tokens or saved passwords.
- **When the Mac sleeps.** Nothing moves to a sleeping computer: the card says so, with Go once it is
  awake. Once on
  the Mac, a lid that closes is A3: the task waits with its session held and goes on when it
  wakes, never back to the server by itself.
- **Not yet** (`design/todo.md`): moving by itself when the Mac wakes; a sign-in in a worker's Ducter browser still relays keys through the
  home; a standing "never my Chrome" said to the partner (a partner-tool change); the live run
  (`ducter check run worker-browser`).
## 23. New tasks start where and with whom you said (D510)

**Who.** The author, 2026-11-24: the partner told him about a newly assigned GitHub issue, he tapped
交给 Ducter, and it ran on his MacBook on Claude Code. **Why (VERIFIED in code):** a GitHub to-do names
its repository, so §18 places it; with no computer named and no where-rule, the computer with a clone
that builds first wins (a Mac before a worker before a server home). The agent was the ranking's top
row there (no rule; the smartest first; Claude Code first among equals). Nothing let him say "start
everything on hel, with Codex" once.

**The setting.** `Settings.newTasks`: where (a computer that runs tasks) and agent, each **自动 /
Automatic** by default. Two doors, one store: Settings › Partner's group **新任务默认 / New tasks start**
(rows **在哪儿做 / Where** and **谁来做 / Who does it**, only where there is a choice), and the
partner's `new_tasks` tool from the person's words ("以后默认在 hel 上跑，用 Codex", "恢复自动").

**Its weight.** A preference, never a hard filter: the person's word for one task, a rule for a kind of
work, and what a task needs (the person's Chrome, a Mac app, a folder's only copy) come first; a
default computer asleep or away never holds a task (one that is awake takes it). For a repository the
default computer is asked first (its copy, or a clone there when its git can read it, §18 step 2b).

**Said.** The meta line is as before (**在 hel 上**, **Codex**); the reason on hover is **你设的默认，在
hel 上做 / Your default: on hel**, the agent's **你设的默认 / your default**, and when the default agent
can't run where the task must go, **你设的默认是 Codex，它在这儿用不了**. The hand-over sheet (D385) says
**你设的默认 / Your default** under Where and Who.

**A partner's own (D770, issue #361).** Another partner can have its own agent for its tasks
(`PartnerInfo.taskAgent`, **任务交给 / Tasks go to** in its opened row, or `new_tasks` with `partner`).
The order: an agent named for the task > the person's rule for that kind of work > what the task needs >
this partner's agent > New tasks start's agent > Ducter's pick; New tasks start's computer still holds
(`prefer`: computer 4, the partner's agent 2, New tasks start's agent 1). Said as **你给{name}设的默认 /
your default for {name}**, moved as **你给{name}设的默认是 {agent}，它在这儿用不了**. A run nobody asked
for in the moment (a routine's, a Keep's: `unattended`) never goes to an agent that works only when asked
(D600: Kimi Code and OpenCode; Antigravity no longer, D771; block `direct_only`), whichever default names it: **你设的默认是 {agent}，它只在你发话时干活**.

## 24. Which computer gets which work: what it measured, what you said (D538)

**Who.** The author, 2026-11-24, with two servers: hel (the home, 7.6 GB, no swap) and haswell
(64 GB). That morning one task's tsc×3, Playwright and Vite on hel stopped the home (D524). He wanted
to say once 「haswell 内存大，验证、跑测试的活多放它」 and asked whether that is the partner's
identity memory. The consumer with a second computer never thinks about memory; the fresh user only
ever sees the line on a task.

**Two kinds of knowledge, kept apart.**
- **Measured, never asked.** Each computer measures itself every 15 s (`protocol/src/resources.ts`):
  memory and what is free now, cores and load, the disk Ducter's folder is on, a graphics card it can
  name, the kernel's out-of-memory stops in the service's own cgroup (Linux), and whether it sleeps
  (`alwaysOn`). A worker sends its look on its heartbeat (the ping) and in its hello; the home looks at
  itself. `DeviceView.resources`, the partner's `[devices]` line (`memory 7.6 GB (1.0 GB free now, no
  room for heavy work), 4 cores, 2 out-of-memory stops in the last day`). A disk under its room (D1174: a
  tenth of it) reads `disk nearly full (8 GB free)`, and that computer ranks after the others that can do it.
- **Said by the person: a computer rule.** `RuleView.where` (harness ""): prefer (多放) or avoid (少放)
  one computer for heavy work, web work, or all work (kinds or words may narrow it). Household
  knowledge every partner shares, in the person's words; never a persona's identity (system.md,
  "Identity and Mem boundary").

**Heavy is the partner's judgment; room is code's.** At task_open the partner says `needs.heavy` from
the words and the repository (builds, test suites, type checks, a browser or Playwright, a dev
server, an eval). Code reads that and measures: **room** is 3 GB free and the computer's heavy tasks
under its share (one per 8 GB, at least one). A computer whose memory isn't known has room.

**Placement** (the ranking §4.3, the repository resolver §18): what the task needs first; then the
person's 少放 rule; then can it start now (room, for heavy work); then the person's word (a pin, an
agent rule's computer, a 多放 rule's computer: D1061, the most specific 多放 rule for this work counts
most, its words before its kind before heavy or web before all work, newest first within each, so two
computers' rules never tie); then Ducter's own heuristics. A heavy task whose
computer has no room, in memory or on a nearly full disk (D1303), waits (**在等 hel 腾出地方 / Waiting for room on hel**), looked at again every
15 s, and starts by itself when there is room. When the partner itself names a computer that the
person's 少放 rule excludes, or that has no room while another does, pre-flight gives it the facts and
it places the work again; a computer the person named holds.

**Load, the other half of room (D1216).** A laptop with 8 cores and a load of 58 to 77 ran browser tests
for an hour, 3.5 to 10 minutes each, while a 72-core server was free: load was measured and shown, and
placing work read memory only.
- **Full** is at least one running program per core in the last minute *and* over the last five (the
  computer sends both). A spike never reaches the five; the end of the work shows in the one. So no
  state is kept and nothing flaps. It is read once, when work is placed: running work never moves for it.
- **Heavy work goes elsewhere** when another computer it may use has room in memory and in load: in the
  ranking (4b), in the repository resolver (a copy there, or a clone when its own git can read it), and
  in pre-flight, which gives the partner the load and names a computer only after checking that it can
  have the code. A folder's work stays with its folder.
- **It is a preference, never a wait.** A pin, a 多放 or 少放 rule and what the task needs come first. With
  nowhere better, work starts where it would have: a busy computer is slow, not unsafe as one without memory is.
- **Not known** (Windows, a worker from before, which sends the 1-minute number alone): as before.
- The partner's `[devices]` line says `8 cores, all busy now`, no number, so the line stays the same while it is so.

**A task hears it where it works.** Once one of its own commands took two minutes or more, and its
computer has twice the load its cores can run (its own tests may rightly fill them; this is beyond
that), the task is told once where it reads next: its computer, the load, up to three of the others with
room, and what can be weighed. Nothing it may do changes. It is said again only after things got better and
worse, or when the session lost it: a compaction, a new session, another computer. A computer the
person's words or a 少放 rule keep this work off is never named, and work from outside is told of none.
There is no tool to run a command on another of the person's computers: a task reaches one through CI, or by
what it can already reach.

**A long command doesn't make a task deaf (D1216).** Words sent into a turn are read when the agent's model
is next asked. Codex asks again while its shell runs (research/116). Claude Code waits for the command: up
to two minutes, or the ten it may ask for. A task's Claude Code is started with
`CLAUDE_CODE_AUTO_BACKGROUND_TIMEOUT_MS` at one minute, so a longer command goes on in the background, as it
already did at its own timeout, and words are read then. Its end wakes the task as any background job's does
(D266, D515). The person's own value stands. Checked live on 2026-12-28 with a 10-second value:
words sent at 14 s were answered while the command ran, and only at its end without the setting.

**Said.** The reason on a task: **为什么在 haswell 上：hel 内存不够。**, **MacBook 现在很忙。** or **按你的规则「验证的活多放
haswell」**. The card's row: **等它腾出地方再做 / Waits until it has room**.

**关于这台 / About this computer** on every computer's card (Mac `views/aboutcomputer.go`, web
`about-computer.tsx`, the facts from `protocol/src/about-computer.ts`): a fold, its summary **64 GB
内存，空着 41 GB**; **它自己量的 / Measured here**, one plain line per fact; **你说过 / You said**, each
rule in their words with the rule in literal words under it, **改 / Change** and **移除 / Remove**;
**加一条 / Add one**: **多放这台 / 少放这台** and **重活 / 上网的活 / 所有活**, then **记下 / Keep**. With
no rule: **想让哪类活多放或少放这台，跟我说一声，或者在这里加一条。**

**Nowledge Mem, optional.** While Mem is on, each computer rule is mirrored to Mem as the person's
preference (label `computer-placement`), so their other agents know it; Mem's labelled memories this
home didn't write are offered to the partner once each (memory.md, "Computer rules in Mem").
