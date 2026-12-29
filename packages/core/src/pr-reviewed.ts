// D1120, D1222: was this pull request reviewed? By record: another task than the one that wrote it says,
// in its own words, that it reviewed the commit the pull request has now. Whether that review passed is
// meaning, so a model reads it (ready-go.ts's readyJudge). One answer for the places that rest on
// it: an Auto's reviewed pull requests leaving draft (D1120) and a covered step (ask-door.ts).
// Finishing one (D1227, pr-finish.ts) can't be undone, so it asks more of the reviewer: `independentReview`.
import type { Bodies, HandoffBody, LogEvent } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { prIdentity } from "@ducter/protocol/src/owned.ts";
import { prNumbersIn } from "./decisions.ts";
import { handsOver, mayMean, mayNamePr, namesPr } from "./hands-over.ts";
import { inPieces, pauses, seqAt } from "./log-pieces.ts";

/** Someone put it on hold: theirs to lift, so the person is asked. */
export const HOLD = /(^|\/)hold$/i;

const sayReport = (b: Bodies["report"]) => [b.summary, ...b.questions.map((q) => q.text), ...(b.evidence ?? []).map((e) => `${e.label} ${e.ref}`), ...(b.ui ?? []).map((u) => JSON.stringify(u))].join("\n");
const say = (e: LogEvent) => (e.kind === "report" ? sayReport(e.body as Bodies["report"]) : (e.body as Bodies["checkpoint"]).text);
const taskOf = (e: LogEvent) => e.stream.slice("task:".length);

/** What a task said about pull request n, latest six. */
export function wordsOnPr(o: { log: LogStore; handoffs: () => HandoffBody[] }, taskId: string, n: string, now?: Bodies["report"]): string[] {
  const past = o.log.read({ stream: `task:${taskId}`, fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["report", "checkpoint"] }).map(say);
  // A task that was handed only this PR needn't name it each time.
  const only = o.handoffs().filter((h) => h.taskId === taskId).every((h) => h.item.ref.endsWith(`#${n}`));
  return [...past, ...(now ? [sayReport(now)] : [])].filter((x) => only || prNumbersIn(x).includes(n)).slice(-6);
}

export interface Reviewed {
  /** The task whose review it is. */
  by: string;
  reviews: string[];
}

/**
 * The latest review of `pr` at `head` by a task that didn't write it: a task that names the pull request
 * and that commit, and is neither the first to have spoken of the pull request nor the one whose branch
 * it is. Undefined: none by record. `now`: the report being sent, not in the Log yet.
 */
export function reviewOf(o: { log: LogStore; handoffs: () => HandoffBody[]; branchOf: (taskId: string) => string | undefined }, pr: string, head: string, branch: string | undefined, now?: Bodies["report"]): Reviewed | undefined {
  const m = /^([\w.-]+)\/([\w.-]+)#(\d+)$/.exec(pr);
  if (!m || !/^[0-9a-f]{40}$/.test(head)) return undefined;
  const n = m[3]!;
  const spoke = o.log.read({ kinds: ["report", "checkpoint"], text: n, limit: 5000 }).filter((e) => prNumbersIn(say(e)).includes(n));
  const first = spoke[0] ? taskOf(spoke[0]) : undefined;
  const named = [...new Set([...spoke.filter((e) => say(e).toLowerCase().includes(head.slice(0, 7))).map(taskOf), ...(now && sayReport(now).toLowerCase().includes(head.slice(0, 7)) ? [now.taskId] : [])])];
  const by = named.filter((id) => id !== first && !(branch && o.branchOf(id) === branch)).at(-1);
  if (!by) return undefined;
  const reviews = wordsOnPr(o, by, n, now?.taskId === by ? now : undefined);
  return reviews.length ? { by, reviews } : undefined;
}

export interface ReviewDeps {
  log: LogStore;
  handoffs: () => HandoffBody[];
  branchOf: (taskId: string) => string | undefined;
  /** The repository a task's own bare numbers are about; undefined: not known. */
  repoOf?: (taskId: string) => string | undefined;
  /** The tasks that haven't ended: words said to one may have given it the pull request too. */
  going?: () => string[];
  titleOf?: (taskId: string) => string | undefined;
  /** The repositories Ducter knows, "owner/name" in small letters. */
  repos?: () => ReadonlySet<string>;
}

/** One line of a task's own, a report or a note of where it stands. `old`: from before the present commit was written. */
export interface Said { at: string; text: string; old?: true }
/** Another task than the reviewer with a part in it, and every word of it since it took that up. */
export interface TaskWords {
  taskId: string;
  title: string;
  part: "wrote it, or looks after it" | "was given it" | "spoke of it";
  words: Said[];
  /** The repository it works in, when that is another one. */
  worksIn?: string;
  /** It hasn't ended. */
  live: boolean;
  /** When it was last given it. */
  askedAt?: string;
  /** It was given it, and hasn't said a word since: still at work, or it ended without one. `asked`: what it was given. */
  quiet?: "going" | "ended";
  asked?: string;
}
export interface Independent {
  /** The task whose review it is, how it was given the pull request, and all it said since. */
  by: string;
  handed: string;
  reviews: Said[];
  others: TaskWords[];
  /** That its reviewer made none of it isn't shown: the tasks whose copies could still say. */
  unproven?: string[];
}

/** The pull request as GitHub has it: what it may be called by, its commits and those its earlier heads held, when it was opened and its head was written. */
export interface AskedOf { earlier?: readonly string[]; pr: string; head: string; branch: string; title?: string; commits?: readonly string[]; created?: string; written?: string }
/**
 * The latest review of `pr` at `head` by another task than those behind it, by record. It was given this very pull request
 * (a hand-off, or the brief it was opened with, naming it with its repository) and hadn't spoken of it before; it doesn't look
 * after it, didn't open it, has work on its record, and neither goes on from a task behind it nor was gone on from by one.
 * That it is independent is proven or not said: every commit has a known maker (`commits_made`: git's own word, noted where each
 * task works), those of its earlier heads too (a rebase writes a reviewer's commit anew, by the writer's hand), the reviewer and the
 * tasks opened from it made none of them, nor any other in that repository, or a fork of it, since it was given it, and each of its
 * turns since was looked at as it ended. Whether that was a review, and whether it passed, are words. Every word goes along, the
 * reviewer's and that of every other task with a part in it, since each took it up; code picks the tasks, never the words.
 * It reads the Log in pieces, so everything else goes on meanwhile.
 */
export async function independentReview(o: ReviewDeps, a: AskedOf, now?: Bodies["report"]): Promise<Independent | undefined> {
  const { pr, head, branch, written } = a;
  const m = /^([\w.-]+\/[\w.-]+)#(\d+)$/.exec(pr);
  if (!m || !/^[0-9a-f]{40}$/.test(head) || !branch) return undefined;
  const [, repo, n] = m as unknown as [string, string, string];
  const { log } = o;
  const ALL = Number.MAX_SAFE_INTEGER;
  const pause = pauses();
  const memo = <T>(f: (id: string) => T) => ((had) => (id: string): T => (had.has(id) ? had.get(id)! : (had.set(id, f(id)), had.get(id)!)))(new Map<string, T>());
  const of = (id: string, kinds: LogEvent["kind"][]) => log.read({ stream: `task:${id}`, kinds, fromSeq: 0, limit: ALL });
  const opens = memo((id) => of(id, ["task_open"]).map((e) => ({ at: e.ts, seq: e.seq, b: e.body as Bodies["task_open"] })));
  const title = (id: string) => o.titleOf?.(id) ?? opens(id)[0]?.b.title ?? id;
  const commits = a.commits ?? [head];
  const means = mayMean({ ...a, commits, ...(o.repos ? { others: o.repos() } : {}) });
  const has = (text: string) => text.toLowerCase().includes(head.slice(0, 7));

  // Everything any task said since it was opened that may be about it, and what makes a task one behind it.
  const hands = o.handoffs().filter((h) => handsOver(h, repo, n) || means([h.said, ...(h.adds ?? []).map((x) => x.text)].join("\n")));
  const spoke: { id: string; at: string; seq: number; text: string }[] = [];
  const made = new Map<string, Set<string>>();
  const every = new Set([...commits, ...(a.earlier ?? [])]);
  /** When each task last made a commit in this repository, a fork of it, or one that isn't known. */
  const makers = new Map<string, string>();
  const opened: string[] = [];
  const behind = new Set<string>();
  for await (const e of inPieces(log, { kinds: ["commits_made", "job_status", "owned_news"], from: 0 }, pause)) {
    if (e.kind === "owned_news") {
      const b = e.body as Bodies["owned_news"];
      if (b.pr.toLowerCase() === pr.toLowerCase() && b.seen.head) every.add(b.seen.head);
    } else if (e.kind === "commits_made") {
      const id = taskOf(e);
      const b = e.body as Bodies["commits_made"];
      if (b.commits.length && (!b.repo || b.repo.split("/").pop()!.toLowerCase() === repo.split("/")[1]!.toLowerCase())) makers.set(id, e.ts);
      for (const c of b.commits) (made.get(c) ?? made.set(c, new Set()).get(c)!).add(id), commits.includes(c) && behind.add(id);
    } else {
      const b = e.body as Bodies["job_status"];
      if (b.act === "open_pr" && b.taskId && (b.ref ?? "").toLowerCase().endsWith(`/${repo.toLowerCase()}/pull/${n}`)) behind.add(b.taskId);
    }
  }
  // Nobody can have spoken of it before it was there (GitHub's clock may be a little ahead).
  const since = a.created ? seqAt(log, new Date(Date.parse(a.created) - 300_000).toISOString()) : 0;
  for await (const e of inPieces(log, { kinds: ["report", "checkpoint", "task_open"], from: since }, pause)) {
    const id = taskOf(e);
    if (e.kind === "task_open") {
      if (((b) => means(`${b.title}\n${b.brief}`))(e.body as Bodies["task_open"])) opened.push(id);
    } else {
      if ((e.body as Bodies["checkpoint"]).owns?.some((x) => prIdentity(x)?.toLowerCase() === pr.toLowerCase())) behind.add(id);
      if (means(say(e))) spoke.push({ id, at: e.ts, seq: e.seq, text: say(e) });
    }
  }
  if (now && means(sayReport(now))) spoke.push({ id: now.taskId, at: "now", seq: ALL, text: sayReport(now) });
  for (const id of [...spoke.map((x) => x.id), ...hands.flatMap((h) => [h.taskId, h.from.task])]) if (id && o.branchOf(id) === branch) behind.add(id);
  const wrote = (id: string) => behind.has(id) || o.branchOf(id) === branch;

  /** Each time it may have been given this pull request, whatever for, oldest first: its brief, a hand-off, words said to it. */
  const asked = memo((id): { at: string; text: string; seq?: number; to?: true }[] => [
    ...opens(id).slice(0, 1).map(({ at, seq, b }) => ({ at, seq, text: `${b.title}\n${b.brief}`, ...(namesPr(b.brief, repo, n) ? { to: true as const } : {}) })).filter((x) => means(x.text)),
    ...hands.filter((h) => h.taskId === id && !["returned", "declined", "withdrawn", "unclaimed"].includes(h.state)).map((h) => ({ at: h.givenAt, text: [h.said, h.ask, ...(h.adds ?? []).map((x) => x.text)].filter(Boolean).join("\n"), ...(h.from.task && h.from.task !== id && !h.outside?.length && handsOver(h, repo, n) ? { to: true as const } : {}) })),
    ...log.read({ stream: `task:${id}`, kinds: ["task_event"], text: '"role":"user"', limit: ALL }).map((e) => ({ at: e.ts, seq: e.seq, b: e.body as Bodies["task_event"] })).filter(({ b }) => (b.from === "user" || b.conversation || b.once) && !(b.raw as { answer?: boolean } | undefined)?.answer && means(b.text ?? "")).map(({ at, seq, b }) => ({ at, seq, text: b.text! })),
  ].sort((x, y) => x.at.localeCompare(y.at)));
  /** The tasks it goes on from, near and far, and the session it was taken over from. */
  const line = memo((id) => {
    const seen = new Set([id]);
    for (const x of seen) for (const { b } of opens(x)) for (const y of [b.from, b.replaces, b.outside && `session:${b.outside.sessionId}`]) if (y) seen.add(y);
    return seen;
  });
  const kin = (id: string) => [...behind].some((w) => [...line(id)].some((x) => line(w).has(x) && (x === w || x === id || x.startsWith("session:"))));
  const ended = (id: string) => ((e) => ({ at: e?.ts ?? "", is: (e?.body as Bodies["task_state"] | undefined)?.attention ?? "working" }))(log.read({ stream: `task:${id}`, kinds: ["task_state"], limit: 1 })[0]);
  /** Every word of it since it took this up, a hand-off's outcome in its taker's words too; of one with no part in it, those that may mean it. */
  const words = memo((id): Said[] => {
    const first = [asked(id)[0]?.at, spoke.find((x) => x.id === id)?.at].filter((x): x is string => !!x).sort()[0] ?? opens(id)[0]?.at ?? "";
    const all = [
      ...of(id, ["report", "checkpoint"]).map((e) => ({ at: e.ts, text: say(e) })),
      ...hands.filter((h) => h.taskId === id).flatMap((h) => ((t) => (t ? [{ at: h.at, text: t }] : []))(h.state === "done" ? h.outcome : h.state === "returned" || h.state === "declined" ? h.why : undefined)),
    ].filter((x) => x.at >= first && x.text.trim() && (asked(id).length || wrote(id) || means(x.text))).sort((x, y) => x.at.localeCompare(y.at));
    // Before or after the head: by GitHub's time; one that names the commit, and all after it, came after.
    const from = all.findIndex((x) => has(x.text));
    return [...all.map((x, i) => ({ ...x, ...((from < 0 || i < from) && written && x.at < written ? { old: true as const } : {}) })), ...(now?.taskId === id ? [{ at: "now", text: sayReport(now) }] : [])];
  });
  /** Shown to have made none of it. `given`: when it was given it. */
  const independent = async (by: string, given: string): Promise<boolean> => {
    const its = (id: string) => line(id).has(by);
    if (![...every].every((c) => made.has(c) && ![...made.get(c)!].some(its))) return false;
    for (const [id, at] of makers) if (at >= given && (await pause(), its(id))) return false;
    const notes = of(by, ["commits_made"]).filter((e) => e.ts >= given);
    const turns: LogEvent[] = [];
    const from = log.read({ stream: `task:${by}`, fromSeq: 0, limit: 1 })[0]?.seq ?? 0;
    for await (const e of inPieces(log, { stream: `task:${by}`, kinds: ["task_event"], text: '"turnEnd":true', from }, pause)) if (e.ts >= given) turns.push(e);
    // Looked at as each of its turns ended, and once more after what it said of this commit.
    const said = spoke.findLast((x) => x.id === by && has(x.text) && x.seq < ALL)?.seq ?? 0;
    const looks = notes.map((e) => ({ at: Date.parse(e.ts), from: (e.body as Bodies["commits_made"]).from ?? e.seq }));
    return looks.some((l) => l.from > said) && turns.every((t, i) => looks.some((l) => l.from >= t.seq && (l.at - Date.parse(t.ts) < 60_000 || l.from < (turns[i + 1]?.seq ?? ALL))));
  };

  let unsure: Independent | undefined;
  for (const by of [...new Set(spoke.filter((x) => has(x.text)).map((x) => x.id))].reverse()) {
    const h = asked(by).find((x) => x.to);
    const before = (x: (typeof spoke)[number]) => x.id === by && (h!.seq === undefined ? x.at < h!.at : x.seq < h!.seq) && mayNamePr(x.text, repo, n);
    if (!h || wrote(by) || kin(by) || !log.read({ stream: `task:${by}`, kinds: ["task_event"], text: '"tool"', limit: 1 }).length || spoke.some(before)) continue;
    const ids = new Set([...spoke.map((x) => x.id), ...behind, ...opened, ...hands.flatMap((x) => [x.taskId, x.from.task]), ...(o.going?.() ?? [])].filter((x): x is string => !!x));
    const others: TaskWords[] = [];
    for (const id of ids) {
      await pause();
      const last = asked(id).at(-1);
      if (!last && !wrote(id) && !spoke.some((x) => x.id === id)) continue; // no part in it
      const s = ended(id);
      const over = ["done", "done_claimed", "failed"].includes(s.is);
      const off = s.is === "dropped" || s.is === "superseded"; // taken off it: nobody waits for that
      const quiet = last && !wrote(id) && !off && !words(id).some((x) => x.at === "now" || x.at >= last.at) && !(over && h.at > s.at) ? (over ? "ended" : "going") : undefined;
      if (id === by ? !quiet : !quiet && !words(id).length) continue;
      const its = o.repoOf?.(id);
      others.push({ taskId: id, title: title(id), part: wrote(id) ? "wrote it, or looks after it" : last ? "was given it" : "spoke of it", words: words(id), live: !over && !off, ...(its && its.toLowerCase() !== repo.toLowerCase() ? { worksIn: its } : {}), ...(last ? { askedAt: last.at } : {}), ...(quiet ? { quiet, asked: last!.text } : {}) });
    }
    // Given to one of the person's helpers, and no task of it has taken it yet.
    for (const x of hands)
      if (!x.taskId && (x.state === "given" || (x.state === "unclaimed" && h.at <= x.at)))
        others.push({ taskId: x.handoffId, title: x.to?.name ?? "", part: "was given it", words: [], live: x.state === "given", askedAt: x.givenAt, quiet: x.state === "given" ? "going" : "ended", asked: [x.said, x.ask].filter(Boolean).join("\n") });
    const it: Independent = { by, handed: h.text, reviews: words(by), others };
    if (await independent(by, h.at)) return it;
    unsure ??= { ...it, unproven: [...new Set([...others.filter((t) => t.part !== "spoke of it").map((t) => t.taskId), by])] };
  }
  return unsure;
}
