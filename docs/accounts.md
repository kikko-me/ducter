---
title: Accounts your partner can read
description: Let your partner read your Gmail, calendar, Slack and other accounts, in one tap if you use oo, and what it does and never does with them.
order: 5
---

# Accounts your partner can read

Your partner can look in your mail, calendar, Slack, GitHub and other accounts when you ask
("最近几天邮件里有没有需要我留意的事？" / "anything in my mail I should know about?"). It reads on
its own. Anything that would send, change or delete something waits for you to say **Go**.

You add accounts in **Settings**, under **Accounts** (**Accounts it can read**), on the Mac or the
phone.

## If you use oo: one tap

If OOMOL's `oo` command line is installed on the computer Ducter runs on, and you're signed in
to it, the card shows **Your accounts in oo**: each service you connected in oo (Gmail, Slack
and so on) with its accounts.

1. Check the list. That is everything your partner will be able to read.
2. Tap **Use these accounts**.

That's all. There is no key to make or paste: Ducter asks oo each time, and oo's sign-in stays
in oo. To add another account later, connect it in oo; it shows up here on its own. If you have
two accounts for one service (a work and a personal Gmail), your partner can read both.

If the card says oo isn't signed in, run `oo login` in a terminal, then tap again.

Calendars have a page of their own: [Your calendar](calendar.md).

## Without oo: a key

Choose **Add one** (or **Add one with an address and key** under the oo card), then pick where
your accounts are connected:

- **Hosted by OOMOL**: no setup with Google, but your mail and sign-ins pass through OOMOL's
  servers.
- **Self-hosted**: your own [OpenConnector](https://github.com/oomol-lab/open-connector). Your mail
  and sign-ins stay on your own computer or server; for Gmail and similar accounts you set up your own
  app with Google in OpenConnector.
- **Something else**: any other MCP server.

### Hosted by OOMOL

There is no address to type. The card shows three steps:

1. Sign in to OOMOL and connect Gmail, Discord and the rest. **Connect accounts in OOMOL** opens
   [the page for that](https://console.oomol.com/app-connections).
2. Make a new key in the OOMOL console. **Get a key** opens
   [console.oomol.com/api-key](https://console.oomol.com/api-key).
3. Paste the key under **Key**, then **Check and add** (or press Return). **Show** lets you check
   what you pasted; spaces and line breaks that come along with a paste are dropped.

What you might see:

- **Added OOMOL. It can now read Gmail, Discord.** It worked, and that's what your partner can
  read. Your partner says it in one short line under your accounts, which goes away by itself.
- **Connected, but no accounts are connected in OOMOL yet.** The key works, but there's nothing
  in OOMOL to read. Connect your accounts there (the link is right under it); they show up here
  within a few minutes.
- **Paste a key first.** The key field was empty; nothing was sent.
- **That key was refused or has expired.** Make a new one with **Get a key** and paste it again.
- **Can't reach that address.** Check your internet connection and try again in a moment.

### Self-hosted or something else

Paste the address and the key, then **Check and add**. **How to connect**, under the key, lists
the steps for the choice you picked.

The key is kept only in Ducter's own data folder, and is never shown again.

Some services have no key: you sign in on their own page instead. Leave the key empty and press
**Check and add**. If the service shows a short code, open its page (on your phone if you like)
and check the code there. If it signs in in the browser, a card says **Sign in to {service} in
your browser**: press **Open the sign-in page**, say yes on the service's page, and it brings you
back to Ducter with the account connected. Open it on the same device you are using Ducter on, and
within ten minutes.

## Sending from your accounts

Your partner, or a task you let use your mail, can write a reply for you, with files attached. Nothing
goes out by itself: a card shows who it goes to, the exact words and the files, and it is sent, once,
only when you press Go. **Not now** sends nothing. A task can attach a file from the computer it works
on, up to 18 MB in all; it never attaches keys or sign-in files.

## Reading X, Reddit and Hacker News

Your partner can look at all three for you, for example every morning for threads worth your
reply. It only reads them. You post and reply yourself; it never does.

- **X: nothing to set up, no cost.** Install **X** under **Settings › Plugins › Sites** and
  your partner can read any public post, its replies and a public account's recent posts, through
  FxEmbed's public service (api.fxtwitter.com), with no X account. To find posts on a topic it
  searches the web for x.com from the last week, then reads the ones worth it. It never opens x.com
  pages itself, and when it finds nothing it says once that it looked through web search only.
- **X's own search, if you pay for it.** X's own search costs money: your own X developer account
  pays about $0.005 for each post it returns. If you have one, connect X under **Connect another
  account service** as another MCP service, with `https://api.x.com/mcp?read_only=true` and your X
  app's Bearer token as the key; set a monthly cap in the [X Developer Console](https://developer.x.com).
  Its card says it only reads and what it costs.
- **Hacker News: nothing to set up, no cost.** Your partner searches Hacker News's public search
  for the newest stories and comments, and judges how lively a thread is by its points, comments
  and age. Install **Hacker News** under **Settings › Plugins › Sites** and Ducter reads it itself,
  with nothing for your partner's computer to fetch (see [Sites](plugins.md#sites)).
- **Reddit: through web search only.** Reddit no longer lets new apps read it, so your partner
  finds Reddit threads with a web search of reddit.com from the last week and gives you each link
  with its title, a snippet and its age; you open the ones you want. It never opens Reddit pages
  itself. When that finds nothing, it says so once ("looked through web search only"), so a quiet
  morning never hides a look that couldn't happen.

## What it does with them

- **Reading just happens.** Your partner looks for itself when you ask, and quotes little.
- **Sending, replying, drafting, labelling, archiving, deleting: your Go.** You see a
  card with what would happen; it waits on **Hold** until you decide. Through oo, anything
  Ducter can't tell is only a read counts as a change and asks you first.
- **A change that stays in your own data can go without asking.** Tap **Always do this** on its card, or say so ("adding
  to-dos to my list, don't ask me"). It holds for that one action in that one account. Many services don't say
  who can see a change or whether it can be undone. Then the card tells you so, saying it in words isn't enough, and your tap
  holds only for adding more like the one you saw: the same kind of entry, in the same page or folder. Changing what is
  already there asks each time. So does another option, another place, or an entry with a link or a mention in it, and where
  Ducter can't tell the one place, there is only **Go**. From then on
  it is done and your partner tells you what came of it; the first time, one more line says it
  went without asking. Every one is in Done for you. Looking up the page's
  name first is fine, but it still asks after it read anything longer (a mail, a page's text, another agent's
  words), and after a failure (it never tries again on its own). A long run stops once to ask: **Keep going** lets this
  run write up to 20 more, **Stop here** holds the next one until you say go on its card, and what you allowed stays. Mail, messages, posts, comments, sharing and
  deleting always ask, and so does anything the service marks as destructive. With more than
  one partner, what you allowed holds whichever partner does it, and you can say it to any of them.
  **Take back** is in Settings › Partner, under **Without asking**.
- **Tasks read only what your partner gives them.** When one wants to change something, you get the same
  card, and what you allowed holds for it too, unless the task began from something someone sent you.
- **Where your mail goes.** Through oo or Hosted by OOMOL, your mail and sign-ins pass through
  OOMOL's servers. What your partner reads is shown to your AI account to understand it; no one
  else gets it.
- **Stop using …** on the last line of a group takes the accounts away from Ducter, after you confirm
  it in place. Through oo, that doesn't sign you out of oo. What it noted stays in **What it
  remembers**, where you can forget it.

## Each place, one group

Under **Can read**, each place your accounts come from (oo, OOMOL, your own
OpenConnector, another service) is one group. Its first row is the place: a small mailbox, its
name and one line that says how it is (**Keeping an eye out**, **Paused**, **Reads only when you
ask**, or what went wrong and how to fix it). Then one row for each app and account it can read,
with a switch. A row only says how Ducter reads it when that differs from the place's own line: under
**Keeping an eye out**, a row with its switch off says **Only when you ask**; a row Ducter doesn't
read says **Not read**. When you flip a switch, your partner says in one short line what that
means, and the line goes away by itself.

- **Watch on my own** (the switch): on, Ducter looks at this app by itself (once you said yes,
  below). For Discord and Slack it looks only at @-mentions and direct messages.
- **Can't read it**: Ducter tried and this connection can't give it what it looks for, so it
  stopped looking and says so here instead of staying quiet. OOMOL's Discord connection is a bot:
  it can't see your @-mentions or direct messages, so Discord isn't watched yet. It's not
  something you set wrong.
- **Can't reach it; its accounts are out of sight for now** on the place's own first row: Ducter
  can't reach the place itself right now, so none of its accounts can be read. It says so once
  there, with **Try again** (the page's first line doesn't repeat it); the rows under it stay quiet
  and their marks turn grey until the place answers.
- **Connect it again**: the place that holds the account says it has to be connected again.
  Tap the row, then **Connect again in OOMOL**; once it's connected, Ducter picks up by itself.

Tap a row to see what it reads, what it always asks you first, when it last looked, and **Don't
let Ducter read this one**: nothing reads that account, not even when you ask.

The group's last line says where your mail passes, with **What I read** (today, one line per
look: how many, and what it looked at; never what the mail said) and **Stop using …**, which asks
before it does anything. **Connect another account service** at the end of the groups adds
another place.

## When I notice something

Once you add an account, your partner keeps an eye on it. It can't see your whole life, so it
can't know which of the things it notices will matter to you; it offers what might help, quietly,
and doesn't mind when you let most of it be. Only what can't wait calls you. The first time, it
asks whether to look through the last two weeks for anything that needs you (someone waiting, a
bill due, a booking that doesn't add up), and then how you want to hear about things, with
**Whenever useful** already chosen. If you don't answer, that's what it does; the
first morning message shows the same choice under it, so you can change it there.

You can change the same choice any time in **Settings › Notifications**:

- **Only urgent**: only what costs you something if it waits until tomorrow: a flight or train
  in the next day or so, maintenance or an outage on your production systems, money that changes
  tomorrow, a correction to something it told you, someone who asked you again or has waited
  three working days, a promise due today; and, 10 minutes before a meeting, what you have open
  with those people.
- **Up to 3 a day**: one message in the morning, when your quiet hours end, with at most three
  things; anything urgent right away (at most three of those a day, on top).
- **Whenever useful** (until you choose otherwise): one quiet message in the morning, when your
  quiet hours end, with anything that might help: the first three in full, the rest under **A few
  more** (at most six; ten a day with what joins it while you're in the app). Anything urgent comes
  right away (at most three a day). On a day with nothing worth saying it sends nothing and shows
  nothing: no news is good news.
- **Only when you ask**: it doesn't look by itself.

Under them, **How much I read a month** sets how much each account may use in a month to read and
judge mail: **Light**, **Normal** (the default), **Generous** or **No limit**. When a month's budget runs out your
partner says so once, plainly, and keeps just one thing going: it still reads the mail that can be
urgent and says only what can't wait; a card in the conversation offers the one way to raise the
budget. What it didn't read is kept, and read once the budget is back.

The month is spread over its days, so it never runs out in the first week: each day gets what the
month has left over the days left, and a quiet day's share carries on to the next. Each account gets
its own part of the day, so a busy Slack never crowds out your mail. On a heavy day an account reads
only what can't wait until the next morning; nothing it skipped is lost.

The morning message can also offer things that don't come from your accounts, each with a line
under it saying where the idea came from:

- **A next step**: what a finished task leaves to do, such as a follow-up issue still open after a
  merge, something a task noticed and left alone, or an Auto whose result changed.
- **Remembered**: something in your Nowledge Mem that matters now, such as a seat preference when
  a flight is coming up, or a conversation with another AI tool you left halfway. Ducter only
  reads your memory for this and never writes to it.
- **You mentioned**: something you said you'd get to some time ("I'll look at that PR later") with
  no day and no reminder. Anything with a day or a reminder is still a reminder, said at its time.
  Something your partner already looked into or answered when you said it isn't offered again.

Each offer has one button. If you leave it alone, it fades the next morning and nothing more is
said about it. If you reply to it instead, your reply is the answer: the button goes, and your
partner takes it from your words.

If you choose here instead of answering the first question, or don't answer it, it still takes one quiet look back
over earlier mail and your calendars, so it knows the bookings and bills already there. It says
nothing about that look.

What it may tell you: two things that don't match (a flight that lands the night before your
hotel starts, or a talk your calendar has on Saturday while a colleague's weekly report or the
organizer's mail says Friday, or the day you told Ducter yourself), someone waiting on your answer, you waiting on someone, something you promised
for today, a deadline or a payment, a price or a charge about to start, a quota nearly used up, a plan that changed, a
flight or train coming up (when, from where, when to leave), a service you use (maintenance on
your production databases, an outage, a job that keeps failing, a product shutting down), a
correction when a later mail changes something it told you, and, 10 minutes before a meeting,
what you have open with those people. Service notices it reads too, not only mail from people;
newsletters, marketing and receipts it leaves alone. Ask it any time ("anything for me?") and it
answers from the same things, most pressing first. Things found at the same time come in one
message. Each comes with **How I know**: each source on its own line (**Calendar**, **Mail**,
**You said**, **Web**, with its date), what that source says, and a link when it read a page;
then what it doesn't know yet (**Not known yet: what time it starts**) and, when it matters,
that it changed nothing (**I didn't change your calendar.**). Ask "how did you know?" and it
answers from those same lines, adding nothing. If it told you something was still open (a talk
with no time yet), it may come back once when it finds out: from a later mail, your calendar, or
a quick look at the event's public page (only the event's name, place and the days in question
are searched), with **Filling in the time: …** and the page it read. It also gives at most one next step, like **See if it can start earlier**: tap it and the work starts at
once, but it only looks things up or drafts; it never pays, books, deletes or marks anything read,
and sends only the reply you tapped **Send** on. Nothing in the morning message needs an answer:
there is no "not now" to press, it never shows up as waiting on you, and what you leave alone simply
fades by the next morning, with no word about it. Your partner never brings it up.

Someone waiting on your answer is mentioned only when it's worth your time: a real person (not a
service's notification or a sales address you never wrote to), with a question it can name, not
weeks old, and not answered by you anywhere since. It comes in the morning message, never as a
notification of its own. With Gmail, the reply is already written under it, in their language and
in the way you usually write, from the thread and a few of your own sent emails; nothing it reads
for that is kept. Edit it right there if you like, then **Go: Send**. It waits 30 seconds with
**Undo** before it goes, and then says **Sent to {name}**. If something needs checking first (a
fix you haven't shipped yet), it says so above the button. Nothing is ever sent without your tap,
and nothing is saved into your mailbox. In **Tasks** the same item shows the reply's first line
and **See the draft**, which takes you to it in the conversation.

Once a week, the morning message may end with one more quiet line: **{n} things I noticed this
week and didn't say**. These are things that looked off when your facts were put side by side
(a flight and a hotel in different cities, a renewal whose card was declined) that your partner
kept to itself. Open it to see each one: what it would have said, the mail or calendar entries
it put together, and the day. Answer **Should have said it** or **Shouldn't have said it**, or
**Stop asking about this kind**. Your answers decide whether things like these are told to you
from then on; until you have answered a full week and they show it's worth it, none of them is
said. Nothing is sent from there, nothing needs an answer, and the line fades the next morning.

Under each one, **Useful** or **Don't tell me this kind**. The second becomes a rule in **Your
rules**, where you can remove it. You don't have to do anything else: what you tap, reply to or
mark useful comes up first next time, and what you leave alone a little later, but no kind goes
quiet just because you didn't answer. Unread messages never make it stop. At night it never wakes you, unless you
said so for a kind ("wake me if a flight changes").

It doesn't tell you how much it read or list what it skipped. Ask "anything else?" and it tells
you what it left out; **What I read** under **⋯** on the card shows each look, and **What it
looked at today** under **Notifications** shows why it stayed quiet (see
[Settings](settings.md)).

It reads headers and the first lines of new mail, and keeps only small facts with dates (a
booking, a renewal, a promise) for 30 days after they stop mattering; never the mail itself.
