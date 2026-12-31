# Backups to a personal cloud drive: Google Drive, Dropbox, OneDrive, WebDAV, and China's

> 2026-12-28, for D1212's sixth answer (`design/backup.md`). The author: could OpenDAL give us personal cloud drives too?
> Phase 1 already offers a drive's folder where its app runs, so this is about a Ducter on a server, a NAS or in a container, and
> people without the app. Labels: **VERIFIED** (run by us, or read in the source code, today), **DOCUMENTED** (the
> provider's own page, read today; its date where it shows one), **INFERRED** (judgment). No account was made or used, nothing
> installed. The trial ran against pretend servers of our own, never a real drive.

## Recommendation

**Build WebDAV next, with a small client of our own. Then Dropbox, when people ask. Don't build Google Drive or OneDrive
sign-in: their terms are against this use, whichever library we take.** Until then, and for those two always: their own app's
folder, or the NAS's own sync to them.

1. **Now, words only:** a NAS already sends a folder to Google Drive, OneDrive, Dropbox or Baidu by itself (Synology's Cloud Sync,
   upload only). Ducter's folder place plus one page in the user docs covers that, with no sign-in in Ducter.
2. **WebDAV:** 坚果云 / Nutstore, Nextcloud, Koofr, a Synology. No registration, no approval, no secret, no cost. One address and an app
   password; with Nextcloud only an address and a tap.
3. **Dropbox:** the one big drive whose rules fit an open-source program: a folder of its own, no secret, a code to paste that
   works from any phone. The author registers once.
4. **Not now:** Baidu (a secret we can't ship, an identity check, a review). **Not planned:** Aliyun Drive, 115, Quark.

**Main tradeoff:** the drive most people have, Google's, stays reachable only through its own app or a NAS. **The alternative:** ask Google and
Microsoft in writing first. It costs a letter; developers asking Google in public since October have had no staff answer that we found.

**OpenDAL isn't what is missing.** It moves the bytes; the sign-in, the registration and the providers' rules, which decide this, stay ours with it.
For WebDAV and Dropbox our two clients are 116 lines in all (3.7 KB), against 21 to 95 MB for each platform.

## 1. The two findings that decide it

**Google forbids it without written consent** (DOCUMENTED, Drive API Terms and the Workspace user data and developer policy, both 2026-09-03):
"The Drive API is not allowed for certain use cases without Google's express prior written consent, including … Backup of user or app content from
a developer's app or project to Drive." That is this feature, word for word, whatever scope is used. On Google's developer forum many ask how to get the consent; the
threads read show no staff answer (three threads read through a page summary, September to December 2026; a fourth didn't load).

A second rule comes on top. From **2027-02-01** a tool that "is or is driven by an AI Agent, an AI Harness or an AI model" must
use Google's own MCP servers, not the plain API (DOCUMENTED, Workspace AI Tools Addendum, 2026-12-21). Its free tier is 5,000 requests a day
for one project, all users together. Whether a nightly backup beside an agent counts is a lawyer's question; Ducter is a harness (INFERRED). A person's own
registration ("Personal mode") removes the review, not these terms (INFERRED).

**Microsoft forbids it for OneDrive** (DOCUMENTED, Microsoft APIs Terms of Use, "Last Updated: October 2025", the OneDrive section): "other than
the work files of a user or work files created on behalf of a user, you may not enable storage of system data in Microsoft
OneDrive, the systems data including (i) computer system back-up data". Known backup programs do write to OneDrive, so it isn't
visibly enforced, and one could argue a person's Log is their own work. We would be building on that argument (INFERRED).

**Dropbox's terms and developer guide name no such ban** (DOCUMENTED): not allowed are piracy and public file sharing. A privacy policy is required.

## 2. OpenDAL today (VERIFIED in its source at main, 2026-12-28, unless said)

It is healthy: pushed today, 5,590 stars, problems closed within days. The Node package is 0.50.0 (2026-12-08).

| | Works | Signs in with | In the Node package | Tested against the real thing in its CI | Notes |
|---|---|---|---|---|---|
| WebDAV | write, list, delete, rename | name and password, or a token | every platform | yes: nginx, Nextcloud, ownCloud and others | open: copy or rename can delete a folder (#10100). Its docs say 坚果云 returned one level only; whole-tree listing must be off for some servers |
| Google Drive | all; over 4 MB in resumable parts of 4 MB | refresh token, client id **and secret** | Mac, Linux; **not Windows** | yes | same names: takes the newest. Many fixes this month |
| Dropbox | all; one request a file, no upload sessions | refresh token, client id **and secret, required** | Mac, Linux; not Windows | **switched off** | the secret it insists on is the one an open-source program must not ship. Open: #10207 |
| OneDrive | all; over 4 MB by upload session | refresh token, client id, secret optional | Mac, Linux; not Windows | no test found | personal accounts only; works from the drive's root, so it needs the whole drive, not the app's folder. Its docs warn of writes reported done and then missing |
| Koofr | all | email and app password | Mac, Linux; not Windows | switched off | open since 2024: timeouts (#4398), names with emoji (#4051) |
| Aliyun Drive | all; parts from 100 KB | refresh token, id **and secret** | Mac, Linux; not Windows | switched off: limits and slowness (#5163) | |
| pCloud | all | name and password | **in no build** | no test found; #4441 says it fails its suite | |
| Baidu, 115, Quark | no service found | | | | |

- **Sign-in stays ours.** Its Dropbox page says so: "OpenDAL is a library, it cannot do the first step of OAuth2 for you." It does refresh tokens afterwards.
- **Size** (DOCUMENTED, npm registry, unpacked): Mac 76.6 MB (arm64) and 81.6 (x64), Linux 95.3 (x64) and 61.9 (arm64), 69.6 and 61.9 with musl, Windows 25.5 and 21.2.
  The Windows ones are small because the drives are left out. A build of our own with only a few services would be smaller; not measured, and it would
  mean building and carrying a native module for eight targets ourselves.

**Fairly:** its WebDAV notes on what each server really does with conditions are the best found, and worth reading while we write ours.

## 3. Signing in, provider by provider

| | Smallest access | Who holds what | On a server, the person on a phone | Review | Goes stale |
|---|---|---|---|---|---|
| **WebDAV** | the account's files, or what the app password allows | nothing of ours | type address, name, app password | none | when the person removes the password |
| **Nextcloud** | the same | nothing of ours | **open a link, tap Allow**; Ducter asks the server meanwhile, 20 minutes (login flow v2) | none | the same |
| **Dropbox** | its own folder, `Apps/<name>` | an app key, public. No secret with PKCE, which Dropbox recommends for open-source apps | **open a link, Allow, copy the code, paste it**; no address to come back to is needed | see below | refresh tokens don't expire by themselves |
| Google | `drive.file` or `drive.appdata`, both "non-sensitive": no paid security assessment | id and a secret, required for the device code | device code works, and allows exactly these two Drive scopes | name, domain, home page and privacy policy verified | 7 days while "Testing"; 6 months unused; 100 for each account and app |
| Microsoft | `Files.ReadWrite.AppFolder` (still marked "preview") | an id, no secret | device code works, 15 minutes; a personal account signs in once more | none found for personal accounts | 90 days unused |
| Baidu | `/apps/<name>` | id **and secret**, at every refresh | device code or QR works | identity, then app review with a video | 30 days, refresh for 10 years, each refresh token once |

All DOCUMENTED (the providers' pages; Google's 2026-11-19 and 2026-09-03, Microsoft's 2026-12-05 and 2025-08-06, Baidu's 2022 to 2026).
A restricted Google scope (the whole drive) would need a security assessment every year (DOCUMENTED, support.google.com/cloud/answer/13465431); one assessor lists its lowest level at $3,000 (from a search result). Nothing here needs that scope.

- **Coming back to `127.0.0.1`** works only when the browser is on Ducter's own computer. For a server and a phone it doesn't, so the
  pasted code (Dropbox), the asked-for link (Nextcloud) and the device code are the shapes that work on every kind of home (INFERRED).
- **Dropbox's review** (DOCUMENTED): a new app may link up to 500 people, but at 50 it has two weeks to be approved, or no more can link. It isn't reviewed
  before 50 unless early review is asked for with reasons. After approval the name can't be changed. "Do not instruct your users to register their own
  Dropbox application": one app key for all Ducters is what they want.
- **One Google id for all of an open-source program's users** doesn't last by itself: rclone is retiring its own in 2026 and now tells each person to make one
  (DOCUMENTED, rclone.org/drive; it gives no reason). Files made under the smaller scopes belong to the id: lose it and they can't be reached by the app again.

## 4. The pieces on each drive

`backup.md` needs four verbs, names we choose, pieces of up to 8 MB, and one list written last.

**How many files.** The heavy home (2.5 GB the first time) would make some 2,000 to 11,000 (INFERRED: about 100 stretches of the Log, and its files at either the
1.3 MB of a picture or the made-up home's mix). Then tens to hundreds a night; 20,000 to 50,000 after a year is possible. The real count is still owed (`design/todo.md`).
Every provider below takes that. The space often doesn't.

| | One piece is | Limits | Listing | Same name twice | Free space |
|---|---|---|---|---|---|
| **Dropbox** | 1 request (up to 150 MiB) | not published; for each person, not shared by all Ducters. One write at a time, else 429 with a time to wait | pages, with a cursor | replaced | 2 GB: a light home, not a heavy one |
| **坚果云 / Nutstore** | 1 request (up to 500 MB) | **600 requests in 30 minutes free, 1,500 paid; 1 GB sent a month free** | **750 at a time** | replaced (INFERRED) | by what is sent; paid from 30 GB |
| **Nextcloud, Synology** | 1 request | the server's own | whole folder at once | replaced (INFERRED) | the person's disk |
| **Koofr** | 1 request | not looked up | whole folder (INFERRED) | replaced (INFERRED) | 10 GB |
| Google | 1 request | 325,000 units a minute a person, 1,000,000 for **all Ducters together**; a write is 50, a list 100; 750 GB a day; 500,000 items a folder | pages | **both are kept**: we must look by id | 15 GB with mail and photos |
| OneDrive | 1 request (up to 250 MB) | throttled; no numbers found for personal accounts | pages (INFERRED) | replaced, unless asked otherwise | 5 GB |
| Baidu | 3 or 4 requests (parts of 4 MB for ordinary accounts) | **10 an hour until reviewed** | pages | our choice | not looked up |

DOCUMENTED except where said. Three things follow:

- **坚果云 free can't take a heavy home** (2.5 GB against 1 GB a month), and is right for a light one. Paid, 11,000 pieces are about 4 hours at its limit, or some nights. Its
  first page of 750 looks complete: **a client that doesn't ask for the rest would think pieces missing, or clear wrongly.** The next page comes as a `Link` header (VERIFIED in its
  own open-source plugin; not in its help).
- **A piece cut off half way must not look finished.** Our folder place writes a temporary name and renames. Dropbox puts a file in place whole (DOCUMENTED). WebDAV promises nothing, and the next
  night would see the name and not send it again (INFERRED). So WebDAV needs the same: send as another name, then `MOVE`. Two requests a piece, and to be proved on each real server.
- **Deleted isn't gone at once.** Dropbox keeps deleted files up to 30 days, 坚果云 old versions 1 to 3 months (DOCUMENTED). What the person has Ducter forget stays there, sealed, that much
  longer. The words by forgetting must allow for it.

**Listing right after writing.** No provider's promise was found. The design already bears it: a piece not yet listed is sent again, and clearing only touches pieces over 7 days old.

## 5. Our own clients, tried (VERIFIED, scratch code, not in git)

Both follow `PieceStore` and ran under the real `writeBackup` (`packages/core/src/backup-pieces.ts`) on Bun 1.4.4, against pretend servers with 坚果云's pages of 750, Dropbox's cursor, and refused sign-ins.

| | Lines | 3,000 files, first | Again, nothing new | 200 more, one answer in five failing | Read back |
|---|---|---|---|---|---|
| WebDAV | 63 | 3,002 writes, 3 folders, 2 lists | 6 lists, 1 write | 251 writes, 7 lists | 3,200 of 3,200 the same |
| Dropbox, refreshing without a secret | 53 | 3,002 writes, 2 lists, 1 sign-in | 3 lists, 1 write | 252 writes, 4 lists | 3,200 of 3,200 the same |

Not in those lines: the rename of §4, Nextcloud's link and Dropbox's code (some 40 each, INFERRED), tests, and what real servers do differently, which is where WebDAV's work is.

**Where OpenDAL becomes the better choice** (INFERRED). Any one of:
- a fourth or fifth kind of store people really ask for, that isn't WebDAV or S3 and whose rules allow it (SFTP, Azure, Box…): by then our clients and their real-server tests cost more than one library;
- its Node package gives each service apart, at a few MB, on Windows too, and takes a public client without a secret;
- two real WebDAV servers in a row that our client can't be made to work with and theirs can.

Behind the four verbs, that change touches one file and nobody's backup.

## 6. China

| | An open API for an app | What it asks | Why it is not first |
|---|---|---|---|
| **坚果云 / Nutstore** | WebDAV, for anyone | an app password from its web page or phone app | **it is first** |
| **Baidu Netdisk** | yes, and backing up an app's data to the user's drive is a use it names | identity check (a Chinese ID card, at once; a company 1 to 3 days), one app for a person; review with a video, test account and reasons for each API. "Personal use" needs no review, for 10 people | the secret is needed at every refresh: ship it, or run a server of ours that every Ducter asks. Both are against how Ducter is built. Through a NAS's own sync it works today |
| **Aliyun Drive** | yes | a use review of about 7 working days, with ICP filing details and a DingTalk contact, and a face check | without a secret the sign-in lasts **30 days and can't be renewed**; OpenDAL needs the secret |
| **115** | yes, device code with PKCE | ID card photos held in hand; 7 working days, then 7 more for the app | limits exist and aren't published; a sign-in ends after a year |
| **Quark** | no official one found (its address answers 404) | | nothing to build on |

DOCUMENTED: Baidu (2022-03 to 2026-11), Aliyun Drive (2024-01 to 2024-12), 115 (2025-04 to 2025-05), 坚果云's help and price pages. 123 Pan: page empty to us, not judged.

## 7. Through OOMOL's accounts?

**No.** (VERIFIED in the public OpenConnector source; OOMOL's hosted limits weren't found.)

- **It asks for the whole drive.** Its Google Drive connection takes the full `drive` scope; ours would need one folder. A backup shouldn't be why someone hands that over.
- **The bytes go the long way:** each piece as Base64 inside a JSON call (a third larger), through OOMOL's servers when hosted. They are sealed, so not readable; but one more party sees when and how much, and its limits and
  outages become ours. Self-hosted, files in transit are held up to 24 hours and 100 MB by default.
- **Google's terms are the same** through any door.
- **It fails at the moment it is for.** On a new computer, the person would have to bring back OOMOL before they can bring back Ducter.
- Ducter treats every write there as something that waits for a Go. A nightly job would need a hole in that rule.

Good for what it is: the partner reading a file when asked.

## 8. How it starts, on each kind of home

One list under **云存储 / Cloud storage**, by names people know. Never "WebDAV" first: it stands last, for those who look for it.

| Home | Steps |
|---|---|
| Mac or PC with the drive's app | tap the drive's name. Nothing to sign in (phase 1) |
| NAS | choose a folder; the NAS's own sync sends it on. One page in the docs |
| Server, 坚果云 or Koofr | tap the name (the address is known) → **打开它的页面 / Open its page** for an app password → email and that password |
| Server, Nextcloud | type the address → open the link on any phone → allow. Done; nothing to paste |
| Server, Dropbox | tap → Dropbox's page opens on the phone in hand → allow → copy the code → paste |
| Server with none of these | a bucket. R2 is free to 10 GB, five times Dropbox |

Each ends the same way: Ducter writes, reads and deletes one small file before it says it works. Dropbox also has its own program for Linux with a command line
(DOCUMENTED, its help): on a server where it runs, phase 1's folder already works.

**Who gains** (INFERRED, evidence is thin): people with a server or NAS and no wish for a bucket. No one but the author has asked yet.

## 9. What the author would register, once

| | Where | What it takes | Wait | Cost |
|---|---|---|---|---|
| WebDAV | nowhere | nothing | none | none |
| **Dropbox** | Developer Console: a scoped app, "App folder", public clients on, an icon | a privacy policy page on ducter.ai; a name that stays | none to 50 people; then a review inside two weeks. Its length isn't stated | no fee found |
| Google, if ever | Google's forum or an account team, for the written consent, **before** any code | then the consent page, domain and privacy policy | unknown; no route found | none found for these scopes |
| Microsoft, if ever | Entra: an app for personal accounts | an Azure account with a subscription (free to open) | none found | none found |

## 10. Risks

- **A drive isn't a store.** People tidy drives; a sealed folder of strange names invites deleting. A missing piece is sent again the next night, and the folder should hold a short plain note saying what it is.
- **Terms and limits change**: Google brought new quotas in May and new AI terms in November and December. Only offer what a provider's page allows today, and keep the folder and the bucket first.
- **Dropbox freezes at 50** if the review fails: those linked stay, new ones can't. Ask for early review once it is built.
- **坚果云 free fills** in the first days of a larger home. Say it before the first send, from the size Ducter already knows.
- **An app password opens more than our folder** in most WebDAV servers. It lives in `keys.env` like a bucket's key, never shown, never given to a task.
- Nothing here was tried on a real drive.

**Beside this question:** Google's rule of 2027-02-01 may also reach mail and calendar read through a connector on the plain API. Whose duty that is (OOMOL's, ours) wants
a look in January.

## 11. Questions, with defaults

1. **WebDAV next, by our own client, after phase 1 is out?** *Default: yes, 坚果云, Nextcloud, Koofr and "another address".*
2. **Dropbox after it, or wait for the first person who asks?** *Default: wait; register the app when it is built.*
3. **Leave out Google Drive and OneDrive sign-in, and say why in the docs with the app's folder and the NAS as the way?** *Default: yes. No letter to Google or Microsoft for now.*
4. **One real account each on 坚果云 (free) and a Nextcloud for the live check, yours or a new one?** *Default: made by you when it is built; nothing before.*

## Not known

- What real WebDAV servers do with a cut-off upload, with `MOVE`, and with a folder of 20,000 names.
- The heavy home's real number of files.
- Dropbox's real rate and how long its review takes; OOMOL's hosted limits; whether Google has ever given the consent to a small developer.

## Implications for Ducter

1. **The third store is WebDAV, not OpenDAL**: about 63 lines behind the same four verbs, plus a rename and following the next page of a list.
2. **Google Drive and OneDrive are reached by their own app's folder, or a NAS's sync, never by our sign-in**, until their terms change or they say yes in writing.
3. **Dropbox is possible and clean** (own folder, no secret, a pasted code), at the price of one registration and a review at 50 people.
4. `backup.md`'s "OpenDAL can be the third one" becomes: when a kind of store past these is really asked for (§5's line).
5. A store must never show a piece that isn't whole. That is a rule for every store, and belongs in the store's own tests.
6. Forgetting: the drive may keep deleted pieces for weeks. The words must say so.

## Sources

Read 2026-12-28. **Google:** developers.google.com/workspace/drive/api/terms, …/api/guides/limits (2026-12-12), …/guides/api-specific-auth, …/guides/folder, /workspace/workspace-api-user-data-developer-policy,
/workspace/guides/quota-usage-tiers, /identity/protocols/oauth2 and …/limited-input-device; workspace.google.com/terms/ai-tools; support.google.com/cloud/answer/13464321, 13464323, 15549945; discuss.google.dev threads 397019, 409360 and "Official route for prior
written consent". **Microsoft:** learn.microsoft.com/legal/microsoft-apis/terms-of-use, /graph/onedrive-sharepoint-appfolder, /graph/api/driveitem-put-content, /entra/identity-platform/v2-oauth2-device-code and refresh-tokens; support.microsoft.com storage FAQs.
**Dropbox:** docs.dropboxapi.com oauth, developer-guide, performance, files/upload; dropbox.com/developers/reference/tos, /basic; dropbox.tech (offline access, from a search result); help.dropbox.com (Linux commands, deleted files).
**WebDAV:** help.jianguoyun.com/?p=2064, jianguoyun.com/s/pricing, github.com/nutstore/obsidian-nutstore-sync; docs.nextcloud.com LoginFlow; koofr.eu help and pricing; synology.com DSM 7.4 Cloud Sync specification.
**China:** pan.baidu.com/union/doc; yuque.com/aliyundrive/zpfszx; yuque.com/115yun/open. **Code:** github.com/apache/opendal, github.com/oomol-lab/open-connector; registry.npmjs.org/@opendal; rclone.org/drive.
