// D1211 (design/box.md "Arriving, and leaving"): one small HTTP door for both ends of a move, the same on a
// running Ducter and on the stand-in that takes its port while it may not run (move-away.ts), so a page
// keeps one code path through every stop and start. GET says where this folder stands; POST is one verb.
// Both are for a paired device or this computer itself, never a stranger, never another site's page.
import type { BackupPlace, BackupWhy, Left, PlaceOffer, PlacePick } from "./backup.ts";

export const MOVE_PATH = "/move";

/** What ended the last try. Nothing is lost in any of them; the words say so first. */
export type MoveBroke = "wrong_code" | "unreachable" | "broke_off" | "damaged" | "no_space" | "older" | "expired" | "passphrase" | "not_home_network" | "other_runs" | "tasks_lent" | "failed" | BackupBroke;
/** From a backup (D1212): what is wrong with the place, in the words backups use. `passphrase`, `damaged`, `unreachable` and `failed` are the same as above. */
export type BackupBroke = Exclude<BackupWhy, "passphrase" | "damaged" | "unreachable" | "failed" | "another">;

/** Something to sign in to again, from the bundle's own list. */
export interface MoveRedo {
  /** An agent's id, "github" or "mem": the page opens that sign-in. */
  id: string;
  name: string;
}
/** One backup there, as it can be brought back. */
export interface BackupDay {
  id: string;
  /** ISO: when it was made. Always on the screen: a place can only ever hide newer ones, not make one up. */
  at: string;
  entries: number;
  bytes: number;
  /** Files that aren't in it: unreadable where it was made, or bad in the place. The rest comes back whole. */
  without?: number;
  /** Files it has only as they were at another time, or in parts of several: nothing better was in it. */
  older?: number;
  /** Entries of the Log that can't be read there now. The rest comes back, with these left out. */
  missing?: number;
  /** Tried here, and a piece of it was missing or wrong: still listed, never offered again by itself. */
  damaged?: true;
}
/** One folder of backups. `from`: the computer they were made on. `unread`: ISO, about: a newer one is there and can't be read, so the first here isn't the newest. */
export interface FoundBackups {
  place: BackupPlace;
  from: string;
  backups: BackupDay[];
  unread?: string;
}
export interface MoveCopy {
  /** The file's name in this Ducter's folder, never a path. */
  name: string;
  bytes: number;
  at: string;
}

/** What the new computer had already, kept as it was beside Ducter's folder. `talk`: something had been said to that Ducter. */
export interface MoveAside {
  at: string;
  what: ("talk" | "saved" | "files" | "settings")[];
}
/** The new computer. */
export type Arriving =
  /** Nothing has been said to this Ducter yet. `fresh`: the person chose to start here (and may still change that). */
  | { at: "choose"; fresh?: boolean; copies: MoveCopy[]; /** Places on this computer a backup may be in (D1212); left out when it has none. */ places?: PlaceOffer[] }
  /** From a backup: looks what is there and whether the passphrase opens it. `asks`: this Mac may be showing its own question about the folder. */
  | { at: "looking"; place: BackupPlace; asks?: boolean }
  /** The newest first, never empty. "The latest one: {time}", the others folded. `more`: other folders in that place which the same passphrase opens, each with its own computer; `bring` takes any id of them all. */
  | ({ at: "found"; more?: FoundBackups[] } & FoundBackups)
  /** `code` lasts until `until`, then a new one is here by itself. */
  | { at: "waiting"; address: string; code: string; until: string }
  /** The old one proved the code and is bringing its work to a stopping point. */
  | { at: "connected" }
  | { at: "receiving"; got: number; size: number; copy?: boolean; asOf?: string }
  /** `copy`: from a backup file made at `asOf`, here and in the next ones. */
  | { at: "checking"; copy?: boolean; asOf?: string }
  /** All here and checked. `copy`: from a backup file, so only the person can say the other one is gone. */
  | ({ at: "received"; from: string; asOf: string; entries: number; copy?: boolean } & Left)
  /** It starts as the moved Ducter: the port is quiet for a moment. */
  | { at: "starting" }
  /** The moved Ducter runs here. Until the person closes it. */
  | ({ at: "arrived"; from: string; entries: number; /** The first is the agent the partner thinks with, when it is one of them. */ redo: MoveRedo[]; copy?: boolean; /** From a backup: an address a phone can open, proven by this Ducter itself. Absent: it knows none. */ phone?: string; asOf: string; aside?: MoveAside } & Left);

/** The old computer. */
export type Leaving =
  | { at: "idle" }
  /** Ten minutes at most: then it goes on by itself, as `go_now` does. */
  | { at: "finishing"; running: string[] }
  | { at: "packing" }
  /** `quiet`: no answer for a while. It keeps trying, and stops by itself after two minutes. */
  | { at: "sending"; sent: number; size: number; quiet?: boolean }
  | { at: "checking" }
  /** Stopped, and not let go: send it again, or stay. `address`: where it was being sent. */
  | { at: "held"; address?: string }
  /** Let go. `taken`: the new one said it runs. `code`: to type there while it hasn't. */
  | { at: "gone"; address?: string; taken: boolean; code?: string; since: string };

export interface MoveView {
  /** Where the asked one stands; exactly one of the two. `wrong_code` while waiting: somebody typed another one
   *  on the old computer; until the right one, or a new code. */
  arriving?: Arriving;
  leaving?: Leaving;
  broke?: { why: MoveBroke; need?: number; free?: number; /** no_space: the room is missing on this computer (the old one, to pack), not on the other. */ here?: boolean; version?: string; address?: string; tasks?: string[]; /** From a backup: the place it is about, so a page opened later says it there. */ place?: BackupPlace };
}

export type MoveVerb =
  // The new computer.
  | { do: "fresh" }
  | { do: "choose" }
  /** `address`: the one this page was opened by, which is the one the old computer types. */
  | { do: "wait"; address: string; /** Say exactly this one, also when only this computer can open it (the command line's own `--at`, `--host`). */ exact?: boolean }
  | { do: "copy"; name: string; passphrase: string }
  /** From a backup: then `found`, then `bring` one of them. From there on it is a copy's way: receiving, checking, received (`copy`, `asOf`). */
  | { do: "look"; place: PlacePick; passphrase: string }
  | { do: "bring"; id: string }
  /** The release, typed by hand. */
  | { do: "let_in"; code: string }
  | { do: "close" }
  // The old computer.
  | { do: "go"; address: string; code: string }
  /** Tasks still going after the wait: stop them where they are. */
  | { do: "go_now" }
  /** Before it let go: stay here. */
  | { do: "stay" }
  // Either: the person's own word that the other one never runs again. Refused while it answers.
  | { do: "other_gone" };
