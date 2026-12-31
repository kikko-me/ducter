// D1092, D1154: what stands on the right of 任务 / Tasks at the whole screen: one task on its own, or a
// group in its layout: up to three columns, each a row of tabs over one whole task (its transcript and
// its own composer), laid out as the person left it on every device. Side by side starts from what is
// open: a task carried to an edge or into the tabs, ⌘-click, ⌘\ or the bar's button; two tasks put
// together become a group of their own, pinned, with 撤销 / Undo. One task alone has no tabs. The
// columns live on the home; which tab is in front is this device's own. The opened task stays the route,
// so the composer, the workbench, links and Back work as on any opened task. Where no sidebar stands (a
// phone, an upright iPad, the pane beside the conversation) what is pinned is one row of tabs, 全部 / All
// first. design/on-hand.md "One place, laid out by the person"; the Mac draws the same.
import type { ComponentChildren } from "preact";
import { createPortal } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import { roundIds } from "./sidebar-model.ts";
import { cutAtWord, GROUP_NAME_MAX, sameRef, type SidebarFrame, type SidebarRef, type SidebarView, type TaskGroupView } from "@ducter/protocol";
import { A } from "./app.ts";
import { FindField, IconBtn, PlusMark } from "./controls.tsx";
import { columnsAt, deskOf, groupDesk, isLayout, landAt, moveTab, neighbour, pinRow, pinsAfter, repins, shownCols, type Desk, type DrawnCol, type Joining, type Pair, type PinSent, type TabTo } from "./desk-model.ts";
import { canFillNow } from "./fold.ts";
import { K } from "./keep.tsx";
import { keyHint } from "./keys-label.ts";
import { Menu, MenuHead, MenuItem, MenuSep } from "./menu.tsx";
import { projectStart, switchList, wholeTasks } from "./onhand.tsx";
import { takeKeptFocus } from "./onhand-list.tsx";
import { TaskMark } from "./row.tsx";
import { attention, projectNameOf, title, type Task } from "./store.ts";
import { TaskMenu } from "./task-menu.tsx";
import { nameOf, nameWords, RoleWord, roleWord, wholeTitle } from "./task-name.tsx";
import { shortTitle } from "./transcript.tsx";
import { TaskView } from "./views.tsx";
import { Workbench } from "./workbench.tsx";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

// ---------- what this device keeps ----------

const KEY = "ducter.focus.v1";
const RECENT = 60;
/** How long a change asked for is drawn before the home has said it, when it never does. */
const AHEAD_MS = 15_000;
/** recent: the tasks looked at, newest last (each column's tab in front, and where a group opens). */
const F: { recent: string[]; joining?: Joining; pair?: Pair; out?: Joining } = { recent: [] };
try {
  const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as { recent?: unknown };
  if (Array.isArray(v.recent)) F.recent = v.recent.filter((x): x is string => typeof x === "string").slice(-RECENT);
  localStorage.removeItem("ducter.beside.v1"); // D685's columns of one window: a group's layout does this now
} catch {}

/** Pins and unpins sent a moment ago, the newest for each thing: the home's own list may not have them yet. */
let sent: PinSent[] = [];
const SENT_MS = 3_000;
const view = (): Pick<SidebarView, "pins" | "layouts"> => {
  const v = A.S.onHand?.sidebar ?? { pins: [] };
  return sent.length ? { ...v, pins: pinsAfter(v.pins, sent) } : v;
};
const sidebar = (f: Omit<SidebarFrame, "t">) => {
  if (f.ref && (f.op === "pin" || f.op === "unpin")) {
    const s: PinSent = { on: f.op === "pin", ref: f.ref, ...(f.before ? { before: f.before } : {}) };
    sent = [...sent.filter((x) => !sameRef(x.ref, s.ref)), s];
    setTimeout(() => sent.includes(s) && ((sent = sent.filter((x) => x !== s)), A.changed()), SENT_MS);
  }
  A.send({ t: "sidebar", ...f } as SidebarFrame);
};
const allGroups = (): TaskGroupView[] => A.S.onHand?.groups ?? [];
const groups = () => allGroups().filter((g) => !A.S.awayNow.has(g.id) && !(A.S.onHand?.away ?? []).includes(g.id));
/** A layout just asked for, shown at once until the home's own says the same (or says no). */
const asked = new Map<string, string[][]>();
const ahead = () => ({ pair: F.pair, joining: F.joining, out: F.out, layouts: Object.fromEntries(asked) });
/** What was put down, or opened again as another, leaves its layout (unless it is the one open). */
const known = (id: string) => (A.route.name === "task" && A.route.id === id) || !["dropped", "superseded"].includes(((x) => (x ? attention(x) : ""))(A.S.tasks.get(id)));

/** The desk a task stands on. */
export const deskFor = (id: string): Desk => deskOf(id, groups(), view(), ahead(), known);
/** The desk on the right now; undefined when no task is open. */
export const deskNow = (): Desk | undefined => (A.route.name === "task" ? deskFor(A.route.id) : undefined);
/** A group's tasks in the order they stand in its layout (the sidebar lists them so). */
export const groupOrder = (g: TaskGroupView): string[] => groupDesk(g, view(), ahead(), known).cols.flat();

/** What is pinned, as desks, in the person's order. */
const pinnedDesks = (): Desk[] =>
  view().pins.flatMap((p): Desk[] => {
    if (p.kind === "task") return A.S.tasks.has(p.id) && known(p.id) ? [{ key: `task:${p.id}`, cols: [[p.id]] }] : [];
    const g = p.kind === "group" && groups().find((x) => x.id === p.id);
    const d = g && groupDesk(g, view(), ahead(), known);
    return d && d.cols.length ? [d] : [];
  });

/** The opened task is looked at: its tab is in front of its column from now on, on this device. */
export function noteFront(id: string) {
  if (F.recent.at(-1) === id) return;
  F.recent = [...F.recent.filter((x) => x !== id), id].slice(-RECENT);
  try {
    localStorage.setItem(KEY, JSON.stringify({ recent: F.recent }));
  } catch {}
}

/** The task a desk opens on: the one looked at last there. */
const opensOn = (d: Desk): string => ((all) => [...F.recent].reverse().find((x) => all.includes(x)) ?? all[0]!)(d.cols.flat());

/** What was in front last, else the first thing pinned: where a kept 专注 opens, and ⌘\ from All tasks. */
function lastFront(): string | undefined {
  const x = F.recent.at(-1);
  if (x && A.S.tasks.has(x) && known(x)) return x;
  const d = pinnedDesks()[0];
  return d && opensOn(d);
}

/** A group opens in its layout, on the tab looked at last; one with no task narrows All tasks to it. */
export function openGroup(g: TaskGroupView): boolean {
  const d = groupDesk(g, view(), ahead(), known);
  if (!d.cols.length) return false;
  A.go({ name: "task", id: opensOn(d), ...(canFillNow("task") ? { full: true } : {}) });
  return true;
}

// 任务 / Tasks on a device that looked at it in 专注 opens, once, on what was in front (D1154).
A.deskFirst = () => (takeKeptFocus() ? lastFront() : undefined);

// ---------- changing a layout ----------

function layout(groupId: string, cols: string[][]) {
  asked.set(groupId, cols);
  sidebar({ op: "layout", groupId, cols });
}

/** Things to do once the home has made the group of these tasks. */
let waits: { ids: string[]; run: (g: TaskGroupView) => void }[] = [];
const whenGroup = (ids: string[], run: (g: TaskGroupView) => void) => {
  const w = { ids, run };
  waits.push(w);
  setTimeout(() => (waits = waits.filter((x) => x !== w)), AHEAD_MS);
};
/** Drops what is drawn ahead if the home never says it. */
const expire = (still: () => boolean, drop: () => void) => setTimeout(() => still() && (drop(), A.changed()), AHEAD_MS);

/** The home spoke: what it says now is no longer drawn ahead. */
A.deskSettle = () => {
  const holds = (j: Joining) => allGroups().find((g) => g.id === j.groupId)?.members.some((m) => "taskId" in m && m.taskId === j.id);
  if (F.joining && holds(F.joining)) F.joining = undefined;
  if (F.out && !holds(F.out)) F.out = undefined;
  for (const [g, cols] of asked) if (JSON.stringify(view().layouts?.[g]) === JSON.stringify(cols)) asked.delete(g);
  for (const w of [...waits]) {
    const g = allGroups().find((x) => w.ids.every((id) => x.members.some((m) => "taskId" in m && m.taskId === id)));
    if (g) (waits = waits.filter((x) => x !== w)), w.run(g);
  }
};
/** The home said no to a sidebar change: everything goes back to how the home has it. */
A.deskRefused = () => (asked.clear(), (sent = []), (F.pair = F.joining = F.out = undefined));

const groupHolding = (id: string) => allGroups().find((g) => g.members.some((m) => "taskId" in m && m.taskId === id));
const isPinned = (kind: SidebarRef["kind"], id: string) => view().pins.some((p) => p.kind === kind && p.id === id);
const calledById = (id: string, max = 40) => ((x) => (x && cutAtWord(nameWords(x), max)) || t("task.unknown"))(A.S.tasks.get(id));

/** What stood before a change, for its Undo: the pins, and the group a task left. */
type Was = { pins: SidebarRef[]; left?: { g: TaskGroupView; ids: string[]; cols: string[][] } };
function snapshot(id: string): Was {
  const g = groupHolding(id);
  return { pins: [...view().pins], ...(g ? { left: { g, ids: g.members.flatMap((m) => ("taskId" in m ? [m.taskId] : [])), cols: groupDesk(g, view(), ahead()).cols } } : {}) };
}
function repin(was: SidebarRef[]) {
  for (const r of repins(was, view().pins)) sidebar({ op: "pin", ref: r.ref, ...(r.before ? { before: r.before } : {}) });
}
/** Puts a task back in the group it left, making that group again when it went with it (D1137). */
function putBack(id: string, was: Was) {
  const l = was.left;
  if (!l) return repin(was.pins);
  if (allGroups().some((x) => x.id === l.g.id)) {
    A.send({ t: "task_group", op: "add", groupId: l.g.id, taskIds: [id] });
    F.joining = { id, groupId: l.g.id };
    layout(l.g.id, l.cols);
    return repin(was.pins);
  }
  whenGroup(l.ids, (g) => {
    repin(was.pins.map((p) => (p.kind === "group" && p.id === l.g.id ? { kind: "group", id: g.id } : p)));
    for (const x of l.ids) if (isPinned("task", x) && !was.pins.some((p) => p.kind === "task" && p.id === x)) sidebar({ op: "unpin", ref: { kind: "task", id: x } });
    layout(g.id, l.cols);
  });
  A.send({ t: "task_group", op: "make", taskIds: l.ids, name: l.g.name, persona: l.g.persona });
}
const undo = (run: () => void) => ({ label: t("sidebar.undo"), run: () => (run(), A.changed()) });

/** What two tasks share names their group: their project, else both their names. */
function pairName(a: string, b: string): string {
  const [x, y] = [A.S.tasks.get(a), A.S.tasks.get(b)];
  const p = x && x.card?.projectKey ? projectNameOf(x) : "";
  if (p && p === (y && y.card?.projectKey ? projectNameOf(y) : "")) return cutAtWord(p, 40);
  // Both are said, each cut to its share of the room a group's name has.
  const [m, n] = [calledById(a, 40), calledById(b, 40)];
  const room = GROUP_NAME_MAX - t("desk.pair", "", "").length;
  const half = Math.floor(room / 2);
  const share = (w: string, other: string) => cutAtWord(w, Math.max(half, room - other.length));
  return t("desk.pair", share(m, n), share(n, m));
}

/** Puts a task into the layout of an open one. Beside a task on its own, the two become a group: named
 *  after what they share, pinned where one of them was pinned (else last), laid out so. */
export function deskPut(withId: string, id: string, to: TabTo, o: { show?: boolean; quiet?: boolean } = {}) {
  const show = () => o.show !== false && A.showTab(id);
  if (id === withId) return;
  const d = deskFor(withId);
  if (d.cols.some((c) => c.includes(id))) {
    place(d, id, to);
    return show();
  }
  if (d.key.startsWith("pair:")) return void whenGroup(F.pair!.ids, () => deskPut(withId, id, to, o));
  const was = snapshot(id);
  /** Undo leaves the person where they were: what they put there is not in front any more. */
  const back = () => A.route.name === "task" && A.route.id === id && A.showTab(withId);
  if (d.group) {
    const g = d.group;
    F.joining = { id, groupId: g.id };
    expire(() => F.joining?.id === id, () => (F.joining = undefined));
    A.send({ t: "task_group", op: "add", groupId: g.id, taskIds: [id] });
    layout(g.id, moveTab(d.cols, id, to));
    if (isPinned("group", g.id) && isPinned("task", id)) sidebar({ op: "unpin", ref: { kind: "task", id } });
    if (!o.quiet)
      A.toast(t("desk.joined", calledById(id, 26), g.name), undo(() => {
        F.out = { id, groupId: g.id };
        A.send({ t: "task_group", op: "remove", groupId: g.id, member: id });
        layout(g.id, d.cols);
        putBack(id, was);
        back();
      }), 8000);
    show();
    return A.changed();
  }
  const cols = moveTab([[withId]], id, to);
  const pair: Pair = (F.pair = { ids: [withId, id], cols });
  expire(() => F.pair === pair, () => (F.pair = undefined));
  whenGroup(pair.ids, (g) => {
    if (F.pair === pair) F.pair = undefined;
    const own = was.pins.filter((p) => p.kind === "task" && pair.ids.includes(p.id));
    sidebar({ op: "pin", ref: { kind: "group", id: g.id }, ...(own[0] ? { before: own[0] } : {}) });
    for (const ref of own) sidebar({ op: "unpin", ref });
    layout(g.id, cols);
    A.toast(t("desk.made", g.name), undo(() => {
      A.send({ t: "task_group", op: "dissolve", groupId: g.id });
      sidebar({ op: "unpin", ref: { kind: "group", id: g.id } });
      putBack(id, was);
      back();
    }), 8000);
  });
  A.send({ t: "task_group", op: "make", taskIds: pair.ids, name: pairName(withId, id) });
  show();
  A.changed();
}
A.deskPut = deskPut;

function place(desk: Desk, id: string, to: TabTo) {
  if (!desk.group) return;
  const next = moveTab(desk.cols, id, to);
  if (JSON.stringify(next) !== JSON.stringify(desk.cols)) layout(desk.group.id, next);
}

/** A group's task dragged among its own in the sidebar: before or after that one, in its column. */
export function moveInGroup(id: string, by: string, after: boolean) {
  const d = deskFor(id);
  if (d.group && by !== id) place(d, id, after ? { after: by } : { before: by });
}

/** 移出分组 / Remove from group: the tab goes, the task stays; Undo puts it back where it stood. */
export function takeOut(id: string) {
  const d = deskFor(id);
  const g = d.group ?? groupHolding(id);
  if (!g) return;
  const was = snapshot(id);
  const next = neighbour(d.cols, id);
  F.out = { id, groupId: g.id };
  expire(() => F.out?.id === id, () => (F.out = undefined));
  A.send({ t: "task_group", op: "remove", groupId: g.id, member: id });
  if (A.route.name === "task" && A.route.id === id && next && next !== id && A.route.full) A.showTab(next);
  A.toast(t("focus.out.done", calledById(id, 26)), undo(() => ((F.out = undefined), putBack(id, was))), 8000);
  A.changed();
}

/** Whether something can stand beside the opened task here: at the whole screen. */
export const canBeside = () => A.route.name === "task" && !!A.route.full && canFillNow("task");

/** ⌘-click (Ctrl-click off a Mac), 并排打开 / Open side by side: a column of its own beside what is open; with
 *  nothing open, it opens. */
A.openBeside = (id) => {
  if (A.route.name !== "task" || !canBeside() || A.route.id === id) return A.go({ name: "task", id, ...(canFillNow("task") ? { full: true } : {}) });
  deskPut(A.route.id, id, "new");
};

/** ＋'s new task: with the layout's last place and agent (D679), where it was asked for. */
function newHere(desk: Desk, withId: string, to: TabTo) {
  const s = projectStart({ place: undefined, tasks: desk.cols.flat().map((id) => A.S.tasks.get(id)).filter((x): x is Task => !!x) });
  A.openNewTask(s.place, s.harness);
  A.nt.beside = { with: withId, to };
}

// ---------- the chooser: which task to put beside ----------

/** at: the bar's button, or the ＋ of the column whose tab in front this is. */
const P: { at: string; q: string; i: number } = { at: "", q: "", i: 0 };
const pickAt = (at: string) => ((P.at = P.at === at ? "" : at), (P.q = ""), (P.i = 0), A.changed());

/** ⌘\: puts a task beside the open one; from All tasks, beside what was in front last. */
A.pickBeside = () => {
  if (!canFillNow("task")) return;
  if (!canBeside()) {
    const id = lastFront();
    if (!id) return;
    A.go({ name: "task", id, full: true });
    P.at = "";
  }
  pickAt("bar");
};

const PICKS = 40;
function PickBeside({ at, desk, withId, to, label }: { at: { current: Element | null }; desk: Desk; withId: string; to: TabTo; label: string }) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus({ preventScroll: true }), []);
  const here = desk.cols.flat();
  // An Auto's rounds are the Auto's: only a name typed finds one.
  const rounds = roundIds(P.q.trim() ? [] : (A.S.onHand?.keeps ?? []));
  const found = switchList(P.q.trim(), PICKS + here.length + rounds.size).filter((x) => !here.includes(x.id) && !rounds.has(x.id) && attention(x) !== "dropped").slice(0, PICKS);
  const i = Math.min(P.i, found.length);
  const close = () => ((P.at = ""), A.changed());
  const take = (n: number) => {
    const x = found[n];
    close();
    x ? deskPut(withId, x.id, to) : newHere(desk, withId, to);
  };
  const step = (by: number) => {
    P.i = Math.max(0, Math.min(found.length, i + by));
    A.changed();
    requestAnimationFrame(() => document.querySelector(".desk-pick .pick-on")?.scrollIntoView({ block: "nearest" }));
  };
  return (
    <Menu class="pmenu desk-pick" anchor={at} label={label} ownKeys onClose={close}>
      <MenuHead>{label}</MenuHead>
      <div
        class="desk-find"
        onKeyDown={(e) => {
          if (e.isComposing) return;
          const by = e.key === "ArrowDown" || (e.ctrlKey && e.key === "n") ? 1 : e.key === "ArrowUp" || (e.ctrlKey && e.key === "p") ? -1 : 0;
          if (by) return void (e.preventDefault(), step(by));
          if (e.key === "Enter") return void (e.preventDefault(), take(i));
          if (e.key === "Escape") return void (e.preventDefault(), e.stopPropagation(), close());
        }}
      >
        <FindField value={P.q} label={t("desk.pick.find")} inputRef={field} onInput={(v) => ((P.q = v), (P.i = 0), A.changed())} />
      </div>
      <div class="desk-found">
        {found.map((x, n) => (
          <MenuItem key={x.id} class={n === i ? "pick-on" : undefined} title={wholeTitle(x)} glyph={<TaskMark x={x} />} onClick={() => take(n)}>
            <span class="desk-found-t">{shortTitle(nameOf(x))}</span>
            <RoleWord word={roleWord(x)} />
            {x.card?.projectKey && <span class="desk-found-p">{projectNameOf(x)}</span>}
          </MenuItem>
        ))}
      </div>
      <MenuSep />
      <MenuItem class={i === found.length ? "pick-on" : undefined} glyph={<PlusMark />} onClick={() => take(-1)}>
        {t("newtask.button")}
      </MenuItem>
    </Menu>
  );
}

const BesideGlyph = () => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">
    <rect x="3" y="4" width="14" height="12" rx="2.6" />
    <path d="M10 4v12" />
  </svg>
);

/** The bar's way to put a task beside the open one. */
export function BesideButton() {
  const at = useRef<HTMLSpanElement>(null);
  const d = deskNow();
  if (!d || !canBeside() || A.route.name !== "task") return null;
  const label = `${t("desk.beside")} (${keyHint("⌘\\")})`;
  return (
    <span class="more-menu beside-open" ref={at}>
      <IconBtn cls={P.at === "bar" ? "on" : ""} label={label} tip={label} onClick={() => pickAt("bar")}>
        <BesideGlyph />
      </IconBtn>
      {P.at === "bar" && <PickBeside at={at} desk={d} withId={A.route.id} to="new" label={t("desk.pick")} />}
    </span>
  );
}

// ---------- carrying a task: a tab, or a row from the sidebar ----------

/** What the hand carries over the desk: the task, where it would go, and what to light there. */
type Carry = { id: string; x: number; y: number; to?: TabTo; zone?: "new" | number; tab?: true };
let carry: Carry | null = null;
let droppedAt = 0;

const boxOf = (el: Element) => ((r) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom }))(el.getBoundingClientRect());
function land(c: Carry) {
  const row = document.querySelector<HTMLElement>(".desk-row");
  const d = deskNow();
  c.to = c.zone = undefined;
  if (!row || !d) return;
  const els = [...row.querySelectorAll<HTMLElement>(":scope > .desk-col")];
  const cols: DrawnCol[] = els.map((el) => {
    const strip = el.querySelector<HTMLElement>(".ftabs");
    const tabs = [...el.querySelectorAll<HTMLElement>(".ftab[data-tab]")].map((x) => ({ id: x.dataset.tab!, box: boxOf(x) }));
    return { box: boxOf(el), ...(strip ? { strip: boxOf(strip) } : {}), tabs, all: tabs.length ? tabs.map((x) => x.id) : [el.dataset.col!] };
  });
  c.to = landAt({ area: boxOf(row), cols, id: c.id, x: c.x, y: c.y, room: columnsAt(innerWidth), layout: isLayout(d), tab: !!c.tab });
  if (!c.to) return;
  const n = cols.findIndex((x) => c.x >= x.box.left && c.x < x.box.right);
  if (c.to === "new") c.zone = "new";
  else if (!cols[n]?.strip || c.y >= cols[n]!.strip!.bottom) c.zone = n;
}

/** A sidebar row carried over the right: true while it is there (its own list is let be). */
export function carryRow(id: string, x: number, y: number): boolean {
  const row = canBeside() ? document.querySelector(".desk-row")?.getBoundingClientRect() : undefined;
  if (!row || x < row.left || (A.route.name === "task" && A.route.id === id && !isLayout(deskNow()!))) return (carry = null), false;
  carry = { id, x, y };
  land(carry);
  return true;
}
/** Let go: it goes where the light was. */
export function dropRow(put: boolean): boolean {
  const c = carry;
  carry = null;
  if (!c) return false;
  if (put && c.to && A.route.name === "task") deskPut(A.route.id, c.id, c.to);
  return true;
}
/** The row in the hand, past the sidebar. */
export function CarryGhost() {
  const x = carry ? A.S.tasks.get(carry.id) : undefined;
  if (!x) return null;
  return createPortal(
    <div class="desk-ghost" style={{ transform: `translate(${Math.max(8, Math.min(carry!.x + 10, innerWidth - 268))}px, ${carry!.y - 18}px)` }} aria-hidden="true">
      <TaskMark x={x} />
      <span>{nameWords(x)}</span>
    </div>,
    document.body,
  );
}

function startTabDrag(e: PointerEvent, desk: Desk, id: string) {
  if (e.button !== 0 || e.pointerType === "touch" || !desk.group) return;
  if ((e.target as Element).closest(".more-menu")) return;
  const x0 = e.clientX, y0 = e.clientY;
  const c: Carry = { id, x: x0, y: y0, tab: true };
  const move = (ev: PointerEvent) => {
    if (carry !== c && Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 6) return;
    carry = c;
    (c.x = ev.clientX), (c.y = ev.clientY);
    land(c);
    A.changed();
  };
  const end = (drop: boolean) => {
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", up);
    removeEventListener("pointercancel", off);
    removeEventListener("keydown", esc, true);
    if (carry !== c) return;
    carry = null;
    droppedAt = Date.now();
    if (drop && c.to) place(desk, id, c.to), A.showTab(id);
    A.changed();
  };
  const up = () => end(true);
  const off = () => end(false);
  const esc = (ev: KeyboardEvent) => ev.key === "Escape" && (ev.preventDefault(), ev.stopPropagation(), end(false));
  addEventListener("pointermove", move);
  addEventListener("pointerup", up);
  addEventListener("pointercancel", off);
  addEventListener("keydown", esc, true);
}

/** Where it lands, lit: the new column, or the column it joins. */
function DropZone({ cols, layout }: { cols: number; layout: boolean }) {
  const z = carry?.zone;
  if (z === undefined) return null;
  const share = z === "new" ? 100 / (cols + 1) : 100 / cols;
  return (
    <div class="desk-drop" style={{ left: z === "new" ? `${100 - share}%` : `${z * share}%`, width: `${share}%` }} role="status">
      <span>{t(z === "new" ? "desk.right" : layout ? "desk.pick.tab" : "desk.together")}</span>
    </div>
  );
}

// ---------- the tabs ----------

const tabName = (x: Task) => cutAtWord(shortTitle(nameOf(x)), 60) || t("task.unknown");
/** Whether the tasks here come from more than one project: then each tab says its own. */
const mixed = (ids: string[]) => new Set(ids.map((id) => ((x) => (x?.card?.projectKey ? projectNameOf(x) : ""))(A.S.tasks.get(id)))).size > 1;

function Tab({ id, start, place: said, front, focused, drag, more, open }: { id: string; start?: boolean; /** It says which project it is in. */ place?: boolean; front: boolean; focused: boolean; drag?: (e: PointerEvent) => void; more?: ComponentChildren; open?: () => void }) {
  const x = A.S.tasks.get(id);
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!front) return;
    const box = el.current?.parentElement;
    if (!box || !el.current) return;
    const a = el.current.getBoundingClientRect(), b = box.getBoundingClientRect();
    // 全部 / All stays at the row's left: what is in front comes to its right.
    const edge = b.left + (box.querySelector<HTMLElement>(".ftab.all")?.offsetWidth ?? 0);
    if (a.left < edge || a.right > b.right) box.scrollLeft += a.left - edge - 24;
  }, [front]);
  const held = carry?.id === id && carry.tab;
  const to = carry && carry.zone === undefined && carry.to !== "new" ? carry.to : undefined;
  const mark = to && "before" in to && to.before === id ? " drop-before" : to && "after" in to && to.after === id ? " drop-after" : "";
  const needs = !!x && attention(x) === "needs_you";
  const where = said && x?.card?.projectKey ? cutAtWord(projectNameOf(x), 14) : "";
  return (
    <div
      ref={el}
      class={`ftab${start ? " start" : ""}${front ? " on" : ""}${focused ? " focus" : ""}${needs ? " needs" : ""}${held ? " dragging" : ""}${mark}`}
      data-tab={id}
      onPointerDown={drag}
    >
      <button type="button" class="ftab-b" role="tab" aria-selected={front} tabIndex={front ? 0 : -1} title={x ? wholeTitle(x) : undefined} onClick={() => Date.now() - droppedAt > 300 && (open ?? (() => A.showTab(id)))()}>
        {x && (
          <span class="ftab-m">
            <TaskMark x={x} />
          </span>
        )}
        <span class="ftab-t">{x ? tabName(x) : t("task.unknown")}</span>
        {x && <RoleWord word={roleWord(x)} />}
        {where && <span class="ftab-p">{where}</span>}
      </button>
      {front && more}
    </div>
  );
}

/** ← → walk a row of tabs, the keyboard's own place kept on the one in front. */
const tabKeys = (tabs: string[], front: string, show: (id: string) => void) => (e: KeyboardEvent) => {
  const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
  const next = by && (e.target as Element).getAttribute("role") === "tab" ? tabs[tabs.indexOf(front) + by] : undefined;
  if (next === undefined) return;
  e.preventDefault();
  const row = e.currentTarget as HTMLElement;
  show(next);
  requestAnimationFrame(() => row.querySelector<HTMLElement>(".ftab.on .ftab-b")?.focus());
};

// ---------- the whole screen ----------

/** What a tab's ⋯ takes it out of its group with. */
const outOf = (id: string) => ({ label: t("focus.out"), run: () => takeOut(id) });

function Column({ desk, tabs, front, open, bench, places }: { desk: Desk; tabs: string[]; front: string; open: string; bench: boolean; places: boolean }) {
  const task = A.S.tasks.get(front);
  const focused = front === open;
  const plus = useRef<HTMLSpanElement>(null);
  const label = t("desk.pick.tab");
  return (
    <section class={`desk-col${focused ? " focus" : ""}`} data-col={front} aria-label={task ? tabName(task) : t("task.unknown")} onFocusIn={() => !focused && !carry && A.showTab(front)}>
      <div class="ftabs">
        <div class="ftabs-in" role="tablist" aria-label={t("focus.tabs")} onKeyDown={tabKeys(tabs, front, (id) => A.showTab(id))}>
          {tabs.map((id) => (
            <Tab key={id} id={id} place={places} front={id === front} focused={focused} drag={(e) => startTabDrag(e, desk, id)} more={task && <TaskMenu task={task} state={tabName(task)} out={desk.group && outOf(front)} />} />
          ))}
        </div>
        <span class="more-menu" ref={plus}>
          <IconBtn cls="ftab-plus" label={label} tip={label} onClick={() => pickAt(front)}>
            <PlusMark />
          </IconBtn>
          {P.at === front && <PickBeside at={plus} desk={desk} withId={front} to={{ after: tabs.at(-1)! }} label={label} />}
        </span>
      </div>
      <TaskView key={front} id={front} column placed={places} />
      {focused && bench && task && <Workbench key={front} task={task} sheet over />}
    </section>
  );
}

/** The right of Tasks at the whole screen with a task open: that task, or its group's layout. */
export function DeskRow({ width, bench, tight }: { width: number; bench: boolean; tight: boolean }) {
  const open = A.route.name === "task" ? A.route.id : "";
  const desk = deskFor(open);
  const several = isLayout(desk);
  const cols = shownCols(desk.cols, columnsAt(width), open, F.recent);
  useEffect(() => noteFront(open), [open]);
  // ⌃Tab goes from column to column; with one, from tab to tab.
  A.deskStep = (by) => {
    const row = cols.length > 1 ? cols.map((c) => c.front) : (cols[0]?.tabs ?? []);
    const next = row[row.indexOf(open) + by];
    if (next) A.showTab(next);
  };
  return (
    <div class={`desk-row${carry ? " carrying" : ""}`} data-cols={cols.length}>
      {several ? (
        cols.map((c, i) => <Column key={i} desk={desk} tabs={c.tabs} front={c.front} open={open} bench={bench} places={mixed(desk.cols.flat())} />)
      ) : (
        <section class="desk-col lone" data-col={open}>
          <TaskView key={open} id={open} full tight={tight} />
        </section>
      )}
      <DropZone cols={cols.length} layout={several} />
    </div>
  );
}

/** The name in the bar for what is on the right: the group's, else the task's own (the bar says it). */
export function layoutName(): string {
  const d = deskNow();
  if (!d || !isLayout(d)) return "";
  return d.group?.name ?? pairName(F.pair!.ids[0], F.pair!.ids[1]);
}

// ---------- where no sidebar stands ----------

/** What is pinned as one scrolling row of tabs, 全部 / All first (D1154): under the bar of All tasks and
 *  of a task alike, so what is pinned and the way to everything are always one press away. The open
 *  task's own group stands there too, pinned or not. */
const rowNow = () => {
  const ds = pinnedDesks();
  const d = deskNow();
  return pinRow(d && isLayout(d) && !ds.some((x) => x.key === d.key) ? [...ds, d] : ds);
};
/** 全部 / All stands over the row's start: a tab that runs under it goes out of sight whole. */
function tuckUnder(row: HTMLElement | null) {
  const all = row?.querySelector(".ftab.all");
  if (!row || !all) return;
  const edge = all.getBoundingClientRect().right;
  for (const x of row.querySelectorAll<HTMLElement>(".ftab:not(.all)")) x.classList.toggle("under", x.getBoundingClientRect().left < edge - 1);
}
export const pinTabsShown = () => rowNow().tabs.length > 0;
export function PinTabs() {
  const open = A.route.name === "task" ? A.route.id : "";
  useEffect(() => void (open && noteFront(open)), [open]);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => tuckUnder(strip.current));
  const row = rowNow();
  if (!row.tabs.length) return null;
  const all = A.route.name === "onhand" && !K.open;
  const toAll = () => {
    if (all) return void (wholeTasks() || A.changed());
    if (K.open) A.upInPlace?.();
    A.go({ name: "onhand" });
  };
  // From All tasks a task is a step in (Back returns here); from tab to tab it is the same place.
  const show = (id: string) => (id === "" ? toAll() : open ? A.showTab(id) : A.go({ name: "task", id }));
  return (
    <div class="ftabs pin-tabs">
      <div class="ftabs-in" role="tablist" aria-label={t("sidebar.pinned")} ref={strip} onScroll={(e) => tuckUnder(e.currentTarget)} onKeyDown={tabKeys(["", ...row.tabs], open, show)}>
        <div class={`ftab all${all ? " on" : ""}`} data-tab="">
          <button type="button" class="ftab-b" role="tab" aria-selected={all} tabIndex={all || !row.tabs.includes(open) ? 0 : -1} aria-label={t("onhand.all")} onClick={toAll}>
            <span class="ftab-t">{t("onhand.lens.all")}</span>
          </button>
        </div>
        {row.tabs.map((id, i) => (
          <Tab key={id} id={id} start={i === 0 || row.starts.has(id)} front={id === open} focused open={() => show(id)} />
        ))}
      </div>
    </div>
  );
}

/** What scrolls sideways by itself keeps the finger (a table, code, a row of chips). */
function sideways(el: Element | null, stop: Element): boolean {
  for (let e = el; e && e !== stop; e = e.parentElement) if (e.scrollWidth > e.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true;
  return false;
}

/** A swipe on the transcript steps to the next or the previous tab; the screen's edges stay the system's Back. */
export function useTabSwipe(on: boolean, box: { current: HTMLElement | null }) {
  const id = A.route.name === "task" ? A.route.id : "";
  const does = on && rowNow().tabs.includes(id);
  useEffect(() => {
    const el = box.current;
    if (!el || !does) return;
    let from: { x: number; y: number } | null = null;
    const start = (e: TouchEvent) => {
      const p = e.touches[0]!;
      from = e.touches.length === 1 && p.clientX > 32 && p.clientX < innerWidth - 32 && !sideways(e.target as Element, el) ? { x: p.clientX, y: p.clientY } : null;
    };
    const end = (e: TouchEvent) => {
      const p = e.changedTouches[0]!;
      const f = from;
      from = null;
      if (!f || A.route.name !== "task") return;
      const dx = p.clientX - f.x;
      if (Math.abs(dx) < 64 || Math.abs(dx) < 2 * Math.abs(p.clientY - f.y) || !getSelection()?.isCollapsed) return;
      const all = rowNow().tabs;
      const next = all[all.indexOf(A.route.id) + (dx < 0 ? 1 : -1)];
      if (next) A.showTab(next);
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchend", end, { passive: true });
    return () => (el.removeEventListener("touchstart", start), el.removeEventListener("touchend", end));
  }, [does, id]);
}

/** The window's width, kept current: the columns' rules sit at 1040 and 1500, not on a media query the
 *  app already has, so the page re-renders as the window crosses them. */
export function useColumnWidth(): number {
  const read = () => (typeof innerWidth === "number" ? innerWidth : 1400);
  const [w, setW] = useState(read);
  useEffect(() => {
    const on = () => setW(read());
    addEventListener("resize", on);
    on();
    return () => removeEventListener("resize", on);
  }, []);
  return w;
}
