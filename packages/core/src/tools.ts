// Core-owned Ducter MCP tools: log_search, log_read (both roles), task_read (partner).
// report_to_main / checkpoint come from @ducter/runner's registerTaskTools(core); core reacts
// to the appended `report` events (decisions.ts), not inside the tool handler.
import type { Bodies, LogEvent } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import type { CoreMcpHub } from "./mcp.ts";
import { DEFAULT_PARTNER, channelOf, partnerOfStream } from "@ducter/protocol/src/partners.ts";
import type { Whose } from "./partner-view.ts";
import { taskStream, type CoreRegistry } from "./registry.ts";

const MAX_LIMIT = 200;

/** Compact form for tool output: drops raw harness payloads. */
const compact = (e: LogEvent) => {
  const body = { ...(e.body as Record<string, unknown>) };
  delete body.raw;
  return { seq: e.seq, ts: e.ts, stream: e.stream, origin: e.origin, kind: e.kind, body, ...(e.supersedes ? { supersedes: e.supersedes } : {}) };
};
const clampLimit = (n: unknown, d: number) => Math.min(MAX_LIMIT, Math.max(1, Number(n) || d));

// Principle 5: a read is capped before it enters. A search hit is a pointer with enough text to
// judge it; log_read on its seq gives the whole event.
const HIT_CHARS = 1200;
const clipStrings = (v: unknown): unknown => {
  if (typeof v === "string") return v.length <= HIT_CHARS ? v : `${v.slice(0, HIT_CHARS - 1)}…`;
  if (Array.isArray(v)) return v.map(clipStrings);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clipStrings(x)]));
  return v;
};
const hit = (e: LogEvent) => {
  const c = compact(e);
  return { ...c, body: clipStrings(c.body) };
};

/**
 * D1262: a question found says how it was answered. The answer is an event of its own with no words in it,
 * so a search found "Switch to zstd?" and never the Go: the partner then said it was never settled.
 */
const answeredBy = (log: Pick<LogStore, "read">) => (e: LogEvent): LogEvent => {
  if (e.kind !== "decision") return e;
  const id = (e.body as Bodies["decision"]).decisionId;
  const a = log.read({ stream: e.stream, fromSeq: e.seq + 1, kinds: ["decision_resolved"], text: id, limit: 1 })[0];
  const b = a?.body as Bodies["decision_resolved"] | undefined;
  if (b?.decisionId !== id) return e;
  return { ...e, body: { ...(e.body as object), answered: { option: b.option, by: b.by, ...(b.text ? { text: b.text } : {}), seq: a!.seq, ts: a!.ts } } } as unknown as LogEvent;
};

export function registerCoreTools(mcp: CoreMcpHub, log: LogStore, tasks: CoreRegistry, whose?: Whose, /** What stands of a work with a list; undefined: it has none. */ work?: (taskId: string) => object | undefined) {
  // D312: with more than one partner, a partner reads only its own: "channel" is its own
  // conversation, another's conversation and another's tasks are out of reach, a wide search keeps
  // only its own (one partner: everything, as before).
  const who = (ctx: { persona?: string }) => ctx.persona ?? DEFAULT_PARTNER;
  const mine = (p: string) => (e: LogEvent) => !whose || whose.ofEvent(e) === p;
  const shown = (p: string) => (e: LogEvent) => (whose && e.stream === channelOf(p) ? { ...e, stream: "channel" } : e);
  const streamFor = (p: string, s: string | undefined): string | undefined => {
    if (s === undefined || !whose) return s;
    if (s === "channel") return channelOf(p);
    const conv = partnerOfStream(s);
    if (conv !== undefined && s !== channelOf(p)) throw new Error(`${s} is out of reach: it is another partner's conversation.`);
    if (s.startsWith("task:") && whose.ofTask(s.slice(5)) !== p) throw new Error(`unknown task ${s.slice(5)}`);
    return s;
  };
  const logSearch = {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "Words to find, any language. Use the distinctive words the person likely used (their own language and terms, names, ids), not a paraphrase.",
      },
      stream: { type: "string", description: '"channel" or "task:<id>"; omit for all' },
      limit: { type: "number" },
    },
    required: ["query"],
  };
  const logRead = {
    type: "object",
    properties: {
      stream: { type: "string", description: '"channel" or "task:<id>"' },
      fromSeq: { type: "number", description: "Read forward from this seq; omit for the latest events" },
      limit: { type: "number" },
    },
    required: ["stream"],
  };
  // D838 made a task's card searchable for the person's find in the conversation; an agent's
  // log_search still lands on the source it restates (the report), never on the card (D653).
  const source = (e: { kind: string }) => e.kind !== "subject_card";
  mcp.register(
    "partner",
    "log_search",
    "Search the whole Ducter Log (the conversation, from its first day, and every task). Best matches first; each hit has its seq, and log_read from near that seq gives the context. A file, picture, table or PR Ducter made: made_find instead; an earlier task the user names: task_find.",
    logSearch,
    async (a, ctx) => {
      const p = who(ctx);
      const stream = streamFor(p, a.stream ? String(a.stream) : undefined);
      const limit = clampLimit(a.limit, 12);
      if (stream || !whose) return log.search(String(a.query ?? ""), { stream, limit: MAX_LIMIT }).filter(source).slice(0, limit).map(answeredBy(log)).map(shown(p)).map(hit);
      return log.search(String(a.query ?? ""), { limit: MAX_LIMIT }).filter(source).filter(mine(p)).slice(0, limit).map(answeredBy(log)).map(shown(p)).map(hit);
    },
  );
  mcp.register("partner", "log_read", "Read events from one Log stream in order.", logRead, async (a, ctx) => {
    const p = who(ctx);
    return log.read({ stream: streamFor(p, String(a.stream)), fromSeq: a.fromSeq, limit: clampLimit(a.limit, 50) }).map(shown(p)).map(compact);
  });

  // A task reads only within its reach (focus-window.md "Pull tools"): its own stream, its
  // persona's channel, and its persona's other tasks. A browser task reads only its own stream
  // (D62), so a hostile page can't pull the conversation out through it.
  const reachOf = (taskId: string | undefined) => {
    const me = taskId ? tasks.get(taskId) : undefined;
    if (!me) throw new Error("log tools need a task");
    const own = taskStream(me.taskId);
    const onlyOwn = me.place.kind === "browser";
    // D312: "the conversation" is its own partner's.
    const conv = whose ? channelOf(whose.ofTask(me.taskId)) : "channel";
    const ok = (e: LogEvent) => {
      if (e.stream === own) return true;
      if (onlyOwn || e.persona !== me.persona) return false;
      if (e.stream === conv) return true;
      if (!e.stream.startsWith("task:")) return false;
      return tasks.get(e.stream.slice("task:".length))?.persona === me.persona;
    };
    const streamOk = (s: string) => {
      if (s === own) return true;
      if (onlyOwn) return false;
      if (s === "channel" || s === conv) return true;
      return s.startsWith("task:") && tasks.get(s.slice("task:".length))?.persona === me.persona;
    };
    const refuse = (s: string) => new Error(onlyOwn ? `${s} is out of reach: a browser task reads only its own stream (${own}).` : `${s} is out of reach: read ${own}, "channel", or another task of the same person.`);
    return { own, ok, streamOk, refuse, conv };
  };
  mcp.register(
    "task",
    "log_search",
    "Search the Ducter Log within your reach: the conversation, your own task and the other tasks for the same person (a browser task: only its own). Best matches first; each hit has its seq, and log_read from near that seq gives the context.",
    logSearch,
    async (a, ctx) => {
      const r = reachOf(ctx.taskId);
      const stream = a.stream ? String(a.stream) : undefined;
      if (stream && !r.streamOk(stream)) throw r.refuse(stream);
      const limit = clampLimit(a.limit, 12);
      // Search wide, then keep what is in reach (the store has no multi-stream filter).
      const found = log.search(String(a.query ?? ""), { stream: stream === "channel" ? r.conv : (stream ?? (r.streamOk("channel") ? undefined : r.own)), limit: MAX_LIMIT });
      return found.filter(source).filter(r.ok).slice(0, limit).map(answeredBy(log)).map(hit);
    },
  );
  mcp.register("task", "log_read", "Read events from one Log stream in order: your own task's, the conversation (\"channel\"), or another task of the same person.", logRead, async (a, ctx) => {
    const r = reachOf(ctx.taskId);
    const stream = String(a.stream);
    if (!r.streamOk(stream)) throw r.refuse(stream);
    return log.read({ stream: stream === "channel" ? r.conv : stream, fromSeq: a.fromSeq, limit: clampLimit(a.limit, 50) }).filter(r.ok).map(compact);
  });

  mcp.register(
    "partner",
    "task_read",
    "Read a task: its card, its latest report, or its transcript.",
    {
      type: "object",
      properties: {
        taskId: { type: "string" },
        level: { type: "string", enum: ["card", "report", "transcript"] },
        limit: { type: "number" },
      },
      required: ["taskId"],
    },
    async (a, ctx) => {
      const card = tasks.get(String(a.taskId));
      if (!card || (whose && whose.ofTask(card.taskId) !== who(ctx))) throw new Error(`unknown task ${a.taskId}`);
      // Work with a list: the same record Ducter answers from in its own talk, so there are never two accounts of it.
      const its = work?.(card.taskId);
      if (a.level === "report") return { card, report: card.lastReport ?? null, ...(its ? { work: its } : {}) };
      if (a.level === "transcript")
        return { card, events: log.read({ stream: taskStream(card.taskId), limit: clampLimit(a.limit, 50) }).map(compact) };
      return its ? { ...card, work: its } : card;
    },
  );
}
