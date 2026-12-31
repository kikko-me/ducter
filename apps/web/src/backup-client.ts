// D1212 (design/backup.md): the page's one way to `/backup` (packages/protocol/src/backup.ts). It asks and
// tells; the door decides. One request at a time: a verb takes the place of a look that is still out. It
// looks only while the row or the page is open, faster while something is under way. Nothing it hears is
// kept on this device: a view may hold the passphrase.
import type { BackupVerb, BackupView } from "@ducter/protocol/src/backup.ts";

export const EVERY_GOING = 700;
export const EVERY_STILL = 8000;
/** A look, and a verb, that hear nothing by then are let go. */
const LOOK_MS = 8000;
const VERB_MS = 30_000;
/** Nobody has answered for this long: said on the page. */
const QUIET_MS = 6000;

/** A backup asked for now that is not heard of again by then: the button is free once more. */
const MAKING_MS = 10_000;

/** How long until the next look. */
export function pace(v: BackupView | undefined, tries = 0): number {
  if (tries) return Math.min(EVERY_STILL, 1000 * 2 ** (tries - 1));
  const b = v?.backup;
  if (!b) return EVERY_GOING;
  if (v.again?.at === "asking" || b.at === "checking" || (b.at === "first" && !b.trouble && !b.up) || ((b.at === "first" || b.at === "on") && b.going)) return EVERY_GOING;
  return EVERY_STILL;
}

export interface BackupIo {
  /** GET without a verb, POST with one. status 0: nobody answered. */
  ask(verb: BackupVerb | undefined, signal: AbortSignal): Promise<{ status: number; data?: unknown }>;
  now(): number;
  after(ms: number, f: () => void): () => void;
  hidden(): boolean;
}

/** The last one made: a drive's may still be on its way up. */
const lastOf = (v: BackupView | undefined) => {
  const b = v?.backup;
  if (b?.at !== "on" && b?.at !== "first") return undefined;
  return b.up?.at === "here" ? b.up.of : b.at === "on" ? b.last.at : undefined;
};
const isView = (d: unknown): d is BackupView => !!d && typeof d === "object" && !!(d as BackupView).backup?.at;

export class BackupClient {
  view: BackupView | undefined;
  /** This Ducter answers `/backup` (undefined: not asked yet; false: one from before it). */
  known: boolean | undefined;
  /** The verb on its way, and the last one that didn't arrive. */
  doing: BackupVerb["do"] | undefined;
  missed: BackupVerb["do"] | undefined;
  /** Back up now was heard, and the backup it makes isn't there yet. With little new it is over before a look sees it going. */
  private made?: { was?: string; by: number };
  private downAt = 0;
  private tries = 0;
  private watchers = 0;
  private flight?: { stop: AbortController; done: Promise<boolean> };
  private timer?: () => void;

  constructor(
    private io: BackupIo,
    private changed: () => void,
  ) {}

  get making(): boolean {
    return !!this.made && this.io.now() < this.made.by;
  }

  get quiet(): boolean {
    return !!this.downAt && this.io.now() - this.downAt >= QUIET_MS;
  }

  /** A row or a page that shows it is open: looked at now, and again until it closes. */
  watch(): () => void {
    this.watchers++;
    void this.look();
    let open = true;
    return () => {
      if (!open) return;
      open = false;
      this.watchers--;
      this.next();
    };
  }

  look(): Promise<boolean> {
    return this.flight?.done ?? this.go();
  }

  /** Says one verb. True once it was heard; what came of it is in the view. */
  async do(verb: BackupVerb): Promise<boolean> {
    if (this.doing) return false;
    this.doing = verb.do;
    this.missed = undefined;
    const was = lastOf(this.view);
    this.flight?.stop.abort();
    this.changed();
    let ok = await this.go(verb);
    if (!ok) {
      // It may have arrived with its answer lost: the view says. Only then is it said as missed.
      const before = JSON.stringify(this.view);
      ok = (await this.look()) && JSON.stringify(this.view) !== before;
      if (!ok) this.missed = verb.do;
    }
    this.doing = undefined;
    if (ok && verb.do === "now" && lastOf(this.view) === was) {
      this.made = { was, by: this.io.now() + MAKING_MS };
      this.next();
    }
    this.changed();
    return ok;
  }

  private go(verb?: BackupVerb): Promise<boolean> {
    this.timer?.();
    this.timer = undefined;
    const stop = new AbortController();
    const mine = { stop, done: Promise.resolve(false) };
    mine.done = (async () => {
      const off = this.io.after(verb ? VERB_MS : LOOK_MS, () => stop.abort());
      const r = await this.io.ask(verb, stop.signal).catch(() => ({ status: 0, data: undefined }));
      off();
      // A verb took this look's place: what it heard is older than the verb.
      if (this.flight !== mine) return false;
      this.flight = undefined;
      const ok = this.took(r);
      this.next();
      return ok;
    })();
    this.flight = mine;
    return mine.done;
  }

  private took(r: { status: number; data?: unknown }): boolean {
    const was = JSON.stringify([this.view, this.known, this.quiet, !!this.made]);
    const ok = isView(r.data);
    if (ok) {
      this.known = true;
      this.downAt = this.tries = 0;
      this.view = r.data as BackupView;
      const b = this.view.backup;
      if (this.made && (lastOf(this.view) !== this.made.was || (b.at !== "on" && b.at !== "first"))) this.made = undefined;
      else if (this.made && (b.at === "on" || b.at === "first") && b.going) this.made.by = this.io.now() + MAKING_MS;
    } else if (!this.known && r.status) this.known = false;
    else {
      this.downAt ||= this.io.now();
      this.tries++;
    }
    if (this.made && !this.making) this.made = undefined;
    if (JSON.stringify([this.view, this.known, this.quiet, !!this.made]) !== was) this.changed();
    return ok;
  }

  private next() {
    this.timer?.();
    this.timer = undefined;
    if (this.flight || !this.watchers || this.known === false || this.io.hidden()) return;
    this.timer = this.io.after(this.making && !this.tries ? EVERY_GOING : pace(this.view, this.tries), () => void this.look());
  }

  /** The page came back to the front. */
  wake() {
    if (this.watchers && !this.io.hidden() && this.known !== false) void this.look();
  }
}
