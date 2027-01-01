// D774 (#353): 不用问我的 / Without asking, for connection writes. A write the person allowed
// once (their words through without_asking, or their tap on the card's 以后这类直接做 / Always do
// this) runs with no card, and one line at the end of the turn says what came of it ("done and then
// told"); every one is in Done for you. The bound is one connection and one action (optionally one
// account inside it); every other action on that connection still asks.
//
// The model judges, code guards (principle 21). The partner, or a task, says what it wants to write
// and why; code decides whether a kept go may run it now, from facts, never from words, and the same
// function answers both:
//   - a write the service declares stays in the person's own data; or (D1301, #1054) one whose service
//     says nothing, which the person allowed by tapping on its card, knowing that. That one holds only
//     for this same call with other words in it: the same fields, every value the same but the item's own
//     words (write-reach.ts), in the same account, while the catalog says the same of the action. Its card
//     offers it only when the call goes to one place that can be read;
//   - never one the service marks destructive, never one that reaches people, never the floor
//     (paying, sign-ins, deleting), and never an input that names or mentions someone (write-reach.ts);
//   - only on the person's own words, with nothing outside read before it (a mail, a page, another
//     agent's message): a write such content asked for still gets a card. A look in the same service
//     and account that brought back only names (titles, ids) is how a write finds its place, so it
//     doesn't count (D1301). A write's own answer is weighed the same way;
//   - a failed or unanswered write is never retried, and the same write asks next time;
//   - a burst (WRITE_BURST_MAX since the run began, whoever wrote them) asks once whether to go on
//     (D1301); the permission stays, and only their Hold stops the run. WRITE_ERRORS_STOP errors in a row
//     still take it back, and the turn's one line says so.
// A run is what came of one message of theirs: the turn it opened, the turns its own writes' Go's
// woke, and the tasks it was passed on to. The brake reads the Log (the covered calls, by the go's id and the run), so it holds across
// restarts and keeps no store of its own.
import { WRITE_BURST_MAX, WRITE_BURST_MINUTES, WRITE_ERRORS_STOP, WRITE_RUN_MORE, type AlwaysAsk, type Bodies, type EventKind, type StandingView } from "@ducter/protocol";
import type { ConnectionOutcome, ConnectionsApi, LogStore, WriteAsked, WriteChecked, WriteFacts, WriteLook } from "@ducter/protocol/src/internal.ts";
import type { Always } from "./always.ts";
import { standable, writeTarget } from "./connections.ts";
import type { StandingStore } from "./standing.ts";
import { itemsIn, placeOf, reachesByInput, shapeOf } from "./write-reach.ts";

/** A covered call recorded with one of these (the link's own reasons) got no answer: it may have happened. */
const LOST = new Set(["unreachable", "not_mcp", "blocked"]);
const DAY_MS = 86_400_000;
type Call = Bodies["connection_call"];

/** What puts words from outside into a task: another agent's letter, another task's talk, a page looked up for it. */
const INTO_TASK: EventKind[] = ["connection_call", "bridge_msg", "task_talk", "web_look", "chat_other", "source_seen", "phone_call", "task_event", "task_open"];
/** Everything that brings words from outside into the conversation, whoever asked for it. */
const OUTSIDE: EventKind[] = ["connection_call", "web_look", "bridge_msg", "chat_other", "user_msg", "report", "phone_call", "source_seen", "task_talk", "next_step", "keep_stuck", "mend", "until"];

export interface WriteGoes {
  check(q: WriteAsked): Promise<WriteChecked>;
  /** check, then the write under the go it found, one at a time for each action. */
  attempt(q: WriteAsked, what: string): Promise<WriteChecked & { ran?: ConnectionOutcome & { lost?: boolean; says?: boolean }; stopped?: "errors" }>;
  /** After a covered write: errors in a row stop the go. */
  ran(go: StandingView, ok: boolean): { stopped?: "errors" };
  /** The first time this go ran (the one-time line). */
  firstUse(id: string): boolean;
}

/** One write as it ended (its lines in the Log as one, by its id). */
interface Wrote {
  at: number;
  seq: number;
  b: Call;
  input: unknown;
  account?: string;
}

const serviceOf = (action: string) => /^([a-z0-9_-]+)\./i.exec(action)?.[1]?.toLowerCase();
const lookOf = (b: Call): WriteLook => ({ connectionId: b.connectionId, ...(serviceOf(b.action) ? { service: serviceOf(b.action)! } : {}), ...(b.who ? { who: b.who } : {}), ...(b.names ? { names: true as const } : {}) });

export function createWriteGoes(o: { log: LogStore; standing: StandingStore; connections: () => ConnectionsApi | undefined; always: () => Always | undefined; now: () => number }): WriteGoes {
  /** This action's writes on this connection, oldest first. */
  const writes = (facts: Pick<WriteFacts, "connectionId" | "action">): Wrote[] => {
    const by = new Map<string, Wrote>();
    for (const e of o.log.read({ kinds: ["connection_call"], limit: 5000 })) {
      const b = e.body as Call;
      if (b.op !== "write" || b.undoOf || b.connectionId !== facts.connectionId || b.action !== facts.action) continue;
      const had = by.get(b.callId);
      const kept = (b.input ?? undefined) as { input?: unknown; account?: string } | undefined;
      by.delete(b.callId); // in the order they ended
      by.set(b.callId, { at: Date.parse(e.ts), seq: e.seq, b, input: kept ? kept.input : had?.input, ...((kept?.account ?? had?.account) ? { account: kept?.account ?? had?.account } : {}) });
    }
    return [...by.values()];
  };
  const underGo = (goId: string): Wrote[] => {
    const by = new Map<string, Wrote>();
    for (const e of o.log.read({ kinds: ["connection_call"], limit: 5000 })) {
      const b = e.body as Call;
      if (b.standing === goId && !b.undoOf) by.set(b.callId, { at: Date.parse(e.ts), seq: e.seq, b, input: undefined });
    }
    return [...by.values()];
  };

  /** What was read before this write: the looks, and whether anything else came from outside. */
  const before = (q: WriteAsked): { looks: WriteLook[]; outside: boolean; lent: boolean } => {
    const looks = [...(q.looks ?? [])];
    let outside = false;
    let lent = !!q.lent;
    /** What a call brought back: a look's names, or the words a write was answered with. */
    const brought = (b: Call) => {
      if (b.state !== "done") return;
      if (b.op === "read" && b.action !== "search" && b.action !== "grant") looks.push(lookOf(b));
      else if (b.op === "write" && b.says) outside = true;
    };
    if (q.taskId)
      // One long job in one head: everything it ever read in the person's connections counts.
      for (const e of o.log.read({ stream: `task:${q.taskId}`, fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: INTO_TASK })) {
        if (e.kind === "connection_call") brought(e.body as Call);
        else if (e.kind === "bridge_msg") outside ||= (e.body as Bodies["bridge_msg"]).direction === "in";
        else if (e.kind === "task_event") {
          // What the partner had read when it wrote to the task, or words another program sent in (`carries`, `looks`);
          // and what reached it by itself: work handed over, an answer from elsewhere, news.
          const b = e.body as Bodies["task_event"];
          const raw = b.raw as { carries?: unknown; looks?: WriteLook[]; cause?: string } | undefined;
          if (raw?.carries || (b.role === "user" && b.from !== "user" && !b.conversation && ["handover", "result", "news"].includes(raw?.cause ?? ""))) outside = true;
          if (raw?.looks) looks.push(...raw.looks);
        }
        // An Auto's round that started on what its watch or its check found: that is in its brief.
        else if (e.kind === "task_open") outside ||= /<(observed|check-output)>/.test((e.body as Bodies["task_open"]).brief ?? "");
        else outside = true;
      }
    else if (q.chained && q.run !== undefined) {
      const evs = o.log.read({ fromSeq: q.run, limit: Number.MAX_SAFE_INTEGER, kinds: OUTSIDE });
      const persona = evs.find((e) => e.seq === q.run)?.persona;
      if (!persona) return { looks, outside: true, lent }; // the words it began with aren't there: can't tell
      for (const e of evs) {
        if (e.persona !== persona || e.stream === "watch") continue;
        // A task's own looks and mail stay in its head; its report and its record's news reach the partner's.
        if (e.stream.startsWith("task:") && ["connection_call", "user_msg", "web_look", "bridge_msg"].includes(e.kind)) continue;
        if (e.kind === "connection_call") brought(e.body as Call);
        else if (e.kind === "user_msg") {
          const b = e.body as Bodies["user_msg"];
          if (b.forwarded || b.shared || b.thread || b.passed) outside = true;
          if (b.relayed || b.app?.ask) lent = true;
        } else if (e.kind === "bridge_msg") outside ||= (e.body as Bodies["bridge_msg"]).direction === "in";
        else outside = true;
      }
    }
    return { looks, outside, lent };
  };

  /** The burst's questions this run was already asked: how many more each Go gave, and whether one still stops it: this asker's own, open, or their Hold on any of them. A card that ended any other way is asked again. */
  const asked = (goId: string, run: number, taskId?: string): { more: number; stopped: boolean } => {
    const open = new Map<string, { upTo: number; taskId?: string }>();
    let more = 0;
    let stopped = false;
    for (const e of o.log.read({ fromSeq: run, limit: Number.MAX_SAFE_INTEGER, kinds: ["decision", "decision_resolved"] })) {
      if (e.kind === "decision") {
        const d = e.body as Bodies["decision"];
        const m = d.write?.more;
        if (m?.standing === goId && m.run === run) open.set(d.decisionId, { upTo: m.upTo, ...(d.taskId ? { taskId: d.taskId } : {}) });
        continue;
      }
      const r = e.body as Bodies["decision_resolved"];
      const q = open.get(r.decisionId);
      if (!q) continue;
      open.delete(r.decisionId);
      if (r.option === "go" && r.by === "user") more += q.upTo - 1; // the one on the card is one of them
      else if (r.option === "hold" && r.by === "user") stopped = true;
    }
    return { more, stopped: stopped || [...open.values()].some((q) => q.taskId === taskId) };
  };

  const check = async (q: WriteAsked): Promise<WriteChecked> => {
    const c = o.connections();
    let facts = await c?.facts?.(q.connection, q.action);
    // Nobody vouches for it but what the catalog says of it, so that is asked again each time.
    if (facts?.reach === "unsaid") facts = await c?.facts?.(q.connection, q.action, true);
    if (!c || !facts || !standable(facts)) return facts ? { facts } : {};
    const unsaid = facts.reach === "unsaid";
    // Whatever its schema said: this one mentions someone, or has a field nobody can read.
    if (unsaid && reachesByInput(q.input)) return { facts };
    const shape = unsaid ? shapeOf(q.input, facts.schema) : undefined;
    const inInput = (q.input as { connection?: unknown } | undefined)?.connection; // oo's own way to name an account
    const account = q.account ?? (unsaid && typeof inInput === "string" && inInput.trim() ? inInput.trim() : undefined);
    const { looks, outside, lent } = before(q);
    const now = unsaid || looks.length ? await c.accountNow?.(q.connection, q.action, account) : undefined;
    if (unsaid && !now) return { facts }; // nobody can say which account it goes to
    const at = unsaid ? placeOf(q.input) : [];
    const service = serviceOf(facts.action);
    const own = q.own && !outside && !(unsaid && lent) && looks.every((l) => l.names && l.connectionId === facts.connectionId && l.service === service && !!l.who && l.who === now?.who);
    const ran = { ...(now?.pin ? { account: now.pin } : {}), ...(own && q.run !== undefined ? { run: q.run } : {}) };
    const offer = (): { always?: AlwaysAsk } => {
      const a = o.always();
      // A task's card, and one for a write nobody vouches for, offers it only when nothing outside could have asked
      // for it; the latter only for one place, and a call small enough to keep.
      if (!a || ((unsaid || q.taskId) && !own) || (unsaid && (at.length !== 1 || !shape))) return {};
      const name = at[0] && c.nameOf?.(facts.connectionId, at[0]);
      const conn = {
        connectionId: facts.connectionId,
        connection: facts.connection,
        action: facts.action,
        ...(account ? { account } : {}),
        ...(facts.inverse ? { inverse: { action: facts.inverse, by: "service" as const } } : {}),
        ...(facts.title ? { title: facts.title } : {}),
        kind: facts.kind,
        ...(unsaid ? { unsaid: true as const, who: now!.who, at: { ids: at, ...(name ? { name } : {}) }, shapes: [shape!], ...(facts.form ? { form: facts.form } : {}) } : {}),
      };
      // GQ4 counts Go's on the same action in the same connection (D601's where), and place.
      return { always: a.offer({ action: "connection_write", where: [[facts.connectionId, facts.action, ...at].join(" ")], conn }) };
    };
    const go = o.standing.coversWrite(facts.connectionId, facts.action, account, { ...(unsaid ? { unsaid: { who: now!.who, ...(facts.form ? { form: facts.form } : {}), ...(shape ? { shape } : {}) } } : {}), ...(q.taskId ? { taskId: q.taskId } : {}) });
    if (!go) return { facts, ...ran, ...offer() };
    if (!own) return { facts, held: "read" };
    const all = writes(facts);
    const mine = all.filter((r) => r.b.standing === go.id);
    // The same write failed or got no answer before, and nothing did it since: it asks now (never retried on its own).
    const target = writeTarget(q.input, q.account);
    const last = all.filter((r) => r.at >= o.now() - DAY_MS && (r.b.standing === go.id ? r.b.state !== "sending" : r.b.state === "done") && writeTarget(r.input, r.account) === target).at(-1);
    if (last?.b.state === "failed") return { facts, ...ran, held: last.b.lost || LOST.has(last.b.error ?? "") ? "lost" : "failed" };
    // Every write under it since the run began counts, whoever made it: two tasks at once share the one brake.
    const since = (r: Wrote) => (q.run !== undefined ? r.seq >= q.run : r.at >= o.now() - WRITE_BURST_MINUTES * 60_000);
    const inRun = mine.filter(since).reduce((n, r) => n + (unsaid ? itemsIn(r.input) : 1), 0);
    if (q.run !== undefined) {
      const a = asked(go.id, q.run, q.taskId);
      if (a.stopped) return { facts, ...ran, held: "stopped" };
      if (inRun + (unsaid ? itemsIn(q.input) : 1) <= WRITE_BURST_MAX + a.more) return { facts, ...ran, covered: go };
      const done = all.filter((r) => since(r) && r.b.state === "done");
      return { facts, ...ran, held: "burst", more: { standing: go.id, run: q.run, done: done.length, upTo: WRITE_RUN_MORE }, where: go.conn?.at?.name ?? facts.connection, wrote: done.map((r) => r.b.what ?? "").filter(Boolean) };
    }
    if (inRun >= WRITE_BURST_MAX) return { facts, held: "burst" };
    return { facts, ...ran, covered: go };
  };

  const ran = (go: StandingView, ok: boolean): { stopped?: "errors" } => {
    if (ok) return {};
    const last = underGo(go.id).slice(-WRITE_ERRORS_STOP);
    if (last.length === WRITE_ERRORS_STOP && last.every((r) => r.b.state === "failed")) {
      o.standing.revoke(go.id);
      return { stopped: "errors" };
    }
    return {};
  };

  // One at a time for each action: several asked for at once are counted, and stopped, like one after another.
  const line = new Map<string, Promise<unknown>>();
  return {
    check,
    ran,
    async attempt(q, what) {
      const key = q.action;
      const prev = line.get(key);
      let done!: () => void;
      const mine = new Promise<void>((r) => (done = r));
      const tail = (prev ?? Promise.resolve()).then(() => mine);
      line.set(key, tail);
      try {
        await prev;
        const g = await check(q);
        const c = o.connections();
        if (!g.covered || !c?.runCovered) return g;
        const go = g.covered;
        const r = await c.runCovered(q.connection, q.action, q.input, q.account, {
          standing: go.id,
          said: go.text,
          ...(go.by === "tap" ? { tapped: true } : {}),
          ...(go.conn?.inverse?.by === "you" ? { inverse: go.conn.inverse.action } : {}),
          what,
          ...(g.run !== undefined ? { run: g.run } : {}),
          ...(q.taskId ? { taskId: q.taskId } : {}),
          ...(g.account && go.conn?.who ? { pin: g.account } : {}),
        });
        return { ...g, ran: r, ...ran(go, r.ok) };
      } finally {
        done();
        if (line.get(key) === tail) line.delete(key);
      }
    },
    firstUse: (id) => o.standing.firstUse(id),
  };
}
