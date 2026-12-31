// D1159: a no with its ways on. The home answers a tap that didn't go with a code, its facts and
// what can be done about it (protocol refusals.ts); this says it in the person's language and draws
// each way as a button that does it. One line for every place: the result, the working copy, the
// workbench. The Mac's twin is views/refusal.go.
import { refusalAsk, refusalSaid, stuckSaid, waysOf, type Refusal, type RefusalWay } from "@ducter/protocol/src/refusals.ts";
import { isLent } from "@ducter/protocol";
import { mergedElsewhere, prOf, prSaid, type TaskPR } from "@ducter/protocol/src/pr-state.ts";
import { A } from "./app.ts";
import { Btn } from "./controls.tsx";
import { attention, canIntegrate, finished, noRemote, stuckOf, title, type Task } from "./store.ts";
import { tellsWhy, type WhyPlace } from "./why-place.ts";
import { goUnsaved } from "./line-edit.tsx";
import { openBenchAt } from "./workbench.tsx";

const t = (k: string, ...a: unknown[]) => A.L.t(k, ...a);

/** The refusal's words, or the home's own sentence for a code this client doesn't know. */
export const refusalLine = (r: Refusal | undefined, message = ""): string => (r && refusalSaid(r, A.L.locale)) || message;

/** Does one way on; each is an action the client has already. */
export function takeWay(taskId: string, r: Refusal, w: RefusalWay) {
  const task = A.S.tasks.get(taskId);
  switch (w.do) {
    case "act":
      if (w.action === "undrop") return A.taskAction(taskId, "reopen");
      if (w.how === "as_is" && r.code.startsWith("edit_unsaved")) return A.goOnUnsaved(taskId);
      return w.action && A.taskAction(taskId, w.action, w.how, w.action === "merge_pr" ? { ...(typeof r.facts?.pr === "string" ? { pr: r.facts.pr } : {}), ...(w.head ? { head: w.head, base: w.base } : {}) } : undefined);
    case "ask": {
      const words = refusalAsk(r, A.L.locale);
      // Said as the person's own message; what stopped it is the task's now.
      if (words && A.sendToTask(taskId, words, true) && task) task.acted = undefined;
      return A.changed();
    }
    case "sign_in":
      return A.signInGitHub(w.device);
    case "open":
      return void window.open(w.url, "_blank", "noopener");
    case "changes":
      return task && (r.code.startsWith("edit_unsaved") ? goUnsaved(task) : openBenchAt(task, "changes"));
    case "update":
      return A.openSettings("devices");
  }
}

/** The ways as buttons: the first a clay one, the rest quiet. */
export function Ways({ taskId, r }: { taskId: string; r: Refusal }) {
  const task = A.S.tasks.get(taskId);
  const ways = waysOf(r, A.L.locale);
  if (!ways.length) return null;
  return (
    <span class="ways">
      {ways.map(({ way, label }, i) => (
        <Btn key={label} kind={i ? "text" : "secondary"} size="sm" label={label} about={task ? title(task) : undefined} onClick={() => takeWay(taskId, r, way)} />
      ))}
    </span>
  );
}

/** What stopped it, then what can be done. */
export function RefusalLine({ taskId, r, message }: { taskId: string; r?: Refusal; message?: string }) {
  const words = refusalLine(r, message);
  if (!words) return null;
  return (
    <div class="refusal" role="status" dir="auto">
      <span class="refusal-why">{words}</span>
      {r && <Ways taskId={taskId} r={r} />}
    </div>
  );
}

/** D1285: a branch that can't be merged as it stands: what is in the way, and in the merge's place its
 *  first way on, the task settling it. Undefined: nothing is known against it, or a PR says it itself. */
export function stuckNow(task: Task): Refusal | undefined {
  return finished(task) && canIntegrate(task) && !task.acting && !prOf(task.card?.prs) ? stuckOf(task) : undefined;
}
export function StuckBtn({ task, r, size, kind = "primary" }: { task: Task; r: Refusal; size?: "sm"; kind?: "primary" | "secondary" }) {
  const way = waysOf(r, A.L.locale).find((x) => x.way.do === "ask");
  return way ? <Btn kind={kind} {...(size ? { size } : {})} label={way.label} about={title(task)} onClick={() => takeWay(task.id, r, way.way)} /> : null;
}

/** The task's open PR that Merge speaks of. */
export function openPrOf(task: Task): TaskPR | undefined {
  const pr = prOf(task.card?.prs);
  return pr?.state === "open" && !pr.letGo ? pr : undefined;
}

/** What Merge offers on an open PR: now, once it can (its checks or a review are what it waits for), or nothing here. */
export function mergeOffer(task: Task): "now" | "later" | undefined {
  const pr = openPrOf(task);
  // D1161: nothing new of it is merged while the person works on it; a merge that waits goes on.
  if (!pr || isLent(task.card) || pr.merge?.state === "waiting") return undefined;
  const phase = prSaid(pr).phase;
  return phase === "ready" ? "now" : phase === "checks" || phase === "review" ? "later" : undefined;
}

export function MergePrBtn({ task, size, plain }: { task: Task; size?: "sm"; plain?: boolean }) {
  const offer = mergeOffer(task);
  if (!offer) return null;
  return offer === "now" ? (
    <Btn kind={plain ? "secondary" : "primary"} {...(size ? { size } : {})} label={t("onhand.prs.merge")} about={title(task)} onClick={() => A.taskAction(task.id, "merge_pr")} />
  ) : (
    <Btn kind="secondary" {...(size ? { size } : {})} label={t("pr.merge.later")} about={title(task)} onClick={() => A.taskAction(task.id, "merge_pr", "when_ready")} />
  );
}

/** On a task's page while its PR is what is left (it isn't finished then, so there is no outcome to
 *  hold them): Merge when it's ready, a merge that waits, and why one didn't go. Merge PR itself is
 *  the head's verb. */
export function PrNext({ task }: { task: Task }) {
  const pr = !finished(task) && openPrOf(task);
  if (!pr) return null;
  const later = mergeOffer(task) === "later" && attention(task) !== "working" && !task.acting && !task.unsure;
  if (!later && !task.acting && !task.unsure && !pr.merge && task.acted?.ok !== false) return null;
  return (
    <div class="outcome" data-says={task.id}>
      {task.acting && <span class="small">{t(`result.acting.${task.acting}`, "")}</span>}
      {task.unsure && (
        // The answer was lost with the connection, and nothing since says what became of it.
        <div class="btns">
          <span class="small">{t("result.unsure")}</span>
          <Btn kind="secondary" label={t("task.action.retry")} about={title(task)} onClick={() => A.retryAction(task.id)} />
        </div>
      )}
      {later && (
        <div class="btns">
          <MergePrBtn task={task} />
        </div>
      )}
      <MergeLines task={task} />
    </div>
  );
}

/** A merge the person asked for that waits, with the way back; and what stopped the last try. */
export function MergeLines({ task, at = "page" }: { task: Task; at?: WhyPlace }) {
  if (task.acting) return null;
  const here = tellsWhy(task.id, at);
  // An open PR's, or that the merge of this one went into another branch.
  const pr = prOf(task.card?.prs);
  const merge = openPrOf(task)?.merge ?? (pr && mergedElsewhere(pr) ? pr.merge : undefined);
  const a = task.acted;
  const stuck = stuckNow(task);
  const why = stuck && stuckSaid(stuck, A.L.locale);
  // Tried or not, what is in the way is said once.
  const no = here && a && !a.ok && !(why && a.refusal && (a.refusal.code === stuck.code || a.action === "merge")) && (a.action === "merge" || a.action === "open_pr" || a.action === "merge_pr") ? a : undefined;
  return (
    <>
      {why && (
        <div class="refusal" role="status" dir="auto">
          <span class="refusal-why">{why}</span>
        </div>
      )}
      {merge?.state === "waiting" && (
        <div class="refusal wait" role="status">
          <span class="refusal-why">{t("pr.merge.waiting")}</span>
          <span class="ways">
            <Btn kind="text" size="sm" label={t("pr.merge.stop")} about={title(task)} onClick={() => A.taskAction(task.id, "merge_pr", "stop")} />
          </span>
        </div>
      )}
      {no?.action === "open_pr" && noRemote(task) ? (
        // How the repository is, not something that went wrong: muted.
        <div class="small" role="status">
          {t("result.pr.noremote")}
        </div>
      ) : no ? (
        <RefusalLine taskId={task.id} r={no.refusal} message={no.action === "open_pr" ? t("result.pr.failed", no.message ?? "") : t("result.action.failed", no.message ?? "")} />
      ) : (
        here && merge?.state === "stopped" && <RefusalLine taskId={task.id} r={merge.refusal} />
      )}
    </>
  );
}
