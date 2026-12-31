// D1277: what a waiting task waits for, as a key two tasks can share, and the things that three or more of
// them wait for. From records alone, never a model and never likeness of words: the next step read for the
// facts that still stand (next-step.ts), the armed wait's own check, the usage limit, the computer, the open
// pull request it holds. A pull request known to be merged or closed holds nobody.
import type { CheckSpec, OnHand, TaskCard, WaiterView } from "@ducter/protocol";
import { checksNext, failedChecks, workerOn } from "@ducter/protocol/src/failing-checks.ts";
import type { WaitCause } from "@ducter/protocol/src/truth.ts";
import { refsInCheck } from "./holdings.ts";
import type { NextStep } from "./next-ask.ts";

/** Said over them from so many tasks on: two that share something are as quickly read apart. */
export const CAUSE_FROM = 3;

type Wait = Pick<WaiterView, "taskId" | "reason" | "state" | "limit" | "check" | "watch" | "at" | "nextLookAt">;

export interface SharedWaitDeps {
  /** The wait shown for that task (waiters.ts waitShown). */
  waiterOf: (taskId: string) => Wait | undefined;
  /** The first step left of its work, when its reading still stands. */
  stepOf: (taskId: string) => NextStep | undefined;
}

const FULL = /([\w.-]+\/[\w.-]+#\d+)(?!\d)/g;

/** The one pull request a wait is about, or none: two named are no one thing. */
function prOf(w: Wait, own: string[]): string | undefined {
  const refs = new Set([...refsInCheck(w.check), ...refsInCheck(w.watch as CheckSpec | undefined)].filter((r) => r.kind === "pr").map((r) => r.ref));
  if (!refs.size) {
    const said = String(w.reason ?? "");
    for (const m of said.matchAll(FULL)) refs.add(m[1]!.toLowerCase());
    // A bare number is only a pull request the task itself holds.
    if (!refs.size) for (const m of said.matchAll(/#(\d+)(?!\d)/g)) for (const p of own) if (p.endsWith(`#${m[1]}`)) refs.add(p);
  }
  return refs.size === 1 ? [...refs][0] : undefined;
}

/** The first thing it waits for. person: the next step is theirs, and `what` says it. */
export function waitKey(c: TaskCard, d: SharedWaitDeps): { key: string; what?: string } | undefined {
  if (c.truth?.state !== "waiting" || c.terminal || c.rounds?.paused || c.truth.held) return undefined;
  const w = d.waiterOf(c.taskId);
  if (w?.limit) return { key: `limit:${w.limit.harness}:${c.place?.device || "local"}${w.limit.account ? `:${w.limit.account}` : ""}` };
  const away = /^device:(?:asleep|closing|unreachable):(.+)$/.exec(String(c.reason ?? ""));
  if (away) return { key: `device:${away[1]}` };
  const step = d.stepOf(c.taskId);
  if (step?.who === "person") return { key: "person", what: step.what };
  if (step && step.who !== "own" && step.pr) return { key: `pr:${step.pr.toLowerCase()}` };
  const own = (c.prs ?? []).filter((p) => p.state === "open" && !p.letGo).map((p) => p.pr.toLowerCase());
  if (w) {
    const pr = prOf(w, own);
    if (pr) return { key: `pr:${pr}` };
    // The same look on the same computer is the same thing, whatever each calls it.
    if (w.check?.argv?.length) return { key: `check:${JSON.stringify([w.check.device || c.place?.device || "local", ...w.check.argv])}` };
    return undefined;
  }
  return own.length === 1 ? { key: `pr:${own[0]}` } : undefined;
}

/** Stamps each waiting card with its key, and lists the causes, the one that holds the most first. */
export function withSharedWaits(o: OnHand, d: SharedWaitDeps): OnHand {
  const state = new Map<string, { open: boolean; title?: string }>();
  for (const c of o.tasks)
    for (const p of c.prs ?? []) {
      const k = p.pr.toLowerCase();
      const had = state.get(k);
      const title = p.standing?.title ?? had?.title;
      state.set(k, { open: p.state === "open" && had?.open !== false, ...(title ? { title } : {}) });
    }
  const by = new Map<string, TaskCard[]>();
  const tasks = o.tasks.map((c) => {
    const k = waitKey(c, d);
    if (!k || (k.key.startsWith("pr:") && state.get(k.key.slice(3))?.open === false)) return c;
    if (k.key !== "person" && !c.heldUnder && !c.imported) by.set(k.key, [...(by.get(k.key) ?? []), c]);
    const wait = c.truth!.wait ?? { name: "" };
    return { ...c, truth: { ...c.truth!, wait: { ...wait, key: k.key, ...(k.what ? { yours: k.what } : {}) } } };
  });
  const causes = [...by]
    .filter(([, cs]) => cs.length >= CAUSE_FROM)
    .sort((a, b) => b[1].length - a[1].length)
    .map(([key, cs]): WaitCause => {
      const kind = key.slice(0, key.indexOf(":")) as WaitCause["kind"];
      const rest = key.slice(key.indexOf(":") + 1);
      const ids = cs.map((c) => c.taskId);
      if (kind === "pr") {
        const st = state.get(rest);
        const failed = tasks.some((c) => c.prs?.some((p) => p.pr.toLowerCase() === rest && failedChecks(p).length));
        const pending = tasks.some((c) => c.prs?.some((p) => p.pr.toLowerCase() === rest && p.state === "open" && p.standing?.checks?.pending.length));
        const next = failed ? checksNext(rest, tasks) : undefined;
        // "Nobody is on it" only where checks failed and nothing is set to go on with them (D1260).
        const mend = workerOn(rest, tasks) ? "on" : next === "none" ? "none" : pending || next === "again" ? "checks" : undefined;
        return { key, kind, what: st?.title ?? "", tasks: ids, ...(mend ? { mend } : {}) };
      }
      const w = d.waiterOf(ids[0]!);
      if (kind === "check") return { key, kind, what: String(w?.reason ?? "").trim(), tasks: ids };
      return { key, kind, what: kind === "limit" ? String(w?.limit?.harness ?? "") : rest, tasks: ids };
    });
  return { ...o, tasks, ...(o.truth && causes.length ? { truth: { ...o.truth, causes } } : {}) };
}
