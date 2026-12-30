// D1252: what the person, or one of their own tasks, hands to an Auto of theirs is taken by the Auto
// itself. Making the Auto was the go (D494), so nothing is left to ask: its task opens by code, under
// the Auto's own words, computer and agent, with no partner turn and no card. Before, every such
// hand-over woke a turn of the partner, which opened a task or, past a cap nobody had set, asked.
//
// What stays with the partner's turn, as it was: work whose words are not the person's (a chat, another
// agent, a page, a task that carries a mark), and work past the cap the person set. The task judges the
// work: it can hand it back with why (D609). What a paused Auto was handed waits here and is taken when it
// goes on; `waiting` names the reason for the one line said after ten minutes.
//
// A Ready check that found something missing (D890) doesn't hold it, as it never has at this door: on the
// author's home such a check listed 40 missing things for an Auto that did its work all that day.
import { randomUUID } from "node:crypto";
import type { Bodies, Helper, TaskCard } from "@ducter/protocol";
import type { LogStore, Runner } from "@ducter/protocol/src/internal.ts";
import { HIDDEN, redactWith } from "@ducter/protocol/src/redact.ts";
import { words, type LangTag } from "@ducter/protocol/src/lang.ts";
import { HANDOFF_TERMINAL, type HandoffBody, type HandoffFrom, type HandoffWaits } from "@ducter/protocol/src/handoff.ts";
import { handBackNote, HELPER_OWN_DAILY, LOCAL_MSG, peerFrame, relayLocal } from "@ducter/protocol/src/helpers.ts";
import type { UntrustedFrom } from "@ducter/protocol/src/untrusted.ts";
import type { AutoWhere } from "./auto-where.ts";
import type { Clock } from "./clock.ts";
import type { Handoffs } from "./handoffs.ts";

const DAY = 86_400_000;
/** A finished task takes the same item up again this long after it ended; past it, a new one starts. */
export const TAKE_AGAIN_MS = 3 * DAY;
/** Work held, or that didn't open, is looked at again this often; a failed opening waits longer each time. */
export const TAKE_LOOK_MS = 60_000;
const RETRY = [1, 2, 5, 15, 30].map((m) => m * 60_000);

const FINISHED = new Set(["done", "done_claimed"]);
const ENDED = new Set(["failed", "dropped", "superseded"]);

const W = {
  zh: {
    you: "（用户交给「{auto}」的。）",
    task: "（用户的任务 {task}「{title}」交给「{auto}」的。需要它返工的，在 report_to_main 里说清要它改什么，Ducter 会叫醒它。）",
    title: "接手 {item}",
    claim: "接了：「{title}」。做完把结果回你。",
    stopped: "手上有这件事的「{title}」被用户停下了：你的话在它那儿等着，用户让它继续之前不会动。",
  },
  en: {
    you: "(The user handed this to “{auto}”.)",
    task: "(The user's task {task}, “{title}”, handed this to “{auto}”. If its author should redo something, say what in report_to_main: Ducter wakes it.)",
    title: "Take {item}",
    claim: 'Taken: "{title}". I\'ll send you the result when it\'s done.',
    stopped: 'The user stopped "{title}", the task that has this: your words wait there and nothing runs until the user goes on.',
  },
};
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? "");

export interface AutoTake {
  /** Whether work given like this is the person's own, for the Auto to take by itself. */
  own(a: { helper: Helper; from: HandoffFrom; outside: readonly UntrustedFrom[]; persona?: string }): boolean;
  /** Whether it may start one more today: the cap the person set, else the guard against a loop. */
  room(h: Helper): boolean;
  /** A task of the Auto's that can go on with an item: at work or finished ("now"); "again": a finished one only lately, and never a marked one. */
  goesOn(taskId: string, how: "now" | "again"): boolean;
  /** More words on an item a task has: they go to it, and another of the person's tasks that handed it hears who has it. */
  joined(h: HandoffBody, messageId?: string): void;
  /** Whether more words may join what it has: a guard against two tasks handing one item to each other for ever. */
  mayJoin(h: Helper): boolean;
  /** The person ended this task, or stopped it (what comes waits there until they go on). */
  over(taskId: string): "ended" | "stopped" | undefined;
  /** Takes what waits. `now`: this one is tried even inside its wait. */
  look(now?: string): void;
  waiting(handoffId: string): HandoffWaits | undefined;
  /** Every opening under way is done (tests). */
  idle(): Promise<void>;
  stop(): void;
}

export function createAutoTake(d: {
  log: LogStore;
  clock: Clock;
  lang: () => LangTag;
  handoffs: () => Handoffs;
  helper: (id: string) => Helper | undefined;
  /** How the Auto stands, beside its address being on. */
  life: (helperId: string) => "on" | "paused" | "stopped";
  where: (helperId: string) => Promise<AutoWhere | undefined>;
  runner: () => Runner | undefined;
  task: (id: string) => TaskCard | undefined;
  over: (taskId: string) => "ended" | "stopped" | undefined;
  /** Whether someone else talks to this partner (a shared one): its hand-overs are not known to be the person's. */
  shared: (persona: string) => boolean;
}): AutoTake {
  let stopped = false;
  let timer: unknown;
  const opening = new Map<string, Promise<void>>(); // by record
  const openingFor = new Map<Promise<void>, string>(); // whose new task each makes
  const failed = new Map<string, { n: number; at: number; why: string }>();
  const held = new Map<string, HandoffWaits>();
  const born = new Date(d.clock.now()).toISOString();

  const mail = () => d.log.read({ stream: "channel", kinds: ["bridge_msg"], limit: 5000 });
  const untaken = (h: HandoffBody) => h.state === "given" || h.state === "unclaimed";
  const own = () => d.handoffs().open().filter((h) => h.own);
  const open = () => own().filter(untaken);
  const wordsOf = (h: HandoffBody) => [h.said, ...(h.adds ?? []).map((x) => x.text)];
  const givers = (h: HandoffBody) => [h.from.task, ...(h.adds ?? []).map((x) => x.task)];
  /** The second lock: nothing marked is opened by code, whatever put it on the record. */
  const clean = (h: HandoffBody) => !h.outside?.length && givers(h).every((id) => !id || !d.task(id)?.untrusted?.from.length);

  const cap = (h: Helper) => h.daily ?? HELPER_OWN_DAILY;
  /** The tasks it took up in the last day. */
  const today = (h: Helper) => {
    const since = d.clock.now() - DAY;
    const ids = new Set<string>();
    for (const e of mail()) {
      const b = e.body as Bodies["bridge_msg"];
      if (b.direction === "out" && !b.by && b.helper === h.id && b.taskId && b.inReplyTo && Date.parse(e.ts) >= since) ids.add(b.taskId);
    }
    return ids.size;
  };
  const room = (h: Helper) => {
    // One message is one task: what is on its way counts too, so a burst doesn't pass the cap.
    const coming = new Set(open().filter((x) => x.to.helper === h.id).map((x) => x.messages?.[0]));
    return today(h) + coming.size < cap(h);
  };
  const mayJoin = (h: Helper) => {
    const since = d.clock.now() - DAY;
    return d.handoffs().ofHelper(h.id).flatMap((x) => (x.own ? (x.adds ?? []) : [])).filter((x) => Date.parse(x.at) >= since).length < HELPER_OWN_DAILY;
  };

  const tell = async (taskId: string, text: string) => {
    const c = d.task(taskId);
    if (!c) return;
    if (FINISHED.has(c.attention) || ENDED.has(c.attention)) {
      d.log.append({ persona: c.persona, stream: `task:${taskId}`, origin: "system", kind: "task_event", body: { taskId, role: "system", from: "ducter", text } });
      return;
    }
    await d.runner()?.send(taskId, text, undefined, "ducter", undefined, undefined, { cause: "result" }).catch((err: Error) => console.warn(`[auto-take] ${taskId} couldn't be told: ${err.message}`));
  };

  /** The claim, as any task of the Auto's makes one (its outcome is owed from it): on every arrival of the item. */
  const claim = (arrivals: readonly string[], taskId: string) => {
    const evs = mail().map((e) => e.body as Bodies["bridge_msg"]);
    for (const id of arrivals) {
      const m = evs.find((b) => b.direction === "in" && b.messageId === id);
      if (!m?.helper) continue;
      const text = fill(words(W, d.lang())[d.over(taskId) === "stopped" ? "stopped" : "claim"], { title: d.task(taskId)?.title ?? "" });
      d.log.append({
        stream: "channel",
        origin: "partner",
        kind: "bridge_msg",
        body: { direction: "out", messageId: `${LOCAL_MSG}${randomUUID()}`, opId: `bo_${randomUUID().slice(0, 10)}`, state: "sent", local: true, mine: true, helper: m.helper, ...(m.from ? { to: m.from } : {}), ...(m.agent ? { agent: m.agent } : {}), ...(m.fromTask ? { fromTask: m.fromTask } : {}), inReplyTo: id, taskId, text },
      } as never);
      if (m.fromTask) void tell(m.fromTask, relayLocal(d.helper(m.helper)?.name ?? "helper", m.text, text));
    }
  };

  /**
   * The words of a record its task doesn't have yet go to it, in order. Each batch carries a mark (the record
   * and how many of its words), so one that went just before Ducter stopped is found on the task's own Log
   * and never said twice. One that doesn't go (its computer is away) is tried again.
   */
  const line = new Map<string, Promise<void>>();
  const deliver = (id: string): Promise<void> => {
    const p = (line.get(id) ?? Promise.resolve()).then(() => deliverNow(id));
    line.set(id, p);
    void p.finally(() => line.get(id) === p && line.delete(id));
    return p;
  };
  const behind = (h: HandoffBody) => (h.reached ?? 0) < wordsOf(h).length;
  async function deliverNow(id: string): Promise<void> {
    const h = d.handoffs().get(id);
    if (stopped || !h?.taskId || h.state !== "taken" || !behind(h)) return;
    const from = h.reached ?? 0;
    const said = wordsOf(h);
    const asked = (h.adds ?? []).slice(Math.max(0, from - 1)).some((x) => x.asked);
    try {
      const after = await pass(h.taskId, h, `(hand-off ${id}/${said.length})\n${peerFrame(said.slice(from).join("\n\n"))}`, asked);
      failed.delete(id);
      d.handoffs().reached(id, said.length, after);
    } catch (err) {
      fail([id], (err as Error).message);
    }
  }
  /** To a task that has the item already, unless its Log shows it did hear exactly this. Returned: where the Log was. */
  async function pass(taskId: string, h: HandoffBody, text: string, asked: boolean): Promise<number> {
    const mark = `${h.handoffId}/${wordsOf(h).length})`;
    const had = d.log.read({ stream: `task:${taskId}`, kinds: ["task_event"], text: mark, limit: 50 }).filter((e) => (e.body as Bodies["task_event"]).text?.includes(mark)).at(-1);
    // Unless they were let go of there since (its session couldn't be opened): then it never heard them.
    const letGo = had && d.log.read({ stream: `task:${taskId}`, kinds: ["task_event"], has: ["letGo"], fromSeq: had.seq + 1, limit: 500 }).some((e) => ((e.body as { raw?: { letGo?: unknown[] } }).raw?.letGo ?? []).includes(had.seq));
    if (had && !letGo) return had.seq;
    const after = d.log.head();
    const r = d.runner();
    if (!r) throw new Error("not up yet");
    await r.send(taskId, text, undefined, "partner", undefined, undefined, { cause: asked ? "person" : "handover", keep: true });
    return after;
  }
  const fail = (ids: string[], message: string) => {
    const why = message.slice(0, 200);
    const n = (failed.get(ids[0]!)?.n ?? 0) + 1;
    ids.forEach((id) => failed.set(id, { n, at: d.clock.now() + RETRY[Math.min(n, RETRY.length) - 1]!, why }));
    console.warn(`[auto-take] ${ids[0]}: ${why}`);
  };

  /**
   * What came of it, to every task that gave it, once: when the Auto's task reports after it had all their
   * words, and nothing more waits for it. A task the person ended says that instead.
   */
  async function settle(taskId: string): Promise<void> {
    const c = d.task(taskId);
    const recs = own().filter((h) => h.state === "taken" && h.taskId === taskId);
    if (!c || !recs.length || stopped) return;
    if (d.over(taskId) === "ended" && !FINISHED.has(c.attention)) {
      for (const h of recs) await d.handoffs().finish(h.handoffId, "returned", { why: "The task that had it was ended. Don't hand this over again unless the user asks for it." });
      return;
    }
    if (!FINISHED.has(c.attention) && c.attention !== "failed") return;
    if (d.runner()?.waiting?.(taskId)) return;
    const last = d.log.read({ stream: `task:${taskId}`, kinds: ["report"], limit: 500 }).at(-1);
    const b = last?.body as Bodies["report"] | undefined;
    if (b?.state !== "done" && b?.state !== "failed") return;
    for (const h of recs) {
      if (behind(h) || line.has(h.handoffId) || last!.seq <= (h.after ?? 0)) continue;
      const said = redactWith(b.summary ?? "", () => HIDDEN, { strict: true }).slice(0, 2000);
      await d.handoffs().finish(h.handoffId, b.state === "done" ? "done" : "returned", { why: said, outcome: said });
    }
  }
  const unhear = d.log.subscribe((e) => {
    if (e.kind !== "report" && e.kind !== "task_state") return;
    const { taskId } = e.body as { taskId: string };
    if (own().some((h) => h.taskId === taskId)) queueMicrotask(() => void settle(taskId).catch((err: Error) => console.warn(`[auto-take] ${taskId}: ${err.message}`)));
  });

  function briefOf(h: Helper, recs: HandoffBody[], said?: string): string {
    const w = words(W, d.lang());
    const who = [...new Set(recs.flatMap(givers))].map((id) => (id ? fill(w.task, { auto: h.name, task: id, title: d.task(id)?.title ?? "" }) : fill(w.you, { auto: h.name })));
    return [
      ...(said ? [said, ""] : []),
      ...who.filter((x, i) => x !== who[i - 1]),
      ...(h.brief ? [h.brief, ""] : []),
      handBackNote(h.name),
      "",
      `What was handed over (${recs.map((r) => `${r.handoffId}/${wordsOf(r).length}`).join(", ")}):`,
      [...new Set(recs.flatMap(wordsOf))].join("\n\n"),
    ].join("\n");
  }

  const titleOf = (recs: HandoffBody[]) => {
    const item = recs.map((r) => r.item.title?.trim() || r.item.ref).join(", ");
    const t = recs[0]!.item.kind === "text" ? item : fill(words(W, d.lang()).title, { item });
    return [...t].length > 60 ? `${[...t].slice(0, 59).join("")}…` : t;
  };

  /** A task opened for these before Ducter stopped, or by an opening that failed half way: never a second one. */
  const already = (recs: HandoffBody[]) => {
    if (recs.every((r) => r.givenAt > born && !failed.has(r.handoffId))) return undefined;
    const e = d.log.read({ kinds: ["task_open"], text: recs[0]!.handoffId, limit: 5 }).map((x) => x.body as Bodies["task_open"]).find((b) => b.forAuto === recs[0]!.to.helper && b.brief?.includes(recs[0]!.handoffId));
    return e && d.task(e.taskId) && !ENDED.has(d.task(e.taskId)!.attention) ? e.taskId : undefined;
  };

  /** That task was opened with these very words (already), rather than one that did the item before. */
  const openedFor = (taskId: string, recs: HandoffBody[]) => !!d.log.read({ stream: `task:${taskId}`, kinds: ["task_open"], text: recs[0]!.handoffId, limit: 50 }).filter((e) => (e.body as Bodies["task_open"]).brief?.includes(recs[0]!.handoffId)).length;

  /** Still waiting for a task: another door may have taken it, or it ended, while something was looked up. */
  const waits = (recs: HandoffBody[]) => recs.some(untaken);

  async function takeOne(recs: HandoffBody[], h: Helper, r: Runner, has: string | undefined): Promise<void> {
    const ids = recs.map((x) => x.handoffId);
    const fresh = () => ids.map((id) => d.handoffs().get(id)).filter((x): x is HandoffBody => !!x);
    ids.forEach((id) => held.delete(id));
    try {
      let taskId = has;
      let after = 0;
      if (taskId && recs[0]!.handoffId && !openedFor(taskId, recs)) after = await pass(taskId, recs[0]!, briefOf(h, recs), recs.some((x) => x.asked));
      if (!taskId) {
        const at = await d.where(h.id).catch(() => undefined);
        recs = fresh(); // with what was added meanwhile
        if (stopped || !waits(recs)) return;
        const card = await r.openTask({
          persona: h.persona,
          title: titleOf(recs),
          brief: briefOf(h, recs, at?.said),
          ...(at?.device ? { place: { kind: "none", device: at.device } } : {}),
          ...(at?.harness ? { harness: at.harness } : {}),
          language: d.lang(),
          forAuto: h.id,
          goalFrom: { message: recs[0]!.messages![0]! },
        });
        taskId = card.taskId;
      }
      ids.forEach((id) => failed.delete(id));
      const now = fresh().filter(untaken);
      // Called off, merged or taken elsewhere while its task was being made: that task has nothing to do.
      if (!now.length) return void (has ? undefined : await r.drop(taskId));
      claim([...new Set(now.flatMap((x) => x.messages ?? []))], taskId);
      for (const x of now) {
        d.handoffs().reached(x.handoffId, wordsOf(recs.find((y) => y.handoffId === x.handoffId)!).length, after);
        void deliver(x.handoffId); // what was added while it opened
      }
    } catch (err) {
      fail(ids, (err as Error).message);
    }
  }

  function look(now?: string) {
    const r = d.runner();
    if (stopped || !r) return;
    if (now) failed.has(now) && (failed.get(now)!.at = 0);
    const due = (id: string) => (failed.get(id)?.at ?? 0) <= d.clock.now();
    const byMessage = new Map<string, HandoffBody[]>();
    for (const h of own()) {
      if (h.state === "taken") {
        if (behind(h) && due(h.handoffId) && !line.has(h.handoffId)) void deliver(h.handoffId);
        else void settle(h.taskId!).catch(() => {});
        continue;
      }
      if (opening.has(h.handoffId) || !due(h.handoffId) || !h.messages?.[0] || !clean(h)) continue;
      byMessage.set(h.messages[0], [...(byMessage.get(h.messages[0]) ?? []), h]);
    }
    const starting = new Map<string, number>(); // by Auto: being made now
    for (const m of new Set([...opening.values()])) starting.set(openingFor.get(m)!, (starting.get(openingFor.get(m)!) ?? 0) + 1);
    for (const recs of byMessage.values()) {
      const h = d.helper(recs[0]!.to.helper);
      const life = h ? d.life(h.id) : "stopped";
      if (!h || life !== "on") {
        for (const x of recs) held.set(x.handoffId, { why: life === "paused" ? "paused" : "stopped" });
        continue;
      }
      // Ended by the person after it was given: it stays ended, unless these were their words.
      const over = recs.filter((x) => !x.asked && ((e) => e && e.at >= x.givenAt)(d.handoffs().endedByThem(x)));
      if (over.length) {
        for (const x of over) void d.handoffs().finish(x.handoffId, "withdrawn", { why: "The user ended this." });
        continue;
      }
      const has = already(recs) ?? (recs.length === 1 ? d.handoffs().before(h.id, recs[0]!.item) : undefined);
      // A cap the person set while it waited holds for it too.
      if (!has && today(h) + (starting.get(h.id) ?? 0) >= cap(h)) {
        for (const x of recs) d.handoffs().toPartner(x.handoffId);
        continue;
      }
      if (!has) starting.set(h.id, (starting.get(h.id) ?? 0) + 1);
      const p = takeOne(recs, h, r, has).finally(() => {
        for (const x of recs) opening.delete(x.handoffId);
        openingFor.delete(p);
        again();
      });
      openingFor.set(p, has ? "" : h.id);
      for (const x of recs) opening.set(x.handoffId, p);
    }
    again();
  }
  /** Looked at again while anything waits. */
  function again() {
    const left = own().some((h) => h.state !== "taken" || behind(h) || ((c) => !!c && (FINISHED.has(c.attention) || c.attention === "failed"))(d.task(h.taskId!)));
    if (stopped || timer !== undefined || !left) return;
    timer = d.clock.setTimeout(() => ((timer = undefined), look()), TAKE_LOOK_MS);
  }

  return {
    own: ({ helper, from, outside, persona }) => {
      if (outside.length || from.chat || from.agent || from.binding || helper.state !== "on" || d.shared(persona ?? helper.persona)) return false;
      if (!from.task) return true;
      const c = d.task(from.task);
      return !!c && !c.untrusted?.from.length;
    },
    room,
    mayJoin,
    over: d.over,
    goesOn(taskId, how) {
      const c = d.task(taskId);
      if (!c || ENDED.has(c.attention)) return false;
      if (how === "now" || !FINISHED.has(c.attention)) return how === "now" || !c.untrusted?.from.length;
      return !c.untrusted?.from.length && d.clock.now() - Date.parse(c.updatedAt) <= TAKE_AGAIN_MS;
    },
    joined(h, messageId) {
      if (messageId) claim([messageId], h.taskId!);
      void deliver(h.handoffId).then(again);
    },
    look,
    waiting(id) {
      const h = d.handoffs().get(id);
      if (!h?.own || HANDOFF_TERMINAL.has(h.state) || h.state === "taken") return undefined;
      const f = failed.get(id);
      return held.get(id) ?? (f ? { why: "failed", detail: f.why } : undefined);
    },
    async idle() {
      while (opening.size || line.size) await Promise.all([...opening.values(), ...line.values()]);
    },
    stop() {
      stopped = true;
      unhear();
      if (timer !== undefined) d.clock.clearTimeout(timer);
    },
  };
}
