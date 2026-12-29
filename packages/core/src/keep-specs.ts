// D829 (research/266): an Auto declared in a file in a repository, read one way. The person adopts
// a file once (`ducter auto apply`, one Go at a terminal or one ask for a new Auto); binding applies
// what narrows, any widening waits for the keeper's Go; from then on the home reads the file's blob
// on the default branch at each of the Auto's wakes and every 10 minutes, through its own `gh`:
//
//   - the same blob: nothing;
//   - a change that only narrows what the Auto may do applies at once through `keeps.change(by:
//     "file")`, one line among its rounds naming the commit;
//   - a change that widens it (or changes words its rounds read) waits for the keeper's Go: one ask
//     naming the commit and who made it. Merge rights to a repository never skip a Go (D61);
//   - a file that doesn't read keeps the last good one running, with one ask;
//   - a deleted file pauses it; a restored one resumes it (D831, amending D829).
//
// D831 (design/auto.md): the other direction too. A change the keeper makes in Ducter
// runs at once and joins `pending`; within two minutes, as code, the home writes one commit on
// `auto/<stem>` changing only those fields' lines, opens or updates one pull request, and
// writes a commit status saying how the Auto stands. Nothing here writes the default branch.
import type { AutoApplyDone, AutoFieldChange, AutoPending, AutoPlanRow, AutoPullFile, AutoStanding } from "@ducter/protocol";
import type { AutoGit } from "./auto-git.ts";
import type { Bodies, KeepAdoptPlan, KeepBody, KeepSpec, KeepSpecAt, KeepSpecBinding, KeepSpecDiff, KeepSpecField, LangTag, RoutineTrigger } from "@ducter/protocol";
import { AUTO_DIRS, AUTO_SPEC_V1, KEEP_SPEC_EVERY_MS, KEEP_SPEC_FIELD_WORDS, autoBranch, changedSections, rulePathCandidates, autoContext, autoStem, diffKeepSpec, fill, homeSlug, keeperOf, ownerOf, parseAutoFile, parseKeepSpec, patchSpecText, renderKeepSpec, shortSha, specPath, specRepo, specUrl, words } from "@ducter/protocol";
import { RULE_ALSO_MAX, type RuleEdit } from "@ducter/protocol/src/auto-stop.ts";
import { describeTrigger } from "./schedule.ts";
import { gateOwner, gatePinLine } from "@ducter/protocol/src/gate-pin.ts";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { realClock, type Clock } from "./clock.ts";
import type { Keeps } from "./keeps.ts";
import type { StandingStore } from "./standing.ts";

/** What the home's `gh` reads of a file on a repository's default branch. */
export type SpecBlob = { state: "ok"; sha: string } | { state: "gone"; commit?: string } | { state: "error"; why: string };
export type SpecText = { state: "ok"; sha: string; text: string; commit?: string; author?: string } | { state: "gone"; commit?: string } | { state: "error"; why: string };
/** D864: what one Auto reads as: a file, or a folder's AUTO.md with its binding and the surface's other files. */
export type AutoText = SpecText;
/** At most this many files in one folder's surface; a folder this deep is read no further. */
export interface SpecReader {
  /** The blob's sha only (the cheap look every 10 minutes). */
  blob(repo: string, path: string): Promise<SpecBlob>;
  /** The file's text, its blob, and the commit that last touched it (and who made it). */
  read(repo: string, path: string): Promise<SpecText>;
}

/** D831: the one parse of a GitHub contents answer, shared by the reader and auto-git. */
export function specFromContents(j: { sha?: string; content?: string }, at: { commit?: string; author?: string } = {}): SpecText {
  if (!j.sha || typeof j.content !== "string") return { state: "error", why: "that path isn't a file" };
  return { state: "ok", sha: j.sha, text: Buffer.from(j.content, "base64").toString("utf8"), ...(at.commit ? { commit: at.commit } : {}), ...(at.author ? { author: at.author } : {}) };
}

/** D864: one Auto as a plan is given it: its text and the default branch's, and for a folder its
 *  binding and its other files (path → blob) on both sides. */
export interface PlanFile {
  path: string;
  text: string | null;
  base: string | null;
  binding?: string | null;
  bindingBase?: string | null;
  files?: Record<string, string>;
  filesBase?: Record<string, string>;
}

export type Reconciled = "unbound" | "same" | "waiting" | "applied" | "asked" | "broken" | "stopped" | "paused" | "unread" | "moved" | "moving";

export interface ApplyResult {
  head: string;
  me: string;
  rows: AutoPlanRow[];
  done?: import("@ducter/protocol").AutoApplyDone;
}

export interface KeepSpecs {
  /** `ducter auto export`: the Auto (its id, its mechanism's id or its title) as its file, keeper filled. */
  exportText(ref: string): Promise<{ ok: true; id: string; text: string } | { ok: false; error: string }>;
  /** `ducter auto plan`: what the working tree would do, file by file (reads, changes nothing). */
  plan(repo: string, path: string, keep?: string): Promise<{ ok: true; plan: KeepAdoptPlan } | { ok: false; error: string }>;
  /** The Go: bind the Auto to the file at the blob the plan showed, apply what narrows, file one widening ask. */
  adopt(repo: string, path: string, keep: string | undefined, sha: string): Promise<{ ok: true; plan: KeepAdoptPlan; waitsForGo?: true } | { ok: false; error: string }>;
  /** One look at one bound Auto's file. */
  reconcile(id: string): Promise<Reconciled>;
  /** Every bound Auto (the 10-minute look). */
  sweep(): Promise<void>;
  /** A wake of this Auto: its file is looked at (at most once a minute). */
  wake(id: string): void;
  /** This home as a keeper, `<login>/<home>` ("" for the login while gh is signed out). */
  me(): Promise<string>;
  /** D831: the exact `runs-on` value to put in a file (a bare login, or login/name for a second Ducter). */
  whoami(): Promise<{ runsOn?: string; reason?: "no_gh" | "signed_out" }>;
  /** D831: the rows of a plan; changes nothing. */
  planFiles(repo: string, head: string, files: PlanFile[]): Promise<AutoPlanRow[]>;
  /** D831: `ducter auto apply` and its frame. */
  apply(repo: string, opts: { paths?: string[]; go?: boolean; head?: string; prune?: boolean; terminal?: boolean }): Promise<{ ok: true; result: ApplyResult } | { ok: false; error: string }>;
  /** D831: `ducter auto pull`: bring what runs into the checkout's files. */
  pull(repo: string, files: { path: string; text: string; binding?: string | null }[]): Promise<AutoPullFile[]>;
  /** D831: `ducter auto export --all`: every unbound Auto on this home. */
  exportAll(): Promise<{ ok: true; me: string; files: { stem: string; title: string; text: string }[] } | { ok: false; error: string }>;
  /**
   * D946 phase 2: one rule of the Auto's file, or of a policy document it names, changed as a pull
   * request through Ducter's own writer (its `auto/<stem>-rule` branch, never the default branch and
   * never a task). `find` must stand exactly once in the file at the default branch's head, and an
   * Auto's file must still read after it. One card shows the edit; merging is the owner's, on GitHub.
   */
  proposeRule(keepId: string, c: { file: string; find: string; replace: string; said: string; by?: string; also?: RuleEdit[] }): Promise<{ ok: true; pr: number; url: string; file: string; decisionId: string } | { ok: false; error: string; waitsForWrites?: true; /** The file as it stands (cut to 6000 characters) when the text to replace wasn't found once. */ current?: string }>;
  stop(): void;
}

const W = {
  zh: {
    widen: "「{title}」的文件在 {commit} 改了，有的地方会让它做得更多：{fields}。照文件改吗？",
    widenBy: "{author} 在 {commit} 改了「{title}」的文件，有的地方会让它做得更多：{fields}。照文件改吗？",
    widenGo: "照文件改",
    widenHold: "先不改",
    broken: "「{title}」的文件在 {commit} 读不了：{why}。它还按 {applied} 那一版在跑，等有提交把文件改好。",
    whyLong: "要做的事写了 {n} 个字，最多 {max} 个字",
    whyLine: "第 {line} 行，{error}",
    brokenGo: "知道了",
    brokenFixGo: "开个 PR 修好它",
    brokenHold: "先这样",
    fixTitle: "修好「{title}」的文件",
    ruleAsk: "「{title}」改规则的 PR #{pr} 开好了，改的是 {file}。合并之后才照新的跑。",
    ruleGo: "去 GitHub 合并",
    ruleHold: "关掉这个 PR",
    rulePrTitle: "{title}：改 {file} 里的一条规则",
    rulePrBody: "{by}的原话：\n\n{said}\n\n这是 {keeper} 的 Ducter 照这句话起草的，合并之前不生效。合并就照新的跑；关掉就不改。",
    rulePrClosed: "在 Ducter 里关掉了，规则不改。",
    ruleYou: "你",
    rulesChanged: "规则在 {commit} 改了：{what}",
    writeFailAsk: "Ducter 往 {repo} 里写不进去：{error}。「{title}」照常在跑，文件上的状态和 PR 等能写了再补上。",
    writeFailGo: "再试一次",
    writeFailHold: "先这样",
    prTitle1: "{title}：{field} {from} → {to}",
    prTitleN: "{title}：在 Ducter 里改了 {n} 处",
    prBody: "在 {keeper} 的 Ducter 里改的，已经在跑。合并就写进文件；关掉就回到文件。",
    undone: "在 Ducter 里撤销了",
    carriedBy: "已经由 #{n} 带进文件",
    closedBack: "PR #{pr} 没合并，按文件改回了{changes}",
    closedAsk: "PR #{pr} 没合并就关了。回到文件吗？会让它做得更多：{fields}。",
    closedGo: "回到文件",
    closedHold: "先按我的",
    goneLine: "{commit} 删掉了它的文件，先暂停了",
    goneAsk: "「{title}」的文件在 {commit} 删掉了，先暂停了。结束它吗？",
    goneGo: "结束",
    goneHold: "先放着",
    repoAsk: "读不到 {repo} 了：你的 GitHub 账号没有这个仓库的权限了。「{title}」先暂停了。",
    repoGo: "结束",
    repoHold: "先放着",
    renamedAsk: "这台电脑改名叫 {home} 了，「{title}」的文件还写着 {old}，先暂停了。改一下文件里的 keeper 就好。",
    renamedGo: "知道了",
    renamedHold: "知道了",
    movedAway: "{title} 现在在 {keeper} 上跑（文件在 {commit} 改了），这台不再跑。",
    newAsk: "从 {repo} 开始跑「{title}」吗？",
    newGo: "开始",
    newHold: "先不",
    writesAsk: "让 {home} 往 {repo} 里写吗：每个 Auto 的文件上一条状态，你在 Ducter 里改了就开一个 PR。",
    writesGo: "可以",
    writesHold: "先不",
    yesRecorded: "也记下了你的同意。",
    yesNotRecorded: "没能在 {computer} 上记下你的同意，gate 会拦住它：{why}",
    sep: "、",
    colon: "：",
    saidLines: "多了 {a} 行，少了 {r} 行",
    field: KEEP_SPEC_FIELD_WORDS.zh,
    status: {
      success: "照这个文件跑",
      changed: "在 Ducter 里改了，PR #{n} 带着这个改动",
      waiting: "等 {login} 点头",
      notNow: "{login} 说先不，还按 {commit} 跑",
      unreadable: "读不了：{why}，还按 {commit} 跑",
      paused: "暂停了：{why}",
      moving: "正在换到 {new}，换好之前还在这里跑",
      ended: "不再跑了",
      whyFile: "文件删掉了",
      whyRepo: "读不到仓库了",
      whyHome: "这台电脑改名了",
      whyPerson: "你暂停了",
    },
  },
  en: {
    widen: "The file of “{title}” changed at {commit}, and some of it lets it do more: {fields}. Apply the file?",
    widenBy: "{author} changed the file of “{title}” at {commit}, and some of it lets it do more: {fields}. Apply the file?",
    widenGo: "Apply the file",
    widenHold: "Not now",
    broken: "The file of “{title}” at {commit} doesn't read: {why}. It keeps running on {applied} until a commit fixes the file.",
    whyLong: "its instructions are {n} characters long, and the most is {max}",
    whyLine: "line {line}, {error}",
    brokenGo: "Got it",
    brokenFixGo: "Open a pull request that fixes it",
    brokenHold: "Leave it",
    fixTitle: "Fix the file of “{title}”",
    ruleAsk: "The pull request that changes a rule of “{title}” is open: #{pr}, in {file}. It runs the new way only once it's merged.",
    ruleGo: "Merge on GitHub",
    ruleHold: "Close this pull request",
    rulePrTitle: "{title}: change a rule in {file}",
    rulePrBody: "In {by}'s own words:\n\n{said}\n\nDrafted from those words by Ducter on {keeper}; nothing changes until it is merged. Merge it to run the new way; close it to leave the rule as it is.",
    rulePrClosed: "Closed in Ducter; the rule stays as it is.",
    ruleYou: "you",
    rulesChanged: "Its rules changed at {commit}: {what}",
    writeFailAsk: "Ducter can't write to {repo}: {error}. “{title}” runs as before; the status on its file and its pull request go out once writing works again.",
    writeFailGo: "Try again",
    writeFailHold: "Leave it",
    prTitle1: "{title}: {field} {from} → {to}",
    prTitleN: "{title}: {n} changes made in Ducter",
    prBody: "Changed in ducter on {keeper}; it already runs this way. Merge to keep it in the file; close it to go back to the file.",
    undone: "Undone in Ducter",
    carriedBy: "Carried into the file by #{n}",
    closedBack: "PR #{pr} was closed, so it's back to the file: {changes}",
    closedAsk: "PR #{pr} was closed without merging. Go back to the file? It lets it do more: {fields}.",
    closedGo: "Back to the file",
    closedHold: "Keep mine",
    goneLine: "Its file was deleted at {commit}, so it's paused",
    goneAsk: "The file of “{title}” was deleted at {commit}, so it's paused. End it?",
    goneGo: "End",
    goneHold: "Leave it paused",
    repoAsk: "{repo} doesn't read any more: your GitHub account has lost access to it. “{title}” is paused.",
    repoGo: "End",
    repoHold: "Leave it paused",
    renamedAsk: "This computer is called {home} now and the file of “{title}” still says {old}, so it's paused. Change keeper in the file.",
    renamedGo: "Got it",
    renamedHold: "Got it",
    movedAway: "{title} runs on {keeper} now (the file changed at {commit}); this computer no longer runs it.",
    newAsk: "Start “{title}” from {repo}?",
    newGo: "Start",
    newHold: "Not now",
    writesAsk: "Let {home} write to {repo}: a status on each Auto's file, and a pull request whenever you change an Auto in Ducter?",
    writesGo: "Allow",
    writesHold: "Not now",
    yesRecorded: "Your yes is recorded for the gate.",
    yesNotRecorded: "Your yes couldn't be recorded on {computer}, so the gate will stop it: {why}",
    sep: ", ",
    colon: ": ",
    saidLines: "{a} line(s) added, {r} removed",
    field: KEEP_SPEC_FIELD_WORDS.en,
    status: {
      success: "runs as this file says",
      changed: "changed in Ducter; PR #{n} carries it",
      waiting: "waiting for {login} to say yes",
      notNow: "{login} said not now; still runs {commit}",
      unreadable: "doesn't read: {why}; still runs {commit}",
      paused: "paused: {why}",
      moving: "moving to {new}; runs here until then",
      ended: "not run any more",
      whyFile: "its file was deleted",
      whyRepo: "the repository doesn't read",
      whyHome: "this computer's name changed",
      whyPerson: "you paused it",
    },
  },
};

export const AUTO_PR_WINDOW_MS = 2 * 60_000;
export const AUTO_UNREAD_PAUSE_MS = 24 * 3600_000;
/** D891: a pull request that didn't go out is tried again after this long. */
export const AUTO_WRITE_RETRY_MS = 10 * 60_000;
/** D891: writes to one repository that fail this many times in a row are told once. */
export const AUTO_WRITE_TELL_AFTER = 3;
const STATUS_QUIET_DAYS = 7;
const WAKE_MIN_MS = 60_000;
const iso = (ms: number) => new Date(ms).toISOString();
const ended = (k: KeepBody) => k.life === "done" || k.life === "stopped";
const FIELD_OF: Record<string, KeepSpecField> = { title: "title", said: "said", every: "every", at: "at", until: "until", speaks: "speaks", limits: "limits", cap: "a-day", where: "where", agent: "agent", address: "address" };

/** D831: one ask this module filed, remembered from the Log so a restart still knows what Go does. */
type AutoAsk =
  | { kind: "writes"; repo: string }
  /** D891: writes to the repository kept failing; Go writes now. */
  | { kind: "writeFailed"; repo: string }
  | { kind: "gone"; keepId: string; commit?: string }
  /** A newer file that does more; its Go goes through the binding's `wait`. */
  | { kind: "widen"; keepId: string; commit?: string }
  /** D891: a file that doesn't read; `fix`: Go opens a task that drafts the fixing pull request. */
  | { kind: "broken"; keepId: string; commit?: string; fix?: { repo: string; path: string; error: string } }
  | { kind: "repo"; keepId: string; repo: string }
  | { kind: "renamed"; keepId: string; old: string; home: string }
  | { kind: "closed"; keepId: string; pr: number; sha: string; fields: KeepSpecField[]; spec: KeepSpec }
  | { kind: "new"; repo: string; path: string; sha: string; commit?: string; spec: KeepSpec; takeover?: string }
  /** D946: a rule change Ducter opened as a pull request: Hold closes it; merging is on GitHub.
   *  Its Auto is `ruleOf`, not `keepId`, so a file ask closing never takes it with it. */
  | { kind: "rule"; ruleOf: string; repo: string; pr: number };

type Me = { login?: string; home: string; others?: string[] };

/**
 * D831 (brief e §3): this home is the file's keeper. A named Ducter (`wey-gu/work`) matches its
 * own name; a bare login (`wey-gu`) matches when this home knows of no other Ducter of the same
 * login. Another runtime's file is never this home's, and nobody judges it.
 */
function mineState(spec: KeepSpec, me: Me): "mine" | "other" | "ambiguous" {
  const k = keeperOf(spec);
  if (k.runtime !== "ducter") return "other";
  // keep/1 with no keeper: D829's rule, the home that adopts it keeps it.
  if (spec.version === "keep/1") return !k.home || (!!me.home && k.home.toLowerCase() === me.home.toLowerCase()) ? "mine" : "other";
  if (!k.login || !me.login || k.login.toLowerCase() !== me.login.toLowerCase()) return "other";
  if (k.home) return k.home.toLowerCase() === me.home.toLowerCase() ? "mine" : "other";
  return me.others?.length ? "ambiguous" : "mine";
}
const isMine = (spec: KeepSpec, me: Me) => mineState(spec, me) === "mine";

/** The binding's own keeper (for a file that has gone): the same check, without the current file. */
function bindingMine(b: KeepSpecBinding, me: Me): boolean {
  const k = keeperOf({ ...(b.version === "keep/1" ? { version: "keep/1" } : {}), keeper: b.keeper ?? "" } as KeepSpec);
  if (k.runtime !== "ducter") return false;
  if (b.version === "keep/1") return !k.home || (!!me.home && k.home.toLowerCase() === me.home.toLowerCase());
  if (!k.login) return !k.home;
  if (!me.login || k.login.toLowerCase() !== me.login.toLowerCase()) return false;
  return !k.home || k.home.toLowerCase() === me.home.toLowerCase();
}

/** The binding's home as it was applied (for telling a rename from a move). */
const bindingHome = (b: KeepSpecBinding) => (b.keeper ?? "").includes("/") ? b.keeper!.split("/")[1] : b.keeper;

/** D831: how an Auto stands against its file, from the binding (design/auto.md §5.5). */
export function standingOf(b: KeepSpecBinding): AutoStanding {
  if (b.pausedBy === "file") return { kind: "paused", why: "fileDeleted", ...(b.commit ? { commit: b.commit } : {}) };
  if (b.pausedBy === "repo") return { kind: "paused", why: "repoUnread" };
  if (b.pausedBy === "home") return { kind: "paused", why: "renamedHome" };
  if (b.moving) return { kind: "moving", to: b.moving };
  if (b.pending?.state === "foreign") return { kind: "foreign", pr: b.pending.pr ?? 0 };
  if (b.pending?.state === "kept") return { kind: "keptAfterClose", pr: b.pending.pr ?? 0, fields: b.pending.fields };
  if (b.pending?.fields.length && b.bothChanged && b.bothChanged === (b.commit ?? b.sha)) return { kind: "bothChanged", ...(b.pending.pr ? { pr: b.pending.pr } : {}), fields: b.pending.fields };
  if (b.pending?.fields.length) return { kind: "changedHere", ...(b.pending.pr ? { pr: b.pending.pr } : {}), fields: b.pending.fields };
  if (b.wait) return { kind: "fileNewer", waits: "go", commit: b.wait.commit ?? b.wait.sha };
  if (b.declined) return { kind: "fileNewer", waits: "notNow", commit: b.commit ?? b.declined };
  if (b.broken) return { kind: "unreadable", commit: b.broken.commit ?? b.broken.sha, ...(b.broken.line ? { line: b.broken.line } : {}), error: b.broken.error, ...(b.broken.long ? { long: b.broken.long } : {}), ...(b.commit ? { running: b.commit } : {}) };
  return { kind: "asWritten" };
}

/** D831: one field says something else in two specs (the words compared as text). */
const differs = (a: KeepSpec, b: KeepSpec, f: KeepSpecField) => (f === "said" ? a.said.trim() !== b.said.trim() : f === "at" ? JSON.stringify(a.at ?? null) !== JSON.stringify(b.at ?? null) : shortValue(a, f) !== shortValue(b, f));

/** D831: the short value a plan or a word names for one field ("10", "45m", "github, slack"). */
function shortValue(s: KeepSpec, f: KeepSpecField): string | undefined {
  switch (f) {
    case "ducter":
      return s.version === "keep/1" ? "keep/1" : AUTO_SPEC_V1;
    case "title":
      return s.title;
    case "run":
      return s.run === "perItem" ? "per-item" : s.run;
    case "keeper":
      return s.keeper;
    case "every":
      return s.every === undefined ? undefined : s.every % 1440 === 0 ? `${s.every / 1440}d` : s.every % 60 === 0 ? `${s.every / 60}h` : `${s.every}m`;
    case "at":
      return s.at ? `${s.at.every} ${s.at.time}` : undefined;
    case "watches":
      return s.watches;
    case "check":
      return s.check?.path;
    case "address":
      return s.address;
    case "a-day":
      return s.aDay === undefined ? undefined : String(s.aDay);
    case "until":
    case "speaks":
    case "limits":
    case "agent":
    case "where":
      return s[f];
    case "needs":
      return s.needs?.length ? s.needs.join(", ") : undefined;
    case "said":
      return undefined;
    // An owner or policy the plan marks shows what it is on each side, never a blank arrow.
    case "owner":
      return ownerOf(s);
    case "policy":
      return s.policy?.length ? s.policy.join(", ") : undefined;
    case "push":
      return s.push?.length ? s.push.join(", ") : undefined;
  }
}

function lineCounts(from: string, to: string): { added: number; removed: number } {
  const count = (s: string) => {
    const m = new Map<string, number>();
    for (const l of s.trim().split(/\r?\n/).filter(Boolean)) m.set(l, (m.get(l) ?? 0) + 1);
    return m;
  };
  const a = count(from);
  const b = count(to);
  let added = 0;
  let removed = 0;
  for (const [l, n] of b) added += Math.max(0, n - (a.get(l) ?? 0));
  for (const [l, n] of a) removed += Math.max(0, n - (b.get(l) ?? 0));
  return { added, removed };
}

/** D831: each field that differs, as the plan names it (move, short from/to, or the words' lines). */
export function fieldChanges(from: KeepSpec, to: KeepSpec): AutoFieldChange[] {
  return diffKeepSpec(from, to).fields.flatMap(({ field, move }): AutoFieldChange[] => {
    if (field === "said") return [{ field, move, lines: lineCounts(from.said, to.said) }];
    const f = shortValue(from, field);
    const t = shortValue(to, field);
    return [{ field, move, ...(f !== undefined ? { from: f } : {}), ...(t !== undefined ? { to: t } : {}) }];
  });
}

/** D831: the file's fields put onto what runs, for applying only a few of them. */
function specWith(live: KeepSpec, from: KeepSpec, fields: KeepSpecField[]): KeepSpec {
  const s: KeepSpec = { ...live };
  for (const f of fields) {
    switch (f) {
      case "title":
        s.title = from.title;
        break;
      case "run":
        s.run = from.run;
        break;
      case "keeper":
        if (from.keeper) s.keeper = from.keeper;
        else delete s.keeper;
        break;
      case "every":
        if (from.every === undefined) delete s.every;
        else s.every = from.every;
        break;
      case "at":
        if (from.at) s.at = { ...from.at };
        else delete s.at;
        break;
      case "watches":
        if (from.watches) s.watches = from.watches;
        else delete s.watches;
        break;
      case "check":
        if (from.check) s.check = { ...from.check };
        else delete s.check;
        break;
      case "address":
        if (from.address) s.address = from.address;
        else delete s.address;
        break;
      case "a-day":
        if (from.aDay === undefined) delete s.aDay;
        else s.aDay = from.aDay;
        break;
      case "until":
      case "speaks":
      case "limits":
      case "agent":
      case "where":
        if (from[f]) s[f] = from[f];
        else delete s[f];
        break;
      case "needs":
        if (from.needs) s.needs = [...from.needs];
        else delete s.needs;
        break;
      case "said":
        s.said = from.said;
        break;
      case "policy":
        if (from.policy?.length) s.policy = [...from.policy];
        else delete s.policy;
        break;
      case "push":
        if (from.push?.length) s.push = [...from.push];
        else delete s.push;
        break;
      case "ducter":
        break;
    }
  }
  return s;
}

/** D831 brief f: a new file this home can make from its `when`: each-item needs its inbox, a timed
 *  one or each-wake needs its `when` (a watch is set up by talking, so a watch-only file can't be made). */
function newActOf(spec: KeepSpec): AutoPlanRow["act"] {
  if (spec.run === "perItem") return spec.address ? "new" : "cantMake";
  if (spec.run === "fresh") return spec.at ? "new" : "cantMake";
  if (spec.run === "same") return spec.every !== undefined || spec.at ? "new" : "cantMake";
  return "cantMake";
}

/** D831 brief f: a file's `when` as the time trigger the schedule code wakes on. */
function triggerOfWhen(when: KeepSpecAt): Extract<RoutineTrigger, { kind: "time" }> {
  return { kind: "time", every: when.every, ...(when.days ? { days: when.days } : {}), ...(when.dayOfMonth !== undefined ? { dayOfMonth: when.dayOfMonth } : {}), ...(when.hours ? { hours: when.hours } : {}), ...(when.minutes ? { minutes: when.minutes } : {}), ...(when.window ? { window: when.window } : {}), ...(when.nth ? { nth: when.nth } : {}), time: when.time, zone: when.zone, tz: when.tz ?? "UTC" } as const;
}

/** D831: a section of a plan/ask line, like `how many a day: 10 → 6`. */
function changeWords(w: typeof W.zh, c: AutoFieldChange): string {
  if (c.field === "said" && c.lines) return `${w.field.said}${w.colon}${fill(w.saidLines, { a: String(c.lines.added), r: String(c.lines.removed) })}`;
  return `${w.field[c.field]}${w.colon}${c.from ?? "—"} → ${c.to ?? "—"}`;
}

function prWords(w: typeof W.zh, keeper: string, title: string, changes: AutoFieldChange[]): { title: string; body: string } {
  const first = changes[0];
  const one = changes.length === 1 && first;
  const t = one
    ? fill(w.prTitle1, { title, field: w.field[first.field], from: first.from ?? (first.lines ? `-${first.lines.removed}` : "—"), to: first.to ?? (first.lines ? `+${first.lines.added}` : "—") })
    : fill(w.prTitleN, { title, n: String(changes.length) });
  const lines = changes.map((c) =>
    c.field === "said" && c.lines
      ? `- ${w.field.said}${w.colon}${fill(w.saidLines, { a: String(c.lines.added), r: String(c.lines.removed) })}`
      : `- ${w.field[c.field]}${w.colon}${c.from ?? "—"} → ${c.to ?? "—"}`,
  );
  return { title: t, body: [...lines, "", fill(w.prBody, { keeper })].join("\n") };
}

export function createKeepSpecs(o: {
  keeps: Keeps;
  log: LogStore;
  read: SpecReader;
  git: AutoGit;
  standing?: StandingStore;
  home: () => string;
  login?: () => Promise<string | undefined>;
  /** The names of the other Ducters this home knows of (so a bare `runs-on` login is ambiguous). */
  otherDucters?: () => string[];
  lang?: () => LangTag;
  clock?: Clock;
  onChange?: () => void;
  everyMs?: number;
  /** D856: the channel bindings, given the repository's channels.md and people.md on apply. */
  binding?: () => { load(a: { repo: string; commit: string; channels: string | null; autos: { inbox: string; title: string; owner?: string }[]; people?: string | null }): { rows: number; channels?: string[] }; repo(): string | undefined } | undefined;
  /** D831 brief f: open a file's `task: one` as a task in rounds on its `when` (core wires the runner and the loop). */
  startRounds?: (input: { title: string; brief: string; at?: Extract<RoutineTrigger, { kind: "time" }>; atWords?: string; everyMs?: number }) => Promise<{ ok: true; keepId: string } | { ok: false; error: string }>;
  /** D891: open one task with this title and brief (the owner's Go on a broken file's card). */
  openTask?: (input: { title: string; brief: string; persona?: string }) => Promise<{ ok: true; taskId: string } | { ok: false; error: string }>;
  /** D946 phase 4: the Auto's applied file, or a policy document it names, changed: what changed
   *  (field names, the file's sections, a document's path), for its live runs to read again. */
  onRulesChanged?: (keepId: string, c: { commit?: string; what: string[] }) => void;
  /**
   * D950: write one `neo-corp-gate` pin line on the computer the Auto runs on (`where`: the file's
   * computer as written; absent, the home), through that computer's own Ducter. Absent: no pin.
   */
  pinGate?: (a: { where?: string; line: string }) => Promise<{ ok: true; computer: string } | { ok: false; computer: string; error: string }>;
}): KeepSpecs {
  const { keeps, log, git } = o;
  const clock = o.clock ?? realClock;
  const lang = () => o.lang?.() ?? "en";
  const w = () => words(W, lang());
  const newDecisionId = () => `d_${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`;
  const busy = new Set<string>();
  const lastWake = new Map<string, number>();
  const prTimers = new Map<string, unknown>();
  const branchN = new Map<string, number>();
  const autoAsks = new Map<string, AutoAsk>();
  const closedAsks = new Set<string>();
  let stopped = false;

  /** The login meNow last read (for an ask's words, which are written without waiting). */
  let knownLogin: string | undefined;
  async function meNow(): Promise<Me> {
    const login = await (o.login ? o.login() : git.whoami()).catch(() => undefined);
    knownLogin = login;
    const home = homeSlug(o.home()) || "home";
    const others = (o.otherDucters?.() ?? []).map((x) => homeSlug(x)).filter((x) => x && x !== home);
    return { ...(login ? { login } : {}), home, ...(others.length ? { others } : {}) };
  }
  const meString = (me: Me) => `${me.login ?? ""}/${me.home}`;

  /** One Auto as it reads at a ref (the default branch when omitted). */
  const readAuto = (repo: string, path: string, ref?: string): Promise<AutoText> => (ref ? git.readFile(repo, path, ref) : o.read.read(repo, path));
  /** The cheap look: a file's blob. */
  const blobAuto = (repo: string, path: string): Promise<SpecBlob> => o.read.blob(repo, path);
  /** One Auto's text read as its spec (a retired folder's AUTO.md says plainly why it doesn't read). */
  const parseAt = (path: string, f: { text: string }) => parseAutoFile(path, f.text);

  /** D935: a failed placement read is tried again only after a restart. */
  const placeRead = new Set<string>();
  /**
   * D935: an inbox Auto applied before D927 kept no `where` or `agent`, and an
   * unchanged file is never read again, so its items ran wherever Ducter picked until someone
   * re-applied it. At its next look, read the applied file once, at the blob it was applied at, and
   * keep both on the binding as applying would (and `placed`, so it is never read for this again);
   * nothing else of the binding changes.
   */
  async function placeFromFile(id: string, b: KeepSpecBinding): Promise<void> {
    placeRead.add(id);
    const f = await readAuto(b.repo, b.path).catch(() => undefined);
    if (!f || f.state !== "ok" || f.sha !== b.sha) return;
    const p = parseAt(b.path, f);
    if (!p.ok) return;
    const where = p.spec.where && p.spec.where !== "auto" ? p.spec.where : undefined;
    const agent = p.spec.agent && p.spec.agent !== "auto" ? p.spec.agent : undefined;
    const cur = keeps.get(id);
    if (!cur?.spec) return;
    keeps.bind(id, { ...cur.spec, ...(where ? { where } : {}), ...(agent ? { agent } : {}), placed: true });
  }
  /** D831 (brief e §3): a bare login is the default; a named one only for a second Ducter. */
  const runsOnOf = (me: Me) => (me.login ? (me.others?.length ? `${me.login}/${me.home}` : me.login) : "");

  async function whoami(): Promise<{ runsOn?: string; reason?: "no_gh" | "signed_out" }> {
    const me = await meNow();
    return me.login ? { runsOn: runsOnOf(me) } : { reason: "signed_out" };
  }
  async function signedIn(): Promise<string | undefined> {
    return (await meNow()).login;
  }

  /** An Auto by its id, its mechanism's id, or its title or address (the one that is not ended first). */
  function find(ref: string): KeepBody | undefined {
    const r = ref.trim();
    const all = keeps.all();
    const fromId = (k: KeepBody) => (k.from.kind === "loop" ? k.from.taskId : k.from.kind === "routine" ? k.from.routineId : k.from.helperId);
    const byName = all.filter((k) => k.title.toLowerCase() === r.toLowerCase()).sort((a, b) => Number(ended(a)) - Number(ended(b)));
    return keeps.get(r) ?? all.find((k) => fromId(k) === r) ?? byName[0];
  }

  async function exportText(ref: string): Promise<{ ok: true; id: string; text: string } | { ok: false; error: string }> {
    const k = find(ref);
    if (!k) return { ok: false, error: `Nothing called “${ref}” is looked after on this home.` };
    const s = keeps.specOf(k.keepId);
    if (!s.ok) return s;
    const me = await meNow();
    if (!me.login) return { ok: false, error: "GitHub isn't signed in on this computer." };
    const spec: KeepSpec = { ...s.spec, keeper: runsOnOf(me), version: undefined };
    delete spec.version;
    const text = renderKeepSpec(spec);
    const back = parseKeepSpec(text);
    if (!back.ok) return { ok: false, error: `It can't be written as a file yet: ${back.error}` };
    return { ok: true, id: k.keepId, text };
  }

  /** The Auto a file is about: named, or the one whose title or address the file names. */
  function matchKeep(spec: KeepSpec, keep?: string): KeepBody | { error: string } {
    if (keep) {
      const k = find(keep);
      return k && !ended(k) ? k : { error: `No Auto on this home is called “${keep}” (or it has ended).` };
    }
    const names = [spec.title, spec.address].filter((x): x is string => !!x).map((x) => x.toLowerCase());
    const hits = keeps.all().filter((k) => !ended(k) && k.run === spec.run && names.includes(k.title.toLowerCase()));
    if (hits.length === 1) return hits[0]!;
    return { error: hits.length ? "More than one Auto has that name: say which with --keep <id>." : `No Auto on this home is called “${spec.title}”: say which with --keep <id>.` };
  }

  const sameSpec = (a: KeepSpec, b: KeepSpec) => diffKeepSpec(a, b).fields.every((f) => f.field === "keeper" || f.field === "ducter");

  async function planOf(repo0: string, path0: string, keep?: string): Promise<{ ok: true; plan: KeepAdoptPlan; spec: KeepSpec; k: KeepBody; commit?: string; author?: string } | { ok: false; error: string }> {
    const repo = specRepo(repo0);
    const path = specPath(path0);
    if (!repo) return { ok: false, error: "The repository is owner/repo (or its GitHub address)." };
    if (!path) return { ok: false, error: "The path is a Markdown file in the repository, like auto/pr-babysitter.md." };
    const f = await readAuto(repo, path);
    if (f.state === "error") return { ok: false, error: `The file couldn't be read through GitHub: ${f.why}` };
    if (f.state === "gone") return { ok: false, error: `${repo} has no ${path} on its default branch.` };
    const p = parseAt(path, f);
    if (!p.ok) return { ok: false, error: p.line ? `Line ${p.line}: ${p.error}` : p.error };
    const me = await meNow();
    if (!isMine(p.spec, me)) return { ok: false, error: `That file is kept by ${p.spec.keeper ?? "another computer"}, not by ${meString(me)}.` };
    const k = matchKeep(p.spec, keep);
    if ("error" in k) return { ok: false, error: k.error };
    const now = keeps.specOf(k.keepId);
    if (!now.ok) return now;
    const d = diffKeepSpec(now.spec, p.spec);
    const cant = d.fields.find((x) => x.move === "cant");
    if (cant) return { ok: false, error: `“${k.title}” can't take this file: its ${cant.field} differs, and that can't change by file.` };
    const already = k.spec && k.spec.repo === repo && k.spec.path === path && k.spec.sha === f.sha;
    // The keeper is checked above; an Auto not bound yet has none to compare, so it isn't a change.
    const shown = d.fields.filter((x) => !(x.field === "keeper" && !now.spec.keeper) && x.field !== "ducter");
    return {
      ok: true,
      spec: p.spec,
      k,
      ...(f.commit ? { commit: f.commit } : {}),
      ...(f.author ? { author: f.author } : {}),
      plan: { keepId: k.keepId, title: k.title, repo, path, sha: f.sha, ...(f.commit ? { commit: f.commit } : {}), text: f.text, fields: shown, ...(already ? { already: true as const } : {}) },
    };
  }

  /** A file's fields that may apply now: the ones that narrow, never one that widens. */
  function onlyNarrowing(now: KeepSpec, want: KeepSpec, fields: KeepSpecDiff["fields"]): KeepSpec {
    // What does less, moves (nobody asked) or is neither applies at once; only a widening waits.
    return specWith(now, want, fields.filter((f) => f.move === "narrows" || f.move === "moves" || f.move === "neither").map((f) => f.field));
  }

  /** Apply a file's spec to its Auto through the one change path, and write what was applied. */
  async function applySpec(k: KeepBody, spec: KeepSpec, b: Omit<KeepSpecBinding, "at"> & { at?: string }, pin = true): Promise<{ ok: true } | { ok: false; error: string }> {
    const now = keeps.specOf(k.keepId);
    if (!now.ok) return now;
    const check = await pinCheck(b.repo, spec);
    if (check && "error" in check) return { ok: false, error: check.error };
    const d = diffKeepSpec(now.spec, spec);
    const change = { ...d.change };
    // The keeper is enforced before this point; a file never changes it by applying.
    delete (change as { keeper?: string }).keeper;
    // A helper's `agent` and `computer` aren't rules of the Keep (neither more nor less): they are
    // kept on its binding below, and its items run there (D927, amending D864).
    if (k.from.kind === "helper") {
      delete (change as { agent?: string }).agent;
      delete (change as { where?: string }).where;
    }
    if (Object.keys(change).length) {
      const r = await keeps.change(k.keepId, change, { by: "file", ...(b.commit ? { commit: shortSha(b.commit) } : {}) });
      if (!r.ok) return { ok: false, error: r.error };
    }
    const cur = keeps.get(k.keepId)!;
    const old = cur.spec;
    // D864: its old file went (the one file became a folder) and the folder is bound now: it runs again.
    const movedOn = old?.pausedBy === "file" && old.path !== b.path;
    keeps.bind(k.keepId, {
      ...old,
      repo: b.repo,
      path: b.path,
      sha: b.sha,
      ...(b.commit ? { commit: b.commit } : {}),
      at: b.at ?? old?.at ?? iso(clock.now()),
      readAt: iso(clock.now()),
      version: spec.version ?? "auto/1",
      ...(d.keeper ? { keeper: d.keeper } : {}),
      ...(d.needs ? { needs: d.needs } : {}),
      // D926, D927: an inbox Auto keeps its file's computer and
      // agent as written: its items run there with it, and its Ready check starts there.
      where: k.from.kind === "helper" && spec.where && spec.where !== "auto" ? spec.where : undefined,
      agent: k.from.kind === "helper" && spec.agent && spec.agent !== "auto" ? spec.agent : undefined,
      placed: k.from.kind === "helper" ? true : undefined,
      check,
      neo: neoOf(spec),
      // D939 (A): what its tasks may push by themselves, as applied (a widening waits for the Go).
      push: spec.push?.length ? [...spec.push] : undefined,
      wait: undefined,
      broken: undefined,
      declined: undefined,
      unreadSince: undefined,
      pausedBy: old?.pausedBy === "file" || old?.pausedBy === "repo" || old?.pausedBy === "home" ? undefined : old?.pausedBy,
      moving: undefined,
    });
    // They stopped it meanwhile: it stays paused by what paused it, and is tried again (D1229).
    if (movedOn && (await keeps.act(k.keepId, { action: "resume" }, false)).held) ((s) => s && keeps.bind(k.keepId, { ...s, pausedBy: old?.pausedBy }))(keeps.get(k.keepId)?.spec);
    // D946 phase 4: a newer file applied while its runs may be live: what changed, built from the
    // diff (its fields by their names in the file, and the sections of its words that moved).
    if (old?.sha && old.sha !== b.sha) {
      const what = rulesWhat(now.spec, spec, d.fields.map((x) => x.field));
      if (what.length) o.onRulesChanged?.(k.keepId, { ...(b.commit ? { commit: b.commit } : {}), what });
    }
    // D950: the owner's yes to this version is the gate's pin too (not while a widening still waits).
    if (pin) await recordYes(k.keepId, spec, b);
    return { ok: true };
  }

  /** D950: whether a Go on this file would record the owner's yes for the gate (the card says so). */
  const yesGoes = (spec: KeepSpec) => !!o.pinGate && !!git.tree && !!spec.owner && !!knownLogin && spec.owner.toLowerCase() === knownLogin.toLowerCase();

  /**
   * D950: one yes, not two. The applied file at its commit, read as `neo-corp-gate print --ref` reads
   * it; its pin line written on the computer the Auto runs on. Only for a file whose owner is this
   * Ducter's own person (its GitHub login); a file that names someone else, or no one, gets nothing
   * and no word. What fails after that is one line among its rounds, never a retry loop.
   */
  async function recordYes(keepId: string, spec: KeepSpec, b: { repo: string; path: string; commit?: string }) {
    if (!o.pinGate || !git.tree || !b.commit) return;
    const me = await meNow();
    if (!me.login) return;
    const where = spec.where && spec.where !== "auto" ? spec.where : undefined;
    let computer = where ?? "";
    let why: string | undefined;
    try {
      const f = await git.readFile(b.repo, b.path, b.commit);
      if (f.state !== "ok") return;
      const owner = gateOwner(f.text);
      if (!owner || owner.toLowerCase() !== me.login.toLowerCase()) return;
      const tree = await git.tree(b.repo, b.commit);
      if ("error" in tree) why = tree.error;
      else {
        const p = gatePinLine({ auto: b.path, commit: b.commit, text: f.text, tree });
        if (!p.ok) why = p.why;
        else {
          const r = await o.pinGate({ ...(where ? { where } : {}), line: p.line });
          computer = r.computer;
          if (!r.ok) why = r.error;
        }
      }
    } catch (err) {
      why = (err as Error).message;
    }
    if (why) keeps.fileLine(keepId, { commit: shortSha(b.commit), note: fill(w().yesNotRecorded, { computer: computer || homeSlug(o.home()) || "home", why }) });
  }

  /** D946: the changed fields' names (as the file writes them) and the sections of its words that changed. */
  function rulesWhat(before: KeepSpec, after: KeepSpec, fields: KeepSpecField[]): string[] {
    const names = KEEP_SPEC_FIELD_WORDS.en;
    const out: string[] = [];
    for (const f of fields) {
      if (f === "keeper" || f === "ducter") continue;
      if (f === "said") {
        const secs = changedSections(before.said, after.said);
        if (secs.length) for (const s of secs) out.push(`§ ${s}`);
        else out.push(names.said);
      } else if (!out.includes(names[f])) out.push(names[f]);
    }
    return out;
  }

  /**
   * D919: the fields a new file changes against the file this home applied last,
   * read at its commit and parsed the same way. Undefined when that version can't be read as the
   * blob the binding names (no commit known, a read that fails, a commit that moved past the blob):
   * then the running Auto is the baseline, as before.
   */
  async function fileChangedSince(b: KeepSpecBinding, next: KeepSpec): Promise<Set<KeepSpecField> | undefined> {
    if (!b.commit) return undefined;
    const f = await git.readFile(b.repo, b.path, b.commit).catch(() => undefined);
    if (f?.state !== "ok" || f.sha !== b.sha) return undefined;
    const before = parseAt(b.path, f);
    if (!before.ok) return undefined;
    return new Set(diffKeepSpec(before.spec, next).fields.map((x) => x.field));
  }

  /** D846, D864: what a file says that the Keep doesn't hold itself, kept on its binding as applied. */
  function neoOf(spec: KeepSpec): KeepSpecBinding["neo"] {
    const n = { ...(spec.owner ? { owner: spec.owner } : {}), ...(spec.policy ? { policy: [...spec.policy] } : {}), ...(spec.records ? { records: spec.records } : {}), ...(spec.backup ? { backup: spec.backup } : {}) };
    return Object.keys(n).length ? n : undefined;
  }

  /** D854: a file's check pinned to its script's blob now (what runs until the next Go). */
  async function pinCheck(repo: string, spec: KeepSpec): Promise<KeepSpecBinding["check"] | { error: string }> {
    if (!spec.check) return undefined;
    const blob = await o.read.blob(repo, spec.check.path).catch((err: Error) => ({ state: "error" as const, why: err.message }));
    if (blob.state !== "ok") return { error: `when's check ${spec.check.path} ${blob.state === "gone" ? "isn't in the repository" : `couldn't be read: ${blob.why}`}` };
    return { ...spec.check, blob: blob.sha };
  }

  /** D854: the check's script changed on the default branch while its Auto file didn't: the
   *  new code runs only after the keeper's Go (one ask per blob), like a widening file. */
  async function checkMoved(id: string, b: KeepSpecBinding): Promise<boolean> {
    const c = b.check;
    if (!c) return false;
    const now = await o.read.blob(b.repo, c.path).catch(() => undefined);
    if (stopped || now?.state !== "ok" || now.sha === c.blob || now.sha === c.asked) return false;
    const k = keeps.get(id);
    const spec = keeps.specOf(id);
    if (!k?.spec || !spec.ok) return false;
    askWidening(k, { sha: b.sha, ...(b.commit ? { commit: b.commit } : {}) }, spec.spec, [{ field: "check", move: "widens" }]);
    const cur = keeps.get(id)!.spec!;
    keeps.bind(id, { ...cur, check: { ...c, asked: now.sha } });
    await writeStatus(id);
    return true;
  }

  async function plan(repo: string, path: string, keep?: string) {
    const p = await planOf(repo, path, keep);
    return p.ok ? { ok: true as const, plan: p.plan } : p;
  }

  async function adopt(repo: string, path: string, keep: string | undefined, sha: string) {
    const p = await planOf(repo, path, keep);
    if (!p.ok) return p;
    if (p.plan.sha !== sha) return { ok: false as const, error: "The file changed since it was shown: run apply again to see it." };
    if (p.plan.already) return { ok: true as const, plan: p.plan, ...(p.k.spec?.wait ? { waitsForGo: true as const } : {}) };
    closeAsks(p.k);
    const bound = !p.k.spec || p.k.spec.repo !== p.plan.repo || p.k.spec.path !== p.plan.path;
    if (bound) keeps.fileLine(p.k.keepId, { ...(p.commit ? { commit: shortSha(p.commit) } : {}), bound: { repo: p.plan.repo, path: p.plan.path } });
    const now = keeps.specOf(p.k.keepId);
    if (!now.ok) return now;
    const d = diffKeepSpec(now.spec, p.spec);
    const waitsForGo = d.fields.some((x) => x.move === "widens");
    const r = await applySpec(p.k, waitsForGo ? onlyNarrowing(now.spec, p.spec, d.fields) : p.spec, { repo: p.plan.repo, path: p.plan.path, sha: p.plan.sha, ...(p.commit ? { commit: p.commit } : {}), at: iso(clock.now()) }, !waitsForGo);
    if (!r.ok) return r;
    if (waitsForGo) askWidening(keeps.get(p.k.keepId)!, { sha: p.plan.sha, ...(p.commit ? { commit: p.commit } : {}), ...(p.author ? { author: p.author } : {}) }, p.spec, d.fields);
    o.onChange?.();
    await writeStatus(p.k.keepId);
    return { ok: true as const, plan: p.plan, ...(waitsForGo ? { waitsForGo: true as const } : {}) };
  }

  // ---------- the asks ----------

  const resolve = (decisionId: string) => log.append({ stream: "channel", origin: "system", kind: "decision_resolved", body: { decisionId, option: "hold", by: "ended", settled: true } } as never);
  const openAutoAsk = (pred: (a: AutoAsk) => boolean) => [...autoAsks.entries()].some(([id, a]) => !closedAsks.has(id) && pred(a));

  function closeAsks(k: KeepBody) {
    if (k.spec?.wait) resolve(k.spec.wait.decisionId);
    if (k.spec?.broken?.decisionId) resolve(k.spec.broken.decisionId);
    for (const [id, a] of autoAsks) if (!closedAsks.has(id) && "keepId" in a && a.keepId === k.keepId) resolve(id);
  }

  function ask(k: KeepBody | undefined, kind: "file" | "fileBroken", question: string, go: string, hold: string, auto: AutoAsk, afterGo?: string): string {
    const decisionId = newDecisionId();
    const body = {
      decisionId,
      question,
      goLabel: go,
      holdLabel: hold,
      ...(afterGo ? { afterGo } : {}),
      defaultOption: "hold" as const,
      reversible: false,
      ...(k ? { keep: { id: k.keepId, title: k.title, ask: kind } } : {}),
      auto,
    };
    log.append({ stream: "channel", origin: "system", kind: "decision", body, ...(k?.persona ? { persona: k.persona } : {}) } as never);
    autoAsks.set(decisionId, auto);
    return decisionId;
  }

  /**
   * D891: a file that doesn't read says why in plain words (the parser's own reason,
   * never just a line number). Reading the same commit again can't help, and the next commit is read
   * by itself; so its Go (the person's own tap) opens one task that drafts the fixing pull request
   * for the owner to merge. Ducter's own writer never writes the default branch; the task opens a
   * pull request like any other task, behind this Go. (Without a runner the card only says it.)
   */
  function askBroken(k: KeepBody, b: KeepSpecBinding, sha: string, commit: string | undefined, error: string, line?: number, long?: { n: number; max: number }) {
    closeAsks(k);
    const x = w();
    const why = long ? fill(x.whyLong, { n: String(long.n), max: String(long.max) }) : line ? fill(x.whyLine, { line: String(line), error }) : error;
    const vars = { title: k.title, commit: shortSha(commit) || shortSha(sha), applied: shortSha(b.commit) || shortSha(b.sha), why };
    const fix = o.openTask ? { repo: b.repo, path: b.path, error: long ? fill(W.en.whyLong, { n: String(long.n), max: String(long.max) }) : line ? `line ${line}: ${error}` : error } : undefined;
    const decisionId = ask(k, "fileBroken", fill(x.broken, vars), fix ? x.brokenFixGo : x.brokenGo, x.brokenHold, { kind: "broken", keepId: k.keepId, ...(commit ? { commit } : {}), ...(fix ? { fix } : {}) });
    keeps.bind(k.keepId, { ...b, wait: undefined, readAt: iso(clock.now()), broken: { sha, ...(commit ? { commit } : {}), ...(line ? { line } : {}), error, decisionId, ...(long ? { long } : {}) } });
  }

  /** The owner's Go on a broken file: one task drafts the pull request that makes it read, nothing else. */
  async function draftFix(a: { repo: string; path: string; error: string; title: string; commit?: string; persona?: string }) {
    if (!o.openTask) return;
    const at = a.commit ? ` at ${shortSha(a.commit)}` : "";
    const brief = [
      `The Auto file ${a.path} in ${a.repo} doesn't read${at}: ${a.error}.`,
      `Open one pull request against the default branch that makes it read again, and keep what the Auto does the same.`,
      `If its instructions are too long, move the detail into the policy document the file names (or a new file under policy/ that its policy field then names) and keep a short summary in the file.`,
      `Check that the file reads (ducter auto plan ${a.path}, in a checkout of the branch) before opening the pull request. Never push to the default branch; the owner merges it.`,
    ].join("\n\n");
    await o.openTask({ title: fill(w().fixTitle, { title: a.title }), brief, ...(a.persona ? { persona: a.persona } : {}) });
  }

  // ---------- D946: change this rule, and the rules a live run reads ----------

  /** D957: a repository path, normalized (no ./, no .., no leading /). */
  function normPath(p: string): string {
    const out: string[] = [];
    for (const part of p.replace(/^\/+/, "").split("/")) {
      if (!part || part === ".") continue;
      if (part === "..") out.pop();
      else out.push(part);
    }
    return out.join("/");
  }
  /** D957: a path a rule change might name among linked files (a Markdown file in the repository). */
  function isLinkable(p: string): boolean {
    return /\.md$/i.test(p) && !/^[a-z]+:/i.test(p);
  }
  /** D957: the Markdown files a rule file links to in its repository, as paths from the root. */
  function linksIn(from: string, text: string): string[] {
    const dir = from.includes("/") ? from.slice(0, from.lastIndexOf("/") + 1) : "";
    const out: string[] = [];
    for (const m of text.matchAll(/\]\(([^)\s#]+\.md)(?:#[^)]*)?\)/gi)) {
      const t = m[1]!;
      if (/^[a-z]+:/i.test(t)) continue;
      out.push(normPath(t.startsWith("/") ? t : dir + t));
    }
    return out;
  }

  /** The Auto's own file and the policy documents it names, as paths from the repository's root. */
  function ruleFiles(b: KeepSpecBinding): string[] {
    return [b.path, ...(b.neo?.policy ?? []).flatMap((p) => rulePathCandidates(b.path, p))];
  }

  /** Where a named file may live among the Auto's rule files (its folder first, then the root). */
  function ruleFileOf(b: KeepSpecBinding, named: string): string[] {
    const allowed = ruleFiles(b);
    return rulePathCandidates(b.path, named).filter((p) => allowed.includes(p));
  }

  const proposing = new Set<string>();
  async function proposeRule(keepId: string, c: { file: string; find: string; replace: string; said: string; by?: string; also?: RuleEdit[] }): Promise<{ ok: true; pr: number; url: string; file: string; decisionId: string } | { ok: false; error: string; waitsForWrites?: true; current?: string }> {
    const k = keeps.get(keepId);
    const b = k?.spec;
    if (!k || !b || ended(k)) return { ok: false, error: "This Auto has no rules file in a repository, so there is no pull request to open." };
    const said = c.said.trim();
    if (!said) return { ok: false, error: "A rule change quotes the words it comes from; none were given." };
    if (!c.find || c.find === c.replace) return { ok: false, error: "find is the exact text to replace, and replace must differ from it." };
    // Code guards the blast radius: the Auto's own file, the documents it names, and (D957) the
    // files those link to in its repository, such as the tables it keeps. The owner merges every one.
    const edits = [{ file: c.file, find: c.find, replace: c.replace }, ...(c.also ?? []).slice(0, RULE_ALSO_MAX)];
    for (const e of edits.slice(1)) if (!e.find || e.find === e.replace) return { ok: false, error: `In also (${e.file}): find is the exact text to replace, and replace must differ from it.` };
    if (!ruleFileOf(b, c.file).length && !(c.also?.length || isLinkable(c.file))) return { ok: false, error: `${c.file} isn't this Auto's file (${b.path}) or a document it names${b.neo?.policy?.length ? ` (${b.neo.policy.join(", ")})` : ""}.` };
    if (!coversWrite(b.repo)) {
      askWrites(b.repo);
      return { ok: false, waitsForWrites: true, error: `Ducter may not write to ${b.repo} yet: the user has a card asking for that. Once they allow it, ask again.` };
    }
    const key = `${keepId}\n${edits.map((e) => `${e.file}\n${e.find}\n${e.replace}`).join("\n")}`;
    if (proposing.has(key)) return { ok: false, error: "This same change is being opened already." };
    proposing.add(key);
    try {
      const head = await git.defaultHead(b.repo).catch(() => undefined);
      if (!head) return { ok: false, error: `${b.repo} didn't answer.` };
      // Each edit's file: the rule files first (their folder, then the root), then a file they link to.
      const texts = new Map<string, string>();
      const readAt = async (p: string) => {
        if (texts.has(p)) return texts.get(p);
        const f = await git.readFile(b.repo, p, head.sha).catch(() => undefined);
        if (f?.state === "ok") texts.set(p, f.text);
        return f?.state === "ok" ? f.text : undefined;
      };
      const rules = ruleFiles(b);
      const linked = new Set<string>();
      for (const p of rules) {
        const t = await readAt(p);
        if (t) for (const l of linksIn(p, t)) linked.add(l);
      }
      const order: string[] = [];
      for (const e of edits) {
        const cands = [...ruleFileOf(b, e.file), ...[normPath(e.file), ...rulePathCandidates(b.path, e.file)].filter((x) => linked.has(x))];
        let file: string | undefined;
        for (const p of [...new Set(cands)]) if ((await readAt(p)) !== undefined) {
          file = p;
          break;
        }
        if (!cands.length) return { ok: false, error: `${e.file} isn't this Auto's file (${b.path}), a document it names, or a file they link to.` };
        if (!file) return { ok: false, error: `${e.file} doesn't read at ${b.repo}'s head.` };
        const now = texts.get(file)!;
        const at = now.indexOf(e.find);
        if (at < 0) return { ok: false, error: `The text to replace isn't in ${file} as it stands now: copy it exactly from the file's text below.`, current: now.slice(0, 6000) };
        if (now.indexOf(e.find, at + 1) >= 0) return { ok: false, error: `The text to replace stands more than once in ${file}: give more of it, so it stands once.`, current: now.slice(0, 6000) };
        texts.set(file, now.slice(0, at) + e.replace + now.slice(at + e.find.length));
        if (!order.includes(file)) order.push(file);
        e.file = file;
      }
      if (order.includes(b.path)) {
        const p = parseAt(b.path, { text: texts.get(b.path)! });
        if (!p.ok) return { ok: false, error: `With this change ${b.path} wouldn't read: ${p.error}` };
      }
      const file = edits[0]!.file;
      const writes = order.map((p) => ({ path: p, text: texts.get(p)! }));
      const x = w();
      const me = runsOnOf(await meNow());
      const by = c.by?.trim() || x.ruleYou;
      const quoted = said.split("\n").map((l) => `> ${l}`).join("\n");
      const words = { title: fill(x.rulePrTitle, { title: k.title, file }), body: fill(x.rulePrBody, { by: lang().startsWith("zh") && /^[\x21-\x7e]/.test(by) ? `${by} ` : by, said: quoted, keeper: me || "this home" }) };
      const stem = autoStem(b.path);
      let out: { pr: number; head: string } | { error: string } | undefined;
      for (let n = 1; n <= 10 && !out; n++) {
        const r = await git.writePending(b.repo, writes, `${stem}-rule${n > 1 ? `-${n}` : ""}`, undefined, words);
        if ("foreign" in r) continue;
        out = r;
      }
      if (!out) return { ok: false, error: "Every rule branch Ducter would use already has someone else's work on it." };
      if ("error" in out) {
        writeFailed(b.repo, k, out.error);
        return { ok: false, error: out.error };
      }
      writeWent(b.repo);
      const url = `https://github.com/${b.repo}/pull/${out.pr}`;
      const decisionId = newDecisionId();
      const auto: AutoAsk = { kind: "rule", ruleOf: keepId, repo: b.repo, pr: out.pr };
      log.append({
        stream: "channel",
        origin: "system",
        kind: "decision",
        ...(k.persona ? { persona: k.persona } : {}),
        body: {
          decisionId,
          question: fill(x.ruleAsk, { title: k.title, pr: String(out.pr), file }),
          goLabel: x.ruleGo,
          holdLabel: x.ruleHold,
          defaultOption: "hold",
          reversible: false,
          keep: { id: keepId, title: k.title, ask: "file" },
          auto,
          rulePr: { repo: b.repo, file, find: c.find, replace: c.replace, said, by, pr: out.pr, url, title: k.title, ...(edits.length > 1 ? { also: edits.slice(1) } : {}) },
        },
      } as never);
      autoAsks.set(decisionId, auto);
      return { ok: true, pr: out.pr, url, file, decisionId };
    } finally {
      proposing.delete(key);
    }
  }

  /** D946: a rule pull request merged or closed on GitHub: its card settles (no answer is asked of anyone). */
  async function settleRulePrs(keepId: string) {
    for (const [id, a] of autoAsks) {
      if (a.kind !== "rule" || a.ruleOf !== keepId || closedAsks.has(id)) continue;
      const pr = await git.prState(a.repo, a.pr).catch(() => undefined);
      if (pr && pr.state !== "open") resolve(id);
    }
  }

  /**
   * D946 phase 4: the policy documents the applied file names, each a cheap blob look: a new blob
   * tells its live runs to read again (the first look only records it). A document that doesn't read
   * is left as it was: the Ready check and the run say that one.
   */
  async function policyMoved(id: string, b: KeepSpecBinding, fileSame = false) {
    const docs = (b.neo?.policy ?? []).map((p) => rulePathCandidates(b.path, p));
    if (!docs.length) return;
    const seen: Record<string, string> = { ...(b.policyBlobs ?? {}) };
    const moved: string[] = [];
    for (const cands of docs) {
      for (const path of cands) {
        const blob = await blobAuto(b.repo, path).catch(() => undefined);
        if (blob?.state !== "ok") continue;
        if (seen[path] && seen[path] !== blob.sha) moved.push(path);
        seen[path] = blob.sha;
        break;
      }
    }
    // D1020: the Auto's file unchanged and its documents not as they were when its commit was set,
    // the commit its runs read and start the gate at is the default branch's head (where those
    // documents were read), never the file's old commit: that names rules no longer in force.
    // A binding from before D1020 has no record of them: its first look sets it once.
    const docsAhead = fileSame && !b.wait && JSON.stringify(seen) !== JSON.stringify(b.commitDocs ?? {});
    if (!docsAhead && JSON.stringify(seen) === JSON.stringify(b.policyBlobs ?? {})) return;
    const head = docsAhead ? await git.defaultHead(b.repo).then((h) => h.sha, () => undefined) : undefined;
    const cur = keeps.get(id);
    if (cur?.spec) keeps.bind(id, { ...cur.spec, policyBlobs: seen, ...(head ? { commit: head, commitDocs: seen } : {}) });
    if (moved.length) {
      const last = head ? { commit: head } : await git.lastCommit(b.repo, moved[0]!).catch(() => ({}) as { commit?: string });
      o.onRulesChanged?.(id, { ...(last.commit ? { commit: last.commit } : {}), what: moved });
    }
  }

  function askWidening(k: KeepBody, f: { sha: string; commit?: string; author?: string }, spec: KeepSpec, fields: KeepSpecDiff["fields"]) {
    const widens = fields.filter((x) => x.move === "widens");
    if (!widens.length || !k.spec) return;
    closeAsks(k);
    const x = w();
    const names = [...new Set(widens.map((y) => x.field[y.field]))].join(x.sep);
    const vars = { title: k.title, commit: shortSha(f.commit) || shortSha(f.sha), fields: names, author: f.author ?? "" };
    const decisionId = ask(k, "file", fill(f.author ? x.widenBy : x.widen, vars), x.widenGo, x.widenHold, { kind: "widen", keepId: k.keepId, ...(f.commit ? { commit: f.commit } : {}) }, yesGoes(spec) ? x.yesRecorded : undefined);
    keeps.bind(k.keepId, {
      ...k.spec,
      broken: undefined,
      declined: undefined,
      readAt: iso(clock.now()),
      wait: { sha: f.sha, ...(f.commit ? { commit: f.commit } : {}), ...(f.author ? { author: f.author } : {}), decisionId, spec },
    });
  }

  function askGone(k: KeepBody, b: KeepSpecBinding, commit: string | undefined) {
    if (openAutoAsk((a) => a.kind === "gone" && a.keepId === k.keepId)) return;
    const x = w();
    const c = shortSha(commit) || shortSha(b.sha);
    ask(k, "file", fill(x.goneAsk, { title: k.title, commit: c }), x.goneGo, x.goneHold, { kind: "gone", keepId: k.keepId, ...(commit ? { commit } : {}) });
  }

  function askRepo(k: KeepBody, repo: string) {
    if (openAutoAsk((a) => a.kind === "repo" && a.keepId === k.keepId)) return;
    const x = w();
    ask(k, "file", fill(x.repoAsk, { repo, title: k.title }), x.repoGo, x.repoHold, { kind: "repo", keepId: k.keepId, repo });
  }

  function askRenamed(k: KeepBody, old: string, home: string) {
    if (openAutoAsk((a) => a.kind === "renamed" && a.keepId === k.keepId)) return;
    const x = w();
    ask(k, "file", fill(x.renamedAsk, { title: k.title, old, home }), x.renamedGo, x.renamedHold, { kind: "renamed", keepId: k.keepId, old, home });
  }

  /** D831 §4.6: one standing go per repository before Ducter writes anything to it. */
  function askWrites(repo: string) {
    if (o.standing?.covers("auto_write", { taskId: "", repo })) return;
    if (o.standing && !o.standing.once(`auto_write:${repo}`)) return;
    if (openAutoAsk((a) => a.kind === "writes" && a.repo === repo)) return;
    const x = w();
    const home = homeSlug(o.home()) || "home";
    ask(undefined, "file", fill(x.writesAsk, { home, repo }), x.writesGo, x.writesHold, { kind: "writes", repo });
  }

  const coversWrite = (repo: string) => !!o.standing?.covers("auto_write", { taskId: "", repo });

  // ---------- D891: a write that didn't go ----------

  /** Writes to one repository that failed in a row, since the last one that went. */
  const writeFails = new Map<string, { n: number; error: string; told: boolean }>();

  function writeWent(repo: string) {
    writeFails.delete(repo.toLowerCase());
  }

  /** Tried again by itself; after AUTO_WRITE_TELL_AFTER failures in a row the person hears it once. */
  function writeFailed(repo: string, k: KeepBody, error: string) {
    const key = repo.toLowerCase();
    const f = writeFails.get(key) ?? { n: 0, error, told: false };
    f.n++;
    f.error = error;
    writeFails.set(key, f);
    if (f.told || f.n < AUTO_WRITE_TELL_AFTER) return;
    f.told = true;
    if (openAutoAsk((a) => a.kind === "writeFailed" && a.repo.toLowerCase() === key)) return;
    const x = w();
    ask(undefined, "file", fill(x.writeFailAsk, { repo, title: k.title, error: error.replace(/^refused: /, "") }), x.writeFailGo, x.writeFailHold, { kind: "writeFailed", repo });
  }

  /** A pull request that didn't go out is tried again in a while (its fields still wait in pending). */
  function retryPending(id: string) {
    clearPrTimer(id);
    prTimers.set(
      id,
      clock.setTimeout(() => {
        prTimers.delete(id);
        void flushPending(id).catch(() => undefined);
      }, AUTO_WRITE_RETRY_MS),
    );
  }

  /** Everything this home owes one repository, written now (the person's Go). */
  async function writeNow(repo: string) {
    for (const x of keeps.all()) if (x.spec?.repo === repo && (x.spec.pending?.state === "none" || x.spec.pending?.state === "open") && !ended(x)) await flushPending(x.keepId);
    for (const x of keeps.all()) if (x.spec?.repo === repo) await writeStatus(x.keepId);
  }

  // ---------- statuses ----------

  function statusOf(s: AutoStanding, me: Me, b: KeepSpecBinding): { state: string; description: string } | undefined {
    const x = w().status;
    const keeper = runsOnOf(me);
    const commit = shortSha(b.commit ?? b.sha);
    const head = `ducter ${keeper}: `;
    const status = (state: string, words: string) => ({ state, description: `${head}${words}` });
    switch (s.kind) {
      case "asWritten":
        return status("success", fill(x.success, { keeper }));
      case "changedHere":
      case "keptAfterClose":
      case "bothChanged":
      case "foreign":
        return s.pr ? status("pending", fill(x.changed, { keeper, n: String(s.pr) })) : undefined;
      case "fileNewer":
        if (s.waits === "go") return status("pending", fill(x.waiting, { login: me.login ?? keeper }));
        if (s.waits === "notNow") return status("pending", fill(x.notNow, { login: me.login ?? keeper, commit }));
        return undefined;
      case "unreadable":
        return status("failure", fill(x.unreadable, { why: s.long ? fill(w().whyLong, { n: String(s.long.n), max: String(s.long.max) }) : s.line ? fill(w().whyLine, { line: String(s.line), error: s.error }) : s.error || "?", commit }));
      case "paused": {
        const why = s.why === "fileDeleted" ? x.whyFile : s.why === "repoUnread" ? x.whyRepo : s.why === "renamedHome" ? x.whyHome : x.whyPerson;
        return status("error", fill(x.paused, { why }));
      }
      case "moving":
        return status("pending", fill(x.moving, { new: s.to }));
      case "ended":
        return status("error", fill(x.ended, {}));
      default:
        return undefined;
    }
  }

  async function writeStatus(id: string, forceStanding?: AutoStanding) {
    const k = keeps.get(id);
    const b = k?.spec;
    if (!k || !b || stopped) return;
    const me = await meNow();
    if (!me.login) return; // signed out: nothing is written, D829
    if (!coversWrite(b.repo)) return;
    const standing = forceStanding ?? (ended(k) ? { kind: "ended" as const } : standingOf(b));
    const st = statusOf(standing, me, b);
    if (!st) return;
    if (st.state === "success" && !(await git.hasCodeowners(b.repo, b.path).catch(() => false))) st.description += "; no CODEOWNERS line";
    const sha = b.commit ?? b.sha;
    if (!sha) return;
    if (b.status && b.status.sha === sha && b.status.state === st.state && b.status.description === st.description) return;
    // D891: a status that didn't reach GitHub is never recorded as written; the
    // next look (every 10 minutes, and each wake) writes it again.
    const r = await git.setStatus(b.repo, sha, autoContext(autoStem(b.path)), st.state, st.description, specUrl({ repo: b.repo, path: b.path, commit: sha })).catch((err: Error) => ({ ok: false as const, error: err.message }));
    if (!r?.ok) return writeFailed(b.repo, k, r?.error ?? "gh didn't answer");
    writeWent(b.repo);
    const cur = keeps.get(id);
    if (cur?.spec) keeps.bind(id, { ...cur.spec, status: { sha, state: st.state, description: st.description } });
  }

  // ---------- the pending pull request ----------

  function clearPrTimer(id: string) {
    const h = prTimers.get(id);
    if (h !== undefined) clock.clearTimeout(h);
    prTimers.delete(id);
  }

  /** D831 §4.2: a change made in Ducter waits two minutes (a newer change restarts it), then goes out once. */
  function schedule(id: string) {
    const p = keeps.get(id)?.spec?.pending;
    if (!p || p.state === "foreign" || p.state === "kept") return;
    clearPrTimer(id);
    const at = Date.parse(p.at) || clock.now();
    const wait = Math.max(0, at + AUTO_PR_WINDOW_MS - clock.now());
    prTimers.set(
      id,
      clock.setTimeout(() => {
        prTimers.delete(id);
        void flushPending(id).catch(() => undefined);
      }, wait),
    );
  }

  async function flushPending(id: string) {
    const k = keeps.get(id);
    if (!k?.spec?.pending || stopped) return;
    const b = k.spec;
    const p = b.pending!;
    if (p.state === "foreign" || p.state === "kept" || !p.fields.length) return;
    if (!coversWrite(b.repo)) {
      askWrites(b.repo);
      if (keeps.get(id)?.spec?.pending?.state !== "none") keeps.bind(id, { ...b, pending: { ...p, state: "none" } });
      return;
    }
    const head = await git.defaultHead(b.repo).catch(() => undefined);
    if (!head) return;
    const f = await readAuto(b.repo, b.path, head.branch);
    if (f.state !== "ok") {
      if (f.state === "gone") return;
      return;
    }
    const fileSpec = parseAt(b.path, f);
    if (!fileSpec.ok) return;
    const now = keeps.specOf(id);
    if (!now.ok) return;
    const live = now.spec;
    const liveChanges = fieldChanges(fileSpec.spec, live).filter((c) => p.fields.includes(c.field));
    if (!liveChanges.length) {
      // The file already says what runs: there is nothing to carry.
      if (p.pr) await git.closePr(b.repo, p.pr, fill(w().carriedBy, { n: "—" })).catch(() => undefined);
      const cur = keeps.get(id);
      if (cur?.spec) keeps.bind(id, { ...cur.spec, pending: undefined, prBase: undefined });
      await writeStatus(id);
      return;
    }
    const writes: { path: string; text: string }[] = [];
    const text = patchSpecText(f.text, live, p.fields);
    if (!parseKeepSpec(text).ok) return;
    writes.push({ path: b.path, text });
    const baseStem = autoStem(b.path);
    let n = branchN.get(id) ?? (p.branch.match(/-(\d+)$/)?.[1] ? Number(p.branch.match(/-(\d+)$/)![1]) : 1);
    const wordsForPr = prWords(w() as typeof W.zh, runsOnOf(await meNow()), live.title, liveChanges);
    let out: { pr: number; head: string } | { foreign: number } | { error: string } | undefined;
    for (let tries = 0; tries < 10; tries++) {
      const stem = n <= 1 ? baseStem : `${baseStem}-${n}`;
      const prev = n <= 1 && p.pr ? { ...(p.pr ? { pr: p.pr } : {}), ...(p.head ? { head: p.head } : {}) } : undefined;
      const r = await git.writePending(b.repo, writes, stem, prev, wordsForPr);
      if ("foreign" in r) {
        n++;
        continue;
      }
      out = r;
      if ("error" in r) {
        // D891: what Ducter changed keeps waiting to go out, and is tried again.
        writeFailed(b.repo, k, r.error);
        retryPending(id);
      }
      if ("pr" in r) {
        writeWent(b.repo);
        branchN.set(id, n);
        const cur = keeps.get(id);
        if (cur?.spec) keeps.bind(id, { ...cur.spec, pending: { ...p, pr: r.pr, head: r.head, branch: autoBranch(stem), state: "open" }, prBase: fileSpec.spec });
        await writeStatus(id);
      }
      break;
    }
    if (out && "foreign" in out) {
      const cur = keeps.get(id);
      if (cur?.spec) keeps.bind(id, { ...cur.spec, pending: { ...p, ...(out.foreign ? { pr: out.foreign } : {}), state: "foreign" } });
      await writeStatus(id);
    }
  }

  // ---------- what a deleted or closed turn means ----------

  async function pauseFile(k: KeepBody, b: KeepSpecBinding, commit: string | undefined) {
    closeAsks(k);
    await keeps.act(k.keepId, { action: "pause" });
    const cur = keeps.get(k.keepId);
    if (!cur?.spec) return;
    keeps.bind(k.keepId, { ...cur.spec, pausedBy: "file", moving: undefined, ...(commit ? { commit } : {}), readAt: iso(clock.now()) });
    keeps.fileLine(k.keepId, { ...(commit ? { commit: shortSha(commit) } : {}), note: fill(w().goneLine, { commit: shortSha(commit) || shortSha(b.sha) }) });
    askGone(k, cur.spec, commit);
    await writeStatus(k.keepId);
  }

  async function stopMoved(k: KeepBody, b: KeepSpecBinding, to: string, commit: string | undefined) {
    const next = w();
    const c = shortSha(commit) || shortSha(b.sha);
    closeAsks(k);
    await writeStatus(k.keepId, { kind: "ended" });
    await keeps.act(k.keepId, { action: "stop" });
    keeps.fileLine(k.keepId, { ...(commit ? { commit: c } : {}), note: fill(next.movedAway, { title: k.title, keeper: to, commit: c }) });
  }

  /** A closed pull request: what narrows applies with one line; what widens is one ask, held by default. */
  async function closedPending(k: KeepBody, b: KeepSpecBinding) {
    const p = b.pending!;
    const now = keeps.specOf(k.keepId);
    if (!now.ok) return;
    const f = await readAuto(b.repo, b.path);
    if (f.state !== "ok") return;
    const parsed = parseAt(b.path, f);
    if (!parsed.ok) return;
    const live = now.spec;
    const file = parsed.spec;
    const changes = fieldChanges(live, parsed.spec).filter((c) => p.fields.includes(c.field));
    const narrow = changes.filter((c) => c.move === "narrows" || c.move === "moves" || c.move === "neither");
    const widen = changes.filter((c) => c.move === "widens");
    const other = changes.filter((c) => c.move === "cant");
    let cur = keeps.get(k.keepId)!;
    // A field that can't change by file stops here: it stays as the person had it.
    const applyNarrow = narrow.map((c) => c.field);
    if (applyNarrow.length) {
      const want = specWith(live, file, applyNarrow);
      const r = await applySpec(cur, want, { ...cur.spec!, sha: f.sha, ...(f.commit ? { commit: f.commit } : {}) }, !widen.length && !other.length);
      if (r.ok) {
        const summary = narrow.map((c) => changeWords(w() as typeof W.zh, c)).join(w().sep);
        keeps.fileLine(k.keepId, { ...(f.commit ? { commit: shortSha(f.commit) } : {}), note: fill(w().closedBack, { pr: String(p.pr ?? "?"), changes: summary }) });
      }
    }
    cur = keeps.get(k.keepId)!;
    if (widen.length || other.length) {
      const x = w();
      const question = fill(x.closedAsk, { pr: String(p.pr ?? "?"), fields: widen.map((c) => x.field[c.field]).join(x.sep) || other.map((c) => x.field[c.field]).join(x.sep) });
      // The pending stays (state kept until the person answers): the ask's Go applies exactly its fields.
      const decisionId = ask(cur, "file", question, x.closedGo, x.closedHold, { kind: "closed", keepId: k.keepId, pr: p.pr ?? 0, sha: f.sha, fields: [...widen, ...other].map((c) => c.field), spec: file }, yesGoes(file) ? x.yesRecorded : undefined);
      keeps.bind(k.keepId, {
        ...cur.spec!,
        pending: { ...p, state: "kept", fields: p.fields },
        wait: { sha: f.sha, ...(f.commit ? { commit: f.commit } : {}), decisionId, spec: file },
        declined: undefined,
      });
    } else {
      keeps.bind(k.keepId, { ...cur.spec!, pending: undefined, prBase: undefined, ...(f.commit ? { commit: f.commit } : {}), ...(f.sha ? { sha: f.sha } : {}) });
    }
    await writeStatus(k.keepId);
  }

  // The keeper's answer: Go on a widening applies the file it named; Go on a broken file reads it again;
  // the Auto asks carry what their Go means.
  const unsub = log.subscribe((e) => {
    if (e.kind === "decision") {
      const b = e.body as Bodies["decision"] & { auto?: AutoAsk };
      if (b.auto) autoAsks.set(b.decisionId, b.auto);
      return;
    }
    if (e.kind !== "decision_resolved") return;
    const r = e.body as Bodies["decision_resolved"];
    closedAsks.add(r.decisionId);
    const k = keeps.all().find((x) => x.spec?.wait?.decisionId === r.decisionId || x.spec?.broken?.decisionId === r.decisionId);
    // A closed pull request's ask carries its own Go (only its fields, and pending settles); the
    // other file asks go through the binding's wait or broken.
    if (k?.spec && r.by !== "ended" && autoAsks.get(r.decisionId)?.kind !== "closed") {
      const b = k.spec;
      queueMicrotask(async () => {
        if (b.wait?.decisionId === r.decisionId) {
          if (r.option === "go" && r.by === "user") {
            const res = await applySpec(k, b.wait.spec, { repo: b.repo, path: b.path, sha: b.wait.sha, ...(b.wait.commit ? { commit: b.wait.commit } : {}) });
            if (!res.ok) askBroken(keeps.get(k.keepId)!, keeps.get(k.keepId)!.spec!, b.wait.sha, b.wait.commit, res.error);
          } else keeps.bind(k.keepId, { ...b, wait: undefined, declined: b.wait.sha });
          o.onChange?.();
        } else if (b.broken?.decisionId === r.decisionId) {
          keeps.bind(k.keepId, { ...b, broken: { ...b.broken, decisionId: undefined } });
          // The same commit reads the same: its next commit is read by itself. Go drafts the fix
          // when the card offered it; an older card's 再读一次 / Read it again reads once more.
          const a = autoAsks.get(r.decisionId);
          if (r.option === "go" && r.by === "user" && a?.kind === "broken" && a.fix) {
            await draftFix({ ...a.fix, title: k.title, ...(b.broken.commit ? { commit: b.broken.commit } : {}), ...(k.persona ? { persona: k.persona } : {}) }).catch(() => undefined);
          } else if (r.option === "go" && a?.kind === "gone") await reconcile(k.keepId, true);
          o.onChange?.();
        }
      });
      return;
    }
    const a = autoAsks.get(r.decisionId);
    if (!a) return;
    if (r.by === "ended") return;
    queueMicrotask(async () => {
      try {
        if (a.kind === "writes" && r.option === "go" && r.by === "user") {
          o.standing?.tap("auto_write", [a.repo], iso(clock.now()), w().writesGo);
          await writeNow(a.repo);
        } else if (a.kind === "writeFailed" && r.option === "go" && r.by === "user") {
          writeFails.delete(a.repo.toLowerCase());
          await writeNow(a.repo);
        } else if ((a.kind === "gone" || a.kind === "repo") && r.option === "go" && r.by === "user") {
          await keeps.act(a.keepId, { action: "stop" });
          await writeStatus(a.keepId, { kind: "ended" });
        } else if (a.kind === "closed") {
          const cur = keeps.get(a.keepId);
          if (!cur?.spec) return;
          if (r.option === "go" && r.by === "user") {
            const now = keeps.specOf(a.keepId);
            if (!now.ok) return;
            const res = await applySpec(cur, specWith(now.spec, a.spec, a.fields), { ...cur.spec, sha: a.sha });
            if (!res.ok) askBroken(keeps.get(a.keepId)!, keeps.get(a.keepId)!.spec!, a.sha, cur.spec.commit, res.error);
            else keeps.bind(a.keepId, { ...keeps.get(a.keepId)!.spec!, pending: undefined, prBase: undefined, wait: undefined });
          } else {
            keeps.bind(a.keepId, { ...cur.spec, pending: { ...cur.spec.pending!, state: "kept", ...(a.pr ? { pr: a.pr } : {}) }, wait: undefined, declined: a.sha });
          }
          await writeStatus(a.keepId);
        } else if (a.kind === "new" && r.option === "go" && r.by === "user") {
          await startFromFile(a);
        } else if (a.kind === "rule" && r.option === "hold" && r.by === "user") {
          // D946: 关掉这个 PR / Close this pull request: the owner's own tap closes it; the rule stays.
          await git.closePr(a.repo, a.pr, w().rulePrClosed);
        }
        o.onChange?.();
      } catch {
        // a failed answer changes nothing; the ask stays in the Log as answered
      }
    });
  });

  async function startFromFile(a: Extract<AutoAsk, { kind: "new" }>) {
    if (a.takeover) {
      await adopt(a.repo, a.path, a.takeover, a.sha);
      return;
    }
    const spec = a.spec;
    // D831 brief f: a `task: one` is one long task whose rounds wake on its `when` (the full
    // schedule, or a plain rhythm as before); each-wake and each-item go through keeps.make.
    let keepId: string | undefined;
    if (spec.run === "same") {
      if (!o.startRounds) return;
      const at = spec.at ? triggerOfWhen(spec.at) : undefined;
      const everyMs = !at && spec.every !== undefined ? spec.every * 60_000 : undefined;
      const made = at
        ? await o.startRounds({ title: spec.title, brief: spec.said, at, atWords: describeTrigger(at, lang()) })
        : everyMs !== undefined
          ? await o.startRounds({ title: spec.title, brief: spec.said, everyMs })
          : undefined;
      if (!made?.ok) return;
      keepId = made.keepId;
    } else {
      const at = spec.at ? triggerOfWhen(spec.at) : undefined;
      // A task in rounds starts from a task; a file starts a routine or a helper, and not a watch.
      // D892: an inbox with its own `when` is one Auto with two wakes.
      const wake = spec.address && spec.run === "perItem" ? { address: true as const, ...(at ? { at } : {}) } : spec.run === "fresh" && at ? { at } : undefined;
      if (!wake) return; // a watch can't be made from a file
      // A new `inbox` is its name in Bridge from the start, so the Auto keeps the file's title (D887).
      const inbox = spec.run === "perItem" && spec.address && spec.address !== spec.title && /^[a-z0-9][a-z0-9-]{0,47}$/.test(spec.address) ? spec.address : undefined;
      const r = await keeps.make({ title: spec.title, said: spec.said, brief: spec.said, wake, ...(inbox ? { inbox } : {}), ...(spec.until ? { until: spec.until } : {}), ...(spec.speaks ? { speaks: spec.speaks } : {}), ...(spec.limits ? { limits: spec.limits } : {}) });
      if (!r.ok) return;
      keepId = r.keep.keepId;
    }
    const now = keeps.specOf(keepId);
    if (now.ok) {
      const d = diffKeepSpec(now.spec, spec);
      const change = { ...d.change };
      delete (change as { keeper?: string }).keeper;
      // The loop was made with the file's `when` already: nothing to re-apply for it.
      delete (change as { at?: unknown }).at;
      delete (change as { everyMinutes?: number }).everyMinutes;
      if (Object.keys(change).length) await keeps.change(keepId, change, { by: "file" });
    }
    const cur = keeps.get(keepId)!;
    const check = await pinCheck(a.repo, spec);
    keeps.bind(keepId, {
      ...(cur.spec ?? {}),
      // A check whose script can't be read stays unpinned: its wakes don't run until it reads (fail closed).
      ...(spec.check ? { check: check && !("error" in check) ? check : { ...spec.check } } : {}),
      repo: a.repo,
      path: a.path,
      sha: a.sha,
      ...(a.commit ? { commit: a.commit } : {}),
      at: iso(clock.now()),
      readAt: iso(clock.now()),
      keeper: spec.keeper,
      version: spec.version ?? "auto/1",
      ...(spec.needs ? { needs: spec.needs } : {}),
      neo: neoOf(spec),
      // D939 (A): the Start is the owner's Go on the whole file, its pushes too.
      ...(spec.push?.length ? { push: [...spec.push] } : {}),
    });
    // D950: the Start is the owner's yes to this version: the gate's pin too.
    await recordYes(keepId, spec, a);
    await writeStatus(keepId);
  }

  // ---------- one look ----------

  async function reconcile(id: string, again = false): Promise<Reconciled> {
    const k0 = keeps.get(id);
    if (!k0?.spec || ended(k0)) return "unbound";
    if (busy.has(id)) return "same";
    busy.add(id);
    try {
      let b = k0.spec;
      const me = await meNow();
      // 1. Ducter's own pull request, when one is open.
      if (b.pending?.pr) {
        const pr = await git.prState(b.repo, b.pending.pr).catch(() => undefined);
        if (stopped) return "same";
        if (pr?.state === "merged") {
          b = { ...b, pending: undefined, prBase: undefined };
          keeps.bind(id, b);
        } else if (pr?.state === "closed" && b.pending.state !== "kept") {
          await closedPending(k0, b);
          if (stopped) return "same";
          b = keeps.get(id)!.spec!;
          // What the close left waits for a person's answer: do not walk past it into the file.
          if (b.wait) return "asked";
        } else if (pr && b.pending.head && pr.head && pr.head !== b.pending.head && b.pending.state !== "foreign") {
          b = { ...b, pending: { ...b.pending, state: "foreign" } };
          keeps.bind(id, b);
          await writeStatus(id);
        }
      }
      // 2. What the file says now.
      const blob = await blobAuto(b.repo, b.path);
      if (stopped) return "same";
      if (blob.state === "error") {
        if (!(await signedIn())) return "unread"; // signed out: nothing changes (D829)
        if (!b.unreadSince) {
          b = { ...b, unreadSince: iso(clock.now()) };
          keeps.bind(id, b);
        } else if (clock.now() - Date.parse(b.unreadSince) >= AUTO_UNREAD_PAUSE_MS && b.pausedBy !== "repo") {
          closeAsks(keeps.get(id)!);
          await keeps.act(id, { action: "pause" });
          const cur = keeps.get(id)!;
          if (cur.spec) {
            keeps.bind(id, { ...cur.spec, pausedBy: "repo" });
            askRepo(cur, cur.spec.repo);
            await writeStatus(id);
          }
        }
        return "unread";
      }
      if (blob.state === "gone") {
        const k = keeps.get(id)!;
        if (k.spec?.pausedBy === "file") {
          await writeStatus(id);
          return "same";
        }
        await pauseFile(k, k.spec!, blob.commit);
        return "paused";
      }
      // A file that reads again clears the unread clock, and a restore resumes what only the file paused.
      if (b.unreadSince) {
        b = { ...b, unreadSince: undefined };
        keeps.bind(id, b);
      }
      if (b.pausedBy === "file" || b.pausedBy === "repo") {
        const r = await keeps.act(id, { action: "resume" }, false);
        if (!r.ok) return "same";
        const cur = keeps.get(id)!;
        if (cur.spec) {
          b = { ...cur.spec, pausedBy: undefined, unreadSince: undefined };
          keeps.bind(id, b);
          closeAsks(cur);
        }
      }
      // D946: its rule pull requests that merged or closed settle their cards; a policy document it
      // names that changed tells its live runs (phase 4).
      await settleRulePrs(id).catch(() => undefined);
      if (!b.moving && !b.pausedBy) {
        await policyMoved(id, b, blob.sha === b.sha).catch(() => undefined);
        b = keeps.get(id)?.spec ?? b;
      }
      // A file already seen: nothing new to read. A moving copy (it watches for the new keeper's
      // status), a renamed one, and a binding whose keeper no longer names this home read it whole.
      if (!b.moving && b.pausedBy !== "home" && (!me.login || bindingMine(b, me))) {
        const seen = blob.sha === b.sha ? (b.wait?.sha === blob.sha ? "waiting" : "same") : blob.sha === b.wait?.sha ? "waiting" : blob.sha === b.declined ? "same" : blob.sha === b.broken?.sha && !again ? "broken" : undefined;
        if (seen === "same" && b.check && !b.wait && (await checkMoved(id, b))) return "asked";
        if (seen === "same" && !b.placed && !placeRead.has(id) && keeps.get(id)?.from.kind === "helper") await placeFromFile(id, b);
        if (seen) {
          await writeStatus(id);
          return seen;
        }
      }
      const f = await readAuto(b.repo, b.path);
      const k = keeps.get(id)!;
      if (!k.spec || ended(k)) return "unbound";
      if (f.state === "error") return "unread";
      if (f.state === "gone") {
        if (k.spec.pausedBy === "file") {
          await writeStatus(id);
          return "same";
        }
        await pauseFile(k, k.spec, f.commit);
        return "paused";
      }
      const p = parseAt(b.path, f);
      if (!p.ok) {
        askBroken(k, k.spec, f.sha, f.commit, p.error, p.line, p.long);
        await writeStatus(id);
        return "broken";
      }
      // 3. The keeper is enforced (design/auto.md §6.2). A bare login with more than one
      // Ducter known names nobody: no verdict on which home runs it.
      const owner = mineState(p.spec, me);
      if (owner === "ambiguous") return "same";
      if (owner !== "mine") {
        if (!me.login) return "same"; // signed out: never a verdict on a file
        const kp = keeperOf(p.spec);
        const old = bindingHome(k.spec);
        const renamed = !!kp.home && !!old && !!kp.login && !!me.login && kp.login.toLowerCase() === me.login.toLowerCase() && old.toLowerCase() === kp.home.toLowerCase() && kp.home.toLowerCase() !== me.home.toLowerCase();
        if (renamed) {
          closeAsks(k);
          await keeps.act(id, { action: "pause" });
          const cur = keeps.get(id)!;
          if (cur.spec) {
            keeps.bind(id, { ...cur.spec, pausedBy: "home", moving: undefined, ...(f.commit ? { commit: f.commit } : {}), readAt: iso(clock.now()) });
            askRenamed(cur, kp.home!, me.home);
            await writeStatus(id);
          }
          return "paused";
        }
        // Moved to another keeper: keep running here until its success status exists, then end this copy.
        const to = p.spec.keeper ?? "";
        if (k.spec.moving !== to || k.spec.commit !== f.commit) keeps.bind(id, { ...k.spec, moving: to, ...(f.commit ? { commit: f.commit } : {}), readAt: iso(clock.now()) });
        const statuses = f.commit ? await git.statuses(b.repo, f.commit).catch(() => []) : [];
        // D831 (brief e §4): a Ducter keeper's status is its own; another runtime's says
        // "<runtime> <rest>:" and Ducter takes its word for it.
        const prefix = kp.runtime === "ducter" ? `ducter ${to}:` : `${kp.runtime} ${kp.rest}:`;
        const success = statuses.some((s) => s.context === autoContext(autoStem(b.path)) && s.state === "success" && (s.description ?? "").startsWith(prefix) && (kp.runtime !== "ducter" || !kp.login || s.creator.toLowerCase() === kp.login.toLowerCase()));
        if (success) {
          await stopMoved(k, keeps.get(id)!.spec!, to, f.commit);
          return "moved";
        }
        await writeStatus(id);
        return "moving";
      }
      // It names this computer again: a moved-away or renamed copy keeps its own rules.
      if (k.spec.moving || k.spec.pausedBy === "home") {
        const back = k.spec.pausedBy === "home" ? await keeps.act(id, { action: "resume" }, false) : undefined;
        keeps.bind(id, { ...k.spec, moving: undefined, pausedBy: back?.held ? "home" : undefined, ...(f.commit ? { commit: f.commit } : {}) });
        closeAsks(keeps.get(id)!);
      }
      const now = keeps.specOf(id);
      if (!now.ok) {
        askBroken(k, k.spec, f.sha, f.commit, now.error);
        await writeStatus(id);
        return "broken";
      }
      // 4. Held fields: what the keeper changed in Ducter and its pull request still carries.
      const bNow = keeps.get(id)!.spec!;
      const held = bNow.pending && (bNow.pending.state === "open" || bNow.pending.state === "none" || bNow.pending.state === "kept") ? bNow.pending.fields : [];
      // Everything Ducter's pull request held is already in the file: close it as carried by this merge.
      if (bNow.pending && held.length && held.every((field) => !differs(p.spec, now.spec, field))) {
        const n = f.commit ? await git.commitPulls(b.repo, f.commit).catch(() => undefined) : undefined;
        if (bNow.pending.pr) await git.closePr(b.repo, bNow.pending.pr, fill(w().carriedBy, { n: n ? String(n) : shortSha(f.commit) })).catch(() => undefined);
        keeps.bind(id, { ...bNow, pending: undefined, prBase: undefined });
        closeAsks(keeps.get(id)!);
      }
      const b2 = keeps.get(id)!.spec!;
      const heldFields = b2.pending && (b2.pending.state === "open" || b2.pending.state === "none") ? b2.pending.fields : [];
      const held2 = specWith(p.spec, now.spec, heldFields);
      // D919: a widening is asked only for a field the file itself changed since
      // the version this home applied (that version parsed, field by field). A field the running
      // Auto has narrower than the file for any other reason (an older start that never took it, a
      // Not now) keeps what runs, so a commit that only touches a comment or whitespace never asks.
      const changed = await fileChangedSince(b2, p.spec);
      const stale = changed ? diffKeepSpec(now.spec, held2).fields.filter((x) => x.move === "widens" && !changed.has(x.field)).map((x) => x.field) : [];
      const wantSpec = stale.length ? specWith(held2, now.spec, stale) : held2;
      const d = diffKeepSpec(now.spec, wantSpec);
      const cant = d.fields.find((x) => x.move === "cant");
      if (cant) {
        askBroken(k, b2, f.sha, f.commit, `${cant.field} can't change by file`);
        await writeStatus(id);
        return "broken";
      }
      // Both changed a held field: the PR is rebuilt on the new head, and the plan says so.
      const base = b2.prBase;
      const both = !!base && !!b2.pending && b2.pending.state === "open" && heldFields.some((field) => differs(p.spec, base, field));
      const widens = d.fields.filter((x) => x.move === "widens");
      if (widens.length) {
        askWidening(k, { sha: f.sha, ...(f.commit ? { commit: f.commit } : {}), ...(f.author ? { author: f.author } : {}) }, wantSpec, d.fields);
        await writeStatus(id);
        return "asked";
      }
      closeAsks(k);
      // The other fields apply (what narrows; nothing wider reaches here); a held field keeps its value.
      const res = await applySpec(k, wantSpec, { repo: b2.repo, path: b2.path, sha: f.sha, ...(f.commit ? { commit: f.commit } : {}) });
      if (!res.ok) {
        askBroken(keeps.get(id)!, keeps.get(id)!.spec!, f.sha, f.commit, res.error);
        await writeStatus(id);
        return "broken";
      }
      if (both) {
        // A newer file changed a held field too: Ducter's pull request is rebuilt on the new head.
        const cur = keeps.get(id)!.spec!;
        keeps.bind(id, { ...cur, bothChanged: f.commit ?? f.sha });
        await flushPending(id);
        await writeStatus(id);
        return "waiting";
      }
      await writeStatus(id);
      return d.fields.length ? "applied" : "same";
    } finally {
      busy.delete(id);
      o.onChange?.();
    }
  }

  async function sweep() {
    for (const k of keeps.all()) if (k.spec && !ended(k)) await reconcile(k.keepId).catch(() => "unread");
    // D856: a channel binding follows its file: a row removed there unbinds within the look.
    const repo = o.binding?.()?.repo();
    if (repo) {
      const head = await git.defaultHead(repo).catch(() => undefined);
      if (head) await readBinding(repo, head.sha, await filesAt(repo, head.sha).catch(() => [])).catch(() => undefined);
    }
  }

  /**
   * D856: the repository's channels.md (a table of Slack channel → Auto inbox; also read at
   * doors/channels.md and doors/slack.md, its earlier name), with the Autos' titles and owners by
   * inbox from the files read with them. D909: who wrote is what the chat app says, and the
   * Auto's own words say whom it serves; the people table (when the repository keeps one) only
   * says whom a run may @ in its thread (D979).
   */
  async function readBinding(repo: string, sha: string, files: PlanFile[]): Promise<{ rows: number; channels?: string[] } | undefined> {
    const binding = o.binding?.();
    if (!binding) return undefined;
    const first = async (paths: string[]) => {
      for (const p of paths) {
        const f = await git.readFile(repo, p, sha);
        if (f.state === "ok") return f.text;
        if (f.state === "error") throw new Error(f.why);
      }
      return null;
    };
    const channels = await first(["channels.md", "doors/channels.md", "doors/slack.md"]);
    // D979: the people table, for whom a run may @ in its thread (a role there).
    const people = await first(["auto/tables/people.md", "tables/people.md", "people.md"]).catch(() => null);
    const autos: { inbox: string; title: string; owner?: string }[] = [];
    for (const f of files) {
      const p = f.text ? parseAt(f.path, { text: f.text }) : undefined;
      if (!p?.ok || !p.spec.address) continue;
      const owner = (p.spec.owner ?? p.spec.keeper)?.split("/")[0];
      autos.push({ inbox: p.spec.address, title: p.spec.title, ...(owner ? { owner } : {}) });
    }
    return binding.load({ repo, commit: sha, channels, autos, people });
  }

  // ---------- apply / plan / pull / export ----------

  /** One Auto as a plan reads it: its text. */
  type AtHead = PlanFile & { sha?: string; commit?: string };
  const atHead = (path: string, f: AutoText): AtHead => (f.state === "ok" ? { path, text: f.text, base: f.text, sha: f.sha, ...(f.commit ? { commit: f.commit } : {}) } : { path, text: null, base: null });

  async function filesAt(repo: string, head: string, paths?: string[]): Promise<AtHead[]> {
    if (paths?.length) {
      const out: AtHead[] = [];
      for (const raw of paths) {
        const path = specPath(raw);
        if (!path) continue;
        out.push(atHead(path, await readAuto(repo, path, head)));
      }
      return out;
    }
    for (const dir of AUTO_DIRS) {
      const list = await git.listDir(repo, dir, head);
      if (!list) continue;
      const out: AtHead[] = [];
      for (const item of list) {
        // D909: a folder with an AUTO.md (D864's retired form) is listed, so the plan
        // says plainly what to do with it; any other folder (tables/, checks/) is not an Auto.
        if (item.type === "dir") {
          const path = `${item.path}/AUTO.md`;
          const f = await readAuto(repo, path, head);
          if (f.state !== "gone") out.push(atHead(path, f));
          continue;
        }
        if (item.type !== "file" || !/\.md$/i.test(item.path)) continue;
        out.push(atHead(item.path, await readAuto(repo, item.path, head)));
      }
      return out;
    }
    return [];
  }

  async function statusFromGithub(repo: string, path: string, sha: string | undefined, spec?: KeepSpec): Promise<AutoStanding | undefined> {
    if (!sha) return undefined;
    const statuses = await git.statuses(repo, sha).catch(() => []);
    const ours = statuses.filter((s) => s.context === autoContext(autoStem(path)));
    if (!ours.length) return { kind: "quiet", days: STATUS_QUIET_DAYS };
    const newest = ours[0]!;
    const at = newest.at ? Date.parse(newest.at) : NaN;
    const days = Number.isFinite(at) ? Math.max(0, Math.floor((clock.now() - at) / 86_400_000)) : 0;
    if (days > STATUS_QUIET_DAYS) return { kind: "quiet", days };
    if (newest.state === "success") return { kind: "asWritten" };
    if (newest.state === "pending") return { kind: "fileNewer", waits: "go", commit: sha };
    return { kind: "unreadable", commit: sha, error: "" };
  }

  async function planOne(repo: string, head: string, file: PlanFile, me: Me): Promise<AutoPlanRow> {
    if (file.text === null) return { path: file.path, whose: "none", act: "unreadable", fields: [], missing: true, error: { message: "the file isn't on the default branch" } };
    const p = parseAt(file.path, { text: file.text });
    if (!p.ok) return { path: file.path, whose: "none", act: "unreadable", fields: [], error: { ...(p.line ? { line: p.line } : {}), message: p.error } };
    const spec = p.spec;
    const kp = keeperOf(spec);
    const state = mineState(spec, me);
    if (state === "ambiguous" && kp.login) {
      // A bare login when this home knows more than one Ducter of that person: nothing binds.
      return { path: file.path, title: spec.title, ...(spec.keeper ? { keeper: spec.keeper } : {}), runtime: "ducter", whose: "none", act: "unreadable", fields: [], ambiguous: { login: kp.login } };
    }
    if (state !== "mine" || kp.runtime !== "ducter") {
      // Another runtime's file: shown read-only, never bound, asked about or written for.
      const base = file.base ? parseAt(file.path, { text: file.base }) : undefined;
      const fields = base?.ok ? fieldChanges(base.spec, spec) : [];
      if (kp.runtime !== "ducter") return { path: file.path, title: spec.title, ...(spec.keeper ? { keeper: spec.keeper } : {}), runtime: kp.runtime, whose: "other", act: "other", fields: [] };
      const last = await git.lastCommit(repo, file.path, head).catch(() => ({}) as { commit?: string });
      const standing = await statusFromGithub(repo, file.path, last.commit, spec);
      return { path: file.path, title: spec.title, ...(spec.keeper ? { keeper: spec.keeper } : {}), runtime: "ducter", whose: "other", act: "other", fields, ...(standing ? { standing } : {}) };
    }
    const match = matchKeep(spec);
    const keep = "error" in match ? undefined : match;
    if (!keep) {
      const last = await git.lastCommit(repo, file.path, head).catch(() => ({}) as { commit?: string });
      const standing = await statusFromGithub(repo, file.path, last.commit, spec);
      const act: AutoPlanRow["act"] = newActOf(spec);
      return { path: file.path, title: spec.title, ...(spec.keeper ? { keeper: spec.keeper } : {}), runtime: "ducter", whose: "mine", act, fields: [], ...(standing ? { standing } : {}) };
    }
    const now = keeps.specOf(keep.keepId);
    if (!now.ok) return { path: file.path, title: spec.title, ...(spec.keeper ? { keeper: spec.keeper } : {}), runtime: "ducter", whose: "mine", act: "unreadable", fields: [], error: { message: now.error }, keepId: keep.keepId };
    const fields = fieldChanges(now.spec, spec).filter((x) => !(x.field === "keeper" && !now.spec.keeper) && x.field !== "ducter");
    const standing = keep.spec ? standingOf(keep.spec) : undefined;
    const bound = !!keep.spec && keep.spec.repo === repo && keep.spec.path === file.path;
    if (bound && keep.spec) {
      if (keep.spec.pausedBy === "file") return { path: file.path, title: spec.title, keeper: spec.keeper, runtime: "ducter", whose: "mine", act: "apply", fields, ...(standing ? { standing } : {}), keepId: keep.keepId };
      const narrow = fields.some((x) => x.move === "narrows" || x.move === "moves" || x.move === "neither");
      const widen = fields.some((x) => x.move === "widens");
      const act: AutoPlanRow["act"] = !fields.length ? "none" : narrow ? "apply" : widen ? "ask" : "none";
      // Experiment (research/277): the keeper's examples replayed against the new file, before it applies.
      const base = file.base ? parseAt(file.path, { text: file.base }) : undefined;
      const rp = fields.length ? await keeps.replaySpec(keep.keepId, spec, base?.ok ? base.spec.examples : undefined).catch(() => undefined) : undefined;
      const breaks = rp?.breaks.length ? { breaks: rp.breaks.map((b) => ({ situation: b.situation, want: b.want, why: b.why })), replayed: rp.replayed } : {};
      return { path: file.path, title: spec.title, keeper: spec.keeper, runtime: "ducter", whose: "mine", act, fields, ...(standing ? { standing } : {}), keepId: keep.keepId, ...breaks };
    }
    // Not bound to this path: an exact match is a rename or a first bind; a differing one is a takeover.
    const same = !!keep.spec && sameSpec(now.spec, spec);
    const elsewhere = !!keep.spec && (keep.spec.repo !== repo || keep.spec.path !== file.path);
    // D864: its old file is gone from this repository (a one-file Auto became a folder): binding it
    // to the new path is the keeper's own apply, and anything wider still waits for their Go.
    const replaced = !!keep.spec && keep.spec.repo === repo && keep.spec.pausedBy === "file";
    const takeover = elsewhere && !same && !replaced;
    const act: AutoPlanRow["act"] = takeover ? "takeover" : "bind";
    const newAct: AutoPlanRow["act"] = newActOf(spec);
    return { path: file.path, title: spec.title, ...(spec.keeper ? { keeper: spec.keeper } : {}), runtime: "ducter", whose: "mine", act: keep ? (takeover ? "takeover" : act) : newAct, fields, ...(standing ? { standing } : {}), ...(keep ? { keepId: keep.keepId } : {}) };
  }

  /** SPEC §9: a file with no CODEOWNERS line is flagged on the plan, though the check stays success. */
  async function codeownersFor(repo: string, row: AutoPlanRow): Promise<void> {
    if (row.whose === "none" || row.ambiguous) return;
    const covered = await git.hasCodeowners(repo, row.path).catch(() => false);
    if (!covered) row.codeownersMissing = true;
  }

  async function planFiles(repo: string, head: string, files: PlanFile[]): Promise<AutoPlanRow[]> {
    const me = await meNow();
    const rows: AutoPlanRow[] = [];
    for (const f of files) {
      const row = await planOne(repo, head, f, me);
      await codeownersFor(repo, row);
      rows.push(row);
    }
    return rows;
  }

  async function apply(repo0: string, opts: { paths?: string[]; go?: boolean; head?: string; prune?: boolean; terminal?: boolean }): Promise<{ ok: true; result: ApplyResult } | { ok: false; error: string }> {
    const repo = specRepo(repo0);
    if (!repo) return { ok: false, error: "The repository is owner/repo (or its GitHub address)." };
    const me = await meNow();
    if (!me.login) return { ok: false, error: "GitHub isn't signed in on this computer." };
    const head = await git.defaultHead(repo).catch(() => undefined);
    if (!head) return { ok: false, error: `${repo} couldn't be read through GitHub.` };
    if (opts.go && opts.head && opts.head !== head.sha) return { ok: false, error: `${head.branch} moved since it was shown: run it again` };
    const files = await filesAt(repo, head.sha, opts.paths);
    const rows: AutoPlanRow[] = [];
    for (const f of files) rows.push(await planOne(repo, head.sha, f, me));
    // Files whose keeper left this computer, and paused ones the files no longer have.
    const listed = new Set(rows.map((r) => r.path));
    if (opts.prune) {
      for (const k of keeps.all()) {
        if (!k.spec || ended(k) || k.spec.repo !== repo || listed.has(k.spec.path)) continue;
        if (k.spec.pausedBy !== "file") continue;
        rows.push({ path: k.spec.path, title: k.title, whose: "mine", act: "prune", fields: [], ...(k.spec.keeper ? { keeper: k.spec.keeper } : {}), keepId: k.keepId });
      }
    }
    const done: Required<Omit<AutoApplyDone, "channels">> & { channels?: string[] } = { bound: 0, already: 0, applied: 0, asks: 0, ended: 0, failed: [] };
    if (!opts.go) return { ok: true, result: { head: head.sha, me: meString(me), rows } };
    const askFor = (row: AutoPlanRow, f: { sha?: string; commit?: string; text: string | null }) => {
      const parsed = f.text ? parseAt(row.path, { text: f.text }) : undefined;
      if (!parsed?.ok || !f.sha) return;
      const x = w();
      if (row.act === "new") {
        ask(undefined, "file", fill(x.newAsk, { repo, title: parsed.spec.title }), x.newGo, x.newHold, { kind: "new", repo, path: row.path, sha: f.sha, ...(f.commit ? { commit: f.commit } : {}), spec: parsed.spec }, yesGoes(parsed.spec) ? x.yesRecorded : undefined);
        done.asks++;
      } else if (row.act === "takeover" && row.keepId) {
        ask(undefined, "file", fill(x.newAsk, { repo, title: parsed.spec.title }), x.newGo, x.newHold, { kind: "new", repo, path: row.path, sha: f.sha, ...(f.commit ? { commit: f.commit } : {}), spec: parsed.spec, takeover: row.keepId }, yesGoes(parsed.spec) ? x.yesRecorded : undefined);
        done.asks++;
      }
    };
    for (const row of rows) {
      const f = files.find((x) => x.path === row.path);
      const keep = row.keepId ? keeps.get(row.keepId) : undefined;
      if (row.act === "prune") {
        if (opts.terminal && keep) {
          await keeps.act(keep.keepId, { action: "stop" });
          await writeStatus(keep.keepId, { kind: "ended" });
          done.ended++;
        }
        continue;
      }
      const rec = row.keepId ? await reconcile(row.keepId) : undefined;
      if (rec === "applied") done.applied++;
      else if (rec === "asked") done.asks++;
      if (!opts.terminal) {
        if (row.act === "new" || row.act === "takeover") askFor(row, f ?? { text: null });
        continue;
      }
      // D891: each row's outcome is counted as it happened, never only the ones bound
      // now (hel: an Auto that already followed its file read "0 follow their files").
      const follows = () => {
        const k = row.keepId ? keeps.get(row.keepId) : undefined;
        return !!k?.spec && !ended(k) && k.spec.repo.toLowerCase() === repo.toLowerCase() && k.spec.path === row.path;
      };
      if (row.act === "bind" && row.keepId) {
        const already = follows();
        const r = f?.sha ? await adopt(repo, row.path, row.keepId, f.sha) : { ok: false as const, error: "the file couldn't be read at this commit" };
        if (r.ok && (already || r.plan.already)) done.already++;
        else if (r.ok) done.bound++;
        else done.failed.push({ path: row.path, error: r.error });
      } else if (row.act === "new" || row.act === "takeover") {
        askFor(row, f ?? { text: null });
      } else if ((row.act === "none" || row.act === "apply" || row.act === "ask") && rec !== "applied" && rec !== "asked" && follows()) {
        done.already++;
      }
    }
    if (opts.terminal) askWrites(repo);
    // D856: the keeper's own apply binds the channels its channels.md names.
    if (opts.terminal) {
      const b = await readBinding(repo, head.sha, files).catch(() => undefined);
      if (b?.channels?.length) done.channels = b.channels;
    }
    return { ok: true, result: { head: (await git.defaultHead(repo).catch(() => head)).sha, me: meString(me), rows, done } };
  }

  async function pull(repo0: string, input: { path: string; text: string }[]): Promise<AutoPullFile[]> {
    const repo = specRepo(repo0);
    if (!repo) return input.map((f) => ({ path: f.path, state: "unreadable" as const, error: { message: "the repository is owner/repo" } }));
    const me = await meNow();
    const out: AutoPullFile[] = [];
    const bring = (f: { text: string }, want: KeepSpec, fields: KeepSpecField[]): string => patchSpecText(f.text, want, fields);
    for (const f of input) {
      const path = specPath(f.path);
      const p = path ? parseAt(path, f) : undefined;
      if (!path || !p?.ok) {
        out.push({ path: f.path, state: "unreadable", error: p && !p.ok ? { ...(p.line ? { line: p.line } : {}), message: p.error } : { message: "not a Markdown file" } });
        continue;
      }
      const stem = autoStem(path);
      // This home is the keeper and the Auto is bound here: its pending fields are what runs.
      if (isMine(p.spec, me)) {
        const keep = matchKeep(p.spec);
        const b = "error" in keep ? undefined : keep.spec;
        if (keep && !("error" in keep) && b && b.pending?.fields.length) {
          const now = keeps.specOf(keep.keepId);
          if (now.ok && b.repo === repo && b.path === path) {
            const changes = fieldChanges(p.spec, now.spec).filter((c) => b.pending!.fields.includes(c.field));
            const text = bring(f, now.spec, b.pending.fields);
            if (text === f.text) out.push({ path, state: "same" });
            else out.push({ path, state: "brought", text, brought: changes, ...(b.pending.pr ? { pr: b.pending.pr } : {}) });
            continue;
          }
        }
      }
      // Otherwise: Ducter's open pull request for this file, read from GitHub.
      const pr = await git.openPr(repo, autoBranch(stem)).catch(() => undefined);
      if (!pr) {
        out.push({ path, state: "same" });
        continue;
      }
      const st = await git.prState(repo, pr).catch(() => undefined);
      if (!st) {
        out.push({ path, state: "same" });
        continue;
      }
      const [theirs, base] = await Promise.all([readAuto(repo, path, st.head), readAuto(repo, path)]);
      if (theirs.state !== "ok" || base.state !== "ok") {
        out.push({ path, state: "same" });
        continue;
      }
      const theirsSpec = parseAt(path, theirs);
      const baseSpec = parseAt(path, base);
      if (!theirsSpec.ok || !baseSpec.ok) {
        out.push({ path, state: "same" });
        continue;
      }
      const changes = fieldChanges(baseSpec.spec, theirsSpec.spec);
      const fields = changes.map((c) => c.field);
      const text = bring(f, theirsSpec.spec, fields);
      if (!fields.length || text === f.text) out.push({ path, state: "same" });
      else out.push({ path, state: "brought", text, brought: changes, pr });
    }
    return out;
  }

  async function exportAll(): Promise<{ ok: true; me: string; files: { stem: string; title: string; text: string }[] } | { ok: false; error: string }> {
    const me = await meNow();
    if (!me.login) return { ok: false, error: "GitHub isn't signed in on this computer." };
    const files: { stem: string; title: string; text: string }[] = [];
    for (const k of keeps.all()) {
      if (ended(k) || k.spec) continue;
      const s = keeps.specOf(k.keepId);
      if (!s.ok) continue;
      const slug = homeSlug(s.spec.address ?? s.spec.title);
      const stem = slug || `auto-${k.keepId.replace(/^kp_/, "").slice(0, 4)}`;
      const spec: KeepSpec = { ...s.spec, keeper: runsOnOf(me) };
      delete spec.version;
      files.push({ stem, title: k.title, text: renderKeepSpec(spec) });
    }
    return { ok: true, me: meString(me), files };
  }

  // A change made in Ducter arms the two-minute window; an Undo that empties the fields closes its pull request.
  const pendingUnsub = log.subscribe((e) => {
    if (e.kind !== "keep_edit") return;
    const body = e.body as Bodies["keep_edit"];
    const keep = keeps.get(body.keepId);
    const b = keep?.spec;
    if (!b || body.by === "file") return;
    const p = b.pending;
    if (!p) return;
    if (body.undo && !p.fields.length) {
      if (p.pr) {
        queueMicrotask(async () => {
          await git.closePr(b.repo, p.pr!, w().undone).catch(() => undefined);
          const cur = keeps.get(body.keepId);
          if (cur?.spec?.pending && !cur.spec.pending.fields.length) keeps.bind(body.keepId, { ...cur.spec, pending: undefined, prBase: undefined });
          await writeStatus(body.keepId);
        });
      } else keeps.bind(body.keepId, { ...b, pending: undefined, prBase: undefined });
      return;
    }
    if (!body.undo && p.fields.length) schedule(body.keepId);
  });

  // Pending changes survive a restart: their timers are armed again from the binding's own `at`.
  for (const e of log.read({ stream: "channel", kinds: ["decision"], fromSeq: 0, limit: Number.MAX_SAFE_INTEGER })) {
    const b = e.body as Bodies["decision"] & { auto?: AutoAsk };
    if (b.auto) autoAsks.set(b.decisionId, b.auto);
  }
  for (const e of log.read({ stream: "channel", kinds: ["decision_resolved"], fromSeq: 0, limit: Number.MAX_SAFE_INTEGER })) closedAsks.add((e.body as Bodies["decision_resolved"]).decisionId);
  for (const k of keeps.all()) if (k.spec?.pending && k.spec.pending.state !== "foreign" && k.spec.pending.state !== "kept") queueMicrotask(() => schedule(k.keepId));

  const timer = setInterval(() => void sweep(), o.everyMs ?? KEEP_SPEC_EVERY_MS);
  (timer as { unref?: () => void }).unref?.();

  return {
    exportText,
    plan,
    adopt,
    reconcile: (id) => reconcile(id),
    sweep,
    async me() {
      return meString(await meNow());
    },
    whoami,
    planFiles,
    apply,
    pull,
    exportAll,
    proposeRule,
    wake(id) {
      const k = keeps.get(id);
      if (!k?.spec || ended(k)) return;
      const now = clock.now();
      if (now - (lastWake.get(id) ?? 0) < WAKE_MIN_MS) return;
      lastWake.set(id, now);
      void reconcile(id).catch(() => undefined);
    },
    stop() {
      stopped = true;
      clearInterval(timer);
      unsub();
      pendingUnsub();
      for (const h of prTimers.values()) clock.clearTimeout(h);
      prTimers.clear();
    },
  };
}

/**
 * The home's reader: `gh api` on the default branch through the home's own sign-in (D272), read-only.
 * A 404 on the file is "gone" only when the repository itself still reads (a lost sign-in or a private
 * repository also answers 404, and must never stop an Auto).
 */
export function ghSpecReader(gh: (args: string[], outputMax?: number) => Promise<{ ok: boolean; exitCode?: number; output: string }>): SpecReader {
  const notFound = (s: string) => /Not Found|HTTP 404/.test(s);
  const repoReads = async (repo: string) => (await gh(["api", `repos/${repo}`, "--jq", ".full_name"])).exitCode === 0;
  const lastCommit = async (repo: string, path: string): Promise<{ commit?: string; author?: string }> => {
    const r = await gh(["api", `repos/${repo}/commits?path=${encodeURIComponent(path)}&per_page=1`, "--jq", ".[0] | {sha: .sha, author: (.author.login // .commit.author.name)}"]);
    if (r.exitCode !== 0) return {};
    try {
      const j = JSON.parse(r.output) as { sha?: string; author?: string };
      return { ...(j.sha ? { commit: j.sha } : {}), ...(j.author ? { author: j.author } : {}) };
    } catch {
      return {};
    }
  };
  const contents = (repo: string, path: string) => `repos/${repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}`;
  const blob = async (repo: string, path: string): Promise<SpecBlob> => {
    const r = await gh(["api", contents(repo, path), "--jq", ".sha"]);
    if (r.exitCode === 0 && /^[0-9a-f]{40}$/.test(r.output.trim())) return { state: "ok", sha: r.output.trim() };
    if (notFound(r.output) && (await repoReads(repo))) return { state: "gone", ...(await lastCommit(repo, path)) };
    return { state: "error", why: r.output.trim().split("\n")[0]?.slice(0, 160) || "gh didn't answer" };
  };
  return {
    blob,
    async read(repo, path) {
      // One read gives the blob and its text together, so the two always match.
      const r = await gh(["api", contents(repo, path), "--jq", "{sha: .sha, content: .content}"], 96 * 1024);
      if (r.exitCode !== 0) {
        if (notFound(r.output) && (await repoReads(repo))) return { state: "gone", ...(await lastCommit(repo, path)) };
        return { state: "error", why: r.output.trim().split("\n")[0]?.slice(0, 160) || "gh didn't answer" };
      }
      try {
        return specFromContents(JSON.parse(r.output) as { sha?: string; content?: string }, await lastCommit(repo, path));
      } catch {
        return { state: "error", why: "the file was too large or not a file" };
      }
    },
  };
}
