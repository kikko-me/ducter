# Ducter in a container, and arriving there with everything (draft)

> 2026-12-28 · **Direction agreed with the author; the image is built (its first real run is CI's); the rest isn't.** From wey-gu/ducter#959 (a person with a NAS who
> runs Ducter on a MacBook) and the author's own word that moving is a gap. Joins `move.md` (D504, D621,
> D627), which stays the mechanism. Labels: **VERIFIED** (read or run this session), **INFERRED**.

## Who, what they feel, how it starts

- **The consumer with a NAS** (#959). They like the partner and want it awake all night. *Before:* the
  Linux line didn't work on their NAS; they fear losing the conversation. *After:* one file pasted into
  the NAS's own container screen, one code typed, and the same partner, who remembers.
- **The heavy developer** with a server who wants a throwaway, repeatable install, and a copy of
  everything they own somewhere safe.
- **The fresh user** who starts on the NAS. They see one page and one choice, and no word "Docker".

## Where it stands

- **A move ends and a bundle starts (D1210, `move.md` §5a).** Only one of the two ever runs; tested between
  two real processes killed at every step. (VERIFIED)
- **Two made-up ones went Mac to Linux and back** on 2026-12-28. (VERIFIED)
- **Today's Linux binary already runs in a plain container:** Debian 12, an ordinary user, a read-only
  system, only the data folder writable, no network. It starts, gives a code, stops in 1 s. Missing: git,
  an AI agent, Poppler; `doctor` suggests `sudo apt` and `ducter service install`, both wrong there; an
  update from the app would swap a file in the image. (VERIFIED on haswell, 0.1.319)
- **Why the reporter's install failed is unknown.** The installer relies on systemd for a service; many
  NAS systems have an unusual one or none. (INFERRED; ask for the NAS and the message)

## One arrival, two choices

An empty Ducter waits for its person, whatever it runs in. It prints one code, and its page asks for it:

1. **Start fresh.** The first device pairs, then an AI agent signs in from the page or the phone (a link and
   a code; no terminal).
2. **Bring my Ducter here.** From the old Ducter: Settings › Where it runs › Move to another computer, the
   address and the same code. Or a backup file and its passphrase.

The code is the only proof either way, works once, and an empty Ducter does nothing for anyone without it.
`ducter move --receive --listen` becomes what an empty Ducter does by itself, not a command to learn.

## The move, finished

One screen on the old Ducter: what goes, what to sign in to again, what stays; then one Go.

1. The new one is checked first: version, free space, reachable by the person's devices.
2. The old one holds still, sends, and the new one verifies every file and the Log's count and last entry.
3. The new one starts; the old one hands its devices the new address and becomes a computer that does
   tasks, so the Mac's folders, apps and browser keep working.
4. Sign-ins to redo are a short list on the new one, each with its link. Work that needs a missing sign-in
   waits and says so.
5. **Never two at once.** The new one starts only after the old one says it has let go. If the answer is
   lost, neither guesses: the old one stays held and offers both ways out in words.
6. The way back for 30 days: the same move in reverse.

**A backup** is by hand today: the same file (`ducter move --bundle`). Restoring it is "Bring my Ducter here" and
asks one thing: is the old one gone? A restored copy beside a living one would answer twice. Regular ones, to a folder or
the person's own bucket, are in `backup.md` (D1212), being built: only what is new is sent, and they come back through this page.

## Arriving, and leaving (D1211)

The author agreed the prototype (2026-12-28): "extremely smooth, reliable, stable, elegant". Prototype:
`.shots/arrive/index.html`. It replaces two ideas above: "the same code" (a pairing code is eight letters and
used up on entry; a move has its own twelve) and "an empty Ducter does nothing" (it runs, and that is simpler).

**A new Ducter is a running Ducter.** No separate empty server. It starts, pairs its first device and can sign
an agent in as ever; until somebody says something to it, its page is the two choices. *Start fresh* only closes
the page, so changing one's mind costs nothing until the first words. *New* is judged by what the person did
(no words, tasks, Autos or partners of theirs), never by which files exist. One exception: a folder that already
does tasks for another Ducter (`worker.json`) is not new, and shows no choice.

**The other one arrives beside it, not over it.**

1. *Bring*: it listens on its own port (7777; a container publishes no other), with a code that renews itself.
   The address shown is the one the page was opened by, never the computer's guess about itself. A home that
   listens only to itself (the Mac app's) opens a second port on the home network for the wait, which answers the
   move and nothing else. A wrong guess never ends the wait: ten in ten minutes from one address, then 429.
2. The bundle is written and checked in `<folder>.incoming`, on the data's own disk; its size is said in the
   first exchange, and too little room is refused before a byte is sent. The new one keeps running: a drop,
   a wrong code or a change of mind deletes that folder and changes nothing else.
3. The release turns `incoming/move-receiving.json` into `move-arrived.json`: one rename, and the answer goes out
   after it. From then on that folder is the home. Whoever starts next finishes the swap (folder aside, incoming
   in its place), so a kill anywhere leaves the move before it or after it. The folder set aside is
   deleted only if it was new or had let go, and only after everything that is only in it came over (below); one
   with words in it is kept as `<folder>.before-<time>`. A data folder that is
   itself a mount can't be swapped: that is probed and refused before the wait begins.
4. The browser or app that asked for the move goes along: its own device row, no other, is put in the moved list,
   and it is given the moved Ducter's key over its own connection (`ways.was` names the key it replaces; a client
   changes a pinned key for no other reason). Agents installed meanwhile
   (`tools/`) go along too. The process then starts over as the moved Ducter.

**One door, `/move`** (`packages/protocol/src/arrive.ts`): GET is where this folder stands, POST one verb. The
running Ducter and the stand-in answer it alike, so a page asks one place through every stop and start. A paired
device's token or this computer's own page may ask; a stranger or a worker's token may not. A verb is safe to
send twice, and one that doesn't fit the state only shows the state. `welcome.moving` (and `/health` to this
computer) says at once when the first screen is a move: `new`, `arrived` or `leaving`.

**The old one is driven by the same code as the command line.** `go` runs `ducter move --to` as its own process
(it outlives the home it stops) and it writes how far it is to a file the door reads. Nothing in the app decides
a state; it only shows the one on disk. The code travels in the process's environment, never on its command line. If
that process dies before anything was stopped, the running Ducter unfreezes by itself within a second.

**Ten minutes at most, and it goes on by itself.** The page says so before Start, and the person may walk away. Tasks
still at it then are stopped where they are, as *Don't wait, move now* does, and carry on after the move. In a terminal
it asks at ten minutes; a script stops there. `held` keeps the address it was being sent to, so nobody types it twice.
A wrong code is said on both screens: only the old one can tell, so it tells the new one, which proves nothing and
counts for nothing but the words.

**The line may be bad.** The bundle goes in numbered parts, each asked again until the other end says it has it, half
the size after each break (a proxy's own limit is found that way). Three minutes of silence end the try there, and
two here. A try that ended starts from the beginning; nothing is resumed.

**The old computer goes on helping.** Before it packs, the old home gives this computer a place in its device
list as one that does tasks, and its own app a place as a device. Once the new one runs, the stand-in runs that
worker, and the app opens the new address (`move-app.json`, readable by the person only, in the shape the app keeps
its connection in). Nobody pairs anything. If it stays after all, both places are taken off the list; if it moves
back, the worker is stopped before the folder is a home again.

**Work stays with its folder.** Every task and project whose place was the old computer ("local" in the Log) goes on
there: same folder, same agent session, nothing pushed first. It is said once, in the arriving Log, as a row beside
the events (`home_moves`: up to this event, "local" was that computer), and every event is read through it. No event
is rewritten and no reader knows about moves. Rows add up, so Mac → NAS → server → Mac ends with the Mac's own places
local again (`move.md` §3).

**Nothing that is only here is deleted.** When Ducter comes back to a folder, the rule is the other way round from a
list of what to keep: what no move carries stays, whatever its name; folders of work (task folders, evidence,
pictures, saved work, snapshots, the Ducter folder) get what they lack, one level after another, and the arrived one
wins where both have a file; only then does the rest go. A file of work that both changed is kept beside,
alone, in `<folder>.before-<time>`.

**On a home network the page is plain http.** The transfer is encrypted whatever the address (X25519; someone who
only listens learns nothing even with the code). Over http the move is refused unless both ends are on private
addresses, by what the name resolves to; over https anywhere. Behind a container's own network the sender always
looks private, so there the old end's check is the one that counts. A backup is put in Ducter's folder, never uploaded through a page.

**Every ending says whether anything is lost, then the one next step.** Broke off, wrong code, no room, older
version, damaged, the other one still answers: each is a state of the door, tested by causing it.

## The image, the way containers work

The author, 2026-12-28: native to containers, elegant for the long run, the data mount simple.

```yaml
services:
  ducter:
    image: ghcr.io/wey-gu/ducter
    restart: unless-stopped
    stop_grace_period: 30s
    ports: ["7777:7777"]
    volumes: ["./ducter:/data"]
```

- **The image is the program, `/data` is everything that is yours.** One folder, mounted once. It is the
  user's home inside: `.ducter`, the agents and their sign-ins, `ducter/` with the projects and working
  copies. Copy the folder with the container stopped and you have copied Ducter. Nothing outside it is written.
- **Whoever owns the folder is who Ducter runs as.** The start step reads the owner of `/data`, gives an empty
  root-owned folder to user 1000, and drops to that user before Ducter starts. No PUID/PGID to set. With
  compose's own `user:` it starts as that user and changes nothing. A folder it can't write is said in one line,
  with the line that fixes it.
- **It updates itself, and the image stays the floor** (D1300; "It updates itself" below). A new image does it too:
  `docker compose pull && docker compose up -d --force-recreate`, or the NAS's own update button. Tags: `latest`, `0.1`,
  `0.1.330`.
- **A replaced container loses no work.** Stop is SIGTERM: turns in flight are recorded, and the next start
  resumes every session by its id, told what was cut off (D1203). `ducter` is PID 1's only child under a tiny
  init; the image carries a `HEALTHCHECK` that asks `/health`; compose waits 30 s at a stop.
- **What the image holds:** the release's own Linux binary (checksum checked), git, SSH client, certificates,
  fonts with Chinese, Poppler, Chrome's libraries. Debian slim, amd64 and arm64. AI agents are not in it: they are the person's own
  programs, installed into `/data` from the page, so they outlive an image and update on their own.
- **It knows it is in a container** (a file the image carries, never a guess): `doctor` drops the service and
  `apt` lines, the code is in the container's log.
- **How it is made** (`docker/`): `ducter` on the image's PATH is the start step itself, so `docker compose exec
  ducter ducter pair` drops to the folder's owner too and never leaves root's files there. ssh needs a name
  for the user id and reads home from `/etc/passwd`: the image names every ordinary id `ducter`, at home in
  `/data`, so nothing is written at a start, with `user:` or a read-only system too. A root-owned folder with
  something in it keeps its owner and gets the fixing line. pipx is in it for Nowledge Mem's command line.
- **Its name.** Docker's made-up host name changes with every container, so an unnamed one is called Docker
  until the person renames it or sets `hostname:`.
- **Ducter's own browser works in it** (D1228): the image has Chrome's libraries, one list with the line
  an ordinary server is told (`CHROME_PACKAGES`; a test holds the Dockerfile to it). They add about 74 MB to the
  download (236 to 310 MB) and 224 MB on disk (505 to 728 MB), most of it LLVM, which Debian's libgbm brings.
  Chrome itself is downloaded into `/data` on the first tap: most containers never browse, it updates apart from
  Ducter, and it outlives an image. Chrome for Testing has a build for both CPUs.
- **Chrome's sandbox can't start there** (VERIFIED on Docker 28's defaults: no user namespaces, and the root
  helper fails too), and nobody is asked for more rights: `privileged` or `SYS_ADMIN` would weaken the one wall
  that protects the NAS. So where namespaces are really refused, and only in the image, Chrome starts without
  it, inside the image's own fence (`docker/fence.py`, chosen by `browser/run.ts`), which needs no rights:
  - *Files:* Landlock. Chrome opens its program, the system's libraries, its profile, its temp folder and one
    folder for downloads. Not the sign-ins, the keys, the conversation or a task's files. Ducter moves a finished
    download into the task's folder itself, and only a plain file (`browser/downloads.ts`). It is started without
    the environment's keys.
  - *Other programs:* their memory (Landlock), and their command lines and environment: an agent's holds the key
    to its tools. A small keeper outside the fence answers what Landlock can't tell apart, for Chrome's own
    processes only: a signal, a limit, a look into `/proc`. It costs about 13 MB.
  - *Ducter's port:* a lock and a wall. In the image a caller on loopback also shows a secret from
    `<data>/local-key`, which the fence keeps from Chrome (`local-key.ts`); the command line reads it by itself, and
    without it the caller is a stranger, as from outside. On Linux 6.7 and later the fence closes the port as well.
    Everything else of ours that listens there already asks for a key of its own: the sessions' holder and its
    tools door, the task previews, Mem's relay, kimi's and OpenCode's servers.
  - Anything of the fence that can't stand ends it before Chrome runs, never half of it. `scripts/ci/escape.py`
    is started the way Chrome is and tries every way above; CI runs it on both CPUs, and a release before it pushes.
- **It is an experiment, and asks once per computer.** Nobody independent has checked the fence, so in the image
  the first tap on 上网 always asks, whatever stands (`askHere`): the card says that, what is kept apart and what
  isn't, with 打开 / Turn it on and 先不打开 / Leave it off (`browser_experiment`). No Chrome starts before the yes,
  not for a look at a made page either. The chip carries the mark, 上网（实验功能）/ Browse (experimental).
  `ducter ability add browser` says the same and needs `--anyway`. Turned off, it forgets the yes. The mark goes
  when an independent review has passed; then, with the fence, the question goes too.
- **No fence: the same one question, with more in it.** Before Linux 5.13, or with Landlock left out of the kernel,
  the container is the only wall. The note then says that a harmful page could reach what Ducter keeps there, and
  its button says 仍然打开 / Turn it on anyway (`browser_unfenced`). Never two questions in a row.
  The yes is that computer's (`browser-in-container.json`: the computer, the file's own place on its disk, and what
  it was given to): a folder copied to another machine asks again, moves and backups leave it out, and a yes to a
  fenced Chrome is none to a bare one.
- **What is given up**, even with the fence. A page that breaks out of Chrome's own code is held by the fence and
  the container, not by Chrome. It has what that Chrome has: the sites signed in to there. It can reach the home
  network and the internet, as any program in the container can. On the container's own loopback it can reach the
  pages a task serves, and the Chrome of a second partner, whose DevTools port asks for no key (`todo.md`). It can
  tell whether a file it knows the name of exists. Before Linux 6.7 Ducter's port can be knocked at (`/health`,
  wrong pairing codes), not opened. An ordinary computer never loses the sandbox: there Ducter still says the
  line that keeps it.
- **No line in it says `apt` or `sudo`**: the browser, `ducter domain`, `tailscale`, `service`, `git login` and
  1Password say the container's own way, or nothing. A missing library means a newer image.
- **Released** after the GitHub release, from its own tarballs, checked, and run on a real computer of each CPU before either is pushed; `latest` and `x.y`
  only when that release is GitHub's latest.
- **Reaching it.** The home network by its port; from outside, Tailscale or the Cloudflare tunnel, set up from
  the page. To check: which of the apps accept a plain home-network address.
- **What it can't do, said on the page:** Mac apps, the person's own Chrome and iMessage need the Mac, which
  is why the Mac stays on as a computer that does tasks. No Docker socket is ever asked for: it would hand a
  task the whole NAS, only to save one line at an update.

## It updates itself (D1300)

*Who:* someone who put Ducter on a NAS and doesn't want to go back to a terminal for every version, nor hand a second
program control of Docker. *What they feel:* before, a line to run each time; after, the same Update as on any computer, or
nothing at all: it was new in the morning. *How it starts:* it is there; the one switch is 自动更新 / Update automatically.

**Where a newer program lives:** `/data/.ducter/program/<the image's version>/<version>/ducter` (`box-program.ts`). The path says
over which image it was put there, so there is no record to trust or to lose. A mark beside it is a file's name:
`ok` (it has run well here for ten minutes), `bad` (it didn't run here, not told yet), `no` (told, or put aside by going back). The one that
runs and the one before it stay; older ones go five minutes after a start. A move and
a backup leave the folder out, and it alone doesn't make a computer used. `.ducter` itself may be the person's own link to another disk.

**Which one runs: the newest**, of the image's own and those in the folder without a mark, at every start and for every `docker compose
exec ducter ducter …` (`docker/keep.py`). One exception: an image *older* than the one a program was put in over was named by a person, so it
passes that program over. That is the whole rule, and what follows from it:

- A pull never goes back. Where `latest` is still older than what Ducter put in by itself (its image comes minutes after the release, or its job failed), the folder's goes on.
- Naming the version the image already is changes nothing that can be seen from inside: it is the same image again, as after any
  `--force-recreate`. So going back is `ducter update --to <version>`, as far as the image's own, and the compose file for anything older.

**Nothing of the folder is run, read or followed as root.** A task can write anything there. `ducter.sh` starts as root with the
system's own PATH, drops to the folder's owner, and only then does `keep.py` choose: names match a strict pattern, no file's text is
read, no link is followed at any level, and the program must be the owner's own file. What Docker runs in there as root (the entrypoint,
the health check, a label's line) is named by full path or found in the system's folders first, and curl reads no `~/.curlrc`. A
program planted there by a task runs as the folder's owner, which is what the task is already.

**The update** is a server's (`update.ts`): release feed, checksums, room, the new one's own `--version` and `doctor`, the
wait for rest (`at-rest.ts`, below), the same steps on the card. Then, in place of the swap: written beside, synced, one rename; `keep.py`
is asked what would start, and only when that is the new one does Ducter end, with code 75, "choose again". The container goes on,
and so do sessions in a process of their own (`ducter hold`). A kill anywhere leaves the old one chosen, or the new one whole.

**Before a download, `keep.py` tries a tiny program in the folder.** A folder mounted `noexec`, or whose files show another owner (a
share that maps everyone to one user), gets the image's line and no Update, before a tap and before 100 MB.

**Going back by itself.** A new program is *unproven* until it has been up for ten minutes without a break. An unproven one is marked and
the one before it starts when it has died three times, however long it took over each, or isn't up after five minutes *in which it did
little either*: 30 seconds of the processor or 8 MB of the disk count as work (`/proc`, either one where a system shows only that), since
bringing a big conversation forward can be one long statement that can say nothing meanwhile. The log says every five minutes that it is
still at it, and after two hours it is ended whatever it does. Up is its own word (`updates/alive.json`; one that does tasks for another
Ducter says it when its home has taken it in) or an answer on `/health`, which a
full disk doesn't stop. The next start turns the mark into the failed update that a card on any computer shows, once, with Try again and
the image's line. A night never tries that version again; a person's tap does, since what failed may have been the day. When the one that
doesn't run is an older one a person asked for (`ducter update --to`), the good one they left for it runs again, and its program is kept until the
older one is proven. Where the mark of a proven one can't be written (a full disk), it is kept in mind and tried again.

**Not taken in by its home: whose fault?** Update all restarts both, and a home may take long over its first start, or be away for days. So for
one that does tasks `keep.py` asks the home itself, by every address the worker knows: its own `/health`, never a proxy's 502 or what stands in
for it while it moves, and with its key. A home that has answered for five minutes and still didn't take the new one in makes the new one
the one at fault, and it goes back, once its word and what is chosen have been read again. Otherwise it is neither good nor bad, and runs
on; one that dies meanwhile is counted like any other. On a server and Windows the rule is the older one: welcomed within three minutes, else
back (`system.md`, the health step).

**A proven one is never given up.** What stops a program that ran for months is a full disk or too little memory, and an older one would
meet the same, or open what a newer one wrote. It is held and tried again like the image's own ("When it keeps dying"), and the page ends as
soon as another program is put in. Only one the system can't start at all (a folder brought to another kind of processor, or mounted
`noexec` since; a damaged file), proven or not, is passed over until the container starts again, and nothing is marked.

**An older Ducter never writes a newer one's conversation.** Each knows the newest schema it can open (`OPENS_SCHEMA`, `log.ts`). Past that it
changes nothing, says so in one line and ends with 78. A server's service doesn't start it again for that (`RestartPreventExitStatus`), a move is refused while the old computer still has everything, and a backup says which schema its conversation is at. `keep.py` doesn't count that as a crash: it goes on with the newest in the folder that is newer, marked or
not, and with none it holds, its page saying that a newer version is needed. **So a schema takes two releases:** one that can open it, and a later one that
writes it. Then the version before can always take over, on a server too. A test keeps the two numbers in order; the two releases are for whoever raises them (`release/README.md`).

**What the image provides is one number** (`IMAGE_LEVEL` in `packages/protocol/src/image.ts`, the second line of
`/etc/ducter-image`). A release says what it needs in a comment line of `SHA256SUMS.txt`, `# ducter-image N`. Needs more than the
image has: nothing is downloaded, and the card shows the image's line and why. The sum of `docker/`'s files is
held by a test, so whoever changes them decides whether the number goes up.

**When it can't,** the image's line stands in Update's place, with why: a version for a newer image, a folder
no program can run in, a program that fails its check, too little room. An image from before this has no number and shows the line as ever: run
once, and from then on it updates itself.

**An updater beside it keeps its night.** When one looked within three days and six hours (next section), the card, the
switch and the night are as they were with it. After three nights without the new version, Ducter does it itself.

**A container that only does tasks for another Ducter** updates from its home like any computer that does. In Update all the home goes first and is back in seconds, so it gives the others a minute
to be back before one counts as away.

**Known limits.** Two releases in a row with a schema each can't go back past the first. For a second
after the rename a line run in the container is already the new program while the old one ends. Where the folder's disk has no hard links, a
session's own process runs from the program's file, which is kept one version long.

## The updater beside it, for who has one (D1232)

No longer offered (D1300): who set it up keeps it, unchanged. It is
[Watchtower](https://github.com/nicholas-fedor/watchtower) (the maintained one, Apache-2.0), which has Docker's socket; Ducter never gets it. The
image's own labels tell it all it needs:

| Label | Does |
|---|---|
| `scope=ducter` | a Watchtower without this scope leaves Ducter alone, so it never goes without being asked; ours sees only this scope |
| `enable=true` | ours looks only at labelled containers |
| `lifecycle.pre-check` = `ducter updater look` | every look, new image or not: how Ducter knows the updater is there. Always lets the look go on |
| `lifecycle.pre-update` = `ducter updater ready` | only with a new image: exit 0 go, 75 not now. Watchtower leaves the container alone after any other failure or a minute, too |

`ducter` on the image's PATH is the start step, so both run as the folder's owner.

**What Ducter answers** (`at-rest.ts`, the one definition; Ducter's own night restarts, a server's and a Mac's, use it
too). **A turn going on anywhere is a no**: here, on any other computer, wherever its session is kept. A session that outlives the
restart (D1100, D1103) still loses the call to Ducter's tools it is in, and nobody knows then whether it was done; and a
night on several computers restarts each. What can stand for days without being cut isn't in it: it would hold every update.

| Under way | |
|---|---|
| The partner in a turn; a task in a turn, or the moment before it (`Runner.cut`) | no |
| A turn that only waits for the person's answer to a permission question (ACP agents) | no, until it has waited 12 hours. The request ends with the agent's process: opened again, the agent hears that nobody answered, and asks once more (`lostAsk`). A session that outlives the restart keeps its question |
| A task waiting: for its start, an answer, a time, a limit, a computer that is away | goes on after |
| A job a resting task's agent left running | no, until 12 hours without a word of it (D266) |
| A task lent to the person's terminal | no for a new container while something in it has it open; lent and closed isn't, and Ducter's own restart doesn't touch it |
| A page or phone in the person's own turn | no for 10 minutes from their last touch; a window left open isn't |
| The person's last word or answer | no for 10 minutes |
| A call | no while it rings or talks |
| An update, an install, a sign-in, a merge | no |
| A move | no while something is on its way, or for 10 minutes from asking for a code; what rests on disk stands the same after |
| A backup, a Try again, a look at a new place, a backup coming back (D1256) | no while it is written, by Ducter or a terminal; none begins after a yes. It would only begin again, but a first one can have hours behind it |

Whatever can't be found out is a no.

**After a yes nothing new starts** for two minutes, and then by itself again (`updater.ts`): turns wait at the door,
timers and routines hold as in a move. What the person says meanwhile is kept and answered after; a task they stop
or cancel meanwhile stays so. Ducter's own night restart has no such rest: it asks again before each computer, and once more
right before it restarts. Something began meanwhile: two minutes for it to end, else it looks again ten minutes later, and every
computer after it waits with it (none goes past its home); with the night over, the rest waits for the next one. That is no
failure, and no card says one.

**What the person sees** (`DeviceUpdate.nightly`): in the place of the line, that it updates itself at night and when
it last looked; the line one tap away. After three nights with a newer version out it says so once, there, with
why: something ran each night, or something else (a version named in the compose file, a new version that doesn't
start). Nothing is ever cut by force. No look for three days and six hours: the updater is gone, and Ducter updates itself.

**Trial** (2026-12-29, a real Docker and the real Watchtower on a shared server, held to our own containers by scope and
label): other containers seen and passed over, monitor-only first; every change it asked
Docker for was logged and was to ours. With this branch's program and pi on a stand-in AI: a reply that took eleven and a
half minutes was asked about once a minute, never cut, and Ducter was replaced within a minute of its end; the next message went on in
the same session, with all the words before it, and no file in the folder was root's. What was said right after a
yes with no stop behind it was answered two minutes later. With a stand-in for the answer: a
hook that hangs, fails or is killed leaves Ducter alone; an image that can't start brings the old container back; the
updater killed before and after each of its six changes repairs it at its next look, but for the gap below; `compose up
-d` afterwards changes nothing after a clean update, and comes up on the new image after any killed one; of two
Ducters on one computer the busy one stays and the idle one goes; a container without the label, or of another
scope, isn't touched.

A second trial the same day, the same way, with the start step below: a version that dies a second after its start
went in, was held after three deaths (one start of the container, unhealthy after about two and a half minutes, 503 on its port), and the next
good version went in by itself at the next look, 44 seconds after it was pushed. The line repaired a held one, a stopped one, and a stopped
one under another name. After an update the conversation says once what is new, on the person's first visit.

**When it keeps dying** (`docker/keep.py`, what the container's own start runs Ducter in): the image's own program, with none
in the folder that runs. One that dies right after its start would leave a container that Docker restarts for ever. The updater can't ask one like that anything
and passes over it, so no later, good version would go in either. So the container stays up:

- A death is started again at once, in the same container, and said in its log. Whatever it left running ends first,
  as it would with the container.
- Three in ten minutes, and it holds: Ducter's port answers every address with one plain page (what happened, that
  everything is still in the folder, the line), the log says the same, and `ducter updater ready` is a yes, answered by the start
  step, because Ducter itself can't be asked. It knows by the holding process itself (its name, `ducter-held`, and that it is the
  container's first process's own child), so the port, whoever fills it, and a program that takes the name have no part in it. The next good version goes in at the next look.
- It is tried again after 5, 10, 20 and then every 30 minutes; up for ten minutes, it counts as well again.
- **Nothing is hidden.** `/health` answers 503, so Docker says unhealthy. What it does change: Docker's own count of
  restarts stays at 0, because the container never ends. The log has every death with its code.
- It runs as the folder's owner and writes nothing but a mark beside a program in the folder. A stop from outside goes to Ducter as before, and an ordinary
  end after the first minute ends the container. A folder it can't write still ends it with one line: no version
  would help there.

**One line for everything**: `docker compose pull && docker compose up -d --force-recreate` (`IMAGE_UPDATE`), on the card,
in the docs, on that page and in the log. Without the last word it left the name of a half-made container behind. It
makes every container in that compose file anew, not only Ducter's.

**Known gaps.** The labels are there from 0.1.343: beside an older image the updater passes over Ducter without a word, until the
person has run the line once. Killed in the second between stopping the old container and renaming it, the updater leaves Ducter
stopped, and its next look doesn't start it (it passes over stopped containers, and has to: a Ducter that moved away must
stay stopped); the line does. A new version that runs and then misbehaves isn't undone. A look that comes in the few
seconds in which a dying Ducter is being tried again is a no, and the next night's is a yes.
A container that only does tasks for another Ducter has no such answer: it is never updated this way, and does it itself.

## Order

1. **Finish the move and the restore** (built and tried between two computers, D1210). Helps everyone, and the image is much less
   useful without it. Proof: scratch homes on a real Mac and a real Linux computer, killed at every step,
   never two running, nothing lost; then the author's own next move.
2. **The image**, with an update, a killed update and a restored volume tested in CI on both CPUs.
3. **The arrival page and the Move screen** (Mac, web and phone; D1211): the prototype is agreed.
4. **Backups** (`backup.md`, D1212, being built), then the user docs and an answer on #959.

## Settled with the author (2026-12-28)

The order above; updating the container's own way (not from inside); one simple data mount; the image public, marked
preview. The reporter's install failure is not chased: the image is the answer to it.
