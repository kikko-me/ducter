// D1152: one row, one budget. What a task's row says is decided here, once, for the overview, the
// List, the sidebar and the phone: its one mark, its title, one time, one sentence and at most three
// facts. A new fact takes another's place or goes to `left` (the row's tooltip and the opened task);
// it never adds a line. Nothing here draws: row.tsx draws it. The Mac's views/rowsays.go
// says the same.
import { bgRunning, isLent } from "@ducter/protocol";
import { prSaid, prOf, type PrSaid } from "@ducter/protocol/src/pr-state.ts";
import { shortTitle } from "@ducter/protocol/src/names.ts";
import { sameName } from "@ducter/protocol/src/task-name.ts";
import { sayable } from "@ducter/protocol/src/say.ts";
import { DEFAULT_PARTNER } from "@ducter/protocol/src/partners.ts";
import { A } from "./app.ts";
import { ago, day, harnessName } from "./format.ts";
import { isGoing } from "./going.tsx";
import { handsetAskLine } from "./handset.tsx";
import { echoes, failedReport, firstSentence, lastStepAt, outcomeOf, QUIET_STEP_MS, saidOf, stuckClause, stuckOf, turnStart } from "./onhand-brief.tsx";
import { COMPUTERS, holderFacts, lensName, lensOf, mendingOf, mendWords, OTHER, prTrouble, quietWait, roundsBeat, roundsLine, soon, stoppedWait, stopSaid, storyOf, timeOf, unsaidStop, waitNext, waitsForYou } from "./onhand.tsx";
import { prFacts, prRowOf, prWords } from "./onhand-pr.tsx";
import { openPrOf, refusalLine } from "./refusal.tsx";
import { rhythm } from "./past.tsx";
import { isNewResult } from "./seen.ts";
import { attention, finished, harnessOf, leftStopped, placeOf, projectNameOf, reportOf, title, truthNow, type Task } from "./store.ts";
import { nameOf, roleWord, wholeTitle } from "./task-name.tsx";
import { computerName, manyComputers } from "./where.ts";
import { stateLabel } from "./views.tsx";
import { comesOf, waitCaption, waitsLong, waitSaid } from "./work.tsx";
import { checksNext } from "@ducter/protocol/src/failing-checks.ts";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

/** A row's one state: one glyph for it on every surface. `stopped`: it stopped and the person has
 *  looked; `rounds`: between two rounds; `going`: this round is done, the work is open (D1099); `new`: done, not seen yet. */
export type RowSign = "needs" | "stopped" | "failed" | "working" | "waiting" | "rounds" | "going" | "new" | "done";

/** Where a row is drawn: the board's sheets, the List, the sidebar, a phone's list of tasks. */
export type RowRoom = "board" | "list" | "sidebar" | "phone";

/** What is around a row: what its place already says, and what goes without saying. */
export type RowCtx = {
  room: RowRoom;
  /** The headings it stands under, never said again. */
  headings?: string[];
  /** The project (a lens key) and the computer most of the board is in ("" when none is). */
  project?: string;
  computer?: string;
  /** The partner the person is with. */
  partner?: string;
  /** D1280: what the rows here all wait for (WaitCause.key), said over them: a row says only what is its own. */
  cause?: string;
  /** Two lines a row in the List: a PR's state is the sentence's, so the chip is its number. */
  short?: boolean;
  /** All tasks at its full width: there is room for the whole title under a short name (D1226). */
  wide?: boolean;
};

/** One fact beside the sentence. */
export type RowFact = { kind: "pr" | "count" | "where"; words: string; pr?: string; state?: string; tone?: "done" | ""; url?: string };

export type RowSays = {
  mark: RowSign;
  /** What lists call it (D1226). */
  title: string;
  /** What it is to that work: 复审 / Review. */
  role?: string;
  /** The whole title, for the tooltip. */
  whole: string;
  time: string;
  /** It has waited for two days or more: its time stands out. */
  long?: boolean;
  sentence: string;
  ink: "" | "needs" | "failed" | "muted";
  /** The sentence is the whole title, for want of any news: cut at a word's end. */
  titled?: boolean;
  facts: RowFact[];
  /** What the budget left out, for the tooltip. */
  left: string[];
  /** Whose it is, when it isn't the partner the person is with. */
  partner?: string;
};

/** The budget. */
export const ROW_FACTS = 3;
const ROOM_FACTS: Record<RowRoom, number> = { board: ROW_FACTS, list: ROW_FACTS, phone: 1, sidebar: 0 };

/** Two lines of sentence only for what needs the person or stopped. */
export const rowLines = (s: Pick<RowSays, "mark">) => (s.mark === "needs" || s.mark === "failed" ? 2 : 1);

/** What a set of rows goes without saying: the project more than half of them are in, and the
 *  computer most of them run on. */
export function usualProject(tasks: Task[]): string {
  const n = new Map<string, number>();
  let all = 0;
  for (const x of tasks) {
    const k = lensOf(x);
    if (k === OTHER || k === COMPUTERS) continue;
    n.set(k, (n.get(k) ?? 0) + 1);
    all++;
  }
  const top = [...n].sort((a, b) => b[1] - a[1])[0];
  return top && top[1] * 2 > all ? top[0] : "";
}

/** The partner the person is with. */
export const partnerHere = () => A.S.persona || A.partnerShown || DEFAULT_PARTNER;

/** A task's one state. */
export function signOf(x: Task): RowSign {
  const a = attention(x);
  if (mendingOf(x)) return "working";
  if (isLent(x.card) && a !== "needs_you" && !waitsForYou(x)) return "waiting"; // D1161: in the person's terminal
  if (a === "failed") return "failed";
  if (a === "needs_you" || waitsForYou(x)) return "needs";
  if (a === "working" || a === "queued") return "working";
  if (leftStopped(x)) return "stopped"; // D1164
  if (prRowOf(x)) return "waiting";
  if (a === "blocked") return stoppedWait(x) ? "stopped" : x.card?.rounds ? "rounds" : "waiting";
  return isGoing(x) ? "going" : isNewResult(x.id, a, x.card?.updatedAt) ? "new" : "done";
}

/** Whether the work under way has been still for a while: its pebble rests. */
export function signStill(x: Task, now = Date.now()): boolean {
  const last = Math.max(lastStepAt(x) || 0, turnStart(x) || 0);
  return !!last && now - last >= QUIET_STEP_MS;
}

/** Decides a task's row. */
export function rowSays(x: Task, ctx: RowCtx, now = Date.now()): RowSays {
  const mark = signOf(x);
  const s: RowSays = { mark, title: nameOf(x) || t("task.unknown"), role: roleWord(x, now), whole: wholeTitle(x), time: rowWhen(x, mark, now), ...rowSentence(x, mark), facts: [], left: [] };
  if (mark === "waiting" && s.time && !(Date.parse(comesOf(A.S.waiterFor(x.id)) ?? "") > now) && waitsLong(A.S.waiterFor(x.id), now)) s.long = true;
  const shared = !!ctx.cause && mark === "waiting" && !x.card?.pendingDecision;
  if (shared) (s.sentence = besides(x, ctx.cause!)), (s.ink = "");
  if (s.mark === "done" && !s.ink) s.ink = "muted"; // what you have seen recedes
  // D1226: 「Slack 连接」 alone doesn't say what is being done. An Auto's round has only its Auto's name to say.
  const full = shortTitle(s.whole) || s.whole;
  if (!shared && ctx.wide && !s.sentence && x.card?.role?.as !== "round" && full && !sameName(full, shortTitle(s.title) || s.title)) (s.sentence = full), (s.ink = "muted"), (s.titled = true);
  // D1260: a name over nothing leaves one unable to say how it is; the sidebar is for finding.
  if (!s.sentence && !shared && ctx.room !== "sidebar") (s.sentence = unsaid(x, mark, now)), (s.ink ||= "muted");
  if (ctx.room === "sidebar" || ctx.room === "phone") {
    // The mark says it waits; the title gets the room.
    if (mark === "waiting" || mark === "rounds") (s.time = ""), delete s.long;
    // D1226: two short words fit beside a name in the sidebar, not three.
    if (ctx.room === "sidebar" && s.role) s.time = "";
    // The sidebar is for finding: a second line only for what asks or why it stopped.
    if (ctx.room === "sidebar" && mark !== "needs" && mark !== "failed") (s.sentence = ""), (s.ink = "");
  }
  const own = x.card?.persona;
  if (A.manyPartners() && own && own !== (ctx.partner ?? partnerHere())) s.partner = own;

  const said = new Set((ctx.headings ?? []).filter(Boolean));
  const add = (f: RowFact | undefined) => {
    if (!f?.words || said.has(f.words)) return;
    if (s.facts.length >= ROOM_FACTS[ctx.room]) s.left.push(f.words);
    else s.facts.push(f);
  };
  const chip = prFact(x);
  // Where the sentence is the PR's own state already (who it waits for, what failed), the chip is its number.
  add(chip?.pr && (ctx.room !== "list" || ctx.short) && (shared || prSaidAlready(x, mark) || (!!s.sentence && s.sentence === prTrouble(x))) ? { ...chip, words: chip.pr, state: "" } : chip);
  add(countFact(x));
  // The project or the computer, whichever isn't the usual one; never both.
  const k = lensOf(x);
  const p = placeOf(x);
  const proj = k === OTHER || k === COMPUTERS ? "" : lensName(k) === k ? projectNameOf(x) || k : lensName(k);
  const comp = manyComputers() && p.kind !== "none" && p.device ? computerName(p.device) : "";
  const projSaid = !!proj && k !== ctx.project;
  const compSaid = !projSaid && !!comp && p.kind !== "none" && p.device !== ctx.computer;
  if (projSaid) add({ kind: "where", words: proj });
  else s.left.push(proj);
  if (compSaid) add({ kind: "where", words: comp });
  else s.left.push(comp);

  s.left = [...new Set([...s.left, ...rowLeft(x, mark, now)])].filter((w) => w && !said.has(w) && w !== s.sentence);
  return s;
}

/** The row's tooltip: the whole title, then what the row left out, each on its own line. */
export const rowTip = (s: Pick<RowSays, "whole" | "title" | "left">) => [s.whole || s.title, ...s.left].join("\n");

/** The row's sentence is who its PR waits for. */
function prSaidAlready(x: Task, mark: RowSign): boolean {
  return mark !== "working" && (prRowOf(x)?.said ?? waitedPr(x))?.phase === "review";
}

/** A task that waits on its own PR's review: said as any PR in review is, its number in the chip alone. */
function waitedPr(x: Task): PrSaid | undefined {
  const p = attention(x) === "blocked" ? prOf(x.card?.prs) : undefined;
  const w = p?.state === "open" ? A.S.waiterFor(x.id) : undefined;
  if (!w || !p || !new RegExp(`#${p.pr.split("#")[1]}(?!\\d)`).test(w.reason)) return undefined;
  const said = prSaid(p);
  return said.phase === "review" && said.by?.length ? said : undefined;
}

/** A few names said together: mei and lin; mei、lin 和 bo. */
const namesAnd = (names: string[]) => (names.length < 2 ? names.join("") : names.slice(0, -1).join(t("onhand.prs.sep")) + t("flow.and") + names.at(-1));

/** What it is on, what it waits for, why it stopped, or what came of it. */
function rowSentence(x: Task, mark: RowSign): Pick<RowSays, "sentence" | "ink"> {
  const says = (sentence: string, ink: RowSays["ink"] = "") => ({ sentence: sentence.trim(), ink });
  const mend = mendingOf(x);
  if (mend) return says(mendWords(mend));
  const a = attention(x);
  if (isLent(x.card) && mark === "waiting") return says(t("term.state"));
  const story = storyOf(x);
  if (leftStopped(x)) return says(story.words); // D1164
  // D661: the raw report is the task's own words: its first line, in the muted ink, never 它说.
  const words = story.tone === "said" ? firstLine(x) : [story.words, story.code].filter(Boolean).join(" ");
  const pr = prRowOf(x);
  if (a === "needs_you") {
    // The title says which task it is: the question alone, never the title said again in front of it.
    const d = A.S.pendingDecision(x.id);
    const q = x.card?.truth?.needs === "stopped" || d?.copyKey ? "" : (d?.stalled?.what ?? (d?.handset ? handsetAskLine(d) : d?.question) ?? reportOf(x)?.questions?.[0]?.text);
    return says(q || (words === stateLabel(a) ? "" : words), "needs");
  }
  // D1159: a merge they asked for that stopped waiting: why, as it is theirs again.
  if (mark === "needs" && pr?.pr.merge?.state === "stopped") return says(refusalLine(pr.pr.merge.refusal) || prWords(x, pr.said), "needs");
  if (mark === "needs" && pr) return says(prFacts({ phase: pr.said.phase, by: pr.said.by } as PrSaid)[0] ?? prWords(x, pr.said), "needs");
  if (mark === "needs" || mark === "stopped" || a === "failed") {
    // D661 turn 2: its own fact when core has one; else what to do about it, never the log.
    const truth = x.card?.truth;
    // D1286: a stop that asks nothing says that it stopped, and what it said last.
    if (mark === "stopped" && truthNow(x)?.state === "stopped") return says(!words || words === unsaidStop(x) || words === stateLabel(a) ? unsaidStop(x) : t("onhand.wait.rests", words));
    const fix = stuckOf(x);
    // A failure is only why: the mark says it didn't work out.
    const why = truth?.needs === "stopped" && truth.waitsFor?.trim() ? words : fix.kind === "failed" ? firstSentence(sayable(failedReport(x), A.readerLang(x))) : stuckClause(fix);
    return says(why, a === "failed" ? "failed" : mark === "stopped" ? "" : "needs");
  }
  if (openPrOf(x)?.merge?.state === "waiting" && a !== "working" && a !== "queued") return says(t("pr.merge.waiting")); // D1159
  // D1154: 执行了 1 条命令 is what the mark says already: the task's own last words, or none.
  const own = () => (story.mark ? (saidOf(x, turnStart(x)).filter((y) => y.k === "voice").at(-1)?.words ?? "") : words === stateLabel(a) ? "" : words);
  if (prTrouble(x)) {
    if (a === "working" || a === "queued") return says(own() || (prSaid(prOf(x.card?.prs)!).phase === "failing" ? prTrouble(x) : "")); // it is on it; the chip says what is wrong
    return says(prTrouble(x)); // D1260: quiet, with what happens next; which checks is in the opened task
  }
  if (pr?.said.phase === "draft" && words) return says(words, story.tone === "said" ? "muted" : ""); // the chip says it is a draft
  const asked = waitedPr(x);
  if (asked) return says(t("onhand.prs.review.by", namesAnd(asked.by!)));
  if (pr) return says(pr.said.phase === "review" && pr.said.by?.length ? t("onhand.prs.review.by", namesAnd(pr.said.by)) : prWords(x, pr.said));
  if (a === "working" || a === "queued" || a === "blocked") {
    // D988: a piece an Auto runs says the run's newest words, or that its computer doesn't answer.
    const run = (A.S.onHand?.keeps ?? []).flatMap((k) => (k.run === "perItem" ? (k.items ?? []) : [])).find((i) => i.taskId === x.id)?.run;
    if (run?.state === "away") return says(t("keep.beat.awayShort"));
    if (run?.now) return says(run.now);
    if (mark === "rounds") return says(roundsLine(x.card!.rounds!)[0] ?? words);
    if (mark === "working" && story.mark) return says(own());
    // D467: a wait that only says the title again gives way to what the task last said, or its deadline.
    if (a === "blocked" && echoes(title(x), words)) {
      const w = A.S.waiterFor(x.id);
      return says(firstSentence(sayable(reportOf(x)?.summary ?? "", A.readerLang(x))) || (w && (w.until || comesOf(w)) ? waitCaption(w) : ""));
    }
  }
  // D584: a sentence that is only the state's own word is what the mark already says.
  return says(words === stateLabel(a) ? "" : words, story.tone === "said" ? "muted" : "");
}

/** A task at work that has said nothing yet has only just started for this long. */
const JUST_MS = 5 * 60_000;

/** What a row with no news says: its last report, or that there is none yet; at rest, how it stands. */
function unsaid(x: Task, mark: RowSign, now: number): string {
  const last = firstLine(x);
  if (last && !echoes(title(x), last)) return last;
  if (mark === "working" && attention(x) !== "queued") return t(now - turnStart(x) < JUST_MS ? "onhand.unsaid.new" : "onhand.unsaid");
  return mark === "stopped" ? t("onhand.state.stopped") : stopSaid(x) || x.card?.truth?.waitsFor?.trim() || stateLabel(attention(x));
}

const firstLine = (x: Task) => sayable((x.card?.lastReport?.summary ?? reportOf(x)?.summary ?? "").trim().split("\n")[0], A.readerLang(x)) ?? "";

/** A row's one time: how long this turn has run, when a wait is back, when it finished today, else
 *  how long ago it last changed. The same words on every surface. */
function rowWhen(x: Task, mark: RowSign, now: number): string {
  const c = x.card;
  if (x.acting) {
    const p = placeOf(x);
    return t(`result.acting.${x.acting}`, p.kind === "repo" ? (p.baseBranch ?? "main") : "");
  }
  if (c?.rounds && (mark === "working" || mark === "rounds")) return roundsBeat(x, c.rounds, mark === "working", now);
  if (mark === "working") return timeOf(x, now) === t("time.now") ? t("onhand.card.started") : timeOf(x, now);
  if (!c?.updatedAt) return "";
  if (mark === "waiting") {
    // D1280: a time only where one is known, else how long it has waited; nothing when the records don't say.
    return attention(x) === "blocked" ? waitNext(A.S.waiterFor(x.id), now).text : "";
  }
  if ((mark === "going" || mark === "new" || mark === "done") && day(A.L, c.updatedAt, now) === day(A.L, new Date(now).toISOString(), now)) return soon(c.updatedAt, now);
  return ago(A.L, c.updatedAt, now);
}

/** D1280: under the line that says what several wait for, a row's sentence is only what it waits for besides: something
 *  wrong with its own pull request that nobody is on, its review, or a wait of its own for something else. */
function besides(x: Task, cause: string): string {
  const p = prOf(x.card?.prs);
  if (p?.state === "open" && !p.letGo && cause !== `pr:${p.pr.toLowerCase()}`) {
    const s = prSaid(p);
    if (s.phase === "conflict" || s.phase === "changes") return prWords(x, s);
    if (s.phase === "failing" && checksNext(p.pr, A.S.onHand?.tasks ?? []) === "none") return prWords(x, s);
    if (s.phase === "review" && s.by?.length) return t("onhand.prs.review.by", namesAnd(s.by));
  }
  const w = x.card?.truth?.wait?.besides ? A.S.waiterFor(x.id) : undefined;
  return w?.reason?.trim() ? waitSaid(w) : "";
}

/** The task's PR in one chip: its number and where it stands (#15773 已合并). */
export function prFact(x: Task): RowFact | undefined {
  const o = outcomeOf(x);
  const p = prOf(x.card?.prs);
  const said = p ? prSaid(p) : undefined;
  let state = said ? (said.phase === "checks" && said.checks?.total ? t("head.pr.checks.n", said.checks.passed, said.checks.total) : t(`head.pr.${said.phase}`)) : "";
  if (!state) {
    const act = x.acted?.ok ? x.acted.action : x.card?.integrated?.act;
    state = act === "merge" ? t("onhand.pr.merged") : act === "open_pr" ? t("onhand.pr.draft") : "";
  }
  // A number an earlier report mentioned is not where the work under way stands.
  if (!state && (!o || !finished(x))) return undefined;
  const tone = !said ? "" : said.phase === "merged" || said.phase === "ready" ? "done" : "";
  return { kind: "pr", words: [o?.label, state].filter(Boolean).join(" "), pr: o?.label, state, tone, url: o?.url };
}

/** How much of a countable goal holds (0 of 12 done). */
function countFact(x: Task): RowFact | undefined {
  const u = A.S.untilOf(x);
  if (!u || u.state !== "on") return undefined;
  const p = [...u.tries].reverse().find((y) => y.progress)?.progress;
  return p?.total ? { kind: "count", words: t(p.unit === "items" ? "until.items" : "until.lights", p.done, p.total) } : undefined;
}

/** What the row leaves to its tooltip and the opened task. */
function rowLeft(x: Task, mark: RowSign, now: number): string[] {
  const c = x.card;
  if (!c) return [];
  const p = placeOf(x);
  const agent = harnessName(harnessOf(x));
  const ch = c.changes;
  const n = bgRunning(c.background);
  const u = A.S.untilOf(x);
  const last = lastStepAt(x);
  return [
    c.source?.label ?? "",
    c.keep?.name ?? c.helper?.name ?? "",
    p.kind !== "none" && p.device && manyComputers() ? t("onhand.holder.on", computerName(p.device), agent) : agent,
    ...holderFacts(x),
    n > 0 && !finished(x) ? t("bg.onhand", n) : "",
    [ch?.adds ? `+${ch.adds}` : "", ch?.dels ? `−${ch.dels}` : ""].filter(Boolean).join(" "),
    u?.state === "on" ? t("until.n", u.tries.length + 1) : "",
    c.rounds?.everyMs ? t("og.round.every", rhythm(c.rounds.everyMs)) : "",
    mark === "working" && Number.isFinite(last) && now - last >= QUIET_STEP_MS ? t("onhand.progress.last", ago(A.L, new Date(last).toISOString(), now)) : "",
  ];
}
