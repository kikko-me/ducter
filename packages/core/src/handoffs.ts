// D609: a hand-off is a thing, not a message. One record per item, in the home's Log: given → taken
// → done | returned | declined, plus unclaimed after HELPER_TAKE_MS. Every local door (open_pr's
// hand_to, keep_change hand, a helper's own agent_message) and Bridge mail to a helper in any Space
// comes through here, so a second hand-off of the same item to the same helper merges into the open
// record and is never a second one. "Taken" is only a claim by one of the helper's tasks; a record is
// never left silent: an outcome is said back to the sender (a task by task_send, an agent in its
// Space), and an untaken one is said to the person once by the partner.
import { randomUUID } from "node:crypto";
import type { UntrustedFrom } from "@ducter/protocol/src/untrusted.ts";
import type { Bodies, Helper, LogEvent } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { detect, words, type LangTag } from "@ducter/protocol/src/lang.ts";
import { helperQuestions, handoffIds, handoffItem, handoffItems, handoffKey, handoffStateWord, HANDOFF_TERMINAL, HANDOFF_WORDS, type HandoffBody, type HandoffFrom, type HandoffItem, type HandoffSettle, type HandoffTo, type HandoffWaits, type HandPart, type HandRefused } from "@ducter/protocol/src/handoff.ts";
import type { AutoTake } from "./auto-take.ts";
import { HELPER_TAKE_MS, isHelperWork, localHandoff, LOCAL_MSG } from "@ducter/protocol/src/helpers.ts";

export interface Handoffs {
  /** The latest step of every record, oldest first. */
  all(): HandoffBody[];
  get(handoffId: string): HandoffBody | undefined;
  byMessage(messageId: string): HandoffBody | undefined;
  open(): HandoffBody[];
  ofTask(taskId: string): HandoffBody | undefined;
  ofHelper(helperId: string): HandoffBody[];
  /** A local door handed work to a helper: writes the record and (when it is new) the arrival that wakes it. */
  giveLocal(a: { helper: Helper; text: string; /** D1135 */ goal?: string; fromTask?: string; fromTaskTitle?: string; fromName: string; head?: string; item?: Partial<HandoffItem>; ask?: string; persona?: string; at?: string; /** D837: the work came from a teammate in a chat-app thread. */ fromChat?: import("@ducter/protocol").HandoffFromChat; /** D1217 */ outside?: readonly UntrustedFrom[]; /** D1252: the person's own words this turn ask for it. */ asked?: boolean }): { handoff: HandoffBody; created: boolean; message?: LogEvent<"bridge_msg">; /** D1252: the Auto's task that has it already, told these words. */ took?: string; /** D1252: the person stopped that task: the words wait there. */ stopped?: true; /** D1252: nothing was opened or passed on. */ refused?: HandRefused; /** The parts that weren't, each with why. */ notTaken?: HandPart[]; /** Handed, and waiting for this. */ waits?: HandoffWaits };
  /** D1252: why the person's own work has not been taken yet, when Ducter knows. */
  waiting(handoffId: string): HandoffWaits | undefined;
  /** D1252: the Auto's task that did this item before and can go on with it. */
  before(helperId: string, item: HandoffItem): string | undefined;
  /** D1252: the record that says the person ended this one's item at the Auto. */
  endedByThem(h: HandoffBody): HandoffBody | undefined;
  /** D1252: its task has the first `n` of its words; `after`: where the Log was as they went. */
  reached(handoffId: string, n: number, after: number): void;
  /** D1252: over the Auto's cap: which card asks about them. */
  capAsked(ids: readonly string[], decisionId: string): void;
  /** D1252: another task carries on for the one that had it; `all`: it is finished already, so nothing is said to it. */
  moved(handoffId: string, taskId: string, all: boolean): void;
  /** D924: every record one message is the arrival of. */
  ofMessage(messageId: string): HandoffBody[];
  /** Bridge mail to a helper, already logged as bridge_msg: records it as work or merges it. */
  givenAgent(a: { body: Bodies["bridge_msg"]; at: string; persona?: string; /** D856: the item's title when the words aren't it. */ title?: string }): HandoffBody | undefined;
  /** A helper's task took the record one of its messages is the arrival of. */
  claim(messageId: string, taskId: string, at?: string): HandoffBody | undefined;
  /** Done, returned, declined or withdrawn; `say` sends the outcome back to the sender (default true). */
  finish(handoffId: string, state: "done" | "returned" | "declined" | "withdrawn", o?: { why?: string; outcome?: string; say?: boolean; at?: string }): Promise<HandoffBody | undefined>;
  finishForTask(taskId: string, state: "done" | "returned" | "declined" | "withdrawn", o?: { why?: string; outcome?: string; say?: boolean; at?: string }): Promise<HandoffBody | undefined>;
  wake(handoffId: string, at?: string): HandoffBody | undefined;
  withdraw(handoffId: string, o?: { say?: boolean; at?: string }): Promise<HandoffBody | undefined>;
  /** The person was told once that nobody took it; true when this call marked it. */
  unclaim(handoffId: string, at?: string): boolean;
  /** Given records past HELPER_TAKE_MS that were never said unclaimed. */
  dueUnclaimed(now: number): HandoffBody[];
  /** D633: a PR's or an issue's true state read from GitHub by the holdings path: merged/closed settles
   *  its open hand-offs exactly as D628 does, whether or not Ducter ever watched the PR itself. */
  observeGithub(ref: string, state: "open" | "merged" | "closed", kind: "pr" | "issue"): void;
  /** The partner's way back to the agent a record came from (its Space and D595 reply route). */
  setTellAgent(fn: ((h: HandoffBody, text: string) => Promise<boolean>) | undefined): void;
}

const newId = () => `ho_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
/** D856: a bound channel's thread is one item, named by its first words, whatever they link. */
const boundItem = (b: Bodies["bridge_msg"], title?: string): HandoffItem => ({ kind: "text", ref: `bound:${b.binding!.conversation}`, title: title ?? handoffItem({ text: b.text }).title ?? b.binding!.via.channel });
const iso = (ms: number) => new Date(ms).toISOString();
const DAY = 86_400_000;
/** D1252: the person's own words and anybody else's on one item are two records, even from one sender. */
const keyOf = (h: Pick<HandoffBody, "from" | "to" | "item" | "own">) => `${h.own ? "own|" : ""}${handoffKey(h.from, h.to, h.item)}`;

export function createHandoffs(o: {
  log: LogStore;
  helper: (id: string) => Helper | undefined;
  now: () => number;
  /** Tell the task that gave it something (the runner's send, or a note into a finished task). */
  tellTask?: (taskId: string, text: string) => Promise<boolean>;
  /** The partner's answer into the sender's Space; absent in a home with no partner. */
  tellAgent?: (h: HandoffBody, text: string) => Promise<boolean>;
  /** D837: a record was taken by one of the receiver's tasks (the fact the teammate's one line
   *  waits for). The teammate is told 交给 {auto} 了 only here, never before "taken". */
  onTaken?: (h: HandoffBody) => void;
  /** The language a record's words read as, for the outcome said back to an agent. */
  lang?: () => string;
  /** A task's title, for the sender a view shows. */
  taskTitle?: (taskId: string) => string | undefined;
  /** D1252: the person's own hand-over covers this one: what was asked about it is no longer asked. */
  onCovered?: (h: HandoffBody) => void;
  onChange?: () => void;
  /** Read the bridge_msg events already in the Log into records (D609's migration). Default true. */
  backfill?: boolean;
  /** D1135: the person's goal a new hand-off carries: the giving task's, or a goal the door already read. */
  goalOf?: (a: { from: HandoffFrom; messageId?: string; item: HandoffItem; goal?: string }) => string | undefined;
  /** D1252: how the person's own work is taken by the Auto itself (auto-take.ts); absent: every arrival wakes the partner. */
  take?: () => AutoTake | undefined;
  /** D628: an issue's true state, read from GitHub once a PR in its repository merged. */
  issueState?: (ref: string) => Promise<HandoffSettle | undefined>;
}): Handoffs {
  const { log } = o;
  const byId = new Map<string, HandoffBody>();
  let inOrder: HandoffBody[] | undefined; // `all`, asked for once a task: sorted again only when one changed
  const latestByKey = new Map<string, string>();
  const byMessage = new Map<string, string>();
  // D924: one message can hand several items (three PR links): each is its own record.
  const allByMessage = new Map<string, Set<string>>();
  let tellAgent = o.tellAgent;
  let backfilling = false;
  // D628: the true state of a PR, from Ducter's own owned look. A hand-off about it settles
  // by itself when it merges or closes; code reads the fact, never the words around it.
  const prState = new Map<string, { state?: "open" | "merged" | "closed" | "not_ours"; letGo?: boolean }>();
  const byPr = (ref: string) => prState.get(ref.trim().toLowerCase());

  const remember = (h: HandoffBody) => {
    byId.set(h.handoffId, h);
    inOrder = undefined;
    latestByKey.set(h.key, h.handoffId);
    for (const m of [...(h.messages ?? []), ...(h.from.messageId ? [h.from.messageId] : [])]) {
      if (!byMessage.has(m)) byMessage.set(m, h.handoffId);
      const all = allByMessage.get(m) ?? new Set<string>();
      all.add(h.handoffId);
      allByMessage.set(m, all);
    }
  };

  // D645 (private research, 2026-11-27 §3.7, B7): one record per `repo#n`. Older homes (hel, 11-26) made two
  // for one item, `issue:…` and `pr:…`; they are one record when read, never rewritten in the Log.
  const RANK: Record<HandoffBody["state"], number> = { settled: 9, done: 8, declined: 7, returned: 7, withdrawn: 6, taken: 5, unclaimed: 4, given: 3 };
  const mergeOld = (a: HandoffBody, b: HandoffBody): HandoffBody => {
    const [win, lose] = RANK[b.state] > RANK[a.state] || (RANK[b.state] === RANK[a.state] && b.at > a.at) ? [b, a] : [a, b];
    const adds = [...(a.adds ?? []), ...(b.adds ?? [])].sort((x, y) => x.at.localeCompare(y.at));
    return {
      ...lose,
      ...win,
      givenAt: a.givenAt < b.givenAt ? a.givenAt : b.givenAt,
      messages: [...new Set([...(a.messages ?? []), ...(b.messages ?? []), ...(a.from.messageId ? [a.from.messageId] : []), ...(b.from.messageId ? [b.from.messageId] : [])])],
      ...(adds.length ? { adds } : {}),
      ...(win.taskId || lose.taskId ? { taskId: win.taskId ?? lose.taskId } : {}),
      ...(win.why || lose.why ? { why: win.why ?? lose.why } : {}),
      ...(win.outcome || lose.outcome ? { outcome: win.outcome ?? lose.outcome } : {}),
      ...(win.settledBy || lose.settledBy ? { settledBy: win.settledBy ?? lose.settledBy } : {}),
      ...(win.unclaimedAt || lose.unclaimedAt ? { unclaimedAt: win.unclaimedAt ?? lose.unclaimedAt } : {}),
      ...(win.wakeAt || lose.wakeAt ? { wakeAt: [win.wakeAt, lose.wakeAt].filter(Boolean).sort().at(-1) } : {}),
    };
  };
  {
    const byNorm = new Map<string, { h: HandoffBody; n: number }[]>();
    let n = 0;
    for (const e of log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["handoff"] })) {
      const h = e.body as HandoffBody;
      const key = keyOf(h);
      const list = byNorm.get(key) ?? [];
      // Only the old issue:/pr: pair for one GitHub number is one item; a later re-give of the same
      // kind is a new ask and keeps its own record.
      const i = h.own ? -1 : list.findIndex((x) => x.h.item.kind !== h.item.kind);
      if (i >= 0) list[i] = { h: mergeOld(list[i]!.h, { ...h, key }), n: n++ };
      else list.push({ h: { ...h, key }, n: n++ });
      byNorm.set(key, list);
    }
    // As they were written: the newest word on a record is the one that holds, whatever key it stood under.
    for (const { h } of [...byNorm.values()].flat().sort((a, b) => a.n - b.n)) remember(h);
  }
  for (const e of log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["owned_news"] })) {
    const b = e.body as Bodies["owned_news"];
    if (b?.pr) prState.set(b.pr.toLowerCase(), { state: b.seen?.state, ...(b.seen?.letGo ? { letGo: true } : {}) });
  }

  const put = (h: HandoffBody): HandoffBody => {
    const copy: HandoffBody = { ...h, ...(h.messages ? { messages: [...h.messages] } : {}), ...(h.adds ? { adds: h.adds.map((x) => ({ ...x })) } : {}) };
    const persona = o.helper(h.to.helper)?.persona;
    log.append({ stream: "channel", origin: "system", kind: "handoff", body: copy, ...(persona ? { persona } : {}) } as never);
    remember(copy);
    o.onChange?.();
    return copy;
  };

  /** D628: settle a record about a PR from the world's own state; never a message to anyone. */
  const settle = (h: HandoffBody, by: HandoffSettle): HandoffBody =>
    HANDOFF_TERMINAL.has(h.state) ? h : put({ ...h, state: "settled", at: iso(o.now()), settledBy: by });

  const giversOf = (h: HandoffBody): string[] => [...new Set([h.from.task, ...(h.adds ?? []).map((x) => x.task)].filter((x): x is string => !!x))];
  const prOver = (item: HandoffItem) => GITHUB_REF.test(item.ref) && ["merged", "closed"].includes(byPr(item.ref)?.state ?? "");
  const GITHUB_REF = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+#\d+$/;
  const settleIfOver = (h: HandoffBody): HandoffBody => {
    // D645 (private research, 2026-11-27 §3.7, B7): repo#n is one item, so either the PR's merge/close or the
    // issue's close settles it, whichever kind the record was first written as.
    if (!GITHUB_REF.test(h.item.ref)) return h;
    const p = byPr(h.item.ref);
    return p?.state === "merged" || p?.state === "closed" ? settle(h, p.state) : h;
  };

  const settleAll = () => {
    for (const h of [...byId.values()]) if (!HANDOFF_TERMINAL.has(h.state)) settleIfOver(h);
  };

  const settleIssues = async (repo?: string) => {
    if (!o.issueState) return;
    for (const h of [...byId.values()]) {
      if (h.state !== "given" && h.state !== "unclaimed" && h.state !== "taken") continue;
      if (!GITHUB_REF.test(h.item.ref)) continue;
      const [owner] = h.item.ref.split("#");
      if (repo && owner?.toLowerCase() !== repo.toLowerCase()) continue;
      const by = await o.issueState(h.item.ref).catch(() => undefined);
      const cur = byId.get(h.handoffId);
      if (by && cur && !HANDOFF_TERMINAL.has(cur.state)) settle(cur, by);
    }
  };

  const openOf = (h: HandoffBody | undefined): h is HandoffBody => !!h && !HANDOFF_TERMINAL.has(h.state);

  const byKey = (key: string) => {
    const id = latestByKey.get(key);
    return id ? byId.get(id) : undefined;
  };

  /** The record a new hand-off joins: the open one under its key, if any. */
  const sameFrom = (x: HandoffFrom, y: HandoffFrom) =>
    x.task ? x.task === y.task : !y.task && x.agent === y.agent && (x.space ?? "") === (y.space ?? "") && (x.chat ?? "") === (y.chat ?? "") && (x.who ?? "") === (y.who ?? "") && (x.binding ?? "") === (y.binding ?? "");
  /** D1217: asking for it now never makes someone else's words the person's. A record from before it was kept, by who gave it. */
  const outsideOf = (h: HandoffBody): readonly UntrustedFrom[] => h.outside ?? (h.from.chat ? ["chat"] : h.from.agent ? ["agent"] : []);

  const join = (a: { from: HandoffFrom; to: HandoffTo; item: HandoffItem; said: string; ask?: string; messageId?: string; at: string; persona?: string; backfilled?: true; goal?: string; outside?: readonly UntrustedFrom[]; own?: true; asked?: true }): { handoff: HandoffBody; created: boolean } => {
    // Words with no reference (a follow-up on the work: "只差 /lgtm 了") are the same item as the one
    // open record from this sender to this helper; only a reference makes a second item.
    let item = a.item;
    if (item.kind === "text" && !a.own) {
      const prior = [...byId.values()].find((h) => h.to.helper === a.to.helper && !HANDOFF_TERMINAL.has(h.state) && !h.own && sameFrom(h.from, a.from));
      if (prior) item = prior.item;
    }
    const key = keyOf({ from: a.from, to: a.to, item, ...(a.own ? { own: true } : {}) });
    const prev = a.own ? undefined : byKey(key); // the person's own joins its record in giveOwn
    if (openOf(prev)) {
      const at = a.at;
      const next: HandoffBody = {
        ...prev,
        item,
        givenAt: prev.givenAt ?? prev.at,
        said: prev.said,
        ...(a.messageId ? { messages: [...new Set([...(prev.messages ?? []), a.messageId])] } : {}),
        adds: [...(prev.adds ?? []), { at, text: a.said, ...(a.messageId ? { messageId: a.messageId } : {}) }],
        ...(a.outside?.length ? { outside: [...new Set([...(prev.outside ?? []), ...a.outside])] } : {}),
      };
      if (!prev.from.messageId && a.messageId) next.from = { ...prev.from, messageId: a.messageId };
      return { handoff: settleIfOver(put(next)), created: false };
    }
    const from: HandoffFrom = { ...a.from, ...(a.messageId ? { messageId: a.messageId } : {}) };
    // D1135: the first giving names the goal; a resend never changes it, and work from before this has none.
    const goal = a.backfilled ? undefined : o.goalOf?.({ from: a.from, ...(a.messageId ? { messageId: a.messageId } : {}), item, ...(a.goal ? { goal: a.goal } : {}) });
    const body: HandoffBody = {
      handoffId: newId(),
      key,
      from,
      to: a.to,
      item,
      said: a.said,
      ...(a.ask ? { ask: a.ask } : {}),
      state: "given",
      at: a.at,
      ...(a.messageId ? { messages: [a.messageId] } : {}),
      givenAt: a.at,
      ...(a.backfilled ? { backfilled: true as const } : {}),
      ...(goal ? { goal } : {}),
      ...(a.outside ? { outside: [...a.outside] } : {}),
      ...(a.own ? { own: true as const } : {}),
      ...(a.asked ? { asked: true as const } : {}),
    };
    const made = put(body);
    if (made.item.kind === "issue") void settleIssues(made.item.ref.split("#")[0]);
    // D1252: what the person themself hands over about a pull request already merged is work on what came after: taken all the same.
    return { handoff: a.own && !a.from.task ? made : settleIfOver(made), created: true };
  };

  // ---------- D1252: the person's own work, taken by the Auto itself ----------
  // An own record holds only the person's words and their own unmarked tasks'. Anybody else's on the same item
  // stand in a record of their own, with the question they always had.
  const sameRef = (a: HandoffItem, b: HandoffItem) => a.kind !== "text" && b.kind !== "text" && a.ref.toLowerCase() === b.ref.toLowerCase();
  const sameItem = (h: HandoffBody, helperId: string, item: HandoffItem) => h.to.helper === helperId && sameRef(h.item, item);
  const oldest = (hs: HandoffBody[]) => hs.sort((a, b) => a.at.localeCompare(b.at));
  /** The Auto's task that has this item, or did it before, and can go on with it: the newest one, never a marked one. */
  const before = (helperId: string, item: HandoffItem) =>
    oldest([...byId.values()].filter((h) => h.taskId && sameItem(h, helperId, item) && !outsideOf(h).length && o.take?.()?.goesOn(h.taskId, "again"))).at(-1)?.taskId;
  /** Handed through this home by the person or a task, not mailed in or asked in a chat. */
  const local = (h: HandoffBody) => !h.from.agent && !h.from.chat && !h.from.binding;
  /** The person ended this item at the Auto (its task, or the hand-over of it): the record that says so. A task's mention of it starts nothing. */
  const endedByThem = (helperId: string, item: HandoffItem, from: HandoffFrom, except?: string): HandoffBody | undefined => {
    const last = oldest([...byId.values()].filter((h) => h.handoffId !== except && local(h) && (h.taskId || h.state === "withdrawn" || (h.own && openOf(h))) && (sameItem(h, helperId, item) || (item.kind === "text" && h.to.helper === helperId && h.item.ref === item.ref && sameFrom(h.from, from))))).at(-1);
    return last && (last.state === "withdrawn" || (last.taskId && o.take?.()?.over(last.taskId) === "ended")) ? last : undefined;
  };
  /** The Autos an item came through on its way to this task: it doesn't go round them again. */
  const cameThrough = (taskId: string, item: HandoffItem): Set<string> => {
    const seen = new Set<string>();
    const autos = new Set<string>();
    for (const next = [taskId]; next.length; ) {
      const id = next.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      for (const h of byId.values()) {
        if (h.taskId !== id || !(item.kind === "text" || h.item.kind === "text" || sameRef(h.item, item))) continue;
        autos.add(h.to.helper);
        next.push(...giversOf(h));
      }
    }
    return autos;
  };
  /** Older words on the item nobody has taken (past the cap, somebody else's, from an older version): the own record covers them. Its task never reads them. */
  const cover = (own: HandoffBody) => {
    for (const h of [...byId.values()]) {
      if (h.own || !local(h) || (h.state !== "given" && h.state !== "unclaimed")) continue;
      if (!(sameItem(h, own.to.helper, own.item) || (own.item.kind === "text" && h.to.helper === own.to.helper && h.item.ref === own.item.ref && sameFrom(h.from, own.from)))) continue;
      const next = put({ ...h, state: "settled", settledBy: "covered", at: own.at });
      o.onCovered?.(next);
      if (h.from.task && h.from.task !== own.from.task) void o.tellTask?.(h.from.task, HANDOFF_WORDS.en.taskCovered.replaceAll("{helper}", h.to.name).replaceAll("{item}", h.item.title?.trim() || h.item.ref)).catch(() => false);
    }
  };
  /** Its task ended before this was done, and it is handed again: it waits for a new one, with everyone who gave it and all they said. */
  const waitingAgain = ({ taskId: _t, reached: _r, after: _a, unclaimedAt: _u, ...h }: HandoffBody, at: string): HandoffBody => ({ ...h, state: "given", at, givenAt: at });
  /**
   * Hand-offs named by their ids alone: the person's yes to one that waits over the cap. What they typed on its
   * card goes along, in their own words, so a "yes, but …" never depends on the partner passing the rest on.
   */
  const byIds = (take: AutoTake, ids: string[], a: { helper: Helper; from: HandoffFrom; at: string; asked: boolean }): ReturnType<Handoffs["giveLocal"]> => {
    const recs = ids.map((id) => byId.get(id));
    const live = recs.filter((h): h is HandoffBody => !!h?.own && h.to.helper === a.helper.id && openOf(h));
    const notTaken = ids.filter((id) => !live.some((h) => h.handoffId === id)).map((item): HandPart => ({ item, why: "gone" }));
    const parts = notTaken.length ? { notTaken } : {};
    if (!live.length) return { handoff: { handoffId: ids[0]!, key: "", from: a.from, to: { helper: a.helper.id, name: a.helper.name }, item: { kind: "text", ref: ids[0]! }, said: "", state: "settled", at: a.at, givenAt: a.at }, created: false, refused: "gone", ...parts };
    let created = false;
    for (const h of a.asked ? live : []) {
      const lost = h.state === "taken" && !take.goesOn(h.taskId!, "now");
      const typed = h.capAsked ? (log.read({ stream: "channel", kinds: ["decision_resolved"], text: h.capAsked, limit: 5 }).map((e) => e.body as Bodies["decision_resolved"]).find((b) => b.decisionId === h.capAsked && b.option === "reply" && b.by === "user")?.text ?? "").trim() : "";
      const fresh = !!typed && !(h.adds ?? []).some((x) => x.text === typed);
      if (h.taskId && !lost && !fresh) continue;
      const next = put({ ...(lost ? waitingAgain(h, a.at) : h), ...(fresh ? { adds: [...(h.adds ?? []), { at: a.at, text: typed, asked: true as const }] } : {}), ...(h.taskId && !lost ? {} : { asked: true as const, overCap: true as const }) });
      if (next.taskId) take.joined(next);
      else created = true;
    }
    if (created) take.look();
    const now = live.map((h) => byId.get(h.handoffId)!);
    const handoff = now.find((h) => !h.taskId) ?? now[0]!;
    const waits = handoff.taskId ? undefined : take.waiting(handoff.handoffId);
    return { handoff, created, ...parts, ...(waits ? { waits } : {}), ...(!created && handoff.taskId ? { took: handoff.taskId, ...(take.over(handoff.taskId) === "stopped" ? { stopped: true as const } : {}) } : {}) };
  };
  /**
   * One item, one taker: whoever of the person's own hands it, it joins the own record of the item, and its
   * words go to the task that has it. A new one waits for the Auto to open it, past its cap for the person's
   * yes or for room. It never becomes anybody else's record. `asked`: the person's own words this very turn,
   * which alone open again what they ended or stopped.
   */
  const giveOwn = (take: AutoTake, a: { helper: Helper; from: HandoffFrom; items: HandoffItem[]; text: string; head?: string; ask?: string; goal?: string; persona?: string; fromName: string; at: string; asked?: boolean }) => {
    const to = { helper: a.helper.id, name: a.helper.name };
    const arrive = (id: string) =>
      log.append({
        stream: "channel",
        origin: "peer",
        kind: "bridge_msg",
        // "auto": taken by the Auto's own task, so it wakes no partner turn (D883's word for a channel's item).
        body: { ...localHandoff({ id: id.slice(LOCAL_MSG.length), helper: a.helper.id, text: a.text, from: a.fromName, ...(a.from.task ? { fromTask: a.from.task } : {}), ...(a.head ? { head: a.head } : {}) }), state: "auto" },
        ...(a.persona ? { persona: a.persona } : {}),
      } as never) as LogEvent<"bridge_msg">;
    const make = (item: HandoffItem, messageId?: string) => {
      const h = join({ from: a.from, to, item, said: a.text, ...(a.ask ? { ask: a.ask } : {}), ...(messageId ? { messageId } : {}), at: a.at, ...(a.persona ? { persona: a.persona } : {}), ...(a.goal ? { goal: a.goal } : {}), own: true, ...(a.asked ? { asked: true as const } : {}) }).handoff;
      if (openOf(h)) cover(h);
      return h;
    };
    const all: HandoffBody[] = [];
    const fresh: HandoffItem[] = [];
    const notTaken: HandPart[] = [];
    const part = (item: HandoffItem, why: HandPart["why"]) => void notTaken.push({ item: item.title?.trim() || item.ref, why });
    let refused: { why: HandRefused; handoff: HandoffBody } | undefined;
    let allowed = false;
    let message: LogEvent<"bridge_msg"> | undefined;
    let took: string | undefined;
    let created = false;
    for (const item of a.items) {
      const ended = a.asked ? undefined : endedByThem(to.helper, item, a.from);
      const back = a.from.task && cameThrough(a.from.task, item).has(to.helper);
      if (ended || back) {
        const why: HandRefused = ended ? "ended" : [...byId.values()].some((h) => h.taskId === a.from.task && h.to.helper === to.helper) ? "self" : "round";
        part(item, why);
        refused ??= { why, handoff: ended ?? [...byId.values()].reverse().find((h) => h.to.helper === to.helper && h.taskId && (sameRef(h.item, item) || item.kind === "text"))! };
        continue;
      }
      const open = [...byId.values()].find((h) => h.own && openOf(h) && (sameItem(h, to.helper, item) || (item.kind === "text" && h.to.helper === to.helper && sameFrom(h.from, a.from))));
      const lost = open?.state === "taken" && !take.goesOn(open.taskId!, "now");
      if (!open) {
        // D628: a task's hand-over of a pull request that is over is over with it.
        if (a.from.task && prOver(item)) all.push(make(item)), part(item, byPr(item.ref)?.state === "merged" ? "merged" : "closed");
        else fresh.push(item);
        continue;
      }
      // Two tasks could add to one item for ever; the person's own words are no loop.
      if (!a.asked && !lost && !take.mayJoin(a.helper)) {
        part(item, "loop");
        refused ??= { why: "loop", handoff: open };
        continue;
      }
      const other = !sameFrom(open.from, a.from);
      const messageId = other ? `${LOCAL_MSG}${randomUUID()}` : undefined;
      if (messageId) message = arrive(messageId);
      const next = put({ ...(lost ? waitingAgain(open, a.at) : open), ...(messageId ? { messages: [...new Set([...(open.messages ?? []), messageId])] } : {}), adds: [...(open.adds ?? []), { at: a.at, text: a.head ? `${a.head}\n${a.text}` : a.text, ...(messageId ? { messageId } : {}), ...(a.from.task ? { task: a.from.task } : {}), ...(a.asked ? { asked: true as const } : {}) }], ...(a.asked ? { asked: true as const } : {}), ...(a.asked && open.capAsked ? { overCap: true as const } : {}) });
      allowed ||= !!next.overCap && !next.taskId;
      cover(next);
      all.push(next);
      if (lost) created = true;
      if (next.taskId) {
        took ??= next.taskId;
        take.joined(next, messageId);
      }
    }
    const again = fresh.filter((item) => before(to.helper, item));
    for (const item of again) {
      const id = `${LOCAL_MSG}${randomUUID()}`;
      message = arrive(id);
      all.push(make(item, id));
      created = true;
    }
    const rest = fresh.filter((item) => !again.includes(item));
    if (rest.length) {
      const id = `${LOCAL_MSG}${randomUUID()}`;
      message = arrive(id);
      for (const item of rest) all.push(make(item, id));
      created = true;
    }
    if (created || allowed) take.look();
    return { all, message, created, took, refused, notTaken };
  };

  const say = async (h: HandoffBody, state: "done" | "returned" | "declined" | "withdrawn", why: string): Promise<void> => {
    const lang = (detect(h.said)?.lang ?? o.lang?.()) as LangTag | undefined;
    const w = words(HANDOFF_WORDS, lang);
    const item = h.item.title?.trim() || h.item.ref;
    const line = `${w[state].replace("{helper}", h.to.name).replace("{item}", item)}${why ? w.why.replace("{why}", why) : ""}`;
    if (giversOf(h).length) {
      const body = state === "done" ? w.taskDone : state === "withdrawn" ? w.taskWithdrawn : w.taskBack;
      const text = body.replaceAll("{helper}", h.to.name).replaceAll("{item}", item).replaceAll("{why}", why || line).replaceAll("{state}", handoffStateWord(lang ?? "en", state));
      // D1252: every one of the person's tasks that handed it.
      for (const id of giversOf(h)) await o.tellTask?.(id, text).catch(() => false);
      return;
    }
    if (h.from.agent || h.from.space) {
      const p = tellAgent?.(h, line);
      if (p) await p.catch(() => false);
    }
  };

  const finish = async (handoffId: string, state: "done" | "returned" | "declined" | "withdrawn", opt?: { why?: string; outcome?: string; say?: boolean; at?: string }): Promise<HandoffBody | undefined> => {
    const h = byId.get(handoffId);
    if (!h || HANDOFF_TERMINAL.has(h.state)) return undefined;
    // Only a withdraw may end a record nobody took; done/returned/declined need a claim.
    if ((h.state === "given" || h.state === "unclaimed") && state !== "withdrawn") return undefined;
    const why = (opt?.why ?? "").trim().slice(0, 600);
    const next = put({ ...h, state, at: opt?.at ?? iso(o.now()), ...(why ? { why } : {}), ...(opt?.outcome ? { outcome: opt.outcome.slice(0, 600) } : {}) });
    if (opt?.say !== false) await say(next, state, why || opt?.outcome || "");
    return next;
  };

  // D609's migration: older bridge_msg events already handed work to helpers. Read them once so a
  // record exists for work handed before this version, never a second one when it is seen again.
  if (o.backfill !== false) {
    backfilling = true;
    try {
      const evs = log.read({ stream: "channel", kinds: ["bridge_msg"], limit: 5000 });
      const questions = helperQuestions(evs);
      const seen = new Set(byMessage.keys());
      for (const e of evs) {
        const b = e.body as Bodies["bridge_msg"];
        if (b.direction === "out" && b.helper && b.inReplyTo && b.taskId && b.state === "sent") {
          const id = byMessage.get(b.inReplyTo);
          const h = id ? byId.get(id) : undefined;
          if (h && (h.state === "given" || h.state === "unclaimed")) put({ ...h, state: "taken", taskId: b.taskId, at: e.ts });
          continue;
        }
        if (b.direction !== "in" || !b.helper || seen.has(b.messageId) || !isHelperWork(b, questions)) continue;
        const helper = o.helper(b.helper);
        if (!helper) continue;
        const items = b.binding ? [boundItem(b)] : handoffItems({ text: b.text, refs: b.refs });
        const from: HandoffFrom = b.fromTask
          ? { task: b.fromTask, ...(b.from ? { name: b.from } : {}), ...(o.taskTitle?.(b.fromTask) ? { taskTitle: o.taskTitle(b.fromTask) } : {}) }
          : b.local
            ? { name: b.from ?? "you" }
            : b.binding
              ? { agent: b.agent ?? b.from ?? "Slack", name: b.binding.who, binding: b.binding.conversation }
              : { agent: b.agent ?? b.from ?? "agent", ...(b.from ? { name: b.from } : {}), ...(b.space ? { space: b.space } : {}), ...(b.spaceLabel ? { spaceLabel: b.spaceLabel } : {}) };
        for (const item of items) join({ from, to: { helper: helper.id, name: helper.name }, item, said: b.text ?? "", messageId: b.messageId, at: e.ts, ...(e.persona ? { persona: e.persona } : {}), backfilled: true });
        seen.add(b.messageId);
      }
    } finally {
      backfilling = false;
    }
  }

  const api: Handoffs = {
    all: () => [...(inOrder ??= [...byId.values()].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)))],
    get: (id) => byId.get(id),
    byMessage: (id) => (byMessage.has(id) ? byId.get(byMessage.get(id)!) : undefined),
    open: () => [...byId.values()].filter((h) => !HANDOFF_TERMINAL.has(h.state)),
    ofTask: (taskId) => [...byId.values()].reverse().find((h) => h.taskId === taskId && !HANDOFF_TERMINAL.has(h.state)),
    ofHelper: (helperId) => [...byId.values()].filter((h) => h.to.helper === helperId).sort((a, b) => a.at.localeCompare(b.at)),
    giveLocal(a) {
      const helper = a.helper;
      const items = a.item ? [handoffItem({ ...a.item, text: a.text })] : handoffItems({ text: a.text });
      const messageId = `${LOCAL_MSG}${randomUUID()}`;
      const at = a.at ?? iso(o.now());
      const title = a.fromTaskTitle ?? (a.fromTask ? o.taskTitle?.(a.fromTask) : undefined);
      // D837: a teammate in a chat-app thread is its own sender: the record's from names the chat
      // app and the teammate, so the taken line can go back to their thread and the rule's key held.
      const from: HandoffFrom = a.fromTask
        ? { task: a.fromTask, name: a.fromName, ...(title ? { taskTitle: title } : {}) }
        : a.fromChat
          ? { name: a.fromChat.name, chat: a.fromChat.chat, who: a.fromChat.who, ...(a.fromChat.thread ? { thread: a.fromChat.thread } : {}), ...(a.fromChat.messageId ? { messageId: a.fromChat.messageId } : {}), ...(a.fromChat.decision ? { decision: a.fromChat.decision } : {}) }
          : { name: a.fromName };
      // D1217: a teammate's words stay theirs whoever said Go; what the partner's turn read comes along.
      const outside: UntrustedFrom[] = [...new Set<UntrustedFrom>([...(a.fromChat ? (["chat"] as const) : []), ...(a.outside ?? [])])];
      const take = o.take?.();
      // Nothing but the id of one that is here already: about that one, never a new item called "ho_…".
      const ids = take && !a.item ? handoffIds(a.text) : undefined;
      if (ids) return byIds(take!, ids, { helper, from, at, asked: !!a.asked });
      const mine = take?.own({ helper, from, outside, ...(a.persona ? { persona: a.persona } : {}) }) ? giveOwn(take, { helper, from, items, text: a.text, ...(a.head ? { head: a.head } : {}), ...(a.ask ? { ask: a.ask } : {}), ...(a.goal ? { goal: a.goal } : {}), ...(a.persona ? { persona: a.persona } : {}), fromName: a.fromName, at, ...(a.asked ? { asked: true } : {}) }) : undefined;
      if (mine) {
        const notTaken = mine.notTaken.length ? { notTaken: mine.notTaken } : {};
        if (!mine.all.length) return { handoff: mine.refused!.handoff, created: false, refused: mine.refused!.why, ...notTaken };
        const held = mine.took && !mine.created && take!.over(mine.took) === "stopped";
        const handoff = byId.get((mine.all.find(openOf) ?? mine.all[0]!).handoffId)!;
        const waits = handoff.taskId ? undefined : take!.waiting(handoff.handoffId);
        return { handoff, created: mine.created, ...notTaken, ...(waits ? { waits } : {}), ...(mine.message ? { message: mine.message } : {}), ...(mine.took && !mine.created ? { took: mine.took } : {}), ...(held ? { stopped: true as const } : {}) };
      }
      const all = items.map((item) => join({ from, to: { helper: helper.id, name: helper.name }, item, said: a.text, ...(a.ask ? { ask: a.ask } : {}), messageId, at, ...(a.persona ? { persona: a.persona } : {}), ...(a.goal ? { goal: a.goal } : {}), ...(outside.length ? { outside } : {}) }));
      const r = { handoff: all[0]!.handoff, created: all.some((x) => x.created) };
      if (!r.created) return { handoff: r.handoff, created: false };
      const message = log.append({
        stream: "channel",
        origin: "peer",
        kind: "bridge_msg",
        body: localHandoff({ id: messageId.slice(LOCAL_MSG.length), helper: helper.id, text: a.text, from: a.fromName, ...(a.fromTask ? { fromTask: a.fromTask } : {}), ...(a.head ? { head: a.head } : {}), outside }),
        ...(a.persona ? { persona: a.persona } : {}),
      } as never) as LogEvent<"bridge_msg">;
      return { handoff: r.handoff, created: true, message };
    },
    givenAgent(a) {
      const b = a.body;
      if (!b?.helper || b.direction !== "in") return undefined;
      if (b.state) return undefined;
      const helper = o.helper(b.helper);
      if (!helper) return undefined;
      const questions = helperQuestions(log.read({ stream: "channel", kinds: ["bridge_msg"], limit: 5000 }));
      if (!isHelperWork(b, questions)) return undefined;
      // D856: a bound channel's thread is one item, named by its first words, whatever they link.
      const items = b.binding ? [boundItem(b, a.title)] : handoffItems({ text: b.text, refs: b.refs });
      const from: HandoffFrom = b.fromTask
        ? { task: b.fromTask, ...(b.from ? { name: b.from } : {}), ...(o.taskTitle?.(b.fromTask) ? { taskTitle: o.taskTitle(b.fromTask) } : {}) }
        : b.binding
          ? { agent: b.agent ?? b.from ?? "Slack", name: b.binding.who, binding: b.binding.conversation }
          : { agent: b.agent ?? b.from ?? "agent", ...(b.from ? { name: b.from } : {}), ...(b.space ? { space: b.space } : {}), ...(b.spaceLabel ? { spaceLabel: b.spaceLabel } : {}) };
      return items.map((item) => join({ from, to: { helper: helper.id, name: helper.name }, item, said: b.text ?? "", messageId: b.messageId, at: a.at, outside: b.binding ? (b.binding.owner ? [] : ["chat"]) : b.mine ? (b.outside ?? []) : ["agent"], ...(a.persona ? { persona: a.persona } : {}) }).handoff)[0];
    },
    claim(messageId, taskId, at) {
      // D924: every record the message is the arrival of (one per PR it linked).
      const ids = [...(allByMessage.get(messageId) ?? [])];
      const first = byMessage.get(messageId);
      for (const id of new Set([...(first ? [first] : []), ...ids])) {
        const h = byId.get(id);
        if (!h || h.state === "taken" || HANDOFF_TERMINAL.has(h.state)) continue;
        // D837: taken is a fact: the teammate is told 交给 {auto} 了 only once one of the Auto's
        // tasks claimed the record (the rule's whole point), never on the record being made.
        const next = put({ ...h, state: "taken", taskId, at: at ?? iso(o.now()) });
        if (h.from.chat) o.onTaken?.(next);
      }
      return first ? byId.get(first) : undefined;
    },
    finish,
    wake(handoffId, at) {
      const h = byId.get(handoffId);
      if (!h || (h.state !== "given" && h.state !== "unclaimed")) return h;
      const now = at ?? iso(o.now());
      if (h.wakeAt && Date.parse(now) - Date.parse(h.wakeAt) < 60_000) return h;
      const helper = o.helper(h.to.helper);
      if (!helper) return h;
      if (h.own && o.take?.()) {
        const next = put({ ...h, wakeAt: now, overCap: true }); // the person's own tap: past a cap too
        o.take()!.look(h.handoffId);
        return next;
      }
      const messageId = `${LOCAL_MSG}${randomUUID()}`;
      const from = h.from.taskTitle?.trim() || h.from.name?.trim() || h.from.agent?.trim() || "you";
      const next = put({ ...h, wakeAt: now, messages: [...new Set([...(h.messages ?? []), messageId])] });
      log.append({
        stream: "channel",
        origin: "peer",
        kind: "bridge_msg",
        body: localHandoff({ id: messageId.slice(LOCAL_MSG.length), helper: helper.id, text: h.said, from, ...(h.from.task ? { fromTask: h.from.task } : {}), outside: outsideOf(h) }),
      } as never);
      return next;
    },
    waiting: (id) => o.take?.()?.waiting(id),
    before,
    endedByThem: (h) => endedByThem(h.to.helper, h.item, h.from, h.handoffId),
    reached(handoffId, n, after) {
      const h = byId.get(handoffId);
      if (h && !HANDOFF_TERMINAL.has(h.state)) put({ ...h, reached: n, after });
    },
    capAsked(ids, decisionId) {
      for (const id of ids) ((h) => h && !HANDOFF_TERMINAL.has(h.state) && put({ ...h, capAsked: decisionId }))(byId.get(id));
    },
    moved(handoffId, taskId, all) {
      const h = byId.get(handoffId);
      if (h?.state === "taken") put({ ...h, taskId, reached: all ? 1 + (h.adds?.length ?? 0) : 0, after: 0 });
    },
    ofMessage: (id) => [...new Set([...(byMessage.has(id) ? [byMessage.get(id)!] : []), ...(allByMessage.get(id) ?? [])])].map((x) => byId.get(x)!),
    withdraw: (handoffId, opt) => finish(handoffId, "withdrawn", { why: "you stopped following it", ...(opt ?? {}) }),
    finishForTask: async (taskId, state, opt) => {
      // D924: a task that took several items from one message (one record per PR)
      // finishes them together; the sender hears it once, on the newest.
      // D1252: the person's own work is answered to every task that gave it (auto-take.ts), never closed in silence here.
      const mine = [...byId.values()].filter((x) => x.taskId === taskId && !HANDOFF_TERMINAL.has(x.state));
      const own = opt?.say === false ? [] : mine.filter((x) => x.own);
      let first: HandoffBody | undefined;
      for (const x of own) first = (await finish(x.handoffId, state, opt)) ?? first;
      const [h, ...others] = mine.filter((x) => !x.own).reverse();
      if (h) first = (await finish(h.handoffId, state, opt)) ?? first;
      for (const x of others) await finish(x.handoffId, state, { ...opt, say: false });
      return first;
    },
    unclaim(handoffId, at) {
      const h = byId.get(handoffId);
      if (!h || h.state !== "given" || h.unclaimedAt) return false;
      const t = at ?? iso(o.now());
      put({ ...h, state: "unclaimed", at: t, unclaimedAt: t });
      return true;
    },
    dueUnclaimed(now) {
      return [...byId.values()].filter((h) => h.state === "given" && !h.unclaimedAt && !h.taskId && now - Date.parse(h.at) >= HELPER_TAKE_MS && now - Date.parse(h.at) <= DAY);
    },
    observeGithub(ref, state, kind) {
      const r = ref.trim().toLowerCase();
      if (kind === "pr") {
        prState.set(r, { state });
        if (state === "merged" || state === "closed") settleAll();
        return;
      }
      if (state !== "closed") return;
      // D645 (private research, 2026-11-27 §3.7, B7): the same ref, whichever kind the record carries.
      for (const h of [...byId.values()]) {
        if (h.item.ref.trim().toLowerCase() !== r) continue;
        if (!HANDOFF_TERMINAL.has(h.state)) settle(h, "closed");
      }
    },
    setTellAgent(fn) {
      tellAgent = fn;
    },
  };
  // D628: a merge or close ends every hand-off about that PR. The record is the truth's, not
  // a reminder: it is not said back to the sender, and the helper's page stops counting it.
  log.subscribe((e) => {
    if (e.kind !== "owned_news") return;
    const b = e.body as Bodies["owned_news"];
    if (!b?.pr) return;
    const before = prState.get(b.pr.toLowerCase())?.state;
    prState.set(b.pr.toLowerCase(), { state: b.seen?.state, ...(b.seen?.letGo ? { letGo: true } : {}) });
    if (b.seen?.state === "merged" || b.seen?.state === "closed") {
      settleAll();
      // A merged PR is the usual way an issue closes; the issue's own state is still the guard.
      // D1270: once per merge, however often it is written: each time asked GitHub about every open hand-off there.
      if (b.seen.state === "merged" && before !== "merged" && o.issueState) void settleIssues(b.pr.split("#")[0]);
    }
  });
  settleAll();
  void settleIssues();
  // A claim from one of the helper's tasks always means taken, whichever door made the record.
  log.subscribe((e) => {
    if (backfilling || e.kind !== "bridge_msg") return;
    const b = e.body as Bodies["bridge_msg"];
    // D1265: whether the end of it reached the one that gave it, as its own letter stands.
    if (b.direction === "out" && b.handoff) {
      const h = byId.get(b.handoff);
      const answer = b.state === "sent" ? undefined : b.state === "failed" ? "failed" : b.state === "waiting" || b.state === "sending" ? "waiting" : "unconfirmed";
      if (h && h.answer !== answer) put({ ...h, answer });
    }
    if (b.direction !== "out" || !b.helper || !b.inReplyTo || !b.taskId || !["sent", "waiting", "unknown"].includes(b.state ?? "") || b.by === "task") return; // D1265: taken is taken, its letter on the way or not
    api.claim(b.inReplyTo, b.taskId, e.ts);
  });
  return api;
}
