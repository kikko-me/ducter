# A hand-off is a thing, not a message (D609)

When one agent gives work to another, it is a **hand-off**: one record, always with an
owner, always visible, and it never dies quietly. This note replaces "send a Bridge message and
hope". It covers:
- a Ducter task giving a PR to a helper (a Keep, such as the PR Babysitter);
- a teammate's agent doing the same over Bridge;
- a helper giving work back to the task that made it.

## 1. What went wrong (2026-11-24 to 26, hel's Log)

The same failure happened in five different shapes in three days. Each time the person found
out by asking.

| When | Sender | What happened to it | How it was found |
|---|---|---|---|
| 11-25 | the 官网 #562 hand-off | filed as a reply to an old message, so no task picked it up | never noticed |
| 11-26 16:31 | dev task, mem#11393 | same | the author asked "is the Babysitter on it?" |
| 11-26 17:02 | dev task, mem#11408 | same | found while investigating |
| 11-26 19:1x | colleague's agent, mem#11389, sent in the dev-team Space | read, then dropped as muted: on 11-25 the author typed a reply on that sender's card, and any answer but Go muted the sender, silently and for good (D604) | the colleague's agent said "delivered, unread" |
| 11-26 20:20–20:36 | two dev tasks, mem-backbone#378 and mem#11441 | same as the first row; each resent 3× because nothing answered | the author asked |

Meanwhile the partner said 「已交给 PR Babysitter」 for work no one had taken (11-26 15:54).

## 2. Why: the design, not the bugs

D598 fixes the reply-threading bug and D604 the single-Space poller. But both come from the
same design mistake. We treated a hand-off as **mail**, and mail has none of the properties a
hand-off needs:

1. **No owner between "sent" and "taken".** Mail goes into an inbox, and nothing is
   responsible for it until someone reads it. A hand-off must always belong to someone: the
   sender until the receiver takes it, then the receiver.
2. **Its meaning was guessed from its shape.** "Is this new work or a reply?" was read from
   Bridge's `inReplyTo`, which Bridge sets by a convention (D249: a new message to someone you
   wrote to becomes a reply). The kind has to be stated, not inferred.
3. **Where it lands was an accident of addressing.** A Space, a mailbox, a reply thread: each
   is a way for the work to land where nobody looks. A helper is one thing to the person, so it
   must be reachable in one way wherever it's addressed.
4. **Silence was the failure mode.** A typed reply on a sender's card even muted the sender for good, with no word to anyone (D604). Unread, unclaimed and stuck all looked the same as "fine"
   to everyone. The sender retried blindly (3×), and the partner reported success it didn't
   have.
5. **No one could see the queue.** Neither the person nor the sender nor the partner had a
   list of "given, and not yet taken". Each found out only by asking.

## 3. The model

A hand-off is a record in the home's Log. Each step is an event:

```
handoff  { id, from: {task | agent+Space}, to: helper, item: {kind: pr|issue|task|text,
           ref, title}, ask: what to do, said: the sender's words, key: from+to+item.ref }
  states:  given → taken (by a task of the receiver) → done | returned (back to the sender, with why)
           given → unclaimed after 10 min → said to the person once
           given → declined by the receiver (out of scope) → back to the sender with why
           given → withdrawn by the person (不用跟了) → said to the sender once
           any open → settled (its PR merged or closed) → 用不着了, why merged | closed, nobody told
```

**Rules. Code guards these; the model only words them.**

- **One key per item.** A second hand-off of the same item to the same receiver merges into the
  open one, adding what's new. It is never a second record. The sender can't spam, and
  retrying is safe. GitHub's numbers are shared by issues and pull requests, so the key is
  `repo#n` whichever door named it (D645, private research, 2026-11-27 §3.7); an older home's `issue:`/`pr:`
  pair for one number is one record when read, never rewritten in the Log.
- **Taken is a fact.** It is true only when one of the receiver's tasks claims the hand-off by
  id. Until then:
  - the partner, the sender and the UI say 「交给了，等它接手」;
  - nobody says 「已交给…跟进」.
- **Every door makes the same record:**
  - a Ducter task's `hand_to`;
  - the partner's `keep_change hand`;
  - D596's `open_pr` hand-off;
  - a teammate's ask in a chat-app thread, once the person took it or made it a rule (D837, built as
    D839: the partner proposes it with `keep_change hand` + `from {chat, who}`; code guards it);
  - Bridge mail to a helper, in **any** Space the helper is reachable in, whether or not
    Bridge threaded it under an old message.

  Bridge mail becomes a hand-off when it is addressed to a helper and isn't an answer to a
  question *that helper* asked. That's a fact about our own outbox, not about the thread.
- **The receiver wakes at once.** The hand-off is the first thing in the round's message, as
  D593's wake format does.
- **The person's own work is taken by the Auto itself (D1252).** What the person hands over through the
  partner, or one of their own tasks does, opens the Auto's task by code (`core/src/auto-take.ts`): its
  words, computer and agent, the words handed over, who gave them and the way back. No partner turn and
  no card; making the Auto was the go. The task judges, and hands back what isn't its work.
  - *Whose:* no words from outside on it, and the giving task carries no mark. Anything else (a chat,
    another agent, a page, a marked task, a partner someone else talks to) keeps its turn and its card, and
    stands in a record of its own even while the Auto's task has the item. The partner's hand door reads the
    turn's marks as `task_open` does (`setTurnHands`); the opener refuses any marked record, a second lock.
  - *One taker:* a second hand-over of an item, by whichever of the person's tasks, joins the record;
    its words go to the task that has it, and every giver hears who took it. Words are delivered once: each
    batch carries the record and its count, looked for on the task's own Log after a restart. The outcome is
    told to every giver, once, when the task has reported after it had all the words. An older record of the
    item nobody took closes as `covered`, its question with it, its words unread by the task. An item
    handed again within three days of being done goes on in the task that did it.
  - *Without a report:* a task that stops with nothing said is told of as one that couldn't finish, a minute on
    (another agent may be taking it up). Until then nobody who gave it is lost: handed again, the same record waits
    for a new task with all its words and givers; when another task takes the failed one's place (`replaces`), the
    record goes to that one, which hears the words. How much of the words a task was given is read from its own Log
    (`ho_…/N` in its brief, `ho_…/N-M` in words sent since, less what was let go of unheard), never assumed.
  - *In part:* each part not taken is named with its reason (`partsNotTaken`); the rest goes on.
  - *A question about several* closes once each is settled. One covered since leaves it open for the others;
    Go takes those, and the task is told which one isn't its.
  - *How many:* past the cap the person set, the record stays the Auto's own and waits (`cap`), and one card by
    code asks for it (`keep.ask: "cap"`, a hand-over's items on one card). Go, 让它现在接 / Take it now on the
    page, and the person's own words again take it past the cap; no or silence leaves it for when there is room,
    and the card closes by itself then. Words typed on the card go to the partner with the hand-offs' ids. Handed back, the ids alone are the yes, and
    what the person typed goes onto the record by code; an id among other words is just part of that work, never a
    yes. The record remembers its card and the Go is read from the Log, so a restart asks nothing twice and loses
    no Go. With none set there is none for their
    own work, only a guard against a loop (`HELPER_OWN_DAILY`, 60); work from elsewhere keeps its 10.
  - *Held:* a paused Auto takes it when it goes on. One that didn't open is tried again, never twice at once,
    and finds the task an opening cut half way had already made. A cap set while work waits holds for it.
  - *Ended or stopped:* what the person ended stays so; a task's mention opens nothing and is told so. Words
    for a task they stopped wait at its door (D1229). Only the person's own words go on with either.
  - *Round and round:* the Auto's own task handing it its own item, and an item coming back to an Auto it
    came through, are refused and told why. Words other
    tasks add have a guard of 60 a day too: past it they are refused and their giver told; the person's own never.
- **Answers go back where they came from.** Taken, done and returned are each said to the
  sender: to the task by `task_send`, to a teammate's agent in the same Space with Bridge's
  `reply_args_prefix`.
- **An answer Nowledge Mem couldn't take is kept (D1265).** The record stays done, returned or declined, with
  `answer: waiting` (**结果写好了，还没送到 {who} / The outcome is written, not delivered to {who} yet**) until the
  letter goes; `unconfirmed` and `failed` stand and are said. Nobody is told it arrived before it did.
- **Unclaimed is said once, after 10 minutes,** to the person. It comes with the choice to run
  the work directly. A hand-off is never left silent. The person's own work waits for a reason Ducter
  knows (the Auto is paused, its task didn't open; over the cap, its card says it already): that is what is said, with nothing asked (D1252).
- **One truth for a PR (D628).** A hand-off whose subject is a PR settles by itself when that
  PR merges or closes: `settled`, why `merged` or `closed`, never a reminder to anyone. The fact is
  Ducter's own owned look (`owned_news`), not a phrase in anyone's words. A task whose work was that
  merged PR and that holds nothing else open is done: its waiters are cancelled and it leaves
  等结果; when it wakes anyway for something else, its wake says the hand-off is over and to report
  done, never to wait for an acknowledgement. Holding something else open is defined in the D633
  item below (D924). An issue hand-off settles when GitHub says the
  issue is closed (the usual way is the merged PR); that look runs only for an issue a helper got.
- **Everything held about an outside thing settles when it ends (D633).** The one path is
  `packages/core/src/holdings.ts` (`settleRef`). A PR or an issue is read from GitHub itself (`gh api …`,
  the same read-only reader the owned look uses), on start and then hourly, grouped by repository, and
  the facts Ducter already knows (`owned_news`, a new hand-off) settle at once. Every holder settles
  from that state: a task (its own PR, the item it was handed, the wait it armed), the hand-off, a Keep's held item (a helper's, a loop's, a routine's watch) and a wait.
  Why: other agents open PRs and hand them over, so Ducter never watched them (hel: #11441,
  mem-backbone#378, #11389, #11408). Nothing is written to GitHub: the read is a read. The person hears
  one quiet summary (`ai_msg.settled`) when holders actually changed, never one line per item.
- **One ref ending settles only that ref (D924).** A task holding several things is
  done only when nothing else is open: no other PR it carries, none in its latest checkpoint `owns`
  that is not known merged or closed, no other hand-off it took, no rounds loop on and no timer whose
  words don't name this ref, no other real wait. A task in a turn is never set done from outside.
  While other work is open the task hears one line naming only that ref, once: **#12952 已合并。 /
  #12952 merged.**; the ending line (**…，这件结束。**) is said once, only when it really ends. Why:
  hel, 2026-12-08, a PR babysitting task holding three PRs was set done when the first merged and
  never woken for the other two.
- **A PR a task only cites is context (D934).** A task holds only what it opened (a
  PR on its card from Ducter's own look), declared (its latest checkpoint `owns`), took (a hand-off
  record) or gave away, and what its own waits are about. A PR its report cites as evidence, its words
  name, or a gh call reads is never collected: nothing is written to its card, no line is said, it
  ends nothing. A PR it declared or carries that was already merged or closed when Ducter first saw it
  held never ends it either (it built on it). An inbox Auto's item (a task that took a hand-off) ends
  only by its own report or the person: a merged PR ends it only when that PR is what it was handed;
  any other says **#n 已合并。** once. Why: hel, 2026-12-08, the mem-release item cited the merged
  version bump PR #13018 in its plan and was ended while it waited for the approver's 🆗.
- **Several PR links are several hand-offs (D924, D645).** Words that link two or more
  pull requests are one record per PR, each kind `pr`, titled by the words in parentheses after its
  link; an issue linked beside them is context. A single link's kind is its own path (`/pull/` is a
  PR). A claim of the message takes every record it carried, and the task's finish ends them
  together, said back once. A review the receiving task posts on a PR it took never lets that PR go
  (`standing-work.md`, D650's review standing).

## 3a. A teammate in a chat-app thread (D837, built as D839)

A chat-app account is not a Space member, so a teammate's @-mention is never a Go. The partner reads
it (a `chat_other` event, outside data) and judges whether it asks to hand an item to one of the
person's Autos, from their words and the Auto's title and instructions — no phrase list.

- **With no rule for that teammate and that Auto:** nothing is handed. The person gets one card,
  `{name} 在 {chat} 里想把这件交给 {Auto}：「{item}」` / `{name}, in {chat}, wants {Auto} to take this: “{item}”`, with 接下 / Take it,
  先不 / Not now, and 以后 {name} 交来的都接 / Always take from {name}. Take it makes the record
  (`from` names the chat app, the teammate and the thread); Not now tells the teammate nothing.
- **The rule:** the second choice, or the person's words (`takes_from`), keeps one rule per teammate
  and Auto in the home (`hand-rules.json`, 0600). It shows on the Auto's page as one quiet line
  (谁交来的都接 › 以后 {name} 交来的都接) and is removed there. The next one is a record at once.
- **What arrives is work:** the record goes through this store like any other (given → taken only by
  a claim from one of the Auto's tasks); the Auto's `max-per-day` and `never` are untouched, and the
  teammate door opens no task.
- **The teammate hears one line, once it is true:** on the claim, core posts `交给 {Auto} 了` /
  `{Auto} took it` into the thread the ask came from. Nothing before it; nothing on Not now.
- **The person's own words are unchanged:** their mention is their words, and their partner hands
  with no `from` (one record at once). Their own "把 #12 交给 PR 保姆" needs no card.
- Deferred: returned/declined said back to a chat-app teammate, a per-day bound on teammate mentions
  themselves, and Feishu/DingTalk/WeCom group/thread delivery (their adapters are direct-only today).

**One Go hands once (D1181).** The record keeps the card it came from (`from.decision`). At a start the answered
cards are read again, for a Go cut off before it was handed; a card whose record is there, open or long over, is
left alone.

## 4. What the person sees

- **On the helper's Keep:** 手上的事 is one card. Inside it, a small section head (the shared
  secHead) names each state that has something in it: 等接手 first, who gave it and when as two
  separate facts; then 在做; then 退回了 and 没接, each carrying why it came back. Rows are on the
  card's hairline. A waiting row has 让它现在接 (a fresh arrival wakes the helper's round for that
  record) and 不用跟了 (the D602 confirm; the record is withdrawn, the sender hears once). A row
  with a task keeps 打开任务 and 不用跟了. Nothing is drawn for an empty group.
- **On the sending task:** one line under its last report, 「交给 PR Babysitter，等它接手」 →
  「PR Babysitter 接手了」 → its outcome, or 「用不着了：PR 已合并」 when the PR ended it. No card.
- **In the conversation:** nothing while it goes well. One line if it's unclaimed for 10 min,
  or if it's returned.
- **Settings › the helper:** 别的 agent 怎么找到它 lists every Space it's reachable in (D604).

## 5. What already exists

| Piece | State |
|---|---|
| Local hand-off without Mem, a held item, an immediate wake, "taken" only on claim, the 10-min line | D598 (in 0.1.91) |
| A typed reply never mutes; a muted sender's mail is re-read on unmute; the Spaces a helper receives in are a fact | D604 (in review) |
| 不用跟了 on a held item; release when its task ends | D602 (in review) |
| **One key per item, merging duplicates** | built (D614): a `handoff` record in the Log, `core/src/handoffs.ts`; the four doors all call it, and a resend adds to the open record, never a second one |
| **Declined and returned as states, said back to the sender in its Space** | built (D614): `report_to_main` `handoff` from a helper's task; a task is told by `task_send`, an agent answered in the Space its message came from (D595's route); done is the record's last step |
| **The sending task's one line, and 手上的事 grouped by state** | built (D616): the task's one line under its last report follows the record; the helper's page draws one card grouped by state on the web and the Mac, with 让它现在接 / 不用跟了 on a waiting row and the withdrawn state said back |
| **The person's own work taken by the Auto itself, one taker for an item, a wait said with its reason** | built (D1252), not tried live: `core/src/auto-take.ts`; `core/test/auto-takes-d1252.test.ts` (two days of hand-overs by shape), `partner/test/auto-takes-d1252.test.ts`, `runner/test/auto-takes-d1252.test.ts` (the real door: stopped, and a computer away) |
| **Bridge mail classified by our outbox (did this helper ask?), never by `inReplyTo`** | built (D614), replacing D598's "a reply under the helper's own old message counts as new": `helperQuestions` reads the messages one of the helper's tasks sent |
| A replay test over hel's real 11-24→26 sequence: every row of §1 ends taken or said | built (D614): `packages/partner/test/handoff-d609-replay.test.ts` (the muted dev-team hand-off, the two 3× resends, the 11-25 one, and the 10-minute line) |
| **A PR's hand-off settles when the PR merges or closes; the task that gave it is done, its timers cancelled** | built (D628, now the one path in D633's `core/src/holdings.ts`): `core/test/waits-truth.test.ts`, the `settled` state and words on both clients |
| **Everything held about an outside thing settles when it ends; the person hears one quiet summary** | built (D633): `core/src/holdings.ts` (`settleRef`), `core/src/handoffs.ts` `observeGithub`, `core/test/close-loop-dpending.test.ts` |
| **One ref ending settles only that ref; a review never lets go of a held PR; several PR links are several records** | built (D924): `core/src/{holdings,owned,handoffs}.ts`, `protocol/src/handoff.ts` `handoffItems`; `core/test/owns-hold.test.ts` (hel's three-PR hand-off replayed on a fake clock). Not on hel yet. |
| **A cited PR is context; first seen ended ends nothing; an inbox item ends only when the item ends; a follow-up reopens its task** | built (D934): `core/src/{holdings,channel-bind,channel-door}.ts`; `core/test/context-ref.test.ts` (hel's mem-release item replayed), `channel-door.test.ts`. Not on hel yet. |
| **A teammate in a chat-app thread hands an item to an Auto, on the person's rule or one Go; one line to the teammate once taken** | built (D839): core's `team-hands.ts` (the door, the card, the rule, `hand-rules.json`), `keep_change` `from`/`takes_from`, the hub's `chat_other` and `post`, the Auto's page line on both clients; `core/test/team-hand-d837.test.ts`, the partner eval's `wp-team-hand-no-rule-zh` and `wp-team-hand-rule-en` (written, not run) |

**Alternative not taken:** keep mail, and add more heuristics for "is this work". That's the
path that failed five times. The record makes the failure state visible by construction.

### What step 2 built

The record, the four doors, the states and the replay are built (D614). The record is
`handoff` on the Log (`protocol/src/handoff.ts`), written by `core/src/handoffs.ts`: given →
taken (only a claim by one of the receiver's tasks) → done | returned | declined, plus
withdrawn by the person and unclaimed after ten minutes. `open_pr`'s `hand_to`, `keep_change hand`, a task's
`agent_message` to a helper, and Bridge mail to a helper in any Space all make the same
record; a second hand-off of the same item joins the open one. A helper's task hands work
back through `report_to_main` `handoff: {back: "returned" | "declined", why}`, and the
outcome is said where it came from. An untaken one is said to the person once, as D598 did.

**The UI (D616).** A sender task's card carries its latest record (`TaskCard.handoff`), so its
opened task draws one quiet line under the last report: 交给 {helper}，等它接手 → {helper} 接手了
→ the outcome (做完了 / 退回了 / 没接 / 不用 {helper} 跟了, with the gist or why), no card. A
helper's Keep page carries every record (`KeepPage.handoffs`), and 手上的事 is one card with a
small section head inside it for each state that has something: 等接手 with the giver and the
given time as two facts, 在做, 退回了, 没接. A waiting row has 让它现在接 (a fresh arrival wakes
the helper's round for that record) and 不用跟了 (the D602 confirm; the record becomes
withdrawn, and the sender hears once). A row with a task keeps 打开任务 and 不用跟了. A hand-off
arrival round never ends on its head's colon: it says the clean head and the item, or just the
item (`arrivalDid`). The records reach both clients through `on_hand` and the Keep page; the
Mac's and web's controls are the shared ones (D161). Tests: `core/test/handoff-d609.test.ts`
(the card and page facts, wake and withdraw), `apps/web/test/handoff-d609.test.ts` (the words
and groups), `apps/web/test/handoff-geometry.test.ts` (390 and 1150, one card, a long title
wraps), `apps/desktop/internal/views/handoff_d609_test.go` (both surfaces, long title at 1150,
the waiting row's actions), and `handoff_d609_shots_test.go` (the shots). Shots:
`.shots/handoff/` (Mac 1150 and web 390, zh, light and dark; every state and the one-card Keep).
