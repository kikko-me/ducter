// The list a big piece of work is held to (design/one-work.md §13). A piece is a record Ducter holds; who does
// it is a separate fact. Kept as `pieces` lines in the task's own Log, folded by foldPieces.

import { isLarge } from "./large-work.ts";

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
  /** Tasks that made some of it: what they say of it is no check. */
  makers?: string[];
  /** The pull request it is in: only its merge counts. */
  pr?: string;
  /** Its maker changed it at this time, after somebody had looked: that look says nothing of it as it is now. */
  changed?: string;
  /** Its maker says that it can't go on with it before something comes that it can't bring itself (a file on another computer, an answer, somebody else's work). false: it came. */
  waits?: boolean;
  /** The person's messages that ask for it, by their place in the Log and which stretch of a long one: its own text is read there, word for word. */
  said?: { seq: number; part: number }[];
  /** What it is and when it is done are the person's: no session's word changes them. */
  theirs?: true;
  /** This task spoke of it as done or good without its text, or without the page, in its session: it gets them and says it again. */
  owed?: string;
}

/** Whether the person wants the work to go on, from their words by whatever door, a card or the Stop button; the newest holds. */
export interface PiecesWill {
  go: boolean;
  /** Not before this time, when they said one. */
  until?: string;
  /** The line of the Log that says so, and when it was written. */
  seq: number;
  at: string;
}

export interface PiecesEvent {
  taskId: string;
  /** maker: whoever does it named them itself, once it had looked (`checkpoint`'s things). */
  by: "read" | "person" | "ducter" | "maker";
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
  /** back: because the person asked for it, not because something was found. */
  yours?: true;
  /** The names of what was ticked and has been changed since: it is checked again. */
  changed?: string[];
  /** The names of what the person let go, or put off: off the list until they bring it back. */
  dropped?: string[];
  /** maker: all of them as it calls them now, in its order. */
  named?: { id: string; name: string }[];
  will?: PiecesWill;
  /** What each of these tasks says it is on, or was started on by Ducter; no id: it spoke of something else since. */
  on?: { by: string; id?: string; at: string }[];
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
  makers: string[];
  pr?: string;
  /** Changed since somebody last looked. */
  changed?: string;
  waits?: true;
  /** gone: the person let it go, so only they bring it back. */
  letGo?: true;
  /** How often it was ticked. */
  ticks: number;
  /** Said to be made once: said again, it is no step on. */
  once?: true;
  closedAt?: string;
  /** Said to be finished, by its maker or a tick, and nothing said otherwise since. */
  madeAt?: string;
  /** First worked on. */
  begunAt?: string;
  tries: number;
  said?: { seq: number; part: number }[];
  theirs?: true;
  owed?: string;
}

export interface PiecesRecord {
  list?: "shown" | "off";
  upTo: number;
  pieces: Piece[];
  /** Readings in a row, up to now, that found enough for a list. */
  ripe: number;
  named?: { id: string; name: string }[];
  will?: PiecesWill;
  /** By task: the one thing it is on, by its own word or as Ducter started it. */
  on: Record<string, { id: string; at: string }>;
  /** When a piece was closed, or said to be made, that never was before, or the list appeared: what "going round" is counted from. */
  movedAt?: string;
  /** Each time the total changed after the list appeared. */
  grew: { at: string; names: string[] }[];
}

/** A list appears for large work (large-work.ts) with at least this many of its things still to do, */
export const LIST_LEFT = 2;
/** in this many readings in a row. */
export const LIST_READS = 2;
/** What the work itself adds to its list stops here; what the person asks for never does. */
export const LIST_MOST = 60;
/** Ticked this often and changed again, a thing stays ticked and says so: checks and changes must come to an end. */
export const TICKS_MOST = 3;

/** Finished, as whoever made it says: whether somebody looked is a fact beside it. Not sure is not finished. */
export const isMade = (p: { state: PieceState; unsure?: boolean }) => p.state === "closed" || (p.state === "made" && !p.unsure);
export const isOpen = (p: Pick<Piece, "state">) => p.state !== "closed" && p.state !== "gone";
/** Enough for a list: large by the one test there is (large-work.ts), with so many of its things still to do. */
export const enough = (ps: readonly Piece[]) => isLarge(ps.filter((p) => p.state !== "gone").map((p) => p.name)) && ps.filter(isOpen).length >= LIST_LEFT;
export const emptyPieces = (): PiecesRecord => ({ upTo: 0, pieces: [], ripe: 0, grew: [], on: {} });

/** One line taken into the record. The same lines always give the same record. */
export function foldPieces(r: PiecesRecord, e: PiecesEvent, at: string): PiecesRecord {
  const pieces = r.pieces.map((p) => ({ ...p }));
  const added: string[] = [];
  let movedAt = r.movedAt;
  for (const c of e.changes) {
    let p = pieces.find((x) => x.id === c.id);
    if (!p) {
      if (!c.name) continue;
      p = { id: c.id, name: c.name, done: c.done ?? "", state: "open", after: [], looked: [], makers: [], at, tries: 0, ticks: 0 };
      pieces.push(p);
      added.push(c.name);
    }
    if (c.name) p.name = c.name;
    if (c.done) p.done = c.done;
    if (c.heard && c.heard > (p.heard ?? "")) p.heard = c.heard;
    if (c.makers) p.makers = [...new Set([...p.makers, ...c.makers])];
    if (c.pr) p.pr = c.pr;
    if (c.changed) p.changed = c.changed;
    if (c.after) p.after = c.after.filter((id) => id !== c.id);
    if (c.looked) p.looked = [...new Set([...p.looked, ...c.looked])];
    if (c.said) p.said = [...(p.said ?? []), ...c.said.filter((x) => !p!.said?.some((y) => y.seq === x.seq && y.part === x.part))];
    if (c.theirs) p.theirs = true;
    if (c.unsure !== undefined) c.unsure ? (p.unsure = true) : delete p.unsure;
    if (c.state && c.state !== p.state) {
      if (c.state === "failed") p.tries++;
      if (c.state !== "open" && c.state !== "gone") p.begunAt ??= at;
      if (c.state === "closed") {
        p.closedAt = at;
        if (!p.ticks++) movedAt = at; // ticked again after it was taken back is no step on
        delete p.unsure;
        delete p.changed;
      } else {
        delete p.closedAt;
        delete p.proof;
      }
      if (c.state === "made" && !p.once && !p.ticks) (p.once = true), (movedAt = at);
      if (c.state === "made" || c.state === "closed") p.madeAt ??= at;
      else delete p.madeAt;
      p.state = c.state;
      delete p.note; // said of how it stood before
      delete p.owed;
      delete p.waits;
      if (c.state === "gone" && e.by !== "maker") p.letGo = true;
      else delete p.letGo;
      p.at = at;
    }
    if (c.note !== undefined) p.note = c.note;
    if (c.waits !== undefined) c.waits ? (p.waits = true) : delete p.waits;
    if (c.owed) p.owed = c.owed;
    if (c.proof && p.state === "closed") p.proof = c.proof;
  }
  const list = e.list ?? r.list;
  if (e.list === "shown") movedAt = at;
  const ripe = e.upTo === undefined ? r.ripe : enough(pieces) ? r.ripe + 1 : 0;
  const will = e.will && e.will.seq >= (r.will?.seq ?? 0) ? e.will : r.will;
  const on = { ...r.on };
  for (const x of e.on ?? []) x.id ? (on[x.by] = { id: x.id, at: x.at }) : delete on[x.by];
  return { ...(list ? { list } : {}), ...(will ? { will } : {}), ...((n) => (n ? { named: n } : {}))(e.named ?? r.named), on, upTo: Math.max(r.upTo, e.upTo ?? 0), pieces, ripe, ...(movedAt ? { movedAt } : {}), grew: r.list === "shown" && added.length ? [...r.grew, { at, names: added }] : r.grew };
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
  /** Changed since it was last checked. */
  changed?: true;
  /** The tasks making it, when that isn't the one with the list. */
  makers?: string[];
}

/** The list as a person sees it, whole: its frame is sent again whenever it changes. */
export interface TaskListView {
  taskId: string;
  rest: ListRest;
  /** Its maker reported all of it done, and nobody is started for anything: it is the person's. Fewer `made` than there are: the others were not done. */
  given?: true;
  /** No other task helps with it: nobody but the person looks at what is made. */
  alone?: true;
  /** Checked, by whoever `proof` names; `left` is all the rest. */
  done: number;
  left: number;
  /** Finished as a person says it: made, whether or not somebody looked. What a screen counts. */
  made?: number;
  items: TaskListItem[];
  /** Of what is left, how many are begun. */
  begun?: number;
  /** What moved since the person last had it open; absent: nothing, or never opened before. */
  since?: { at: string; done: number; begun: number };
  /** The last time things came to it. */
  added?: { at: string; names: string[] };
  /** What the person said and it is held to, newest first: for a client that doesn't know the page. */
  decided?: { at: string; text: string }[];
  /** 说好的 / What we agreed (agreed.ts). */
  agreed?: import("./agreed.ts").AgreedPage;
}

/** What a task's row and the line on top of its talk need. */
export interface TaskListLine {
  done: number;
  left: number;
  made?: number;
  /** Of what is left, how many are begun: said while nothing is done yet. */
  begun?: number;
  now: string[];
  rest: ListRest;
  given?: true;
}

/** The list as it is shown: what is worked on now, what is begun, what can start, what waits, then done, the newest first. */
export function taskListView(taskId: string, r: PiecesRecord, o: { rest: ListRest; given?: boolean; alone?: boolean; /** When the person had it open before now. */ seen?: string; decided?: { at: string; text: string }[]; agreed?: import("./agreed.ts").AgreedPage; who?: (taskId: string) => string | undefined; /** The things that are worked on or looked at this moment, as far as somebody said so. */ now?: readonly { id: string; checking?: boolean }[] }): TaskListView {
  const all = r.pieces.filter((p) => p.state !== "gone");
  const name = new Map(all.map((p) => [p.id, p]));
  const now = new Map((o.now ?? []).map((x) => [x.id, x]));
  const at = (p: Piece): TaskListItem["at"] => (p.state === "closed" ? "done" : now.has(p.id) ? "now" : p.state === "open" ? "next" : "begun");
  const waits = (p: Piece) => p.after.flatMap((id) => ((x) => (x && isOpen(x) ? [x.name] : []))(name.get(id)));
  const item = (p: Piece): TaskListItem => {
    const after = p.state === "open" ? waits(p) : [];
    const who = p.proof?.by ? o.who?.(p.proof.by) : undefined;
    return { id: p.id, name: p.name, ...(p.done ? { done: p.done } : {}), at: at(p), state: p.state as TaskListItem["state"], ...(p.note ? { note: p.note } : {}), ...(p.unsure ? { unsure: true } : {}), ...(after.length ? { after } : {}), ...(p.proof ? { proof: { ...p.proof, ...(who ? { who } : {}) } } : {}), ...(p.closedAt ? { closedAt: p.closedAt } : {}), ...((m) => (m.length ? { makers: m } : {}))(p.makers.filter((m) => m !== taskId)), ...(now.get(p.id)?.checking && p.state === "made" ? { checking: true } : {}), ...(p.changed ? { changed: true } : {}) };
  };
  const heard = (x: TaskListItem) => name.get(x.id)!.heard ?? "";
  const order = { now: 0, begun: 1, next: 2, done: 3 };
  const items = all.map(item).map((x, i) => ({ x, i })).sort((a, b) => order[a.x.at] - order[b.x.at] || (a.x.at === "done" ? (b.x.closedAt ?? "").localeCompare(a.x.closedAt ?? "") : a.x.at !== "next" ? heard(b.x).localeCompare(heard(a.x)) : (a.x.after?.length ?? 0) - (b.x.after?.length ?? 0)) || a.i - b.i).map(({ x }) => x);
  const done = all.filter((p) => p.state === "closed").length;
  const added = r.grew.at(-1);
  const begun = all.filter((p) => isOpen(p) && p.state !== "open").length;
  const moved = o.seen ? { at: o.seen, done: all.filter((p) => isMade(p) && (p.madeAt ?? "") > o.seen!).length, begun: all.filter((p) => isOpen(p) && !isMade(p) && p.state !== "open" && (p.begunAt ?? "") > o.seen!).length } : undefined;
  return { taskId, rest: o.rest, ...(o.given ? { given: true } : {}), ...(o.alone ? { alone: true } : {}), done, left: all.length - done, ...((n) => (n ? { made: n } : {}))(all.filter(isMade).length), ...(begun ? { begun } : {}), items, ...(moved && moved.done + moved.begun ? { since: moved } : {}), ...(added ? { added } : {}), ...(o.decided?.length ? { decided: o.decided } : {}), ...(o.agreed ? { agreed: o.agreed } : {}) };
}
/** At most three names: the line has no room for more. Only what is worked on or looked at now. */
export const taskListLine = (v: Pick<TaskListView, "done" | "left" | "made" | "begun" | "items" | "rest" | "given">): TaskListLine => ({ done: v.done, left: v.left, ...(v.made ? { made: v.made } : {}), ...(v.begun ? { begun: v.begun } : {}), now: v.items.filter((i) => i.at === "now" && i.state !== "made").map((i) => i.name).slice(0, 3), rest: v.rest, ...(v.given ? { given: true } : {}) });

/** A stop shorter than this is nothing to tell. */
export const STILL_SAID_MS = 5 * 60_000;
/** What one of the list's Log lines says in the talk; most say nothing. */
export type ListSaid = { say: "list"; n: number } | { say: "off" } | { say: "grew"; names: string[]; back?: string[] } | { say: "back"; names: string[]; yours?: true } | { say: "changed"; names: string[] } | { say: "dropped"; names: string[] } | { say: "renewed"; name?: string } | { say: "theirs"; names: string[] } | { say: "again"; ms: number; name?: string };
export function listSaid(e: { kind: string; body: unknown }): ListSaid | undefined {
  if (e.kind === "pieces") {
    const b = e.body as PiecesEvent;
    return b.list === "shown" ? { say: "list", n: b.n ?? 0 } : b.list === "off" ? { say: "off" } : b.grew?.length ? { say: "grew", names: b.grew, ...(b.back?.length ? { back: b.back } : {}) } : b.back?.length ? { say: "back", names: b.back, ...(b.yours ? { yours: true } : {}) } : b.changed?.length ? { say: "changed", names: b.changed } : b.dropped?.length ? { say: "dropped", names: b.dropped } : b.theirs?.length ? { say: "theirs", names: b.theirs } : undefined;
  }
  const c = e.body as { act?: string; why?: string; still?: number; name?: string };
  if (e.kind === "piece_check" && c.act === "renewed") return { say: "renewed", ...(c.name ? { name: c.name } : {}) };
  return e.kind === "piece_check" && c.act === "again" && (c.still ?? 0) >= STILL_SAID_MS ? { say: "again", ms: c.still!, ...(c.name ? { name: c.name } : {}) } : undefined;
}
