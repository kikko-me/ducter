// The list a big piece of work is held to (design/one-work.md §13). A piece is a record Ducter holds; who does
// it is a separate fact. Kept as `pieces` lines in the task's own Log, folded by foldPieces.

/** made: whoever does it says so, and nobody else has looked. closed: somebody else has (its proof). */
export type PieceState = "open" | "doing" | "made" | "closed" | "failed" | "gone";

/** Who says it is done. Never the one who made it alone. */
export interface PieceProof {
  /** check: another task looked. merged: its pull request went in. person: they saw it. */
  kind: "check" | "merged" | "person";
  /** The Log line that says so. */
  seq?: number;
  /** The task that looked. */
  by?: string;
  pr?: string;
}

export interface PieceChange {
  id: string;
  name?: string;
  /** What counts as done, in one line. */
  done?: string;
  state?: PieceState;
  /** Whether it was done couldn't be told from the record. false: it can now. */
  unsure?: boolean;
  /** Pieces that must be closed first. */
  after?: string[];
  proof?: PieceProof;
  /** In a few words, what is going on with it: what is tried now, why it failed, is done again or fell away. */
  note?: string;
  /** Other tasks whose word on it was read: reviews stand under the piece they looked at. */
  looked?: string[];
  /** When the newest line that speaks of it was written, not when it was read. */
  heard?: string;
  /** When the one doing it last named it, or was told to. */
  worked?: string;
}

export interface PiecesEvent {
  taskId: string;
  by: "read" | "person" | "ducter";
  /** Everything up to this line of the Log was read. */
  upTo?: number;
  changes: PieceChange[];
  /** The list appears (once), or the person put it away. */
  list?: "shown" | "off";
  /** shown: how many things there were then, for a client that holds only this line. */
  n?: number;
  /** The names of what came to a list that was there already. */
  grew?: string[];
  /** The names of what was ticked and is found broken, or wanted otherwise: back among what is left. */
  back?: string[];
  /** The person opened it. Only when: it changes nothing. */
  seen?: true;
  /** The names of what was there and now has a change the person asked for. */
  theirs?: string[];
}

export interface Piece {
  id: string;
  name: string;
  done: string;
  state: PieceState;
  unsure?: true;
  after: string[];
  proof?: PieceProof;
  note?: string;
  looked: string[];
  /** Its times in the Log. */
  at: string;
  heard?: string;
  /** When the one doing it last named it, or was told to: what it is on. */
  worked?: string;
  closedAt?: string;
  /** First worked on. */
  begunAt?: string;
  tries: number;
}

export interface PiecesRecord {
  list?: "shown" | "off";
  upTo: number;
  pieces: Piece[];
  /** Readings in a row, up to now, that found enough for a list. */
  ripe: number;
  /** When a piece was last closed, or the list appeared: what "going round" is counted from. */
  movedAt?: string;
  /** Each time the total changed after the list appeared. */
  grew: { at: string; names: string[] }[];
}

/** A list appears from this many things that can each be checked by itself, */
export const LIST_FROM = 5;
/** with at least this many still to do, */
export const LIST_LEFT = 2;
/** in this many readings in a row. */
export const LIST_READS = 2;

export const isOpen = (p: Pick<Piece, "state">) => p.state !== "closed" && p.state !== "gone";
export const enough = (ps: readonly Piece[]) => ps.filter((p) => p.state !== "gone").length >= LIST_FROM && ps.filter(isOpen).length >= LIST_LEFT;
export const emptyPieces = (): PiecesRecord => ({ upTo: 0, pieces: [], ripe: 0, grew: [] });

/** One line taken into the record. The same lines always give the same record. */
export function foldPieces(r: PiecesRecord, e: PiecesEvent, at: string): PiecesRecord {
  const pieces = r.pieces.map((p) => ({ ...p }));
  const added: string[] = [];
  let movedAt = r.movedAt;
  for (const c of e.changes) {
    let p = pieces.find((x) => x.id === c.id);
    if (!p) {
      if (!c.name) continue;
      p = { id: c.id, name: c.name, done: c.done ?? "", state: "open", after: [], looked: [], at, tries: 0 };
      pieces.push(p);
      added.push(c.name);
    }
    if (c.name) p.name = c.name;
    if (c.done) p.done = c.done;
    if (c.heard && c.heard > (p.heard ?? "")) p.heard = c.heard;
    if (c.worked && c.worked > (p.worked ?? "")) p.worked = c.worked;
    if (c.after) p.after = c.after.filter((id) => id !== c.id);
    if (c.looked) p.looked = [...new Set([...p.looked, ...c.looked])];
    if (c.unsure !== undefined) c.unsure ? (p.unsure = true) : delete p.unsure;
    if (c.state && c.state !== p.state) {
      if (c.state === "failed") p.tries++;
      if (c.state !== "open" && c.state !== "gone") p.begunAt ??= at;
      if (c.state === "closed") {
        p.closedAt = movedAt = at;
        delete p.unsure;
      } else {
        delete p.closedAt;
        delete p.proof;
      }
      p.state = c.state;
      delete p.note; // said of how it stood before
      p.at = at;
    }
    if (c.note !== undefined) p.note = c.note;
    if (c.proof && p.state === "closed") p.proof = c.proof;
  }
  const list = e.list ?? r.list;
  if (e.list === "shown") movedAt = at;
  const ripe = e.upTo === undefined ? r.ripe : enough(pieces) ? r.ripe + 1 : 0;
  return { ...(list ? { list } : {}), upTo: Math.max(r.upTo, e.upTo ?? 0), pieces, ripe, ...(movedAt ? { movedAt } : {}), grew: r.list === "shown" && added.length ? [...r.grew, { at, names: added }] : r.grew };
}

/** What can be started now: open, with everything before it closed or fallen away. */
export const readyPieces = (ps: readonly Piece[]) => ps.filter((p) => p.state === "open" && p.after.every((id) => !ps.some((x) => x.id === id && isOpen(x))));

/** Where work with a list stands as a whole. stopped: nobody acts and nothing is waited for; the check is about to. */
export type ListRest = "working" | "waiting" | "asked" | "away" | "stopped" | "held" | "over";

export interface TaskListItem {
  id: string;
  name: string;
  /** What counts as done. */
  done?: string;
  /** now: worked on or looked at this moment; one session is on one thing. begun: started, and it rests. next: not begun. */
  at: "now" | "begun" | "next" | "done";
  state: Exclude<PieceState, "gone">;
  note?: string;
  unsure?: true;
  /** next: the names of what must be done first. */
  after?: string[];
  proof?: PieceProof & { /** The agent that looked, by name. */ who?: string };
  closedAt?: string;
  /** Another task looks at it now. */
  checking?: true;
}

/** The list as a person sees it, whole: its frame is sent again whenever it changes. */
export interface TaskListView {
  taskId: string;
  rest: ListRest;
  done: number;
  left: number;
  items: TaskListItem[];
  /** Of what is left, how many are begun. */
  begun?: number;
  /** What moved since the person last had it open; absent: nothing, or never opened before. */
  since?: { at: string; done: number; begun: number };
  /** The last time things came to it. */
  added?: { at: string; names: string[] };
  /** What the person said and it is held to, newest first. */
  decided?: { at: string; text: string }[];
}

/** What a task's row and the line on top of its talk need. */
export interface TaskListLine {
  done: number;
  left: number;
  /** Of what is left, how many are begun: said while nothing is done yet. */
  begun?: number;
  now: string[];
  rest: ListRest;
}

/** The one doing it has named other things for this long since: it can't be said that it is on this one. */
export const LATELY_MS = 2 * 3_600_000;
/** What is worked on or looked at this moment: the one thing its maker named last, and one for each task that looks. */
function nowOf(all: Piece[], on: boolean, lookers: readonly string[]): Set<string> {
  const ms = (t?: string) => Date.parse(t ?? "") || 0;
  const last = (ps: Piece[], t: (p: Piece) => number) => ps.reduce<Piece | undefined>((a, p) => (!a || t(p) > t(a) ? p : a), undefined);
  const worked = (p: Piece) => ms(p.worked ?? p.at);
  const out = new Set<string>();
  const its = on ? last(all.filter((p) => p.state === "doing"), worked) : undefined;
  if (its && Math.max(...all.map(worked)) - worked(its) <= LATELY_MS) out.add(its.id);
  for (const who of lookers) {
    const made = all.filter((p) => p.state === "made" && !out.has(p.id));
    const p = last(made.filter((x) => x.looked.includes(who)), (x) => ms(x.heard)) ?? last(made, worked);
    if (p) out.add(p.id);
  }
  return out;
}
/** The list as it is shown: what is worked on now, what is begun, what can start, what waits, then done, the newest first. */
export function taskListView(taskId: string, r: PiecesRecord, o: { rest: ListRest; /** When the person had it open before now. */ seen?: string; decided?: { at: string; text: string }[]; who?: (taskId: string) => string | undefined; /** Its session is at work this moment. */ on?: boolean; /** The tasks that look at something this moment. */ looking?: readonly string[] }): TaskListView {
  const all = r.pieces.filter((p) => p.state !== "gone");
  const name = new Map(all.map((p) => [p.id, p]));
  const now = nowOf(all, !!o.on, o.looking ?? []);
  const at = (p: Piece): TaskListItem["at"] => (p.state === "closed" ? "done" : now.has(p.id) ? "now" : p.state === "open" ? "next" : "begun");
  const waits = (p: Piece) => p.after.flatMap((id) => ((x) => (x && isOpen(x) ? [x.name] : []))(name.get(id)));
  const item = (p: Piece): TaskListItem => {
    const after = p.state === "open" ? waits(p) : [];
    const who = p.proof?.by ? o.who?.(p.proof.by) : undefined;
    return { id: p.id, name: p.name, ...(p.done ? { done: p.done } : {}), at: at(p), state: p.state as TaskListItem["state"], ...(p.note ? { note: p.note } : {}), ...(p.unsure ? { unsure: true } : {}), ...(after.length ? { after } : {}), ...(p.proof ? { proof: { ...p.proof, ...(who ? { who } : {}) } } : {}), ...(p.closedAt ? { closedAt: p.closedAt } : {}), ...(p.state === "made" && now.has(p.id) ? { checking: true } : {}) };
  };
  const heard = (x: TaskListItem) => name.get(x.id)!.heard ?? "";
  const order = { now: 0, begun: 1, next: 2, done: 3 };
  const items = all.map(item).map((x, i) => ({ x, i })).sort((a, b) => order[a.x.at] - order[b.x.at] || (a.x.at === "done" ? (b.x.closedAt ?? "").localeCompare(a.x.closedAt ?? "") : a.x.at !== "next" ? heard(b.x).localeCompare(heard(a.x)) : (a.x.after?.length ?? 0) - (b.x.after?.length ?? 0)) || a.i - b.i).map(({ x }) => x);
  const done = all.filter((p) => p.state === "closed").length;
  const added = r.grew.at(-1);
  const begun = all.filter((p) => isOpen(p) && p.state !== "open").length;
  const moved = o.seen ? { at: o.seen, done: all.filter((p) => (p.closedAt ?? "") > o.seen!).length, begun: all.filter((p) => isOpen(p) && p.state !== "open" && (p.begunAt ?? "") > o.seen!).length } : undefined;
  return { taskId, rest: o.rest, done, left: all.length - done, ...(begun ? { begun } : {}), items, ...(moved && moved.done + moved.begun ? { since: moved } : {}), ...(added ? { added } : {}), ...(o.decided?.length ? { decided: o.decided } : {}) };
}
/** At most three names: the line has no room for more. Only what is worked on or looked at now. */
export const taskListLine = (v: Pick<TaskListView, "done" | "left" | "begun" | "items" | "rest">): TaskListLine => ({ done: v.done, left: v.left, ...(v.begun ? { begun: v.begun } : {}), now: v.items.filter((i) => i.at === "now").map((i) => i.name).slice(0, 3), rest: v.rest });

/** A stop shorter than this is nothing to tell. */
export const STILL_SAID_MS = 5 * 60_000;
/** What one of the list's Log lines says in the talk; most say nothing. */
export type ListSaid = { say: "list"; n: number } | { say: "off" } | { say: "grew"; names: string[]; back?: string[] } | { say: "back"; names: string[] } | { say: "theirs"; names: string[] } | { say: "again"; ms: number; name?: string };
export function listSaid(e: { kind: string; body: unknown }): ListSaid | undefined {
  if (e.kind === "pieces") {
    const b = e.body as PiecesEvent;
    return b.list === "shown" ? { say: "list", n: b.n ?? 0 } : b.list === "off" ? { say: "off" } : b.grew?.length ? { say: "grew", names: b.grew, ...(b.back?.length ? { back: b.back } : {}) } : b.back?.length ? { say: "back", names: b.back } : b.theirs?.length ? { say: "theirs", names: b.theirs } : undefined;
  }
  const c = e.body as { act?: string; why?: string; still?: number; name?: string };
  return e.kind === "piece_check" && c.act === "again" && (c.still ?? 0) >= STILL_SAID_MS ? { say: "again", ms: c.still!, ...(c.name ? { name: c.name } : {}) } : undefined;
}
