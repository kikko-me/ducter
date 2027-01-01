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
//     says nothing, which the person allowed knowing that: for that account, and for the one place its
//     input names (a page, a database, a folder) or, when it names none, the whole account;
//   - never one the service marks destructive, never one that reaches people, never the floor
//     (paying, sign-ins, deleting), and never an input that names or mentions someone (write-reach.ts);
//   - only on the person's own words, with nothing outside read before it (a mail, a page, another
//     agent's message): a write such content asked for still gets a card. A look in the same service
//     and account that brought back only names (titles, ids) is how a write finds its place, so it
//     doesn't count (D1301), unless a name could choose where a write goes: an unsaid write after a look
//     needs a go for that very place;
//   - a failed or unanswered write is never retried, and the same write asks next time; one this run
//     did already isn't done twice;
//   - a burst (WRITE_BURST_MAX in one run) asks once whether to go on (D1301); the permission stays.
//     WRITE_ERRORS_STOP errors in a row still take it back, and the turn's one line says so.
// A run is what came of one message of theirs: the turn it opened, and the turns its own writes' Go's
// woke. The brake reads the Log (the covered calls, by the go's id and the run), so it holds across
// restarts and keeps no store of its own.
import { WRITE_BURST_MAX, WRITE_BURST_MINUTES, WRITE_ERRORS_STOP, WRITE_RUN_MORE, type AlwaysAsk, type Bodies, type EventKind, type StandingView } from "@ducter/protocol";
import type { ConnectionOutcome, ConnectionsApi, LogStore, WriteAsked, WriteChecked, WriteFacts, WriteLook } from "@ducter/protocol/src/internal.ts";
import type { Always } from "./always.ts";
import { standable, writeTarget } from "./connections.ts";
import type { StandingStore } from "./standing.ts";
import { placeOf, reachesByInput } from "./write-reach.ts";

/** A covered call recorded with one of these (the link's own reasons) got no answer: it may have happened. */
const LOST = new Set(["unreachable", "not_mcp", "blocked"]);
const DAY_MS = 86_400_000;
type Call = Bodies["connection_call"];

/** Everything that brings words from outside into the conversation, whoever asked for it. */
const OUTSIDE: EventKind[] = ["connection_call", "web_look", "bridge_msg", "chat_other", "user_msg", "report", "phone_call", "source_seen", "task_talk", "next_step", "keep_stuck", "mend", "until"];

export interface WriteGoes {
  check(q: WriteAsked): Promise<WriteChecked>;
  /** check, then the write under the go it found, one at a time for each action. */
  attempt(q: WriteAsked, what: string): Promise<WriteChecked & { ran?: ConnectionOutcome & { lost?: boolean }; stopped?: "errors" }>;
  /** After a covered write: errors in a row stop the go. */
  ran(go: StandingView, ok: boolean): { stopped?: "errors" };
  /** The first time this go ran (the one-time line). */
  firstUse(id: string): boolean;
}

/** One write as it ended (its lines in the Log as one, by its id). */
interface Wrote {
  at: number;
  b: Call;
  input: unknown;
  account?: string;
}

const sameInput = (v: unknown): string =>
  JSON.stringify(v ?? null, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as object).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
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
      by.set(b.callId, { at: Date.parse(e.ts), b, input: kept ? kept.input : had?.input, ...((kept?.account ?? had?.account) ? { account: kept?.account ?? had?.account } : {}) });
    }
    return [...by.values()];
  };
  const underGo = (goId: string): Wrote[] => {
    const by = new Map<string, Wrote>();
    for (const e of o.log.read({ kinds: ["connection_call"], limit: 5000 })) {
      const b = e.body as Call;
      if (b.standing === goId && !b.undoOf) by.set(b.callId, { at: Date.parse(e.ts), b, input: undefined });
    }
    return [...by.values()];
  };

  /** What was read before this write: the looks, and whether anything else came from outside. */
  const before = (q: WriteAsked): { looks: WriteLook[]; outside: boolean } => {
    const looks = [...(q.looks ?? [])];
    let outside = false;
    if (q.taskId)
      // One long job in one head: everything it ever read in the person's connections counts.
      for (const e of o.log.read({ stream: `task:${q.taskId}`, fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["connection_call"] })) {
        const b = e.body as Call;
        if (b.op === "read" && b.state === "done" && b.action !== "search" && b.action !== "grant") looks.push(lookOf(b));
      }
    else if (q.chained && q.run !== undefined) {
      const evs = o.log.read({ fromSeq: q.run, limit: Number.MAX_SAFE_INTEGER, kinds: OUTSIDE });
      const persona = evs.find((e) => e.seq === q.run)?.persona;
      if (!persona) return { looks, outside: true }; // the words it began with aren't there: can't tell
      for (const e of evs) {
        if (e.persona !== persona || e.stream === "watch") continue;
        // A task's own looks and mail stay in its head; its report and its record's news reach the partner's.
        if (e.stream.startsWith("task:") && ["connection_call", "user_msg", "web_look", "bridge_msg"].includes(e.kind)) continue;
        if (e.kind === "connection_call") {
          const b = e.body as Call;
          if (b.op === "read" && b.state === "done" && b.action !== "search") looks.push(lookOf(b));
        } else if (e.kind === "user_msg") {
          const b = e.body as Bodies["user_msg"];
          if (b.forwarded || b.shared || b.thread || b.passed || b.relayed || b.app?.ask) outside = true;
        } else if (e.kind === "bridge_msg") outside ||= (e.body as Bodies["bridge_msg"]).direction === "in";
        else outside = true;
      }
    }
    return { looks, outside };
  };

  /** The burst's questions this run was already asked: how many more each Go gave, and whether one still stops it. */
  const asked = (goId: string, run: number): { more: number; stopped: boolean } => {
    const open = new Map<string, number>();
    let more = 0;
    let stopped = false;
    for (const e of o.log.read({ fromSeq: run, limit: Number.MAX_SAFE_INTEGER, kinds: ["decision", "decision_resolved"] })) {
      if (e.kind === "decision") {
        const d = e.body as Bodies["decision"];
        const m = d.write?.more;
        if (m?.standing === goId && m.run === run) open.set(d.decisionId, m.upTo);
        continue;
      }
      const r = e.body as Bodies["decision_resolved"];
      const upTo = open.get(r.decisionId);
      if (upTo === undefined) continue;
      open.delete(r.decisionId);
      if (r.option === "go" && r.by === "user") more += upTo - 1; // the one on the card is one of them
      else stopped = true;
    }
    return { more, stopped: stopped || open.size > 0 };
  };

  const check = async (q: WriteAsked): Promise<WriteChecked> => {
    const c = o.connections();
    const facts = await c?.facts?.(q.connection, q.action);
    if (!c || !facts || !standable(facts)) return facts ? { facts } : {};
    const unsaid = facts.reach === "unsaid";
    // Whatever its schema said: this one names or mentions someone, or takes something away.
    if (unsaid && reachesByInput(q.input)) return { facts };
    const inInput = (q.input as { connection?: unknown } | undefined)?.connection; // oo's own way to name an account
    const account = q.account ?? (unsaid && typeof inInput === "string" && inInput.trim() ? inInput.trim() : undefined);
    const { looks, outside } = before(q);
    const now = unsaid || looks.length ? await c.accountNow?.(q.connection, q.action, account) : undefined;
    if (unsaid && !now) return { facts }; // nobody can say which account it goes to
    const at = unsaid ? placeOf(q.input) : [];
    const service = serviceOf(facts.action);
    const own = q.own && !outside && looks.every((l) => l.names && l.connectionId === facts.connectionId && l.service === service && !!l.who && l.who === now?.who);
    const ran = { ...(now?.pin ? { account: now.pin } : {}), ...(own && q.run !== undefined ? { run: q.run } : {}) };
    const offer = (): { always?: AlwaysAsk } => {
      const a = o.always();
      // A task's card, and one for a write nobody vouches for, offers it only when nothing outside could have asked for it.
      // A task's own reading of the web isn't seen here, so its unsaid write needs a place to hold it to.
      if (!a || ((unsaid || q.taskId) && !own) || (q.taskId && unsaid && !at.length)) return {};
      const name = at.map((id) => c.nameOf?.(facts.connectionId, id)).find(Boolean);
      const conn = {
        connectionId: facts.connectionId,
        connection: facts.connection,
        action: facts.action,
        ...(account ? { account } : {}),
        ...(facts.inverse ? { inverse: { action: facts.inverse, by: "service" as const } } : {}),
        ...(facts.title ? { title: facts.title } : {}),
        kind: facts.kind,
        ...(unsaid ? { unsaid: true as const, who: now!.who, ...(at.length ? { at: { ids: at, ...(name ? { name } : {}) } } : {}) } : {}),
      };
      // GQ4 counts Go's on the same action in the same connection (D601's where), and place.
      return { always: a.offer({ action: "connection_write", where: [[facts.connectionId, facts.action, ...at].join(" ")], conn }) };
    };
    const go = o.standing.coversWrite(facts.connectionId, facts.action, account, { ...(unsaid ? { unsaid, at, who: now!.who } : {}), ...(q.taskId ? { taskId: q.taskId } : {}) });
    if (!go) return { facts, ...ran, ...offer() };
    if (!own) return { facts, held: "read" };
    // A name that came back could steer where it goes: then only a go for that very place. Its card offers one.
    if (unsaid && !go.conn?.at && (q.taskId || (looks.length && at.length))) return { facts, ...ran, held: "read", ...offer() };
    const all = writes(facts);
    const mine = all.filter((r) => r.b.standing === go.id);
    // The same write failed or got no answer before, and nothing did it since: it asks now (never retried on its own).
    const target = writeTarget(q.input, q.account);
    const last = all.filter((r) => r.at >= o.now() - DAY_MS && (r.b.standing === go.id ? r.b.state !== "sending" : r.b.state === "done") && writeTarget(r.input, r.account) === target).at(-1);
    if (last?.b.state === "failed") return { facts, ...ran, held: last.b.lost || LOST.has(last.b.error ?? "") ? "lost" : "failed" };
    const inRun = q.run !== undefined ? mine.filter((r) => r.b.run === q.run) : mine.filter((r) => r.at >= o.now() - WRITE_BURST_MINUTES * 60_000);
    if (q.run !== undefined) {
      const same = sameInput(q.input);
      if (all.some((r) => r.b.run === q.run && r.b.state === "done" && (r.account ?? "") === (q.account ?? "") && sameInput(r.input) === same)) return { facts, ...ran, held: "again" };
      const a = asked(go.id, q.run);
      if (a.stopped) return { facts, ...ran, held: "stopped" };
      if (inRun.length < WRITE_BURST_MAX + a.more) return { facts, ...ran, covered: go };
      const done = all.filter((r) => r.b.run === q.run && r.b.state === "done");
      return { facts, ...ran, held: "burst", more: { standing: go.id, run: q.run, done: done.length, upTo: WRITE_RUN_MORE }, where: go.conn?.at?.name ?? facts.connection, wrote: done.map((r) => r.b.what ?? "").filter(Boolean) };
    }
    if (inRun.length >= WRITE_BURST_MAX) return { facts, held: "burst" };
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
