// D508: a task whose result is an open pull request is not done. Its work goes on in the PR (CI,
// reviews, the merge), so On hand stands it under where that PR is: ready to merge waits for you
// (等你, with the one thing to do, 合并 PR); every other open phase waits (在等); merged or closed
// is done. Its row says the phase in plain words with its facts, each its own element, and never
// offers a local merge or a new draft PR. D1159: a merge asked for that waits says so; one that stopped waiting is 等你 with why. The Mac reads the same (views/onhandpr.go); the phase is
// the protocol's prSaid, over its shared fixture.
import { workerOn } from "@ducter/protocol/src/failing-checks.ts";
import { prGoesOn, prOf, type PrSaid, type TaskPR } from "@ducter/protocol/src/pr-state.ts";
import { A } from "./app.ts";
import { refusalLine } from "./refusal.tsx";
import { attention, placeOf, type Task } from "./store.ts";
import { outcomeOf } from "./onhand-brief.tsx";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

/** The open PR a finished task's work goes on in, where it stands and where the board stands it. */
export function prRowOf(task: Task): { pr: TaskPR; said: PrSaid; stands: "needs" | "waiting" } | undefined {
  const a = attention(task);
  if (a !== "done" && a !== "done_claimed") return undefined;
  return prGoesOn(task.card?.prs);
}

/** The task made or holds a pull request: then its branch lives there (no local merge, no new draft PR). */
export function hasPR(task: Task): boolean {
  return !!task.card?.prs?.length || !!outcomeOf(task);
}

/** D1260: a task is at work on that pull request now (one that made it or took it over, never its reviewer). */
export const fixing = (pr: string | undefined): boolean => !!pr && !!workerOn(pr, A.S.onHand?.tasks ?? []);

/** A PR's phase in the person's words (base: the branch it merges into; pr: which one, so failed checks say
 *  what happens next). */
export function prPhaseWords(s: PrSaid, base = "main", pr?: string): string {
  if (s.phase === "failing" && pr) return t(fixing(pr) ? "onhand.prs.failing.on" : "onhand.prs.failing.none");
  // D519: every name filled, or the words without it (a babysitter's row read 「%s 要求修改」).
  if (s.phase === "changes") {
    const by = (s.by ?? []).filter((x) => x.trim());
    return by.length ? t("onhand.prs.changes", by.join(t("onhand.prs.sep"))) : t("onhand.prs.changes.anon");
  }
  if (s.phase === "conflict") return t("onhand.prs.conflict", base);
  // D602: let go as a duplicate (重复草稿，可关), never the CI it no longer waits on.
  if (s.phase === "duplicate") return t(s.draft ? "onhand.prs.duplicate.draft" : "onhand.prs.duplicate");
  return t(`onhand.prs.${s.phase}`);
}

/** A task's PR phase in the person's words, its base from the task's place. */
export function prWords(task: Task, s: PrSaid): string {
  const p = placeOf(task);
  return prPhaseWords(s, (p.kind === "repo" && p.baseBranch) || "main", prOf(task.card?.prs)?.pr);
}

/** What a row says beside the phase, each its own element: who it waits on or who signed off, what
 *  failed, how CI stands. */
export function prFacts(s: PrSaid): string[] {
  const sep = t("onhand.prs.sep");
  const out: string[] = [];
  if (s.phase === "review" && s.by?.length) out.push(t("onhand.prs.awaiting", s.by.join(sep)));
  if (s.phase === "ready" && s.by?.length) out.push(t("onhand.prs.approved", s.by.join(sep)));
  if (s.phase === "failing" && s.failed?.length) out.push(t("onhand.prs.failed", s.failed.join(sep)));
  const c = s.checks;
  if (c && s.phase !== "failing" && s.phase !== "ready") out.push(c.passed === c.total ? t("onhand.prs.allpassed") : t("onhand.prs.passed", c.passed, c.total));
  // D624: a draft whose phase is something else (changes, a conflict, failing CI) says it too.
  if (s.draft && s.phase !== "draft" && s.phase !== "duplicate") out.push(t("onhand.prs.draft"));
  if (s.sha) out.push(t("onhand.prs.head", s.sha));
  return out;
}

/** A PR row's one quiet line: the phase in the state's ink, then its facts, each its own element. */
export function PrLine({ task, pr, said, stands }: { task: Task; pr?: TaskPR; said: PrSaid; stands: "needs" | "waiting" }) {
  return (
    <span class={`o2 prl ${stands}`}>
      <span class="ph">{pr?.merge?.state === "stopped" ? refusalLine(pr.merge.refusal) || prWords(task, said) : prWords(task, said)}</span>
      {pr?.merge?.state === "waiting" && <span class="pf">{t("pr.merge.waiting")}</span>}
      {prFacts(said).map((f) => (
        <span key={f} class="pf">
          {f}
        </span>
      ))}
    </span>
  );
}
