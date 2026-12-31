// D1154: how 全部任务 / All tasks is arranged (by state or by project), and 紧凑 / Compact, its dense
// table (D662, private research, 2026-11-27 §3.5; D702). One row per
// task, as row-says.ts decides it (D1152): its mark, title, sentence and time, with a column for a fact
// only while enough rows have one and they differ; an Auto's rounds are one row. Compact is a way of
// drawing the same page, never a second one: one filter with its count, its head when anything is on,
// the sort and Compact are one saved view, and the same tasks and actions stand behind it.
//
// Under eight tasks none of this is offered: the consumer keeps today's calm board.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { createPortal } from "preact/compat";
import { isLent, type BoardView, type KeepSheet, type TaskFilter, type TaskSort } from "@ducter/protocol";
import { BUILTIN_VIEWS, VIEW_NAME_MAX, VIEWS_MAX } from "@ducter/protocol/src/views.ts";
import { prOf, prSaid } from "@ducter/protocol/src/pr-state.ts";
import { A } from "./app.ts";
import { BY_KEY, keep, MODE_KEY, type By } from "./arrange-kept.ts";
import { isGoing, StandItems } from "./going.tsx";
import { Btn, ChipButton, Field, Seg, SelectionBar, TableRow } from "./controls.tsx";
import { Menu, MenuHead, MenuItem, MenuSep } from "./menu.tsx";
import { harnessName } from "./format.ts";
import { attention, harnessOf, leftStopped, placeOf, type Task } from "./store.ts";
import { waitStands } from "./work.tsx";
import { computerName, computers } from "./where.ts";
import { ensureSteps, Outcome } from "./onhand-brief.tsx";
import { RoleWord } from "./task-name.tsx";
import { shortTitle } from "./transcript.tsx";
import { bulkOf, L, matches, sourceGroups, waitsForYou, type Room } from "./onhand.tsx";
import { PartnerMark } from "./partners.tsx";
import { RowBody, RowFacts, TaskMark } from "./row.tsx";
import { prFact, rowSays, rowTip, signOf, type RowCtx, type RowSays, type RowSign } from "./row-says.ts";
import { roundIds } from "./sidebar-model.ts";

export { readBy, readCompact, takeKeptFocus } from "./arrange-kept.ts";
const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

/** The two arrangements and Compact are offered from this many tasks on: under it All tasks is by state. */
export const LIST_FROM = 8;
const LONG_MS = 6 * 3600_000;
export function setCompact(on: boolean) {
  L.compact = on;
  if (!on) (L.picking = false), (L.sort = "urgency");
  keep(MODE_KEY, on ? "list" : "");
}
/** Shown from eight tasks, or while a choice is kept, so a person with a few sees neither. */
export const arrangeShown = () => L.by !== "state" || L.compact || A.S.board().lanes.slice(0, 4).flat().length >= LIST_FROM;

/** How All tasks is arranged: by state or by project, and Compact, one line a task. */
export function Arrange() {
  if (!arrangeShown()) return null;
  return (
    <span class="arrange">
      <Seg
        label={t("onhand.by")}
        value={L.by}
        options={(["state", "project"] as By[]).map((v) => ({ v, label: t(`onhand.by.${v}`) }))}
        onPick={(v) => ((L.by = v), keep(BY_KEY, v === "project" ? v : ""), A.changed())}
      />
      <ChipButton label={t("onhand.compact")} about={t("onhand.compact.about")} on={L.compact} onClick={() => (setCompact(!L.compact), A.changed())} />
    </span>
  );
}

/** D1154: where there is no such bar (a phone, a narrow window, beside the conversation), one quiet
 *  button says how the page is arranged, and its menu holds the rest: by state or by project, Compact
 *  and its order, the filter, the views. */
export function ArrangeMenu(p: FilterProps) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"" | "filter" | "views">("");
  const by = (v: By) => ((L.by = v), keep(BY_KEY, v === "project" ? v : ""), close());
  const close = () => (setOpen(false), setStep(""), A.changed());
  const now = t(`onhand.by.${L.by}`);
  const views = savedViews(p.tasks);
  return (
    <span class="fchip-wrap">
      <Btn kind="text" size="sm" class="filter-open arrange-open" label={L.compact ? t("onhand.by.compact", now) : now} about={t("onhand.by")} menu expanded={open} onClick={() => (setStep(""), setOpen(!open))} />
      {open && (
        <Menu class="pmenu filter-menu" label={step === "filter" ? t("onhand.filter") : step === "views" ? t("onhand.views") : t("onhand.by")} onClose={close}>
          {step === "filter" ? (
            <FilterItems {...p} close={close} />
          ) : step === "views" ? (
            <ViewItems tasks={p.tasks} removing close={close} />
          ) : (
            <>
              {(["state", "project"] as By[]).map((v) => (
                <MenuItem key={v} checked={L.by === v} onClick={() => by(v)}>
                  {t(`onhand.by.${v}`)}
                </MenuItem>
              ))}
              <MenuSep />
              <MenuItem role="menuitemcheckbox" checked={L.compact} title={t("onhand.compact.about")} onClick={() => (setCompact(!L.compact), close())}>
                {t("onhand.compact")}
              </MenuItem>
              {L.compact &&
                (["urgency", "changed", "age"] as TaskSort[]).map((x) => (
                  <MenuItem key={x} class="sub" checked={L.sort === x} onClick={() => ((L.sort = x), close())}>
                    {t(`onhand.sort.${x}`)}
                  </MenuItem>
                ))}
              <MenuSep />
              <MenuItem expanded={false} onClick={() => setStep("filter")}>
                {t("onhand.filter.more")}
              </MenuItem>
              {views.length > 0 && (
                <>
                  <MenuSep />
                  <MenuHead>{t("onhand.views")}</MenuHead>
                  <ViewItems tasks={p.tasks} onRemoving={() => setStep("views")} close={close} />
                </>
              )}
            </>
          )}
        </Menu>
      )}
    </span>
  );
}

/** Every task one row each: a card under another holder's PR is not a second row. */
export function listTasks(tasks: Iterable<Task>): Task[] {
  return [...tasks].filter((x) => !!x.card && !x.card.heldUnder && attention(x) !== "superseded" && attention(x) !== "dropped");
}

/** The one truth state, as D661 derives it; a failure is the done tier's (the references' order). */
export function truthState(task: Task): "needs_you" | "stopped" | "working" | "waiting" | "done" {
  const s = task.card?.truth?.state;
  if (isLent(task.card) && s !== "needs_you") return "waiting"; // D1161
  if (s === "needs_you" || s === "stopped" || s === "working" || s === "waiting") return s;
  if (s === "done" || s === "failed") return "done";
  const a = attention(task);
  if (a === "needs_you") return "needs_you";
  if (a === "working" || a === "queued") return "working";
  if (a === "blocked") return "waiting";
  return "done";
}

/** A task's state's own time: when it came into the state it is in. */
export function stateSince(task: Task): string {
  return task.card?.truth?.since ?? task.card?.updatedAt ?? task.card?.openedAt ?? "";
}

const ageMs = (task: Task, now = Date.now()) => {
  const at = Date.parse(stateSince(task));
  return Number.isFinite(at) ? Math.max(0, now - at) : 0;
};

/** 跑了很久的 / Running long: working, or in rounds, for more than six hours. */
export function runningLong(task: Task, now = Date.now()): boolean {
  const s = truthState(task);
  if (!(s === "working" || !!task.card?.rounds)) return false;
  return ageMs(task, now) >= LONG_MS;
}

/** An open PR (or one ready to merge) is waiting: the PR cell has something to say. */
export function prWaiting(task: Task): boolean {
  const pr = prOf(task.card?.prs);
  if (pr) {
    const said = prSaid(pr);
    return pr.state === "open" && said.phase !== "merged" && said.phase !== "closed" && said.phase !== "let_go" && said.phase !== "duplicate";
  }
  return !!prNo(task);
}

/** 来自 / From: the to-do source a task came from (its id; D341), the same key the board's 来自
 *  chips use. */
export function sourceOf(task: Task): string {
  const s = task.card?.source as { kind?: string; source?: string } | undefined;
  return s?.source ?? s?.kind ?? "";
}

/** A source's name as the 来自 chips say it (GitHub, the vault's name). */
export function sourceName(id: string): string {
  return sourceGroups().find((g) => g.key === `src:${id}`)?.name ?? id;
}

export function taskMatches(task: Task, f: TaskFilter, now = Date.now()): boolean {
  if (f.state && truthState(task) !== f.state) return false;
  if (f.project && task.card?.projectKey !== f.project) return false;
  const p = placeOf(task);
  if (f.computer && (p.kind === "none" ? "" : (p as { device?: string }).device ?? "local") !== f.computer) return false;
  if (f.agent && (task.card?.harness ?? "") !== f.agent) return false;
  if (f.source && sourceOf(task) !== f.source) return false;
  if (f.long && !runningLong(task, now)) return false;
  if (f.pr && !prWaiting(task)) return false;
  return true;
}

/** D1152: the urgent order is the marks' own: a PR in trouble or in review stands with the failures and
 *  the waits, never under what is done. */
const RANK: Record<RowSign, number> = { needs: 0, failed: 1, stopped: 2, working: 3, going: 4, waiting: 5, rounds: 6, new: 7, done: 8 };

/** A row's state in words; one still going says its round is done, never the whole. */
const stateWords = (x: Task) => x.card?.terminal ? t("term.state") : leftStopped(x) ? t("subject.left") : (isGoing(x) && truthState(x) === "done" ? t("going.state") : t(`onhand.state.${truthState(x)}`));

/** The rows the list draws: the filter, Find's words, then the order chosen. */
export function listRows(tasks: Task[], f: TaskFilter, sort: TaskSort, q = "", now = Date.now()): Task[] {
  const low = q.trim().toLowerCase();
  const rows = tasks.filter((x) => taskMatches(x, f, now) && (!low || matches(x, low)));
  return [...rows].sort((a, b) => {
    if (sort === "urgency") {
      const d = RANK[signOf(a)] - RANK[signOf(b)];
      if (d) return d;
      return Date.parse(stateSince(a)) - Date.parse(stateSince(b));
    }
    if (sort === "age") return Date.parse(stateSince(a)) - Date.parse(stateSince(b));
    const at = (x: Task) => Date.parse(x.card?.updatedAt ?? x.card?.openedAt ?? "") || 0;
    return at(b) - at(a);
  });
}

/** A built-in's own name, and a person's saved name. */
export function viewName(v: BoardView): string {
  const k = v.builtin ? `onhand.view.${v.builtin}` : "";
  return (k && A.L.t(k)) || v.name;
}

/** The three built-ins are offered only while they have rows; a person's view always is. */
export function savedViews(tasks: Task[], now = Date.now()): BoardView[] {
  const built = BUILTIN_VIEWS.filter((v) => tasks.some((x) => taskMatches(x, v.filter, now)));
  return [...built, ...A.S.views];
}

export function applyView(v: BoardView) {
  A.applyView?.(v);
}

// ---------- the list's columns ----------

/** The PR number from the facts Ducter holds: a card's PRs, else a merge/PR link it made. */
export function prNo(task: Task): string {
  const p = prOf(task.card?.prs);
  if (p) return p.pr.split("#")[1] ?? "";
  const ref = (task.card?.integrated?.ref ?? task.acted?.ref ?? "") as string;
  return /\/pull\/(\d+)/.exec(ref)?.[1] ?? "";
}

// ---------- the view, the filters and the keys' foot ----------

/** How many filters are on. */
export function filterCount(f: TaskFilter, source: string): number {
  let n = 0;
  for (const k of ["state", "project", "computer", "agent"] as const) if (f[k]) n++;
  if (f.long) n++;
  if (f.pr) n++;
  if (source) n++;
  return n;
}

/** The active filters in the person's words, each its own element. */
export function filterFacts(all: Task[], f: TaskFilter, source: string): string[] {
  const out: string[] = [];
  if (f.state) out.push(t(`onhand.state.${f.state}`));
  if (f.project) {
    const hit = all.find((x) => x.card?.projectKey === f.project);
    out.push(hit ? projectWords(hit) : f.project);
  }
  if (f.computer) out.push(computerName(f.computer));
  if (f.agent) out.push(harnessName(f.agent));
  if (f.long) out.push(t("onhand.view.running_long"));
  if (f.pr) out.push(t("onhand.view.prs_waiting"));
  if (source) out.push(sourceName(source.replace(/^src:/, "")));
  return out;
}

/** The one Filter control (D702): its words carry how many filters are on, and its menu
 *  holds every dimension the way of looking has. 来自 / From is one dimension, never a row of
 *  chips of its own. */
type FilterProps = { tasks: Task[]; filter: TaskFilter; source: string; onFilter: (f: TaskFilter) => void; onSource: (s: string) => void };

export function FilterControl(p: FilterProps) {
  const [open, setOpen] = useState(false);
  const n = filterCount(p.filter, p.source);
  return (
    <span class="fchip-wrap">
      <Btn kind={n ? "secondary" : "text"} size="sm" class="filter-open" label={n ? t("onhand.filter.n", n) : t("onhand.filter")} about={n ? t("onhand.filter.about.n", n) : t("onhand.filter.about")} menu expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <Menu class="pmenu filter-menu" label={t("onhand.filter")} onClose={() => setOpen(false)}>
          <FilterItems {...p} close={() => setOpen(false)} />
        </Menu>
      )}
    </span>
  );
}

/** The filter's menu: its dimensions, then the one chosen. */
function FilterItems(p: FilterProps & { close: () => void }) {
  const [step, setStep] = useState<"" | "state" | "project" | "computer" | "agent" | "source">("");
  const n = filterCount(p.filter, p.source);
  const projects = [...new Map<string, string>(p.tasks.flatMap((x) => (x.card?.projectKey ? [[x.card.projectKey, projectWords(x)] as [string, string]] : []))).entries()];
  const computers = [...new Set(p.tasks.map((x) => {
    const q = placeOf(x);
    return q.kind === "none" ? "" : (q as { device?: string }).device ?? "local";
  }).filter(Boolean))];
  const agents = [...new Set(p.tasks.map((x) => x.card?.harness ?? "").filter(Boolean))];
  const sources = [...new Set(p.tasks.map(sourceOf).filter(Boolean))];
  const raw = p.source.replace(/^src:/, "");
  const close = p.close;
  const set = (k: keyof TaskFilter, v: string) => {
    const nf: TaskFilter = { ...p.filter };
    if (!v) delete nf[k];
    else (nf as Record<string, unknown>)[k] = v;
    p.onFilter(nf);
    close();
  };
  const any = t("onhand.filter.any");
  const rows = [
    { k: "state" as const, label: t("onhand.filter.state"), value: p.filter.state ? t(`onhand.state.${p.filter.state}`) : any, opts: ["needs_you", "stopped", "working", "waiting", "done"].map((v) => ({ v, label: t(`onhand.state.${v}`) })), on: (v: string) => set("state", v) },
    ...(projects.length > 1 || p.filter.project
      ? [{ k: "project" as const, label: t("onhand.filter.project"), value: p.filter.project ? projects.find(([v]) => v === p.filter.project)?.[1] ?? p.filter.project : any, opts: projects.map(([v, label]) => ({ v, label })), on: (v: string) => set("project", v) }]
      : []),
    ...(computers.length > 1 || p.filter.computer
      ? [{ k: "computer" as const, label: t("onhand.filter.computer"), value: p.filter.computer ? computerName(p.filter.computer) : any, opts: computers.map((v) => ({ v, label: computerName(v) })), on: (v: string) => set("computer", v) }]
      : []),
    ...(agents.length > 1 || p.filter.agent
      ? [{ k: "agent" as const, label: t("onhand.filter.agent"), value: p.filter.agent ? harnessName(p.filter.agent) : any, opts: agents.map((v) => ({ v, label: harnessName(v) })), on: (v: string) => set("agent", v) }]
      : []),
    ...(sources.length > 0 || raw
      ? [{ k: "source" as const, label: t("onhand.filter.source"), value: raw ? sourceName(raw) : any, opts: sources.map((v) => ({ v, label: sourceName(v) })), on: (v: string) => (p.onSource(v ? `src:${v}` : ""), close()) }]
      : []),
  ];
  const here = rows.find((x) => x.k === step);
  return (
    <>
          {!here ? (
            <>
              {rows.map((r) => (
                <MenuItem key={r.k} expanded={false} onClick={() => setStep(r.k)}>
                  <span class="frow">
                    <span>{r.label}</span>
                    <span class={`fcur${r.value === any ? " any" : ""}`}>{r.value}</span>
                  </span>
                </MenuItem>
              ))}
              {n > 0 && (
                <>
                  <MenuSep />
                  <MenuItem
                    onClick={() => {
                      p.onFilter({});
                      p.onSource("");
                      close();
                    }}
                  >
                    {t("onhand.filter.clear")}
                  </MenuItem>
                </>
              )}
            </>
          ) : (
            <>
              <MenuHead>{here.label}</MenuHead>
              <MenuItem checked={here.value === any} onClick={() => here.on("")}>
                {any}
              </MenuItem>
              {here.opts.map((o) => (
                <MenuItem key={o.v} checked={here.value === o.label} onClick={() => here.on(o.v)}>
                  {o.label}
                </MenuItem>
              ))}
            </>
          )}
    </>
  );
}

/** The sort, quiet at the toolbar's right end: the current order in two words. */
export function SortControl(p: { sort: TaskSort; onSort: (s: TaskSort) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <span class="fchip-wrap">
      <Btn kind="text" size="sm" class="sort-open" label={t(`onhand.sort.short.${p.sort}`)} about={t(`onhand.sort.${p.sort}`)} menu expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <Menu class="pmenu filter-menu" label={t("onhand.sort")} onClose={() => setOpen(false)}>
          {(["urgency", "changed", "age"] as TaskSort[]).map((x) => (
            <MenuItem key={x} checked={p.sort === x} onClick={() => (p.onSort(x), setOpen(false))}>
              {t(`onhand.sort.${x}`)}
            </MenuItem>
          ))}
        </Menu>
      )}
    </span>
  );
}

/** The saved views, a quiet control beside the filter: apply one, or remove the person's own. */
export function ViewsControl(p: { tasks: Task[] }) {
  const [open, setOpen] = useState(false);
  if (!savedViews(p.tasks).length) return null;
  return (
    <span class="fchip-wrap">
      <Btn kind="text" size="sm" class="filter-chip views-chip" label={t("onhand.views")} menu expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <Menu class="pmenu filter-menu views-menu" label={t("onhand.views")} onClose={() => setOpen(false)}>
          <ViewItems tasks={p.tasks} close={() => setOpen(false)} />
        </Menu>
      )}
    </span>
  );
}

/** The views' menu: apply one; the person's own can be removed. */
function ViewItems(p: { tasks: Task[]; removing?: boolean; onRemoving?: () => void; close: () => void }) {
  const [asked, setRemoving] = useState(false);
  const removing = p.removing || asked;
  const views = savedViews(p.tasks);
  const mine = A.S.views;
  const remove = (v: BoardView) => {
    A.viewSave(v, true);
    p.close();
    A.toast(t("onhand.view.removed", viewName(v)), { label: t("undo.action"), run: () => A.viewSave(v) }, 10_000);
  };
  return (
    <>
          {removing ? (
            <>
              <MenuHead>{t("onhand.view.remove.head")}</MenuHead>
              {mine.map((v) => (
                <MenuItem key={v.id} danger onClick={() => remove(v)}>
                  {viewName(v)}
                </MenuItem>
              ))}
            </>
          ) : (
            <>
              {views.map((v) => (
                <MenuItem key={v.id} onClick={() => (applyView(v), p.close())}>
                  {viewName(v)}
                </MenuItem>
              ))}
              {mine.length > 0 && (
                <>
                  <MenuSep />
                  <MenuItem class="view-remove" onClick={() => (p.onRemoving ? p.onRemoving() : setRemoving(true))}>
                    {t("onhand.view.remove")}
                  </MenuItem>
                </>
              )}
            </>
          )}
    </>
  );
}

/** The filter that is on, unmistakable at the list's head (D702): every active fact, how
 *  many of how many it shows, then Clear and Save as view. Only while a filter is on. */
export function FilterLine(p: { all: Task[]; shown: number; filter: TaskFilter; source: string; onFilter: (f: TaskFilter) => void; onSource: (s: string) => void; onSave: (name: string) => void }) {
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const facts = filterFacts(p.all, p.filter, p.source);
  if (!facts.length) return null;
  const save = () => {
    if (!name.trim()) return;
    p.onSave(name.trim());
    setName("");
    setSaving(false);
  };
  const startSave = () => {
    if (A.S.views.length >= VIEWS_MAX) {
      A.toast(t("onhand.view.full", VIEWS_MAX));
      return;
    }
    setSaving(true);
  };
  return (
    <div class="filter-line" role="status" aria-label={t("onhand.filter")}>
      <b class="fl-lab">{t("onhand.filter")}</b>
      {facts.map((f) => (
        <span key={f} class="fl-fact">
          {f}
        </span>
      ))}
      <b class="fl-count">{t("onhand.filter.count", p.shown, p.all.length)}</b>
      <span class="grow" />
      <Btn kind="text" size="sm" class="filter-clear" label={t("onhand.filter.clear")} onClick={() => (p.onFilter({}), p.onSource(""), setSaving(false))} />
      {!saving && <Btn kind="text" size="sm" class="view-save" label={t("onhand.view.save")} onClick={startSave} />}
      {saving && (
        <span class="view-save-inline">
          <Field value={name} label={t("onhand.view.name")} placeholder={t("onhand.view.name.ph")} maxLength={VIEW_NAME_MAX} autoFocus onInput={setName} onKeyDown={(e) => {
            if (e.key === "Escape") setSaving(false);
            if (e.key === "Enter" && name.trim()) save();
          }} />
          <Btn kind="secondary" size="sm" label={t("onhand.view.save.go")} disabled={!name.trim()} onClick={save} />
          <Btn kind="text" size="sm" label={t("onhand.bulk.cancel")} onClick={() => setSaving(false)} />
        </span>
      )}
    </div>
  );
}

// ---------- many at once ----------

export type BulkAsk = { op: import("@ducter/protocol").BulkOp; device?: string; harness?: string };

/** What the selection can do together, each counted from the rows it names. */
export function bulkCounts(rows: Task[]): { end: number; pause: number; cont: number; move: number; reassign: number; drop: number; working: number; skippedEnd: number; skippedPause: number; skippedCont: number; skippedDrop: number; skippedFin: number } {
  const atWork = (x: Task) => truthState(x) === "working";
  const fin = (x: Task) => truthState(x) === "done";
  const pausable = (x: Task) => atWork(x) || waitStands(x); // D1229: one resting on its own wait too
  return {
    end: rows.length,
    pause: rows.filter(pausable).length,
    cont: rows.filter((x) => !atWork(x)).length,
    move: rows.filter((x) => !fin(x)).length,
    reassign: rows.filter((x) => !fin(x)).length,
    drop: rows.filter((x) => !fin(x)).length,
    working: rows.filter(atWork).length,
    skippedEnd: rows.filter(atWork).length,
    skippedPause: rows.filter((x) => !pausable(x)).length,
    skippedCont: rows.filter(atWork).length,
    skippedDrop: rows.filter(fin).length,
    skippedFin: rows.filter(fin).length,
  };
}

/** The one confirmation's words, naming the count and what is skipped. */
export function bulkAskWords(ask: BulkAsk, rows: Task[], target?: string): string {
  const n = rows.length;
  const c = bulkCounts(rows);
  switch (ask.op) {
    case "end":
      return c.skippedEnd ? t("onhand.bulk.ask.end", n, c.skippedEnd) : t("onhand.bulk.ask.end.all", n);
    case "pause":
      return c.skippedPause ? t("onhand.bulk.ask.pause", n, c.skippedPause) : t("onhand.bulk.ask.pause.all", n);
    case "continue":
      return c.skippedCont ? t("onhand.bulk.ask.continue", n, c.skippedCont) : t("onhand.bulk.ask.continue.all", n);
    case "drop":
      return c.skippedDrop ? t("onhand.bulk.ask.drop", n, c.skippedDrop) : t("onhand.bulk.ask.drop.all", n);
    // D676 (research/247 §5.3): the finished are named, never moved or reassigned silently.
    case "move":
      return c.skippedFin ? t("onhand.bulk.ask.move.skip", n - c.skippedFin, target ?? "", c.skippedFin) : t("onhand.bulk.ask.move", n, target ?? "");
    case "reassign":
      return c.skippedFin ? t("onhand.bulk.ask.reassign.skip", n - c.skippedFin, target ?? "", c.skippedFin) : t("onhand.bulk.ask.reassign", n, target ?? "");
  }
}

/** What a key asked the bar to do: a menu to pick from (m, a) or its one ask (e, p, ⌘⌫). */
export type BarPick = "" | import("@ducter/protocol").BulkOp;

export function BulkBar(p: { rows: Task[]; pick?: BarPick; onPicked?: () => void; onBulk: (ask: BulkAsk) => void; onClear: () => void; phone?: boolean }) {
  const [ask, setAsk] = useState<BulkAsk | null>(null);
  const [menu, setMenu] = useState<"" | "move" | "reassign">("");
  // A key's gesture lands here: m and a open their menu, e, p and ⌘⌫ raise the one ask. A key never
  // acts without it (§3.5: one confirmation that names the count and what is skipped).
  useEffect(() => {
    const k = p.pick ?? "";
    if (!k) return;
    if (k === "move" || k === "reassign") setMenu(k);
    else setAsk({ op: k });
    p.onPicked?.();
  }, [p.pick]);
  const c = bulkCounts(p.rows);
  /** D360: 放进一个分组 / Put in a group: the name being typed. */
  const [group, setGroup] = useState<string | null>(null);
  const { merge, pr } = bulkOf(p.rows.map((x) => x.id)); // D508
  const each = (action: "merge" | "open_pr") => {
    for (const x of action === "merge" ? merge : pr) A.taskAction(x.id, action);
    p.onClear();
  };
  const make = () => {
    A.send({ t: "task_group", op: "make", taskIds: p.rows.map((x) => x.id), ...(group?.trim() ? { name: group.trim() } : {}) });
    p.onClear();
  };
  // On a phone each action is a clay button a thumb can find; on a desk they are the bar's text.
  const actKind = p.phone ? "secondary" : "text";
  const machines = computers();
  const agents = [...new Set(p.rows.map((x) => x.card?.harness ?? "").filter(Boolean))];
  const target = ask ? (ask.op === "move" ? computerName(ask.device) : ask.op === "reassign" ? harnessName(ask.harness ?? "") : "") : "";
  // D676 (research/247 §5.4): on a phone the bar stands at the screen's foot from Select on,
  // thumb-sized; with nothing picked yet it says how to pick, and 完成 / Done ends picking. Only the
  // actions that fit the picked are drawn there (a disabled row of six does not fit 320).
  if (p.phone && !p.rows.length)
    return (
      <SelectionBar phone label={t("onhand.sel.hint")} onClear={p.onClear} clearLabel={t("onhand.sel.done")}>
        {null}
      </SelectionBar>
    );
  return (
    <SelectionBar phone={p.phone} label={t("onhand.sel.n", p.rows.length)} onClear={p.onClear} clearLabel={p.phone ? t("onhand.sel.done") : t("onhand.sel.clear")}>
      {ask ? (
        <>
          <span class="bulk-ask">{bulkAskWords(ask, p.rows, target)}</span>
          <Btn kind="secondary" size="sm" label={t("onhand.bulk.go")} onClick={() => (p.onBulk(ask), setAsk(null))} />
          <Btn kind="text" size="sm" label={t("onhand.bulk.cancel")} onClick={() => setAsk(null)} />
        </>
      ) : group !== null ? (
        <span class="gmake">
          <Field
            value={group}
            label={t("group.make.name")}
            placeholder={t("group.make.name")}
            maxLength={40}
            autoFocus
            onInput={setGroup}
            onKeyDown={(e) => {
              if (e.key === "Escape") e.stopPropagation(), setGroup(null);
              if (e.key === "Enter") make();
            }}
          />
          <Btn kind="secondary" size="sm" label={t("group.make.go")} onClick={make} />
          <Btn kind="text" size="sm" label={t("onhand.bulk.cancel")} onClick={() => setGroup(null)} />
        </span>
      ) : (
        <>
          {merge.length > 0 && <Btn kind={actKind} size="sm" label={t("onhand.sel.merge", merge.length)} onClick={() => each("merge")} />}
          {pr.length > 0 && <Btn kind={actKind} size="sm" label={t("onhand.sel.pr", pr.length)} onClick={() => each("open_pr")} />}
          {(!p.phone || c.end > 0) && <Btn kind={actKind} size="sm" label={t("onhand.bulk.end")} disabled={!c.end} onClick={() => setAsk({ op: "end" })} />}
          {(!p.phone || c.pause > 0) && <Btn kind={actKind} size="sm" label={t("onhand.bulk.pause")} disabled={!c.pause} onClick={() => setAsk({ op: "pause" })} />}
          {(!p.phone || c.cont > 0) && <Btn kind={actKind} size="sm" label={t("onhand.bulk.continue")} disabled={!c.cont} onClick={() => setAsk({ op: "continue" })} />}
          {(!p.phone || c.move > 0) && <span class="fchip-wrap">
            <Btn kind={actKind} size="sm" label={t("onhand.bulk.move")} expanded={menu === "move"} disabled={!c.move} onClick={() => setMenu(menu === "move" ? "" : "move")} />
            {menu === "move" && (
              <Menu class="pmenu bulk-menu" label={t("onhand.bulk.move")} onClose={() => (setMenu(""), p.onPicked?.())}>
                {machines.map((d) => (
                  <MenuItem key={d.id} onClick={() => (setMenu(""), p.onPicked?.(), setAsk({ op: "move", device: d.home ? "local" : d.id }))}>
                    {d.name}
                  </MenuItem>
                ))}
              </Menu>
            )}
          </span>}
          {(!p.phone || c.reassign > 0) && <span class="fchip-wrap">
            <Btn kind={actKind} size="sm" label={t("onhand.bulk.reassign")} expanded={menu === "reassign"} disabled={!c.reassign} onClick={() => setMenu(menu === "reassign" ? "" : "reassign")} />
            {menu === "reassign" && (
              <Menu class="pmenu bulk-menu" label={t("onhand.bulk.reassign")} onClose={() => (setMenu(""), p.onPicked?.())}>
                {agents.map((h) => (
                  <MenuItem key={h} onClick={() => (setMenu(""), p.onPicked?.(), setAsk({ op: "reassign", harness: h }))}>
                    {harnessName(h)}
                  </MenuItem>
                ))}
              </Menu>
            )}
          </span>}
          {(!p.phone || c.drop > 0) && <Btn kind={actKind} size="sm" label={t("onhand.bulk.drop")} disabled={!c.drop} onClick={() => setAsk({ op: "drop" })} />}
          {p.rows.length >= 2 && <Btn kind={actKind} size="sm" label={t("group.make")} onClick={() => setGroup("")} />}
        </>
      )}
    </SelectionBar>
  );
}

// ---------- the table ----------

/** A picked row's drawn tick on a phone (the row's tint alone is too faint under a thumb). */
function PickMark({ on }: { on: boolean }) {
  return (
    <span class={`pick-mark${on ? " on" : ""}`} aria-hidden="true">
      <svg viewBox="0 0 20 20" width="20" height="20">
        <circle cx="10" cy="10" r="8.6" fill={on ? "currentColor" : "none"} stroke="currentColor" stroke-width="1.6" />
        {on && <path d="M6 10.4l2.7 2.7L14.2 7.4" fill="none" stroke="var(--surface)" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />}
      </svg>
    </span>
  );
}

function projectWords(task: Task): string {
  const k = task.card?.projectKey;
  if (k) return task.card?.projectName || k;
  return task.card?.projectGroup === "computer" ? t("onhand.computers") : t("onhand.other");
}

/** One line of the List: a task, or an Auto's latest round standing for all of them (D1152). */
export type ListItem = { task: Task; keep?: { id: string; title: string; n: number; open: boolean }; /** A round before the latest, opened under it. */ sub?: boolean };

/** D1152: an Auto's rounds are one row, its latest, where the order puts that one; the rest open under
 *  it. A round that waits for the person keeps its own row. now: the rounds at work and their Autos (D1234):
 *  such a round leads the rest, and stands under the Auto's name even alone. */
export function roundsAsOne(rows: Task[], keeps: KeepSheet[], open: Set<string>, now: ReadonlyMap<string, string> = new Map()): ListItem[] {
  const rounds = roundIds(keeps);
  const of = new Map<string, KeepSheet>();
  for (const k of keeps) for (const id of k.taskIds) if (rounds.has(id)) of.set(id, k);
  const at = (x: Task) => Date.parse(x.card?.updatedAt ?? x.card?.openedAt ?? "") || 0;
  const mine = new Map<string, Task[]>();
  for (const x of rows) {
    const k = of.get(x.id);
    if (k && !waitsForYou(x)) mine.set(k.id, [...(mine.get(k.id) ?? []), x]);
  }
  for (const ts of mine.values()) ts.sort((a, b) => Number(now.has(b.id)) - Number(now.has(a.id)) || at(b) - at(a));
  return rows.flatMap((task): ListItem[] => {
    const k = of.get(task.id);
    const ts = k && mine.get(k.id);
    if (!k || !ts?.includes(task) || (ts.length < 2 && !now.has(task.id))) return [{ task }];
    if (ts[0] !== task) return [];
    const on = open.has(k.id);
    return [{ task, keep: { id: k.id, title: k.title, n: ts.length, open: on } }, ...(on ? ts.slice(1).map((x) => ({ task: x, sub: true })) : [])];
  });
}

/** A part of Compact: a state or a project under its name, or one unnamed run. lead: cards over its rows. */
export type ListSection = { key: string; name?: string; n?: number; lead?: ComponentChildren; items: ListItem[] };

/** The List is one line a row from this width on; under it, the board's two. */
export const LIST_LINE = 860;

export type ListShape = { line: boolean; pr: boolean; project: boolean; computer: boolean; agent: boolean; header: boolean; template: string };

/** The columns that earn their place (D702, D1152): at least a third of the rows have something in it and
 *  they differ. The title is never squeezed: narrower than LIST_LINE a row is the board's own two lines, and a fact without a
 *  column stands after the sentence. */
export function listShape(rows: Task[], width: number, projects = true): ListShape {
  const none = { line: false, pr: false, project: false, computer: false, agent: false, header: false, template: "1fr" };
  if (width < LIST_LINE) return none;
  const third = (n: number) => n > 0 && n * 3 >= rows.length;
  const earns = (of: (x: Task) => string) => {
    const all = rows.map(of).filter(Boolean);
    return third(all.length) && new Set(all).size > 1;
  };
  const on = {
    project: projects && earns((x) => x.card?.projectKey ?? ""),
    computer: earns((x) => ((p) => (p.kind === "none" ? "" : (p.device ?? "local")))(placeOf(x))),
    agent: earns((x) => x.card?.harness ?? ""),
    pr: third(rows.filter((x) => !!prFact(x)).length),
  };
  // The title and the sentence keep their room: what doesn't fit beside them goes, the least telling first.
  const wide = { project: 112, computer: 104, agent: 96, pr: 156 };
  let room = width - 32 - 20 - 280 - 160 - 116 - 3 * 12;
  for (const k of ["pr", "project", "computer", "agent"] as const) {
    if (!on[k]) continue;
    room -= wide[k] + 12;
    on[k] = room >= 0; // once one doesn't fit, the ones that say less don't either
  }
  const cols = ["20px", "minmax(280px, 3fr)", "minmax(160px, 2fr)", ...(["project", "computer", "agent", "pr"] as const).filter((k) => on[k]).map((k) => `${wide[k]}px`), "116px"];
  return { line: true, ...on, header: rows.length >= 4, template: cols.join(" ") };
}

type RowOp = "open" | "pick" | "end" | "pause" | "move" | "reassign" | "drop";

/** An Auto's one row says how many rounds it stands for, and opens them. */
function RoundsBtn({ keep, onRounds }: { keep: NonNullable<ListItem["keep"]>; onRounds: (id: string) => void }) {
  if (keep.n < 2) return null;
  return <Btn kind="text" size="sm" class="rounds-n" chev={!keep.open} menu={keep.open} expanded={keep.open} label={t("onhand.rounds.n", keep.n)} about={keep.title} onClick={() => onRounds(keep.id)} />;
}

/** The table's cells: one line a row. */
function ListCells({ it, s, shape, onRounds }: { it: ListItem; s: RowSays; shape: ListShape; onRounds: (id: string) => void }) {
  const task = it.task;
  const p = placeOf(task);
  const round = task.card?.role?.as === "round";
  const pr = s.facts.find((f) => f.kind === "pr");
  const loose = s.facts.filter((f) => (f.kind === "pr" ? !shape.pr : f.kind === "where" ? !(shape.project && f.words === projectWords(task)) && !(shape.computer && f.words !== projectWords(task)) : true));
  return (
    <>
      <span class="c-state">
        <TaskMark x={task} />
      </span>
      <span class="c-title">
        {/* Under its Auto's row, a round is told by when it ran; the Auto's own row is all its rounds. */}
        <span class="t">{shortTitle((round && it.sub && s.role) || s.title)}</span>
        {!(round && (it.sub || it.keep)) && <RoleWord word={s.role} />}
        {s.partner && <PartnerMark persona={s.partner} />}
        {it.keep && <RoundsBtn keep={it.keep} onRounds={onRounds} />}
      </span>
      <span class="c-step">
        {s.sentence && <span class={`tr-say ${s.ink}`}>{s.sentence}</span>}
        {loose.length > 0 && <RowFacts facts={loose} task={task} />}
      </span>
      {shape.project && <span class="c-project">{task.card?.projectKey ? projectWords(task) : ""}</span>}
      {shape.computer && <span class="c-computer">{p.kind === "none" ? "" : computerName(p.device ?? "local")}</span>}
      {shape.agent && <span class="c-agent">{harnessName(harnessOf(task))}</span>}
      {shape.pr && <span class="c-pr">{pr && <Outcome task={task} fact={pr} />}</span>}
      <span class={`c-age${s.mark === "needs" ? " needs" : ""}`}>{s.time}</span>
    </>
  );
}

function ListRow(p: {
  it: ListItem;
  at: boolean;
  sel: boolean;
  shape: ListShape;
  usual: Pick<RowCtx, "project" | "computer">;
  heading?: string;
  picking?: boolean;
  onHold?: () => void;
  onOpen: () => void;
  onPick: (e: MouseEvent) => boolean;
  onFocus: () => void;
  onAction?: (op: RowOp) => void;
  onRounds: (id: string) => void;
}) {
  const task = p.it.task;
  const s = rowSays(task, { room: "list", short: !p.shape.line, headings: [p.heading ?? ""], ...p.usual });
  if (p.it.keep) s.title = p.it.keep.title; // D1234: the Auto's one row is under the Auto's name
  // D498, D1122: a row at work says its latest step, so its history is asked for once.
  useEffect(() => void (s.mark === "working" && ensureSteps(task)), [task.id, s.mark, A.S.welcomed]);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const act = (op: RowOp) => {
    setMenu(null);
    p.onAction?.(op);
  };
  return (
    <>
      <TableRow
        at={p.at}
        selected={p.sel}
        label={[stateWords(task), ...rowTip(s).split("\n")].join(" ")}
        tip={rowTip(s)}
        row={task.id}
        class={`lrow k-${s.mark}${p.shape.line ? "" : " two"}${p.it.sub ? " sub" : ""}`}
        onOpen={p.onOpen}
        onPick={p.onPick}
        onHold={p.onHold}
        onMenu={p.onAction && ((x, y) => (p.onFocus(), setMenu({ x, y })))}
      >
        {p.picking && <PickMark on={p.sel} />}
        {p.shape.line ? (
          <ListCells it={p.it} s={s} shape={p.shape} onRounds={p.onRounds} />
        ) : (
          <RowBody s={s} task={task} more={p.it.keep && <RoundsBtn keep={p.it.keep} onRounds={p.onRounds} />} />
        )}
      </TableRow>
      {menu &&
        createPortal(
          <Menu class="pmenu row-menu" label={t("onhand.row.menu")} onClose={() => setMenu(null)} style={{ position: "fixed", top: `${menu.y}px`, left: `${menu.x}px` }}>
            <MenuItem keys="⏎" onClick={() => act("open")}>
              {t("onhand.keys.open")}
            </MenuItem>
            <MenuItem keys="x" onClick={() => act("pick")}>
              {t("onhand.keys.pick")}
            </MenuItem>
            <StandItems task={task} close={() => setMenu(null)} />
            <MenuSep />
            <MenuItem keys="e" onClick={() => act("end")}>
              {t("onhand.keys.end")}
            </MenuItem>
            <MenuItem keys="p" onClick={() => act("pause")}>
              {t("onhand.keys.pause")}
            </MenuItem>
            <MenuItem keys="m" onClick={() => act("move")}>
              {t("onhand.keys.move")}
            </MenuItem>
            <MenuItem keys="a" onClick={() => act("reassign")}>
              {t("onhand.keys.agent")}
            </MenuItem>
            <MenuItem keys={t("onhand.keys.drop.cap")} onClick={() => act("drop")}>
              {t("onhand.keys.drop")}
            </MenuItem>
          </Menu>,
          document.body,
        )}
    </>
  );
}

/** Compact: the table, a sheet a section. The columns are one set for all of them, named once over the first. */
export function ListBoard(p: {
  room: Room;
  sections: ListSection[];
  /** Says so when there is nothing. */
  empty: boolean;
  usual: Pick<RowCtx, "project" | "computer">;
  /** False under the projects' own names: a row never says its project again. */
  projects: boolean;
  focus: string;
  sel: Set<string>;
  onFocus: (id: string) => void;
  onPick: (id: string, e: MouseEvent) => boolean;
  onOpen: (id: string) => void;
  onAction: (id: string, op: RowOp) => void;
  onRounds: (id: string) => void;
  picking?: boolean;
  onPicking?: (on: boolean, id?: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const see = () => setWidth(el.clientWidth);
    see();
    if (typeof ResizeObserver === "undefined") return;
    const ob = new ResizeObserver(see);
    ob.observe(el);
    return () => ob.disconnect();
  }, []);
  // D676 (research/247 §5.4): a phone picks with a finger held on a row (no ⌘, no hover); each row
  // then shows its pick as a drawn tick, and the bar stands at the screen's foot.
  const touch = p.room !== "full";
  const shape = listShape(p.sections.flatMap((x) => x.items.map((i) => i.task)), touch ? 0 : width, p.projects);
  const first = p.sections.find((x) => x.items.length);
  return (
    <div ref={box} class={`onhand-list-table${p.picking ? " picking" : ""}`}>
      {p.sections.map((sec) => (
        <section key={sec.key} class="tsec" aria-label={sec.name && `${sec.name} ${sec.n ?? sec.items.length}`}>
          {sec.name && (
            <h2>
              <span class="nm">{sec.name}</span>
            </h2>
          )}
          {sec.lead}
          {sec.items.length > 0 && (
            <div class={`otable${shape.line ? "" : " two"}`} role="table" aria-label={sec.name ?? t("onhand.all")} style={{ "--list-grid": shape.template } as never}>
              {shape.header && sec === first && (
                <div class="otable-head" role="row">
                  <span aria-hidden="true" />
                  <span role="columnheader">{t("onhand.col.title")}</span>
                  <span role="columnheader">{t("onhand.col.step")}</span>
                  {shape.project && <span role="columnheader">{t("onhand.col.project")}</span>}
                  {shape.computer && <span role="columnheader">{t("onhand.col.computer")}</span>}
                  {shape.agent && <span role="columnheader">{t("onhand.col.agent")}</span>}
                  {shape.pr && <span role="columnheader">PR</span>}
                  <span class="c-age" role="columnheader">{t("onhand.col.age")}</span>
                </div>
              )}
              {sec.items.map((it) => {
                const id = it.task.id;
                return <ListRow key={id} it={it} at={p.focus === id} sel={p.sel.has(id)} shape={shape} usual={p.usual} heading={p.projects ? "" : sec.name} picking={touch && p.picking} onHold={touch && !p.picking ? () => p.onPicking?.(true, id) : undefined} onOpen={() => p.onOpen(id)} onPick={(e) => p.onPick(id, e)} onFocus={() => p.onFocus(id)} onAction={touch ? undefined : (op) => p.onAction(id, op)} onRounds={p.onRounds} />;
              })}
            </div>
          )}
        </section>
      ))}
      {!p.sections.length && p.empty && <p class="none">{t("onhand.list.none")}</p>}
      {!touch && L.keysUsed && (
        <div class="list-foot">
          <Btn kind="text" size="sm" class="keys-hint" label={t("onhand.keys.hint")} onClick={() => ((A.sheet = { kind: "keys" }), A.changed())} />
        </div>
      )}
    </div>
  );
}
