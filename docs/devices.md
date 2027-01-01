---
title: Your devices
description: The computers Ducter works on, what each can do, how it keeps working when the window closes, and how to stop it.
order: 3
---

# Your devices

Ducter works on computers you own. The one it **lives on** (your Mac, Apple silicon or Intel,
macOS 13 or later, or a Linux server) holds your conversation and your partner. Tasks run there,
or on another computer you add for tasks: a Mac, a Linux machine or a Windows PC (preview). Your
phone (iPhone, iPad or Android), and other computers, can connect to it to talk and decide (see
[Your phone](phone.md)).

## All your devices at a glance

In the Mac app, **Your devices** shows all your devices as little clay islands
on a calm sea. The computer Ducter runs on is the big one in the middle, with Ducter sitting
beside it. Each other computer, and each phone you connected, has its own island with a bridge
back to the middle one, because everything connects through the computer Ducter runs on.

- **Little parcels cross a bridge** while a task is running on that computer. When it's done
  they stop; the bridge stays.
- **The AI agents signed in on a device** stand on its island as a small row of coins (hover one
  for its name; the card lists them by name). Tap one and every island where it is signed in
  lifts a little.
- **What the computer Ducter runs on can do** stands on its own little pier in front of it, at
  full size. The other devices' abilities are on their cards.
- **A device that can't be reached** sits in a soft mist with one line, such as *Can't reach*
  and when it was last seen. Nothing needs fixing on your side; it shows up again when it's back.

The list on the left has one line per device: its name and the one thing worth knowing about it
now (*Ducter runs here*, *Awake*, *2 tasks*, *Asleep*, *Tasks can borrow it*, *Online 2 h ago*). The last line, **Add a device**, adds one: it asks what the
device is for. **To talk with Ducter** is a phone, a tablet or another computer you chat from;
**For Ducter to do tasks on** is a server at home, a NAS, another Mac or a Windows PC (preview)
([Add a computer](add-a-computer.md); [A Windows PC](windows-worker.md) for Windows). Choose a line
or an island to see that device's card. It reads
top to bottom like a character in a game:

- **Who:** the device itself, big, with its name under it. Click the name to **rename** it (the
  one Ducter runs on too): type, then Enter to keep it or Esc to leave it as it was.
- **How it is:** one line, such as *Ducter runs here*, *Doing 2 tasks for Ducter*, *Asleep*
  (it carries on when it wakes) or *Can't reach* (last seen 2 h ago).
- **What it carries:** its AI agents, one coin each. A grey coin is signed out; a small dot means
  a newer version is out. Tap a coin to see its details right there: its version and how it was
  installed, an update, **Use it for tasks** (with **Doesn't work on web pages** under it on an agent
  that never takes web-page work), and who shares its account. With more than one computer the switch
  is for this one only and says its name, such as **Use it for tasks on MacBook**: turned off, new
  tasks there go to your other agents, and a task it is already doing there goes on. **Add an AI** at the end
  of the row lists the agents not on that device yet, and the [ACP agents](#acp-agents) on it you
  can add.
- **What it can do:** a few chips, such as **Browse**, **Use the computer** and **From outside**. One tap
  turns one on or off. The small **i** on a chip says what it does.
  - **Calls** is on the card of the computer Ducter runs on, because a call doesn't run on any
    one computer. **+ Calls** takes you to **Settings › Accounts** and starts connecting Tuwa,
    the phone line Ducter calls through; once it's connected, tapping **Calls** opens its card
    there. If your Tuwa sign-in runs out, the chip says **Sign in again**. See
    [Phone calls](calls.md).
  - **From outside** on the card of the computer Ducter runs on lets your phone and other
    devices reach it from outside, at your own domain on Cloudflare. **+ From outside** says
    what you need and offers **Set it up for me**: a task does the steps, and the card ticks them
    off. Once on, its **i** shows the address, who can get in (only devices you connected) and
    **Turn off**. On a server with your own domain or a Tailscale address it's simply on. See
    [Your phone](phone.md#from-outside).
  - **Use a phone** is on the card of an Apple silicon Mac (the one Ducter runs on or one
    that does tasks for it). Intel Macs get it later. It gives Ducter a phone of its own on that Mac: see
    [Ducter's phone](#ducters-phone) below.
  - **Use the computer** is on the card of a Mac. It lets tasks use that Mac's apps the way you
    do: see [Tasks in your Mac's apps](#tasks-in-your-macs-apps) below.
  - When Ducter runs on a server and your Mac has **Use a phone** or **Use the computer** on, the
    server's card says so: *Use a phone*, with *On MacBook Pro* under it. Ducter can do it, on that Mac; tap the
    chip to open the Mac's card. (With several Macs, the card names one and adds *+1*.)
  - A faded **Use a phone** marked **coming later** on a server's card means no computer of yours
    has it yet; tap it to read what it is. Add it on an Apple silicon Mac and the chip points
    there instead. A server shows no **Use the computer** of its own: it has no screen, so that
    one is always on a Mac.
- **What it can and can't touch:** a sentence or two in a soft box. A computer that does tasks uses
  the AI and code on it and never sees your conversations; a phone you lend says what it does only
  while lent, what waits for your Go, and what it never touches; the computer Ducter runs on says
  your conversations are kept there.
- At the foot, folded, the things you rarely need. Open **How it's connected** (its summary says
  the way, such as *Through your domain*) for:
- **How it's connected:** for a device that is connected now, which way it reaches Ducter
  (**Through your tailnet**, **Through your domain**, **Through your Cloudflare tunnel**, or
  **On this same computer**) and, on the line under it, whether anyone in between can read it.
  Everything is encrypted all the way except through a Cloudflare tunnel: Cloudflare opens the
  traffic at its edge, so the card says *Cloudflare can read it*. Below that, one quiet line such
  as *Connected via the app and command line*; the **⋯** beside it shows each connection with its
  own **Remove**.
- **Addresses that reach it:** folded at the foot of the card of the computer Ducter runs on, every address it has
  (your Tailscale network, your domain, your Cloudflare tunnel), each with **Reachable**,
  **Can't reach** or **Not checked yet**, and **In use** for the one this window uses. The Ducter
  apps on your phone and Mac know all of them and use the best one that works, so adding or
  removing one never means connecting your devices again. A web page stays on the address it was
  opened at.
- **Remove MacBook**, at the very end of the card: the one destructive action. Ducter asks once and
  says what it means. It takes the whole computer: its app window and command line are cut off too,
  except the window you are using. To bring the device back, connect it again with a new code.

Ducter's own version shows on the card only when there is an update; **Settings › About** lists
every computer's version, with **Check now**.

Phones and app windows have the same card, without coins. Two phones that would get the same name
the second one gets a *2* after its name; rename either.

**One computer, one card.** When the Ducter app connects your Mac to a Ducter on a server, the
`ducter` command line on that Mac connects too. It isn't a device of its own: the Mac's card says
*Connected via the app and command line* (open **How it's connected**), and the **⋯** beside that
line removes just the command line.

## Ducter's phone

Some things only happen in an app on a phone. **Use a phone** gives Ducter its own Android phone
(Android 16 with Google Play), running on an Apple silicon Mac and apart from your own phone. You put apps on
it and sign in to them yourself; then Ducter can get things done in those apps for you.

**Adding it.** Tap **+ Use a phone** on the card of your Mac: the Mac Ducter runs on, or a Mac
that does tasks for a Ducter on a server (the phone then lives on that Mac, and the tasks that need
it run there). Ducter says what it downloads (about
2.3 GB, once), how much space it takes (about 10 GB once the phone has been used), and when it
runs. The phone comes from Google under Google's licenses: read them there (**Read**), turn on
**I've read and agree to these licenses**, and tap **Add it**. The card shows the download; you
can do something else meanwhile. You don't need Android Studio or anything else. For now this is
for Apple silicon Macs; Intel Macs get it later. When Ducter runs on a server and one of your Macs has the phone, the
server's card shows **Use a phone** with that Mac's name under it.

**When it's awake.** The phone wakes by itself when a task needs it or you open it, and goes back
to sleep a few minutes after nothing needs it. The first start takes about a minute; after that, a
few seconds. Just looking never wakes it: when it's asleep, its screen shows it dozing with
**Wake**, because waking uses your Mac's battery and memory.

**Putting your apps on it.** Tap **Open the phone** on the card. It's your turn: tap, swipe and type
as on a phone (Back, Home and Recent apps are under the screen). Open Google Play, sign in to your
Google account, install the apps you want, and sign in to them. Ducter can't see the phone while
it's your turn. Tap **Done** when you're finished.

**Asking for something.** Just say it, such as *"Use your phone to check my orders in the app"*.
The task works on the phone; you can watch it from the task (**Watch it use the phone** opens it
beside the task, in the Workbench's **Phone** page) or from
the card (**Watch**), and take a turn with **My turn** and **Hand it back**, as with
[Ducter's browser](#browsing-the-web-on-a-server). If the task is in the middle of a tap when you press
**My turn**, the button says **Yours after this step**, and the phone is yours as soon as that step
is done. Under the screen, **What it did** lists its last few taps, typing and the apps it opened
(never what it read or typed). When you only need to see something, such as a QR code to scan, the
task sends you a picture of the screen instead of asking you to take over.

**What always waits for you.**
- Any tap that sends, posts, pays, buys, installs, deletes, calls, confirms or signs out: the task
  asks first on a card that says what it will do (**Tap it**, or **Not yet**). One yes covers that
  one tap.
- Signing in, codes and puzzles: the card says **Open the phone**; you do it, then **Done**.
- Banking, wallet and payment apps, password managers and authenticator apps: Ducter can't see or
  use them at all, and never types into a password field.

**Erasing it.** The **i** on **Use a phone** has **Erase this phone**: its apps, sign-ins and data
are deleted and you get a fresh phone.

## Tasks in your Mac's apps

Some work lives in an app: export a Keynote deck, reply to a mail, change something in an app that
has no website. **Use the computer** lets a task use the apps on one of your Macs the way you do:
read a window, click, type. It works in the background, without taking your mouse or your screen;
a second pointer shows where it acts.

**Adding it.** Tap **+ Use the computer** on the card of your Mac (the one Ducter runs on, or one
that does tasks for it). macOS then needs two switches for **CuaDriver**, the helper that does the
clicking, in **System Settings › Privacy & Security**: **Accessibility** (to use the mouse and
keyboard) and **Screen Recording** (to see what's on the screen). The chip's **i** shows which are
on, and **Open the guide on** your Mac walks you through both on that Mac's screen. Ducter never
turns them on by itself. CuaDriver is the same helper **Browse** uses; if it isn't on that Mac yet,
the **i** says so, with **Install cua-driver**: that shows exactly what will run (Cua's official
installer, no administrator password), and **Install** does it there while the card shows the
seconds. When it's done the card moves on to the two switches by itself. A small **View on GitHub**
link stays if you'd rather look first.

**Asking for something.** Just say it, such as *"Export the Q3 deck in Keynote as a PDF"*. The task
runs on a Mac with **Use the computer** on. While it works in an app, the task says *On MacBook, in
Keynote*, and the Mac's card lists it, each with **Stop**: one tap and it stops using your apps at
once, and tells you what it did.

**What always waits for you.**
- Anything that sends, posts, pays, buys, installs, deletes, calls, confirms or signs out (a
  button, a menu item, Return in a mail or chat app): the task asks first on a card that says what
  it will do. One yes covers that one action.
- Signing in, passwords and codes: you do it yourself on the Mac, then **Done**.
- Password managers, Keychain and Passwords, authenticator, banking, wallet and payment apps, and
  System Settings: tasks can't see or use them at all, and never type into a password field.

For now this is for Macs. When Ducter runs on a server, it uses your Mac's apps through that Mac,
and the server's card shows **Use the computer** with that Mac's name under it.

## Let this Mac help with tasks

When the Ducter app on your Mac is connected to a Ducter on a server (say, *hel*), your Mac's
card has a chip **Does tasks for you**, and **Settings › Where it runs** has the same switch: **Let this
Mac help Ducter with tasks**. Turn it on and your Mac becomes one of hel's computers, with the AI agents signed in on it (Claude
Code and others), its repos and its browsers: *"run it on my Mac"* now works, and so do errands
that need the sites you're signed in to in your Chrome. If a task on hel comes to something only
you can do at a site (signing in, signing up, showing you're human), Ducter asks once for that
site: **Continue on {your Mac}, in your own Chrome?** Tap **Move it there** and
the task carries on in your Mac's Chrome; its line says **Continued on {your Mac}**, and from then
on that site goes straight to your Chrome without asking. **I'll sign in here** signs in on hel as
before. The sites you said yes to are listed under **Signed-in sites** as **Straight to your
Chrome**; **Remove** one and Ducter asks again next time. Your sign-ins stay on your Mac: hel only gets back what the pages say. Buying still stops
at the checkout for your own tap. If your Mac is asleep, the card says so: open it, then tap
**Move it there**.
It keeps running in the background,
starts when you log in, and starts again if it stops. It only does tasks: it never sees your
conversation. Turn it off and it stops, and hel forgets it. If tasks are still running on it,
Ducter asks first, and **After they finish** is the default. From then on, every task says which
computer it's on (see [Which computer a task runs on](#which-computer-a-task-runs-on)).
- **Update:** a device that's behind says **Update available** by its name and gets an
  **Update** button on its card. A computer that can't update itself from here says why and shows
  the one line to run on it, with **Copy**. See [Updates](install.md#updates).

### ACP agents

An agent that speaks ACP (the Agent Client Protocol), such as Gemini CLI, goose or Qwen Code, can
take tasks like the agents Ducter already knows. Add it on the computer it's on: open that computer's
card and tap **再登录一个 / Add an AI** at the end of its agents.

- **{device} 上的 ACP agent / ACP agents on {device}** lists the ones Ducter knows that are installed
  on that computer (Gemini CLI, goose, Qwen Code, GitHub Copilot CLI, Auggie, Cline, Kiro CLI,
  Mistral Vibe and OpenHands), each with the exact command it will run. Ducter only looks for the
  file; nothing runs. Tap **添加 / Add**.
- **用命令添加 / Add by its command**: give it a name and the command that starts it in ACP mode (for
  example `kestrel --acp`). Or tap **从文件夹或 git 地址添加 / From a folder or git address** for an
  agent that comes with its own plugin file.

It joins that computer's agents as a grey coin, **关着 / Off**, and its card opens: what it will run,
the folder it works in, the variables it gets, how it speaks, and what it won't do. Nothing runs until
you tap **打开 / Turn on**. After that it's one of the agents you can pick for a task on that
computer, and its own slash commands show when you type `/` in its task. You can also just say so in the conversation: ask for a task on it, move a task to it, make it where new tasks start, or keep a rule like "backend work → goose". Tap its coin later to
**关掉 / Turn off** or **删掉 / Remove** it. This works on any of your computers, the one Ducter runs on
and the ones that help with tasks.

### Your AI agents' versions

Tap an AI agent's coin on a device's card to see the version it runs there and how it was
installed, for example *Version 0.167.0*, installed with npm. When a newer one is out, the coin
has a small dot, and its details say **Update to 0.168.0** with an **Update** button. When an
update lands, the coin pops once. Ducter updates it the same way it was installed (npm, Homebrew, or the agent's
own installer), but only once nothing is running on that agent there: you may see *Waiting for its
work to settle…* first, then *Updating to 0.168.0…* and *Done, now on 0.168.0*. If the new version
doesn't start, or its sign-in stops working, Ducter puts the previous version back where it can
and says so.

Some updates are big: Codex installed with npm downloads about 155 MB each time. While it
downloads you see how far it is, for example *Downloading (61 / 155 MB)*, then *Installing…*,
which takes seconds; the version you have keeps working until then. Where the download can't be
seen, the time it has taken shows instead (*Updating to 0.170.0… 2 min 5 s*). If it is taking much
longer than usual on that computer, one line says *Slower than usual; the network may be slow*
with **Keep waiting** and **Stop**. Stop leaves the version you have as it is; a download that
stops moving for two minutes is stopped for you, and **Try again** starts it over.

- **Ducter hasn't checked this version yet** means Ducter hasn't tried it with this version
  yet. It usually works fine; it is just said plainly.
- **Updates with the Codex app** means this copy came with the Codex app, so the app updates it;
  Ducter leaves it alone. **Updates with Ducter** means it ships inside Ducter.
- **Update all** (at the top of your devices, when more than one thing has an update) updates
  your AI agents too, after Ducter on each computer, each once nothing is running on it there. If a
  computer goes away in the middle, its line says it is waiting for it to reconnect; when Ducter
  there restarted and cut an update off, it starts that update again once by itself.
- **Update automatically** (under your devices) also covers your AI agents: in quiet hours, when
  nothing is running on one, Ducter updates it, but only to a version it has checked. Anything
  else waits for your tap.

From the command line: `ducter update --agents --check` shows them, `ducter update --agents`
updates the ones behind (`--all` for every computer, `--json` for scripts).

The phone shows the same list and cards under **Settings › Your devices**, without the islands: tap
a device to open its card.

### Nowledge Mem in your AI agents

Only if you already use [Nowledge Mem](https://mem.nowledge.co): tap an AI agent's coin on a
device's card to see whether Nowledge Mem is set up in it there: *Nowledge Mem 0.7.34 installed*,
or *Nowledge Mem not installed* with **Install**. It matters twice: Ducter's tasks on that
computer run with it, and so do your own sessions. Ducter reads this from Nowledge Mem's own
check on that computer, which looks at the agent's settings but can't prove the agent loads it,
so the line says "installed", never more. *Worth a look* means the check couldn't settle it, for
example two copies; **Sort it out** fixes it the same way. If sorting it out didn't work last
time, the row says **Last try: …** instead of the same button, with **See the task** to the task
that tried and **Try again**. It goes away once the check finds one copy left.

**Install** first says what it will change, then starts one task on that computer that follows
Nowledge Mem's own setup guide. It changes only that agent's own settings, nothing of
Ducter's, and asks you for a connect link if Nowledge Mem isn't connected there yet. Start the
agent again afterwards to use it. Nothing is ever installed without your tap.

On a computer for tasks, signing it in to Nowledge Mem also connects its AI agents. If the
sign-in works but an agent there doesn't connect (it can happen on a Windows PC), the row says
**Not connected yet:** and names the agent, with **Connect** to try again.

When an AI agent on one of your computers doesn't have it, your partner recommends it once, with
**Install** and **Not now**, and waits for your answer. It never asks again for that computer and
agent. With **Remember things** off, or without Nowledge Mem, none of this shows: Ducter and its
tasks work the same without it.

Each device is in one of three states:

- **Awake:** ready to work.
- **Asleep:** a laptop with its lid closed, for example. It carries on when it wakes: its tasks
  pause and pick up again. Nothing is lost.
- **Can't reach:** Ducter can't get to it right now, with when it was last seen.

Another computer you added for tasks shows its own name and the line *Helps Ducter with tasks* (or what it
is doing). When it is asleep or can't be reached, the line says that instead. To give it a name
you'll recognise, click its name on its card; Ducter knows it by the new name from then
on, and tasks you started there before keep going.

What a device can do:

| | What it means | Status |
|---|---|---|
| **Browse the web** | The computer can get things done on the web: look things up, read pages, gather what it finds. In your Chrome when your AI agent has its own browser, otherwise in Ducter's own browser | Ready on a Mac and a Linux server; on a Windows PC (preview), Ducter's own browser isn't there yet (see [A Windows PC](windows-worker.md)) |
| **Reach from outside** | Reach Ducter from your phone or another computer, with a one-time code | Ready (needs an address that works from outside: your own domain or Tailscale on a server, see [Install](install.md#a-linux-server-that-stays-on), or on Cloudflare, see [From outside](phone.md#from-outside)) |
| **Use the computer** | Tasks use the apps on the computer the way you do, asking before anything that sends, pays or deletes ([above](#tasks-in-your-macs-apps)) | Ready on a Mac (it needs CuaDriver and two macOS switches); a server uses a Mac's |
| **Use a phone** | Ducter gets things done in apps on a phone of its own, running on an Apple silicon Mac ([above](#ducters-phone)) | Ready on an Apple silicon Mac: the one Ducter runs on, or one that does tasks for it; Intel Macs get it later |
| **Make calls** | Ducter makes phone calls for you, through Tuwa or from your own Android phone | Ready (needs a Tuwa account, or your own phone with a cable kit and a live-voice key; see [Phone calls](calls.md)) |

To give a device something, tap its dashed chip (**+ Browse**). When it's done you see, for
example, *"MacBook can browse the web now"*. Tap the chip again to take it away.

### Browsing the web

Browsing the web now uses your AI agent's own browser when it can:

- **Codex**, with the Codex app installed and its computer use turned on, works in your Chrome.
- **Claude Code** works in your Chrome through the Claude extension, when the extension is
  connected.

Then **Browse** is ready, its **i** says it works in your Chrome, and there is nothing to set up. A task there is
signed in to the sites you are signed in to, as you. It keeps to what it opened:

- **It opens a window or tab of its own** and works only there. It never types into a page you
  had open.
- **Before it types, it checks** that the window in front is the one it opened. If it isn't, it
  stops and asks.
- **It closes what it opened** when it's done, and nothing else.
- **Signing in, submitting forms, posting and paying are always left to you.** When a page needs
  one of these, the task asks, and you tap **Go** when you've done it.

Otherwise, and always for pi and DeepSeek Harness, Ducter uses its own browser. That needs
Google Chrome in Applications and a small free helper, the browser driver (cua-driver). Choose
**Browse the web** and Ducter walks you through three small steps, with no
Terminal. It installs the driver, then asks you to turn on two switches in System Settings,
which macOS wants you to flip yourself. Each step checks itself off. If the Claude extension
turns out not to be connected when a task starts, that task moves to Ducter's own browser by
itself and says so.

What you'll notice with Ducter's own browser:

- **A second Chrome window** appears while a web task runs. It is Ducter's own Chrome, with its
  own profile, separate from yours. It moves itself to the bottom right, behind your work, gives
  your keyboard back right away, and closes when the task is done.
- **Signing in is yours.** When a site needs a login, the task asks you to type it yourself in
  that window, then tap **Go**. Your password never reaches the AI. Sign-ins are remembered for
  the next task.
- **Submitting forms and paying are always left to you.**

### Browsing the web on a server

On a Linux server (a VPS with no screen) your AI agent has no browser of its own, so Ducter
brings one: **Ducter's own browser**, a real Chrome that runs on the server with no window.

- **Adding it is one tap.** Tap **+ Browse** on the server's card in Devices.
  Ducter downloads Chrome (about 210 MB, the first time only) and says **Getting ready…** until
  it can start. From a terminal, `ducter ability add browser` does the same.
- **If the server lacks a few system libraries**, and Ducter doesn't run as root, it can't
  install them itself. The card says so under its chips, with the one line to run on the server
  (`sudo apt-get install …`); run it, and the card clears by itself. As root, Ducter installs them itself.
- **On Ubuntu 23.10 and later** (24.04 included), the system doesn't let a normal user's Chrome
  start its security sandbox. The card says so with one line to run on the server once: it
  allows only Ducter's copy of Chrome, and keeps the sandbox on. Run it, and the card clears by itself.
- **If it stops working later** (you moved Ducter to another user or computer, or upgraded the system), Ducter
  notices, tells you once with the line to run, and keeps the tasks that need it waiting:
  see [The browser on a server can't start](troubleshooting.md#the-browser-on-a-server-cant-start).
- **In a container** ([on a NAS, say](install.md#on-a-nas-or-any-computer-with-docker)) it is experimental and
  works a little differently: see [In a container](#browsing-in-a-container-experimental) below.
- **Its profile is its own**, kept on the server, separate from any Chrome of yours. Sites you
  sign into stay signed in for later tasks.
- **Files a page downloads** land in the task's own folder.

**Seeing it work.** Once it's added, **Try it** (in **Browse**'s **i** on the server's card, in the
Mac app or on your phone) opens a test page in the server's browser, live, so you can see it browse
for yourself. The top line says whose browser it is (**Ducter's own browser**), where it
runs (**on hel**) and which browser it is (**Chrome for Testing 157**). Tap **Done** to close it. If the page doesn't come up within
40 seconds, it says the server's browser didn't answer, with **Try again**. You can also just ask Ducter
"I just added the browser, can you check it works?": it opens a test page itself and tells you
in a sentence, no task needed. From a terminal: `ducter browser check` (add `--json` for a
script) starts it, opens example.com, says which Chrome and how long it took, and closes it.

**Signing in.** When a task needs you signed in to a site, it pauses and asks: **Sign in to
github.com** (the site it needs). Tap **Sign in**, in the Mac app or on your phone, and the
server's browser opens right there, live: the page as the server sees it, and your taps, scrolls
and typing go straight into it. Sign in the way you always do, two-step codes included, then tap
**Done**. The task carries on, signed in.

While that view is open, the task can't see the page at all: it waits. Your password and your
codes go from your keyboard to the site and nowhere else; nothing of it is shown to the AI or
kept in your conversation. **Not now** closes the view and leaves the question open.

**Watching it browse.** While a task works in the server's browser, you can watch the page live:
tap **Watch it browse** in the task, or **Watch** beside it on the server's **Browse** block (on
a wide screen, on its card in Tasks too). You see the page as the task works, with a calm line
of what it is doing: *Opening shop.example.com*, *Clicking "Add to cart"*, *Typing in "Search"*.
Watching changes nothing for the task, and nothing you tap goes in. On a phone, double-tap the
page to zoom in, and again to zoom out.

**Your turn.** Tap **My turn** to use the page yourself: a band says plainly that it's your turn
and that the task can't see the page or touch it; the task waits. Tap the address to open
another page, use the back and forward arrows, type (Chinese input included; on a phone the
keyboard button brings up the keyboard). When you're done, tap **Hand it back**: the task carries
on, and if the page changed while you had it, it is told where it is now. Closing the view hands
it back too, unless a sign-in card is still open: then it stays your turn. This is also a way to
sign in to a site before a task needs it: sites you visit on your turn join **Signed-in sites**.

When the app goes to the background the picture pauses, so it costs nothing on your data; it
picks up again when you come back.

**Signed-in sites.** The **i** on the server's **Browse** chip lists the sites you signed into
there. One that says **sign-in not confirmed** is a site you visited where no task has seen your account
yet. One that **doesn't accept this computer's browser** turned it away; **Remove** it to have it tried
again. One **signed out by the site** can only be removed too. **Sign out** forgets one site's sign-in on the server; **Clear all** forgets every one.
(To be sure, also sign that session out on the site's own security page.) From a terminal:
`ducter browser sites`, `ducter browser signout <site>`, `ducter browser clear`.

**When a site won't let the server's browser in.** Some sites, Google's sign-in among them, turn away
a browser that runs on a server, or show an "are you human" check there that doesn't pass, whoever
answers it. Ducter doesn't try to get round that. It tells you once and offers the place that works:
your own Chrome on your Mac, if your Mac [helps with tasks](#let-this-mac-help-with-tasks). With no Mac to
go on in, do that step in any browser of your own and tap **I did it**. If it was for a key, save the key
in **Settings › Passwords & cards**, never in the conversation. **Try here anyway** gives the server's
browser another go.

### Browsing in a container (experimental)

Browsing the web also works when Ducter runs [in Docker](install.md#on-a-nas-or-any-computer-with-docker).
**It is an experiment, and off until you turn it on.** Ducter protects you there in a way of its own, and
nobody independent has checked that protection yet.

**Turning it on.** Tap **+ Browse (experimental)** on the computer's card. It says what is protected and what
isn't, and asks once on each computer: **Turn it on** or **Leave it off**. From a terminal,
`ducter ability add browser` says the same, and `ducter ability add browser --anyway` turns it on. There is
nothing to install and no extra right to give; never give the container `privileged` for this.

**Turning it off.** Tap **Browse (experimental)** again, or run `ducter ability remove browser`. The next time
you turn it on, it asks again.

Docker doesn't let Chrome start its own security sandbox, so Ducter puts up a fence of its own around it.

| If a harmful page broke out of Chrome | |
|---|---|
| The sign-ins, keys and conversation Ducter keeps there, your tasks' files | The fence is there to keep it out |
| Controlling Ducter | The fence is there to keep it out |
| The sites you signed in to in this browser | **Not protected** |
| Your home network | **Not protected** |
| A page a task is serving, another partner's Chrome | **Not protected** |

The fence needs Linux 5.13 or later. On an older system, common on NAS boxes, there is none, and the card says
so before you choose: a harmful page could then reach everything Ducter keeps in the container.

If the card says the image is older than Chrome needs,
[update the container](install.md#on-a-nas-or-any-computer-with-docker), then **Try again**.

### Going out through your own address

If a site refuses the server's address (it may keep asking for checks, or not let you sign in),
Ducter's browser can leave through an address you already have: your home connection, or a
proxy. Open the computer's card, tap the **i** on **Browse**, and under **Exit** choose
**Through a proxy**; **Direct** is the default and means what happens today.

- **Proxy address**: the address you were given, starting with `http://`, `https://` or
  `socks5://`. If it needs a user name, put it in the address, as in
  `http://me@proxy.example.com:8080`.
- **Only these sites** (recommended) sends just the sites you list through the proxy, one per
  line, such as `github.com`; their subdomains count too, and every other site connects
  directly. **All sites** sends everything through it.
- **Its password** lives in [Passwords & cards](passwords-and-cards.md), under **Proxy passwords**; the
  card's Exit line takes you there. It is never kept in the setting, a log or the command that
  starts the browser. A socks5 proxy can't take a password (Chrome can't send one), so use
  socks5 without a user name, or an http or https proxy.
- **Save**, and the change applies the next time the browser opens. If a task is using it now,
  the card says so; the task carries on as it was.
- **This setting stays on this computer.** Another computer's Exit is its own, even when the
  same Ducter runs both.
- A proxy only changes the address sites see. A site that also looks for automation may still
  refuse, and you may be asked to confirm it's you once after the address changes.

On a Mac, Ducter's browser is started by a helper that doesn't take these settings yet, so the
card says an Exit comes later there. Your own Chrome is never changed.

## Which computer a task runs on

With one computer, nothing changes: every task runs there. Once a second computer does tasks
(your Mac for a server, say), Ducter picks the computer together with who does the task, from
what the task needs, and every task says where in a few words: **on hel**, **on MacBook in your
Chrome**. Hover over it on the Mac, or tap it on your phone, and it says why: *Always awake; keeps
going when MacBook closes*, *Needs your signed-in taobao.com*, *Only MacBook has Keynote*.

- **Public pages** run in Ducter's own browser on the computer that stays awake. **Your Chrome**,
  where you're signed in, is used only when a task needs your sign-ins. Ducter never moves a task
  to more access on its own: when a choice would use your Chrome, the card says so first.
- **Long work** starts on a computer that doesn't sleep, so closing your laptop doesn't stop it.
- **While a task works on your Mac,** the Mac doesn't fall asleep from being idle; its screen still
  turns off. Closing the lid still puts it to sleep, and on battery under 20% it may sleep as usual. To
  turn this off, set `DUCTER_KEEP_AWAKE=off` before starting Ducter there.
- **Your Mac is asleep** and the task needs it (Keynote, your Chrome): the task waits, saying
  *MacBook is asleep*, and starts when the Mac wakes. When another computer could do it with a
  difference you'd notice (you'd sign in there), one card asks: **Wait for it** (if you don't
  answer, it waits; nothing is lost) or **Do it on hel now**.
- **Change it** where you write to the task: tap the agent and model under its box. The card has a
  line for the **Model**, **Who does it** and the **Computer**. Choose another computer and it says
  what moving does, then **Continue on MacBook**: the task carries on there from its last saved
  progress; a repo's branch is pushed first, and changes that aren't committed stay where they are.
  Claude Code and Codex carry on in the same conversation there, and changes the task hasn't committed
  come along, new files too. Files git ignores (a `.env`) come only from a checkout on that computer
  that has them (`.worktreeinclude`).
  A computer that is asleep or can't be reached is grey until it's back. A folder can't move.
- **New task**: with two computers, the card names the one it starts on (**hel**); tap it
  to choose another. A repository goes to its copy on that computer, with its branch; when there is
  none yet, as on a computer you just added, the row says **Gets the code there first** and Ducter
  clones it there with that computer's own Git sign-in. An AI agent you can only use on another
  computer shows *on MacBook*; picking it brings that computer along the same way. A project with
  no address to clone from needs a folder you pick there. The projects in each computer's Ducter folder (`~/Ducter/projects` on a Mac,
  `~/ducter/projects` on Linux) are in the folder
  list; **Add a folder…** for each computer makes a new folder there, chooses one already there,
  or clones a repository onto it, from your phone too.
- **GitHub sign-in** is on each computer's card: who it's signed in as, or **Sign in**. Tasks there
  use it to get your private repositories and push code. See
  [How do I sign in to GitHub on my server?](faq.md#how-do-i-sign-in-to-github-on-my-server).
- **About to close your laptop?** Say *"I'm closing my laptop"*, or choose **Move before closing**
  on its card in Devices. One card says what moves to a computer that stays awake and what can
  only run on the laptop; **Move them** is what happens if you don't answer, after a minute.

Sign-ins never copy between computers: a site you're signed in to in your Mac's Chrome isn't
signed in on the server, and the other way round.

### Which work goes on which computer

Each computer keeps an eye on itself: how much memory it has and how much is free right now, its
cores, its disk, and whether it ran out of memory lately. You never have to tell Ducter any of this.
Open a computer's card and tap **About this computer** to see it in plain words: *Memory 64 GB, 41 GB
free now*, *Room for 8 heavy jobs at once (builds, tests)*.

Heavy work (a full test run, type checks, a build, a browser test, a dev server) goes to a computer
with room for it, in memory and on its disk. When none has room right now, the task waits, saying *Waiting for room on hel*, and
starts by itself as soon as there is. A computer whose cores have all been busy for some minutes is
passed over too, when another can do the work. A task on a roomier computer says why: *Why haswell:
hel is short on memory*, or *hel is busy now*.

To steer it yourself, say it once: *"haswell has lots of memory, put verification and test runs
there"*, or *"no browsers on hel"*. Or, under **You said** on that computer's card, tap **Add one**
and choose **More here** or **Less here** and which work (**Heavy**, **Web** or **All**). Each one shows
in your words on the card and on the Partner page, with **Change** and **Remove**. What a task needs
still comes first (your Chrome, a Mac app, the only copy of a folder), and a computer you name for
one task always wins. If you use Nowledge Mem, these are saved there too, so your other AI tools
know them.

## It keeps working when you close the window

The window is only a view. Ducter is the one doing the work, so:

- **Closing the window** (⌘W, or the red button) hides it. Click Ducter in the Dock to bring it
  back as it was. The Dock badge counts what is waiting for you.
- **⌘Q** closes the app window only. Your tasks keep going.
- **⌘W** closes what is in front first: a sheet, a picture or file you opened, or Settings. Press it
  again to close the window.
- **⌘[** and **⌘]** go back and forward through what you looked at, as in a browser; a two-finger
  swipe does the same. **⌘+**, **⌘−** and **⌘0** make the window's text larger, smaller or normal,
  and Ducter remembers it. Every key is in **Help › Keyboard Shortcuts** (⌘/).
- **In a browser**, Back closes a sheet or a picture you opened and keeps you where you were, Tab
  stays inside an open sheet, and a task in Tasks opens in a new tab with ⌘-click (Ctrl-click)
  or a middle-click. **On an iPhone**, swipe from the left edge to go back one step, and tap the
  top of the screen to go to the top of what you're reading.
- **Ducter starts again when you log in**, and restarts by itself if it ever crashes.

On a Linux server, Ducter runs as a service: it starts with the server and keeps going while
you're away.

## Stop and wake

To stop Ducter and every task, choose **Stop Ducter** in the Ducter menu (*"Stops every task
until you wake it"*). The window then says *"Ducter is resting"*. It stays stopped, even after
you log in again, until you choose **Wake Ducter** or open the app again.

From Terminal, `ducter up` runs Ducter for as long as that window is open; Ctrl-C stops it.
On a server, `ducter service status` shows whether it's running, and `ducter service uninstall`
stops it for good.

## Connect another device

On the computer Ducter runs on, choose **Add a device › To talk with Ducter** in the app, or run
`ducter pair` in Terminal. You get one **Code**, and it works for any kind of device, once, for
10 minutes. In the app, a small jetty grows out of the middle island and the code stands on a
sign beside it, with *"Waiting for it to connect…"*; when the device connects, its island rises
there and the device lands on it. The sign shows both ways to use the code:

- **A phone or the Ducter app:** scan the QR code or open the **Address**, then type the code
  (in the app, choose **Connect to your Ducter** first).
- **Another computer that should do tasks for Ducter:** run the one command shown there, for
  example `ducter worker https://ducter.example.com --code K7QM-4XPA`. To add a computer for tasks
  for good, choose **Add a device › For Ducter to do tasks on** instead: [Add a computer](add-a-computer.md).

A computer connected this way can only do tasks for Ducter: it can't read your conversation or
decide anything for you.

`ducter devices` lists everything connected, `ducter devices rename <name> <new name>` renames
one, and `ducter devices disconnect <name>` removes a device at once. To bring it back, connect
it again with a new code.
