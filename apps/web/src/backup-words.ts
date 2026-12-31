// D1212: how a backup stands, in words; pure, one place for the row, its page, Find a setting and the
// arrival page. The door's reasons become a sentence and the one thing to do, never a code.
import type { BackupDay, MoveAside } from "@ducter/protocol/src/arrive.ts";
import type { Backing, BackupPlace, BackupView, BackupWhy, Flaws, Known, Late, Left, Missing, PlacePick, Some, Up } from "@ducter/protocol/src/backup.ts";
import { clock, day, when } from "./format.ts";
import type { Strings } from "./i18n.ts";
import { backupWords } from "./i18n-backup.ts";

const DAY = 86_400_000;

/** "昨晚 3:12" / "Last night, 3:12" for the small hours of today, else as every moment is said. */
export function backupWhen(L: Strings, iso: string, now = Date.now()): string {
  const d = new Date(iso), n = new Date(now);
  if (Math.abs(now - +d) < 60_000) return L.t("bk.now"); // one of a time still to come is a wrong clock's, and says its date
  if (d.toDateString() === n.toDateString() && d.getHours() < 6) return L.t("bk.night", clock(iso));
  return cap(when(L, iso, now));
}

/** The same moment inside a sentence. */
export function backupWhenIn(L: Strings, iso: string, now = Date.now()): string {
  const d = new Date(iso);
  return d.toDateString() === new Date(now).toDateString() && d.getHours() < 6 ? L.t("bk.night.in", clock(iso)) : when(L, iso, now);
}

/** Whole days without a backup, never under seven: said only once it is long. */
export const daysWithout = (from: string, now = Date.now()) => Math.max(7, Math.floor((now - Date.parse(from)) / DAY));

/** The row's line: one or two short facts, and whether it is in trouble. */
export function rowFacts(L: Strings, v: BackupView, now = Date.now()): { facts: string[]; bad?: boolean } {
  const b = v.backup;
  if ((b.at === "first" || b.at === "on") && b.trouble?.why === "clock_here") return { facts: [L.t("bk.row.clock")], bad: true };
  switch (b.at) {
    case "off":
      return { facts: [L.t("bk.row.off")] };
    case "shut":
      return { facts: [L.t("bk.why.settings_shut")], bad: true };
    case "checking":
      return b.was ? { facts: [L.t("bk.every"), b.was.name] } : { facts: [L.t("bk.row.checking", b.place.name)] };
    case "passphrase":
      return { facts: [L.t("bk.row.pass")] };
    case "first":
      if (b.trouble?.long) return { facts: [L.t("bk.long", daysWithout(b.trouble.since, now))], bad: true };
      return { facts: [L.t(b.trouble ? "bk.first.wait" : "bk.first"), b.place.name] };
    case "on":
      if (b.trouble?.long) return { facts: [L.t("bk.long", daysWithout(b.last.at, now))], bad: true };
      // A real loss is said here too; a file that can't be read is only on the page.
      return { facts: [backupWhen(L, b.last.at, now), b.flaws?.lost || b.flaws?.gone ? L.t("bk.row.lost") : b.place.name] };
  }
}

/** Find a setting's value. */
export function rowValue(L: Strings, v: BackupView | undefined): string {
  if (!v) return "";
  return v.backup.at === "shut" ? L.t("bk.value.shut") : v.backup.at === "off" ? L.t("setfind.off") : L.t("setfind.on");
}

export interface WhyFacts {
  /** The computer Ducter runs on, and whether it is a Mac. */
  computer: string;
  mac: boolean;
}

/** What is in the way, and the one thing to do. `picking`: said while a place is being chosen, not after a night's try. */
export function whySaid(L: Strings, why: BackupWhy, place: BackupPlace | undefined, f: WhyFacts, picking: boolean | "read" = false): { title: string; how: string } {
  const has = (k: string) => k in backupWords.en;
  const name = place?.name ?? L.t("bk.there");
  const kind = place?.kind ?? "folder";
  const key = has(`bk.why.${why}`) ? why : "failed";
  // Coming back asks less of a key than backing up.
  const how = [...(picking === "read" ? [`bk.do.${key}.read`] : []), `bk.do.${key}.${place?.app}`, `bk.do.${key}.${picking ? "pick" : "night"}`, `bk.do.${key}.${kind}`, `bk.do.${key}.${f.mac ? "mac" : "other"}`, `bk.do.${key}`].find(has)!;
  return { title: L.t(`bk.why.${key}`, key === "no_space" || key === "clock_here" ? f.computer : name), how: L.t(how, key === "not_allowed" || key === "clock" ? f.computer : name) };
}

/** A key said of one thing, or of several: English says them apart. */
export const count = (L: Strings, key: string, n: number, ...args: unknown[]) => L.t(n === 1 ? `${key}.one` : key, ...args);

/** A file as it is called there; what has no name of its own to a person, by what it is. */
const nameIn = (L: Strings, p: string) => (p.startsWith("saved/") ? L.t("bk.flaw.saved") : p === "ducter.db" ? L.t("bk.flaw.small") : p);
/** What came up in a conversation: by its own name, or by what it is, and when. */
function metSaid(L: Strings, x: Known, now: number): string {
  const what = x.kind === "about" && x.name ? L.t("bk.met.about.of", x.name) : (x.name ?? L.t(`bk.met.${x.kind}`));
  return x.at ? L.t(x.task ? "bk.met.task" : "bk.met.in", what, day(L, x.at, now)) : L.t("bk.met.bare", what);
}
/** Names on demand: the first few, the sign-ins and cards as one, and how many more there are. */
export function namesSaid(L: Strings, s: Some, now = Date.now()): string[] {
  const names = [...new Set(s.some.map((p) => (s.known?.[p] ? metSaid(L, s.known[p]!, now) : nameIn(L, p))))];
  return s.n > s.some.length ? [...names, L.t("bk.flaw.more", s.n - s.some.length)] : names;
}

/** How a moment is said where backups are brought back, whole or only its time of day; "" for one that isn't a time. */
export interface MomentSaid {
  whole: (iso: string) => string;
  clock: (iso: string) => string;
}
export const number = (L: Strings, n: number) => new Intl.NumberFormat(L.style.intl).format(n);
/** When a stretch was: within a day the date is said once. "" when its moments aren't known. */
function stretchWhen(L: Strings, m: Missing, say: MomentSaid): string {
  const from = m.from ? say.whole(m.from) : "", to = say.whole(m.to);
  if (!to) return from && L.t("arr.lost.near", from);
  if (!from) return m.from ? L.t("arr.lost.near", to) : L.t("arr.lost.before", to);
  if (from === to) return L.t("arr.lost.near", from);
  const sameDay = new Date(m.from!).toDateString() === new Date(m.to).toDateString();
  return count(L, "arr.lost.span", m.entries, from, sameDay ? say.clock(m.to) : to);
}
/** What of the conversation and the tasks couldn't come back: one stretch with its time, several as their sum and each of
 *  them on demand. The terminal says the same (backup-cmd.ts). */
export function lostSaid(L: Strings, missing: Missing[], say: MomentSaid): { title: string; stretches?: string[] } {
  const n = missing.reduce((s, m) => s + m.entries, 0);
  const when = missing.length === 1 ? stretchWhen(L, missing[0]!, say) : "";
  const title = when ? count(L, "arr.lost.when", n, ...(L.style.spaced ? [number(L, n), when] : [when, number(L, n)])) : count(L, "arr.lost", n, number(L, n));
  return missing.length < 2 ? { title } : { title, stretches: missing.map((m) => count(L, "arr.lost.row", m.entries, cap(stretchWhen(L, m, say) || L.t("arr.lost.some")), number(L, m.entries))) };
}
/** Files that are here as they were at another time: each with when that was. */
export const olderSaid = (L: Strings, o: NonNullable<Left["older"]>, say: (iso: string) => string): string[] => [
  ...o.some.map((x) => (x.torn ? L.t("bk.flaw.older.torn", nameIn(L, x.path)) : x.at && say(x.at) ? L.t("bk.flaw.older.of", nameIn(L, x.path), say(x.at)) : L.t("bk.flaw.older.some", nameIn(L, x.path)))),
  ...(o.n > o.some.length ? [L.t("bk.flaw.more", o.n - o.some.length)] : []),
];
/** What one backup there lacks, said of it before it is chosen: files, those it has only older, then entries. */
export const lacksSaid = (L: Strings, x: BackupDay): string[] => [
  ...(x.without ? [count(L, "arr.found.less", x.without, number(L, x.without))] : []),
  ...(x.older ? [count(L, "arr.found.older", x.older, number(L, x.older))] : []),
  ...(x.missing ? [count(L, "arr.found.gap", x.missing, number(L, x.missing))] : []),
];
/** One that came later: where it lies, whose moment it is, what it is and what to do with it. */
const cameSaid = (L: Strings, x: Late, say: (iso: string) => string) =>
  (x.at && say(x.at) ? L.t("bk.flaw.came.row", x.path, say(x.at)) : L.t("bk.flaw.came.bare", x.path)) + (x.torn ? L.t("bk.flaw.came.torn") : "") + (x.what ? L.t(`bk.flaw.came.${x.what}`) : "");
/** The latest one that lacks no entry, and no more files than this one does: the one to have instead. */
export const wholeInstead = (days: BackupDay[], on: BackupDay | undefined, bad: (x: BackupDay) => boolean): BackupDay | undefined =>
  on?.missing ? days.slice(days.indexOf(on) + 1).find((x) => !bad(x) && !x.missing && (x.without ?? 0) <= (on.without ?? 0)) : undefined;

export interface FlawSaid {
  id: "gone" | "lost" | "note" | "shut" | "kept" | "opens" | "grows" | "unread" | "again" | "left" | "missing" | "older" | "came" | "ready" | "here" | "unknown" | "newer" | "skipped";
  title: string;
  how: string;
  /** Which ones: behind one tap. */
  names?: string[];
  /** Something is lost, or still there that shouldn't be: said like what is in the way. Else a quiet line. */
  loud: boolean;
  /** What puts it right, one press away: `again` also starts Ducter over for what was found. */
  act?: { do: "again" | "forget"; label: string };
}
/** What isn't as it should be although backups go on: the losses first, then what may only be on its way still, what isn't here since it came back, a file that can't be read last. */
export function flawsSaid(L: Strings, x: (Flaws & { left?: Left }) | undefined, place: BackupPlace, f: WhyFacts, now = Date.now(), tried?: BackupView["again"]): FlawSaid[] {
  if (!x) return [];
  const out: FlawSaid[] = [];
  const { gone, lost, note, kept, opens, grows, again, skipped, unread, left, newer, here } = x;
  const say = { whole: (iso: string) => (isNaN(Date.parse(iso)) ? "" : when(L, iso, now)), clock };
  const undeletable = L.t(place.kind === "bucket" ? "bk.flaw.kept.how.bucket" : "bk.flaw.kept.how", place.name);
  if (gone?.length) out.push({ id: "gone", loud: true, title: count(L, "bk.flaw.gone", gone.length, gone.length), how: count(L, "bk.flaw.gone.how", gone.length, place.name), names: gone.map((at) => cap(when(L, at, now))) });
  if (lost) out.push({ id: "lost", loud: true, title: count(L, "bk.flaw.lost", lost.n, lost.n), how: count(L, "bk.flaw.lost.how", lost.n, place.name), names: namesSaid(L, lost) });
  // What helps is said once, under the last of them.
  if (out.length) out.at(-1)!.how += (L.style.spaced ? " " : "") + L.t("bk.flaw.again");
  if (here) {
    const on = (d: string) => day(L, new Date(`${d}T12:00:00`).toISOString(), now);
    const [from, to] = [here.days[0]!, here.days.at(-1)!];
    out.push({ id: "here", loud: true, title: count(L, "bk.flaw.here", here.n, here.n), how: L.t("bk.flaw.here.how", from === to ? on(from) : L.t("bk.flaw.here.span", on(from), on(to))), ...(here.days.length > 2 ? { names: here.days.map((d) => cap(on(d))) } : {}), act: { do: "forget", label: L.t("bk.flaw.here.do") } });
  }
  if (note) out.push({ id: "note", loud: true, title: L.t("bk.flaw.note"), how: L.t("bk.flaw.note.how", place.name) });
  if (kept) out.push({ id: "kept", loud: true, title: L.t("bk.flaw.kept"), how: place.kind === "drive" ? L.t("bk.flaw.kept.how.drive", place.name) : undeletable });
  if (opens) out.push({ id: "opens", loud: true, title: L.t("bk.flaw.opens"), how: place.kind === "drive" ? L.t("bk.flaw.opens.drive", place.name) : undeletable });
  // The two before say the same of the key, for more than room.
  if (grows && !kept && !opens) out.push({ id: "grows", loud: false, title: L.t("bk.flaw.grows"), how: L.t("bk.flaw.grows.how", place.name) });
  if (unread) out.push({ id: "unread", loud: true, title: L.t("bk.flaw.unread", place.name), how: L.t("bk.flaw.unread.how", backupWhenIn(L, unread, now)) });
  const waits = (again?.files?.n ?? 0) + (again?.backups?.length ?? 0);
  if (waits) out.push({ id: "again", loud: false, title: count(L, "bk.flaw.wait", waits, waits), how: place.kind === "bucket" ? L.t("bk.flaw.wait.how.bucket", place.name) : count(L, "bk.flaw.wait.how", waits, place.name), names: [...(again!.backups ?? []).map((at) => L.t("bk.flaw.wait.day", backupWhenIn(L, at, now))), ...(again!.files?.n ? namesSaid(L, again!.files) : [])] });
  const { without, missing, older } = left ?? {};
  if (without) out.push({ id: "left", loud: false, title: count(L, "bk.flaw.left", without.n, without.n), how: count(L, "bk.flaw.left.how", without.n), names: namesSaid(L, without) });
  if (missing) {
    const { title, stretches } = lostSaid(L, missing, say);
    out.push({ id: "missing", loud: false, title, how: without ? "" : L.t("bk.flaw.left.how"), ...(stretches ? { names: stretches } : {}) });
  }
  // What helps, once, under the last of them: here, or where backups went before.
  if (without || missing) {
    const last = out.at(-1)!;
    const places = (all: string[]) => all.join(L.style.spaced ? ", " : "、");
    const none = tried?.at === "asked" && !tried.files && !tried.entries;
    last.how = joined(L, last.how, ...(left!.again && !left!.ready ? [L.t(none ? "bk.flaw.left.none" : left!.stuck ? "bk.flaw.left.stuck" : "bk.flaw.left.again", place.name)] : []), ...(left!.in ? [L.t("bk.flaw.in", places(left!.in))] : []), ...(left!.old ? [L.t("bk.flaw.old", places([...new Set(left!.old.map((x) => x.name))]))] : []));
    if (left!.again && !left!.ready) last.act = { do: "again", label: L.t("bk.again") };
  }
  if (left?.ready) {
    const n = left.ready.files + left.ready.entries;
    out.push({ id: "ready", loud: false, title: count(L, "bk.flaw.ready", n, number(L, n)), how: L.t("bk.flaw.ready.how"), act: { do: "again", label: L.t("bk.flaw.ready.do") } });
  }
  if (older) out.push({ id: "older", loud: false, title: count(L, "bk.flaw.older", older.n, older.n), how: L.t("bk.flaw.older.how"), names: olderSaid(L, older, say.whole) });
  if (left?.damaged) out.push({ id: "unknown", loud: false, title: L.t("bk.flaw.unknown"), how: L.t("bk.flaw.unknown.how") });
  if (left?.came) out.push({ id: "came", loud: false, title: count(L, "bk.flaw.came", left.came.n, left.came.n), how: L.t("bk.flaw.came.how"), names: [...left.came.some.map((x) => cameSaid(L, x, say.whole)), ...(left.came.n > left.came.some.length ? [L.t("bk.flaw.more", left.came.n - left.came.some.length)] : [])] });
  if (newer) out.push({ id: "newer", loud: false, title: L.t("bk.flaw.newer"), how: L.t("bk.flaw.newer.how", place.name, when(L, newer.at, now), when(L, newer.of, now)) });
  if (skipped) out.push({ id: "skipped", loud: false, title: count(L, "bk.flaw.skipped", skipped.n, skipped.n), how: count(L, "bk.flaw.skipped.how", skipped.n, f.computer), names: namesSaid(L, skipped) });
  return out;
}
/** A drive's folder is on that computer, and its own app sends it up from there: whether it has, where that can be seen (D1256). */
export const driveSaid = (L: Strings, first: boolean, place: string, computer: string, up?: Up) =>
  up?.at === "up" ? L.t("bk.drive.up", place) : L.t(up?.at === "unseen" ? "bk.drive.unseen" : first && !up ? "bk.drive.first" : "bk.drive", ...(L.style.spaced ? [place, computer] : [computer, place]), place);
/** The one that is still here, under the last one that left; `first`: none has. "" when there is none. */
export function upSaid(L: Strings, up: Up | undefined, place: string, first: boolean, now = Date.now()): string {
  if (up?.at !== "here") return "";
  if (first) return up.files ? leftSaid(L, up.files) : L.t("bk.up.first", place);
  const of = backupWhenIn(L, up.of, now);
  return up.files ? L.t("bk.up.here.left", of, number(L, up.files)) : L.t("bk.up.here", of);
}
/** How much is still here, while something is in its way. */
export const leftSaid = (L: Strings, files: number) => L.t("bk.up.left", number(L, files));
/** Under what is in the way of a drive: what is still here, and what stays there meanwhile. Nothing goes while files are known to wait; where they can't be counted any more, the last one that went up stays. */
export const waitsSaid = (L: Strings, up: Up | undefined, first: boolean): string[] => (up?.at !== "here" ? [] : up.files ? [leftSaid(L, up.files), ...(first ? [] : [L.t("bk.up.keeps")])] : first ? [] : [L.t("bk.up.last")]);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What a computer had before a Ducter came to it: what of it there is, in one list. */
export const asideSaid = (L: Strings, what: MoveAside["what"]): string => ((names) => (names.length < 2 ? names.join("") : names.slice(0, -1).join(L.style.spaced ? ", " : "、") + L.t("arr.aside.and") + names.at(-1)))(what.map((x) => ({ talk: L.t("arr.aside.talk"), saved: L.t("arr.aside.saved"), files: L.t("arr.aside.files"), settings: L.t("arr.aside.settings") })[x]));

/** What a forgetting adds where backups work: when it leaves them, and who keeps it longer. "" where it isn't so. */
export function forgotSaid(L: Strings, v: BackupView | undefined): string {
  const b = v?.backup;
  if (b?.at !== "on" || b.trouble) return "";
  return b.place.kind === "drive" ? joined(L, L.t("bk.forgot.week"), L.t("bk.forgot.drive")) : L.t("bk.forgot");
}
/** What the new passphrase does to the old one, there: in a folder that syncs, its key file is kept until the new one has surely gone up. */
export const newAsk = (L: Strings, place: BackupPlace, former?: BackupView["former"]) => joined(L, former ? L.t("bk.new.ask.here", place.name) : L.t("bk.new.ask"), L.t(place.kind === "drive" ? "bk.new.drive" : "bk.new.until"));
/** One that has the name of the place there is now is called by its folder. */
export function formerName(L: Strings, x: { name: string; at: string }, now: BackupPlace): string {
  const folder = x.at.split(/[\\/]/).filter(Boolean).at(-1) ?? x.at;
  return x.name !== now.name ? x.name : L.style.spaced ? L.t("bk.former.folder", folder, x.name) : L.t("bk.former.folder", x.name, folder);
}
/** Where backups went before: what the passphrase from then is still good for. */
export const formerKeep = (L: Strings, now: BackupPlace, former?: BackupView["former"]): string =>
  former ? L.t("bk.former.keep", ((names) => (names.length < 2 || !L.style.spaced ? names.join("、") : names.slice(0, -1).join(", ") + L.t("arr.aside.and") + names.at(-1)))([...new Set(former.map((x) => formerName(L, x, now)))])).replace("」 ", "」") : "";
/** The folder is on the home's own disk, or nobody can tell: what that would cost. */
export const hereSaid = (L: Strings, place: BackupPlace, computer: string) => (place.here ? L.t("bk.here", computer) : place.unsure ? L.t("bk.here.unsure") : "");
/** Two sentences on one line, as each language sets them. */
export const joined = (L: Strings, ...s: string[]) => s.filter(Boolean).join(L.style.spaced ? " " : "");

/** The passphrase's page: `keep`, the older one that is still needed, as strong as what losing this one costs; `old`, what those before still open and what to do if somebody else has one, a paragraph each. */
export function passSaid(L: Strings, b: Extract<Backing, { at: "passphrase" }>, former?: BackupView["former"]): { title: string; lead: string; keep?: string; old?: string[] } {
  const until = b.fresh && b.was ? L.t("bk.fresh.until", formerName(L, b.was, b.place)) : "";
  if (!b.passphrase) return { title: L.t("bk.pass.else"), lead: joined(L, L.t("bk.pass.else.how"), until) };
  if (b.fresh) return { title: L.t("bk.pass.anew"), lead: joined(L, L.t("bk.fresh", b.place.name), until), old: [b.was ? L.t("bk.fresh.old.named", formerName(L, b.was, b.place)).replace("」 ", "」") : L.t("bk.fresh.old"), formerKeep(L, b.place, former)].filter(Boolean) };
  return { ...(b.anew ? { title: L.t("bk.pass.anew"), lead: newAsk(L, b.place, former) } : { title: L.t("bk.pass"), lead: L.t("bk.pass.how") }), ...(former ? { keep: formerKeep(L, b.place, former) } : {}) };
}
/** What ended the last try there. `anew`: a new one was asked for here; else "failed" is one that nobody was ever shown. */
export function passWrong(L: Strings, broke: BackupView["broke"], anew: boolean, f: WhyFacts): { title: string; how: string } | undefined {
  if (!broke) return undefined;
  if (broke.why === "failed" && !anew) return { title: L.t("bk.pass.unseen"), how: L.t("bk.pass.unseen.how") };
  const why = whySaid(L, broke.why, broke.place, f);
  return { title: L.t("bk.new.no"), how: L.t("bk.err", why.title, why.how) };
}

/** Which field of the form a reason is about; undefined: it is about the place as a whole. */
export function fieldOf(why: BackupWhy, kind: BackupPlace["kind"]): "address" | "bucket" | "region" | "key" | "folder" | undefined {
  if (kind === "bucket") return why === "unreachable" || why === "bad_place" ? "address" : why === "no_bucket" || why === "no_access" ? "bucket" : why === "region" ? "region" : why === "key_refused" || why === "read_only" ? "key" : undefined;
  if (kind === "folder") return why === "bad_place" || why === "in_drive" || why === "not_there" || why === "not_allowed" ? "folder" : undefined;
  return undefined;
}

// ---------- a place being typed ----------

/** What is typed for a folder or a bucket, on this page only. */
export interface PlaceForm {
  folder: string;
  address: string;
  bucket: string;
  id: string;
  /** Empty again as soon as it was heard. */
  secret: string;
  /** The one sent last, held in this page's memory only, so another try doesn't ask for it again. */
  held?: string;
  /** Asked for only when the store wants its region named and didn't say which one it is. */
  region?: string;
}
/** The region has its field: the store asked for it, now or in an earlier try. */
export const wantsRegion = (f: PlaceForm, why?: BackupWhy) => why === "region" || f.region !== undefined;
export const emptyForm = (): PlaceForm => ({ folder: "", address: "", bucket: "", id: "", secret: "" });

/** The address alone, of a bucket's place with our folder in it. */
export const addressOf = (at: string) => /^https?:\/\/[^/]+/i.exec(at)?.[0] ?? at;
/** An address as it was typed: without http or https, Ducter finds out which. */
export const storeAddress = (s: string) => s.trim().replace(/\/+$/, "");

/** The form as a place, or undefined while something is missing. */
export function formPick(kind: "folder" | "bucket", f: PlaceForm): PlacePick | undefined {
  if (kind === "folder") return f.folder.trim() ? { folder: f.folder.trim() } : undefined;
  const b = { address: storeAddress(f.address), bucket: f.bucket.trim(), id: f.id.trim(), secret: f.secret.trim() || f.held || "" };
  const region = f.region?.trim();
  return b.address && b.bucket && b.id && b.secret ? { bucket: { ...b, ...(region ? { region } : {}) } } : undefined;
}

/** It was heard: the secret leaves the field. */
export function sent(f: PlaceForm) {
  if (f.secret.trim()) f.held = f.secret.trim();
  f.secret = "";
}

// ---------- which page it is ----------

/** What the person opened on the page, beside where the door stands. */
export interface BackupAsk {
  open?: "places" | "folder" | "bucket" | "look";
  /** The ended try they have put away. */
  shut?: string;
  /** What was asked for last is a new passphrase: what ended it is said where it was asked, not over the places. */
  anew?: boolean;
}
export type BackupScreen =
  /** `change`: backups go on meanwhile, so there is a way back to them. */
  | { id: "places" | "folder" | "bucket"; broke?: NonNullable<BackupView["broke"]>; change: boolean }
  | { id: "checking" }
  /** Looking into one of the backups (`BackupView.look`). */
  | { id: "look"; broke?: NonNullable<BackupView["broke"]> }
  | { id: "pass" | "status"; broke?: NonNullable<BackupView["broke"]> };

export const brokeKey = (v: BackupView | undefined) => (v?.broke ? JSON.stringify(v.broke) : undefined);

/** Pure: a try that ended opens where it can be put right: its form, or the places. */
export function backupScreen(v: BackupView, ask: BackupAsk = {}): BackupScreen {
  const at = v.backup.at;
  const goes = at !== "off" && at !== "shut";
  if (at === "checking") return { id: "checking" };
  const broke = v.broke && ask.shut !== brokeKey(v) ? v.broke : undefined;
  if (ask.open === "look" && at === "on") return { id: "look", ...(broke ? { broke } : {}) };
  const open = ask.open === "look" ? undefined : ask.open;
  if (at === "passphrase") return { id: "pass", ...(broke ? { broke } : {}) };
  if (goes && !open && broke && ask.anew) return { id: "status", broke };
  if (goes && !open && !broke) return { id: "status" };
  const kind = broke?.place?.kind;
  const own = broke && (kind === "bucket" || kind === "folder") && fieldOf(broke.why, kind) ? kind : undefined;
  return { id: open ?? own ?? "places", ...(broke ? { broke } : {}), change: goes };
}
