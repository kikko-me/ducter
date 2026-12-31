# Backups

> 2026-12-28 · **Agreed by the author with all five defaults, and the drives decided (D1212); the contract with the place rewritten (D1256).** Phase 1's engine, doors and command line are built and
> tested on made-up data ("As built" below); its screens for the web, the phone and the Mac app too. Tried on a real MinIO and a real iCloud Drive, not yet on a provider's bucket, another drive, a NAS, Windows or a real home. Evidence, prices and
> measurements: [research/335](../research/335-off-site-backups.md), and for the drives [research/336](../research/336-backups-to-personal-drives.md). Restoring is the arrival of [box.md](box.md) and the
> switch-over of [move.md](move.md) §5a, not a second way in. Labels: **VERIFIED**, **DOCUMENTED**, **INFERRED**.

**Recommendation.** Every night Ducter sends what is new, in locked pieces, to one place the person chose: a folder (a disk,
a NAS, a folder that syncs) or their own bucket (Cloudflare R2 or another that speaks S3). One engine for both.
A made-up day costs 1 to 3 MB instead of a full copy, and the heavy home stays free on R2 for over four months (INFERRED).
**Its main cost:** the engine knows how the Log is stored, so a change to the `events` table is a change here too, and search is
made again when it comes back (about 90 s for a file of 3.4 GB, VERIFIED on made-up words). **The alternative:** today's one file, weekly. It
is nearly built, and right for a few hundred MB; for the heavy home it is 5.5 GB up the line and on the disk each time.

## Who, what they feel, how it starts

- **The heavy developer.** Months of work and every Auto live on one server. *Before:* a script of their own that copies a
  live database, or nothing, and a small dread. *After:* 放心: it's in my bucket, nobody can read it there, and I know the time of
  the last one. They have a bucket, and paste four things once.
- **An ordinary person**, on a Mac or a NAS, who has never heard of a bucket. *Before:* they don't think of it until the laptop
  is lost, and then it's everything the partner knew of them. *After:* they chose a folder once. No account, no key, no word to learn.
- **A fresh user** meets nothing. There is nothing worth keeping yet, and an empty Ducter that talks of disaster is no welcome.

**How it starts.** One row in Settings › 在哪儿运行 / Where it runs, saying Off. The partner may offer it once, in a quiet moment,
after two weeks with real work in them; a no is a no. Zero concepts: the first question is *where*, and the first answer is a folder.

**The five:** easy, one choice and one passphrase; smooth, it works at night and Ducter never stutters; delightful, one calm row,
no dashboard; trustworthy, locked before it leaves and quiet only while it's true; a surprise, the new computer that says
**我回来了 / I'm back**.

## What the person sees

One row. No history, sizes or progress there. The web, the phone and the Mac app are built with these words (`apps/web/src/i18n-backup.ts`
holds all of them, every reason included; `apps/desktop/internal/i18n/backup.go` is held equal to it).

| Where | 中文 | English |
|---|---|---|
| The row, its value | **备份** · 没有开。开了以后，每天夜里存一份到你选的地方。 / 昨晚 3:12 / 正在传第一份 | **Backup** · Off. Turn it on, and I keep a copy every night in a place you choose. / Last night, 3:12 / Sending the first one |
| A place this computer has | its own name · 会同步到云端 / 移动硬盘 / 在你的网络里, the account when there are two | its own name · Syncs to the cloud / External disk / On your network |
| Opened, off | **备份放哪儿？** | **Where should backups go?** |
| A folder | **一个文件夹** · 移动硬盘、NAS，或会同步到云端的文件夹。 | **A folder** · An external disk, a NAS, or a folder that syncs to the cloud. |
| A bucket | **自己的云存储** · Cloudflare R2，或别的兼容 S3 的。 | **Your own cloud storage** · Cloudflare R2, or another that works like S3. |
| Over them | 每天夜里，我把新的内容锁好再送过去，放在那里谁也看不了。 | Every night I lock what's new and send it there. Nobody can read it. |
| Under them, and folded once it's on | **备份里有** · 我们的对话、每个任务的记录、设置、Auto，还有你存在我这里的密码和卡。 **备份里没有** · 你的代码仓库，还有没提交的改动。登录也不在里面，换了电脑要重新登录。 | **What's in a backup** · Our conversation, every task's record, settings, Autos, and the passwords and cards you keep with me. **What isn't** · Your code repositories, and changes you haven't committed. Sign-ins aren't either: on a new computer you sign in again. |
| A folder on this computer | 这个文件夹就在 {computer} 上。电脑丢了，备份也没了。 | This folder is on {computer} itself. If you lose the computer, you lose the backup too. |
| The bucket's fields | **地址** · **存储桶** · **Access Key ID** · **Secret Access Key** | **Address** · **Bucket** · **Access Key ID** · **Secret Access Key** |
| Its help | 在它那边建一把只能进这一个存储桶的钥匙，把这四样贴过来。 | Over there, make a key that opens this one bucket only. Then paste these four here. |
| Passphrase | **抄下这个口令** · 换新电脑时，要用它打开备份。 · **电脑和口令要是都丢了，谁也打不开，我也不行。** | **Write down this passphrase** · You'll need it to open the backup on a new computer. · **If the computer and the passphrase are both lost, nobody can open it, me included.** |
| Its button | **抄好了** | **I've written it down** |
| Opened, on | 每天夜里备份，只传新的。 · {place} · **上一次** {time} | Every night, only what's new. · {place} · **Last one** {time} |
| Its actions | **现在备份** · **换一个口令** · **换个地方** · **停止备份** | **Back up now** · **New passphrase** · **Change place** · **Stop backing up** |
| Asked before a new passphrase, and over the new one, where backups never went anywhere else | 以后所有备份都用新的打开。你抄好之前，旧的还能用。 | The new one will open every backup. Until you've written it down, the old one still does. |
| The same, where they did (a place, or a folder left behind by a damaged `backup.json`). One with the name of the place there is now is called by its folder: {place} 的「{folder}」 / “{folder}” in {place} | 现在放到 {place} 的备份，以后都用新的打开。你抄好之前，旧的还能用。 · **{former} 里以前的备份，还是只能用那时的口令打开，别扔掉它。** (its own paragraph; on the page it stands last under the passphrase, as strong as the line on losing both) | The new one will open the backups that go to {place} now. Until you've written it down, the old one still does. · **Older backups in {former} still open only with the passphrase you had then, so keep it.** |
| Over the places, when one is changed, in place of the line above | {was} 里的会留着，用你现在的口令打开。以后换了口令，那里的还是只认现在这个，别扔掉它。 | What's in {was} stays, and opens with the passphrase you have now. If you make a new one later, it won't open those, so keep this one. |
| On the page, folded, once there is such a place | **以前的备份** · 以前备份到过 {former}。那里的只能用那时的口令打开。它们一直占着地方，我不会再清理。确定不要了，就自己把那里的删掉。 Its folder. | **Older backups** · Backups went to {former} before. Those open only with the passphrase you had then. They still take up room, and I no longer clear old ones there. If you're sure you don't need them, delete them yourself. Its folder. |
| There as well, once 100 MB or more in {place} belong to no backup of this home's own | {place} 里有 {size} 是更早的备份留下的。我看不出还用不用得上，就不动它。 | In {place}, {size} is left from earlier backups. I can't tell if any of it is still needed, so I leave it alone. |
| The same, in a drive's folder: in place of the second sentence | 你抄好以后，旧的大约还能用一个星期。 | After you've written it down, the old one still works for about a week. |
| The old one can't be taken out there | 旧口令的钥匙文件还在，所以旧口令还能打开备份 | The old passphrase's key file is still there, so it still opens the backups |
| The key here is gone | 备份的钥匙不在这台电脑上了 · {place} 里的都还在，用你抄下的口令能打开。这里可以重新开始，用新的口令。 · **重新开始** | The backups' key is no longer on this computer · What's in {place} is still there and opens with the passphrase you wrote down. You can start again here, with a new one. · **Start again** |
| The key here can't be read just now | 读不了这台电脑上备份的钥匙 · 什么都没动。 | Can't read the backups' key on this computer · Nothing was changed. |
| Nobody can tell which disk it is on (a container) | 我看不出这个文件夹和 Ducter 自己的数据是不是在同一块硬盘上。 | I can't tell whether this folder is on another disk than Ducter's own data. |
| Here, but as it was before | 有 {n} 个文件不是最后的样子 · each with its date, or 几个不同时刻拼起来的 | {n} files aren't as they last were · parts from different moments |
| It is in a place backups went to before | 有些在 {place}，备份以前放在那里。再选那里放备份，我就能去找。 | Some of it is in {place}, where backups went before. Choose that place again and I can look there. |
| It is in backups made with another key: choosing the place again wouldn't help | 有些在 {place} 以前的备份里，要用当时的口令才能打开。在终端里输入 ducter backup，它会告诉你怎么打开。 | Some of it is in {place}, in backups that open only with the passphrase from then. Type ducter backup in a terminal, and it says how to open one. |
| Found, and this computer couldn't take it | 在 {place} 里找到过，但这台电脑没能把它们放回来，可能是硬盘满了。腾出地方再试一次。 | I found some in {place}, but couldn't put it in here: this computer's disk may be full. Make room, then try again. |
| Try again found it, and something of its name was here already | 后来又回来了 {n} 个文件 · 这里已经有的我不动，所以来的放进了 Ducter 文件夹里的 From the backup。 · each with its day, and what it is: keys, saved sign-ins (locked), one of Ducter's own lists | {n} more files came back later · What was here already stays, so what came is in From the backup, in Ducter's folder. · the same |
| The record of what is missing is damaged, and so is its copy | said on the page and in `ducter backup`; never "everything came along" | the same |
| Try again found something | 找到了 {n} 样，等我重新启动就放回来 · 现在重新启动的话，正在做的任务会先停一下。 · **现在重新启动** (without a word when nothing is at work) | Found {n} of them. They go back in when I start again · If I start again now, tasks at work pause for it. · **Start again now** |
| Try again found nothing | 刚刚又去 {place} 找过，还是读不出来。 | I just looked in {place} once more, and they still can't be read. |
| Forgotten once, and in this home again: said aloud, by the days it was said on, never the words | 你让我忘掉的 AI 记录内容，这里又有了 {n} 条 · 是{day}的。Ducter 的文件夹回到了以前的样子，它们就跟着回来了。备份里没有。 · **再忘一次** | {n} things you had me forget of your agents' records are here again · From {day}. Ducter's folder was put back as it was before, and that came with it. The backups don't have it. · **Forget again** |
| The clock here can't be right (the row: 电脑的时间不对，先停了 / Stopped: the computer's clock is wrong) | {computer} 的时间不对 · 我先停下了备份，免得按错的日期删东西。把时间调对，我就接着来。时间没错的话，点「现在备份」。 | The clock on {computer} is wrong · I've stopped backing up, so that nothing is deleted by a wrong date. Set it right and I go on. If it is right after all, press Back up now. |
| More key files than anybody has, and none of those tried opens | {place} 里的钥匙文件太多了 · 我试过的里面，这个口令一个都没打开。文件夹改过名的话，改回原来的名字再试一次。 | There are too many key files in {place} · This passphrase opened none of those I tried. If the folder was renamed, give it back its old name, then try again. |
| A bucket's passphrase page, one line more | 在新电脑上打开它，还要用到这个存储桶的地址和钥匙，跟口令一起存好。 | On a new computer you'll need this bucket's address and key as well. Keep them with it. |
| What a computer held before a Ducter came to it | 我来之前这里就有的，都另外收着 · 有原来的对话、存好的登录和卡，还有设置。需要什么，到这个文件夹里拿： | What was here before me is kept · That is the conversation, saved sign-ins and cards and settings. Take what you need from this folder: |
| Where backups go can't be read here | 备份放在哪里，读不出来了 · Ducter 的文件夹里 backup.json 坏了，所以现在没有在备份。已经备份的都还在。重新选一次地方就会接着备份，会有一个新口令。以前的还是用原来的口令打开，别扔掉它。 | Can't read where backups go · backup.json in Ducter's folder is damaged, so nothing is being backed up. What was backed up is still there. Choose the place again and backups go on, with a new passphrase. The earlier ones still open only with the one you have, so keep it. |
| One of them, to look into | **看看以前的样子** · 把一份备份打开成文件夹，找回一个文件也行。 | **Look into a backup** · Open one as a folder, to find something or get a file back. |
| It is open | {time} 的备份打开了 · its folder · 需要什么就拷出来。它只是给你看的，我不用它，看完可以删掉。 | The backup of {time} is open · its folder · Copy out what you need. It is only to look into: I don't use it, and you can delete it. |
| What stays shut of it | Ducter 自己的 {n} 个文件没有放进来 · 里面可能有钥匙或登录，所以它们只留在备份里。 | {n} of Ducter's own files stay in the backup · Keys and sign-ins can be among them, so they aren't laid open. |
| Under the question, for a leak | 旧口令被别人知道了，换一个不够：用「换个地方」，再选「换一个新口令」。 | If someone else knows the old one, this isn't enough: use Change place, with a new passphrase. |
| A switch under the places when one is changed, off by itself | **换一个新口令** · 有别人知道旧口令时才用换。会从头传一遍。 | **With a new passphrase** · Worth it if someone else knows the old one. Everything is sent again. |
| The new place's own passphrase | **抄下新的口令** · {place} 可以用了，它有自己的新口令。抄好以后，备份就放到那里。在那之前，备份还是放在 {was}。 · {was} 里的，还是只能用旧口令打开，别扔掉它。旧口令被别人知道了，就把那里的删掉。 · **不放这里了** | **Write down the new passphrase** · {place} works, and has a new passphrase of its own. Once you've written it down, backups go there. Until then, backups stay in {was}. · What's in {was} still opens only with the old passphrase, so keep it. If someone else knows it, delete what's there. · **Not this place** |
| Written down, of one that nobody was shown | 这个口令还没给你看过 · 换一个新的，就会显示出来，你再抄。 | You haven't been shown this one yet · Make a new one. It's shown here, and you write it down. |
| Didn't read back right last time, a quiet line | 有 {n} 样上次读回来不对 · 可能只是还没传到 {place}。每天夜里我会再看一次。 | {n} things didn't read back right last time · They may still be on their way to {place}. I look again every night. |
| After the partner says it has forgotten the agents' records, where backups work | 备份里的，今晚也会去掉。 A drive adds: 网盘自己还会把删掉的文件留一阵。 | Tonight it leaves the backups too. A drive adds: The cloud drive itself keeps deleted files a while longer. |
| Several folders the passphrase opens | 这个口令能打开这里的 {n} 处备份。要哪一处的？ Each by its computer, its last one, and the folder where one computer has two | This passphrase opens {n} sets of backups here. Which one? |
| What a move couldn't bring | 有 {n} 个文件没能一起过来 · 还在原来的电脑上。其余的都过来了，也都核对过了。 | {n} files couldn't come along · Still on the old computer. Everything else is here, and checked. |
| Still not here after coming back or moving: a quiet line on the Backup page until it is | 这里还少 {n} 个文件 · 恢复或者搬过来的时候没能带上。要是 {place} 里现在读得出来了，点「再试一次」就能带回来。 · **再试一次** Entries: 有 {n} 条对话和任务记录没能回来 | {n} files are still missing here · They couldn't be brought here. If {place} can give them by now, Try again brings them back. · **Try again** Entries: {n} entries of your conversation and tasks couldn't come back |
| A newer backup turned up only after coming back | 出现了一份更新的备份 · {place} 里有一份 {time} 的，我恢复时用的是 {of} 那份。这里要是少了什么，可以把那份打开成文件夹看看。它会一直留着，我不清理。 | A newer backup has turned up · In {place} there's one from {time}. I came back from the one of {of}. If something is missing here, open that one as a folder and look. It stays there: I won't clear it. |
| Under a drive's card, while its app sends it, or before anybody looked | 已放进 {computer} 上的 {place} 文件夹，由 {place} 自己传上去。（第一份还没好时：会放进…） | It's in the {place} folder on {computer}. {place}'s own app sends it up from there. (Before the first one is made: It goes into…) |
| Under a drive's card, once all of it left | 已经传到 {place} 了。 | It has all gone up to {place}. |
| Under a drive's card, where nobody can see it | 已放进 {computer} 上的 {place} 文件夹。有没有传到 {place}，我在这里看不到。 | It's in the {place} folder on {computer}. Whether it has gone up to {place}, I can't see from here. |
| Under **上一次 / Last one**, which is the last that all left, when a newer one is still here | {time} 那份还在传，剩 {n} 个文件 | The one from {time} is still going up, files left: {n} |
| A day later, in the card, as a night that failed is said | 备份还没全传到 {place} · 打开 {place}，看看登录了没有，是不是暂停了或者满了。 · 还剩 {n} 个文件没传上去 · 从{time}起没有全传上去过。 | Not all of the backup has gone up to {place} · Open {place} and see whether it's signed in, paused or full. · Files still to go up: {n} · Not all of it has been up there since {time}. |
| A region, asked only when the store wants one and doesn't say which | **区域** · 存储桶 {bucket} 在另一个区域。它没说是哪一个。在它那边的页面上能看到，填在这里。 | **Region** · The bucket {bucket} is in another region. It doesn't say which. Your provider's page shows it: enter it here. |
| A file here it can't read: a quiet line, never a failure | 有 {n} 样没能备份 · 我在 {computer} 上读不了，备份里没有，或者还是以前的样子。能读了，下一份就有。 | {n} things couldn't be backed up · I can't read them on {computer}, so the backup has them as they were before, or not at all. Once I can, the next one has them. |
| Files lost for good: said like a loss | 旧的备份里少了 {n} 个文件 · 它们在 {place} 里坏了，读不出来了。其余的都好。再有坏的，就换个地方放。 | Older backups are missing {n} files · They went bad in {place} and can't be read there any more. Everything else is fine. If more goes bad, choose another place. |
| Backups that are gone, or not whole, for good | 有 {n} 份旧的备份回不来，或者回不全 · 它们已经不在 {place}，或者在那里坏了一部分，补不回来。其余的都好。 | {n} older backups are gone or not whole · They are no longer in {place}, or something in them went bad there, and can't be made again. The others are fine. |
| Something forgotten of the agents' records that is still there | 让我忘掉的 AI 记录内容，还留在旧的备份里 · and what to look at: a lock and the key's rights on a bucket, whether a drive still syncs, locked files elsewhere | What you had me forget of your agents' records is still in older backups |
| A note of something forgotten that nobody can read any more, for a month | 有一条“忘掉”的记录，我读不了了 · 它在 {place} 里坏了，查不出忘的是什么。要是你在别的电脑上让我忘掉过 AI 记录里的内容，在这台上再忘一次。 | I can't read one note of something you had me forget · It went bad in {place}, so I can't tell what it was about. If you had me forget any of your agents' records on another computer, have me forget it on this one too. |
| Which ones, behind one tap | **看看是哪些** · the first few names or dates, 还有 {n} 样 | **See which** · and {n} more |
| The row, after a real loss only | 昨晚 3:12 · 有旧备份坏了 | Last night, 3:12 · Some older ones are damaged |
| Under Stop | 已经在 {place} 的会留着。 | What's in {place} stays there. |
| Stopping, asked in the row under its title | 以后不再备份。已经在 {place} 的会留着。 | No more backups. What's in {place} stays there. |
| Seven days without one, said once by the partner | 已经 7 天没备份成了：{why}。 | I haven't managed a backup for 7 days: {why}. |
| {why} | 连不上 {place} · 找不到 {place} · 那块硬盘没接上 · {place} 不认这把钥匙了 · {place} 这个存储桶不在了 · {place} 满了 · 这台电脑的时间不对，{place} 不收 · 这台电脑不让我进 {place} · {place} 里的备份，现在由另一台电脑上的 Ducter 接着做 · {place} 里有更新版本的 Ducter 做的备份，要先更新 · 这台电脑的硬盘满了 · 备份时出了错 | I can't reach {place} · I can't find {place} · the disk isn't plugged in · {place} no longer takes the key · the bucket {place} isn't there any more · {place} is full · this computer's clock is wrong, so {place} refuses it · this computer doesn't let me into {place} · Ducter on another computer goes on with the backups in {place} now · {place} has backups made by a newer Ducter, so this one has to be updated first · this computer's disk is full · something went wrong while making it |
| This Ducter goes on there from another computer, when choosing and when found in the night | 另一台电脑上的 Ducter 在接着做这里的备份 · 它们不会动。这里可以用新的口令，另外放一份。 · **另外放一份** | Ducter on another computer goes on with these backups · I won't touch them. This one can start its own, with a new passphrase. · **Start its own** |
| Where something is forgotten, with backups on | 备份里的今晚也会去掉。网盘自己还会把删掉的文件留一阵。 | Tonight it leaves the backups too. A cloud drive keeps deleted files for a while longer. |

**When it speaks.** Never that a backup went well. Never at the first failure: a laptop shut for a weekend or a disk in a drawer is
life. Seven days with no backup while Ducter was running for some of each: once, in the conversation, with the one
thing to do. The row says the same until it works again. It isn't a card: nothing waits on it.

## Bringing it back

The arrival page's second choice, 把我的 Ducter 搬到这里 / Bring my Ducter here, already takes a backup file. It gains one line under the two
choices, **原来的电脑不在了，我有备份 / The old computer is gone, I have a backup**: the place, the passphrase, then **最近一份：{time} / The latest one: {time}** with **用更早的 / Use an earlier one** folded.
What is missing is said before anything is chosen and again after: **少 {n} 个文件 / {n} files missing** beside its size; a newer one that can't be read
(**有一份更新的，但读不出来 / There's a newer one, but it can't be read**, about when, and for a drive to let it finish downloading), under which the first one is **读得出来的最近一份 / The
latest that can be read**; and with the one question, **有 {n} 个文件没能带回来 / {n} files couldn't be brought back**, by name on demand.

**Missing entries are said the same way**, on the web, the phone, the Mac and in the terminal. The latest one stays the one offered, as an older one costs every day since; under its **少 {n} 条记录 / {n} entries missing** stands
which one has them all and what that one lacks instead (everything after it), and **换成那一份 / Switch to that one** puts it on the card, with **换回最近一份 / Back to the latest one** as the way back. It is offered only when it lacks no entry and no more files than
the latest; else the list says each day's own. Afterwards, with the one question, on the last page and on the Backup page until it is back: how many, and from when to when. Several stretches are their sum, each behind **看看是哪些 / See which**; without dates, only how many.
The two moments are those of the entries just before and after the hole.

**No screen says that everything came along unless the home's own record says so** (`left-out.json`, `Left` in `backup.ts`). The arrival's pages, the Backup page and `ducter backup` all
show that one record, on the web, the phone, the Mac and in the terminal; nothing is remembered by a page. With files or entries missing, or with no record at all, the last page says how many entries are here and what isn't.

From there it's D1210 and D1211 as they are: the pieces are read into `<folder>.incoming` beside a Ducter that goes on running; every
piece, the numbers without a hole, the count and the last entry are checked; the one question is asked (will the other one
ever run again?); one rename lets it in. Search is made before that, not after. A place that is lost half way is asked again
for what is missing. The new one goes on backing up to the same place.

The date is shown because it is also the guard: a store that hides the newest backups can only offer an older, honest one, and the
person sees how old.

**Bringing it back is for an empty home, and whole.** Nothing is ever merged into a home somebody lives in. For everything else there is the second verb: **看看以前的样子 / Look into a backup** opens one into a folder of its own (`Ducter backup 2026-12-28 03.12`, in the person's own folder; `openBackup`):
`Files/`, `Log.sqlite` (the entries, and none of the Log's small tables), and the conversation as text, each partner's words under their own name. It is read only for the place: nothing is written there, no writer's name is taken, and it never becomes "the other Ducter". The folder is no home and nothing starts from it. **It lays open only what is known to be the person's own**: one place says of every file in the home what it is (`whatIs`, `move-state.ts`), and pictures, files, reports, apps and Autos are that. Keys, sign-ins, Ducter's own lists (a chat app's token is in one of them) and *a file nobody has answered for* stay shut in the backup, and how many is said. A test reads the code for every name it writes in the home, and fails for one without an answer. It gets one deleted
file back, and it is what every sentence says that used to say "bring it back on another computer and look there". `ducter backup open` does the same, from another computer with the place and the passphrase.

## What is in it

What a move carries (`NOT_CARRIED`, `move-state.ts`), by the same code, and no second list: the Log, media, evidence, partners,
settings, keys, saved sign-ins (opened, then locked again as a bundle does), devices, chat apps. **Not** code in repositories,
working copies, the agents' own sign-ins and session files, or browser profiles: some 50 GB on the heavy home, most of it
on GitHub or made again. A file somebody put loose in the home goes along like any other: only what Ducter itself writes and throws away again (its running log, its locks, half-written files; `isTransient`) stays, by its own names, never by an ending alone. **Work that is only in a working copy isn't in a backup**, and the screen says so where backups are turned on:
**你的代码仓库不在里面。/ Your code repositories aren't in it.** (Question 3.)

## How it works

```
Ducter Backup grand-panda-ribbon/       this key's folder (in a bucket: ducter-backup-grand-panda-ribbon/)
  key-<id>-<n>-<lock>-1.json, -2.json   the backup's own key, locked with one passphrase: two copies
  place-<mark>                          this very folder, wherever it is plugged in
  f/<entry>/<after>-<name>              the words of one entry that can be forgotten, apart from the Log's pieces
  f/000…/<name>                         one time something was forgotten: what it holds for. Never taken back
  p/<ab>/<name>                         a piece: a stretch of the Log, or up to 8 MB of a file; in folders by its first
                                        two letters, as a FAT32 disk takes some ten thousand such names in one
  m/<number>-<writer>                   one backup: the pieces it is made of. Written last
  README.txt                            for whoever tidies up: what this folder is, in both languages
```

### The contract with the place

Four rules. Most of what could go wrong before came from guessing what somebody else's files mean, writing over the one file that opens everything, and judging which old backup may still be needed. None of that is left to judge.

**1. One folder for each key.** Its name has the key's id in three words, as our working copies' names do. The id inside decides, not the name: a renamed or copied folder is known by the names of its key files. Of two that somebody made by copying, the one with the newest backup is the one. A Ducter looks
into its own folder and writes only there. Another's is never opened, counted or judged; an error on one isn't ours. To bring a backup back, the folders are listed and the passphrase is tried on each; one that can't be opened or listed is skipped,
and mentioned only when none opens. Two people on one disk have two folders and never meet. Only a copy of the same home shares a folder, so "another computer goes on here" (below) stays. **A new key is a new folder**, so a try at a new place that is given up
leaves one behind: the next night, or the next try, takes away what it had put there.

**2. A key file is added, never written over.** One lock in each file, with a checksum, the key's id and the lock's own tag in the name, and two copies of it. A copy that is empty, cut short or can't be read is no copy, whatever else is or isn't in the place: another is put beside it. A place that takes them and gives nothing back gets two at most each time it is tried, and that night failed. **A night is good only
when it has read back a key file that opens with the passphrase the person has**; else it is a failed night with its reason. An old passphrase's files go only after the new one's have read back. **What a file is, is what is in it:** any `key*` file whose lock is this key's is that passphrase's, whatever its name (a drive's "conflicted copy" opens the place just as well). It is retired with it, and while one can't be taken out the page says so. Every replaced one is remembered for good (`Ways.retired`): there is no limit after which an old one would stay.

**3. A home deletes from a place only what its own record says it wrote there, and what it has since proven unneeded by reading back. What it doesn't know, it never deletes.** The one other ground is the person's own word: *forget this*, and *I have written down the new passphrase*. Everything else in the folder stays for good: what is from before a restore or a move, what the other one that goes on wrote, what can't be read, what no list names. No file's time is proof of anything: a drive's app keeps old times and may bring the pieces before their list. What this home came back without stays too, as its record names those pieces. Nothing is deleted for being damaged, and no list or piece is ever written again.

***Couldn't read it* is never a reason to delete.** Every place where something is deleted or written over, and what a read that fails, runs out of time or gives half a file does there:

| Where | What it needs before anything goes | When the read fails |
|---|---|---|
| Forgetting (`forget`) | What stands for it was read back whole tonight, and in a drive was seen to have left. An entry nothing is left of needs nothing | The old words stay, it is tried again the next night, and `flaws.kept` stays. Bytes that were wrong for three nights stay too, and hold nothing anybody can read |
| Keeping 7 days, 4 weeks, 6 months (`clear`) | Newer backups take its days, and every piece of those was read back and is right | One with a piece that can't be read counts for nothing, so the older one stays |
| Pieces no backup names (`clear`) | Every list there was read, or is known from before | None goes while a list can't be read. One that never could be read: no piece from before it is this home's to delete any more |
| Reading back and repair (`check`) | The very same content from this home, by the name that is made of it | Without that content it stays as it is, and is said. With it, it is written again whole and read back |
| A replaced passphrase (`settleWays`) | The present one's file was read back whole; in a drive, seven good nights | It stays and is looked at again for seven good nights, in every kind of place. Then its name says enough |
| A night that was cut short (`sweepFolder`, `clear`) | A half-written file under this home's own name for such; pieces as above | Nothing depends on a read |
| A set-up nobody finished (`sweepNext`) | The place was read and has no backup | Tried again the next night |

A night writes down that the forgetting, the passphrase and the reading back are open before it begins them, so one that is cut short in between never says that they are done.

**4. The key and its lock are one thing.** A lock is signed with the key it holds, and nothing is locked with one that isn't this key's: asked when a place is set up, before every night and before every key file is written (`isLockOf`). `backup.key` that can't be read is a failed night that changes nothing (`key_shut`).
One that is missing, empty or another key's is gone (`key_gone`): nothing here can go on with those backups, so *Start again*, *Change place* and stopping and starting all lead to a new folder with a new key, whose passphrase is shown and written down like the first.

**A night reads the home and writes to the place, and nothing else.** It puts no word, file or record into a home. Nine reviews found their holes where something changed data at night by itself, so that is gone: what a restore couldn't read is said by name, and only the person's own **再试一次 / Try again** goes on with it.
- **The record** (`left-out.json`) has for each thing its path, the pieces of the one right version, that backup's date and the place. A restore asks once more for what it couldn't read before it writes it.
- **Try again has two halves.** While Ducter runs, `tryAgain` reads from the place backups go to now, by the very functions a restore uses, into `backup-work/again`; the home isn't touched. At the next start, before anything opens the Log, `settleAgain` puts it in: the entries through `bringWords`, each file in its own place when nothing is there, else into From the backup, also when its place can't take it. A folder that is a link to another disk gets a copy, under its name once it is whole. Ducter starts over for it at once when nothing is at work; else the page says so and the person presses. A kill anywhere is done again. **Anything else ends there**: each thing by itself goes in or stays on the list, what couldn't is said (`stuck`), and the folder goes in one step, so no start does the same for ever and the next Try again begins anew. That one looks at the Log, not at the record: what is here already and still listed, as the disk was full when the record was written, is struck off (`stillMissing`).
- **Nothing here is ever written over**, and what lies in From the backup is said by the folder itself for as long as it is there, with its day and what it is. Keys are readable by their user only, saved sign-ins stay locked.
- **Only the version the restored backup named.** A file that was already as it was before, or parts of several moments, in that backup itself is said in the offer (`lacksOf`) and noted for a month: nothing better exists.
- **Whole is worked out, never remembered** (`leftView`): the record is there, nothing waits in it, nothing came as it was before, and From the backup was looked into and is empty. A file that Try again brings as it once was counts as that too, and is said for a month from then. A record or a folder that can't be read is *not known*, never whole. Every backup carries the record, so a home that comes back from it has each of its gaps until it is closed.
- **The record itself damaged:** it is written twice. Neither readable: that is said, for good, as nobody can know any more.
- **The small tables** (devices known, digests) can't be put into a home that is lived in. If this backup's can't be read, the restore takes the newest earlier ones of the same line that can, and says so; with none it says for a month that they didn't come back. What is offered and what the home that came back has written down are one count (`lacksNow`). A backup whose home had itself come back without them is said to lack them, once, whichever night's are taken. If those are of a home that went another way since, only digests up to where both Logs are the same come along; the rest are made again.
- **What is missing is the home's, not a place's** (`leftHere`, `BackupView.left`): said with backups off, before a new place has one, and with settings nobody can read. Try again reaches only the place backups go to now. Of any other the record knows whose key opens it: this home's (choose it again) or an earlier one (`old`: nothing here opens it but the passphrase from then, so `ducter backup open` with it is what is said, with the folder).

**What was here stays.** One list says of everything a home can hold what it is (`move-state.ts`); a test reads the code for each name written there and fails for one that isn't listed. Only a folder with nothing of theirs in it is new. What a Ducter nobody has used writes by its first start, its partner's own two files among it, is nobody's. Otherwise it is put beside, whole (`<folder>-<time>`), and the last page and the terminal say where, and what of it there is.

**A newer backup that turns up later** (a drive that was still fetching) can't be joined with what has happened since: it is said for 30 days, with what the person can do (open that one in a folder and look), also when backups are stopped and started again meanwhile.

**In a drive's folder nothing goes at once.** Its app sends what is new, and takes away what is gone, in its own time and order. So a replaced key file stays for seven good nights more (`HOLD`); whoever comes back from half a sync gets in. Forgotten words wait for what is left of their entry, and no longer. A bucket, a disk and a folder chosen by its path: at once. The words on screen say "about a week" for a drive.

**A place knows itself** by the `place-` file in the folder, not only by its path. Another disk of the same name that this Ducter never used is "can't find it", like one that isn't plugged in; one it did use goes on with its own memory of its own backups. A folder that was emptied gets its mark again.

### What is in the pieces

- **The Log, cut by number.** Events never change and have no holes, so a stretch of about 8 MB is sent once. Only the
  last, unfinished one is sent again each night. Search tables and indexes (two thirds of the file) aren't sent.
  Every other table goes in a small copy, read in the same moment as the Log's last number. What is left out is a
  list of names, so a table added next year goes along by itself.
- **Files, by content.** Unchanged by size and time: not even read. The same bytes twice: sent once. Each is read through one open file and looked at again after; changed meanwhile, it is read once more. Unchanged
  means the same size, time, change time and inode.
- **Links and leftovers.** A link at the top of the home is followed (media on a larger disk), unless it leads back around the home. Any other link is named in *couldn't be backed up*. Left out without a
  word is only what nobody made: `.DS_Store`, a half-written file of ours, and `node_modules` beside a `package.json`. A move carries the same and says the same. A home that can't be listed is a failed
  night, never an empty one.
- **As it was.** A file's time and whether it can be run come back with it; nobody but its user is let in, whoever was before.
- **Names are keyed hashes and contents are sealed together with their names** (HMAC-SHA256, AES-256-GCM, zstd before). A piece that was
  changed, or given in place of another, doesn't open.
- **A night:** list what is there, send what is missing, write the backup last. Killed or cut off anywhere, the next try
  finds the pieces and goes on. No multipart, and no lock in the place.
- **The folder is the same store**, written to a temporary name and renamed. A store never shows a piece that isn't whole: a rule for every store to come.

**Where it runs.** A process of its own (as a move is), only while this folder is the home (`moveStand`). Short reads of 200 rows,
none that holds the Log back; a quarter of the time working, the rest asleep; at night, in quiet hours, or at the
next quiet hour the computer is awake. Measured: Ducter's longest pause stayed under 10 ms, against 1.6 s for a copy inside it (VERIFIED,
1 GB, made up).

**The place is the truth.** What is kept here of a place (its lists, when each piece was read back) is a shortcut that can go at any time, and never
a reason to delete. A list kept here counts only while the place gives the same size and time for it, and only one that opened is kept. The place's own listing
can be late: names known from here are asked for one by one, and a new backup looks for a free name before it takes one, so nothing is written over.

**"Backed up" means it could come back.** After a night the place is asked again: every piece sent is seen there and the list reads back the same, else the night failed. A list holds each piece's sealed size; one that is missing or another size is sent again the same night. Every night some
of what is there is read back, what was read longest ago first and the Log's stretches before files, so that **everything is read within 25 days** (the page says a month). A bad piece
is made again from here when the same bytes still exist; a stretch of the Log also from the same entries as they are now. If not, the page says from the first night that it is looked at again, and only on the third
day that it is lost. **Those days are needed:** a drive that is still fetching, or a listing that is late, looks the same as a loss for a night or two, and "your backups are damaged" said wrongly is worse than said two days later.
**A bad stretch of the Log costs that stretch, not the backup:** another night's piece of the same entries stands in, and failing that the restore goes on, holds the numbers with empty entries (`missing`) and says how many and from when to when. A backup of which nothing of the Log opens isn't offered. **No second copy of the stretches:** in the same place it
shares most causes of a loss, doubles the Log's share (some 1.2 MB a day more on the heavy home, INFERRED) and is one more place to forget in; what it would save is one stretch, when it rots and the computer is lost before it was read back. One that only *isn't there* costs nothing yet (next paragraph). A file here that can't be read is left out, noted in the list and said; it stops nothing, and a database is a file like any other.

**What finding a hole costs in a bucket** (counted against MinIO, 2026-12-31). A piece that is *gone*, or has another size, is seen by the listing every night makes anyway, and sent again that night: one list request for each 1,000 pieces, so some 100 a night
and 3,000 a month for 100,000 pieces, 1.4 US cents at R2's price beyond what is free each month (a million). A quiet night of a small home makes 7 list requests, 1 put and 7 to 47 reads. A piece whose *bytes* changed at the same size is only seen by reading it, on its turn within 25 days (up to the 8th night in the trial). All 100,000 in a month are
4 cents there; every one each night would mean downloading the whole backup daily. In between a restore says which files it couldn't bring back, before anything starts on the new computer. A hole that is known and can't be mended from here is on the Backup page from that night.

**What a failed read means, and for how long** (one rule, `heard` in `backup-store.ts` and `lostFor` in `backup-pieces.ts`). Every read of a name ends in one of these:

| | Told by | Counts as lost after |
|---|---|---|
| good | it opens | |
| `damaged` | bytes came, and they are wrong | 3 days on which it was seen so |
| `absent` | the place says there is none | 3 days, and only once the place is known (next paragraph) |
| `shut` | no bytes, or none at all in them, while another name of the place still answers; or the place names it and then says there is none | 30 days and 7 nights |
| the place is down | nothing answers (or the reason is about the place: the key, the bucket, its clock) | never: the night failed |

A read that fails is tried again first, from a folder as from a bucket, and one file that answers says nothing about another. The order of doubt is always toward keeping. A shut piece is asked for again each night after everything else, the one asked longest ago first, for five minutes at most; names that fail one after another for ten minutes make it the place.

**Gone is only what the place doesn't name.** One that is in its listing and then answers *not there* is there and can't be read: a note of a forget, words, a list, a key file, a piece alike (`Shelf`, `keysIn`, `settleWays`). Nothing is decided on it that night.

**The clock** (`backup-clock.ts`). Asked at one place, before a night begins: a clock more than a day before the last backup, or before this Ducter was built, makes no backup, deletes nothing and writes no date, and that is said. One wrong night long ago must not stop the backups either, so a second clock is asked first: the date a bucket answers with, or the time a NAS gives a file just written. If it agrees with this computer, the recorded date was the wrong one and the night goes on. A drive's folder and a disk have this computer's own time, so there only the person can say: **Back up now** is their word. Before the build date nobody's word counts.

**One clock for all that deletes** (`clockOf`): never later than now, and at most 5 days later than the last night's. Nothing that deletes asks for the time by itself. One of its own backups goes only when its days are full by that clock and by this computer's. The price: after a long time off, old backups go some nights later.

**Its own record** (`wroteIn`, `backup-work/wrote-<mark>`): a name goes in when this home sent it and nothing of that name was there or named there, and comes out when it is deleted or has gone from sight. It is only ever added to, a line at a time, and is of one folder. It isn't carried by a move or a backup, and a home without it (new, restored, moved) knows of nothing and so deletes nothing that was there before. A name that was already there is another's, even with the very same bytes.

**The first backup in a place is nobody's to clear** when its key was in use before (after a move, a restore, or a change of place with the same passphrase). A drive may show none of the older backups for weeks, and this first one is made of what they are made of. So just before its list is written, everything this home sent there so far comes out of its record (`writeBackup`); after a first night that was cut off, that is what both nights sent. Its list stays its own and goes in its time. Only a key made for this very place, by the one that still writes under the same name (`Began.by`), rules older backups out: there everything is cleared as ever, so what a person deletes leaves the backups of a new home after 6 months. *Cost:* at most the size of that one first backup, once for each such place, and the part of it that no backup needs any more counts under **Older backups**. In a place it comes back to, the record from then is still there, and nothing comes out of it.

**A home put back from an older copy of itself begins anew in a folder** (`isCopied`, `noteRan`). It would remember the place as it was when the copy was made, while a drive may hide for weeks what the home wrote since: under its old name it wrote lists with the names of the hidden ones, and thinned those out in the cloud too (the fifteenth outside check: nine good backups gone after 30 days, without a word). So before each night in a drive's folder, or in one chosen by its path (on Linux and Windows a drive's looks just like that), it writes down which file its Log is (inode and the time it was made, `logFile`, D1265) and a mark of that night, in `backup.json` and beside the home (`<data folder>.backups.json`). Another file, or another mark beside, and it isn't the home that wrote last: it takes a new name and forgets what it wrote there, so nothing from before is its own to clear, and its next backup is a first one, as above. A folder that only got another name goes on as itself. *Cost:* the backups from before the copy was put back stay for good. A bucket, a disk and a NAS show what they have, so there its own stay its own. *Not seen:* a whole computer put back from an image, with the mark beside; and where nothing can be written beside the home (some containers), an older copy written over the files in place. Whether another Ducter goes on there is asked first, as the one it was: its living twin may write there under another name by now. What it had written in the places it used before isn't its own any more either.

**Drives can be left out** (`DRIVES`, `backup-home.ts`). False: they aren't offered, and a folder in one is refused with `in_drive`, one sentence and what to choose instead. A folder nobody can tell to be a drive's is taken as before, and kept with the same care (`mayHide`).

**Proven by reading back.** An older backup of its own goes only when the keeping rule can spare it twice: counted among those that are there, and among those of which every piece was read back and was right. That a piece was sent proves nothing: a place can take it at its full size and hold other bytes. So the nights read what was never read first (below), and until then the older ones stay beside. A piece goes when no list names it, seen or remembered. If a list of its own can neither be opened nor remembered, nobody can say what it needs: then the record is emptied of pieces once, and all that is there stays.

**What is left behind** is said when it is 100 MB or more: *以前的备份 / Older backups* on the page says how much in the place belongs to no backup of this home's own.

**Two computers, one home.** No lease and no lock. This is only ever a copy of the same home, as only that has the key. A backup holds its last entry's number and hash. Ducter goes on from the newest one whose last entry is in its own Log, so after a power cut
or with an older copy of its home the newer ones stay beside. Only a backup that **another writer made since this Ducter began there**, and that isn't
its past, means that two are at it: then it writes nothing and says so, on choosing the folder too. A moved Ducter goes on by itself, and every arrival writes under a name of its own (`backup-writer.ts`), so two computers that took one bundle see each other. A home that finds a backup under its own name which it neither made nor went through (put back from an older copy, or its folder copied and both run) takes a new name too: from the next night on the other is told apart, and only one goes on. A home put back from an older copy twice can't tell its own later name from another's: it stops and says so, and the person can start its own with a new passphrase, in a folder of its own. Two that race write two names: nothing is overwritten,
and no store's special feature is needed.

**Keeping.** The newest of each of 7 days, 4 weeks and 6 months, of what it wrote itself (rule 3). Each costs only what changed. Days are counted among all of them and once more among those without trouble in their Log, so one that isn't whole takes no better one's place. Only names of our exact form are ours; anything else in the folder is neither counted, read nor deleted, and
links aren't followed. Clearing deletes old lists, then the pieces none names, both by rule 3. The price is room: after a restore or a move the backups from before stay for good. They share most pieces with the new ones at first, and less as files change.

**Forgetting: what can be forgotten is never inside a shared piece, and what was forgotten is a standing fact.** That is one kind of entry: what the partner said with things read from the AI agents' records in it (`canForget`, `forget.ts`). It is marked when it is written. The Log's piece has that row with its words left out, and the words are an object of their own. No piece and no list is ever written again for forgetting. An older copy of an entry's words goes only once the newer one was read back: neither its size nor having sent it proves anything. So where the new words arrive wrong, the old ones stay a night or two longer, until the new ones are there and right.

*Forget* writes down **what it covers and until when** (`Forget`): all of it, or one folder; everything said up to then, by the clock or by the newest entry there was if that is later. What was missing at home just then is named with it (`Forget.also`, by hashes): it is before it, whatever time it turns out to be of. It is in the home (the Log's table `forgets`) and in the place (`f/000…/`), and is never taken back while the place is there. A folder is never written down by its name, only by a salted hash of it, as the name is to be forgotten too. The rule:

> Before anything apart is put into a home, or left in the place after a night, every forget that it isn't after yet is done to it.

An object's name begins with a keyed hash of the forgets it is after (`<after>`), so a night sees without reading which ones are done. It holds for **every** object there, whichever way of this home wrote it: this home's own entries, those of a home that went another way since, and entries no list names any more.

- **A home that comes back from any backup, however old, learns first**: the forgets in the place are read before anything is put back. **One way in** (`bringWords`, `log.ts`): whatever puts words into a home does it there, and every forget known by then is applied in the same transaction, this home's own read once more inside it. A forget said while a restore or Try again is on its way counts; so does a later one, and what waits for the start loses those words in the same moment (`forgetAgain`). **What is after a forget is told by the record, never by a clock**: everything in a Log is after all that this Log knew, and words that come say themselves what they are after (`done`). A time decides only between two ways of one home, which have no order.
- **A home and a place that differ** take each other's: the list only grows, so there is no newer or older one and no count to compare. Two computers that forgot apart have both.
- **What can't be decided goes, or is said.** A forget there that can't be read may be about anything: no words that lie apart are put back meanwhile, whenever they are from (the time a place gives a file is no proof of when something was said), the offer counts them as missing before anybody chooses, and the page says that words are still there. Once it counts as lost it is written down as one nobody could read. **It then clears nothing at home**: it can also be a file that never was a note of ours. In the place, words go that another way of this home left there and that aren't after it; this home's own are put there again. And it is said for a month, and once in the conversation, as only the person can still know what it was about. An entry dated after now counts as before. An object that can't be read is waited for as other damage is and said; then it stays, as nobody can say whose it is, and nobody can read it.
- **A home put back from an older copy of itself** (a snapshot of the disk, say) has the words again and doesn't know. The night has read the forget in the place, and changes nothing at home. The page says how many are here again and from which days, and **再忘一次 / Forget again** does it the ordinary way.
- **None there means lost, not forgotten.** An entry keeps the rest of its sentence, so words that can't be found are a missing entry, and said.
- **Digests.** A digest of the conversation leaves out what was read from the records (`memory.md`), so those written from now on never tell of it. One from before, over such a message, lies apart the same way; which of its lines are of what nobody can tell, so any forget that covers its time deletes it, at home and there. The messages stay in the Log.
- **A place with a lock** keeps the words until it lets go. The forget is there beside them, so whoever comes back meanwhile comes back without them. The page says that they are still in older backups, and the nights go on trying.
- **A place that is full** takes no backup, and the words of before go only when a night works again: a night puts the new ones there before it takes the old ones away. The page says that it is full.
- **A bucket that keeps versions**, and a drive's own trash, keep what Ducter deletes, forgotten words too, for as long as they are set to (Dropbox up to 30 days, 坚果云 its old versions 1 to 3 months). Ducter sees and deletes only the present version, and can't tell that others are there. Nobody without the passphrase can read them, and Ducter doesn't use them. They also take room: with versions kept for ever, nothing that is cleared makes the bill smaller. A rule in the bucket that drops old versions after some days settles both.
- **A place that lists late** shows what another computer put there only some days later. Forgotten words go on the first night it shows them, so at most as many nights later as it is late: measured on a bucket that lists new names 1, 3 and 6 nights late, what was put two nights before went with the forget, 1 and 4 nights after it. Nobody can see them there meanwhile by looking, Ducter neither, so it can't say so; `docs/backup.md` does.
- **A restore while the place hides the note of a forget** can't know of it. It hears once the note is shown, if it goes on there. If it goes on in another place that still had the words and never heard, an entry it was missing can come back from there with them.
- **A place that isn't used any more keeps what it had.**
- **What has gone further stays there**: a digest that was already sent to the person's own Mem. The user page says so.
- **While a night is being made** what is forgotten is still in that night's backup, until the next one.
- **Another kind later.** What is forgettable has to be marked before it is written: the words of any other kind are inside pieces that never change. Forget on a memory hides its line and tells Mem; the Log keeps the words and so do the backups (`todo.md`), and the user page says so. A wider forget begins with new entries, or sends the old stretches once more.

With backups on, the place that offers forgetting says that it leaves the backups tonight, and that a drive keeps deleted files a while.

### Keys

- **The backup's own key** is random and stays on the home, readable by its user only. The passphrase only opens the copy of it in
  a key file. So nightly backups never ask for it, and **a person who lost it makes a new one while Ducter still runs**, with nothing sent again.
  With the computer gone and the passphrase gone, nobody can open it. That is said plainly, once.
- **Changing the passphrase keeps both until the new one is written down.** A change adds the new one's files, on this disk first; only *I've written it down* makes the new one the
  only one here, and the next night, after reading the new one back, takes the old one's files out (in a drive's folder a week later). So whatever is cut off, and whosever answer is lost, the passphrase the person last confirmed opens everything. The other way,
  keeping only the old one until then, would show a passphrase that opens nothing yet. The price: the old one goes on opening until the night after. `ducter backup` says an unconfirmed one and ends
  with 1. Each lock is signed with the backup's own key: one that nobody with the key made is ignored and stays.
- **A way to open is taken out only by the person's word for the one after it** (`Ways.retired`): written down, and the new one read back there. A night decides nothing by comparing locks. One this home doesn't know stays, as it can be the one on somebody's paper, so in doubt both open it: after a home was put back from an older copy, or came back from a backup before the old computer had taken the replaced one out. A home that comes back uses the very lock its passphrase opened and adds none. It knows the others by heart (`Ways.others`): one whose files are spoilt is written there again, one that is gone never.
- **Where backups went before opens only with the passphrase from then**, and nothing here can change that: the disk is in a drawer, the bucket's key is gone. So the home keeps those places (`BackupConfig.former`: left by a change of place, or by a damaged `backup.json`), each backup carries them for whoever comes back from it, and every sentence about a new passphrase names them. One goes from the list once its folder is seen to be gone while the disk it was on is there.
- **What a new passphrase does:** the old one opens nothing with the key files that are there now. Someone who has the old one *and* an older copy of its key file (their own, or a drive's or bucket's version
  history) can open everything there, later backups too, as long as they can read the place. So the words are "no longer in use", never "locked out".
- **After a real leak: a new place with a new key** (`use` with `fresh`; `ducter backup to <place> --new-passphrase`). By choice, not always: most people change place because a disk is full, and a second passphrase to look after is
  a real cost, while the same key in a new place is only a risk once somebody has the old one. The new place gets a key and passphrase of its own, is proven readable with it, and **waits** (`backup-next.json`): backups go on to the old
  place until the passphrase is written down. Then everything is sent again. What the person writes down is that one passphrase; the old place still opens with the old one, so they keep it as long as they keep
  that folder, or delete the folder. The old place chosen again later is a new folder beside the old one.
- A key file that isn't whole is called damaged, never a wrong passphrase, and any one that is whole is enough.
- The key is synced to this disk before anything in the place is locked with it.
- **The bucket's key** lives in `keys.env` like every key (D102): not shown again, never given to a task or a model, never in a log. That file is in every backup, locked like the rest, so whoever has the passphrase and one backup has the bucket's key too. Looking into a backup leaves `keys.env` out, like the saved sign-ins, and says so.
- **What the store's owner learns:** when backups happen, how many pieces, how large and from when; and how many entries can be forgotten, how often something was, and the size and time of their words. Not names, kinds, words, or whether a file they know is in it.
- **Someone who takes over the home** has its keys and can delete backups. What helps is the store's own: on R2 a bucket lock on `p/` and
  `m/` for 90 days, which Ducter's key can't lift. Clearing takes "locked" for "later". It protects pieces for 90 days from when they were sent,
  not old ones still in use; a lock for good does, at the price of never clearing. A piece that went bad under a lock can't be written over: the same bytes go under another name beside it (`Shelf.keep`), and the nights go on. Offered in the user docs, not on screen.

### The places

**A drive is a folder its own app keeps here**, offered by its name, so nobody picks a path (`backup-places.ts`). On a Mac `~/Library/CloudStorage` and iCloud Drive; the older folders in the home;
on Windows what OneDrive and Dropbox say themselves, and Google Drive's letter; on Linux Dropbox's own file. Then disks and NAS that are mounted now. In a container,
whatever was mounted beside `/data`. Two accounts of one drive show whose they are.

**A folder is not a drive.** A trial on a real Mac put 81 files into a Google Drive folder whose app had long been removed, and Ducter said the backup was in Google Drive. So (`backup-up.ts`):

- **A drive is offered only while its app is there and serves that folder.** On a Mac, a folder in `CloudStorage` names the provider that made it (an attribute), and that provider has to be registered (`pluginkit`, 10 ms); a drive with a folder of its own in the home needs its app's process. An old folder isn't offered at all; chosen by its path it is a folder on this computer, and called that.
- **Off this computer is what the drive says of each file.** After each backup the upload state of what is there is read from the files' own attributes: no app is opened and no content fetched. It is looked at again while some are left: every 20 s with the page open, after a minute for ten minutes, then every quarter of an hour, and hourly once late.
- **"Last one" is the last backup that all left.** One still here is said beside it, with how many files are left. If not all has left a day after the first that didn't, that is said as a night that failed is (`not_up`), with what to do; after seven days the partner says it once.
- **A drive that was seen to send and no longer says anything** (signed out, removed, paused) counts as still here, so the same warning comes, and the last one known to have left stays the "last one". After a move to a system that can't say, it is one nobody can see.
- **A new passphrase counts too:** until its key files were seen up, not all is. Right after a restore nothing is said before the first look has ended.
- **Nothing goes from the folder before what stands for it has left** (`mayLeave`, asked by the one door every deletion goes through). An app that has no room takes away what is gone here and sends nothing new:
  the nightly clearing then deleted the only backup the cloud had, and with a new passphrase the only key file. So a backup, a piece, a key file or the place's mark goes only once a newer backup, whole, and with it
  a key file for the passphrase the person has, was seen up. What was sent keeps its days among what was sent, and a replaced passphrase counts its seven nights from then. While files wait, nothing is cleared for them: the folder
  grows, and the page says so and that the drive needs room.
- **Where nobody can see it** that would be for ever. There the clearing goes on, but the last backup known to have left stays with all it is made of, or the oldest when none ever was known to (the first in the queue: if anything left, it did),
  and so do the key files of replaced passphrases, which is said as a passphrase that still opens it. What stays is one backup, a few hundred bytes a passphrase, and one older copy of an entry's words.
- **What was forgotten waits only for what stands for it.** An entry nothing is left of goes at once, whatever has left. One that something is left of, and every other entry, is written anew under another name, and the old words go once the new ones have left. While any of them waits, or can't be read here, the forgetting isn't finished: after some nights the page says so (`flaws.kept`). Where nobody can see what left, they go once the new ones were read back in the folder.
- **Where it can't be seen, only what is known is said** (Linux, Windows, a drive that doesn't say): it is in the folder, and whether it went up can't be seen from here. A disk, a NAS and a bucket keep their own words, and take what they are given the moment they say so.
- **The app may take the content out of this computer** ("optimise storage"). A file that doesn't come back from the cloud can't be had now; it is never called damaged. A night needs names, the lists kept here, and the few pieces it reads back: about a 25th of the whole, which the drive then
  fetches. Restoring needs all of the content; the store asks the drive for a stand-in's (`.icloud`) and waits two minutes for each.
- **The Mac asks its own question** before a program may use those folders, disks and NAS (INFERRED for the exact cases). It is asked only when the person has pressed the place, by Ducter's own
  process, and shown on the screen of the Mac Ducter runs on. After 4 s of waiting the page says to look there; after 3 minutes it says the Mac doesn't let Ducter in.
- **Signing in to a drive** (research/336, decided by the author): after phase 1 comes **WebDAV** with a small client of our own (坚果云 / Nutstore, Nextcloud, Koofr,
  another address), each piece sent under a temporary name and then renamed. **Dropbox** waits for the first person who asks. **Google Drive and OneDrive never by our sign-in**: both
  providers' terms for programs stand against backups. They are reached through their app's folder, or a NAS that syncs on, and the user page says so.

### The store

Four verbs (put, get, list, delete) and two of them: a folder, and S3 with a small signed client of our own (`backup-store.ts`). WebDAV is the third behind the same four.

**Why not OpenDAL** (the author's idea, judged in research/335 §1 and research/336 §2): it's healthy, and would bring WebDAV and the drives; it adds 21 to 95 MB
and a native module on every platform to a program of about 90, for a protocol that takes 40 lines. Bun's own S3 client can't be told to give up on a store that never
answers, and can't say why one refused. For the drives, what is missing is the sign-in and the providers' yes, which it doesn't bring. **It becomes the better choice** when a fourth or
fifth kind of store is really asked for that is neither WebDAV nor S3 and whose rules allow it, when its package gives each service apart in a few MB on Windows too, or when two real WebDAV servers in a row
work with it and not with ours.

## When things go wrong

| What | What happens |
|---|---|
| Killed, asleep, the line drops | Pieces sent stay; tried again in the same night, then the next. No half backup can be seen |
| The store is slow or says wait | Whatever word it has for that (its status counts first, so "limit exceeded" with a 429 isn't a full place). A request ends when nothing has moved for a minute, with more time for a large piece on the way up; growing waits; then the next night |
| The job says nothing any more | Stopped after 20 minutes without a word while the computer was awake (sleep doesn't count), and that is a failure like any other |
| It dies without a word, or this disk is full | A failure all the same, kept in memory too: on the page, waited after, said after 7 days |
| The store doesn't know the key (`key_refused`), or knows it and doesn't let it in (`no_access`: another bucket's name, no right to read), or lets it read and not write (`read_only`) | Told apart by the store's own answer, as another key helps only the first: each says what to look at, and the bucket's field is marked with the key's for the second. Coming back only asks that it can read |
| The key may not delete (`flaws.grows`) | Everything is backed up; one quiet line says old backups stay and it grows, until a delete works |
| A picture or a file from the conversation is missing | It is called by its own name, or by what it is and the day it came up (`media-met.ts`). Only which entry shows it is written down: the name is read there each time, so one that was forgotten is in no file of ours. The CLI adds the path |
| The key is refused, the place is full, the disk isn't there | Tried each night; the partner says it once after 7 days |
| The settings of the backups (`backup.json`) are empty or can't be read | Never "off": `shut`, on the page and in the terminal, said once by the partner. Any place chosen then, the same one too, is a new backup: a new key, a new folder, a new passphrase, begun at once. So also when the file is gone. The old folder is left alone and opens with its own passphrase for good |
| Settings change while it reads | The new one is in the next backup. Files are read after the Log's last number is taken, so they can be newer than it by as long as the night takes: seconds on most nights, hours in a long first one. Chat cursors go with the files |
| A piece is damaged or missing there | Missing or of another size: sent again the next night. The same size and wrong inside: found within 25 days, and made again from here |
| One name there can't be read, and others can | That name's trouble, not the place's: everything else is read back and cleared, a restore leaves out that file or stretch and says so. After 30 days and 7 nights it counts as lost |
| None of its key files and backups there can be read | The place can't be reached: that night failed, and nothing there is counted as lost for it. Never "damaged", and never "another computer goes on here", unless something was really read |
| Reading back isn't finished for three days, whatever the reason | On the page (`unread`). The nights themselves go on |
| A home came back without something | Its record says what (`left-out.json`), and every list it makes carries it. The person's Try again brings what the place can give by then ("A night reads the home" above), and nothing the record names is cleared, a file, a stretch or words that lie apart (`waitsFor`) |
| Invented key files, or a list with a number nobody made | A lock is signed with the backup's own key: one that isn't genuine is ignored and left there. This home's own are known by the id in its record and tried first, outside any limit. When a limit is reached that is said (`too_many_keys`), never "wrong passphrase". A list that never opened here gives no number |
| Every key file there is empty or damaged | The next night puts two good ones beside them, from the key at home. If it can't, that is a failed night with its reason |
| The backups' key is gone here, or another key lies there | `key_gone`: said, and *Start again* makes a new folder with a new passphrase. Nothing is ever locked with a key whose passphrase nobody has |
| A file changes during every read of it (a log, a database something else writes) | It is sent once from a copy made in one moment (`still`), at most once a night. On a disk that can make none, it stays as it last was, and is named among what couldn't be backed up |
| The disk gives other bytes than were written | Every small file of state is written beside, synced, read back and only then renamed (`putDurable`); one that differs leaves the old one in place and fails the job |
| A read gives less than the file has (a share, a drive still fetching) | Read on; only nothing at all is the end. A file that ends before its size, twice, is recorded as parts of several moments |
| One of the folders the pieces lie in can't be opened | That night failed, with the reason (`not_allowed`): a list that isn't whole is no list. The same on the way back, until its rights are put right |
| Turned on again where the files have a later time (copied, fetched again) | The last one is said by the time in its own list, and of two copies the newer is known by its number |
| Two people back up to one disk or drive | A folder each. Neither opens the other's |
| Two disks of one name take turns | Each knows itself by its mark, and has its own memory here. One never used here is said as "can't find it" until it is chosen |
| Its own backups lie on a linked folder's disk | They are left out of the backup, by real path |
| The wrong day was brought back | **不要这一份，重新选 / Not this one. Choose again**, or `ducter backup restore --discard`, until it is let in |
| It is no longer here either | After three days it is said (`flaws`). The backups that had it stay as they are, and give back everything else |
| Bringing back, and something is bad | Asked for again at the end; then everything else comes back, and what didn't is said until it is here: files by name, a stretch of the Log by its entries and dates |
| The newest one can't be read | The page offers the next one and says that a newer one exists |
| A file here can't be read | Left out, or as it last was; on the page at once, said by the partner after 7 days. A folder that can't be opened the same |
| The store offers an old backup as the newest | The date is on the screen |
| The store says yes and keeps nothing, answers with nothing or a sign-in page, or cuts a list short | No answer that isn't a whole listing counts as one, and what was sent is looked for: the night failed, like any other |
| Somebody deletes older backups there | Said after three days, like a loss |
| A job that is stuck holds this home | With the last backup over 36 hours old that is a failure, said after 7 days |
| Most files are gone here from one night to the next | Said once: older backups still have them |
| A passphrase that was never written down | Said once after 7 days |
| One home on two computers, one place | The second writes nothing and says so; choosing that folder says it too, and offers backups of its own with a new passphrase |
| Two taps, or the command line and the page at once, on the way back | One lock beside the new home; the second is told that one is on its way |
| This disk is full | Nothing large is written here |
| A newer Ducter made it | A list has a version of its own: with a newer one there, a night writes nothing and says so. On the way back the home's own version counts too: that folder is not opened, others are offered, and the page asks for an update. A night doesn't look at the home's version, and the key files have none |
| A new passphrase, or a new key, is cut off | The one before opens everything; the page and `ducter backup` say that the new one isn't written down |
| One passphrase opens several folders | All are offered, each with its computer's name; one that is named is the one |
| A name this system can't hold, or two that are one here | That file or folder is left out and said, everything else comes back; the same for a saved sign-in the keychain won't take. (A move stops at a keychain that says no: its other computer is still there) |
| Something was already let in here and hasn't started | It is left as it is, and that is said |
| The bucket is in another region | The region the store names is used, also in the address; only when it names none, `region` |
| The clock is wrong | No backup, nothing deleted, no date written, and it is said (`clock_here`; "The clock" above). Off by less than that: backups are ordered by number; clearing goes by a clock that can't jump (`clockOf`), counts by their dates and never takes the newest |

## As built (phase 1)

| Part | Where |
|---|---|
| Pieces, lists, clearing, forgetting | `backup-pieces.ts` |
| What can be forgotten, and what was: the Log's own table `forgets` | `forget.ts` |
| The key, its files, the folder's name | `backup-keys.ts` |
| What this home came back without, and the second half of Try again | `left-out.ts` (`left-out.json`, which moves along) |
| Whether this computer's clock can be right | `backup-clock.ts`; the build's date from `packages/cli/build.sh` |
| Folder and bucket | `backup-store.ts` |
| Places by name | `backup-places.ts` |
| Whether a drive's app has sent it up | `backup-up.ts` (`backup-up.json`, which moves along) |
| A night, setting up, the passphrase | `backup-home.ts`; files `backup.json`, `backup.key`, `backup-status.json` (they move along), `backup-next.json` and `backup-work/` (they don't) |
| Whole made-up lives at random | `packages/core/test/backup-life.ts`, `scripts/backup-lives.sh` |
| Bringing back, and opening one into a folder | `backup-back.ts`, ending as a bundle does (`finishReceived`, `move-bundle.ts`) |
| Its own process | `backup-job.ts`: `ducter backup job`, what to do on stdin with its secrets, how it goes on stdout. It ends when the Ducter that started it does |
| The door and the nights | `backup-door.ts` (`/backup`), `move-door.ts` (`/move`: looking, found) |
| The terminal | `packages/cli/src/backup-cmd.ts` |
| The screens, web and phone (the Mac's: `views/backup*.go`, `views/mv_backup.go`) | `backup-settings.tsx` (Settings › Your devices), `move.tsx` (from a backup), `backup-places.tsx`, the words in `i18n-backup.ts` |

Decided while building:

- **When.** One in each night: in quiet hours, or 1:00 to 6:00 when the person has none, if none was made since they began, however late the last one was. 24 hours without one and it is any hour, so a laptop that sleeps every night makes one a day soon after it wakes. The first starts as soon as the place is set. A try that failed waits 30
  minutes, then twice as long each time, up to 6 hours. A move stops it, and it goes on after.
- **Seven days** are days with a try that failed, so a computer that was off for a month doesn't complain. Said once for each time it stops working, in a quiet moment.
- **The passphrase is shown only to the device that asked.** Another one, or Ducter started over before "I've written it down", sees that one is waiting and can have a new one made. Any device can then say that it is written down, but not of a passphrase that a kill kept from everybody.
- **Another place keeps the passphrase**, unless a new one is asked for (Keys); so does stopping and starting again in the same place. A person should have one to look after.
- **A day keeps its last backup only.** Ten presses of Back up now are one.
- **Changes to the key or the place are said once by the partner**, so nobody else can make them unseen: "Your backups have a new passphrase…", "Your backups go to {place} now…". Never with the passphrase.
- **The same bucket with a new key** is a change of key, not of place.
- **What to sign in to again** is asked once a week, not each night: starting every agent's program took 20 s, the rest of an empty night under half a second.
- **The bucket's key and the passphrase** go to the process by stdin, so they are in no argument, no environment and no log. No Auto's script gets a `DUCTER_` key, whatever its file names.

Measured (VERIFIED, 2026-12-28, made up, on an M-series Mac: 250,000 entries and 28 MB of files; to a folder): the first 122 MB in 8 s at a quarter of the time; a night with nothing new sends 7 KB and reads 5 MB
back in 0.1 s; 1,000 new entries 0.6 MB; after 37 days off, everything read back at once, 123 MB in 1.4 s; back in 102 s, nearly all of it search. Reading back costs a bucket about 150 MB and some 250 requests a month for such a
home. Before the reading back, on 251,000 entries and 52 MB of files, Ducter's own answers during a first backup took 0.3 ms in the middle and 21 ms at worst, no worse than without; not measured again, as it runs in the same process apart.

**Proof.** Two kinds, beside the ordinary tests.
- `packages/cli/test/backup-switch.test.ts`: a real process killed before each thing it asks of the place, while setting up, in a first night, in a night that forgets and clears, with a new passphrase, with a new key at a new place, and in a
  restore. After each kill every backup that is offered comes back whole, and the next try finishes. Also a running Ducter killed in its night, a disk pulled out, two Ducters setting up in one place at once,
  and a lost one started elsewhere from the command line.
- **Whole lives, at random from a seed** (`backup-life.ts`): sixty nights and more of words said and forgotten, files, new passphrases, places changed, moves, restores, a second Ducter, power cuts, older copies of the home, and a
  place that is killed, cut short, late, full, or changes what it holds. After every night the Log, the files and the record must be as they were before it, and six things must hold: every backup offered is that night's, minus what was forgotten; what can't come back is known in 30 days; nothing of anybody else's and no good
  backup is deleted; forgotten words are gone or it is said; every job ends in an outcome; the passphrase the person last wrote down opens the place. A failure prints its seed and the fewest steps that repeat it. The engine it was first run on had been reviewed twice, and it still found six
  ways to go wrong (each now a test of its own). Eight known bugs put back in, one at a time, are each found within a minute.
  Three outside reviews then found what the lives never did, and each time the lives were taught it: a person who keeps the old passphrase, links, late listings, one thing there that can't be read for days while the rest can, damage that passes, two computers with
  their own version of one drive's folder, invented key files, power cuts, a home that changes in the middle of its night. The sixth attack found them kind once more: an older version of a file passed as "back". The lives now compare, after every restore and every night, **what the person is told** (the offer, the record) with what they had, thing by thing: right, missing, in the folder for that, given up, and where it is. They also change the place with things outstanding,
  have a drive that takes days for each thing, no list readable for a night, a lost or foreign `backup.key`, and copied folders. The six findings put back one at a time are each caught.
  The fifth found the lives themselves too kind: the model took what arrived for the person's truth. It now keeps **what the person had**, whatever a
  restore brought: that is missing until the home's record says so and until it is back. It empties every key file at once, takes two disks of one name in turn, and shows newer backups only later. What it may still excuse, and why:
  - *A place whose listing is late* (`hidden`): nobody can know of a backup that isn't shown. That it is said once it shows is checked.
  - *Two copies of one home* (a copied folder, an older copy put back, a drive that brings two versions together): until one has written something new, or while the newest list can't be read, nothing in the place tells them apart. The night after does. In a place that doesn't show the other's backup, not even when asked for it by name, one of them can take that name.
  - *Wrong clocks*: what is thinned by date may be another day's; that nothing newest goes is still checked.
  - *Every key file spoilt*: nothing opens the place until the next good night, and that night has to put it right.
  - *A bucket that locks what it has, and doesn't show it*: it takes nothing under that name, so that night fails and the next one doesn't.
  - *None of the key files and newest lists can be read, or they are empty* (`down`): that night failed as "can't be reached", also when some piece could be.
  - *A power cut that takes entries held for missing ones*: the record says more is missing than is, until the next night.

  **The seventh attack** found no lost data, and one more way for forgotten words to stay: each fix so far had added a case. So two contracts took the place of the cases: what can be forgotten lies apart, and a restore never merges into a home that is lived in. The rewriting of pieces and lists, the notes of what was forgotten, older versions put in meanwhile, and joining went with them. The lives forget in part and again,
  on several computers and in older copies of a home, open backups into folders and compare what is in them, and delete what came late. Rebuilt so, they found seven more, each with a test: words in the free pages of the copied small tables; a digest that stayed when the tables with the count were lost; two computers that forgot a different number of times; a digest in another way of the home that went because an entry with the same number was forgotten in this one, by its list and, with the list out of sight, by itself; an offer that said a file was missing where the restore takes older small tables; small tables taken from another way of the home, with digests of a conversation this Log never had; and, of two versions of a file that were waited for, the older in the newer one's place.

  **The eighth attack** found the nights sound and what comes after a restore not: forgetting was a pass over the present Log, so words of another way of the home stayed, and a late entry brought its words back; and a late file of Ducter's own was put under a running Ducter, which wrote over it while the page said whole. Two rules took the place of the cases: what was forgotten is a standing fact, and a night writes no state into a home that is lived in. The count of times, the mark for *about to be put there*, and older against newer in one place went. The lives now keep **their own list of what was forgotten**, across every restore and every way of the home, and never read it from a home; and they know of every file in the folder for what came late. Put back one at a time, each of these breaks a life within some forty: cleaning only what this home has itself, a late entry coming as it was, a restore that doesn't ask the place, a late file put in its own place, *whole* said over a full folder. A home that doesn't take over what the place knows was too rare for chance and has a fixed life of its own. Taught this, the lives found three more: with a forget in the place that couldn't be read, the offer counted fewer missing entries than then stayed out; a digest was dated by when it was made, so a forget that reached just to an entry missed the digest made of it a moment later (it is dated by the first entry it may tell of now); and a night that heard of an earlier forget took what was said while it ran for something of an unknown date, and forgot that too.

  **The tenth attack** found holes in what a night puts back by itself, and in what each of the rounds before had added for it. So the night's own returning went: late files and entries, giving up after half a year, reading old places, a record taken from a backup. Five rules hold what is left: a night only reads the home; forgets win in one function; what was here stays; a clock that can't be right does nothing; whole is worked out. `backup-rules.test.ts` has them. The lives press Try again at any time, cut it off, forget at every step of it and of a restore, restore into a home that holds something, set the clock to any year, and put a home back from an older copy after a forget. They judge the clock and what is here again by themselves, not by the engine's answer. Four of these mistakes were put back: three broke a fixed life and a test of their own; one, a file put over what is here, is caught by five tests of `backup-right.test.ts` but not by the five fixed lives it was tried on.

  **The thirteenth** found the present backup sound, and what was said about the ones in former places not; and it put three key bugs in that the lives didn't see. They now keep every passphrase that was ever shown, also those nobody wrote down, and try each on every folder after every step: one opens unless the person replaced it, spoilt files are good again after the next night, and one that was taken out doesn't come back. A new passphrase waits for days, is written down on the computer that was given up, or is copied by a drive's app. The three are each caught.

  Before that, and with buckets in which nothing but Ducter's own files can answer, they had found nine, each with a test of its own; 1, 2 and 6 can't happen any more:
  1. A home had the words of something it knew was forgotten again (it came back from a backup that had been out of sight or unreadable during the forgetting, or the forgetting fell between that night's look and its copy of the small tables), and the next night put them back into the older backups.
  2. The same stretch lay there under two names, as the first couldn't be read for some days. Each counted as what the other had replaced, so the clearing took the readable one away. Only a stretch whose rows changed is replaced.
  3. Every key file emptied before the first backup was made stopped the nights.
  4. An empty copy of the folder was taken for the one with the backups; or begun in, without a word, when another computer goes on in the real one.
  5. The word about a newer backup was lost when backups were stopped and started, or went to another place and back.
  6. The note of what was forgotten was carried from one backup to the next, also by an older copy of the home that had the words again: who came back from there knew it as forgotten, and had the words.
  7. A piece no backup named any more was damaged on the night something was forgotten, and counted as gone; it came back whole, with the words. Now it is waited for as other damage is, said meanwhile, and then deleted.
  8. A place that gives nothing back was filled with key files.
  9. What a new place nobody took had left was swept by its kind of name, and not by its own key.

  **The ninth attack** found nothing lost by damaged places and broken nights, and one mistake in six coats: *what can't be told was taken for what is known*. A file nobody had listed as a secret was laid open; a name the place gave and then denied counted as no forget; a jump of the clock counted as time; a record that couldn't be read counted as whole. So each question now has one place that answers it, and *not known* is an answer of its own. `backup-unsure.test.ts` and `home-files.test.ts` have them. The lives now also hold the time and the run bit of each file, a folder with nothing in it, what stays shut of an opened backup, and that nothing of another writer goes under any clock.

  **The eleventh attack** (`backup-rules.test.ts`) found nothing forgotten back and nothing of the person's replaced, and two rare losses: words said after a forget that carried a date ahead didn't come back, and words a home still waited for were cleared after half a year, though files weren't. Five more were things said wrong or a button that did the same for ever. Each now has one answer: the record's own order, one list of what a home waits for, a Try again that always ends, and what is missing said by the home.

  **The twelfth attack** found one loss: the passphrase on paper opened nothing two nights after `backup.json` was damaged and the place chosen again, as a night took the older of two locks for the newer. Locks are no longer compared, and a place chosen without its settings is a new backup. The lives now lose and damage those settings and change passphrases around it, and hold after every step that no passphrase stops opening what it opened, unless the person replaced it there.

  **The fourteenth attack** found losses that all came from deleting or forgetting on weak proof: old file times taken for old age, *sent* for *arrived*, a folder that isn't there for a folder that was deleted. Rule 3 was made smaller instead: the record and the reading back, and nothing else. `backup-own.test.ts` has each. It also found that a folder made anew counted its backups from 1 again under the same writer, so two backups could get one name (now it takes a new name), and that the record of what is missing grew several times over with each restore from a restore (now one line for each thing). The lives now have a drive that brings the pieces weeks before their lists and with the times they had, one that takes weeks for each change, and one restore after another out of backups with a hole; they keep by themselves who put what there, and hold every deletion to it.

**The Mac app** says the web's words (`i18n/backup.go`, held equal by `words.test.ts`) on its own controls, with three differences. *Another folder* opens the system's folder panel when Ducter runs on this
very Mac, so a folder's trouble stands over the places, not under a typed path; for any other computer the path is typed, and this Mac's folders are never offered. On a new Mac, *I have a backup* starts its
Ducter first, which then says which places there are. Walked end to end against real homes on scratch folders (`TestBackupLive`, `TestBackupLiveFlaws`), as the web was: a folder, a night, a new
passphrase, a file that can't be read, a piece and a file gone for good, a newest backup that can't be read, and back on a new home.

**Known limits.** None loses a good backup without a word, except the last, and the first of those about a drive that hides newer ones.
- What is from before a restore or a move is never cleared, nor is the first backup made after one, or after a change of place with the same passphrase: also what the person has deleted in Ducter since. To be rid of it: change the place, with a new passphrase, and delete the folder before.
- A piece's name comes from its content. If this home sends the same bytes as an older backup's on a later night than its first (a file that is put back, say), while that backup is still on its way there, unseen and unnamed, they count as this home's own, and go once no backup it can see or remember needs them. The older backup then lacks them, and that is said.
- A place backups went to before stays on the page also after the person has deleted its folder: a folder that isn't there may only be away. It goes when the disk shows it empty, or when it is chosen again.
- Somebody who can write in the place can put a broken note of a forget there, and words of the agents' records that only an older way of this home had there go for it after 30 days (3 when its bytes are wrong). They could delete them as well. It is said.
- A newer backup that turns up in the folder this home came back from is said only while backups go there. With a new key they go to another folder, and nobody looks into the one before any more.
- A move, unlike a backup, carries neither a file's time, nor whether it can be run, nor empty folders.
- A key file, or one nobody has answered for, that Try again puts into From the backup is readable by its user only, as it was in the home; a name nobody has answered for isn't marked there as one of Ducter's own.
- What is missing and lies in a place backups went to before comes only once backups go there again, or, once there is a new key, by opening that backup as a folder. The page names the place.
- A record of what is missing that is damaged in both copies is said to be damaged for good.
- With backups in a drive's folder or on a disk, a clock that ran far ahead for one night stops the next ones until it says so again or the person presses Back up now: nothing there has a time of its own.
- Forgetting is one thing Ducter does to its own Log. A home put back from an older copy has the words until **Forget again**, or for as long as nobody looks at the page.
- Which disk a folder is on is known by the device. Two volumes of one physical disk (APFS, partitions, btrfs) look like two disks outside a container; inside one, it is said that it can't be told.
- A passphrase that was replaced can go on opening the backups after a home was put back from an older copy, or came back on another computer in between: nobody there knows that it was replaced. After a leak, only a new place with a new key helps, as the docs say.
- A linked folder that leads to a disk with other backups, or old ones of this home's own that it left long ago, takes those along as files.
- A forgotten entry this home doesn't have any more, whose piece in a drive's folder, or in one that may be a drive's, has bad bytes: whether the cloud has it whole nobody can tell from here, so the page goes on saying that it is still there, for as long as that file is. The line has no way out yet (`todo.md`).
- What the drive hides, nobody knows of. A forgetting is said to be finished then, and said again to be not, from the night in which such a piece turns up until it is gone.
- With backups in a drive that hides newer ones, a home put back in one of the two ways nobody can see (*begins anew in a folder*, above) can still take their names and thin them out in the cloud, and then nobody hears of it.
- Letters to other agents (D1265): where nothing can be written beside the data folder (some containers), an older copy of the Log written over the file in place (`cp`) keeps its inode and birth time. Letters sent since the copy was made then count as never sent, and may go twice. With a place beside the folder it is known by the last letter.
- A home that was put back from an older copy of itself after it had taken a new name, or that is restored while the place still lists late after a clock ran ahead, may be told that another computer goes on there. **另外放一份 / Start its own** goes on from there.
- Two copies of one home that both live, with different passphrases: both open the place.
- Choosing the place again right after the home was copied, or while the newest list can't be read, can't tell the two copies apart. The nights after do.
- Two such copies and a wrong clock may take turns at the place.
- Two copies whose Logs are still the same aren't told apart until one of them has something new. Until then, one's backup can take the place of the other's where a listing is late.
- A restored home doesn't know which backups were deleted before it came back, so it can't say that they are gone.
- A file that no backup ever had (a move couldn't read it) is said to be missing for a month.
- In a folder somebody emptied the numbers begin again. A computer that was given up before that makes one more night there; the one in use says so the next.
- Accepted: a stretch of the Log that rots in the place, with the computer lost before the reading back finds it (within 25 days), is lost, and said when it is brought back. No second copy is kept (above).

**Tried against a real server** (MinIO, 2026-12-31, D1256): set up, nights over made-up months with clearing and a new passphrase, restores compared row by row and file by file, the server stopped in the middle of an upload and of a restore, the bucket gone, a quota reached, pieces changed and removed, a key that may only read and one that may not delete, Object Lock, a clock 20 minutes off, plain http and a certificate nobody trusts.

**Not tried:** a provider's own bucket (R2, S3, B2, Aliyun, Tencent: their TLS, limits and account permissions), any real drive but iCloud Drive on one Mac (set up, gone up, brought back into a second home on that Mac), a drive's evictions, a real NAS, the Mac's own question, Windows, a real sleep, a real home. Once by hand, on small made-up volumes: the backups' disk really full, this computer's own disk really full, a folder that is read only.

## One system, not two

- **存一份 / Save a copy is this**, with a folder. `box.md`'s weekly full file is dropped.
- **The one-file bundle stays for what it is good at**: what a move sends, and a file to carry by hand (`ducter move --bundle`).
- One list of what goes along, one check, one arrival. The engine gets its files from the bundle's own collecting.

## Phases

1. **The engine and both stores, nightly**, the row and its page (Mac, web, phone), the passphrase, from a backup on the arrival page, the one word
   after 7 days, `ducter backup` (now, status) for a server. Forgetting reaches the backups. Clearing is on. Proof: two real processes killed at every step, as D1210;
   Windows and Linux; then an S3-compatible server (MinIO) and real restores from it, before anyone is told to rely on it.
2. The passphrase kept in the phone's own keychain or 1Password. The partner's offer.
3. **WebDAV**, by our own client; then Dropbox when somebody asks.
4. **On request:** unsaved work in working copies.

Not planned: continuous copying. A night is the most that can be lost, and what an agent did is mostly in GitHub too.

## Agreed 2026-12-28 (each default)

1. **A folder and a bucket both in the first version?** One engine, so the second is small. *Default: both, the folder first on screen.*
2. **Every night, keeping 7 days, 4 weeks, 6 months?** *Default: yes, no setting for it.*
3. **"All data": is what a move carries enough?** Code and unsaved work in working copies stay out. *Default: yes, said on screen; unsaved work later.*
4. **A passphrase made by Ducter, shown once, and a new one any time while Ducter runs?** Lost with the computer, nothing opens it. *Default: yes.*
5. **Our own small S3 client now, OpenDAL when a store needs it?** *Default: yes.*
6. **Personal cloud drives** (Google Drive, Dropbox and the like), asked for by the author the same day. Phase 1: a drive whose app already keeps a
   folder on this computer is offered by its own name, as a folder. After it: WebDAV by our own client; Dropbox when somebody asks; no sign-in to Google Drive or
   OneDrive; OpenDAL stays out (research/336).
