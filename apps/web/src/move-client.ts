// D1211 (design/box.md "Arriving, and leaving"): the page's one way to `/move`
// (packages/protocol/src/arrive.ts), the same on a new Ducter, the one being left and the stand-in between
// them. It asks and tells; it decides no state. One request at a time: a verb takes the place of a look
// that is still out. It looks while a move page is open or something moves, faster while it moves; while
// nobody answers (the port is quiet when Ducter starts over as the moved one) the last view stays and it
// keeps trying, first quickly, then easing off.
import type { Arriving, Leaving, MoveVerb, MoveView } from "@ducter/protocol/src/arrive.ts";

export type MoveStage = `new:${Arriving["at"]}` | `old:${Leaving["at"]}`;

/** Where it stands, as one word; undefined: a Ducter with nothing of a move to say. */
export function stageOf(v: MoveView | undefined): MoveStage | undefined {
  if (v?.arriving) return `new:${v.arriving.at}`;
  if (v?.leaving) return `old:${v.leaving.at}`;
  return undefined;
}

/** Its page takes the whole screen: a new Ducter nobody has started, or one that is moving, held or gone. */
export function movePage(v: MoveView | undefined): "arrive" | "leave" | undefined {
  if (v?.arriving) return v.arriving.at === "choose" && v.arriving.fresh ? undefined : "arrive";
  return v?.leaving && v.leaving.at !== "idle" ? "leave" : undefined;
}

const MOVING = new Set<MoveStage>(["new:looking", "new:connected", "new:receiving", "new:checking", "new:starting", "old:finishing", "old:packing", "old:sending", "old:checking"]);
/** Something is on its way by itself. */
export const moving = (v: MoveView | undefined) => MOVING.has(stageOf(v) as MoveStage);

export const EVERY_MOVING = 700;
export const EVERY_WAITING = 1500;
export const EVERY_STILL = 8000;
/** A look that hears nothing by then is let go. */
export const LOOK_MS = 8000;
/** A verb's answer is what came of it: the other computer is dialled first (its code checked, a hold ended), which may take most of a minute. */
export const VERB_MS = 60_000;
const DOWN = [400, 600, 1000, 1500, 2000];
const DOWN_LATE = 5000;
export const DOWN_LONG = 60_000;
/** Unanswered for this long, the page says so. Before it, it only stays still. */
export const QUIET_MS = 12_000;
/** A 401 this long is no restart: the page lets go and the app's own link judges (link.ts). */
export const REFUSED_MS = 45_000;

/** How long until the next look; undefined: nobody needs one. */
export function pace(v: MoveView | undefined, watched: boolean, tries = 0, downFor = 0): number | undefined {
  const page = movePage(v);
  if (!page && !watched) return undefined;
  if (tries > 0) return downFor >= DOWN_LONG ? DOWN_LATE : DOWN[Math.min(tries, DOWN.length) - 1]!;
  if (moving(v)) return EVERY_MOVING;
  const s = stageOf(v);
  if (s === "new:waiting" || s === "new:received" || s === "old:held" || (v?.leaving?.at === "gone" && !v.leaving.taken)) return EVERY_WAITING;
  return EVERY_STILL;
}

export interface MoveIo {
  /** GET without a verb, POST with one. status 0: nobody answered. */
  ask(verb: MoveVerb | undefined, signal: AbortSignal): Promise<{ status: number; data?: unknown }>;
  now(): number;
  after(ms: number, f: () => void): () => void;
  hidden(): boolean;
  /** The last view, kept on this device while a move page is up, so a reload shows it at once. */
  keep: { get(): MoveView | undefined; set(v: MoveView | undefined): void };
}

const isView = (d: unknown): d is MoveView => !!d && typeof d === "object" && (!!(d as MoveView).arriving || !!(d as MoveView).leaving);

export class MoveClient {
  view: MoveView | undefined;
  /** This Ducter answers `/move` (undefined: not asked yet; false: one from before it). */
  known: boolean | undefined;
  /** The verb on its way. */
  doing: MoveVerb["do"] | undefined;
  /** The last verb didn't arrive (its own word is in the view when it did). */
  missed: MoveVerb["do"] | undefined;
  private downAt = 0;
  private tries = 0;
  private refusedAt = 0;
  private watchers = 0;
  private flight?: { stop: AbortController; done: Promise<void> };
  private timer?: () => void;
  private listeners = new Set<(prev: MoveView | undefined) => void>();

  constructor(private io: MoveIo) {
    this.view = io.keep.get();
  }

  on(f: (prev: MoveView | undefined) => void): () => void {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  }
  private say(prev = this.view) {
    for (const f of [...this.listeners]) f(prev);
  }

  /** Nobody has answered for long enough to say so. */
  get quiet(): boolean {
    return !!this.downAt && this.io.now() - this.downAt >= QUIET_MS;
  }

  /** A page that shows it is open: looked at now, and again until it closes. */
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

  /** Looks now (or waits for the one that is out). */
  look(): Promise<void> {
    if (this.flight) return this.flight.done;
    return this.go(undefined);
  }

  /** Says one verb. True once it was heard; what came of it is in the view. */
  async do(verb: MoveVerb): Promise<boolean> {
    if (this.doing) return false;
    this.doing = verb.do;
    this.missed = undefined;
    this.flight?.stop.abort();
    this.say();
    const heard = { ok: false };
    await this.go(verb, heard);
    this.doing = undefined;
    if (!heard.ok) {
      // It may have arrived with its answer lost: the view says. Only then is it said as missed.
      const before = JSON.stringify(this.view);
      await this.look();
      if (JSON.stringify(this.view) === before) this.missed = verb.do;
    }
    this.say();
    return !this.missed;
  }

  private go(verb: MoveVerb | undefined, heard?: { ok: boolean }): Promise<void> {
    this.timer?.();
    this.timer = undefined;
    const stop = new AbortController();
    const mine: { stop: AbortController; done: Promise<void> } = { stop, done: Promise.resolve() };
    mine.done = (async () => {
      const off = this.io.after(verb ? VERB_MS : LOOK_MS, () => stop.abort());
      const r = await this.io.ask(verb, stop.signal).catch(() => ({ status: 0, data: undefined }));
      off();
      // A verb took this look's place: what it heard is older than the verb.
      if (this.flight !== mine) return;
      this.flight = undefined;
      const ok = this.took(r);
      if (heard) heard.ok = ok;
      this.next();
    })();
    this.flight = mine;
    return mine.done;
  }

  /** Takes an answer; false when nobody (or something that isn't Ducter's door) gave it. */
  private took(r: { status: number; data?: unknown }): boolean {
    if (isView(r.data)) {
      const prev = this.view, was = this.quiet, first = !this.known;
      this.known = true;
      this.downAt = this.tries = this.refusedAt = 0;
      this.missed = undefined;
      const same = JSON.stringify(prev) === JSON.stringify(r.data);
      this.view = r.data;
      this.io.keep.set(movePage(r.data) ? r.data : undefined);
      if (!same || was || first) this.say(prev);
      return true;
    }
    // A Ducter from before this door, asked while nothing was moving: there is nothing to look at.
    if (!movePage(this.view) && (r.status === 404 || r.status === 200 || r.status === 401 || r.status === 403)) {
      const first = this.known === undefined;
      this.known = false;
      this.view = undefined;
      if (first) this.say();
      return true;
    }
    const was = this.quiet;
    this.downAt ||= this.io.now();
    this.tries++;
    if (r.status === 401) {
      this.refusedAt ||= this.io.now();
      if (this.io.now() - this.refusedAt >= REFUSED_MS) {
        const prev = this.view;
        this.view = undefined;
        this.known = false;
        this.downAt = this.tries = this.refusedAt = 0;
        this.io.keep.set(undefined);
        this.say(prev);
        return false;
      }
    } else this.refusedAt = 0;
    if (this.quiet !== was) this.say();
    return false;
  }

  private next() {
    this.timer?.();
    this.timer = undefined;
    if (this.flight || this.io.hidden()) return;
    if (this.known === false && !movePage(this.view)) return;
    const ms = pace(this.view, this.watchers > 0, this.tries, this.downAt ? this.io.now() - this.downAt : 0);
    if (ms !== undefined) this.timer = this.io.after(ms, () => void this.look());
  }

  /** The page came back to the front, or the link dropped: look now if anyone is looking. */
  wake() {
    if (this.io.hidden()) return;
    if (movePage(this.view) || this.watchers) void this.look();
  }
}
