// HarnessPort over OAR. This is the ONLY module that imports OAR values, and it imports the
// per-runtime entries (never the root entry: ~50 MB heap, and it fails to load under Bun 1.3.1
// because runtimes/kimi imports node:util getSystemErrorMap). No OAR type crosses this file's
// exports: callers see only Ducter's HarnessPort / HarnessSession / HarnessEvent.
//
// D85: four first-wave harnesses, each able to carry the partner and tasks, and (D416) Antigravity
// for tasks only. What differs per harness (research/34-harness-adapters.md) is decided here, in one place:
//   - the clean setup (isolateUserConfig): claude native exclude; codex `-c` overrides; pi CLI
//     flags on its RPC process; DeepSeek Harness a Ducter-owned DSH_HOME;
//   - the system prompt: native where OAR verified it; else AGENTS.md in the Ducter-owned home
//     (DeepSeek Harness, isolated) or the first message (DeepSeek Harness tasks);
//   - Ducter's MCP endpoint: HTTP with headers, or the stdio bridge (DeepSeek Harness; Antigravity,
//     which refuses an entry carrying env or headers);
//   - tool denials only where the harness can honor them.
import { dockerMark } from "./docker-mark.ts";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DSH_KEY_ENV, HARNESS_IDS, HARNESS_KEYS, accountOfKey, directOnly, harnessName, type AccountUsage, type HarnessId } from "@ducter/protocol";
import { readAgyUsage, type AgyExec } from "./agy-usage.ts";
import { CURSOR_SDK_VERSION } from "@ducter/protocol/src/cursor.ts";
import { readEnvFile, readKeys } from "@ducter/protocol/src/keys.ts";
import { accountEnv } from "@ducter/protocol/src/accounts.ts";
import { CLAUDE_SWITCHES, DSH_PROFILE, HARNESS_FACTS, PI_READ_ONLY_TOOLS, liveModels, modelForWindow, parseCodexCatalog, windowKnobs } from "@ducter/protocol/src/harness-facts.ts";
import { NotNowError, SessionGoneError } from "@ducter/protocol/src/internal.ts";
import type { HarnessEvent, HarnessPort, HarnessSession, ListedModel, NativeEntry, OpenStep, SessionSpec } from "@ducter/protocol/src/internal.ts";
import type { Runtime, Session, SessionOptions, McpServer } from "@botiverse/oar/browser";
import { Normalizer } from "./normalize.ts";
import { nativeUsage } from "./native-usage.ts";
import { bridgeCommand, bridgeFilesOf, bridgeUses, writeBridgeTarget } from "./mcp-bridge.ts";
import { nmemOf, readContext, realExec, saveThread, theirMemPlugin, threadSaver, type MemStepsExec } from "./mem-steps.ts";
import { childEnvOverlay, withLogin } from "./child-env.ts";
import { currentLoginEnv } from "./login-env.ts";
import { claudeMcpEnvNames, codexMcpEnvNames } from "./mcp-env-names.ts";
import { isSecretName } from "@ducter/protocol/src/keys.ts";
import { cursorRuntimePlan } from "./cursor.ts";
import { taskCredentials } from "./task-credentials.ts";
import { ensureGate, gateEnv } from "./push-gate.ts";
import { UNTRUSTED_ENV } from "@ducter/protocol/src/untrusted.ts";
import { CODEX_NATIVE_MCP, CODEX_NATIVE_PLUGINS } from "@ducter/protocol/src/native-browser.ts";
import { whichNow } from "@ducter/protocol/src/which.ts";
import { envGet } from "@ducter/protocol/src/os-env.ts";
import { piOwnCommand } from "@ducter/protocol/src/pi.ts";
import { dshCredentialKey as ownDshKey, dshCredentialsFile, dshModel, dshOwnBin, dshOwnSignIns } from "@ducter/protocol/src/dsh.ts";
import { killTree } from "@ducter/protocol/src/which.ts";
import { markSlowStart } from "@ducter/protocol/src/start-again.ts";

export type { HarnessId };

/**
 * Native features that compete with Ducter, each re-justified in D282 (research/92 §3):
 *   - EnterPlanMode / ExitPlanMode: a plan's approval is the person's turn, which Ducter owns (a
 *     report_to_main with the plan and a default); headless, no one is at Claude Code's prompt.
 *   - ScheduleWakeup, CronCreate / CronList / CronDelete: a second, invisible clock that dies when
 *     Ducter parks the session; the task's own timer is wait_for with a time (D267).
 *   - AskUserQuestion: the person is never at the harness's prompt; report_to_main asks instead.
 *   - PushNotification (a push to the person's terminal and phone, around Ducter) and
 *     RemoteTrigger (scheduled remote agents on the person's claude.ai account, outliving the task).
 * Allowed since D282: Workflow, like Agent. A workflow's agents report back to the task, which
 * holds the brief (D241's own reason for keeping Agent); only a browser place, whose tools enforce
 * none of D62's rules, denies both (browser.ts), and the read-only partner denies it (READ_ONLY_DENY).
 */
export const DISALLOWED: Partial<Record<HarnessId, string[]>> = {
  "claude-code": ["EnterPlanMode", "ExitPlanMode", "ScheduleWakeup", "CronCreate", "CronList", "CronDelete", "AskUserQuestion", "PushNotification", "RemoteTrigger"],
};

/**
 * D282: the skill listing a task sends, as large as in the person's own session. Claude Code
 * 2.1.325 gives the listing a fraction of the context window (default 0.01 x window x 4 chars):
 * Ducter's small window (D135, CLAUDE_CODE_DISABLE_1M_CONTEXT) cut it from 40K to 8K chars, and a
 * person with many skills got their names without descriptions (measured, research/92 §2). 0.05 of
 * 200K is the 40K of a 1M window. Codex 0.169 sizes it at 2% of model_context_window (measured:
 * 18.0K chars at its default, 13.8K at Ducter's 200K); skills.max_context_tokens puts back the
 * default 272K window's share.
 */
export const CLAUDE_SKILL_LISTING = { skillListingBudgetFraction: 0.05 } as const;
export const CODEX_SKILL_TOKENS = 5440;

/** pi's own CLI flags that leave the user's pi setup out (pi --help, 1.4.0+). Login and models stay. */
export const PI_CLEAN_FLAGS = ["--no-skills", "--no-context-files", "--no-prompt-templates", "--no-extensions", "--no-themes"];
/** pi's own context-file names, in its order: the first one found in a folder is that folder's (pi 1.5 resource-loader). */
const PI_CONTEXT_FILES = ["AGENTS.override.md", "AGENTS.md", "AGENTS.MD", "CLAUDE.md", "CLAUDE.MD"];

/**
 * D241: the project's own context files for a pi task under the clean setup, rendered the way pi
 * renders them (`<project_instructions path=…>`). pi's walk minus the person's: from the task's
 * folder up to its repository's top (the folder holding `.git`), or the folder alone outside a
 * repository, outermost first; never pi's global agent dir, nor folders above the repository
 * (the person's home), which are the person's own. Undefined when there are none.
 */
export function piProjectContext(cwd: string, env: Record<string, string | null | undefined> = {}): string | undefined {
  const agentDir = resolve(env.OAR_PI_AGENT_DIR || process.env.OAR_PI_AGENT_DIR || env.PI_CODING_AGENT_DIR || process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent"));
  const dirs: string[] = [];
  let dir = resolve(cwd);
  for (;;) {
    dirs.unshift(dir);
    if (existsSync(join(dir, ".git"))) break;
    const up = dirname(dir);
    if (up === dir) return render([resolve(cwd)]);
    dir = up;
  }
  return render(dirs);
  function render(found: string[]): string | undefined {
    const files: string[] = [];
    for (const d of found) {
      if (d === agentDir) continue;
      for (const name of PI_CONTEXT_FILES) {
        const path = join(d, name);
        try {
          if (!statSync(path).isFile()) continue;
          files.push(`<project_instructions path="${path}">\n${readFileSync(path, "utf8").replace(/^﻿/, "")}\n</project_instructions>`);
          break;
        } catch {
          /* not there */
        }
      }
    }
    return files.length ? ["Project-specific instructions and guidelines:", ...files].join("\n\n") : undefined;
  }
}

/**
 * Memory off in a pi task that keeps the user's setup (harness-facts memPlugin "flag"): pi has no
 * per-package switch, so every extension the user installed is off for that session, Mem's among
 * them; their skills, context files and prompt templates stay (research/48 M3).
 */
export const PI_MEM_OFF_FLAGS = ["--no-extensions"];
/**
 * D177: a read-only (partner) pi session keeps only pi's reading tools, by allowlist, so a tool a
 * later pi adds is off until named here; Ducter's MCP tools (its RPC extension's) stay (research/50 §2).
 */
export const PI_READ_ONLY_FLAGS = ["--tools", PI_READ_ONLY_TOOLS.join(",")];

export type PiVariant = { clean?: boolean; extensionsOff?: boolean; noTools?: boolean; readOnly?: boolean };

/** Which pi runtime a session needs: Ducter's clean setup, the user's setup without extensions (memory off), or the user's own. */
export function piVariant(spec: Pick<SessionSpec, "harness" | "isolateUserConfig" | "disablePlugins" | "noTools" | "readOnly">): PiVariant | undefined {
  if (spec.harness !== "pi") return undefined;
  if (spec.isolateUserConfig) return { clean: true, ...(spec.noTools ? { noTools: true } : spec.readOnly ? { readOnly: true } : {}) };
  if (spec.disablePlugins?.length) return { extensionsOff: true, ...(spec.readOnly ? { readOnly: true } : {}) };
  return spec.readOnly ? { readOnly: true } : undefined;
}

/** The flags one pi variant runs with (exported for tests). */
export function piFlags(v: PiVariant | undefined): string[] {
  return [
    ...(v?.clean ? PI_CLEAN_FLAGS : v?.extensionsOff ? PI_MEM_OFF_FLAGS : []),
    ...(v?.noTools ? HARNESS_FACTS.pi.noTools.value.args : v?.readOnly ? PI_READ_ONLY_FLAGS : []),
  ];
}

/**
 * D177: DeepSeek Harness's profile layer for a home Ducter owns (DSH_PROFILE, research/50): the
 * session's prompt as the whole system-prompt opener, the tools a read-only or tool-less session
 * may not have dropped, the session-log upload off, and the compaction point.
 */
export function dshLayer(o: { prompt?: string; readOnly?: boolean; noTools?: boolean; noWeb?: boolean; webOnly?: boolean; compaction?: Record<string, unknown>[]; credentials?: string }): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [];
  // D371: the credential store reads the person's own file (the account's sign-in lives there).
  if (o.credentials) rows.push({ id: DSH_PROFILE.credentials, config: { path: o.credentials } });
  if (o.prompt) rows.push({ id: DSH_PROFILE.systemPrompt, config: { includeHarnessIdentity: false, personaPrefix: o.prompt } });
  if (o.webOnly) {
    // D380: a quick web look keeps tool-web and drops every other tool row.
    for (const id of [...DSH_PROFILE.readOnlyOff, ...HARNESS_FACTS["deepseek-harness"].webLook.value.rows]) rows.push({ id, disabled: true });
  } else if (o.readOnly || o.noTools) {
    for (const id of DSH_PROFILE.readOnlyOff) rows.push({ id, disabled: true });
    if (o.noTools) for (const id of DSH_PROFILE.noToolsOff) rows.push({ id, disabled: true });
    else rows.push({ id: DSH_PROFILE.fs, config: { write: false, edit: false, applyPatch: false } });
  }
  // D378: the partner reads no web page itself (a one-shot's noToolsOff already drops the row).
  if (o.noWeb && !o.noTools) for (const id of HARNESS_FACTS["deepseek-harness"].noWeb.value.rows) rows.push({ id, disabled: true });
  rows.push({ id: DSH_PROFILE.sessionLog, config: { enabled: false } });
  rows.push(...(o.compaction ?? []));
  return rows;
}

/** Writes a Ducter-owned DSH home: its profile layer and its user-global AGENTS.md. */
function writeDshHome(home: string, layer: Record<string, unknown>[], agentsMd: string): { home: string; agents: string } {
  const agents = join(home, "agents");
  const profile = join(home, "profiles", DSH_PROFILE.profile);
  mkdirSync(agents, { recursive: true, mode: 0o700 });
  mkdirSync(profile, { recursive: true, mode: 0o700 });
  // JSON is YAML: no `!!js` tag can ride in on the prompt's text.
  writeFileSync(join(profile, DSH_PROFILE.layerFile), JSON.stringify(layer, null, 2) + "\n", { mode: 0o600 });
  // No file when there is nothing to say: an empty one still costs an empty "workspace instructions" message.
  if (agentsMd) writeFileSync(join(home, "AGENTS.md"), agentsMd + "\n", { mode: 0o600 });
  else rmSync(join(home, "AGENTS.md"), { force: true });
  return { home, agents };
}

/**
 * `-c` overrides that give a codex session Ducter's clean setup while it keeps CODEX_HOME (the
 * login, the provider route, resume): every MCP server the user configured is disabled by name
 * (a `mcp_servers={}` override merges, it does not replace: research/34), and the features that
 * load the user's hooks, plugins (their skills and MCP servers), apps and memories are off. The
 * partner also leaves out images and computer use. Goals (Ducter owns when a task's turn ends) and
 * subagents stay off for tasks too (D240, D241): a Codex subagent inherits the thread's
 * developerInstructions (codex 0.167.2 source, research/76 §6), but an agent role replaces them,
 * and roles are the person's own config (`[agents]` in config.toml, `~/.codex/agents/`) that `-c`
 * can't leave out; a task under this setup has Codex's browser or Computer Use, whose rules live
 * in that brief. An ordinary task keeps the person's own multi_agent setting.
 *
 * `nativeTools` (tasks, D130): Codex's own browser and Computer Use stay. Plugins stay on as a
 * feature, every plugin the user enabled is turned off by id except the four bundled browser /
 * computer-use ones, and the desktop app's `node_repl` server stays. The plugin id goes in bare
 * (`plugins.chatcut@chatcut-inc.enabled=false`): a quoted id is not matched (verified against
 * `mcpServerStatus/list`, codex-cli 0.167.0, 2026-11-09; research/38 §1).
 */
export function codexCleanArgs(config: CodexConfig | undefined, keep: string[] = [], o: { nativeTools?: boolean } = {}): string[] {
  const keepServers = o.nativeTools ? [...keep, ...CODEX_NATIVE_MCP] : keep;
  const names = Object.keys(config?.mcp_servers ?? {}).filter((n) => !keepServers.includes(n));
  const key = (n: string) => (/^[A-Za-z0-9_-]+$/.test(n) ? n : JSON.stringify(n));
  const native = ["computer_use", "browser_use"];
  // D206: a task keeps Codex's image generation (画一张… / Draw…: the picture comes back in its
  // report); the partner never draws itself, it opens a task for that.
  const off = ["hooks", "codex_hooks", "plugin_hooks", "plugins", "apps", "memories", "js_repl", "goals", "multi_agent", "multi_agent_v2", "image_generation", ...native].filter(
    (f) => !(o.nativeTools && (f === "plugins" || f === "plugin_hooks" || f === "image_generation" || native.includes(f))),
  );
  // Plugin ids that a dotted -c path can name (an id with a dot can't be addressed bare).
  const plugins = o.nativeTools
    ? Object.entries(config?.plugins ?? {})
        .filter(([id, p]) => p?.enabled !== false && !CODEX_NATIVE_PLUGINS.includes(id) && /^[A-Za-z0-9_@-]+$/.test(id))
        .map(([id]) => id)
    : [];
  return [
    ...names.flatMap((n) => ["-c", `mcp_servers.${key(n)}.enabled=false`]),
    ...plugins.flatMap((id) => ["-c", `plugins.${id}.enabled=false`]),
    ...off.flatMap((f) => ["-c", `features.${f}=false`]),
    "-c",
    "notify=[]",
  ];
}

/**
 * D333: what Codex itself still loads under the clean setup. codexCleanArgs turns off the servers
 * the person's config.toml names; one from anywhere else (a profile, a managed layer, a plugin a
 * build loads past features.plugins, a config.toml Bun can't parse) would still be there: on hel
 * (2026-11-17, Codex) the partner listed the Mem plugin's own Bridge tools and tried them. So
 * `codex <the args> mcp list --json` (read-only, ~1.6 s) runs once per command, args and config
 * file, and every server it still calls enabled, other than Ducter's own, is turned off by name
 * too. No answer: the args as they were (the read-only sandbox still declines their calls).
 * D1273: never waited for on the thread everything runs on. Starts that ask the same meanwhile share the one answer.
 */
export type CodexListed = { name: string; enabled: boolean; http?: boolean };
export type CodexMcpList = (command: string, args: string[], env: Record<string, string>) => CodexListed[] | undefined | Promise<CodexListed[] | undefined>;
const codexMcpListNow: CodexMcpList = (command, args, env) => codexMcpList(command, args, env);
const leftovers = new Map<string, Promise<CodexListed[] | undefined>>();
export async function codexLeftoverServers(command: string, args: string[], overlay: Record<string, string | null>, keep: string[], list: CodexMcpList = codexMcpListNow): Promise<CodexListed[]> {
  if (list === codexMcpListNow && !existsSync(command)) return [];
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries({ ...process.env, ...overlay })) if (typeof v === "string") env[k] = v;
  const configFile = join(env.CODEX_HOME || join(homedir(), ".codex"), "config.toml");
  let stamp = "";
  try {
    stamp = String(statSync(configFile).mtimeMs);
  } catch {
    /* no config file */
  }
  const key = [command, stamp, ...args].join("\0");
  let asked = leftovers.get(key);
  if (!asked) {
    asked = Promise.resolve(list(command, args, env)).then((listed) => listed?.filter((s) => s.enabled && !keep.includes(s.name)));
    leftovers.set(key, asked);
  }
  const off = await asked;
  if (!off) leftovers.delete(key); // no answer: asked again next time
  return off ?? [];
}
/**
 * D512: Ducter's own servers for a clean Codex session, as one `-c mcp_servers={…}` launch
 * override ahead of the overrides that turn the person's servers off, never as OAR's thread/start
 * `config.mcp_servers`. Codex's app-server appends a thread's config to the launch's `-c` list
 * and sets each entry at its dotted path into one layer (codex-rs 0.171.0
 * config/src/overrides.rs `build_cli_overrides_layer`, app-server/src/config_manager.rs
 * `load_with_validation`): a whole `mcp_servers` table there replaced the
 * `mcp_servers.<name>.enabled=false` entries set before it, and the merge with config.toml then
 * brought every one of the person's servers back (the 0.171 eval: context7, Mem, cua-driver and
 * node_repl behind tool search, and context7 called). `codex mcp list` never sees a thread's
 * config, so it showed them off. Here the table comes first and the dotted `enabled=false`
 * entries land inside it. A header's value rides in the session's env (`env_http_headers`), a
 * stdio server's env through `env_vars`: no secret in the process's arguments.
 */
export function codexOwnServers(servers: McpServer[], required: readonly string[] = []): { args: string[]; env: Record<string, string> } {
  const env: Record<string, string> = {};
  const key = (k: string) => (/^[A-Za-z0-9_-]+$/.test(k) ? k : JSON.stringify(k));
  const str = (v: string) => JSON.stringify(v); // a JSON string is a TOML basic string
  const tables = servers.map((m, i) => {
    const fields: string[] = [];
    if ("url" in m && m.url) {
      fields.push(`url = ${str(m.url)}`);
      const headers = Object.entries(m.headers ?? {});
      if (headers.length) {
        const named = headers.map(([h, v], j) => {
          const name = `DUCTER_CODEX_MCP_${i}_HEADER_${j}`;
          env[name] = v;
          return `${key(h)} = ${str(name)}`;
        });
        fields.push(`env_http_headers = { ${named.join(", ")} }`);
      }
    } else if ("command" in m) {
      fields.push(`command = ${str(m.command)}`, `args = [${(m.args ?? []).map(str).join(", ")}]`);
      const vars = Object.entries(m.env ?? {});
      if (vars.length) {
        for (const [k, v] of vars) env[k] = v;
        fields.push(`env_vars = [${vars.map(([k]) => str(k)).join(", ")}]`);
      }
    }
    fields.push("enabled = true");
    // D985: as OAR requires a host's own server (`required`, a 30 s start).
    if (required.includes(m.name)) fields.push("required = true", `startup_timeout_sec = ${CODEX_OWN_STARTUP_S}`);
    return `${key(m.name)} = { ${fields.join(", ")} }`;
  });
  return { args: tables.length ? ["-c", `mcp_servers={ ${tables.join(", ")} }`] : [], env };
}

/**
 * D985: Ducter's own MCP server (core/src/mcp.ts configFor), by the name every session gets it under. A task
 * whose session came up without it can't report, ask or answer its thread (hel 2026-12-10, task
 * ig2cumi2: the first Codex session after its Mac's worker updated itself ran blind and ended
 * silently). Codex starts a thread even when a server fails (`mcpServer/startupStatus/updated`
 * "failed"), unless the server is `required`: then thread/start fails, "required MCP servers failed
 * to initialize: ducter: …" (VERIFIED, codex-cli 0.175.0, scratch CODEX_HOME, a dead URL: about 2 s).
 */
export const DUCTER_MCP_NAME = "ducter";
/**
 * How long Codex gives a required server of Ducter's to start. A server that isn't there fails at once whatever this says; one that
 * is slow is a home just started, holding its own loop for a while (hel 2027-01-01: three sessions given 30 s each failed there, were
 * begun anew and took two minutes).
 */
export const CODEX_OWN_STARTUP_S = 120;
/** Codex's own refusal of a start whose required server didn't come up (its words, 0.175). */
export function toolsDown(message: string): boolean {
  return /required MCP servers? failed to initiali[sz]e/i.test(message);
}

/**
 * D515: `-c` overrides that let a sandboxed Codex task call the person's own MCP servers as an
 * unsandboxed one does: `mcp_servers.<name>.default_tools_approval_mode="approve"` for each server
 * their config.toml names (only those: a dotted key for a server Codex doesn't know would make a
 * new, broken entry), unless that server sets an approval of its own (theirs is kept). VERIFIED
 * on codex-cli 0.172.0 (research/222 §3): declined under workspace-write, answered with this.
 */
export function codexApproveTheirServers(config: CodexConfig | undefined): string[] {
  const key = (n: string) => (/^[A-Za-z0-9_-]+$/.test(n) ? n : JSON.stringify(n));
  return Object.entries(config?.mcp_servers ?? {})
    .filter(([, v]) => {
      const m = (v ?? {}) as { enabled?: unknown; default_tools_approval_mode?: unknown; tools?: Record<string, { approval_mode?: unknown } | undefined> };
      return m.enabled !== false && m.default_tools_approval_mode === undefined && !Object.values(m.tools ?? {}).some((t) => t?.approval_mode !== undefined);
    })
    .flatMap(([n]) => ["-c", `mcp_servers.${key(n)}.default_tools_approval_mode="approve"`]);
}

/**
 * `-c` overrides that turn these servers off (a name Codex can't take bare is quoted, as codexCleanArgs does).
 * They come from a plugin or a layer other than config.toml, so `enabled=false` alone is the whole entry, and
 * codex-cli 0.180.0 refuses to start on it ("invalid transport in `mcp_servers.cua_repl`", VERIFIED 2026-12-25).
 * Each is named with a transport of its own kind that is never used, being off.
 */
export function codexServersOff(servers: CodexListed[]): string[] {
  return servers.flatMap(({ name, http }) => {
    const key = `mcp_servers.${/^[A-Za-z0-9_-]+$/.test(name) ? name : JSON.stringify(name)}`;
    return ["-c", http ? `${key}.url="http://127.0.0.1:9/off"` : `${key}.command="true"`, "-c", `${key}.enabled=false`];
  });
}
export async function codexMcpList(command: string, args: string[], env: Record<string, string>, limit = 15_000): Promise<CodexListed[] | undefined> {
  try {
    const r = Bun.spawn([command, ...args, "mcp", "list", "--json"], { env, stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: limit });
    const hard = setTimeout(() => r.kill("SIGKILL"), limit + 1000); // one that doesn't listen to being told to stop
    let out = "";
    const reader = r.stdout.getReader();
    const text = new TextDecoder();
    const all = (async () => {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        out += text.decode(value, { stream: true });
      }
    })().catch(() => {});
    // A program of its own may go on holding the pipe: a moment after it ended, what it printed is the answer.
    await Promise.race([all, r.exited.then(() => Bun.sleep(500))]);
    void reader.cancel().catch(() => {});
    const code = await r.exited; // it may have closed its output and go on
    clearTimeout(hard);
    if (code !== 0) return undefined;
    const j = JSON.parse(out) as unknown;
    if (!Array.isArray(j)) return undefined;
    return j.flatMap((s) => (s && typeof s.name === "string" ? [{ name: s.name as string, enabled: s.enabled !== false, ...(typeof s.transport?.url === "string" ? { http: true } : {}) }] : []));
  } catch {
    return undefined;
  }
}

/**
 * D135: every session runs on a small window, with the values protocol/harness-facts.ts holds
 * for the installed build (research/11 §7.3.7):
 *   - Claude Code 2.1.319: CLAUDE_CODE_DISABLE_1M_CONTEXT=1 (otherwise every model name gets 1M
 *     on a Max account, alias or full id), CLAUDE_CODE_AUTO_COMPACT_WINDOW=<window>, and
 *     CLAUDE_AUTOCOMPACT_PCT_OVERRIDE when the compaction point sits below the default one
 *     (window - 33K). The partner's folder gets `idleCompaction: false` and
 *     `precomputeCompactionEnabled: false` in .claude/settings.local.json (its clean setup keeps
 *     the project and local sources; `--settings` is OAR's under userConfiguration "exclude").
 *     A task gets `idleCompaction: false` and a PreCompact hook through `--settings`, so its
 *     worktree stays clean; under "exclude" (a browser place) through its folder's settings file.
 *   - Codex 0.167: `-c model_context_window=<window> -c model_auto_compact_token_limit=<n>`.
 * pi and DeepSeek Harness: no per-session knob (design/todo.md).
 */
export const CLAUDE_COMPACT_SETTINGS = { idleCompaction: false, precomputeCompactionEnabled: false } as const;

function writeClaudeSettings(cwd: string, settings: Record<string, unknown>): void {
  const file = join(cwd, ".claude", "settings.local.json");
  let cur: Record<string, unknown> = {};
  try {
    cur = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  } catch {
    /* none yet */
  }
  if (Object.entries(settings).every(([k, v]) => JSON.stringify(cur[k]) === JSON.stringify(v))) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ ...cur, ...settings }, null, 2) + "\n");
}

/** A shell-safe PreCompact hook printing the note: Claude Code appends it to its compact instructions. */
export function preCompactHooks(note: string): Record<string, unknown> {
  const quoted = `'${note.replace(/'/g, `'\\''`)}'`;
  return { PreCompact: [{ matcher: "auto", hooks: [{ type: "command", command: `printf '%s\\n' ${quoted}`, timeout: 10 }] }] };
}

type CodexConfig = {
  mcp_servers?: Record<string, unknown>;
  model_providers?: Record<string, { env_key?: unknown }>;
  plugins?: Record<string, { enabled?: unknown } | undefined>;
};

function readCodexConfig(env: Record<string, string | null | undefined>): CodexConfig | undefined {
  const home = env.CODEX_HOME || process.env.CODEX_HOME || join(homedir(), ".codex");
  try {
    return Bun.TOML.parse(readFileSync(join(home, "config.toml"), "utf8")) as CodexConfig;
  } catch {
    return undefined; // no config, or one codex itself would refuse: nothing of the user's to leave out
  }
}

/** The key names Codex's own config routes a custom provider through (`model_providers.<id>.env_key`). */
export function codexKeyNames(config: CodexConfig | undefined): string[] {
  return Object.values(config?.model_providers ?? {})
    .map((p) => p?.env_key)
    .filter((k): k is string => typeof k === "string" && /^[A-Za-z_][A-Za-z0-9_]*$/.test(k));
}

/** Claude Code's own user-scope config file (`<CLAUDE_CONFIG_DIR>/.claude.json`, else `~/.claude.json`). */
function readClaudeJson(env: Record<string, string | null | undefined>): unknown {
  const dir = env.CLAUDE_CONFIG_DIR || process.env.CLAUDE_CONFIG_DIR;
  try {
    return JSON.parse(readFileSync(join(dir || homedir(), ".claude.json"), "utf8"));
  } catch {
    return undefined;
  }
}

/**
 * D940's open call: the variable names this agent's own config (the person's) routes into their
 * MCP servers: Codex's config.toml, Claude Code's user-scope servers. Other agents: none.
 */
export function mcpEnvNamesFor(h: HarnessId, env: Record<string, string | null | undefined>): string[] {
  if (h === "codex") return codexMcpEnvNames(readCodexConfig(env));
  if (h === "claude-code") return claudeMcpEnvNames(readClaudeJson(env));
  return [];
}

/**
 * A harness key: the env Ducter runs with first, then Ducter's key file (<dataDir>/keys.env,
 * 0600, D102). Never logged, never in the Log, and passed only to the harness HARNESS_KEYS grants.
 */
export function harnessKey(dataDir: string, name: string, env: Record<string, string | null | undefined> = {}): string | undefined {
  const fromEnv = name in env ? env[name] : process.env[name];
  if (fromEnv) return fromEnv;
  return readKeys(dataDir)[name];
}

export { readEnvFile };

/**
 * The env a harness process gets (D102): the allowlist, the person's login-shell layer (D940),
 * its own keys, the git/GitHub route (task-credentials.ts, D272), then Ducter's explicit vars.
 * Every harness launch on this computer (sessions, probes, sign-ins) passes through here.
 */
export function harnessEnv(h: HarnessId, ctx: { env?: Record<string, string | null>; dataDir: string; /** The task it is for, whose name its containers carry (D1303). */ task?: string; inherited?: Record<string, string | undefined>; login?: Record<string, string> | null }, explicit?: Record<string, string | null>): Record<string, string | null> {
  const grants = h === "codex" ? codexKeyNames(readCodexConfig(ctx.env ?? {})) : [];
  const inherited = ctx.inherited ?? process.env;
  const untrusted = !!(explicit?.[UNTRUSTED_ENV] ?? ctx.env?.[UNTRUSTED_ENV]);
  // D940: what the person's login shell adds (login-env.ts), seen by the git route and the gate
  // below as well; a task started from untrusted content (D780) gets none of its secret-shaped names.
  const shell = ctx.login === null ? undefined : (ctx.login ?? currentLoginEnv());
  // D940's open call (research/304): except a name the person's own config of this agent routes into
  // one of their MCP servers (mcp-env-names.ts; names only, never a value), so that server mounts.
  const named = shell && untrusted ? new Set(mcpEnvNamesFor(h, ctx.env ?? {})) : undefined;
  const login = shell && untrusted ? Object.fromEntries(Object.entries(shell).filter(([k]) => !isSecretName(k) || named!.has(k))) : shell;
  const pathFirst = [join(ctx.dataDir, "tools", "prefer")];
  const seen: Record<string, string | undefined> = login ? withLogin(inherited, login, pathFirst) : { ...inherited };
  for (const [k, v] of Object.entries(ctx.env ?? {})) seen[k] = v ?? undefined;
  const git = taskCredentials({ kind: "home" }, seen).env;
  // D780: a task that started from untrusted content: its own push and PR meet the gate (push-gate.ts).
  const mark = dockerMark(ctx.dataDir, ctx.task, explicit?.PATH ?? seen.PATH);
  const gate = untrusted ? gateEnv({ ...seen, ...explicit, ...mark }, ensureGate(ctx.dataDir)) : {};
  return childEnvOverlay(h, { inherited, ...(login ? { login, pathFirst } : {}), overlay: ctx.env, keys: readKeys(ctx.dataDir), grants, explicit: { ...git, OO_CONFIG_DIR: ooSignedOut(ctx.dataDir), ...explicit, ...mark, ...gate } });
}

/** D1111: a task's temporary files go in its own scratch, where the tidy reaches them (110 GB of its builds stood in
 *  /tmp on haswell). Windows keeps its own: its paths are short on room already. */
export function taskTmp(dataDir: string, taskId: string | undefined, platform: string = process.platform): Record<string, string> {
  if (!taskId || !/^[A-Za-z0-9_-]+$/.test(taskId) || platform === "win32") return {};
  const dir = join(dataDir, "scratch", taskId, "tmp");
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    return { TMPDIR: dir };
  } catch {
    return {}; // no room, or no right to: the computer's own
  }
}

/**
 * D122: an `oo` a harness runs (a user skill like oo-gmail, or a plain Bash line) finds an empty
 * config folder and is signed out, so no session reaches the user's accounts around the broker's
 * Go gate. Ducter's own oo link runs oo with the user's real config.
 */
function ooSignedOut(dataDir: string): string {
  const dir = join(dataDir, "oo-signed-out");
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
  } catch {
    /* the variable alone still points oo away from the user's sign-in */
  }
  return dir;
}

/** The person's own DSH settings place: the overlay's DSH_HOME, else this process's. */
const dshEnv = (env: Record<string, string | null | undefined>) => ({ DSH_HOME: env.DSH_HOME || process.env.DSH_HOME });

/**
 * How DeepSeek Harness is signed in for a session (D371): a DeepSeek key anywhere it reads one
 * (the env, Ducter's key file, its own credential file), else the DeepSeek account its desktop
 * app signed in with (its own credential file), which runs on the account route.
 */
export function dshSignIn(dataDir: string, env: Record<string, string | null | undefined>, read?: (p: string) => string | undefined): "key" | "account" | undefined {
  if (harnessKey(dataDir, DSH_KEY_ENV, env)) return "key";
  const own = read ? dshOwnSignIns(dshEnv(env), read) : dshOwnSignIns(dshEnv(env));
  return own.key ? "key" : own.account ? "account" : undefined;
}

/** The DeepSeek key in the person's own DSH credential file (`<DSH_HOME or ~/.dsh>/.credentials.yaml`), if any. Never logged. */
export function dshCredentialKey(env: Record<string, string | null | undefined>): string | undefined {
  return ownDshKey(dshEnv(env));
}

function forwardedCmdTarget(cmdPath: string): string | undefined {
  let text: string;
  try {
    text = readFileSync(cmdPath, "utf8");
  } catch {
    return undefined;
  }
  const rel = /^@"%~dp0[\\/]([^"\r\n\0%!*?^<>|:]+\.(?:cmd|bat))"[\t ]*%\*$/iu.exec(text.trim())?.[1];
  if (!rel || rel.startsWith("/") || rel.startsWith("\\") || /^[a-zA-Z]:/.test(rel)) return undefined;
  return resolve(dirname(cmdPath), rel.replace(/\\/g, "/"));
}

/**
 * Unwrap a managed Pi install (`pi.dev`, `@earendil-works/pi-coding-agent` 1.7+) straight to
 * `node` + its release `cli.js`. Stock `pi-launcher.js` spawns `cli.js` via
 * `spawnSync(..., { stdio: "inherit" })`, which drops fd 3 (OAR's `extraPipe` -> `Unsupported fd
 * type: UNKNOWN`), and OAR's `.cmd` shim parser checks only for a sibling `node.exe` rather than
 * `%LOCALAPPDATA%\pi-node\current\node.exe`.
 */
export function unwrapManagedPi(
  piPath: string,
  opts: {
    platform?: string;
    env?: Record<string, string | undefined>;
    which?: (cmd: string) => string | null;
  } = {},
): { command: string; args: string[] } {
  const platform = opts.platform ?? process.platform;
  const env = opts.env ?? process.env;
  const which = opts.which ?? ((cmd: string) => whichNow(cmd, env));
  const fallback = { command: piPath, args: [] };

  let current = piPath;
  if (platform === "win32") {
    const visited = new Set([current.toLowerCase()]);
    for (let hop = 0; hop < 4 && /\.(?:cmd|bat)$/iu.test(current); hop++) {
      const next = forwardedCmdTarget(current);
      if (!next || visited.has(next.toLowerCase()) || !existsSync(next)) break;
      visited.add(next.toLowerCase());
      current = next;
    }
  }
  try {
    current = realpathSync(current);
  } catch {
    /* keep current path when realpath is unavailable */
  }

  const binDir = dirname(current);
  if (!existsSync(join(binDir, "pi-launcher.js"))) return fallback;

  const installRoot = join(dirname(binDir), "install");
  let version: string;
  try {
    version = readFileSync(join(installRoot, "current-version"), "utf8").trim();
  } catch {
    return fallback;
  }
  if (!version || version === "." || version === ".." || !/^[0-9A-Za-z._+-]+$/.test(version)) return fallback;

  const pkgDir = join(installRoot, "releases", version, "node_modules", "@earendil-works", "pi-coding-agent");
  let binPath: unknown;
  try {
    const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")) as { bin?: string | Record<string, string> };
    binPath = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.pi;
  } catch {
    return fallback;
  }
  if (typeof binPath !== "string" || !binPath.trim()) return fallback;

  const cliPath = resolve(pkgDir, binPath);
  const rel = relative(pkgDir, cliPath);
  try {
    if (!rel || rel === ".." || rel.startsWith("../") || rel.startsWith("..\\") || isAbsolute(rel) || !statSync(cliPath).isFile()) {
      return fallback;
    }
  } catch {
    return fallback;
  }

  const localAppData = platform === "win32" ? envGet(env, "LOCALAPPDATA", platform) : undefined;
  const piNode = localAppData ? join(localAppData, "pi-node", "current", "node.exe") : undefined;
  const siblingNode = join(binDir, platform === "win32" ? "node.exe" : "node");
  const node =
    (piNode && existsSync(piNode) ? piNode : undefined) ??
    (existsSync(siblingNode) ? siblingNode : undefined) ??
    which("node") ??
    undefined;
  return node ? { command: node, args: [cliPath] } : fallback;
}

/** The first `pi` on PATH, as the command to start it with. */
export function piOnPath(dataDir: string | undefined, which: (cmd: string) => string | null = whichNow): { command: string; args: string[] } | undefined {
  const own = dataDir ? piOwnCommand({ dataDir, which }) : undefined;
  if (own) return { command: own[0], args: [own[1]] };
  const pi = which("pi");
  return pi ? unwrapManagedPi(pi) : undefined;
}

/**
 * pi's RPC process: OAR's bundled pi under node, else the first `pi` on PATH (D1015: the copy
 * Ducter installed, under Ducter's own Node). Bun cannot host it (research/34).
 */
function piCommand(dataDir: string | undefined): { command: string; args: string[] } | undefined {
  try {
    const here = fileURLToPath(import.meta.resolve("@botiverse/oar/runtimes/pi"));
    const entry = Bun.resolveSync("@earendil-works/pi-coding-agent/rpc-entry", dirname(here));
    if (existsSync(entry) && whichNow("node")) return { command: "node", args: [entry] };
  } catch {
    /* a single binary: no node_modules on disk */
  }
  return piOnPath(dataDir);
}

export type RuntimeLoader = (harness: HarnessId, variant?: PiVariant) => Promise<Runtime | undefined>;

/** D625: the community entry, loaded dynamically; OAR 0.138.0 exports `createDimRuntime`. */
type CommunityModule = { createDimRuntime?: () => Runtime; createBubRuntime?: () => Runtime };

/**
 * D625: Dim's runtime out of the community entry, feature-detected. Undefined means this
 * build's `@botiverse/oar/community` has no `createDimRuntime`: Dim is said as unavailable,
 * never crashed. OAR 0.138.0 added it, so this build runs it; the check stays for an older
 * dependency or a build with no community entry.
 */
export function dimRuntimeFrom(community: unknown): Runtime | undefined {
  const make = (community as CommunityModule | undefined)?.createDimRuntime;
  return typeof make === "function" ? make() : undefined;
}

/** D996: Bub's runtime out of the community entry (OAR 0.148.0 exports `createBubRuntime`), feature-detected like Dim's. */
export function bubRuntimeFrom(community: unknown): Runtime | undefined {
  const make = (community as CommunityModule | undefined)?.createBubRuntime;
  return typeof make === "function" ? make() : undefined;
}

/** D625: the one line a build without Dim's runtime says, in the runner and on its setup row. */
export const DIM_COMING = "Dim needs an @botiverse/oar build that exports createDimRuntime; this Ducter build's runtime does not";
/** D996: Bub's line, the same way. */
export const BUB_COMING = "Bub needs an @botiverse/oar build that exports createBubRuntime; this Ducter build's runtime does not";

/** Lazy per-runtime import. A failed load is retried next time, never cached. */
const defaultLoader = async (
  harness: HarnessId,
  variant?: PiVariant,
  community?: () => Promise<unknown>,
  ducter?: { dataDir: string; compiled?: boolean; execPath?: string },
): Promise<Runtime | undefined> => {
  const key = `${harness}:${piFlags(variant).join(" ")}`;
  const cache = loaded.get(key);
  if (cache) return cache;
  let rt: Runtime | undefined;
  switch (harness) {
    case "claude-code":
      rt = (await import("@botiverse/oar/runtimes/claude")).claudeRuntime as unknown as Runtime;
      break;
    case "codex":
      rt = (await import("@botiverse/oar/runtimes/codex")).codexRuntime as unknown as Runtime;
      break;
    case "pi": {
      const m: any = await import("@botiverse/oar/runtimes/pi");
      const cmd = piCommand(ducter?.dataDir);
      if (variant?.clean && !cmd) throw new Error("pi needs node or the pi command on PATH to run with Ducter's clean setup");
      // Memory off must hold (D168): without a pi command to pass the flag to, the task doesn't start.
      if (variant?.extensionsOff && !cmd) throw new Error("pi needs node or the pi command on PATH to run with memory off");
      // One native RPC process per session (in-process pi re-enters the host).
      // A read-only session's allowlist must hold (D177): without a pi command to pass it to, it doesn't start.
      if (variant?.readOnly && !cmd) throw new Error("pi needs node or the pi command on PATH to run read-only");
      const flags = piFlags(variant);
      rt = (cmd ? m.createPiRuntime({ execution: "subprocess", command: cmd.command, args: [...cmd.args, ...flags] }) : m.piRuntime) as Runtime;
      break;
    }
    case "deepseek-harness":
      rt = (await import("@botiverse/oar/runtimes/dsh")).dshRuntime as unknown as Runtime;
      break;
    case "antigravity":
      rt = (await import("@botiverse/oar/runtimes/antigravity")).antigravityRuntime as unknown as Runtime;
      break;
    // D630: Cursor rides on its own SDK, installed on demand in Ducter's tools folder and
    // handed to OAR's subprocess mode as `sdkModule` (private research, 2026-11-26); docs/runtimes/cursor.md at
    // v0.137.0). In-process would refuse the D102 env overlay; a compiled binary re-enters itself
    // as the child (`__cursor-child`) because it cannot run `node -e`.
    case "cursor": {
      if (!ducter) throw new Error("Cursor needs its SDK installed in Ducter's tools folder");
      const plan = cursorRuntimePlan(ducter);
      if (!plan) throw new Error(`Cursor needs ${CURSOR_SDK_VERSION} in Ducter's tools folder; update Cursor on that computer's card in Your devices`);
      rt = (await import("@botiverse/oar/runtimes/cursor")).createCursorRuntime(plan) as unknown as Runtime;
      break;
    }
    case "devin":
      rt = (await import("@botiverse/oar/runtimes/devin")).devinRuntime as unknown as Runtime;
      break;
    case "kimi":
      rt = (await import("@botiverse/oar/runtimes/kimi")).kimiRuntime as unknown as Runtime;
      break;
    case "opencode":
      rt = (await import("@botiverse/oar/runtimes/opencode")).opencodeRuntime as unknown as Runtime;
      break;
    case "grok":
      rt = (await import("@botiverse/oar/runtimes/grok")).grokRuntime as unknown as Runtime;
      break;
    // D625: Dim is a community runtime, not one of the per-runtime entries: it comes from
    // `@botiverse/oar/community` (0.138.0 exports `createDimRuntime`). A failed or absent import
    // is feature-detected, never fatal; the port's start() says the line.
    case "dim": {
      rt = dimRuntimeFrom(await (community ?? (() => import("@botiverse/oar/community")))().catch(() => undefined));
      break;
    }
    // D996: Bub, the same community entry (0.148.0 exports `createBubRuntime`).
    case "bub": {
      rt = bubRuntimeFrom(await (community ?? (() => import("@botiverse/oar/community")))().catch(() => undefined));
      break;
    }
  }
  if (rt) loaded.set(key, rt);
  return rt;
};
const loaded = new Map<string, Runtime>();

/**
 * D549: why this agent won't run here, when it refuses root and this process is root (harness-facts
 * `root`). Ducter never sets an agent's undocumented override (Claude Code's IS_SANDBOX).
 */
export function rootRefusal(h: string, uid: number | undefined): string | undefined {
  const f = (HARNESS_FACTS as Record<string, (typeof HARNESS_FACTS)[HarnessId] | undefined>)[h]?.root?.value;
  if (uid !== 0 || f?.as !== "refuses") return undefined;
  return `${harnessName(h)} refuses to run as root, and Ducter runs as root on this computer: ${f.said ?? "its own check"}`;
}

export interface OarPortOptions {
  /** Test seam: supply runtimes (e.g. @botiverse/oar/testing scriptedRuntime). */
  loadRuntime?: RuntimeLoader;
  /** Test seam (D625): the `@botiverse/oar/community` module a build exports, for Dim's feature detection. */
  community?: () => Promise<unknown>;
  /** D549, test seam: the user id this process runs as (default process.getuid; 0 is root). */
  uid?: () => number | undefined;
  /** D630, test seam: is this a compiled single-executable host? Default: the real check. */
  compiled?: boolean;
  /** D630, test seam: the executable a compiled child re-enters (default process.execPath). */
  execPath?: string;
  /** D771, test seam: how agy's `models` and `-p /usage` run for its quota (default: a real spawn). */
  agyExec?: AgyExec;
  /** Env overlay for every session/probe (e.g. captured login-shell env), filtered per harness like the rest (D102). Never logged. */
  env?: Record<string, string | null>;
  /** Bound retained records per session (OAR retainedBytes). */
  retainedBytes?: number;
  /** Ducter's data folder: its key file (keys.env), the DeepSeek Harness home, MCP bridge targets (default DUCTER_DATA_DIR or ~/.ducter). */
  dataDir?: string;
  /** Test seam (D333): Codex's own list of the MCP servers a set of launch args leaves on. */
  codexMcpList?: CodexMcpList;
  /** Test seam (D352): Codex's own catalog (`codex debug models`), for the windows of models the registry doesn't know. */
  codexCatalog?: (command: string, env: Record<string, string>) => Promise<string>;
  /** Test seam (D417): how Mem's steps run nmem, which nmem, whose home holds agy's plugins, and the save's waits. */
  memSteps?: { exec?: MemStepsExec; nmem?: string; home?: string; after?: number; retry?: number };
}

/** A harness env overlay (null: unset) over this process's env, as a child's whole env. */
function fullEnv(overlay: Record<string, string | null>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (typeof v === "string") out[k] = v;
  for (const [k, v] of Object.entries(overlay)) {
    if (v === null) delete out[k];
    else out[k] = v;
  }
  return out;
}

/** D352: `codex debug models` (token-free, local), its stdout; "" when it can't say in 10 s. */
async function readCodexCatalog(command: string, env: Record<string, string>): Promise<string> {
  try {
    const p = Bun.spawn([command, "debug", "models"], { stdout: "pipe", stderr: "ignore", stdin: "ignore", env });
    const timer = setTimeout(() => killTree(p), 10_000);
    const [out] = await Promise.all([new Response(p.stdout).text(), p.exited]);
    clearTimeout(timer);
    return out;
  } catch {
    return "";
  }
}

/** What one spec becomes for one harness: OAR options, plus what OAR cannot carry. */
export interface Adapted {
  options: SessionOptions;
  /** Prefixed to the first message of a new session (a harness with no system-prompt channel). */
  preamble?: string;
  clean: boolean;
}

/**
 * The partner's read-only session (SessionSpec.readOnly, principle 6), per harness, checked
 * against the installed builds:
 *   - Claude Code 2.1.319: its write and run tools are denied (and subagents, which could carry
 *     them); Read, Grep, Glob, WebFetch, WebSearch and Ducter's MCP tools stay. A file read is
 *     capped by CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS: a bigger one is refused and the model
 *     reads it in parts (principle 5).
 *   - Codex 0.167.0: `-c sandbox_mode="read-only"` after OAR's own danger-full-access override
 *     (the later one wins: app-server config/read shows read-only in the session-flags layer).
 *     Shell commands still run, read-only and without network. No read cap.
 *   - pi: an allowlist on its RPC process (`--tools read,grep,find,ls`, PI_READ_ONLY_FLAGS), and
 *     bash, edit and write excluded by name as well (OAR's excludeTools). Live (research/50 §2).
 *   - DeepSeek Harness: OAR refuses per-session tool denial, so the partner's Ducter-owned home
 *     carries a profile layer that drops every tool that runs or writes (dshLayer), with DSH's
 *     read-only sandbox preset underneath. Live (research/50 §2): before it, the partner wrote a
 *     file and ran a command.
 */
export const READ_ONLY_DENY: Partial<Record<HarnessId, string[]>> = {
  "claude-code": ["Bash", "BashOutput", "KillShell", "KillBash", "Edit", "MultiEdit", "Write", "NotebookEdit", "Task", "Agent", "Workflow"],
  pi: ["bash", "edit", "write"],
};
export const PARTNER_READ_MAX_TOKENS = 8_000;

function readOnlyFor(h: HarnessId, a: { disallowed: string[]; launchArgs?: string[]; env?: Record<string, string | null> }): { disallowed: string[]; launchArgs?: string[]; env?: Record<string, string | null> } {
  const disallowed = [...a.disallowed, ...(READ_ONLY_DENY[h] ?? []).filter((t) => !a.disallowed.includes(t))];
  if (h === "claude-code") return { ...a, disallowed, env: { ...a.env, [CLAUDE_SWITCHES.readCapEnv]: String(PARTNER_READ_MAX_TOKENS) } };
  if (h === "codex") {
    // Under any sandbox codex declines an MCP call not marked readOnlyHint (with approvals off it
    // can't ask; measured: task_open and wait_for refused). See the MCP URL in adaptSpec.
    // D512: and no shell at all (harness-facts readOnly): under the read-only sandbox the partner
    // still ran commands (3 scenarios of the 0.171 eval); what a place holds is a task's to read.
    return { ...a, launchArgs: [...(a.launchArgs ?? []), ...(HARNESS_FACTS.codex.readOnly.value.args ?? []), "-c", 'sandbox_mode="read-only"'] };
  }
  return { ...a, disallowed };
}

/** Ducter's own MCP servers, told the session is sandboxed (?sandbox=read-only), once. */
function sandboxedMcp(servers: McpServer[]): McpServer[] {
  return servers.map((m) => ("url" in m && m.url && !/[?&]sandbox=read-only\b/.test(m.url) ? { ...m, url: m.url + (m.url.includes("?") ? "&" : "?") + "sandbox=read-only" } : m));
}

/**
 * D1216: a task's command still running after this goes on in the background. Claude Code reads words
 * sent to it only when the command it waits on returns (up to 10 minutes); its own move at the
 * command's timeout is the same step, later. A minute: most commands end before it, so few cost a step more.
 */
export const LONG_COMMAND_MS = 60_000;

/** Spec -> OAR options for one harness (exported for tests; no process is started). */
export function adaptSpec(spec: SessionSpec, ctx0: { env?: Record<string, string | null>; dataDir: string; refused?: Readonly<Record<string, string>>; inherited?: Record<string, string | undefined>; liveWindow?: number }): Adapted {
  const h = spec.harness;
  // D820 (where.md §21): an extra account's own config folder, named to the agent by its one
  // variable (ACCOUNT_HOME_ENV); everything below that reads the agent's folder (Codex's
  // config.toml for the clean setup) reads that account's.
  const acct = accountEnv(ctx0.dataDir, h, spec.account);
  const ctx = Object.keys(acct).length ? { ...ctx0, env: { ...ctx0.env, ...acct } } : ctx0;
  const refused = ctx.refused ?? {};
  const clean = !!spec.isolateUserConfig;
  // What Ducter itself sets for this session; the rest of the child's env is the allowlist (D102).
  let env: Record<string, string | null> | undefined = spec.env ? { ...spec.env } : undefined;
  let systemPrompt = spec.systemPrompt;
  let appendSystemPrompt = spec.appendSystemPrompt;
  let preamble: string | undefined;
  let launchArgs: string[] | undefined;
  let dshAccount = false;
  // D625: a Dim home addressed by a --model-config file has no model or effort config option;
  // OAR refuses both there, so Ducter leaves them to the file (the person's own choice).
  let modelAllowed = true;
  let disallowed = [...new Set([...(DISALLOWED[h] ?? []), ...(spec.disallowedTools ?? [])])];
  let mcpServers: McpServer[] = spec.mcp.map((m): McpServer =>
    "command" in m
      ? { name: m.name, command: m.command, ...(m.args ? { args: m.args } : {}), ...(m.env ? { env: m.env } : {}) }
      : { name: m.name, type: "http", url: m.url, headers: m.headers },
  );

  // D135: the window and compaction point, as this harness takes them (harness-facts.ts).
  const window = spec.contextWindow ?? spec.harnessCompactAt;
  const knobs = window ? windowKnobs(h, { window, compactAt: spec.harnessCompactAt ?? window }, modelFor(h, spec.model), ctx.liveWindow) : undefined;

  switch (h) {
    case "claude-code":
      if (spec.launchArgs?.length) launchArgs = spec.launchArgs;
      // D175 (3): a one-shot with no tools at all (harness-facts noTools: ~9K input tokens less a call).
      if (spec.noTools) {
        launchArgs = [...(launchArgs ?? []), ...HARNESS_FACTS["claude-code"].noTools.value.args];
        disallowed = [];
      }
      // A clean session has only Ducter's servers: load their tools up front. Deferring them
      // behind tool search cost a model round trip (~3 s) before the partner's ack (live, sonnet).
      // A session's own value wins.
      if (clean && !(CLAUDE_SWITCHES.toolSearchEnv in (env ?? {}))) env = { ...env, [CLAUDE_SWITCHES.toolSearchEnv]: "false" };
      // D1216: a task (the partner runs no commands); a value of the person's own stands.
      if (spec.preCompactNote !== undefined && !(ctx.inherited ?? process.env)[CLAUDE_SWITCHES.autoBackgroundEnv] && !currentLoginEnv()?.[CLAUDE_SWITCHES.autoBackgroundEnv])
        env = { [CLAUDE_SWITCHES.autoBackgroundEnv]: String(LONG_COMMAND_MS), ...env };
      if (knobs) {
        env = { ...env, ...knobs.env };
        if (spec.preCompactNote === undefined) {
          writeClaudeSettings(spec.cwd, knobs.settings); // the partner's own folder
        } else {
          const settings = { idleCompaction: false, hooks: preCompactHooks(spec.preCompactNote) };
          // OAR owns --settings under "exclude"; there the task's folder holds them.
          if (clean || spec.userConfiguration === "exclude") writeClaudeSettings(spec.cwd, settings);
          else launchArgs = [...(launchArgs ?? []), "--settings", JSON.stringify({ ...settings, ...CLAUDE_SKILL_LISTING, ...pluginsOff(spec) })];
        }
      }
      // D168: the user's own Mem plugin stays out of a task that keeps the user's setup (memory
      // comes from Ducter there); under the clean setup none of their plugins load anyway.
      if (!clean && spec.userConfiguration !== "exclude" && spec.disablePlugins?.length && !launchArgs?.includes("--settings"))
        launchArgs = [...(launchArgs ?? []), "--settings", JSON.stringify(pluginsOff(spec))];
      // D393: Mem's plugin as the home carries it, for this session only (nothing installed there).
      for (const u of spec.pluginUrls ?? []) if (/^https?:\/\//.test(u)) launchArgs = [...(launchArgs ?? []), "--plugin-url", u];
      break;
    case "codex":
      // Codex denies only MCP tools qualified as mcp__server__tool (OAR tool-denials).
      disallowed = disallowed.filter((n) => /^mcp__[\w-]+__.+$/.test(n));
      // The clean setup: the session's own (isolateUserConfig), or one a browser place asks for
      // (userConfiguration "exclude": its own browser plugins kept, the rest left out). Tasks
      // keep Codex's own browser and Computer Use (keepNativeTools, D130); the partner doesn't.
      if (clean || spec.userConfiguration === "exclude") {
        const nativeTools = !!spec.keepNativeTools || (!clean && spec.userConfiguration === "exclude");
        launchArgs = codexCleanArgs(readCodexConfig(ctx.env ?? {}), mcpServers.map((m) => m.name), { nativeTools });
      }
      else if (spec.disablePlugins?.length)
        // D168: the user's setup stays, their Mem plugin is turned off by id (bare, as above).
        // Only ids the user's config.toml has: an override for a plugin Codex doesn't know is never sent.
        launchArgs = spec.disablePlugins.filter((id) => /^[A-Za-z0-9_@-]+$/.test(id) && readCodexConfig(ctx.env ?? {})?.plugins?.[id]).flatMap((id) => ["-c", `plugins.${id}.enabled=false`]);
      if (knobs) launchArgs = [...(launchArgs ?? []), ...knobs.args];
      // D282: a task that keeps the person's setup lists their skills as their own Codex would.
      if (knobs && spec.preCompactNote !== undefined && !clean && spec.userConfiguration !== "exclude") launchArgs = [...(launchArgs ?? []), "-c", `skills.max_context_tokens=${CODEX_SKILL_TOKENS}`];
      // D142: a folder task writes only inside its folder (and the temp folders). OAR passes
      // its own sandbox_mode first; a later -c wins (checked with codex 0.167 config/read, and
      // `codex sandbox` refused a write in the home folder). Network stays on.
      if (spec.confineWrites) {
        launchArgs = [...(launchArgs ?? []), "-c", `sandbox_mode="workspace-write"`, "-c", "sandbox_workspace_write.network_access=true"];
        // D515 (research/222): and the person's own servers keep working there. Under the sandbox
        // with approvals off, Codex 0.172 declines every MCP call not marked read-only ("requires
        // approval, but approval policy is never"), so a folder task lost the person's Mem, docs and
        // app servers; OAR's default (no sandbox) runs them. Each server their config.toml names
        // gets its tools approved for this session, unless they set an approval of their own.
        if (!clean && spec.userConfiguration !== "exclude") launchArgs = [...launchArgs, ...codexApproveTheirServers(readCodexConfig(ctx.env ?? {}))];
        // Under any sandbox Codex declines an MCP call not marked read-only (2026-11-11: a folder
        // task on hel had report_to_main declined for hours, "approval policy is never"); the URL
        // tells Ducter's MCP the session is sandboxed, and it marks its tools (core/src/mcp.ts).
        mcpServers = sandboxedMcp(mcpServers);
      }
      break;
    case "pi":
      // The clean setup is the runtime variant's flags (defaultLoader). D241: `--no-context-files`
      // drops the project's AGENTS.md with the person's global one, and pi has no flag for only the
      // global one; a task (its brief appended, no prompt of its own) gets its project's files back here.
      if (clean && systemPrompt === undefined) {
        const project = piProjectContext(spec.cwd, ctx.env ?? {});
        if (project) appendSystemPrompt = [appendSystemPrompt, project].filter(Boolean).join("\n\n");
      }
      break;
    case "deepseek-harness": {
      disallowed = []; // DSH: per-session tool denial unverified (OAR refuses it)
      // Stdio only: each HTTP server becomes Ducter's bridge, its endpoint in a 0600 file.
      mcpServers = bridged(mcpServers, ctx.dataDir);
      const instructions = [systemPrompt, appendSystemPrompt].filter(Boolean).join("\n\n");
      // Memory off in a task (harness-facts memPlugin "home"): Mem ships as a DSH profile bundle and
      // DSH has no known per-session profile switch, so the task runs under a Ducter-owned home of
      // its own too (research/48 M3).
      const memOff = !clean && !!spec.disablePlugins?.length;
      // D241: a browser place (userConfiguration "exclude", withBrowser) leaves the person's DSH
      // setup out the same way: their profiles, plugins (Mem's bundle among them), AGENTS.md and
      // ~/.agents stay out of a session that reads hostile pages. DSH's own tools are its built-in
      // `acp` profile's, so they all stay (the layer drops none for a session that may write).
      const browser = !clean && spec.userConfiguration === "exclude";
      // D371: signed in only with the DeepSeek account (the desktop app's 登录): the account route.
      dshAccount = !env?.[DSH_KEY_ENV] && dshSignIn(ctx.dataDir, ctx.env ?? {}) === "account";
      // D783: the dsh Ducter installed starts through its launcher (Ducter's own Node, whatever
      // `node` is first on PATH); the person's own OAR_DSH_BIN, or their own copy, is left as it is.
      // A null in the session's environment unsets that name: gone here too.
      const sessionEnv: Record<string, string | undefined> = Object.fromEntries(Object.entries({ ...process.env, ...ctx.env, ...env }).map(([k, v]) => [k, v ?? undefined]));
      const dshBin = dshOwnBin({ dataDir: ctx.dataDir, env: sessionEnv, which: (c) => whichNow(c, sessionEnv) });
      if (dshBin) env = { ...env, OAR_DSH_BIN: dshBin };
      if (clean || memOff || browser) {
        // A Ducter-owned home: none of the user's profiles, plugins, AGENTS.md or ~/.agents, and a
        // profile layer of Ducter's own (D177, research/50): the clean session's prompt is the
        // system prompt's whole opener (a prompt with `{{` would be read as DSH template variables,
        // so it rides in AGENTS.md instead), a read-only or tool-less session has no tool that runs
        // or writes, the session-log upload is off, and the compactor fires where the plan says.
        const asPrompt = clean && !!systemPrompt && !systemPrompt.includes("{{") ? systemPrompt : undefined;
        const agentsMd = asPrompt ? (appendSystemPrompt ?? "") : instructions;
        // D371: the account's sign-in is a grant in the person's own credential file, which a home
        // of Ducter's doesn't have: its credential store reads that file where it is (never copied;
        // DSH's own `credentials` row, research/140). A key still rides in the env, as before.
        const credentials = dshAccount ? dshCredentialsFile(dshEnv(ctx.env ?? {})) : undefined;
        const layer = dshLayer({ prompt: asPrompt, readOnly: spec.readOnly, noTools: spec.noTools, noWeb: spec.noWeb, webOnly: spec.webOnly, compaction: knobs?.profile, ...(credentials ? { credentials } : {}) });
        // One home per setup: sessions live in their home, so the same prompt and tools resume
        // where they were, and a one-shot starting beside the partner never rewrites its files.
        const key = createHash("sha256").update(JSON.stringify(layer)).update("\0").update(agentsMd).digest("hex").slice(0, 12);
        // A task's home is its folder's (its brief can change between sessions: the brief written
        // after the open, a browser switch), so its sessions resume in the same home.
        const perTask = (dir: string) => join(ctx.dataDir, "harness", dir, createHash("sha256").update(spec.cwd).digest("hex").slice(0, 12));
        const at = browser ? perTask("deepseek-harness-browser") : memOff ? perTask("deepseek-harness-memory-off") : join(ctx.dataDir, "harness", "dsh", key);
        const { home, agents } = writeDshHome(at, layer, agentsMd);
        env = { ...env, DSH_HOME: home, DSH_AGENTS_HOME: agents, DSH_TELEMETRY_DISABLED: "1" };
        // The person's key where they keep it for DSH itself (its own credential file): a home of
        // Ducter's has no such file, so the key (never the file) rides in the launch env, which
        // DSH reads after the file (research/34). One already in the env or keys.env wins.
        if (!harnessKey(ctx.dataDir, DSH_KEY_ENV, ctx.env ?? {}) && !env[DSH_KEY_ENV]) {
          const own = dshCredentialKey(ctx.env ?? {});
          if (own) env[DSH_KEY_ENV] = own;
        }
        // Underneath the dropped tools, DSH's own read-only sandbox preset (research/50 §2).
        if (spec.readOnly || spec.noTools || spec.webOnly) env[DSH_PROFILE.permissionEnv] = "read-only";
      } else if (instructions) {
        preamble = instructions;
      }
      systemPrompt = appendSystemPrompt = undefined;
      break;
    }
    case "antigravity": {
      // D416 (OAR 0.124 docs/runtimes/antigravity.md). Tool denial is refused (the task keeps agy's
      // own tools; a browser place comes here only after the person's opt-in on its row,
      // D868, with withBrowser's UNISOLATED_BROWSER_NOTE).
      disallowed = [];
      // agy writes a session's MCP entries, env and headers included, into its conversation
      // database, and OAR refuses an entry carrying either. Ducter's endpoint goes through its
      // stdio bridge: the entry holds only the bridge's command and the path of a 0600 file with
      // the URL and token, so no credential reaches agy's disk. A stdio entry with its own env is
      // left out (only a browser place's sidecar has one, and none comes here).
      mcpServers = bridged(mcpServers, ctx.dataDir).filter((m) => !("env" in m && m.env && Object.keys(m.env).length));
      // No replacement channel for the system prompt: instructions are appended to agy's own
      // (_meta.antigravity.systemPrompt.append), which OAR sends again on every resume.
      if (systemPrompt) (appendSystemPrompt = [systemPrompt, appendSystemPrompt].filter(Boolean).join("\n\n")), (systemPrompt = undefined);
      break;
    }
    case "devin": {
      // D600: Devin's ACP documents credential-free MCP entries only, so Ducter's endpoint goes
      // through the same stdio bridge Antigravity uses; a stdio entry carrying its own env is left
      // out. Tool denial, a replaced prompt and userConfiguration are refused (OAR's own map), so
      // the brief rides on the first message and no read-only or clean session comes here.
      disallowed = [];
      mcpServers = bridged(mcpServers, ctx.dataDir).filter((m) => !("env" in m && m.env && Object.keys(m.env).length));
      break;
    }
    case "kimi":
      // D600: Kimi's ACP refuses tool denial and a prompt replacement; its refused map moves both
      // prompts to the first message. Its MCP is native HTTP, so the entries pass as they are.
      disallowed = [];
      break;
    case "opencode":
      // D600: OpenCode's ACP refuses tool denial and a clean setup; a prompt and appended
      // instructions are its own channels (v2), so they pass, and its MCP is native HTTP.
      disallowed = [];
      break;
    case "cursor":
      // D600: Cursor's SDK refuses tool denial and both prompt channels; the refused map moves the
      // prompt to the first message. Its MCP is native HTTP. The SDK also refuses SessionOptions.env
      // in process, which Ducter always passes for D102: start() refuses it with a plain reason.
      disallowed = [];
      break;
    case "grok":
      // D1299: tool denial is refused; its MCP is native HTTP with headers, given to the session and
      // never written to disk. A resumed session keeps the instructions it was opened with, and OAR
      // refuses them sent again alone.
      disallowed = [];
      if (spec.resumeSessionId && !systemPrompt) appendSystemPrompt = undefined;
      break;
    case "dim": {
      // D625: Dim's ACP gateway refuses tool denial, a prompt replacement/append and a home
      // that excludes the person's setup (OAR's refused map moves the prompt to the first message).
      // It also refuses MCP entries carrying env or headers, so Ducter's endpoint goes through the
      // same stdio bridge as Devin and Antigravity; a stdio entry with its own env is left out.
      disallowed = [];
      mcpServers = bridged(mcpServers, ctx.dataDir).filter((m) => !("env" in m && m.env && Object.keys(m.env).length));
      // The person's own home selection (--home, --server, --model-config) rides only when they set
      // one; with none, OAR runs Dim's default home. OAR owns the acp subcommand and the session.
      if (spec.launchArgs?.length) launchArgs = spec.launchArgs;
      if ((launchArgs ?? []).some((a) => a === "--model-config" || a.startsWith("--model-config="))) modelAllowed = false;
      break;
    }
    case "bub":
      // D996: Bub's ACP server refuses tool denial, both prompt channels (the refused map moves the
      // prompt to the first message), launchArgs (its settings are BUB_* variables) and MCP entries
      // carrying env or headers: Ducter's endpoint goes through the stdio bridge, as for Dim.
      disallowed = [];
      launchArgs = undefined;
      mcpServers = bridged(mcpServers, ctx.dataDir).filter((m) => !("env" in m && m.env && Object.keys(m.env).length));
      break;
  }

  if (spec.readOnly) {
    ({ disallowed, launchArgs, env } = readOnlyFor(h, { disallowed, launchArgs, env }));
    // Codex declines MCP calls under its sandbox unless a tool is marked read-only: the URL tells
    // Ducter's MCP the session is sandboxed, and it marks the partner's tools (core/src/mcp.ts).
    if (h === "codex") mcpServers = sandboxedMcp(mcpServers);
  }

  // D378: the partner has none of the harness's own web tools; a task reads the web and reports.
  if (spec.noWeb) {
    const off = HARNESS_FACTS[h].noWeb.value;
    disallowed = [...disallowed, ...off.deny.filter((t) => !disallowed.includes(t))];
    if (off.args.length) launchArgs = [...(launchArgs ?? []), ...off.args];
  }

  // D380: a quick web look holds the harness's web tools and nothing else (harness-facts webLook).
  if (spec.webOnly) {
    const w = HARNESS_FACTS[h].webLook.value;
    if (!w.supported) throw new Error(`${h} can't run a quick web look (harness-facts webLook)`);
    if (w.args.length) launchArgs = [...(launchArgs ?? []).filter((a, i, all) => a !== "--tools" && all[i - 1] !== "--tools"), ...w.args];
    if (h === "claude-code") disallowed = []; // an allowlist: nothing else is there to deny
    mcpServers = [];
  }

  // D512: a clean Codex session takes Ducter's own servers as one launch override placed before
  // the person's servers are turned off, never as OAR's thread config (codexOwnServers).
  if (h === "codex" && launchArgs && (clean || spec.userConfiguration === "exclude") && mcpServers.length) {
    const own = codexOwnServers(mcpServers, spec.requireOwnTools ? [DUCTER_MCP_NAME] : []);
    launchArgs = [...own.args, ...launchArgs];
    env = { ...env, ...own.env };
    mcpServers = [];
  }

  // D985: through OAR's thread config, Ducter's own server is the host's: OAR marks it
  // `required` for Codex (its `origin: "serveMcpTools"`, codex/open.js), so it is up or the start fails.
  if (h === "codex" && spec.requireOwnTools)
    mcpServers = mcpServers.map((m) => (m.name === DUCTER_MCP_NAME && "url" in m && m.url ? { ...m, origin: "serveMcpTools" as const } : m));

  // What the runtime says it cannot honor is never sent (OAR refuses by presence).
  if (refused.systemPrompt && systemPrompt) (preamble = [systemPrompt, preamble].filter(Boolean).join("\n\n")), (systemPrompt = undefined);
  if (refused.appendSystemPrompt && appendSystemPrompt) (preamble = [preamble, appendSystemPrompt].filter(Boolean).join("\n\n")), (appendSystemPrompt = undefined);
  if (refused.disallowedTools) disallowed = [];
  if (refused.launchArgs) launchArgs = undefined;

  const model = modelAllowed ? (window ? modelForWindow(h, spec.model, window) : spec.model) : undefined;
  const options: SessionOptions = {
    cwd: spec.cwd,
    model: modelFor(h, model, dshAccount),
    systemPrompt,
    appendSystemPrompt,
    // D16 bypass: OAR launches every runtime without approval gates (claude
    // --dangerously-skip-permissions, codex approvalPolicy never, DSH danger-full-access).
    mcpServers,
    disallowedTools: disallowed.length ? disallowed : undefined,
    launchArgs,
    resume: spec.resumeSessionId,
    // D202: the effort picked on the New task card (checked against the model's own levels by
    // core), on open and on every resume; only where the agent takes one (harness-facts effort).
    effort: modelAllowed && spec.effort && !refused.effort && HARNESS_FACTS[h]?.effort ? spec.effort : undefined,
    // D820: an extra account runs on its own sign-in: no key of the agent's rides along (a key
    // would sign the session in instead of the folder's account; research/219 §3).
    env: harnessEnv(h, { ...ctx, ...(spec.tmpFor ? { task: spec.tmpFor } : {}) }, { ...taskTmp(ctx.dataDir, spec.tmpFor), ...env, ...(Object.keys(acct).length ? Object.fromEntries(HARNESS_KEYS[h].map((k) => [k, null])) : {}) }),
    // claude: --setting-sources project,local --strict-mcp-config + claudeMdExcludes. Cursor's SDK
    // takes the same "exclude" (settingSources []); the other runtimes refuse it. A browser sidecar
    // may ask for it too (spec.userConfiguration, claude only).
    userConfiguration: h === "claude-code" ? (clean ? "exclude" : spec.userConfiguration) : h === "cursor" ? (clean ? "exclude" : spec.userConfiguration) : undefined,
    // D804: how long the open's readbacks may take (a resume loads its whole session first);
    // Claude Code only: the other agents Ducter runs refuse the option (refusedSessionOptions), so it is never sent to them.
    openReadbackTimeoutMs: h === "claude-code" && !refused.openReadbackTimeoutMs && spec.openWaitMs ? spec.openWaitMs : undefined,
  };
  for (const k of Object.keys(options) as (keyof SessionOptions)[]) if (options[k] === undefined) delete (options as any)[k];
  return { options, ...(preamble ? { preamble } : {}), clean };
}

/** Each HTTP server as Ducter's stdio bridge, its endpoint (URL and headers) in a 0600 file under the data folder. */
function bridged(servers: McpServer[], dataDir: string): McpServer[] {
  return servers.map((m) => {
    if (!("url" in m) || !m.url) return m;
    const file = writeBridgeTarget(join(dataDir, "mcp-bridge"), { url: m.url, headers: { ...(m.headers ?? {}) } });
    const b = bridgeCommand(file);
    return { name: m.name, command: b.command, args: b.args };
  });
}

/** D168: Claude Code settings that turn the named plugins off for this session only. */
function pluginsOff(spec: SessionSpec): { enabledPlugins?: Record<string, false> } {
  const ids = spec.disablePlugins ?? [];
  return ids.length ? { enabledPlugins: Object.fromEntries(ids.map((id) => [id, false as const])) } : {};
}

/**
 * DeepSeek Harness routes by provider/model; a bare DeepSeek name gets the official provider, or
 * (D371) the account route when only the DeepSeek account is signed in (dsh.ts dshModel).
 */
function modelFor(h: HarnessId, model: string | undefined, dshAccount = false): string | undefined {
  if (h === "deepseek-harness") return dshModel(model, dshAccount);
  return model || undefined;
}

/** D782: how long one catalog read may take (a cold start with many plugins). */
export const INVENTORY_MS = 60_000;

/** D1247: a start that ran out of time is marked as that, whichever runtime it was and however OAR said it. */
export function createOarHarnessPort(opts: OarPortOptions = {}): HarnessPort {
  const port = oarPort(opts);
  const start = port.start.bind(port);
  port.start = (spec) => start(spec).catch((err) => Promise.reject(markSlowStart(err)));
  return port;
}
function oarPort(opts: OarPortOptions): HarnessPort {
  const dataDir = opts.dataDir ?? process.env.DUCTER_DATA_DIR ?? join(homedir(), ".ducter");
  const load = opts.loadRuntime ?? ((h, v) => defaultLoader(h, v, opts.community, { dataDir, ...(opts.compiled === undefined ? {} : { compiled: opts.compiled }), ...(opts.execPath ? { execPath: opts.execPath } : {}) }));
  // D352: each listed model's window as the last listing gave it ("<harness> <model>").
  const liveWindows = new Map<string, number>();
  const bridges = bridgeUses(); // D1281: a session's token file goes when the last session that uses it is closed
  return {
    nativeSessions: true,
    async start(spec) {
      // D549: an agent that refuses to run as root (Claude Code with approvals off) isn't started
      // as root at all: its own words, at once, instead of a process that exits under a first turn.
      const refusal = rootRefusal(spec.harness, (opts.uid ?? (() => process.getuid?.()))());
      if (refusal) throw new Error(refusal);
      // D994: each step timed, so a slow start says where its time went (research/316).
      const steps: OpenStep[] = [];
      let at = performance.now();
      const step = (name: string) => {
        const t = performance.now();
        steps.push({ step: name, ms: Math.round(t - at) });
        at = t;
      };
      const rt = await load(spec.harness, piVariant(spec));
      step("runtime");
      if (!rt) throw new Error(spec.harness === "dim" ? DIM_COMING : spec.harness === "bub" ? BUB_COMING : `harness ${spec.harness} is not supported`);
      const inst = await rt.installation?.({ env: harnessEnv(spec.harness, { env: opts.env, dataDir }) });
      step("installation");
      // D416: a copy OAR refuses (agy below its floor) says why, not "not installed".
      if (inst?.kind === "unsupported") throw new Error(`harness ${spec.harness} can't run here: ${(inst as { reason?: string }).reason ?? "unsupported"}`);
      if (!inst || inst.kind !== "available") throw new Error(`harness ${spec.harness} is not installed`);
      const liveWindow = spec.model ? liveWindows.get(`${spec.harness} ${spec.model}`) : undefined;
      const a = adaptSpec(spec, { env: opts.env, dataDir, refused: (rt as { refusedSessionOptions?: Record<string, string> }).refusedSessionOptions, ...(liveWindow ? { liveWindow } : {}) });
      const letGoOfBridges = bridges.use(bridgeFilesOf(dataDir, a.options.mcpServers));
      try {
        // D600: a runtime that refuses SessionOptions.env cannot run under D102: Cursor's in-process
        // SDK would inherit Ducter's whole environment instead. Refuse before the open, with its own
        // words, rather than let OAR say "UnsupportedOptionError: env" (private research, 2026-11-26 §4.1).
        if ((rt as { refusedSessionOptions?: Record<string, string> }).refusedSessionOptions?.env && a.options.env && Object.keys(a.options.env).length) {
          throw new Error(`${harnessName(spec.harness)} can't run here: its runtime refuses the environment Ducter must pass, and inheriting Ducter's own would break its key rules private research, 2026-11-26`);
        }
        step("prepare");
        // D333: a clean Codex session has no server of the person's that Codex itself still lists.
        let launchArgs = a.options.launchArgs;
        if (spec.harness === "codex" && a.clean && launchArgs) {
          const command = (inst as { command?: unknown }).command;
          const off = typeof command === "string" ? await codexLeftoverServers(command, [...launchArgs], a.options.env ?? {}, spec.mcp.map((m) => m.name), opts.codexMcpList) : [];
          if (off.length) launchArgs = [...launchArgs, ...codexServersOff(off)];
          step("their servers");
        }
        // D417: Mem's two steps around an agent that can't load Mem's plugin for one session; the
        // bundle is read while the session opens, so a slow Mem delays it at most CONTEXT_MS.
        const mem = memStepsFor(spec, a.options.env ?? {}, opts.memSteps);
        // The open: the agent's process up, then its own start (Codex: initialize, thread/start or
        // thread/resume, its MCP servers, the effort readback), all inside the runtime's session().
        const opened = performance.now();
        const [session, bundle] = await Promise.all([
          rt.session(inst, { ...a.options, ...(launchArgs ? { launchArgs } : {}), retainedBytes: opts.retainedBytes ?? 8 * 1024 * 1024 }).then((s) => (steps.push({ step: spec.resumeSessionId ? "open (resume)" : "open", ms: Math.round(performance.now() - opened) }), s)),
          mem && !spec.resumeSessionId ? readContext(mem.exec, mem.nmem, mem.fact.contextApp, mem.env).then((b) => (steps.push({ step: "Mem context", ms: Math.round(performance.now() - opened) }), b)) : Promise.resolve(undefined),
        ]);
        const saver = mem ? threadSaver(() => saveThread(mem.exec, mem.nmem, mem.fact.threadFrom, session.id, spec.cwd, mem.env), opts.memSteps) : undefined;
        const wrapped = wrapSession(session, spec.resumeSessionId ? undefined : a.preamble, spec.harness, { ...(bundle ? { lead: bundle } : {}), ...(saver ? { turnEnded: () => saver.turnEnded() } : {}), servers: spec.mcp.map((m) => m.name), ...(spec.readOnly ? { beats: true } : {}) });
        wrapped.openSteps = steps;
        if (typeof session.configure === "function") {
          let now = spec;
          wrapped.tune = async (to) => {
            const next: SessionSpec = { ...now, model: to.model, effort: to.effort };
            const window = next.model ? liveWindows.get(`${next.harness} ${next.model}`) : undefined;
            const adapt = (sp: SessionSpec, live?: number) => adaptSpec(sp, { env: opts.env, dataDir, refused: (rt as { refusedSessionOptions?: Record<string, string> }).refusedSessionOptions, ...(live ? { liveWindow: live } : {}) }).options;
            const was = adapt(now, liveWindow);
            const will = adapt(next, window);
            const change = tuneOf(was, will);
            if (!change) throw new Error("more than the model and the effort would change");
            if (Object.keys(change).length) {
              const r = await session.configure!(change);
              if (r.kind === "rejected") throw new Error(r.reason);
            }
            now = next;
          };
        }
        const close = wrapped.close.bind(wrapped);
        wrapped.close = () => close().finally(letGoOfBridges);
        return wrapped;
      } catch (err) {
        letGoOfBridges();
        throw err;
      }
    },

    async available() {
      const out: { harness: string; installed: boolean; loggedIn: boolean; models?: string[] }[] = [];
      for (const harness of HARNESS_IDS) {
        let rt: Runtime | undefined;
        try {
          rt = await load(harness);
        } catch {
          rt = undefined;
        }
        if (!rt) {
          out.push({ harness, installed: false, loggedIn: false });
          continue;
        }
        try {
          const env = harnessEnv(harness, { env: opts.env, dataDir });
          const inst = await rt.installation?.({ env });
          if (!inst || inst.kind !== "available") {
            out.push({ harness, installed: false, loggedIn: false });
            continue;
          }
          // Pi and DeepSeek Harness have no authStatus. Pi: signed in means "has a usable
          // model". DeepSeek Harness lists its catalog without a key, so: has a DeepSeek key, or
          // (D371) the DeepSeek account its app signed in with.
          const auth = rt.authStatus ? await rt.authStatus(inst, { env, timeoutMs: 15_000 }).catch(() => undefined) : undefined;
          const listed = await rt.listModels?.(inst, { env, timeoutMs: 30_000 }).catch(() => undefined);
          const models = listed?.kind === "ok" ? listed.models.filter((m) => !m.disabled).map((m) => m.id) : undefined;
          // D625: Dim has no authStatus, login or model listing of its own: the home's sign-in
          // is Dim's, and an auth failure (credential missing/rejected) ends the first turn. Its
          // presence is the most this can say, so a start is offered and Dim answers for itself.
          // D630: Cursor's status never reads CURSOR_API_KEY and answers `unknown` with
          // `configured` when one is set; that key is a real sign-in, so it counts (private research, 2026-11-26).
          const loggedIn = auth
            ? auth.kind === "logged_in" || (harness === "cursor" && auth.kind === "unknown" && !!harnessKey(dataDir, "CURSOR_API_KEY", opts.env ?? {})) || (harness === "grok" && !!harnessKey(dataDir, "XAI_API_KEY", opts.env ?? {}))
            : harness === "deepseek-harness" ? !!dshSignIn(dataDir, opts.env ?? {}) : harness === "dim" || harness === "bub" ? true : (models?.length ?? 0) > 0;
          out.push({ harness, installed: true, loggedIn, models });
        } catch {
          out.push({ harness, installed: false, loggedIn: false });
        }
      }
      return out;
    },

    // D202: the account's own models here, with each one's effort levels (token-free: Claude
    // Code answers list_models before any turn, Codex its model/list). Listed in Ducter's own
    // folder, never a project's (a listing starts the agent there, OAR ListModelsOptions.cwd).
    async models(harness) {
      if (!(HARNESS_IDS as readonly string[]).includes(harness)) return undefined;
      try {
        const h = harness as HarnessId;
        const rt = await load(h);
        const env = harnessEnv(h, { env: opts.env, dataDir });
        const inst = await rt?.installation?.({ env });
        if (!rt?.listModels || !inst || inst.kind !== "available") return undefined;
        mkdirSync(dataDir, { recursive: true });
        const r = await rt.listModels(inst, { env, cwd: dataDir, timeoutMs: 20_000 });
        if (r.kind !== "ok") return undefined;
        // D352: merged with the registry; a model it doesn't know yet takes Codex's own window.
        const listed = listedModels(r.models);
        const command = (inst as { command?: unknown }).command;
        const unknown = h === "codex" && listed.some((m) => !HARNESS_FACTS.codex.models.value[m.id]);
        const catalog = unknown && typeof command === "string" ? parseCodexCatalog(await (opts.codexCatalog ?? readCodexCatalog)(command, fullEnv(env)).catch(() => "")) : {};
        const live = liveModels(h, listed, catalog);
        for (const m of live) if (m.window) liveWindows.set(`${h} ${m.id}`, m.window);
        return live;
      } catch {
        return undefined;
      }
    },

    // D534: the agent's own commands or skills in a task's folder, as its composer's / list shows
    // them (OAR's inventories: Claude Code's initialize.commands, Codex's skills/list, pi's
    // get_commands; all token-free). Read with the same env as a task's session. #295: a skill's
    // SKILL.md path and scope ride along for a skill reference and a merged list's order.
    async inventory(harness, kind, cwd) {
      if (!(HARNESS_IDS as readonly string[]).includes(harness)) return undefined;
      try {
        const h = harness as HarnessId;
        const rt = await load(h);
        const read = (rt as unknown as Record<string, ((i: unknown, o: unknown) => Promise<{ kind: string; items?: { name: string; description?: string; source?: string; path?: string; scope?: unknown; enabled?: boolean; userInvocable?: boolean }[] }>) | undefined> | undefined)?.[kind];
        const env = harnessEnv(h, { env: opts.env, dataDir });
        const inst = await rt?.installation?.({ env });
        if (!read || !inst || inst.kind !== "available") return undefined;
        // D782: never waited on by a person (the / answers at once from what is known), so it
        // gets a cold start's real time: 274 commands took 9-20 s alone and over 20 s beside others.
        const r = await read(inst, { env, cwd, timeoutMs: INVENTORY_MS });
        if (r.kind !== "ok" || !r.items) return undefined;
        return r.items.map((i) => ({
          name: i.name,
          ...(i.description ? { description: i.description } : {}),
          ...(i.source ? { source: i.source } : {}),
          ...(i.path ? { path: i.path } : {}),
          ...(i.scope === "builtin" || i.scope === "user" || i.scope === "project" || i.scope === "managed" || i.scope === "other" ? { scope: i.scope } : {}),
          ...(i.enabled === false ? { enabled: false } : {}),
          ...(i.userInvocable === false ? { userInvocable: false } : {}),
        }));
      } catch {
        return undefined;
      }
    },

    // D630: Cursor's own OAR login. The SDK mints and stores a user API key in
    // ~/.cursor/sdk/auth.json; OAR relays only the cursor.com link, and no key crosses this port.
    // The child gets the same D102 overlay as a session, so the sign-in is written where the
    // session's HOME points.
    async login(harness, interaction) {
      if (!(HARNESS_IDS as readonly string[]).includes(harness)) return { ok: false, detail: "unknown agent" };
      try {
        const h = harness as HarnessId;
        const rt = await load(h);
        const run = (rt as { login?: (i: unknown, x: unknown, o?: unknown) => Promise<{ kind: string; reason?: string; detail?: string }> } | undefined)?.login;
        if (!rt || !run) return { ok: false, detail: "this agent has no sign-in Ducter can carry" };
        const env = harnessEnv(h, { env: opts.env, dataDir });
        const inst = await rt.installation?.({ env });
        if (!inst || inst.kind !== "available") return { ok: false, detail: "not installed here" };
        const r = await run(
          inst,
          {
            signal: interaction.signal,
            onEvent: (e: { kind?: string; url?: string }) => {
              if (e.kind === "auth_url" && typeof e.url === "string") interaction.onUrl(e.url);
            },
            // Cursor's login asks for no pasted code; a runtime that did would have to be carried
            // by a client panel, which this port does not pretend to have.
            prompt: async () => {
              throw new Error("this sign-in needs no pasted code");
            },
          },
          { env, openBrowser: false, timeoutMs: 15 * 60_000 },
        );
        return r.kind === "logged_in" ? { ok: true } : { ok: false, detail: r.detail ?? r.reason ?? r.kind };
      } catch (e) {
        return { ok: false, detail: (e as Error).message };
      }
    },

    // D416: the agent's own sign-out (Antigravity: ACP `logout` on a fresh `agy acp`, then `agy
    // models` decides). Never deletes a credential file itself.
    async logout(harness) {
      if (!(HARNESS_IDS as readonly string[]).includes(harness)) return { ok: false, detail: "unknown agent" };
      try {
        const h = harness as HarnessId;
        const rt = await load(h);
        const out = (rt as { logout?: (i: unknown, o: unknown) => Promise<{ kind: string; detail?: string; reason?: string }> } | undefined)?.logout;
        if (!rt || !out) return { ok: false, detail: "this agent has no sign-out Ducter can run" };
        const env = harnessEnv(h, { env: opts.env, dataDir });
        const inst = await rt.installation?.({ env });
        if (!inst || inst.kind !== "available") return { ok: false, detail: "not installed here" };
        const r = await out(inst, { env, timeoutMs: 60_000 });
        return r.kind === "logged_out" ? { ok: true } : { ok: false, detail: r.detail ?? r.reason ?? r.kind };
      } catch (e) {
        return { ok: false, detail: (e as Error).message };
      }
    },

    // D288: the account's usage limits, as the agent reads them itself with no model call (OAR
    // accountUsage: Claude Code's get_usage control query in --safe-mode, Codex's
    // account/rateLimits/read; Antigravity's `agy -p /usage`, D771). Agents without a reader
    // (pi, DeepSeek Harness) don't say.
    async accountUsage(key) {
      // D820: an account key (`claude-code@2`) reads that account's own folder the same way.
      const { harness, slot } = accountOfKey(key);
      if (!(HARNESS_IDS as readonly string[]).includes(harness)) return { why: "unsupported" };
      // D594/D600: an agent that works only when asked (Kimi Code, OpenCode) is never read.
      if (directOnly(harness)) return { why: "unsupported" };
      try {
        const h = harness as HarnessId;
        const rt = await load(h);
        const acct = accountEnv(dataDir, h, slot);
        const env = harnessEnv(h, { env: Object.keys(acct).length ? { ...opts.env, ...acct } : opts.env, dataDir }, Object.keys(acct).length ? Object.fromEntries(HARNESS_KEYS[h].map((k) => [k, null])) : undefined);
        if (h === "antigravity") {
          // D771 (research/260): agy's own documented answer, through Ducter's reader: OAR's
          // reads the account's email out of agy's token file, which Ducter never reads (D594 (3)).
          const inst = (await rt?.installation?.({ env })) as { kind?: string; command?: string } | undefined;
          if (!inst || inst.kind !== "available" || !inst.command) return { why: "unsupported" };
          const full: Record<string, string> = {};
          for (const [k, v] of Object.entries({ ...process.env, ...env })) if (typeof v === "string") full[k] = v;
          return await readAgyUsage({ bin: inst.command, env: full, ...(opts.agyExec ? { exec: opts.agyExec } : {}) });
        }
        const read = (rt as { accountUsage?: (i: unknown, o: unknown) => Promise<unknown> } | undefined)?.accountUsage;
        if (!rt || !read) return { why: "unsupported" };
        const inst = await rt.installation?.({ env });
        if (!inst || inst.kind !== "available") return { why: "unsupported" };
        return accountUsageOf(h, await read(inst, { env, timeoutMs: 30_000, limitResetDetails: false }), new Date().toISOString());
      } catch {
        return { why: "unavailable" };
      }
    },
  };
}

/** D288: OAR's AccountUsageSnapshot as Ducter's AccountUsage (the reset credits left out). */
export function accountUsageOf(harness: string, snap: unknown, at: string): { usage?: AccountUsage; why?: "unsupported" | "signed_out" | "unavailable" } {
  const s = snap as { kind?: string; plan?: string; email?: string; displayName?: string; rateLimited?: boolean; windows?: { label: string; usedRatio: number; resetsAt?: string; id?: string; durationMs?: number }[] } | undefined;
  if (s?.kind === "reauth_required") return { why: "signed_out" };
  if (s?.kind !== "available") return { why: "unsupported" };
  const account = s.email || s.displayName;
  return {
    usage: {
      harness,
      ...(s.plan ? { plan: s.plan } : {}),
      ...(account ? { account } : {}),
      ...(s.rateLimited ? { limited: true } : {}),
      windows: (s.windows ?? []).map((w) => ({ label: w.label, used: w.usedRatio, ...(w.id ? { id: w.id } : {}), ...(w.resetsAt ? { resetsAt: w.resetsAt } : {}), ...(w.durationMs ? { durationMs: w.durationMs } : {}) })),
      at,
    },
  };
}

/** D202: OAR's model entries as Ducter lists them: the disabled ones left out. */
export function listedModels(models: readonly { id: string; displayName?: string; effortLevels?: readonly string[]; defaultEffort?: string; default?: true; disabled?: unknown }[]): ListedModel[] {
  return models
    .filter((m) => !m.disabled && m.id)
    .map((m) => ({
      id: m.id,
      label: m.displayName || m.id,
      ...(m.effortLevels?.length ? { efforts: [...m.effortLevels] } : {}),
      ...(m.defaultEffort ? { defaultEffort: m.defaultEffort } : {}),
      ...(m.default ? { default: true as const } : {}),
    }));
}

/** Extra members beyond the contract's HarnessSession (see the runner's contract requests). */
export interface HarnessSessionExt extends HarnessSession {
  readonly canSteer: boolean;
  /** A turn is running or a prompt is pending. Background work is apart: backgroundLive(). */
  busy(): boolean;
  /**
   * D266: background tasks the harness reported started and not yet ended (OAR task_started /
   * task_ended at the root: a Claude Code background shell, Monitor or background subagent, a
   * Codex subagent; ambient upkeep left out). The runner counts the same from the events, so a
   * worker's session (whose events cross the wire) needs nothing more.
   */
  backgroundLive(): number;
}

/** How instructions ride on the first message when the harness has no channel for them. */
export function withPreamble(preamble: string, text: string): string {
  return `<instructions>\n${preamble.trim()}\n</instructions>\n\n${text}`;
}

/**
 * What the context holds, as the harness last reported it (OAR contextUsage): on Claude Code the
 * last request's input + cache read + cache write; on Codex `last.totalTokens`. Codex builds that
 * report no `last` fall back to the cumulative input with no window: not a context size, unused.
 */
export function contextTokensOf(c: { tokens: number | null; contextWindow: number | null } | null | undefined, harness?: HarnessId): number | undefined {
  if (!c || c.tokens === null || !(c.tokens > 0)) return undefined;
  if (harness === "codex" && c.contextWindow === null) return undefined;
  return c.tokens;
}

/**
 * D417: what Mem's steps need for this session, or undefined: not asked for (memory off, a browser
 * place, an agent with its own way), no fact for the agent, no nmem in the session's env, or the
 * person's own Mem plugin for it there (it does both itself; never both).
 */
function memStepsFor(spec: SessionSpec, overlay: Record<string, string | null>, seam: OarPortOptions["memSteps"]) {
  const fact = HARNESS_FACTS[spec.harness]?.memSteps?.value;
  if (!spec.memSteps || !fact) return undefined;
  const env = fullEnv(overlay);
  const nmem = seam?.nmem ?? nmemOf(env);
  if (!nmem) return undefined;
  const home = seam?.home ?? env.HOME ?? homedir();
  if (theirMemPlugin(fact.plugin, home, spec.cwd)) return undefined;
  return { fact, env, nmem, exec: seam?.exec ?? realExec };
}

/**
 * D782: the slash commands a native frame announces: Claude Code's system/init message lists
 * the session's `slash_commands` (its built-ins, the person's commands and skills, a project's) by
 * name (research/08). Undefined for any other frame. Exported for the tests.
 */
export function announcedCommands(native: unknown): NativeEntry[] | undefined {
  const n = native && typeof native === "object" ? (native as Record<string, unknown>) : undefined;
  if (!n || n.type !== "system" || n.subtype !== "init" || !Array.isArray(n.slash_commands)) return undefined;
  const names = n.slash_commands.filter((x): x is string => typeof x === "string").map((x) => x.replace(/^\//, "").trim()).filter((x) => /^[\w:.-]+$/.test(x));
  return [...new Set(names)].map((name) => ({ name }));
}

/**
 * D1024: how long a turn waits for Ducter's own tools to connect. Codex starts a new thread's
 * MCP servers in the background and leaves one still starting out of that turn ("startup still
 * pending; omitted from this turn", Codex 0.177): the partner then saw none of its tools and
 * told the person it couldn't do what it can. `first` bounds the wait for a report to arrive at
 * all, on a runtime that reports startup; `ready` bounds the wait once a server said it is starting.
 */
export const TOOLS_WAIT = { first: 3_000, ready: 20_000 };
/** The runtimes whose OAR adapter reports each MCP server's startup (OAR `mcp_server_startup`). */
const REPORTS_MCP_STARTUP = new Set<string>(["codex", "grok"]);

/**
 * D1151: what to tell a running session so that it runs as it would had it been opened with `will`:
 * its model, its effort, or undefined when only a new open can do it (a window set at launch for the
 * other model, a model or effort left to the agent's own default).
 */
export function tuneOf(was: SessionOptions, will: SessionOptions): { model?: string; effort?: string } | undefined {
  const rest = ({ model: _m, effort: _e, ...o }: SessionOptions) => JSON.stringify(o);
  if (rest(was) !== rest(will)) return undefined;
  const model = will.model !== was.model;
  if ((model && !will.model) || (was.effort && !will.effort)) return undefined;
  // Another model may start at a level of its own: the effort is said again with it.
  return { ...(model ? { model: will.model! } : {}), ...(will.effort && (model || will.effort !== was.effort) ? { effort: will.effort } : {}) };
}

/** D1155: OAR's rejection codes (contracts/records.d.ts) that mean no input of this session will ever be taken. */
/** OAR's codes for "not into this turn, or it is just over": the words are the next turn. */
const NOT_NOW: ReadonlySet<string> = new Set(["unsupported", "no_active_turn", "busy"]);
const SESSION_OVER: ReadonlySet<string> = new Set(["runtime_exited", "disposed", "session_released", "session_not_found"]);

const LIFE: ReadonlySet<string> = new Set(["reasoning", "text_delta", "tool_call_input_delta", "tool_call_progress"]);
const BEAT_MS = 5_000;
/** The same in a frame OAR reads no event from: Codex's reasoning, Claude's thinking while its words are withheld. */
export const lifeFrame = (type: string, native: unknown): boolean => {
  const n = native as { type?: string; event?: { type?: string }; item?: { type?: string } } | undefined;
  return (/^item\//.test(type) && /delta$/i.test(type)) || (/^(?:item|rawResponseItem)\//.test(type) && n?.item?.type === "reasoning") || (n?.type === "stream_event" && !!n.event && n.event.type !== "ping");
};

function wrapSession(s: Session, preamble?: string, harness?: HarnessId, mem: { lead?: string; turnEnded?: () => void; servers?: string[]; beats?: boolean } = {}): HarnessSessionExt {
  // At turn_ended OAR has already folded the turn's usage (live, claude 2.1.319: contextUsage()
  // read in the turn_ended callback equals the usage record that follows it).
  const normalizer = new Normalizer(() => {
    const t = s.usage().value.total;
    const ctx = s.contextUsage?.().value;
    const contextTokens = contextTokensOf(ctx, harness);
    if (!t && contextTokens === undefined) return undefined;
    // D288: the window the harness read it against (Claude Code's modelUsage.contextWindow, Codex's modelContextWindow).
    const contextWindow = contextTokens !== undefined && ctx?.contextWindow && ctx.contextWindow > 0 ? ctx.contextWindow : undefined;
    return { ...(t ? { inputTokens: t.input, outputTokens: t.output, cacheRead: t.cacheRead, cacheWrite: t.cacheWrite } : {}), ...(contextTokens !== undefined ? { contextTokens } : {}), ...(contextWindow ? { contextWindow } : {}) };
  }, { canStop: typeof s.stopTask === "function" });
  // One buffered queue feeding one async iterator; subscription starts at open (cursor 0).
  const buf: HarnessEvent[] = [];
  let reading = 0;
  let wake: (() => void) | undefined;
  let ended = false;
  let firstSend = preamble;
  let lead = mem.lead;
  const push = (evs: HarnessEvent[]) => {
    if (evs.length === 0) return;
    buf.push(...evs);
    wake?.();
  };
  // D288: the account's limits as the session says them live (frames OAR reads no events from).
  // D782: the commands the session announced itself when it started (Claude Code's
  // system/init `slash_commands`, research/08), so a / in the task lists them at once.
  let announced: NativeEntry[] | undefined;
  // D1224 (#980): thinking, and words or a call being written, say nothing until they are whole. The partner
  // hears that much is going on, now and then, so a turn at work is never taken for one that got no answer.
  let beat = 0;
  const alive = () => {
    if (mem.beats && Date.now() - beat > BEAT_MS) (beat = Date.now()), push([{ role: "system", raw: { kind: "alive" } }]);
  };
  const unRaw = s.rawEvents?.((r) => {
    if (r.kind !== "frame" || r.agentPath.length) return;
    if (lifeFrame(r.body.type, r.body.native)) alive();
    const said = announcedCommands(r.body.native);
    if (said) announced = said;
    const n = nativeUsage(r.body.type, r.body.native);
    if (n) push(normalizer.native(n));
  });
  // D1024: Ducter's own MCP servers, as the session reports their startup.
  const own = new Set(mem.servers ?? []);
  const startup = new Map<string, string>();
  let startupWake: (() => void) | undefined;
  let toolsChecked = !own.size;
  const toolsReady = async () => {
    if (toolsChecked) return;
    toolsChecked = true;
    const t0 = Date.now();
    const sleep = (ms: number) => new Promise<void>((r) => ((startupWake = r), setTimeout(r, ms)));
    const unknown = () => [...own].some((n) => !startup.has(n));
    const pending = () => [...own].some((n) => startup.get(n) === "pending");
    if (harness && REPORTS_MCP_STARTUP.has(harness)) while (!ended && unknown() && Date.now() - t0 < TOOLS_WAIT.first) await sleep(Math.min(250, TOOLS_WAIT.first));
    while (!ended && pending() && Date.now() - t0 < TOOLS_WAIT.ready) await sleep(250);
  };
  const unsubscribe = s.events((ev) => {
    if (LIFE.has(ev.kind) && !ev.agentPath.length) alive();
    if (ev.kind === "mcp_server_startup" && !ev.agentPath.length) {
      startup.set(String((ev as { server?: unknown }).server), String((ev as { status?: unknown }).status));
      startupWake?.();
    }
    if (ev.kind === "turn_ended" && !ev.agentPath.length) mem.turnEnded?.();
    push(normalizer.push(ev as any));
    if (ev.kind === "exited") {
      push(normalizer.flush());
      ended = true;
      wake?.();
    }
  });
  let iterated = false;

  // D1155: OAR says in its code whether it is this input or the whole session that is refused.
  const refused = (what: string, r: { code?: string; reason?: string }) => {
    const words = `${what} rejected: ${r.reason ?? "unknown"}`;
    return r.code && SESSION_OVER.has(r.code) ? new SessionGoneError(words) : new Error(words);
  };
  const reject = (what: string, r: { kind: string; code?: string; reason?: string }) => {
    if (r.kind === "rejected") throw refused(what, r);
  };
  const framed = (text: string) => {
    // D417: Mem's Context Bundle in front of the first message, as Mem's plugin puts it there.
    if (lead) (text = `${lead}\n\n${text}`), (lead = undefined);
    if (!firstSend) return text;
    const t = withPreamble(firstSend, text);
    firstSend = undefined;
    return t;
  };

  return {
    get id() {
      return s.id;
    },
    canSteer: typeof s.steer === "function",
    busy() {
      const st = s.status().value;
      return st.kind === "running" || st.pendingPrompt != null;
    },
    gone: async () => ended,
    backgroundLive: () => (ended ? 0 : normalizer.backgroundLive()),
    announced: () => (ended ? undefined : announced),
    async send(text, mode = "turn", pics, _files, inputId) {
      const before = buf.length + reading; // a turn's own events all come after this
      const input = framed(text);
      // D206: the runtime's own image input; a runtime that takes none gets the words only (the
      // runner already told an agent that can't see them, so this is the last guard).
      const images = pics?.length && s.capabilities?.images !== false ? pics.map((p) => ({ path: p.path, mediaType: p.mediaType })) : undefined;
      const o = { origin: { kind: "user" as const, source: "ducter" }, ...(images ? { images } : {}), ...(inputId ? { inputId } : {}) };
      // D1024: the first turn goes once Ducter's own tools are there (bounded, TOOLS_WAIT).
      await toolsReady();
      if (mode === "turn") {
        reject("prompt", await s.prompt(input, o));
      } else if (mode === "steer") {
        // Never OAR's queue (D1155). A steer at a cursor takes no images: they go with the next turn instead.
        const r = s.steer ? await s.steer(input, o) : { kind: "rejected", code: "unsupported", reason: "it takes nothing in the middle of a turn" };
        if (r.kind === "rejected" && NOT_NOW.has(r.code)) throw new NotNowError(`steer rejected: ${r.reason}`);
        reject("steer", r);
      } else throw new NotNowError(`no such way to send: ${String(mode)}`);
      return { behind: mode === "turn" ? before : buf.length + reading };
    },
    async interrupt() {
      await s.abort();
    },
    // D521: one background job stopped by the agent's own stop (Claude Code's TaskStop, a Codex
    // subagent's turn interrupted, DeepSeek Harness's job kill). Accepted is only the agent's
    // acknowledgement: its end comes as the job's own task_ended.
    ...(typeof s.stopTask === "function"
      ? {
          async stopBackground(id: string) {
            const r = (await s.stopTask!(id)) as { kind?: string; reason?: string };
            if (r?.kind === "rejected") throw new Error(r.reason || "the agent refused to stop it");
          },
        }
      : {}),
    // D282: the runtime's own manual compaction (Codex; Claude Code takes `/compact` as typed).
    ...(typeof s.compact === "function"
      ? {
          async compact() {
            const r = (await s.compact!()) as { kind?: string; reason?: string } | undefined;
            if (r && (r.kind === "rejected" || r.kind === "failed")) throw new Error(`compaction ${r.kind}: ${r.reason ?? "unknown"}`);
          },
        }
      : {}),
    async close() {
      try {
        await s.dispose();
      } finally {
        unsubscribe();
        unRaw?.();
        push(normalizer.flush());
        ended = true;
        wake?.();
      }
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
}
