// The first-wave harnesses (D85): what each one is called, what Ducter can run on it, and how
// the partner's clean setup is made on it. Pure data: clients, the CLI, core and the runner read
// it; only the runner turns it into OAR options (packages/runner/src/oar.ts).
// Evidence: research/34-harness-adapters.md.

export const HARNESS_IDS = ["claude-code", "codex", "pi", "deepseek-harness", "antigravity", "cursor", "devin", "kimi", "opencode", "dim", "bub", "grok"] as const;
export type HarnessId = (typeof HARNESS_IDS)[number];
/** An agent that can take tasks: a built-in harness or a custom ACP agent plugin id. */
export type TaskAgentId = HarnessId | (string & { readonly __acpAgent?: never });

export function isHarnessId(s: unknown): s is HarnessId {
  return typeof s === "string" && (HARNESS_IDS as readonly string[]).includes(s);
}
/**
 * D625: the agents the partner's own tools name (`task_open`, `task_fork`, `task_switch`,
 * `rule_save`, `new_tasks`). Dim joined them once OAR 0.138.0's community runtime made it run
 * (D637): naming one more id changes the partner's tools/list JSON, so the D175 eval is the
 * lead's to run. Grok Build waits outside for that eval (D1299), as Dim did: the partner still
 * hears of it in [devices], and a task or rule that names it is taken (taskAgentError).
 */
export const PARTNER_NAMED_HARNESS_IDS: readonly HarnessId[] = HARNESS_IDS.filter((h) => h !== "grok");

/**
 * D763 phase 2 (Option A): the partner's five tools name a task agent by id — a built-in task
 * harness, or an installed & consented custom ACP agent (the ids [devices] lists). Unconsented,
 * broken or unknown ids are refused here, in one place; brain_switch stays built-ins only.
 */
export interface TaskAgentCheck {
  /** The home's own ACP agent plugins (core's agentPlugins); absent in tests and stubs. */
  agents?: { launch(id: string): object | { error: { code: string; message: string } } };
  /** An ACP agent id on an online remote worker as [devices] lists it (never Home). */
  onDevices?: (id: string) => boolean;
}

/** D763 phase 2: a stored agent id's shape — a built-in harness, or an ACP agent plugin's id (agent.ts ID_RE). */
export const agentIdOk = (s: unknown): s is string => isHarnessId(s) || (typeof s === "string" && /^[a-z0-9][a-z0-9-]{1,63}$/.test(s));

export function taskAgentError(id: TaskAgentId, o: TaskAgentCheck): string | undefined {
  // Reject an invalid plugin id before launch reads its manifest or hashes its files. Never echo
  // attacker-controlled bytes (newlines, paths, control characters) into a partner-visible error.
  if (!agentIdOk(id)) return "Invalid AI agent id. Name a built-in agent or an installed ACP agent as [devices] lists it.";
  if (isHarnessId(id)) return HARNESSES[id].task ? undefined : `${id} isn't an AI agent that does tasks.`;
  const l = o.agents?.launch(id);
  if (l && "error" in l) {
    const code = l.error.code;
    if (code === "not_found" && o.onDevices?.(id)) return undefined; // a worker's own agent: its port checks it on launch
    return code === "not_found"
      ? `${id} isn't an AI agent Ducter runs. Name a built-in agent or an installed ACP agent as [devices] lists it.`
      : code === "no_consent"
        ? `${id} is added but off: the user turns it on under Your devices before it can take tasks.`
        : `${id} can't take tasks: ${l.error.message}`;
  }
  if (!o.agents) return `${id} isn't an AI agent Ducter runs. Name a built-in agent or an installed ACP agent as [devices] lists it.`;
  return undefined;
}

/**
 * D448: the agents whose Nowledge Mem plugin carries Bridge (its `bridge` skill), so a session of
 * theirs reaches other agents by itself: Claude Code and Codex (research/66 §10, research/183 §3,
 * VERIFIED 2026-11-18). Every other agent's (pi, Antigravity, DeepSeek Harness) has none.
 */
export const MEM_BRIDGE_HARNESSES: readonly HarnessId[] = ["claude-code", "codex"];

/**
 * D448: a task Ducter runs talks to other agents through Ducter: its message goes out under the
 * partner's identity with the task named, and an answer to it comes back into the task. Never a
 * browser task (D62: a page could ask for it). D494: every agent, Claude Code and Codex too: a task
 * runs as the partner's Mem identity, so its own plugin's Bridge session is a second reader of the
 * partner's mailbox (hel, 2026-11-23); the home is the one receiver and wakes the task.
 */
export function relaysBridge(harness: string, place?: { kind: string }): boolean {
  return isHarnessId(harness) && place?.kind !== "browser";
}

/**
 * How the partner leaves the user's own setup of this harness out (their instructions files,
 * skills, plugins, hooks, MCP servers), keeping the login and the session history:
 *  - native:    OAR userConfiguration "exclude" (claude: --setting-sources project,local, --strict-mcp-config)
 *  - overrides: per-session `-c` config overrides (codex app-server): every user MCP server
 *               disabled by name, hooks, plugins, apps and memories off
 *  - flags:     CLI flags on pi's RPC process: --no-skills --no-context-files --no-extensions
 *               --no-prompt-templates --no-themes
 *  - home:      a Ducter-owned harness home (DSH_HOME, DSH_AGENTS_HOME); the key comes from the env
 *  - none:      no verified way (Antigravity: OAR refuses userConfiguration "exclude"), so it
 *               never carries the partner, a one-shot or a page-reading task (D416)
 */
export type IsolationMethod = "native" | "overrides" | "flags" | "home" | "none";

/** How the user gets the harness signed in. */
export type LoginKind = "account" | "provider-keys" | "api-key";

export interface HarnessInfo {
  id: HarnessId;
  /** The product's own official name (glossary). */
  name: string;
  /** Short mark for tight places (desktop tokens). */
  badge: string;
  /** The command on PATH, when the harness is a separate install. pi ships inside Ducter. */
  command?: string;
  partner: boolean;
  task: boolean;
  /** D206: it sees pictures handed to it (OAR's capabilities.images for its runtime: 0.95.1, Antigravity 0.124 by agy's ACP initialize). */
  images: boolean;
  /**
   * D325: it takes words in the middle of a turn (a steer), read at its next step, with an echo
   * that says it took them in. OAR 0.95.1, by its source: Claude Code writes a user message into
   * the running stream-json turn and replays it (--replay-user-messages); Codex `turn/steer` on
   * its app-server, a userMessage item; pi its SDK `steer`, the message in its conversation;
   * DeepSeek Harness its bridge `steer`, a user turn item; (OAR 0.124, D416) Antigravity a second
   * ACP prompt into the running loop, the newest answer settling the turn. false: words sent while it works wait
   * for the turn to end (Ducter holds them), and the composer says so.
   */
  steer: boolean;
  /** D206: it makes pictures itself (Codex's image_generation, kept on for tasks; Antigravity's built-in image-generator subagent). */
  draws?: boolean;
  isolation: IsolationMethod;
  /** replace: native system prompt; home-file: AGENTS.md in the Ducter-owned home; none: no replacement channel (Antigravity, D416). */
  systemPrompt: "replace" | "home-file" | "none";
  taskInstructions: "append" | "first-turn";
  /** http: native HTTP MCP with headers; stdio-bridge: Ducter's stdio bridge to its HTTP endpoint. */
  mcp: "http" | "stdio-bridge";
  login: LoginKind;
  /** How a signed-in account is usually paid (the device view may say otherwise, e.g. an API key on Claude Code). */
  billing: "plan" | "usage";
  /** The cheapest model that still does the partner's job well enough for the smoke eval. */
  cheapModel?: string;
  /** How a model is written for this harness, for the partner's tool description. */
  modelForm: string;
  install?: string;
  signIn?: string;
  /**
   * D416: picked, never chosen. The ranking puts it after every other agent that can take the
   * work, so it runs a task only when the person (or a rule) names it, or nothing else can.
   */
  pickOnly?: true;
  /**
   * D600: run the way an editor runs it, and only that way: it works when the person asks
   * (their own words, or a task the partner opened from them), never by itself. No wait or timer
   * wakes it, no routine or Keep runs it, and Ducter never reads its account's quota. The reason
   * and its source are on `directOnlyWhy`, beside the entry.
   */
  directOnly?: true;
  /** D600: one plain line in each language, next to the entry, with the page it comes from. */
  directOnlyWhy?: { zh: string; en: string; source: string };
  /**
   * D416: it can't hold a task that reads web pages to Ducter's rules (its own setup can't be
   * left out of a session, D241), so browsing work never goes to it (block no_web).
   */
  noWebTasks?: true;
  /** D416: Ducter can sign it out with its own sign-out (OAR's runtime logout), from its row. */
  signOut?: true;
}

/**
 * D679 (D677): the agents a person's /compact reaches, so a task's context ring offers 压缩 /
 * Compact; on any other the ring says 快满了 / Almost full and offers a new task that carries on.
 * Claude Code runs its own /compact headless (research/92 §4, VERIFIED; it comes in its discovered
 * command catalog); the others take OAR's manual compaction where harness-facts lists "compact" in
 * nativeCommands.fixed. packages/protocol/test/harness-facts.test.ts holds this list to those facts;
 * the Mac's protocol.CompactReaches is the same set (apps/web/test/composer-steer.test.ts).
 */
export const COMPACTS: readonly HarnessId[] = ["claude-code", "codex", "pi", "deepseek-harness", "kimi", "opencode", "grok"];

/** Whether a person's /compact reaches this agent (COMPACTS). */
export const compactReaches = (h: string): boolean => (COMPACTS as readonly string[]).includes(h);

/** Claude Code tells a shell it runs which conversation and process it is (VERIFIED on 2.1.335): `ducter take` reads these. */
export const CLAUDE_SESSION_ENV = { id: "CLAUDE_CODE_SESSION_ID", pid: "CLAUDE_PID" } as const;

export const HARNESSES: Record<HarnessId, HarnessInfo> = {
  "claude-code": {
    id: "claude-code",
    name: "Claude Code",
    badge: "cc",
    command: "claude",
    partner: true,
    task: true,
    images: true,
    steer: true,
    isolation: "native",
    systemPrompt: "replace",
    taskInstructions: "append",
    mcp: "http",
    login: "account",
    billing: "plan",
    cheapModel: "haiku",
    modelForm: "an alias (opus, sonnet, haiku) or a full model id",
    install: "curl -fsSL https://claude.ai/install.sh | bash",
    signIn: "claude auth login",
  },
  codex: {
    id: "codex",
    name: "Codex",
    badge: "cx",
    command: "codex",
    partner: true,
    task: true,
    images: true,
    steer: true,
    draws: true,
    isolation: "overrides",
    systemPrompt: "replace",
    taskInstructions: "append",
    mcp: "http",
    login: "account",
    billing: "plan",
    cheapModel: "gpt-6-luna",
    modelForm: "a Codex model id (e.g. gpt-6.1-sol)",
    install: "curl -fsSL https://chatgpt.com/codex/install.sh | sh",
    signIn: "codex login",
  },
  pi: {
    id: "pi",
    name: "pi",
    badge: "pi",
    partner: true, // D177: passed the partner eval (research/50 §5), read-only enforced live (§2)
    task: true,
    images: true,
    steer: true,
    isolation: "flags",
    systemPrompt: "replace",
    taskInstructions: "append",
    mcp: "http",
    login: "provider-keys",
    billing: "usage",
    modelForm: "provider/model (e.g. anthropic/claude-haiku-4-5)",
    signIn: "pi, then /login; or a provider key in the environment (e.g. ANTHROPIC_API_KEY)",
  },
  "deepseek-harness": {
    id: "deepseek-harness",
    name: "DeepSeek Harness",
    badge: "ds",
    command: "dsh",
    partner: true, // D177: passed the partner eval (research/50 §5), read-only enforced live (§2)
    task: true,
    images: false,
    steer: true,
    isolation: "home",
    systemPrompt: "home-file",
    taskInstructions: "first-turn",
    mcp: "stdio-bridge",
    login: "api-key",
    billing: "usage",
    cheapModel: "deepseek-official/deepseek-flash",
    modelForm: "provider/model (e.g. deepseek-official/deepseek-flash)",
    install: "npm install -g @deepseek-ai/dsh",
    signIn: "a DeepSeek API key (DEEPSEEK_API_KEY)",
  },
  // D416: Google's Antigravity CLI (agy) over its native ACP, OAR 0.124 (runtimes/antigravity).
  // Tasks only: OAR refuses tool denial, a replaced system prompt and leaving the person's own
  // setup out, so a read-only partner can't be held there (principle 6).
  antigravity: {
    id: "antigravity",
    name: "Antigravity",
    badge: "ag",
    command: "agy",
    partner: false,
    task: true,
    images: true,
    steer: true,
    draws: true,
    isolation: "none",
    systemPrompt: "none",
    taskInstructions: "append",
    mcp: "stdio-bridge",
    login: "account",
    billing: "plan",
    modelForm: "a model id from its own list (e.g. gemini-3.8-flash)",
    install: "curl -fsSL https://antigravity.google/cli/install.sh | bash",
    signIn: "agy acp --login (a Google sign-in: open the link anywhere, paste the code back)",
    // D771 (research/260): not direct-only. Google's terms (§6) and FAQ now permit the
    // unmodified harness from another harness, headless (`agy -p`) included, so it waits, wakes,
    // runs routines and Keeps, and its quota is read (agy's own `agy -p /usage`).
    pickOnly: true,
    noWebTasks: true,
    signOut: true,
  },
  // D600/D630: Cursor's own SDK, embedded by OAR 0.137 (runtimes/cursor, subprocess mode).
  // Tasks only: the SDK refuses tool denial and a replaced prompt. Ducter installs @cursor/sdk
  // (CURSOR_SDK_VERSION) in its own tools folder on demand and re-enters its binary as the SDK child
  // (private research, 2026-11-26). Cursor's OAuth apps cannot sign the CLI or SDK in.
  cursor: {
    id: "cursor",
    name: "Cursor",
    badge: "cu",
    command: "agent",
    partner: false,
    task: true,
    images: true,
    steer: true,
    isolation: "native",
    systemPrompt: "none",
    taskInstructions: "first-turn",
    mcp: "http",
    login: "account",
    billing: "plan",
    cheapModel: "composer-2.5",
    modelForm: 'a Cursor catalog id or alias (e.g. composer-2.5, gpt-5.6-sol); "default" is Auto',
    signIn: "a cursor.com sign-in link (open it anywhere; it completes on its own), or CURSOR_API_KEY",
    signOut: true,
    noWebTasks: true,
  },
  // D600: Devin CLI over ACP (OAR 0.124 runtimes/devin). Tasks only: OAR refuses tool denial, a
  // system prompt and leaving the person's setup out; no sign-out OAR can run (private research, 2026-11-26).
  devin: {
    id: "devin",
    name: "Devin CLI",
    badge: "dv",
    command: "devin",
    partner: false,
    task: true,
    images: false,
    steer: false,
    isolation: "none",
    systemPrompt: "none",
    taskInstructions: "first-turn",
    mcp: "stdio-bridge",
    login: "account",
    billing: "plan",
    cheapModel: "swe-1-6-fast",
    modelForm: "a model id from its own list (e.g. swe-1-6-fast)",
    install: "curl -fsSL https://cli.devin.ai/install.sh | bash",
    signIn: "devin auth login (a browser sign-in; or WINDSURF_API_KEY)",
    noWebTasks: true,
  },
  // D600: Kimi Code CLI over ACP (OAR 0.124 runtimes/kimi). Tasks only, and only when asked:
  // Kimi's community guidelines keep subscriptions to interactive use, so no wait, timer,
  // routine or Keep runs on it (the source is on directOnlyWhy). OAR refuses tool denial, a
  // prompt and leaving the person's setup out; it takes pictures and HTTP MCP (private research, 2026-11-26).
  kimi: {
    id: "kimi",
    name: "Kimi Code CLI",
    badge: "km",
    command: "kimi",
    partner: false,
    task: true,
    images: true,
    steer: false,
    isolation: "none",
    systemPrompt: "none",
    taskInstructions: "first-turn",
    mcp: "http",
    login: "account",
    billing: "plan",
    cheapModel: "kimi-code/kimi-for-coding",
    modelForm: "a model id from its own list (e.g. kimi-code/k3.1-pro, kimi-code/kimi-for-coding)",
    install: "curl -fsSL https://code.kimi.com/kimi-code/install.sh | bash",
    signIn: "kimi login (device code; --region global outside mainland China)",
    signOut: true,
    directOnly: true,
    directOnlyWhy: {
      zh: "{agent} 只在你发话时干活：Kimi Code 的订阅只限个人交互使用，Ducter 不会让它自己等、定时醒来，也不会把它排进 Auto。这件事交给别的 AI，或者到时候你再叫它。",
      en: "{agent} works only when you ask: Kimi Code subscriptions are for personal interactive use, so Ducter never lets it wait, wake on a timer or run in an Auto. Give this to another AI, or ask it again when the time comes.",
      source: "https://www.kimi.com/code/docs/en/kimi-code/community-guidelines.html",
    },
    noWebTasks: true,
  },
  // D600: OpenCode over ACP (OAR 0.124 runtimes/opencode). Tasks only and picked, never chosen:
  // one sign-in route is a provider's consumer subscription OAuth, and Ducter cannot tell which
  // provider is signed in, so it runs only when named (the source is on directOnlyWhy). OAR
  // refuses tool denial and a clean setup; prompts, images, steer and HTTP MCP work (private research, 2026-11-26).
  opencode: {
    id: "opencode",
    name: "OpenCode",
    badge: "oc",
    command: "opencode",
    partner: false,
    task: true,
    images: true,
    steer: true,
    draws: false,
    isolation: "none",
    systemPrompt: "replace",
    taskInstructions: "append",
    mcp: "http",
    login: "provider-keys",
    billing: "usage",
    cheapModel: "opencode/big-pickle",
    modelForm: "provider/model, with #variant for effort (e.g. anthropic/claude-sonnet-5-5#high)",
    install: "curl -fsSL https://opencode.ai/v2/install | bash",
    signIn: "opencode auth login (pick a provider: OAuth or API key)",
    pickOnly: true,
    directOnly: true,
    directOnlyWhy: {
      zh: "{agent} 只在你发话时干活：它能用某个模型服务商的订阅登录，而 Anthropic 不允许第三方程序用订阅额度代你请求，Ducter 也分不出你登的是哪一种。这件事交给别的 AI，或者到时候你再叫它。",
      en: "{agent} works only when you ask: it can sign in with a model provider's consumer subscription, and Anthropic does not allow third-party apps to route plan credentials for you; Ducter cannot tell which one is signed in. Give this to another AI, or ask it again when the time comes.",
      source: "https://code.claude.com/docs/en/legal-and-compliance",
    },
    noWebTasks: true,
  },
  // D625: Dim (DimAgent) over its ACP gateway (`dima acp`), OAR's community runtime
  // (createDimRuntime from @botiverse/oar/community; docs/runtimes/dim.md). Tasks only: the gateway
  // refuses tool denial, a replaced or appended prompt, and excluding the person's home, so it can
  // never be the partner, a one-shot or a quick web look. Pictures, stdio and HTTP MCP; no steer,
  // no task stop, opaque attribution and a non-durable queue. `model`/`effort` exist only on a
  // catalog home (a --model-config file has neither), and OAR has no model listing, login or usage
  // reader: sign in with dima itself, and its own auth failure ends a turn.
  dim: {
    id: "dim",
    name: "Dim",
    badge: "dm",
    command: "dima",
    partner: false,
    task: true,
    images: true,
    steer: false,
    isolation: "none",
    systemPrompt: "none",
    taskInstructions: "first-turn",
    mcp: "stdio-bridge",
    login: "account",
    billing: "usage",
    modelForm: "a model id from the home's provider catalog, or none with a --model-config file",
    install: "npm install -g dimcode-alpha",
    signIn: "dima itself: /login, or /connect in its TUI for an API key",
    noWebTasks: true,
  },
  // D996: Bub over its ACP server (`bub acp`, the bub-acp-server plugin), OAR's community runtime
  // (createBubRuntime from @botiverse/oar/community since 0.148.0; docs/runtimes/bub.md). Tasks
  // only, the same shape as Dim: the server refuses tool denial, a replaced or appended prompt and
  // leaving the person's setup out, so it is never the partner, a one-shot or a quick web look.
  // Pictures, stdio and HTTP MCP; no steer, no task stop, opaque attribution, a non-durable queue.
  // A model is `provider:model` from Bub's own settings (BUB_MODEL); keys are BUB_* variables or
  // Bub's own config, and OAR has no login, model listing or usage reader for it.
  bub: {
    id: "bub",
    name: "Bub",
    badge: "bb",
    command: "bub",
    partner: false,
    task: true,
    images: true,
    steer: false,
    isolation: "none",
    systemPrompt: "none",
    taskInstructions: "first-turn",
    mcp: "stdio-bridge",
    login: "provider-keys",
    billing: "usage",
    modelForm: "provider:model, from Bub's own settings (BUB_MODEL) or the session's model list",
    install: "curl -fsSL https://bub.build/install.sh | bash -s -- --preset acp",
    signIn: "bub onboard, or a BUB_<PROVIDER>_API_KEY in Ducter's keys",
    noWebTasks: true,
  },
  // D1299: Grok Build, what Cursor became on 2026-11-30 (https://grok.com/news/cursor-is-now-grok-build):
  // the `grok` 2.x command line over ACP (`grok agent stdio`), OAR 0.161 runtimes/grok. Tasks only:
  // OAR refuses tool denial and leaving the person's setup out, so it is never the partner, a
  // one-shot or a quick web look. Ducter drives 2.x alone (GROK_MIN); an older grok or Cursor's old
  // command line is moved over with its own updater first.
  grok: {
    id: "grok",
    name: "Grok Build",
    badge: "gk",
    command: "grok",
    partner: false,
    task: true,
    images: true,
    steer: true,
    isolation: "none",
    systemPrompt: "replace",
    taskInstructions: "append",
    mcp: "http",
    login: "account",
    billing: "plan",
    modelForm: "a model id from its own list (e.g. grok-4.7)",
    install: "curl -fsSL https://x.ai/cli/unified/install.sh | bash",
    signIn: "grok login --device-auth (open the link anywhere; it completes on its own), or XAI_API_KEY",
    signOut: true,
    noWebTasks: true,
  },
};

/** D1299: the first Grok Build that carries Cursor's harness (https://grok.com/product/build/changelog, 2026-11-30). */
export const GROK_MIN = "2.0.5";

/**
 * D1299: Cursor through its SDK is the earlier way in, so its row stays only on a computer that
 * has the SDK (an older copy too, offered the newer one); new people are offered Grok Build.
 */
export const agentShown = (h: { harness: string; installed: boolean; version?: string; setup?: object }): boolean => h.harness !== "cursor" || h.installed || !!h.version || !!h.setup;

/** D594/D600: the one-line why for an agent that works only when asked. */
export function directOnlyWhy(id: string | undefined): { zh: string; en: string; source: string } | undefined {
  return id && isHarnessId(id) && HARNESSES[id].directOnly ? HARNESSES[id].directOnlyWhy : undefined;
}

/**
 * D150/D177: what the partner thinks with when the user never chose and Claude Code (the default)
 * isn't signed in on the home: the first of these that is signed in there and may be the partner.
 * A plan before a key paid by use; DeepSeek Harness before pi, by the partner eval (research/50 §5).
 */
export const PARTNER_FALLBACK: readonly HarnessId[] = ["claude-code", "codex", "deepseek-harness", "pi"];

export function harnessName(id: string): string {
  return isHarnessId(id) ? HARNESSES[id].name : id;
}

/** D594: an agent that works only when the person asks (HarnessInfo.directOnly). */
export function directOnly(id: string | undefined): boolean {
  return !!id && isHarnessId(id) && !!HARNESSES[id].directOnly;
}

/** Provider keys pi reads from the environment (its own docs); any one makes pi usable. */
export const PI_PROVIDER_ENV = [
  "ANTHROPIC_API_KEY",
  "OPENAI_API_KEY",
  "AZURE_OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
  "OPENROUTER_API_KEY",
  "DEEPSEEK_API_KEY",
  "GROQ_API_KEY",
  "XAI_API_KEY",
  "MISTRAL_API_KEY",
  "CEREBRAS_API_KEY",
  // D298: the providers a pasted key can name (Kimi, GLM), as pi 1.5 reads them.
  "MOONSHOT_API_KEY",
  "ZAI_API_KEY",
  "ZAI_CODING_CN_API_KEY",
] as const;

/** The env var DeepSeek Harness reads its DeepSeek key from (dsh-credentials-local). */
export const DSH_KEY_ENV = "DEEPSEEK_API_KEY";

/** The Claude Code login token from `claude setup-token` (research/29); a server keeps it in keys.env. */
export const CLAUDE_TOKEN_ENV = "CLAUDE_CODE_OAUTH_TOKEN";

/**
 * D102: the only secret-shaped variables each harness's processes may receive, from Ducter's key
 * file (<dataDir>/keys.env) or the environment Ducter was started with. Every other key or token
 * is left out of a harness child. A key is granted to the harness that signs in with it and to no
 * other. D298: DEEPSEEK_API_KEY goes to DeepSeek Harness and to pi (both sign in with it, and a
 * pasted DeepSeek key runs on pi where DeepSeek Harness isn't installed), never to Claude Code or
 * Codex. Codex also gets the
 * `env_key` its own config.toml names for a custom provider (runner child-env.ts).
 */
export const HARNESS_KEYS: Readonly<Record<HarnessId, readonly string[]>> = {
  "claude-code": [CLAUDE_TOKEN_ENV, "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"],
  codex: ["OPENAI_API_KEY", "CODEX_API_KEY"],
  pi: PI_PROVIDER_ENV,
  "deepseek-harness": [DSH_KEY_ENV],
  // D416: agy's Gemini API provider reads it (OAR's local-provider fixture); a Google sign-in needs none.
  antigravity: ["GEMINI_API_KEY"],
  // D600: Cursor's SDK reads only its own key (OAR access.js); a Cursor OAuth app cannot sign it in.
  cursor: ["CURSOR_API_KEY"],
  // D600: Devin reads WINDSURF_API_KEY (DEVIN_API_KEY is ignored); its browser sign-in uses no env key.
  devin: ["WINDSURF_API_KEY"],
  // D600: Kimi signs in with OAuth (OAR login.js), not a static key.
  kimi: [],
  // D600: OpenCode's own key only: its plugins run in-process and can read the child env (never a provider key).
  opencode: ["OPENCODE_API_KEY"],
  // D625: Dim signs in through its own home (a catalog account or /connect); a --model-config
  // file can name any apiKeyEnv, which Ducter cannot grant by name without knowing the file. Nothing
  // static is granted here.
  dim: [],
  // D996: Bub reads BUB_<PROVIDER>_API_KEY or BUB_API_KEY (docs/runtimes/bub.md); its own config
  // file and a workspace .env are Bub's and need nothing from Ducter.
  bub: ["BUB_API_KEY", "BUB_ANTHROPIC_API_KEY", "BUB_DEEPSEEK_API_KEY", "BUB_GEMINI_API_KEY", "BUB_OPENAI_API_KEY", "BUB_OPENROUTER_API_KEY"],
  // D1299: Grok Build's own key (docs.grok.com/build/enterprise); its saved sign-in wins when both are there.
  grok: ["XAI_API_KEY"],
};

/**
 * A device's view of one harness, completed from the table: may it be the partner, how is it paid,
 * and (D777, issue #365) whether it never takes a task that reads web pages, so the clients
 * can say so beside its Use it for tasks switch.
 */
export function deviceHarness<T extends { harness: string; installed: boolean; loggedIn: boolean; billing?: "plan" | "usage"; trouble?: { kind: string }; slot?: number }>(h: T): T & { canBePartner: boolean; billing?: "plan" | "usage"; noWebTasks?: true } {
  const info = isHarnessId(h.harness) ? HARNESSES[h.harness] : undefined;
  const billing = h.billing ?? (h.loggedIn ? info?.billing : undefined);
  // D549: an agent that refuses to run as root here can't carry the partner here either.
  // D820: an extra account does tasks only; the partner thinks on the person's own sign-in.
  return { ...h, canBePartner: !!info?.partner && h.installed && h.loggedIn && h.trouble?.kind !== "root" && !h.slot, ...(billing ? { billing } : {}), ...(info?.noWebTasks ? { noWebTasks: true as const } : {}) };
}

/**
 * D820 (where.md §21, research/219): a second subscription on the same computer. Claude Code
 * and Codex keep one account per config folder (VERIFIED, research/219), so another account is
 * another folder: Ducter keeps one per extra account (`<dataDir>/accounts/<agent>/<n>`,
 * protocol/src/accounts.ts) and names it to the agent by this variable, the one place the runner,
 * the sign-in and the account reads take it from. harness-facts `account.value.homeEnv` says the
 * same (protocol/test/accounts.test.ts holds the two together). No other agent keeps an account
 * per folder Ducter can name, so no other is offered 另一个账号 / Another account.
 */
export const ACCOUNT_HOME_ENV: Readonly<Partial<Record<HarnessId, string>>> = {
  "claude-code": "CLAUDE_CONFIG_DIR",
  codex: "CODEX_HOME",
};

/** Whether another account of this agent can be signed in on the same computer (ACCOUNT_HOME_ENV). */
export const moreAccounts = (h: string): boolean => isHarnessId(h) && !!ACCOUNT_HOME_ENV[h];

/**
 * One account of an agent as one key: the agent's id for the person's own sign-in, `<id>@<n>` for
 * the n-th account Ducter keeps (n ≥ 2). The usage book, the sign-in card and Use it for tasks are
 * keyed by it, so each account is its own room.
 */
export function accountKey(harness: string, slot?: number): string {
  return slot && slot > 1 ? `${harness}@${slot}` : harness;
}

/** The agent and the account's number a key names (accountKey's inverse); no number: the person's own. */
export function accountOfKey(key: string): { harness: string; slot?: number } {
  const m = /^(.+)@(\d+)$/.exec(key);
  const n = m ? Number(m[2]) : NaN;
  return m && n > 1 ? { harness: m[1]!, slot: n } : { harness: key };
}
