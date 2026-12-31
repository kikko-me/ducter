// D1211: which screen a view of `/move` is, pure. The door says where it stands; this only names the
// screen and its few facts, plus what the person opened on it (the backup's page, the question before
// "the other one is gone"). Every state of the contract has one screen, so none can be blank.
import type { BackupDay, FoundBackups, MoveAside, MoveBroke, MoveCopy, MoveRedo, MoveView } from "@ducter/protocol/src/arrive.ts";
import type { BackupPlace, Left, PlaceOffer } from "@ducter/protocol/src/backup.ts";
import { stageOf } from "./move-client.ts";

/** What the person opened here, on this page only. It goes when the stage it belongs to does. */
export interface MoveAsk {
  /** The backup's page, over the two choices. */
  file?: boolean;
  /** From a backup (D1212): the places one may be in; `picked`: the one the person chose, kept while it is looked through. */
  from?: boolean;
  picked?: Picked;
  /** "The other one is gone": asked before it is said. */
  sure?: boolean;
  /** The old computer, after: bring it back. */
  back?: boolean;
}

/** Where the person says the backup is. */
export type Picked = PlaceOffer | "folder" | "bucket";

/** How long a hand-over may take before its page offers the way by hand. */
export const HAND_MS = 15_000;

export type FileErr = "passphrase" | "damaged" | "no_space" | "older" | "failed";
export type WaitSaid = "wrong" | "cut" | "damaged" | "space" | "older" | "network" | "failed";
export type GoingStep = "looking" | "connected" | "receiving" | "checking" | "opening" | "received" | "starting";

export type MoveScreen =
  | { id: "choose" }
  | { id: "file"; copies: MoveCopy[]; err?: FileErr }
  | { id: "from"; places: PlaceOffer[]; copies: MoveCopy[]; picked?: Picked; err?: MoveBroke }
  | { id: "found"; from: string; backups: BackupDay[]; place: BackupPlace; unread?: string; more?: FoundBackups[]; err?: MoveBroke }
  | { id: "wait"; address: string; code: string; until: string; said?: WaitSaid; need?: number; free?: number }
  | { id: "going"; step: GoingStep; got?: number; size?: number; place?: string; asks?: boolean; copy?: boolean }
  | ({ id: "stuck"; wrong?: boolean } & Left)
  | ({ id: "sure"; from: string; asOf: string; copy: boolean } & Left)
  | { id: "runs"; from: string; copy: boolean }
  | ({ id: "arrived"; from: string; entries: number; redo: MoveRedo[]; /** From a backup made then. */ copy?: string; /** Where a phone finds it, as it knows itself. */ phone?: string; /** What this computer had before. */ aside?: MoveAside } & Left)
  | { id: "leaving"; step: 1 | 2 | 3 | 4; running: string[]; sent?: number; size?: number; checking?: boolean; quiet?: boolean }
  | { id: "held"; why?: MoveBroke; need?: number; free?: number; address?: string }
  | { id: "untaken"; code: string }
  | { id: "gone"; address?: string }
  | { id: "lost"; since: string }
  | { id: "newruns"; address?: string }
  | { id: "back" };

const SAID: Partial<Record<MoveBroke, WaitSaid>> = { wrong_code: "wrong", broke_off: "cut", unreachable: "cut", damaged: "damaged", no_space: "space", older: "older", not_home_network: "network", failed: "failed" };
const FILE: Partial<Record<MoveBroke, FileErr>> = { passphrase: "passphrase", damaged: "damaged", no_space: "no_space", older: "older", failed: "failed", broke_off: "damaged" };

/** Only a place can be the reason: whatever is in Ducter's own folder has no key, no address and no lock on it. */
const PLACE = new Set<MoveBroke>(["not_there", "key_refused", "no_access", "read_only", "no_bucket", "region", "full", "clock", "not_allowed", "newer", "nothing", "bad_place", "too_many_keys"]);

/** The address to open on a phone: this page's own, unless only this computer can open that; then the one Ducter knows of, or none. */
export const phoneAddress = (page: string, known?: string): string | undefined => (loopback(page) ? (known && !loopback(known) ? known : undefined) : page)?.replace(/\/$/, "");

/** The place a try was about, as the person would choose it here. */
export function pickedOf(p: BackupPlace | undefined, places: PlaceOffer[] = []): Picked | undefined {
  if (p?.kind === "folder" || p?.kind === "bucket") return p.kind;
  return p && places.find((x) => x.kind === p.kind && x.name === p.name && x.account === p.account);
}

/** What the door says of its own record, and nothing where it says nothing: then no page says that all of it is here. */
const leftIn = (a: Left): Left => ({ ...(a.whole ? { whole: true as const } : {}), ...(a.without ? { without: a.without } : {}), ...(a.older ? { older: a.older } : {}), ...(a.missing?.length ? { missing: a.missing } : {}), ...(a.came ? { came: a.came } : {}), ...(a.damaged ? { damaged: true as const } : {}) });

/** `since`: ms since this page first saw this stage. `opening`: what is being checked is a backup file. */
export function screenOf(v: MoveView | undefined, ask: MoveAsk = {}, since = 0, opening = false): MoveScreen | undefined {
  const a = v?.arriving, l = v?.leaving, b = v?.broke;
  if (a)
    switch (a.at) {
      case "choose": {
        const err = b && FILE[b.why];
        const picked = ask.picked ?? pickedOf(b?.place, a.places);
        const there = b && (b.place || PLACE.has(b.why) || ((picked || !a.copies.length) && (err || b.why === "unreachable")));
        if (there || (ask.from && !ask.file)) return { id: "from", places: a.places ?? [], copies: a.copies, ...(picked ? { picked } : {}), ...(there ? { err: b.why } : {}) };
        return a.copies.length && (ask.file || err) ? { id: "file", copies: a.copies, ...(err ? { err } : {}) } : { id: "choose" };
      }
      case "looking":
        return { id: "going", step: "looking", place: a.place.name, ...(a.asks ? { asks: true } : {}) };
      case "found":
        return { id: "found", from: a.from, backups: a.backups, place: a.place, ...(a.unread ? { unread: a.unread } : {}), ...(a.more?.length ? { more: a.more } : {}), ...(b ? { err: b.why } : {}) };
      case "waiting": {
        // A code that only ran out is no news: a new one is here.
        const said = b && SAID[b.why];
        return { id: "wait", address: a.address, code: a.code, until: a.until, ...(said ? { said } : {}), ...(b?.need !== undefined ? { need: b.need } : {}), ...(b?.free !== undefined ? { free: b.free } : {}) };
      }
      case "receiving":
        return { id: "going", step: "receiving", got: a.got, size: a.size, ...(a.copy ? { copy: true } : {}) };
      case "checking":
        return { id: "going", step: opening ? "opening" : "checking" };
      case "received":
        if (b?.why === "other_runs") return { id: "runs", from: a.from, copy: !!a.copy };
        if (a.copy || ask.sure) return { id: "sure", from: a.from, asOf: a.asOf, copy: !!a.copy, ...leftIn(a) };
        if (b?.why === "wrong_code" || since >= HAND_MS) return { id: "stuck", ...(b?.why === "wrong_code" ? { wrong: true } : {}), ...leftIn(a) };
        return { id: "going", step: "received" };
      case "arrived":
        return { id: "arrived", from: a.from, entries: a.entries, redo: a.redo, ...(a.copy ? { copy: a.asOf } : {}), ...(a.phone ? { phone: a.phone } : {}), ...(a.aside ? { aside: a.aside } : {}), ...leftIn(a) };
      default:
        return { id: "going", step: a.at };
    }
  if (l)
    switch (l.at) {
      case "idle":
        return undefined;
      case "finishing":
        return { id: "leaving", step: 1, running: l.running };
      case "packing":
        return { id: "leaving", step: 2, running: [] };
      case "sending":
        return { id: "leaving", step: 3, running: [], sent: l.sent, size: l.size, ...(l.quiet ? { quiet: true } : {}) };
      case "checking":
        return { id: "leaving", step: 3, running: [], checking: true };
      case "held":
        return { id: "held", ...(b ? { why: b.why } : {}), ...(b?.need !== undefined ? { need: b.need } : {}), ...(b?.free !== undefined ? { free: b.free } : {}), ...(b?.address || l.address ? { address: b?.address ?? l.address! } : {}) };
      case "gone":
        if (ask.back) return { id: "back" };
        if (b?.why === "other_runs") return { id: "newruns", ...(b.address || l.address ? { address: b.address ?? l.address! } : {}) };
        if (ask.sure) return { id: "lost", since: l.since };
        if (l.taken) return { id: "gone", ...(l.address ? { address: l.address } : {}) };
        return since >= HAND_MS && l.code ? { id: "untaken", code: l.code } : { id: "leaving", step: 4, running: [] };
    }
  return undefined;
}

/** Every folder there that the passphrase opens, the one that was last first; `folder`: its own name, where one computer has two. */
export function foundIn(f: FoundBackups & { more?: FoundBackups[] }): (FoundBackups & { folder?: string })[] {
  const all = [f, ...(f.more ?? [])];
  return all.map((x) => (all.filter((y) => y.from === x.from).length > 1 ? { ...x, folder: x.place.at.split(/[\\/]/).filter(Boolean).at(-1) ?? x.place.name } : x));
}

/** What stays still from one screen to the next: only a change of this brings a new body in. */
export function bodyOf(s: MoveScreen): string {
  return s.id === "sure" ? `sure:${s.copy}` : s.id === "from" ? `from:${!!s.picked}` : s.id;
}

/** This stage began now: what was opened on another one is over. */
export const sameStage = (a: MoveView | undefined, b: MoveView | undefined) => stageOf(a) === stageOf(b);

/** An address only this computer itself can open. */
export function loopback(address: string): boolean {
  try {
    return /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(new URL(address).hostname);
  } catch {
    return false;
  }
}

/** A code as it is shown (KQ7M-4XPA-T9WD), from however it was typed or pasted. */
export const codeTyped = (s: string) => s.toUpperCase().replace(/[^A-Z0-9-]/g, "").replace(/-{2,}/g, "-");
/** An address as it was meant: a bare 192.168.1.20:7777 is http. */
export function addressTyped(s: string): string {
  const v = s.trim().replace(/\/(app\/?)?$/, "");
  return !v || /^https?:\/\//i.test(v) ? v : `http://${v}`;
}
