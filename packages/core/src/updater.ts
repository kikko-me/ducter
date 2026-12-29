// D-PENDING-UPDATER (design/box.md "Updating itself at night"): a Ducter in a container is replaced from
// outside, by an updater the person put beside it. Ducter can't reach or command it. It only answers
// its two questions, and what it was asked is how it knows that the updater is there.
//
// Yes means: nothing would be cut now, and nothing new starts until this process is stopped. That
// rest ends by itself (REST_MS) when the stop never comes. Whatever can't be found out is a no.
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { NightUpdater, RestWhy, UpdaterAnswer, UpdaterAsk } from "@ducter/protocol/src/updater.ts";
import { realClock, type Clock } from "./clock.ts";

export const UPDATER_FILE = "updater.json";
/** From the yes to the stop is under a second; a slow NAS makes the new container first. */
export const REST_MS = 2 * 60_000;
/** Without a look for this long the updater is gone, and the card shows the line to copy again. */
export const GONE_MS = 3 * 24 * 3_600_000 + 6 * 3_600_000;
/** Nights with a newer version out and still the old one here, before the card says so. */
export const MISSED_NIGHTS = 3;
/** The person said something this recently: they are in the middle of talking. */
export const PERSON_MS = 10 * 60_000;

interface Kept {
  v: 1;
  lookedAt: string;
  /** Its looks with a newer version out, while this version ran: which nights, and on which it was busy. */
  behind?: { on: string; nights: string[]; busy: string[] };
}

export interface UpdaterDeps {
  dataDir: string;
  version: string;
  clock?: Clock;
  /** What a restart would cut now; empty: nothing. */
  busy: () => RestWhy[];
  /** Nothing new starts, and the other way. */
  rest: (on: boolean) => void;
  /** A version newer than this one is known. */
  newer: () => boolean;
}

export interface Updater {
  ask(what: UpdaterAsk): UpdaterAnswer;
  view(): NightUpdater | undefined;
  onChange(fn: () => void): () => void;
  stop(): void;
}

function read(file: string): Kept | undefined {
  try {
    const k = JSON.parse(readFileSync(file, "utf8")) as Kept;
    return k?.v === 1 && Number.isFinite(Date.parse(k.lookedAt)) ? k : undefined;
  } catch {
    return undefined;
  }
}

export function createUpdater(d: UpdaterDeps): Updater {
  const clock = d.clock ?? realClock;
  const file = join(d.dataDir, UPDATER_FILE);
  const fns = new Set<() => void>();
  let kept = read(file);
  let resting: unknown;

  const night = () => new Date(clock.now()).toISOString().slice(0, 10);
  const add = (xs: string[], x: string) => (xs.includes(x) ? xs : [...xs, x].slice(-60));

  function keep(k: Kept) {
    kept = k;
    try {
      writeFileSync(`${file}.tmp`, JSON.stringify(k) + "\n", { mode: 0o600 });
      renameSync(`${file}.tmp`, file);
    } catch (err) {
      console.warn("[updater] could not write:", (err as Error).message); // the answer doesn't hang on it
    }
    for (const fn of fns) queueMicrotask(fn);
  }

  function end() {
    if (resting === undefined) return;
    clock.clearTimeout(resting);
    resting = undefined;
    d.rest(false);
  }

  return {
    ask(what) {
      // Asked for this version only: after an update the count starts again.
      const was = kept?.behind?.on === d.version ? kept.behind : { on: d.version, nights: [], busy: [] };
      const why = what === "ready" ? d.busy() : [];
      const behind = what === "ready" || d.newer();
      const now = night();
      keep({
        v: 1,
        lookedAt: new Date(clock.now()).toISOString(),
        ...(behind ? { behind: { on: d.version, nights: add(was.nights, now), busy: why.length ? add(was.busy, now) : was.busy } } : {}),
      });
      if (why.length) return { ok: false, busy: why };
      if (what === "ready") {
        const first = resting === undefined;
        if (!first) clock.clearTimeout(resting);
        resting = clock.setTimeout(end, REST_MS);
        if (first) d.rest(true);
      }
      return { ok: true };
    },
    view() {
      if (!kept || clock.now() - Date.parse(kept.lookedAt) > GONE_MS) return undefined;
      const b = kept.behind?.on === d.version && d.newer() ? kept.behind : undefined;
      const missed = b && b.nights.length >= MISSED_NIGHTS ? { nights: b.nights.length, why: b.busy.length * 2 > b.nights.length ? ("busy" as const) : ("other" as const) } : undefined;
      return { lookedAt: kept.lookedAt, ...(missed ? { missed } : {}) };
    },
    onChange(fn) {
      fns.add(fn);
      return () => fns.delete(fn);
    },
    stop: () => {
      if (resting !== undefined) clock.clearTimeout(resting);
      resting = undefined;
    },
  };
}
