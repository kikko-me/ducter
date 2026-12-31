// D966 (d), D1154: the sidebar of 任务 / Tasks on the web, the person's own map: the same beside All
// tasks, beside a task and beside a group's layout, and on every device: Find, what needs you, 全部任务 /
// All tasks and Auto, then 置顶 / Pinned (a pinned group with its tasks under it), 进行中, 最近, the
// groups and each project as an automatic group. Opening anything changes only which row is lit. The
// parts come from sidebar-model.ts; the Mac draws the same (apps/desktop/internal/views/sidebar.go).
// design/on-hand.md "One place, laid out by the person".
import { leftOf } from "./work-list.tsx";
import { coveredUp } from "./wide.ts";
import { Fragment, type ComponentChildren } from "preact";
import { createPortal } from "preact/compat";
import { useEffect, useRef } from "preact/hooks";
import { cutAtWord, keepBeat, type SidebarFrame, type SidebarRef, type SidebarView, type TaskGroupView } from "@ducter/protocol";
import { A, routeHash } from "./app.ts";
import { isGoing, StandItems, WorkItems } from "./going.tsx";
import { Btn, Chev, CrossMark, Field, FindOpener, IconBtn, MoreButton, OnHandMark, PlusMark, SidebarHead, SidebarPlace, SidebarRow, SidebarSub } from "./controls.tsx";
import { Menu, MenuHead, MenuItem, MenuSep } from "./menu.tsx";
import { attention, finished, title, type Task } from "./store.ts";
import { nameOf, nameWords } from "./task-name.tsx";
import { shortTitle } from "./transcript.tsx";
import { AutoPlaceMark, K, KeepMark, keepBeatWords, openKeep, prefetchKeep, runOf, runWords } from "./keep.tsx";
import { wantAsk } from "./ask-run.ts";
import { atHandCount, autosAtWork, COMPUTERS, doorItems, goAllTasks, L, lensGroups, lensName, lensOf, ongoingCount, onTheWay, OTHER, projectStart, readLens, setLens, staysInSight, waitsForYou, workSeen, soon } from "./onhand.tsx";
import { openPast } from "./past.tsx";
import { openDid } from "./did.tsx";
import { PartnerMark } from "./partners.tsx";
import { RowMark, TaskMark } from "./row.tsx";
import { rowSays, rowTip, signOf, type RowSign } from "./row-says.ts";
import { canBeside, carryRow, CarryGhost, deskNow, dropRow, groupOrder, moveInGroup, openGroup, takeOut } from "./desk.tsx";
import { SidebarApps } from "./apps-shelf.tsx";
import { keyHint } from "./keys-label.ts";
import { roundIds, SB_FROM, sbHeads, sbKey, sbRaised, sbRowKey, sbShown, sidebarParts, type SbItem, type SbPart, sbStepped, takenAlong } from "./sidebar-model.ts";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

const HIDDEN = "ducter.sidebar.hidden";
function readHidden(): boolean {
  try {
    return localStorage.getItem(HIDDEN) === "1";
  } catch {
    return false;
  }
}

/** What this device holds while the sidebar is drawn. */
export const SB = {
  /** Parts whose finished rows beyond five are open. */
  more: new Set<string>(),
  /** The part a new to-do is being written in ("" none), and its words. */
  todoAdd: "",
  todoDraft: "",
  /** The to-do edited in place, and its words. */
  todoEdit: "",
  editDraft: "",
  /** A group named in place (just made, or 重命名), and its words. */
  rename: "",
  renameDraft: "",
  /** D1023: the task renamed in place, and its new name. */
  taskName: "",
  taskNameDraft: "",
  /** A task just put in a new group: that group opens its name once it arrives. */
  nameNext: "",
  /** ⌃⌘S: folded on this device (kept); shown: beside an open workbench that would take its place. */
  hidden: readHidden(),
  shown: false,
  /** An open workbench takes its place at this width (main.tsx). */
  tight: false,
  /** The menu open: its row or head, where the pointer was (or its ⋯). */
  menu: null as null | { key: string; x: number; y: number },
  /** The row being dragged. */
  drag: null as null | Drag,
  /** A drag just ended: the click that follows it opens nothing. */
  dropped: 0,
};
type Drag = { key: string; it: SbItem; x0: number; y0: number; dy: number; far: number; on: boolean; /** Past the sidebar, over what is open. */ over: boolean; slots: Slot[]; from: DOMRect };
type Slot = { key: string; part: string; head: boolean; it?: SbItem; r: DOMRect };

const TIP = "ducter.sidebar.tip";
/** A partner's filing says its one line for this long (D966 (3)). */
const FILED_MS = 12 * 3600_000;

export const sidebarView = (): SidebarView => A.S.onHand?.sidebar ?? { pins: [], order: {}, folded: [], todos: [] };
/** Whether a part is folded: as the person just asked, until the home's sidebar says the same. */
const foldedOf = (key: string) => {
  const home = sidebarView().folded.includes(key);
  const want = A.sbFold.get(key);
  if (want === undefined) return home;
  if (want === home) A.sbFold.delete(key);
  return want;
};
const send = (f: Omit<SidebarFrame, "t">) => A.send({ t: "sidebar", ...f } as SidebarFrame);
const pinned = (kind: string, id: string) => sidebarView().pins.some((p) => p.kind === kind && p.id === id);
const todayStart = () => new Date(new Date().setHours(0, 0, 0, 0)).getTime();
const atOf = (x: Task) => Date.parse(x.card?.updatedAt ?? "") || 0;

/** The board laid into the sidebar's parts, as this device has it now. */
export function currentParts(): SbPart[] {
  const b = A.S.board();
  const tasks = b.lanes.slice(0, 4).flat();
  const keeps = A.S.onHand?.keeps ?? [];
  const opened = A.route.name === "task" ? A.route.id : "";
  // D966 (1): an Auto's rounds are never rows; one that waits for the person, or the round opened now, stays.
  const rounds = roundIds(keeps);
  const hidden = new Set(tasks.filter((x) => x.id !== opened && rounds.has(x.id) && !waitsForYou(x)).map((x) => x.id));
  const projects = lensGroups()
    .filter((g) => g.key !== OTHER && g.key !== COMPUTERS)
    .map((g) => ({ key: g.key, name: g.name, tasks: g.tasks }));
  return sidebarParts({
    tasks,
    task: (id) => A.S.tasks.get(id),
    groups: A.S.onHand?.groups ?? [],
    away: new Set([...(A.S.onHand?.away ?? []), ...A.S.awayNow]),
    projects,
    projectOf: (x) => {
      const k = lensOf(x);
      return k === OTHER || k === COMPUTERS ? "" : k;
    },
    keeps,
    sv: sidebarView(),
    hidden,
    autos: autosAtWork("", b.lanes),
    finished: (x) => finished(x) && !waitsForYou(x) && !onTheWay(x), // D1099
    onWay: onTheWay,
    going: isGoing,
    began: (x) => Date.parse(x.card?.openedAt ?? "") || 0,
    at: atOf,
    today: todayStart(),
    ...((x) => (x && (x.card || x.open) ? { opened: x } : {}))(A.S.tasks.get(opened)),
    names: { inprogress: t("sidebar.way"), pinned: t("sidebar.pinned"), recent: t("sidebar.recent") },
    orderOf: groupOrder,
    folded: foldedOf,
  });
}

/** The tasks in the sidebar's order, for ⌘⇧] ⌘⇧[ beside an opened task. */
export function sidebarOrder(parts = currentParts()): string[] {
  const out: string[] = [];
  for (const p of parts) for (const r of p.rows) if (r.task && !out.includes(r.task.id)) out.push(r.task.id);
  return out;
}

A.taskOrder = () => sidebarOrder();

// ---------- what a row says ----------

/** A row's title, right-hand words and second line. A task's are rowSays' (D1152): a second line only for
 *  what asks or why it stopped. */
export function rowWords(it: SbItem): { title: string; full: string; right: string; second: string; role?: string; tone?: "needs" | "failed"; partner?: string } {
  if (it.task) {
    const s = rowSays(it.task, { room: "sidebar" });
    return { title: shortTitle(s.title), role: s.role, full: rowTip(s), right: it.task.card?.list && leftOf(it.task.card.list) && !it.task.card.list.given ? t("pieces.left", leftOf(it.task.card.list)) : s.time, second: s.sentence, tone: s.ink === "needs" || s.ink === "failed" ? s.ink : undefined, partner: s.partner };
  }
  if (it.keep) {
    const k = it.keep;
    if (it.round) {
      const s = rowSays(it.round, { room: "sidebar" });
      return { title: k.title, full: k.title, role: s.role, right: s.time, second: "" };
    }
    // D988 (amends D966 (5) for an Auto, as the Mac's row): a round at work says where it stands on
    // the right (正在做, 在等, 这一轮没响应) and what it is doing now on its second line; an ask wins.
    const run = runOf(k)?.run;
    const right = run ? (run.state === "away" ? t("keep.beat.awayShort") : runWords(run).text) : keepBeat(k) === "next" ? soon(k.nextAt!) : keepBeatWords(k); // D1152: the time alone, the title gets the room
    return { title: k.title, full: k.title, right, second: k.asks ? t("keep.asks", k.asks) : (run?.now ?? ""), tone: k.asks ? "needs" : undefined };
  }
  if (it.todo) return { title: it.todo.text, full: it.todo.text, right: "", second: "" };
  if (it.group) return { title: it.group.name, full: it.group.name, right: "", second: "" };
  if (it.proj) return { title: it.proj.name, full: it.proj.name, right: it.proj.tasks.length ? String(it.proj.tasks.length) : "", second: "" };
  return { title: "", full: "", right: "", second: "" };
}

// ---------- the marks, drawn on the ground ----------

/** A to-do's mark: a dashed ring, nothing in it yet; checked, the quiet tick. */
const TodoRing = ({ done }: { done: boolean }) =>
  done ? (
    <RowMark k="done" />
  ) : (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
      <circle cx="10" cy="10" r="6.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2.6 1.55" />
    </svg>
  );

/** A project's mark: a drawn repository (a book with its ribbon). */
const RepoMark = () => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="var(--ink-soft)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">
    <path d="M5 4.5h9.5v11H6.6A1.6 1.6 0 0 1 5 13.9z" />
    <path d="M5 13.9a1.6 1.6 0 0 1 1.6-1.6h7.9M8.5 15.5v2l1.2-.9 1.2.9v-2" />
  </svg>
);

/** A group: two columns, as it opens. */
const GroupMark = () => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="var(--ink-soft)" stroke-width="1.6" stroke-linejoin="round">
    <rect x="3.2" y="4.2" width="13.6" height="11.6" rx="2.4" />
    <path d="M10 4.2v11.6" />
  </svg>
);

const URGENT: RowSign[] = ["needs", "failed", "stopped", "working", "going", "waiting", "rounds", "new", "done"];
/** A folded group wears the mark of its most urgent task; an open one is its two columns, since each
 *  task under it has its own. The pointer over it finds the chevron that folds it. */
function GroupRowMark({ it }: { it: SbItem }) {
  const first = it.open ? undefined : it.group!.members.flatMap((m) => ("taskId" in m ? [A.S.tasks.get(m.taskId)] : [])).filter((x): x is Task => !!x).sort((a, b) => URGENT.indexOf(signOf(a)) - URGENT.indexOf(signOf(b)))[0];
  return (
    <>
      <span class="sb-gm">{first ? <TaskMark x={first} /> : <GroupMark />}</span>
      <span class="sb-gc">
        <Chev open={!!it.open} />
      </span>
    </>
  );
}

function ItemMark({ it }: { it: SbItem }) {
  if (it.group) return <GroupRowMark it={it} />;
  if (it.round) return <TaskMark x={it.round} />;
  if (it.keep) return <KeepMark life={it.keep.life} size={20} />;
  if (it.todo) return <TodoRing done={it.done} />;
  if (it.proj) return <RepoMark />;
  return <TaskMark x={it.task!} />;
}

// ---------- doing things ----------

/** Pin or unpin; the first pin on this device says its one line, once. */
export function pin(ref: SidebarRef, on: boolean) {
  send({ op: on ? "pin" : "unpin", ref });
  if (!on) return;
  try {
    if (localStorage.getItem(TIP)) return;
    localStorage.setItem(TIP, "1");
  } catch {}
  A.toast(t("sidebar.pin.first"), undefined, 4000);
}

/** The group a task is in ("" none). */
export function groupOfTask(id: string): string {
  return (A.S.onHand?.groups ?? []).find((g) => g.members.some((m) => "taskId" in m && m.taskId === id))?.id ?? "";
}

/** The person's group from rows; its name opens in place with the guess (⏎ keeps it, Esc too). */
export function newGroup(ids: string[], name: string) {
  A.send({ t: "task_group", op: "make", taskIds: ids, name: cutAtWord(name, 40) });
  if (ids[0]) SB.nameNext = ids[0];
  A.changed();
}

/** 删除分组（任务都留着） / Delete group (D1023): its tasks go back where they were, 撤销 / Undo for 8 s. */
function ungroup(g: TaskGroupView) {
  A.send({ t: "task_group", op: "dissolve", groupId: g.id });
  const ids = g.members.flatMap((m) => ("taskId" in m ? [m.taskId] : []));
  A.toast(t("sidebar.group.deleted", g.name), { label: t("sidebar.undo"), run: () => A.send({ t: "task_group", op: "make", name: g.name, taskIds: ids, persona: g.persona }) }, 8000);
}

const lensOnFor = (p: Pick<SbPart, "group" | "proj">) => A.route.name === "onhand" && !K.open && (p.group ? L.group === p.group.id : !!p.proj && !L.group && readLens() === p.proj.key);

/** A group's or project's head narrows the board (a second press lets go). */
function narrow(p: Pick<SbPart, "group" | "proj">) {
  const on = lensOnFor(p);
  L.group = "";
  setLens("");
  if (!on) {
    if (p.group) L.group = p.group.id;
    else if (p.proj) setLens(p.proj.key);
  }
  if (K.open) K.open = "";
  if (A.route.name !== "onhand" || !A.route.full) A.go({ name: "onhand", full: true });
  else A.changed();
}

/** What a row's press opens (D542, D1154): its task, always, in its group's layout if it has one; its Auto's
 *  page, a to-do's words, a group's layout, a project's board. */
export function openItem(it: SbItem, beside = false) {
  if (Date.now() - SB.dropped < 300) return;
  if (it.task) {
    if (beside && canBeside()) return void A.openBeside!(it.task.id);
    // Already open, with a helper agent's own conversation over it: the press is back to the task.
    if (A.agentView?.taskId === it.task.id) A.closeAgent();
    return void A.go({ name: "task", id: it.task.id, full: true });
  }
  if (it.keep) {
    if (A.route.name !== "onhand" || !A.route.full) A.go({ name: "onhand", full: true });
    return void openKeep(it.keep.id);
  }
  if (it.todo) return void ((SB.todoEdit = it.todo.id), (SB.editDraft = it.todo.text), A.changed());
  if (it.group && openGroup(it.group)) return;
  if (it.group || it.proj) narrow(it);
}

/** ⌃1–⌃9 (Alt off a Mac): the first to ninth pinned thing, from anywhere. */
A.openNth = (n) => {
  const it = currentParts().find((p) => p.key === "pinned")?.rows.filter((r) => !r.sub)[n - 1];
  if (it) openItem(it);
  return !!it;
};

const fold = (key: string) => {
  const on = !foldedOf(key);
  A.sbFold.set(key, on);
  send({ op: on ? "fold" : "unfold", section: key as never });
  A.changed();
};

type Stop = { key: string; taskId?: string; decisionId?: string; keepId?: string };
/** The stops of ⌘J, in the count's order: each task that asks, also inside a group (one item of the
 *  count), and each question of no task. */
export function needsStops(): Stop[] {
  return doorItems("", true).flatMap((i): Stop[] => {
    const ids = i.groupId
      ? (A.S.onHand?.groups?.find((g) => g.id === i.groupId)?.members ?? []).flatMap((m) => ("taskId" in m && A.S.tasks.has(m.taskId) && waitsForYou(A.S.tasks.get(m.taskId)!) ? [m.taskId] : []))
      : i.taskId && A.S.tasks.has(i.taskId)
        ? [i.taskId]
        : [];
    if (i.groupId || i.taskId) return ids.map((id) => ({ key: `t:${id}`, taskId: id }));
    const d = i.decisionId ?? i.askId;
    const k = i.keepId ?? i.keepOf;
    return [{ key: i.key, ...(d ? { decisionId: d } : {}), ...(k ? { keepId: k } : {}) }];
  });
}
const askOf = (s: Stop) => (s.taskId ? A.S.pendingDecision(s.taskId) : s.decisionId ? A.S.decisions.get(s.decisionId) : undefined);
let lastStop = "";

/** ⌘J: the next thing that needs the person after the one open, the keyboard on its question (D1276, ask-run.ts).
 *  One just answered is passed over, though the home has yet to say so; with nothing left it stays where it is. */
export function nextNeeds() {
  const all = needsStops();
  const cur = A.route.name === "task" ? `t:${A.route.id}` : lastStop;
  const at = all.findIndex((s) => s.key === cur);
  const it = [...all.slice(at + 1), ...all.slice(0, at + 1)].find((s) => {
    const d = askOf(s);
    return !d?.pending && !d?.resolved;
  });
  if (!it) return;
  lastStop = it.key;
  const d = askOf(it)?.decisionId;
  wantAsk(d ?? "");
  if (it.taskId) return void (A.route.name === "task" && A.route.id === it.taskId ? A.changed() : A.go({ name: "task", id: it.taskId, full: true }));
  if (it.keepId) {
    A.go({ name: "onhand", full: true });
    return openKeep(it.keepId);
  }
  if (!d) return A.go({ name: "onhand", full: true }); // another partner's: its row stands on Tasks
  A.flash = d;
  A.go({ name: "conv" });
}
A.nextNeeds = nextNeeds;

function todoMove(id: string, part: string) {
  send({ op: "todo_move", todoId: id, ...(part.startsWith("group:") ? { groupId: part.slice(6) } : part.startsWith("project:") ? { projectKey: part.slice(8) } : {}) });
}

/** ⌥↑ ⌥↓: a row one place up or down in its part. */
function step(parts: SbPart[], it: SbItem, by: number) {
  const p = parts.find((x) => x.key === it.part);
  if (!p) return;
  const rows = sbStepped(p.rows.filter((r) => !r.sub && (!r.done || p.key === "pinned")), (r) => sbKey(r) === sbKey(it), by);
  if (!rows) return;
  if (p.key === "pinned") send({ op: "pins", refs: rows.map((r) => ({ kind: r.kind as SidebarRef["kind"], id: r.id })) });
  else send({ op: "order", section: p.key, ids: rows.map((r) => r.id) });
}

/** The row the keys act on: the focused row's, else the opened task's. */
function current(parts: SbPart[]): SbItem | undefined {
  const el = document.activeElement?.closest?.("[data-sb]") as HTMLElement | null;
  const want = el?.dataset.sb ?? (A.route.name === "task" ? `task:${A.route.id}` : "");
  for (const p of parts) for (const r of p.rows) if (sbKey(r) === want) return r;
  return undefined;
}

const typing = () => {
  const el = document.activeElement as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
};

/** D966 (7): ⌃⌘S shows or hides the sidebar; ⌘J the next that needs you; ⇧P pin, ⇧G group, ⇧T
 *  to-do; in the sidebar ↑↓ / j k walk the rows, → ← fold, ⌥↑ ⌥↓ move. Installed once (main.tsx). */
export function sidebarKey(e: KeyboardEvent) {
  if (e.defaultPrevented || coveredUp()) return;
  const r = A.route;
  const there = r.name === "onhand" || r.name === "task";
  if (!there || !r.full) return;
  if (e.ctrlKey && e.metaKey && !e.shiftKey && !e.altKey && e.code === "KeyS") {
    e.preventDefault();
    toggleSidebar();
    return;
  }
  if (SB.drag && e.key === "Escape") {
    e.preventDefault();
    endDrag(false);
    return;
  }
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.code === "KeyJ") {
    e.preventDefault();
    nextNeeds();
    return;
  }
  if (typing() || e.metaKey || e.ctrlKey) return;
  const parts = currentParts();
  const cur = current(parts);
  if (e.shiftKey && !e.altKey && e.code === "KeyT") {
    e.preventDefault();
    SB.todoAdd = cur && (cur.part.startsWith("group:") || cur.part.startsWith("project:")) ? cur.part : "recent";
    SB.todoDraft = "";
    A.changed();
    return;
  }
  if (cur && e.shiftKey && !e.altKey && e.code === "KeyP" && !cur.todo) {
    e.preventDefault();
    pin({ kind: cur.kind as SidebarRef["kind"], id: cur.id }, !pinned(cur.kind, cur.id));
    return;
  }
  if (cur?.task && e.shiftKey && !e.altKey && e.code === "KeyG") {
    e.preventDefault();
    if (!groupOfTask(cur.task.id)) newGroup([cur.task.id], shortTitle(nameOf(cur.task)));
    return;
  }
  const inSb = !!(document.activeElement as HTMLElement | null)?.closest?.(".sb");
  if (!inSb) return;
  if (cur && e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
    e.preventDefault();
    step(parts, cur, e.key === "ArrowUp" ? -1 : 1);
    return;
  }
  const dir = e.key === "ArrowDown" || e.key === "j" ? 1 : e.key === "ArrowUp" || e.key === "k" ? -1 : 0;
  if (dir && !e.altKey) {
    const all = [...document.querySelectorAll<HTMLElement>(".sb .sb-main, .sb .sb-chev")];
    const i = all.indexOf(document.activeElement as HTMLElement);
    const next = all[Math.max(0, Math.min(all.length - 1, i + dir))];
    if (next) (e.preventDefault(), next.focus());
    return;
  }
  const chev = (document.activeElement as HTMLElement | null)?.closest?.(".sb-head")?.querySelector<HTMLElement>(".sb-chev");
  if (chev && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
    const open = chev.getAttribute("aria-expanded") === "true";
    if ((e.key === "ArrowLeft") === open) (e.preventDefault(), chev.click());
  }
}

/** ⌃⌘S, and the bar's button once it is folded: hide or show the sidebar, kept on this device. */
export function toggleSidebar() {
  if (SB.tight) SB.shown = !SB.shown;
  else {
    SB.hidden = !SB.hidden;
    try {
      SB.hidden ? localStorage.setItem(HIDDEN, "1") : localStorage.removeItem(HIDDEN);
    } catch {}
  }
  A.changed();
}

/** Whether it stands, the same beside All tasks and beside whatever is open; an open workbench takes its
 *  place where there is no room for both. */
export const sidebarStands = () => (SB.tight ? SB.shown : !SB.hidden);

// ---------- the drag ----------

function startDrag(e: PointerEvent, it: SbItem) {
  if (e.button !== 0 || e.pointerType === "touch") return;
  if ((e.target as Element).closest(".sb-more, .sb-check")) return;
  const row = (e.currentTarget as HTMLElement).closest(".sb-row") as HTMLElement | null;
  if (!row) return;
  const d: Drag = { key: sbKey(it), it, x0: e.clientX, y0: e.clientY, dy: 0, far: 0, on: false, over: false, slots: [], from: row.getBoundingClientRect() };
  SB.drag = d;
  const move = (ev: PointerEvent) => {
    if (SB.drag !== d) return done();
    d.dy = ev.clientY - d.y0;
    d.far = Math.max(d.far, Math.abs(d.dy) + Math.abs(ev.clientX - d.x0));
    if (!d.on && d.far < 6) return;
    if (!d.on) {
      d.on = true;
      d.slots = [...document.querySelectorAll<HTMLElement>(".sb [data-sb], .sb [data-sbpart]")].map((el) => {
        const key = el.dataset.sb ?? "";
        const part = el.dataset.sbpart ?? el.closest<HTMLElement>("[data-part]")?.dataset.part ?? "";
        return { key, part, head: !!el.dataset.sbpart, it: key ? findItem(key, part) : undefined, r: el.getBoundingClientRect() };
      });
    }
    // Over what is open on the right: it goes there, and the list stays as it is.
    d.over = !!it.task && carryRow(it.task.id, ev.clientX, ev.clientY);
    if (d.over) return void A.changed();
    // Past the list's edge it scrolls.
    const list = row.closest(".sb-list") as HTMLElement | null;
    if (list) {
      const b = list.getBoundingClientRect();
      if (ev.clientY < b.top + 24) list.scrollTop -= 8;
      else if (ev.clientY > b.bottom - 24) list.scrollTop += 8;
    }
    A.changed();
  };
  const up = () => {
    done();
    endDrag(true);
  };
  const off = () => (done(), endDrag(false));
  const done = () => {
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", up);
    removeEventListener("pointercancel", off);
  };
  addEventListener("pointermove", move);
  addEventListener("pointerup", up);
  addEventListener("pointercancel", off);
}

let partsNow: SbPart[] = [];
const findItem = (key: string, part: string) => partsNow.flatMap((p) => p.rows).find((r) => r.part === part && sbKey(r) === key);

/** The slot under the dragged row's middle. */
function target(d: Drag): Slot | undefined {
  if (d.over) return undefined;
  const y = d.from.top + d.from.height / 2 + d.dy;
  // A group or a project moves whole among the pinned: over another group's tasks it is over that group.
  if (d.it.group || d.it.proj) return d.slots.filter((s) => !s.head && s.part === "pinned" && y >= s.r.top).at(-1) ?? d.slots.find((s) => !s.head && s.part === "pinned");
  return d.slots.find((s) => s.key !== d.key && y >= s.r.top && y < s.r.bottom);
}
/** In the middle half of the target row (onto it), not at its edge (between). */
const onto = (d: Drag, s: Slot) => {
  const y = d.from.top + d.from.height / 2 + d.dy;
  const q = s.r.height / 4;
  return y >= s.r.top + q && y < s.r.bottom - q;
};

function endDrag(drop: boolean) {
  const d = SB.drag;
  SB.drag = null;
  // A hand that only shook as it pressed still pressed the row (D1154: a pinned task sometimes did nothing).
  const carried = !!d?.on && d.far >= 12;
  if (carried) SB.dropped = Date.now();
  if (dropRow(drop && carried)) return A.changed();
  if (d && carried && drop) {
    const s = target(d);
    if (s) dropAt(d, s);
  }
  A.changed();
}

function dropAt(d: Drag, s: Slot) {
  const it = d.it;
  const ids = takenAlong(it, d.slots.flatMap((x) => x.it ?? []));
  if (it.group || it.proj) return void (it.part === "pinned" && s.key !== d.key && reorder(d, s));
  if (it.sub && it.task && !(s.part.startsWith("group:") || (s.it?.group && onto(d, s)))) {
    // Out of its group, onto the pinned or back among the rest.
    takeOut(it.task.id);
    if (s.part === "pinned") pin({ kind: "task", id: it.task.id }, true);
    return;
  }
  if (it.sub && it.task && s.part === it.part) return void (s.it?.task && moveInGroup(it.task.id, s.it.task.id, d.from.top + d.from.height / 2 + d.dy >= s.r.top + s.r.height / 2));
  const ref = { kind: it.kind as SidebarRef["kind"], id: it.id };
  if (s.part === "pinned" && (s.head || it.part !== "pinned") && !(it.task && s.it?.group && onto(d, s))) {
    if (!it.todo) pin(ref, true);
    return;
  }
  // D1092: onto a pinned group's row: it joins that group.
  if (it.task && s.it?.group && onto(d, s)) return void A.send({ t: "task_group", op: "add", groupId: s.it.group.id, taskIds: ids });
  if (s.head && s.part.startsWith("group:") && it.task) return void A.send({ t: "task_group", op: "add", groupId: s.part.slice(6), taskIds: ids });
  if (s.head && it.todo) return void todoMove(it.todo.id, s.part);
  if (s.head) return; // a part that takes no row by a drag (a project, Auto): it springs back
  if (s.it?.keep || it.keep) return; // an Auto takes no drop
  if (it.task && s.it?.task && onto(d, s) && s.part !== "pinned") {
    if (ids.includes(s.it.task.id)) return; // onto its own review
    const g = groupOfTask(s.it.task.id);
    if (g) {
      if (g !== groupOfTask(it.task.id)) A.send({ t: "task_group", op: "add", groupId: g, taskIds: ids });
      return;
    }
    return newGroup([s.it.task.id, ...ids], shortTitle(nameOf(s.it.task)));
  }
  if (s.part === "inprogress" || s.part === "needs") return; // its order is when each was opened
  if (s.part === it.part) return reorder(d, s);
  if (it.todo) return todoMove(it.todo.id, s.part);
  if (it.task && s.part.startsWith("group:")) return void A.send({ t: "task_group", op: "add", groupId: s.part.slice(6), taskIds: ids });
  if (it.task && s.part === "recent" && it.part.startsWith("group:")) for (const member of ids) A.send({ t: "task_group", op: "remove", groupId: it.part.slice(6), member });
}

/** The part's new order: the dragged row before the target, or after it past its middle. */
function reorder(d: Drag, s: Slot) {
  const y = d.from.top + d.from.height / 2 + d.dy;
  const rows = d.slots.filter((x) => !x.head && x.part === s.part && x.key !== d.key && x.it && !(x.it.done && s.part !== "pinned"));
  const out: SbItem[] = [];
  for (const x of rows) {
    const after = y >= x.r.top + x.r.height / 2;
    if (x.key === s.key && !after) out.push(d.it);
    out.push(x.it!);
    if (x.key === s.key && after) out.push(d.it);
  }
  if (!out.includes(d.it)) out.push(d.it);
  if (s.part === "pinned") send({ op: "pins", refs: out.map((r) => ({ kind: r.kind as SidebarRef["kind"], id: r.id })) });
  else send({ op: "order", section: s.part, ids: out.map((r) => r.id) });
}

// ---------- the menus ----------

function RowMenu({ it, close }: { it: SbItem; close: () => void }) {
  const go = (f: () => void) => () => (close(), f());
  const ref = { kind: it.kind as SidebarRef["kind"], id: it.id };
  const pinOn = pinned(it.kind, it.id);
  const groups = (A.S.onHand?.groups ?? []).filter((g) => !A.S.awayNow.has(g.id) && !(A.S.onHand?.away ?? []).includes(g.id));
  const inG = it.task ? groupOfTask(it.task.id) : "";
  return (
    <>
      {!it.todo && (
        <MenuItem keys="⇧P" onClick={go(() => pin(ref, !pinOn))}>
          {t(pinOn ? "sidebar.unpin" : "sidebar.pin")}
        </MenuItem>
      )}
      {it.group && <GroupItems g={it.group} close={close} />}
      {it.task && (
        <>
          {canBeside() && !deskNow()?.cols.some((c) => c.includes(it.task!.id)) && <MenuItem onClick={go(() => A.openBeside!(it.task!.id))}>{t("desk.beside")}</MenuItem>}
          <StandItems task={it.task} close={close} pin={false} />
          <MenuSep />
          <MenuHead>{t("sidebar.group.put")}</MenuHead>
          <MenuItem keys="⇧G" onClick={go(() => newGroup([it.task!.id], shortTitle(nameOf(it.task!))))}>
            {t("sidebar.group.new")}
          </MenuItem>
          {groups
            .filter((g) => g.id !== inG)
            .map((g) => (
              <MenuItem key={g.id} onClick={go(() => A.send({ t: "task_group", op: "add", groupId: g.id, taskIds: [it.task!.id] }))}>
                {g.name}
              </MenuItem>
            ))}
          {inG && <MenuItem onClick={go(() => takeOut(it.task!.id))}>{t("focus.out")}</MenuItem>}
          <MenuSep />
          <WorkItems task={it.task} close={close} rename={() => ((SB.taskName = it.task!.id), (SB.taskNameDraft = nameOf(it.task!)), A.changed())} />
          {/* D966: 放下 / Put down from any state it still runs or waits in; the toast undoes it. */}
          {!finished(it.task) && !["dropped", "superseded", "done"].includes(attention(it.task)) && (
            <>
              <MenuSep />
              <MenuItem danger onClick={go(() => A.drop(it.task!.id))}>
                {t("task.action.drop")}
              </MenuItem>
            </>
          )}
        </>
      )}
      {it.todo && (
        <>
          <MenuItem onClick={go(() => send({ op: "todo_hand", todoId: it.todo!.id }))}>{t("sidebar.todo.hand", A.S.personaName)}</MenuItem>
          <MenuItem onClick={go(() => send({ op: it.todo!.doneAt ? "todo_uncheck" : "todo_check", todoId: it.todo!.id }))}>{t(it.todo.doneAt ? "sidebar.todo.uncheck" : "sidebar.todo.check")}</MenuItem>
          <MenuItem onClick={go(() => ((SB.todoEdit = it.todo!.id), (SB.editDraft = it.todo!.text), A.changed()))}>{t("sidebar.todo.edit")}</MenuItem>
          <MenuSep />
          <MenuItem danger onClick={go(() => send({ op: "todo_remove", todoId: it.todo!.id }))}>
            {t("away.remove")}
          </MenuItem>
        </>
      )}
    </>
  );
}

/** What a group's ⋯ holds, on its head and on its pinned row alike. */
function GroupItems({ g, close }: { g: TaskGroupView; close: () => void }) {
  const go = (f: () => void) => () => (close(), f());
  const key = `group:${g.id}`;
  return (
    <>
      <MenuItem onClick={go(() => fold(key))}>{t(foldedOf(key) ? "onhand.fold.open" : "onhand.fold.close")}</MenuItem>
      <MenuItem keys="⇧T" onClick={go(() => addTodo(key))}>
        {t("sidebar.todo.add")}
      </MenuItem>
      <MenuItem onClick={go(() => (lensOnFor({ group: g }) ? undefined : narrow({ group: g })))}>{t("desk.inall")}</MenuItem>
      <MenuItem onClick={go(() => ((SB.rename = g.id), (SB.renameDraft = g.name), A.changed()))}>{t("group.rename")}</MenuItem>
      <MenuSep />
      <MenuItem danger onClick={go(() => ungroup(g))}>
        {t("group.ungroup")}
      </MenuItem>
    </>
  );
}

function HeadMenu({ p, close }: { p: SbPart; close: () => void }) {
  const go = (f: () => void) => () => (close(), f());
  const ref: SidebarRef | undefined = p.group ? { kind: "group", id: p.group.id } : p.proj ? { kind: "project", id: p.proj.key } : undefined;
  const on = ref ? pinned(ref.kind, ref.id) : false;
  return (
    <>
      {ref && <MenuItem onClick={go(() => pin(ref, !on))}>{t(on ? "sidebar.unpin" : "sidebar.pin")}</MenuItem>}
      {p.group ? (
        <GroupItems g={p.group} close={close} />
      ) : (
        <MenuItem keys="⇧T" onClick={go(() => addTodo(p.key))}>
          {t("sidebar.todo.add")}
        </MenuItem>
      )}
    </>
  );
}

/** The one menu open, where the pointer was or under its ⋯. */
function OpenMenu({ parts }: { parts: SbPart[] }) {
  const m = SB.menu;
  if (!m) return null;
  const close = () => ((SB.menu = null), A.changed());
  let body: ComponentChildren = null;
  if (m.key.startsWith("part:")) {
    const p = parts.find((x) => x.key === m.key.slice(5));
    if (p) body = <HeadMenu p={p} close={close} />;
  } else {
    const it = parts.flatMap((p) => p.rows).find((r) => sbKey(r) === m.key);
    if (it) body = <RowMenu it={it} close={close} />;
  }
  if (!body) return null;
  return createPortal(
    <Menu class="pmenu sb-menu" label={t("sidebar")} onClose={close} style={{ position: "fixed", left: `${Math.min(m.x, innerWidth - 300)}px`, top: `${Math.max(12, Math.min(m.y, innerHeight - 360))}px` }}>
      {body}
    </Menu>,
    document.body,
  );
}

/** A new to-do's field opens in a part. */
export const addTodo = (part: string) => ((SB.todoAdd = part), (SB.todoDraft = ""), A.changed());

const menuAt = (key: string) => (e: MouseEvent) => {
  const el = e.currentTarget as HTMLElement | null;
  const r = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : el ? ((b) => ({ x: b.left, y: b.bottom + 4 }))(el.getBoundingClientRect()) : { x: 0, y: 0 };
  SB.menu = { key, ...r };
  A.changed();
};

// ---------- the parts and rows ----------

/** D1023: every field the sidebar opens in place closes the same ways: Enter keeps it, Esc or its ✕
 *  leaves things as they were, and leaving it (a click elsewhere, Tab) keeps what was written; an
 *  empty one just closes. The Mac's `sbInline`. */
export function SbInline(p: { label: string; placeholder?: string; value: string; maxLength: number; onInput: (v: string) => void; keep: (text: string) => void; close: () => void; again?: boolean }) {
  let ended = false;
  let written = p.value; // what is typed doesn't draw the field anew
  const end = (save: boolean) => {
    if (ended) return;
    ended = true;
    const s = written.trim();
    if (save && s) p.keep(s);
    p.close();
    A.changed();
  };
  return (
    <div class="sb-field sb-inline">
      <Field
        value={p.value}
        label={p.label}
        placeholder={p.placeholder}
        autoFocus
        maxLength={p.maxLength}
        onInput={(v) => ((written = v), p.onInput(v))}
        onBlur={() => end(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.isComposing) {
            e.preventDefault();
            // A new to-do stays open for the next one (again); the rest close.
            if (p.again && written.trim()) return void (p.keep(written.trim()), p.onInput(""), A.changed());
            return void end(true);
          }
          if (e.key === "Escape" && !e.isComposing) return void (e.preventDefault(), e.stopPropagation(), end(false));
        }}
      />
      {/* Pressing the ✕ keeps the focus in the field, so its blur does not keep the words first. */}
      <span onPointerDown={(e) => e.preventDefault()}>
        <IconBtn cls="sb-x" label={t("sidebar.field.cancel")} tip={`${t("sidebar.field.cancel")} (Esc)`} onClick={() => end(false)}>
          <CrossMark />
        </IconBtn>
      </span>
    </div>
  );
}

function TodoField({ part }: { part: string }) {
  return (
    <SbInline
      label={t("sidebar.todo")}
      placeholder={t("sidebar.todo")}
      value={SB.todoDraft}
      maxLength={400}
      again
      onInput={(v) => (SB.todoDraft = v)}
      keep={(s) => send({ op: "todo_add", text: s, ...(part.startsWith("group:") ? { groupId: part.slice(6) } : part.startsWith("project:") ? { projectKey: part.slice(8) } : {}) })}
      close={() => ((SB.todoAdd = ""), (SB.todoDraft = ""))}
    />
  );
}

function Row({ it, on, nth }: { it: SbItem; on: boolean; /** Its place among the pinned, for ⌃1–⌃9. */ nth?: number }) {
  const w = rowWords(it);
  const key = sbKey(it);
  if (it.todo && SB.todoEdit === it.todo.id) {
    const td = it.todo;
    return (
      <SbInline
        label={t("sidebar.todo")}
        value={SB.editDraft}
        maxLength={400}
        onInput={(v) => (SB.editDraft = v)}
        keep={(s) => s !== td.text && send({ op: "todo_edit", todoId: td.id, text: s })}
        close={() => ((SB.todoEdit = ""), (SB.editDraft = ""))}
      />
    );
  }
  if (it.group && SB.rename === it.group.id) return <RenameGroup g={it.group} />;
  if (it.task && SB.taskName === it.task.id) {
    const x = it.task;
    return (
      <SbInline
        label={t("sidebar.task.rename")}
        placeholder={shortTitle(nameOf(x))}
        value={SB.taskNameDraft}
        maxLength={120}
        onInput={(v) => (SB.taskNameDraft = v)}
        keep={(s) => s !== nameOf(x) && A.send({ t: "past_mark", taskId: x.id, patch: { name: s } })}
        close={() => ((SB.taskName = ""), (SB.taskNameDraft = ""))}
      />
    );
  }
  const d = SB.drag;
  const s = d?.on ? target(d) : undefined;
  const drop = d?.on && s && !s.head && s.key === key && d.key !== key ? (s.it?.keep || d.it.keep ? "no" : onto(d, s) && (it.task || it.group) && d.it.task ? "ring" : "") : "";
  const faded = it.done || (!!it.keep && it.keep.life !== "on");
  const href = it.task ? routeHash({ name: "task", id: it.task.id, full: true }) : it.keep ? `#keep=${encodeURIComponent(it.keep.id)}` : undefined;
  const label = [w.title, w.role, w.right, w.second].filter(Boolean).join(t("sidebar.join"));
  const style = d?.on && !d.over && d.key === key ? { transform: `translateY(${d.dy}px)` } : undefined;
  const nthKeys = nth ? keyHint(`⌃${nth}`) : "";
  return (
    <div class={`sb-slot${it.sub ? " sub" : ""}${it.under ? " under" : ""}${it.group ? " group" : ""}`} data-part={it.part} style={style} onPointerEnter={it.keep ? () => prefetchKeep(it.keep!.id) : undefined}>
      <SidebarRow
        id={key}
        href={href}
        mark={<ItemMark it={it} />}
        title={w.title}
        role={w.role}
        full={nthKeys ? `${w.full} (${nthKeys})` : w.full}
        right={it.group ? nthKeys : w.right}
        who={w.partner ? <PartnerMark persona={w.partner} /> : undefined}
        second={w.second}
        tone={w.tone}
        on={on}
        faded={faded}
        checked={!!it.todo && it.done}
        drop={drop as "ring" | "no" | ""}
        dragging={!!d?.on && !d.over && d.key === key}
        away={!!d?.over && d.key === key}
        label={label}
        onOpen={(e) => openItem(it, !!e && (e.metaKey || e.ctrlKey))}
        beside={!!it.task && canBeside()}
        onMenu={menuAt(key)}
        onPointerDown={(e) => startDrag(e, it)}
        markAct={it.group ? { label: `${t(it.open ? "onhand.fold.close" : "onhand.fold.open")} ${it.group.name}`, expanded: !!it.open, onClick: () => fold(`group:${it.group!.id}`) } : it.todo ? { label: t(it.done ? "sidebar.todo.uncheck" : "sidebar.todo.check"), onClick: () => send({ op: it.done ? "todo_uncheck" : "todo_check", todoId: it.id }) } : undefined}
        more={<MoreButton label={t("sidebar.more.menu", w.title)} open={SB.menu?.key === key} onClick={() => ((SB.menu = SB.menu?.key === key ? null : moreAt(key)), A.changed())} />}
      />
    </div>
  );
}

/** A group's name, written in place. */
function RenameGroup({ g }: { g: TaskGroupView }) {
  return (
    <SbInline
      label={t("sidebar.group.name")}
      value={SB.renameDraft}
      maxLength={40}
      onInput={(v) => (SB.renameDraft = v)}
      keep={(n) => n !== g.name && A.send({ t: "task_group", op: "rename", groupId: g.id, name: n })}
      close={() => ((SB.rename = ""), (SB.renameDraft = ""))}
    />
  );
}

/** The menu under a head's ⋯ (D1023). */
function headMoreAt(part: string) {
  const el = document.querySelector<HTMLElement>(`.sb [data-sbpart="${CSS.escape(part)}"] .sb-head-more`);
  const b = el?.getBoundingClientRect();
  return { key: `part:${part}`, x: b ? b.left - 160 : 0, y: b ? b.bottom + 4 : 0 };
}

/** The menu under a row's ⋯. */
function moreAt(key: string) {
  const el = document.querySelector<HTMLElement>(`.sb [data-sb="${CSS.escape(key)}"] .sb-more`);
  const b = el?.getBoundingClientRect();
  return { key, x: b ? b.left - 160 : 0, y: b ? b.bottom + 4 : 0 };
}

/** A partner's filing into the person's group: one quiet line, with 撤销 / Undo (D966 (3)). */
function Filed({ g }: { g: TaskGroupView }) {
  const f = g.filed;
  if (!f || Date.now() - Date.parse(f.at) > FILED_MS) return null;
  const x = A.S.tasks.get(f.taskId);
  if (!x || !g.members.some((m) => "taskId" in m && m.taskId === f.taskId)) return null;
  const who = A.nameOf(g.persona);
  return (
    <p class="sb-filed">
      <span>{t("sidebar.filed", who, nameWords(x))}</span>
      <Btn kind="text" size="sm" label={t("sidebar.undo")} onClick={() => A.send({ t: "task_group", op: "remove", groupId: g.id, member: f.taskId })} />
    </p>
  );
}

function Part({ p, heads, raised }: { p: SbPart; heads: boolean; raised: string }) {
  const folded = heads && foldedOf(p.key);
  const way = p.key === "inprogress";
  const shown = sbShown(p, SB.more.has(p.key), (r) => sbRowKey(r) === raised || !!r.keep || (!!r.task && staysInSight(r.task, workSeen.sidebar))); // D1234: only what waits folds
  // D1137: folded, a part still shows what is open on the right.
  const one = folded ? p.rows.find((r) => sbRowKey(r) === raised) : undefined;
  const rows = shown.rows;
  let nth = 0;
  // D1028 (2), D1152: what the person asked for stands under 进行中 itself, never under a second head; an
  // Auto that carries work is named over its rows.
  const several = way && new Set(rows.map((it) => it.carrier ?? "")).size > 1;
  const carrierName = (it: SbItem) => (it.carrier ? (A.S.onHand?.keeps?.find((k) => k.id === it.carrier)?.title ?? "") : !several ? "" : t(it.keep ? "keep.section" : "sidebar.way.you"));
  const naming = p.group && SB.rename === p.group.id;
  const d = SB.drag;
  const s = d?.on ? target(d) : undefined;
  const dropHead = !!s?.head && s.part === p.key && (p.key === "pinned" || p.key.startsWith("group:") || (!way && !!d?.it.todo));
  return (
    <section class="sb-part" data-part={p.key} aria-label={p.name}>
      {heads &&
        (naming ? (
          <RenameGroup g={p.group!} />
        ) : (
          <div data-sbpart={p.key}>
            <SidebarHead
              name={p.name}
              n={p.n}
              folded={folded}
              foldLabel={t(folded ? "onhand.fold.open" : "onhand.fold.close")}
              on={lensOnFor(p)}
              drop={dropHead}
              onFold={() => fold(p.key)}
              onName={p.group || p.proj ? () => narrow(p) : undefined}
              onMenu={p.key === "recent" || p.key === "pinned" || way ? undefined : menuAt(`part:${p.key}`)}
              end={
                p.proj ? (
                  <IconBtn cls="sb-plus" label={t("onhand.project.new", p.name)} tip={`${t("onhand.project.new", p.name)} (${keyHint("⌘N")})`} onClick={() => ((s) => A.openNewTask(s.place, s.harness))(projectStart({ place: undefined, tasks: p.proj!.tasks }))}>
                    <PlusMark />
                  </IconBtn>
                ) : p.group?.by === "you" ? (
                  <IconBtn cls="sb-plus" label={t("sidebar.todo.add")} tip={`${t("sidebar.todo")} (⇧T)`} onClick={() => addTodo(p.key)}>
                    <PlusMark />
                  </IconBtn>
                ) : undefined
              }
              more={
                // D1023: what the right-click holds is also one visible ⋯.
                p.group || p.proj ? (
                  <span class="sb-head-more">
                    <MoreButton label={t("sidebar.more.menu", p.name)} open={SB.menu?.key === `part:${p.key}`} onClick={() => ((SB.menu = SB.menu?.key === `part:${p.key}` ? null : headMoreAt(p.key)), A.changed())} />
                  </span>
                ) : undefined
              }
            />
          </div>
        ))}
      {one && <Row it={one} on />}
      {!folded && (
        <>
          {p.group && <Filed g={p.group} />}
          {rows.map((it, n) => (
            <Fragment key={sbRowKey(it)}>
              {way && (n === 0 || it.carrier !== rows[n - 1]?.carrier || !!it.keep !== !!rows[n - 1]?.keep) && carrierName(it) && <SidebarSub name={carrierName(it)} />}
              <Row it={it} nth={p.key === "pinned" && !it.sub && ++nth <= 9 ? nth : undefined} on={sbRowKey(it) === raised || (p.key === "pinned" && (!!it.group || !!it.proj) && lensOnFor(it))} />
              {it.group && <Filed g={it.group} />}
              {/* A pinned group's new to-do is written under its own. */}
              {it.part !== p.key && it.part === SB.todoAdd && rows[n + 1]?.part !== it.part && <TodoField part={it.part} />}
              {it.group && SB.todoAdd === `group:${it.group.id}` && rows[n + 1]?.part !== `group:${it.group.id}` && <TodoField part={SB.todoAdd} />}
            </Fragment>
          ))}
          {shown.folded > 0 && <Btn kind="text" size="sm" class="sb-more-done" label={t(way ? "sidebar.way.more" : "sidebar.more", shown.folded)} onClick={() => (SB.more.add(p.key), A.changed())} />}
          {SB.todoAdd === p.key && <TodoField part={p.key} />}
        </>
      )}
    </section>
  );
}

/** The parts, as drawn. */
function SidebarParts({ parts, raised }: { parts: SbPart[]; raised: string }) {
  partsNow = parts;
  const heads = sbHeads(parts);
  // A name just guessed for a group made by a drag or ⇧G opens in place once it arrives.
  if (SB.nameNext) {
    const g = (A.S.onHand?.groups ?? []).find((x) => x.by === "you" && x.members.some((m) => "taskId" in m && m.taskId === SB.nameNext));
    if (g) (SB.rename = g.id), (SB.renameDraft = g.name), (SB.nameNext = "");
  }
  const loose = SB.todoAdd && !parts.some((p) => p.key === SB.todoAdd || p.rows.some((r) => r.group && `group:${r.group.id}` === SB.todoAdd));
  return (
    <>
      {loose && <TodoField part={SB.todoAdd} />}
      {parts.map((p) => (
        <Part key={p.key} p={p} heads={heads} raised={raised} />
      ))}
      <OpenMenu parts={parts} />
    </>
  );
}

/** The person's own to-dos on All tasks where no sidebar stands (a phone, the pane beside the
 *  conversation): the same rows and menus, on a sheet as everything else there. */
export function TodoSheet() {
  const rows = sidebarView().todos.map((td): SbItem => ({ kind: "todo", id: td.id, todo: td, part: "recent", done: !!td.doneAt, at: Date.parse(td.at) || 0 })).sort((a, b) => Number(a.done) - Number(b.done) || b.at - a.at);
  return (
    <div class="ocards sb-sheet">
      {rows.map((it) => (
        <Row key={sbKey(it)} it={it} on={false} />
      ))}
      {SB.todoAdd ? <TodoField part={SB.todoAdd} /> : <Btn kind="text" size="sm" class="sb-todo" label={t("sidebar.todo.add")} onClick={() => addTodo("recent")} />}
      <OpenMenu parts={[{ key: "recent", name: "", rows }]} />
    </div>
  );
}

/** The column itself: Find and + 待办, the needs line, the two places, the parts, the foot. */
export function Sidebar() {
  const parts = currentParts();
  if (A.route.name === "task") L.order = sidebarOrder(parts); // ⌘⇧] ⌘⇧[ walk the sidebar's order
  const onAll = A.route.name === "onhand";
  const raised = sbRaised(parts, { ...(A.route.name === "task" ? { task: A.route.id } : {}), ...(K.open && onAll ? { keep: K.open } : {}), all: onAll && !L.group && !readLens() });
  const autos = ongoingCount();
  const needs = doorItems().length;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => () => void ((SB.drag = null), workSeen.sidebar.clear()), []);
  // The opened row stays in sight: a task opened from anywhere scrolls its row in (never past the fade).
  const onKey = A.route.name === "task" ? A.route.id : K.open;
  useEffect(() => {
    const r = list.current?.querySelector<HTMLElement>(".sb-row.on");
    const box = list.current?.querySelector<HTMLElement>(".sb-in");
    if (!r || !box) return;
    const a = r.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (a.top < b.top || a.bottom > b.bottom - 48) box.scrollTop += a.top - b.top - (b.height - a.height) / 2;
  }, [onKey]);
  const nothing = !parts.length && !SB.todoAdd;
  return (
    <nav class={`sb${SB.drag?.on ? " dragging" : ""}`} aria-label={t("sidebar")}>
      <div class="sb-top">
        <div class="sb-find">
          <FindOpener label={t("palette.label")} keys={keyHint("⌘K")} onClick={() => A.command("switch")} />
          <Btn kind="text" size="sm" class="sb-todo" label={t("sidebar.todo.add")} about={`${t("sidebar.todo")} (⇧T)`} onClick={() => addTodo("recent")} />
        </div>
        {needs > 0 && (
          <div class="sb-needs">
            <span>{A.L.n("sidebar.needs", needs, needs)}</span>
            <Btn kind="text" size="sm" chev label={t("sidebar.next")} about={`${t("sidebar.next")} (${keyHint("⌘J")})`} onClick={() => nextNeeds()} />
          </div>
        )}
        <SidebarApps />
        <div class="sb-places">
          <SidebarPlace id="all" name={t("onhand.all")} n={atHandCount()} keys={keyHint("⌘2")} glyph={<OnHandMark />} on={raised === "place:all"} onOpen={goAllTasks} />
          <SidebarPlace id="auto" name={t("keep.section")} n={autos} glyph={<AutoPlaceMark />} on={raised === "place:auto"} onOpen={() => openPast("", "ongoing")} />
        </div>
      </div>
      <div class="sb-list" ref={list}>
        <div class="sb-in" onScroll={(e) => void list.current?.classList.toggle("under", e.currentTarget.scrollTop > 4)}>
          {nothing ? <p class="sb-empty">{t("sidebar.empty", A.S.personaName)}</p> : <SidebarParts parts={parts} raised={raised} />}
          {/* D455: a folder on any computer of the home, at the end of the parts. */}
          {A.ntBrowsable().length > 0 && <Btn kind="text" size="sm" class="sb-add-folder" label={`＋ ${t("onhand.addfolder")}`} about={t("addfolder.about")} onClick={() => A.openAddFolder()} />}
        </div>
        <span class="sb-fade top" aria-hidden="true" />
        <span class="sb-fade" aria-hidden="true" />
      </div>
      <div class="sb-foot">
        <Btn kind="text" size="sm" chev label={t("past.link")} onClick={() => openPast("")} />
        <Btn kind="text" size="sm" chev label={t("did.link")} onClick={() => openDid()} />
      </div>
      <CarryGhost />
    </nav>
  );
}
