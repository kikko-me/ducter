// D1212 (design/backup.md): backups, as the screens see them. One small HTTP door on a running Ducter, like a
// move's (arrive.ts): GET says where backups stand, POST is one verb and answers with the same view. For a paired
// device or this computer itself. Bringing a backup back is the arrival's own door (`/move`), with the same places.
import type { BackupDay } from "./arrive.ts";
export const BACKUP_PATH = "/backup";

/** What is in the way. The place's name goes in the words; none of them loses anything. */
export type BackupWhy =
  /** Nothing answers there (a bucket). */
  | "unreachable"
  /** The folder isn't there now: a disk that isn't plugged in, a NAS that is off, an app that was taken away. */
  | "not_there"
  /** The store doesn't know this key: its id or its secret isn't right. */
  | "key_refused"
  /** It knows the key, and that one can't get into this bucket: another name, or no right to read. */
  | "no_access"
  /** The key gets in and reads, and may not write. */
  | "read_only"
  | "no_bucket"
  /** The store wants its region named and didn't say which one (when it says, Ducter uses that by itself). */
  | "region"
  | "full"
  /** This computer's clock is more than a few minutes off, and the store refuses its keys for it. */
  | "clock"
  /** This computer's clock can't be right: it is before the last backup, or before this Ducter was made. Nothing is backed up or deleted
   *  until it is. `now` is the person's word that it is right after all; before Ducter was made nobody's word counts. */
  | "clock_here"
  /** The system doesn't let Ducter in: on a Mac the person said no, or hasn't answered on that computer's own screen. */
  | "not_allowed"
  /** This very Ducter goes on there from another computer: a copy of it, or one that was brought back. Its backups stay as they are. */
  | "another"
  /** Made by a newer Ducter. */
  | "newer"
  /** The passphrase opens none of the backups there (from a backup). */
  | "passphrase"
  /** None of the key files that were tried opens with it, and there are more of them than anybody has: somebody put them there (from a backup). */
  | "too_many_keys"
  /** No backup there (from a backup). */
  | "nothing"
  /** A piece is missing or isn't what was sent. */
  | "damaged"
  /** What was typed isn't an address, a bucket's name or a folder. */
  | "bad_place"
  /** The folder is a cloud drive's, while those aren't offered (`DRIVES`, backup-home.ts). */
  | "in_drive"
  /** The key of these backups isn't on this computer any more: nobody can go on with them from here. `use` with `fresh` and no place starts again beside them. */
  | "key_gone"
  /** That key is there, and can't be read just now. */
  | "key_shut"
  /** The file that says where they go (backup.json) is there and says nothing: nobody turned them off. */
  | "settings_shut"
  /** This computer's own disk is full. Never the place's. */
  | "no_space"
  /** A drive's folder has the backups, and a day later its app hasn't sent all of them up: signed out, paused, full, or gone. */
  | "not_up"
  /** Something else, here or there: its words blame neither. */
  | "failed";

/** Whose folder it is, for its picture and name. */
export type DriveApp = "google_drive" | "dropbox" | "onedrive" | "icloud" | "box" | "nutstore" | "synology";

/** A place this computer already has, by its name: pressing it is enough, nobody picks a path. */
export interface PlaceOffer {
  id: string;
  /** drive: a folder an app keeps in sync with the cloud. disk: an external one. share: a NAS or another computer's. */
  kind: "drive" | "disk" | "share";
  /** "Google Drive", "Dropbox", or the disk's own name. */
  name: string;
  app?: DriveApp;
  /** Which account, only when the same app has two here. */
  account?: string;
  /** Bytes free there, when the system knows without asking anyone. */
  free?: number;
}

/** A place that was chosen. */
export interface BackupPlace {
  kind: "drive" | "disk" | "share" | "folder" | "bucket";
  /** As the sentences say it: "Google Drive", "Backup Disk", the folder's or the bucket's name. */
  name: string;
  app?: DriveApp;
  account?: string;
  /** Where exactly, for whoever wants to look: a path, or the bucket's address. Never a key. */
  at: string;
  /** On this computer's own disk: "If you lose one, you lose both." */
  here?: boolean;
  /** Ducter can't tell: a container isn't told which disk its folders are on. */
  unsure?: boolean;
}

/** Which place, as a verb says it. */
export type PlacePick =
  /** One of the offers. */
  | { offer: string }
  /** A folder's path on the computer Ducter runs on. */
  | { folder: string }
  /** `secret` goes to that computer's key file and is never in a view again. `region`: only when a store wants one it doesn't say itself. */
  | { bucket: { address: string; bucket: string; id: string; secret: string; region?: string } };

export interface Backed {
  /** ISO. */
  at: string;
  /** What this one added there, in bytes. */
  sent: number;
}
/** How many, and the first few by name. */
export interface Some {
  n: number;
  some: string[];
  /** What a person knows of those that came up in a conversation or a task, by path. */
  known?: Record<string, Known>;
}
/** Its own name, or what it is, and when it came up first (ISO). No `at`: no entry shows it any more. */
export interface Known {
  kind: "picture" | "video" | "sound" | "file" | /** What Ducter noted of one, not the thing itself. */ "about";
  at?: string;
  /** In a task, not in the conversation. */
  task?: true;
  name?: string;
}
/** A stretch of the Log's entries that couldn't be brought back, and between which moments (ISO) it was. `from` absent: from the beginning. */
export interface Missing {
  entries: number;
  from?: string;
  to: string;
}
/** `what`: keys (delete it after use), sign-ins and cards locked by this computer, or a list of Ducter's own. Absent: somebody's file. */
export interface Late {
  path: string;
  at?: string;
  torn?: true;
  what?: "keys" | "saved" | "own";
}
/** What a home came back, or moved, without, by its own record of it (left-out.ts). Nothing goes on by itself: `again` is the person's. */
export interface Left {
  /** Nothing is less than it should be. Without it no screen says so. */
  whole?: true;
  /** That record is damaged: nobody can say what came along. */
  damaged?: true;
  /** Files. */
  without?: Some;
  /** Files the backup itself had only as they were at another time (`at`, ISO), or as parts of several moments (`torn`): that is how they are here. Said for a month. */
  older?: { n: number; some: { path: string; at?: string; torn?: true }[] };
  /** Stretches of the conversation and the tasks' records, the first first. */
  missing?: Missing[];
  /** The place backups go to now may have some of it by now: `again` asks it. */
  again?: true;
  /** That found so much, and it goes in when Ducter starts next: at once when nothing works, or with `again` once more. */
  ready?: { files: number; entries: number };
  /** What was found last time couldn't be put in here: a full disk, say. */
  stuck?: true;
  /** Where the rest of it is, when backups go elsewhere now: those places are asked again only once backups go there, or by opening a backup there. */
  in?: string[];
  /** And what lies in backups made with another key: only the passphrase from then opens those, as a folder to look into (`at`: where they are). */
  old?: { name: string; at: string }[];
  /** What lies in "From the backup" in Ducter's folder: something of its name was here already. `path`: with that folder. `at`: how it was then;
   *  absent when only the folder knows of it. `torn`: parts of several moments. */
  came?: { n: number; some: Late[] };
}
/** What Try again found. Nothing found is no failure. */
export type Again = { ok: true; files: number; entries: number } | { ok: false; why: BackupWhy };
/** What isn't as it should be although backups go on. None of it stops one, and none is ever left unsaid. */
export interface Flaws {
  /** Files (or whole folders, with a "/" at the end) Ducter can't read here: a backup has them as they last were, or not at all. */
  skipped?: Some;
  /** Files that went bad in the place for good: the backups made then are without them. */
  lost?: Some;
  /** ISO, each an earlier backup that isn't there any more, or in which something went bad for good so that it can't come back whole. */
  gone?: string[];
  /** What didn't come back right at the last look, and is looked at again every night: a drive may only be on its way still.
   *  No loss yet. Either it is well again, or it is in `lost` or `gone`: after three days when it was read and is wrong, after a
   *  month when it is there and can't be read. `backups`: ISO, the earlier ones it would cost. */
  again?: { files?: Some; backups?: string[] };
  /** ISO: since then no night has read back its share to the end, so nobody knows whether what is there is still good. Only once that is some days. */
  unread?: string;
  /** ISO. A backup turned up that wasn't to be seen when this Ducter came back from the one of `of`, and is newer than that one. */
  newer?: { at: string; of: string };
  /** ISO: since then something that was to be forgotten is still in the place, because it can't be deleted there. */
  kept?: string;
  /** ISO: something there says that a thing was forgotten, and since then it counts as never to be read. Said for a month: what it was about, only the person can say again. */
  note?: string;
  /** This many things the person had forgotten are here again, as this home was put back as it was before; when they were said (days). Only `forget` ends it. */
  here?: { n: number; days: string[] };
  /** ISO: since then a passphrase that was replaced still opens the backups, because its key file can't be deleted there. */
  opens?: string;
  /** ISO: since then the key may not delete there, so older backups are never cleared and the bucket only grows. */
  grows?: string;
}
/** Bytes looked through so far, of all there are (`size` 0: not counted yet). The first one sends most of them; a night's nearly none. */
export interface Going {
  done: number;
  size: number;
}
/** A drive (D1256): what is in its folder is off this computer only once the drive's own app has sent it up. */
export type Up =
  /** The last one made is. */
  | { at: "up" }
  /** Nobody can see it here: it is in the folder, and that is all that is known. */
  | { at: "unseen" }
  /** The one made at `of` (ISO) is still here, all of it or `files` of them (absent: not counted yet, or the drive is gone). */
  | { at: "here"; of: string; files?: number };
export interface Trouble {
  why: BackupWhy;
  /** ISO: the first try that failed since the last backup. */
  since: string;
  /** Seven days of tries without one: the row says it louder, and the partner has said it once. */
  long?: boolean;
}

/** Looking into one of the backups, as a folder: nothing here or in the place changes. */
export type Look =
  | { at: "listing" }
  | { at: "days"; backups: BackupDay[] }
  | ({ at: "opening"; of: string } & Going)
  /** `folder`: where it is on the computer Ducter runs on. `shut`: Ducter's own files, which can have keys or sign-ins in them: they stay in the backup. */
  | { at: "opened"; folder: string; of: string; without?: Some; /** Only as they were at another time. */ older?: Some; shut?: Some; missing?: number };

export type Backing =
  | { at: "off"; offers: PlaceOffer[]; /** Turned off: what is there stays. */ left?: { place: BackupPlace; last?: string } }
  /** backup.json is there and says nothing. Nothing is backed up until a place is chosen again, with a new passphrase. */
  | { at: "shut"; offers: PlaceOffer[] }
  /** Looks whether the place takes, keeps and gives back. `asks`: that Mac may be showing its own question about the folder now.
   *  `was`: backups go on there until the new place is good. */
  | { at: "checking"; place: BackupPlace; asks?: boolean; was?: BackupPlace }
  /** Shown once, until `written`. `passphrase` is only in the answer to the device that asked for it: without it (another
   *  device, or Ducter started over) the page offers a new one. `anew`: a new one for backups that already go on. The first backup is under way meanwhile.
   *  `fresh`: `place` is a new place with a key of its own, and nothing has changed yet: until `written`, backups go on to `was`
   *  (absent: they were off). What is there goes on opening with the passphrase it has. `cancel` leaves it at that. */
  | { at: "passphrase"; place: BackupPlace; passphrase?: string; anew?: boolean; fresh?: boolean; was?: BackupPlace }
  /** No backup is there yet. `going` absent: about to start, or waiting for the next try (`trouble`). `up`: one is in the drive's folder and none has left this computer. */
  | { at: "first"; place: BackupPlace; going?: Going; trouble?: Trouble; up?: Up; /** As while off, for a change of place. */ offers?: PlaceOffer[] }
  /** `trouble`: since the last one. `going`: one is being made now. `up`: only of a drive; `last` is the last one that all went up, where that can be seen. */
  | { at: "on"; place: BackupPlace; last: Backed; up?: Up; going?: Going; trouble?: Trouble; offers?: PlaceOffer[]; flaws?: Flaws };

export interface BackupView {
  backup: Backing;
  /** What this home came back without and still is: said whatever becomes of its backups. */
  left?: Left;
  /** Where backups went before, the latest last. What is there stays as it is: it opens only with the passphrase from then, and it isn't thinned out. */
  former?: { name: string; at: string }[];
  /** Bytes in the place of now that no backup of its own needs, and that it can't tell are of no use to anybody: left there. Only when it is a lot. */
  aside?: number;
  look?: Look;
  /** What this Ducter came back without is being asked for (`again`), or how that ended, until the next verb. */
  again?: { at: "asking" } | { at: "asked"; files: number; entries: number };
  /** What ended the last thing asked for here. The next verb starts clean. `place`: the one it was about.
   *  `another` comes with `last` (ISO, the newest there): the page offers `use` again with `fresh`. */
  broke?: { why: BackupWhy; place?: BackupPlace; last?: string };
}

export type BackupVerb =
  /** Use this place: the first one, or another instead of the one now. The bucket there is now with a new key: only the key changes.
   *  `fresh`: with a key and a passphrase of its own, and so a folder of its own: nobody who had the old one opens anything there.
   *  Everything is sent again. Without `place` it is the one that was just refused as `another`. */
  | { do: "use"; place: PlacePick; fresh?: boolean }
  | { do: "use"; fresh: true; place?: undefined }
  /** Not that place after all (while `checking`, or at a `passphrase` that is `fresh`). */
  | { do: "cancel" }
  /** "I've written it down." Any device can say it; not while nobody was ever handed the one that waits (`broke`: `failed`). */
  | { do: "written" }
  /** Another passphrase: the one before opens nothing new. Nothing is sent again. */
  | { do: "new_passphrase" }
  | { do: "now" }
  /** What didn't come back, once more from the place. Ducter starts over to put it in: at once when nothing works, else when this is said again. */
  | { do: "again" }
  /** What is here again and was forgotten (`Flaws.here`), forgotten here as well. */
  | { do: "forget" }
  /** The backups there, to look into one (`Look`). */
  | { do: "days" }
  /** One of them, into a new folder in the person's own on the computer Ducter runs on. `lang`: of the text in it. */
  | { do: "open"; id: string; lang?: string }
  /** Done with that. The folder stays. */
  | { do: "close" }
  /** No more backups. What is there stays. */
  | { do: "stop" };
