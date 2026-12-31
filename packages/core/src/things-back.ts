// D1259 (design/tasks-page.md §4e): what happened since the person last had the Tasks page in front of them. They are
// one person with several devices, so there is one time for all of them: a client says when the page came in
// front and when it left, and the look is over when no device has it any more. Through a look the time stays, so
// nothing they are reading goes away. Only a look's end is written, one event each.
import type { Bodies, LogEvent, ThingsBack, ThingView } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { realClock, type Clock } from "./clock.ts";

/** Back within this, it is the same look: another screen for a moment, a reload, a socket that dropped. */
export const SAME_LOOK_MS = 2 * 60_000;

export interface ThingsBacks {
  /** `who`: the device's socket. */
  look(who: object, on: boolean): void;
  /** Since when, in ms; undefined: they never looked. */
  since(): number | undefined;
  /** What happened since, over the things as they stand. */
  of(i: BackInput): ThingsBack | undefined;
  stop(): void;
}

export interface BackInput {
  list: readonly ThingView[];
  thingOf: (taskId: string) => string;
  mainOf: (thing: string) => string | undefined;
  /** What lists call a task; none: it isn't theirs to see (another partner's, removed). */
  nameOf: (taskId: string) => string | undefined;
}

type End = { as: "done" | "failed" | "gone"; at: number };
const ENDS: Record<string, End["as"]> = { done: "done", done_claimed: "done", failed: "failed", dropped: "gone", superseded: "gone" };

export function createThingsBack(o: { log: LogStore; clock?: Clock }): ThingsBacks {
  const { log } = o;
  const clock = o.clock ?? realClock;
  const lookers = new Set<object>();
  const last = log.read({ kinds: ["things_seen"], limit: 1 })[0];
  /** The end of the last look, and the one before the look that goes on (or just ended). */
  let ended = last ? Date.parse(last.ts) : undefined;
  let before = ended;

  const ends = new Map<string, End>();
  const reported = new Map<string, number>();
  const news = new Map<string, { at: number; line: string }>();
  const fold = (e: LogEvent) => {
    if (e.kind === "task_state") {
      const b = e.body as Bodies["task_state"];
      const as = ENDS[b.attention];
      // Its session closing after it was done says "done" again: the first one is when.
      if (!as) ends.delete(b.taskId);
      else if (ends.get(b.taskId)?.as !== as) ends.set(b.taskId, { as, at: Date.parse(e.ts) });
    } else if (e.kind === "report") reported.set((e.body as Bodies["report"]).taskId, Date.parse(e.ts));
    else if (e.kind === "task_gist") {
      const b = e.body as Bodies["task_gist"];
      if (b.news) news.set(b.taskId, { at: Date.parse(e.ts), line: b.text });
    }
  };
  for (const e of log.read({ kinds: ["task_state", "report"], fromSeq: 0, limit: Number.MAX_SAFE_INTEGER })) fold(e);
  // Only the newest line of a thing is told: a few are plenty.
  for (const e of log.read({ kinds: ["task_gist"], limit: 200 })) fold(e);
  const off = log.subscribe(fold);

  const since = () => (lookers.size || (ended !== undefined && clock.now() - ended < SAME_LOOK_MS) ? before : ended);
  return {
    look(who, on) {
      if (on === lookers.has(who)) return;
      if (on) {
        if (!lookers.size) before = since();
        return void lookers.add(who);
      }
      lookers.delete(who);
      if (lookers.size) return;
      ended = clock.now();
      log.append({ stream: "looks", origin: "user", kind: "things_seen", body: {} });
    },
    since,
    of(i) {
      const from = since();
      if (from === undefined) return undefined;
      const out: Record<"done" | "failed", { id: string; name: string; at: number }[]> = { done: [], failed: [] };
      const listed = new Map(i.list.map((t) => [t.id, t]));
      const things = new Map<string, number>();
      for (const [id, e] of ends) if (e.at > from) ((t) => things.set(t, Math.max(things.get(t) ?? 0, e.at)))(i.thingOf(id));
      for (const [id, at] of things) {
        const t = listed.get(id);
        if (id.startsWith("auto:") || (t && t.state !== "done" && t.state !== "failed")) continue;
        // How the thing came out is how its own task did: a check that ended last says nothing of it.
        const main = i.mainOf(id);
        const as = main && ends.get(main)?.as;
        const name = t?.name ?? (main && i.nameOf(main));
        if (name && (as === "done" || as === "failed")) out[as].push({ id, name, at });
      }
      const changed = i.list.filter((t) => t.tasks.some((x) => (reported.get(x) ?? 0) > from || (ends.get(x)?.at ?? 0) > from)).map((t) => t.id);
      const told = i.list
        .filter((t) => t.state === "working" || t.state === "waiting" || t.state === "stopped")
        // Its own work's: a check's news is about the check, and an Auto has none (its own page tells it).
        .flatMap((t) => ((n) => (n && n.at > from ? [{ id: t.id, ...n }] : []))(t.main ? news.get(t.main) : undefined))
        .sort((a, b) => b.at - a.at)[0];
      if (!out.done.length && !out.failed.length && !changed.length && !told) return undefined;
      const named = (xs: { id: string; name: string; at: number }[]) => xs.sort((a, b) => b.at - a.at).map(({ id, name }) => ({ id, name }));
      return {
        since: new Date(from).toISOString(),
        done: named(out.done),
        ...(out.failed.length ? { failed: named(out.failed) } : {}),
        ...(changed.length ? { changed } : {}),
        ...(told ? { told: { id: told.id, line: told.line, at: new Date(told.at).toISOString() } } : {}),
      };
    },
    stop: () => void off(),
  };
}
