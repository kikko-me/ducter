// D1222 (design/goal-go.md): the one door a question goes through before it reaches the person. Before a
// card is made, the read in ask-gate.ts says what became of it, and code checks what only facts can say
// (who can write there, whether another task's review of this commit is there, how many went lately):
//   go         a covered step inside work they handed over: Ducter takes it where the task can't, and says so;
//   answer     they answered it already: their words go back to the asker;
//   own        a choice of method that can be undone: the asker takes its own way and says so in its report;
//   waiting    the same matter is in front of them already;
//   asked      they answered this very matter in words, or held it, and nothing is new: no second card;
//   elsewhere  nobody asked could carry a yes out: the asker finds who can, or says what can't be done;
//   ask        the card, as before; on a matter asked before, with what is new.
// Each read is one `ask_read` in the Log. A refusal to ask is given at most twice on one matter: then the
// person sees it. A slow, failed or unsure read is the card.
import type { Bodies, LangTag } from "@ducter/protocol";
import type { AskReadBody, AskReadingBody } from "@ducter/protocol/src/ask-read.ts";
import { words } from "@ducter/protocol";
import { MCP_CALL_WAIT } from "@ducter/protocol/src/harness-facts.ts";
import { askPacket, clip, COVERED_ACTS, readAsk, stepsAre, type AskVerdict, type AskWordsDeps } from "./ask-gate.ts";
import { plainShape, prNumbersIn } from "./decisions.ts";
import { githubNames } from "./goals.ts";
import { cardMark, goAsk, staysIn } from "./silent-go.ts";
import { HOLD, reviewOf } from "./pr-reviewed.ts";
import { isLater, whyWith, type PrFinish } from "./pr-finish.ts";
import type { FinishWhy } from "@ducter/protocol/src/pr-finish.ts";
import type { PrNow, ReadyJudge } from "./ready-go.ts";
import { createStill, type Still } from "./still-true.ts";

/** For a whole report, its reads and its checks together: under what the most impatient agent gives one tool call. */
export const ASK_READ_MS = Math.min(...Object.values(MCP_CALL_WAIT).map((f) => f.value)) - 5_000;
/** More covered steps than this on one hand-over in BURST_MS and the next one is asked (goal-go.md). */
export const BURST = 6;
const BURST_MS = 10 * 60_000;
/** How many times one matter is sent back before the person sees it. */
const BACK_MAX = 2;

type Question = Bodies["report"]["questions"][number];
type Taken = { said: string; left: Bodies["report"]["questions"] };
/** One question on its way to the person, whoever asks it. No taskId: the partner itself. */
interface Asked {
  taskId?: string;
  persona: string;
  q: Question;
  does: string;
  /** Whose outside words its task carries: Ducter takes those steps itself. */
  marked: readonly string[];
  report?: Bodies["report"];
}
/** What a question came to: the person's (left), or an answer for its task. Nothing of it is said before `still` is asked once more. */
interface Settled {
  q: Question;
  left?: Question;
  said?: string;
  v?: AskVerdict;
  still?: Still;
  /** What Ducter did itself: what the task hears of it, which acts, and what came back. */
  did?: { said: string; acts: string[]; v: AskVerdict };
  ms?: number;
  /** Why this one is asked although they let Ducter finish such pull requests: said on the card. */
  because?: { why: FinishWhy; who?: string[] };
}

export interface AskDoor {
  /** A task's questions, before its report is kept: what it hears of those that aren't asked, and those that are. */
  take(taskId: string, body: Bodies["report"], end?: number): Promise<Taken | undefined>;
  /** The partner's own question: what it hears instead of asking, or the question as its card asks it, with what is new since last time, and its read; undefined: it wasn't read. */
  /** `asked`: their words of this turn say to ask them about it (D1278); undefined: nobody could read whether they do. */
  partner(a: { question: string; goLabel: string; reversible?: boolean; goal?: string; persona: string; turn: readonly number[] }, asked?: () => Promise<boolean | undefined>): Promise<{ said: string } | { question: string; askRead?: string } | undefined>;
  /** What went on without a question since the last report the person saw, in one line they can answer; undefined: nothing. */
  owed(taskId: string): string | undefined;
  /** Questions that were being read when Ducter stopped: their report was never kept, so nobody has them. heard: say so once the task has been told. */
  lost(): { taskId: string; text: string; heard: () => void }[];
  /** This question was read and is the person's: the stand-in needn't read it again. */
  read(d: Bodies["decision"]): boolean;
  /** A read made beside this one that found its question to be the person's (D1278). */
  noted(b: AskReadBody): void;
}

export interface AskDoorDeps extends AskWordsDeps {
  on: () => boolean;
  /** They said to ask first, about this task or about everything. */
  asksFirst: (taskId?: string) => boolean;
  ask: () => ((prompt: string) => Promise<{ text: string }>) | undefined;
  /** A step the person already lets go under a kept permission: answered there, never read here. */
  covered: (taskId: string, step: string) => boolean;
  marked: (taskId: string) => readonly string[];
  branchOf: (taskId: string) => string | undefined;
  /** Whether the person can write to this repository; undefined: not known. */
  canWrite: (repo: string) => Promise<boolean | undefined>;
  /** The task is still at it: not ended, dropped, or stopped by the person. */
  live?: (taskId: string) => boolean;
  /** Ducter's own push or draft pull request for a task that can't (D780), read back. by: the person's words it is taken on, and whether they still hold (asked before every try). */
  step: (taskId: string, step: "branch_push" | "pr_open", q: Question, words: string, by: { quote?: string; still: () => boolean }) => Promise<{ ok: boolean; text: string; ref?: string }>;
  pr: (pr: string) => Promise<PrNow | undefined>;
  ready: (taskId: string, pr: string, head: string) => Promise<{ ok: boolean; message: string; ref?: string }>;
  readyJudge: () => ReadyJudge | undefined;
  /** D1227: finishing the person's own reviewed pull requests, on the permission they kept. */
  finish?: () => PrFinish | undefined;
  lang: () => LangTag | undefined;
  now?: () => number;
  waitMs?: number;
}

const SINCE = {
  zh: { new: "和上次问你的不同：" },
  en: { new: "What is new since you were last asked: " },
};
export const sinceLine = (changed: string, lang: LangTag | undefined) => `${words(SINCE, lang).new}${changed}`;

/** A yes to these is a yes to finishing the pull request and to nothing else. */
const FINISH_ACTS = ["approve_or_merge_by_hand", "own_work", "hand_to_own_agent"];
export const onlyFinishes = (acts: readonly string[]) => acts.includes("approve_or_merge_by_hand") && acts.every((x) => FINISH_ACTS.includes(x));
/** Said on the card when they let Ducter finish such pull requests and this one isn't one: why it asks all the same. */
const BECAUSE: Record<"zh" | "en", { line: string; who: Parameters<typeof whyWith>[2]; why: Record<FinishWhy, string> }> = {
  zh: { line: "你让我收尾自己的 PR，这个还是问你：{why}。", who: { one: "「{x}」", join: "、", none: "另一个任务" }, why: {
    unread: "GitHub 试了几次都没读全", unanswered: "复查和评论我试了几次都没读成", renamed: "它的仓库改名了", paths: "它改了工作流、版本号或发版文件", objects: "{who}说它还有问题没解决", question: "关于它还有一个问题在等你回答", over: "它已经不在开着了", draft: "它是草稿", author: "它不是你开的", fork: "它来自别的仓库", access: "你在那个仓库没有写权限", base: "它不是合进默认分支",
    hold: "有标签要求先别合", changes: "有人要求修改", awaiting: "还有人没评审", threads: "还有没解决的讨论", review: "仓库要求先有人评审", cut: "关于它要读的（讨论、任务的汇报、仓库的规矩和合并会触发的工作流）太多，一次读不完", auto: "它已经设了自动合并", way: "看不准这个仓库是怎么合并的",
    conflict: "它和目标分支有冲突", failing: "有检查没过", unchecked: "有检查没跑", blocked: "GitHub 不让合", not_reviewed: "当前提交还没有另一个任务独立复查通过", held: "你或别人跟我说过的话里，有一句可能是要先等等", not_now: "关于它的问题你点过「先不用」", asks_first: "你说过这类先问你", unproven: "从任务的工作副本里看不出提交是谁写的，没法确认复查是独立的", edited: "你自己直接改的几处还没进去", asks: "有人要求等等或修改", named: "仓库规定要由人来批准",
    ships: "合并后可能会发版或部署", refused: "仓库的机器人没收下 /lgtm", failed: "我在 GitHub 上没做成", taken_back: "我收回了刚发的 /lgtm", reviewing: "接了它的{who}还没说结果", unsaid: "接了它的{who}没说结果就结束了", checks: "检查一直没跑完", pushed: "刚有新的提交", moved: "我看的时候它变了", bot: "机器人一直没合",
  } },
  en: { line: "You let me finish your own pull requests. I still ask about this one because {why}.", who: { one: '"{x}"', join: ", ", none: "another task" }, why: {
    unread: "I tried several times and couldn't read all of it on GitHub", unanswered: "I tried several times and couldn't get its review and comments read", renamed: "its repository was renamed", paths: "it changes a workflow, a version or a release file", objects: "{who} says something on it is still open", question: "you still have a question about it to answer", over: "it isn't open any more", draft: "it's a draft", author: "you didn't open it", fork: "it comes from another repository", access: "you can't write to that repository", base: "it doesn't go into the default branch",
    hold: "a label says to hold it", changes: "someone asked for changes", awaiting: "someone hasn't reviewed it yet", threads: "a discussion on it is still open", review: "the repository wants a review first", cut: "there is more to read for it (the discussion, the tasks' reports, the repository's rules, the workflows a merge starts) than fits one reading", auto: "it's already set to merge by itself", way: "I can't tell how this repository merges",
    conflict: "it conflicts with its base branch", failing: "a check failed", unchecked: "a check didn't run", blocked: "GitHub blocks the merge", not_reviewed: "no other task has independently reviewed and passed this commit", held: "something you or someone else told me may mean it should wait", not_now: "you tapped Not now on a question about it", asks_first: "you asked to be asked first", unproven: "the copies the tasks worked in don't show who wrote its commits, so I can't tell that the review is independent", edited: "a line you edited yourself isn't in it yet", asks: "someone asks to wait or for a change", named: "the repository wants a person to approve it",
    ships: "merging it may release or deploy something", refused: "the repository's bot didn't take /lgtm", failed: "what I tried on GitHub didn't go through", taken_back: "I took back the /lgtm I had just posted", reviewing: "{who} was given it and hasn't said how it went", unsaid: "{who} was given it and ended without saying how it went", checks: "its checks still haven't finished", pushed: "it was just pushed to", moved: "it changed while I was looking", bot: "the bot hasn't merged it",
  } },
};

const OWED = {
  zh: { one: "没停下来问你就定了：{a}。不合适就回一句，照你说的改。", quote: "{a}（你说过「{q}」）", undo: "{a}（要改回：{q}）", asked: "{a}，问的是「{k}」", more: "还有 {n} 个，在「替你做过的」里", join: "；" },
  en: { one: "Decided without stopping to ask you: {a}. If any of it isn't what you want, say so and it gets changed.", quote: "{a} (you said “{q}”)", undo: "{a} (to undo: {q})", asked: "{a}, on “{k}”", more: "{n} more, in Done for you", join: "; " },
};
const OWED_MAX = 3;

const STILL = "Only that is covered: a merge or an approval, a push to the main branch, a message to a person, a new or closed issue, publishing, deleting, spending, keys and anything they hold back still have to be asked.";

/** What the asker hears (model-visible). */
export function notAsked(v: AskVerdict, does: string): string {
  const quote = v.quote ? ` ("${v.quote}")` : "";
  const what = clip(does, 300);
  const out = (v.acts ?? []).filter((a) => a !== "own_work");
  // Never more than what was read: the default's own words may hold a step nobody named.
  const only = out.length ? ` This lets you do exactly this and no more: ${stepsAre(out)}.` : "";
  if (v.would === "go") return `Not sent to the user: this is inside work they handed over${quote}. Go ahead with it: ${what}.${only} ${STILL} Say what you did in your next report.`;
  if (v.would === "answer" && v.no) return `Not sent to the user: they answered this already, and it was no${quote}. Don't do it.${v.answer ? ` For this question that means: ${v.answer}` : ""} Go on with what their words leave you; if nothing is left, report that. Don't ask it again.`;
  if (v.would === "answer") return `Not sent to the user: they answered this already${quote}.${v.answer ? ` For this question that means: ${v.answer}` : ` Go ahead: ${what}.`}${only} Keep to every condition in their words. Don't ask it again. ${STILL}`;
  if (v.would === "own") return `Not sent to the user: this is your own choice of method, and it can be undone. Take the way a careful expert takes: ${v.answer} (undone by: ${v.undo}). Say in your report which way you took and why, in one line.`;
  if (v.would === "waiting") return "Not sent to the user: this same question is in front of them already and waits for their answer. Go on with whatever doesn't depend on it, then end your turn; the answer comes to you.";
  if (v.would === "asked") return `Not sent to the user: you asked them this very thing, and they answered: "${v.answer}". Asking it again in other words gets nothing new. That answer gives you no new permission by itself: keep every safeguard and limit that stands, take the soundest way that needs none of them loosened, and get the work done that way; if there is no such way, say plainly in your report what can't be done and why. Ask again only when something is really different, and say what.`;
  return "Not sent to the user: as far as the record shows, a yes couldn't be carried out by you or by Ducter, so asking would only cost them time. Find who or what can do it (another of the user's tasks or computers, a way you haven't tried), and ask again only when a yes would really set it going; if nobody can, say plainly in your report what can't be done and why, and go on with the rest.";
}

/** What the asker of the very card they left hears (model-visible). */
const LEFT_SO = "Not sent to the user: you asked them exactly this, they chose Not now, and they have said nothing about it since. It stays that way: don't do it, and go on with whatever doesn't need it. If something about it is new, ask again and say in the question itself what is new.";

/** What a task hears when Ducter stopped between its question and the card (model-visible). */
export const lostWords = (questions: readonly string[], did: readonly string[] = [], unsure: readonly string[] = []): string =>
  `Ducter restarted while it was taking in your last report, so that report was not kept: nobody has seen what you asked, and no answer is on its way. You asked: ${questions.map((q) => `"${q}"`).join("; ")}.${did.length ? ` Ducter did this for you before it stopped, on the user's words, and it went: ${did.join("; ")}. Don't do it again and don't ask for it.` : ""}${unsure.length ? ` Ducter was in the middle of this when it stopped, and doesn't know whether it went: ${stepsAre(unsure)}. Look on GitHub how it stands before you do or ask anything about it, and never do it twice.` : ""} If it still has to be asked, report it again; if not, go on.`;

export function createAskDoor(o: AskDoorDeps): AskDoor {
  const { log } = o;
  const now = o.now ?? Date.now;
  const began = log.head();
  /** Reads that found a question to be the person's: nobody else answers its card, after a restart too. */
  const theirs = new Set<string>();
  const theirsNow = (b: AskReadBody) => void (b.would === "ask" && b.why !== "no_answer" && b.why !== "silence" && theirs.add(b.id));
  for (const e of log.read({ stream: "asks", kinds: ["ask_read"], limit: 2000 })) theirsNow(e.body as AskReadBody);
  /** Sent back: task and matter -> times. */
  const back = new Map<string, number>();
  const went = new Map<string, number[]>();

  const inTime = async <T>(p: Promise<T>, until: number): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([p, new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error("too slow")), Math.max(0, until - Date.now()))))]);
    } finally {
      clearTimeout(timer);
    }
  };

  const until = () => Date.now() + (o.waitMs ?? ASK_READ_MS);
  const begin = createStill(o);
  /** What changed since the reading began wins. */
  const anew = (v: AskVerdict, still: Still): AskVerdict => ((why) => (v.would !== "ask" && why ? { ...v, would: "ask", why } : v))(still(v));

  /** The read, held to the facts code knows by itself. */
  async function read(end: number, d: Bodies["decision"], more: { persona: string; turn?: readonly number[]; report?: Bodies["report"]; step?: string; branch?: string }) {
    const ask = o.ask();
    if (!ask) return undefined;
    const still = begin(d.taskId);
    const { packet, facts } = await askPacket(o, { body: d, before: log.head() + 1, at: new Date(now()).toISOString(), ...more });
    const t0 = Date.now();
    const v = await readAsk(async (p) => {
      try {
        return (await inTime(ask(p), end)).text;
      } catch (err) {
        console.warn(`[asks] ${(err as Error).message}`);
        return undefined;
      }
    }, packet, facts);
    return { v, packet, facts, still, ms: Date.now() - t0 };
  }

  /**
   * D1292: they tapped Not now on this very card, word for word, and have said nothing to its asker since. Code sees
   * that by itself: a second card of the same words has nothing new to read. With anything new in its words, it asks.
   */
  const leftSo = (q: Question, taskId: string): boolean => {
    const plain = !Object.keys(q).some((k) => !["id", "text", "blocking", "reversible", "default", "step", "repoDir", "branch", "laterPushes", "to", "need", "askRead"].includes(k) && (q as unknown as Record<string, unknown>)[k] !== undefined);
    if (!plain || !q.text.trim()) return false;
    const same = (s: string, t: string) => s.trim() === t.trim() || s.trim().startsWith(`${t.trim()}\n\n`); // Ducter may add its own line after them (D1004)
    const card = log
      .read({ stream: "channel", kinds: ["decision"], text: taskId, limit: 200 })
      .findLast((e) => ((d) => d.taskId === taskId && same(d.question, q.text) && (!q.default?.trim() || d.goLabel.trim() === q.default.trim()))(e.body as Bodies["decision"]));
    if (!card) return false;
    const id = (card.body as Bodies["decision"]).decisionId;
    const end = log.read({ stream: "channel", kinds: ["decision_resolved"], text: id, fromSeq: card.seq, limit: 20 }).findLast((e) => (e.body as Bodies["decision_resolved"]).decisionId === id);
    const r = end?.body as Bodies["decision_resolved"] | undefined;
    if (!end || r?.option !== "hold" || r.by !== "user") return false;
    // Words of theirs since, straight to the task or through the partner: they may have changed their mind.
    return !log.read({ stream: `task:${taskId}`, kinds: ["task_event"], text: '"role":"user"', fromSeq: end.seq, limit: 200 }).some((e) => ((b) => b.role === "user" && ["user", "partner"].includes(b.from ?? "user"))(e.body as Bodies["task_event"]));
  };

  /** On the record, and its question knows its read: a card is matched with what was read by that, never by its words, which may have grown since. */
  const note = (said: AskVerdict, a: Asked, ms: number, more: { ref?: string; done?: true } = {}, shown = a.q.text) => {
    const { part: _p, ...v } = said;
    const body: AskReadBody = { id: `a_${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`, ...(a.taskId ? { taskId: a.taskId } : {}), question: clip(a.q.text, 600), of: cardMark(shown), ...(a.does ? { does: clip(a.does, 300) } : {}), ...v, ...more, ms };
    log.append({ stream: "asks", origin: "system", kind: "ask_read", body });
    if (!more.done) a.q.askRead = body.id;
    theirsNow(body);
  };
  /** Sent back twice already on this matter: the person's. */
  const tired = (v: AskVerdict, a: Asked): AskVerdict => {
    if (v.would !== "waiting" && v.would !== "elsewhere" && v.would !== "asked") return v;
    const k = `${a.taskId ?? `partner|${a.persona}`}|${v.same ?? v.would}`;
    const n = (back.get(k) ?? 0) + 1;
    back.set(k, n);
    return n > (v.would === "asked" ? 1 : BACK_MAX) ? { ...v, would: "ask", why: "again" } : v;
  };
  const burst = (v: AskVerdict): boolean => {
    const k = v.words ?? "";
    const lately = (went.get(k) ?? []).filter((t) => t > now() - BURST_MS);
    went.set(k, lately);
    if (lately.length < BURST) return false;
    went.set(k, []); // asked once; then it goes on
    return true;
  };

  /** They can write to every one of them, and there is one. */
  const writes = async (repos: readonly string[]) => repos.length > 0 && (await Promise.all(repos.map((x) => o.canWrite(x).catch(() => undefined)))).every((x) => x === true);

  /** The pull requests a question names, in full. */
  const prsOf = (text: string, taskId: string, repos: readonly string[]): string[] | undefined => {
    const full = githubNames(text).items;
    const owned = o.owned(taskId);
    const out = prNumbersIn(text).map((n) => full.find((x) => x.endsWith(`#${n}`)) ?? owned.find((x) => x.endsWith(`#${n}`)) ?? (repos.length === 1 ? `${repos[0]}#${n}` : undefined));
    return out.length && out.length <= 4 && out.every(Boolean) ? (out as string[]) : undefined;
  };

  /** Reads one question. Nothing is done yet: a report's questions are read at the same time, and acted on one after the other. */
  async function look(end: number, a: Asked & { taskId: string; report: Bodies["report"] }) {
    const { taskId, q, does, marked, report: body } = a;
    const branch = q.branch ?? o.branchOf(taskId);
    const d: Bodies["decision"] = { decisionId: "-", taskId, question: q.text, goLabel: does || "Go", defaultOption: "hold", reversible: q.reversible, ...(body.look ? { look: { by: body.look.by, left: body.look.left } } : {}) };
    // The rest of a report's own kinds of question (a form, a payment, a sign-in, a device) are read by nobody.
    const plain = !Object.keys(q).some((k) => !["id", "text", "blocking", "reversible", "default", "step", "repoDir", "branch", "laterPushes", "to", "need", "askRead"].includes(k) && (q as unknown as Record<string, unknown>)[k] !== undefined);
    if (!plain || body.stop || body.media?.length || !plainShape({ ...d, look: undefined }) || o.asksFirst(taskId) || (q.step && !marked.length && o.covered(taskId, q.step))) return undefined;
    return read(end, marked.length ? { ...d, untrusted: { from: [...marked] as never } } : d, { persona: a.persona, report: body, ...(q.step ? { step: q.step } : {}), ...(branch ? { branch } : {}) });
  }

  /**
   * What a verdict comes to, for a task's question and the partner's alike: read against what only facts can say,
   * and the steps that are Ducter's to take taken, each on the record the moment it went. Nothing is said yet:
   * `close` does that. Every rule between a reading and an answer is in these two, so no asker goes round one.
   */
  async function settle(end: number, a: Asked, r: Awaited<ReturnType<typeof read>>, taking: (acts: string[]) => void): Promise<Settled> {
    const { taskId, q, does } = a;
    if (!r) return { q, left: q };
    const { still, ms } = r;
    const text = `${q.text}\n${does}`;
    let v = anew(tired(r.v, a), still);
    const did: NonNullable<Settled["did"]> = { said: "", acts: [], v };
    const out = (): Settled => ({ q, v, still, ms, ...(did.acts.length ? { did } : {}), ...(v.would === "ask" ? {} : { said: notAsked(v, does || q.text) }) });
    const asks = () => v.would === "ask";
    const stop = (why: AskVerdict["why"]) => void (asks() || (v = { ...v, would: "ask", why })); // the first reason stands
    const going = () => ((v = anew(v, still)), !asks()); // asked right before each step
    /** It went: written before anything else is read or waited for. A stop after this finds it. */
    const went1 = (acts: string[], said: string, ref?: string) => {
      note({ ...did.v, acts }, a, ms, { done: true, ...(ref ? { ref } : {}) });
      did.acts.push(...acts);
      did.said += said;
    };

    const acts = v.acts ?? [];
    // Finishing a reviewed pull request is always the person's, but for the permission they kept: then Ducter does it
    // itself, by its own look at everything (pr-finish.ts); this reading only says the question is that and no more.
    const finish = o.finish?.();
    if (finish && v.why === "never" && onlyFinishes(acts) && !still()) {
      const prs = prsOf(text, taskId ?? "", r.facts.repos);
      const pr = prs?.length === 1 ? prs[0]! : undefined;
      if (pr && taskId) taking(acts);
      // Out of time here is no end of it: it goes on by itself, and whoever asked hears if it is the person's after all.
      const f = pr ? await inTime(finish.take(pr, a.report), end).catch(() => "going on" as const) : undefined;
      if (f && f !== "going on" && "done" in f) {
        v = { ...v, would: "go", why: "handed", words: `rule:${f.done.standing}`, quote: clip(f.done.words, 90) };
        did.v = v;
        went1(acts, `Not sent to the user: they let Ducter finish their own reviewed pull requests ("${clip(f.done.words, 200)}"). Ducter ${f.done.how === "merge" ? `merged ${pr} at its reviewed commit` : `approved ${pr}, and its repository's bot merges it`}: ${f.done.ref ?? f.done.url}. Don't merge or approve it again. `, f.done.ref ?? f.done.url);
        return out();
      }
      if (f && f !== "going on" && f.why === "over") {
        const { same: _s, ...w } = tired({ ...v, would: "elsewhere", why: "nobody", same: pr! }, a);
        v = w;
        if (!asks()) return { ...out(), said: `Not sent to the user: ${pr} isn't open any more: it was merged or closed already. Read how it ended, and go on with what is left.` };
      } else if (f && (f === "going on" || isLater(f))) {
        const { same: _s, ...w } = tired({ ...v, would: "waiting", why: "open", same: pr! }, a);
        v = w;
        if (!asks()) {
          if (taskId) finish.tell(pr!, taskId);
          return { ...out(), said: `Not sent to the user: they let Ducter finish their own reviewed pull requests, and ${pr} is one. It can't go in this minute (its checks are running, it was just pushed to, its bot has it, another task that was given it hasn't said how it went, the user has a question about it open, or it couldn't be read just now), so Ducter looks again by itself every few minutes${taskId ? " and tells you if it turns out to be the user's to decide" : ""}. Don't merge or approve it yourself. Go on with the rest; if nothing is left, end your turn.` };
        }
      } else if (f) return { ...out(), because: { why: f.why, ...(f.who ? { who: f.who } : {}) } };
    }
    // D1254: let go only because it is work that stays inside: then it must be, by its words too. A step that was read
    // as one goes by the person's own words for it, or their permission, as before.
    if ((v.would === "go" || v.would === "own") && !v.part && acts.every((x) => x === "own_work") && !staysIn(goAsk({ ...q, default: does }), { of: cardMark(q.text), ...(v.inside ? { inside: true as const } : {}) })) stop("never");
    if ((v.would !== "go" && v.would !== "answer") || v.no) return out();
    const leaves = acts.filter((x) => x !== "own_work");
    const names = githubNames(text).repos;
    const repos = names.length ? names : r.facts.repos;
    const steps: string[] = taskId && a.marked.length ? acts.filter((x) => x === "push_own_branch" || x === "open_pr") : [];
    // Only some of the steps were named by both readings: Ducter may take those itself. Whoever is told to go
    // ahead would do all its question says.
    if (v.part && !(taskId && leaves.length && leaves.every((x) => x === "mark_ready" || steps.includes(x)))) stop("unproven");
    // Taking a draft out of draft is Ducter's own step, for the task whose work it is.
    if (leaves.includes("mark_ready") && !taskId) stop("write_access");
    if (leaves.some((x) => x !== "hand_to_own_agent") && !(await inTime(writes(repos), end).catch(() => false))) stop("write_access");
    if (going() && leaves.length && burst(v)) stop("burst");
    if (taskId && going() && acts.includes("mark_ready")) {
      const got = await makeReady(end, taskId, a.report, prsOf(text, taskId, repos), () => going() && (taking(["mark_ready"]), true));
      if (typeof got === "string") {
        const k = `${taskId}|ready|${got}`;
        const again = asks() || back.has(k);
        stop("not_reviewed");
        if (got && !again) {
          back.set(k, 1);
          return { ...out(), said: `Not sent to the user: marking a pull request ready is inside work they handed over, once another task than its writer has reviewed its present commit and nothing is left to fix. Ducter found no such review (${got}). Get it reviewed, with the reviewer naming that commit in its report, then ask again. If only the user can settle it, ask once more and it goes to them. Meanwhile go on with the rest.` };
        }
      } else went1(["mark_ready"], `${got.message} Ducter did it: the user handed this over. `, got.ref);
    }
    // The time for the whole report is up: whoever asked may have given up on the answer, so nothing more goes out.
    if (steps.length && Date.now() > end) stop("no_answer");
    if (taskId && steps.length && going()) {
      taking(steps);
      const got = await o.step(taskId, steps.includes("open_pr") ? "pr_open" : "branch_push", q, text, { ...(v.quote ? { quote: v.quote } : {}), still: going }).catch((err: Error) => ({ ok: false, text: err.message, ref: undefined }));
      if (!got.ok) stop("failed");
      else went1(steps, `${got.text} Don't push or open it yourself. `, got.ref);
    }
    if (leaves.length && (did.acts.length || !asks())) went.set(v.words ?? "", [...(went.get(v.words ?? "") ?? []), now()]);
    return out();
  }

  /** The last look, then the record and the answer: together, with no wait between them and the asker's ear. */
  function close(a: Asked, s: Settled): { said?: string; left?: Question } {
    const { q, still, did } = s;
    if (!s.v || !still) return { left: q };
    const put = (v: AskVerdict) => note(v, a, s.ms ?? 0);
    const told = s.said !== undefined && s.v.would === "ask" ? s.said : undefined; // sent back to have it reviewed first
    const why = still(s.v);
    const v: AskVerdict = s.v.would !== "ask" && why ? { ...s.v, would: "ask", why } : s.v;
    if (told && !why) return put(v), { said: told };
    if (did) {
      // What Ducter did is on the record already, that and no more, whatever became of the rest.
      const rest = (did.v.acts ?? []).filter((x) => !did.acts.includes(x));
      const leaves = rest.some((x) => x !== "own_work");
      const over = v.would === "ask";
      if (leaves) put({ ...v, acts: rest });
      if (over && leaves) return { said: did.said.trim(), left: q };
      return { said: `${did.said}${over ? "Something has changed since: go by the user's latest words for the rest." : rest.length && !v.part ? notAsked({ ...v, acts: rest }, a.does || q.text) : STILL}` };
    }
    if (v.would !== "ask") return put(v), { said: s.said ?? notAsked(v, a.does || q.text) };
    const b = words(BECAUSE, o.lang());
    const more = [...(v.same && v.changed ? [sinceLine(v.changed, o.lang())] : []), ...(s.because ? [b.line.replace("{why}", () => whyWith(b.why[s.because!.why], s.because!.who, b.who))] : [])];
    const text = [q.text, ...more].join("\n\n");
    note(v, a, s.ms ?? 0, {}, text);
    return { left: more.length ? { ...q, text } : q };
  }

  /** Marked ready by Ducter, each at the commit another task reviewed; a string: which one has no such review. */
  async function makeReady(end: number, taskId: string, body: Bodies["report"] | undefined, prs: string[] | undefined, going: () => boolean): Promise<{ message: string; ref: string } | string> {
    const judge = o.readyJudge();
    if (!prs || !judge) return "";
    const drafts: { pr: string; now: PrNow }[] = [];
    for (const pr of prs) {
      const x = await inTime(o.pr(pr), end).catch(() => undefined);
      if (!x) return "";
      if (x.open && x.draft) drafts.push({ pr, now: x });
    }
    if (drafts.length !== 1) return "";
    const { pr, now: x } = drafts[0]!;
    if (x.labels.some((l) => HOLD.test(l))) return "";
    const r = reviewOf(o, pr, x.head, x.branch, body);
    const at = `${pr} at ${x.head.slice(0, 10)}`;
    if (!r || !(await inTime(judge({ pr, head: x.head, reviews: r.reviews }), end).catch(() => false))) return Date.now() > end ? "" : at;
    if (!going()) return "";
    const done = await o.ready(taskId, pr, x.head);
    return done.ok && done.ref ? { message: done.message, ref: done.ref } : "";
  }

  return {
    owed(taskId) {
      const seen = log.read({ stream: `task:${taskId}`, kinds: ["report"], limit: 200 }).findLast((e) => (e.body as Bodies["report"]).state !== "progress")?.seq ?? 0;
      const each = log.read({ stream: "asks", kinds: ["ask_read"], fromSeq: seen + 1, text: taskId, limit: 200 }).map((e) => e.body as AskReadBody).filter((b) => b.taskId === taskId && (b.would === "go" || b.would === "own" || (b.would === "answer" && !b.no)));
      // A question done in parts is said once.
      const all = each.filter((b, i) => !each.slice(i + 1).some((x) => x.question === b.question));
      if (!all.length) return undefined;
      const w = words(OWED, o.lang());
      const put = (t: string, a: string, q: string) => t.replace("{a}", () => a).replace("{q}", () => q);
      const one = (b: AskReadBody) => {
        const end = (s: string, n: number) => clip(s, n).replace(/[。.;；\s]+$/u, "");
        // What was decided, and on which question: the question alone tells them nothing to judge.
        const what = b.would !== "go" && b.answer ? w.asked.replace("{k}", () => end(b.question, 60)).replace("{a}", () => end(b.answer!, 90)) : end(b.does || b.question, 90);
        return b.would === "own" ? (b.undo ? put(w.undo, what, clip(b.undo, 60)) : what) : b.quote ? put(w.quote, what, clip(b.quote, 40)) : what;
      };
      const rest = all.length - OWED_MAX;
      return put(w.one, [...all.slice(-OWED_MAX).map(one), ...(rest > 0 ? [w.more.replace("{n}", String(rest))] : [])].join(w.join), "");
    },
    lost() {
      const last = new Map(log.read({ stream: "asks", kinds: ["ask_reading"], limit: 200 }).map((e) => [(e.body as AskReadingBody).taskId, e]));
      return [...last.values()].flatMap((e) => {
        const b = e.body as AskReadingBody;
        if (b.told || e.seq > began || log.read({ stream: `task:${b.taskId}`, kinds: ["report"], fromSeq: e.seq + 1, limit: 1 }).length) return [];
        const last = log.read({ stream: `task:${b.taskId}`, kinds: ["report"], beforeSeq: e.seq, limit: 1 })[0]?.seq ?? 0;
        const did = log.read({ stream: "asks", kinds: ["ask_read"], fromSeq: last + 1, text: b.taskId, limit: Number.MAX_SAFE_INTEGER }).filter((x) => ((y) => y.taskId === b.taskId && y.done === true)(x.body as AskReadBody));
        const unsure = did.some((x) => x.seq > e.seq) ? [] : b.taking ?? [];
        return [{ taskId: b.taskId, text: lostWords(b.questions, did.map((x) => ((y) => `${stepsAre(y.acts ?? [])}${y.ref ? ` (${y.ref})` : ""}`)(x.body as AskReadBody)), unsure), heard: () => void log.append({ stream: "asks", origin: "system", kind: "ask_reading", body: { ...b, told: true } }) }];
      });
    },
    read: (d) => !!d.askRead && theirs.has(d.askRead),
    async take(taskId, whole, by) {
      if (whole.state !== "needs_input") return undefined;
      const no = whole.media?.length || whole.look || whole.stop ? [] : whole.questions.filter((q) => leftSo(q, taskId));
      const blocked = whole.questions.some((q) => q.blocking && q.text.trim());
      const body = no.length ? { ...whole, questions: whole.questions.filter((q) => !no.includes(q)) } : whole;
      const first = no.length ? [no.length > 1 ? `${LEFT_SO} (${no.map((q) => `"${clip(q.text, 200)}"`).join("; ")})` : LEFT_SO] : [];
      // Of what is left, only a question that asks somebody makes a card.
      const rest = body.questions.some((q) => q.text.trim() && (q.blocking || !blocked)) ? body.questions : [];
      if (no.length && (!rest.length || !o.on())) return { said: first[0]!, left: rest };
      if (!o.on()) return undefined;
      const blocking = body.questions.filter((q) => q.blocking && q.text.trim());
      const mine = new Set(blocking.length ? blocking : body.questions.filter((q) => q.text.trim()));
      if (!mine.size) return undefined;
      const end = Math.min(by ?? Infinity, until());
      const reading = (taking?: string[]) => void log.append({ stream: "asks", origin: "system", kind: "ask_reading", body: { taskId, questions: [...mine].map((q) => clip(q.text, 600)), ...(taking ? { taking } : {}) } });
      reading();
      const failed = (q: Question) => (err: Error): Settled => (console.warn(`[asks] ${taskId}: ${err.message}`), { q, left: q });
      const from = { taskId, persona: log.read({ stream: `task:${taskId}`, kinds: ["task_open"], limit: 1 })[0]?.persona ?? "default", marked: o.marked(taskId), report: body };
      const asked = (q: Question) => ({ ...from, q, does: q.default?.trim() ?? "" });
      const reads = new Map([...mine].map((q) => [q, look(end, asked(q)).catch((err: Error) => (console.warn(`[asks] ${taskId}: ${err.message}`), undefined))] as const));
      const all: Settled[] = [];
      for (const q of body.questions) all.push(mine.has(q) ? await settle(end, asked(q), await reads.get(q), reading).catch(failed(q)) : { q, left: q });
      // One question's checks take time too: every answer is looked at again once all of them are in.
      const said: string[] = [...first];
      const left: Question[] = [];
      let new_ = false;
      for (const s of all) {
        const r = close(asked(s.q), s);
        if (r.said) said.push(r.said);
        if (r.left) left.push(r.left), (new_ ||= r.left !== s.q);
      }
      // Only questions that ask nobody are left: they went with the ones answered.
      const still = left.some((q) => q.blocking || !blocking.length) ? left : [];
      return said.length || new_ ? { said: said.join("\n"), left: still } : undefined;
    },
    noted: theirsNow,
    async partner(a, first) {
      const d: Bodies["decision"] = { decisionId: "-", question: a.question, goLabel: a.goLabel, defaultOption: "hold", reversible: a.reversible === true, ...(a.goal ? { goal: a.goal } : {}) };
      if (!o.on() || o.asksFirst() || !plainShape(d)) return undefined;
      const end = until();
      const asked: Asked = { persona: a.persona, q: { id: "-", text: a.question, blocking: true, reversible: d.reversible }, does: a.goLabel, marked: [] };
      const failed = (err: Error) => void console.warn(`[asks] ${err.message}`);
      const s = await read(end, d, { persona: a.persona, turn: a.turn }).then((r) => settle(end, asked, r, () => {})).catch(failed);
      if (!s?.v) return undefined;
      // D1278: said to ask about it, so nothing else they said is taken for the go. Last, and only for what would go
      // on without them: a no of theirs, a card that waits already and any hold stand as they were read.
      const goes = s.v.would === "go" || s.v.would === "own" || (s.v.would === "answer" && !s.v.no);
      // Not knowing whether they said so is no no: that is asked too.
      const theySaid = goes && !s.did && first ? await first() : false;
      if (theySaid !== false) (s.v = { ...s.v, would: "ask", why: theySaid ? "held" : "unread" }), delete s.said;
      const r = close(asked, s);
      return r.left ? { question: r.left.text, ...(asked.q.askRead ? { askRead: asked.q.askRead } : {}) } : { said: r.said! };
    },
  };
}
