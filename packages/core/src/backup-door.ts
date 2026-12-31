// D1212 (design/backup.md): `/backup` on a running Ducter (packages/protocol/src/backup.ts), and the nights. It shows
// where backups stand, asks for the next step, and starts the process that does it (backup-job.ts); what is true is only
// in backup-home.ts's files. The one thing kept here alone is a passphrase that was just made.
import { basename, dirname, isAbsolute } from "node:path";
import { fill, type LangTag, words } from "@ducter/protocol";
import { readKeys } from "@ducter/protocol/src/keys.ts";
import { BACKUP_PATH, type BackupPlace, type BackupVerb, type BackupView, type BackupWhy, type Going, type PlaceOffer, type Look, type PlacePick, type Some } from "@ducter/protocol/src/backup.ts";
import { isLocalRequest, sameOriginWs, type Gate } from "./auth.ts";
import type { BackupDay } from "@ducter/protocol/src/arrive.ts";
import { type Opened, sweepOpening } from "./backup-back.ts";
import { forgetHere, type BackupSaid, type BackupStatus, BUCKET_ID, BUCKET_SECRET, confirmLock, dropNewLock, handOver, wasHanded, dropNext, flawsOf, isShut, leftHere, BACKUP_LOCK, readConfig, readNext, readSaid, readStatus, stopBackups, TOO_LONG, troubled, writeSaid, writeStatus } from "./backup-home.ts";
import type { Running, StartJob } from "./backup-job.ts";
import { BUILT, isDoubt } from "./backup-clock.ts";
import { tagOf } from "./backup-keys.ts";
import { type Found, findPlaces, offerOf, type PlacesInput } from "./backup-places.ts";
import { standing } from "./backup-up.ts";
import { realClock, type Clock } from "./clock.ts";
import type { Forget } from "./forget.ts";
import { leftView } from "./left-out.ts";
import { jsonWithin } from "./move-net.ts";
import { moveStand, sending } from "./move-state.ts";
import { inQuiet, type Quiet } from "./push.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;
/** Without quiet hours of the person's own. */
const NIGHT = { start: "01:00", end: "06:00" };
/** A job that says nothing for this long is stuck in a disk or a question nobody answers. Counted while this computer
 *  is awake; the slowest single request a night makes takes some 10 minutes, and says so before it begins. */
const STUCK = { run: 20 * MIN, check: 3 * MIN };
/** How soon a drive's folder is looked at again while something in it hasn't gone up: somebody looks at the page, just made, the first day, later. */
const UP = { page: 20_000, soon: MIN, day: 15 * MIN, later: HOUR };
/** Another process is at it (a terminal): no use in asking every minute. */
const BUSY = 10 * MIN;

/** Was `last` before these quiet hours began? */
const isNewNight = (last: number, now: number, night: Quiet) => {
  for (let t = now; t > last; t -= 15 * MIN) if (!inQuiet(t, night)) return true;
  return false;
};
/** Whether it is time: in the quiet hours, once in each, however late the last one was; or at any hour once a day went by without one. A failure waits longer each time. */
export function backupDue(s: BackupStatus, now: number, night: Quiet): boolean {
  const last = s.last ? now - Date.parse(s.last.at) : Infinity;
  if (s.trouble && s.tried && now - Date.parse(s.tried) < Math.min(6 * HOUR, 30 * MIN * 2 ** (s.trouble.tries - 1)) && now >= Date.parse(s.tried)) return false;
  // A clock that was set back must not stop them for good. A computer that sleeps through every night makes one a day
  // after the last all the same, as soon as it is awake.
  return last < 0 || last >= 24 * HOUR || (inQuiet(now, night) && isNewNight(Date.parse(s.last!.at), now, night));
}

const WORDS = {
  zh: {
    line: "已经 {n} 天没备份成了：{why}。",
    why: {
      unreachable: "连不上 {place}",
      not_there: "找不到 {place}",
      disk: "那块硬盘没接上",
      key_refused: "{place} 不认这把钥匙了",
      no_access: "那把钥匙进不了 {place} 了",
      read_only: "那把钥匙不能往 {place} 里写了",
      no_bucket: "{place} 这个存储桶不在了",
      region: "{place} 这个存储桶的区域不对",
      full: "{place} 满了",
      clock: "这台电脑的时间不对，{place} 不收",
      clock_here: "这台电脑的时间不对",
      not_allowed: "这台电脑不让我进 {place}",
      another: "{place} 里的备份，现在由另一台电脑上的 Ducter 接着做",
      newer: "{place} 里有更新版本的 Ducter 做的备份，要先更新",
      key_gone: "这台电脑上，备份的钥匙不见了",
      key_shut: "这台电脑上备份的钥匙现在读不了",
      settings_shut: "这台电脑上备份的设置读不了",
      not_up: "没全传到 {place} 上去，看看它的应用是不是还登录着",
      no_space: "这台电脑的硬盘满了",
      failed: "备份时出了错",
    },
    passphrase: "备份换了新口令，之前的已经不用了。不是你换的话，告诉我。",
    passphraseDrive: "备份换了新口令。在 {place} 里，之前的大约还能用一个星期，等新的传上去。不是你换的话，告诉我。",
    passphraseFormer: "备份换了新口令。{names} 里以前的备份，还是只能用那时的口令打开，别扔掉它。不是你换的话，告诉我。",
    place: "备份改放到 {place} 了。{was} 里的还留着，用那时的口令打开，别扔掉它。不是你改的话，告诉我。",
    skipped: "备份里一直少 {n} 样东西，因为我在这台电脑上读不了：{names}。",
    saved: "存好的登录和卡",
    small: "我自己记的一些事",
    away: "我备份的文件里，有 {n} 个已经不在这台电脑上了：{names}。不是有意删的话，之前的备份里还有。",
    waits: "备份的口令换出来一周了，还没有人说已经抄好。没抄的话，到设置的“备份”里换一个新的：没有口令，谁也打不开备份。",
    waitsNext: "{place} 已经能放备份了，但要有人说新口令抄好了，备份才会去那里。在设置的“备份”里。",
    keyGone: "这台电脑上，备份的钥匙不见了，所以我接不下去了。{place} 里的还在，用你抄下的口令能打开。在设置的“备份”里可以重新开始，会有一个新口令。",
    settings: "这台电脑上，备份的设置（backup.json）读不了了，所以现在没有在备份。已经备份的都还在。在设置的“备份”里重新选一次地方，我就接着备份。",
    clock: "这台电脑的时间不对，比上一份备份还早，所以我先停下了备份：时间不对的时候，我怕删错东西。把时间调对，我就接着备份。时间要是没错，在设置的“备份”里点一下“现在备份一次”。",
    clockFirst: "这台电脑的时间不对，所以我没有备份：时间不对的时候，我怕删错东西。把时间调对，我就开始备份。",
    kept: "让我忘掉的那些 AI 记录里的内容，还留在 {place} 的旧备份里，我在那里删不掉。",
    keptDrive: "让我忘掉的那些 AI 记录里的内容，还留在 {place} 的旧备份里。改过的传上去以后，旧的才会去掉。",
    note: "{place} 里有一条“忘掉”的记录坏了，我查不出忘的是什么。要是你在别的电脑上让我忘掉过 AI 记录里的内容，在这台上再忘一次。",
    newer: "{place} 里出现了一份 {at} 的备份，比我恢复时用的 {of} 那份新。这里要是少了什么，可以在设置的“备份”里把那份打开成一个文件夹看看。它会一直留着，我不清理。",
  },
  en: {
    line: "I haven't managed a backup for {n} days: {why}.",
    why: {
      unreachable: "I can't reach {place}",
      not_there: "I can't find {place}",
      disk: "the disk isn't plugged in",
      key_refused: "{place} no longer takes the key",
      no_access: "the key can't get into {place} any more",
      read_only: "the key may no longer write in {place}",
      no_bucket: "the bucket {place} isn't there any more",
      region: "the bucket {place} is in another region",
      full: "{place} is full",
      clock: "this computer's clock is wrong, so {place} refuses it",
      clock_here: "this computer's clock is wrong",
      not_allowed: "this computer doesn't let me into {place}",
      another: "Ducter on another computer goes on with the backups in {place} now",
      newer: "{place} has backups made by a newer Ducter, so this one has to be updated first",
      key_gone: "the backups' key is no longer on this computer",
      key_shut: "I can't read the backups' key on this computer",
      settings_shut: "I can't read the backups' settings on this computer",
      not_up: "not all of it has gone up to {place}. See whether its app is still signed in",
      no_space: "this computer's disk is full",
      failed: "something went wrong while making it",
    },
    passphrase: "Your backups have a new passphrase, and the one before is no longer in use. If that wasn't you, tell me.",
    passphraseDrive: "Your backups have a new passphrase. In {place} the one before goes on opening them for about a week, until the new one has surely gone up. If that wasn't you, tell me.",
    passphraseFormer: "Your backups have a new passphrase. The older ones in {names} still open only with the passphrase you had then, so keep it. If that wasn't you, tell me.",
    place: "Your backups go to {place} now. What's in {was} stays there, and opens with the passphrase you had then, so keep it. If that wasn't you, tell me.",
    skipped: "My backups keep missing {n} things, because I can't read them on this computer: {names}.",
    saved: "saved sign-ins and cards",
    small: "some notes of my own",
    away: "{n} of the files I back up are no longer on this computer: {names}. If you didn't mean to delete them, the backups from before still have them.",
    waits: "Your backups' passphrase was made a week ago, and nobody has said that it is written down. If it isn't, make a new one in Settings, under Backup. Without a passphrase nobody can open them.",
    waitsNext: "{place} is ready for your backups, but nothing goes there until somebody says that its passphrase is written down. That is in Settings, under Backup.",
    keyGone: "The backups' key is no longer on this computer, so I can't go on with them. What's in {place} is still there, and opens with the passphrase you wrote down. In Settings, under Backup, you can start again, with a new passphrase.",
    settings: "I can't read my backup settings on this computer any more (backup.json), so nothing is being backed up. What was backed up is still there. Choose the place again in Settings, under Backup, and I'll go on.",
    clock: "This computer's clock is wrong: it's earlier than the last backup. I've stopped backing up, so that nothing is deleted by a wrong date. Set the clock right and I'll go on. If it is right after all, press Back up now in Settings, under Backup.",
    clockFirst: "This computer's clock is wrong, so I'm not backing up: nothing should be deleted by a wrong date. Set the clock right and I'll begin.",
    kept: "What you had me forget of your agents' records is still in older backups in {place}. I can't delete it there.",
    keptDrive: "What you had me forget of your agents' records is still in older backups in {place}. It goes once the changed ones have reached the cloud.",
    note: "A note in {place} of something you had me forget went bad, and I can't tell what it was about. If you had me forget any of your agents' records on another computer, have me forget it on this one too.",
    newer: "A backup of {at} has turned up in {place}. I came back from an older one, of {of}. If something is missing here, open that one in a folder and look: in Settings, under Backup. It stays there: I won't clear it.",
  },
};
export function troubleWords(why: BackupWhy, place: BackupPlace, days: number, lang: LangTag): string {
  const w = words(WORDS, lang);
  const said: Record<string, string> = w.why;
  return fill(w.line, { n: String(days), why: fill(said[why === "not_there" && place.kind === "disk" ? "disk" : why] ?? said.failed!, { place: place.name }) });
}

/** Somebody made a new passphrase or chose another place: said once, so nobody else can do it unseen. */
export function toldWords(t: NonNullable<BackupSaid["tell"]>, lang: LangTag, at?: BackupPlace, former: string[] = []): string {
  const w = words(WORDS, lang);
  const names = [...new Set(former)].join(lang.startsWith("zh") ? "、" : ", ");
  return t.what === "passphrase" ? fill(former.length ? w.passphraseFormer : at?.kind === "drive" ? w.passphraseDrive : w.passphrase, { place: at?.name ?? "", names }) : fill(w.place, { place: t.place, was: t.was });
}
/** What it left out, or what isn't here any more. */
export const someWords = (line: "skipped" | "away", s: Some, lang: LangTag): string => fill(words(WORDS, lang)[line], { n: String(s.n), names: namesIn(s, lang) });
/** A line that is about the place alone. */
export const placeWords = (line: "kept" | "keptDrive" | "keyGone" | "note", place: BackupPlace, lang: LangTag): string => fill(words(WORDS, lang)[line], { place: place.name });
const namesIn = (s: Some, lang: LangTag): string => {
  const names = [...new Set(s.some.map((p) => (p.startsWith("saved/") ? words(WORDS, lang).saved : p === "ducter.db" ? words(WORDS, lang).small : p)))].slice(0, 3);
  return names.join(lang.startsWith("zh") ? "、" : ", ") + (s.n > names.length ? "…" : "");
};
/** `last`: there is a backup already. */
export const clockWords = (last: boolean, lang: LangTag): string => words(WORDS, lang)[last ? "clock" : "clockFirst"];
/** `next`: a new place that waits for it. */
export const waitsWords = (next: BackupPlace | undefined, lang: LangTag): string => ((w) => (next ? fill(w.waitsNext, { place: next.name }) : w.waits))(words(WORDS, lang));
export function newerWords(n: { at: string; of: string }, place: BackupPlace, zone: string, lang: LangTag): string {
  const day = (iso: string) => new Intl.DateTimeFormat(lang, { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone }).format(new Date(iso));
  return fill(words(WORDS, lang).newer, { place: place.name, at: day(n.at), of: day(n.of) });
}

export interface BackupDoorInput {
  dataDir: string;
  gate(): Gate | undefined;
  start: StartJob;
  /** A move is on its way, or another Ducter is about to take this one's place: nothing is made meanwhile. */
  frozen(): boolean;
  quiet(): Quiet | null;
  zone(): string;
  clock?: Clock;
  /** The partner says one line, when there is room for one. False: not now. */
  say(text: (lang: LangTag) => string): boolean;
  /** Forgotten in this Ducter's own Log, as it was before (log.ts `forget`). */
  forget(again: Forget[]): void;
  /** Nothing works just now, so starting over is nobody's wait. */
  idle(): boolean;
  /** Ducter starts over: what Try again found goes in then (left-out.ts `settleAgain`). */
  restart(): void;
  env?: Record<string, string | undefined>;
  platform?: string;
  places?: Omit<PlacesInput, "dataDir">;
  /** How long a new passphrase may take. */
  giveUpMs?: number;
}
export interface BackupDoor {
  /** Undefined: not a backup's. */
  handle(req: Request, peer: string | undefined): Promise<Response> | undefined;
  /** What this computer has, by name. */
  offers(): Promise<PlaceOffer[]>;
  /** Something of a backup is being written, here or in the place, by this Ducter or a terminal. */
  busy(): boolean;
  /** Stops what is being made now: a move begins. The next time it goes on. */
  rest(): void;
  stop(): void;
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export function offersOf(dataDir: string, o: Omit<PlacesInput, "dataDir"> = {}): { offers(): Promise<PlaceOffer[]>; known(): Found[] } {
  let had: { at: number; found: Promise<Found[]> } | undefined;
  let known: Found[] = [];
  return {
    async offers() {
      if (!had || Date.now() - had.at > 5000) had = { at: Date.now(), found: findPlaces({ ...o, dataDir }) };
      return (known = await had.found).map(offerOf);
    },
    known: () => known,
  };
}
/** The place as it is said while it is being looked at. */
export function guess(pick: PlacePick, known: Found[]): BackupPlace {
  if ("bucket" in pick) return { kind: "bucket", name: pick.bucket.bucket, at: pick.bucket.address };
  if ("folder" in pick) return { kind: "folder", name: basename(pick.folder) || pick.folder, at: pick.folder };
  const f = known.find((k) => k.id === pick.offer);
  return f ? { kind: f.kind, name: f.name, ...(f.app ? { app: f.app } : {}), ...(f.account ? { account: f.account } : {}), at: f.path } : { kind: "folder", name: "?", at: "" };
}
/** A pick as it came from outside; undefined: not one. */
export function pickOf(x: unknown): PlacePick | undefined {
  if (!x || typeof x !== "object") return undefined;
  const p = x as Record<string, unknown>;
  const text = (v: unknown, max = 1024): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
  if (text(p.offer)) return { offer: p.offer };
  if (text(p.folder, 4096)) return { folder: p.folder };
  const b = p.bucket as Record<string, unknown> | undefined;
  if (b && typeof b === "object" && [b.address, b.bucket, b.id, b.secret].every((v) => typeof v === "string" && v.length <= 1024) && (b.region === undefined || text(b.region, 100))) return { bucket: { address: b.address as string, bucket: b.bucket as string, id: b.id as string, secret: b.secret as string, ...(b.region ? { region: b.region as string } : {}) } };
  return undefined;
}
export const mayAsk = (pick: PlacePick, since: number, platform: string = process.platform) => platform === "darwin" && !("bucket" in pick) && Date.now() - since > 4000;

export function createBackupDoor(o: BackupDoorInput): BackupDoor {
  const { dataDir } = o;
  const clock = o.clock ?? realClock;
  const env = o.env ?? process.env;
  const places = offersOf(dataDir, o.places);
  let checking: { job: Running<{ do: "use"; pick: PlacePick }>; pick: PlacePick; place: BackupPlace; since: number; quiet: number } | undefined;
  interface Making {
    job: Running<{ do: "run" }>;
    going?: Going;
    /** For how long it has said nothing, while this computer was awake. */
    quiet: number;
    /** The last one made when it began. */
    before?: string;
    /** Asked for one more while this one, made already, was still being read back: what changed since isn't in it. */
    more?: boolean;
  }
  let running: Making | undefined;
  let shown: { passphrase: string; who: string; anew: boolean } | undefined;
  /** Who was shown one that isn't it any more, and hasn't looked since. */
  const stale = new Set<string>();
  function unshow(): void {
    if (shown) stale.add(shown.who);
    shown = undefined;
  }
  function show(passphrase: string, who: string, anew: boolean): void {
    unshow();
    stale.delete(who);
    shown = { passphrase, who, anew };
    handOver(dataDir);
  }
  let broke: BackupView["broke"];
  let look: Look | undefined;
  let looking: Running<{ do: "days" } | { do: "open"; id: string }> | undefined;
  function endLook(): void {
    looking?.kill();
    looking = look = undefined;
  }
  async function peek(job: { do: "days" } | { do: "open"; id: string; lang?: string }, first: Look, end: (r: unknown) => Look): Promise<void> {
    endLook();
    look = first;
    const mine = (looking = o.start(dataDir, job, (s) => void (looking === mine && look?.at === "opening" && !s.alive && (look = { ...look, done: s.done, size: s.size }))));
    const ended = mine.end.then((r) => {
      if (looking !== mine) return job.do === "open" ? sweepOpening(o.places ? { places: o.places } : {}) : undefined;
      looking = undefined;
      look = r?.ok ? end(r) : undefined;
      if (!r?.ok) broke = { why: r?.why ?? "failed", ...((p) => (p ? { place: p } : {}))(readConfig(dataDir)?.on?.place) };
    });
    await Promise.race([ended, Bun.sleep(1500)]);
  }
  interface Asking {
    job: Running<{ do: "again" }>;
    quiet: number;
  }
  let asking: Asking | undefined;
  let again: BackupView["again"];
  let stopped = false;
  /** The place that was just refused because this Ducter goes on there from another computer: `fresh` alone means that one. */
  let pending: PlacePick | undefined;
  /** Not before this has gone by. A clock that was set back since doesn't make it longer. */
  let hold = { from: 0, until: 0 };
  const holdOff = (ms: number) => void (hold = { from: clock.now(), until: clock.now() + ms });
  const held = () => clock.now() >= hold.from && clock.now() < hold.until;
  /** So many tries in a row found this computer's clock to be one that can't be right. Kept here alone: nothing gets a date from it. */
  let wrong = 0;
  /** A failure is kept here too: with this computer's disk full its file can't be. */
  let kept: BackupStatus | undefined;
  const status = (): BackupStatus => {
    const s = readStatus(dataDir);
    return kept && (s.tried ?? "") < kept.tried! ? { ...s, tried: kept.tried!, trouble: kept.trouble! } : s;
  };
  function failed(why: BackupWhy): void {
    if (why === "clock_here" || isDoubt(clock.now(), status().last?.at)) return void (wrong++, holdOff(HOUR));
    kept = troubled(status(), why, clock.now());
    try {
      writeStatus(dataDir, kept);
    } catch (e) {
      console.warn("[backup]", (e as Error).message);
    }
  }

  const may = () => !stopped && !o.frozen() && moveStand(dataDir) === "home" && !sending(dataDir);

  async function view(who: string): Promise<BackupView> {
    const next = readNext(dataDir);
    const c = readConfig(dataDir);
    const said = { ...((left) => (left ? { left } : {}))(leftHere(dataDir, clock.now())), ...(c?.former?.length ? { former: c.former.map(({ place: { name, at } }) => ({ name, at })) } : {}), ...(broke ? { broke } : {}), ...(look ? { look } : {}), ...(again ? { again } : {}) };
    const words = shown?.who === who ? { passphrase: shown.passphrase } : {};
    if (checking) return { backup: { at: "checking", place: checking.place, ...(mayAsk(checking.pick, checking.since, o.platform) ? { asks: true } : {}), ...(c?.on ? { was: c.on.place } : {}) }, ...said };
    if (next) return { backup: { at: "passphrase", place: next.place, ...words, fresh: true, ...(c?.on ? { was: c.on.place } : {}) }, ...said };
    if (isShut(dataDir)) return { backup: { at: "shut", offers: await places.offers() }, ...said };
    if (!c?.on) return { backup: { at: "off", offers: await places.offers(), ...(c?.left ? { left: { place: c.left.place, ...(c.left.last ? { last: c.left.last } : {}) } } : {}) }, ...said };
    const place = c.on.place;
    const s = status();
    if (!c.written) return { backup: { at: "passphrase", place, ...words, ...((shown ? shown.anew : s.last) ? { anew: true } : {}) }, ...said };
    const stands = standing(dataDir, s, c, clock.now());
    if (stands.up?.at === "here" || stands.look) lookUp(UP.page);
    const more = { ...(stands.up ? { up: stands.up } : {}), ...(running ? { going: running.going ?? { done: 0, size: 0 } } : {}), ...(wrong ? { trouble: { why: "clock_here" as const, since: s.last?.at ?? new Date(BUILT).toISOString() } } : s.trouble ? { trouble: { why: s.trouble.why, since: s.trouble.since, ...(s.trouble.days.length >= TOO_LONG ? { long: true } : {}) } } : stands.trouble ? { trouble: stands.trouble } : {}) };
    const offers = await places.offers();
    const flaws = flawsOf(s, clock.now(), dataDir);
    if (s.aside) Object.assign(said, { aside: s.aside });
    return { backup: stands.last ? { at: "on", place, last: stands.last, ...more, offers, ...(flaws ? { flaws } : {}) } : { at: "first", place, ...more, offers }, ...said };
  }

  function make(sure = false): void {
    if (running || asking || !may() || !readConfig(dataDir)?.on) return;
    const before = readStatus(dataDir).tried;
    const mine = { quiet: 0, before: readStatus(dataDir).last?.name } as Making;
    try {
      mine.job = o.start(dataDir, { do: "run", ...(sure ? { sure } : {}) }, (s) => ((mine.quiet = 0), s.alive || (mine.going = { done: s.done, size: s.size })));
    } catch (e) {
      console.warn("[backup]", (e as Error).message);
      return failed("failed");
    }
    running = mine;
    void mine.job.end.then((r) => {
      if (running !== mine) return; // stopped from here
      running = undefined;
      // One that ends without a word, or couldn't write its own, has failed all the same.
      if (r?.ok || (r && "why" in r && r.why !== "clock_here" && !isDoubt(clock.now(), status().last?.at))) wrong = 0; // it is right by now, whatever else is in the way
      if (!r) failed("failed");
      else if (!r.ok && "quiet" in r) holdOff(BUSY);
      else if (!r.ok && readStatus(dataDir).tried === before) failed(r.why);
      else if (r.ok && mine.more) make(true);
    });
  }
  let upping: { job: Running<{ do: "up" }>; quiet: number } | undefined;
  let looked = 0;
  /** Looks at a drive's folder again, if the last look is `every` ago. */
  function lookUp(every: number): void {
    if (upping || running || asking || checking || !may() || (clock.now() >= looked && clock.now() - looked < every)) return;
    looked = clock.now();
    try {
      const mine = { job: o.start(dataDir, { do: "up" }, () => void (mine.quiet = 0)), quiet: 0 };
      upping = mine;
      void mine.job.end.then(() => void (upping === mine && (upping = undefined)));
    } catch (e) {
      console.warn("[backup]", (e as Error).message); // the last look stands
    }
  }
  function rest(): void {
    running?.job.kill();
    running = undefined;
  }

  async function use(pick: PlacePick, fresh: boolean, who: string): Promise<void> {
    checking?.job.kill();
    await places.offers();
    const mine = { pick, place: guess(pick, places.known()), since: Date.now(), quiet: 0 } as NonNullable<typeof checking>;
    const job = (mine.job = o.start(dataDir, { do: "use", pick, ...(fresh ? { fresh } : {}) }, () => void (mine.quiet = 0)));
    checking = mine;
    pending = undefined;
    const on = Boolean(readConfig(dataDir)?.on);
    rest(); // it would write its own end over the new beginning
    const ended = job.end.then((r) => {
      if (checking !== mine) return;
      checking = undefined;
      if (r && !r.ok && r.why === "another") pending = pick;
      if (!r?.ok) broke = { why: r?.why ?? "failed", place: mine.place, ...(r?.last ? { last: r.last } : {}) };
      else if (r.passphrase) show(r.passphrase, who, false);
      else if (!on) unshow();
      make();
    });
    await Promise.race([ended, Bun.sleep(1500)]); // most answer at once, and that is this answer
  }

  /** The place there is, as a pick: to begin a folder of its own beside the one that goes on there, or that nobody can go on with any more. */
  function thisPlace(): PlacePick | undefined {
    const c = readConfig(dataDir);
    if (!c?.on || !["another", "key_gone"].includes(status().trouble?.why ?? "")) return undefined;
    const w = c.on.where;
    if ("root" in w) return { folder: dirname(w.root) };
    const k = readKeys(dataDir);
    return { bucket: { address: w.bucket.endpoint, bucket: w.bucket.bucket, region: w.bucket.region, id: k[BUCKET_ID] ?? "", secret: k[BUCKET_SECRET] ?? "" } };
  }

  async function askAgain(): Promise<void> {
    if (!readConfig(dataDir)?.on || checking || asking || !may()) return;
    if (leftView(dataDir).ready) return o.restart();
    rest(); // one at a time; the night is due again after
    again = { at: "asking" };
    const mine = { quiet: 0 } as Asking;
    mine.job = o.start(dataDir, { do: "again" }, () => void (mine.quiet = 0));
    asking = mine;
    const ended = mine.job.end.then((r) => {
      if (asking !== mine) return;
      asking = again = undefined;
      if (!r?.ok) broke = { why: r?.why ?? "failed", ...((p) => (p ? { place: p } : {}))(readConfig(dataDir)?.on?.place) };
      else {
        again = { at: "asked", files: r.files, entries: r.entries };
        if ((r.files || r.entries) && o.idle()) o.restart();
      }
    });
    await Promise.race([ended, Bun.sleep(1500)]);
  }

  async function act(v: BackupVerb, who: string): Promise<Response> {
    broke = undefined;
    if (!asking) again = undefined;
    switch (v.do) {
      case "use": {
        const pick = v.place === undefined ? (v.fresh === true ? (pending ?? thisPlace()) : undefined) : pickOf(v.place);
        if (!pick) return json({ error: "bad_request" }, 400);
        if (!may()) broke = { why: "failed" };
        else if ("folder" in pick && !isAbsolute(pick.folder)) broke = { why: "bad_place", place: guess(pick, []) };
        else await use(pick, v.fresh === true, who);
        break;
      }
      case "cancel":
        checking?.job.kill();
        checking = undefined;
        if (readNext(dataDir)) dropNext(dataDir), unshow();
        make();
        break;
      case "written": {
        // Another device can say it, and this one after a restart. Not of one that nobody ever got, nor who still has an older one on their screen.
        const waits = readNext(dataDir)?.place ?? readConfig(dataDir)?.on?.place;
        if (stale.delete(who)) break;
        if (!wasHanded(dataDir)) {
          if (waits && !readConfig(dataDir)?.written) broke = { why: "failed", place: waits };
          break;
        }
        const change = Boolean(readNext(dataDir));
        if (change) rest(); // a night to the old place would say its end of the new one
        // The one before opens nothing any more from here on; if the place isn't there now, the next night takes it out.
        if (confirmLock(dataDir) && may())
          try {
            void o.start(dataDir, { do: "settle" }, () => {}).end;
          } catch {}
        unshow();
        if (change) make();
        break;
      }
      case "new_passphrase": {
        const next = readNext(dataDir);
        const c = readConfig(dataDir);
        const place = next?.place ?? c?.on?.place;
        if (!place || checking || !may()) break;
        const anew = !next && Boolean(readStatus(dataDir).last);
        // Killed half way, the one on the screen may be the one that opens nothing.
        if (next || !(c!.written || c!.ways.fresh)) unshow();
        const job = o.start(dataDir, { do: "relock" }, () => {});
        // Given up on, it is stopped: a passphrase nobody was shown must not come to be later.
        let r = await Promise.race([job.end, Bun.sleep(o.giveUpMs ?? 50_000).then(() => job.kill())]);
        if (!r) r = await Promise.race([job.end, Bun.sleep(1000).then(() => undefined)]);
        if (!r?.ok) dropNewLock(dataDir);
        if (r?.ok) show(r.passphrase, who, anew);
        else broke = { why: r?.why ?? "unreachable", place };
        break;
      }
      case "now":
        if (running) running.more ||= readStatus(dataDir).last?.name !== running.before;
        else if (!checking) make(true);
        break;
      case "again":
        await askAgain();
        break;
      case "forget":
        forgetHere(dataDir, o.forget);
        break;
      case "days":
        if (readConfig(dataDir)?.on) await peek({ do: "days" }, { at: "listing" }, (r) => ({ at: "days", backups: (r as { backups: BackupDay[] }).backups }));
        break;
      case "open": {
        const of = typeof v.id === "string" && look?.at === "days" ? look.backups.find((b) => b.id === v.id) : undefined;
        if (!of) return json({ error: "bad_request" }, 400);
        await peek({ do: "open", id: of.id, ...(typeof v.lang === "string" ? { lang: v.lang } : {}) }, { at: "opening", of: of.at, done: 0, size: 0 }, (r) => ((x) => ({ at: "opened", folder: x.at, of: x.of, ...(x.without ? { without: x.without } : {}), ...(x.older ? { older: x.older } : {}), ...(x.shut ? { shut: x.shut } : {}), ...(x.missing ? { missing: x.missing } : {}) }))(r as Extract<Opened, { ok: true }>));
        break;
      }
      case "close":
        endLook();
        break;
      case "stop":
        endLook();
        asking?.job.kill();
        asking = again = undefined;
        checking?.job.kill();
        checking = undefined;
        rest();
        unshow();
        if (may()) stopBackups(dataDir);
        break;
      default:
        return json({ error: "bad_request" }, 400);
    }
    return json(await view(who));
  }

  async function door(req: Request, peer: string | undefined): Promise<Response> {
    const local = isLocalRequest(req, peer) && env.DUCTER_LOCAL_TRUST !== "off";
    const device = local ? undefined : o.gate()?.deviceOf(req);
    if (local ? !sameOriginWs(req) : device?.kind !== "client") return json({ error: local ? "forbidden" : "unauthorized" }, local ? 403 : 401);
    const who = device?.id ?? "local";
    if (req.method === "GET") stale.delete(who);
    if (req.method === "GET") return json(await view(who));
    const v = req.method === "POST" ? ((await jsonWithin(req, 16_384)) as BackupVerb | undefined) : undefined;
    if (!v || typeof v !== "object" || typeof v.do !== "string") return json({ error: "bad_request" }, 400);
    return act(v, who);
  }

  // ---------- the nights ----------

  /** One thing at most, when there is room for it; each of them once for each time it begins. */
  let unsaved: BackupSaid | undefined; // the same: said, and this disk was full
  function speak(s: BackupStatus, place: BackupPlace | undefined): void {
    const save = () => (writeSaid(dataDir, unsaved!), (unsaved = undefined));
    if (unsaved) save(); // nothing is said twice: until this works, nothing more is
    const said = readSaid(dataDir);
    const long = (since: string | undefined) => Boolean(since && clock.now() - Date.parse(since) >= TOO_LONG * 24 * HOUR);
    const t = s.trouble;
    const f = s.flaws;
    const { tell } = said;
    const next = readNext(dataDir);
    const c = readConfig(dataDir);
    // Counted from when it was first seen to wait; a clock that was ahead then begins again.
    const up = standing(dataDir, s, c, clock.now());
    const id = next ? tagOf(next.lock) : c && !c.written ? tagOf(c.ways.fresh ?? c.ways.lock) : undefined;
    if (said.waits?.id !== id || (said.waits && Date.parse(said.waits.since) > clock.now())) return writeSaid(dataDir, { ...said, waits: id ? { id, since: new Date(clock.now()).toISOString() } : undefined });
    const w = said.waits;
    if (said.clock && !wrong && s.last) return writeSaid(dataDir, { ...said, clock: undefined });
    const once = (k: "trouble" | "newer" | "note" | "away" | "skipped" | "kept", at: string | undefined | false, text: (lang: LangTag) => string) => (at && said[k] !== at ? { said: { ...said, [k]: at }, text } : undefined);
    const now = !place
      ? once("trouble", t?.since, (lang) => words(WORDS, lang).settings)
      : // A small computer has no time at all until it has asked for it: never at the first tries.
        (wrong >= 3 && !said.clock && { said: { ...said, clock: true as const }, text: (lang: LangTag) => clockWords(Boolean(s.last), lang) }) ||
        (tell && { said: { ...said, tell: undefined }, text: (lang: LangTag) => toldWords(tell, lang, place, c?.former?.map((x) => x.place.name)) }) ||
        once("newer", f?.newer?.at, (lang) => newerWords(f!.newer!, place, o.zone(), lang)) ||
        // It doesn't pass, and only the person can begin again. Anything else never at the first failure: a disk in a drawer is life.
        once("trouble", t?.why === "key_gone" && t.since, (lang) => placeWords("keyGone", place, lang)) ||
        once("trouble", !t && up.trouble?.long && up.trouble.since, (lang) => troubleWords("not_up", place, Math.max(TOO_LONG, Math.floor((clock.now() - Date.parse(up.last?.at ?? up.trouble!.since)) / (24 * HOUR))), lang)) ||
        once("trouble", t && t.days.length >= TOO_LONG && t.since, (lang) => troubleWords(t!.why, place, Math.max(TOO_LONG, Math.floor((clock.now() - Date.parse(s.last?.at ?? t!.since)) / (24 * HOUR))), lang)) ||
        once("away", f?.away?.at, (lang) => someWords("away", f!.away!, lang)) ||
        (w && !w.said && long(w.since) && { said: { ...said, waits: { ...w, said: true as const } }, text: (lang: LangTag) => waitsWords(next?.place, lang) }) ||
        once("note", f?.note, (lang) => placeWords("note", place, lang)) ||
        once("skipped", f?.skipped && long(f.since) && f.since, (lang) => someWords("skipped", f!.skipped!, lang)) ||
        once("kept", long(f?.kept) && f!.kept, (lang) => placeWords(place.kind === "drive" ? "keptDrive" : "kept", place, lang));
    if (!now || !o.say(now.text)) return;
    unsaved = now.said;
    save();
  }
  let ticked = Date.now();
  function tick(): void {
    if (stopped) return;
    // A computer that slept between two ticks didn't wait for anything meanwhile.
    const awake = Math.min(Date.now() - ticked, 2 * MIN);
    ticked = Date.now();
    if (checking) checking.quiet += awake;
    if (running) running.quiet += awake;
    if (asking) asking.quiet += awake;
    if (upping && (upping.quiet += awake) > STUCK.check) upping.job.kill(), (upping = undefined);
    try {
      if (checking && checking.quiet > STUCK.check) {
        const { pick, place, job } = checking;
        job.kill();
        checking = undefined;
        broke = { why: "bucket" in pick ? "unreachable" : (o.platform ?? process.platform) === "darwin" ? "not_allowed" : "not_there", place };
      }
      const c = readConfig(dataDir);
      if (asking && asking.quiet > STUCK.run) {
        asking.job.kill();
        asking = again = undefined;
        broke = { why: "unreachable", ...(c?.on ? { place: c.on.place } : {}) };
      }
      if (c?.on) {
        if (running && running.quiet > STUCK.run) {
          rest();
          failed(c.on.place.kind === "bucket" ? "unreachable" : "not_there");
        }
        const s = status();
        if (!running && !checking && !asking && !held() && backupDue(s, clock.now(), o.quiet() ?? { ...NIGHT, tz: o.zone() })) make();
        const up = standing(dataDir, s, c, clock.now());
        const age = up.up?.at === "here" ? clock.now() - Date.parse(up.up.of) : undefined;
        if (up.look) lookUp(UP.soon);
        else if (age !== undefined) lookUp(up.trouble ? UP.later : age < 10 * MIN ? UP.soon : UP.day);
        speak(s, c.on.place);
      } else if (isShut(dataDir)) {
        if (status().trouble?.why !== "settings_shut") failed("settings_shut");
        speak(status(), undefined);
      } else {
        const next = readNext(dataDir);
        if (next) speak({}, next.place);
      }
    } catch (e) {
      console.warn("[backup]", (e as Error).message);
    }
    timer = clock.setTimeout(tick, MIN);
    (timer as { unref?: () => void }).unref?.();
  }
  let timer: unknown = clock.setTimeout(tick, 20_000); // after the start, not in it
  (timer as { unref?: () => void }).unref?.();

  return {
    handle: (req, peer) => (new URL(req.url).pathname === BACKUP_PATH ? door(req, peer) : undefined),
    offers: places.offers,
    busy: () => Boolean(running || asking || checking || sending(dataDir, BACKUP_LOCK)),
    rest,
    stop() {
      stopped = true;
      clock.clearTimeout(timer);
      checking?.job.kill();
      checking = undefined;
      endLook();
      asking?.job.kill();
      asking = undefined;
      upping?.job.kill();
      upping = undefined;
      rest();
    },
  };
}
