// D780: a task opened from content that isn't the person's own words carries `untrusted`,
// with where that content came from. Code sets it, from facts the Log and the partner's turn
// already hold (a forwarded or shared message, someone else's words in a chat thread, another
// agent's message, a page or an account read in that turn); never the model's judgment alone
// (principle 21: this is an invariant, not a meaning). Work the person's own task hands to their helper
// is theirs and brings only the mark that task has (D1217). The mark is sticky: a retitle, a switch of
// agent or a restart keeps it, and nothing clears it.
//
// What it changes: such a task can't push its branch or open or merge a PR by itself. Its own
// `git push` meets a pre-push hook and its `gh pr create|merge|ready` meets a gh shim (both only in
// its own environment, runner push-gate.ts); it asks instead (report_to_main, step branch_push or
// pr_open), and on the person's own Go Ducter pushes the branch (and opens the PR) through its own
// path. No standing go, no Always do this, no default and no voice Go answers that card: an
// untrusted source asking for an outward effect is the floor (D61 GQ5).
import type { LangTag } from "./lang.ts";
import { words } from "./lang.ts";

/**
 * Where untrusted content came from (code's facts, never words):
 * web: a page read in the turn (a quick web look); account: something read from one of the
 * person's connected accounts (mail, documents, calendars: a connection read); forwarded: a
 * message the person forwarded; shared: something shared in from another app; chat: other
 * people's words in a chat-app thread; agent: another agent's message (Bridge).
 */
export type UntrustedFrom = "web" | "account" | "forwarded" | "shared" | "chat" | "agent";
export const UNTRUSTED_FROM: readonly UntrustedFrom[] = ["web", "account", "forwarded", "shared", "chat", "agent"];

/** The mark a task carries (task_open, TaskCard) and its push card carries (decision). */
export interface TaskUntrusted {
  /** Where the content came from, each once, in UNTRUSTED_FROM's order. */
  from: UntrustedFrom[];
}

/**
 * The steps a marked task can't take by itself: Ducter takes them on the person's own Go.
 * D1065: every step the gate refuses has one here, so a Go always does what it said (hel
 * 2026-12-15, taihxcyi: a Go to "mark #13993 ready" had no step, did nothing, and the task waited two days).
 */
export type GatedStep = "branch_push" | "pr_open" | "pr_ready";
export const GATED_STEPS: readonly GatedStep[] = ["branch_push", "pr_open", "pr_ready"];

/** The variable that turns the gate on in a task's own environment (its value: the `from` list). */
export const UNTRUSTED_ENV = "DUCTER_UNTRUSTED";

/**
 * D939 (A): beside the mark, the refs an Auto's own task may push by itself (its applied file's
 * `ducter: push`, one `<owner>/<repo> <ref-pattern>` per line). The pre-push hook checks every ref
 * against them; empty or absent, it refuses as before. PRs and merges stay gated either way.
 */
export const PUSH_ALLOW_ENV = "DUCTER_PUSH_ALLOW";

/** A clean mark from anything (a Log body, a client frame): known kinds only, each once, in order; undefined when none. */
export function untrustedOf(raw: unknown): TaskUntrusted | undefined {
  const xs = (raw as { from?: unknown } | undefined)?.from;
  if (!Array.isArray(xs)) return undefined;
  const from = UNTRUSTED_FROM.filter((k) => xs.includes(k));
  return from.length ? { from } : undefined;
}

/** Two marks as one (a task already marked that reads more keeps both). */
export function untrustedJoin(a: TaskUntrusted | undefined, b: TaskUntrusted | undefined): TaskUntrusted | undefined {
  return untrustedOf({ from: [...(a?.from ?? []), ...(b?.from ?? [])] });
}

/** The env value: the kinds, comma-joined (the hook and the shim name them back to the agent). */
export function untrustedEnvValue(u: TaskUntrusted): string {
  return u.from.join(",");
}

interface UntrustedWords {
  /** Each source, as the card says it after "started from". */
  from: Record<UntrustedFrom, string>;
  /** The list's joiner ("、" / ", "), and the last one's (" and "). */
  sep: string;
  last: string;
  /** The card's line: {from} the list. */
  line: string;
}

const W: { en: UntrustedWords } & Partial<Record<LangTag, UntrustedWords>> = {
  en: {
    from: {
      web: "a web page you didn't write",
      account: "an email or document you didn't write",
      forwarded: "a forwarded message you didn't write",
      shared: "something shared from another app that you didn't write",
      chat: "someone else's message in a chat",
      agent: "another agent's message",
    },
    sep: ", ",
    last: " and ",
    line: "This one came from {from}, so it asks before anything goes out.",
  },
  zh: {
    from: {
      web: "一个网页",
      account: "一封邮件或文档",
      forwarded: "一条转发来的消息",
      shared: "从别的应用分享来的东西",
      chat: "别人发来的消息",
      agent: "另一个 agent 的消息",
    },
    sep: "、",
    last: "和",
    line: "这事是从{from}来的，内容不是你写的，所以推送之前先问你一声。",
  },
};

/** The Go card's plain why, in the person's language (glossary: 这事是从…来的 / This one came from). */
export function untrustedLine(u: TaskUntrusted, lang: LangTag | undefined): string {
  const w = words(W, lang);
  const xs = u.from.map((k) => w.from[k]);
  const list = xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(w.sep)}${w.last}${xs[xs.length - 1]}`;
  return w.line.replace("{from}", list);
}

/** Whether the folder and branch a question names are the task's own working copy, so its own branch is meant (D1277). One reading for the card, the push and the computer it runs on. */
export function ownBranchAt(place: import("./index.ts").Place | undefined, at: { dir: string; branch: string }): boolean {
  if (place?.kind !== "repo" || !place.branch || at.branch.trim() !== place.branch) return false;
  const flat = (p: string) => p.trim().replace(/\\/g, "/").replace(/\/+$/, "");
  const dir = flat(at.dir);
  return !/(^|\/)\.\.(\/|$)/.test(dir) && [place.worktree, place.repoPath].some((p) => !!p && (dir === flat(p) || dir.startsWith(`${flat(p)}/`)));
}
