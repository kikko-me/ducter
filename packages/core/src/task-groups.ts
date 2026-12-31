// D360: groups of tasks that are one piece of work, and their line. See protocol/src/task-groups.ts
// for the shapes and design/on-hand.md §Groups for what the person sees.
//
// The line: members of a one-by-one group that work in the same folder on the same computer run one
// after another. A later one is held here (its whole task_open input, no task yet, no agent spent);
// it opens when every member before it in that folder is done, from the last one's unmerged branch.
// A member that ends without being done (failed, put down) stops the line: what is held after it
// waits for the person (go on with the next, or drop the rest). A member that needs the person, or
// waits, simply hasn't ended: the line waits with it. Members elsewhere (another folder, another
// computer, no place) never wait for each other.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Bodies, GroupHandView, LogEvent, Place, SourceItemRef, TaskCard, TaskGroupFrame, TaskGroupView, GroupMember, GroupOrder } from "@ducter/protocol";
import { GROUP_CHECKS_MAX, GROUP_FULL, GROUP_MEMBERS_MAX, GROUP_NAME_MAX, GROUPS_MAX, HAND_MAX, isHeld, ownGroup } from "@ducter/protocol";
import type { Runner, TaskRegistry } from "@ducter/protocol/src/internal.ts";
import { isActive } from "./registry.ts";

export const GROUPS_FILE = "task-groups.json";

/** What a held member opens with: task_open's input, kept until its turn. */
export type HeldOpen = Parameters<Runner["openTask"]>[0];

/** D385: a held part of a hand-over carries the to-dos its task is bound to when it opens. */
type Held = { key: string; title: string; at: string; open: HeldOpen; device?: string; bind?: SourceItemRef[]; line?: string };
type Rec = Omit<TaskGroupView, "members"> & { members: ({ taskId: string; line?: string } | Held)[]; doneAt?: string; /** D1137: its name is only its first task's, which nobody chose. */ titled?: true };

export interface TaskGroups {
  /** On hand's view: groups with two or more members, held ones by title only. */
  list(): TaskGroupView[];
  /** The group a task is in. */
  of(taskId: string): TaskGroupView | undefined;
  /** The partner's group by its name (task_open's `group`), this persona's live ones first. */
  named(persona: string, name: string): TaskGroupView | undefined;
  /** Whether a task_open into this group at this place would be held (another in its folder is ahead). */
  wouldHold(persona: string, name: string, place: Place | undefined): boolean;
  /**
   * task_open with a group: joins (or makes) the group; opens now, or holds it in line. Returns the
   * card when it opened, else where it waits.
   */
  open(persona: string, name: string, input: HeldOpen): Promise<{ card: TaskCard; group: TaskGroupView } | { held: true; key: string; after: string; group: TaskGroupView }>;
  /** Puts an existing task into a group by name (an early-opened first member, the person's words). */
  join(persona: string, name: string, taskIds: string[], by: "partner" | "you"): TaskGroupView | { error: string };
  /** A client's frame (On hand's hand path). */
  frame(f: TaskGroupFrame): Promise<{ ok: true; group?: TaskGroupView } | { ok: false; error: string }>;
  /** A Log event: a task ended, so the line may move. */
  onEvent(e: LogEvent): void;
  /** Opens what is due (after a restart, or a change of order). */
  pump(): Promise<void>;
  /** D385: a hand-over's group (kept with one member, or none while its plan is being made). */
  create(persona: string, name: string, o: { order: GroupOrder; hand: GroupHandView }): TaskGroupView;
  /** D385: parts held in line (they open by the group's order: one by one, or `hand.cap` at a time). */
  hold(groupId: string, parts: { open: HeldOpen; bind?: SourceItemRef[]; line?: string }[]): TaskGroupView | undefined;
  /** D385: a task that already opened, into the group (first: at the front, the plan's part). */
  attach(groupId: string, taskId: string, first?: boolean): TaskGroupView | undefined;
  /** D385: the hand-over's record changed (its plan, its review). */
  setHand(groupId: string, patch: Partial<GroupHandView>): TaskGroupView | undefined;
  get(groupId: string): TaskGroupView | undefined;
  /** D385: a live hand-over group on this subject (加进「{group}」). */
  onSubject(persona: string, subject: string): TaskGroupView | undefined;
  /** D1137: the tasks of a group of the person's that nobody named and that holds one task or none: it says nothing its task doesn't. */
  spent(groupId: string, laid?: string[]): string[] | undefined;
  /** D1137: a task opened again as another: it takes the old one's place in its group. */
  swap(oldId: string, newId: string): void;
}

export interface TaskGroupsDeps {
  dataDir: string;
  tasks: TaskRegistry;
  runner: () => Pick<Runner, "openTask"> | undefined;
  now?: () => number;
  changed?: () => void;
  newId?: () => string;
  /** D385: a held part opened as this task (bind it to its to-dos). */
  opened?: (taskId: string, bind: SourceItemRef[], group: TaskGroupView) => void;
  /** D638: a held part could not open (no agent, the computer away): said where the person looks. */
  heldFailed?: (groupId: string, key: string, error: string, bind?: SourceItemRef[]) => void;
  /** D426: a held member opened as this task (its lines under the message go with it). */
  heldOpened?: (key: string, taskId: string) => void;
}

const clean = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, GROUP_NAME_MAX);
const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
const expand = (p: string) => p.replace(/\/+$/, "");
/** A part that is done for the line: its result came back (done_claimed is a task's done until it is merged, D216). */
export const doneForLine = (a: string | undefined) => a === "done" || a === "done_claimed" || a === "superseded";

/** Which line a place is in: its folder on its computer; none for a task with no folder. */
export function lineOf(place: Place | undefined): string | undefined {
  if (!place) return undefined;
  const dev = ("device" in place && place.device) || "local";
  if (place.kind === "repo") return `${dev}:${expand(place.repoPath)}`;
  if (place.kind === "folder") return `${dev}:${expand(place.path)}`;
  return undefined;
}

export function createTaskGroups(d: TaskGroupsDeps): TaskGroups {
  const file = join(d.dataDir, GROUPS_FILE);
  const now = d.now ?? Date.now;
  let seq = 0;
  const newId = d.newId ?? (() => `g${now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`);
  let groups: Rec[] = [];
  if (existsSync(file))
    try {
      const j = JSON.parse(readFileSync(file, "utf8")) as { groups?: Rec[] };
      groups = Array.isArray(j.groups) ? j.groups.filter((g) => g && typeof g.id === "string" && Array.isArray(g.members)) : [];
    } catch (err) {
      console.warn(`[groups] ${file} is unreadable; starting empty:`, (err as Error).message);
    }
  const save = () => {
    // The oldest finished groups go first when there are too many.
    if (groups.length > GROUPS_MAX) groups = [...groups.filter((g) => !g.doneAt), ...groups.filter((g) => g.doneAt).sort((a, b) => (b.doneAt! < a.doneAt! ? -1 : 1))].slice(0, GROUPS_MAX);
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify({ version: 1, groups }) + "\n", { mode: 0o600 });
    renameSync(tmp, file);
    d.changed?.();
  };
  const iso = () => new Date(now()).toISOString();
  const card = (id: string) => d.tasks.get(id);
  const view = (g: Rec): TaskGroupView => ({
    id: g.id,
    name: g.name,
    order: g.order,
    by: g.by,
    ...(g.named ? { named: true as const } : {}),
    persona: g.persona,
    createdAt: g.createdAt,
    ...(g.stopped ? { stopped: g.stopped } : {}),
    ...(g.hand ? { hand: g.hand } : {}),
    ...(g.filed ? { filed: g.filed } : {}),
    members: g.members.map((m): GroupMember => (isHeld(m as GroupMember) ? { key: (m as Held).key, title: (m as Held).title, at: (m as Held).at, ...((m as Held).device ? { device: (m as Held).device } : {}) } : { taskId: (m as { taskId: string }).taskId })),
  });
  /** Whether a name is only this task's own title, cut short. */
  const titleOf = (name: string, taskId: string) => {
    const n = name.replace(/…$/, "").trim();
    return n.length > 3 && !!card(taskId)?.title.includes(n);
  };
  const placeOfMember = (m: Rec["members"][number]): Place | undefined => ("key" in m ? m.open.place : card(m.taskId)?.place);
  const groupOf = (taskId: string) => groups.find((g) => g.members.some((m) => !("key" in m) && m.taskId === taskId));
  const live = (g: Rec) => !g.doneAt;
  const named = (persona: string, name: string) => {
    const n = clean(name);
    // D966: a group the person made stays theirs after its tasks are done, so a filing still finds it.
    return groups.find((g) => (live(g) || g.by === "you") && g.persona === persona && same(g.name, n));
  };

  /** D385: a hand-over's line: its folder, or the group itself when the part has none (one after another means it). */
  const lineIn = (g: Rec, m: Rec["members"][number]) => (g.hand && m.line ? `${g.id}:${m.line}` : undefined) ?? lineOf(placeOfMember(m)) ?? (g.hand ? `group:${g.id}` : undefined);
  /** D385: the plan's own part never holds a line (it changes nothing, so nothing starts from its branch). */
  const isPlan = (g: Rec, m: Rec["members"][number]) => !!g.hand?.plan && !("key" in m) && m.taskId === g.hand.plan.taskId;

  /** The member a held one waits for: the nearest one before it in its line, or none. */
  function ahead(g: Rec, i: number): Rec["members"][number] | undefined {
    if (g.order === "side_by_side") return undefined;
    const line = lineIn(g, g.members[i]!);
    if (!line) return undefined;
    for (let k = i - 1; k >= 0; k--) {
      const m = g.members[k]!;
      if (isPlan(g, m)) continue;
      if (lineIn(g, m) === line) return m;
    }
    return undefined;
  }

  /** D385: side by side with a cap: how many of its parts are working now. */
  const working = (g: Rec) => g.members.filter((m) => !("key" in m) && !isPlan(g, m) && (() => { const c = card(m.taskId); return !!c && isActive(c.attention) && !doneForLine(c.attention); })()).length;

  /** Whether what is ahead lets this one start: nothing ahead, or it is a task that is done. */
  function clear(g: Rec, i: number): "go" | "wait" | { stop: string; why: "failed" | "dropped" } {
    const a = ahead(g, i);
    if (!a) return "go";
    if ("key" in a) return "wait";
    const c = card(a.taskId);
    if (!c) return "go"; // a task the registry no longer knows can't hold the line
    if (doneForLine(c.attention)) return "go";
    if (isActive(c.attention)) return "wait";
    return { stop: a.taskId, why: c.attention === "failed" ? "failed" : "dropped" };
  }

  /** The held member's input, from the one before it in its line: its unmerged branch, and a line in the brief. */
  function withBefore(g: Rec, i: number, h: Held): HeldOpen {
    const a = ahead(g, i);
    const prev = a && !("key" in a) ? card(a.taskId) : undefined;
    const inLine = g.members.filter((m) => !isPlan(g, m) && lineIn(g, m) === lineIn(g, h));
    const step = inLine.indexOf(g.members[i]!) + 1;
    const of = inLine.length;
    let place = h.open.place;
    let from = "";
    if (prev && prev.place.kind === "repo" && place?.kind === "repo" && prev.place.branch && prev.integrated?.act !== "merge") {
      place = { ...place, baseBranch: prev.place.branch };
      from = ` It starts from the branch of the one before it ("${prev.title}", ${prev.place.branch}), which isn't merged yet.`;
    } else if (prev) from = ` The one before it ("${prev.title}") is done${prev.integrated?.act === "merge" ? " and merged" : ""}.`;
    const said = prev?.lastReport?.summary ? ` What it reported: ${prev.lastReport.summary.slice(0, 600)}` : "";
    const head = g.order === "side_by_side" ? `This is one part of "${g.name}", several pieces of work done side by side.` : `This is part ${step} of ${of} of "${g.name}", one piece of work done one task after another.${from}${said}`;
    return { ...h.open, ...(place ? { place } : {}), brief: `${head}\n\n${h.open.brief}` };
  }

  let pumping: Promise<void> | undefined;
  let again = false;
  async function pump(): Promise<void> {
    if (pumping) return void (again = true);
    pumping = (async () => {
      do {
        again = false;
        let touched = false;
        for (const g of groups) {
          if (!live(g)) continue;
          for (let i = 0; i < g.members.length; i++) {
            const m = g.members[i]!;
            if (!("key" in m)) continue;
            // D385: side by side, at most the hand-over's cap at once (the next opens when one ends).
            if (g.order === "side_by_side" && g.hand?.cap && working(g) >= g.hand.cap) break;
            const c = clear(g, i);
            if (c === "wait") continue;
            if (typeof c === "object") {
              if (!g.stopped || g.stopped.taskId !== c.stop) (g.stopped = { taskId: c.stop, why: c.why }), (touched = true);
              continue;
            }
            const r = d.runner();
            if (!r) break; // no agent yet: the next event or restart opens it
            try {
              const opened = await r.openTask(withBefore(g, i, m));
              g.members[i] = { taskId: opened.taskId, ...(m.line ? { line: m.line } : {}) };
              touched = true;
              if (m.bind?.length) d.opened?.(opened.taskId, m.bind, view(g));
              d.heldOpened?.(m.key, opened.taskId);
            } catch (err) {
              console.warn(`[groups] couldn't open "${m.title}" in "${g.name}":`, (err as Error).message);
              d.heldFailed?.(g.id, m.key, (err as Error).message, m.bind);
              break;
            }
          }
          if (g.stopped) {
            const s = card(g.stopped.taskId);
            if (s && (doneForLine(s.attention) || isActive(s.attention))) delete g.stopped, (touched = true), (again = true);
          }
          // Finished: every member a task that has ended (kept for the board's day, pruned later).
          const waitingPlan = !!g.hand?.plan && g.hand.plan.state !== "going" && g.hand.plan.state !== "failed";
          const ended = !waitingPlan && g.members.length > 0 && g.members.every((x) => !("key" in x) && (() => { const c = card(x.taskId); return !c || doneForLine(c.attention) || !isActive(c.attention); })());
          if (ended && !g.doneAt) (g.doneAt = iso()), (touched = true);
          if (!ended && g.doneAt) delete g.doneAt, (touched = true);
          // D385: 一起过目 / Review together, once every part (not the plan) came back done.
          if (g.hand && g.hand.review !== "sent") {
            const parts = g.members.filter((x) => !isPlan(g, x));
            const going = !g.hand.plan || g.hand.plan.state === "going";
            const ready = going && (parts.length > 0 || !!g.hand.fixed?.length) && parts.every((x) => !("key" in x) && doneForLine(card(x.taskId)?.attention));
            if (ready && g.hand.review !== "ready") (g.hand = { ...g.hand, review: "ready" }), (touched = true);
            if (!ready && g.hand.review === "ready") (g.hand = { ...g.hand }), delete g.hand.review, (touched = true);
          }
        }
        if (touched) save();
      } while (again);
    })().finally(() => {
      pumping = undefined;
      // A pump asked for after the last pass (a change made while it ran) runs now.
      if (again) (again = false), void pump();
    });
    return pumping;
  }

  function make(persona: string, name: string, by: "partner" | "you"): Rec {
    const g: Rec = { id: newId(), name: clean(name) || "…", order: "one_by_one", by, persona, members: [], createdAt: iso() };
    groups.push(g);
    return g;
  }

  /**
   * D1257: why these don't fit in the group (none: a new one), or nothing when they do. Its works count to
   * GROUP_MEMBERS_MAX; a review or test of a work in it counts apart. A role core's cheap reading gave counts
   * too: read wrongly, it only leaves more room.
   */
  function noRoom(g: Rec | undefined, taskIds: string[], held?: HeldOpen): string | undefined {
    const inside = (g?.members ?? []).flatMap((m) => ("key" in m ? [] : [m.taskId]));
    const ids = new Set([...inside, ...taskIds]);
    const isCheck = (id: string) => ((of) => !!of && of !== id && ids.has(of))(card(id)?.role?.of);
    const count = (list: string[]) => ((checks) => ({ checks, works: list.length - checks }))(list.filter(isCheck).length);
    const all = count([...ids]);
    const had = count(inside);
    const line = g?.members.filter((m) => "key" in m).length ?? 0;
    const more = held ? (held.checks?.task && ids.has(held.checks.task) ? { works: 0, checks: 1 } : { works: 1, checks: 0 }) : { works: 0, checks: 0 };
    // Only what grows is held to its bound: a hand-over's group may stand past it already.
    if (all.works + more.works > had.works && all.works + more.works + line > GROUP_MEMBERS_MAX) return `${GROUP_FULL} a group holds at most ${GROUP_MEMBERS_MAX} tasks (reviews and tests of them don't count); nothing changed`;
    if (all.checks + more.checks > had.checks && all.checks + more.checks > GROUP_CHECKS_MAX) return `${GROUP_FULL} a group holds at most ${GROUP_CHECKS_MAX} reviews and tests; nothing changed`;
    return undefined;
  }

  function take(taskIds: string[], into: Rec) {
    for (const id of taskIds) {
      const was = groupOf(id);
      if (was === into) continue;
      if (was) was.members = was.members.filter((m) => "key" in m || m.taskId !== id);
      into.members.push({ taskId: id });
    }
    // A group left with one member is no longer a group (a hand-over's keeps its record).
    // D966: a group the person made stays until they take it apart, even with one task or none.
    groups = groups.filter((g) => g === into || g.hand || ownGroup(g) || g.members.length >= 2 || g.members.some((m) => "key" in m));
  }

  const api: TaskGroups = {
    // D638: a failed hand-over (nothing opened) keeps its card too, so the failure is said.
    list: () => groups.filter((g) => ownGroup(g) || g.members.length >= 2 || (g.hand && (g.members.length >= 1 || !!g.hand.error))).map(view),
    create(persona, name, o) {
      const g = make(persona, name, "you");
      g.order = o.order;
      g.hand = o.hand;
      save();
      return view(g);
    },
    hold(groupId, parts) {
      const g = groups.find((x) => x.id === groupId);
      if (!g) return undefined;
      for (const p of parts) {
        const key = `h${newId()}`;
        // The person's Go was for every to-do: past what one hand-over takes, it goes back and is said.
        if (g.members.length >= HAND_MAX) {
          d.heldFailed?.(g.id, key, `a group holds at most ${HAND_MAX} to-dos`, p.bind);
          continue;
        }
        g.members.push({ key, title: p.open.title, at: iso(), open: p.open, ...(p.bind?.length ? { bind: p.bind } : {}), ...(p.line ? { line: p.line } : {}) });
      }
      delete g.doneAt;
      save();
      void pump();
      return view(g);
    },
    attach(groupId, taskId, first) {
      const g = groups.find((x) => x.id === groupId);
      if (!g) return undefined;
      const was = groupOf(taskId);
      if (was && was !== g) was.members = was.members.filter((m) => "key" in m || m.taskId !== taskId);
      if (!g.members.some((m) => !("key" in m) && m.taskId === taskId)) {
        if (first) g.members.unshift({ taskId });
        else g.members.push({ taskId });
      }
      delete g.doneAt;
      save();
      return view(g);
    },
    setHand(groupId, patch) {
      const g = groups.find((x) => x.id === groupId);
      if (!g || !g.hand) return undefined;
      g.hand = { ...g.hand, ...patch };
      for (const k of Object.keys(patch) as (keyof GroupHandView)[]) if (patch[k] === undefined) delete g.hand[k];
      save();
      void pump();
      return view(g);
    },
    spent(groupId, laid = []) {
      const g = groups.find((x) => x.id === groupId);
      if (!g || g.by !== "you" || g.hand || g.members.length > 1 || g.members.some((m) => "key" in m)) return undefined;
      const left = g.members.flatMap((m) => ("key" in m ? [] : [m.taskId]));
      // One from before this was kept: told by the tasks its columns held.
      if (!g.titled && ![...left, ...laid].some((id) => titleOf(g.name, id))) return undefined;
      return left.length ? left : laid.filter((id) => ((c) => !!c && c.attention !== "superseded" && c.attention !== "dropped")(card(id)));
    },
    swap(oldId, newId) {
      const g = groupOf(oldId);
      if (!g || groupOf(newId)) return;
      g.members = g.members.map((m) => (!("key" in m) && m.taskId === oldId ? { ...m, taskId: newId } : m));
      save();
    },
    get: (groupId) => ((g) => (g ? view(g) : undefined))(groups.find((x) => x.id === groupId)),
    onSubject(persona, subject) {
      const k = subject.toLocaleLowerCase().replace(/[\s\u00b7\u30fb_-]+/g, "");
      if (!k) return undefined;
      const g = groups.find((x) => live(x) && x.hand && !x.hand.error && x.persona === persona && x.hand.review !== "sent" && (x.hand.subject ?? x.name).toLocaleLowerCase().replace(/[\s\u00b7\u30fb_-]+/g, "") === k);
      return g ? view(g) : undefined;
    },
    of: (taskId) => ((g) => (g ? view(g) : undefined))(groupOf(taskId)),
    named: (persona, name) => ((g) => (g ? view(g) : undefined))(named(persona, name)),
    wouldHold(persona, name, place) {
      const g = named(persona, name);
      // D966: a group the person made holds its tasks side by side; filing into it never holds one.
      if (!g || g.order === "side_by_side" || g.by === "you") return false;
      const line = lineOf(place);
      if (!line) return false;
      return g.members.some((m) => {
        if (lineOf(placeOfMember(m)) !== line) return false;
        if ("key" in m) return true;
        const c = card(m.taskId);
        return !!c && !doneForLine(c.attention);
      });
    },
    async open(persona, name, input) {
      const full = noRoom(named(persona, name), [], input);
      if (full) throw new Error(full.slice(GROUP_FULL.length + 1));
      const g = named(persona, name) ?? make(persona, name, "partner");
      if (api.wouldHold(persona, g.name, input.place)) {
        const key = `h${newId()}`;
        const prev = [...g.members].reverse().find((m) => lineOf(placeOfMember(m)) === lineOf(input.place));
        const prevDev = prev ? (("device" in (placeOfMember(prev) ?? {}) && (placeOfMember(prev) as { device?: string }).device) || "local") : "local";
        const dev = (input.place && "device" in input.place && input.place.device) || "local";
        g.members.push({ key, title: input.title, at: iso(), open: input, ...(dev !== prevDev ? { device: dev } : {}) });
        delete g.doneAt;
        save();
        const after = prev ? ("key" in prev ? prev.title : (card(prev.taskId)?.title ?? "")) : "";
        return { held: true, key, after, group: view(g) };
      }
      const c = await d.runner()!.openTask(input);
      g.members.push({ taskId: c.taskId });
      delete g.doneAt;
      save();
      return { card: c, group: view(g) };
    },
    join(persona, name, taskIds, by) {
      const ids = taskIds.filter((id) => card(id));
      if (!ids.length) return { error: "no such task" };
      const full = noRoom(named(persona, name), ids);
      if (full) return { error: full };
      const g = named(persona, name) ?? make(persona, name, by);
      take(ids, g);
      if (!groups.includes(g)) return { error: "a group needs two tasks" };
      // D966 (3): the partner filed a new task into the person's own group: one quiet line with 撤销.
      if (g.by === "you" && by === "partner") g.filed = { taskId: ids[0]!, at: iso() };
      delete g.doneAt;
      save();
      return view(g);
    },
    async frame(f) {
      const g = f.groupId ? groups.find((x) => x.id === f.groupId) : undefined;
      if (f.op !== "make" && !g) return { ok: false, error: "That group isn't there any more." };
      switch (f.op) {
        case "make": {
          const ids = (f.taskIds ?? []).filter((id) => typeof id === "string" && card(id));
          // D966: 新建分组… makes a group of the person's own from one row, or from a name alone.
          const name = clean(f.name);
          if (!ids.length && !name) return { ok: false, error: "A group needs a name or a task." };
          const full = noRoom(undefined, ids);
          if (full) return { ok: false, error: full };
          const persona = ids.length ? card(ids[0]!)!.persona : (f.persona ?? "default");
          const n = make(persona, name || card(ids[0]!)!.title.slice(0, GROUP_NAME_MAX), "you");
          if (ids.length && titleOf(n.name, ids[0]!)) n.titled = true;
          take(ids, n);
          save();
          return { ok: true, group: view(n) };
        }
        case "add": {
          const ids = (f.taskIds ?? []).filter((id) => card(id));
          const full = noRoom(g, ids);
          if (full) return { ok: false, error: full };
          take(ids, g!);
          save();
          return { ok: true, group: view(g!) };
        }
        case "rename": {
          const n = clean(f.name);
          if (!n) return { ok: false, error: "A group needs a name." };
          g!.name = n;
          g!.named = true;
          delete g!.titled;
          save();
          return { ok: true, group: view(g!) };
        }
        case "remove": {
          const k = g!.members.findIndex((m) => ("key" in m ? m.key : m.taskId) === f.member);
          if (k < 0) return { ok: false, error: "That isn't in this group." };
          const [m] = g!.members.splice(k, 1);
          if (g!.filed && g!.filed.taskId === f.member) delete g!.filed;
          // A held member taken out is not dropped: it opens now, on its own.
          if (m && "key" in m) {
            const r = d.runner();
            if (r) await r.openTask(m.open).catch((err) => console.warn(`[groups] couldn't open "${m.title}":`, (err as Error).message));
          }
          if (!ownGroup(g!) && g!.members.length < 2 && !g!.members.some((x) => "key" in x)) groups = groups.filter((x) => x !== g);
          save();
          await pump();
          return { ok: true };
        }
        case "dissolve": {
          groups = groups.filter((x) => x !== g);
          // Held members open now, on their own: taking the group apart never loses work it was given.
          const r = d.runner();
          for (const m of g!.members) if ("key" in m && r) await r.openTask(m.open).catch((err) => console.warn(`[groups] couldn't open "${m.title}":`, (err as Error).message));
          save();
          return { ok: true };
        }
        case "move": {
          const held = g!.members.filter((m): m is Held => "key" in m);
          const from = held.findIndex((m) => m.key === f.member);
          if (from < 0) return { ok: false, error: "Only what hasn't started yet moves." };
          const to = Math.max(0, Math.min(held.length - 1, Math.floor(Number(f.to ?? 0))));
          const [m] = held.splice(from, 1);
          held.splice(to, 0, m!);
          const tasks = g!.members.filter((x) => !("key" in x));
          g!.members = [...tasks, ...held];
          save();
          await pump();
          return { ok: true, group: view(g!) };
        }
        case "order": {
          if (f.order !== "one_by_one" && f.order !== "side_by_side") return { ok: false, error: "unknown order" };
          g!.order = f.order as GroupOrder;
          if (f.order === "side_by_side") delete g!.stopped;
          save();
          await pump();
          return { ok: true, group: view(g!) };
        }
        case "next": {
          // Go on with the next: the stopped one no longer holds its line.
          const s = g!.stopped;
          if (!s) return { ok: true, group: view(g!) };
          const k = g!.members.findIndex((m) => !("key" in m) && m.taskId === s.taskId);
          const next = g!.members.findIndex((m, i) => i > k && "key" in m && lineOf(m.open.place) === lineOf(card(s.taskId)?.place));
          delete g!.stopped;
          if (next >= 0) {
            const h = g!.members[next] as Held;
            const r = d.runner();
            if (!r) return { ok: false, error: "No agent is here to start it." };
            const opened = await r.openTask({ ...h.open, brief: `This is the next part of "${g!.name}". The part before it ("${card(s.taskId)?.title ?? ""}") didn't finish; the person said to go on without it.\n\n${h.open.brief}` });
            g!.members[next] = { taskId: opened.taskId };
          }
          save();
          await pump();
          return { ok: true, group: view(g!) };
        }
        case "drop_rest": {
          g!.members = g!.members.filter((m) => !("key" in m));
          delete g!.stopped;
          if (g!.members.length < 2) groups = groups.filter((x) => x !== g);
          save();
          return { ok: true };
        }
      }
      return { ok: false, error: "unknown op" };
    },
    onEvent(e) {
      if (e.kind !== "task_state") return;
      const id = (e.body as Bodies["task_state"]).taskId;
      // Out of the Log's own delivery: opening a task appends to the Log, and the registry must see it first.
      if (groupOf(id)) setTimeout(() => void pump(), 0);
    },
    pump,
  };
  return api;
}
