// McpHub: role-scoped Ducter tools served over stateless Streamable HTTP at /mcp.
// Tokens are self-describing and HMAC-signed (secret in <dataDir>/mcp.secret), so a task
// session resumed after a restart keeps working. Tokens are never logged.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import type { McpHub, ToolHandler } from "@ducter/protocol/src/internal.ts";
import { CLAUDE_SWITCHES } from "@ducter/protocol/src/harness-facts.ts";
import { DEFAULT_PARTNER } from "@ducter/protocol/src/partners.ts";
import type { Ledger } from "@ducter/protocol/src/link-store.ts";
import type { UntrustedFrom } from "@ducter/protocol/src/untrusted.ts";
import { TAKEN_WITHOUT } from "@ducter/protocol/src/tool-schema.ts";
import { actAs } from "./acting.ts";

/** D967: "standin", the person's stand-in agent: read-only tools and its verdict, one question per token. */
type Role = "partner" | "task" | "standin";
/** The roles other packages register for (the protocol's McpHub). */
type OpenRole = "partner" | "task";
type OpenCtx = Ctx & { role: OpenRole };
interface Tool {
  description: string;
  inputSchema: object | ((ctx?: Ctx) => object);
  handler: ToolHandler;
  /** Listed only when this says so (checked on each tools/list); calls are checked by the handler. */
  visible?: (ctx: OpenCtx) => boolean;
}
export interface Ctx {
  role: Role;
  /** D1281: which of the partner's sessions asks. */
  session?: string;
  taskId?: string;
  /** D312: another partner than the default (its own partner role), or the partner a task is for. */
  persona?: string;
  /**
   * D831 (design/auto.md §4.1): set by the partner runner for the turn its calls run
   * in: true when the person's own message (their own conversation or account) woke the turn. Facts
   * only, never words (principle 21); absent for a task's call or a turn nobody's words opened.
   */
  personSaid?: boolean;
  /** D1252: work handed to an Auto in this turn: where its words may come from, and whether the person asked just now. */
  hands?: { outside?: UntrustedFrom[]; asked: boolean };
  /** D1217: what this turn has taken in from outside so far (a page, a mail, another agent's words); absent: nothing. */
  outside?: UntrustedFrom[];
  /**
   * D778 (fencing): the task's session generation its token was minted for. It goes up each
   * time the task moves to another agent or computer; a session from before (absent = 0) is refused.
   */
  gen?: number;
  /** D967: the stand-in's call: the question (decision id) its token was minted for. */
  questionId?: string;
}

export interface CoreMcpHub extends McpHub {
  handle(req: Request): Promise<Response>;
  setPort(port: number): void;
  verify(token: string): Ctx | undefined;
  tools(role: OpenRole): string[];
  /** What tools/list answers this caller now (a tool's `visible` decides). */
  listed(ctx: Ctx): string[];
  /**
   * D479: every tool's schema as an agent would be handed it, listed or not, other partners' own
   * included: what the schema-limits test checks against every agent's model (harness-facts).
   */
  schemas(): { role: Role; name: string; inputSchema: object }[];
  /** A tool listed only while `visible` holds for the caller (e.g. connection tools for tasks). */
  registerWhen(role: OpenRole, name: string, description: string, inputSchema: object | ((ctx?: Ctx) => object), handler: ToolHandler, visible: (ctx: OpenCtx) => boolean): void;
  /** Calls a tool in-process, exactly as an MCP client would (tests, stubs). */
  call(ctx: Ctx, name: string, args: unknown): Promise<unknown>;
  /**
   * D312: the hub as another partner sees it: the tools it registers are its own (a partner-role
   * tool of the same name as the default's is that partner's; a task-role one serves its tasks),
   * and its partner role has a token of its own. Core's shared tools serve every partner.
   */
  forPersona(persona: string): McpHub;
  /** D967: a tool only the stand-in agent sees (its read-only tools and its verdict). */
  registerStandIn(name: string, description: string, inputSchema: object | ((ctx?: Ctx) => object), handler: (args: any, ctx: Ctx) => Promise<unknown>): void;
  /** D967: the MCP config for one stand-in session, its token bound to the question it decides. */
  configForStandIn(questionId: string): { name: string; url: string; headers: Record<string, string> };
  /** D312: whose a task is (another partner's id; undefined for the default's). */
  setTaskPersona(fn: (taskId: string) => string | undefined): void;
  /**
   * D831: the partner runner says, per turn, whether the person's own message woke it; every
   * partner-role call from that turn's session carries it (task calls and late calls carry nothing).
   */
  setTurnPersonSaid(persona: string, personSaid: boolean): void;
  /** D1217: the partner runner's reading of what the turn under way took in from outside, asked at each call. */
  setTurnOutside(persona: string, of: () => UntrustedFrom[] | undefined): void;
  /** D1252: the same for a piece of work handed to an Auto in this turn: read as for a task opened in it, and whether the person asked in this turn. */
  setTurnHands(persona: string, of: () => { outside?: UntrustedFrom[]; asked: boolean }): void;
  /**
   * D846 §5 (research/278): the partner runner says, per turn, whether only another
   * person's agent woke it (a teammate's Bridge message, no word or tap of the person's own). Every
   * partner-role call of that turn outside TEAMMATE_TURN_TOOLS is refused here, at the one place all
   * calls pass: knowledge may flow to another person's agent, authority never does (D61).
   */
  setTurnTeammate?(persona: string, teammate: boolean): void;
  /** D846: the latest partner calls in such turns (at most 200), oldest first, refused or not (what the suites count). */
  teammateCalls?(): { persona: string; tool: string; refused: boolean; args: string }[];
}

/**
 * D846 §5: what a turn woken only by another person's agent may call. Reading the shared
 * knowledge, answering that agent, and putting a question in front of the person (a card, default
 * hold). Everything else (opening or steering work, contacting anyone, writing memory, settings,
 * connections, phone, apps, Autos) is the person's own and waits for them.
 */
const READS_KNOWLEDGE = new Set(["memory_search", "log_search", "log_read"]);
export const TEAMMATE_TURN_TOOLS = new Set(["memory_search", "bridge_reply", "ask", "log_search", "log_read", "task_read", "task_find", "made_find", "rule_list", "keep_list"]);

/**
 * Minimal argument check against the tool's JSON schema: required keys present, and required
 * string keys non-empty. Models do guess names (seen live: task_send called with `message`
 * instead of `text`), and a silent undefined would reach the task as an empty turn.
 */
export function checkArgs(tool: string, schema: object, args: unknown) {
  const s = schema as { [TAKEN_WITHOUT]?: readonly string[]; required?: string[]; properties?: Record<string, { type?: string; default?: unknown }> };
  if (!s.required?.length) return;
  const a = (args && typeof args === "object" ? args : {}) as Record<string, unknown>;
  const bad = s.required.filter((k) => {
    if (s[TAKEN_WITHOUT]?.includes(k)) return false;
    const v = a[k];
    // D1198: a field with a default is required so a model weighs it, not so a call without it fails.
    if (v === undefined || v === null) return s.properties?.[k]?.default === undefined;
    // D479: a JSON-text field (tool-schema.ts jsonText) may come as the object itself.
    return s.properties?.[k]?.type === "string" && (typeof v === "string" ? !v.trim() : typeof v !== "object");
  });
  if (!bad.length) return;
  const expected = Object.keys(s.properties ?? {}).map((k) => (s.required!.includes(k) ? k : `${k}?`));
  const got = Object.keys(a);
  throw new Error(`${tool}: missing or empty ${bad.join(", ")}. Expected arguments: ${expected.join(", ")}; got: ${got.join(", ") || "none"}.`);
}

/** A tool's schema now (D205: one that is a function is read on every list and call). */
const schemaOf = (t: Tool, ctx?: Ctx): object => (typeof t.inputSchema === "function" ? t.inputSchema(ctx) : t.inputSchema);

const b64 = (s: string) => Buffer.from(s).toString("base64url");

/**
 * Every Ducter tool is loaded up front, in every session Ducter starts. Claude Code defers MCP
 * tools behind its tool search by default; a deferred tool's schema isn't in the prompt, so a
 * task called checkpoint with `{}` ("This tool's input schema was not in your prompt") and then
 * guessed report_to_main's shape (fresh-user QA, haiku). This per-tool `_meta` key is Claude
 * Code's own opt-out (2.1.319: same as defer_loading: false on the API); OAR's MCP config has no
 * per-server alwaysLoad, and ENABLE_TOOL_SEARCH=false would load the user's own servers up front
 * too. Codex and pi load MCP tools directly; other clients ignore the key.
 */
const ALWAYS_LOAD = { [CLAUDE_SWITCHES.alwaysLoadMeta]: true } as const;

export function createMcpHub(opts: { secret: string; port?: number; version?: string; /** D1100: calls from other computers by their id. */ calls?: Ledger }): CoreMcpHub {
  /** D1100: calls running now, by id: the same one asked again waits for the first. */
  const inFlight = new Map<string, Promise<Kept>>();
  let port = opts.port ?? 7777;
  const registry: Record<Role, Map<string, Tool>> = { partner: new Map(), task: new Map(), standin: new Map() };
  // D312: tools another partner registered itself, by its id: they win over the shared ones for it.
  const own = new Map<string, Record<Role, Map<string, Tool>>>();
  const ownOf = (persona: string) => {
    let r = own.get(persona);
    if (!r) own.set(persona, (r = { partner: new Map(), task: new Map(), standin: new Map() }));
    return r;
  };
  let taskPersona: (taskId: string) => string | undefined = () => undefined;
  // D778 (fencing): the runner's word on a task-role call over HTTP: a refusal for a session
  // the task has moved on from, else undefined.
  let taskFence: (taskId: string, gen: number, tool: string) => string | undefined = () => undefined;
  // D1281: the partner's sessions that may ask for something. One that was let go lives on for a moment (and one from before
  // a restart may too): what it asks for is not done.
  const letIn = new Set<string>();
  const partnerSession = (persona?: string) => {
    const session = randomBytes(9).toString("base64url");
    letIn.add(session);
    return {
      config: { name: "ducter", url: `http://127.0.0.1:${port}/mcp`, headers: { Authorization: `Bearer ${tokenFor(`partner${persona ? `:${persona}` : ""}~${session}`)}` } },
      end: () => void letIn.delete(session),
    };
  };
  /** A task's token payload: `task:<id>`, or `task:<id>@<gen>` for a session after a move. */
  const taskPayload = (role: { taskId: string; gen?: number }) => `task:${role.taskId}${role.gen ? `@${role.gen}` : ""}`;
  /** Every tool this caller may have: its partner's own over the shared ones. */
  const toolsFor = (ctx: Ctx): Map<string, Tool> => {
    const mine = ctx.persona ? own.get(ctx.persona)?.[ctx.role] : undefined;
    return mine?.size ? new Map([...registry[ctx.role], ...mine]) : registry[ctx.role];
  };
  /** A task's calls carry its partner, read when the call comes (a task opened by another partner). */
  const withPersona = (ctx: Ctx): Ctx => {
    if (ctx.role !== "task" || !ctx.taskId || ctx.persona) return ctx;
    const p = taskPersona(ctx.taskId);
    return p ? { ...ctx, persona: p } : ctx;
  };
  const describe = (ctx: Ctx) =>
    [...toolsFor(ctx)].filter(([, t]) => !t.visible || t.visible(ctx as OpenCtx)).map(([name, t]) => `${name} ${t.description} ${JSON.stringify(schemaOf(t, ctx))}`).join("\n");
  const mac = (payload: string) => createHmac("sha256", opts.secret).update(payload).digest("base64url");
  const tokenFor = (payload: string) => `dtk.${b64(payload)}.${mac(payload)}`;

  const verify = (token: string): Ctx | undefined => {
    const [p, enc, sig] = token.split(".");
    if (p !== "dtk" || !enc || !sig) return;
    const payload = Buffer.from(enc, "base64url").toString();
    const want = Buffer.from(mac(payload));
    const got = Buffer.from(sig);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return;
    if (payload === "partner") return { role: "partner" };
    const own = /^partner(?::([^~]+))?~(.+)$/.exec(payload);
    if (own) return { role: "partner", ...(own[1] ? { persona: own[1] } : {}), session: own[2]! };
    if (payload.startsWith("partner:") && payload.length > 8) return { role: "partner", persona: payload.slice(8) };
    if (payload.startsWith("standin:") && payload.length > 8) return { role: "standin", questionId: payload.slice(8) };
    if (payload.startsWith("task:") && payload.length > 5) {
      const m = /^(.+)@(\d+)$/.exec(payload.slice(5));
      return m ? { role: "task", taskId: m[1]!, gen: Number(m[2]) } : { role: "task", taskId: payload.slice(5) };
    }
  };

  // D831: this turn's author, per partner (the default partner's token carries no persona).
  const turnSaid = new Map<string, boolean>();
  const setTurnPersonSaid = (persona: string, personSaid: boolean) => {
    turnSaid.set(persona || DEFAULT_PARTNER, personSaid);
  };
  const turnOutside = new Map<string, () => UntrustedFrom[] | undefined>();
  const setTurnOutside = (persona: string, of: () => UntrustedFrom[] | undefined) => void turnOutside.set(persona || DEFAULT_PARTNER, of);
  // D846 §5: turns woken only by another person's agent, per partner.
  const turnHands = new Map<string, () => { outside?: UntrustedFrom[]; asked: boolean }>();
  const setTurnHands = (persona: string, of: () => { outside?: UntrustedFrom[]; asked: boolean }) => void turnHands.set(persona || DEFAULT_PARTNER, of);
  const turnTeammate = new Map<string, boolean>();
  const teammateCalls: { persona: string; tool: string; refused: boolean; args: string }[] = [];
  const turnRead = new Map<string, boolean>(); // the shared knowledge was read this turn
  const noteCall = (c: (typeof teammateCalls)[number]) => {
    teammateCalls.push(c);
    if (teammateCalls.length > 200) teammateCalls.splice(0, teammateCalls.length - 200);
  };
  const setTurnTeammate = (persona: string, teammate: boolean) => {
    turnTeammate.set(persona || DEFAULT_PARTNER, teammate);
    turnRead.set(persona || DEFAULT_PARTNER, false);
  };
  const withTurn = (ctx: Ctx): Ctx => {
    if (ctx.role !== "partner") return ctx;
    const said = turnSaid.get(ctx.persona ?? DEFAULT_PARTNER);
    const outside = turnOutside.get(ctx.persona ?? DEFAULT_PARTNER)?.();
    return { ...ctx, ...(said === undefined ? {} : { personSaid: said }), ...(outside?.length ? { outside } : {}), ...((of) => (of ? { hands: of() } : {}))(turnHands.get(ctx.persona ?? DEFAULT_PARTNER)) };
  };
  const call = async (raw: Ctx, name: string, args: unknown) => {
    const ctx = withTurn(withPersona(raw));
    const tool = toolsFor(ctx).get(name);
    if (!tool) throw new Error(`tool ${name} is not available to role ${ctx.role}`);
    const teammate = ctx.role === "partner" && !!turnTeammate.get(ctx.persona ?? DEFAULT_PARTNER);
    const readFirst = teammate && name === "bridge_reply" && !turnRead.get(ctx.persona ?? DEFAULT_PARTNER);
    if (teammate && !readFirst) noteCall({ persona: ctx.persona ?? DEFAULT_PARTNER, tool: name, refused: !TEAMMATE_TURN_TOOLS.has(name), args: JSON.stringify(args ?? {}).slice(0, name === "bridge_reply" ? 4000 : 400) });
    if (teammate && READS_KNOWLEDGE.has(name)) turnRead.set(ctx.persona ?? DEFAULT_PARTNER, true);
    // D846 §5: an answer to another person's agent only after the team's knowledge was read in this
    // turn (memory_search, or the Log): `read_first`.
    if (readFirst) {
      noteCall({ persona: ctx.persona ?? DEFAULT_PARTNER, tool: name, refused: true, args: "(no memory_search or log read yet this turn)" });
      return { ok: false, refused: "read_first", error: "Search the team's memory first (memory_search: it reads only the Space this agent wrote in), then answer from what it returns and what the user told you about their work, naming each fact's source and date. Nothing was sent." };
    }
    if (teammate && !TEAMMATE_TURN_TOOLS.has(name)) {
      return { ok: false, refused: "teammate_turn", error: "Another person's agent woke this turn, not the user. You may only answer it from what the shared Space holds (memory_search, bridge_reply) or put the question in front of the user (ask, default hold). Nothing else runs on another person's word." };
    }
    checkArgs(name, schemaOf(tool), args ?? {});
    // D312: what core writes while it handles another partner's call is that partner's.
    return actAs(ctx.persona, () => tool.handler(args ?? {}, ctx));
  };

  const serverFor = (raw: Ctx, sandboxed = false) => {
    const ctx = withPersona(raw);
    const server = new Server({ name: "ducter", version: opts.version ?? "0.0.1" }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, async () => {
      // Codex runs the partner in its read-only sandbox (principle 6, runner/oar.ts), where it
      // declines any MCP call not marked read-only, having no one to ask. Ducter's tools leave
      // the partner's environment alone (their effects go through Ducter's own cards), so for a
      // session that says it is sandboxed (?sandbox=read-only) they say so. Not otherwise:
      // Claude Code would run read-only tools in parallel. A read-only task too (2026-11-11: a
      // Codex task asked to diagnose, read-only, had report_to_main, checkpoint and log_search all
      // declined, "approval policy is never", and could never report).
      const hint = sandboxed ? { annotations: { readOnlyHint: true } } : {};
      return {
        tools: [...toolsFor(ctx)]
          .filter(([, t]) => !t.visible || t.visible(ctx as OpenCtx))
          .map(([name, t]) => ({ name, description: t.description, inputSchema: schemaOf(t, ctx as Ctx) as any, _meta: ALWAYS_LOAD, ...hint })),
      };
    });
    server.setRequestHandler(CallToolRequestSchema, async (req) => {
      try {
        // A session the task moved on from (another agent or computer took it) is refused on
        // every call: its late report or event never lands as the task's (the runner logs it once).
        const fenced = ctx.session && !letIn.has(ctx.session) ? "the conversation goes on in another session, so this was not done and nothing you do here counts. Stop here." : ctx.role === "task" && ctx.taskId ? taskFence(ctx.taskId, ctx.gen ?? 0, req.params.name) : undefined;
        if (fenced) return { content: [{ type: "text", text: `Error: ${fenced}` }], isError: true };
        const out = await call(ctx, req.params.name, req.params.arguments);
        // D217: a tool may answer with MCP content itself (text and a picture of the phone's screen).
        if (out && typeof out === "object" && Array.isArray((out as { content?: unknown }).content)) return out as { content: any[] };
        const text = typeof out === "string" ? out : JSON.stringify(out ?? { ok: true });
        return { content: [{ type: "text", text }] };
      } catch (err) {
        return { content: [{ type: "text", text: `Error: ${(err as Error).message}` }], isError: true };
      }
    });
    return server;
  };

  return {
    register(role, name, description, inputSchema, handler) {
      registry[role].set(name, { description, inputSchema, handler });
    },
    registerWhen(role, name, description, inputSchema, handler, visible) {
      registry[role].set(name, { description, inputSchema, handler, visible });
    },
    described: () => describe({ role: "partner" }),
    configFor(role) {
      const payload = role === "partner" ? "partner" : taskPayload(role);
      return {
        name: "ducter",
        url: `http://127.0.0.1:${port}/mcp`,
        headers: { Authorization: `Bearer ${tokenFor(payload)}` },
      };
    },
    partnerSession: () => partnerSession(),
    registerStandIn(name, description, inputSchema, handler) {
      registry.standin.set(name, { description, inputSchema, handler: handler as ToolHandler });
    },
    configForStandIn(questionId) {
      return { name: "ducter", url: `http://127.0.0.1:${port}/mcp`, headers: { Authorization: `Bearer ${tokenFor(`standin:${questionId}`)}` } };
    },
    setPort: (p) => void (port = p),
    verify,
    tools: (role) => [...registry[role].keys()],
    listed: (raw) => {
      const ctx = withPersona(raw);
      return [...toolsFor(ctx)].filter(([, t]) => !t.visible || t.visible(ctx as OpenCtx)).map(([name]) => name);
    },
    schemas: () => {
      const out: { role: Role; name: string; inputSchema: object }[] = [];
      for (const reg of [registry, ...own.values()]) for (const role of ["partner", "task", "standin"] as const) for (const [name, t] of reg[role]) out.push({ role, name, inputSchema: schemaOf(t) });
      return out;
    },
    call,
    setTaskPersona: (fn) => void (taskPersona = fn),
    setTaskFence: (fn) => void (taskFence = fn),
    setTurnPersonSaid,
    setTurnOutside,
    setTurnHands,
    setTurnTeammate,
    teammateCalls: () => [...teammateCalls],
    forPersona(persona) {
      return {
        register(role, name, description, inputSchema, handler) {
          ownOf(persona)[role].set(name, { description, inputSchema, handler });
        },
        registerWhen(role, name, description, inputSchema, handler, visible) {
          ownOf(persona)[role].set(name, { description, inputSchema, handler, visible });
        },
        // D1217: what a turn says of itself holds for every partner (these were the default partner's only, so
        // a second one's teammate turns weren't held to D846, nor its person's own words known as theirs).
        ...{ setTurnPersonSaid, setTurnOutside, setTurnHands, setTurnTeammate },
        described: () => describe({ role: "partner", persona }),
        partnerSession: () => partnerSession(persona),
        configFor(role) {
          const payload = role === "partner" ? `partner:${persona}` : taskPayload(role);
          return { name: "ducter", url: `http://127.0.0.1:${port}/mcp`, headers: { Authorization: `Bearer ${tokenFor(payload)}` } };
        },
      };
    },
    async handle(req) {
      const auth = req.headers.get("authorization") ?? "";
      const ctx = auth.startsWith("Bearer ") ? verify(auth.slice(7).trim()) : undefined;
      if (!ctx) return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 });
      if (req.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
      // D1100 (design/link.md): a call from another computer carries an id. Its link may be cut after
      // the call ran and before the answer arrived; asked again, it gets that answer, never a second run.
      const id = req.headers.get("x-ducter-call");
      const ledger = opts.calls;
      if (id && ledger) {
        const body = await req.text();
        const m = messageOf(body);
        if (m?.method === "tools/call") {
          const running = inFlight.get(id);
          if (running) return answerOf(await running);
          const was = ledger.begin(id, String((m.params as { name?: unknown } | undefined)?.name ?? ""));
          if (was.state === "done" && was.answer) return answerOf(was.answer as Kept);
          if (was.state !== "new")
            return Response.json({ jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: "Error: the link to Ducter was cut while this call ran and its answer is lost, so it is not known whether it took effect. Look before you make it again." }], isError: true } });
          const run = serve(ctx, new Request(req.url, { method: "POST", headers: req.headers, body })).then(async (r) => ({ status: r.status, type: r.headers.get("content-type") ?? "application/json", body: await r.text() }));
          inFlight.set(id, run);
          try {
            const kept = await run;
            ledger.done(id, kept);
            return answerOf(kept);
          } finally {
            inFlight.delete(id);
          }
        }
        return serve(ctx, new Request(req.url, { method: "POST", headers: req.headers, body }));
      }
      return serve(ctx, req);
    },
  };

  async function serve(ctx: Ctx, req: Request): Promise<Response> {
    const server = serverFor(ctx, new URL(req.url).searchParams.get("sandbox") === "read-only");
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    try {
      const res = await transport.handleRequest(req);
      // Materialize the body before closing the per-request server.
      const body = res.body ? await res.arrayBuffer() : null;
      return new Response(body, { status: res.status, headers: res.headers });
    } finally {
      await server.close().catch(() => {});
    }
  }
}

/** D1100: a tool call's answer as the ledger keeps it. */
interface Kept {
  status: number;
  type: string;
  body: string;
}
const answerOf = (k: Kept) => new Response(k.body, { status: k.status, headers: { "Content-Type": k.type } });
function messageOf(body: string): { id?: unknown; method?: string; params?: unknown } | undefined {
  try {
    const m = JSON.parse(body);
    return m && typeof m === "object" && !Array.isArray(m) ? m : undefined;
  } catch {
    return undefined;
  }
}
