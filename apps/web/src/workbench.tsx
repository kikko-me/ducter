// D214: 工作台 / Workbench, the opened task's control surface beside its conversation. Hidden by
// default; one toggle in the task's header (and ⌥⌘B with a keyboard). Wide, a resizable column on
// the right of the task (the task takes the whole screen for it); on a phone, a sheet over the
// task with a compact strip of pages that swipe. Pages show only when they have something:
//   改动 / Changes   the files it changed, each with its diff, and 改回去 / Undo per file;
//   文件 / Files     its working copy: a lazy tree, a file with its colours, and editing with a
//                    save that refuses when the agent wrote the file in between;
//   预览 / Preview   a page it serves (a dev server), framed from an address of its own;
//   浏览器 / Browser Ducter's own browser while it uses it (the live view, D190);
//   手机 / Phone     the phone it uses (a screen registered by the phone-use view), and an iOS
//                    Simulator booted on its computer when that is its business (D220, sim.tsx);
//   成果 / Results   what it made: pictures, links and files it showed.
// Everything is asked for only while the workbench is open and the page is in sight (D209).
import { patchLines, type AppPoint, type EvidenceRef, type MediaRef, type PatchLine, type QuoteLines } from "@ducter/protocol";
import type { Refusal } from "@ducter/protocol/src/refusals.ts";
import { Ways } from "./refusal.tsx";
import type { WbAnswer, WbChange, WbEntry, WbError, WbPort, WbRequest, WbSim } from "@ducter/protocol/src/workbench.ts";
import { WB_HEAVY } from "@ducter/protocol/src/workbench.ts";
import type { ComponentChildren, JSX } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { A, morph } from "./app.ts";
import { figArt } from "./partners.tsx";
import { Btn, Facts } from "./controls.tsx";
import { spoken } from "./format.ts";
import { hlLines, escHtml } from "./hl.ts";
import { CodeRows, LineFoot } from "./line-quotes.tsx";
import { markdownDoc } from "./markdown-doc.ts";
import { MarkdownHtml } from "./mermaid-view.tsx";
import { LiveView, liveSize } from "./live.tsx";
import { MediaBlock } from "./media.tsx";
import { attention, browsing, cantOf, finished, placeOf, reportOf, resultEvidence, type Task } from "./store.ts";
import { computerName, watchesBrowser } from "./where.ts";
import { SimScreen } from "./sim.tsx";
import { driverFor, screenFor } from "./workbench-screens.ts";
import { ask, wbSender } from "./workbench-ask.ts";
import { Select } from "./menu.tsx";
import { scaledRow } from "./text-scale.ts";
import { keyHint } from "./keys-label.ts";
import { pinOnPage, previewOriginOf, previewPointMessage } from "./preview-point.ts";
import { currentMode } from "./theme.ts";

wbSender((f) => A.send(f));

const t = (k: string, ...a: unknown[]) => A.L.t(k, ...a);

export type BenchTab = "list" | "changes" | "files" | "preview" | "browser" | "phone" | "made";
const TABS: BenchTab[] = ["list", "changes", "files", "preview", "browser", "phone", "made"];

// ---------- state (this device's own: open or not, the page, the width) ----------

// D542: the workbench is one task's: it is open for the task it was opened on, at the page that task
// last showed, never carried into the next task opened (a row tapped in the rail, j/k, a Keep's
// task). Each task's page is its own; a task opened fresh opens at its conversation.
const KEY = "ducter.bench";
interface Bench {
  open: boolean;
  /** The page shown last for the task it was opened on (tabOf reads the task's own). */
  tab: BenchTab;
  /** D542: each task's own page, this session. */
  tabs: Map<string, BenchTab>;
  /** The column's width on a wide screen, CSS px. */
  width: number;
  /** Opened from the two panes: closing goes back beside the conversation. */
  promoted?: boolean;
  /** D244, D542: the task whose workbench is open (when its pages go away it stays open on the
   *  launcher, never a blank, never closing on its own). Kept on this device with it. */
  kept?: string;
}
export const readBench = (raw: string | null): Bench => {
  try {
    const v = JSON.parse(raw ?? "{}") as Partial<Bench>;
    const tab = TABS.includes(v.tab as BenchTab) ? (v.tab as BenchTab) : "changes";
    const kept = typeof v.kept === "string" && v.kept ? v.kept : undefined;
    // D542: an open workbench belongs to one task; one kept before it did (no task) opens for none.
    return { open: !!v.open && !!kept, tab, tabs: new Map(kept ? [[kept, tab]] : []), width: typeof v.width === "number" ? v.width : 0, kept };
  } catch {
    return { open: false, tab: "changes", tabs: new Map(), width: 0 };
  }
};
const stored = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
export const bench: Bench = readBench(stored());
const keep = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ open: bench.open, tab: bench.tab, width: bench.width, kept: bench.kept }));
  } catch {}
};
/** D542: sets the page a task's workbench shows (its own, never another task's). */
const setTab = (taskId: string, tab: BenchTab) => {
  bench.tab = tab;
  bench.tabs.set(taskId, tab);
};

interface FileView {
  path: string;
  answer?: Extract<WbAnswer, { op: "read" }>;
  draft?: string;
  source?: boolean;
  saving?: boolean;
  conflict?: boolean;
  err?: string;
}
interface Data {
  changes?: Extract<WbAnswer, { op: "changes" }>;
  changesErr?: string;
  /** D1159: the ways on from it. */
  changesWhy?: Refusal;
  /** The change whose diff is open (Changes). */
  sel?: string;
  diffs: Map<string, Extract<WbAnswer, { op: "diff" }> | { err: string }>;
  dirs: Map<string, Extract<WbAnswer, { op: "files" }> | { err: string }>;
  expanded: Set<string>;
  file?: FileView;
  ports?: WbPort[];
  preview?: {
    port: number;
    url?: string;
    base?: string;
    reach?: "yes" | "no";
    width: "phone" | "tablet" | "fill";
    nonce: number;
    /** D706 (#294, Phase 2): 点选 / Point is on for this preview (the proxy injects the overlay). */
    pointing?: boolean;
    frame?: HTMLIFrameElement;
  };
  asking?: string;
  revert?: string;
  /** D1160: lines a chip asked to see: they come into view once their file is here. */
  goto?: QuoteLines;
  /** D220: booted iOS Simulators on its computer that are this task's business. */
  sims?: WbSim[];
  /** The screen shown on the Phone page when there is more than one: "phone" (Ducter's) or a simulator's udid. */
  screen?: string;
}
const store = new Map<string, Data>();
export const dataOf = (id: string): Data => {
  let d = store.get(id);
  if (!d) store.set(id, (d = { diffs: new Map(), dirs: new Map(), expanded: new Set([""]) }));
  return d;
};

// ---------- asking the home (workbench-ask.ts) ----------

const errWords = (e: { error?: WbError; message?: string }) =>
  e?.error === "failed" ? (e.message && e.message !== "timeout" ? t("wb.err.failed", e.message) : t("wb.err.generic")) : t(`wb.err.${e?.error ?? "generic"}`);

// ---------- which pages show (only those that have something) ----------

const kindOf = (task: Task) => placeOf(task).kind;
// D484: a task that never started has no working copy to show (its folder may not even exist).
const hasFiles = (task: Task) => (kindOf(task) === "repo" || kindOf(task) === "folder") && !(attention(task) === "failed" && cantOf(task));

function made(task: Task): { media: MediaRef[]; links: EvidenceRef[] } {
  const media = [...(reportOf(task)?.media ?? [])];
  const links = resultEvidence(task).filter((e) => /^https?:\/\//.test(e.ref) || e.kind === "url");
  return { media, links };
}

export function tabsOf(task: Task): BenchTab[] {
  const d = dataOf(task.id);
  const out: BenchTab[] = task.card?.list ? ["list"] : [];
  if (hasFiles(task)) out.push("changes", "files");
  if (d.ports?.length) out.push("preview");
  const live = A.live?.watch && A.live.taskId === task.id;
  if (live || watchesBrowser(task, finished(task))) out.push("browser");
  if (screenFor("phone", task) || d.sims?.length) out.push("phone");
  const m = made(task);
  if (m.media.length || m.links.length) out.push("made");
  return out;
}

/** Whether the workbench has anything for this task at all (the toggle shows only then). */
export const benchable = (task: Task) => tabsOf(task).length > 0;

/** The page shown: the one chosen when it is there, else the first that is. */
export function tabOf(task: Task): BenchTab | undefined {
  const tabs = tabsOf(task);
  const own = bench.tabs.get(task.id);
  return own && tabs.includes(own) ? own : tabs[0];
}

/** The task whose workbench is on screen now (main.tsx sets it each frame). */
export const benchShown = { taskId: "" };

export function benchOpen(task: Task | undefined): boolean {
  // D484, D542: at every width the workbench is open for the task it was opened on, never over or
  // beside the next one opened (D484's column beside every task on wide screens carried one task's
  // 成果 / Results into the next one tapped, and took the rail's place for it).
  return !!task && bench.open && bench.kept === task.id;
}

/** The list's page, handed over by work-list.tsx: app.ts reaches this file while it is still being made, and that
 *  page's own modules set themselves on A. */
export const listPage: { draw?: (task: Task) => ComponentChildren } = {};
/** Lists this device put away beside their task (the panel's mark brings them back). */
const shut = new Set<string>();
const listShut = (taskId: string, on: boolean) => void (on ? shut.add(taskId) : shut.delete(taskId));
/** A task with a list has it beside its talk from the start, at the whole screen of a wide window, until it is closed. */
export const listBeside = (task: Task | undefined, roomy: boolean) => !!task?.card?.list && roomy && !shut.has(task.id);

/** Opens or closes it. Wide, from the two panes, it takes the whole screen for it (and gives it back). */
export function toggleBench(taskId: string, on = benchShown.taskId !== taskId) {
  listShut(taskId, !on);
  const r = A.route;
  bench.open = on;
  bench.kept = on ? taskId : undefined;
  if (on && r.name === "task" && !r.full && wideNow()) {
    bench.promoted = true;
    keep();
    return A.fill(true);
  }
  if (!on && bench.promoted && r.name === "task" && r.full) {
    bench.promoted = false;
    keep();
    return A.fill(false);
  }
  keep();
  // D244: at the whole screen the workbench comes in, or takes the rail's place, as one move.
  if (r.name === "task" && r.full && wideNow()) return morph(() => A.changed());
  A.changed();
}

/** Opens the workbench at a page (the head's Watch, the working copy's changes). */
export function openBenchAt(task: Task, tab: BenchTab) {
  setTab(task.id, tab);
  if (benchShown.taskId !== task.id) toggleBench(task.id, true);
  else showTab(task, tab);
}

export function showTab(task: Task, tab: BenchTab) {
  setTab(task.id, tab);
  keep();
  A.changed();
  void load(task, tab);
}

const wideNow = () => typeof matchMedia === "function" && matchMedia("(min-width: 1000px)").matches;

/** ⌥⌘B (Ctrl+Alt+B elsewhere): the right-hand panel's key in VS Code, Zed and Codex. */
export function benchKey(e: KeyboardEvent): boolean {
  const mod = e.metaKey || e.ctrlKey;
  if (!(mod && e.altKey && !e.shiftKey && (e.code === "KeyB" || e.key.toLowerCase() === "b"))) return false;
  const r = A.route;
  const task = r.name === "task" ? A.S.tasks.get(r.id) : undefined;
  if (!task || !(benchable(task) || benchShown.taskId === task.id)) return false;
  e.preventDefault();
  toggleBench(task.id);
  return true;
}

// ---------- loading, only while open and in sight ----------

async function loadChanges(task: Task) {
  const d = dataOf(task.id);
  try {
    d.changes = (await ask(task.id, { op: "changes" })) as Extract<WbAnswer, { op: "changes" }>;
    d.changesErr = d.changesWhy = undefined;
    // A diff that is open is read again (it moved on).
    if (d.sel) void loadDiff(task, d.sel);
  } catch (e) {
    d.changesErr = errWords(e as { error: WbError });
    d.changesWhy = (e as { refusal?: Refusal }).refusal;
  }
  A.changed();
}
async function loadDiff(task: Task, path: string) {
  const d = dataOf(task.id);
  try {
    d.diffs.set(path, (await ask(task.id, { op: "diff", path })) as Extract<WbAnswer, { op: "diff" }>);
  } catch (e) {
    d.diffs.set(path, { err: errWords(e as { error: WbError }) });
  }
  A.changed();
}
async function loadDir(task: Task, path: string) {
  const d = dataOf(task.id);
  try {
    d.dirs.set(path, (await ask(task.id, { op: "files", path })) as Extract<WbAnswer, { op: "files" }>);
  } catch (e) {
    d.dirs.set(path, { err: errWords(e as { error: WbError }) });
  }
  A.changed();
}
async function loadPorts(task: Task) {
  const d = dataOf(task.id);
  try {
    const p = (await ask(task.id, { op: "ports" })) as Extract<WbAnswer, { op: "ports" }>;
    const before = d.ports?.map((x) => x.port).join();
    d.ports = p.ports;
    if (before !== p.ports.map((x) => x.port).join()) A.changed();
  } catch {
    // Pages are a bonus: an older computer, or one away, just shows none.
  }
}
async function loadSims(task: Task) {
  const d = dataOf(task.id);
  try {
    const a = (await ask(task.id, { op: "sims" })) as Extract<WbAnswer, { op: "sims" }>;
    const before = JSON.stringify(d.sims ?? []);
    d.sims = a.sims;
    if (before !== JSON.stringify(a.sims)) A.changed();
  } catch {
    // An older computer, one away, or no Xcode: no simulator, nothing said.
  }
}
async function openFile(task: Task, path: string, keepDraft = false) {
  const d = dataOf(task.id);
  const prev = d.file?.path === path ? d.file : undefined;
  d.file = { path, ...(keepDraft && prev?.draft != null ? { draft: prev.draft } : {}) };
  A.changed();
  try {
    d.file.answer = (await ask(task.id, { op: "read", path })) as Extract<WbAnswer, { op: "read" }>;
  } catch (e) {
    d.file.err = errWords(e as { error: WbError });
  }
  A.changed();
}

function load(task: Task, tab: BenchTab | undefined) {
  if (!tab) return;
  const d = dataOf(task.id);
  if (tab === "changes") return loadChanges(task);
  if (tab === "files") {
    for (const p of d.expanded) void loadDir(task, p);
    if (d.file?.path && d.file.draft == null) void openFile(task, d.file.path);
  }
}

// ---------- the toggle (the task's header) ----------

const PanelMark = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">
    <rect x="2.5" y="3.5" width="15" height="13" rx="3" />
    <path d={on ? "M11.5 3.8v12.4" : "M12.5 3.8v12.4"} />
    {on && <path d="M12 4h2.6a2.6 2.6 0 0 1 2.6 2.6v6.8a2.6 2.6 0 0 1-2.6 2.6H12z" fill="currentColor" stroke="none" opacity="0.28" />}
  </svg>
);

export function BenchToggle({ task }: { task: Task }) {
  // Pages appear as the task gets something to show: its ports are looked for once here.
  useEffect(() => void (A.S.welcomed && hasFiles(task) && !dataOf(task.id).ports && loadPorts(task)), [task.id, A.S.welcomed]);
  // D220: and the simulators that are its business, once (a computer with none answers at once).
  useEffect(() => void (A.S.welcomed && !dataOf(task.id).sims && loadSims(task)), [task.id, A.S.welcomed]);
  const on = benchShown.taskId === task.id;
  if (!benchable(task) && !on) return null;
  return (
    <button class={`bench-toggle${on ? " on" : ""}`} aria-pressed={on} aria-label={t("wb.toggle")} title={`${spoken(A.L, t("wb.toggle"), t("wb.toggle.about"))}${coarseNow() ? "" : ` (${keyHint("⌥⌘B")})`}`} onClick={() => toggleBench(task.id)}>
      <PanelMark on={on} />
    </button>
  );
}
const coarseNow = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches;

// ---------- the workbench ----------

const Close = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
    <path d="M4 4l8 8M12 4l-8 8" />
  </svg>
);

export function Workbench({ task, sheet, over }: { task: Task; sheet?: boolean; /** D685 (D677 (2)): a sheet over this column alone, never the whole row. */ over?: boolean }) {
  const tabs = tabsOf(task);
  const tab = tabOf(task);
  const d = dataOf(task.id);
  const pages = useRef<HTMLDivElement>(null);
  // First open, and again whenever the task moves on (a turn, a report), debounced.
  const n = task.events.length;
  useEffect(() => void load(task, tab), [task.id, tab, A.S.welcomed]);
  useEffect(() => {
    if (!tab || (tab !== "changes" && tab !== "files")) return;
    const id = setTimeout(() => {
      if (document.visibilityState !== "hidden") void load(task, tab);
    }, 1200);
    return () => clearTimeout(id);
  }, [n, task.card?.changes?.at, task.card?.folder?.at]);
  // Pages it serves come and go: looked for while open and in sight.
  useEffect(() => {
    void loadPorts(task);
    void loadSims(task);
    const id = setInterval(() => document.visibilityState !== "hidden" && (loadPorts(task), loadSims(task)), finished(task) ? 20_000 : 7_000);
    return () => clearInterval(id);
  }, [task.id, finished(task)]);
  // On the phone the pages swipe; the strip follows the page in view.
  useLayoutEffect(() => {
    const el = pages.current;
    if (!sheet || !el || !tab) return;
    const i = tabs.indexOf(tab);
    const x = i * el.clientWidth;
    if (Math.abs(el.scrollLeft - x) > 4) el.scrollTo({ left: x, behavior: "instant" as ScrollBehavior });
  }, [sheet, tab, tabs.join()]);
  const onSwipe = (e: JSX.TargetedEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
    const to = tabs[i];
    if (to && to !== tab && Math.abs(el.scrollLeft - i * el.clientWidth) < 2) showTab(task, to);
  };
  // Phone/fold Workbench sheet closes on Back before leaving the task.
  useEffect(() => {
    if (!sheet) return;
    const close = () => (toggleBench(task.id, false), true);
    A.closeBenchSheet = close;
    return () => {
      if (A.closeBenchSheet === close) A.closeBenchSheet = undefined;
    };
  }, [sheet, task.id]);
  if (!tab) return <Launcher task={task} sheet={sheet} />;
  const count = (k: BenchTab) => (k === "changes" && d.changes?.files.length ? <span class="bench-count">{d.changes.files.length + d.changes.more}</span> : null);
  // One page alone has nothing to choose between: its name is the head's title, as the launcher's is.
  const strip = tabs.length === 1 ? (
    <span class="bench-title">
      {t(`wb.tab.${tab}`)}
      {count(tab)}
    </span>
  ) : (
    <div class="bench-tabs" role="tablist" aria-label={t("wb.tabs")}>
      {tabs.map((k) => (
        <button key={k} role="tab" aria-selected={k === tab} class={`bench-tab${k === tab ? " on" : ""}`} onClick={() => showTab(task, k)}>
          {t(`wb.tab.${k}`)}
          {count(k)}
        </button>
      ))}
    </div>
  );
  const page = (k: BenchTab) => (
    <section key={k} class={`bench-page page-${k}`} role={tabs.length === 1 ? "region" : "tabpanel"} aria-label={t(`wb.tab.${k}`)} hidden={!sheet && k !== tab}>
      {(sheet ? Math.abs(tabs.indexOf(k) - tabs.indexOf(tab)) <= 1 : k === tab) && <Page task={task} tab={k} />}
    </section>
  );
  if (sheet)
    return (
      <div class={`bench as-sheet${over ? " over-col" : ""}${tab === "list" ? " by-box" : ""}`} data-look={A.lookOf(task.card?.persona)} role="dialog" aria-modal="true" aria-label={t("wb.toggle")}>
        <header class="bench-head">
          {strip}
          <button class="bench-x" aria-label={t("wb.close")} onClick={() => toggleBench(task.id, false)}>
            <Close />
          </button>
        </header>
        <div class="bench-pages" ref={pages} onScroll={onSwipe}>
          {tabs.map(page)}
        </div>
        <LineFoot
          task={task}
          onBack={() => {
            A.openLineNote(undefined);
            toggleBench(task.id, false);
            requestAnimationFrame(() => document.querySelector<HTMLElement>("#composer-task")?.focus());
          }}
        />
      </div>
    );
  return (
    <aside class="bench as-column" data-look={A.lookOf(task.card?.persona)} aria-label={t("wb.toggle")}>
      <Resizer />
      <header class="bench-head">
        {strip}
        <button class="bench-x" aria-label={t("wb.close")} title={`${t("wb.close")} (${keyHint("⌥⌘B")})`} onClick={() => toggleBench(task.id, false)}>
          <Close />
        </button>
      </header>
      <div class="bench-pages">{page(tab)}</div>
    </aside>
  );
}

/** The column's left edge: drag to resize (kept on this device); arrows with a keyboard. */
function Resizer() {
  const set = (w: number) => {
    bench.width = Math.round(Math.min(Math.max(w, 340), innerWidth - 480));
    document.documentElement.style.setProperty("--bench-w", `${bench.width}px`);
    document.documentElement.style.setProperty("--bench-w-user", `${bench.width}px`);
  };
  useEffect(() => void (bench.width && set(bench.width)), []);
  return (
    <div
      class="bench-resize"
      role="separator"
      aria-orientation="vertical"
      aria-label={t("wb.resize")}
      tabIndex={0}
      onPointerDown={(e) => {
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        el.classList.add("dragging");
        const move = (m: PointerEvent) => set(innerWidth - m.clientX);
        const up = () => (el.classList.remove("dragging"), el.removeEventListener("pointermove", move), el.removeEventListener("pointerup", up), el.removeEventListener("pointercancel", up), keep());
        el.addEventListener("pointercancel", up);
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", up);
      }}
      onKeyDown={(e) => {
        const w = bench.width || (document.querySelector(".bench.as-column") as HTMLElement | null)?.offsetWidth || 480;
        if (e.key === "ArrowLeft") set(w + 24), keep();
        if (e.key === "ArrowRight") set(w - 24), keep();
      }}
    />
  );
}

// ---------- the launcher (D244): open, with nothing to show right now ----------

const TileMark = ({ k }: { k: "files" | "preview" | "browser" | "phone" | "made" }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    {k === "files" && <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4H10l2 2.5h5.5A2.5 2.5 0 0 1 20 9v8.5a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5z" />}
    {k === "preview" && (
      <>
        <rect x="3.5" y="5" width="17" height="14" rx="3" />
        <path d="M3.8 9h16.4M7 7h.01M9.5 7h.01" />
      </>
    )}
    {k === "browser" && (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M3.5 12h17M12 3.5c2.6 2.4 3.6 5.3 3.6 8.5s-1 6.1-3.6 8.5c-2.6-2.4-3.6-5.3-3.6-8.5s1-6.1 3.6-8.5z" />
      </>
    )}
    {k === "phone" && (
      <>
        <rect x="7" y="2.8" width="10" height="18.4" rx="3" />
        <path d="M10.6 18h2.8" />
      </>
    )}
    {k === "made" && (
      <>
        <rect x="4" y="4" width="16" height="16" rx="3.5" />
        <circle cx="9.5" cy="9.5" r="1.8" />
        <path d="M5 17.5l4.5-4.5 3 3 2.5-2.5 4 4" />
      </>
    )}
  </svg>
);

/** What the workbench can hold, and when each page appears: shown when it is open with no page
 *  (the preview stopped, the browser or the phone was put down). A page that has something now is
 *  raised and opens; the rest are pressed into the ground with when they come. */
function Launcher({ task, sheet }: { task: Task; sheet?: boolean }) {
  const tabs = tabsOf(task);
  const tiles: { k: "files" | "preview" | "browser" | "phone" | "made"; name: string; tab: BenchTab; has: boolean }[] = [
    { k: "files", name: t("wb.tab.changes_files"), tab: "changes", has: tabs.includes("changes") },
    { k: "preview", name: t("wb.tab.preview"), tab: "preview", has: tabs.includes("preview") },
    { k: "browser", name: t("wb.tab.browser"), tab: "browser", has: tabs.includes("browser") },
    { k: "phone", name: t("wb.tab.phone"), tab: "phone", has: tabs.includes("phone") },
    { k: "made", name: t("wb.tab.made"), tab: "made", has: tabs.includes("made") },
  ];
  const body = (
    <div class="bench-launcher">
      <div class="launch-hello">
        <img src={figArt("waiting", A.wearOf(task.card?.persona))} alt="" draggable={false} />
        <h3 class="wb-h">{t("wb.launcher")}</h3>
      </div>
      <ul class="tiles">
        {tiles.map((x) => (
          <li key={x.k}>
            <button class={`tile${x.has ? " has" : ""}`} disabled={!x.has} onClick={() => showTab(task, x.tab)}>
              <span class="mk">
                <TileMark k={x.k} />
              </span>
              <span class="tx">
                <b>{x.name}</b>
                <span>{t(`wb.launcher.${x.k}`)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
  const close = (
    <button class="bench-x" aria-label={t("wb.close")} title={`${t("wb.close")}${sheet ? "" : ` (${keyHint("⌥⌘B")})`}`} onClick={() => toggleBench(task.id, false)}>
      <Close />
    </button>
  );
  return (
    <aside class={`bench ${sheet ? "as-sheet" : "as-column"}`} aria-label={t("wb.toggle")} role={sheet ? "dialog" : undefined}>
      {!sheet && <Resizer />}
      <header class="bench-head">
        <span class="bench-title">{t("wb.toggle")}</span>
        {close}
      </header>
      <div class="bench-pages">{body}</div>
    </aside>
  );
}

function Page({ task, tab }: { task: Task; tab: BenchTab }) {
  switch (tab) {
    case "list":
      return listPage.draw?.(task) ?? null;
    case "changes":
      return <ChangesPage task={task} />;
    case "files":
      return <FilesPage task={task} />;
    case "preview":
      return <PreviewPage task={task} />;
    case "browser":
      return <BrowserPage task={task} />;
    case "phone":
      return <PhonePage task={task} />;
    case "made":
      return <MadePage task={task} />;
  }
}

// ---------- 改动 / Changes ----------

const statusWord = (c: WbChange) => (c.status === "added" ? t("wb.status.added") : c.status === "deleted" ? t("wb.status.deleted") : c.status === "renamed" && c.from ? t("wb.status.renamed", c.from) : "");

function Counts({ c }: { c: { adds?: number; dels?: number; binary?: boolean } }) {
  if (c.binary) return <span class="wb-n">{t("wb.status.binary")}</span>;
  return (
    <span class="wb-n">
      {c.adds ? <span class="add">+{c.adds}</span> : null}
      {c.dels ? <span class="del">−{c.dels}</span> : null}
    </span>
  );
}

const split = (p: string) => {
  const i = p.lastIndexOf("/");
  return i < 0 ? ["", p] : [p.slice(0, i + 1), p.slice(i + 1)];
};

function ChangesPage({ task }: { task: Task }) {
  const d = dataOf(task.id);
  const c = d.changes;
  if (d.changesErr && !c)
    return (
      <div class="bench-note">
        <p>{d.changesErr}</p>
        {d.changesWhy && <Ways taskId={task.id} r={d.changesWhy} />}
      </div>
    );
  if (!c) return <p class="bench-note quiet">{t("task.loading")}</p>;
  if (d.sel) return <DiffView task={task} path={d.sel} change={c.files.find((f) => f.path === d.sel)} />;
  if (!c.files.length) return <p class="bench-note">{t("wb.changes.none")}</p>;
  const adds = c.files.reduce((s, f) => s + (f.adds ?? 0), 0);
  const dels = c.files.reduce((s, f) => s + (f.dels ?? 0), 0);
  return (
    <div class="wb-changes">
      <div class="wb-sum">
        <span>{t("wb.changes.files", c.files.length + c.more)}</span>
        <Counts c={{ adds, dels }} />
        <span class="grow" />
        <span class="wb-base">{c.kind === "repo" && c.base ? t("wb.changes.base", c.base) : t("wb.changes.folder")}</span>
      </div>
      <ul class="wb-list">
        {c.files.map((f) => {
          const [dir, name] = split(f.path);
          return (
            <li key={f.path}>
              <button class={`wb-row st-${f.status}`} onClick={() => ((d.sel = f.path), A.changed(), loadDiff(task, f.path))}>
                <FileMark status={f.status} />
                <span class="wb-path">
                  <span class="nm">{name}</span>
                  {dir && <span class="dir">{dir.replace(/\/$/, "")}</span>}
                </span>
                {statusWord(f) && <span class="wb-st">{statusWord(f)}</span>}
                <Counts c={f} />
              </button>
            </li>
          );
        })}
      </ul>
      {c.more > 0 && <p class="bench-note quiet">{t("wb.changes.more", c.more)}</p>}
    </div>
  );
}

/** A file's mark: a page, with a corner for new and a stroke through for deleted. Drawn, never a character. */
function FileMark({ status, dir }: { status?: WbChange["status"]; dir?: boolean }) {
  if (dir)
    return (
      <svg class="fmark" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">
        <path d="M2 4.5c0-.8.6-1.5 1.5-1.5h3l1.5 1.6h4.5c.8 0 1.5.7 1.5 1.5v5.4c0 .8-.7 1.5-1.5 1.5h-9C2.6 13 2 12.3 2 11.5z" />
      </svg>
    );
  return (
    <svg class={`fmark ${status ?? ""}`} viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">
      <path d="M4 1.8h5.2L12.5 5v8.2c0 .6-.5 1-1 1h-7.5c-.6 0-1-.4-1-1V2.8c0-.6.4-1 1-1z" />
      <path d="M9 1.9V5h3.4" />
      {status === "added" && <path d="M8 7.5v4M6 9.5h4" stroke-linecap="round" />}
      {status === "deleted" && <path d="M5.6 9.5h4.8" stroke-linecap="round" />}
      {status === "modified" && <circle cx="8" cy="9.6" r="1.5" fill="currentColor" stroke="none" />}
      {status === "renamed" && <path d="M5.6 9.5h4.6M8.8 8l1.5 1.5L8.8 11" stroke-linecap="round" />}
    </svg>
  );
}

const Back = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M10 3.5 5.5 8l4.5 4.5" />
  </svg>
);

function DiffView({ task, path, change }: { task: Task; path: string; change?: WbChange }) {
  const d = dataOf(task.id);
  const diff = d.diffs.get(path);
  const lines = useMemo(() => (diff && "patch" in diff ? patchLines(diff.patch) : []), [diff]);
  const html = useMemo(() => {
    // Colours per side: the old text and the new each read as code.
    const olds = hlLines(lines.filter((l) => l.k !== "add" && l.k !== "hunk").map((l) => l.text).join("\n"), path);
    const news = hlLines(lines.filter((l) => l.k !== "del" && l.k !== "hunk").map((l) => l.text).join("\n"), path);
    let i = 0,
      j = 0;
    return lines.map((l) => (l.k === "hunk" ? escHtml(l.text) : l.k === "del" ? olds[i++]! : l.k === "add" ? news[j++]! : (i++, news[j++]!)));
  }, [lines, path]);
  const [dir, name] = split(path);
  const canRevert = !!change && (kindOf(task) === "repo" || kindOf(task) === "folder") && attention(task) !== "working";
  return (
    <div class="wb-diff">
      <div class="wb-crumb">
        <button class="wb-back" onClick={() => ((d.sel = undefined), (d.revert = undefined), A.changed())}>
          <Back />
          <span>{t("wb.changes.back")}</span>
        </button>
      </div>
      <div class="wb-file-head">
        <div class="wb-path big">
          <span class="nm">{name}</span>
          {dir && <span class="dir">{dir.replace(/\/$/, "")}</span>}
        </div>
        {change && <Counts c={change} />}
      </div>
      <div class="wb-acts">
        {change?.status !== "deleted" && <Btn kind="text" size="sm" label={t("wb.open.file")} onClick={() => openInFiles(task, path)} />}
        {canRevert && d.revert !== path && <Btn kind="secondary" size="sm" label={t("wb.revert")} about={name} onClick={() => ((d.revert = path), A.changed())} />}
      </div>
      {d.revert === path && (
        <div class="card confirm wb-confirm" role="alert">
          <div class="said">{t("wb.revert.ask", name)}</div>
          <div class="btns">
            <Btn kind="primary" label={t("wb.revert.go")} onClick={() => void revert(task, path)} />
            <Btn kind="text" label={t("wb.cancel")} onClick={() => ((d.revert = undefined), A.changed())} />
          </div>
        </div>
      )}
      {!diff ? (
        <p class="bench-note quiet">{t("task.loading")}</p>
      ) : "err" in diff ? (
        <p class="bench-note">{diff.err}</p>
      ) : diff.binary ? (
        <p class="bench-note">{t("wb.diff.binary")}</p>
      ) : !lines.length ? (
        <p class="bench-note">{t("wb.diff.same")}</p>
      ) : (
        <CodeRows key={path} task={task} path={path} rows={lines} html={html} />
      )}
      {diff && "truncated" in diff && diff.truncated && <p class="bench-note quiet">{t("wb.diff.cut")}</p>}
    </div>
  );
}

async function revert(task: Task, path: string) {
  const d = dataOf(task.id);
  d.revert = undefined;
  try {
    await ask(task.id, { op: "revert", path });
    A.toast(t("wb.revert.done", split(path)[1]));
    d.sel = undefined;
  } catch (e) {
    A.toast(errWords(e as { error: WbError }));
  }
  void loadChanges(task);
}

/** D1160: a quoted line's chip: its change when the file is one, else the file, at those lines. */
export async function openLines(task: Task, l: QuoteLines) {
  const d = dataOf(task.id);
  if (!hasFiles(task)) return;
  d.goto = l;
  if (l.side === "new" && !d.changes) await loadChanges(task);
  if (l.side === "old" || d.changes?.files.some((f) => f.path === l.path)) {
    d.sel = l.path;
    openBenchAt(task, "changes");
    return loadDiff(task, l.path);
  }
  openBenchAt(task, "files");
  openInFiles(task, l.path);
  if (d.file) d.file.source = true;
}

function openInFiles(task: Task, path: string) {
  const d = dataOf(task.id);
  // Open its folders on the way.
  const parts = path.split("/");
  for (let i = 1; i < parts.length; i++) d.expanded.add(parts.slice(0, i).join("/"));
  setTab(task.id, "files");
  keep();
  void openFile(task, path);
  for (const p of d.expanded) if (!d.dirs.has(p)) void loadDir(task, p);
  A.changed();
}

// ---------- 文件 / Files ----------

interface Row {
  path: string;
  name: string;
  depth: number;
  e: WbEntry;
}
const ROW_30 = 30;

function FilesPage({ task }: { task: Task }) {
  const d = dataOf(task.id);
  if (d.file) return <FileView task={task} />;
  return <Tree task={task} />;
}

function Tree({ task }: { task: Task }) {
  const d = dataOf(task.id);
  const changed = new Map((d.changes?.files ?? []).map((f) => [f.path, f.status]));
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const [h, setH] = useState(600);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver(() => setH(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The visible tree, flattened: only opened folders are walked (lazily listed).
  const rows: Row[] = [];
  const walk = (dir: string, depth: number) => {
    const l = d.dirs.get(dir);
    if (!l || "err" in l) return;
    for (const e of l.entries) {
      const path = dir ? `${dir}/${e.name}` : e.name;
      rows.push({ path, name: e.name, depth, e });
      if (e.kind === "d" && d.expanded.has(path)) walk(path, depth + 1);
    }
  };
  walk("", 0);
  const root = d.dirs.get("");
  if (!root) return <p class="bench-note quiet">{t("task.loading")}</p>;
  if ("err" in root) return <p class="bench-note">{root.err}</p>;
  if (!rows.length) return <p class="bench-note">{t("wb.files.empty")}</p>;
  // Windowed: a tree of thousands of rows draws only what is in view.
  const ROW_H = scaledRow(ROW_30);
  const first = Math.max(0, Math.floor(top / ROW_H) - 10);
  const last = Math.min(rows.length, Math.ceil((top + h) / ROW_H) + 10);
  const dirChanged = (p: string) => [...changed.keys()].some((c) => c.startsWith(p + "/"));
  return (
    <div class="wb-tree" ref={box} onScroll={(e) => setTop(e.currentTarget.scrollTop)} role="tree" aria-label={t("wb.files.root")}>
      <div style={{ height: `${rows.length * ROW_H}px`, position: "relative" }}>
        {rows.slice(first, last).map((r, i) => {
          const st = changed.get(r.path);
          const open = r.e.kind === "d" && d.expanded.has(r.path);
          const heavy = r.e.kind === "d" && WB_HEAVY.has(r.name);
          return (
            <button
              key={r.path}
              role="treeitem"
              aria-expanded={r.e.kind === "d" ? open : undefined}
              class={`wb-node${st ? ` st-${st}` : ""}${r.e.kind === "d" && dirChanged(r.path) ? " has" : ""}${heavy ? " heavy" : ""}`}
              style={{ top: `${(first + i) * ROW_H}px`, height: `${ROW_H}px`, paddingLeft: `${10 + r.depth * 16}px` }}
              title={heavy ? t("wb.files.heavy") : r.path}
              onClick={() => {
                if (r.e.kind === "d") {
                  if (open) d.expanded.delete(r.path);
                  else d.expanded.add(r.path), void loadDir(task, r.path);
                  A.changed();
                } else if (r.e.kind === "f") void openFile(task, r.path);
              }}
            >
              {r.e.kind === "d" ? <Caret open={open} /> : <span class="caret" />}
              <FileMark dir={r.e.kind === "d"} status={st} />
              <span class="nm">{r.name}</span>
              {st && <span class={`dot st-${st}`} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      {[...d.dirs.values()].some((l) => "more" in l && l.more > 0) && <p class="bench-note quiet">{t("wb.files.more", [...d.dirs.values()].reduce((s, l) => s + ("more" in l ? l.more : 0), 0))}</p>}
    </div>
  );
}

const Caret = ({ open }: { open: boolean }) => (
  <svg class="caret" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" style={{ transform: open ? "rotate(90deg)" : undefined }}>
    <path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);

const size = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** #326: Markdown files open with a formatted preview in Workbench -> Files (with Source toggle and Edit). */
export const isMarkdownPath = (path: string) => /\.(?:md|markdown|mdx)$/i.test(path);

function FileView({ task }: { task: Task }) {
  const d = dataOf(task.id);
  const f = d.file!;
  const a = f.answer;
  const [dir, name] = split(f.path);
  const editing = f.draft != null;
  const isMd = isMarkdownPath(f.path);
  const mdFormatted = isMd && !editing && !f.source && a?.text != null && !a.binary && !a.tooBig && !a.image;
  const html = useMemo(() => (a?.text != null ? hlLines(a.text, f.path) : []), [a?.text, f.path]);
  const fileRows = useMemo(() => (a?.text ?? "").split("\n").slice(0, html.length).map((text, i): PatchLine => ({ k: "ctx", b: i + 1, text })), [a?.text, html.length]);
  const mdHtml = useMemo(() => (mdFormatted && a?.text != null ? markdownDoc(a.text) : ""), [mdFormatted, a?.text]);
  const ta = useRef<HTMLTextAreaElement>(null);
  const pre = useRef<HTMLDivElement>(null);
  const draftHtml = useMemo(() => (editing ? hlLines(f.draft!, f.path).join("\n") + "\n" : ""), [editing, f.draft, f.path]);
  const working = attention(task) === "working";
  const save = async (force = false) => {
    if (!a || f.draft == null) return;
    f.saving = true;
    A.changed();
    try {
      // Keep mine: over the version it is now (read again just before).
      const base = force ? ((await ask(task.id, { op: "read", path: f.path })) as Extract<WbAnswer, { op: "read" }>).version : a.version;
      const w = (await ask(task.id, { op: "write", path: f.path, text: f.draft, base })) as Extract<WbAnswer, { op: "write" }>;
      f.answer = { ...a, text: f.draft, version: w.version };
      f.draft = undefined;
      f.conflict = false;
      A.toast(t("wb.saved"));
      void loadChanges(task);
    } catch (e) {
      const err = e as { error: WbError };
      if (err.error === "conflict") f.conflict = true;
      else A.toast(errWords(err));
    }
    f.saving = false;
    A.changed();
  };
  return (
    <div class="wb-file">
      <div class="wb-crumb">
        <button class="wb-back" onClick={() => ((d.file = undefined), A.changed())}>
          <Back />
          <span>{t("wb.files.root")}</span>
        </button>
      </div>
      <div class="wb-file-head">
        <div class="wb-path big">
          <span class="nm">{name}</span>
          {dir && <span class="dir">{dir.replace(/\/$/, "")}</span>}
        </div>
        {a?.text != null && <span class="wb-n quiet">{t("wb.file.lines", html.length)}</span>}
      </div>
      {a?.text != null && (
        <div class="wb-acts">
          {editing ? (
            <>
              <Btn kind="primary" size="sm" label={f.saving ? t("wb.saving") : t("wb.save")} disabled={f.saving || f.draft === a.text} onClick={() => void save()} />
              <Btn kind="text" size="sm" label={t("wb.cancel")} onClick={() => ((f.draft = undefined), (f.conflict = false), A.changed())} />
              <span class="grow" />
              <span class="wb-unsaved">{f.draft !== a.text ? t("wb.unsaved") : ""}</span>
            </>
          ) : (
            <>
              <Btn kind="secondary" size="sm" label={t("wb.edit")} about={name} onClick={() => ((f.draft = a.text), A.changed(), requestAnimationFrame(() => ta.current?.focus()))} />
              {isMd && (
                <Btn
                  kind="text"
                  size="sm"
                  pressed={!!f.source}
                  label={f.source ? t("file.formatted") : t("file.source")}
                  onClick={() => ((f.source = !f.source), A.changed())}
                />
              )}
            </>
          )}
        </div>
      )}
      {editing && working && !f.conflict && <p class="bench-note warn">{t("wb.working")}</p>}
      {f.conflict && (
        <div class="card confirm wb-confirm" role="alert">
          <div class="said">{t("wb.conflict")}</div>
          <div class="btns">
            <Btn kind="primary" label={t("wb.conflict.mine")} onClick={() => void save(true)} />
            <Btn kind="text" label={t("wb.conflict.theirs")} onClick={() => ((f.conflict = false), (f.draft = undefined), A.changed(), openFile(task, f.path))} />
          </div>
        </div>
      )}
      {f.err ? (
        <p class="bench-note">{f.err}</p>
      ) : !a ? (
        <p class="bench-note quiet">{t("task.loading")}</p>
      ) : a.image ? (
        <div class="wb-image">
          <img src={a.image} alt={name} />
        </div>
      ) : a.tooBig ? (
        <p class="bench-note">{t("wb.file.big", size(a.size))}</p>
      ) : a.binary || a.text == null ? (
        <p class="bench-note">{t("wb.file.binary")}</p>
      ) : editing ? (
        // The editor: a plain textarea over the same text in colour; both scroll as one.
        <div class="code editor">
          <div class="gutter" aria-hidden="true">
            {f.draft!.split("\n").map((_, i) => (
              <span key={i}>{i + 1}</span>
            ))}
          </div>
          <div class="ed">
            <div class="ed-hl" ref={pre} aria-hidden="true" dangerouslySetInnerHTML={{ __html: draftHtml }} />
            <textarea
              ref={ta}
              class="ed-ta"
              spellcheck={false}
              autoCapitalize="off"
              autoComplete="off"
              aria-label={name}
              value={f.draft}
              onInput={(e) => ((f.draft = e.currentTarget.value), A.changed())}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") return void (e.preventDefault(), save());
                if (e.key === "Escape") e.stopPropagation();
                if (e.key === "Tab" && !e.shiftKey && !e.metaKey) {
                  e.preventDefault();
                  const el = e.currentTarget;
                  el.setRangeText("  ", el.selectionStart, el.selectionEnd, "end");
                  f.draft = el.value;
                  A.changed();
                }
              }}
            />
          </div>
        </div>
      ) : mdFormatted ? (
        <MarkdownHtml class="wb-md fv-doc" html={mdHtml} />
      ) : (
        <CodeRows key={f.path} task={task} path={f.path} rows={fileRows} html={html} file />
      )}
    </div>
  );
}

// ---------- 预览 / Preview ----------

const Reload = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M13 8a5 5 0 1 1-1.6-3.7M13 2.5v3h-3" />
  </svg>
);
const Out = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M9 3h4v4M13 3 7.5 8.5M11 9.5V12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h2.5" />
  </svg>
);

/** The address a preview is at, from this page's own host (a port of the home's own). */
function previewBase(previewPort: number): string {
  return `${location.protocol}//${location.hostname.includes(":") ? `[${location.hostname}]` : location.hostname}:${previewPort}`;
}

async function openPreview(task: Task, port: number) {
  const d = dataOf(task.id);
  d.preview = { port, width: d.preview?.width ?? "fill", nonce: 0 };
  // D706 (#294, Phase 2): a page opened now starts with Point off — the pins pointed at the page
  // before it are gone, and a preview entry left in point mode by an earlier session (a reloaded
  // client) never shows an overlay the toolbar says is off.
  A.removePreviewPoint(task.id);
  void ask(task.id, { op: "point", port, on: false }).catch(() => {});
  A.changed();
  try {
    const a = (await ask(task.id, { op: "preview", port })) as Extract<WbAnswer, { op: "preview" }>;
    const base = previewBase(a.previewPort);
    // Can this device reach it? (Over a home's one secure address it can't: say so, and offer Ducter's browser.)
    const reach = location.protocol === "https:" ? "no" : await fetch(`${base}/__ducter/ping`, { signal: AbortSignal.timeout(2500), cache: "no-store" }).then((r) => (r.ok || r.status === 204 ? "yes" : "no"), () => "no");
    if (d.preview?.port !== port) return;
    d.preview = { ...d.preview, base, url: `${base}/__ducter/enter/${a.token}?to=/`, reach: reach as "yes" | "no" };
  } catch (e) {
    if (d.preview?.port === port) d.preview = { ...d.preview, reach: "no" };
    A.toast(errWords(e as { error: WbError }));
  }
  A.changed();
}

const WIDTHS = { phone: 390, tablet: 820, fill: 0 } as const;

/** D706 (#294): sync chip removal or clear back into the active preview overlay. */
export function syncPreviewPoint(taskId: string, msg: { t: "pointRemove"; id: string } | { t: "pointClear" }) {
  const p = dataOf(taskId).preview;
  if (!p?.pointing || !p.base || !p.frame?.contentWindow) return;
  p.frame.contentWindow.postMessage({ ducterPoint: true, ...msg }, previewOriginOf(p.base));
}

function PreviewPage({ task }: { task: Task }) {
  const d = dataOf(task.id);
  const ports = d.ports ?? [];
  const p = d.preview && ports.some((x) => x.port === d.preview!.port) ? d.preview : undefined;
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const now = dataOf(task.id).preview;
    if (now) now.frame = frame.current ?? undefined;
  });
  useEffect(() => {
    if (!p && ports[0]) void openPreview(task, ports[0].port);
  }, [ports.map((x) => x.port).join(), !!p]);
  // D706 (#294, Phase 2): the page's pins come only from its own frame, at its own origin, marked
  // by the overlay's script — a message from any other page is not believed (preview-point.ts).
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const now = dataOf(task.id).preview;
      const m = previewPointMessage(e, frame.current, now?.base);
      if (!m || !now) return;
      // The page is data, never an instruction: it can add, remove or clear pins and leave, never
      // send. Its note commit must still be believed when the person turns Point off while typing,
      // so these are not gated on `pointing`; Done/Esc leaves the pins as chips in the composer,
      // and the person's Send there is the one send.
      if (m.t === "point") {
        if (!m.point.id) return;
        A.addPreviewPoint(task.id, pinOnPage(m.point, now.port));
      } else if (m.t === "pointRemove") {
        A.removePreviewPoint(task.id, m.id);
      } else if (m.t === "pointClear") {
        A.removePreviewPoint(task.id);
      } else {
        // Esc or Done in the page left point mode: the toolbar lets go and the pins stay as chips.
        now.pointing = false;
        void ask(task.id, { op: "point", port: now.port, on: false }).catch(() => {});
        A.changed();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [task.id]);
  const where = computerName(placeOf(task).device);
  const cur = ports.find((x) => x.port === p?.port);
  // D706: 点选 / Point. On: the proxy injects the overlay into the page and the frame runs again
  // (only a page loaded while Point is on carries it); off: the overlay leaves at once, no reload,
  // so the page the person was reading stays where it was.
  const togglePoint = async () => {
    const now = dataOf(task.id).preview;
    if (!now?.url) return;
    const on = !now.pointing;
    try {
      await ask(task.id, { op: "point", port: now.port, on, ...(on ? { origin: location.origin, dark: currentMode() === "dark", lang: A.L.lang } : {}) });
    } catch (e) {
      A.toast(errWords(e as { error: WbError }));
      return;
    }
    if (dataOf(task.id).preview !== now) return; // another page opened meanwhile
    if (on) {
      now.pointing = true;
      now.nonce += 1;
      A.removePreviewPoint(task.id); // pins pointed at the page before it runs again are gone
    } else {
      now.pointing = false;
      frame.current?.contentWindow?.postMessage({ ducterPoint: true, t: "pointing", on: false }, previewOriginOf(now.base!));
    }
    A.changed();
  };
  const reload = () => {
    if (!p) return;
    if (p.pointing) A.removePreviewPoint(task.id);
    p.nonce += 1;
    A.changed();
  };
  return (
    <div class="wb-preview">
      <div class="wb-bar">
        {ports.length > 1 ? (
          <Select
            class="wb-pick"
            label={t("wb.preview.pages")}
            value={String(p?.port ?? "")}
            options={ports.map((x) => ({ v: String(x.port), label: x.title ? t("wb.preview.opt", x.title, x.port) : String(x.port) }))}
            onPick={(v) => void openPreview(task, Number(v))}
          />
        ) : (
          <div class="wb-where">
            <span class="nm">{cur?.title ?? `localhost:${cur?.port ?? ""}`}</span>
            <span class="dir">{t("wb.preview.on", where, cur?.port ?? 0)}</span>
          </div>
        )}
        <span class="grow" />
        <div class="seg sm" role="radiogroup" aria-label={t("wb.preview.width")}>
          {(["phone", "tablet", "fill"] as const).map((w) => (
            <button key={w} role="radio" aria-checked={p?.width === w} class={p?.width === w ? "on" : ""} onClick={() => p && ((p.width = w), A.changed())}>
              {t(`wb.preview.w.${w}`)}
            </button>
          ))}
        </div>
        {/* D706 (#294, Phase 2): one quiet 点选 / Point beside the width controls and Reload — the
            shared pressed state (D161), nothing else over the page. */}
        <Btn
          kind="text"
          size="sm"
          class="wb-point"
          label={t("app.point")}
          about={t("wb.preview.point.about")}
          pressed={!!p?.pointing}
          disabled={!p?.url || p.reach !== "yes"}
          onClick={() => void togglePoint()}
        />
        <button class="wb-icon" aria-label={t("wb.preview.reload")} title={t("wb.preview.reload")} disabled={!p?.url} onClick={reload}>
          <Reload />
        </button>
        <button class="wb-icon" aria-label={t("wb.preview.open")} title={t("wb.preview.open")} disabled={!p?.url || p.reach !== "yes"} onClick={() => p?.url && window.open(p.url, "_blank", "noopener")}>
          <Out />
        </button>
      </div>
      {!p || !p.reach ? (
        <p class="bench-note quiet">{t("task.loading")}</p>
      ) : p.reach === "no" ? (
        <div class="wb-far">
          <p class="bench-note">{t("wb.preview.far")}</p>
          <Btn kind="secondary" label={t("wb.preview.via")} onClick={() => viaBrowser(task, p.port)} />
        </div>
      ) : (
        <div class={`wb-stage w-${p.width}`}>
          <iframe
            ref={frame}
            key={`${p.port}:${p.nonce}`}
            class="wb-frame"
            title={cur?.title ?? `localhost:${p.port}`}
            src={p.url}
            style={WIDTHS[p.width] ? { width: `${WIDTHS[p.width]}px` } : undefined}
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads"
            referrerpolicy="no-referrer"
          />
        </div>
      )}
    </div>
  );
}

/** Where this device can't reach the page: Ducter's own browser on its computer opens it there. */
function viaBrowser(task: Task, port: number) {
  const device = placeOf(task).device;
  A.openLive("try", "localhost", liveSize(), true, device && device !== "local" ? device : undefined);
  const want = `http://localhost:${port}/`;
  const go = () => {
    if (A.live?.id && A.live.state === "open") return void A.liveInput({ kind: "go", url: want });
    if (A.live) setTimeout(go, 300);
  };
  setTimeout(go, 300);
}

// ---------- 浏览器 / Browser, 手机 / Phone: one screen frame ----------

/** One frame for every screen the task drives (Ducter's browser, a phone, a computer): who is driving, then the screen. */
export function Screen({ driver, where, head, children }: { driver: "agent" | "you" | "idle"; where?: ComponentChildren; head?: ComponentChildren; children: ComponentChildren }) {
  return (
    <div class={`screen drive-${driver}`}>
      <div class="screen-head">
        {head}
        {driver !== "idle" && (
          <span class={`driver ${driver}`} role="status">
            <span class="driver-mark" aria-hidden="true" />
            {driver === "agent" ? t("wb.browser.agent") : t("wb.browser.you")}
          </span>
        )}
        {where && <span class="screen-where">{where}</span>}
      </div>
      <div class="screen-body">{children}</div>
    </div>
  );
}

function BrowserPage({ task }: { task: Task }) {
  const lv = A.live;
  const mine = lv?.watch && lv.taskId === task.id;
  const br = browsing(task);
  if (!mine)
    return (
      <Screen driver="idle" where={br?.host}>
        <div class="screen-wait">
          <p class="bench-note">{t("wb.browser.idle")}</p>
          <Btn kind="secondary" label={t("wb.browser.watch")} onClick={() => A.watchLive(task.id, liveSize())} />
        </div>
      </Screen>
    );
  return (
    <Screen driver={lv!.turn === "you" ? "you" : "agent"}>
      <LiveView embedded />
    </Screen>
  );
}

// D244: two screens can stand side by side instead of a choice; kept on this device.
const BOTH = "both";
const BOTH_KEY = "ducter.bench.both";
const readBoth = () => {
  try {
    return localStorage.getItem(BOTH_KEY) === "1";
  } catch {
    return false;
  }
};
const keepBoth = (on: boolean) => {
  try {
    localStorage.setItem(BOTH_KEY, on ? "1" : "0");
  } catch {}
};

/** Ducter's phone while the task uses it, and the simulators that are its business (D220). With
 *  more than one, a choice of screens above; each screen in the same frame. */
function PhonePage({ task }: { task: Task }) {
  const d = dataOf(task.id);
  const P = screenFor("phone", task);
  const sims = d.sims ?? [];
  const keys = [...(P ? ["phone"] : []), ...sims.map((x) => x.udid)];
  const both = keys.length > 1 && readBoth();
  const on = both ? BOTH : d.screen && keys.includes(d.screen) ? d.screen : keys[0];
  if (!on) return null;
  const where = computerName(placeOf(task).device);
  const choose = (k: string) => {
    if (k === BOTH) keepBoth(true);
    else ((d.screen = k), keepBoth(false));
    A.changed();
  };
  const pick = keys.length > 1 && (
    <div class="seg sm screens" role="radiogroup" aria-label={t("wb.screens")}>
      {[...keys, BOTH].map((k) => (
        <button key={k} role="radio" aria-checked={k === on} class={k === on ? "on" : ""} onClick={() => choose(k)}>
          {k === BOTH ? t("wb.screens.both") : k === "phone" ? t("wb.phone.ducter") : sims.find((x) => x.udid === k)?.name}
        </button>
      ))}
    </div>
  );
  const active = tabOf(task) === "phone" && benchShown.taskId === task.id;
  const one = (k: string) => {
    const s = sims.find((x) => x.udid === k);
    if (s)
      return (
        <Screen key={k} driver="idle" where={<Facts items={[s.name, s.os, t("wb.sim.on", where)]} />}>
          <SimScreen task={task} sim={s} where={where} active={active} onSim={(n) => ((d.sims = sims.map((x) => (x.udid === n.udid ? n : x))), A.changed())} />
        </Screen>
      );
    const Phone = P!;
    return (
      <Screen key={k} driver="agent" where={t("wb.phone.ducter")}>
        <Phone task={task} active={active} />
      </Screen>
    );
  };
  if (both)
    return (
      <div class="screens-both">
        {pick}
        <div class="both-row">{keys.map((k) => one(k))}</div>
      </div>
    );
  const sim = sims.find((x) => x.udid === on);
  if (sim)
    return (
      <Screen driver="idle" where={<Facts items={[sim.name, sim.os, t("wb.sim.on", where)]} />} head={pick}>
        <SimScreen task={task} sim={sim} where={where} active={tabOf(task) === "phone" && benchShown.taskId === task.id} onSim={(s) => ((d.sims = sims.map((x) => (x.udid === s.udid ? s : x))), A.changed())} />
      </Screen>
    );
  const Phone = P!;
  return (
    <Screen driver={driverFor("phone", task)} head={pick}>
      <Phone task={task} active={tabOf(task) === "phone" && benchShown.taskId === task.id} />
    </Screen>
  );
}

// ---------- 成果 / Results ----------

function MadePage({ task }: { task: Task }) {
  const m = made(task);
  return (
    <div class="wb-made">
      {m.media.length > 0 && (
        <section>
          <h3 class="wb-h">{t("wb.made.pictures")}</h3>
          <MediaBlock media={m.media} side="task" ctx={{ kind: "task", taskId: task.id }} />
        </section>
      )}
      {m.links.length > 0 && (
        <section>
          <h3 class="wb-h">{t("wb.made.links")}</h3>
          <ul class="wb-list">
            {m.links.map((e) => (
              <li key={e.ref}>
                <button
                  class="wb-row"
                  onClick={() => (/^https?:\/\//.test(e.ref) ? window.open(e.ref, "_blank", "noopener") : hasFiles(task) ? openInFiles(task, e.ref.replace(/^\.?\//, "")) : undefined)}
                >
                  {/^https?:\/\//.test(e.ref) ? <Out /> : <FileMark />}
                  <span class="wb-path">
                    <span class="nm">{e.label || e.ref}</span>
                    {e.label && <span class="dir">{e.ref}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
