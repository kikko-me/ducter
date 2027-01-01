// D830 (design/connectors.md §18.8): installed source plugins reach the partner and tasks through
// the same connection tools as any account, as connections of their own kind (`public`):
//
//   - connections_list / connection_search list them with their reads, every one a read;
//   - connection_call and a task's connection_read run a read now, recorded as a connection_call;
//   - a task needs no grant: a public place holds nothing of the person's (a routine's run reads it);
//   - nothing about a source can be staged, covered by a standing go, or put on a card: it never writes.
//
// Everything that isn't a source goes to the connection store unchanged.
import type { Bodies } from "@ducter/protocol";
import type { ConnectionCaller, ConnectionInfo, ConnectionOutcome, LogStore } from "@ducter/protocol/src/internal.ts";
import type { ConnectionsStore } from "../connections.ts";
import { sourceSummary, type InstalledSource, type SourcesStore } from "./source.ts";

/** A source's connection id: never one a stored connection can have (theirs are generated). */
export const PUBLIC_PREFIX = "public:";

const NEVER_WRITES = (name: string) => `${name} only reads: a public source never writes, so there is nothing to ask the user or to run.`;

export function withSources(store: ConnectionsStore, sources: SourcesStore, log: LogStore): ConnectionsStore {
  const find = (key: string | undefined): InstalledSource | undefined => {
    if (!key) return undefined;
    const k = key.trim().toLowerCase();
    return sources.installed().find((s) => `${PUBLIC_PREFIX}${s.id}` === k || s.id === k || s.name.toLowerCase() === k || s.source.host === k);
  };
  const info = (s: InstalledSource, who: ConnectionCaller): ConnectionInfo => ({ id: `${PUBLIC_PREFIX}${s.id}`, name: s.name, source: "public", host: s.source.host, ...(who.role === "task" ? { granted: true } : {}) });
  const entry = (s: InstalledSource) => ({ connection: s.name, kind: "public", note: "A public place: reads only, no account.", actions: s.source.reads.map((r) => ({ id: r.id, description: r.description, op: "read" as const })) });
  const record = (s: InstalledSource, who: ConnectionCaller, action: string, b: Pick<Bodies["connection_call"], "state" | "summary" | "error">) => {
    const taskId = who.role === "task" ? who.taskId : undefined;
    const body: Bodies["connection_call"] = { callId: `cc_${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`, connectionId: `${PUBLIC_PREFIX}${s.id}`, connection: s.name, action, op: "read", ...b, ...(taskId ? { taskId } : {}) };
    log.append({ stream: who.role === "watch" ? "watch" : taskId ? `task:${taskId}` : "channel", origin: who.role === "watch" ? "system" : taskId ? "task" : "partner", kind: "connection_call", body });
  };
  const matches = (s: InstalledSource, query: string) => {
    const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
    const hay = `${s.name} ${s.source.host} ${s.source.reads.map((r) => `${r.id} ${r.description}`).join(" ")}`.toLowerCase();
    return !words.length || words.some((w) => hay.includes(w));
  };

  return {
    ...store,
    list(who) {
      return [...store.list(who), ...sources.installed().map((s) => info(s, who))];
    },
    async search(who, query, o = {}) {
      const one = find(o.connection);
      if (one) {
        record(one, who, "search", { state: "done", summary: `search: ${query}`.slice(0, 200) });
        return { ok: true, op: "read", result: [entry(one)] };
      }
      const base = await store.search(who, query, o);
      if (o.connection) return base;
      const extra = sources.installed().filter((s) => matches(s, query));
      if (!extra.length) return base;
      const head = base.ok ? (Array.isArray(base.result) ? base.result : [base.result]) : [{ accounts: base.error }];
      return { ok: true, op: "read", result: [...head, ...extra.map(entry)] };
    },
    async guide(who, key, action) {
      const s = find(key);
      if (!s) return store.guide(who, key, action);
      const r = s.source.reads.find((x) => x.id === action);
      if (!r) return { ok: false, error: `No read ${action} on ${s.name}; it has ${s.source.reads.map((x) => x.id).join(", ")}.` };
      return { ok: true, op: "read", result: { op: "read", description: r.description, input: r.params } };
    },
    async classify(key, action) {
      return find(key) ? "read" : store.classify(key, action);
    },
    async inputProblem(key, action, input) {
      return find(key) ? undefined : store.inputProblem?.(key, action, input);
    },
    async read(who, key, action, input, account) {
      const s = find(key);
      if (!s) return store.read(who, key, action, input, account);
      const args = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
      const r = await sources.read(s.id, action, args);
      if (!r.ok) {
        record(s, who, action, { state: "failed", error: r.error.slice(0, 200) });
        return { ok: false, op: "read", error: r.error } satisfies ConnectionOutcome;
      }
      record(s, who, action, { state: "done", summary: sourceSummary(r.data) });
      return { ok: true, op: "read", result: r.data };
    },
    stage(key, action, input, decisionId, account, o) {
      const s = find(key);
      return s ? { ok: false, error: NEVER_WRITES(s.name) } : store.stage(key, action, input, decisionId, account, o);
    },
    async facts(key, action, fresh) {
      return find(key) ? undefined : store.facts?.(key, action, fresh);
    },
    async runCovered(key, action, input, account, go, stream) {
      const s = find(key);
      if (s) return { ok: false, error: NEVER_WRITES(s.name) };
      return store.runCovered!(key, action, input, account, go, stream);
    },
    async runWords(key, action, input, account, go, stream) {
      const s = find(key);
      if (s) return { ok: false, error: NEVER_WRITES(s.name) };
      return store.runWords!(key, action, input, account, go, stream);
    },
    recoverTaskWrites() {
      return store.recoverTaskWrites?.() ?? 0;
    },
    recoverWords() {
      return store.recoverWords?.() ?? 0;
    },
    undoWords(callId) {
      return store.undoWords?.(callId) ?? false;
    },
    setNever(key, action, on) {
      return find(key) ? false : (store.setNever?.(key, action, on) ?? false);
    },
    grant(taskId, key) {
      // Every task may read an installed source: there is nothing of the person's to grant.
      return find(key) ? { ok: true } : store.grant(taskId, key);
    },
  };
}
