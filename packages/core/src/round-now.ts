// D988: what a round at work is doing now, from its Log only.
//
// hel 2026-12-10 (mem-release, task 732hkw6y on "Macbook Pro M3"): the run's last report was 15:18;
// from 15:37 to 16:01 it wrote three checkpoints and flipped working ↔ waiting on its own loop ("检查
// RC 预检所需的子模块是否下载完成"), and the Mac dropped twice. The Auto's card said 正在做 with the
// raw Slack title and nothing else, and its sidebar row said 随叫随到; only opening the task showed it
// moving. A round's "now" is the newest words the round wrote about where it stands: its latest
// checkpoint, the reason it waits on now, or its last report, whichever is newest, never a report
// older than a checkpoint. Its motion is a fact (a turn running, its session up), and a computer
// that isn't answering reads as that.
import type { KeepItemRun, LogEvent, TaskCard } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";

/** The most a "now" line carries (a card shows one line; the whole is in the task). */
export const NOW_MAX = 160;

/** A reason that is Ducter's own code, never the round's words (the computer away, D293). */
const UNREACHABLE = "device:unreachable:";

/** The first sentence of some words, short: structure (a sentence's end), never meaning. */
export function firstSentence(x: string, max = NOW_MAX): string {
  const line = x.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  const m = /^(.+?[。！？]|.+?[.!?](?=\s|$))/u.exec(line);
  const s = (m?.[1] ?? line).trim();
  return [...s].length > max ? `${[...s].slice(0, max - 1).join("")}…` : s;
}

/** The round's newest words about where it stands, and when they were written. */
export function newestWords(log: LogStore, taskId: string, reason?: string): { text: string; at: string; from: "checkpoint" | "reason" | "report" } | undefined {
  const stream = `task:${taskId}`;
  const cands: { seq: number; ts: string; text: string; from: "checkpoint" | "reason" | "report" }[] = [];
  const cp = log.read({ stream, kinds: ["checkpoint"], limit: 1 }).at(-1) as LogEvent<"checkpoint"> | undefined;
  if (cp?.body.text?.trim()) cands.push({ seq: cp.seq, ts: cp.ts, text: cp.body.text, from: "checkpoint" });
  const rp = log.read({ stream, kinds: ["report"], limit: 1 }).at(-1) as LogEvent<"report"> | undefined;
  if (rp?.body.summary?.trim()) cands.push({ seq: rp.seq, ts: rp.ts, text: rp.body.summary, from: "report" });
  // The reason it waits on now (its own loop's or wait's words), dated by the state that first said it.
  const why = reason?.trim();
  if (why && !why.startsWith(UNREACHABLE)) {
    const states = log.read({ stream, kinds: ["task_state"], limit: 40 }) as LogEvent<"task_state">[];
    let at: LogEvent<"task_state"> | undefined;
    for (let i = states.length - 1; i >= 0; i--) {
      const r = states[i]!.body.reason?.trim();
      if (r === why) at = states[i];
      else if (r) break;
    }
    // The same words as its report (a blocked report's summary is its reason): the report says them.
    if (at && why !== rp?.body.summary?.trim()) cands.push({ seq: at.seq, ts: at.ts, text: why, from: "reason" });
  }
  const best = cands.sort((a, b) => b.seq - a.seq)[0];
  if (!best) return undefined;
  const text = firstSentence(best.text);
  return text ? { text, at: best.ts, from: best.from } : undefined;
}

/**
 * A round at work, as its card says it: moving (a turn runs), resting (its session waits on its
 * own wait), or away (its computer isn't answering), with its newest words. Undefined for a round
 * that isn't at work (asking the person, finished).
 */
export function roundNow(log: LogStore, c: Pick<TaskCard, "taskId" | "attention" | "residency" | "reason" | "place">, computerName?: (device: string) => string | undefined, newest = newestWords): KeepItemRun | undefined {
  if (!["working", "queued", "blocked"].includes(c.attention)) return undefined;
  const reason = c.reason ?? "";
  const away = c.residency === "offline" || reason.startsWith(UNREACHABLE);
  const state: KeepItemRun["state"] = away ? "away" : c.attention === "blocked" ? "resting" : "moving";
  const dev = "device" in c.place ? c.place.device : undefined;
  const computer = away ? (reason.startsWith(UNREACHABLE) ? reason.slice(UNREACHABLE.length) : undefined) || (dev && dev !== "local" ? (computerName?.(dev) ?? dev) : undefined) : undefined;
  const words = newest(log, c.taskId, c.attention === "blocked" ? reason : undefined);
  return { state, ...(words ? { now: words.text, at: words.at } : {}), ...(computer ? { computer } : {}) };
}

