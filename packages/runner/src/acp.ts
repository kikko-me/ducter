// Ducter's own ACP (Agent Client Protocol) client, issue #343 (supersedes D749): JSON-RPC 2.0
// over the agent's stdio, spoken by Ducter itself — not through OAR, which deliberately exposes
// no generic `acp` runtime. This is the ONLY module that speaks ACP; callers see Ducter's own
// HarnessSession / HarnessEvent (protocol/src/internal.ts) plus the observed AcpCapabilities.
//
// Why a small client of our own instead of the `@agentclientprotocol/sdk` (1.9.0, a transitive
// dependency of OAR): the SDK's v2 surface is `experimental/v2` over an unstable schema with no
// spec-version pin of its own, and everything phase 1 needs — negotiate, one prompt at a time,
// streamed updates, cancel, one permission request, resume — is a handful of wire shapes. A
// client of our own pins the v2 surface to exactly one schema (ACP_V2_SPEC), is tested against
// fake agents with no SDK in the way, and adds no direct dependency.
//
// Phase 1 calls: initialize, session/new, session/prompt (streamed text and tool updates; a v2
// `state_update` idle ends the turn, a v1 prompt response's stopReason does), session/cancel,
// session/request_permission (held for Ducter's Go/Hold, never answered by code), and resume
// (v2 `session/resume` with replay, v1 `session/load`) only when the agent advertises it.
//
// Trust: the child's env is the allowlist the person granted plus a fixed base (HOME, TMPDIR and
// the folders the command can come from) — nothing of Ducter's own env is inherited, by design
// (packages/core/src/plugins/agent.ts builds the values from Ducter's key store).
import { markSlowStart } from "@ducter/protocol/src/start-again.ts";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { DUCTER_VERSION } from "@ducter/protocol/src/version.ts";
import {
  ACP_V1_VERSION,
  ACP_V2_VERSION,
  ACP_V2_SPEC,
  type AcpCapabilities,
  type AcpPermission,
  type AcpVersion,
} from "@ducter/protocol/src/acp.ts";
import { NotNowError, SessionGoneError, type HarnessEvent, type HarnessSession, type NativeEntry } from "@ducter/protocol/src/internal.ts";

/** How long initialize (and a v2 prompt acceptance) may take; a silent agent is refused, never hung. */
export const ACP_INIT_TIMEOUT_MS = 60_000;
export const ACP_PROMPT_ACK_TIMEOUT_MS = 30_000;

/** The child process handle the spawner returns. */
export interface AcpChild {
  pid?: number;
  kill(): void;
  exited: Promise<number | null>;
}

/** The spawn seam: Bun.spawn by default, a fake child in some tests. */
export interface AcpSpawn {
  (command: string, args: string[], opts: { cwd: string; env: Record<string, string> }): AcpChild & {
    stdin: { write(text: string): void };
    stdout: AsyncIterable<Uint8Array>;
    stderr: AsyncIterable<Uint8Array>;
  };
}

/** Bun.spawn as the default spawner. */
export function bunSpawn(command: string, args: string[], opts: { cwd: string; env: Record<string, string> }): ReturnType<AcpSpawn> {
  const p = Bun.spawn([command, ...args], { cwd: opts.cwd, env: opts.env, stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  return {
    pid: p.pid,
    kill: () => void p.kill(),
    exited: p.exited as Promise<number | null>,
    stdin: { write: (text: string) => void p.stdin?.write(text) },
    stdout: p.stdout,
    stderr: p.stderr,
  };
}

export interface AcpStartOptions {
  command: string;
  args: string[];
  /** The session's folder: the task's, or (cwd: "plugin") the plugin's own. */
  cwd: string;
  /** The agent's manifest preference and fallback. */
  prefer: "v2" | "v1";
  fallback: boolean;
  /** The granted environment: only these names with their values (values never logged). */
  env: Record<string, string>;
  /** The MCP servers the person granted, as Ducter offers them (name, url). */
  mcp: { name: string; url: string; headers?: Record<string, string> }[];
  /** Ducter's own instructions to a task, sent as the first message's preamble. */
  instructions?: string;
  /** The plugin's own name, for the words of a refusal. */
  pluginName: string;
  /** A session to resume, when the agent advertises it (v2 session/resume, v1 session/load). */
  resumeSessionId?: string;
  startTimeoutMs?: number;
  spawn?: AcpSpawn;
  version?: string;
}

/** The session the runner sees: a Ducter HarnessSession plus the observed negotiation. */
export interface AcpSession extends HarnessSession {
  readonly acp: AcpCapabilities;
  /** The permission request the person owes an answer to, if one is open. */
  pendingPermission(): AcpPermission | undefined;
  /** Hears every permission request the agent sends (before any answer; never answered by code). */
  onPermission(fn: (p: AcpPermission) => void): void;
  /**
   * Ducter's answer to the held permission request, in the person's words: selected only when
   * they match one of the agent's own options verbatim; anything else cancels (never approves), and
   * answers false: the words are still the task's to say (D1155).
   */
  answerPermission(words: string): boolean | Promise<boolean>;
  /** D769: the agent's own slash commands as it last announced them (undefined: none yet). */
  commands(): NativeEntry[] | undefined;
}

// ---------- transport ----------

interface RpcRequest {
  jsonrpc: "2.0";
  id: number;
  method: string;
  params?: unknown;
}
interface RpcNotification {
  jsonrpc: "2.0";
  method: string;
  params?: unknown;
}
interface RpcResponse {
  jsonrpc: "2.0";
  id: number;
  result?: unknown;
  error?: { code: number; message: string };
}
type RpcMessage = RpcRequest | RpcNotification | RpcResponse;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Newline-delimited JSON in from the agent's stdout. */
class LineReader {
  private buf = Buffer.alloc(0);
  private ended = false;
  private endFns: (() => void)[] = [];
  private cancelled = false;
  private done = false;
  constructor(
    private next: () => Promise<IteratorResult<Uint8Array>>,
    private onMessage: (m: RpcMessage) => void,
    private onEnd: () => void,
  ) {
    void this.run();
  }
  private async run() {
    try {
      for (;;) {
        const r = await this.next();
        if (r.done) break;
        this.buf = this.buf.length ? Buffer.concat([this.buf, r.value]) : Buffer.from(r.value);
        for (;;) {
          const at = this.buf.indexOf(0x0a);
          if (at < 0) break;
          const line = this.buf.subarray(0, at).toString("utf8").trim();
          this.buf = this.buf.subarray(at + 1);
          if (!line) continue;
          try {
            const m = JSON.parse(line) as RpcMessage;
            if (isObj(m)) this.onMessage(m);
          } catch {
            /* a malformed line is skipped; the stream's own end is the failure */
          }
        }
        if (this.done) return;
      }
    } catch {
      /* the stream died */
    }
    if (!this.cancelled && !this.done) {
      this.done = true;
      this.onEnd();
    }
  }
  cancel() {
    this.cancelled = true;
  }
  endedOnce(fn: () => void) {
    if (this.done) fn();
    else this.endFns.push(fn);
  }
}

/** One agent process: requests with an id, notifications without, and raw responses to the
 *  agent's own requests (permission, and a refusal for anything we don't implement). */
class AcpConn {
  private id = 0;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer?: ReturnType<typeof setTimeout> }>();
  private reader: LineReader | undefined;
  /** The session's handler for the agent's own requests; set once the session exists. */
  handler: (req: { id: number; method: string; params: unknown }) => void = () => {};
  constructor(
    private child: AcpChild & { stdin: { write(text: string): void }; stdout: AsyncIterable<Uint8Array>; stderr: AsyncIterable<Uint8Array> },
    onEnd: () => void,
  ) {
    const it = child.stdout[Symbol.asyncIterator]();
    this.reader = new LineReader(
      () => it.next(),
      (m) => {
        if ("id" in m && m.id !== undefined && ("result" in m || "error" in m)) {
          const r = m as RpcResponse;
          const p = this.pending.get(r.id);
          if (p) {
            this.pending.delete(r.id);
            if (p.timer) clearTimeout(p.timer);
            if (r.error) p.reject(new Error(`acp ${r.error.code}: ${r.error.message}`));
            else p.resolve(r.result);
          }
          return;
        }
        const msg = m as RpcRequest | RpcNotification;
        const id = (msg as { id?: unknown }).id;
        this.handler({ id: typeof id === "number" ? id : -1, method: msg.method, params: msg.params });
      },
      onEnd,
    );
    void child.stderr[Symbol.asyncIterator]();
    void child.exited.then((code) => {
      // A crash mid-session ends the stream with its exit code in the last event.
      this.exitCode = code;
    });
  }
  private exitCode: number | null | undefined = undefined;
  request(method: string, params: unknown, timeoutMs?: number): Promise<unknown> {
    const id = ++this.id;
    return new Promise((resolvePromise, reject) => {
      const timer = timeoutMs
        ? setTimeout(() => {
            this.pending.delete(id);
            reject(Object.assign(new Error(`${method} timed out after ${timeoutMs} ms`), { timeoutMs }));
          }, timeoutMs)
        : undefined;
      this.pending.set(id, { resolve: resolvePromise, reject, timer });
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params } satisfies RpcRequest)}\n`);
    });
  }
  /** Answers one of the agent's own requests (permission, or a refusal for an unknown method). */
  respond(id: number, result: unknown) {
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, result } satisfies RpcResponse)}\n`);
  }
  notify(method: string, params: unknown) {
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params } satisfies RpcNotification)}\n`);
  }
  onEnd(fn: () => void) {
    this.reader?.endedOnce(fn);
  }
  kill() {
    this.reader?.cancel();
    this.child.kill();
  }
}

// ---------- shapes per version ----------

const textBlock = (text: string) => ({ type: "text", text });

function mcpServerFor(s: { name: string; url: string; headers?: Record<string, string> }): unknown {
  const headers = s.headers ? Object.entries(s.headers).map(([name, value]) => ({ name, value })) : undefined;
  return { name: s.name, type: "http", url: s.url, ...(headers?.length ? { headers } : {}) };
}

/** The agent's advertised capabilities, read from its initialize answer (observed, never assumed). */
export function capsFrom(version: AcpVersion, agent: Record<string, unknown>): AcpCapabilities {
  const degraded: string[] = ["steer"];
  if (version === ACP_V2_VERSION) {
    const session = isObj(agent.session) ? agent.session : {};
    const mcp = isObj(session.mcp) ? session.mcp : {};
    const prompt = isObj(session.prompt) ? session.prompt : {};
    const mcpTransports: string[] = [];
    if (mcp.http !== undefined && mcp.http !== null) mcpTransports.push("http");
    if (mcp.stdio !== undefined && mcp.stdio !== null) mcpTransports.push("stdio");
    if (mcp.acp !== undefined && mcp.acp !== null) mcpTransports.push("acp");
    const images = prompt.image !== undefined && prompt.image !== null;
    const resume = session.resume !== undefined && session.resume !== null;
    if (!resume) degraded.push("resume");
    if (!mcpTransports.includes("http")) degraded.push("mcp");
    if (!images) degraded.push("images");
    return { version, spec: ACP_V2_SPEC, streaming: true, tools: false, resume, permission: false, permissionModes: [], mcp: mcpTransports, images, steer: false, degraded };
  }
  const prompt = isObj(agent.promptCapabilities) ? agent.promptCapabilities : {};
  const mcp = isObj(agent.mcpCapabilities) ? agent.mcpCapabilities : {};
  const mcpTransports: string[] = [];
  if (mcp.http === true) mcpTransports.push("http");
  if (mcp.sse === true) mcpTransports.push("sse");
  if (mcp.acp === true) mcpTransports.push("acp");
  const images = prompt.image === true;
  const resume = agent.loadSession === true;
  if (!resume) degraded.push("resume");
  if (!mcpTransports.includes("http")) degraded.push("mcp");
  if (!images) degraded.push("images");
  return { version, streaming: true, tools: false, resume, permission: false, permissionModes: [], mcp: mcpTransports, images, steer: false, degraded };
}

const STOP = new Set(["end_turn", "max_tokens", "max_turn_requests", "refusal", "cancelled", "stop_reason"]);
const isStop = (v: unknown): boolean => typeof v === "string" && STOP.has(v);

/**
 * Opens one ACP session: spawns the agent, negotiates initialize (fallback only when the manifest
 * allows), creates (or resumes) a session, and streams its updates as HarnessEvents. Rejects with
 * a plain reason when the command can't start, the agent never answers, or the versions don't
 * meet.
 */
export function acpStart(o: AcpStartOptions): Promise<AcpSession> {
  return acpOpen(o).catch((err) => Promise.reject(markSlowStart(err))); // D1247
}
async function acpOpen(o: AcpStartOptions): Promise<AcpSession> {
  const spawn = o.spawn ?? bunSpawn;
  const startTimeoutMs = o.startTimeoutMs ?? ACP_INIT_TIMEOUT_MS;
  const env = childBaseEnv(o.env, o.command);
  const cwd = o.cwd;

  /** One process and its initialize; the version the agent answers is never assumed to be ours. */
  const connect = (prefer: AcpVersion) => {
    const child = spawn(o.command, o.args, { cwd, env });
    const conn = new AcpConn(child, () => {});
    const params =
      prefer === ACP_V2_VERSION
        ? { protocolVersion: ACP_V2_VERSION, info: { name: "ducter", version: o.version ?? DUCTER_VERSION }, capabilities: {} }
        : { protocolVersion: ACP_V1_VERSION, clientInfo: { name: "ducter", version: o.version ?? DUCTER_VERSION }, clientCapabilities: {} };
    return conn
      .request("initialize", params, startTimeoutMs)
      .then((res) => {
        const answered = isObj(res) ? res.protocolVersion : undefined;
        // v1 names them agentCapabilities, v2 capabilities (the SDK 1.9.0 schemas).
        const agent = isObj(res) && isObj(res.capabilities) ? (res.capabilities as Record<string, unknown>) : isObj(res) && isObj(res.agentCapabilities) ? (res.agentCapabilities as Record<string, unknown>) : {};
        if (answered !== prefer) throw Object.assign(new Error(`answered ${String(answered)}`), { otherVersion: answered });
        return { conn, version: prefer, caps: capsFrom(prefer, agent) };
      })
      .catch((err) => {
        conn.kill();
        throw err;
      });
  };

  // Negotiate: offer the preferred version; the other one is a fresh process, only when fallback
  // allows; a second mismatch is a refusal, never a silent downgrade.
  const preferred = o.prefer === "v2" ? ACP_V2_VERSION : ACP_V1_VERSION;
  let negotiated: { conn: AcpConn; version: AcpVersion; caps: AcpCapabilities };
  try {
    negotiated = await connect(preferred);
  } catch (first) {
    const other = (first as { otherVersion?: unknown }).otherVersion;
    if (o.fallback && (other === ACP_V2_VERSION || other === ACP_V1_VERSION)) {
      try {
        negotiated = await connect(other as AcpVersion);
      } catch (second) {
        const so = (second as { otherVersion?: unknown }).otherVersion;
        throw new Error(
          so !== undefined && so !== (other as number)
            ? `${o.pluginName} doesn't speak ACP ${o.prefer === "v2" ? "v2 or v1" : "v1 or v2"} (it answered ${other}, then ${so})`
            : `${o.pluginName} ${(second as Error).message}`,
        );
      }
    } else {
      throw new Error(
        (first as { otherVersion?: unknown }).otherVersion !== undefined
          ? `${o.pluginName} doesn't speak ACP ${o.prefer} (it answered ${String((first as { otherVersion?: unknown }).otherVersion)}), and fallback is off`
          : `${o.pluginName} ${(first as Error).message}`,
      );
    }
  }

  const conn = negotiated.conn;
  // An agent announces its commands right after session/new (or load) answers, often before this
  // client has the session wired: kept here and applied once it is (only that update; a load's
  // replayed history is still not re-logged).
  let earlyCommands: Record<string, unknown> | undefined;
  conn.handler = (req) => {
    const p = isObj(req.params) ? req.params : {};
    const u = isObj(p.update) ? (p.update as Record<string, unknown>) : undefined;
    if (req.method === "session/update" && u?.sessionUpdate === "available_commands_update") earlyCommands = u;
  };
  const caps = negotiated.caps;
  const stderrTail: string[] = [];
  void (async () => {
    try {
      const childForErr = (spawn as unknown) as { __stderr?: unknown };
      void childForErr;
    } catch {
      /* never */
    }
  })();

  // session/new, or resume only when advertised (v2 session/resume with replay, v1 session/load).
  const mcpServers = o.mcp.filter((m) => caps.mcp.includes("http")).map(mcpServerFor);
  let sessionId: string | undefined;
  // v1 requires mcpServers on session/new and session/load (an empty list when none); v2 takes it
  // optionally (the SDK 1.9.0 schemas).
  const v1 = negotiated.version === ACP_V1_VERSION;
  if (o.resumeSessionId && caps.resume) {
    const params: Record<string, unknown> = { sessionId: o.resumeSessionId, cwd };
    if (mcpServers.length || v1) params.mcpServers = mcpServers;
    if (!v1) params.replayFrom = { type: "start" };
    const res = await conn.request(v1 ? "session/load" : "session/resume", params, startTimeoutMs).then(
      (r) => ({ ok: true as const, r: r as Record<string, unknown> | undefined }),
      () => ({ ok: false as const }),
    );
    // v1's session/load answers no id (it is the same session); a refusal opens a fresh one below.
    if (res.ok) sessionId = isObj(res.r) && typeof res.r.sessionId === "string" ? res.r.sessionId : o.resumeSessionId;
  }
  if (!o.resumeSessionId || !caps.resume || sessionId === undefined) {
    // A session to resume the agent cannot replay: a fresh session replaces it (the task's own
    // Log keeps the history; the card will say "no replay").
    const params: Record<string, unknown> = { cwd };
    if (mcpServers.length || v1) params.mcpServers = mcpServers;
    const res = (await conn.request("session/new", params, startTimeoutMs).catch((err) => {
      conn.kill(); // D1247: nobody has it, so nothing would ever end it
      throw err;
    })) as Record<string, unknown> | undefined;
    if (!res || typeof res.sessionId !== "string" || !res.sessionId) {
      conn.kill();
      throw new Error(`${o.pluginName} answered session/new without a session id`);
    }
    sessionId = res.sessionId;
  }

  // ---- one session's event mapping ----
  const buf: HarnessEvent[] = [];
  let reading = 0;
  let wake: (() => void) | undefined;
  let ended = false;
  let iterated = false;
  let turnActive = false;
  let firstSend = o.instructions ? `<instructions>\n${o.instructions.trim()}\n</instructions>` : undefined;
  let lastUsage: Record<string, unknown> | undefined;
  let lastToolName = "";
  let pendingPermission: AcpPermission | undefined;
  let pendingPermissionId = -1;
  // D769 (#295's remainder): the agent's own slash commands, as its latest
  // available_commands_update announced them (undefined until it announces any).
  let commands: NativeEntry[] | undefined;

  const push = (ev: HarnessEvent) => {
    buf.push(ev);
    wake?.();
  };

  const usageEvent = (turnEnd: boolean): HarnessEvent | undefined => {
    if (!lastUsage) return turnEnd ? { role: "assistant", turnEnd: true } : undefined;
    const u = lastUsage;
    const usage: NonNullable<HarnessEvent["usage"]> = {};
    if (typeof u.inputTokens === "number") usage.inputTokens = u.inputTokens;
    if (typeof u.outputTokens === "number") usage.outputTokens = u.outputTokens;
    if (typeof u.cachedReadTokens === "number") usage.cacheRead = u.cachedReadTokens;
    if (typeof u.cachedWriteTokens === "number") usage.cacheWrite = u.cachedWriteTokens;
    return { role: "assistant", ...(Object.keys(usage).length ? { usage } : {}), turnEnd };
  };

  // D1155: how it ended is said in the words every other agent's turn end uses (normalize.ts): cancelled is
  // aborted, a refusal or an error to the prompt is failed, anything else ended by itself.
  const doneTurn = (stopReason?: unknown, error?: string) => {
    turnActive = false;
    const outcome = error !== undefined || stopReason === "refusal" ? "failed" : stopReason === "cancelled" ? "aborted" : "completed";
    push({ ...usageEvent(true)!, raw: { kind: "turn_ended", outcome, ...(isStop(stopReason) ? { stopReason } : {}), ...(error !== undefined ? { reason: error.slice(0, 800) } : {}) } });
  };

  const sendPrompt = async (text: string) => {
    turnActive = true;
    const params: Record<string, unknown> = { sessionId, prompt: [textBlock(text)] };
    if (negotiated.version === ACP_V2_VERSION) {
      try {
        await conn.request("session/prompt", params, ACP_PROMPT_ACK_TIMEOUT_MS);
      } catch (err) {
        push({ role: "system", text: `acp: ${(err as Error).message}` });
        doneTurn(undefined, (err as Error).message);
      }
    } else {
      // v1: the response is the turn's end; the send is accepted the moment it is written.
      conn.request("session/prompt", params).then(
        (res) => {
          if (isObj(res) && isObj(res.usage)) lastUsage = res.usage;
          doneTurn(isObj(res) ? res.stopReason : undefined);
        },
        (err) => {
          push({ role: "system", text: `acp: ${(err as Error).message}` });
          doneTurn(undefined, (err as Error).message);
        },
      );
    }
  };

  // The agent's own requests and notifications.
  const onAgentRequest = (req: { id: number; method: string; params: unknown }) => {
    if (req.method === "session/request_permission") {
      const p = isObj(req.params) ? req.params : {};
      const tool = isObj(p.toolCall) ? p.toolCall : undefined;
      const options = Array.isArray(p.options)
        ? (p.options as unknown[])
            .filter(isObj)
            .map((o) => ({ id: String(o.optionId ?? ""), name: String(o.name ?? ""), kind: String(o.kind ?? "") }))
            .filter((o) => o.id)
        : [];
      caps.permission = true;
      caps.permissionModes = [...new Set([...caps.permissionModes, ...options.map((o) => o.kind)])];
      pendingPermission = {
        title: String(typeof p.title === "string" && p.title ? p.title : tool?.title ?? ""),
        ...(typeof p.description === "string" && p.description ? { description: p.description } : {}),
        options,
      };
      pendingPermissionId = req.id;
      onPermission?.(pendingPermission);
      return;
    }
    if (req.method === "session/update") {
      const update = isObj(req.params) && isObj(req.params.update) ? (req.params.update as Record<string, unknown>) : isObj(req.params) ? (req.params as Record<string, unknown>) : {};
      const wireSession = isObj(req.params) ? req.params.sessionId : undefined;
      onUpdate(wireSession, update);
      return;
    }
    // Anything else (fs/*, terminal/*, elicitation/*, mcp/*): stop safely — the agent learns this
    // client does not implement it; nothing is approved and no capability is faked.
    if (req.id >= 0) conn.respond(req.id, { jsonrpc: "2.0" as const, id: req.id, error: { code: -32601, message: `method not found: ${req.method}` } });
  };

  const onUpdate = (wireSession: unknown, update: Record<string, unknown>) => {
    if (wireSession !== undefined && wireSession !== sessionId) return;
    const kind = update.sessionUpdate;
    if (kind === "agent_message_chunk") {
      const content = update.content;
      if (isObj(content) && content.type === "text" && typeof content.text === "string") {
        push({ role: "assistant", text: content.text });
        caps.streaming = true;
      }
      return;
    }
    if (kind === "agent_thought_chunk") {
      const content = update.content;
      if (isObj(content) && content.type === "text" && typeof content.text === "string") push({ role: "assistant", thinking: [content.text] });
      return;
    }
    if (kind === "tool_call" || kind === "tool_call_update") {
      caps.tools = true;
      const id = typeof update.toolCallId === "string" ? update.toolCallId : undefined;
      const name = typeof update.name === "string" && update.name ? update.name : typeof update.title === "string" ? update.title : lastToolName;
      const rawInput = update.rawInput ?? update.input;
      const rawOutput = update.rawOutput ?? update.output;
      const input = rawInput === undefined ? undefined : typeof rawInput === "string" ? rawInput : JSON.stringify(rawInput);
      const output = rawOutput === undefined ? undefined : typeof rawOutput === "string" ? rawOutput : JSON.stringify(rawOutput);
      const status = typeof update.status === "string" ? update.status : undefined;
      if (kind === "tool_call" || (id && !lastToolName) || status === "completed" || status === "error") {
        if (name) lastToolName = name;
        push({ role: "tool", tool: { name: name || id || "tool", ...(input !== undefined ? { input } : {}), ...(output !== undefined ? { output } : {}) } });
      } else {
        // A patch to a call we already reported: only its output is new.
        if (output !== undefined) push({ role: "tool", tool: { name: name || lastToolName || "tool", output, ok: status !== "error" } });
      }
      return;
    }
    if (kind === "state_update") {
      const state = update.state;
      if (state === "running" || state === "requires_action") {
        turnActive = true;
        if (state === "requires_action") caps.permission = true;
        return;
      }
      if (state === "idle") {
        doneTurn(update.stopReason);
      }
      return;
    }
    if (kind === "available_commands_update") {
      // The whole list each time ("ready or have changed"): replaced, never merged. Only what the
      // agent itself announced is offered under `/`; a malformed entry is dropped, never guessed.
      const list = Array.isArray(update.availableCommands) ? update.availableCommands : [];
      commands = list.filter(isObj).flatMap((c) => {
        const name = typeof c.name === "string" ? c.name.trim().replace(/^\//, "") : "";
        if (!name || !/^[\w:.-]+$/.test(name)) return [];
        const description = typeof c.description === "string" && c.description.trim() ? c.description.trim() : undefined;
        return [{ name, ...(description ? { description } : {}), source: "acp" }];
      });
      return;
    }
    if (kind === "usage_update") {
      if (isObj(update) && isObj(update.usage)) lastUsage = update.usage;
      return;
    }
    if (kind === "plan" || kind === "plan_update") {
      const title = isObj(update) ? update.title : undefined;
      if (typeof title === "string" && title) push({ role: "tool", tool: { name: "plan", output: title } });
      return;
    }
  };

  let onPermission: ((p: AcpPermission) => void) | undefined;
  conn.handler = onAgentRequest;
  if (earlyCommands) onUpdate(undefined, earlyCommands);
  conn.onEnd(() => {
    if (ended) return;
    ended = true;
    push({ role: "system", text: "acp agent stopped", raw: { kind: "exited" } });
    wake?.();
  });

  const session: AcpSession = {
    get id() {
      return sessionId!;
    },
    acp: caps,
    // Phase 1 never sends a prompt while a turn runs (no steer on either version's baseline), so
    // canSteer stays false however the agent advertises; the task card says so.
    canSteer: false,
    commands() {
      return commands ? commands.map((c) => ({ ...c })) : undefined;
    },
    busy() {
      return turnActive;
    },
    pendingPermission() {
      return pendingPermission;
    },
    onPermission(fn) {
      onPermission = fn;
      if (pendingPermission) fn(pendingPermission);
    },
    answerPermission(words) {
      const perm = pendingPermission;
      if (!perm) return false;
      pendingPermission = undefined;
      const option = words.trim() ? perm.options.find((o) => o.name.trim().toLowerCase() === words.trim().toLowerCase()) : undefined;
      // Selected only for the agent's own option, verbatim; anything else cancels. A request that never resolves is closed with the
      // session (close()); nothing is ever approved by code.
      conn.respond(pendingPermissionId, option ? { outcome: "selected", optionId: option.id } : { outcome: "cancelled" });
      pendingPermissionId = -1;
      return !!option;
    },
    gone: async () => ended,
    async send(text) {
      if (ended) throw new SessionGoneError("the agent's process has ended"); // D1155
      if (turnActive) throw new NotNowError("ACP takes one prompt at a time"); // never a queue of its own (D1155)
      let words = text;
      if (firstSend) {
        // A /command the person typed stays the message's first word (D703): Ducter's preamble
        // goes after it, as every other note Ducter adds does.
        words = text.trimStart().startsWith("/") ? `${text}\n\n${firstSend}` : `${firstSend}\n\n${text}`;
        firstSend = undefined;
      }
      await sendPrompt(words);
    },
    async interrupt() {
      // ACP's one interrupt: cancel the running turn. Its end comes as idle (v2) or the prompt
      // response's stopReason (v1). Both versions: the client MUST answer every open permission request
      // with `cancelled` then (prompt-turn#cancellation).
      conn.notify("session/cancel", { sessionId });
      if (pendingPermission) session.answerPermission("");
    },
    async close() {
      if (pendingPermissionId >= 0) {
        try {
          conn.respond(pendingPermissionId, { outcome: "cancelled" });
        } catch {
          /* the process is going away */
        }
        pendingPermission = undefined;
        pendingPermissionId = -1;
      }
      await conn.request("session/close", { sessionId }, 2_000).catch(() => undefined);
      ended = true;
      conn.kill();
      push({ role: "system", text: "acp session closed" });
      wake?.();
    },
    events() {
      if (iterated) throw new Error("HarnessSession.events() supports a single consumer");
      iterated = true;
      return {
        [Symbol.asyncIterator]() {
          return {
            async next(): Promise<IteratorResult<HarnessEvent>> {
              reading = 0; // the last one is dealt with
              while (buf.length === 0 && !ended) await new Promise<void>((r) => (wake = r));
              wake = undefined;
              const v = buf.shift();
              if (v) reading = 1;
              return v ? { value: v, done: false } : { value: undefined, done: true };
            },
          };
        },
      };
    },
  };

  // The negotiation's own line, in the task's language: the first thing the card's transcript
  // shows about this agent.
  push({ role: "system", text: negotiated.version === ACP_V2_VERSION ? `negotiated acp v2 (${ACP_V2_SPEC})` : `negotiated acp v1`, raw: { acp: caps, kind: "acp_negotiated", harness: negotiated.version === ACP_V2_VERSION ? "acp/v2" : "acp/v1" } });

  return session;
}

/**
 * The child's fixed base env: Ducter's own env never reaches the agent (issue #343). PATH is the
 * system's folders, plus the folder an absolute command lives in (D769): an agent installed
 * with npm under nvm, fnm or volta is a script whose `node` sits beside it, and nothing else of the
 * person's PATH comes along.
 */
export function childBaseEnv(overlay: Record<string, string>, command?: string): Record<string, string> {
  const tmp = mkdtempSync(join(tmpdir(), "ducter-acp-"));
  const own = command && isAbsolute(command) ? [dirname(command)] : [];
  const system = ["/usr/local/bin", "/opt/homebrew/bin", "/usr/bin", "/bin"];
  return {
    HOME: process.env.HOME ?? tmpdir(),
    PATH: [...own, ...system.filter((d) => !own.includes(d))].join(":"),
    TMPDIR: tmp,
    ...overlay,
  };
}