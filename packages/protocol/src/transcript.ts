// An opened task as turns (D210, after D152): each turn opens with what someone said to the agent
// (the brief, your words, the partner's) and holds the agent's answer in order: what it said and
// the progress it saved, and between them its steps, a run of them as one summary line (D268:
// "Read 9 files, ran 2 commands"), a failure, a subagent and a stretch of thinking each its own.
// Pure and language-neutral: the clients word blocks from their fields in their i18n. The
// Go port (apps/desktop/internal/views/transcript.go) passes the same cases
// (fixtures/transcript.json). Every text in a block has its keys hidden (redact.ts): the home
// already hides them in what it sends, this is the second wall.
import { defaultTold } from "./by-default.ts";
import type { Bodies, CantStart, LogEvent, OwnedFact } from "./index.ts";
import type { MediaRef } from "./media.ts";
import { redact } from "./redact.ts";
import { listSaid, type ListSaid } from "./pieces.ts";
import type { AgreedMark } from "./agreed.ts";
import { splitLineQuotes, type SentLine } from "./line-quote.ts";
import { briefShown } from "./brief-shown.ts";
import { type Marked, readMarks } from "./marked-note.ts";
import { backgroundStep, splitTool, stepOf, stepPath, type Step } from "./steps.ts";
import { harnessName } from "./harnesses.ts";
import type { Refusal } from "./refusals.ts";
import { editDiff } from "./editdiff.ts";

/** How a step came out: done, a real failure, or a look that found nothing (a probe's non-zero exit). */
export type Outcome = "ok" | "error" | "missing";

export interface StepRow {
  seq: number;
  /** Absent on a stretch of thinking (its headings are `thought`). */
  step?: Step;
  thought?: string;
  /** The same step this many times in a row. */
  n: number;
  outcome: Outcome;
  /** The command as it ran (shell steps), keys hidden: what opens on a tap, in mono. */
  command?: string;
  /** D530: the whole path a file tool read or edited, keys hidden: what its file chip opens. */
  path?: string;
  /** What it printed, keys hidden, at most 40 lines. */
  output?: string;
  /** D320: what it printed was cut at OUTPUT_MAX characters: its whole length (Show all opens it). */
  outputFull?: number;
  /** A real failure in words (D268): the service's own message, unwrapped from its JSON, else the
   *  telling line, keys hidden; `code` the HTTP status it named. The raw output stays in `output`. */
  hint?: string;
  code?: number;
  /** How long it took, from the event before it (a stretch of thinking, a subagent), in ms. */
  ms?: number;
  /** An edit's lines (editdiff.ts), keys hidden; `diffMore` past them; its counts. */
  diff?: string[];
  diffMore?: number;
  added?: number;
  removed?: number;
}

/** One kind of step in a group's summary (D268): how many, and a connected service's name. */
export interface Tally {
  kind: TallyKind;
  n: number;
  name?: string;
}
export type TallyKind = "edited" | "ran" | "used" | "read" | "searched" | "web" | "browsed" | "computer" | "waited" | "other";

/**
 * A line of a stretch (D268): one step, or a run of steps between two things said as one summary
 * line, its tally in priority order (edits, then commands, then the rest by count); the clients
 * say at most two and count the rest. A failure, a subagent and thinking stand on their own.
 */
export type Line = { k: "row"; row: StepRow } | { k: "group"; seq: number; rows: StepRow[]; n: number; tally: Tally[] };

/** An item of the agent's plan (its todo list), as its harness last wrote it (D268). */
export interface PlanItem {
  text: string;
  state: "todo" | "doing" | "done";
}

/** A turn (D210): what someone said to the agent, then everything up to the next thing said to it. */
export interface Turn {
  seq: number;
  prompt?: Block;
  body: Block[];
}

export type Block =
  // media (D206): the pictures that came with it (a brief, your words, the partner's) or that a report showed.
  // full (D320): the whole text's length when it was cut at TEXT_MAX (brief, voice, you, partner, report).
  // by "agent" (D813): in a subagent's own conversation, what the task's own agent asked it.
  | { k: "brief"; seq: number; text: string; full?: number; by: "you" | "partner" | "agent"; media?: MediaRef[]; /** D1198: what the partner added beside the person's words, in its own. */ note?: string }
  /** The agent's own words, said once; `saved` when its checkpoint said the same words. */
  | { k: "voice"; seq: number; text: string; full?: number; saved?: boolean }
  /**
   * D349: it saved its progress and the words were its own note (a checkpoint that isn't what it
   * just said): one quiet line, 保存了进度, never the note. A run of them in a row is one, the latest.
   */
  | { k: "saved"; seq: number }
  /** A stretch of steps between two things said; `live` = the one under way. */
  | { k: "steps"; seq: number; lines: Line[]; live?: boolean }
  /** The person's own words to the task. */
  | { k: "you"; seq: number; text: string; full?: number; media?: MediaRef[]; /** D1160: the lines quoted with it, read before the text is cut. */ quoted?: SentLine[]; /** Said about one thing of the work's list, by its name. */ about?: string; /** Done on the page of what was agreed (agreed.ts): `text` is the new line ("": taken off). */ agreed?: AgreedMark }
  /** D284: the person's Go on a card, relayed to the task: `label` the Go's ("" its plain Go), `text` what was sent (on hover). A quiet chip, never their bubble; it opens a turn. */
  | { k: "go"; seq: number; label: string; text: string }
  /** D677: `news`: what Ducter's PR watch told it, as facts (the owned_news logged after it); the
   *  clients say it as one line in the person's words, the text opening under it. */
  | { k: "partner"; seq: number; text: string; full?: number; media?: MediaRef[]; /** D1198: `text` is the person's own words, passed on whole; what the partner added is `note`. */ yours?: true; note?: string; news?: RelayNews }
  /** An earlier report to the partner (the latest is the outcome, said above the transcript). */
  | { k: "report"; seq: number; state: Bodies["report"]["state"]; text: string; full?: number; media?: MediaRef[]; /** D439: what the page check still found. */ docLeft?: string[]; /** D680: the agent's last words, when the report directly follows them (saidOnce); one tap away on the card. */ said?: { seq: number; text: string; full?: number } }
  /**
   * A runner's or harness's note that says something to a person (D207): `say` is what the clients
   * word in their i18n (`note.<say>`, `name` filled in), never the English it was logged in; `text`
   * is that line as logged, keys hidden, shown only on a tap for an error; `bad` = something failed.
   */
  | { k: "note"; seq: number; say: NoteSay; name?: string; text: string; bad?: boolean; effort?: string; from?: number; to?: number; at?: string; cant?: CantStart; tries?: number; reported?: string; refusal?: Refusal }
  /** What the talk says of the task's list (pieces.ts): it came, it grew, the work went on after a stop. */
  | { k: "list"; seq: number; said: ListSaid }
  /** The agent's plan (D268): one per task, where it first wrote it, holding its latest items. */
  | { k: "plan"; seq: number; items: PlanItem[] }
  /**
   * D271: a wait of the task's own came true and Ducter woke it ("等到了：「…」。接着做。"). It
   * opens a turn, as the words that wake it do, but reads as a hairline with its time; `text` is
   * the wait's reason (shown on hover), `timer` a wait for a time ("到时间了").
   */
  | { k: "wake"; seq: number; text: string; timer?: boolean; limit?: boolean } // limit (D297): text is the agent whose limit came back
  /**
   * D271: something Ducter itself told the agent (the person's phone lent or back, Ducter's browser
   * handed back, a Stop): never words the person said, so never their bubble. A hairline the
   * clients word from `told.<say>` (`name` filled in); `text` is what was sent, on hover only.
   */
  | { k: "told"; seq: number; say: ToldSay; name?: string; text: string };

/**
 * D677: what Ducter's PR watch told a task, as facts: the PR ("owner/repo#123"), each kind of news
 * once, the one that matters most first (merged, closed, changes, ci_failed, review, ci, comment,
 * push, other), who
 * wrote the first comment or review, and CI's counts when it ended. An older log (no facts) knows
 * only the PR, and that it was merged or closed.
 */
export interface RelayNews {
  pr: string;
  kinds: OwnedFact["kind"][];
  by?: string;
  passed?: number;
  total?: number;
}

const NEWS_RANK: OwnedFact["kind"][] = ["merged", "closed", "changes", "ci_failed", "review", "ci", "comment", "push", "other"];

/** D677: an owned_news body as RelayNews (undefined for a quiet look that told nothing). */
export function relayNewsOf(b: Bodies["owned_news"]): RelayNews | undefined {
  if (!b.news?.length) return undefined;
  const kinds: OwnedFact["kind"][] = [];
  let by: string | undefined, passed: number | undefined, total: number | undefined;
  for (const f of b.facts ?? []) {
    if (!kinds.includes(f.kind)) kinds.push(f.kind);
    if (!by && f.by && (f.kind === "comment" || f.kind === "review" || f.kind === "changes")) by = f.by;
    if (f.total !== undefined && total === undefined) (passed = f.passed ?? 0), (total = f.total);
  }
  if (!b.facts?.length && (b.seen?.state === "merged" || b.seen?.state === "closed")) kinds.push(b.seen.state);
  // The one that matters most leads: the line is worded from it.
  kinds.sort((x, y) => NEWS_RANK.indexOf(x) - NEWS_RANK.indexOf(y));
  return { pr: b.pr, kinds, ...(by ? { by } : {}), ...(total !== undefined ? { passed, total } : {}) };
}

/** What Ducter told the agent (D271). */
export type ToldSay = "adopted" | "lent" | "returned" | "stopped" | "declined" | "reopened" | "taken_back" | "given_back" | "loan_lost" | "looked" | "standin" | "standin_default" | "standin_back" | "other";

/** What a note says (D207). Every other system line (session started, memory recalled, a retry, an archive) says nothing. */
export type NoteSay = "closing" | "terminal" | "earlier" | "limit" | "compacted" | "compact_failed" | "interrupted" | "retry" | "stalled" | "offline" | "reconnecting" | "back" | "waiting_device" | "fresh" | "fresh_slow" | "fresh_large" | "moved" | "switched" | "retuned" | "account" | "account_other" | "effort_dropped" | "model_refused" | "guard" | "to_own_browser" | "error" | "error_delivery" | "error_start" | "error_resume" | "mend_reopen" | "mend_clone_here" | "mend_start_at" | "mend_clear_lock" | "mend_rethink" | "mend_stall" | "fresh_base" | "fresh_base_kept" | "fresh_base_kept_unpushed" | "fresh_base_kept_other";

const KICKOFF = /^(<brief>|Start the task ")/;
// D967: core/src/decisions.ts standInForward and core/src/stand-in.ts STAND_IN_TOLD_UNDO, read back.
const STANDIN_TOLD = /^Ducter answered this for the user from what they already said \("([\s\S]*?)"\): ([^\n]+)/;
const STANDIN_BACK = /^The user took back the answer Ducter gave for them on your question \("([^\n]*?)"\)/;

/** A system line as a note, or undefined when it says nothing to a person (D207). Shared by the Go port. */
export function noteOf(text: string, raw: unknown): { say: NoteSay; name?: string; bad?: boolean; effort?: string; from?: number; to?: number; at?: string; cant?: CantStart; reported?: string; refusal?: Refusal } | undefined {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const o = (k: string) => (r[k] && typeof r[k] === "object" ? (r[k] as Record<string, unknown>) : undefined);
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  // D297: the agent's usage limit ran out: one calm line (when it resets, if it said), never an
  // error; the turn that failed on it says nothing of its own.
  const lim = o("limit");
  if (lim && str(lim.harness)) return { say: "limit", name: harnessName(String(lim.harness)), ...(str(lim.resetsAt) ? { at: str(lim.resetsAt) } : {}) };
  if (r.kind === "turn_ended" && r.outcome === "failed" && (r.failure === "quota" || r.failure === "rate_limited")) return undefined;
  const from = (re: RegExp) => re.exec(text)?.[1]?.trim() || undefined;
  // D1161: what was said while the person had it in their own terminal follows.
  // from: how many of the turns said there aren't listed (-1: earlier ones, not counted); bad: none of them could be read.
  const term = o("terminal");
  if (term) return { say: "terminal", ...(term.cut ? { from: -1 } : typeof term.left === "number" && term.left > 0 ? { from: term.left } : {}), ...(term.unread ? { bad: true } : {}) };
  // D299: a session the person ran outside Ducter: its earlier turns follow, said with the agent and the day it began.
  const out = o("outside");
  if (out) return { say: "earlier", ...(str(out.agent) ? { name: harnessName(String(out.agent)) } : {}), ...(str(out.at) ? { at: str(out.at) } : {}) };
  // D268: a divider for a compaction or an interruption; a retry only while it is the latest thing.
  // D288: with the size before and after when known (压缩了上下文 · 152k → 31k).
  if (r.kind === "compaction_ended" && r.outcome !== "failed") {
    const size = (v: unknown) => (typeof v === "number" && v > 0 ? Math.round(v) : undefined);
    const from = size(r.before) ?? size(r.contextTokens);
    const to = size(r.after);
    return { say: "compacted", ...(from ? { from } : {}), ...(to ? { to } : {}) };
  }
  if (r.slash === "compact" && r.failed) return { say: "compact_failed", ...(o("refusal")?.code ? { refusal: o("refusal") as unknown as Refusal } : { bad: true }) }; // a no with its reason is no error
  // D1165: its last session is still open on its computer (name; none: the home).
  const closing = o("closing");
  if (closing) return { say: "closing", ...(str(closing.name) ? { name: str(closing.name) } : {}) };
  if (r.kind === "turn_ended" && r.outcome === "aborted") return { say: "interrupted" };
  if (r.kind === "retry") return { say: "retry", ...((n) => (n ? { name: n } : {}))(from(/^retry (\d+)/)) };
  // D473: Ducter's own repair, one quiet line (never an error): what it does, and where.
  const md = o("mend");
  if (md && ["reopen", "clone_here", "start_at", "clear_lock", "rethink", "stall"].includes(String(md.how))) return { say: `mend_${String(md.how)}` as NoteSay, ...(str(md.name) ? { name: str(md.name) } : {}) };
  // D1247: it was slow to start and was started again at once: the same line as Ducter's own second start.
  if (r.startAgain) return { say: "mend_reopen" };
  if (r.stall) return { say: "stalled" };
  // D908: more words after the work was merged: from the latest base, or the copy kept as it was.
  const fb = o("freshBase");
  if (fb) {
    const base = str(fb.base);
    const named = base ? { name: base } : {};
    if (fb.kept === "uncommitted") return { say: "fresh_base_kept", ...named };
    if (fb.kept === "unpushed") return { say: "fresh_base_kept_unpushed", ...named };
    if (fb.kept) return { say: "fresh_base_kept_other", ...named };
    return { say: "fresh_base", ...named };
  }
  // D528: only a resume the agent refused is said. A round's fresh session (D394's designed path:
  // a long rest or a compaction, seeded from the checkpoints) is silent: it was said every round.
  // D804: picking up the last session took too long, so a new one carries on: said as that.
  if (r.fresh === "slow_open") return { say: "fresh_slow" };
  // D809: a handed-over conversation too large to resume: a new session from its own summary.
  if (r.fresh === "large") return { say: "fresh_large" };
  if (r.fresh && r.fresh !== "round") return { say: "fresh" };
  if (r.effortDropped) return { say: "effort_dropped", ...(str(r.effortDropped) ? { name: str(r.effortDropped) } : {}) };
  // D698 (#289): OAR refused a session that asked for one model and would have run another
  // (codex's readback: "kept model X although Y was requested"). Never a silent substitute: one
  // clear line on the task names both. name = the model asked for, reported = what the harness has.
  const mr = o("modelRefused");
  if (mr) return { say: "model_refused", bad: true, ...(str(mr.asked) ? { name: str(mr.asked) } : {}), ...(str(mr.reported) ? { reported: str(mr.reported) } : {}) };
  if (o("browser")?.guard) return { say: "guard" };
  if (o("browser")?.driver === "cua") return { say: "to_own_browser" };
  // D282: the same agent with another model or effort: its model (the clients word it) and effort.
  const rt = o("retuned");
  if (rt) return { say: "retuned", ...(str(rt.model) ? { name: str(rt.model) } : {}), ...(str(rt.effort) ? { effort: str(rt.effort) } : {}) };
  // D820 (where.md §21): the same agent on another of its accounts here: who, when it is known.
  const am = o("accountMoved");
  if (am) return str(am.who) ? { say: "account", name: str(am.who) } : { say: "account_other", ...(str(am.harness) ? { name: harnessName(String(am.harness)) } : {}) };
  const sw = o("switched");
  const mv = o("moved");
  // D157: another computer ("换到 hel 接着做"); D282: another agent ("换成 Codex 接着做"), both with their time.
  if (mv) return { say: "moved", ...(str(mv.to) ? { name: str(mv.to) } : {}) };
  if (sw) return { say: "switched", ...(str(sw.to) ? { name: harnessName(String(sw.to)) } : {}) };
  // D293: its worker dropped and holds the session for its grace.
  if (r.device !== undefined && r.reconnecting === true) return { say: "reconnecting", ...((n) => (n ? { name: n } : {}))(str(r.name) ?? from(/^(.+?) dropped/)) };
  if (r.device !== undefined && r.offline === true) return { say: "offline", ...((n) => (n ? { name: n } : {}))(str(r.name) ?? from(/^(.+?) disconnected/)) };
  if (r.device !== undefined && r.offline === false) return { say: "back", ...((n) => (n ? { name: n } : {}))(str(r.name) ?? from(/^(.+?) is back/)) };
  if (r.waits === "asleep" || r.waits === "unreachable") return { say: "waiting_device", ...((n) => (n ? { name: n } : {}))(str(r.name) ?? from(/^waiting for (.+?):/)) };
  // #363: the words that didn't get through say why inline (its cant), never only on hover.
  if (/^delivery failed/i.test(text)) {
    const c = o("cant");
    return { say: "error_delivery", bad: true, ...(c && typeof c.why === "string" ? { cant: c as unknown as CantStart } : {}) };
  }
  // D472: each attempt says why it couldn't start, in the clients' words for its cant (never a bare 没能开始).
  if (/^failed to start/i.test(text)) {
    const c = o("cant");
    return { say: "error_start", bad: true, ...(c && typeof c.why === "string" ? { cant: c as unknown as CantStart } : {}) };
  }
  if (/^(failed to resume|could not switch|Claude in Chrome isn't connected, and)/i.test(text)) return { say: "error_resume", bad: true };
  if (/^(turn failed|event stream error|nudge failed|failed to)/i.test(text)) return { say: "error", bad: true };
  return undefined;
}

// D271: the words core's work.ts sends a task when its own wait ends (zh, en), timers first.
const WAKES: [RegExp, boolean, true?][] = [
  // D297 (core work.ts limitWake): the agent's limit came back; the reason is the agent.
  [/^(.+?) 的额度恢复了，接着做刚才没做完的。$/, true, true],
  [/^(.+?)'s usage limit has reset\. Carry on where you left off\.$/, true, true],
  // D429: a task in rounds hears one more line after its wake (a round ends with progress): kept off the hairline.
  // D593: a Keep's round hears the Keep itself next (「…」现在的要求 / What “…” asks now).
  [/^到时间了：「([\s\S]+?)」。接着做。(?:\n\n(?:这是循环里的一轮|「[^」\n]+」现在的要求)[\s\S]*)?$/, true],
  [/^It's time: "([\s\S]+?)"\. Carry on\.(?:\n\n(?:This is one round|What “[^”\n]+” asks now)[\s\S]*)?$/, true],
  [/^等到了：「([\s\S]+?)」(?:（[^（）]*）)?。接着做。(?:\n\n(?:这是循环里的一轮|「[^」\n]+」现在的要求)[\s\S]*)?$/, false],
  [/^The wait is over: "([\s\S]+?)"(?: \([^()]*\))?\. Carry on\.(?:\n\n(?:This is one round|What “[^”\n]+” asks now)[\s\S]*)?$/, false],
];

/** A wake as Ducter sends it (D271): the wait's reason and whether it was a timer, or undefined. */
export function wakeOf(text: string): { reason: string; timer: boolean; limit?: true } | undefined {
  for (const [re, timer, limit] of WAKES) {
    const m = re.exec(text.trim());
    if (m) return { reason: m[1]!.trim(), timer, ...(limit ? { limit } : {}) };
  }
  return undefined;
}

// D271: Ducter's own words to a task, logged before they carried from "ducter" (as from the user).
const TOLD: [RegExp, ToldSay][] = [
  [/^You may use (.+?) now: the user's own phone/, "lent"],
  [/^(?:Ducter's (?:browser|phone) is yours again|The user handed Ducter's browser back)/, "returned"],
  [/^(.+?) (?:is back\. If the work still needs it|answers again and is still lent to you)/, "returned"],
  [/^The user (?:said no to lending you their phone|said not now to using their own phone)/, "declined"],
  [/^The user pressed 停下 \/ Stop/, "stopped"],
  [/^The user reopened this task\./, "reopened"],
  // D437: another AI looked the result over first and found something (fresh-look.ts fixAsk): name = that AI.
  [/^Before your result goes to the user, another AI \((.+?)\) read it/, "looked"],
  // D299: a session from outside Ducter, carried on here.
  [/^The user picked this session up again in Ducter/, "adopted"],
  // D280: a loan of the person's own phone ended: they took it back (Stop, a lock, Android's switch,
  // the chip removed), the task gave it back or finished, or it was lost.
  [/^Your loan of (.+?) ended: (?:the user |Android's switch for Ducter went off)/, "taken_back"],
  [/^Your loan of (.+?) ended: (?:you gave it back|the task finished)/, "given_back"],
  [/^Your loan of (.+?) ended: /, "loan_lost"],
  // D284: Ducter's words about the person's phone logged as from the user before D271/D280
  // (D238's first Stop; its recording, its screen waking), and any other line that names the
  // person as "the user": a person never calls themself that to their own agent.
  [/^The user stopped you using their phone/, "stopped"],
  [/^(?:Recording .+?'s screen now|The recording (?:of .+?'s screen didn't start|is saved|stopped early)|.+?'s screen (?:is on again and it is still lent to you|went off by itself \(a screen timeout))/, "other"],
  [/^The user\b/, "other"],
];

/**
 * What Ducter told the agent (D271), from a user-role line: `from` "ducter" always is; an older
 * line from "user" is when its words are one of Ducter's own. Undefined for the person's words.
 */
export function toldOf(text: string, from?: string): { say: ToldSay; name?: string } | undefined {
  // D967: the stand-in's answer as the task heard it (decisions.ts standInForward): the line in the
  // task's 经过 says who answered and what, never "gave it a note"; a default rests on no quote.
  // D1254: a default nobody answered, the question's own or the stand-in's, is said as one: never as a Go they pressed.
  const took = defaultTold(text);
  if (took) return { say: "standin_default", name: took };
  const si = STANDIN_TOLD.exec(text.trim());
  if (si) return { say: si[1] ? "standin" : "standin_default", name: si[2]!.trim() };
  const back = STANDIN_BACK.exec(text.trim());
  if (back) return { say: "standin_back", name: back[1]!.trim() };
  for (const [re, say] of TOLD) {
    const m = re.exec(text.trim());
    if (m) return { say, ...(m[1] ? { name: m[1].trim() } : {}) };
  }
  return from === "ducter" ? { say: "other" } : undefined;
}

const turnEnded = (raw: unknown) => {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return r.turnEnd === true || r.kind === "turn_ended";
};

/**
 * D271: whether the agent is in a turn now: it did or heard something since its last turn ended
 * (or no turn has ended yet). A task resting on a wait after its turn ended is not, so its end
 * line says what it waits for, never that it is thinking. Shared by the Go port.
 */
export function inTurn(events: LogEvent[]): boolean {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!;
    if (e.kind !== "task_event") continue;
    const b = e.body as Bodies["task_event"];
    // A runner's note or the harness's background work says nothing about the turn.
    if (b.role === "system") {
      if (turnEnded(b.raw)) return false;
      continue;
    }
    return true;
  }
  return events.some((e) => e.kind === "task_open");
}

// D284: the words core's decisions.ts relays a Go on a card in (forwardText), and the label the
// card's Go carried when the words don't name it ("" = the card's plain Go).
const GOS: [RegExp, string][] = [
  [/^The user says they're done on the phone \(/, "Done"],
  [/^The user says they're signed in to /, ""],
  [/^The user said Go: /, ""],
  [/^The user said OK to use /, ""],
];

/**
 * The person's Go on a card as Ducter relays it to the task, its label ("User says Go: …."; the
 * longer relays of a payment, a sign-in, a phone step say no label: ""), or undefined.
 */
export function goRelay(text: string): string | undefined {
  const s = text.trim();
  if (s.startsWith("User says Go: ")) return s.slice("User says Go: ".length).trim().replace(/[.。]+$/, "");
  return GOS.find(([re]) => re.test(s))?.[1];
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const clipLines = (s: string, n: number) => s.split("\n").slice(0, n).join("\n");

function shellCommand(input: unknown): string {
  if (typeof input === "string") return input;
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  for (const k of ["command", "cmd", "script", "code", "CommandLine"]) {
    const v = o[k];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (Array.isArray(v) && v.every((x) => typeof x === "string")) return (v as string[]).join(" ");
  }
  return "";
}

/** A failure's telling line: the first that names an error, else the last that says anything. */
export function failLine(output: string): string {
  const ls = output.split("\n").map((l) => l.trim()).filter(Boolean);
  // The last line that says something; a stack frame ("at f (x.js:8)") says nothing to a person (D268).
  const said = ls.filter((x) => !/^at\s/.test(x));
  const l = ls.find((x) => /error|fail|✗|exception|fatal|denied|not found|cannot|panic/i.test(x) && !/\b0 (fail|error)/i.test(x)) ?? said.at(-1) ?? ls.at(-1) ?? "";
  return [...l].length > 160 ? [...l].slice(0, 159).join("") + "…" : l;
}

/** Output that says nothing ("Action completed."): its step has nothing to open (D268). */
export const trivialOutput = (s: string) => /^(action completed|completed|ok|done|success|succeeded|true|null|\{\}|\[\])?[.!]?$/i.test(s.trim());

/** A failure in words (D268): the message inside a service's JSON and the HTTP status it names. */
export function failOf(output: string): { hint: string; code?: number } {
  const raw = output.trim();
  let hint = "";
  let code: number | undefined;
  const status = (v: unknown) => {
    const n = typeof v === "number" ? v : typeof v === "string" && /^\d{3}$/.test(v) ? Number(v) : 0;
    return n >= 100 && n < 600 ? n : undefined;
  };
  const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const j = raw.indexOf("{");
  const k = raw.lastIndexOf("}");
  if (j >= 0 && k > j) {
    try {
      const o = JSON.parse(raw.slice(j, k + 1)) as Record<string, unknown>;
      const e = (o.error && typeof o.error === "object" ? o.error : {}) as Record<string, unknown>;
      hint = s(o.message) || s(e.message) || s(o.error) || s(o.detail);
      code = status(o.status) ?? status(e.code) ?? status(o.code) ?? status(e.status);
      if (!hint) hint = failLine(raw.slice(0, j)).replace(/[:：]\s*$/, "");
    } catch {}
  }
  if (!hint) hint = failLine(raw);
  if (code === undefined) {
    const m = /\b(?:HTTP|status|error|code)\b[^\d\n]{0,12}([1-5]\d\d)\b/i.exec(raw);
    if (m) code = Number(m[1]);
  }
  if ([...hint].length > 160) hint = [...hint].slice(0, 159).join("") + "…";
  return { hint, ...(code !== undefined ? { code } : {}) };
}

const KNOWN_SERVICES: Record<string, string> = {
  github: "GitHub", gitlab: "GitLab", linear: "Linear", slack: "Slack", notion: "Notion", figma: "Figma", sentry: "Sentry",
  jira: "Jira", stripe: "Stripe", vercel: "Vercel", supabase: "Supabase", "nowledge-mem": "Nowledge Mem", gmail: "Gmail",
};

/** A connected service's name as a person says it: github → GitHub, claude_ai_Gmail → Gmail. */
export function serviceName(server: string): string {
  const s = server.replace(/^claude_ai_/i, "").replace(/^plugin_[^_]+_/i, "");
  const known = KNOWN_SERVICES[s.toLowerCase()];
  if (known) return known;
  return s
    .split(/[-_.\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

const TALLY_ORDER: TallyKind[] = ["edited", "ran", "used", "read", "searched", "web", "browsed", "computer", "waited", "other"];

/** What a run of steps did, by kind: edits first, then commands, then the rest, most first. */
export function tallyOf(rows: StepRow[]): Tally[] {
  const by = new Map<string, Tally>();
  for (const r of rows) {
    const st = r.step!;
    let kind: TallyKind = "other";
    let name = "";
    if (st.kind === "edited" || st.kind === "ran" || st.kind === "read" || st.kind === "browsed" || st.kind === "computer" || st.kind === "waited") kind = st.kind;
    else if (st.kind === "searched") kind = st.act === "web" ? "web" : "searched";
    else if (st.kind === "other" && st.via) (kind = "used"), (name = serviceName(st.via));
    const key = `${kind}:${name}`;
    const t = by.get(key) ?? { kind, n: 0, ...(name ? { name } : {}) };
    t.n += r.n;
    by.set(key, t);
  }
  const rank = (t: Tally) => (t.kind === "edited" ? 0 : t.kind === "ran" ? 1 : 2);
  return [...by.values()].sort((a, b) => rank(a) - rank(b) || (rank(a) === 2 ? b.n - a.n : 0) || TALLY_ORDER.indexOf(a.kind) - TALLY_ORDER.indexOf(b.kind));
}

/** A row that stands on its own line: thinking, a failure, a subagent (D268). */
const alone = (r: StepRow) => !r.step || r.outcome === "error" || r.step.kind === "delegated" || r.step.kind === "background";

/** A stretch's rows as lines (D268): a run of two or more steps is one summary line. */
export function linesOf(rows: StepRow[]): Line[] {
  const out: Line[] = [];
  let run: StepRow[] = [];
  const flush = () => {
    const n = run.reduce((a, r) => a + r.n, 0);
    if (n >= 2) out.push({ k: "group", seq: run[0]!.seq, rows: run, n, tally: tallyOf(run) });
    else for (const r of run) out.push({ k: "row", row: r });
    run = [];
  };
  for (const r of rows) {
    if (alone(r)) {
      flush();
      out.push({ k: "row", row: r });
    } else run.push(r);
  }
  flush();
  return out;
}

/** A harness's plan (Claude Code's TodoWrite, Codex's update_plan) as items, or undefined. */
export function planOf(name: string, input: unknown): PlanItem[] | undefined {
  const [, tool] = splitTool(name);
  const o = (input && typeof input === "object" && !Array.isArray(input) ? input : {}) as Record<string, unknown>;
  const list = tool === "TodoWrite" || tool === "todo_write" || tool === "todowrite" ? o.todos : tool === "update_plan" ? o.plan : undefined;
  if (!Array.isArray(list)) return undefined;
  const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const items: PlanItem[] = [];
  for (const x of list) {
    const e = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const text = s(e.content) || s(e.step) || s(e.text) || s(e.title);
    if (!text) continue;
    const st = s(e.status).toLowerCase();
    items.push({ text: redact(text), state: /complete|done/.test(st) ? "done" : /progress|doing|active|running/.test(st) ? "doing" : "todo" });
  }
  return items.length ? items : undefined;
}

/** The seq of the last event a block holds (a stretch's last step): how long a turn took (D268). */
export function lastSeq(b: Block): number {
  if (b.k !== "steps") return b.seq;
  let s = b.seq;
  for (const l of b.lines) for (const r of l.k === "row" ? [l.row] : l.rows) s = Math.max(s, r.seq);
  return s;
}

/** Blocks as turns: a brief, your words or the partner's open one (D210). */
export function turnsOf(blocks: Block[]): Turn[] {
  const out: Turn[] = [];
  for (const b of blocks) {
    if (b.k === "brief" || b.k === "you" || b.k === "partner" || b.k === "wake" || b.k === "told" || b.k === "go") out.push({ seq: b.seq, prompt: b, body: [] });
    else {
      if (!out.length) out.push({ seq: b.seq, body: [] });
      out.at(-1)!.body.push(b);
    }
  }
  return out;
}

const isRetry = (b: Block | undefined) => b?.k === "note" && b.say === "retry";

/**
 * D320: the most of one text a block carries (the agent's words, the person's, a brief, a report),
 * and of a step's output: a megabyte pasted or printed is never laid out whole. `full` on the block
 * (`outputFull` on a row) is the whole length; the clients offer 显示全部 / Show all, which opens the
 * whole text, read from its event, in the viewer.
 */
export const TEXT_MAX = 20_000;
export const OUTPUT_MAX = 8_000;
const clip = (s: string, max: number): [string, number | undefined] => (s.length > max ? [s.slice(0, max).replace(/[\ud800-\udbff]$/, "") + "…", s.length] : [s, undefined]);
/** A text clipped to TEXT_MAX and keys hidden, with `full` when it was cut. */
const words = (s: string): { text: string; full?: number } => {
  const [c, full] = clip(s, TEXT_MAX);
  return { text: redact(c), ...(full ? { full } : {}) };
};

/** D1198: what the person said and handed over as the text, and the partner's note beside it; with nothing of theirs, the note is the text. */
function voices(m: Marked): { text: string; full?: number; note?: string } {
  // `rest` is code's own (how to tick the asks off): plumbing, as D415 has it.
  const note = m.note && briefShown(m.note);
  if (!theirs(m)) return words(note || m.rest);
  return { ...words([...m.words.map((w) => w.text), ...m.came].join("\n\n")), ...(note ? { note: words(note).text } : {}) };
}
const theirs = (m: Marked) => m.words.length + m.came.length > 0;

/**
 * What opens a turn (D210), from one event: the brief (the first task_open with one, unless
 * `briefed`), the person's words, the partner's, a wake, Ducter's own note or a Go relayed (D271,
 * D284); undefined for everything else. Shared by blocksOf and the session index (D320), so both
 * cut turns in the same places.
 */
export function promptOf(ev: LogEvent, briefed: boolean): Block | undefined {
  if (ev.kind === "task_open") {
    const b = ev.body as Bodies["task_open"];
    // A task opened before its brief was written (D120) logs an empty one first; a retitle is a later one.
    if (briefed || !b.brief?.trim()) return undefined;
    const m = b.origin === "you" ? undefined : readMarks(b.brief);
    if (m) return { k: "brief", seq: ev.seq, ...voices(m), by: theirs(m) ? "you" : "partner", ...(b.media?.length ? { media: b.media } : {}) };
    return { k: "brief", seq: ev.seq, ...words(briefShown(b.brief.trim())), by: b.origin === "you" ? "you" : "partner", ...(b.media?.length ? { media: b.media } : {}) };
  }
  if (ev.kind !== "task_event") return undefined;
  const b = ev.body as Bodies["task_event"];
  if (b.role !== "user" || b.thinking?.length || b.tool) return undefined;
  const text = (b.text ?? "").trim();
  if (!text && !b.media?.length) return undefined;
  const media = b.media?.length ? { media: b.media } : {};
  // D813: in a subagent's own conversation, what the task's agent asked it opens each turn.
  if (b.from === "agent") return { k: "brief", seq: ev.seq, ...words(text), by: "agent" };
  // The runner's kickoff (the brief again in tags) is not what anyone said.
  if (b.from === "runner" || (!b.from && KICKOFF.test(text))) return undefined;
  const fromPartner = b.from === "partner" || ev.origin === "partner";
  const wake = fromPartner ? wakeOf(text) : undefined;
  // D284: the person's Go on a card, as Ducter relays it, is a quiet chip, never their bubble.
  const go = fromPartner ? undefined : goRelay(text);
  const told = fromPartner || go !== undefined ? undefined : toldOf(text, b.from);
  if (wake) return { k: "wake", seq: ev.seq, text: redact(wake.reason), ...(wake.timer ? { timer: true } : {}), ...(wake.limit ? { limit: true } : {}) };
  if (go !== undefined) return { k: "go", seq: ev.seq, label: redact(go), text: redact(text) };
  if (told) return { k: "told", seq: ev.seq, say: told.say, ...(told.name ? { name: redact(told.name) } : {}), text: redact(text) };
  const m = fromPartner ? readMarks(text) : undefined;
  if (m) return { k: "partner", seq: ev.seq, ...voices(m), ...(theirs(m) ? { yours: true as const } : {}), ...media };
  if (fromPartner) return { k: "partner", seq: ev.seq, ...words(text), ...media };
  // What stands above the words for the agent (the thing they are about, the line they replace) is a fact beside them here: nobody typed that mark.
  const raw = b.raw as { thing?: unknown; agreed?: AgreedMark } | undefined;
  const under = (above: string) => ((q) => (text.startsWith(q) ? text.slice(q.length) : text))(`${above.split("\n").map((l) => `> ${l}`).join("\n")}\n\n`);
  if (raw?.agreed) return { k: "you", seq: ev.seq, ...words(raw.agreed.off ? "" : raw.agreed.was && !raw.agreed.yes ? under(raw.agreed.was) : text), agreed: { ...raw.agreed, ...(raw.agreed.was ? { was: redact(raw.agreed.was) } : {}) } };
  if (typeof raw?.thing === "string") return { k: "you", seq: ev.seq, ...words(under(raw.thing)), ...media, about: redact(raw.thing) };
  const quoted = splitLineQuotes(text).map((l) => (l.note ? { ...l, note: redact(l.note) } : l));
  return { k: "you", seq: ev.seq, ...words(text), ...media, ...(quoted.length ? { quoted } : {}) };
}

/**
 * D320: what a part of a task's events (one turn of its session index) needs from the events
 * before it, so building it alone gives what building them all would: whether the brief was said
 * already, the latest report's seq (said above the transcript, never in it), the time of the event
 * before (how long its first step took), that more follows (a retry at its end is no longer the
 * latest), and the app a run of browser steps was in.
 */
export interface BuildCtx {
  briefed?: boolean;
  lastReport?: number;
  prevTs?: string;
  more?: boolean;
  app?: string;
}

/** A task's events (its stream, in order) as blocks. `working`: the task is at it now, so its last stretch is live. */
export function blocksOf(harness: string, events: LogEvent[], working: boolean, ctx: BuildCtx = {}): Block[] {
  return build(harness, events, working, ctx).blocks;
}

/**
 * D471 round 2: a start that failed the same way again (the same reason on the same computer, with
 * only notes between: Ducter's own retries, D473) is one line with how many tries, never the same
 * "couldn't start" stacked: the later one stays, with `tries`, the earlier ones go.
 */
export function collapseStarts(out: Block[]): void {
  const key = (b: Block) => (b.k === "note" && b.say === "error_start" ? (b.cant ? `${b.cant.why}|${b.cant.computer ?? ""}|${b.cant.what ?? ""}` : "?") : undefined);
  for (let i = out.length - 1; i > 0; i--) {
    const k = key(out[i]!);
    if (k === undefined) continue;
    for (let j = i - 1; j >= 0; j--) {
      const b = out[j]!;
      if (b.k !== "note") break;
      if (b.say !== "error_start") continue;
      if (key(b) !== k) break;
      const later = out[i] as Extract<Block, { k: "note" }>;
      later.tries = (later.tries ?? 1) + (b.tries ?? 1);
      out.splice(j, 1);
      i--;
    }
  }
}

/** blocksOf, and the app its last browser step was in (for the part after it, D320). */
export function build(harness: string, events: LogEvent[], working: boolean, ctx: BuildCtx = {}): { blocks: Block[]; app: string } {
  const out: Block[] = [];
  const lastReport = "lastReport" in ctx ? ctx.lastReport : events.filter((e) => e.kind === "report").at(-1)?.seq;
  let app = ctx.app ?? "";
  let briefed = !!ctx.briefed;
  // The rows of each stretch, made into lines at the end.
  const rowsOf = new Map<Block, StepRow[]>();
  const stretch = (): StepRow[] | undefined => {
    const b = out.at(-1);
    return b?.k === "steps" ? rowsOf.get(b) : undefined;
  };
  const addRow = (seq: number, row: StepRow) => {
    let s = stretch();
    if (!s) {
      const b: Block = { k: "steps", seq, lines: [] };
      out.push(b);
      rowsOf.set(b, (s = []));
    }
    s.push(row);
  };
  let plan: Extract<Block, { k: "plan" }> | undefined;
  // How long since the event before (thinking ends when what follows begins; a subagent's call is logged when it ends).
  let prevTs = ctx.prevTs ? Date.parse(ctx.prevTs) : NaN;
  const since = (ts: string) => {
    const ms = Date.parse(ts) - prevTs;
    return Number.isFinite(ms) && ms >= 0 ? { ms } : {};
  };
  for (const ev of events) {
    const took = since(ev.ts);
    prevTs = Date.parse(ev.ts);
    // A retry is said only while it is the latest thing: whatever comes next takes its place.
    const sys = ev.kind === "task_event" ? (ev.body as Bodies["task_event"]) : undefined;
    if (isRetry(out.at(-1)) && !(sys?.role === "system" && !noteOf((sys.text ?? "").trim(), sys.raw))) out.pop();
    switch (ev.kind) {
      case "task_open": {
        const p = promptOf(ev, briefed);
        if (p) (briefed = true), out.push(p);
        break;
      }
      case "checkpoint": {
        const raw = (ev.body as Bodies["checkpoint"]).text.trim();
        if (!raw) break;
        const w = words(raw);
        // Saved what it just said: the same words once, marked saved.
        const said = [...out].reverse().find((b) => b.k !== "steps");
        const prev = out.at(-1);
        if (said?.k === "voice" && norm(said.text) === norm(w.text)) said.saved = true;
        // D349: else its own note, which the person doesn't read: only that it saved, under the
        // words it just said when nothing came between, else one quiet line (a run of them is one).
        else if (prev?.k === "voice") prev.saved = true;
        else if (prev?.k === "saved") prev.seq = ev.seq;
        else out.push({ k: "saved", seq: ev.seq });
        break;
      }
      case "pieces": {
        const said = listSaid(ev);
        if (said) out.push({ k: "list", seq: ev.seq, said });
        break;
      }
      case "owned_news": {
        // D677: what the PR watch just told it, as facts, on the words it was told in (logged just
        // before this; the agent may have begun its turn in between).
        const news = relayNewsOf(ev.body as Bodies["owned_news"]);
        if (!news) break;
        for (let i = out.length - 1; i >= 0; i--) {
          const p = out[i]!;
          if (p.k !== "partner") continue;
          if (!p.news) p.news = news;
          break;
        }
        break;
      }
      case "report": {
        const r = ev.body as Bodies["report"];
        // The latest is the outcome, said above the transcript; D349: a progress report is no
        // outcome (a watcher's "nothing new"), so it stays where it was said.
        if (ev.seq === lastReport && r.state !== "progress") break;
        out.push({ k: "report", seq: ev.seq, state: r.state, ...words(r.summary), ...(r.media?.length ? { media: r.media } : {}), ...(r.doc?.left.length ? { docLeft: r.doc.left } : {}) });
        break;
      }
      case "task_event": {
        const b = ev.body as Bodies["task_event"];
        if (b.thinking?.length) {
          addRow(ev.seq, { seq: ev.seq, thought: redact(clip(b.thinking.join("\n"), TEXT_MAX)[0]), n: 1, outcome: "ok", ...took });
          break;
        }
        if (b.tool) {
          // D268: the agent's plan, one per task, its latest items where it first wrote it.
          const items = planOf(b.tool.name, b.tool.input);
          if (items) {
            if (plan) plan.items = items;
            else out.push((plan = { k: "plan", seq: ev.seq, items }));
            break;
          }
          const st = stepOf(harness, b.tool);
          if (st.hidden) break;
          // The app a run of browser and computer steps works in carries over to the steps that don't name it.
          if (st.kind === "browsed" || st.kind === "computer") {
            if (!st.app && app) st.app = app;
            else if (st.app) app = st.app;
          }
          if (st.target) st.target = redact(st.target);
          if (st.says) st.says = redact(st.says);
          const outcome: Outcome = b.tool.ok === false ? (st.probe ? "missing" : "error") : "ok";
          const prev = stretch()?.at(-1);
          if (prev?.step && outcome === "ok" && prev.outcome === "ok" && JSON.stringify(prev.step) === JSON.stringify(st)) {
            prev.n++;
            break;
          }
          const command = st.kind === "ran" || st.kind === "searched" || st.kind === "read" || st.kind === "browsed" ? redact(clip(shellCommand(b.tool.input), OUTPUT_MAX)[0]) : "";
          const [full, outputFull] = clip((b.tool.output ?? "").trimEnd(), OUTPUT_MAX);
          const output = trivialOutput(full) ? "" : redact(clipLines(full, 40));
          const fail = outcome === "error" ? failOf(full) : undefined;
          const hint = fail ? { ...(fail.hint ? { hint: redact(fail.hint) } : {}), ...(fail.code ? { code: fail.code } : {}) } : {};
          const d = st.kind === "edited" && st.act !== "mkdir" ? editDiff(b.tool.input) : undefined;
          const path = st.kind === "read" || st.kind === "edited" ? redact(stepPath(b.tool)) : "";
          const diff = d ? { diff: d.lines.map((l) => redact(l)), ...(d.more ? { diffMore: d.more } : {}), ...(d.added ? { added: d.added } : {}), ...(d.removed ? { removed: d.removed } : {}) } : {};
          addRow(ev.seq, { seq: ev.seq, step: st, n: 1, outcome, ...(command ? { command } : {}), ...(path ? { path } : {}), ...(output ? { output } : {}), ...(output && outputFull ? { outputFull } : {}), ...hint, ...diff, ...(st.kind === "delegated" ? took : {}) });
          break;
        }
        const text = (b.text ?? "").trim();
        if (b.role === "system") {
          // D266: the harness's own background work, started and ended, as a step of the stretch.
          const bg = backgroundStep(b.raw);
          if (bg) {
            if (bg.quiet) break; // D521: the tray says it
            if (bg.step.target) bg.step.target = redact(bg.step.target);
            addRow(ev.seq, { seq: ev.seq, step: bg.step, n: 1, outcome: bg.failed ? "error" : "ok" });
            break;
          }
          // D288: the first reading after a compaction is its size after.
          const cx = b.raw as { kind?: string; after?: boolean; contextTokens?: number } | undefined;
          if (cx?.kind === "context") {
            if (cx.after && typeof cx.contextTokens === "number" && cx.contextTokens > 0) {
              for (let i = out.length - 1; i >= 0; i--) {
                const c = out[i]!;
                if (c.k !== "note" || c.say !== "compacted") continue;
                if (c.to === undefined) c.to = Math.round(cx.contextTokens);
                break;
              }
            }
            break;
          }
          const n = noteOf(text, b.raw);
          if (n) out.push({ k: "note", seq: ev.seq, ...n, text: redact(clip(text, OUTPUT_MAX)[0]) });
          break;
        }
        if (!text && !b.media?.length) break;
        if (b.role === "user") {
          const p = promptOf(ev, briefed);
          if (p) out.push(p);
          break;
        }
        if (b.role === "assistant") out.push({ k: "voice", seq: ev.seq, ...words(text) });
        break;
      }
    }
  }
  for (const b of out) if (b.k === "steps") b.lines = linesOf(rowsOf.get(b)!);
  collapseStarts(out);
  // D320: a part with more after it: its retry is no longer the latest thing.
  if (ctx.more && isRetry(out.at(-1))) out.pop();
  // A retry says itself only as the latest thing; the stretch before it is still the live one.
  const last = isRetry(out.at(-1)) ? out.at(-2) : out.at(-1);
  if (working && last?.k === "steps") last.live = true;
  return { blocks: out, app };
}

/** The agent's latest words (a message or saved progress), first line, or "": where it stands now. */
export function latestVoice(blocks: Block[]): string {
  for (let i = blocks.length - 1; i >= 0; i--) {
    const b = blocks[i]!;
    if (b.k === "report") return "";
    if (b.k === "voice") return b.text.split("\n")[0]!;
  }
  return "";
}

/**
 * D544: a task in rounds repeats the same round that changed nothing (its review loop's 「没有新的请求，
 * 9 个都没变」 nine times in a row). Consecutive rounds that changed nothing fold into one quiet row
 * in the opened task, as the Keep's page folds them (又看过 {n} 次，都没有变化). A round is quiet from
 * its structured outcome only, never its words (principle 21): it ended on a `done` report, or (a
 * loop's rounds report progress) at the next wake with only progress reports; nothing was said to it
 * (the person's words, the partner's, a Go relayed: only a wake starts it); no question, failure or
 * block; and its review_report marked no PR `changed`. A run is two or more such rounds in a row.
 * `keys` name each round: its wake's seq (the turn it opens) or, without one, its report's seq.
 */
export interface QuietRun {
  keys: number[];
  /** Each round's time (its last report's), in order. */
  times: string[];
  from: string;
  to: string;
}

export function quietRuns(events: LogEvent[]): QuietRun[] {
  const out: QuietRun[] = [];
  let run: QuietRun | undefined;
  let briefed = false;
  // The round under way: its wake (when one started it), whether it reported, what breaks quiet.
  let wake: { seq: number; ts: string } | undefined;
  let reported: { seq: number; ts: string } | undefined;
  let loud = false;
  let last = 0;
  const close = () => {
    if (run && run.keys.length >= 2) out.push(run);
    run = undefined;
  };
  const finish = (quiet: boolean, key: number, ts: string) => {
    last = key;
    if (!quiet) close();
    else {
      if (!run) run = { keys: [], times: [], from: ts, to: ts };
      run.keys.push(key);
      run.times.push(ts);
      run.to = ts;
    }
    wake = undefined;
    reported = undefined;
    loud = false;
  };
  for (const ev of events) {
    if (ev.kind === "task_open") {
      if ((ev.body as Bodies["task_open"]).brief?.trim()) briefed = true;
      continue;
    }
    const p = promptOf(ev, briefed);
    if (p?.k === "wake") {
      // A loop's round that reported only progress ends where the next wake begins.
      if (wake && reported) finish(!loud, wake.seq, reported.ts);
      else if (wake) close();
      wake = { seq: ev.seq, ts: ev.ts };
      continue;
    }
    // What the talk says of the list (it grew, a tick was taken back, it goes on again) is news.
    if (p || listSaid(ev)) loud = true;
    if (ev.kind === "task_event") {
      const tool = (ev.body as Bodies["task_event"]).tool;
      if (tool && /(^|__)review_report$/.test(tool.name)) {
        const prs = (tool.input as { prs?: { changed?: unknown }[] } | undefined)?.prs;
        if (Array.isArray(prs) && prs.some((x) => x?.changed === true)) loud = true;
      }
      continue;
    }
    if (ev.kind !== "report") continue;
    const r = ev.body as Bodies["report"];
    if (r.state === "progress") {
      reported = { seq: ev.seq, ts: ev.ts };
      continue;
    }
    finish(r.state === "done" && !loud, wake?.seq ?? ev.seq, ev.ts);
  }
  // The round under way now is never folded (it may yet change something), nor the latest one
  // finished: it is what the person reads now.
  if (run && run.keys.at(-1) === last) {
    run.keys.pop();
    run.times.pop();
    run.to = run.times.at(-1) ?? run.from;
  }
  close();
  return out;
}
