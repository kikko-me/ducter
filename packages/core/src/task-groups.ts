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
import { untrustedJoin, untrustedOf, type UntrustedFrom } from "@ducter/protocol/src/untrusted.ts";
import { isActive } from "./registry.ts";

export const GROUPS_FILE = "task-groups.json";

/** What a held member opens with: task_open's input, kept until its turn. */
export type HeldOpen = Parameters<Runner["openTask"]>[0];

/** D385: a held part of a hand-over carries the to-dos its task is bound to when it opens. */
type Held = { key: string; title: string; at: string; open: HeldOpen; device?: string; bind?: SourceItemRef[]; line?: string; /** D1250: the one it was asked to follow (a task's id, or a held one's key), wherever each works. */ after?: string; /** It couldn't open, and that was said: tried again, said once. */ failed?: true };
type Rec = Omit<TaskGroupView, "members"> & { members: ({ taskId: string; line?: string } | Held)[]; doneAt?: string; /** D1137: its name is only its first task's, which nobody chose. */ titled?: true };

export interface TaskGroups {
  /** On hand's view: groups with two or more members, held ones by title only. */
  list(): TaskGroupView[];
  /** The group a task is in. */
  of(taskId: string): TaskGroupView | undefined;
  /** The partner's group by its name (task_open's `group`), this persona's live ones first. */
  named(persona: string, name: string): TaskGroupView | undefined;
  /**
   * D1250: task_open's `after`: this one starts when that one (a task's id, or a held one's key) is done, from its
   * branch when they share a repository. Held in that one's group, or in one made for the two. `now`: that one has
   * ended already, so there is nothing to wait for: what to open it with.
   */
  follow(persona: string, after: string, input: HeldOpen): { held: true; key: string; after: string; /** it opens from that one's branch, not only with what it reported. */ branch: boolean; /** that one ended without being done: this waits for the person's word. */ stopped?: true; group: TaskGroupView } | { now: HeldOpen };
  /** D1250: what is held, for this partner: behind which, and whether that one ended without being done. `turn`: only what these messages asked for. */
  held(persona: string, turn?: number[]): { key: string; title: string; behind?: string; stopped?: true }[];
  /** D1250: the person's word on a held one, by its key: start it now, drop it, or something to add to it. */
  startHeld(persona: string, key: string): Promise<TaskCard | { error: string }>;
  dropHeld(persona: string, key: string): { title: string; /** what was to follow it now follows what it followed. */ next: string[] } | undefined;
  addToHeld(persona: string, key: string, words: string, /** D1301: what was read from outside goes along, as at an opening (D780). */ outside?: UntrustedFrom[]): string | undefined;
  /**
   * The computer that has the unmerged work of `after`, when `place` is the same repository on another one: a task there
   * would start without it (D1250), so it is not held that way.
   */
  apart(after: string, place: Place | undefined): string | undefined;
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
  /** D654: a place's repository origin as Ducter knows it. */
  remoteOf?: (place: Place) => string | undefined;
  now?: () => number;
  changed?: () => void;
  newId?: () => string;
  /** D385: a held part opened as this task (bind it to its to-dos). */
  opened?: (taskId: string, bind: SourceItemRef[], group: TaskGroupView) => void;
  /** D638: a held part could not open (no agent, the computer away): said where the person looks. */
  heldFailed?: (groupId: string, key: string, error: string, bind?: SourceItemRef[], held?: { title: string; device: string }) => void;
  /** D426: a held member opened as this task (its lines under the message go with it). */
  heldOpened?: (key: string, taskId: string) => void;
  /** D1250: the person dropped a held member: its lines go. */
  heldDropped?: (key: string) => void;
}

const devOf = (p: Place | undefined) => (p && "device" in p && p.device) || "local";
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
    return groups.find((g) => (live(g) || ownGroup(g)) && g.persona === persona && same(g.name, n));
  };

  /** D385: a hand-over's line: its folder, or the group itself when the part has none (one after another means it). */
  const lineIn = (g: Rec, m: Rec["members"][number]) => (g.hand && m.line ? `${g.id}:${m.line}` : undefined) ?? lineOf(placeOfMember(m)) ?? (g.hand ? `group:${g.id}` : undefined);
  /** D385: the plan's own part never holds a line (it changes nothing, so nothing starts from its branch). */
  const isPlan = (g: Rec, m: Rec["members"][number]) => !!g.hand?.plan && !("key" in m) && m.taskId === g.hand.plan.taskId;

  /** The member a held one waits for: the nearest one before it in its line, or none. */
  function ahead(g: Rec, i: number): Rec["members"][number] | undefined {
    const me = g.members[i]!;
    // Said to follow one: that one and no other, taken out of the group or not.
    if ("key" in me && me.after) return g.members.find((m) => ("key" in m ? m.key : m.taskId) === me.after) ?? (card(me.after) ? { taskId: me.after } : undefined);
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
    const after = (g.members[i] as Held).after;
    if (!a) return after ? { stop: after, why: "dropped" } : "go";
    if ("key" in a) return "wait";
    const c = card(a.taskId);
    if (!c) return after ? { stop: after, why: "dropped" } : "go"; // a task the registry no longer knows can't hold a line, but what was to follow it asks
    if (c.attention === "done" || c.attention === "done_claimed") return "go";
    if (isActive(c.attention)) return "wait";
    return { stop: a.taskId, why: c.attention === "failed" ? "failed" : "dropped" };
  }

  /** What a task opens with after `prev` is done: its unmerged branch when they share a repository, and what it reported. */
  function from(prev: TaskCard | undefined, place: Place | undefined): { place?: Place; line: string; said: string } {
    if (!prev) return { ...(place ? { place } : {}), line: "", said: "" };
    const said = prev.lastReport?.summary ? ` What it reported: ${prev.lastReport.summary.slice(0, 600)}` : "";
    if (prev.place.kind === "repo" && place?.kind === "repo" && lineOf(prev.place) === lineOf(place) && prev.place.branch && prev.integrated?.act !== "merge")
      return { place: { ...place, baseBranch: prev.place.branch }, line: ` It starts from the branch of the one before it ("${prev.title}", ${prev.place.branch}), which isn't merged yet.`, said };
    return { ...(place ? { place } : {}), line: ` The one before it ("${prev.title}") is done${prev.integrated?.act === "merge" ? " and merged" : ""}.`, said };
  }
  const AFTER = "This task was held until another one was done.";

  /** The held member's input, from the one before it in its line: its unmerged branch, and a line in the brief. */
  function withBefore(g: Rec, i: number, h: Held): HeldOpen {
    const a = ahead(g, i);
    const f = from(a && !("key" in a) ? card(a.taskId) : undefined, h.open.place);
    const inLine = g.members.filter((m) => !isPlan(g, m) && lineIn(g, m) === lineIn(g, h));
    const head = h.after
      ? `${AFTER}${f.line}${f.said}`
      : g.order === "side_by_side"
        ? `This is one part of "${g.name}", several pieces of work done side by side.`
        : `This is part ${inLine.indexOf(g.members[i]!) + 1} of ${inLine.length} of "${g.name}", one piece of work done one task after another.${f.line}${f.said}`;
    return { ...h.open, ...(f.place ? { place: f.place } : {}), brief: `${head}\n\n${h.open.brief}` };
  }

  const idOf = (m: Rec["members"][number]) => ("key" in m ? m.key : m.taskId);
  /** What was to follow this one follows that one. */
  const refollow = (was: string, now: string | undefined) => {
    for (const g of groups) for (const m of g.members) if ("key" in m && m.after === was) now ? (m.after = now) : delete m.after;
  };
  /** What follows this one, held, and what follows that. */
  const behind = (g: Rec, id: string): Held[] => g.members.flatMap((m) => ("key" in m && m.after === id ? [m, ...behind(g, m.key)] : []));

  const opening = new Set<string>();
  /** A held member opens: what was to follow it follows the task. It stays held when it can't. */
  async function open(g: Rec, h: Held, input: HeldOpen): Promise<TaskCard> {
    const r = d.runner();
    if (!r) throw new Error("No agent is here to start it.");
    if (opening.has(h.key)) throw new Error("It is starting already.");
    opening.add(h.key);
    const c = await r.openTask(input).finally(() => opening.delete(h.key));
    g.members = g.members.map((m) => (m === h ? { taskId: c.taskId, ...(h.line ? { line: h.line } : {}) } : m));
    refollow(h.key, c.taskId);
    if (h.bind?.length) d.opened?.(c.taskId, h.bind, view(g));
    d.heldOpened?.(h.key, c.taskId);
    return c;
  }
  /** Opens a held one before its turn, on the person's word; `said`: what it was behind goes in its brief. */
  const openEarly = (g: Rec, h: Held, said = false) => {
    const a = said ? ahead(g, g.members.indexOf(h)) : undefined;
    const c = a && !("key" in a) ? card(a.taskId) : undefined;
    const line = !a ? "" : c && !isActive(c.attention) ? `The one before it ("${c.title}") didn't finish; the person said to go on without it.\n\n` : `This was to start after "${c?.title ?? (a as Held).title}", which isn't done yet; the person said to start it now.\n\n`;
    return open(g, h, { ...h.open, brief: line + h.open.brief });
  };
  const heldOf = (persona: string, key: string) => {
    const g = groups.find((x) => x.persona === persona && x.members.some((m) => "key" in m && m.key === key));
    return g && !opening.has(key) ? { g, h: g.members.find((m) => idOf(m) === key) as Held } : undefined;
  };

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
          let stop = false;
          for (let i = 0; i < g.members.length; i++) {
            const m = g.members[i]!;
            if (!("key" in m) || opening.has(m.key)) continue;
            // D385: side by side, at most the hand-over's cap at once (the next opens when one ends).
            if (g.order === "side_by_side" && g.hand?.cap && working(g) >= g.hand.cap) break;
            const c = clear(g, i);
            if (c === "wait") continue;
            if (typeof c === "object") {
              if (!stop && (g.stopped?.taskId !== c.stop || g.stopped.why !== c.why)) (g.stopped = { taskId: c.stop, why: c.why }), (touched = true);
              stop = true;
              continue;
            }
            if (!d.runner()) break; // no agent yet: the next event or restart opens it
            try {
              await open(g, m, withBefore(g, i, m));
              touched = true;
            } catch (err) {
              // Its computer is away, or nothing can run it: it stays held, tried again at the next look, and said once.
              console.warn(`[groups] couldn't open "${m.title}" in "${g.name}":`, (err as Error).message);
              if (!m.failed) (m.failed = true), (touched = true), d.heldFailed?.(g.id, m.key, (err as Error).message, m.bind, { title: m.title, device: devOf(m.open.place) });
              if (!m.after) break;
            }
          }
          // Nothing waits behind the one that ended any more (it was taken up again, or the person went on without it).
          if (g.stopped && !g.members.some((m, i) => "key" in m && typeof clear(g, i) === "object")) delete g.stopped, (touched = true), (again = true);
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
    // What is held behind one that moves comes along (D1250).
    const line = (g?.members.filter((m) => "key" in m).length ?? 0) + taskIds.reduce((n, id) => ((was) => n + (was && was !== g ? behind(was, id).length : 0))(groupOf(id)), 0);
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
      // What is held behind it goes with it, so it is always seen beside what it waits for.
      const with_ = was ? behind(was, id) : [];
      if (was) was.members = was.members.filter((m) => idOf(m) !== id && !with_.includes(m as Held));
      into.members.push({ taskId: id }, ...with_);
    }
    tidy(into);
  }

  // A group left with one member is no longer a group (a hand-over's keeps its record).
  // D966: a group the person made stays until they take it apart, even with one task or none.
  const tidy = (keep?: Rec) => (groups = groups.filter((g) => g === keep || g.hand || ownGroup(g) || g.members.length >= 2 || g.members.some((m) => "key" in m)));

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
      const with_ = was && was !== g ? behind(was, taskId) : [];
      if (was && was !== g) was.members = was.members.filter((m) => idOf(m) !== taskId && !with_.includes(m as Held));
      if (!g.members.some((m) => !("key" in m) && m.taskId === taskId)) {
        if (first) g.members.unshift({ taskId });
        else g.members.push({ taskId });
      }
      g.members.push(...with_);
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
      if (!g || !ownGroup(g) || g.hand || g.members.length > 1 || g.members.some((m) => "key" in m)) return undefined;
      const left = g.members.flatMap((m) => ("key" in m ? [] : [m.taskId]));
      // One from before this was kept: told by the tasks its columns held.
      if (!g.titled && ![...left, ...laid].some((id) => titleOf(g.name, id))) return undefined;
      return left.length ? left : laid.filter((id) => ((c) => !!c && c.attention !== "superseded" && c.attention !== "dropped")(card(id)));
    },
    swap(oldId, newId) {
      const g = groupOf(oldId);
      if (!g) return;
      const to = groupOf(newId);
      if (!to) g.members = g.members.map((m) => (idOf(m) === oldId ? { ...m, taskId: newId } : m));
      else if (to !== g) {
        const with_ = behind(g, oldId);
        g.members = g.members.filter((m) => !with_.includes(m as Held));
        to.members.push(...with_);
        delete to.doneAt;
      }
      refollow(oldId, newId);
      save();
      void pump();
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
    follow(persona, after, input) {
      const holds = groups.find((g) => g.members.some((m) => "key" in m && m.key === after));
      const prev = holds ? undefined : card(after);
      if ((holds ?? prev)?.persona !== persona) throw new Error("that is not this partner's");
      if (prev && (prev.attention === "done" || prev.attention === "done_claimed")) {
        const f = from(prev, input.place);
        return { now: { ...input, ...(f.place ? { place: f.place } : {}), brief: `${f.line}${f.said}`.trim() + `\n\n${input.brief}` } };
      }
      let g = holds ?? groupOf(after);
      if (!g) (g = make(persona, prev!.title, "partner")), g.members.push({ taskId: after });
      const before = g.members.find((m) => idOf(m) === after)!;
      const at = placeOfMember(before);
      // Asked again by the same messages (a turn a restart cut off): the one already held.
      const mine = (m: Held) => m.after === after && m.title === input.title && !!m.open.goalFrom?.turn?.some((x) => input.goalFrom?.turn?.includes(x));
      let h = g.members.find((m): m is Held => "key" in m && mine(m));
      if (!h) {
        const full = noRoom(g, [], input);
        if (full) throw new Error(full.slice(GROUP_FULL.length + 1));
        const dev = devOf(input.place);
        h = { key: `h${newId()}`, title: input.title, at: iso(), open: input, after, ...(dev !== devOf(at) ? { device: dev } : {}) };
        g.members.push(h);
        delete g.doneAt;
        save();
        // It may have ended while this was being written.
        void pump();
      }
      return { held: true, key: h.key, after: "key" in before ? before.title : prev!.title, branch: at?.kind === "repo" && input.place?.kind === "repo" && lineOf(at) === lineOf(input.place), ...(prev && !isActive(prev.attention) ? { stopped: true as const } : {}), group: view(g) };
    },
    held: (persona, turn) =>
      groups
        .filter((g) => g.persona === persona && !g.hand)
        .flatMap((g) =>
          g.members.flatMap((m, i) => {
            if (!("key" in m) || (turn && !m.open.goalFrom?.turn?.some((x) => turn.includes(x)))) return [];
            const a = ahead(g, i);
            return [{ key: m.key, title: m.title, ...(a ? { behind: idOf(a) } : {}), ...(typeof clear(g, i) === "object" ? { stopped: true as const } : {}) }];
          }),
        ),
    async startHeld(persona, key) {
      const x = heldOf(persona, key);
      if (!x) return { error: "It isn't held any more." };
      try {
        return await openEarly(x.g, x.h, true);
      } catch (err) {
        return { error: (err as Error).message };
      } finally {
        save();
        void pump();
      }
    },
    dropHeld(persona, key) {
      const x = heldOf(persona, key);
      if (!x) return undefined;
      const next = x.g.members.flatMap((m) => ("key" in m && m.after === key ? [m.title] : []));
      x.g.members = x.g.members.filter((m) => m !== x.h);
      refollow(key, x.h.after);
      d.heldDropped?.(key);
      tidy();
      save();
      void pump();
      return { title: x.h.title, next };
    },
    addToHeld(persona, key, words, outside) {
      const x = heldOf(persona, key);
      if (!x) return undefined;
      x.h.open = { ...x.h.open, brief: `${x.h.open.brief}\n\n${words}`, ...((u) => (u ? { untrusted: u } : {}))(untrustedJoin(x.h.open.untrusted, outside && untrustedOf({ from: outside }))) };
      save();
      return x.h.title;
    },
    apart(after, place) {
      const held = groups.flatMap((g) => g.members).find((m) => "key" in m && m.key === after);
      const c = held ? undefined : card(after);
      const at = held ? placeOfMember(held) : c?.place;
      if (at?.kind !== "repo" || place?.kind !== "repo" || devOf(at) === devOf(place) || c?.integrated?.act === "merge") return undefined;
      const one = d.remoteOf?.(at);
      return one && one === d.remoteOf?.(place) ? devOf(at) : undefined;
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
      if (ownGroup(g) && by === "partner") g.filed = { taskId: ids[0]!, at: iso() };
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
          const k = g!.members.findIndex((x) => idOf(x) === f.member);
          const m = g!.members[k];
          if (!m) return { ok: false, error: "That isn't in this group." };
          if ("key" in m) {
            // A held member taken out is not dropped: it opens now, on its own.
            try {
              await openEarly(g!, m);
            } catch (err) {
              return { ok: false, error: (err as Error).message };
            }
          }
          const id = "key" in m ? (g!.members[k] as { taskId: string }).taskId : m.taskId;
          // What is held behind it goes with it: it still starts when that one is done, and is seen beside it.
          const with_ = behind(g!, id);
          if (!ownGroup(g!) && with_.length && with_.length + 1 === g!.members.length) return "key" in m ? { ok: true } : { ok: false, error: `"${with_[0]!.title}" starts when this one is done, so they stay together.` };
          const out = g!.members.filter((x) => idOf(x) === id || with_.includes(x as Held));
          g!.members = g!.members.filter((x) => !out.includes(x));
          if (g!.filed?.taskId === id) delete g!.filed;
          if (with_.length) make(g!.persona, card(id)?.title ?? g!.name, "partner").members.push(...out);
          tidy();
          save();
          await pump();
          return { ok: true };
        }
        case "dissolve": {
          // Held members open now, on their own: taking the group apart never loses work it was given. One that can't keeps it.
          for (const m of [...g!.members])
            if ("key" in m)
              try {
                await openEarly(g!, m);
              } catch (err) {
                return save(), { ok: false, error: (err as Error).message };
              }
          groups = groups.filter((x) => x !== g);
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
          if (f.order === "side_by_side") {
            delete g!.stopped;
            for (const m of g!.members) if ("key" in m) delete m.after;
          }
          save();
          await pump();
          return { ok: true, group: view(g!) };
        }
        case "next": {
          // Go on with the next: the stopped one no longer holds its line.
          const s = g!.stopped;
          const next = s && g!.members.find((m, i): m is Held => "key" in m && ((c) => typeof c === "object" && c.stop === s.taskId)(clear(g!, i)));
          if (next)
            try {
              await openEarly(g!, next, true);
            } catch (err) {
              return { ok: false, error: (err as Error).message };
            }
          delete g!.stopped;
          save();
          await pump();
          return { ok: true, group: view(g!) };
        }
        case "drop_rest": {
          for (const m of g!.members) if ("key" in m) d.heldDropped?.(m.key);
          g!.members = g!.members.filter((m) => !("key" in m));
          delete g!.stopped;
          tidy();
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
