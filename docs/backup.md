---
title: Backups
description: Let Ducter put a locked backup of itself in your cloud drive, on a disk, on a NAS or in your own bucket every night, and start again from one on a new computer.
order: 3.25
---

# Backups

Everything your partner knows of you lives on one computer. With backups on, losing that computer costs you a new
computer and at most a day of what you did with Ducter, as long as it could reach the place in that time.

Every night Ducter puts what is new in the place you choose. It is locked before it leaves, so nobody can read it there. The
first one takes a while, and what you do meanwhile is in the next one, though a file you change in those hours may already be in this one. After that a night is usually a few megabytes.

## Turn it on

Open Settings › **Your devices** › **Backup** (in the Mac app, Settings › **Where it runs** › **Backup**) and choose where backups should go:

- **A cloud drive whose app is on this computer**, by its name: iCloud Drive, Google Drive, Dropbox, OneDrive, Box, Nutstore
  or Synology Drive. Press it, and that is all. The drive's own app sends the backup up, so keep that app running and signed in. A drive whose app is gone isn't offered, even if its old folder is still there.
- **A disk or a NAS** that is connected, by its name.
- **Another folder.** One on this computer's own disk works too, but if you lose the computer you lose both. Ducter says so, and also when it can't tell which disk a folder is on.
- **Your own cloud storage**: a bucket at Cloudflare R2, or another that works like S3. See [Your own bucket](#your-own-bucket).

Ducter makes a folder there whose name begins with **Ducter Backup** and ends in three words of its own, such as
`Ducter Backup grand-panda-ribbon`. It touches nothing else, so two people can use one disk. Leave the folder whole: a note inside says what it is, for the
day you tidy up.

Then it shows a **passphrase**, once. **Write it down, and not only on this computer.** You need it to open the backup on a new
computer. Without it nobody can open it, Ducter included. Then press **I've written it down**. If nobody has after a week, your partner reminds you once.

On a Mac, the system may ask whether Ducter may use that folder. The question is on the screen of the Mac that Ducter runs
on, so answer it there.

### Has it reached the drive?

On a Mac, Ducter reads from the drive whether each file has gone up. **Last one** is then the last backup that is all in the cloud, and one that is still on its way stands beside it, with how many files are left.
If a backup hasn't all gone up after a day, the Backup row and its page say so. Open the drive's app and see whether it is signed in, paused or full. After seven days your partner tells you too.

**If the drive is full**, make room there. Ducter doesn't clear older backups until newer ones are up, so the folder takes more and more room meanwhile, and what is already in the cloud stays there and opens.

Some drives don't say, and on Windows and Linux Ducter can't see it. The page then says only that the backup is in the drive's folder. Look in the drive's app now and then. Ducter always keeps an early backup there too, in case none of the later ones went up.

## What is in it

What a move to another computer takes: the conversation and every task's record, your partners, settings, projects, Autos, the keys you gave
Ducter, saved sign-ins and cards, your paired devices, chat apps, and what Ducter made for you.

**Your code repositories aren't in it**, and neither is work that is only in a task's own folder. Push what matters.
Your AI agents' sign-ins stay out too: you sign in to them again on the new computer.

A folder you moved to another disk and linked back, such as your media, goes along. Other links don't, and Ducter names them.

Ducter keeps a backup for each of the last 7 days, 4 weeks and 6 months, and clears the rest by itself. So a file, a saved sign-in or a card you
**delete** stays in older backups for up to 6 months, locked. Only what Ducter had [read in your AI agents' records](#when-you-have-something-forgotten) and you have it forget leaves them sooner.

It clears only what it put there itself and no longer needs. After you start again from a backup, or move, the ones from before stay there, and so does what was in them.
The first backup in a place you change to with the same passphrase stays there too: that place may not show yet what is already in it.
If that is 100 MB or more, the Backup page says how much, under **Older backups**. To be rid of it, choose another place with a new passphrase, wait for the first backup there, and delete the old folder yourself.

Every night it also reads back a little of what is there, so that everything has been read again within a month. What went
bad is sent again from this computer. If it isn't here any more either, Ducter looks again for three days, as a drive may only be late, and then tells you what is missing.
The same goes for older backups that somebody deletes there. A file that is there but can't be read (its drive keeps it only in the cloud, or its
rights are wrong) may be perfectly good, so Ducter waits a month for it before it counts as lost, and goes on with everything else. If Ducter can't finish this reading for some days, the Backup page says so.

## What was tried

Backing up, clearing old backups and starting again from one were tried from end to end, on made-up conversations and files:

- in a folder,
- in iCloud Drive on a Mac,
- in a bucket on [MinIO](https://github.com/minio/minio), a server that works like S3 and runs on your own computer.

Not yet tried: an account at Cloudflare R2, Amazon S3 or another provider, the other cloud drives with their apps running, a real NAS, and Ducter on Windows. If you use one of those,
[open a backup](#look-into-one) after the first night and see that it's all there.

## When a night doesn't work

A laptop that was asleep or a disk in a drawer is nothing to hear about. A laptop that sleeps at night makes its backup once it is awake and the last one is a day old. Otherwise there is one every night, also when you made one by hand in the evening. Ducter tries again, and goes on where it stopped. After seven days without a backup your
partner tells you once, and says why. The Backup row says the same until it works again.

A file Ducter can't read on this computer doesn't stop the rest. The Backup page and `ducter backup` say how many and which,
and if it goes on for a week your partner tells you too. It also tells you when most of your files are suddenly gone from this
computer: older backups still have them.

If files or older backups are lost for good, the Backup row says so, and its page says which ones.

**The computer's clock is wrong?** If it says a time before your last backup, Ducter stops: it makes no backup and deletes none, as it would go by the wrong date. With your own bucket or a NAS it asks the clock there first, and goes on by itself if only the old date was wrong. Otherwise the Backup page says so. Set the clock right and it goes on. If the clock is right after all, press **Back up now**.

**Can't read where backups go?** Ducter keeps that in `backup.json` in its own folder. If that file is damaged, the Backup row says so, and nothing is backed up until you choose the place again. Backups then go to a new folder there
with a new passphrase. The ones from before stay in the old folder and open only with the passphrase you had, so keep it. That folder still takes up space, and Ducter no longer clears old backups in it. Delete it yourself once you're sure you don't need it.

## Lost the passphrase?

While Ducter still runs, choose **New passphrase**. It opens every backup in the place they go to now, and nothing is sent again. Until you say that you've written it down, the old one still
opens them too. After that it goes with the next night's backup. In a cloud drive's folder it goes on opening them until Ducter has seen the new one go up, and for about a week more. Where Ducter can't see that (Windows, Linux, a drive that doesn't say), it goes on for good, and the Backup page says so. If Ducter can't take the old one out there, the Backup page says so. That includes a "conflicted copy" of a key file that the drive's app made. Ducter only takes out a passphrase you replaced on this computer. If you came back from a backup since, or put Ducter's folder back from an older copy, both can go on opening the backups. If both the computer and the passphrase are gone, the backup can't be opened.

**Did your backups go somewhere else before?** What is in that place still opens only with the passphrase you had when they last went there. A new one can't reach it. Keep the earlier passphrase for as long as you keep those backups. The Backup page and `ducter backup` name each such place, as long as this computer can't see that it is gone. If you
take two disks in turn, keep the old passphrase until each disk has had its next backup.

**If somebody else knows the old passphrase, a new one isn't enough.** The old one can still open the backups, as above. And it doesn't shut out somebody who has it **and** an older copy of the key files, whose names begin with `key-`: their own copy, or
one from the drive's or bucket's version history. With both, and a way into the folder, they can open every backup in it, also later ones.
If that may have happened, start in a new place with a passphrase of its own: choose **Change place**, turn on **With a new passphrase**, then
choose the place. In a terminal:

```sh
ducter backup to <place> --new-passphrase
```

Backups go there once you have written the new passphrase down, and everything is sent again. The old folder still opens with the old passphrase, so delete it once
the new place has its first backup. If the Backup page still says that something is missing and that it is in the old place, do one of two things before you delete it. With the same passphrase as now, choose that place once more and press **Try again**. After a new passphrase, [open a backup there](#look-into-one) with the old one and copy out what you need.

**The backups' key isn't on this computer any more?** Nothing can be added to those backups then, and the Backup page says so. They still open with the passphrase you wrote down.
Press **Start again** (or `ducter backup to <place>`): you get a new folder and a new passphrase to write down.

Whenever the passphrase or the place is changed, your partner says so once in the conversation. If it wasn't you, you know.

## Look into one

Deleted something, or want to see how it was? On the Backup page choose **Look into a backup**, then the day. Ducter opens that backup as a folder in your home folder, on the computer it runs on: your files, and your conversation as text. Copy out what you need.
Nothing in your Ducter or in the backups changes. It is only a folder: Ducter doesn't use it, and you can delete it. Ducter's own files stay in the backup, and it says how many: saved sign-ins, cards, keys and its own lists. Keys can be among them, and they would lie there open. To get those back, [bring back the whole backup](#bring-it-back) on another computer.

A folder you have opened is yours. What you have Ducter forget after that is still in it, so delete the folder when you no longer need it.

## Bring it back

On the new computer, open Ducter and choose **The old computer is gone, I have a backup**. Choose the place, type the passphrase, and take the
latest one or an earlier one. One that is missing something says how much. If the latest one lacks entries of your conversation and tasks, and an earlier one has them all, Ducter offers
that one beside it: press **Switch to that one**. It has nothing from after its day. Every piece is checked before anything changes on that computer. If a newer one is there but can't be
read, or a file couldn't be brought back, Ducter says so. If a stretch of the conversation went bad there, everything else still comes back, and Ducter says how many entries are missing
and from when to when they were. An earlier backup may still have them.

If the passphrase opens more than one folder there, Ducter lists them by the computer each came from, and you choose. You can also choose the folder itself, whatever its name is by now.

Then Ducter asks one question: is the other one gone for good? **Only one of the two may run.** If both do, both answer your
chats, every Auto runs twice, and the two drift apart.

**The wrong day?** Until you say that the other one is gone, nothing has started. Press **Not this one. Choose again**, or in a terminal
`ducter backup restore --discard`, and take another. The backups stay as they are.

**If there was something on that computer already**, Ducter replaces nothing of it. The whole folder is put beside, and the last page says where it is and what is in it: a conversation, saved sign-ins, settings.

**If something couldn't be brought back**, files or a part of the conversation, the Backup page and `ducter backup` say what is missing, by name. If the place can give it by now, because a drive has finished fetching or a disk is whole again, press **Try again** (`ducter backup again`). Ducter reads it, and puts it in when it starts next: at once if no task is at work, otherwise when you press **Start again now**. It never does this by itself.

- **Nothing of yours is ever written over.** A file goes back to where it was if nothing is there. If something is, the one from the backup goes into a folder called **From the backup**, inside Ducter's own folder. The Backup page lists what is in there and what each one is, until you have moved or deleted it.
- **Files of yours** in there: copy out what you need. **A file of keys:** delete it once you've taken what you need. **Saved sign-ins** in there are locked, and only this Ducter can open them.
- **What you had forgotten stays forgotten**, also if you say so while this is going on.
- **If it is in a place your backups went to before**, the page names that place. Choose it again and press **Try again**. If your backups have had a new passphrase of their own since, only the one from then opens it: `ducter backup` in a terminal says how, and you copy out what you need.
- **If it couldn't be put in**, because the disk is full for example, the page says so. Make room and press **Try again** once more.

If a newer backup turns up only later, because the drive was still fetching it, the Backup page says so once. It can't be joined with what has happened since. If something is missing,
[open that one](#look-into-one) and look. It stays there: Ducter doesn't clear it.

**The same Ducter on two computers?** If one of them already goes on with these backups, the other writes nothing there and says so. It can start its own, in a folder of its own, with a new passphrase.

What happened after that backup isn't in it. The new one goes on backing up to the same place.

**You put a whole computer back from its own backup** (Time Machine, or an image of the disk), and Ducter's backups are in a cloud drive's folder? That Ducter is as old as the copy, and the drive may not show the newer backups yet. So before the next night, open **Backup**, choose **Change place** and give it a new folder for the backups that follow. Once the drive has caught up, [open the newest one](#look-into-one) in the old folder and copy out what you need. If backups go on in the old folder, newer ones you can't see yet can be lost.

## Your own bucket

Your provider gives you four things: the **address**, the **bucket**'s name, an **Access Key ID** and a **Secret Access Key**.

Most providers tell Ducter the **region** by themselves. If yours doesn't, Ducter asks for it, and your provider's page shows it.

**Keep the address and a key with your passphrase.** On a new computer you need all of them to open the backup. Your provider can make you a new key, as long as you can sign in there.

**On a computer or NAS at home**, type its address as you see it there, such as `nas.local:9000` or `192.168.1.20:9000`. Ducter tries `https` first and then `http`. Over `http` your backups are locked all the same, and the secret key itself is never sent, but others on your network can see that something is sent. An `https` address needs a certificate your computer trusts: with one the NAS made for itself, Ducter only says that it can't reach the place. Use its `http` address then.

For Cloudflare R2: make a bucket, then an API token with **Object Read & Write** for that one bucket. The address looks like
`https://<account id>.r2.cloudflarestorage.com`.

Give the key only this one bucket. It should be able to delete there: with one that can't, everything is still backed up, but nothing old is ever cleared, so it keeps growing there, and so does what it costs. The Backup page says so. To bring a backup back, a key that can only read is enough. Ducter keeps it on its own computer, never shows it again, and never gives it to a task or
an AI model.

Whoever runs the place can't read anything in it, and doesn't learn any file's name. They can see how many pieces there are, how large each is and when it came. The words you can have forgotten lie apart, so they can also count those, and see how often you had something forgotten.

**If your bucket keeps old versions**, everything Ducter clears stays in it as an old version, locked: old backups, which cost room, and words you had forgotten. Ducter can't see those. Set a rule in your provider's settings that deletes old versions after a few days, or turn versions off for this bucket.

If you want backups to survive somebody taking over the computer Ducter runs on, lock objects in the bucket for 90 days in your provider's
own settings. Leave out names that begin with `key-`, so that an old passphrase can be taken out. Ducter then clears old backups later, when the lock allows it.
What you have Ducter forget of your AI agents' records stays in the locked ones until then too.

## Google Drive or OneDrive on a server

Ducter doesn't sign in to these itself. Their terms for other companies' programs rule out backups. Two ways work:

- Run Ducter, or its backup folder, where the drive's own app runs.
- Back up to a NAS, and let the NAS's own sync send that folder on. Synology's Cloud Sync and others like it do that. Set it to upload only.

## When you have something forgotten

If you turn off **Read what they keep**, or choose **Leave this folder out**, Ducter forgets what it had told you from your AI agents' records. That leaves the backups
too, the next night. In a cloud drive's folder it takes until the drive has synced. Until then the older ones still hold it, locked.

It stays forgotten. If you later start again from a backup that is older, Ducter finds in the same place what you had it forget, and leaves that out.

If Ducter's own folder is put back as it was before, from a copy of the disk for example, what you had it forget is in it again. The Backup page says so, and from which days. Press **Forget again**, or run `ducter backup forget`.

It can take longer than a night:

- In a cloud drive's folder, what you had it forget leaves the older backups only after the drive has synced. While the drive is full or not syncing, it stays in them. Ducter tells you if that takes longer than a few days.
- On Linux and Windows, Ducter can only see the folder on this computer, not whether the drive has synced it. It takes the old words out of the folder there, and can't tell you when they have left the cloud.
- If something there is damaged or can't be read, a few nights more. If it takes longer, Ducter tells you.
- If the place is full, once there is room again. The Backup page says that it is full.
- If the note of what you had it forget goes bad there and can't be read any more, Ducter says so. If that was on another computer, have it forgotten on this one too.
- Some places list new files late. What you had forgotten then goes the first night the place shows it: with one that is three days late, up to three nights more. Ducter can't see it before that, so it can't tell you either.
- A place you no longer back up to keeps what it had, and so does a backup you opened as a folder.
- Cloud drives keep deleted files for a while, often 30 days and sometimes longer. Empty the drive's own trash if that matters. For a bucket that keeps old versions, see [Your own bucket](#your-own-bucket).

Summaries your partner made of that part of the conversation go as well, here and in the backups. What already went to your own Nowledge Mem stays there: delete it in Mem.

Nothing else you have it forget leaves them. A memory you forget is still in the conversation it came from, here and in the backups.

## From a terminal

For a server, or because you are there anyway:

```sh
ducter backup                                # how it stands, and the places this computer has
ducter backup to "Google Drive"              # or a disk's name, or a folder: ducter backup to /mnt/nas
ducter backup to https://<address> <bucket>  # asks for the key; a region, if it wants one, goes last
ducter backup now
ducter backup passphrase                     # a new one
ducter backup to /mnt/new --new-passphrase   # a new place that the old passphrase doesn't open
ducter backup open                           # the latest one as a folder to look into; an earlier one: --at 2026-12-01
ducter backup again                          # what couldn't be brought back, once more
ducter backup forget                         # what you had forgotten and is here again
ducter backup stop                           # what is there stays
```

If a new passphrase was never written down, `ducter backup` says so and ends with 1.

In a script, the key comes as two lines on standard input, never as an argument.

Start from a backup on a new computer:

```sh
ducter backup restore /mnt/nas               # the latest one; an earlier one: --at 2026-12-01
ducter backup restore --discard              # not this one after all
ducter backup open /mnt/nas                  # only to look into, and nothing starts
ducter move --other-is-gone                  # once you are sure the other one is
```

`--at` is the day on this computer's clock. With several folders there, name the one you mean: `ducter backup restore "/mnt/nas/Ducter Backup grand-panda-ribbon"`.

**In a container**, mount the folder beside Ducter's own and name it:

```yaml
    volumes:
      - ./ducter:/data
      - /mnt/nas/ducter:/backup
```

```sh
docker compose exec ducter ducter backup to /backup
```

The folder has to be writable for the user that owns `/data`. From inside a container Ducter can't tell whether `/backup` is on another disk than `/data`, and says so.
Make sure that it is: here the NAS, not a folder beside `./ducter`.

One file you carry by hand is something else, and still there: [Keep a backup file](move.md#keep-a-backup-file).
