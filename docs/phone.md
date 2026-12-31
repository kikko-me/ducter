---
title: Your phone
description: Connect your iPhone, iPad or Android phone (foldables too) to Ducter, get notified only when something needs you, and keep your nights quiet.
order: 7
---

# Your phone

On your phone you can do almost everything you do in Ducter on your computer: read the
conversation, write to your partner, answer decisions, look at **Tasks**, and open a task.
Mostly, though, it tells you when something needs you and lets you answer in one tap.

One thing is easier on the Mac app: the changes themselves. On the phone, a finished task names
them in its line of proof ("2 files changed"); to read them line by line, open the Mac app.

Where you can use it:

| | How | Status |
|---|---|---|
| **iPhone and iPad** | The Ducter app, one app for both ([join the beta](https://testflight.apple.com/join/Z4GvWt7t)), or Safari | Public beta on TestFlight |
| **Android** | The Ducter app, with each release on GitHub ([below](#the-android-app)), or Chrome | Ready; the app updates itself |
| **Any other phone** | Its browser | Ready |

## Connect your phone

Your phone needs an address it can reach. If Ducter runs on a server with your own domain or
on your Tailscale network (see [Install](install.md#a-linux-server-that-stays-on)), it has one
already; with Tailscale, the phone needs the Tailscale app on, in the same Tailscale network. If not (a Mac
at home, say), you have two ways. With the Tailscale app on your Mac and your phone, run
`ducter tailscale` on the Mac: it gives the Mac an HTTPS address only your devices can open
(your phone reaches it while the Mac is awake). Or set up **From outside** with your own domain
on Cloudflare: see [From outside](#from-outside) below.

1. On the computer Ducter runs on, run `ducter pair`, or choose **Devices › Connect a phone or
   computer** in the Mac app.
2. Scan the QR code with your phone's camera, or open the link it shows. You can also go to the
   address and type the **Code**.
3. The phone says **Connected**.

Each code works once, for one device, and expires after 10 minutes. After that your phone
remembers the connection. For a second phone or another computer, get a new code the same way:
`ducter pair` on the computer Ducter runs on, or **Devices › Add a device › To talk with Ducter** in the Mac app (it works when the app is connected to a Ducter on a server, too). A code that was already used or ran out says so; just get a
new one. To disconnect it, run `ducter devices disconnect <name>` on the computer Ducter
lives on.

**More than one address.** Your Ducter can have several: your Tailscale network, your domain,
your Cloudflare tunnel. The iPhone and Android apps learn all of them and open Ducter at the best
one that works, checking that it really is your Ducter before using it. With Tailscale on, the
phone uses its Tailscale address; with Tailscale off, it moves to your domain by itself, with
nothing to connect again. In **Devices**, your phone's card says which way it is connected and
whether anyone in between can read it. (On Android this needs Android 13 or later; before that,
the app stays on the address it was connected with.) Safari and other browsers stay on the address
the page was opened at.

### From outside

**From outside** gives the computer Ducter runs on an address at your own domain, for example
`ducter.example.com`, through your own Cloudflare account. You need:

- a free Cloudflare account, and
- a domain on it. No domain yet? You can buy one right in Cloudflare; it's sold at cost.

Then tap **+ From outside** on the card of the computer Ducter runs on and **Set it up for me**
(or run `ducter anywhere on`). Ducter starts a task that does the steps with Cloudflare's own
program, and the card ticks them off as it goes. It needs you twice:

1. **Sign in to Cloudflare and pick your domain.** On a Mac a browser opens by itself; elsewhere
   the card shows a link and a QR code to open on your phone. Press **Authorize**.
2. **Say go** in the conversation, to create the tunnel and point the address (it suggests
   `ducter.<your domain>`) at this computer. Want another name? Reply with it. A name that is
   already used for something in your account is never replaced.

Then Ducter starts the tunnel, checks that the address opens from outside, and uses it: new codes
carry it. The address never changes. Only devices you connected get in; the address alone opens
nothing. Cloudflare decrypts the traffic at its edge before passing it on, as with any site on
Cloudflare.

**Turn off** (tap **From outside** on the card) stops the tunnel and takes the address away. The
tunnel and its address stay in your Cloudflare account: turn it on again any time, or delete them
in Cloudflare.

Made a tunnel yourself in Cloudflare's dashboard (pointing at `http://localhost:7777`)? Run
`ducter anywhere on --token <its token> --hostname <its address>` instead.

## Notifications

Right after connecting, Ducter asks: *"Shall I notify this phone when something needs you?"*
Choose **Yes, notify me**, or **Not now** and turn them on later under **Notifications**.

You get a notification **only when something waits for you and you haven't seen it** for about
half a minute. If several things come up close together, they arrive as one, so your phone
doesn't buzz over and over.

- **Results don't notify you** by default. Turn on **Also say when something's done** if
  you want them. Finished tasks then come together, at most one notification an hour saying how
  many are done; a task that didn't work still tells you on its own.
- **Send a test** checks that notifications reach this phone.
- **Stop notifications** turns them off for this phone.
- On **Android**, in Chrome, you can answer with **Go** or **Hold** straight from the
  notification. The Android app can't notify you yet: open it to see what needs you, or keep
  Ducter in Chrome as well for its notifications. In the iPhone's browser, tapping it opens the
  decision. The iPhone app (public beta on TestFlight)
  lets you answer **Go**, **Hold** or **Reply** right from the notification.

### In the iPhone app

The app's notifications work with any Ducter, with nothing to set up. Apple delivers them only
for the app's publisher, so your Ducter sends them through a small **notification relay** run by
Nowledge, the makers of Ducter. What it says stays private:

- **The words are encrypted for your phone.** When you turn notifications on, the app gives your
  Ducter a key that only this phone has. Your Ducter locks every notification with it; the phone
  unlocks it when it arrives. The relay and Apple only ever see **Ducter needs you**, which is
  also what you see for a moment if the phone can't unlock one.
- **What the relay does see:** your phone's notification address from Apple, when a
  notification goes out, roughly how big it is, and whether it's a question for you. It keeps
  none of that, only short-lived counters to stop abuse.
- **Disconnecting the phone** (or turning its notifications off, or connecting the app to another
  Ducter) stops the relay delivering anything more to it.
- If the relay can't be reached, the app says so under **Notifications**, and notifications may
  arrive late.
- **Rather not use it?** Use Ducter in Safari, added to your Home Screen (below): those
  notifications go through Apple's web push and never touch the relay. If you build the app
  yourself under your own Apple developer account, your Ducter can send to Apple directly with
  your own push key instead.

### In Safari on iPhone

iPhone shows notifications from a web app only once it's on your Home Screen (iOS 16.4 or
later). In Safari, tap **Share**, then **Add to Home Screen**, and open Ducter from the Home
Screen icon from then on. Ducter reminds you of this when it matters.

## Quiet hours

From **23:00 to 08:00**, in your phone's time zone, Ducter doesn't notify you at all. Nothing
breaks through. When quiet hours end, you get at most one notification about what waited
overnight.

Your tasks keep working through the night; only the notifications wait. A decision that can be
undone still goes ahead with its default if you don't answer in time, and you'll see **No answer, so I
went ahead** on it. Anything that can't be undone, or that
sends, publishes or deploys something, waits for you.

If you turn quiet hours off, they stay off, even when you connect another phone.

To change the hours or turn them off, open **Partner** and use **Quiet hours** (see
[Your partner and settings](settings.md#partner)).

## Text size and the keyboard

The iPhone app follows the text size you set in the iPhone's **Settings › Display & Brightness ›
Text Size** (or **Accessibility › Larger Text**), all the way up to the largest accessibility size:
the words grow and wrap, buttons and rows grow with them, and the screen keeps its width. A change
in Settings shows the next time you look at Ducter, without reopening it.

In a browser, Ducter follows the browser's own font size setting the same way.

When you write, the conversation ends where the keyboard begins: the box you type in sits on the
keyboard and the top of the screen stays where it was. The iPhone app's keyboard has no ‹ › 完成
bar above it: the page's own composer is the whole bar, and typing, dictation and the predictive
suggestions are the keyboard's own. The status bar follows **浅色和深色** in **Settings**: on
**深色** its words are light, on **浅色** they are dark, whichever way the phone itself is set.

## Links

A link in Ducter that goes somewhere else, like a pull request a task opened, opens on your phone
the way any link does: in its own app when you have it (the GitHub app for a GitHub link), otherwise
in your browser. Both are where you're already signed in, so a private repository opens instead of
saying it can't be found. The system's back button in the corner takes you back to Ducter.

## On an iPad

The iPhone app runs on iPad too, from the same TestFlight link, and so does Ducter in Safari.
Connect it the same way, with its own code.

- **Held across** (or a 13-inch iPad held upright), the conversation stays on the left and
  **Tasks** stands beside it. Open a task there, and it opens in that place while the
  conversation stays where it was.
- **The whole screen.** Tap the arrows at the right of Tasks' header (or press ⌘2) and Tasks
  fills the screen as it does on a Mac: everything that needs you, what's working, what's
  waiting and what's done today, side by side, sorted by state or by project. Open a task from
  there and it fills the screen too, with Tasks kept beside it as a list on the left, so the
  next task is one tap away. The same arrows, ⌘2 again, or **Conversation** at the top
  bring you back to the two sides. On a foldable opened like a book, the two sides already are
  the conversation and Tasks; a task you open to fill the screen stands on one side of the
  fold, with the list on the other. Unfolded flat, the same arrows still fill the screen and
  bring it back beside the conversation.
- **A task's own actions** live in one **⋯** at the top right: the previous or next task, its
  working copy, the Workbench, Share, and ending it. The leading **‹** goes back to Tasks (or the
  conversation on a phone), and the arrows at the far right fill the screen when there is room.
- **Upright, or side by side with another app** in Split View or Stage Manager, Ducter is one
  column, as on a phone. Turning the iPad or resizing the window keeps what you were reading and
  typing.
- **With a keyboard:** ⌘N starts a new task, ⌘1 shows the conversation, ⌘2 Tasks, ⌘3 your
  devices, ⌘4 your partner, ⌘, Settings and ⌘K the box to write in. Esc goes back one level. Hold
  ⌘ to see the list. A trackpad shows what you can tap as you point at it.
- Everything that says "this phone" says "this iPad" there; notifications and quiet hours work
  the same way.

On iPhone Duo the app runs open or closed, laid out for the display it is on. Filling the whole
open display, edge to edge, is coming soon.

**Opening the app** shows what you saw last straight away, even when your Ducter is far away;
what's new since then arrives a moment later. If your Ducter can't be reached, the app says so
and offers to try again.

**When the app is newer than your Ducter.** The app shows the pages your Ducter serves, so a
Ducter still on an older version shows its older pages, and newer things wait for it. The app
(iPhone, iPad or Android) then says so in one line: "Ducter on … is still …, older than this app".
Tap **Update it** to go to **Settings › Your devices**, where your Ducter's own card has
**Update**, or **Got it** to put the line away until the versions change again.

## The Android app

**Install it.** On your Android phone, open
[Ducter's latest release](https://github.com/wey-gu/ducter/releases/latest) and tap the file that
ends in `-android.apk`. Android asks once whether your browser may install apps; allow it, then
open Ducter. Connect it the same way: scan the QR code from `ducter pair`, paste the link, or type
the address and code.

**It updates itself.** When a new version is out, a card says what's new; tap **Update**. The first
time, Android asks once whether Ducter may install its own updates: turn on **Allow from this
source** and come back. Ducter checks the download against the release before anything changes,
and only installs a copy signed the same way as the one you have. Android closes the app to put
the new one in; open it again and it says **Back, now on** the new version. To check yourself,
open **Settings › This phone** and tap **Check for updates** beside the app's version (it is on
your phone's card in **Settings › Devices** too), or touch and hold the Ducter icon and choose
**Check for updates**.

**If the download breaks off.** The card says so, and nothing on your phone changes. Tap **Try
again**, or **Download in the browser**: it opens Ducter's download page, where your browser
fetches the same file (it can pick up where it stopped, and uses your browser's connection);
installing it over the app keeps everything. Some networks can't reach GitHub at all; there is no
other place to download from yet, so try another connection. Close the card and the update is
offered again the next time you open Ducter.

**On a foldable.** Open it like a book and the conversation sits on one side of the fold and
**Tasks**, or the task you open, on the other. An opened task's own actions are in its **⋯** (the
previous or next task, its working copy, the Workbench, Share, end), beside one leading ‹ Tasks
and the fill. Unfolded flat, **Tasks** can still take the whole screen with the arrows at its top.
Stand it half-open on a table and the conversation is above the fold, Tasks below. Folded, it is one column as on any phone. Folding, unfolding and turning
keep what you were reading and typing.

Notifications from your Ducter in the Android app are coming soon; until then, Ducter in Chrome
notifies you as above. The app's notifications today are about **Use this phone**, below.

## Let tasks borrow your Android phone

Some errands live in an app on your phone: an order in a delivery app, a reply in a chat app. With
**Use this phone**, a task can borrow the phone you already use, with your apps and accounts on it,
for as long as the errand takes.

**Turn it on (once, about a minute).** In the Ducter app on your Android phone, open **Settings ›
Devices**, tap your phone, then **+ Use this phone**. Android wants you to flip one switch
yourself; Ducter shows each page you'll see, with a fingertip where to tap, and opens the right one
for you:

1. **Allow restricted settings** (Android 13 and later, when you installed Ducter from a
   download). Android shows that choice only after you've tapped Ducter once, so this step has two
   parts: in **Accessibility**, tap the greyed-out **Ducter**; Android says it's restricted, so close
   that message and come back. Then in Ducter's **App info**, tap the three dots at the top right,
   **Allow restricted settings**, and confirm with your screen lock.
2. **Turn on Ducter:** in **Accessibility**, tap **Ducter**, turn on **Use Ducter**, then **Allow**.
   You come straight back to Ducter.

Installed from a store, or on Android 12 or older, you only do step 2. If Ducter is still greyed out
at step 2, tap **Ducter still greyed out? Back to step 1**.

Once it's on, Android asks once whether Ducter may show notifications. Say yes and, while a task
borrows the phone, **Stop** is also in your notifications, under **Using this phone**.

**Or just ask.** Say "use my phone to…" before you've turned it on, with Ducter open on your
phone: you get a card, **"Check the autumn leaves" needs your Pixel**, with **Turn it on**. Tap it
on any of your devices and the steps above open on your phone; once Android's switch is on, the
task carries on by itself. Ducter never asks you to turn on USB debugging, plug in a cable or open
Developer options.

**Which phone.** Ask for something in your own apps ("check my WeChat", "on my Pixel") and the task
uses your phone, never Ducter's own phone on an Apple silicon Mac, which has none of your accounts. If you say
**Not now**, the task tells you it couldn't do it without your phone; it may ask whether Ducter's
own phone would do, and never switches by itself. Ask to try your team's app on Android, or to
install an app on a clean phone, and it uses Ducter's own phone, never yours.

**When a task wants it**, you get a card: **"Order lunch" wants to borrow your Pixel**, with
**Not now** and **Lend it**. Nothing happens until you say.

**If you already said so, it doesn't ask again.** Tell Ducter "use the phone in my hand to check when my
order arrives" and the task borrows it straight away; the conversation says **Borrowed your Pixel, as you
said**. Those words lend it once, for that task. If it isn't clear that you meant this phone, now, you
get the card. Sending, paying and deleting still ask every time.

**You don't need to open Ducter on the phone.** While Use this phone is on, the Ducter app keeps a
quiet connection to your Ducter (a notification, **Use this phone is on**, which you can hide), so
when you tap **Lend it** on your Mac or anywhere else, the task starts on the phone with Ducter
closed or in the background.

- **If the phone is locked**, nothing happens through the lock. The phone shows **"Order lunch"
  starts when you unlock** (on the lock screen it doesn't name the task), with **Not now**. Unlock
  it and the task starts by itself.
- **If your Ducter can't reach the phone** (it's offline, or Android closed Ducter), the task's
  page says **Lent: can't reach your Pixel right now; starts when it connects**, and why, as far as
  Ducter knows. If Android limits Ducter in the background on your phone, set Ducter's **Battery**
  to **Unrestricted** in App info.

While it's lent:

- A small pill sits at the top of the screen over every app: **Ducter is using this phone**, what
  it's doing right now, and **Stop**. Each tap shows as a soft ring where it lands.
- Anything that sends, pays, deletes or confirms waits for your Go on a card, every time.
- Banking, wallet, payment, password and authenticator apps stay out of reach, and what is in a
  password field is never read.
- **It can sign in and pay with what you saved** in [Passwords & cards](passwords-and-cards.md#in-an-app-on-your-phone),
  without seeing it: it asks you the first time in each app, and before every payment. For a sign-in
  you haven't saved, or a code, the card asks you to do it on the phone, and the task sees nothing
  until you tap **Done**.
- Tap **Stop** on the pill, or **Stop** on the task from any of your devices, and the phone is
  yours again at once. The task won't ask for it again by itself; if you write to the task later
  ("go on with the phone"), it asks you once more with a new card.
- **Locking the phone pauses it.** The screen stays on while a task is using it; press the power
  key and the task stops doing anything at once. When you unlock, it doesn't carry on by itself:
  the phone asks **Keep lending this phone to "Order lunch"?** with **Keep lending** and **Not
  now**. Keep lending, and it picks up where it was; Not now, and the phone is yours again. A
  pause that lasts half an hour gives the phone back, and **Stop** always does at once. If the
  screen ever turns off by itself, that isn't a lock: the phone stays lent and the screen comes back
  on.
- However it ends (you tap **Stop** or **Not now**, the task finishes or gives it back), the task
  knows at once, and the task's page says so in a thin line: **You took back your Pixel**, with the time.
- If the phone stops answering while lent (it lost its network, or Android closed Ducter), the task
  says so at once instead of waiting, and gives it back after a few seconds. On the task you see
  **Pixel isn't answering right now**.
- When a step is yours (signing in, a code), the card says exactly what to do. After you tap
  **Done**, the task checks the phone before it goes on.
- Testing something that takes the phone away, like locking it, airplane mode or swiping Ducter
  out of recent apps? The task never does that itself: a card asks you to do it by hand, with the
  exact steps, and the task reports what it saw afterwards.
- Switches that cut your phone off, like Wi-Fi, Bluetooth or airplane mode, wait for your Go too.

**Lending it while you're not holding it.** Ducter never asks for your phone's screen lock PIN:
the lock guards everything on your phone, and locking it is how you say stop. If you'd like a task
to carry on while the phone sits on your desk or in your pocket, open **Lend it while it's
locked** on the phone's card in **Your devices**. It walks you through Android's own setting: on the
phone, open **Settings** and search for **Extend Unlock** (**Smart Lock** on some phones), confirm
your screen lock when Android asks, and turn on **On-body detection** or **Trusted places**. While
it's on you or in that place, the phone doesn't ask for the lock again after the screen goes off,
so the task can go on.

On the task's page, a task that uses your phone says so where it says who does it: **Codex on your
Pixel**.

Between tasks it reads nothing. The phone's card says so in three short lines: what it does only
while lent, what waits for your Go, and what it never touches. To turn it off, tap **Use this
phone** on the phone's card, then **Stop lending**: that also turns Ducter's switch off in Android, and the quiet connection with it. The
connection is what lets a task start and work with Ducter in the background; while a task is
borrowing the phone, its notification says so, with **Stop**.

**Screen recordings.** Ask a task to record what it does ("record it and send me the video") and
Ducter records the phone's screen itself. Android asks you once, with its own dialog on the phone
(on a Pixel, **Start now**); nothing is recorded until you allow it, and there's no sound. Because
that dialog shows only on the phone, it's your turn: a card on every device says **Tap Start now on
Pixel so it can record the screen**, with the two minutes left and **Skip recording**, the pill
says **Your turn: tap Start now**, and you get a notification if you're not looking.
While it records, the pill shows a small red dot and **Recording the screen**. When the task stops
it, the video is saved on your phone (Movies › Ducter, in Photos) and sent to your Ducter, which
checks it before the task says it's done; you can play it in the conversation: tap it, and it plays right there. Stopping the task
stops the recording too, and what was recorded is kept.


**iPhone:** not available. iOS doesn't let one app use other apps, and the ways around it need
Xcode and a Mac next to the phone. On an iPhone, tasks use apps on your Mac or Ducter's own phone (on an Apple
silicon Mac) instead.
