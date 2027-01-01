// The environment of a harness process (D102). Built from an allowlist, never inherited whole:
// Ducter's own process may hold keys (a server's unit used to load them from <dataDir>/env, a
// developer's shell exports a few), and none of them reach a harness unless that harness signs
// in with it (HARNESS_KEYS).
//
// What a child gets:
//   - the basics every program needs: PATH, HOME, user, locale, terminal, temp folder, time
//     zone, XDG folders, proxies and CA bundles, the SSH agent socket, common toolchain homes;
//   - Ducter's own non-secret DUCTER_* settings;
//   - its harness's own non-secret settings (CLAUDE_* / ANTHROPIC_* for Claude Code, CODEX_* /
//     OPENAI_* for Codex, PI_* for pi, DSH_* for DeepSeek Harness);
//   - the keys HARNESS_KEYS grants that harness, from the environment or Ducter's key file;
//   - D940: what the person's login shell adds (login-env.ts), every name of it, as their own
//     terminal gives every agent; laid over the process environment, its PATH first;
//   - whatever the session spec sets explicitly (Ducter's own, e.g. DSH_HOME).
// Everything else, and every other secret-shaped name, is removed.
//
// OAR starts each child from the host's environment plus an overlay (a string sets, null
// removes: shared/environment.js sessionEnvironment), so the result is that overlay: a null
// for every inherited variable left out, a value where it differs. A variable kept unchanged is
// not repeated, so OAR's own removals (Claude Code's parent-session markers) still apply.
import { HARNESS_KEYS, type HarnessId } from "@ducter/protocol";
import { isSecretName } from "@ducter/protocol/src/keys.ts";
import { WINDOWS_BASICS, joinPathDirs, nameIn, pathDirs, type OsPlatform } from "@ducter/protocol/src/os-env.ts";
import { withGitLongPaths } from "@ducter/protocol/src/tool-env.ts";

type Env = Record<string, string | null | undefined>;

/** Named basics every harness child keeps. Adding one is a one-line change; never add a secret. */
const BASE = new Set([
  "PATH", "HOME", "USER", "LOGNAME", "SHELL", "LANG", "LANGUAGE", "TERM", "COLORTERM", "TERM_PROGRAM",
  "TMPDIR", "TMP", "TEMP", "TZ", "NO_COLOR", "FORCE_COLOR", "EDITOR", "VISUAL", "PAGER",
  "SSH_AUTH_SOCK", "DISPLAY", "WAYLAND_DISPLAY", "DBUS_SESSION_BUS_ADDRESS",
  "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "no_proxy", "all_proxy",
  "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR", "REQUESTS_CA_BUNDLE", "CURL_CA_BUNDLE",
  "GOPATH", "GOROOT", "GOBIN", "CARGO_HOME", "RUSTUP_HOME", "BUN_INSTALL", "DENO_INSTALL", "NVM_DIR", "NVM_BIN",
  "PNPM_HOME", "VOLTA_HOME", "JAVA_HOME", "PYENV_ROOT", "VIRTUAL_ENV", "CONDA_PREFIX", "GEM_HOME", "GEM_PATH",
  "ASDF_DIR", "ASDF_DATA_DIR", "MISE_DATA_DIR", "HOMEBREW_PREFIX", "HOMEBREW_CELLAR", "HOMEBREW_REPOSITORY",
  "ANDROID_HOME", "ANDROID_SDK_ROOT", "DEVELOPER_DIR", "SDKROOT", "XPC_FLAGS", "__CF_USER_TEXT_ENCODING",
]);
const BASE_PREFIX = /^(?:LC_|XDG_|GIT_)/;

/** Each harness's own settings (non-secret names only; its keys come from HARNESS_KEYS). */
const HARNESS_CONFIG: Record<HarnessId, RegExp> = {
  "claude-code": /^(?:CLAUDE_|ANTHROPIC_|DISABLE_|ENABLE_|MAX_THINKING_TOKENS$|MCP_TIMEOUT$|MCP_TOOL_TIMEOUT$)/,
  // BROWSER_USE_ACCESS_*: the Codex desktop app's browser access host, when Ducter itself was
  // started under the app (D130; protocol native-browser.ts). A pipe path, an id and a public key.
  codex: /^(?:CODEX_|OPENAI_|BROWSER_USE_ACCESS_(?:PIPE_PATH|EXECUTOR_ID|VERIFYING_IDENTITY)$)/,
  pi: /^PI_/,
  // D783: where dsh is, when the person (or Ducter, for the copy it installed) names one.
  "deepseek-harness": /^(?:OAR_DSH_BIN$|DSH_)/,
  // D416: where agy is and keeps its state (OAR_ANTIGRAVITY_BIN, GEMINI_HOME) and its own AGY_* switches.
  antigravity: /^(?:OAR_ANTIGRAVITY_BIN$|GEMINI_HOME$|AGY_|ANTIGRAVITY_)/,
  // D600: where the SDK may find Cursor's own non-secret switches; CURSOR_API_KEY is granted separately.
  cursor: /^(?:OAR_CURSOR_BIN$|CURSOR_)/,
  // D600: Devin's own bin override and non-secret switches; WINDSURF_API_KEY is granted separately.
  devin: /^(?:OAR_DEVIN_BIN$|DEVIN_|WINDSURF_)/,
  // D600: Kimi's own home, switches and install folder; its OAuth credential is not an env key.
  kimi: /^(?:OAR_KIMI_BIN$|KIMI_|KIMI_CODE_)/,
  // D600: OpenCode's own switches and bin override; OPENCODE_API_KEY is granted separately.
  opencode: /^(?:OAR_OPENCODE_BIN$|OPENCODE_)/,
  // D625: Dim's own bin override and non-secret switches; its home is chosen by --home in
  // launchArgs, and provider keys for a --model-config file ride in the session's env by name.
  dim: /^(?:OAR_DIM_BIN$|DIM_|DIMCODE_)/,
  // D996: Bub's bin override and its own settings (BUB_HOME, BUB_MODEL, BUB_*_API_BASE, the ACP
  // server's switches); its keys are secret-shaped and granted by name (HARNESS_KEYS.bub).
  bub: /^(?:OAR_BUB_BIN$|BUB_)/,
  // D1299: where grok is and keeps its state (GROK_HOME, GROK_BIN_DIR) and its own switches; XAI_API_KEY is granted separately.
  grok: /^(?:OAR_GROK_BIN$|GROK_)/,
};

/** Whether a name a harness inherited may stay in its process (keys excepted: see grants). */
export function allowedFor(harness: HarnessId, name: string, platform: OsPlatform = process.platform): boolean {
  if (BASE.has(name)) return true;
  // Windows names its basics its own way and in its own case (Path, SystemRoot, USERPROFILE…);
  // the same principle (only what a program needs), matched the way Windows matches.
  if (platform === "win32" && nameIn(WINDOWS_BASICS, name, platform)) return true;
  // git's GIT_CONFIG_KEY_n is a config name, not a credential (D684's core.longpaths and
  // anything the person set); the secret-shaped rule would drop it.
  if (/^GIT_CONFIG_(?:COUNT|KEY_\d+|VALUE_\d+)$/.test(name)) return true;
  if (isSecretName(name)) return false;
  if (BASE_PREFIX.test(name)) return true;
  if (name.startsWith("DUCTER_")) return name !== "DUCTER_PARENT_PID";
  return HARNESS_CONFIG[harness].test(name);
}

export interface ChildEnvInput {
  /** The environment Ducter itself runs with (default process.env). */
  inherited?: Record<string, string | undefined>;
  /** The port's overlay (Ducter's own, per port), applied after `login`. */
  overlay?: Env;
  /**
   * D940: the person's login-shell layer (login-env.ts, never on Windows), applied to `inherited`
   * first; its names pass the allowlist. Its PATH goes first, then the inherited one's folders.
   */
  login?: Record<string, string>;
  /** Inherited PATH folders that stay ahead of the login shell's (D386's preferred nmem folder). */
  pathFirst?: readonly string[];
  /** Ducter's keys (readKeys(dataDir)); only the granted ones are passed. */
  keys?: Record<string, string>;
  /** Extra key names this session may receive (Codex's custom provider env_key). */
  grants?: readonly string[];
  /** Set by Ducter for this session (spec.env, DSH_HOME, ...): passed as is. */
  explicit?: Env;
  /** The platform whose environment names are matched (default process.platform; tests pass "win32"). */
  platform?: OsPlatform;
}

/**
 * D940: `inherited` with the login shell's layer laid over it: its values set, its PATH first, then
 * the inherited PATH's folders (`pathFirst`, the ones that must stay ahead, before both).
 */
export function withLogin(inherited: Record<string, string | undefined>, login: Record<string, string> | undefined, pathFirst: readonly string[] = [], platform: OsPlatform = process.platform): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(inherited)) if (typeof v === "string") out[k] = v;
  for (const [k, v] of Object.entries(login ?? {})) if (k !== "PATH") out[k] = v;
  if (login?.PATH) {
    const app = pathDirs(out, platform);
    out.PATH = joinPathDirs([...app.filter((d) => pathFirst.includes(d)), ...pathDirs({ PATH: login.PATH }, platform), ...app], platform);
  }
  return out;
}

/** The full environment a harness child ends up with (what OAR's overlay produces). */
export function childEnvironment(harness: HarnessId, i: ChildEnvInput = {}): Record<string, string> {
  const merged: Record<string, string> = {};
  const platform = i.platform ?? process.platform;
  Object.assign(merged, withLogin(i.inherited ?? process.env, i.login, i.pathFirst, platform));
  for (const [k, v] of Object.entries(i.overlay ?? {})) {
    if (v === null) delete merged[k];
    else if (typeof v === "string") merged[k] = v;
  }
  const grants = new Set([...HARNESS_KEYS[harness], ...(i.grants ?? [])].filter((k) => !k.startsWith("DUCTER_")));
  const out: Record<string, string> = {};
  const login = new Set(Object.keys(i.login ?? {}));
  for (const [k, v] of Object.entries(merged)) if (allowedFor(harness, k, platform) || grants.has(k) || login.has(k)) out[k] = v;
  for (const k of grants) if (!out[k] && i.keys?.[k]) out[k] = i.keys[k]!;
  for (const [k, v] of Object.entries(i.explicit ?? {})) {
    if (v === null) delete out[k];
    else if (typeof v === "string") out[k] = v;
  }
  // D684 (#270): agents run their own git in a worktree; a Windows child needs long paths.
  return platform === "win32" ? withGitLongPaths(out, platform) : out;
}

/** The same, as an OAR SessionOptions.env overlay on top of `inherited`. */
export function childEnvOverlay(harness: HarnessId, i: ChildEnvInput = {}): Record<string, string | null> {
  const inherited = i.inherited ?? process.env;
  const want = childEnvironment(harness, { ...i, inherited });
  const out: Record<string, string | null> = {};
  for (const k of new Set([...Object.keys(inherited), ...Object.keys(i.login ?? {}), ...Object.keys(i.overlay ?? {}), ...Object.keys(i.explicit ?? {})])) {
    if (!(k in want)) out[k] = null;
  }
  for (const [k, v] of Object.entries(want)) if (inherited[k] !== v) out[k] = v;
  return out;
}
