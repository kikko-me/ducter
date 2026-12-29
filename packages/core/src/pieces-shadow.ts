// What Ducter would do for a big piece of work, written down beside it (design/work-engine.md §8a). Off unless
// DUCTER_PIECES_SHADOW=on, and only while the list itself (DUCTER_PIECES) is off.
//
// It is the list (pieces.ts) and its check (piece-check.ts), the same code, over a view of the Log that can't be
// written through: whatever they write goes to a file of its own, shadow.db. A stream of the Log wouldn't do, for
// every line there moves the number of each later one, and its words would be found by a search. Nobody else is
// given this list or this check, so no screen, brief or tool can show anything of it.
import type { Bodies, LogEvent } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { realClock, type Clock } from "./clock.ts";
import { openLog } from "./log.ts";
import type { LookUsed } from "./judge.ts";
import { createPieceCheck, type PieceCheckDeps } from "./piece-check.ts";
import { createPieces, type Pieces } from "./pieces.ts";
import type { PiecesAsk } from "./pieces-ask.ts";

/** Readings in one day, the whole home together. Measured: about a cent each (research/340 §4). */
export const SHADOW_READS_DAY = 60;
const OWN = new Set(["pieces", "piece_check", "piece_shadow", "look_used"]);
const HOUR = 3_600_000;
const ALL = Number.MAX_SAFE_INTEGER;

export interface PiecesShadow {
  pieces: Pieces;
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
  list: Omit<Parameters<typeof createPieces>[0], "log" | "rest" | "only">;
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
      const off = [log.subscribe((e: LogEvent) => void (OWN.has(e.kind) || fn(e))), mine.subscribe(fn)];
      return () => off.forEach((f) => f());
    },
  };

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
    for (const e of mine.read({ kinds: ["piece_shadow"], limit: ALL })) if (dayOf(Date.parse(e.ts)) === day) ((a) => (a === "read" ? reads++ : a === "ceiling" && (said = true)))((e.body as Bodies["piece_shadow"]).act);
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
  const split = (taskId: string) => ((log.read({ stream: `task:${taskId}`, kinds: ["until_try"], limit: ALL }).at(-1)?.body as Bodies["until_try"] | undefined)?.parts?.length ?? 0) > 1;
  const pieces = createPieces({ ...o.list, log: view as LogStore, rest, only: split });
  const check = createPieceCheck({
    ...o.check,
    // Everything that acts is out of its reach, whatever its code comes to do.
    tasks: { get: (id) => tasks.get(id), pendingDecisions: (id) => tasks.pendingDecisions(id), asideOnly: (id) => tasks.asideOnly(id), setState: () => {} } as PieceCheckDeps["tasks"],
    decisions: { isPending: (id) => o.check.decisions.isPending(id), resolution: (id) => o.check.decisions.resolution(id), close: () => false } as PieceCheckDeps["decisions"],
    log: view as LogStore, pieces, clock, acts: false, would: note, blind: () => rest() > 0,
    runner: () => undefined, finish: () => {}, renew: async () => false, start: async () => undefined,
  });
  return {
    pieces,
    log: mine,
    used: (u) => void mine.append({ stream: "looks", origin: "system", kind: "look_used", body: u }),
    setAsk: (ask) =>
      pieces.setAsk(async (f) => {
        // Also between the two askings of one reading (pieces.ts reads again without the maker's lines).
        if (rest()) throw new Error("the day's readings are used up");
        reads++;
        note({ taskId: "", act: "read", moved: "" });
        return ask(f);
      }),
    sweep: () => check.sweep(),
    stop() {
      check.stop();
      pieces.stop();
      mine.close();
    },
  };
}
