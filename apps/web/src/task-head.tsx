// D679 (D677 part 3): an opened coding task's header is built around its pull request. The
// branch gives way to a PR chip (#11064 and where it stands in a word or two, "+1" when it holds
// more) that opens the same working-copy panel (task-info.tsx), the branch in its tooltip and in
// the panel. Beside it the one verb its state calls for, each an existing path: 合并 PR when the PR
// is ready (the person's own tap is the Go; core merges it on GitHub, D1159), 看改动 when
// there are changes to see (the workbench's Changes). 工作台 is its panel toggle again (beside the
// conversation, wide; a sheet on a phone). The Mac draws the same (views/taskhead.go).
import { nameWords } from "./task-name.tsx";
import { failedChecks } from "@ducter/protocol/src/failing-checks.ts";
import { prOf, prSaid, type PrPhase, type PrSaid, type TaskPR } from "@ducter/protocol/src/pr-state.ts";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { A } from "./app.ts";
import { Btn, Chev } from "./controls.tsx";
import { spoken } from "./format.ts";
import { prWords } from "./onhand-pr.tsx";
import { finished, placeOf, type Task, title } from "./store.ts";
import { mergeOffer } from "./refusal.tsx";
import { PrMark, TaskInfo } from "./task-info.tsx";
import { benchable, benchShown, BenchToggle, dataOf, openBenchAt } from "./workbench.tsx";
import { walkOrder } from "./onhand.tsx";
import { cutAtWord, isLent } from "@ducter/protocol";

const t = (k: string, ...a: unknown[]) => A.L.t(k, ...a);

/** The PR the header speaks of (an open one it carries, else the newest) and how many more it holds. */
export function headPrs(task: Task): { pr: TaskPR; more: number } | undefined {
  const prs = task.card?.prs;
  const pr = prOf(prs);
  return pr ? { pr, more: (prs?.length ?? 1) - 1 } : undefined;
}

/** "#11064" from "owner/repo#11064". */
export const headPrNum = (id: string) => (id.includes("#") ? `#${id.split("#").at(-1)}` : id);

/** A PR's phase in the chip's few words: 已合并, 检查 11/12, 要改, 草稿, 可合并. */
export function prChipWord(s: PrSaid): string {
  if (s.phase === "checks" && s.checks?.total) return t("head.pr.checks.n", s.checks.passed, s.checks.total);
  return t(`head.pr.${s.phase}`);
}

/** Every check that failed on the PR the head speaks of, by name: what a row leaves to the opened task (D1260). */
export const headChecks = (task: Task): string[] => ((h) => (h ? failedChecks(h.pr) : []))(headPrs(task));

/** The chip word's tone: done for merged and ready, else quiet: red is for what really failed (D1260). */
export function prChipTone(phase: PrPhase): "done" | "" {
  if (phase === "merged" || phase === "ready") return "done";
  return "";
}

/** The PR chip: the working-copy button (D220) in the branch's place, opening the same panel. */
export function PrChip({ task }: { task: Task }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const h = headPrs(task);
  if (!h) return null;
  const s = prSaid(h.pr);
  const branch = (placeOf(task) as { branch?: string }).branch;
  const words = prWords(task, s);
  const tip = [h.pr.pr, words, branch ? t("head.pr.branch", branch) : ""].filter(Boolean).join("\n");
  const name = spoken(A.L, h.pr.pr, words, h.more ? t("head.pr.others", h.more) : "", branch ? t("head.pr.branch", branch) : "");
  const tone = prChipTone(s.phase);
  return (
    <span class="info-anchor">
      <button ref={btn} class={`info-btn pr-chip${open ? " on" : ""}`} aria-label={name} aria-expanded={open} aria-haspopup="dialog" title={tip} onClick={() => setOpen(!open)}>
        <PrMark />
        <span class="pr-n">{headPrNum(h.pr.pr)}</span>
        <span class={`pr-w${tone ? ` ${tone}` : ""}`}>{prChipWord(s)}</span>
        {h.more > 0 && <span class="pr-more">{t("head.pr.more", h.more)}</span>}
        <Chev />
      </button>
      {open && <TaskInfo task={task} onClose={() => (setOpen(false), btn.current?.focus())} />}
    </span>
  );
}

/** Which verb the task's state calls for, if any. */
export function headVerb(task: Task): "merge" | "changes" | undefined {
  if (task.acting) return undefined;
  if (headPrs(task) && mergeOffer(task) === "now") return "merge";
  const live = dataOf(task.id).changes;
  const files = live ? live.files.length + live.more : (task.card?.changes?.files ?? 0);
  // D1285: a finished one has it beside its result.
  if (files > 0 && !finished(task) && benchable(task) && benchShown.taskId !== task.id) return "changes";
  return undefined;
}

/** The verb as a button: each an existing path. */
export function TaskVerb({ task }: { task: Task }) {
  const v = headVerb(task);
  if (!v) return null;
  if (v === "merge") {
    return <Btn kind="secondary" size="sm" class="head-verb" label={t("onhand.prs.merge")} about={title(task)} onClick={() => A.taskAction(task.id, "merge_pr")} />;
  }
  return <Btn kind="text" size="sm" class="head-verb" label={t("head.verb.changes")} about={title(task)} onClick={() => openBenchAt(task, "changes")} />;
}

/** The bar's actions for an opened task: its PR (else nothing: the branch is in the panel), its
 *  verb, the workbench. A phone's one-column bar keeps its own two (D484); the chip goes in the head. */
export function TaskHeadActs({ task }: { task: Task }) {
  return (
    <>
      <PrChip task={task} />
      <TaskVerb task={task} />
      <BenchToggle task={task} />
    </>
  );
}

/**
 * Whether the opened task's bar is too narrow for its PR chip, its verb and the workbench mark
 * beside the way up, ⋯ and the fill (a foldable's half: 340–450 wide; an iPad's pane: 410–546).
 * Then they leave the bar: the chip and the verb stand in the task's head, as on a phone's
 * one-column task (D679), and the workbench is ⋯'s row; the bar keeps ‹ Tasks, ⋯ and the fill
 * (D635). Measured, not guessed from the width: the words differ by language and by PR.
 *
 * `page` is the task's page; its bar is the header beside it. While the actions are in the bar,
 * an overflowing bar records the room they need; out of it, the bar takes them back once it is
 * that wide again. `key` names what the bar holds (the task, its PR and verb, the language), so a
 * new task or a new verb is measured afresh.
 */
export function useBarTight(page: { current: HTMLElement | null }, key: string, on = true): boolean {
  const [st, setSt] = useState({ key, tight: false });
  const need = useRef({ key, w: 0 });
  const tight = st.key === key && st.tight;
  useLayoutEffect(() => {
    const bar = on ? page.current?.parentElement?.querySelector<HTMLElement>(":scope > header.top") : undefined;
    if (!bar) return;
    if (need.current.key !== key) need.current = { key, w: 0 };
    const check = () => {
      const room = bar.clientWidth;
      if (!tight) {
        // How far the last control runs past the bar's inner edge (into its padding or beyond).
        const end = bar.getBoundingClientRect().right - (parseFloat(getComputedStyle(bar).paddingRight) || 0);
        let last = -Infinity;
        for (const el of bar.querySelectorAll<HTMLElement>(":scope > *, :scope > .acts > *")) {
          const r = el.getBoundingClientRect();
          if (r.width) last = Math.max(last, r.right);
        }
        if (last > end + 0.5) {
          need.current = { key, w: Math.ceil(room + last - end) + 1 };
          setSt({ key, tight: true });
        }
      } else if (room >= need.current.w) setSt({ key, tight: false });
    };
    check();
    if (typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver(check);
    ro.observe(bar);
    // Fonts arriving late change the words' widths.
    document.fonts?.ready.then(check).catch(() => {});
    return () => ro.disconnect();
  }, [key, tight, on]);
  return on && tight;
}

/** What the bar's room depends on: the task, its PR and where it stands, its verb, whether it has
 *  a workbench, the language. */
export function barKey(task: Task | undefined): string {
  if (!task) return "";
  const h = headPrs(task);
  return [task.id, h ? `${h.pr.pr}:${prChipWord(prSaid(h.pr))}:${h.more}` : "", headVerb(task) ?? "", benchable(task) ? "bench" : "", A.L.lang].join("|");
}

/** A neighbour's short title, cut at a word's end. */
export function neighbourTitle(id: string): string {
  const x = A.S.tasks.get(id);
  return x ? cutAtWord(nameWords(x), A.L.style.cased ? 28 : 16) : "";
}

/** The tasks before and after this one in On hand's order. */
export function neighbours(id: string): { prev?: string; next?: string } {
  const o = walkOrder(id);
  const i = o.indexOf(id);
  if (i < 0) return {};
  return { prev: o[i - 1], next: o[i + 1] };
}

