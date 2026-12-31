// Task-role Ducter MCP tools: report_to_main and checkpoint. Core serves them at /mcp; this
// registers the handlers. Call once at wiring time (main.ts) unless core registers its own.
import { ASK_NOTE_MAX, ASKS_MAX, MEDIA_LIMITS, TASK_STEP_ACTIONS, type AskReport, type Attention, type Bodies, type BranchChanges, type EvidenceRef, type FolderSummary, type MediaRef, type Question, type RememberNote } from "@ducter/protocol";
import type { CoreApi } from "@ducter/protocol/src/internal.ts";
import { validateForm } from "@ducter/protocol/src/form.ts";
import { plainOf, validateRich, type RichUi } from "@ducter/protocol/src/rich.ts";
import type { LangTag } from "@ducter/protocol/src/lang.ts";
import { letGoPr, prIdentity } from "@ducter/protocol/src/owned.ts";
import { directTurn } from "./direct.ts";
import { normalizePicks, pickKey, PICK_LIMITS } from "@ducter/protocol/src/picks.ts";
import { DEVICE_CODE_MINUTES, deviceFlowIn } from "@ducter/protocol/src/device-signin.ts";
import { RULE_ALSO_MAX, RULE_QUOTE_MAX, type AutoStop, type RuleEdit } from "@ducter/protocol/src/auto-stop.ts";

const SUMMARY_MAX = 600;
const STATES = ["progress", "needs_input", "blocked", "done", "failed"] as const;
/** D602: the tool's states: a report's, and dropped (put down at the person's word; never a report). */
const TOOL_STATES = [...STATES, "dropped"] as const;
const LET_GO_WHY = ["duplicate", "unneeded"] as const;
const EVIDENCE_KINDS = ["ci", "diff", "file", "url", "log", "test"] as const;

const ATTENTION: Record<Bodies["report"]["state"], Attention> = {
  progress: "working",
  needs_input: "needs_you",
  blocked: "blocked",
  done: "done_claimed",
  failed: "failed",
};

export const reportToMainSchema = {
  type: "object",
  properties: {
    state: { type: "string", enum: TOOL_STATES, description: "progress | needs_input | blocked | done | failed | dropped (the user asked in your box to stop it)" },
    let_go: {
      type: "array",
      description: "Open PRs you own that your work no longer goes on in: Ducter stops watching them; they stay open on GitHub.",
      items: { type: "object", properties: { pr: { type: "string", description: "owner/repo#123" }, why: { type: "string", enum: LET_GO_WHY } }, required: ["pr", "why"] },
    },
    handoff: {
      type: "object",
      description: "Only when this task was opened for work a helper (a Keep with an address) was handed, and the work is outside what it takes or cannot be done: Ducter sends it back to whoever handed it over, with why. returned = it tried and sends it back; declined = out of its scope. Leave it out for a normal report.",
      properties: {
        back: { type: "string", enum: ["returned", "declined"] },
        why: { type: "string", description: "Why, in one or two plain sentences, for whoever handed the work over." },
      },
      required: ["back", "why"],
    },
    // D349: the bar itself is in the brief (the task tools' budget is tight).
    summary: { type: "string", maxLength: SUMMARY_MAX, description: "For the user, result first. At most 600 characters." },
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          text: { type: "string" },
          blocking: { type: "boolean" },
          default: { type: "string", description: "What you will do if nobody answers, as a short verb in the user's language (at most 6 Chinese characters or 3 English words, no full stop): it is the label of the user's Go button, e.g. 继续 / Continue, 先填描述 / Fill in the text." },
          reversible: { type: "boolean", description: "Whether the default can be undone. Ducter drops a Go default that sends anything out (push, PR, post, comment, merge) until a look has read it with nothing open." },
          step: { type: "string", enum: [...TASK_STEP_ACTIONS], description: "Only when Go does just one: ci_rerun reruns your PR's checks, pr_comment comments on your PR, branch_push pushes your branch, issue_comment comments on your issue, pr_open pushes your branch and opens your PR, pr_ready marks your PR ready for review" },
          // D939 (research/304 row 6): the brief says when (untrustedBrief); the task tools' budget is tight.
          repo_dir: { type: "string" },
          branch: { type: "string" },
          later_pushes: { type: "boolean" },
          form: {
            type: "object",
            properties: {
              fields: { type: "array", maxItems: 5, items: { type: "object", properties: { id: { type: "string" }, kind: { type: "string", enum: ["one", "many", "switch", "text"] }, label: { type: "string" }, options: { type: "array", items: { type: "string" } } }, required: ["id", "kind", "label"] } },
              submit: { type: "string" },
            },
          },
        },
        required: ["id", "text", "blocking", "reversible"],
      },
    },
    evidence: {
      type: "array",
      items: {
        type: "object",
        properties: {
          kind: { type: "string", enum: EVIDENCE_KINDS },
          label: { type: "string" },
          ref: { type: "string" },
          auto: { type: "string" },
        },
        required: ["kind", "label", "ref"],
      },
    },
    asks: {
      type: "array",
      description: "Only when your brief lists the asks: each one's state, in that order, with a short note of what came of it.",
      items: {
        type: "object",
        properties: { state: { type: "string", enum: STATES }, note: { type: "string" } },
        required: ["state"],
      },
    },
    show: {
      type: "array",
      maxItems: MEDIA_LIMITS.perReport,
      description:
        "Files the user should see with this report, as paths, shown in the conversation: a screenshot of the result, a picture or file you made for them. Only what shows the outcome or what they asked for, never everything you tried. Paths in your working folder, the evidence folder your brief names, or where your image tool saved it; any other file is not sent, so copy it into the evidence folder first.",
      items: { type: "string" },
    },
    picks: {
      type: "array",
      maxItems: PICK_LIMITS.offered,
      description: "Only when your brief asks for places the user visits themselves: each a link, what is asked there, why it fits them, fit 3 (strong) to 1, heat, post time (ISO), and an optional short reply they could post (never sent).",
      items: {
        type: "object",
        properties: { url: { type: "string" }, asked: { type: "string" }, why: { type: "string" }, fit: { type: "number" }, points: { type: "number" }, replies: { type: "number" }, at: { type: "string" }, draft: { type: "string" } },
        required: ["url", "asked", "why", "fit"],
      },
    },
    picks_asked: { type: "number", description: "Only if the brief asks for other than five picks" },
    // D1010 (#675): when to use it is in the brief (the task tools' budget is tight).
    sections: { type: "array", maxItems: 6, items: { type: "object", properties: { label: { type: "string" }, badge: { type: "string" }, line: { type: "string" }, body: { type: "string" } }, required: ["label", "body"] } },
    // D946: only in an Auto's run (its brief says when); Ducter builds the link, checks the path.
    rule: {
      type: "object",
      description: "Auto run: the rule that stops you",
      properties: { file: { type: "string" }, section: { type: "string" }, line: { type: "number" }, quote: { type: "string" } },
      required: ["file", "quote"],
    },
    // D974: only in an Auto's run (its brief says when); posted into its thread by code.
    milestone: { type: "boolean", description: "Auto run: a step its thread waits on" },
    check: { type: "object", description: "Auto run: an outside check that refused", properties: { name: { type: "string" }, url: { type: "string" } }, required: ["name"] },
    rule_change: {
      type: "object",
      description: "Auto run: a rule its owner set; also: its other edits",
      properties: {
        said: { type: "string", description: "verbatim" },
        file: { type: "string" },
        find: { type: "string" },
        replace: { type: "string" },
        also: { type: "array", items: { type: "object", properties: { file: { type: "string" }, find: { type: "string" }, replace: { type: "string" } } } },
      },
      required: ["said", "file", "find", "replace"],
    },
    remember: {
      type: "array",
      maxItems: 3,
      description: "Final reports only, and only when you learned something durable about the user (a stated preference, a convention they keep, a lasting fact about their work or people). Your partner decides what to keep; you never write to their memory. Never secrets or task plumbing.",
      items: {
        type: "object",
        properties: {
          title: { type: "string", description: "Short, in the user's language" },
          content: { type: "string", description: "One or two self-contained sentences" },
        },
        required: ["title", "content"],
      },
    },
  },
  required: ["state", "summary"],
} as const;

/** D168: a task's remember proposals, capped (3, 80 / 400 chars); empty ones dropped. */
export function normalizeRemember(v: unknown): RememberNote[] {
  if (!Array.isArray(v)) return [];
  const clip = (x: unknown, n: number) => {
    const t = String(x ?? "").replace(/\s+/g, " ").trim();
    return t.length <= n ? t : t.slice(0, n - 1) + "…";
  };
  return v
    .map((r: any) => ({ title: clip(r?.title, 80), content: clip(r?.content, 400) }))
    .filter((r) => r.title && r.content)
    .slice(0, 3);
}

export const checkpointSchema = {
  type: "object",
  properties: {
    text: { type: "string", description: "Your own note: where the work stands, what comes next, open questions." },
    gitRef: { type: "string" },
    owns: { type: "array", items: { type: "string" }, description: "A pull request you opened or took over (owner/repo#123): its reviews, CI and pushes then wake you" },
  },
  required: ["text"],
} as const;
/** Work with a list (work-engine.md §5): between two reports, only the session knows which thing it went on to. */
const checkpointOnList = { ...checkpointSchema, properties: { ...checkpointSchema.properties, thing: { type: "string", description: "Which thing on the list you are on from now, by its name there. Say it when you go on to another one, before you begin." } } } as const;

/**
 * A report enters the partner's turn verbatim (partner/src/render.ts) and the Log, so every part of
 * it is bounded, not only the summary (principle 5; research/48 F2). A task that sends more questions
 * or evidence than this is cut to the first ones, which is what a person could act on anyway.
 */
export const REPORT_BOUNDS = { questions: 5, questionText: 500, questionDefault: 200, id: 40, evidence: 12, label: 120, ref: 300 } as const;
const cut = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1) + "…");

/**
 * research/124: a small model sometimes writes the rest of its tool call into the summary string:
 * `…done.</summary>\n<parameter name="evidence">[…]`. The summary ends at the leak, and a leaked
 * argument the call didn't also pass properly (evidence, questions, remember) is taken from it when
 * it is valid JSON; anything else in the leak is dropped.
 */
export function unleakReport(args: any): any {
  const raw = typeof args?.summary === "string" ? args.summary : undefined;
  const at = raw ? raw.search(/<\/summary>|<parameter name="/) : -1;
  if (!raw || at < 0) return args;
  const out = { ...args, summary: raw.slice(0, at) };
  for (const m of raw.slice(at).matchAll(/<parameter name="(\w+)">([\s\S]*?)(?=<\/parameter>|<parameter name="|$)/g)) {
    const [, name, value] = m;
    if (!["evidence", "questions", "remember"].includes(name!) || (Array.isArray(out[name!]) && out[name!].length)) continue;
    try {
      const v = JSON.parse(value!.trim());
      if (Array.isArray(v)) out[name!] = v;
    } catch {
      /* not JSON: dropped */
    }
  }
  return out;
}

/**
 * D830: the threads already picked for this task's routine (every earlier run's report) and by
 * this task itself, by pickKey: a routine never shows the same thread on two days.
 */
export function seenPicks(core: Pick<CoreApi, "log" | "tasks">, taskId: string): Set<string> {
  const seen = new Set<string>();
  const add = (id: string) => {
    for (const e of core.log.read({ stream: `task:${id}`, kinds: ["report"], limit: 200 })) for (const p of (e.body as Bodies["report"]).picks ?? []) seen.add(pickKey(p.url));
  };
  add(taskId);
  const routineId = core.tasks.get(taskId)?.fromRoutine?.routineId;
  if (!routineId) return seen;
  const runs = new Set<string>();
  for (const e of core.log.read({ kinds: ["routine_run"], limit: 5000 })) {
    const r = e.body as Bodies["routine_run"];
    if (r.routineId === routineId && r.taskId && r.taskId !== taskId) runs.add(r.taskId);
  }
  for (const id of [...runs].slice(-60)) add(id);
  return seen;
}

export function normalizeReport(taskId: string, raw: any, o: { seenPicks?: ReadonlySet<string> } = {}): Bodies["report"] {
  const args = unleakReport(raw);
  const state = STATES.includes(args?.state) ? (args.state as Bodies["report"]["state"]) : "progress";
  let summary = String(args?.summary ?? "").trim();
  if (summary.length > SUMMARY_MAX) summary = summary.slice(0, SUMMARY_MAX - 1) + "…";
  const B = REPORT_BOUNDS;
  const questions: Question[] = Array.isArray(args?.questions)
    ? args.questions.slice(0, B.questions).map((q: any, i: number) => ({
        id: cut(String(q?.id ?? `q${i + 1}`), B.id),
        text: cut(String(q?.text ?? ""), B.questionText),
        blocking: Boolean(q?.blocking),
        default: q?.default != null ? cut(String(q.default), B.questionDefault) : undefined,
        reversible: Boolean(q?.reversible),
        // D601: the kind of step its Go is, in the task's word; one Ducter doesn't know is dropped.
        ...(TASK_STEP_ACTIONS.includes(q?.step) ? { step: q.step } : {}),
        // D939 (research/304 row 6): a push from the task's own clone names its folder and branch.
        ...((q?.step === "branch_push" || q?.step === "pr_open") && typeof q?.repo_dir === "string" && q.repo_dir.trim() && typeof q?.branch === "string" && q.branch.trim()
          ? { repoDir: cut(q.repo_dir.trim(), 1000), branch: cut(q.branch.trim(), 200) }
          : {}),
        // D1004: a push's Go asked to cover later pushes to the same branch (code holds the scope).
        ...(q?.step === "branch_push" && q?.later_pushes === true ? { laterPushes: true as const } : {}),
      }))
    : [];
  const evidence: EvidenceRef[] = Array.isArray(args?.evidence)
    ? args.evidence.slice(0, B.evidence).map((e: any) => ({
        kind: EVIDENCE_KINDS.includes(e?.kind) ? e.kind : "log",
        label: cut(String(e?.label ?? ""), B.label),
        ref: cut(String(e?.ref ?? ""), B.ref),
        ...(e?.kind === "file" && typeof e.auto === "string" && e.auto.trim() ? { auto: cut(e.auto.replace(/\s+/g, " ").trim(), B.label) } : {}),
        // never the task's own `check`: only Ducter sets it
      }))
    : [];
  // D599: a question that holds a known CLI's sign-in page and code gets the card's shape (Open, Copy,
  // settled by the CLI's own check), whatever its words say; the words are not shown on that card.
  if (state === "needs_input" && !questions.length && deviceFlowIn(summary)) questions.push({ id: "sign_in", text: summary, blocking: true, reversible: false });
  if (state === "needs_input" || questions.some((q) => q.blocking))
    for (const q of questions) {
      const f = deviceFlowIn(q.text);
      if (f) q.deviceSignIn = { service: f.service, url: f.url, ...(f.code ? { code: f.code } : {}), until: new Date(Date.now() + DEVICE_CODE_MINUTES * 60_000).toISOString(), cli: f.cli };
    }
  const remember = normalizeRemember(args?.remember);
  // D602: the PRs it lets go, by identity, each once.
  const letGo: NonNullable<Bodies["report"]["letGo"]> = [];
  for (const x of Array.isArray(args?.let_go) ? args.let_go.slice(0, 10) : []) {
    const pr = prIdentity(String(x?.pr ?? ""));
    if (pr && !letGo.some((y) => y.pr === pr)) letGo.push({ pr, why: (LET_GO_WHY as readonly string[]).includes(x?.why) ? x.why : "unneeded" });
  }
  // D426: its word on each of the things asked, in the brief's order.
  const asks: AskReport[] = Array.isArray(args?.asks)
    ? args.asks.slice(0, ASKS_MAX).map((a: any) => ({ state: (STATES as readonly string[]).includes(a?.state) ? a.state : state, ...(a?.note ? { note: cut(String(a.note), ASK_NOTE_MAX) } : {}) }))
    : [];
  // D830: picks kept as Ducter keeps them: checked, one per thread, none picked before, ranked, cut.
  const picks = normalizePicks(args?.picks, { seen: o.seenPicks, asked: args?.picks_asked });
  const named = normalizeAutoNamed(args);
  return { taskId, state, summary, questions, evidence, ...(remember.length ? { remember } : {}), ...(asks.length ? { asks } : {}), ...(letGo.length ? { letGo } : {}), ...(picks.length ? { picks } : {}), ...named };
}

/** D946: an Auto's run's own word on what stopped it (a rule, a check) and a rule its owner said in the thread, bounded; never a `stop` (Ducter's). */
export function normalizeAutoNamed(args: any): Pick<Bodies["report"], "rule" | "check" | "ruleChange" | "milestone"> {
  const s = (x: unknown, n: number) => (typeof x === "string" ? cut(x.replace(/\s+/g, " ").trim(), n) : "");
  const out: Pick<Bodies["report"], "rule" | "check" | "ruleChange" | "milestone"> = {};
  // D974: a progress the run's thread waits on (an approval taken, a step of its plan done).
  if (args?.milestone === true && args?.state === "progress") out.milestone = true;
  const r = args?.rule;
  if (r && typeof r === "object" && s(r.file, 300) && s(r.quote, RULE_QUOTE_MAX)) {
    const line = Number(r.line);
    out.rule = { file: s(r.file, 300), quote: s(r.quote, RULE_QUOTE_MAX), ...(s(r.section, 120) ? { section: s(r.section, 120) } : {}), ...(Number.isInteger(line) && line > 0 && line < 100_000 ? { line } : {}) };
  }
  const c = args?.check;
  if (c && typeof c === "object" && s(c.name, 120)) {
    const url = typeof c.url === "string" && /^https:\/\/[^\s]+$/.test(c.url.trim()) && c.url.trim().length <= 500 ? c.url.trim() : undefined;
    out.check = { name: s(c.name, 120), ...(url ? { url } : {}) };
  }
  const w = args?.rule_change;
  // The text itself is kept as written (line breaks count in a file); only bounded.
  const raw = (x: unknown, n: number) => (typeof x === "string" && x.length <= n ? x : "");
  if (w && typeof w === "object" && raw(w.said, 2000).trim() && s(w.file, 300) && raw(w.find, 4000) && typeof w.replace === "string" && w.replace.length <= 8000) {
    // D957: the other edits the same rule needs, each bounded like the first; a malformed one drops the change.
    const also = Array.isArray(w.also) ? w.also.slice(0, RULE_ALSO_MAX).map((e: { file?: unknown; find?: unknown; replace?: unknown }) => (e && typeof e === "object" && s(e.file, 300) && raw(e.find, 4000) && typeof e.replace === "string" && e.replace.length <= 8000 ? { file: s(e.file, 300), find: e.find as string, replace: e.replace } : undefined)) : [];
    if (!also.some((e: unknown) => !e)) out.ruleChange = { said: w.said.trim(), file: s(w.file, 300), find: w.find, replace: w.replace, ...(also.length ? { also: also as RuleEdit[] } : {}) };
  }
  return out;
}

/** D206: the paths a report shows, cut to the limit; empty ones dropped. */
export function normalizeShow(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const paths = v.map((x) => (typeof x === "string" ? x : typeof x?.path === "string" ? x.path : "").trim()).filter((p) => p && p.length <= 1024);
  return [...new Set(paths)].slice(0, MEDIA_LIMITS.perReport);
}

export interface TaskToolOptions {
  /** D946: an Auto's run's stop, named (core's auto-stop.ts): Ducter's own gate, or the rule or check
   *  the task named with the link code built. Absent, or not an Auto's run: no stop. */
  autoStop?(taskId: string, body: Bodies["report"]): Promise<AutoStop | undefined>;
  /** D946 phase 2: a rule the owner said in the run's thread, opened as a pull request by Ducter: the words back to the task. */
  ruleChange?(taskId: string, change: NonNullable<Bodies["report"]["ruleChange"]>): Promise<string>;
  /** D439: a document the report shows is checked page by page (core's doc-check.ts): words back
   *  to the task once instead of reporting, else what is still so (and the media paired: an Office
   *  file with its PDF). Absent: every report as it is. */
  docCheck?(taskId: string, body: Bodies["report"]): Promise<{ again?: string; againFound?: string; doc?: Bodies["report"]["doc"]; media?: MediaRef[] } | undefined>;
  /** D437: another AI's one look before a result goes out (core's fresh-look.ts): true when it
   *  took the report (it logs it itself, now or after the task's fix). Absent: every report as it is. */
  freshLook?: { take(taskId: string, body: Bodies["report"], also?: { words: string; found: string }): boolean; readonly heldWords: string; readonly heldWithDocWords?: string; waiting?(taskId: string): boolean };
  /** D206: copies the files a report shows into the home's media store (the runner's shown):
   *  what could be shown, and a line for each that couldn't. */
  shown?(taskId: string, paths: string[]): Promise<{ media: MediaRef[]; refused: string[]; evidenceDir?: string } | undefined>;
  /** What the task's branch holds that its base doesn't, checked when a done or failed report
   *  lands (the runner's branchChanges). Clients offer Merge / Open draft PR only when it has some. */
  branchChanges?(taskId: string): Promise<BranchChanges | undefined>;
  /** A done report's evidence with `check` set where Ducter can check it (the runner's
   *  checkEvidence): a commit on the task branch, a file in its place. */
  checkEvidence?(taskId: string, evidence: EvidenceRef[]): Promise<EvidenceRef[] | undefined>;
  /** D1277: the repository a push the task asks for would go to now (its own branch, or the clone it named). */
  pushTarget?(taskId: string, at?: { dir: string; branch: string }): Promise<import("./one-push.ts").PushTo | undefined>;
  /** D142: a non-git folder task's changes and until when they can be undone (the runner's
   *  folderReport, which also starts the copy's 7 days). The partner's result says it. */
  folderChanges?(taskId: string): Promise<FolderSummary | undefined>;
}

/** The branch check must never hold a report up: past this it is left unknown. */
const BRANCH_CHECK_MS = 3_000;

async function inTime<T>(p: Promise<T | undefined>, ms = BRANCH_CHECK_MS): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((r) => (timer = setTimeout(() => r(undefined), ms)));
  try {
    return await Promise.race([p.catch(() => undefined), late]);
  } finally {
    clearTimeout(timer);
  }
}

async function branchOf(opts: TaskToolOptions, taskId: string): Promise<BranchChanges | undefined> {
  return opts.branchChanges ? inTime(opts.branchChanges(taskId)) : undefined;
}

/**
 * D349: the runs in a summary that read as a task's own notes, not as words for a person: Latin
 * letters and digits glued in turns ("5requests4mentions", "16checks15success1preuninstallrunning",
 * "1307exec1304pass3skip"). Seen live on a Codex watcher whose checkpoints, then reports, became a
 * ledger. A hash, a version, a path, a URL or an identifier (with _ - . / :) is never one, nor a
 * short name like "Round58", "P2", "H264" or "iPhone15".
 */
export function gluedRuns(s: string): string[] {
  const out: string[] = [];
  for (const m of s.matchAll(/[A-Za-z0-9_./:#@+-]+/g)) {
    const w = m[0];
    if (w.length < 10 || /[_./:#@-]/.test(w)) continue;
    if (/^[0-9a-f]+$/i.test(w)) continue; // a hash or a hex number
    const groups = w.match(/[A-Za-z]+|[0-9]+/g) ?? [];
    if (groups.length >= 4 || (groups.length === 3 && /^\d/.test(w))) out.push(w);
  }
  return out;
}

/** Notes, not words: two glued runs or more (one could be a model name). */
export const crammed = (summary: string) => gluedRuns(summary).length >= 2;

/** Words as compared for "the same report": no spacing, punctuation or case. */
const flatWords = (s: string) => s.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");

/** Near-identical: the same words, or character pairs that overlap by 85% or more (Dice). */
export function nearlySame(a: string, b: string): boolean {
  const x = flatWords(a);
  const y = flatWords(b);
  if (x === y) return true;
  if (x.length < 2 || y.length < 2) return false;
  const pairs = (s: string) => {
    const m = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) m.set(s.slice(i, i + 2), (m.get(s.slice(i, i + 2)) ?? 0) + 1);
    return m;
  };
  const px = pairs(x);
  const py = pairs(y);
  let both = 0;
  for (const [k, n] of px) both += Math.min(n, py.get(k) ?? 0);
  return (2 * both) / (x.length - 1 + (y.length - 1)) >= 0.85;
}

/**
 * D339: a blocked or failed report that says what the task's last report said, with nothing from
 * the person in the task since (no message of theirs). Questions, pictures and evidence make it new.
 */
export function sameWaitAgain(core: CoreApi, taskId: string, body: Bodies["report"]): boolean {
  if (body.state !== "blocked" && body.state !== "failed") return false;
  if (body.questions?.length || body.media?.length || body.evidence?.length) return false;
  const evs = core.log.read({ stream: `task:${taskId}`, kinds: ["report", "task_event"], limit: 400 });
  for (let i = evs.length - 1; i >= 0; i--) {
    const e = evs[i]!;
    if (e.kind === "task_event") {
      const b = e.body as Bodies["task_event"];
      if (b.role === "user" && b.from === "user") return false;
      continue;
    }
    const r = e.body as Bodies["report"];
    return r.state === body.state && !r.questions?.length && nearlySame(r.summary ?? "", body.summary ?? "");
  }
  return false;
}

/** D292: the language the person reads this task's reports in (set when it opened). */
function taskLang(core: CoreApi, taskId: string): LangTag | undefined {
  const open = core.log.read({ stream: `task:${taskId}`, fromSeq: 0, limit: 1, kinds: ["task_open"] })[0]?.body as { language?: LangTag } | undefined;
  return open?.language;
}

/** D1010: a report's sections as a checked `sections` block, its verdict the report's summary; or why not. */
export function sectionsBlock(summary: string, sections: unknown[], lang: LangTag | undefined): { ui: RichUi } | { error: string } {
  try {
    const b = validateRich({ type: "sections", summary, sections });
    return { ui: { ...b, plain: plainOf(b, lang) } };
  } catch (e) {
    const why = (e as Error).message;
    return { error: why.startsWith("sections.summary") ? "with sections, the summary is only the verdict, in at most 200 characters" : why };
  }
}

export function registerTaskTools(core: CoreApi, opts: TaskToolOptions = {}): void {
  // D349: tasks already asked once to write a crammed summary again; the second one goes as it is.
  const askedPlain = new Set<string>();
  // D1010: tasks already told once what was wrong with their sections; the next bad ones are dropped.
  const askedSections = new Set<string>();
  // D1077: the same, once, for a question's form; after that the question goes without it.
  const askedForm = new Set<string>();
  core.mcp.register(
    "task",
    "report_to_main",
    "Report to Ducter (the user's partner): when done, failed, blocked, or needing a decision. The only way to reach the user, except a reply to their own message in this task.",
    reportToMainSchema,
    async (args, ctx) => {
      if (!ctx.taskId) throw new Error("report_to_main requires a task token");
      const body = normalizeReport(ctx.taskId, args, { seenPicks: Array.isArray(args?.picks) ? seenPicks(core, ctx.taskId) : undefined });
      // D585: made in a turn the person opened with their own words in the task: they read it there.
      if (directTurn.is(core, ctx.taskId)) body.direct = true;
      const open = core.tasks.get(ctx.taskId)?.pendingDecision;
      // D1119: an Auto's round is done with a question about one item still open (D1117): the card keeps it.
      if (open && body.state === "done" && !core.askedAside?.(ctx.taskId)) {
        // Live (desktop run): a task reported done before the user answered its own question,
        // so a later Go re-woke a finished task. Its question has to be answered first.
        throw new Error(
          `Your question "${open.question}" is still open: the user hasn't answered it. Don't report done yet. End your turn now; the answer will arrive as a message.`,
        );
      }
      // D349: a summary that reads as the task's own notes goes back once, before anything is kept.
      if (crammed(body.summary) && !askedPlain.has(ctx.taskId)) {
        askedPlain.add(ctx.taskId);
        const runs = gluedRuns(body.summary).slice(0, 3).join(", ");
        return `Not sent yet: this summary reads as your own notes (${runs}), and the user reads it as it is. Call report_to_main again with the same state, written for them in their language: the result in one plain sentence, then at most a few short lines, ordinary spacing, numbers with their units, and none of your own counters, round numbers or ids.`;
      }
      // D1010 (#675): the result's folds, checked as a block (the summary is its verdict). Wrong ones
      // go back once with why; after that they are left out and the summary goes alone (never a loop).
      if (Array.isArray(args?.sections) && args.sections.length) {
        const made = sectionsBlock(body.summary, args.sections, taskLang(core, ctx.taskId));
        if ("ui" in made) body.ui = [made.ui];
        else if (!askedSections.has(ctx.taskId)) {
          askedSections.add(ctx.taskId);
          return `Not sent yet: ${made.error}. Call report_to_main again with the same state: summary the verdict in one or two sentences (at most 200 characters), and each section a label, an optional badge, a line and a body (at most 600 characters, plain words).`;
        }
      }
      // D1077 (#675): a question's form, checked; a wrong one goes back once with why, then the
      // question goes as plain words (the person answers it in words, as before).
      const raw = Array.isArray(args?.questions) ? (args.questions as any[]) : [];
      for (const [i, q] of body.questions.entries()) {
        if (raw[i]?.form === undefined) continue;
        try {
          q.form = validateForm(raw[i].form);
        } catch (err) {
          if (!askedForm.has(ctx.taskId)) {
            askedForm.add(ctx.taskId);
            return `Not sent yet: the form on question "${q.id}" is wrong: ${(err as Error).message}. Call report_to_main again with the same state: at most 5 fields, each an id (lowercase), a kind (one, many, switch or text), a label, and for one or many 2 to 6 options.`;
          }
        }
      }
      // D946: an Auto's run that stops or asks: which gate or rule, named by code (its link built
      // from the Auto's repository and applied commit, never the task's), before anything reads it.
      if (opts.autoStop && (body.state === "needs_input" || body.state === "blocked" || body.state === "failed" || body.rule || body.check)) {
        const stop = await inTime(opts.autoStop(ctx.taskId, body));
        if (stop) body.stop = stop;
      }
      // D946 phase 2: a rule the owner said in the run's thread: Ducter opens it as a pull request
      // (its own writer, never this task), once its words are checked as the owner's.
      let ruleNote = "";
      if (body.ruleChange && opts.ruleChange) ruleNote = ` ${await opts.ruleChange(ctx.taskId, body.ruleChange).catch((err) => `The rule change wasn't opened: ${(err as Error).message}.`)}`;
      const persona = core.tasks.get(ctx.taskId)?.persona;
      // D602: what it lets go is let go now, whatever the report's state (each PR's next owned_news).
      const at = new Date().toISOString();
      const notOwned = (body.letGo ?? []).filter((x) => letGoPr(core.log, ctx.taskId!, x.pr, x.why, at, persona) === "not owned").map((x) => x.pr);
      const notLetGo = notOwned.length ? ` Not let go (Ducter doesn't watch it for you): ${notOwned.join(", ")}.` : "";
      if (args?.state === "dropped") {
        // D602: only the person puts a task down unfinished (code guards it; the model judges that they
        // asked): in a turn they opened with their own words in this task's box.
        if (!directTurn.is(core, ctx.taskId)) {
          return `Not dropped: only the user puts a task down unfinished, from this task's own box. If the work can't go on, report "failed" and say why; if it needs their decision, "needs_input".${notLetGo}`;
        }
        const card = core.tasks.get(ctx.taskId);
        core.tasks.setState(ctx.taskId, "dropped", card?.residency ?? "hot", cut(body.summary, 300));
        return `Dropped: the task is put down, as they asked. Tell them so in your reply, with what is left (an open PR stays open on GitHub), then end your turn.${notLetGo}`;
      }
      if (body.state === "done" || body.state === "failed") {
        const branch = await branchOf(opts, ctx.taskId);
        if (branch) body.branch = branch;
        const folder = opts.folderChanges ? await inTime(opts.folderChanges(ctx.taskId)) : undefined;
        if (folder) body.folder = folder;
      }
      // D206: what the task shows the user, copied in before the report is logged (the Log keeps refs).
      const show = normalizeShow(args?.show);
      let refused: string[] = [];
      let evidenceDir: string | undefined;
      if (show.length && opts.shown) {
        const r = await opts.shown(ctx.taskId, show).catch((err) => ({ media: [] as MediaRef[], refused: show.map((path) => `${path}: ${String((err as Error)?.message ?? err)}`), evidenceDir: undefined }));
        if (r?.media.length) body.media = r.media;
        refused = r?.refused ?? [];
        evidenceDir = r?.evidenceDir;
      }
      // #309: every file refused means the user would read "attached" with nothing there. The report
      // is not sent; the task gets the absolute folder and one more try. Nothing is logged.
      if (show.length && refused.length === show.length && !body.media?.length) {
        const where = evidenceDir ? ` Copy them into ${evidenceDir} (your evidence folder)` : " Copy them into your evidence folder";
        return `Not sent yet: none of the files in show could be attached, so the user has not seen this report: ${refused.join("; ")}.${where} and call report_to_main again. Nothing was sent.`;
      }
      // #309: a partial refusal goes out with the files that did arrive, and the fact that others did not.
      if (refused.length) body.notShown = refused;
      // D439: a document to send is checked page by page before the user sees it; what it finds goes
      // back to the task once (it fixes it in this turn), what is still so after that rides on the report.
      // D450: when another AI also reads this result, what both find goes back in one message (one
      // round, not two), and the fix's report goes on with what is left of both.
      let docAgain: { words: string; found: string } | undefined;
      if (body.media?.length && opts.docCheck) {
        const dc = await opts.docCheck(ctx.taskId, body).catch(() => undefined);
        if (dc?.media) body.media = dc.media;
        if (dc?.doc) body.doc = dc.doc;
        // A round of the look already waits for this fix: the document's findings only ride on it.
        if (dc?.again && !opts.freshLook?.waiting?.(ctx.taskId)) {
          if (!opts.freshLook) return dc.again + (refused.length ? ` Not shown: ${refused.join("; ")}.` : "");
          docAgain = { words: dc.again, found: dc.againFound ?? dc.again };
        }
      }
      // D1277: a marked task asks for a push or a PR: its card, and the Go on it, are for the branch and the repository
      // Ducter reads now. Nobody is asked for a push that would go nowhere: the task hears why instead. Any other task's
      // question is asked as it is, and no repository is looked at for it.
      if (opts.pushTarget && core.tasks.get(ctx.taskId)?.untrusted)
        for (const q of body.questions)
          if (q.step === "branch_push" || q.step === "pr_open") {
            const goes = await inTime(opts.pushTarget(ctx.taskId, q.repoDir && q.branch ? { dir: q.repoDir, branch: q.branch } : undefined), 12_000);
            const not = (why: string) => `Not sent yet, so the user has not been asked: ${why}. If you can put that right, do, and ask again; if not, report blocked and say this. Never push it yourself.`;
            if (!goes) return not("Ducter couldn't read where this would go (the computer it runs on didn't answer)");
            if (!goes.to) return not(goes.why ?? "Ducter can't tell where this would go");
            if (goes.first && q.step === "pr_open") return not(`${goes.first === "empty" ? `${goes.to} is empty` : `${goes.to} names a main branch that isn't there`}, so there is no branch a pull request could go into. Ask with step branch_push instead: the user is told what that makes of this branch`);
            if (goes.own) delete q.repoDir;
            else if (goes.dir) q.repoDir = goes.dir;
            q.to = goes.to;
            if (goes.first) q.first = goes.first;
          }
      // The mechanical check of done? -> done; a check that can't finish in time leaves refs unchecked.
      // D1221: an Auto's new text is marked with what it was when handed in, whatever the state.
      if ((body.state === "done" || body.evidence.some((e) => e.auto)) && body.evidence.length && opts.checkEvidence) {
        const checked = await inTime(opts.checkEvidence(ctx.taskId, body.evidence));
        if (checked?.length === body.evidence.length) body.evidence = body.state === "done" ? checked : body.evidence.map((e, i) => (checked[i]!.sha ? { ...e, sha: checked[i]!.sha } : e));
      }
      // D1120: marking a reviewed PR ready that the person's standing words for its Auto cover: done, no card.
      // D1222: last of what takes time: its answer goes back to the task at once, with nothing in between that
      // could make it old, or send the report back and lose it. What the user has to look at is never read here.
      const readied = body.state === "needs_input" ? await core.readyOnWords?.(ctx.taskId, body) : undefined;
      if (readied) {
        body.questions = readied.left;
        ruleNote += ` ${readied.said}`;
        // D1222: every question was kept from the person: what it says it did stays on the record, and it goes on.
        if (!readied.left.length) (body.state = "progress"), (body.spared = true);
      }
      const card = core.tasks.get(ctx.taskId);
      /** Where the report leaves its task. One the person put down stays down: its last words are kept, and wake nothing. */
      const stands = (a: Attention) => {
        if (core.tasks.get(ctx.taskId!)?.attention !== "dropped") core.tasks.setState(ctx.taskId!, a, card?.residency ?? "hot");
      };
      // D609: a helper's task sends the work back with why (returned or declined) before the report:
      // the sender hears it once, in its own place, and the auto outcome that follows is not a second word.
      let backNote = "";
      const back = args?.handoff as { back?: unknown; why?: unknown } | undefined;
      if (back && (back.back === "returned" || back.back === "declined") && typeof back.why === "string" && back.why.trim()) {
        const r = await core.handoffs?.finishForTask(ctx.taskId, back.back, { why: back.why.trim().slice(0, 600), say: true });
        backNote = r ? " The work was handed back to whoever gave it to you, with your reason." : " There was no open hand-off to hand back; nothing was sent.";
      }
      // D339: the same wait said again, with no word from the person since, is not a new report: on
      // hel a phone task said 在等 three times in a row after a Stop (once per note it was told).
      if (!docAgain && sameWaitAgain(core, ctx.taskId, body)) {
        stands(ATTENTION[body.state]);
        return "Already reported: this says the same as your last report, and the user hasn't written since, so nothing new was sent to them. End your turn now; any answer will arrive as a new message.";
      }
      // D437: a result that changed code, or something a Go would send, is read once by another AI first.
      // D587: never a plain done of a turn the person opened in the task: they read it as it came,
      // and a look's message would be a turn they never asked for (one with an ask is still read).
      const plainDirect = body.direct && body.state === "done" && !body.questions.some((q) => q.blocking) && !opts.freshLook?.waiting?.(ctx.taskId);
      if (!plainDirect && opts.freshLook?.take(ctx.taskId, body, docAgain)) {
        const notShown = refused.length ? ` Not shown: ${refused.join("; ")}.` : "";
        return `${docAgain && opts.freshLook.heldWithDocWords ? opts.freshLook.heldWithDocWords : opts.freshLook.heldWords}${notShown}${ruleNote}`; // D1222: what was answered already is said now, not lost with the look
      }
      // The look won't read it: the document's findings go back as the tool's answer (D439).
      if (docAgain) return docAgain.words + (refused.length ? ` Not shown: ${refused.join("; ")}.` : "") + ruleNote;
      // D1222: what was settled without asking is said by Ducter in the next report the person sees, where they can answer it.
      const went = body.state === "progress" ? undefined : core.owedWords?.(ctx.taskId);
      if (went) (body.went = went), (body.summary = `${body.summary}\n\n${went}`);
      core.log.append({ persona, stream: `task:${ctx.taskId}`, origin: "task", kind: "report", body });
      // No reason text: task_state.reason is user-facing copy (decisions.ts sets blocked/failed ones).
      stands(body.state === "done" && core.askedAside?.(ctx.taskId) ? "needs_you" : ATTENTION[body.state]);
      const notShown = refused.length ? ` Not shown: ${refused.join("; ")}.` : "";
      if (body.spared) return `Your report is kept; its questions were not sent.${notShown}${notLetGo}${backNote}${ruleNote}`;
      return body.state === "progress"
        ? `Reported.${notShown}${notLetGo}${backNote}${ruleNote} Keep working.`
        : `Reported.${notShown}${notLetGo}${backNote}${ruleNote} End your turn now; any answer will arrive as a new message.`;
    },
  );
  core.mcp.register("task", "checkpoint", "Record where the work stands after a meaningful step.", (ctx?: { taskId?: string }) => (ctx?.taskId && core.hasList?.(ctx.taskId) ? checkpointOnList : checkpointSchema), async (args, ctx) => {
    if (!ctx.taskId) throw new Error("checkpoint requires a task token");
    const persona = core.tasks.get(ctx.taskId)?.persona;
    // D483: what it owns, as identities (owner/repo#123); anything else isn't a PR and is left out.
    const owns = [...new Set((Array.isArray(args?.owns) ? args.owns : []).map((r: unknown) => prIdentity(String(r))).filter((r: string | undefined): r is string => !!r))].slice(0, 10) as string[];
    core.log.append({
      persona,
      stream: `task:${ctx.taskId}`,
      origin: "task",
      kind: "checkpoint",
      body: { taskId: ctx.taskId, text: String(args?.text ?? "").slice(0, 4000), gitRef: args?.gitRef ? String(args.gitRef) : undefined, ...(owns.length ? { owns } : {}) },
    });
    const thing = typeof args?.thing === "string" ? args.thing.trim() : "";
    if (thing && core.onThing && !core.onThing(ctx.taskId, thing)) return `Checkpoint saved, but nothing open on the list is called “${thing.slice(0, 80)}”: give its name as the list has it.`;
    return owns.length ? `Checkpoint saved. Ducter watches ${owns.join(", ")} for you: new reviews and comments, CI finishing and pushes wake you with the news.` : "Checkpoint saved.";
  });
}
