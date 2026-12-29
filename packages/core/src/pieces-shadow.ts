// What Ducter would do for a big piece of work, written down beside it (design/work-engine.md §8a). Off unless
// DUCTER_PIECES_SHADOW=on, and only while the list itself (DUCTER_PIECES) is off.
//
// It is the list (pieces.ts) and its check (piece-check.ts), the same code, over a view of the Log that can't be
// written through: whatever they write goes to a file of its own, shadow.db. A stream of the Log wouldn't do, for
// every line there moves the number of each later one, and its words would be found by a search. Nobody else is
// given this list or this check, so no screen, brief or tool can show anything of it.
import { Database } from "bun:sqlite";
import type { Bodies, LogEvent } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { realClock, type Clock } from "./clock.ts";
import { openLog } from "./log.ts";
import type { LookUsed } from "./judge.ts";
import { createPieceCheck, type PieceCheck, type PieceCheckDeps } from "./piece-check.ts";
import { createPieces, KNOWN_KINDS, knowNothing, learn, type GiveWay, type Known, type Pieces } from "./pieces.ts";
import type { PiecesAsk } from "./pieces-ask.ts";

/** Readings in one day, the whole home together. Measured: about a cent each (research/340 §4). */
export const SHADOW_READS_DAY = 60;
const OWN = new Set(["pieces", "piece_check", "piece_shadow", "look_used"]);
const HOUR = 3_600_000;
/** The home waits for nothing here: after this long at a stretch it lets everything else go first, */
const STRETCH_MS = 10;
/** for this long. */
const GIVE_WAY_MS = 2;
/** Lines of the home's Log read at once. */
const PAGE = 200;
/** What it knows is put down again after this many: at most so much is read once more after a crash. */
const KEEP_EVERY = 5_000;
const ALL = Number.MAX_SAFE_INTEGER;

export interface PiecesShadow {
  /** None until it knows the home's Log up to now: a moment after a start. */
  readonly pieces: Pieces | undefined;
  /** Its own record. */
  log: Pick<LogStore, "read">;
  setAsk(ask: PiecesAsk): void;
  /** What a reading used: counted here, not among the home's own. */
  used: LookUsed;
  sweep(): void;
  stop(): void;
}

export function createPiecesShadow(o: {
  path: string;
  persona: string;
  log: LogStore;
  list: Omit<Parameters<typeof createPieces>[0], "log" | "rest" | "only" | "known" | "giveWay">;
  check: Pick<PieceCheckDeps, "tasks" | "decisions" | "waits" | "online" | "held" | "stopped" | "goal" | "lang">;
  readsDay?: number;
}): PiecesShadow {
  const { log } = o;
  const clock: Clock = o.list.clock ?? realClock;
  const most = o.readsDay ?? SHADOW_READS_DAY;
  const mine = openLog({ path: o.path, persona: o.persona, clock });
  const note = (b: Bodies["piece_shadow"]) => void mine.append({ stream: `shadow:${b.taskId}`, origin: "system", kind: "piece_shadow", body: b });

  /** Reads the home's Log; what the list and the check write is read from, and written to, their own. */
  const view: Pick<LogStore, "read" | "append" | "subscribe"> = {
    append: (e) => mine.append(e),
    read(q = {}) {
      const own = q.kinds?.filter((k) => OWN.has(k)) ?? [];
      const theirs = q.kinds?.filter((k) => !OWN.has(k));
      const a = theirs && !theirs.length ? [] : log.read({ ...q, ...(theirs ? { kinds: theirs } : {}) });
      const b = own.length ? mine.read({ ...q, kinds: own }) : [];
      return b.length ? [...a, ...b].sort((x, y) => x.ts.localeCompare(y.ts)) : a;
    },
    subscribe(fn) {
      const off = [log.subscribe((e: LogEvent) => {
        if (!OWN.has(e.kind)) fn(e);
        upTo = e.seq;
        if (upTo - kept >= KEEP_EVERY) keep();
      }), mine.subscribe(fn)];
      return () => off.forEach((f) => f());
    },
  };

  // The computer's own clock: this is about how long the home is held, not about the time of day.
  let stopped = false;
  const failed = (err: unknown) => console.warn(`[pieces] nothing more is written beside the work: ${(err as Error).message}`);
  let from = performance.now();
  const giveWay = (): Promise<void> | undefined => {
    if (performance.now() - from < STRETCH_MS) return undefined;
    return new Promise((go) => (setTimeout(() => {
      from = performance.now();
      if (!stopped) go(); // whoever waits here ends with it
    }, GIVE_WAY_MS) as { unref?: () => void }).unref?.());
  };

  // What it knows of the home's Log, and up to which line. Kept in its own file, so that a start reads only what came since.
  const file = new Database(o.path);
  file.exec("PRAGMA busy_timeout = 5000; CREATE TABLE IF NOT EXISTS known (one INTEGER PRIMARY KEY, up_to INTEGER NOT NULL, at TEXT NOT NULL, body TEXT NOT NULL)");
  const atLine = (seq: number) => log.read({ fromSeq: seq, limit: 1 })[0]?.ts;
  const { known, from: had } = ((): { known: Known; from: number } => {
    const r = file.query("SELECT up_to, at, body FROM known WHERE one = 1").get() as { up_to: number; at: string; body: string } | null;
    if (!r || r.up_to > log.head() || atLine(r.up_to) !== r.at) return { known: knowNothing(), from: 0 }; // never, or of another Log
    const b = JSON.parse(r.body) as { reports: [string, number][]; with: [string, string[]][]; makes: string[]; opened: [string, number][] };
    return { from: r.up_to, known: { reports: new Map(b.reports), with: new Map(b.with.map(([id, l]) => [id, new Set(l)])), makes: new Set(b.makes), opened: new Map(b.opened) } };
  })();
  let upTo = had;
  let kept = had;
  const keep = () => {
    if (upTo === kept) return;
    kept = upTo;
    const body = { reports: [...known.reports], with: [...known.with].map(([id, l]) => [id, [...l]]), makes: [...known.makes], opened: [...known.opened] };
    file.query("INSERT OR REPLACE INTO known (one, up_to, at, body) VALUES (1, ?, ?, ?)").run(upTo, atLine(upTo) ?? "", JSON.stringify(body));
  };
  /** Ends in the same moment in which nothing is left: whoever listens from then on misses no line. */
  async function catchUp(): Promise<void> {
    for (let to = log.head(); upTo < to; to = log.head()) {
      // One kind at a time comes out of the index in its order, so a page costs a page however long the Log is.
      for (const kind of KNOWN_KINDS)
        for (let next = upTo + 1; next <= to; ) {
          await giveWay();
          const page = log.read({ kinds: [kind], fromSeq: next, beforeSeq: to + 1, limit: PAGE });
          for (const e of page) learn(known, e);
          next = page.length < PAGE ? to + 1 : page.at(-1)!.seq + 1;
        }
      upTo = to;
    }
    begin();
  }

  // The day's readings, counted from its own record, so a restart doesn't begin them again.
  const dayOf = (at: number) => {
    const zone = o.list.zone?.();
    return new Intl.DateTimeFormat("en-CA", zone ? { timeZone: zone } : {}).format(at);
  };
  let day = "";
  let reads = 0;
  let said = false;
  const today = (now: number) => {
    if (dayOf(now) === day) return;
    (day = dayOf(now)), (reads = 0), (said = false);
    // The newest first, until one of another day.
    for (let before = mine.head() + 1; before > 1; ) {
      const page = mine.read({ kinds: ["piece_shadow"], beforeSeq: before, limit: PAGE });
      const its = page.filter((e) => dayOf(Date.parse(e.ts)) === day);
      for (const e of its) ((a) => (a === "read" ? reads++ : a === "ceiling" && (said = true)))((e.body as Bodies["piece_shadow"]).act);
      before = its.length && its.length === page.length ? page[0]!.seq : 0;
    }
  };
  /** How long no reading may run: until their next day once this one's are used up. */
  const rest = (): number => {
    const now = clock.now();
    today(now);
    if (reads < most) return 0;
    let at = now + HOUR;
    while (dayOf(at) === day) at += HOUR;
    while (dayOf(at - 60_000) !== day) at -= 60_000;
    if (!said) (said = true), note({ taskId: "", act: "ceiling", until: new Date(at).toISOString(), moved: "" });
    return at - now;
  };

  const { tasks } = o.check;
  const split = (taskId: string) => ((log.read({ stream: `task:${taskId}`, kinds: ["until_try"], limit: 1 }).at(-1)?.body as Bodies["until_try"] | undefined)?.parts?.length ?? 0) > 1;
  let pieces: Pieces | undefined;
  let check: PieceCheck | undefined;
  let ask: PiecesAsk | undefined;
  const begin = () => {
    pieces = createPieces({ ...o.list, log: view as LogStore, rest, only: split, known, giveWay });
    if (ask) pieces.setAsk(ask);
    check = createPieceCheck({
      ...o.check,
      // Everything that acts is out of its reach, whatever its code comes to do.
      tasks: { get: (id) => tasks.get(id), pendingDecisions: (id) => tasks.pendingDecisions(id), asideOnly: (id) => tasks.asideOnly(id), setState: () => {} } as PieceCheckDeps["tasks"],
      decisions: { isPending: (id) => o.check.decisions.isPending(id), resolution: (id) => o.check.decisions.resolution(id), close: () => false } as PieceCheckDeps["decisions"],
      log: view as LogStore, pieces, clock, acts: false, would: note, blind: () => rest() > 0, giveWay,
      runner: () => undefined, finish: () => {}, renew: async () => false, start: async () => undefined,
    });
    keep();
  };
  void catchUp().catch(failed);
  return {
    get pieces() {
      return pieces;
    },
    log: mine,
    used: (u) => void mine.append({ stream: "looks", origin: "system", kind: "look_used", body: u }),
    setAsk(a) {
      ask = async (f) => {
        // Also between the two askings of one reading (pieces.ts reads again without the maker's lines).
        if (rest()) throw new Error("the day's readings are used up");
        reads++;
        note({ taskId: "", act: "read", moved: "" });
        return a(f);
      };
      pieces?.setAsk(ask);
    },
    sweep: () => check?.sweep(),
    stop() {
      stopped = true;
      check?.stop();
      pieces?.stop();
      try {
        if (pieces) keep();
      } catch (err) {
        failed(err); // it reads that much again
      }
      file.close();
      mine.close();
    },
  };
}
