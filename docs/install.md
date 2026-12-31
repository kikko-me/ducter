---
title: Install
description: Install the Mac app (Apple silicon or Intel), the ducter command, or Ducter on a Linux server that stays on, and connect your iPhone, iPad or Android phone.
order: 2
---

# Install

Every download, with its size, checksum and what it needs, is also on one page:
[ducter.ai/download](https://ducter.ai/download).

There are five ways to have Ducter, and you can mix them:

| | Best for | Status |
|---|---|---|
| [The Mac app](#the-mac-app) | Most people. One line in Terminal, or a download | Ready |
| [The `ducter` command](#the-ducter-command) | People who live in Terminal | Ready |
| [A Linux server](#a-linux-server-that-stays-on) | Keeping your partner working while your Mac sleeps | Ready |
| [Docker](#on-a-nas-or-any-computer-with-docker) | A NAS, or any computer that already runs Docker | Preview |
| [Your phone or iPad](#your-phone-or-ipad) | Answering decisions and checking results on the go | iPhone and iPad: one app, in public beta (TestFlight). Android: the Ducter app from each GitHub release, or the phone's browser |

A Windows PC can't host Ducter; it can do tasks for it, in preview:
[A Windows PC](windows-worker.md).

Whichever you choose, you need an AI agent, **Claude Code, Codex, pi or DeepSeek Harness**, installed and
signed in on the computer that does the work ([which agents](faq.md#which-ai-agents-does-it-work-with)).
With Claude Code or Codex, Ducter uses the plan you already have and never asks for an API key;
pi and DeepSeek Harness use your DeepSeek account.

## The Mac app

It runs on a Mac (Apple silicon or Intel), macOS 13 or later. Paste this into Terminal:

```sh
curl -fsSL https://ducter.ai/install.sh | sh
```

It downloads the latest release from GitHub, checks the download's checksum and that Apple
notarized it, puts **Ducter** in **Applications** (replacing an older copy), puts the
[`ducter` command](#the-ducter-command) in `~/.local/bin`, and opens it. It asks for your
password only if your account can't write to Applications.

### Or download it yourself

Download `Ducter-<version>-arm64.dmg` for Apple silicon or
`Ducter-<version>-x64.dmg` for Intel from the
[latest release on GitHub](https://github.com/wey-gu/ducter/releases/latest). It's signed and
notarized, so macOS asks only once whether to open an app from the Internet; choose **Open**.
Open the `.dmg`, drag **Ducter** onto **Applications**, and open it from there.

The app updates itself: when a new version is ready, the menu says so, and it installs the next
time you quit.

### Build it from the source instead

On a Mac with [Bun](https://bun.sh) and [Go](https://go.dev) installed:

```sh
git clone https://github.com/wey-gu/ducter && cd ducter
scripts/make-app.sh        # makes dist/Ducter.app and a .dmg
```

The `.dmg` is for this Mac's CPU. For an Intel Mac, build the Intel app on an Apple silicon Mac
with `DUCTER_ARCH=x64 scripts/make-app.sh dist-intel` (it makes `Ducter-<version>-x64.dmg`).
It can go to anyone with a Mac of that CPU, macOS 13 or later (AirDrop, a link, a USB stick). They
need no build tools. Without an Apple Developer ID the app isn't notarized, so macOS
needs one extra step the first time: see
[Ducter can't be opened](troubleshooting.md#ducter-not-opened).

What happens next is in [Getting started](getting-started.md). In short: Ducter checks your Mac,
shows the one thing to fix if anything blocks, and opens the conversation. It keeps working
when you close the window.

## The `ducter` command

The same line that installs the app puts `ducter` in `~/.local/bin`:

```sh
curl -fsSL https://ducter.ai/install.sh | sh
ducter doctor           # checks this computer; anything missing comes with the command that fixes it
ducter up               # starts your partner (on a Mac, the app opens too)
```

On a Mac, `ducter` comes with the app: the link points at the command inside **Ducter** in
Applications, so it updates with the app. On Linux the same line installs the `ducter` bundle
for your server's CPU. Run as root, it installs for an ordinary user instead
([Signed in as root](#signed-in-as-root)). So that `ducter` works right away: if `~/.local/bin` isn't on your
`PATH` yet, it adds it in your shell's profile (one block marked `# added by Ducter`) and prints
the line that does the same in the terminal you're in. A `ducter` you put there yourself is left
alone. To install the app without the
command, add `-s -- --no-cli` after `sh`.

Installed the app another way? After your partner's first reply it offers *"Use ducter in
Terminal too?"*, and **Yes** does the same.

From the source instead (needs Bun; Go too if you want the desktop window):

```sh
scripts/install.sh      # puts ducter (and the desktop app) in ~/.local/bin
```

To hand the command to a friend who doesn't build anything, run
`scripts/install.sh --bundle ~/Desktop/ducter-for-anna` and send them that folder. On their Mac
they type `sh ` in Terminal, drag `install.sh` from the folder into the window, press Return, and
run the one command it prints.

| Command | What it does |
|---|---|
| `ducter up` | Start Ducter and open the desktop window. Ctrl-C stops everything |
| `ducter open` | Open the desktop window again for a Ducter that's already running |
| `ducter status` | Your tasks and the decisions waiting for you |
| `ducter task "<what to do>"` | Start a task yourself, in the repo you're in. Your words go to it as they are. Add `--repo <folder>` for another repo (`--repo none` for no particular place), `--agent codex` to pick who does it, `--base <branch>` for where it starts |
| `ducter say "<words>"` | Say something to your partner and see its reply right here |
| `ducter tail` | Follow the conversation as it happens; `ducter tail <part of a task's title>` follows one task's steps. Ctrl-C stops |
| `ducter answer <part of the question> go` | Answer something waiting for you: `go`, `hold`, or your reply in quotes |
| `ducter open <part of a task's title>` | Show that task in the app (or, if the app isn't open, where it is) |
| `ducter doctor` | The check-up (see [Troubleshooting](troubleshooting.md)) |
| `ducter pair` | A code to connect your phone or another computer: one device, once, for 10 minutes. Run it again for the next device |
| `ducter tailscale` | On a computer in your Tailscale network: HTTPS at its Tailscale name, only for your own devices, then a code. `--remove` undoes it |
| `ducter domain <your domain>` | On a server: HTTPS at your domain, then a code to connect your devices from outside. `--remove` undoes it |
| `ducter reach` | The addresses that reach this Ducter, each checked from here. `ducter reach add <address>` adds one you set up yourself, `remove <address>` takes one out, `primary <address>` picks the one connection links show |
| `ducter devices` | The devices connected to your Ducter; `ducter devices disconnect <name>` removes one |
| `ducter devices rename <name> <new name>` | Give a device a name you'll recognize |
| `ducter connect <address> --code <code>` | Send this computer's `ducter` commands to a Ducter on a server (the code comes from `ducter pair` there) |
| `ducter disconnect` | Send them to this computer's own Ducter again |
| `ducter report` | Writes a diagnostics folder you can look through and attach to an issue. Nothing is uploaded |
| `ducter uninstall` | Removes Ducter from this computer; add `--dry-run` to see what it would remove first |
| `ducter version` | Which version you have |

Messages follow your system language. Set `DUCTER_LOCALE=zh` or `DUCTER_LOCALE=en` to choose.

**Which Ducter do they talk to?** `status`, `say`, `task`, `tail`, `answer`, `merge`, `undo`,
`open`, `pair` and `devices` talk to the Ducter you use: the one on this computer, or the one on
a server once you've connected to it (see [below](#using-the-command-line-with-a-ducter-on-a-server)).
Each one says where first: `→ this computer`, `→ hel.example.com`. `up`, `doctor`, `tailscale`,
`domain`, `reach`, `service`, `worker`, `report` and `uninstall` always act on this computer.

**Started on another port?** Add `--port 7790` (or set `DUCTER_PORT`) to every command, for
example `ducter status --port 7790`. A `--port` always means this computer.

### Using the command line with a Ducter on a server

When the Mac app connects to a Ducter on a server, `ducter` in Terminal follows it: the app
connects the command line too, as its own device, **CLI on <your Mac>**, which you can see and
disconnect on its own in `ducter devices`. Switch the app back to the Ducter on this Mac and the
command line comes back with it.

No app, or another computer? Get a code on the server and connect by hand:

```sh
ducter pair                                        # on the server: prints a code (and the connect line)
ducter connect https://hel.example.com --code K7QM-4XPA   # on your computer
ducter status                                      # → hel.example.com
ducter disconnect                                  # back to this computer's own Ducter
```

Just once, without switching: `--local` uses this computer's Ducter, `--home <address>` the one
at that address. A task you start with `ducter task` while connected to a server has no folder
unless you name one with `--repo`, and a folder on this Mac works only if this Mac does tasks for
that Ducter (`ducter worker`).

When something is off, the command says what to do: a server it can't reach (check that it's up;
`ducter doctor` on it), or one that no longer accepts this command line (it was disconnected
there: `ducter connect` again with a new code). `ducter doctor` shows which Ducter the command
line uses, and whether this `ducter` is the app's own (it updates with the app) or a separate
copy that won't.

## A Linux server that stays on

A Mac sleeps; a small server doesn't. Put Ducter on a Linux server you own and your partner
keeps working through the night, while your Mac and phone connect to it.

The server doesn't need to be on the public internet. In short, in this order:

1. **Install:** `curl -fsSL https://ducter.ai/install.sh | sh -s -- --service`. It checks that
   Ducter answers on the server before it says what's next.
2. **Choose how your devices reach it:**
   - **Tailscale** (no public ports, private to your devices): `ducter tailscale`.
   - **Your own domain:** an A record to the server's public IP, TCP 80 and 443 open, then
     `ducter domain ducter.example.com`.

   Either one ends with HTTPS and a code. Never open port 7777.
3. **Sign in an AI agent** on the server: `codex login --device-auth` or `claude auth login`.
4. **Connect** your Mac with the code, then your phone with a new one: each code works once, for
   10 minutes (`ducter pair` gives the next).

**1. On the server, install it as a service** (x64 or arm64 Linux):

```sh
curl -fsSL https://ducter.ai/install.sh | sh -s -- --service
ducter doctor
```

The same line without `-s -- --service` installs only the `ducter` command, in `~/.local/bin`.
You can also take the tarball for your server's CPU from the
[latest release](https://github.com/wey-gu/ducter/releases/latest) and run its `install.sh`, or
build the files from the source on your Mac with `scripts/install.sh --linux ducter-linux` and
copy the folder over.

Ducter now starts with the server and restarts if it ever crashes. It only listens on the
server itself (`127.0.0.1`), so nobody reaches it from outside until you choose how. The
install ends with the next step. On a server that's already in your Tailscale network, it says
so first:

```
This server is in your tailnet (hel.tail1234.ts.net). To reach it from your phone and Mac, privately, with no public ports:
  ducter tailscale
```

Otherwise it lists your own domain and Tailscale, then an SSH tunnel for your computer alone.

### Keep the clock right

Ducter's times come from the server's clock: when a message came, when a task comes back, when an
Auto runs. If the clock is off, all of those are off with it. The install and `ducter doctor` say
so when a Linux server's clock is wrong, or when nothing keeps it right. Ducter never sets it
for you.

- **Nothing keeps it right:** `sudo timedatectl set-ntp true`. If that says NTP isn't supported,
  add a time service first. On Ubuntu or Debian: `sudo apt install systemd-timesyncd`.
- **Its time service gets no answer:** something blocks UDP port 123 on the way out, often the
  firewall in your hosting provider's console. Allow outbound UDP 123 there.

To check: `timedatectl` says `System clock synchronized: yes`.

If the clock is far off, put it right while no task is working. It may jump, and tasks and their
records go by it.

### Signed in as root

Many servers let you in as `root` at first. Run the install line as `root` and it installs
Ducter for an ordinary user, then runs it as that user. That user is the one you came from with
`sudo`. Without `sudo`, it's a user named `ducter`, made for you. Two reasons:

- **Claude Code won't run as root.** It refuses, for safety, and never starts a task there.
  Codex and the other agents do run, but every task could then change anything on the server.
- **A task can't own the whole server.** As an ordinary user, a task works in that user's
  folders, not the whole computer.

The service still starts with the server: the install turns on *linger* for that user, so it
runs without anyone logged in. The data lives in that user's `~/.ducter`. To use `ducter`,
switch to the user first:

```sh
sudo -iu ducter
ducter doctor
```

To choose the user yourself, put `DUCTER_USER=<name>` before `sh`. To keep everything as `root`
anyway, add `--as-root` after `--service`. Ducter works then, but Claude Code doesn't take its
tasks, and `ducter doctor` says so under **Runs as**. Its card in **Your devices** reads **Won't
run as root**, and Ducter gives that work to another agent.

Already running Ducter as `root`? Install it again as above, for an ordinary user. Then sign
your AI agents in again as that user, and connect your devices to it.

The install also adds Poppler, the small PDF tools Ducter uses to check each page of a document
before you get it, when your server can add packages without a password (as `root`, or with a
`sudo` that asks none). Otherwise it prints the one line to run, such as
`sudo apt install poppler-utils`, and `ducter doctor` keeps showing it under **PDF pages**.
Without Poppler Ducter still works; it just misses most layout mistakes in a PDF. To leave it
out, put `DUCTER_NO_POPPLER=1` before `sh` in the install line.

`ducter doctor` also tells you how to sign in Claude Code or Codex on a server that has no
browser: `claude auth login` prints a link to open on any device and waits for the code, and
`codex login --device-auth` works the same way. One is enough. With only Codex signed in,
your partner thinks with Codex and Codex does the tasks; Claude Code is optional.

To use an API key instead of a subscription, paste it: `ducter key add < key.txt` reads it from
the file (never from the command line), tells which provider it is, checks it without spending
anything, keeps it, and says whether it works. A key from DeepSeek, Kimi, Zhipu GLM, OpenAI,
Anthropic, OpenRouter, Google Gemini, xAI or Groq works; your partner then thinks with it. You can
also paste one in the app or on your phone, in the card the conversation shows while nothing is
signed in.

If you'd rather put a sign-in token or an API key in yourself (for example `CLAUDE_CODE_OAUTH_TOKEN` from
`claude setup-token`, or `DEEPSEEK_API_KEY` for DeepSeek Harness), put it in
`~/.ducter/keys.env`, one `NAME=value` per line, and make the file private:

```sh
chmod 600 ~/.ducter/keys.env
```

Ducter gives each key only to the AI agents that sign in with it. Your DeepSeek key reaches
DeepSeek Harness and pi, and nothing else. Other keys and tokens on the server, such as one in your
shell, aren't passed to tasks either. If an older Ducter had you put keys in `~/.ducter/env`,
Ducter moves them to `keys.env` the next time it starts.

**2. Choose how your devices reach it.** Pick one; you can switch later.

**Tailscale** (no public ports, private to your devices). For a server that has no public
address, or that you'd rather keep off the internet:

1. Put the server in your Tailscale network:
   `curl -fsSL https://tailscale.com/install.sh | sh`, then `sudo tailscale up`.
2. On the [DNS page](https://login.tailscale.com/admin/dns) of Tailscale's admin console, turn
   on **MagicDNS** and **HTTPS Certificates** (once for your whole network). Tailscale notes
   there that your machine names appear in a public certificate log.
3. On the server:

   ```sh
   ducter tailscale
   ```

It checks Tailscale is connected and can give this server a certificate (if not, it says what to
turn on, and where, and stops), serves Ducter over HTTPS at the server's Tailscale name (like
`https://hel.tail1234.ts.net`), and ends with a code, a link and a QR code. Only devices in
your Tailscale network can open that address, and each still needs a code. Not running as root?
If Tailscale says you aren't allowed, run `sudo tailscale set --operator=$USER` once, then
`ducter tailscale` again. `ducter tailscale --remove` takes Ducter off that address.

Your phone and Mac need the Tailscale app on, signed in to the same Tailscale network.
Notifications still reach your phone: they go out from the server, nothing comes in.

**Your own domain** (reachable from anywhere, with no app on your phone):

1. At your domain's DNS provider, add an **A record** for a name such as
   `ducter.example.com`, pointing at the server's public IP (the install printed it). If your
   DNS is on Cloudflare, set the record to **DNS only**, not proxied.
2. In your cloud provider's firewall, allow inbound **TCP 80 and 443** (and 22 for SSH). Never
   open 7777. If `ufw` is on: `ufw allow 80,443/tcp`.
3. On the server:

   ```sh
   ducter domain ducter.example.com
   ```

It checks the name points at this server first (if not, it says exactly which record to add and
stops), checks nothing else holds ports 80 and 443, installs [Caddy](https://caddyserver.com)
(Debian and Ubuntu), adds Ducter's site to it, waits for the HTTPS certificate (up to a
minute), and ends with a code, a link and a QR code to connect your devices. Running it again
is safe. `ducter domain --remove` takes Ducter's site out of Caddy again.

**Both, or more.** `ducter tailscale`, `ducter domain` and **From outside** each add their own
address; none replaces another. Your devices learn every address the next time they connect and
use the best one that works: the Tailscale address while the device is in your Tailscale network,
your domain when it isn't. Connection links keep showing the first address you set up;
`ducter reach` lists them all and `ducter reach primary <address>` changes which one links show.

Another private network (ZeroTier, NetBird, your own WireGuard)? Give Ducter the HTTPS address
you set up for it: `ducter reach add https://ducter.example.net`, then `ducter pair`.

Already run a web server such as nginx on 80 and 443? `ducter domain ducter.example.com --print`
shows what to forward to Ducter (`127.0.0.1:7777`, WebSocket upgrades included); after you've
set that up, run `ducter reach add https://ducter.example.com` and `ducter pair`.

**Neither yet?** Your computer alone can reach it through an SSH tunnel. On that computer (leave
it running):

```sh
ssh -N -L 7777:127.0.0.1:7777 root@203.0.113.7
```

The address is then `http://127.0.0.1:7777`. This works for that computer, not your phone.

**3. Connect your Mac.** Open the Mac app and choose **My Ducter is on another computer** on the
first card, then **Connect to your Ducter**. Type the **Address** and **Code** that `ducter
tailscale` or `ducter domain` (or `ducter pair`) showed, or paste the whole link. On this path you
don't need to sign in to an AI tool, and no Ducter starts on this Mac: it is only a window onto
the one you already have. Each code works once, for one device, for 10 minutes.
For your phone or another computer, get a new one: `ducter pair` on the computer Ducter runs on, or **Devices › Add a device › To talk with Ducter** in the Mac app (it works when the app is connected to a Ducter on a server, too).

Ducter's own messages on the server go to the system journal:
`journalctl --user -u ducter`.

**Which part isn't working?** Ask the address from any computer (with Tailscale, one in your
Tailscale network):
`curl -sS -o /dev/null -w '%{http_code}\n' https://ducter.example.com/health`

| You get | What it means | What to do |
|---|---|---|
| `200` | Everything works | Connect with a code from `ducter pair` |
| `502`, `503` or `504` | HTTPS works, but Ducter behind it isn't answering | On the server: `systemctl --user status ducter`, then `ducter doctor`; `systemctl --user restart ducter` |
| `308` or `301` for `http://…` | Caddy is there and sends you to HTTPS: normal | Ask the `https://` address |
| `000`, or a certificate error | No HTTPS yet: the DNS record, ports 80 and 443, or the firewall | Check the A record points at the server and 80 and 443 are open, then `ducter domain ducter.example.com` again; Caddy's log: `journalctl -u caddy -n 50` |
| `000` at a `.ts.net` address | This computer isn't in your Tailscale network, or Tailscale is off on it | Turn Tailscale on here; on the server, `tailscale serve status` should show Ducter, else `ducter tailscale` again |

### On a NAS, or any computer with Docker

*Preview.* Ducter as a container, for x64 and arm64. Make a folder for it, put this in a file named
`compose.yaml` there (or paste it into your NAS's own container screen), and run `docker compose up -d`:

```yaml
services:
  ducter:
    image: ghcr.io/wey-gu/ducter
    restart: unless-stopped
    stop_grace_period: 30s
    ports: ["7777:7777"]
    volumes: ["./ducter:/data"]
```

1. **Read the code.** `docker compose logs ducter` (or the container's log on your NAS) says Ducter is ready
   and shows a code. Each code works once, for 10 minutes; while no device is connected, a new one follows.
2. **Connect.** On your phone or computer, in the same network, open `http://<the NAS's address>:7777` and
   enter the code. If you already have a Ducter on another computer, choose **Bring my Ducter here** and
   [move it over](move.md#move-it).
3. **Sign in an AI agent.** The conversation shows a card that installs one and signs you in, or takes an API
   key.

**Everything of yours is in the one folder** next to the file, `ducter`: your conversation, your projects,
the AI agents and their sign-ins. To keep a copy, stop the container and copy the folder. Ducter runs as
whoever owns that folder. If it can't write there, the log says so in one line, with the line that fixes it.
If your NAS has a solid-state disk, keep the folder there: an AI agent is tens of thousands of small files, and
on a busy hard disk it can take minutes to start.

**To update**, run this in the folder with `compose.yaml`, or use your NAS's own update button. **Your devices**
shows when a new version is out, and this same line:

```sh
docker compose pull && docker compose up -d --force-recreate
```

It restarts everything in that file, not only Ducter. Work under way stops with the old container and picks up in
the new one. The same line brings Ducter back when it
isn't there, or doesn't start. To go back, name the version you
want: `image: ghcr.io/wey-gu/ducter:<version>`, and run `docker compose up -d`.

**To have it update itself at night** (optional), add a second container beside it. Know first what you hand
over: **this container gets control of Docker, and whoever controls it controls everything on that computer.** It is
[Watchtower](https://github.com/nicholas-fedor/watchtower), another project's open-source program, held to one
version here. If you'd rather not, leave it out: the line above always does the same.

1. **First, run the update line above once.** Only versions from 0.1.343 can be updated this way: beside an
   older one, the second container does nothing, and doesn't say so.
2. **Then put this under `ducter:`** in the same `compose.yaml`, with your own time zone, and run
   `docker compose up -d`:

```yaml
  updates:
    image: nickfedor/watchtower:1.26.0
    restart: unless-stopped
    volumes: ["/var/run/docker.sock:/var/run/docker.sock"]
    labels: { com.centurylinklabs.watchtower.scope: ducter }
    environment:
      TZ: Europe/Berlin
      WATCHTOWER_SCHEDULE: "0 17 4 * * *" # every night at 4:17
      WATCHTOWER_UPDATE_ON_START: "true" # and when it starts itself
      WATCHTOWER_LABEL_ENABLE: "true"
      WATCHTOWER_LIFECYCLE_HOOKS: "true"
      WATCHTOWER_CLEANUP: "true"
```

It looks for a new version every night, and asks Ducter before it changes anything. While a task or a reply is
under way, or you were just talking, Ducter says no and it tries again the next night. A task that only waits
doesn't hold it up. **Your devices** then says
that it updates itself, and when it last looked. If a new version hasn't come in for three nights, it says that
too, with the line to run yourself. If the Ducter app on your computer or phone doesn't show this, update the
app first. Good to know:

- **It changes only Ducter**, with the lines above. Ducter can't give it orders, and never gets control of Docker
  itself.
- **It doesn't update itself.** For a newer Watchtower, change the number after `watchtower:` to one from
  [its releases](https://github.com/nicholas-fedor/watchtower/releases), then run `docker compose up -d`.
- **If a new version of Ducter keeps stopping**, its page says so with the line to run, and the next version that
  works goes in by itself. Everything of yours is still in your folder.
- **A new version that runs but doesn't work well isn't undone by itself.** Go back by naming the version you
  had, as above. A named version stays as it is: take the version out again when you want updates back.
- **If Ducter isn't there in the morning**, run the line above. If it still doesn't start, go back to the version
  you had.
- **If you already run a Watchtower of your own** for other containers, keep it, and still add the one above.

For the log in Chinese and your own time zone, add
`environment: { DUCTER_LOCALE: zh, TZ: Asia/Shanghai }` under `ducter:`. The commands on this page work with
`docker compose exec ducter` in front, such as `docker compose exec ducter ducter pair`.

**Browsing the web (experimental)** works here too, and is off until you turn it on. Tap
**+ Browse (experimental)** on this computer's card in **Your devices**: it asks once, then downloads its own
Chrome into your folder (about 210 MB, 420 MB unpacked), so it is still there after an update. Ducter keeps
Chrome apart from the sign-ins, keys and conversation it holds here, but nobody independent has checked that
protection yet. The sites you sign in to in it and your home network are not covered. On a system before Linux
5.13 nothing is, and it says so. Tap it again to turn it off.
[What is protected, and what isn't](devices.md#browsing-in-a-container-experimental).

What a container can't do: use your Mac's apps, your own Chrome or iMessage.
Over a plain `http://` address, notifications and voice stay off in the browser. Don't open port 7777 to
the internet.

### In the same network, go direct

Connected through a tunnel or your domain, with the computer Ducter runs on in the same house? Give it
that computer's address in your own network, with a fixed one from your router if you can:

```sh
ducter reach add http://192.168.1.20:7777
```

In a container, put `docker compose exec ducter` in front, and use the NAS's own address, not one that
starts with `172.`: that one is only seen inside Docker. The Ducter apps on your phone and Mac learn the
address the next time they connect, and use it after checking that it really is your Ducter: the Mac app
within about a minute, a phone when you next open the app. Away from home they go back to the tunnel by
themselves. The device's card in
**Your devices**, under **How it's connected**, says which way it uses now.

This saves the trip through the tunnel, usually a fraction of a second. It doesn't make the AI quicker
([Replies are slow](troubleshooting.md#replies-are-slow)). An `http://` address isn't encrypted, so use it
only in a network you trust.

### Already using Ducter on your Mac, and want it on a server

To take your conversation, partners and tasks with you, [move it](move.md). To start the server as a
fresh Ducter and leave what's on the Mac on the Mac:

1. Set up the server as above: install, `ducter tailscale` or `ducter domain`, sign in an AI agent.
2. On the Mac, open **Settings** and choose **Connect to a Ducter on another computer**. Paste
   the link from `ducter pair` (or type the address and the code). The app now uses the server.
   It asks once whether to stop the Ducter on this Mac; its data in `~/.ducter` stays either way.
   `ducter` in Terminal now talks to the server too.
3. Want tasks to use the repos on your Mac? In the app, turn on **Let this Mac help … with
   tasks** on your Mac's card in **Devices** (or in **Settings › Where it runs**).

To go back, **Settings › Use the Ducter on this Mac again**.

### Lend another computer

A second server, a NAS, another Mac or a Windows PC (preview) can do tasks for your Ducter: in
**Your devices**, choose **Add a device › For Ducter to do tasks on** and paste the one line it
shows on that computer. See
[Add a computer](add-a-computer.md). If that computer drops off, its task waits and carries on
when it's back.

## Your phone or iPad

Your phone connects to the Ducter on your server at the address you chose: your domain, or,
with Tailscale, the server's Tailscale name (the phone needs the Tailscale app on, in the same
Tailscale network). On the server, run
`ducter pair` and scan the QR code it shows, or open the link. The phone opens Ducter in its
browser, connects, and asks whether to notify you when something needs you.

**iPhone and iPad app (public beta).** One app for both, in public beta through Apple's
TestFlight: [join the beta](https://testflight.apple.com/join/Z4GvWt7t), install TestFlight if
asked, then open Ducter and type the address and code from `ducter pair`. Beta builds can change
and expire after 90 days; TestFlight offers the next one.

**Android.** Download `Ducter-<version>-android.apk` from the
[latest release](https://github.com/wey-gu/ducter/releases/latest), allow your browser to install
apps when Android asks, then scan the code from `ducter pair` or paste its link. The app updates
itself from then on ([more](phone.md#the-android-app)). Or open the address in your phone's
browser; you can answer **Go** or **Hold** straight from the notification.

Everything about the phone and the iPad, including notifications and quiet hours, is on
[Your phone](phone.md).

## Updates

The Mac app looks for a new version when it opens and once a day, and gets it ready in the
background. If it couldn't look (no network, or GitHub didn't answer), it says **Couldn't check
this time** and looks again within the hour. When your server already knows of a newer version,
the app hears it from there and gets it right away. When one is ready, the Ducter menu says **Update 0.2.0 Is Ready…**.
It installs the next time you quit Ducter, or right away with **Restart Now**: the window says
**Putting the new version in, back in a moment**, closes, and Ducter opens again on the new
version with a quiet **Updated to 0.2.0**. Your tasks carry on.

Every update says in a line or two what changed, with **See what changed** for the rest; every
version's notes are on [What's new](https://ducter.ai/changelog).

The Android app updates itself the same way, from a card at the bottom; if its download breaks off,
the card offers **Try again** and **Download in the browser**, and the next time you open the app
it offers the update again ([more](phone.md#the-android-app)).

### Updating a server, and the computers that do tasks for Ducter

Every device's card under **Your devices** shows its version. When it's the newest, the card says
so with when Ducter last looked (**Up to date, checked 3 h ago**) and a quiet **Check now**; Ducter
looks every hour, and again whenever you open the page. When a newer one is out, the list
says **Update available** by its name and the card says **Update to 0.0.4**, with a line or two of what's
new in your language and one **Update** button. Nothing pops up and nothing nags. On the phone it's the same,
under **Settings › Your devices**.

When you tap **Update**, the card says what it's doing, one step at a time: **Downloading…**,
**Checking…**, **Waiting for work to settle…**, **Restarting…**, and then **Back, now on 0.0.4**. Ducter only takes files from its
official GitHub release, checks each one against the release's checksums, and tries the new
version before it switches. It waits until no merge or undo is running; tasks that are working
pause for the restart and carry on. If the new version doesn't come up within three minutes,
Ducter switches back to the one you had, and the card says **Didn't update; back on 0.0.3**; tap
it to see why.

From a terminal, on the computer Ducter runs on:

```sh
ducter update --check   # where every device stands (also from a Mac that does tasks for your server)
ducter update           # this computer (asks first; --yes doesn't)
ducter update --all     # everything: this computer, then the others, then their AI agents
```

A Mac updates with the app, as above. Its card has the same **Update** button, from your phone or
from another computer: the card says **Ducter on MacBook downloads and checks it, then restarts
once nothing is mid-way**, then shows each step, and the Mac's window says **Putting the new version
in, back in a moment** while it switches. Ducter has to be open on that Mac: if it's closed, or the
Mac is asleep, the card says so and nothing changes; open Ducter there and tap **Update** again. If
Ducter.app was installed by an administrator, the first update needs that Mac's password once, at
the Mac. The Mac you're on updates with this app: if the app is already up to date but the part
that does tasks for your server still runs the older version, its card says so with **Restart it**.

A Windows PC you added for tasks updates itself too: **Update** downloads its Windows build,
checks it, and restarts the worker on the new version, and **Update all** and **Update
automatically** include it. Windows can't replace a program that is running, so Ducter keeps the
previous version beside the new one until it has started, and puts it back if it doesn't.

When a computer can't update itself from here, its row says why and shows the one line to run on
that computer, with **Copy**: the install command for a version that is too old (0.1.108 or
earlier on Windows), `git pull` for a Ducter run from source, or **Open Ducter** for another Mac
whose own app has to do it. **Update automatically** names the computers it covers; the others'
rows say how they update.

### Update everything at once

When more than one thing has an update, **Settings › Your devices** says how many, and the top of
that page (on the Mac, the top of **Settings › Updates and about**) lists them, for example
*Ducter on hel 0.0.30 → 0.0.31* and *Claude Code on MacBook 2.1.319 → 2.1.322*, with one button,
**Update all**. Ducter takes care of the order: the computer Ducter runs on first, then your other
computers, then the AI agents on each, then Nowledge Mem on the computer Ducter runs on when a newer
one is out and Ducter can update it. Nothing running is cut off: an AI agent that a task is using
waits until that task pauses, and the list says so. The list ticks itself off as each one is done;
if one doesn't update, it says why, the others still go ahead, and **Try again** is there at the
end. **Stop the rest** leaves what hasn't started as it is. The phone's page reloads itself at the
end, and the Ducter app on a Mac restarts into its new version last. `ducter update --all` does
the same from a terminal and shows the same list.

**Update automatically** (off by default, in the same place) does the same during your quiet
hours (3–5 am if you haven't set any), only when nothing is working, and only to AI agent
versions Ducter has checked.

## Remove Ducter

- **Mac app:** choose **Stop Ducter** in the menu, then drag Ducter from Applications to the
  Trash.
- **Server:** `ducter service uninstall` stops the service and keeps your data.
- **Everything, in one go:** `ducter uninstall --all`. It first lists exactly what it removes
  (Ducter in the background, `~/.ducter` with your conversation and tasks, its browser profiles,
  the `ducter` command it put in `~/.local/bin` and `/usr/local/bin`, the `PATH` lines it added to
  your shell profile, and on a server Ducter's site in Caddy) and what it keeps (your repos and
  their `ducter/*` branches, your Claude Code and Codex sign-ins, Nowledge Mem, cua-driver, Caddy
  itself), and
  asks you to type `remove`. A task's changes that were never committed are named before
  anything goes. It cannot be undone. Without `--all` it only stops Ducter in the background.
