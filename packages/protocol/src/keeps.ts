// D511: 照看 / Looking after (code name Keep). One object for work Ducter keeps on for the person: the
// person asked once, and Ducter acts again later, more than once or until something holds, without
// being asked again. A routine (D114), a task in rounds (D427, `task_loop`) and a helper (D494/D507)
// are each a Keep seen with different parameters (design/standing-work.md §4). The mechanisms under
// it (the scheduler, the loop keeper, the helper's Bridge address, a PR's looks) stay as they are; a
// Keep names one of them as its `from` and holds what they don't: the person's words, its goal, when
// it speaks, its life.
//
// On the Log: `keep` snapshots on stream keep:<id>, the latest wins (as routines). Code owns facts and
// invariants (a wake fired, a round reported, the person paused it); the model owns meaning (whether
// the goal holds, whether a round's result is news): principle 21.

import type { OngoingHealth } from "./past.ts";
import type { PrSaid } from "./pr-state.ts";
import type { HelperMem } from "./helpers.ts";
import type { ReviewStanding } from "./task-sources.ts";
import type { Place, RoutineTrigger } from "./index.ts";

/** How a round runs: one task across rounds (a loop), a fresh task each round (a routine), a task per item (a helper). */
export type KeepRun = "same" | "fresh" | "perItem";

/** D1025: what the owner's runtime holds for an Auto (see KeepBody.runtime). */
export interface KeepRuntime {
  where?: string;
  agent?: string;
  push?: string[];
  needs?: string[];
}

/** D1025: an Auto's runtime settings in force: its bound file's as applied, else what this Ducter holds. */
export function runtimeOf(k: { spec?: { where?: string; agent?: string; push?: string[]; needs?: string[] }; runtime?: KeepRuntime } | undefined): KeepRuntime {
  if (!k) return {};
  const s = k.spec;
  const r = k.runtime ?? {};
  const where = s?.where && s.where !== "auto" ? s.where : r.where;
  const agent = s?.agent && s.agent !== "auto" ? s.agent : r.agent;
  const push = s?.push?.length ? s.push : r.push;
  const needs = s?.needs?.length ? s.needs : r.needs;
  return { ...(where ? { where } : {}), ...(agent ? { agent } : {}), ...(push?.length ? { push: [...push] } : {}), ...(needs?.length ? { needs: [...needs] } : {}) };
}

/** on (its health aside), paused (its wakes held), done (its goal met, with evidence), stopped (by the person). */
export type KeepLife = "on" | "paused" | "done" | "stopped";

/** What brings it back. */
export type KeepWake =
  /** A rhythm (D427): from one round's wake to the next. */
  | { kind: "every"; everyMs: number }
  /** Times on the clock (D114), in words (每天 08:00 · 跟着你的时区). D892: on an Auto with an
   *  inbox, a second wake of its own, with what that round does in the person's words (`does`). */
  | { kind: "at"; words: string; does?: string }
  /** An arrival: work handed to its address by the person's other agents (D494). */
  | { kind: "arrives" }
  /** A watched fact changed (a PR's CI or reviews, a page, a price), in words; none: the PRs it holds. */
  | { kind: "changes"; words?: string };

/** The mechanism a Keep runs on (principle 16: kept as code). */
export type KeepFrom = { kind: "loop"; taskId: string } | { kind: "routine"; routineId: string } | { kind: "helper"; helperId: string };

/**
 * D650 (private research, 2026-11-27 §3.8): one read Ducter can run itself to test a Keep's end. A pull request
 * merged or closed, an issue closed, or a date passed: facts, never a sentence's meaning.
 */
export type KeepEndLook = { kind: "pr"; ref: string; what: "merged" | "closed" } | { kind: "issue"; ref: string; what: "closed" } | { kind: "date"; at: string };

/**
 * D650: a Keep's end as the cheap model read it once from the person's words (principle 21): one
 * short sentence in their language AND a look Ducter can run, or `none`. A standing rule or a
 * this-round ask is never an end (it stays in `said`); a failed reading is shown as no end, never
 * guessed. A `date` look needs no sentence's meaning and is tested by the clock.
 */
export interface KeepEnd {
  at: string;
  /** until: a testable end (sentence + look); none: their words give none; failed: nothing was read. */
  said: "until" | "none" | "failed";
  /** The end in the person's language ("#11230 合并时结束"), when there is one. */
  sentence?: string;
  /** The read Ducter runs; absent on none/failed, and on an end the person gave that only a round can judge. */
  look?: KeepEndLook;
  /**
   * D1113: what its rounds work toward, when they carry work on item after item ("分给我的都修好"),
   * whether or not code can test that it is over; null: they only look and tell. Absent: not read yet.
   */
  work?: string | null;
  /** D1225: the Log's head when it was read: words of the person's after it have it read again before it counts. */
  seq?: number;
  /** D1225: the Log's head when it ended the work. It fires once; after that it counts only when the person spoke since. */
  spent?: number;
  /** D1225: a date look: their words say it stops on that day, whatever is left. A date without it was read before Ducter asked that: it is read again before it counts. */
  stops?: true;
  /** D1225: the sentence was set when it was made or changed (its card, its page, the partner): a reading adds to it and never takes it away. */
  given?: true;
  /** D1225: a day it should be ready by: the partner hears that it came, once (`told`), and the work goes on. */
  due?: { at: string; sentence: string; told?: string };
}

/** How a Keep came to be: made as one (keep_make), or carried over on start from an older record. */
export type KeepMade = "keep_make" | "task_loop" | "routine" | "helpers.json";

/** D620: a Keep's doorbell, on when this is present. The token is never here: it lives in the
 *  home's 0600 doorbells file, and the Log holds only when it was turned on. */
export interface KeepBell {
  /** When this URL was made (turning it on, or the last regenerate). */
  at: string;
}

/** One Keep as the home keeps it (`keep` on stream keep:<keepId>). */
export interface KeepBody {
  keepId: string;
  /** D312: the partner it is for; absent: the default partner. */
  persona?: string;
  /** A short name in the person's language (a helper keeps its own name). */
  title: string;
  /** The person's words, verbatim (or, carried over, the words its record kept). */
  said: string;
  /**
   * D1025: an inbox Auto's runtime settings as this Ducter holds them for its owner: the computer its
   * items run on, the agent, what its tasks may push by themselves, the accounts it needs. Not the
   * file's: they stay when its words move from an older file to a skill (a Start that takes it over
   * carries them), and the owner changes them on its page. A file's own, while bound, wins.
   */
  runtime?: KeepRuntime;
  from: KeepFrom;
  run: KeepRun;
  wakes: KeepWake[];
  /** The goal that ends it, in the person's words (judged by the model on facts, never by code).
   *  D650: kept as the sentence the head shows; `end` is the reading with what a read can test. */
  until?: string;
  /** D650: its end, read once from the person's words; `until` holds the sentence while it stands. */
  end?: KeepEnd;
  /** When it speaks, in the person's words (什么时候出声). */
  speaks?: string;
  /** Its limits in words (每天最多接 10 个). */
  limits?: string;
  life: KeepLife;
  /** Paused until this time (absent: until resumed). */
  pausedUntil?: string;
  /** Done: the model's recorded judgment that the goal holds, with its evidence. */
  met?: { at: string; evidence: string };
  createdAt: string;
  /** When it ended (done or stopped). */
  endedAt?: string;
  made: KeepMade;
  /** D650: it has stalled and asked the person once (the ask is in 待你处理). `round`: the newest
   *  round at the ask; after Six more rounds the same question is asked again. */
  stall?: { at: string; round: string; n: number };
  /** D1141: when its words were read as work to keep going with, so no done report of it is its end. */
  standing?: string;
  /** D1114: its work was read for whether it gets finished: when, up to which round (its key), and what held it. */
  moving?: {
    at: string;
    round: string;
    held?: string;
    /** D1130: when its last card about this was asked (the quiet after it runs from here). */
    asked?: string;
    /** D1182: `asked` was a look by the partner, not a card. */
    looked?: true;
    /** D1130: the changes of its rules this was read under; another change makes it old. */
    under?: string;
    /** D1130: the person's own words, already said, that settle what held it: each round hears them until the next reading. */
    told?: { at: string; text: string }[];
  };
  /** Carried over on start from `made`'s older record (D511's migration), never changing that record. */
  migratedAt?: string;
  /** D970: never an Auto: its loop was only a task's wait for something outside, read
   *  as rounds by mistake. The record that ends it; a Keep with this is in no list, ever. */
  unmade?: string;
  /** D533: the last time the person (or the partner) changed it: from then on each round is told its rules as they are now. */
  editedAt?: string;
  /** D989 (#579): when its brief was last made to follow its words. From then on every round
   *  hears the words in its brief, never again as a clip in its rules; a Keep edited before this
   *  change has none and keeps the line. */
  briefAt?: string;
  /** D540: a one-off ask for its next round only, in the person's words ("这一轮先审 #551"): the
   *  round's wake carries it first, then it is gone. Never its goal (`until`). */
  next?: { text: string; at: string };
  /** D593: the one-off ask the round under way took from `next`: said again to that round if its
   *  context is compacted, and gone at the next wake. Never carried into a second round. */
  now?: { text: string; at: string };
  /** D620: its doorbell (a secret URL off this home). Absent: off. The token is not here. */
  bell?: KeepBell;
  /** D676 (research/247 §5.5): the one pull request or issue it looks after (`owner/repo#n`),
   *  when it is about one: a second keep_make on it returns this Keep instead of a second. */
  pr?: string;
  /** D892: an Auto with an inbox may also wake on its own clock. The routine under it
   *  (kept as code, never a routine or a Keep of its own) starts a fresh round at those times, with
   *  `does` in the Auto's context; the items handed to it keep their own perItem runs. */
  clock?: KeepClock;
  /** D829 (research/266): the file in a repository its rules are declared in, once the person
   *  adopted it: which blob this home applied, and what waits (a widening's Go, a broken file). The
   *  file is the truth of what is wanted; the Log stays the truth of what happened. */
  spec?: import("./keep-spec.ts").KeepSpecBinding;
  /** Experiment (research/277): the keeper's corrections kept as examples (situation → what they
   *  want), replayed against a rule change before it applies. Checks, never read by a round. */
  examples?: KeepExample[];
}

/** D892: an inbox Auto's own clock: the routine its time rounds run on, and what each does. */
export interface KeepClock {
  routineId: string;
  /** What a time round does, in the person's words; absent: what the Auto's words say for that time. */
  does?: string;
}

/** Experiment (research/277): one correction kept as an example. `from` is what made it: the
 *  keeper's own words (quoted), their act on a round's ask (declined or edited), or its file. */
export interface KeepExample {
  id: string;
  situation: string;
  want: string;
  from: { kind: "words" | "act" | "file"; text?: string };
  at: string;
}

/** Experiment (research/277): an example a rule change would break, as the cheap judge read it. */
export interface KeepExampleBreak {
  id: string;
  situation: string;
  want: string;
  why: string;
  /** How many of the judge's answers said it breaks, of how many. */
  votes: [number, number];
}

/** One thing a Keep holds now: a task at work on it, with the PR it owns and where that PR stands. */
export interface KeepItem {
  taskId: string;
  title: string;
  /** work: at it; rest: between rounds; you: something waits for the person; ready: its PR can merge (the merge is theirs). */
  at: "work" | "rest" | "you" | "ready";
  /** What waits for the person, in the task's words. */
  yours?: string;
  /** owner/repo#n, once the task declared it (D483). */
  pr?: string;
  /** D508: where that PR stands. */
  said?: PrSaid;
  /** D988: the round at work on it, as it stands now (absent when it isn't at work). */
  run?: KeepItemRun;
}

/**
 * D988: a round at work, live: moving (a turn runs), resting (its session waits on its
 * own wait), away (its computer isn't answering). `now` is its newest words about where it stands
 * (its latest checkpoint, the reason it waits on, or its last report, whichever is newest; never a
 * report older than a checkpoint), first sentence only; `at` when they were written.
 */
export interface KeepItemRun {
  state: "moving" | "resting" | "away";
  now?: string;
  at?: string;
  /** away: the computer by its name. */
  computer?: string;
}

/** One round: one wake, what it did, and whether it spoke. Facts only; `did` is the round's own line. */
export interface KeepRound {
  at: string;
  /** time: its rhythm or its clock; arrival: work handed to it; change: a watched fact changed; now: the
   *  person's Look now; ring: a doorbell rung from outside (D620); first: its first look;
   *  edit (D533, not a wake): the person or the partner changed it, `edit` says what. */
  woke: "time" | "arrival" | "change" | "now" | "ring" | "first" | "edit";
  /** What woke it, in words where there are some (#11030's CI; Codex). */
  wokeWhat?: string;
  /** D560: `wokeWhat` is a condition that came true (a check's or a judged wait's words, a condition
   *  routine's trigger), said as it stands, never with "changed" stuck on. */
  wokeMet?: true;
  /** D560: what changed on a pull request, read from the wait's own command (`gh pr view N --json
   *  <one field>`, `gh pr checks N`), never from words: #11093 有新提交. */
  wokePr?: PrWake;
  /** What happened, in one line to the person in their language: the cheap model's reading of the
   *  round's report, judged once and recorded (principle 21); absent until it has, never the raw
   *  report. A helper's arrival says the piece of work it took. */
  did?: string;
  /** The task's report as it wrote it (to Ducter), shown only behind 看细节 / Details. */
  report?: string;
  /** silent; told: its result went to the person; asked: it waits for the person's answer. */
  spoke: "silent" | "told" | "asked";
  /** D711: this run is waiting for the person right now (needs_you or an open question):
   *  the page says 等你 and what it asks once, and its hour's skips fold behind it. `decisionId`:
   *  the ask, when it is a question — the page shows it in 待你处理, so the round needs only 问了你. */
  waiting?: { decisionId?: string; question?: string };
  state: "running" | "done" | "failed" | "skipped";
  taskId?: string;
  /** D550: the round changed something by its own structured word (a review_report marking a PR
   *  changed); never read from its words. */
  changed?: true;
  /** D533: a change to the Keep, as a line among its rounds (你改了：每 45 分钟 → 每小时). */
  edit?: KeepEditLine;
}

/** D533: what a person can change on a Keep's page, each with its own control. */
export type KeepField = "said" | "title" | "every" | "at" | "until" | "speaks" | "limits" | "cap" | "where" | "agent" | "address";

/** D533: one field changed, from and to as the page says them (every: minutes; agent: a harness id;
 *  where: a computer's name; at: its words; cap: a number; the rest their words). Absent: none. */
export interface KeepEdit {
  field: KeepField;
  from?: string;
  to?: string;
  /** D593: from and to are only the part that changed of a long text, with a few words around it
   *  ("…不巡查100gle分派、部署…" to "…不部署…"), never both full texts. */
  cut?: true;
}

/** D533: one change: who made it and what changed; undo: it put back the change before it.
 *  D829: `by: "file"`, the file it is bound to changed (`file.commit` names the commit), or
 *  it was bound to one (`file.bound`), or the file was deleted and the Keep stopped (`file.gone`). */
export interface KeepEditLine {
  by: "you" | "partner" | "file";
  edits: KeepEdit[];
  undo?: true;
  /** D831: `note` is a line the file itself caused and the page says verbatim (a pause, a move
   *  away, a closed pull request put back). */
  file?: { commit?: string; bound?: { repo: string; path: string }; gone?: true; note?: string };
  /** D1221: the task whose reported file its words were taken from, whole. */
  task?: string;
  /** D1221: where in the Log the words this change replaced stand (the Keep's own record just before it): what an Undo puts back. */
  was?: number;
}

/** D533: the cap a person may set on a Keep with an address: pieces of work a day before it asks. */
export const KEEP_CAP_MIN = 1;
export const KEEP_CAP_MAX = 30;
/** D533: a Keep's own words: a title or an address, a rule's words, the person's words.
 *  D853: a rule's words (`until`, when it speaks, its limits, what it watches, one `never`
 *  item) are the person's own and are bounded like them: Ducter takes them by talking at that length,
 *  so its file reads them back and export never refuses an Auto it runs. */
export const KEEP_TITLE_MAX = 48;
// D1113: 2000 until the Mem maintenance Auto stood at 1985 and could take no further rule.
export const KEEP_SAID_MAX = 6000;
export const KEEP_RULE_MAX = KEEP_SAID_MAX;
/** D620: a doorbell's label (the caller's "about" header) is at most this many printable
 *  characters; it is shown to the person, never read into the model. */
export const BELL_ABOUT_MAX = 60;
/** D620: rings this close together wake one round. */
export const BELL_COALESCE_MS = 60_000;
/** D620: a ring counts for a round this soon after it (the shared round's wake). */
export const BELL_JOIN_MS = 2 * 60_000;
/** D620: the most rings one Keep takes a minute; past it, 429. */
export const BELL_RATE_MAX = 20;
export const BELL_RATE_WINDOW_MS = 60_000;

/** A Keep on On hand: one sheet under 看守中 / Looking after (the home's one model of its state). */
export interface KeepSheet {
  id: string;
  title: string;
  /** D654 (private research, 2026-11-27 §3.2): the project its task's folder belongs to, from core. */
  projectKey?: string;
  projectName?: string;
  persona?: string;
  life: KeepLife;
  run: KeepRun;
  wakes: KeepWake[];
  until?: string;
  /** D650: its end as the head says it: a testable sentence (with the look code runs), never a rule. */
  end?: { sentence: string; look?: KeepEndLook };
  /** The model read the person's words as giving no end (没有终点). Neither this nor `until`: say nothing. */
  noEnd?: true;
  /** D650: how many rounds it has run (the head's 第 5 轮), edits not counted. */
  roundsRun: number;
  /** D650: why it is paused when Ducter paused it, in words (a budget, a sign-in), never a reason code. */
  pausedWhy?: string;
  /** D661 (private research, 2026-11-27 §3.3): who paused it. A person's pause is not an ask; a system pause is. */
  pausedBy?: "user" | "partner" | "system";
  /** D661: a routine's id, so a paused routine and its one decision are one item. */
  routineId?: string;
  /** What it holds now (each item's task, what waits for the person first). */
  items: KeepItem[];
  /** Every task this Keep owns now: a client stands them under the sheet, never in 在做 or 在等;
   *  one that waits for the person stays in 等你 with the Keep's name. */
  taskIds: string[];
  /** How many things wait for the person (each is answered in 等你; the sheet only says the count). */
  asks: number;
  /** Its rhythm, when it has one. */
  everyMs?: number;
  /** Its clock, in words, when it has one (a routine's trigger words). */
  cadence?: string;
  /** When it wakes next (absent while a round runs, paused, or when it wakes on arrivals only). */
  nextAt?: string;
  /** D1069: an Auto that wakes on a change: when it last looked and found nothing new. */
  lookedAt?: string;
  /** A round runs now. */
  running?: boolean;
  /** How it keeps time, when not on time (D427/D429). */
  health?: OngoingHealth;
  /** Its last change in one sentence: the latest round that did something. */
  line?: { at: string; text: string };
  /** How many of its rounds have their line yet: a client asks for the page again when it grows. */
  lines?: number;
  /** D394: a review loop's standing after its last round. */
  reviews?: ReviewStanding;
  /** Rounds (or pieces of work taken) in the last 7 days. */
  week: number;
  pausedUntil?: string;
  /** Its address in Bridge (a helper): a detail of the Keep, never its home. */
  address?: { name: string; mem: HelperMem; detail?: string; /** D604: the Spaces it receives in, by label, once read. */ spaces?: string[] };
  /** D620: its doorbell is on (the URL is never in a sheet; only a page may reveal it once). */
  bell?: KeepBell;
  since: string;
  endedAt?: string;
  /**
   * D1153: standing: an Auto, a job that outlives any one result. following: one task that comes back
   * in rounds until its one thing is done; it is that task, in Tasks, never counted as an Auto.
   * Absent (an older home): as before, an Auto.
   */
  duty?: "standing" | "following";
  /** D1153: what an Auto is for, in a sentence: its row's words before it brought anything. */
  purpose?: string;
  /** D1153: what it last brought, as a sentence (never a machine's raw answer), with when. */
  brought?: { at: string; text: string };
  /** D1153: its one open question, in its own words (absent: none, or several). */
  asking?: string;
  /** D1153: its newest finished round didn't work, at this time. */
  failedAt?: string;
}

/** A Keep's own page (keep_result): the sheet, the person's words, its rules, every round. */
export interface KeepPage extends KeepSheet {
  said: string;
  speaks?: string;
  limits?: string;
  met?: { at: string; evidence: string };
  /** Newest first. */
  rounds: KeepRound[];
  /** Where its rounds run and who does them. */
  where?: { deviceName?: string; harness?: string };
  /** The questions of its tasks still open (each answered in place, the same card as in 等你). */
  decisions: string[];
  /** D407: the small app it fills. */
  app?: { id: string; name: string };
  /** D533: what the person may change here in place, each with its control (the rest by talking). */
  editable: KeepField[];
  /** D533: its clock, for 什么时候醒's editor (a Keep on a schedule). */
  at?: Extract<RoutineTrigger, { kind: "time" }>;
  /** D533: pieces of work it takes in a day before it asks (a Keep with an address). */
  cap?: number;
  /** D1252: the person set no cap: `cap` is only for work from elsewhere; what they and their tasks hand it is all taken. */
  capElsewhere?: true;
  /** D533: the computer its rounds go to ("local": the home) and the agent, when one was named; absent: Ducter picks. */
  device?: string;
  agent?: string;
  /** D609: every hand-off this Keep (a helper) has held, its states included: 手上的事 grouped by state. */
  handoffs?: import("./handoff.ts").HandoffLine[];
  /** D620: its doorbell; `url` only in the one page that reveals it (never in a sheet). */
  bell?: KeepBell & { url?: string };
  /** D829: where its rules live (a file in a repository) and at which commit; `url` opens it there. */
  spec?: KeepSpecFact;
  /** D837: the quiet rules for who may hand work to it without asking: a teammate in one chat app
   *  ("以后 {name} 交来的都接" / "Whatever {name} hands it"), kept by the person's own
   *  tap or words, removable here. */
  takesFrom?: import("./handoff.ts").TeamHandRule[];
  /** D890: 准备好了吗 / Ready check, as its last check said it (absent: never checked). */
  ready?: import("./auto-ready.ts").AutoReady;
  /** D893: the chat-app channels whose people can hand this Auto work (a helper's page only). */
  groups?: KeepGroups;
}

/**
 * D893: an Auto's connected channels, and whether one can be connected here now: `ready`
 * (Ducter's Slack app is up with every scope a binding needs), `update` (it lacks one: D531's
 * "Your Slack app needs an update"), `off` (Slack isn't connected to Ducter).
 */
export interface KeepGroups {
  list: KeepGroup[];
  slack: "ready" | "update" | "off";
}
export interface KeepGroup {
  /** The row's id: 移除 / Remove sends it (an app row only). */
  id: string;
  /** The channel as people see it ("#报销"). */
  name: string;
  /** The chat app ("slack", "feishu"). */
  app: "slack" | "feishu";
  /** Connected here in Ducter, or written in a team's flow repository (removed there, or unbound in Settings). */
  from: "app" | "file";
  /** An app row a file's row for the same channel replaced: shown, quiet, never two at work. */
  replaced?: true;
  /** Pieces of work its people handed in (posts taken as work); absent: none yet. */
  handed?: number;
}

/** D893: one channel the picker offers. */
export interface ChatGroupPick {
  id: string;
  /** Without the #. */
  name: string;
  private?: boolean;
  /** Ducter's app is in it: only then can it connect (else 「/invite @{app}」 first). */
  member: boolean;
  /** Opens it in Slack. */
  url: string;
  /** The Auto it already goes to (its title). */
  bound?: string;
}

/** D829: the one fact a bound Keep's page shows: the file and the commit it runs on. */
export interface KeepSpecFact {
  repo: string;
  path: string;
  /** The short commit it runs on (absent when the read didn't name one). */
  commit?: string;
  url: string;
  /** A newer version of the file waits: for the keeper's Go (it widens), or to be fixed (it doesn't read). */
  waits?: "go" | "broken";
  /** D831: how this Auto stands against its file (design/auto.md §5.5). */
  standing?: import("./auto.ts").AutoStanding;
}

/** What 暂停 / Pause, 恢复 / Resume, 立即运行 / Run now and 结束看守 / End (D592) do to a Keep. */
export type KeepAction = { action: "pause"; until?: string } | { action: "resume" } | { action: "look_now" } | { action: "stop" } | /** D890: 再查一次 / Check again */ { action: "ready_check" } | /** D890: the one Go on 我来 / I can do it: a task on that computer fixes its needs, then a check again */ { action: "ready_fix"; computer: string };

/** D511: the receipt card under the partner's words when a Keep was made (the first-made moment). */
export interface KeepCard {
  id: string;
  title: string;
  /** Its four lines, each its own row: when it wakes, when it speaks, until when, where. */
  when: string;
  /** D892: an inbox Auto's own times, its second wake: when (每月 1 日 09:00) and what that round does. */
  also?: { when: string; does?: string };
  speaks?: string;
  until?: string;
  where?: string;
  /** The first round's result, when it ran at once. */
  first?: string;
  /** D1043: when its next round runs (ISO), for the one line that says what will happen. */
  next?: string;
  /** The first Keep ever: the one line on where it lives. */
  firstEver?: boolean;
  /** Undone (撤销): the card says so and offers nothing more. */
  undone?: boolean;
}

/** D511: how a Keep reads at its right edge: when it wakes next, or why it doesn't. */
export function keepBeat(k: Pick<KeepSheet, "life" | "nextAt" | "running" | "wakes" | "lookedAt">): "running" | "next" | "looked" | "arrives" | "paused" | "ended" | "none" {
  if (k.life === "done" || k.life === "stopped") return "ended";
  if (k.life === "paused") return "paused";
  if (k.running) return "running";
  // D1069: an Auto that wakes on a change says it is looking (its next look is no round).
  if (k.lookedAt) return "looked";
  if (k.nextAt) return "next";
  return k.wakes.some((w) => w.kind === "arrives") ? "arrives" : "none";
}

/**
 * D550: a quiet round, from its structured outcome only, never its words (principle 21; the rule
 * D544 folds an opened round task by): its rhythm or its clock woke it (not a watched change, work
 * handed to it, the person's Look now or its first look), it ended done (not running, failed or
 * skipped), it said nothing (not told, not asked) and changed nothing (no review_report marked a
 * PR changed). A change to the Keep (D533) is never quiet.
 */
export function quietRound(r: KeepRound): boolean {
  return r.woke === "time" && r.spoke === "silent" && r.state === "done" && !r.changed && !r.edit;
}

/** D550: a run of quiet rounds — or, D711, a run of skipped ones with the same reason — as
 *  one row: its rounds (newest first), the newest's and the oldest's time. */
export interface RoundFold {
  /** quiet: 又看过 {n} 次，都没有变化，{from} 到 {to} (D550); skipped: 跳过了 {n} 次：{reason} (D711). */
  kind: "quiet" | "skipped";
  fold: KeepRound[];
  from: string;
  to: string;
}

/** D711: a firing that didn't run (the previous round was still going, the month's usage, a
 *  missed time). Its reason is `did`, Ducter's own words; consecutive ones with the same reason
 *  are one row, never one row an hour. */
export function skippedRound(r: KeepRound): boolean {
  return r.state === "skipped";
}

/**
 * D550: the rounds as drawn, newest first: every run of two or more consecutive quiet rounds,
 * anywhere in the list, is one fold (又看过 {n} 次，都没有变化，{from} 到 {to}), opened in place. The
 * newest round is never folded when it is quiet; a lone quiet round stands as itself.
 * D711: consecutive skipped rounds with the same reason fold the same way, the newest
 * included (the reason is one fact, whether it happened once or fifteen times).
 */
export function foldRounds(rounds: KeepRound[]): ({ round: KeepRound } | RoundFold)[] {
  const out: ({ round: KeepRound } | RoundFold)[] = [];
  const newest = rounds.findIndex((r) => r.woke !== "edit");
  let run: KeepRound[] = [];
  let kind: RoundFold["kind"] | undefined;
  const close = () => {
    if (run.length >= 2 && kind) out.push({ kind, fold: run, from: run.at(-1)!.at, to: run[0]!.at });
    else for (const r of run) out.push({ round: r });
    run = [];
    kind = undefined;
  };
  const same = (r: KeepRound) => (kind === "quiet" ? true : kind === "skipped" && (run.at(-1)?.did ?? "") === (r.did ?? ""));
  rounds.forEach((r, i) => {
    const k: RoundFold["kind"] | undefined = i !== newest && quietRound(r) ? "quiet" : skippedRound(r) ? "skipped" : undefined;
    if (k && kind === k && same(r)) return void run.push(r);
    close();
    if (k) (kind = k), run.push(r);
    else out.push({ round: r });
  });
  close();
  return out;
}

// ---------- the home's Keeps, as the partner uses them (core/src/keeps.ts) ----------

export interface KeepMakeInput {
  title: string;
  /** The person's words, verbatim. */
  said: string;
  /** What each round does, self-contained. */
  brief: string;
  /** What brings it back: times on the clock, a watched fact, or an address other agents hand work to. */
  /** D892: an address may also have times on the clock (one Auto, two wakes); a watch stands alone. */
  wake: { at?: Extract<RoutineTrigger, { kind: "time" }>; watch?: Extract<RoutineTrigger, { kind: "condition" }>; address?: true };
  /** D892: with an address and at, what its own time round does, in the person's words (导出上个月的记录). */
  atDoes?: string;
  whenWords?: string;
  until?: string;
  speaks?: string;
  limits?: string;
  place?: Place;
  /** D1043: the computer its rounds run on, by the name the person said ("haswell"); the home resolves it. */
  computer?: string;
  effect?: "read_only" | "drafts";
  /** The first round now (the model's call: a fare has a value today, a weekly report doesn't); a watch always looks once. */
  lookNow?: boolean;
  persona?: string;
  /** D1221: facts about the partner turn that calls it: whether their own message opened it, and what it read from outside. */
  turn?: { personSaid?: boolean; outside?: readonly import("./untrusted.ts").UntrustedFrom[] };
  /** D676: the one pull request or issue it is about (`owner/repo#n` or its link), when it is. */
  pr?: string;
  /** D887: with an address, the name the person gave it (收件地址 expense-claims, a
   *  slug): its name in Bridge, which other agents and a bound chat channel hand work to; the title
   *  stays theirs. Absent: the title is its name. */
  inbox?: string;
  /** D887: with an address, a chat channel the person said will feed it (#claim), in their words. */
  channel?: string;
  /** D931: its rounds review other people's pull requests (the partner's judgment): each opens as a review task. */
  reviews?: boolean;
  /** D930: with an address, its wake says to read every new post in that channel
   *  (absent: only what is addressed to it). */
  everyPost?: boolean;
  /** D1025: the running Auto at the same inbox this one takes over (a Start of its skill): its mailbox,
   *  its identity in Bridge and its runtime settings go on under the new one; the older Keep ends. Code sets it. */
  takeOver?: string;
}

export interface KeepChange {
  title?: string;
  until?: string;
  speaks?: string;
  limits?: string;
  /** A new rhythm in minutes (a task in rounds, or a routine's trigger). */
  everyMinutes?: number;
  /** D1054: with everyMinutes, counted from each round's end. */
  afterRound?: boolean;
  /** New times on the clock (a Keep on a schedule). */
  at?: Extract<RoutineTrigger, { kind: "time" }>;
  /** D533: the person's own words, edited (their rules change only through a proposal they took). */
  said?: string;
  /** D533: pieces of work a day before it asks (a Keep with an address), KEEP_CAP_MIN..KEEP_CAP_MAX. */
  cap?: number;
  /** D533: the computer its rounds go to: "local", a worker's id, or "auto" (Ducter picks). */
  where?: string;
  /** D533: who does its rounds: an agent (a harness), or "auto". */
  agent?: string;
  /** D533: its name in Bridge, the one other agents find it by. */
  address?: string;
  /** A gesture: pause (until a time), resume, look now, stop. */
  act?: KeepAction;
  /** D1027: its rounds change code where they run (true) or only read (false). Narrowing applies at
   *  once; widening waits for the person's Go on a card (the answer says asked, never done). */
  writes?: boolean;
  /** D540: a one-off ask for its next round only (a task in rounds); empty clears it. */
  next?: string;
  /** D593: a standing instruction from now on, in the person's words ("以后只发 /lgtm", "不用再看
   *  100gle"): added to `said`, so every round hears it first. Never a one-off ask, never its end. */
  also?: string;
  /** D598: a piece of work handed to a Keep that takes work as it comes (a helper), in the person's
   *  words ("把 mem#11393 交给 Babysitter"): written to its address on this home, so one of its tasks
   *  takes it at once. Not an edit of its rules. */
  hand?: string;
  /** D620: its doorbell: on (make one if it has none), off, or new (a fresh URL; the old one
   *  stops working at once). One optional field; the URL is never in a tool result. */
  bell?: "on" | "off" | "new";
}

/** D1221: a change to what an Auto is told that waits for the person's Go, and the words it was made from. */
export interface KeepWordsWait extends Pick<KeepChange, "said" | "also" | "title" | "until" | "speaks" | "limits"> {
  was: { said: string; title?: string; until?: string; speaks?: string; limits?: string };
  /** The task that wrote it. */
  task?: string;
  /** It puts back what was there before its last change; ofFile: a change its file had made. */
  undo?: true;
  ofFile?: true;
  /** The lines read as letting it do more (auto-words.ts lineKey), for the gate; a client reads `lines`. */
  wide?: string[];
  /** Every line that changes, in the order a card draws them; empty: only the layout differs. Absent: the card stands as its question is written. */
  lines?: KeepWordsLine[];
  /** The file changed after the task handed it in; the lines are the file as it is now. */
  fileMoved?: true;
}
/** D1221: one line a change to an Auto's words adds or takes out, as a card shows it. */
export interface KeepWordsLine {
  /** Its words, without a list's or a heading's mark. */
  text: string;
  /** The heading it stands under. */
  under?: string;
  removed?: true;
  /** It lets the Auto do more by itself. */
  wide?: true;
}

/** D620: what a doorbell changes: the URL, only in the frame that made it (a page's own
 *  turn-on or regenerate). Never in a sheet, a list or a partner tool's answer. */
export interface KeepBellUrl {
  url: string;
}

/** D533: what a change did: each field from and to, and the change that puts it back (Undo). */
export type KeepChanged = { ok: true; keep: KeepBody; edits: KeepEdit[]; undo?: KeepChange; bell?: KeepBellUrl; /** D837: the hand-off wasn't made: the teammate's ask went to the person's decision card (its id). */ asked?: string; /** D1252: what is true of work just handed: parts not handed over with why, and what the rest waits for. */ handed?: string } | { ok: false; error: string; /** D829: refused because this rule lives in the Keep's file. */ file?: import("./keep-spec.ts").KeepSpecBinding; /** Experiment (research/277): not applied, because it would break these examples (keep_anyway applies it). */ breaks?: KeepExampleBreak[]; /** How many examples were replayed, and how many were left out by the cap. */ replayed?: { n: number; capped: number }; /** D1221: not applied: its words are no longer the ones this change was made from. */ moved?: true };

/** D533: the rules the cheap model read from the person's edited words, shown as a diff before one Go. */
export type KeepProposal = { ok: true; said: string; change: KeepChange; edits: KeepEdit[]; /** Experiment (research/277): examples the edit would break, said before its Go. */ breaks?: KeepExampleBreak[] } |{ ok: false; said: string; error: string };

export interface KeepsApi {
  /** Every Keep, ended ones too. */
  all(): KeepBody[];
  get(id: string): KeepBody | undefined;
  /** The Keep a task is a round or an item of. */
  ofTask(taskId: string): { id: string; name: string } | undefined;
  /** A task a Keep ran one of its rounds in (a routine's run): its page holds it, not On hand's lanes or Past's list. */
  isRound(taskId: string): boolean;
  /** On hand's 看守中: this partner's Keeps on or paused. */
  sheets(persona: string): KeepSheet[];
  /** Ended ones, newest first (已结束 / Ended). */
  ended(persona: string): KeepSheet[];
  page(id: string): KeepPage | undefined;
  act(id: string, a: KeepAction, /** D1229: whose doing it is; left out: nobody asked just now. */ by?: import("./stands.ts").Asked): Promise<{ ok: boolean; message?: string; held?: true }>;
  /** `already`: a Keep stood on the same `pr` and is returned (extended), not a second (D676). */
  make(input: KeepMakeInput): Promise<{ ok: true; keep: KeepBody; card: KeepCard; already?: true; /** D1221: what it lacked was not added yet: a card asks the person, or why it can't be. */ asked?: true; notAdded?: string } | { ok: false; error: string }>;
  /** One path for the partner's keep_change and the person's edit on the page (D533): checked in code, recorded as a line among its rounds. */
  change(id: string, c: KeepChange, o?: { by?: "you" | "partner" | "file"; undo?: boolean; /** D1221: the words this change was made from; others there now, nothing changes. */ was?: Pick<KeepBody, "said" | "until" | "speaks">; /** D1221: the task whose file they came from. */ task?: string; /** by file: the commit it came from. */ commit?: string; /** D831: a partner turn that answers the person's own message. */ personSaid?: boolean; /** Experiment (research/277): the keeper heard which examples it breaks and keeps the change anyway. */ keepAnyway?: boolean; /** D837: a hand that came from a teammate in a chat-app thread (the partner's keep_change, or the mention read's pick, D969). */ from?: { chat: string; who: string; name?: string; thread?: string; messageId?: string } }): Promise<KeepChanged>;
  /**
   * D620: a ring from outside, by its secret token (a hash in the home's 0600 doorbells
   * file). It never reads a body: at most `label`, the caller's declared "about", is kept on the
   * ring's round. `ok` also covers a ring that was coalesced, absorbed by a round under way, or
   * ignored because the Keep isn't on; only a token that isn't one of ours is `notfound`.
   */
  ring(token: string, label?: string): Promise<"ok" | "notfound" | "limited" | "held">;
  /** D620: the URL a page may reveal once (a partner turned it on), and it is spent. */
  takeBell(id: string): KeepBellUrl | undefined;
  /** D533: the person's edited words read once by the cheap model into the rules they change (nothing applied). */
  propose(id: string, said: string): Promise<KeepProposal>;
  /** Every mechanism's record without a Keep gets one; every Keep's life follows its mechanism. */
  sync(): { made: number; changed: number };
  /** Experiment (research/277): Autos with a round that ended within `withinMs`, newest first, with its line. */
  recentRounds?(persona: string | undefined, withinMs: number): { id: string; title: string; line: string; at: string }[];
  /** The one-line answer for one Keep in the person's language (keep_list's `say`). */
  say(id: string): string;
  stop(): void;
}

/** D560: what changed on one pull request, read from a wait's command: its number and which kind of change. */
export interface PrWake {
  pr: string;
  what: "commits" | "checks" | "reviews" | "comments" | "state";
}

// gh's own JSON field names (`gh pr view --json`), by the change each stands for.
const PR_FIELDS: Record<string, PrWake["what"]> = {
  headRefOid: "commits",
  commits: "commits",
  statusCheckRollup: "checks",
  reviews: "reviews",
  latestReviews: "reviews",
  reviewDecision: "reviews",
  reviewRequests: "reviews",
  comments: "comments",
  state: "state",
  mergedAt: "state",
  closed: "state",
  isDraft: "state",
  mergeable: "state",
  mergeStateStatus: "state",
};

/**
 * D560: what a wait on a pull request watches, from its argv alone: `gh pr view <n> --json <fields of
 * one kind>` (that kind) or `gh pr checks <n>` (its checks). Fields of several kinds, another command or
 * no number: undefined, and the round says the wait's own words instead.
 */
export function prWakeOf(argv: readonly string[] | undefined): PrWake | undefined {
  if (!argv || argv[0] !== "gh" || argv[1] !== "pr" || !/^\d+$/.test(argv[3] ?? "")) return undefined;
  const pr = `#${argv[3]}`;
  if (argv[2] === "checks") return { pr, what: "checks" };
  if (argv[2] !== "view") return undefined;
  const i = argv.indexOf("--json");
  const fields = i >= 0 ? (argv[i + 1] ?? "").split(",").map((f) => f.trim()).filter(Boolean) : [];
  const kinds = [...new Set(fields.map((f) => PR_FIELDS[f]).filter((k): k is PrWake["what"] => !!k))];
  return kinds.length === 1 ? { pr, what: kinds[0]! } : undefined;
}
