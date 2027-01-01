# Moving Ducter to another computer (`ducter move`, D504)

> 2026-11-24, updated 2026-11-27 · **Decided (D504), first slice built: `ducter move --plan
> [--to <computer>]`, read-only. Second slice built (D621): `ducter move --bundle <file>` and
> `ducter move --receive <file>`, one encrypted file carried by hand. Third slice built
> (D627): `ducter move --receive --listen` and `ducter move --to <address> --code <code>`,
> the freeze, and the same bundle sent over one X25519 connection; `ducter move --unfreeze` is
> the way back. Fourth slice built (D1210; tried for real Mac to Linux and back, 2026-12-28): the switch-over, the restore from a file and the way back (§5a).
> Fifth slice's backend built (D1211): one door, `/move`, for the pages and the command line; the new one keeps running while it
> receives, and the old one goes on as a computer that does tasks (`box.md` "Arriving, and leaving").
> Tested over fake homes on localhost (`packages/cli/test/move.test.ts`,
> `packages/cli/test/move-bundle.test.ts`, `packages/cli/test/move-send.test.ts`,
> `packages/core/test/move-door.test.ts`, `packages/core/test/move-state.test.ts`, `packages/core/test/move-freeze.test.ts`), and over two real
> processes killed at every step (`packages/cli/test/move-switch.test.ts`).** Still
> owed: the Mem/Bridge handover, sending only what changed on the way back, the known-worker shortcut and resumable
> chunks, the app's row (`design/todo.md` "Moving Ducter"). Labels: **VERIFIED** (code read this
> session), **DOCUMENTED** (a design note or vendor page says so), **INFERRED** (judgment).

The first reason Ducter exists (`motivation.md`): the author's cloud environment "had to move
within days". A Ducter that can't leave the computer it started on repeats that trap, one level
down. research/218 §1 row "Runs anywhere" lists `ducter move` as unbuilt; `todo.md` had the
author's Mac → server case of 2026-11-10 as a one-paragraph sketch. This note is the design.

**Words.** On screen the home is never "the home" and never 住 / lives (glossary, D358): it is
**{name} 在 {computer} 上运行 / {name} runs on {computer}**. Moving it is **搬到另一台电脑 /
move to another computer**; the verb 搬 is already the glossary's for a task (D157's
**搬到 {device} 上了**). The command is `ducter move`.

## 1. Who, what they feel, how it starts

- **The heavy developer (the author first).** Started on the MacBook, wants Ducter on a server
  that never sleeps (hel, a Hetzner box) and the MacBook to go back to being a laptop that does
  tasks for it. *Before:* a reinstall means losing the conversation, every partner's history,
  paired phones, chat bots, Mem handover, routines; or a hand-copied `~/.ducter` that silently
  breaks Autofill (its key is in the Mac's keychain), double-polls Telegram (409s) and leaves two
  homes answering one Bridge mailbox (D324's bug). *After:* one plan that says exactly what goes,
  what he redoes and why, then one move with a verified count, and the same phone app on the new
  address without pairing again. 放心 is the emotional value: nothing is lost and he knows it.
- **The consumer** whose Mac at home is being replaced, or who was told by the partner that a
  server keeps it awake. *Before:* fear ("will it forget me?"). *After:* the partner's own words:
  everything it knows goes with it; three sign-ins to do again, each named.
- **The fresh user** never meets this until they buy a new Mac. First contact is the Mac app's
  Settings › 在哪儿运行 / Where it runs (a later slice), or the partner when they say "我换电脑了".
  Zero concepts: the plan is the explanation.

**North star.** 好用: one command (later one row in Settings). 顺滑: devices follow by themselves.
赏心悦目: the plan reads as a short letter, sections in the person's language, sizes beside
each line. 放心: the plan first, nothing written; a verified count; a way back. 惊喜: the
phone in your pocket just keeps working on the new address.

## 2. What a home is made of (VERIFIED from code, 2026-11-24)

Everything below lives in `<dataDir>` (default `~/.ducter`) unless said.

| Part | Where | Moves? | How / why |
|---|---|---|---|
| The Log (conversation, every task, routines, decisions, waits) | `ducter.db` (+ `-wal`) | **Yes** | A consistent snapshot through SQLite's backup API (after the freeze for a network send); verified by event count and the hash of the last event's `(seq, kind, body)` on both sides |
| Partners | `persona.json` (name, `mem` identity binding), `partners.json`, `partners/<id>/` | Yes | Plain files |
| Settings, projects, marks, ambient, outside, Mem plugins, paused, records, app offers | `settings.json`, `projects.json`, `marks.json`, … | Yes | Plain files |
| Routines | in the Log (`routine`, `routine_run`) | Yes, with the Log | A run due during the freeze runs late on the new home (routines.ts' own `lateLine`) |
| Keys the person pasted | `keys.env` (D102) | Yes | Values never shown; the plan names only the variable |
| Account connections | `connection-tokens.json` (D96) | Yes | Tokens, not sign-ins: valid from any computer |
| Autofill | `saved/<persona>.enc`; key in the Mac's keychain or `saved/key` (D191) | **Yes, re-locked** | Decrypted on the old home, re-encrypted under the bundle key, re-encrypted on the new home under its own keychain or key file. The old key never leaves |
| Paired devices and the home's key | `devices.db`, `home-key.pem` (D293) | **Yes** | This is what makes every device follow without pairing again (research/97 §5.4): tokens stay valid, the pinned key proves the new address is the same home |
| Chat apps | `channels.json` (tokens, Telegram `offset`, WeChat `buf`/`ctx`) | Yes | All three **pull** (Telegram `getUpdates`, Slack Socket Mode, WeChat `getupdates`): there is **no webhook** to re-point. The cursors move with the freeze, so nothing is read twice or missed |
| Notifications | `push.json` (VAPID keys, subscriptions), `apns.json` | Yes | Web Push subscriptions are bound to the VAPID key, not to the sending server; the iPhone's relay handle is home-independent (D159) |
| Mem identity binding | `persona.json` `mem` | Yes | No re-enrolment: same identity, same Mem ("one Mem everywhere") |
| Bridge connection | `bridge-connection.json` (D205, D324) | **Handed over** | A connection is per home (`<identity>-on-<home>-<key tag>`), see §4 |
| Helpers | `helpers.json` (D494), each with one connection | Handed over | Same as Bridge, one at a time |
| Made for you, pictures, evidence | `media`, `media-in`, `apps`, `evidence`, `snapshots` | Yes | Plain files |
| Cloudflare tunnel | `anywhere/` (credentials, state) (D228) | **Yes** | Tunnel credentials run from any computer: the hostname stays, nothing re-points |
| Ducter's own browser | `browser-profiles/<name>` (D151) | **Same system only** | Chrome runs with `--password-store=basic` (and `--use-mock-keychain` on a Mac), so cookies are locked with a fixed per-system key: Linux → Linux and Mac → Mac open; across systems they don't (INFERRED from Chromium's OSCrypt; checked live in the bundle slice) |
| Address book | `reach.json`, `public-url` | Partly | The tunnel way goes with the tunnel; a domain needs its DNS record changed; a Tailscale name belongs to the old machine (a new one is made) |
| What the tidy remembers (D1303) | `tidy-book.json`, `disk-account.json`, `docker-mark` | **No** | The book of this computer's disk and clock stays with its scratch. How far the Log was read for what tasks left goes with the Log it is about, and is begun anew beside any other, a move's or an old backup's: so saved work that arrives counts its days from there on. |
| Where the Log came back from a copy (D1303) | `log-came-back.json` | Yes | What was said after the copy was made is lost, and what it named with it: big files and containers of every task the Log had then stay for good, and saved work of any task 30 days more (`tidy.md` §12). A move counts as one, unless the old home said the release itself: it does so only while it stands still, which it has since before it packed, and nobody can take it over while it says so (one lock for both), so no word is lost. A release typed by hand, a file opened by hand and a home taken over can't show that |
| Caches, tools, logs | `bin`, `tools`, `updates`, `*.log`, `checks` | **No** | Made again on the new computer |
| The tasks' own folders | `scratch/<task>`, `link.db`; the Ducter folder when it is in the data folder | **Stay** | Tens of GB, and the tasks go on there (§3). Kept when Ducter comes back |
| Other accounts of an agent | `accounts/` (D820) | **No: redo** | Sign-ins, as any other |
| AI agents' sign-ins | each agent's own (`~/.claude`, `~/.codex`, Keychain) | **No: redo** | Not Ducter's (principle 17); except Claude Code when `CLAUDE_CODE_OAUTH_TOKEN` is in `keys.env` |
| GitHub sign-in | `gh`'s own | No: redo | `ducter git login` there (D272) |
| Mem sign-in | Mem's credential home | No: redo | Never in Ducter's folder (D393: "read per request, never written") |
| Working copies and local repos | `~/ducter/worktrees`, the person's repos (D204) | **Stay** | Code stays, and its tasks go on there (§3) |
| Tasks in the person's terminal (D1161) | `in-terminal.json`: who has which session | **They stop the move** | The new home would open the same session beside the person. `--plan` lists them first; `--bundle` and `--to` refuse and name each task, on its way there or back too. The home itself refuses to hold still while any is lent, and lends none once it does. A cancelled one is opened by nobody and stops nothing |
| Mac-only abilities | the person's Chrome (D130), computer use (D235), Ducter's own phone (D217), iMessage (D277) | **Stay** | Only a Mac does them. The old Mac becomes a computer that does tasks for the new home (D155), so they keep working. iMessage is the Mac app's (a client), so it follows by itself |

## 3. Work under way

> Built (D1211). It replaces the first design's four fates (push the branch, carry on from the record), which asked the
> person to do something before the move and lost uncommitted work's place.

**Work stays with its folder.** The old computer goes on as one that does tasks, so everything recorded as on it is still
there: the folder, the working copy with its uncommitted changes, the agent's own session, `link.db`. A task
recorded as "local" up to the move is that computer's, and it goes on there.

- **On another computer** (a worker): keeps going; its computer reconnects to the new address
  (D293's blip grace covers the switch).
- **On the old home, with a folder, a repository or neither**: pauses after its current step and goes on there, open or
  picked up again later. A task without a folder too: its files and its session are in `scratch/<task>` there.
- **That computer is off**: as for any computer that does tasks (`where.md` §11): the task says which one it waits for,
  goes on when it is back, or is moved with **搬到…** / Move to.
- **An Auto**: one with a place goes on at that place; one without runs where Ducter runs, now the new computer.
- **New tasks** start where Ducter runs.

**Said once.** `packages/core/src/home-moves.ts`: `home_moves(seq, device, dir, came_to)` in `ducter.db`, one row a move,
written while what arrives is checked, before it counts. The Log's one read (`log.ts`) turns "local" in an event
up to `seq` into `device`, and `came_to` (what this computer was called while it did tasks) back into "local". The
rows travel with the Log, so several moves add up. A person's and an agent's words are never touched. The lists beside the
Log (projects, rules, groups) are files, renamed once as they arrive.

**From a backup file** there is no such computer yet. On another computer, the one it was made on gets a place in the
list, away: a task with a folder or a repository says it can't reach it, and the person moves it or removes the
computer. A task without a folder goes on here from its record. Restored on the same computer, everything is here.

Default: wait for the tasks on the home to reach a turn end, up to 10 minutes, then stop the rest where they are (asked
first in a terminal). Those go on by themselves after the move.

## 4. Mem, Bridge and helpers: one connection, handed over

> Not built: after a move the person looks at the connection in Settings on the new computer.

D324 already built the move for one connection: **改由这台收 / Receive here instead** connects
the new home for the same identity, then revokes the other, one Go for both. The move reuses it
as a step, never asking: (1) the new home connects (`bridge connections connect`, its own key
tag in the label); (2) once Mem confirms, the old home revokes its own; (3) the same for each
helper. Between (1) and (2) both are connected for seconds, but only the new one reads (the old
one is frozen), so no message is taken by the wrong home. If the new home can't connect (no Mem
sign-in there yet), the old connection stays and the plan's "Sign in to Nowledge Mem" is the one
thing between them; the move doesn't cut over until it's done or the person says go without it.
Tasks on workers reach Mem through the home's relay (D393): they follow the address with their
worker; their task keys stay valid because `mcp.secret` moves.

## 5. The move, slice by slice

1. **Plan (built).** `ducter move --plan [--to <computer>]`: §2–§4 read from this data folder, in
   the person's language; `--json` for the app later. Writes nothing (the test compares every
   file's size and mtime). `--to` naming a computer that already does tasks for this home uses its
   paired system and says the move can go over that connection; any other name is assumed a
   Linux server, said once.
2. **Bundle, a file carried by hand (built, D621).** `ducter move --bundle <file>
   [--to <computer>] [--passphrase-stdin]`: one encrypted archive of §2's "Yes" rows. A
   passphrase is made and shown once, or read from stdin; it is never an argument and never
   written to disk. AES-256-GCM under a scrypt key, the header bound as AAD (a copied file opens
   nothing; a wrong passphrase and a changed file are refused before anything is written). The
   Log and `devices.db` are consistent snapshots through SQLite's backup API, never a copy of a
   live file; a small file of Ducter's own that is rewritten whole (`partner/state.json`,
   settings) is read once, as one of its versions, so a partner at work never fails a backup;
   every other file is read and hashed, then streamed once into the cipher, so a change during
   the write aborts it. Autofill is opened with this home's key and re-locked
   inside the bundle; the old key, `kept-keys`, `task-keys` and `key-grants.json` stay. The
   bundle lists what is redone and what stays; the home keeps running and is only read.
3. **Receive, a file carried by hand (built, D621).** `ducter move --receive <file>` on the
   new computer: refuses a data folder that already has work (a fresh install, not started),
   checks the passphrase, every file's SHA-256, and the Log's count and last-event hash, and
   writes 0600 files and 0700 folders into a staging folder renamed into place only when every
   check passes. Autofill is re-encrypted under the new home's own keychain or key file; a
   `move-receiving.json` marker says this home is received but not switched over, and `startCore`
   refuses to start it (two homes on one chat app is D324's bug). It prints the sign-ins to redo
   (agents that share one reason are one line, GitHub its own), the Mem line and the devices line
   in `--plan`'s words, and starts only on the person's word (§5a).
4. **Freeze and send (built, D627).** On the new computer, `ducter move --receive
   --listen` makes an ephemeral X25519 key, prints one one-time code (D83's alphabet, 12 letters, 10 minutes,
   one use) with its address, and waits for exactly one sender; after its answer it stops. On the
   old home, `ducter move --to <address> --code <code>` connects to the running core and freezes
   it: routines, tasks in rounds, waits and Keeps hold (a held clock and a Keeps hold, never a
   killed turn), chat apps stop polling with their cursors written, Bridge turns stay quiet, a
   doorbell answers "moving", and a new task is refused. It then reports every running task and
   waits for them to reach a turn end (10 minutes), asking before going on if any remain. Only
   then does it take the same bundle as §5.2, with a random passphrase never shown, and send it
   through the X25519 channel (AES-256-GCM under an HKDF key bound to both nonces and the code;
   the move code is proven by HMAC, never sent). The new side writes the received bundle to a
   0600 temp file and calls **the same `readBundle` `--receive <file>` uses**; every SHA-256, the
   Log's count and last-event hash, the non-empty refusal and the Autofill re-lock are the same.
   The temp bundle is deleted on both sides. The old home stays frozen and still owns everything,
   and a `move-frozen.json` marker keeps it frozen across a restart; `ducter move --unfreeze`
   lifts it (the way back for this slice). One request carries the whole bundle: resumable chunks,
   and the known worker's code-free socket, are next.
5. **Handover.** §4, then the tunnel: the old home stops cloudflared, the new home runs it with
   the same credentials (same hostname). A domain way: the plan's DNS line, checked by the
   new home's own `/.well-known/ducter-home` before it counts.
6. **Switch-over (built, D1210).** §5a. The old one lets go durably, then the new one starts. The old one
   then tells its devices the new address and is nobody's home.
7. **After.** The old computer keeps its data folder as it was at the moment it let go, and goes on
   telling devices the new address for as long as `ducter up` (or its service) runs there. Nothing deletes
   it by itself. Not built: making it a computer that does tasks (D155) by itself, and the 30 days.
8. **The way back (built, D1210).** The same move in the other direction: `--receive --listen` on the old
   computer, `--to` on the new one. The whole of it is sent again (only what changed since: `todo.md`). If
   the new computer is gone: `ducter move --other-is-gone` on the old one, which names what is lost.

## 5a. The switch-over: who may run, and when (D1210)

**The rule: never two homes at once, whatever is killed or lost at whatever moment.** Each side keeps its state as one
file in its data folder. A change of state is one rename (or one delete) of that file, so two commands
that race can't both win, and a kill leaves the state before or the one after. `startCore` refuses to
run in every state but *home*. `ducter up` in any other state runs a small stand-in on the home's
port (`packages/core/src/move-away.ts`): no Log, no partner, no pollers, and it never proves the home's
key, so no device takes it for the home.

The new one can start only with the **release**: 16 letters the old one makes for this one move. With the
bundle goes only their SHA-256. The old one gives the letters out only once *gone* is on its disk.

| Where | State (file) | It may run | Started again in this state (`ducter up`) | Ways out |
|---|---|---|---|---|
| old | **home** (none; or `move-frozen.json`, held but running) | yes | runs | `--to`, `--unfreeze` |
| old | **held** (`move-held.json`): stopped, and the bundle is made and sent | no | stand-in: "being moved", serves nothing | `--to` again, which goes on to *gone*; `--unfreeze`, back to *home* |
| old | **gone** (`move-gone.json`): let go | no | stand-in: offers the release until the new one has it, tells devices the new address | the move back (`--receive --listen`); `--other-is-gone` after a yes |
| new | **new**: nobody has said anything to it | yes, as a new Ducter | runs | `--receive`, or its page |
| new | **received** (`<folder>.incoming/move-receiving.json`): every file and the Log checked | what was received: no. The new Ducter beside it runs on | the new Ducter, waiting for the release | the release over the network or typed (`--code`); `--other-is-gone` after a yes; `--receive` again, which replaces it |
| new | **let in** (`<folder>.incoming/move-arrived.json`) | the next start | finishes the swap of the two folders, then runs | none needed |
| new | **home** (`move-arrived.json`, a record only) | yes | runs | a move of its own |

The order of one move, and what a kill or a lost answer means at each step:

| # | Step | Lost or killed here |
|---|---|---|
| 1 | old asks the new one: does the code match, is its Ducter as new as mine | nothing has changed on either side |
| 2 | old freezes; its tasks reach the end of their turn | *home*; it unfreezes by itself once the sender is gone |
| 3 | old writes **held**, then stops: agents, Log, port | *held* |
| 4 | old, stopped, makes the bundle and sends it; new checks all of it and writes **received** | *held* + empty or *received*. A lost answer is the same: old hasn't let go, so new can't start. Send again or unfreeze |
| 5 | old renames held to **gone** | *held* or *gone*, never between |
| 6 | old gives new the release; new renames received to **arrived**, answers, puts the folder in place and starts over in the same process | *gone* + *received* or *home*. Old offers again every few seconds, also after a restart. If the answer is lost and new already runs, old stays *gone* and says so: look at the new one, and type the code there if it still waits |

Nobody guesses. Between 5 and 6 there may be no home for a while; there are never two. Whatever runs on
the new computer meanwhile is another Ducter, with a key of its own and nothing said to it. The bundle is made with
the old one stopped, so nothing can be written after it: what arrives is the whole Log.

**A bundle file has no old one to ask.** Its received copy carries no release, so only the person can say it: *the other
one is gone, or will never run again*. Ducter first asks every address in the bundle to prove
the home's key; if one does, it refuses. It can't see a Ducter that is off or has no address, and says so:
two would answer the same chats, run the same Autos twice, and drift apart.

**Addresses.** The new one says its address with `--at <address>`, or with `--host` when it listens on the network; it
drops the old computer's Tailscale and home-network addresses and keeps a domain and a tunnel. An address made after the
move is told to the old one there: `ducter move --at <address>`, taken only if it proves the home's key.
The apps follow only a home with two known ways or more, so the stand-in always names the address the device
came by as well. An old Cloudflare tunnel is stopped once *gone*; its credentials moved, so the new one
starts it.

**Zero loss, measured.** Equal Log count and last-event hash; every manifest hash; chat cursors
continuous; one Bridge connection at the end (Mem's list); every paired device seen on the new
home within a day, or listed. The local bundle slice already measures the first two and the
per-file hashes on both sides; the network send adds the same checks at the receiving end, and
cut-over is what adds the rest.

## 6. Risks and what is not decided

- **The home key on two disks** for as long as the old folder is kept. Alternative: a fresh key with a succession
  statement signed by the old one (clients would need it in Go, Swift and Kotlin). Moving the key
  works with every client today; the old folder is refused as a home (§5a) but nothing deletes it by itself.
- **A device that sleeps through the cut-over** keeps the old ways. The old home in *moved* mode
  hands them the new ways for as long as it runs there; after that, it pairs again. Listed in the plan (not seen
  in over a month).
- **A web page's address changes** unless the tunnel moves; push still arrives (VAPID moves), but
  a tap opens the old address, which says where Ducter went.
- **Cross-system browser sign-ins** (INFERRED, §2): redo is the safe default until checked live.
- **Autofill on a server** is kept in a key file, said in the plan's risks.
- **Disk space** on the new computer: the plan says the size; the receive step checks free space.
- **A passphrase carried by hand** (D621): until the two-home X25519 exchange, the person has
  to keep the passphrase somewhere safe and lose it if they lose the paper. The home is untouched
  either way; the next slice's bundle can be made again.
- **A bundle taken while the home runs is not a freeze** (D621): the Log and `devices.db` are
  consistent snapshots and every file is hashed before it is streamed, but a chat cursor or a
  settings write can land between two files. The network slice freezes first; the file slice
  still says it does not.
- **No resume across tries** (D627, D1211): inside one try a lost part is sent again; a try that ended (three minutes of
  silence, a killed sender) starts from the beginning. The old home stays held on purpose, and `--unfreeze` is the
  way back. It streams from file to file, so its size is the disk's matter.
- **A yes nobody can check** (D1210): `--other-is-gone` with the other one switched off, not gone, makes two
  homes when it comes back. Nothing on either computer can see that. It is asked in those words, never
  offered as the ordinary way, and refused whenever the other one answers.
- **The known worker's shortcut** (D627): a computer that already does tasks for the home
  could skip the code over its authenticated worker socket (move.md's choice when both ends know
  each other). This slice always uses the address and the code, which works for any computer;
  the shortcut is next.
- **A running partner turn is not counted** (D627): the wait list is tasks at work or
  queued, not the partner's own turn. Its Bridge triggers are held, and no new task starts; a
  partner turn already in flight finishes like a task's.

## 7. Verified

- `packages/cli/test/move.test.ts`: a fake Mac home (two partners, five tasks in four kinds of
  place, two routines, four devices, Telegram, Bridge and a helper, Autofill, a browser profile):
  every section and its order, the Log counted, no secret's value anywhere in the plan, `--to` a
  known worker vs a new name, Linux → Linux carrying the browser, zh and en, and every file's size
  and mtime unchanged after the plan.
- Not run on the author's real home (it would only read; the brief forbade touching `~/.ducter`).
- `packages/cli/test/move-bundle.test.ts` (D621): a fake Mac home (tasks, a Keep, a routine,
  an app, an Autofill secret, keys, a tunnel address, a browser profile) bundled and received into
  a fresh temp home: the same events in the same order, the same `readLog` projection, the same
  key files, the app and media bytes, the Keep, and an Autofill vault that opens under the new
  key (the old key file is not copied); a made passphrase shown once and absent from the file; a
  wrong passphrase, a changed byte after the header, and a target with work refused with nothing
  written; bundling a home with its Log still open leaves every file's size and mtime unchanged
  and still receives every event; zh and en words for the sign-ins, the Mem line and "no pairing
  again". Not run on the author's real home; two made-up ones went Mac to Linux and back on 2026-12-28.
- `packages/core/test/move-freeze.test.ts` (D627): a fake clock and runner: a routine due
  during the freeze does not start and starts after `unfreeze`; a new task is refused with the
  moving line and opens after; the running list names a task at work; a freeze survives a restart
  only while its sender lives.
- `packages/cli/test/move-send.test.ts` (D627, D1211): the command against a new computer's door in one process: the
  same events, projection and files arrive; a wrong code, an older Ducter and a task in the person's terminal change
  nothing; a broken line leaves the old home held and `--unfreeze` restores it.
- `packages/core/test/move-door.test.ts` (D1211): who may ask, addresses, a line that loses, repeats, changes or refuses
  parts, guesses, copies, and what goes along to the device that asked.
- `packages/core/test/move-state.test.ts` (D1211): the swap of the two folders, killed after each of its renames; every kind
  of work folder, and one nobody has heard of, there and back.
- `packages/core/test/home-moves.test.ts` (D1211): where each task is after Mac → NAS → server → Mac and away again; a
  backup on another computer and on the same one; no word of a person or an agent changed.
- `packages/cli/test/move-switch.test.ts` (D1210, D1211): two real processes; three tests in every run, five that kill
  each side at each step with `LINK_FAULTS=all`.
