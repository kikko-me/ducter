// Connections (D96, design/connectors.md): the user's own OpenConnector (OOMOL Hosted or
// self-hosted) or any other MCP server, reached only through this broker.
//
//   - The token lives in <dataDir>/connection-tokens.json (0600), never in a harness's config,
//     env, args or files, never in the Log, never in a client frame.
//   - Every call is a `connection_call` event. Reads run. A write (anything the server does not
//     mark as a read; unknown counts as a write) is staged with its input and runs once, only
//     after the user's Go on the decision card the partner made for it.
//   - Tasks use only what the partner granted them; a task's write is staged by connection_ask and
//     runs on the person's Go like any other (D1134).
import { chmodSync, existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { Bodies, ConnectionReason, ConnectionSource, ConnectionView, OoApp, OoDetect } from "@ducter/protocol";
import { appsOf, changesByName, findOo, ooCli, ooEnv, ooExec, ooLinker, ooOp, knownService, serviceTitle, type OoCli, type OoService } from "./oo-link.ts";
import type { ConnectionCaller, ConnectionInfo, ConnectionOutcome, ConnectionsApi, LogStore, WriteFacts, WriteLook } from "@ducter/protocol/src/internal.ts";
import type { ConnNever, WriteKindWord } from "@ducter/protocol";
import { SEND_UNDO_MS } from "@ducter/protocol";
import { realClock, type Clock } from "./clock.ts";
import { writeKind } from "./did.ts";
import { apart, formOf, looksUp, mayBeUnsaid, namesById, namesOnly, whoWord } from "./write-reach.ts";
import { type WriteAnswer, writeAnswer } from "./write-answer.ts";
import type { SignInView } from "@ducter/protocol";
import { DUCTER_VERSION } from "@ducter/protocol/src/version.ts";
import { qrRows } from "./devices.ts";
import { discover, finishBrowser, importedToken, pollDevice, refresh as refreshToken, revoke as revokeToken, stale, startBrowser, startDevice, type BrowserStart, type DeviceStart, type OAuthServer, type OAuthToken } from "./mcp-oauth.ts";
import { partnerOfStream } from "@ducter/protocol/src/partners.ts";
import { FILE_REF, FILES_MAX, fileSpots, handFilled, mapFiles, wantsUrl } from "@ducter/protocol/src/connection-files.ts";
import type { MediaRef } from "@ducter/protocol/src/media.ts";
import { whichNow } from "@ducter/protocol/src/which.ts";

export const CONNECTIONS_FILE = "connections.json";
export const CONNECTION_TOKENS_FILE = "connection-tokens.json";
/** D955: where a server's sign-in page sends the person back (core.ts serves it before the gate). */
export const OAUTH_CALLBACK_PATH = "/oauth/callback";
const RESULT_MAX = 24_000; // characters of a result handed to a model
const SUMMARY_MAX = 200;
const RECHECK_MS = 5 * 60_000;
/** D832 (research/271 §4.1): why a send in the person's own words never went: Ducter restarted inside its Undo window. */
export const WORDS_RESTARTED = "Ducter restarted before it went out; nothing was sent";

// ---------- the MCP link (a seam for tests) ----------

export interface LinkTool {
  name: string;
  description?: string;
  inputSchema?: unknown;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; openWorldHint?: boolean; title?: string };
  /** MCP 2025-06: a display name for the tool. */
  title?: string;
  /** D774 (#353): `_meta.inverse`: the tool on the same server that takes this one back, run with the same input. */
  _meta?: Record<string, unknown>;
}
export interface LinkResult {
  isError: boolean;
  /** structuredContent, or the text parsed as JSON when it is JSON, else the text. */
  data: unknown;
}
export interface Link {
  tools(): Promise<LinkTool[]>;
  /** pin (D1301): the oo CLI is told the account by name even when it is the default. */
  call(name: string, args: Record<string, unknown>, o?: { pin?: boolean }): Promise<LinkResult>;
  close(): Promise<void>;
  /** A link that can search its own catalog (the oo CLI) answers connection_search with it. */
  search?(query: string, service?: string): Promise<LinkTool[]>;
  /** One tool by name, for a link whose tools() is not the whole catalog (the oo CLI). */
  describe?(name: string, fresh?: boolean): Promise<LinkTool | undefined>;
  /**
   * D828 (#422): the server said at `initialize` that this connection only reads (X's
   * `?read_only=true` says so in its instructions). Every tool without a write hint is then a read.
   */
  readOnly?: boolean;
}
export type Linker = (url: string, token?: string) => Promise<Link>;

/** D193: every request the broker makes says who it is (Cloudflare refuses some default agents, error 1010). */
export const USER_AGENT = `Ducter/${DUCTER_VERSION}`;

export class LinkError extends Error {
  constructor(
    readonly reason: "unreachable" | "unauthorized" | "not_mcp" | "blocked",
    message: string,
  ) {
    super(message);
  }
}

/** Where a connection is, for a console line: the origin only (an address's path or query may carry a key). */
function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "(bad address)";
  }
}

function linkErrorOf(err: unknown): LinkError {
  if (err instanceof LinkError) return err;
  const m = String((err as Error)?.message ?? err);
  // The SDK's HTTP error carries the status in `code`, not in its message: OOMOL's gateway answers
  // 401 with the bare text "token not found" (research/44), which once read as not_mcp.
  const code = (err as { code?: unknown })?.code;
  // D193: Cloudflare's "browser signature banned" (error 1010) is a 403 that is not about the key.
  if (/\b1010\b|browser_signature_banned|error code: 1010/i.test(m)) return new LinkError("blocked", m);
  if (typeof code === "number" && code > 0) {
    if (code === 401 || code === 403) return new LinkError("unauthorized", m);
    if (code >= 500 || code === 408 || code === 429) return new LinkError("unreachable", m);
    return new LinkError("not_mcp", m);
  }
  if ((err as Error)?.name === "UnauthorizedError") return new LinkError("unauthorized", m);
  if (/\b401\b|\b403\b|unauthori[sz]ed|forbidden|token not found|invalid token/i.test(m)) return new LinkError("unauthorized", m);
  if (/fetch failed|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ETIMEDOUT|timed? ?out|Unable to connect|abort/i.test(m)) return new LinkError("unreachable", m);
  return new LinkError("not_mcp", m);
}

/**
 * D828 (#422): whether a server's `initialize` instructions declare the whole connection
 * read-only ("This connection is read-only", X's hosted MCP with `?read_only=true`, docs.x.com/tools/mcp).
 * MCP has no structured field for it, so this reads the server's own sentence about itself, narrowly:
 * the connection, server or session said to be read-only, or a read-only mode said to be on, never
 * negated or conditional; read-only tools named among others are not enough. It can only
 * make tools reads; a tool that carries a write hint stays a write (`opFor`), and the D61 floor holds.
 */
export function declaresReadOnly(instructions: string | undefined): boolean {
  if (!instructions) return false;
  const text = instructions.slice(0, 4000);
  for (const m of text.matchAll(/[^.!?\n]*\bread[- ]?only\b[^.!?\n]*/gi)) {
    const sentence = m[0];
    if (/\b(not|isn't|never|no longer|without|unless|if|when|with)\s+(\S+\s+){0,2}read[- ]?only\b/i.test(sentence)) continue;
    if (/\b(connection|server|session|endpoint)\b[^.]{0,40}\b(is|runs|operates|works|stays)\b[^.]{0,20}\bread[- ]?only\b/i.test(sentence)) return true;
    if (/\bread[- ]?only (mode|connection|session|access)\b/i.test(sentence) && !/\bread[- ]?only (mode|connection|session|access) (is )?(off|disabled)\b/i.test(sentence)) return true;
  }
  return false;
}

/**
 * Read or write for one tool (D828, #422): `readOnlyHint: true` is a read; on a connection
 * whose server declared itself read-only, a tool with no write hint is a read too. A tool that says
 * `readOnlyHint: false` or `destructiveHint: true` is a write whatever the server says of itself.
 */
export function opFor(t: LinkTool | undefined, readOnlyServer = false): "read" | "write" {
  const a = t?.annotations;
  if (a?.readOnlyHint === true) return "read";
  if (!t || !readOnlyServer) return "write";
  return a?.readOnlyHint === false || a?.destructiveHint === true ? "write" : "read";
}

/** The real link: one MCP client over Streamable HTTP, Bearer token in a header only. */
export const httpLinker: Linker = async (url, token) => {
  const headers: Record<string, string> = { "User-Agent": USER_AGENT, ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  return transportLink(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } }));
};

/**
 * One MCP client over any transport (Streamable HTTP, or D941's stdio to a plugin's own server).
 * D991 (phase 2b): a server that stays may say something new happened (`onNotice`, any
 * notification the client has no handler for) and is watched for its end (`onClose`).
 */
export async function transportLink(transport: Transport, o: { onNotice?: (method: string, params: unknown) => void; onClose?: () => void } = {}): Promise<Link> {
  const client = new Client({ name: "ducter", version: DUCTER_VERSION });
  if (o.onNotice) {
    const notice = o.onNotice;
    client.fallbackNotificationHandler = async (n) => notice(n.method, n.params);
  }
  if (o.onClose) client.onclose = o.onClose;
  try {
    await client.connect(transport);
  } catch (err) {
    await client.close().catch(() => {});
    throw linkErrorOf(err);
  }
  return {
    readOnly: declaresReadOnly(client.getInstructions()),
    async tools() {
      try {
        const r = await client.listTools();
        return r.tools as LinkTool[];
      } catch (err) {
        throw linkErrorOf(err);
      }
    },
    async call(name, args) {
      let r: Awaited<ReturnType<typeof client.callTool>>;
      try {
        r = await client.callTool({ name, arguments: args });
      } catch (err) {
        throw linkErrorOf(err);
      }
      const text = Array.isArray(r.content)
        ? (r.content as { type: string; text?: string }[]).filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n")
        : "";
      let data: unknown = r.structuredContent ?? text;
      if (r.structuredContent === undefined && text) {
        try {
          data = JSON.parse(text);
        } catch {
          /* plain text */
        }
      }
      return { isError: Boolean(r.isError), data };
    },
    close: () => client.close().catch(() => {}),
  };
}

// ---------- addresses ----------

const PRIVATE_HOST = /^(localhost|127(\.\d{1,3}){3}|\[::1\]|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}|[a-z0-9-]+\.local|host\.docker\.internal)$/i;

/** Query flags an address may keep: they switch a mode and never carry a secret (X's hosted MCP, research/265). */
const SAFE_QUERY = new Set(["read_only"]);

/**
 * D828 (#422): services that bill the person per item read, by their MCP address's host: the
 * connection's detail says what it costs (research/265). A key the clients word; never a price
 * computed or tracked by Ducter.
 */
export const PAY_PER_USE: Record<string, NonNullable<ConnectionView["cost"]>> = { "api.x.com": "x" };
export const costOf = (url: string): ConnectionView["cost"] | undefined => {
  try {
    return PAY_PER_USE[new URL(url).hostname.toLowerCase()];
  } catch {
    return undefined;
  }
};

/** OOMOL Hosted's MCP endpoint (research/44): Streamable HTTP, `Authorization: Bearer <API key>`. */
export const OOMOL_HOSTED_MCP = "https://connector.oomol.com/v1/mcp";

/**
 * The MCP endpoint for an address the user typed: OOMOL Hosted (connector.oomol.com, bare or
 * with /mcp, /v1 or /v1/mcp) is its /v1/mcp; any other OpenConnector base URL gets "/mcp".
 * Plain http only for this machine and the local network (a token must not cross the internet
 * in the clear). No credentials, query or fragment in the address.
 */
export function normalizeUrl(raw: string): string | undefined {
  const local = /^ducter-plugin:\/\/([a-z0-9][a-z0-9-]{1,63})\/?$/.exec(raw.trim());
  if (local) return localConnectorUrl(local[1]!);
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return;
  if (u.username || u.password || u.hash) return;
  // D828 (#422): a query only of flags known to hold no secret (X's `read_only`); any other is refused.
  if ([...u.searchParams.keys()].some((k) => !SAFE_QUERY.has(k.toLowerCase()))) return;
  if (!u.searchParams.size) u.search = "";
  if (u.protocol === "http:" && !PRIVATE_HOST.test(u.hostname)) return;
  const path = u.pathname.replace(/\/+$/, "");
  if (u.protocol === "https:" && u.hostname === "connector.oomol.com" && !u.port && ["", "/mcp", "/v1", "/v1/mcp"].includes(path)) return OOMOL_HOSTED_MCP;
  u.pathname = /\/mcp$/.test(path) ? path : `${path}/mcp`;
  return u.toString();
}

/**
 * D941 phase 2: the address of an MCP server a connector plugin ships, which the home runs over
 * stdio in the plugin sandbox. Only that plugin's own install adds a connection to it.
 */
export const localConnectorUrl = (id: string) => `ducter-plugin://${id}`;
/** D991: the read a plugin's own server answers Ducter's event waits with. */
export const EVENTS_TOOL = "events_read";
export const localConnectorId = (url: string): string | undefined => (url.startsWith("ducter-plugin://") ? url.slice("ducter-plugin://".length) : undefined);

/** Whether an endpoint is OOMOL Hosted, which never answers without a key. */
export const isOomolHosted = (url: string) => normalizeUrl(url) === OOMOL_HOSTED_MCP;

/** The base an OpenConnector serves its HTTP API from (/v1/apps, /v1/providers): the endpoint without /mcp or /v1/mcp. */
export const apiBase = (mcpUrl: string) => mcpUrl.replace(/\/(v1\/)?mcp\/?$/, "").replace(/\/+$/, "");

/**
 * The accounts connected in an OpenConnector, from `GET /v1/apps?status=active` (one envelope on
 * OOMOL Hosted and self-hosted, research/44), grouped by service. The virtual no-auth and
 * Marketplace entries are not accounts and are left out. undefined: not that shape.
 */
export function appsFromV1(body: unknown): OoApp[] | undefined {
  const data = (body as { data?: unknown })?.data;
  if (!Array.isArray(data)) return;
  const by = new Map<string, OoApp>();
  for (const x of data) {
    const o = (x ?? {}) as Record<string, unknown>;
    const service = typeof o.service === "string" ? o.service : "";
    const id = typeof o.id === "string" ? o.id : "";
    if (!service || /^(no_auth|marketplace):/.test(id) || o.authType === "no_auth") continue;
    if (typeof o.status === "string" && o.status !== "active") continue;
    // The app's name is the service's: on OOMOL Hosted displayName is the account's own name
    // (a Slack workspace, a mailbox's name), so it never titles the app it belongs to (D192).
    // Only a service Ducter has no name for takes it.
    const shown = typeof o.displayName === "string" ? o.displayName.trim() : "";
    const title = knownService(service) || !shown ? serviceTitle(service) : shown;
    const named = shown && shown.toLowerCase() !== title.toLowerCase() ? shown : "";
    const label = [o.accountLabel, o.alias, named, o.connectionName].find((v): v is string => typeof v === "string" && v.trim() !== "")?.trim() ?? "";
    const app = by.get(service) ?? { service, title, accounts: [] };
    if (label && !app.accounts.includes(label)) app.accounts.push(label);
    by.set(service, app);
  }
  return [...by.values()];
}

const isOomol = (url: string) => {
  try {
    const h = new URL(url).hostname;
    return h === "oomol.com" || h.endsWith(".oomol.com");
  } catch {
    return false;
  }
};

/**
 * How to speak to an OpenConnector-style catalog (OOMOL Hosted, self-hosted OpenConnector): its
 * search, guide and execute tools, what search calls its query, and how execute picks an account.
 * Found from the server's own tool list by what each tool takes, never assumed by name: OOMOL
 * renamed them once (search_actions → connector_search_actions, query → q, connectionName →
 * appId/alias; D180), and a rename must keep working. Names are only a tie-break.
 */
export interface OcDialect {
  search: string;
  query: string;
  guide: string;
  exec: string;
  /** The execute argument that picks an account, or undefined when it takes none. */
  account?: "appId" | "alias" | "connectionName";
}
const propsOf = (t: LinkTool) => Object.keys(((t.inputSchema ?? {}) as { properties?: Record<string, unknown> }).properties ?? {});

/**
 * A tool whose own schema declares no fields. `input: "none"` then rides on the server's own
 * words (nothing to give it), never on a reading of meaning — the substitute for what a model
 * may otherwise invent, e.g. a recipient a plain share's empty schema never asked for (D844).
 */
function noInput(t: LinkTool): boolean {
  const s = t.inputSchema;
  if (!s || typeof s !== "object" || Array.isArray(s)) return false;
  const props = (s as { properties?: unknown }).properties;
  return props === undefined || (typeof props === "object" && !Array.isArray(props) && Object.keys(props as Record<string, unknown>).length === 0);
}
const named = (tools: LinkTool[], re: RegExp) => tools.find((t) => re.test(t.name));
export function ocDialect(tools: LinkTool[]): OcDialect | undefined {
  const exec = tools.find((t) => propsOf(t).includes("actionId") && propsOf(t).includes("input")) ?? named(tools, /(^|_)execute_action$/);
  const guide =
    tools.find((t) => t !== exec && propsOf(t).includes("actionId") && !propsOf(t).includes("input")) ?? named(tools, /(^|_)(get_action(_guide)?|action_guide)$/);
  const search =
    tools.find((t) => /search/.test(t.name) && propsOf(t).some((p) => p === "q" || p === "query")) ?? named(tools, /(^|_)search_actions$/);
  if (!exec || !guide || !search) return;
  const sp = propsOf(search);
  const ep = propsOf(exec);
  const account = ep.includes("appId") ? "appId" : ep.includes("alias") ? "alias" : ep.includes("connectionName") || !ep.length ? "connectionName" : undefined;
  return { search: search.name, query: sp.includes("q") && !sp.includes("query") ? "q" : "query", guide: guide.name, exec: exec.name, account };
}
const isOpenConnector = (tools: LinkTool[]) => ocDialect(tools) !== undefined;

/** An action's read/write from either guide shape: v1 `data.capability.operationType`, v2 `action.operationType`. */
export const ocOperation = (data: unknown): string | undefined => {
  const d = data as { data?: { capability?: { operationType?: string } }; action?: { operationType?: string } };
  return d?.action?.operationType ?? d?.data?.capability?.operationType;
};

// ---------- the oo CLI (OOMOL's) ----------

export function ooConfigDir(env: Record<string, string | undefined> = process.env, platform = process.platform, home = homedir()): string {
  if (env.OO_CONFIG_DIR) return env.OO_CONFIG_DIR;
  if (env.XDG_CONFIG_HOME) return join(env.XDG_CONFIG_HOME, "oo");
  if (platform === "darwin") return join(home, "Library", "Application Support", "oo");
  if (platform === "win32") return join(env.APPDATA ?? join(home, "AppData", "Roaming"), "oo");
  return join(home, ".config", "oo");
}

/** [self_hosted] url / token from oo's connector.toml (a two-key subset of TOML). */
export function parseOoConnectorToml(text: string): { url?: string; token?: string } {
  const out: { url?: string; token?: string } = {};
  let inSection = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      inSection = line === "[self_hosted]";
      continue;
    }
    if (!inSection) continue;
    const m = /^(url|token)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)')\s*(#.*)?$/.exec(line);
    if (m) out[m[1] as "url" | "token"] = m[2] !== undefined ? m[2].replace(/\\(["\\])/g, "$1") : m[3];
  }
  return out;
}

export interface OoSource {
  detect(): OoDetect;
  /** Reads the self-hosted address and token: only when the user tapped to use them. */
  read(): { url: string; token?: string } | undefined;
  /** The oo CLI itself (D122), when oo is installed: Ducter runs it and reads none of its files. */
  cli?: OoCli;
  /** Asks oo whether it is signed in, and which accounts it has. */
  probe?(): Promise<void>;
}

export function ooSource(opts: { env?: Record<string, string | undefined>; dir?: string; which?: (bin: string) => string | null; cli?: OoCli } = {}): OoSource {
  const env = opts.env ?? process.env;
  const dir = opts.dir ?? ooConfigDir(env);
  const which = opts.which ?? ((b: string) => (b === "oo" ? findOo() : whichNow(b)));
  const bin = which("oo");
  const cli = opts.cli ?? (bin ? ooCli({ exec: ooExec(bin, ooEnv(env, bin)) }) : undefined);
  // What oo said last (oo auth status, oo connector apps); undefined until the first probe.
  let probed: { signedIn: boolean; services?: OoService[] } | undefined;
  let probedAt = 0;
  const fromFile = () => {
    const p = join(dir, "connector.toml");
    if (!existsSync(p)) return;
    try {
      return parseOoConnectorToml(readFileSync(p, "utf8"));
    } catch {
      return;
    }
  };
  // oo's own precedence (docs/self-hosted-connector.md): OO_CONNECTOR_URL, then connector.toml.
  const resolve = () => (env.OO_CONNECTOR_URL ? { url: env.OO_CONNECTOR_URL, token: env.OO_CONNECTOR_TOKEN } : fromFile());
  return {
    cli,
    detect() {
      // Until oo has answered, a guess from the file's size alone (it is never read): a
      // signed-out oo leaves a stub of a few bytes.
      const auth = join(dir, "auth.toml");
      let account = false;
      try {
        account = existsSync(auth) && statSync(auth).size > 32;
      } catch {
        /* no account */
      }
      if (probed) account = probed.signedIn;
      const r = resolve();
      return {
        installed: Boolean(bin) || existsSync(dir),
        ...(r?.url ? { selfHosted: { url: r.url, hasToken: Boolean(r.token) } } : {}),
        account,
        ...(account && probed?.services ? { apps: appsOf(probed.services) } : {}),
      };
    },
    async probe() {
      if (!cli || (probed && Date.now() - probedAt < RECHECK_MS)) return;
      probedAt = Date.now();
      try {
        const signedIn = await cli.signedIn();
        probed = { signedIn, ...(signedIn ? { services: await cli.services().catch(() => probed?.services) } : {}) };
      } catch (e) {
        // Signed out or missing says so; a slow answer keeps what oo said before.
        if (!(e instanceof LinkError) || e.reason === "unauthorized" || /not installed/.test(e.message) || !probed) probed = { signedIn: false };
      }
    },
    read() {
      const r = resolve();
      return r?.url ? { url: r.url, ...(r.token ? { token: r.token } : {}) } : undefined;
    },
  };
}

// ---------- the store ----------

interface Record_ {
  id: string;
  name: string;
  url: string;
  source: ConnectionSource;
  addedAt: string;
  /** D1301: signed in again since: another account may stand behind it, so what was allowed without asking for the one before asks. */
  signedAt?: string;
  via: "manual" | "oo" | "plugin";
  /** D941: the connector plugin that added it (removing the plugin removes it). */
  plugin?: string;
  /** Optional, hand-edited: action or tool patterns ("gmail.*", "*.send_*"); deny wins. */
  policy?: { allow?: string[]; deny?: string[] };
  /**
   * D166: 不让 Ducter 看这个 / Don't let Ducter read this one, from the card: "gmail" (the whole
   * service) or "gmail:<account>". Nothing reads an excluded account, the partner included.
   */
  excluded?: string[];
  /** D165: 自己留意 / Watch on its own, by "service" or "service:<account>" (absent: the default). */
  watch?: Record<string, boolean>;
}

function writePrivate(path: string, data: unknown) {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, path);
}

function readJson<T>(path: string, fallback: T): T {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch (err) {
    console.warn(`[connections] ${path} is unreadable; starting empty:`, (err as Error).message);
    return fallback;
  }
}

const glob = (pat: string, s: string) => new RegExp(`^${pat.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`, "i").test(s);

export function policyAllows(policy: Record_["policy"], action: string): boolean {
  if (policy?.deny?.some((p) => glob(p, action))) return false;
  if (policy?.allow?.length) return policy.allow.some((p) => glob(p, action));
  return true;
}

/**
 * D774 (#353): the floor by an action's own id (D61 GQ5): paying, passwords and sign-ins. A
 * delete is the floor by writeKind (Done for you's classification), so neither is ever a standing go.
 */
const FLOOR_ACTION = /(^|[._\-/])(pay|pays|payment|payments|charge|charges|purchase|buy|checkout|refund|transfer|withdraw|payout|password|passwords|credential|credentials|secret|secrets|login|signin|sign_in|logout|oauth|authorize|api_key|apikey|token|tokens)([._\-/]|$)/i;
/** Services where any write is seen by other people (chat, social), beside Done for you's sends. */
const SOCIAL_SERVICES = new Set(["twitter", "x", "bluesky", "mastodon", "linkedin", "facebook", "instagram", "threads", "weibo", "reddit", "xiaohongshu"]);

// D834 (research/271 §4.3): a sent message can be corrected, and on the services whose catalog
// declares an action to edit one, edited instead. The action names are the catalog's own words
// split into tokens, never a phrase pattern: an edit verb on the same medium the send used.
const SEND_VERBS = new Set(["send", "reply", "forward", "post", "message", "mail", "email", "text", "tweet", "dm", "chat"]);
const EDIT_VERBS = new Set(["edit", "update"]);
const tokensOf = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** The action a connection declares to edit a message it sent (the same medium), from its catalog. */
export function editActionOf(tools: LinkTool[], action: string): string | undefined {
  const was = new Set(tokensOf(action));
  if (![...was].some((x) => SEND_VERBS.has(x))) return;
  const medium = [...was].filter((x) => SEND_VERBS.has(x));
  return tools.find((t) => {
    if (t.name === action) return false;
    const is = new Set(tokensOf(t.name));
    return [...is].some((x) => EDIT_VERBS.has(x)) && medium.some((m) => is.has(m));
  })?.name;
}

/**
 * D774 (#353): one write as the service declares it and as Ducter's effect ladder classifies it
 * (code, never the model). It stays in the person's own data only when the service says so (MCP
 * `openWorldHint: false`) and nothing in Ducter's classification says it reaches people (a send,
 * a post, a chat or social service). Destructive is the service's word (MCP `destructiveHint`,
 * whose default for a write is true by the MCP spec; OpenConnector `operationType: destructive`).
 * D1301 (#1054): a reach nobody declared is `unsaid` when nothing in its name, its description or its
 * input's schema shows that it reaches people or takes something away (write-reach.ts), and "people"
 * otherwise. `marked`: the service itself says destructive, or says it reaches the open world.
 */
export function writeFactsOf(m: { connectionId: string; connection: string; action: string; destructive: boolean; marked?: boolean; openWorld?: boolean; inverse?: string; title?: string; description?: string; schema?: unknown }): WriteFacts {
  const k = writeKind(apart(m.action), m.connection);
  const title = m.title?.replace(/\s+/g, " ").trim().slice(0, 60);
  const service = /^([a-z0-9_-]+)\./i.exec(m.action)?.[1]?.toLowerCase();
  const reachesPeople = k.kind === "sent" || (!!service && (CHAT_SERVICES.has(service) || SOCIAL_SERVICES.has(service)));
  const floor = k.kind === "deleted" || FLOOR_ACTION.test(apart(m.action));
  const own = m.openWorld === false && !reachesPeople;
  const unsaid = !(own && !m.destructive) && !reachesPeople && !floor && !m.marked && m.openWorld !== true && mayBeUnsaid(m);
  return {
    connectionId: m.connectionId,
    connection: m.connection,
    action: m.action,
    reach: unsaid ? "unsaid" : own ? "own" : "people",
    ...(unsaid ? { schema: m.schema, form: formOf(m.title, m.description, m.schema) } : {}),
    destructive: m.destructive,
    floor,
    ...(m.inverse && m.inverse !== m.action ? { inverse: m.inverse } : {}),
    ...(title && title !== m.action ? { title } : {}),
    kind: kindWord(m.action, m.connection),
  };
}

/** D774 (#353): Done for you's classification as the word clients say a write by when its service names none. */
export function kindWord(action: string, connection: string): WriteKindWord {
  const k = writeKind(action, connection);
  return k.kind === "deleted" ? "item" : k.kind === "sent" ? (k.sub === "mail" || k.sub === "post" ? k.sub : "message") : "write";
}

/**
 * D774 (#353), D1301: a write a standing go may cover, never the floor: in the person's own data and not
 * destructive; or one its service says nothing about, which the person allows knowing that.
 */
export const standable = (f: WriteFacts) => !f.floor && (f.reach === "unsaid" || (f.reach === "own" && !f.destructive));

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** A short, secret-free line about a result for the Log (never the provider's output itself). */
export function summarize(data: unknown): string {
  const d = data as { ok?: boolean; data?: unknown; error?: { code?: string; message?: string } };
  if (d && typeof d === "object" && "ok" in d) {
    if (d.ok === false) return clip(`error ${d.error?.code ?? ""}`.trim(), SUMMARY_MAX);
    data = d.data;
  }
  if (Array.isArray(data)) return `${data.length} items`;
  if (data && typeof data === "object") {
    const arrays = Object.entries(data as Record<string, unknown>).filter(([, v]) => Array.isArray(v)) as [string, unknown[]][];
    if (arrays.length) return clip(arrays.map(([k, v]) => `${v.length} ${k}`).join(", "), SUMMARY_MAX);
    return clip(`fields: ${Object.keys(data as object).slice(0, 8).join(", ")}`, SUMMARY_MAX);
  }
  return typeof data === "string" ? `${data.length} chars` : "ok";
}

/** Fields that are the message, not the thing acted on: two drafts for the same thread are one target. */
const WRITE_CONTENT_KEYS = new Set(["body", "text", "message", "content", "html", "description", "note", "draft", "comment", "snippet", "markdown"]);

const stableJson = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${stableJson((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
};

/**
 * D659 (#257): what a write acts on, for the no-duplicate-staging rule: the same connection,
 * action and target may not be on two open cards. The destination/thing fields count, a message's
 * body does not; with no such field the whole input does, so two different sends never collide.
 */
export function writeTarget(input: unknown, account?: string): string {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const target: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (WRITE_CONTENT_KEYS.has(k)) continue;
    if (v === null || v === undefined) continue;
    if (typeof v === "object") {
      // One level in (oo's `event`, a payload): keep its identifying fields, drop its body.
      if (Array.isArray(v)) target[k] = v;
      else target[k] = Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([x]) => !WRITE_CONTENT_KEYS.has(x)));
    } else target[k] = typeof v === "string" ? v.trim() : v;
  }
  const hasTarget = Object.keys(target).length > 0;
  return `${account ?? ""}|${stableJson(hasTarget ? target : o)}`;
}

const forModel = (data: unknown): unknown => {
  const s = typeof data === "string" ? data : JSON.stringify(data);
  if (s.length <= RESULT_MAX) return data;
  return { truncated: true, note: `The result was ${s.length} characters; the first ${RESULT_MAX} follow. Narrow the query for less.`, head: s.slice(0, RESULT_MAX) };
};

/** An OpenConnector payload that says ok: false is an error even when the MCP call isn't. */
/** The action list inside a catalog search answer: v1 `{ data: [...] }`, v2 `{ actions: [...] }`, or a bare list. */
const listOf = (d: unknown): Record<string, unknown>[] => {
  const o = d as { data?: unknown; actions?: unknown };
  const x = Array.isArray(d) ? d : Array.isArray(o?.data) ? o.data : Array.isArray(o?.actions) ? o.actions : [];
  return x.filter((v): v is Record<string, unknown> => !!v && typeof v === "object");
};
/**
 * The actions that can run here: never one the catalog marks `authenticated: false` (no account
 * for its service), and, when the connected services are known, one of theirs or one marked
 * authenticated (no-auth services). An action that runs on nothing only misleads the partner.
 */
export const usableActions = (items: Record<string, unknown>[], connected: string[]) =>
  items.filter((x) => {
    if (x.authenticated === false || x.available === false) return false;
    const id = String(x.actionId ?? x.id ?? "");
    const svc = String(x.service ?? id.split(".")[0]);
    return !connected.length || connected.includes(svc) || x.authenticated === true;
  });

/** An action's own result inside either envelope: `{ ok, data }` or `{ executionId, output }`. */
const payloadOf = (d: unknown) => {
  const o = d as { data?: unknown; output?: unknown } | undefined;
  return o?.data ?? o?.output ?? d;
};

/** D1301: what came of an unsaid write, in Ducter's own words and the service's ids: for the Log's line, and for who asked. */
const cameOf = (a: Exclude<WriteAnswer, { came: "failed" }>): { summary: string; result: unknown; unsure?: true } => {
  const ids = a.ids.length ? { ids: a.ids } : {};
  if (a.came === "done") return { summary: a.ids.length ? `done, id ${a.ids.join(", ")}` : "done", result: { done: true, ...ids } };
  const part = a.part && `only part of it went: ${a.part.went === undefined ? "" : `${a.part.went} written, `}${a.part.not} not`;
  const said = part ?? (a.ids.length ? "it may have gone through: the service answered with an error and an id" : "Ducter can't tell whether it was written: the service's answer doesn't say");
  return { summary: said, result: { done: "unknown", ...ids, note: `${said}. Look there before you say it is done, and don't write it again unless it is missing.` }, unsure: true };
};

/** D701 (#292): the direct call's `forModel(payloadOf(...))` as text, for the woken turn. */
const resultText = (data: unknown): string => {
  const shown = forModel(payloadOf(data) ?? null);
  return typeof shown === "string" ? shown : (JSON.stringify(shown) ?? String(shown));
};
const failed = (r: LinkResult) => r.isError || ((r.data as { ok?: boolean })?.ok === false);
const errorText = (r: LinkResult) => {
  const e = (r.data as { error?: { code?: string; message?: string } })?.error;
  if (typeof e === "string") return clip(e, 400);
  if (e) return clip(`${e.code ?? "error"}: ${e.message ?? ""}`, 400);
  return clip(typeof r.data === "string" ? r.data : JSON.stringify(r.data), 400);
};

/**
 * What an action's own published schema says is wrong with an input, before anything is staged:
 * a required field that is missing, or a field whose value is not of the plain type (or one of
 * the enum values) the schema names, a field it says it doesn't have, and the same inside a list's
 * items (D1134: an attachment with a path where its content goes). Only what the schema states
 * outright is checked; anything it can't judge passes, and the service stays the judge of the rest.
 */
export function inputProblems(schema: unknown, input: unknown): string[] {
  const sc = schema as { type?: unknown; properties?: Record<string, { type?: unknown; enum?: unknown }>; required?: unknown; additionalProperties?: unknown; oneOf?: unknown; anyOf?: unknown } | undefined;
  if (!sc || typeof sc !== "object" || (sc.type !== undefined && sc.type !== "object")) return [];
  if (input === null || typeof input !== "object" || Array.isArray(input)) return ["the input must be a JSON object"];
  const inp = input as Record<string, unknown>;
  const out: string[] = [];
  const missing = (Array.isArray(sc.required) ? sc.required : []).filter((k): k is string => typeof k === "string" && inp[k] === undefined);
  if (missing.length) out.push(`missing required ${missing.map((k) => `\`${k}\``).join(", ")}`);
  if (sc.additionalProperties === false && sc.properties) {
    const extra = Object.keys(inp).filter((k) => !(k in sc.properties!));
    if (extra.length) out.push(`no field ${extra.map((k) => `\`${k}\``).join(", ")}`);
  }
  // "One of these fields must be there": only when every branch says just that.
  for (const either of [sc.oneOf, sc.anyOf]) {
    if (!Array.isArray(either) || !either.length) continue;
    const need = either.map((b) => (b && typeof b === "object" && Object.keys(b).join() === "required" ? (b as { required: unknown }).required : undefined));
    if (!need.every((n): n is string[] => Array.isArray(n) && n.every((k) => typeof k === "string"))) continue;
    if (!need.some((n) => n.every((k) => inp[k] !== undefined))) out.push(`needs ${need.map((n) => n.map((k) => `\`${k}\``).join(" and ")).join(" or ")}`);
  }
  const kindOf = (v: unknown) => (Array.isArray(v) ? "array" : v === null ? "null" : typeof v);
  for (const [k, p] of Object.entries(sc.properties ?? {})) {
    const v = inp[k];
    if (v === undefined || v === null || !p || typeof p !== "object") continue;
    const want = p.type;
    if (typeof want === "string" && ["string", "number", "integer", "boolean", "array", "object"].includes(want)) {
      const got = kindOf(v);
      const fits = want === "integer" ? Number.isInteger(v) : want === got;
      if (!fits) {
        out.push(`\`${k}\` must be ${want === "array" || want === "object" || want === "integer" ? `an ${want}` : `a ${want}`} (got ${got === "string" ? "a string" : got === "number" ? "a number" : got})`);
        continue;
      }
    }
    if (Array.isArray(p.enum) && p.enum.length && p.enum.every((x) => x === null || ["string", "number", "boolean"].includes(typeof x)) && !p.enum.includes(v))
      out.push(`\`${k}\` must be one of ${p.enum.map((x) => JSON.stringify(x)).join(", ")}`);
    const items = (p as { items?: { type?: unknown } }).items;
    if (Array.isArray(v) && items?.type === "object") v.forEach((x, i) => out.push(...inputProblems(items, x).map((w) => `\`${k}[${i}]\`: ${w}`)));
  }
  return out;
}

export interface ConnectionsStore extends ConnectionsApi {
  /** Settings: the user's connections, without secrets. */
  view(): ConnectionView[];
  /** Settings: checks the address and token, then saves. */
  /** apps: the accounts connected there, when it is an OpenConnector that said ([] = none yet). */
  /** callbackBase (D955): the address the person's client reached Ducter at, for a browser sign-in. */
  add(input: { url: string; token?: string; name?: string; via?: "manual" | "oo" | "plugin"; plugin?: string; callbackBase?: string }): Promise<{ ok: true; id: string; apps?: OoApp[] } | { ok: false; reason: ConnectionReason }>;
  remove(id: string): boolean;
  oo(): OoDetect;
  /** The one tap: the self-hosted OpenConnector oo is set up with (read only now). */
  addFromOo(): Promise<{ ok: true; id: string } | { ok: false; reason: ConnectionReason }>;
  /** Re-checks stale connections in the background (for the Settings frame). */
  recheck(): Promise<void>;
  /** D991: links one connection now (its tools, read again): a plugin's server that stays starts. */
  warm(key: string): Promise<boolean>;
  onChange(fn: () => void): () => void;
  /**
   * D112: new items from an OpenConnector Provider Trigger (design/connectors.md 4.5): a read with
   * the checkpoint the last read returned (null the first time). Only for OpenConnector sources.
   */
  readTrigger(key: string, service: string, trigger: string, config: unknown, checkpoint: unknown): Promise<TriggerRead>;
  /** Whether an event wait can watch this connection, and why not (checked before a wait is set). */
  watchable(key: string): { ok: true } | { ok: false; error: string };
  /**
   * D165/D166: the apps a source can read, one per account (a tile each), with the person's
   * 自己留意 and 不让 Ducter 看这个 for it. Empty until the source has listed its accounts.
   */
  apps(id: string): AppTarget[];
  /** Sets 自己留意 (watch) or 不让 Ducter 看这个 (excluded) for one app; false: no such connection. */
  setApp(id: string, service: string, account: string | undefined, patch: { watch?: boolean; excluded?: boolean }): boolean;
  /** The connection removed (its facts go with it). */
  onRemove(fn: (id: string) => void): () => void;
  /** D193: a connection's own tool list (cached), for Ducter's own flows (phone.ts). */
  toolsOf(id: string): Promise<LinkTool[]>;
  /**
   * D193: one tool call made by Ducter itself, never by a model: the flow that calls it (phone.ts)
   * holds the owner's Go and the rails. Logged as a connection_call like any other.
   */
  invoke(id: string, tool: string, args: Record<string, unknown>): Promise<LinkResult>;
  /** D193: tools only Ducter's own flow may run (a reason when refused; undefined = allowed). */
  reserve(fn: (id: string, action: string) => string | undefined): void;
  /** D193: the device sign-in in progress (RFC 8628), if any. */
  signInView(): SignInView | undefined;
  onSignIn(fn: (v: SignInView) => void): () => void;
  cancelSignIn(): void;
  /**
   * D955: the server's sign-in page sent the person back with `state` and a `code` (or an
   * `error`). Undefined: no browser sign-in waits for that state (a stale or forged link).
   */
  finishSignIn(params: { state: string; code?: string; error?: string }): Promise<SignInView | undefined>;
  /** D193: sign in again to a connection that was signed out (its refresh token is gone). */
  reauth(id: string, callbackBase?: string): Promise<{ ok: true } | { ok: false; reason: ConnectionReason }>;
  /** D774 (#353): the writes set to Never (exact policy.deny entries), for Settings. */
  nevers(): ConnNever[];
  /**
   * D774 (#353): Undo on a write done without asking: its inverse (the service's, else the one
   * the person named when allowing), with the same input and account, once, recorded as `undoOf`.
   */
  undo(callId: string, inverseByYou?: string): Promise<ConnectionOutcome>;
}

/** One app in a source: a service and one of its accounts (oo's connection name, or a label). */
export interface AppTarget {
  connectionId: string;
  source: ConnectionSource;
  service: string;
  title: string;
  /** The account to pass to a read (absent: the source's default for the service). */
  account?: string;
  label?: string;
  watch: boolean;
  excluded: boolean;
}

/** Chat apps watch only @-mentions and DMs; the rest watch everything new (D165 call 1). */
export const CHAT_SERVICES = new Set(["discord", "discordbot", "slack", "slackbot", "telegram", "feishu", "lark", "dingtalk", "wecom_bot"]);

/**
 * oo (D122) runs actions through its CLI and has no Provider Triggers (oo 1.9: `oo connector`
 * is search / schema / run / proxy / apps), so an account reached through oo can't be watched.
 */
export const OO_NOT_WATCHABLE =
  "This account is reached through oo, which can't be watched for new items yet. Use a check instead: wait_for with a check that looks every few minutes (everyMinutes), or a routine on a schedule that reads it.";

export type TriggerRead = { ok: true; items: { id: string; text: string }[]; checkpoint: unknown } | { ok: false; error: string };

/** One item's text for a watcher: subject, sender, snippet when they are there; never a full body. */
function itemText(x: unknown): string {
  if (!x || typeof x !== "object") return String(x ?? "");
  const o = x as Record<string, unknown>;
  const pick = ["subject", "from", "sender", "title", "snippet", "summary", "text"].map((k) => (typeof o[k] === "string" ? `${k}: ${o[k]}` : "")).filter(Boolean);
  return (pick.length ? pick.join(" · ") : JSON.stringify(o)).slice(0, 2000);
}

export function openConnections(opts: {
  dataDir: string;
  log: LogStore;
  linker?: Linker;
  oo?: OoSource;
  now?: () => number;
  fetcher?: (url: string, init: RequestInit) => Promise<Response>;
  /** D193: how OAuth sign-in reaches the authorization server (tests: a fake). */
  oauthFetch?: (url: string, init?: RequestInit) => Promise<Response>;
  /** D193: milliseconds per second of the server's poll interval (tests: 1). */
  signInMsPerSec?: number;
  /** D193: the name the provider's sign-in page shows ("Ducter"). */
  clientName?: string;
  /** D193: a name for a connection whose tools are known (a calling connection: "Tuwa"). */
  knownName?: (tools: LinkTool[]) => string | undefined;
  /** D832 (research/271 §4.1): the clock a send in the person's own words waits its Undo window on. */
  clock?: Clock;
  /** Tests: the Undo window of a send in the person's own words (default SEND_UNDO_MS). */
  undoMs?: number;
  /** D1134: the home's files, by id: what a `ducter-file:` reference in a write stands for. */
  files?: { get(id: string): MediaRef | undefined; path(id: string): string | undefined };
}): ConnectionsStore {
  const knownName = opts.knownName;
  const clock = opts.clock ?? realClock;
  // D832 (research/271 §4.1): sends in the person's own words still inside their Undo window,
  // by callId. In memory only: a restart inside the window sends nothing (the sending line stays
  // the last word, and Done for you never lists it as sent).
  const wordsWaiting = new Map<string, { timer: unknown; stream?: string; base: Omit<Bodies["connection_call"], "callId" | "state"> }>();
  const linker = opts.linker ?? httpLinker;
  const fetcher = opts.fetcher ?? ((u: string, i: RequestInit) => fetch(u, i));
  const oo = opts.oo ?? ooSource();
  const now = opts.now ?? Date.now;
  // D122: the oo CLI kind. One linker (and its catalog cache) for the store's life.
  const ooLink = oo.cli ? ooLinker(oo.cli, now) : undefined;
  const listPath = join(opts.dataDir, CONNECTIONS_FILE);
  const tokPath = join(opts.dataDir, CONNECTION_TOKENS_FILE);
  // A hosted connection saved before D158 points at connector.oomol.com/mcp, which OOMOL doesn't serve.
  const running = new Set<string>(); // D659 (#257): a decision id being run right now
  // D701 (#292): what a staged write returned, kept in memory for the woken turn only. The Log
  // carries the ≤200-character summary; this carries the provider's own result, keyed by decision
  // id, for the partner that staged it. Delivered once, dropped after a running turn's timeout
  // plus the next turn's start (the waking turn may be waiting behind one), and never written
  // anywhere: a restart loses it.
  const STAGED_RESULT_TTL_MS = 15 * 60_000;
  const stagedResults = new Map<string, { text: string; persona: string; at: number }>();
  const pruneStagedResults = () => {
    for (const [id, r] of stagedResults) if (now() - r.at > STAGED_RESULT_TTL_MS) stagedResults.delete(id);
  };
  let records: Record_[] = (readJson<{ connections?: Record_[] }>(listPath, {}).connections ?? []).map((r) =>
    r.source !== "oo" && r.url !== OOMOL_HOSTED_MCP && isOomolHosted(r.url) ? { ...r, url: OOMOL_HOSTED_MCP } : r,
  );
  // What each OpenConnector has connected (GET /v1/apps), as it last answered; absent: not known.
  const appsCache = new Map<string, OoApp[]>();
  async function appsAt(url: string, token: string | undefined): Promise<OoApp[] | undefined> {
    try {
      const res = await fetcher(`${apiBase(url)}/v1/apps?status=active`, {
        headers: { accept: "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) return;
      return appsFromV1(await res.json());
    } catch {
      return;
    }
  }
  // A pasted key (a string), or D193's OAuth tokens from a device sign-in (refreshed here).
  let tokens: Record<string, string | OAuthToken> = readJson<Record<string, string | OAuthToken>>(tokPath, {});
  const oauthFetch = opts.oauthFetch ?? ((u: string, i?: RequestInit) => fetch(u, i));
  /** The key for a header, for the paths that only ever hold a pasted key (OpenConnector). */
  const keyOf = (id: string): string | undefined => {
    const t = tokens[id];
    return typeof t === "string" ? t : t?.access;
  };
  const refreshing = new Map<string, Promise<string | undefined>>();
  /** The bearer for a link: an OAuth token is refreshed a minute before it runs out (or when forced). */
  async function bearer(id: string, force = false): Promise<string | undefined> {
    const t = tokens[id];
    if (!t || typeof t === "string") return t;
    if (!force && !stale(t, now())) return t.access;
    if (!refreshing.has(id))
      refreshing.set(
        id,
        (async () => {
          const r = await refreshToken(t, oauthFetch, now());
          if (r.ok) {
            tokens = { ...tokens, [id]: r.token };
            save();
            return r.token.access;
          }
          if (r.gone) (health.set(id, { state: "unauthorized", at: now() }), changed()); // D199: the home's 打电话 says sign in again
          return r.gone ? undefined : t.access;
        })().finally(() => refreshing.delete(id)),
      );
    return refreshing.get(id);
  }
  const health = new Map<string, { state: ConnectionView["state"]; at: number }>();
  const toolCache = new Map<string, { tools: LinkTool[]; at: number; readOnly?: boolean }>();
  const opCache = new Map<string, "read" | "write">(); // `${id} ${action}`
  const factsCache = new Map<string, { f: WriteFacts; at: number }>(); // D774 (#353): `${id} ${action}`
  const named = new Map<string, string>(); // D1301: `${id} ${thing's id}` → what a look said it is called
  const learn = (id: string, data: unknown) => {
    for (const [k, v] of namesById(data)) {
      named.delete(`${id} ${k}`);
      named.set(`${id} ${k}`, v);
    }
    for (const k of named.keys()) {
      if (named.size <= 5000) break;
      named.delete(k);
    }
  };
  const grants = new Map<string, Set<string>>(); // taskId -> connection ids
  const listeners = new Set<() => void>();
  const removed = new Set<(id: string) => void>();
  const changed = () => listeners.forEach((f) => f());
  const save = () => {
    writePrivate(listPath, { connections: records });
    writePrivate(tokPath, tokens);
  };

  const find = (key: string) => records.find((r) => r.id === key) ?? records.find((r) => r.name.toLowerCase() === key.trim().toLowerCase());
  // D1134: what a task was shared stands through a restart: the Log's own grant lines, read once per task.
  const grantsOf = (taskId: string): Set<string> => {
    let g = grants.get(taskId);
    if (!g) {
      g = new Set(opts.log.read({ stream: `task:${taskId}`, kinds: ["connection_call"], limit: 5000 }).map((e) => e.body as Bodies["connection_call"]).filter((b) => b.action === "grant" && b.state === "done").map((b) => b.connectionId));
      grants.set(taskId, g);
    }
    return g;
  };
  const allowedFor = (who: ConnectionCaller, r: Record_) => who.role === "partner" || who.role === "watch" || grantsOf(who.taskId).has(r.id);
  // D166: the accounts behind a service, as its source last listed them (oo's connections; an
  // OpenConnector's /v1/apps labels).
  const accountsOf = (r: Record_, service: string): { name: string; label: string; default: boolean }[] => {
    if (r.source === "oo") return ooLink?.cached()?.find((s) => s.service === service)?.connections ?? [];
    return (appsCache.get(r.id)?.find((a) => a.service === service)?.accounts ?? []).map((l, i) => ({ name: l, label: l, default: i === 0 }));
  };
  const isExcluded = (r: Record_, service: string, account?: string): boolean => {
    const ex = r.excluded ?? [];
    if (!ex.length) return false;
    if (ex.includes(service)) return true;
    const accts = accountsOf(r, service);
    const want = account?.trim().toLowerCase();
    const hit = want ? accts.find((c) => c.name.toLowerCase() === want || c.label.toLowerCase() === want) : accts.find((c) => c.default);
    const keys = hit ? [hit.name, hit.label] : want ? [want] : [];
    return keys.some((k) => ex.some((e) => e.toLowerCase() === `${service}:${k}`.toLowerCase()));
  };

  async function withLink<T>(r: Record_, fn: (l: Link) => Promise<T>): Promise<T> {
    let link: Link | undefined;
    try {
      if (r.source === "oo") {
        if (!ooLink) throw new LinkError("unreachable", "oo is not installed on this computer");
        link = await ooLink(r.url);
      } else {
        // D193: an OAuth token refused mid-life (at connect or on the call): refresh once, try again.
        const once = async () => {
          link = await linker(r.url, await bearer(r.id));
          return fn(link);
        };
        const oauth = typeof tokens[r.id] === "object";
        let got: T;
        try {
          got = await once();
        } catch (err) {
          if (!oauth || linkErrorOf(err).reason !== "unauthorized") throw err;
          await link?.close();
          link = undefined;
          await bearer(r.id, true);
          got = await once();
        }
        health.set(r.id, { state: "ok", at: now() });
        return got;
      }
      const out = await fn(link);
      health.set(r.id, { state: "ok", at: now() });
      return out;
    } catch (err) {
      const e = linkErrorOf(err);
      health.set(r.id, { state: e.reason === "unauthorized" ? "unauthorized" : e.reason === "unreachable" || e.reason === "blocked" ? "unreachable" : "unknown", at: now() });
      throw e;
    } finally {
      await link?.close();
    }
  }

  /**
   * D991 (phase 2b): new items from a plugin's own server, through its `events_read` tool
   * (a read: `{ trigger, config, checkpoint }` in, `{ items: [{ id, text }], checkpoint }` out). The
   * server's notice only says something is new; what is new is always read here, through the broker.
   */
  async function readLocalEvents(r: Record_, trigger: string, config: unknown, checkpoint: unknown): Promise<TriggerRead> {
    try {
      const ts = await tools(r);
      const t = ts.find((x) => x.name === EVENTS_TOOL);
      if (!t || t.annotations?.readOnlyHint !== true) return { ok: false, error: `${r.name} has no events to watch` };
      const res = await withLink(r, (l) => l.call(EVENTS_TOOL, { trigger, config: config ?? {}, checkpoint: checkpoint ?? null }));
      if (res.isError) return { ok: false, error: `${r.name}: ${clip(typeof res.data === "string" ? res.data : JSON.stringify(res.data), SUMMARY_MAX)}` };
      const j = (res.data && typeof res.data === "object" ? res.data : {}) as { items?: unknown[]; checkpoint?: unknown };
      const items = (Array.isArray(j.items) ? j.items : []).map((x, i) => ({ id: String((x as { id?: unknown })?.id ?? i), text: itemText(x) }));
      return { ok: true, items, checkpoint: j.checkpoint ?? checkpoint ?? null };
    } catch (e) {
      return { ok: false, error: `${r.name} didn't answer (${(e as Error).message})` };
    }
  }

  async function tools(r: Record_): Promise<LinkTool[]> {
    const c = toolCache.get(r.id);
    if (c && now() - c.at < RECHECK_MS) return c.tools;
    const got = await withLink(r, async (l) => ({ tools: await l.tools(), readOnly: l.readOnly === true }));
    toolCache.set(r.id, { ...got, at: now() });
    return got.tools;
  }
  /** D834: the action this service declares to edit what it just sent, if any (asked once, cached). */
  const editCache = new Map<string, { at: number; edit?: string }>();
  async function declaredEdit(r: Record_, action: string): Promise<string | undefined> {
    if (!tokensOf(action).some((x) => SEND_VERBS.has(x))) return;
    const ck = `${r.id} ${action}`;
    const hit = editCache.get(ck);
    if (hit && now() - hit.at < RECHECK_MS) return hit.edit;
    let edit: string | undefined;
    if (r.source === "oo") {
      // oo's catalog is searched for this one service, never every service's whole list.
      edit = await withLink(r, async (l) => editActionOf((await l.search?.("edit update", action.split(".")[0])) ?? [], action)).catch(() => undefined);
    } else {
      // A plain MCP server's tools are its whole catalog, already read when the connection was added.
      const ts = toolCache.get(r.id)?.tools;
      edit = ts ? editActionOf(ts, action) : undefined;
    }
    editCache.set(ck, { at: now(), ...(edit ? { edit } : {}) });
    return edit;
  }
  /** D828 (#422): whether the server declared this connection read-only when it was last asked. */
  const readOnlyServer = (r: Record_) => r.source === "mcp" && toolCache.get(r.id)?.readOnly === true;

  const isOC = (r: Record_) => r.source === "oomol" || r.source === "self";
  /**
   * Whether to use the connection as a catalog (search, guide, execute). One whose tools no longer
   * read as a catalog is used as a plain MCP server instead: its own tools, a write unless marked
   * read-only, so a change on their side costs a Go, never a silent write or a dead connection.
   */
  async function speaksCatalog(r: Record_): Promise<boolean> {
    if (!isOC(r)) return false;
    try {
      return ocDialect(await tools(r)) !== undefined;
    } catch {
      return true; // can't list now: the catalog path reports the link error as before
    }
  }
  /** The connection's catalog tools, read from what it lists now (toolCache rechecks it). */
  const dialect = async (r: Record_): Promise<OcDialect> => {
    const d = ocDialect(await tools(r));
    if (!d) throw new LinkError("not_mcp", `${r.name} no longer lists a search, guide and execute tool`);
    return d;
  };
  /**
   * The OpenConnector app id behind an account label (its email, alias or name), for v2's appId,
   * of the action's own service: one address is often both a Gmail and a Google Calendar app, and
   * the other's id is refused ("app service does not match requested service", hel 2026-11-12).
   */
  async function appIdOf(r: Record_, account: string, service: string | undefined): Promise<string | undefined> {
    try {
      const res = await fetcher(`${apiBase(r.url)}/v1/apps?status=active`, {
        headers: { accept: "application/json", ...(keyOf(r.id) ? { authorization: `Bearer ${keyOf(r.id)}` } : {}) },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return;
      const rows = ((await res.json()) as { data?: Record<string, unknown>[] })?.data ?? [];
      const want = account.trim().toLowerCase();
      const hit = rows.find((o) => (!service || o.service === service) && [o.accountLabel, o.alias, o.displayName, o.connectionName].some((v) => typeof v === "string" && v.trim().toLowerCase() === want));
      return typeof hit?.id === "string" ? hit.id : undefined;
    } catch {
      return;
    }
  }
  /** D1301: the account a write goes to now, looked up fresh (see ConnectionsApi.accountNow). */
  async function accountNow(r: Record_, action: string, account?: string, fresh = true): Promise<{ who: string; pin?: string } | undefined> {
    const service = /^([a-z0-9_-]+)\./i.exec(action)?.[1];
    const want = account?.trim().toLowerCase();
    try {
      if (r.source === "oo") {
        const c = (await ooLink?.services(fresh))?.find((s) => s.service === service)?.connections.find((x) => (want ? x.name.toLowerCase() === want || x.label.toLowerCase() === want : x.default));
        return c ? { who: whoWord(r.id, service, c.name, c.label), pin: c.name } : undefined;
      }
      if (!(await speaksCatalog(r))) return account ? undefined : { who: whoWord(r.id, r.signedAt ?? r.addedAt) };
      const d = await dialect(r);
      const res = await fetcher(`${apiBase(r.url)}/v1/apps?status=active`, {
        headers: { accept: "application/json", ...(keyOf(r.id) ? { authorization: `Bearer ${keyOf(r.id)}` } : {}) },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return;
      const rows = (((await res.json()) as { data?: Record<string, unknown>[] })?.data ?? []).filter((o) => o.service === service && typeof o.id === "string" && o.id);
      const marked = rows.filter((o) => o.isDefault === true);
      const fits = want ? rows.filter((o) => [o.accountLabel, o.alias, o.displayName, o.connectionName, o.id].some((v) => typeof v === "string" && v.trim().toLowerCase() === want)) : marked.length ? marked : rows;
      if (fits.length !== 1) return; // none, or nobody can say which
      const app = fits[0]!;
      const pin = d.account === "appId" ? app.id : d.account ? app[d.account] : undefined;
      if (typeof pin !== "string" && (d.account || rows.length > 1)) return;
      return { who: whoWord(r.id, service, String(app.id), ...[app.accountLabel, app.alias, app.displayName, app.connectionName].map((v) => (typeof v === "string" ? v : ""))), ...(typeof pin === "string" ? { pin } : {}) };
    } catch {
      return;
    }
  }
  const opOf = (t?: LinkTool) => opFor(t);

  async function classify(key: string, action: string): Promise<"read" | "write"> {
    const c = await lookUp(key, action);
    return "op" in c ? c.op : "write";
  }

  /**
   * Read or write, or `missing`: a catalog that can't describe the action (OOMOL answers 404 for
   * one it doesn't have, e.g. slack.list_mentions) has nothing to run. That is not a write: a read
   * of it fails as "no such action" (the watcher then tries its next one), never "a write outside
   * the Go path" (hel 2026-11-12). Missing is not remembered; staging still treats it as a write.
   */
  async function lookUp(key: string, action: string): Promise<{ op: "read" | "write" } | { missing: string }> {
    const r = find(key);
    if (!r) return { op: "write" };
    // oo says nothing about read or write: the action's name decides, conservatively (D122).
    if (r.source === "oo") return { op: ooOp(action) };
    const ck = `${r.id} ${action}`;
    const hit = opCache.get(ck);
    if (hit) return { op: hit };
    let op: "read" | "write" = "write";
    try {
      if (await speaksCatalog(r)) {
        const d = await dialect(r);
        const g = await withLink(r, (l) => l.call(d.guide, { actionId: action }));
        if (failed(g)) return { missing: errorText(g) };
        // D828 (#422): a catalog's "read" whose name starts with a changing verb is a write (twitter.hide_replies).
        op = ocOperation(g.data) === "read" && !changesByName(action) ? "read" : "write";
      } else {
        const t = (await tools(r)).find((x) => x.name === action);
        op = opFor(t, readOnlyServer(r));
      }
    } catch {
      return { op: "write" }; // can't tell: treat as a write, and don't remember it
    }
    opCache.set(ck, op);
    return { op };
  }

  const record = (body: Omit<Bodies["connection_call"], "callId"> & { callId?: string }, watch = false, stream?: string) => {
    const b: Bodies["connection_call"] = { callId: body.callId ?? `cc_${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`, ...body };
    // D657: a write staged in another partner's conversation is recorded in that same
    // conversation (its persona too), not in the default's because a background path recorded it.
    const owner = stream ? partnerOfStream(stream) : undefined;
    // D165: Ducter's own looks go to the "watch" stream: 看了哪些 reads them, nothing else sees them.
    opts.log.append({ stream: stream ?? (watch ? "watch" : b.taskId ? `task:${b.taskId}` : "channel"), origin: watch ? "system" : b.taskId ? "task" : "partner", kind: "connection_call", body: b, ...(owner && owner !== "default" ? { persona: owner } : {}) });
    return b.callId;
  };

  /**
   * D832 (research/271 §4.1): a send in the person's own words, its Undo window over: run once
   * (never retried), recorded done or failed under the same callId, in the conversation it began in.
   */
  async function finishWords(callId: string): Promise<void> {
    const w = wordsWaiting.get(callId);
    if (!w) return;
    wordsWaiting.delete(callId);
    const r = find(w.base.connectionId);
    if (!r) {
      record({ ...w.base, callId, state: "failed", error: "connection removed" }, false, w.stream);
      return;
    }
    const staged = (w.base.input ?? {}) as { input?: unknown; account?: string };
    try {
      const res = await execute(r, w.base.action, staged.input, staged.account);
      if (failed(res)) {
        record({ ...w.base, callId, state: "failed", error: errorText(res) }, false, w.stream);
        return;
      }
      const edit = await declaredEdit(r, w.base.action);
      record({ ...w.base, callId, state: "done", summary: summarize(res.data), ...(edit ? { edit } : {}) }, false, w.stream);
    } catch (e) {
      // Not retried: a send whose answer was lost may have happened (research/34, G-safety).
      record({ ...w.base, callId, state: "failed", error: (e as LinkError).reason ?? "unreachable" }, false, w.stream);
    }
  }

  /** D1134: the files a write names, each one held here; or why it can't go. */
  function filesOf(input: unknown): { ok: true; media: MediaRef[] } | { ok: false; error: string } {
    const media: MediaRef[] = [];
    // The card must show every file that goes, so its content is never typed in.
    const typed = handFilled(input);
    if (typed) return { ok: false, error: `${typed} is for a file's content, and only Ducter puts that in: write ${FILE_REF}<which file> there` };
    for (const s of fileSpots(input)) {
      if (wantsUrl(s.key)) return { ok: false, error: `${s.key} takes an address on the web, and Ducter puts no file online. Use the action's own field for a file's content (base64), or another action that has one` };
      const m = opts.files?.get(s.ref);
      if (!m) return { ok: false, error: `no file ${clip(s.ref, 80)} here` };
      if (!media.some((x) => x.id === m.id)) media.push(m);
    }
    if (media.reduce((n, m) => n + m.bytes, 0) > FILES_MAX) return { ok: false, error: `the files are over ${FILES_MAX / 1024 / 1024} MB together, more than a message carries` };
    return { ok: true, media };
  }

  /** pinned (D1301): `account` is accountNow's `pin`, passed on as it is. */
  async function execute(r: Record_, action: string, input: unknown, account?: string, pinned = false): Promise<LinkResult> {
    if (fileSpots(input).length) {
      const f = filesOf(input);
      if (!f.ok) return { isError: true, data: { error: { code: "file", message: `${f.error}. Nothing was sent.` } } };
      const bytes = new Map<string, string>();
      for (const m of f.media) {
        const p = opts.files!.path(m.id);
        if (!p || !existsSync(p)) return { isError: true, data: { error: { code: "file", message: `${m.name ?? "a file"} is no longer here. Nothing was sent.` } } };
        bytes.set(m.id, readFileSync(p).toString("base64"));
      }
      input = mapFiles(input, (s) => bytes.get(s.ref));
    }
    const args = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
    if (await speaksCatalog(r)) {
      const d = await dialect(r);
      let pick: Record<string, string> = {};
      if (account && pinned && d.account) pick = { [d.account]: account };
      else if (account && d.account === "appId") {
        // An app id when the label (email, alias or name) is one it knows; else the label as alias.
        const id = await appIdOf(r, account, /^([a-z0-9_-]+)\./i.exec(action)?.[1]);
        pick = id ? { appId: id } : { alias: account };
      } else if (account && d.account) pick = { [d.account]: account };
      return withLink(r, (l) => l.call(d.exec, { actionId: action, input: args, ...pick }));
    }
    // oo: the account (one of the service's connection names) rides as `connection`.
    if (r.source === "oo") return withLink(r, (l) => l.call(action, account ? { ...args, connection: account } : args, { pin: pinned }));
    return withLink(r, (l) => l.call(action, args));
  }

  /** Saves a connection that answered its tool list (a pasted key, none, or a finished sign-in). */
  async function saveNew(url: string, ts: LinkTool[], token: string | OAuthToken | undefined, input: { name?: string; via?: "manual" | "oo" | "plugin"; plugin?: string }, readOnly?: boolean): Promise<{ ok: true; id: string; apps?: OoApp[] }> {
    const oc = isOpenConnector(ts);
    // OOMOL Hosted is OOMOL's by its address, whatever its tool list looks like (research/44).
    const source: ConnectionSource = url === OOMOL_HOSTED_MCP || (oc && isOomol(url)) ? "oomol" : oc ? "self" : "mcp";
    const known = knownName?.(ts);
    const name = (input.name?.trim() || (source === "oomol" ? "OOMOL" : oc ? "OpenConnector" : known ?? new URL(url).hostname)).slice(0, 40);
    // What it can read now: the accounts connected there (OpenConnector's /v1/apps).
    const apps = source === "mcp" ? undefined : await appsAt(url, typeof token === "string" ? token : undefined);
    const id = `conn_${crypto.randomUUID().replaceAll("-", "").slice(0, 8)}`;
    records = [...records, { id, name: records.some((r) => r.name === name) ? `${name} ${records.length + 1}` : name, url, source, addedAt: new Date(now()).toISOString(), via: input.via ?? "manual", ...(input.plugin ? { plugin: input.plugin } : {}) }];
    if (token) tokens = { ...tokens, [id]: token };
    save();
    health.set(id, { state: "ok", at: now() });
    toolCache.set(id, { tools: ts, at: now(), ...(readOnly ? { readOnly: true } : {}) });
    if (apps) appsCache.set(id, apps);
    changed();
    return { ok: true, id, ...(apps ? { apps } : {}) };
  }

  // ---------- D193: the sign-in, one at a time: by device code (RFC 8628), or in the browser (D955) ----------
  type SignInInput = { name?: string; via?: "manual" | "oo" | "plugin"; plugin?: string; reconnect?: string; callbackBase?: string };
  type SignInState = { view: SignInView; server: OAuthServer; start?: DeviceStart; browser?: BrowserStart; timer?: ReturnType<typeof setTimeout>; input: SignInInput };
  let signIn: SignInState | undefined;
  const signInListeners = new Set<(v: SignInView) => void>();
  const emitSignIn = (v: SignInView) => {
    for (const f of signInListeners) f(v);
  };
  const msPerSec = opts.signInMsPerSec ?? 1000;
  const shortName = (s: OAuthServer, url: string) => (s.name ? s.name.split(/\s+/)[0]! : new URL(url).hostname.replace(/^(api|mcp)\./, "").split(".")[0]!).replace(/^./, (c) => c.toUpperCase());
  /** Signed in (either way): the token for a reconnect, or a new connection once its tools answer. */
  async function signedIn(cur: SignInState, url: string, token: OAuthToken): Promise<SignInView> {
    const input = cur.input;
    if (input.reconnect) {
      if (!records.some((x) => x.id === input.reconnect)) return { ...cur.view, state: "failed" };
      tokens = { ...tokens, [input.reconnect]: token };
      records = records.map((x) => (x.id === input.reconnect ? { ...x, signedAt: new Date(now()).toISOString() } : x));
      save();
      health.set(input.reconnect, { state: "ok", at: now() });
      toolCache.delete(input.reconnect);
      changed();
      return { ...cur.view, state: "done", id: input.reconnect };
    }
    // Signed in: the server must now answer its tool list with the token, like any add.
    let link: Link | undefined;
    try {
      link = await linker(url, token.access);
      const ts = await link.tools();
      const ro = link.readOnly === true;
      await link.close();
      link = undefined;
      if (records.some((x) => x.url === url)) return { ...cur.view, state: "failed" };
      // A browser sign-in keeps the name its card showed (the server's own resource_name), not the bare host.
      const saved = await saveNew(url, ts, token, { name: input.name ?? (cur.browser ? cur.view.name : undefined), via: input.via, plugin: input.plugin }, ro);
      return { ...cur.view, state: "done", id: saved.id };
    } catch {
      await link?.close();
      return { ...cur.view, state: "failed" };
    }
  }
  /**
   * Starts a sign-in. Device code when the server has it (the person may approve on their phone);
   * else in the browser, when the client said the address it reached Ducter at (`callbackBase`):
   * the server's page sends the person back there, to `/oauth/callback`.
   */
  async function beginSignIn(url: string, server: OAuthServer, input: SignInInput): Promise<boolean> {
    if (signIn?.timer) clearTimeout(signIn.timer);
    signIn = undefined;
    const name = input.name?.trim() || shortName(server, url);
    if (!server.deviceEndpoint) {
      if (!server.authorizationEndpoint || !input.callbackBase) return false;
      const redirect = `${input.callbackBase.replace(/\/+$/, "")}${OAUTH_CALLBACK_PATH}`;
      const b = await startBrowser(server, opts.clientName ?? "Ducter", redirect, oauthFetch, now());
      if ("error" in b) {
        console.warn(`[connections] sign-in ${originOf(url)}: ${b.error}`);
        return false;
      }
      const view: SignInView = { url, name, kind: "browser", state: "waiting", verifyUrl: b.authorizeUrl, expiresAt: new Date(b.expiresAt).toISOString(), ...(input.reconnect ? { reconnect: true, id: input.reconnect } : {}) };
      const cur: SignInState = { view, server, browser: b, input };
      signIn = cur;
      // Not finished in time: the state stops counting, and the card says so.
      cur.timer = setTimeout(() => {
        if (signIn !== cur) return;
        signIn = undefined;
        emitSignIn({ ...cur.view, state: "expired" });
      }, b.expiresAt - now());
      emitSignIn(view);
      return true;
    }
    const start = await startDevice(server, opts.clientName ?? "Ducter", oauthFetch, now());
    if ("error" in start) return false;
    const view: SignInView = {
      url,
      name,
      kind: "device",
      state: "waiting",
      userCode: start.userCode,
      verifyUrl: start.verifyUrl,
      ...(start.verifyUrlComplete ? { verifyUrlComplete: start.verifyUrlComplete } : {}),
      expiresAt: new Date(start.expiresAt).toISOString(),
      ...(input.reconnect ? { reconnect: true, id: input.reconnect } : {}),
      qr: qrRows(start.verifyUrlComplete ?? start.verifyUrl),
    };
    signIn = { view, server, start, input };
    emitSignIn(view);
    const cur = signIn;
    const tick = async (interval: number) => {
      if (signIn !== cur || !cur.start) return;
      const r = await pollDevice(server, cur.start, oauthFetch, now());
      if (signIn !== cur) return;
      if (r.state === "pending") {
        cur.start = { ...cur.start, interval: r.interval };
        cur.timer = setTimeout(() => void tick(r.interval), r.interval * msPerSec);
        return;
      }
      signIn = undefined;
      if (r.state !== "done") return emitSignIn({ ...cur.view, state: r.state });
      emitSignIn(await signedIn(cur, url, r.token));
    };
    cur.timer = setTimeout(() => void tick(start.interval), start.interval * msPerSec);
    return true;
  }

  const err = (error: string, op?: "read" | "write"): ConnectionOutcome => ({ ok: false, error, ...(op ? { op } : {}) });
  let reserved: (id: string, action: string) => string | undefined = () => undefined;
  const NOT_FOUND = "No such connection. Call connections_list for the user's connections.";

  const api: ConnectionsStore = {
    list(who) {
      return records
        .filter((r) => who.role === "partner" || allowedFor(who, r))
        .map((r): ConnectionInfo => {
          const svcs = r.source === "oo" ? ooLink?.cached() : undefined;
          return {
            id: r.id,
            name: r.name,
            source: r.source,
            ...(svcs ? { services: svcs.map((s) => ({ service: s.service, accounts: s.connections.map((c) => ({ name: c.name, label: c.label, default: c.default })) })) } : {}),
            ...(who.role === "task" ? { granted: true } : {}),
          };
        });
    },

    async search(who, query, o = {}) {
      const pool = o.connection ? [find(o.connection)].filter(Boolean) as Record_[] : records;
      const usable = pool.filter((r) => allowedFor(who, r));
      if (!usable.length) {
        if (o.connection) return err(NOT_FOUND);
        // A task sees only what the partner shared: say so, not "none yet" (the user may have some).
        if (who.role === "task" && records.length) return err("No account was shared with this task. Don't look elsewhere (no CLI, no skill): report what you need and the partner can share one (connection_share).");
        return err("No connections yet. The user can add their accounts on the Partner page (Accounts it can read; one tap with oo).");
      }
      const out: unknown[] = [];
      for (const r of usable) {
        try {
          if (await speaksCatalog(r)) {
            const d = await dialect(r);
            // A catalog searches every service it knows; only the ones with an account here can run.
            // Ask wide (20 is OOMOL's ceiling), keep what can run, and when that leaves nothing, ask each
            // connected service.
            const look = (service?: string, limit = 20) => withLink(r, (l) => l.call(d.search, { [d.query]: query, ...(service ? { service } : {}), limit }));
            const res = await look(o.service);
            if (failed(res)) {
              out.push({ connection: r.name, kind: "openconnector", actions: [], error: errorText(res) });
              continue;
            }
            if (!appsCache.has(r.id)) {
              const apps = await appsAt(r.url, keyOf(r.id));
              if (apps) appsCache.set(r.id, apps);
            }
            const connected = (appsCache.get(r.id) ?? []).map((a) => a.service);
            let items = usableActions(listOf(res.data), connected);
            // Nothing from an account the user has (only no-auth services, or nothing): ask each
            // connected service too, and put its actions first.
            const svcOf = (x: Record<string, unknown>) => String(x.service ?? String(x.actionId ?? x.id ?? "").split(".")[0]);
            if (!o.service && connected.length && !items.some((x) => connected.includes(svcOf(x)))) {
              const per = await Promise.all(connected.map((svc) => look(svc, 6).then((x) => (failed(x) ? [] : usableActions(listOf(x.data), connected))).catch(() => [])));
              items = [...per.flat(), ...items];
            }
            items = items.slice(0, 12);
            out.push({
              connection: r.name,
              kind: "openconnector",
              actions: items,
              ...(items.length ? {} : { note: connected.length ? `No action for that in the accounts connected here (${connected.join(", ")}).` : "No account is connected here yet." }),
            });
          } else if (r.source === "oo") {
            // oo's own search (it understands "unread mail from this week"), only the services
            // with an account in oo; then the known catalog by name, so it never comes back empty.
            const hits = await withLink(r, async (l) => {
              const found = l.search ? await l.search(query, o.service) : [];
              if (found.length) return found;
              const words = query.toLowerCase().split(/\s+/).filter(Boolean);
              const all = (await l.tools()).filter((t) => !o.service || t.name.startsWith(`${o.service}.`));
              const named = all.filter((t) => words.some((w) => `${t.name} ${t.description ?? ""}`.toLowerCase().includes(w)));
              return named.length ? named : all;
            });
            out.push({ connection: r.name, kind: "oo", actions: hits.slice(0, 12).map((t) => ({ id: t.name, description: clip(t.description ?? "", 300), op: opOf(t) })) });
          } else {
            const words = query.toLowerCase().split(/\s+/).filter(Boolean);
            // A plain MCP server's tools are named and described in its own words; the query is
            // the partner's (often the person's language). Matches come first, then the rest,
            // with a note, so a query that half-fits or fits nothing never reads as "no actions
            // here" when the actions are right there (D843: a to-do ask in Chinese matched one
            // of ten tools and add_task vanished).
            const all = await tools(r);
            const matched = (t: { name: string; description?: string }) => !words.length || words.some((w) => `${t.name} ${t.description ?? ""}`.toLowerCase().includes(w));
            const hits = all.filter(matched);
            const rest = all.filter((t) => !matched(t));
            const shown = [...hits, ...rest].slice(0, 12);
            out.push({
              connection: r.name,
              kind: "mcp",
              tools: shown.map((t) => ({ id: t.name, description: clip(t.description ?? "", 300), op: opFor(t, readOnlyServer(r)), ...(noInput(t) ? { input: "none" } : {}) })),
              ...(hits.length && hits.length < all.length
                ? { note: `${hits.length} of ${all.length} actions matched those words; the rest of the connection's actions follow.` }
                : !hits.length
                  ? { note: `No action's name or description matches those words; all ${all.length} of the connection's actions follow.` }
                  : {}),
            });
          }
        } catch (e) {
          out.push({ connection: r.name, error: `can't reach it right now (${(e as LinkError).reason})` });
        }
      }
      record({ connectionId: usable.length === 1 ? usable[0].id : "*", connection: usable.length === 1 ? usable[0].name : "all", action: "search", op: "read", state: "done", summary: clip(`search: ${query}`, SUMMARY_MAX), ...(who.role === "task" ? { taskId: who.taskId } : {}) });
      return { ok: true, op: "read", result: forModel(out) };
    },

    async guide(who, key, action) {
      const r = find(key);
      if (!r || !allowedFor(who, r)) return err(NOT_FOUND);
      try {
        if (await speaksCatalog(r)) {
          const g = await withLink(r, async (l) => l.call((await dialect(r)).guide, { actionId: action }));
          if (failed(g)) return err(errorText(g));
          const op = await classify(r.id, action);
          const md = (g.data as { data?: { markdown?: string } })?.data?.markdown;
          return { ok: true, op, result: { op, guide: md ? clip(md, RESULT_MAX) : forModel(g.data) } };
        }
        if (r.source === "oo") {
          const t = await withLink(r, async (l) => (await l.describe?.(action)) ?? (await l.tools()).find((x) => x.name === action));
          if (!t) return err(`No action ${action} in the accounts oo has. connection_search finds them.`);
          const op = ooOp(action);
          return { ok: true, op, result: { op, description: t.description, inputSchema: t.inputSchema } };
        }
        const t = (await tools(r)).find((x) => x.name === action);
        if (!t) return err(`No tool ${action} on ${r.name}.`);
        const op = opOf(t);
        return { ok: true, op, result: { op, description: t.description, inputSchema: t.inputSchema, ...(noInput(t) ? { input: "none: the schema declares no fields; nothing else is needed" } : {}) } };
      } catch (e) {
        return err(`${r.name} can't be reached right now (${(e as LinkError).reason}).`);
      }
    },

    classify,

    // A write whose input the action's own schema already rules out never reaches a card: the
    // person's Go would be spent on a call that can only fail, and the corrected retry is one
    // more card for the same thing. A plain MCP server and oo give each action's schema; a catalog's
    // guide is prose, so that passes. Can't tell = no objection.
    async inputProblem(key, action, input) {
      const r = find(key);
      if (!r) return;
      try {
        const oo = r.source === "oo";
        if (!oo && (await speaksCatalog(r))) return;
        const t = oo ? await withLink(r, async (l) => l.describe?.(action)) : (await tools(r)).find((x) => x.name === action);
        if (!t?.inputSchema) return;
        const problems = inputProblems(t.inputSchema, input);
        if (!problems.length) return;
        return `${action} on ${r.name} can't take this input: ${problems.join("; ")}. Nothing was put on a card and the user has seen nothing. Fix the input from the action's own guide below and call again once.\nGuide: ${clip(t.description ?? "", 2000)}\nInput schema: ${clip(JSON.stringify(t.inputSchema), 4000)}`;
      } catch {
        return;
      }
    },

    async read(who, key, action, input, account) {
      const r = find(key);
      if (!r || !allowedFor(who, r)) return err(NOT_FOUND);
      // D1134: a look never carries a file of the person's out.
      if (fileSpots(input).length) return err("A read can't carry a file out.");
      const base = { connectionId: r.id, connection: r.name, action, ...(who.role === "task" ? { taskId: who.taskId } : {}) };
      const w = who.role === "watch";
      if (!policyAllows(r.policy, action)) {
        record({ ...base, op: "read", state: "denied" }, w);
        return err(`The user's rules for ${r.name} don't allow ${action}.`);
      }
      const why = reserved(r.id, action);
      if (why) {
        record({ ...base, op: "read", state: "denied", error: "reserved" }, w);
        return err(why);
      }
      const service = /^([a-z0-9_-]+)\./i.exec(action)?.[1];
      if (service && isExcluded(r, service, account)) {
        record({ ...base, op: "read", state: "denied", error: "excluded" }, w);
        return err(`The user asked Ducter not to read this ${service} account (不让 Ducter 看这个). Don't read it another way.`);
      }
      const looked = await lookUp(r.id, action);
      if ("missing" in looked) {
        const gone = /not.?found|404|unknown|no such|does not exist|doesn't exist/i.test(looked.missing);
        record({ ...base, op: "read", state: "failed", error: gone ? `no such action (${looked.missing})` : looked.missing }, w);
        return err(gone ? `No action ${action} on ${r.name}. connection_search finds the ones it has.` : `${r.name} couldn't describe ${action} (${looked.missing}); nothing ran.`);
      }
      const op = looked.op;
      if (op === "write") {
        record({ ...base, op, state: "denied", error: "a write outside the Go path" }, w);
        return err(who.role !== "partner" ? "This changes something outside: call connection_ask with it. The user sees what will go out on a card, and on their Go Ducter does it." : "This changes something outside: ask the user first (connection_call with question and goLabel).", "write");
      }
      try {
        const res = await execute(r, action, input, account);
        if (failed(res)) {
          record({ ...base, op, state: "failed", error: errorText(res) }, w);
          return err(errorText(res), op);
        }
        // D1301: names only (titles, ids, dates), measured here: how the next write finds its place.
        const names = !w && looksUp(action) && namesOnly(payloadOf(res.data));
        const acct = names ? await accountNow(r, action, account, false) : undefined;
        if (names) learn(r.id, payloadOf(res.data));
        record({ ...base, op, state: "done", summary: summarize(res.data), ...(names ? { names: true as const } : {}), ...(acct ? { who: acct.who } : {}) }, w);
        // The watchers parse the whole answer themselves (never kept); a model gets it clipped.
        const data = payloadOf(res.data);
        const look: WriteLook = { connectionId: r.id, ...(service ? { service: service.toLowerCase() } : {}), ...(acct ? { who: acct.who } : {}), ...(names ? { names: true as const } : {}) };
        const out: ConnectionOutcome = { ok: true, op, result: w ? data : forModel(data) };
        // Ducter's own to weigh: not listed, so nothing that hands the answer on to a model carries it.
        return w ? out : Object.defineProperty(out, "look", { value: look, enumerable: false });
      } catch (e) {
        record({ ...base, op, state: "failed", error: (e as LinkError).reason }, w);
        return err(`${r.name} can't be reached right now (${(e as LinkError).reason}).`, op);
      }
    },

    stage(key, action, input, decisionId, account, o) {
      const r = find(key);
      if (!r) return { ok: false, error: NOT_FOUND };
      if (!policyAllows(r.policy, action)) return { ok: false, error: `The user's rules for ${r.name} don't allow ${action}.` };
      const why = reserved(r.id, action);
      if (why) return { ok: false, error: why };
      const files = filesOf(input);
      if (!files.ok) return { ok: false, error: `${files.error}. Nothing was put on a card.` };
      // D659 (#257): the same write may not sit on two open cards. An earlier one is open
      // while it waits for Go or runs after Go; once it is done, failed or held it no longer
      // blocks a real retry. The Log only appends: the first `needs_go` line stays for good, so
      // "open" is read from what came after it (a later line of the same decision, or an answer
      // that was not Go and so runs nothing), never from that line alone.
      const keyOf = writeTarget(input, account);
      const past = opts.log.read({ kinds: ["connection_call", "decision_resolved"], limit: 5000 });
      const closed = new Set<string>();
      for (const e of past) {
        if (e.kind === "decision_resolved") {
          const d = e.body as Bodies["decision_resolved"];
          if (d.option !== "go") closed.add(d.decisionId);
        } else {
          const b = e.body as Bodies["connection_call"];
          if (b.decisionId && b.state !== "needs_go") closed.add(b.decisionId);
        }
      }
      const earlier = past
        .filter((e) => e.kind === "connection_call")
        .map((e) => e.body as Bodies["connection_call"])
        .reverse()
        .find((b) => b.staged && b.state === "needs_go" && !!b.decisionId && !closed.has(b.decisionId) && b.connectionId === r.id && b.action === action && writeTarget((b.input as { input?: unknown; account?: string } | undefined)?.input, (b.input as { account?: string } | undefined)?.account) === keyOf);
      if (earlier?.decisionId)
        return { ok: false, error: `An identical write is already on a card: ${action} on ${r.name} (decision ${earlier.decisionId}). Nothing has run; the user sees that card. End your turn and don't stage it again.` };
      const wake = o?.wake ?? "always";
      const callId = record({ connectionId: r.id, connection: r.name, action, op: "write", state: "needs_go", decisionId, input: account ? { input, account } : { input }, staged: true, wake, ...(o?.taskId ? { taskId: o.taskId } : {}), ...(o?.run !== undefined ? { run: o.run } : {}), ...(o?.more ? { goesOn: true as const } : {}) });
      return { ok: true, callId, write: { connection: r.name, action }, ...(files.media.length ? { media: files.media } : {}) };
    },

    async runApproved(decisionId) {
      // D312 + D657: a staged write is found by its decisionId wherever it was staged, and it
      // runs as that partner. Reading only the acting persona's channel found nothing when a Log
      // subscriber ran it: the acting persona is the default there, so another partner's card said
      // "Nothing is waiting on that decision." and the write never ran.
      const evs = opts.log.read({ kinds: ["connection_call", "decision_resolved"], limit: 5000 });
      const calls = evs.filter((e) => e.kind === "connection_call").map((e) => e.body as Bodies["connection_call"]);
      // D659 (#257): a call after the fact is a read-back, never a second run.
      const ran = [...calls].reverse().find((b) => b.decisionId === decisionId && ["done", "failed", "held"].includes(b.state));
      if (ran) {
        if (ran.state === "done") return { ok: true, op: "write", result: { recorded: true, ...(ran.summary ? { summary: ran.summary } : {}), ...(ran.link ? { link: ran.link } : {}) } };
        if (ran.state === "held") return err(ran.answer === "reply" ? "The user replied instead of Go; nothing was sent." : "The user said Hold; nothing was sent.", "write");
        return err(ran.error ?? "It failed; nothing was sent.", "write");
      }
      const staged = [...calls].reverse().find((b) => b.decisionId === decisionId && b.state === "needs_go");
      if (!staged) return err("Nothing is waiting on that decision.");
      // The done/failed/held line goes back to the conversation it was staged in, not the caller's.
      const stagedEv = evs.find((e) => e.kind === "connection_call" && (e.body as Bodies["connection_call"]).callId === staged.callId)!;
      const home = stagedEv.stream;
      const s = staged;
      const answer = evs.find((e) => e.kind === "decision_resolved" && (e.body as Bodies["decision_resolved"]).decisionId === decisionId)?.body as Bodies["decision_resolved"] | undefined;
      if (!answer) return err("The user hasn't answered yet. End your turn; the answer wakes you.", "write");
      if (running.has(decisionId)) return err("That one is already running; its outcome will wake you.", "write");
      const base = { callId: s.callId, connectionId: s.connectionId, connection: s.connection, action: s.action, op: "write" as const, decisionId, ...(s.taskId ? { taskId: s.taskId } : {}), ...(s.staged ? { staged: s.staged as true } : {}), ...(s.wake ? { wake: s.wake } : {}), ...(s.run !== undefined ? { run: s.run } : {}), ...(answer.option !== "go" ? { answer: answer.option } : s.goesOn || answer.always ? { goesOn: true as const } : {}) };
      if (answer.option !== "go") {
        record({ ...base, state: "held" }, false, home);
        return err(answer.option === "hold" ? "The user said Hold: it did not run." : "The user replied instead of Go: it did not run. Read their reply.", "write");
      }
      const r = find(s.connectionId);
      if (!r) {
        record({ ...base, state: "failed", error: "connection removed" }, false, home);
        return err("That connection was removed; nothing ran.", "write");
      }
      const staged_ = (s.input ?? {}) as { input?: unknown; account?: string };
      const reach = (await api.facts!(r.id, s.action))?.reach;
      running.add(decisionId);
      try {
        const res = await execute(r, s.action, staged_.input, staged_.account);
        // D1301: where more of these go without a card (this Go lets them, or some did already), it hands on what came of it and
        // none of the service's words, which would weigh on the next. Any other Go hands the answer on as it always did, as
        // words from outside (`says`).
        const more = "goesOn" in base || calls.some((b) => b.standing && b.connectionId === s.connectionId && b.action === s.action);
        const a = reach === "unsaid" && more ? writeAnswer(res.data, payloadOf(res.data), staged_.input, failed(res)) : undefined;
        if (a ? a.came === "failed" : failed(res)) {
          const error = errorText(a?.came === "failed" ? { ...res, data: a.said } : res);
          record({ ...base, state: "failed", error, ...(reach === "own" ? {} : { says: true }) }, false, home);
          return err(error, "write");
        }
        const came = a && a.came !== "failed" ? cameOf(a) : undefined;
        // D222: the page of what it made (an event in Google Calendar), for the card's own link.
        const page = (payloadOf(res.data) as { htmlLink?: unknown } | undefined)?.htmlLink;
        const link = typeof page === "string" && /^https:\/\/(www\.)?(calendar\.)?google\.com\//.test(page) ? page : undefined;
        // D701 (#292): the full result waits in memory for the partner's waking turn, never in the
        // Log (whose line keeps only the summary). Stored before the record so the wake can read it.
        // A done outcome wakes only under `always` (D659); the calendar's quiet done and a find's
        // own reply wake nobody, so their result is never kept.
        if (!came && (s.wake === undefined || s.wake === "always")) {
          pruneStagedResults();
          // Keeping the result for the wake must never turn a run that happened into a "failed":
          // if it can't be kept, the Log's summary still records the outcome.
          try {
            stagedResults.set(decisionId, { text: resultText(res.data), persona: stagedEv.persona, at: now() });
          } catch {
            /* the summary is the record; the wake will say only that */
          }
        }
        const edit = await declaredEdit(r, s.action);
        record({ ...base, state: "done", summary: came?.summary ?? summarize(res.data), ...(came?.unsure ? { unsure: true as const } : {}), ...(link ? { link } : {}), ...(edit ? { edit } : {}), ...(came || reach === "own" ? {} : { says: true }) }, false, home);
        return { ok: true, op: "write", result: came ? came.result : forModel(payloadOf(res.data)) };
      } catch (e) {
        // Not retried: a write whose answer was lost may have happened (research/34, G-safety).
        record({ ...base, state: "failed", error: (e as LinkError).reason, lost: true }, false, home);
        return err(`It may or may not have gone through: ${r.name} didn't answer (${(e as LinkError).reason}). Tell the user to check; don't run it again.`, "write");
      } finally {
        running.delete(decisionId);
      }
    },

    async facts(key, action, fresh) {
      const r = find(key);
      if (!r) return undefined;
      const ck = `${r.id} ${action}`;
      const hit = factsCache.get(ck);
      if (!fresh && hit && now() - hit.at < RECHECK_MS) return hit.f;
      if (fresh && r.source === "mcp") toolCache.delete(r.id);
      const base = { connectionId: r.id, connection: r.name, action };
      let f: WriteFacts;
      try {
        if (r.source === "oo") {
          // oo declares nothing about reach or harm (D122): its own schema is all there is to go by.
          const t = await withLink(r, async (l) => l.describe?.(action, fresh));
          f = writeFactsOf({ ...base, destructive: false, ...(t ? { description: t.description, schema: t.inputSchema } : {}) });
        } else if (await speaksCatalog(r)) {
          const d = await dialect(r);
          const g = await withLink(r, (l) => l.call(d.guide, { actionId: action }));
          if (failed(g)) return writeFactsOf({ ...base, destructive: true });
          // OpenConnector's operationType: read, write or destructive (design/connectors.md §18.1).
          // A reach is read only from MCP-style annotations on the guide, when it carries any.
          const ann = ((g.data as { action?: { annotations?: LinkTool["annotations"] }; data?: { capability?: { annotations?: LinkTool["annotations"] } } })?.action?.annotations ??
            (g.data as { data?: { capability?: { annotations?: LinkTool["annotations"] } } })?.data?.capability?.annotations) as LinkTool["annotations"] | undefined;
          const act = (g.data as { action?: { title?: unknown; displayName?: unknown }; data?: { capability?: { title?: unknown } } }) ?? {};
          const said = (g.data as { action?: { description?: unknown; inputSchema?: unknown } })?.action;
          const marked = ocOperation(g.data) === "destructive" || ann?.destructiveHint === true;
          const title = [act.action?.title, act.action?.displayName, act.data?.capability?.title].find((v): v is string => typeof v === "string" && !!v.trim());
          f = writeFactsOf({ ...base, destructive: marked, marked, ...(ann?.openWorldHint !== undefined ? { openWorld: ann.openWorldHint } : {}), ...(title ? { title } : {}), ...(typeof said?.description === "string" ? { description: said.description } : {}), schema: said?.inputSchema });
        } else {
          const ts = await tools(r);
          const t = ts.find((x) => x.name === action);
          const inv = typeof t?._meta?.inverse === "string" && ts.some((x) => x.name === t._meta!.inverse) ? (t._meta.inverse as string) : undefined;
          // MCP: destructiveHint defaults to true for a tool that isn't read-only.
          // The tool's own name for itself: annotations.title, else its title (MCP 2025-06).
          const title = [t?.annotations?.title, t?.title].find((v): v is string => typeof v === "string" && !!v.trim());
          f = writeFactsOf({ ...base, destructive: !t || t.annotations?.destructiveHint !== false, marked: !t || t.annotations?.destructiveHint === true, ...(t?.annotations?.openWorldHint !== undefined ? { openWorld: t.annotations.openWorldHint } : {}), ...(inv ? { inverse: inv } : {}), ...(title ? { title } : {}), description: t?.description, schema: t?.inputSchema });
        }
      } catch {
        // Can't tell: it asks (and isn't remembered).
        return writeFactsOf({ ...base, destructive: true });
      }
      factsCache.set(ck, { f, at: now() });
      return f;
    },

    async accountNow(key, action, account) {
      const r = find(key);
      return r && accountNow(r, action, account);
    },

    nameOf(key, id) {
      const r = find(key);
      return r && named.get(`${r.id} ${id}`);
    },

    async runCovered(key, action, input, account, go, stream) {
      const r = find(key);
      if (!r) return err(NOT_FOUND);
      if (fileSpots(input).length) return err("A file goes out only on its own card.", "write");
      if (!policyAllows(r.policy, action)) return err(`The user's rules for ${r.name} don't allow ${action}.`, "write");
      const why = reserved(r.id, action);
      if (why) return err(why, "write");
      const f = await api.facts!(r.id, action);
      const base = {
        connectionId: r.id,
        connection: r.name,
        action,
        op: "write" as const,
        input: account ? { input, account } : { input },
        standing: go.standing,
        said: go.said.slice(0, 200),
        ...(go.tapped ? { tapped: true as const } : {}),
        ...(go.what ? { what: go.what.slice(0, 200) } : {}),
        ...(go.run !== undefined ? { run: go.run } : {}),
        ...(go.taskId ? { taskId: go.taskId } : {}),
      };
      // D1301: said before it goes: a restart in the middle leaves this line, read as "it may have gone
      // through" (recoverTaskWrites), never as nothing.
      const callId = record({ ...base, state: "sending" }, false, stream);
      try {
        const res = await execute(r, action, input, go.pin ?? account, go.pin !== undefined);
        const a = f?.reach === "own" ? undefined : writeAnswer(res.data, payloadOf(res.data), input, failed(res)); // D1301
        if (a ? a.came === "failed" : failed(res)) {
          const error = errorText(a?.came === "failed" ? { ...res, data: a.said } : res);
          const says = f?.reach === "own" ? {} : { says: true as const };
          record({ ...base, callId, state: "failed", error, ...says }, false, stream);
          return { ...err(error, "write"), callId, ...says };
        }
        const came = a && a.came !== "failed" ? cameOf(a) : undefined;
        const summary = came?.summary ?? summarize(res.data);
        const inverse = f?.inverse ?? go.inverse;
        const edit = await declaredEdit(r, action);
        record({ ...base, callId, state: "done", summary, ...(came?.unsure ? { unsure: true as const } : {}), ...(inverse ? { inverse } : {}), ...(edit ? { edit } : {}) }, false, stream);
        return { ok: true, op: "write", result: came ? came.result : forModel(payloadOf(res.data)), callId, summary, ...(came?.unsure ? { unsure: true as const } : {}) };
      } catch (e) {
        // Not retried: a write whose answer was lost may have happened (research/34, G-safety).
        record({ ...base, callId, state: "failed", error: (e as LinkError).reason, lost: true }, false, stream);
        return { ...err(`It may or may not have gone through: ${r.name} didn't answer (${(e as LinkError).reason}).`, "write"), lost: true, callId };
      }
    },

    async runWords(key, action, input, account, go, stream) {
      const r = find(key);
      if (!r) return { ok: false, error: NOT_FOUND };
      if (fileSpots(input).length) return { ok: false, op: "write", error: "A file goes out only on its own card." };
      if (!policyAllows(r.policy, action)) return { ok: false, op: "write", error: `The user's rules for ${r.name} don't allow ${action}.` };
      const why = reserved(r.id, action);
      if (why) return { ok: false, op: "write", error: why };
      // The floor again, by the write's own facts (the check said so too): a send, never paying,
      // signing in, deleting or anything the service marks destructive.
      const f = await api.facts!(r.id, action);
      const k = writeKind(action, r.name);
      if (!f || f.floor || f.destructive || k.kind !== "sent" || (k.sub !== "mail" && k.sub !== "message"))
        return { ok: false, op: "write", error: "This one isn't a plain send: it takes the card." };
      const base = {
        connectionId: r.id,
        connection: r.name,
        action,
        op: "write" as const,
        input: account ? { input, account } : { input },
        words: { quote: go.quote.slice(0, 400), recipients: go.recipients.slice(0, 20), text: go.text.slice(0, 8000) },
        ...(go.what ? { what: go.what.slice(0, 200) } : {}),
      };
      const callId = record({ ...base, state: "sending" }, false, stream);
      const ms = opts.undoMs ?? SEND_UNDO_MS;
      const timer = clock.setTimeout(() => void finishWords(callId).catch((e) => console.warn(`[connections] a send in their words: ${(e as Error).message}`)), ms);
      wordsWaiting.set(callId, { timer, ...(stream ? { stream } : {}), base });
      return { ok: true, callId, until: new Date(now() + ms).toISOString() };
    },

    recoverWords() {
      // A restart inside a window: the timer is gone. Never sent now on its own (resending
      // unasked could read as a double send): recorded failed, which wakes the partner to tell the
      // person and offer to send it again.
      const last = new Map<string, { b: Bodies["connection_call"]; stream: string }>();
      for (const e of opts.log.read({ kinds: ["connection_call"], limit: 5000 })) {
        const b = e.body as Bodies["connection_call"];
        if (b.words) last.set(b.callId, { b, stream: e.stream });
      }
      let n = 0;
      for (const [callId, { b, stream }] of last) {
        if (b.state !== "sending" || wordsWaiting.has(callId)) continue;
        const { callId: _id, state: _st, ...base } = b;
        record({ ...base, callId, state: "failed", error: WORDS_RESTARTED }, false, stream);
        n++;
      }
      return n;
    },

    recoverTaskWrites() {
      // A restart while a task's write ran: its Go stands in the Log and no outcome does. Never run
      // again (it may have gone out): recorded as not known, which tells the task to look first.
      const evs = opts.log.read({ kinds: ["connection_call", "decision_resolved"], limit: 5000 });
      const open = new Map<string, { b: Bodies["connection_call"]; stream: string }>();
      const gone = new Set<string>();
      for (const e of evs) {
        if (e.kind === "decision_resolved") {
          const d = e.body as Bodies["decision_resolved"];
          if (d.option === "go") gone.add(d.decisionId);
          continue;
        }
        const b = e.body as Bodies["connection_call"];
        if (!b.staged || !b.taskId || !b.decisionId) continue;
        if (b.state === "needs_go") open.set(b.decisionId, { b, stream: e.stream });
        else open.delete(b.decisionId);
      }
      let n = 0;
      for (const [id, { b, stream }] of open) {
        if (!gone.has(id) || running.has(id)) continue;
        const { input: _in, state: _st, ...base } = b;
        record({ ...base, state: "failed", error: "Ducter restarted while it ran", lost: true }, false, stream);
        n++;
      }
      // D1301: the same for a write without asking that began and never ended.
      const began = new Map<string, { b: Bodies["connection_call"]; stream: string }>();
      for (const e of evs) {
        if (e.kind !== "connection_call") continue;
        const b = e.body as Bodies["connection_call"];
        if (!b.standing) continue;
        if (b.state === "sending") began.set(b.callId, { b, stream: e.stream });
        else began.delete(b.callId);
      }
      for (const { b, stream } of began.values()) {
        record({ ...b, state: "failed", error: "Ducter restarted while it ran", lost: true }, false, stream);
        n++;
      }
      return n;
    },

    undoWords(callId) {
      const w = wordsWaiting.get(callId);
      if (!w) return false;
      wordsWaiting.delete(callId);
      clock.clearTimeout(w.timer);
      record({ ...w.base, callId, state: "denied", error: "undone" }, false, w.stream);
      return true;
    },

    setNever(key, action, on) {
      const r = find(key);
      if (!r || !action.trim()) return false;
      const deny = r.policy?.deny ?? [];
      const has = deny.includes(action);
      if (on === has) return true;
      r.policy = { ...r.policy, deny: on ? [...deny, action] : deny.filter((p) => p !== action) };
      if (!r.policy.deny!.length) delete r.policy.deny;
      if (!r.policy.allow?.length && !r.policy.deny?.length) delete r.policy;
      save();
      changed();
      return true;
    },

    nevers() {
      // Only exact actions (one write each): a hand-written pattern stays the person's own file.
      // Said by the service's own name when it was looked up, else by Done for you's classification; never by the id.
      return records.flatMap((r) =>
        (r.policy?.deny ?? [])
          .filter((p) => !p.includes("*"))
          .map((action) => {
            const title = factsCache.get(`${r.id} ${action}`)?.f.title;
            return { connectionId: r.id, connection: r.name, action, ...(title ? { title } : {}), kind: kindWord(action, r.name) };
          }),
      );
    },

    async undo(callId, inverseByYou) {
      const evs = opts.log.read({ kinds: ["connection_call"], limit: 5000 });
      const bodies = evs.map((e) => e.body as Bodies["connection_call"]);
      const done = bodies.find((b) => b.callId === callId && b.state === "done" && b.op === "write" && !!b.standing);
      if (!done) return err("Nothing done without asking has that id.");
      if (bodies.some((b) => b.undoOf === callId && (b.state === "done" || b.state === "needs_go"))) return err("That was undone already.");
      const inverse = done.inverse ?? inverseByYou;
      if (!inverse) return err("Nothing takes this one back here.");
      const r = find(done.connectionId);
      if (!r) return err("That connection was removed; nothing ran.");
      const stream = evs.find((e) => (e.body as Bodies["connection_call"]).callId === callId)?.stream;
      const staged_ = (done.input ?? {}) as { input?: unknown; account?: string };
      const base = { connectionId: r.id, connection: r.name, action: inverse, op: "write" as const, input: done.input, undoOf: callId };
      try {
        const res = await execute(r, inverse, staged_.input, staged_.account);
        if (failed(res)) {
          record({ ...base, state: "failed", error: errorText(res) }, false, stream);
          return err(errorText(res), "write");
        }
        record({ ...base, state: "done", summary: summarize(res.data) }, false, stream);
        return { ok: true, op: "write", result: { undone: true } };
      } catch (e) {
        // Not retried either: the person sees it failed and checks.
        record({ ...base, state: "failed", error: (e as LinkError).reason }, false, stream);
        return err(`${r.name} didn't answer; it may or may not be undone.`, "write");
      }
    },

    stagedResult(decisionId, who) {
      pruneStagedResults();
      const r = stagedResults.get(decisionId);
      // D682: only the partner that staged it may be handed the provider's own result.
      if (!r || r.persona !== who.persona) return undefined;
      stagedResults.delete(decisionId); // delivered once
      return r.text;
    },

    grant(taskId, key) {
      const r = find(key);
      if (!r) return { ok: false, error: NOT_FOUND };
      grantsOf(taskId).add(r.id);
      record({ connectionId: r.id, connection: r.name, action: "grant", op: "read", state: "done", taskId, summary: "the task may use this connection" });
      return { ok: true };
    },

    view() {
      return records.map((r) => {
        const h = health.get(r.id);
        const svcs = r.source === "oo" ? ooLink?.cached() : undefined;
        const apps = svcs ? appsOf(svcs) : appsCache.get(r.id);
        return {
          id: r.id,
          name: r.name,
          url: r.url,
          source: r.source,
          addedAt: r.addedAt,
          via: r.via,
          ...(r.plugin ? { plugin: r.plugin } : {}),
          state: h?.state ?? "unknown",
          ...(h ? { checkedAt: new Date(h.at).toISOString() } : {}),
          ...(apps ? { apps } : {}),
          ...(typeof tokens[r.id] === "object" ? { signIn: true } : {}),
          ...(readOnlyServer(r) ? { readOnly: true } : {}),
          ...((c) => (c && r.source === "mcp" ? { cost: c } : {}))(costOf(r.url)),
        };
      });
    },

    async add(input) {
      const url = normalizeUrl(input.url);
      if (!url) return { ok: false, reason: "bad_url" };
      // A plugin's own server is reached only through that plugin (never typed into Accounts).
      const local = localConnectorId(url);
      if (local && !(input.via === "plugin" && input.plugin === local)) return { ok: false, reason: "bad_url" };
      if (records.some((r) => r.url === url)) return { ok: false, reason: "duplicate" };
      // D193: an OAuth token the owner already holds (JSON: a bridge's credentials or a token
      // answer), imported instead of a new device sign-in. Refreshed first when it has run out.
      // A plugin's own server signs in with a key and never OAuth (D962): its key may be JSON too.
      if (!local && input.token?.trim().startsWith("{")) {
        // Each refusal says its cause on the console (the reason alone can't tell a server that
        // never answered its sign-in metadata from a key it refused).
        const t0 = Date.now();
        const s = await discover(url, oauthFetch).catch(() => undefined);
        if (!s) console.warn(`[connections] add ${originOf(url)}: no sign-in metadata (no answer, or no device sign-in) after ${Date.now() - t0} ms`);
        let tok = s ? importedToken(input.token, s, now()) : undefined;
        if (!tok) return { ok: false, reason: "unauthorized" };
        if (!tok.access || stale(tok, now())) {
          const r = await refreshToken(tok, oauthFetch, now());
          if (!r.ok) console.warn(`[connections] add ${originOf(url)}: the imported token couldn't be refreshed${r.gone ? " (refused)" : ""}`);
          if (!r.ok) return { ok: false, reason: "unauthorized" };
          tok = r.token;
        }
        let l: Link | undefined;
        try {
          l = await linker(url, tok.access);
          const ts = await l.tools();
          return await saveNew(url, ts, tok, input, l.readOnly === true);
        } catch (e) {
          const le = linkErrorOf(e);
          console.warn(`[connections] add ${originOf(url)}: ${le.reason}: ${le.message.slice(0, 300)}`);
          return { ok: false, reason: le.reason };
        } finally {
          await l?.close();
        }
      }
      // A pasted key often brings a space or a line break along; a key never holds one.
      const token = input.token?.replace(/\s+/g, "") || undefined;
      if (token && /[\u0000-\u001f\u007f]/.test(token)) return { ok: false, reason: "unauthorized" };
      // OOMOL Hosted never answers without a key: say so before sending anything.
      if (!token && url === OOMOL_HOSTED_MCP) return { ok: false, reason: "no_key" };
      let ts: LinkTool[];
      let link: Link | undefined;
      let ro = false;
      try {
        link = await linker(url, token);
        ts = await link.tools();
        ro = link.readOnly === true;
      } catch (e) {
        const le = linkErrorOf(e);
        const reason = le.reason;
        // D193: no key, and the server signs in on its own page (OAuth device code): start that.
        if (reason === "unauthorized" && !token && !local) {
          const s = await discover(url, oauthFetch).catch(() => undefined);
          if (s) return (await beginSignIn(url, s, { name: input.name, via: input.via, ...(input.plugin ? { plugin: input.plugin } : {}), ...(input.callbackBase ? { callbackBase: input.callbackBase } : {}) })) ? { ok: false, reason: "signing_in" } : { ok: false, reason: "sign_in_failed" };
        }
        console.warn(`[connections] add ${originOf(url)}: ${reason}: ${le.message.slice(0, 300)}`);
        return { ok: false, reason };
      } finally {
        await link?.close();
      }
      return saveNew(url, ts, token, input, ro);
    },

    remove(id) {
      const before = records.length;
      const tok = tokens[id];
      records = records.filter((r) => r.id !== id);
      if (records.length === before) return false;
      if (tok && typeof tok === "object") void revokeToken(tok, oauthFetch);
      const { [id]: _gone, ...rest } = tokens;
      tokens = rest;
      save();
      health.delete(id);
      toolCache.delete(id);
      appsCache.delete(id);
      for (const k of [...opCache.keys()]) if (k.startsWith(`${id} `)) opCache.delete(k);
      for (const g of grants.values()) g.delete(id);
      for (const f of removed) f(id);
      changed();
      return true;
    },

    async toolsOf(id) {
      const r = find(id);
      if (!r) throw new LinkError("not_mcp", "no such connection");
      return tools(r);
    },

    async invoke(id, tool, args) {
      const r = find(id);
      if (!r) return { isError: true, data: "no such connection" };
      const base = { connectionId: r.id, connection: r.name, action: tool, op: "write" as const };
      try {
        const res = await withLink(r, (l) => l.call(tool, args));
        record(failed(res) ? { ...base, state: "failed", error: errorText(res) } : { ...base, state: "done", summary: summarize(res.data) });
        return res;
      } catch (e) {
        record({ ...base, state: "failed", error: linkErrorOf(e).reason });
        throw e;
      }
    },

    reserve(fn) {
      reserved = fn;
    },

    signInView: () => signIn?.view,
    onSignIn(fn) {
      signInListeners.add(fn);
      return () => signInListeners.delete(fn);
    },
    cancelSignIn() {
      if (!signIn) return;
      const s = signIn;
      signIn = undefined;
      if (s.timer) clearTimeout(s.timer);
      emitSignIn({ ...s.view, state: "failed" });
    },
    async reauth(id, callbackBase) {
      const r = find(id);
      if (!r) return { ok: false, reason: "unknown_connection" };
      const s = await discover(r.url, oauthFetch).catch(() => undefined);
      if (!s) return { ok: false, reason: "sign_in_failed" };
      return (await beginSignIn(r.url, s, { reconnect: r.id, ...(callbackBase ? { callbackBase } : {}) })) ? { ok: true } : { ok: false, reason: "sign_in_failed" };
    },
    async finishSignIn({ state, code, error }) {
      const cur = signIn;
      // Only the one waiting browser sign-in, by its own random state; used once.
      if (!cur?.browser || !state || state !== cur.browser.state) return;
      signIn = undefined;
      if (cur.timer) clearTimeout(cur.timer);
      let v: SignInView;
      if (!code) v = { ...cur.view, state: error === "access_denied" ? "denied" : "failed" };
      else {
        const r = await finishBrowser(cur.server, cur.browser, code, oauthFetch, now());
        if (r.state === "done") v = await signedIn(cur, cur.view.url, r.token);
        else {
          if (r.state === "failed") console.warn(`[connections] sign-in ${originOf(cur.view.url)}: ${r.error ?? "failed"}`);
          v = { ...cur.view, state: r.state === "pending" ? "failed" : r.state };
        }
      }
      emitSignIn(v);
      return v;
    },

    apps(id) {
      const r = find(id);
      if (!r) return [];
      const services = r.source === "oo" ? (ooLink?.cached() ?? []).map((s) => ({ service: s.service, title: s.title })) : (appsCache.get(r.id) ?? []).map((a) => ({ service: a.service, title: a.title }));
      const out: AppTarget[] = [];
      for (const s of services) {
        const accts = accountsOf(r, s.service);
        const one = (name: string | undefined, label: string | undefined, dflt: boolean): AppTarget => {
          const key = name ? `${s.service}:${name}` : s.service;
          const watch = r.watch?.[key] ?? r.watch?.[s.service] ?? true;
          return { connectionId: r.id, source: r.source, service: s.service, title: s.title, ...(name && !(dflt && accts.length === 1) ? { account: name } : {}), ...(label ? { label } : {}), watch, excluded: isExcluded(r, s.service, name) };
        };
        if (!accts.length) out.push(one(undefined, undefined, true));
        else for (const c of accts) out.push(one(c.name, c.label, c.default));
      }
      return out;
    },

    setApp(id, service, account, patch) {
      const r = find(id);
      if (!r) return false;
      const key = account ? `${service}:${account}` : service;
      if (patch.watch !== undefined) r.watch = { ...(r.watch ?? {}), [key]: patch.watch };
      if (patch.excluded !== undefined) {
        const rest = (r.excluded ?? []).filter((e) => e.toLowerCase() !== key.toLowerCase());
        r.excluded = patch.excluded ? [...rest, key] : rest;
        if (!r.excluded.length) delete r.excluded;
      }
      records = records.map((x) => (x.id === r.id ? r : x));
      save();
      changed();
      return true;
    },

    onRemove(fn) {
      removed.add(fn);
      return () => removed.delete(fn);
    },

    oo: () => oo.detect(),

    async addFromOo() {
      // D122: oo signed in is the default, through oo itself: Ducter reads no oo file and holds no
      // key. Only an oo without a sign-in falls back to the self-hosted address and token in its setup.
      if (ooLink) {
        let signedIn = false;
        try {
          signedIn = await oo.cli!.signedIn();
        } catch (e) {
          if (!oo.read()) return { ok: false, reason: linkErrorOf(e).reason === "unauthorized" ? "unauthorized" : "no_oo" };
        }
        if (signedIn) {
          if (records.some((r) => r.source === "oo")) return { ok: false, reason: "duplicate" };
          try {
            await ooLink.services();
          } catch (e) {
            return { ok: false, reason: linkErrorOf(e).reason };
          }
          const id = `conn_${crypto.randomUUID().replaceAll("-", "").slice(0, 8)}`;
          records = [...records, { id, name: records.some((r) => r.name === "oo") ? `oo ${records.length + 1}` : "oo", url: "oo:", source: "oo", addedAt: new Date(now()).toISOString(), via: "oo" }];
          save();
          health.set(id, { state: "ok", at: now() });
          changed();
          // The catalog (a few searches and one schema call) warms in the background.
          void ooLink("oo:").then((l) => l.tools()).catch(() => {});
          return { ok: true, id };
        }
      }
      const r = oo.read();
      if (!r) return { ok: false, reason: ooLink ? "oo_signed_out" : "no_oo" };
      return api.add({ url: r.url, token: r.token, via: "oo" });
    },

    async warm(key) {
      const r = find(key);
      if (!r) return false;
      toolCache.delete(r.id);
      await tools(r);
      changed();
      return true;
    },

    async recheck() {
      const probe = oo.probe?.().then(() => changed()).catch(() => {});
      const stale = records.filter((r) => now() - (health.get(r.id)?.at ?? 0) > RECHECK_MS);
      if (!stale.length) return void (await probe);
      await Promise.all(
        stale.map(async (r) => {
          if (r.source === "oo" && ooLink) return withLink(r, () => ooLink.services()).catch(() => undefined);
          await tools(r).catch(() => undefined);
          if (isOC(r) && health.get(r.id)?.state === "ok") {
            const apps = await appsAt(r.url, keyOf(r.id));
            if (apps) appsCache.set(r.id, apps);
          }
        }),
      );
      await probe;
      changed();
    },

    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    watchable(key) {
      const r = find(key);
      if (!r) return { ok: false, error: NOT_FOUND };
      // D991: a plugin's own server that stays feeds its events through its events_read tool.
      if (localConnectorId(r.url) !== undefined) return { ok: true };
      if (r.source === "mcp") return { ok: false, error: `${r.name} is not an OpenConnector: it has no triggers to watch` };
      if (r.source === "oo" || r.url.startsWith("oo:")) return { ok: false, error: OO_NOT_WATCHABLE };
      return { ok: true };
    },

    async readTrigger(key, service, trigger, config, checkpoint) {
      const r = find(key);
      if (!r) return { ok: false, error: NOT_FOUND };
      const w = api.watchable(key);
      if (!w.ok) return w;
      if (localConnectorId(r.url) !== undefined) return readLocalEvents(r, trigger, config, checkpoint);
      const url = `${apiBase(r.url)}/v1/providers/${encodeURIComponent(service)}/triggers/${encodeURIComponent(trigger)}/execute`;
      try {
        const res = await fetcher(url, {
          method: "POST",
          headers: { "content-type": "application/json", ...(keyOf(r.id) ? { authorization: `Bearer ${keyOf(r.id)}` } : {}) },
          body: JSON.stringify({ operation: "read", config: config ?? {}, checkpoint: checkpoint ?? null }),
        });
        if (res.status === 401 || res.status === 403) return { ok: false, error: `${r.name} refused the watch (its token may not allow ${trigger})` };
        if (!res.ok) return { ok: false, error: `${r.name} answered ${res.status}` };
        const j = (await res.json()) as { items?: unknown[]; events?: unknown[]; data?: unknown[]; checkpoint?: unknown };
        const raw = j.items ?? j.events ?? j.data ?? [];
        const items = raw.map((x, i) => ({ id: String((x as { id?: unknown })?.id ?? i), text: itemText(x) }));
        return { ok: true, items, checkpoint: j.checkpoint ?? checkpoint ?? null };
      } catch (e) {
        return { ok: false, error: `${r.name} didn't answer (${(e as Error).message})` };
      }
    },
  };
  return api;
}
