// D966 (d), D1154: the sidebar of 任务 / Tasks as parts and rows, from what the home sent: 置顶 / Pinned
// first, in the person's order, a pinned group with its tasks under it as its layout has them; then
// 进行中 / In progress (D1122: every task on its way across projects and Autos), 最近 / Recent (loose
// tasks and to-dos), each group, each project as an automatic group. A task stands once. The Autos are
// one place over the parts, never a part here. Any other change of state is a row's mark and words, never a part.
// Pure: sidebar.tsx draws it, the tests read it. The Mac's sidebarParts (apps/desktop/internal/views/sidebar.go) lays the same parts.
import type { KeepSheet, SidebarRef, SidebarTodo, SidebarView, TaskGroupView } from "@ducter/protocol";
import type { Task } from "./store.ts";

/** A part shows the finished (today and yesterday) up to five, then 还有 n 个做完的. */
export const SB_DONE_MAX = 5;
/** 进行中 / In progress shows this many, then 还有 n 个 (D1028). */
export const SB_WAY_MAX = 8;
/** The sidebar stands beside the board from here; narrower, the board's row of names. */
export const SB_FROM = 960;

/** What a row names: a task, an Auto, a to-do, or a pinned group or project. */
export type SbKind = SidebarRef["kind"] | "todo";
export type SbProject = { key: string; name: string; tasks: Task[] };
export interface SbItem {
  kind: SbKind;
  id: string;
  task?: Task;
  keep?: KeepSheet;
  /** D1234: in 进行中, the round that Auto is at work on: its row says how that stands, as a task's does. */
  round?: Task;
  todo?: SidebarTodo;
  group?: TaskGroupView;
  proj?: SbProject;
  /** The part it stands in. */
  part: string;
  /** A pinned group's own task or to-do, under its row (its part is the group's). */
  sub?: boolean;
  /** D1226: it reviews or tests the work in the row above, so it stands under it, stepped in. */
  under?: boolean;
  /** Whether a pinned group's row has its tasks listed under it (else it is folded). */
  open?: boolean;
  /** D1122: in 进行中, the Auto that carries it (its id), "" for what the person asked for. */
  carrier?: string;
  /** Finished: it recedes after the open rows (a pinned one stays where it is). */
  done: boolean;
  /** When it last came back to the person (ms). */
  at: number;
  /** D1245: on its way in a group: when its work was opened (ms), which orders it there. */
  began?: number;
}
export interface SbPart {
  /** "inprogress", "pinned", "recent", "group:<id>", "project:<key>", "auto". */
  key: string;
  name: string;
  group?: TaskGroupView;
  proj?: SbProject;
  rows: SbItem[];
  /** How many are on their way in it: 进行中's rows, a group's own (D1245). */
  n?: number;
}

export interface SbInput {
  /** On hand's tasks (every lane but the hidden one), each once. */
  tasks: Task[];
  /** A task not on the board (a pinned one long finished), by id. */
  task: (id: string) => Task | undefined;
  groups: TaskGroupView[];
  /** Groups put away (D454): not parts. */
  away: Set<string>;
  /** The board's projects, in core's order (no 不在项目里, no 电脑上的事). */
  projects: SbProject[];
  /** The project a task stands in ("" none). */
  projectOf: (t: Task) => string;
  keeps: KeepSheet[];
  sv: SidebarView;
  /** An Auto's own rounds, never rows (D966 (1)); the opened one and one that waits stay. */
  hidden: Set<string>;
  /** D1234: the Autos at work on a round now: one row each in 进行中, after the tasks. */
  autos?: { keep: KeepSheet; task: Task }[];
  finished: (t: Task) => boolean;
  /** D1122: on its way: at work, waiting on a named thing, or its round done with the person still in
   *  it; never one that waits for the person. */
  onWay: (t: Task) => boolean;
  /** Its round is done and the person is still in it (D1099): last in its group. */
  going: (t: Task) => boolean;
  /** When the work was opened (ms): the order in 进行中, so no row moves as steps land. */
  began: (t: Task) => number;
  at: (t: Task) => number;
  /** Midnight today (ms): what finished before is in 做过的事. */
  today: number;
  /** D1137: the task open on the right: it always has a row. */
  opened?: Task;
  names: { inprogress: string; pinned: string; recent: string };
  /** A group's tasks as its layout has them. */
  orderOf: (g: TaskGroupView) => string[];
  /** Whether a part (or a pinned group's row) is folded. */
  folded: (key: string) => boolean;
}

export const sbKey = (it: Pick<SbItem, "kind" | "id">) => `${it.kind}:${it.id}`;

/** A row's key in the list: a pinned group's own task, and that task pinned by itself too. */
export const sbRowKey = (it: SbItem) => `${it.sub ? "sub:" : ""}${sbKey(it)}`;

/** What a row is to a task: its own, or a pinned group's or project's that it is part of. */
export function sbRowOf(r: SbItem, id: string): "own" | "in" | "" {
  if (r.task?.id === id) return "own";
  if (r.group?.members.some((m) => "taskId" in m && m.taskId === id) || r.proj?.tasks.some((x) => x.id === id)) return "in";
  return "";
}

/** D1137: the one row raised is what is open on the right: the task's own (under its pinned group first,
 *  where it stands on the right), else the group's or the project's that holds it; the Auto's own, else
 *  the Autos' place; with neither, All tasks. */
export function sbRaised(parts: SbPart[], open: { task?: string; keep?: string; all?: boolean }): string {
  if (open.keep) return parts.some((p) => p.rows.some((r) => r.keep?.id === open.keep)) ? `keep:${open.keep}` : "place:auto";
  if (!open.task) return open.all ? "place:all" : "";
  const rows = parts.flatMap((p) => p.rows);
  const own = rows.filter((r) => sbRowOf(r, open.task!) === "own");
  const r = own.find((x) => x.sub) ?? own[0] ?? rows.find((x) => sbRowOf(x, open.task!) === "in");
  return r ? sbRowKey(r) : "";
}

/** D966 (1), D1028 (3): the tasks that are an Auto's own rounds (its page holds them). A piece of work
 *  handed to it is a task of its own, and a row. */
export function roundIds(keeps: KeepSheet[]): Set<string> {
  const out = new Set<string>();
  for (const k of keeps) {
    const handed = new Set(k.run === "perItem" ? (k.items ?? []).map((x) => x.taskId) : []);
    for (const id of k.taskIds) if (!handed.has(id)) out.add(id);
  }
  return out;
}

/** D1028 (2): who carries a task: the Auto it was handed to, or "" (你交代的 / You asked). */
export function carrierOf(keeps: KeepSheet[], id: string): string {
  return keeps.find((k) => k.run === "perItem" && (k.items ?? []).some((x) => x.taskId === id))?.id ?? "";
}

/** 进行中 in order: what the person asked for, then each Auto's; in each, the newest opened first and a
 *  round that is done last. When work was opened never changes, so a step landing moves no row. */
export function wayOrder(rows: SbItem[], i: Pick<SbInput, "keeps" | "going" | "began">): SbItem[] {
  const at = new Map(i.keeps.map((k, n) => [k.id, n + 1]));
  const rank = (r: SbItem) => (r.carrier ? (at.get(r.carrier) ?? 0) : 0);
  return standUnder([...rows].sort((x, y) => rank(x) - rank(y) || Number(i.going(x.task!)) - Number(i.going(y.task!)) || i.began(y.task!) - i.began(x.task!) || (x.id < y.id ? -1 : 1)), i.began);
}

/** D1226: a review or a test stands right under the work it is about, in the order they were opened, when both are
 *  in the part (and, in 进行中, carried by the same Auto); alone it keeps its place, and its word says what it is. */
export function standUnder(rows: SbItem[], began: (t: Task) => number): SbItem[] {
  const work = new Map(rows.flatMap((r) => (r.task && !r.sub ? [[r.task.id, r] as const] : [])));
  const under = new Map<SbItem, SbItem[]>();
  for (const r of rows) {
    const w = r.sub || r.done ? undefined : work.get(r.task?.card?.role?.of ?? "");
    if (!w || w === r || work.has(w.task!.card?.role?.of ?? "") || w.done || (w.carrier ?? "") !== (r.carrier ?? "")) continue;
    under.set(w, [...(under.get(w) ?? []), r]);
  }
  const moved = new Set([...under.values()].flat());
  return rows.flatMap((r) => (moved.has(r) ? [] : [r, ...(under.get(r) ?? []).sort((a, b) => began(a.task!) - began(b.task!)).map((x) => ({ ...x, under: true }))]));
}

/** ⌥↑ ⌥↓: the rows with `key`'s one place up or down. A work and the checks standing under it are one block, whichever
 *  of them is moved or passed: they are drawn together wherever they are kept. Undefined: it is at the end. */
export function sbStepped(rows: SbItem[], at: (r: SbItem) => boolean, by: number): SbItem[] | undefined {
  const blocks: SbItem[][] = [];
  for (const r of rows) r.under && blocks.length ? blocks.at(-1)!.push(r) : blocks.push([r]);
  const i = blocks.findIndex((b) => b.some(at));
  const j = i + by;
  if (i < 0 || j < 0 || j >= blocks.length) return undefined;
  [blocks[i], blocks[j]] = [blocks[j]!, blocks[i]!];
  return blocks.flat();
}

/** The board laid into the person's parts; a part with no rows is left out (a group the person made stays). */
export function sidebarParts(i: SbInput): SbPart[] {
  const sv = i.sv;
  const byId = new Map<string, Task>();
  for (const x of i.tasks) if (!byId.has(x.id) && !i.hidden.has(x.id)) byId.set(x.id, x);
  const groups = i.groups.filter((g) => !i.away.has(g.id));
  const memberOf = new Map<string, string>();
  for (const g of groups) for (const m of g.members) if ("taskId" in m) memberOf.set(m.taskId, g.id);
  const parts = new Map<string, SbPart>();
  const order = ["pinned", "inprogress", "recent"];
  parts.set("pinned", { key: "pinned", name: i.names.pinned, rows: [] });
  parts.set("inprogress", { key: "inprogress", name: i.names.inprogress, rows: [] });
  parts.set("recent", { key: "recent", name: i.names.recent, rows: [] });
  for (const g of groups) {
    const k = `group:${g.id}`;
    parts.set(k, { key: k, name: g.name, group: g, rows: [] });
    order.push(k);
  }
  for (const p of i.projects) {
    const k = `project:${p.key}`;
    if (parts.has(k)) continue;
    parts.set(k, { key: k, name: p.name, proj: p, rows: [] });
    order.push(k);
  }

  const used = new Set<string>();
  const todoRow = (td: SidebarTodo, part: string): SbItem => ({ kind: "todo", id: td.id, todo: td, part, done: !!td.doneAt, at: Date.parse(td.at) || 0 });
  // 置顶 / Pinned, in the person's order; a pinned task stays after it finishes.
  for (const p of sv.pins) {
    const it: SbItem = { kind: p.kind, id: p.id, part: "pinned", done: false, at: 0 };
    if (p.kind === "task") {
      const x = byId.get(p.id) ?? i.task(p.id);
      if (!x) continue;
      it.task = x;
      it.done = i.finished(x);
      it.at = i.at(x);
    } else if (p.kind === "group") {
      const g = parts.get(`group:${p.id}`)?.group;
      if (!g) continue;
      it.group = g;
    } else if (p.kind === "project") {
      const pr = parts.get(`project:${p.id}`)?.proj;
      if (!pr) continue;
      it.proj = pr;
    } else if (p.kind === "keep") {
      const k = i.keeps.find((x) => x.id === p.id);
      if (!k) continue;
      it.keep = k;
    } else continue;
    used.add(sbKey(it));
    const rows = parts.get("pinned")!.rows;
    rows.push(it);
    if (!it.group) continue;
    // D1154: a pinned group's own tasks stand under it, and nowhere else.
    const part = `group:${it.group.id}`;
    it.open = !i.folded(part);
    for (const id of i.orderOf(it.group)) {
      const x = byId.get(id) ?? i.task(id);
      if (!x) continue;
      used.add(`task:${id}`);
      if (it.open) rows.push({ kind: "task", id, task: x, part, sub: true, done: i.finished(x), at: i.at(x) });
    }
    if (it.open) rows.push(...sv.todos.filter((td) => td.groupId === it.id).map((td) => ({ ...todoRow(td, part), sub: true })).sort((a, b) => Number(a.done) - Number(b.done) || b.at - a.at));
  }
  for (const x of byId.values()) {
    if (used.has(`task:${x.id}`)) continue;
    const done = i.finished(x);
    const at = i.at(x);
    // D1245: a group is whole: what is on its way in it stands there, and 进行中 has the rest. A review goes
    // where the work it reviews is.
    const g = memberOf.get(x.id) ?? memberOf.get(x.card?.role?.of ?? "");
    const own = g ? parts.get(`group:${g}`) : undefined;
    if (i.onWay(x)) {
      if (own && !used.has(own.key)) {
        own.n = (own.n ?? 0) + 1;
        own.rows.push({ kind: "task", id: x.id, task: x, part: own.key, done: false, at, began: i.began(x) });
        continue;
      }
      parts.get("inprogress")!.rows.push({ kind: "task", id: x.id, task: x, part: "inprogress", carrier: carrierOf(i.keeps, x.id), done: false, at });
      continue;
    }
    // D1082: yesterday's finished stay too; before that it is in 做过的事, found by ⌘K.
    if (done && at < i.today - 24 * 3_600_000) continue;
    let part = "recent";
    const pk = i.projectOf(x);
    if (own) part = own.key;
    else if (pk && parts.has(`project:${pk}`)) part = `project:${pk}`;
    // A pinned group or project: its one row in 置顶 stands for its tasks.
    if (part.startsWith("group:") && used.has(`group:${part.slice(6)}`)) continue;
    if (part.startsWith("project:") && used.has(`project:${part.slice(8)}`)) continue;
    parts.get(part)!.rows.push({ kind: "task", id: x.id, task: x, part, done, at });
  }
  // D1137: a task finished long ago, put away, or one whose PR another row holds stands in 最近 while it is open.
  const o = i.opened;
  if (o && ![...parts.values()].some((p) => p.rows.some((r) => sbRowOf(r, o.id)))) parts.get("recent")!.rows.push({ kind: "task", id: o.id, task: o, part: "recent", done: i.finished(o), at: i.at(o) });
  for (const td of sv.todos) {
    let part = "recent";
    if (td.groupId && used.has(`group:${td.groupId}`)) continue;
    if (td.groupId && parts.has(`group:${td.groupId}`)) part = `group:${td.groupId}`;
    else if (td.projectKey && parts.has(`project:${td.projectKey}`)) part = `project:${td.projectKey}`;
    parts.get(part)!.rows.push(todoRow(td, part));
  }
  // D1245: a group with an open task (on its way, or waiting for the person) stands over 进行中; one all done
  // stays under 最近.
  const stands = (k: string) => (k === "pinned" ? 0 : parts.get(k)!.group && parts.get(k)!.rows.some((r) => r.task && !r.done) ? 1 : 2);
  order.sort((x, y) => stands(x) - stands(y));
  const out: SbPart[] = [];
  for (const k of order) {
    const p = parts.get(k)!;
    if (k === "inprogress") {
      p.rows = wayOrder(p.rows, i);
      // D1234: after the tasks, unless the Auto is pinned or the round opened now has its own row.
      for (const { keep, task } of i.autos ?? []) if (!used.has(`keep:${keep.id}`) && !used.has(`task:${task.id}`) && !p.rows.some((r) => r.id === task.id)) p.rows.push({ kind: "keep", id: keep.id, keep, round: task, part: k, done: false, at: 0 });
      p.n = p.rows.length;
    }
    else if (k !== "pinned") p.rows = standUnder(sbOrder(p.rows, sv.order[k] ?? []), i.began);
    // A group the person made stays with nothing in it, unless its row in 置顶 stands for it.
    const mine = p.group?.by === "you" && !used.has(`group:${p.group.id}`);
    if (!p.rows.length && !mine) continue;
    out.push(p);
  }
  return out;
}

/** Open rows first, then today's finished. Among the open, what the person never dragged comes first: what is on
 *  its way in the order it was opened (so a step moves no row), then newest come-back first, then the person's order; the finished newest first. */
export function sbOrder(rows: SbItem[], kept: string[]): SbItem[] {
  const pos = new Map(kept.map((id, n) => [id, n + 1]));
  return [...rows].sort((x, y) => {
    if (x.done !== y.done) return x.done ? 1 : -1;
    if (x.done) return y.at - x.at;
    const px = pos.get(x.id) ?? 0;
    const py = pos.get(y.id) ?? 0;
    if (!px && !py) return (y.began ?? 0) - (x.began ?? 0) || y.at - x.at;
    if (!px || !py) return px ? 1 : -1;
    return px - py;
  });
}

/** No heads at all while there is one kind of thing (D966), or one task on its way and nothing else (D1028). */
export const sbHeads = (parts: SbPart[]) => !(parts.length === 1 && (parts[0]!.key === "recent" || (parts[0]!.key === "inprogress" && parts[0]!.rows.length === 1)));

/** D1234: what is left of 进行中 past eight: a row that must be seen (at work, opened, a PR in trouble) keeps
 *  its place, and the fold takes only what waits. One left over is a row, never a fold of one. */
export function wayFold<T>(rows: T[], more: boolean, kept: (r: T) => boolean): { rows: T[]; folded: number } {
  const shown = more ? rows : rows.filter((r, n) => n < SB_WAY_MAX || kept(r));
  return rows.length - shown.length < 2 ? { rows, folded: 0 } : { rows: shown, folded: rows.length - shown.length };
}

/** A part's rows as drawn: the open ones, then today's finished up to five unless opened. */
export function sbShown(p: SbPart, more: boolean, kept: (r: SbItem) => boolean = () => false): { rows: SbItem[]; folded: number } {
  if (p.key === "pinned") return { rows: p.rows, folded: 0 };
  if (p.key === "inprogress") return wayFold(p.rows, more, kept);
  const open = p.rows.filter((r) => !r.done);
  const done = p.rows.filter((r) => r.done);
  const shown = more || done.length <= SB_DONE_MAX ? done : done.filter((r, n) => n < SB_DONE_MAX || kept(r));
  return { rows: [...open, ...shown], folded: done.length - shown.length };
}

/** The dragged task with the checks drawn under it: a work goes to another group with its reviews (D1226). */
export function takenAlong(it: SbItem, rows: readonly SbItem[]): string[] {
  if (!it.task) return [];
  const own = it.under ? [] : rows.filter((r) => r.under && r.part === it.part && r.task?.card?.role?.of === it.task!.id);
  return [...new Set([it.task.id, ...own.map((r) => r.task!.id)])];
}

/** The ids of a part in their order after `id` moved by `by` (⌥↑ ⌥↓) or onto `to`'s place. */
export function sbMoved(rows: SbItem[], id: string, to: number): string[] {
  const ids = rows.filter((r) => !r.done).map((r) => r.id);
  const from = ids.indexOf(id);
  if (from < 0) return ids;
  ids.splice(from, 1);
  ids.splice(Math.max(0, Math.min(ids.length, to)), 0, id);
  return ids;
}
