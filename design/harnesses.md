# Harness facts

> The readable twin of `packages/protocol/src/harness-facts.ts`, which is the single source of
> truth (D135). The runner reads windows, compaction points and model ids from it. Re-check with
> `bun scripts/probe-harnesses.ts` (no model calls, no logins); `ducter doctor` warns when an
> installed version is outside the verified range. Tags: VERIFIED (how, date, version),
> DOCUMENTED (source), INFERRED.

## Verified versions (2026-11-09; widened 2026-11-10, D175 (2), D177; D600; D625)

| Harness | Verified | Window knob | Compaction point | 1M off |
|---|---|---|---|---|
| Claude Code | 2.1.319–2.1.322 | env `CLAUDE_CODE_AUTO_COMPACT_WINDOW` (100K–1M) | env `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`: min(⌊(W − 20K) × pct⌋, W − 33K) | env `CLAUDE_CODE_DISABLE_1M_CONTEXT=1` |
| Codex | 0.167.0–0.169.1 (D352) | `-c model_context_window` (never above the model's own window) | `-c model_auto_compact_token_limit` (clamped to 90% of the window, INFERRED) | n/a |
| pi | 1.4.0–1.5.1 | none per session | settings.json `compaction.reserveTokens` only (DOCUMENTED) | n/a |
| Antigravity | 1.5.0–1.5.20, OAR's own range (D416, D739: OAR 0.141.2's CI pin; not run by Ducter) | none: the model's own (1M on a Gemini account) | none: agy's own | n/a |
| DeepSeek Harness | 0.2.2-rc.1 (D177) | none: the model's window (1M for both official models) | profile layer `compaction-basic.thresholdRatio` (+ `retainTokens`), in a Ducter-owned home only; VERIFIED live | n/a |
| Cursor | SDK 1.5.3, OAR 0.161's pin (D600; D630: installed on demand, run in a subprocess child) | none: tokens only, no window | none: Cursor's own | n/a |
| Devin CLI | 3000.12.57–3000.14.30821 (D600; not run by Ducter) | none: no window reported | none: Devin's own | n/a |
| Kimi Code CLI | 2.3.3–2.6.3 (D600; not run by Ducter) | none: the model's own (`usage_update.size`) | none: Kimi's own | n/a |
| OpenCode | 2.2.7–2.3.0 (D600; not run by Ducter) | none: `usage_update.used` / `.size` | none per session: its config `compaction.buffer`; about 85% of the window by default | n/a |
| Dim | `dimcode 0.1.0-alpha.29` (D625; OAR's community runtime since 0.138.0, not run live) | none: `usage_update.size` | none: Dim's own | n/a |
| Bub | `bub 0.6.3` with bub-acp-server 0.1.0 (D996; OAR's community runtime since 0.148.0, not run by Ducter) | none: the provider's, else `BUB_ACP_SERVER_CONTEXT_WINDOW_SIZE` (128000) | none: Bub keeps its tapes | n/a |
| Grok Build | 2.0.21 (D1299; OAR's notes, not run by Ducter); 2.0.5 is the floor | none: tokens only, no window | none: Grok's own | n/a |

## Cache TTL (D733)

How long a warm prefix stays warm, by harness and sign-in; the partner's idle threshold reads
this instead of a fixed 55 minutes (`context.md`, "Session size and re-cut").

| Harness | Sign-in | TTL | Evidence |
|---|---|---|---|
| Claude Code | subscription (plan usage) | 1 h for the main conversation | DOCUMENTED: <https://code.claude.com/docs/en/prompt-caching#which-ttl-each-request-gets> (read 2026-11-30) |
| Claude Code | API key / usage credits | 5 min; 1 h when asked for (`promptCacheTtl: "1h"`, `ENABLE_PROMPT_CACHING_1H=1`, or `CLAUDE_CODE_PROMPT_CACHE_TTL=1h`) | DOCUMENTED: same page |
| Codex | any | thread-cached: warmth lives in the resumed thread, no timed prefix TTL | INFERRED: `research/12` B1 documents no timed thread TTL; not measured across a long idle |
| anything else | any | 55 min (the old fixed threshold, kept as the fallback) | INFERRED |

The sign-in type comes from the home's probe (`billing: "usage"` is an API key, otherwise the
plan). The values live in `packages/protocol/src/harness-facts.ts` (`cacheTtl`, `cacheTtlMs`);
`cacheTtlMs` returns the fallback for a harness with no fact and infinity for a thread cache.

## Claude Code 2.1.319–2.1.322

- **Models.** `opus`, `sonnet`, `haiku` resolve to `claude-opus-5-5`, `claude-sonnet-5-5`,
  `claude-haiku-5-5`. Every name, alias or full id, got a 1,000,000 window on this Max
  account; with `CLAUDE_CODE_DISABLE_1M_CONTEXT=1` each got 200,000. There is no separate
  standard-window id; `[1m]` asks for the 1M variant. VERIFIED: `claude -p --model <name>
  --output-format json`, `modelUsage[id].contextWindow`.
- **Compaction point.** The binary's threshold is min(⌊e × pct/100⌋, e − 13,000) with
  e = window − min(maxOutputTokens, 20,000), so a 200K window compacts at 167K by default and
  at 160K with pct 88.8889. VERIFIED: binary, and live with `--debug-file` (window 100K, a
  49K-token prompt: `level=ok` without the override, `level=compact` with 50). `/context`
  ignores the override.
- **Settings.** `idleCompaction`, `precomputeCompactionEnabled` (binary).
- **PreCompact hook.** `hooks.PreCompact` (matcher `manual` / `auto`): exit 0 stdout is
  appended to the compact instructions; exit 2 blocks compaction (binary's hook catalog).
- **Events through OAR 0.124.0 (D416).** `compact_boundary` becomes `compaction_ended`; a system
  `status: compacting` frame becomes `compaction_started`, once per agent (OAR #984; read in
  OAR's source). Through 0.95.1 there was no `compaction_started`. Both seen live through OAR 0.161.0 on a
  `/compact` (2026-12-31), the size before with them (D1255). `post_tokens` is not the size after: it counts the
  kept messages alone. VERIFIED on 15 compactions of real sessions (2.1.354, 2.1.358): 17k to 45k where the next
  call read 75k to 142k. OAR gives the context at the turn's end alone, so Ducter reads the size after from the first
  main-agent message's own `usage` (there on 78 of 78).
- **Context reading.** The last request's input + cache read + cache write; unknown right
  after a compaction.
- **What a compaction leaves (D1220).** The instructions the session was started with, and none of the messages: every
  window of one task started again at about 14K, whatever had been said. VERIFIED: 113 compactions on hel (research/338).
- **Tool search.** MCP tools deferred by default; `ENABLE_TOOL_SEARCH=false` (the adapter sets
  it for every clean session: the partner, the judge, the digest writer) or the per-tool `_meta`
  `anthropic/alwaysLoad` (Ducter's tools in tasks). Both strings, and the Read cap, are
  `CLAUDE_SWITCHES` in harness-facts; a test fails on them anywhere but the registry and the
  adapter, and the probe checks the binary still has them (research/48).
- **2.1.322, re-verified live 2026-11-10 (D175 (2), research/48 addendum).** Windows 1M / 200K;
  `effectiveWindow` = window − 20K; the percent override still lowers the compaction point
  (`level=compact` at 8K tokens with pct 1, `ok` without). The binary also has per-window
  entries and a rule that a fork ignores the override (Ducter doesn't fork). `verified` is now
  2.1.319–2.1.322.
- **Browser.** Claude in Chrome through `--chrome`; no computer use in `-p` (research/38).

## Codex 0.167.0–0.169.1

- **Models** (`codex debug models`): `gpt-6.2-sol` (0.169.1), `gpt-6.1-sol` and `gpt-6.1-terra`
  500K; `gpt-6.2-astra` (0.169.1), `gpt-6-astra`, `gpt-6-sol`, `gpt-6-luna`, `gpt-5.6-*` 272K.
  Hidden ones (`gpt-reserve`, `codex-auto-review`) are never offered. Effort: the 6.2 and 6.1
  models and `gpt-5.6-sol` default to low, the rest to medium; the luna models stop at max, the
  rest go to ultra (OAR listModels and `codex debug models` agree, 2026-11-18).
- **What a compaction leaves (D1220).** The developer instructions, and the messages sent to it, whole, newest first: up
  to 64,000 tokens with OpenAI's own service, 20,000 with any other provider, counted as UTF-8 bytes over four. Ducter
  relies on 20,000. VERIFIED: source (openai/codex 8eb11e410dab), and the 64,000 against hel's Log (research/338).
- **The list is live (D352).** What the pickers offer is Codex's own `model/list` (OAR
  `listModels`) on that computer, read again when its version changes. The registry above only
  adds what Ducter has checked (the window); a model it doesn't know yet takes the window
  `codex debug models` gives it and is marked `fresh`, so a model released overnight is offered
  and switchable without a Ducter release. The probe reports it as drift to add here.
- **Knobs.** `model_context_window` and `model_auto_compact_token_limit` are typed config keys
  (VERIFIED: `codex debug prompt-input -c key="x"` answers "expected i64 in `key`"). PreCompact
  and PostCompact hooks and `compact_prompt` exist (binary strings).
- **Events.** `compaction_started` and `compaction_ended` both reach Ducter.
- **Browser.** Computer Use works headless under OAR (research/38).
- **0.171.0: tool search by model, and the clean setup's one table (D512).** A model whose
  catalog entry supports tool search (`gpt-6.2-sol`) gets every MCP server as a deferred
  namespace behind tool search and code mode's `exec`; no config switch keeps them direct
  (`features.tool_search` is removed). The app-server sets a thread's `config` after the launch's
  `-c` list in one layer, so OAR's thread `mcp_servers` table replaced the clean setup's
  `enabled=false` entries and the person's servers came back (`codex mcp list` never sees a
  thread's config). Ducter's own servers now ride in the launch as one `mcp_servers={…}` table
  ahead of those entries, the bearer through `env_http_headers`. `features.shell_tool=false`
  drops `exec_command` and `write_stdin`. VERIFIED with `codex debug prompt-input`
  (`packages/runner/test/codex-prompt-input.test.ts`) and the eval's rollouts.

## Background work, per agent (D515, research/222)

`background` in harness-facts: what runs beside a turn, and whether the agent takes a turn of
its own when it ends (`ownTurn`). The runner wakes a task with what ended (`backgroundEnded`)
unless the agent's own turn comes first.

| Agent | Beside its turn | Its own turn after | Evidence |
|---|---|---|---|
| Claude Code | Bash run_in_background, Monitor, a background Agent: OAR tasks | yes | VERIFIED live 2.1.331 (haiku, OAR 0.124) |
| Codex | a command past its yield, a background terminal: an open tool call past `turn_ended`, its `tool_call_ended` when it exits; subagent threads: OAR tasks | no | VERIFIED live 0.172.0 (gpt-6-luna, scratch `CODEX_HOME`) |
| pi | none of its own | unknown | `pi --help` |
| DeepSeek Harness | jobs and subagents: OAR tasks | unknown | DOCUMENTED, OAR 0.124 source |
| Antigravity | not reported by OAR | unknown | DOCUMENTED, OAR 0.124 source |
| Cursor | local runs; not mapped by OAR | unknown | DOCUMENTED, OAR 0.137 source |
| Devin CLI | subagents; no task mapping | unknown | INFERRED, OAR 0.124 source |
| Kimi Code | main turn only (ACP) | unknown | INFERRED, OAR 0.124 source |
| OpenCode | v2 subagents as OAR tasks | unknown | DOCUMENTED, OAR 0.124 source |
| Dim | none: the gateway serves the root session only (`attribution: "opaque"`) | unknown | DOCUMENTED, OAR commit c8792876 |
| Bub | none read: subagent events are Lody extensions OAR does not read (`attribution: "opaque"`) | unknown | DOCUMENTED, OAR 0.148.0 docs/runtimes/bub.md |
| Grok Build | background shells and subagents: OAR tasks | yes | DOCUMENTED, OAR 0.161.0 runtimes/grok/native-turns.js, docs/runtimes/grok.md |

A Codex folder task runs under `workspace-write` (D142), where Codex 0.172 refuses every MCP call
not marked read-only ("approval policy is never"); the person's servers in `config.toml` get
`default_tools_approval_mode="approve"` for that session (VERIFIED live, research/222 §3).

## pi 1.4.0–1.5.1 and DeepSeek Harness 0.2.2-rc.1 (D177, research/50)

pi has no per-session window or compaction flag (`pi --help`); its compaction lives in
settings.json, and `session_before_compact` can cancel or replace a summary (research/11). As
the partner its window is bounded by Ducter's own re-cut at 120K (pi reports the context size
on every turn, VERIFIED), far below pi's own point (the model's window minus 16K).

DeepSeek Harness reads a profile layer from its home (`$DSH_HOME/profiles/acp/cordis.patch.yml`,
the user's layer, applied after every bundle and before OAR's `--patch`). In a home Ducter owns
(the partner, a one-shot, a memory-off task) Ducter writes it (`dshLayer` in `runner/oar.ts`,
the ids in `DSH_PROFILE`):
- the system prompt: `system-prompt` with `includeHarnessIdentity: false` and `personaPrefix` set
  to Ducter's prompt, so the prompt opens the system message; AGENTS.md would arrive as a user
  message of "workspace instructions" that "do not override system instructions";
- read-only: the tool rows that run, write, delegate or plan disabled (bash, pwsh, jobs,
  subagents, workflow, goals, todos, skills, the working-directory switch), `tool-fs` with
  `write`/`edit`/`applyPatch` false, and `DSH_PERMISSION_MODE=read-only` underneath (Ducter's MCP
  tools still answer under it, VERIFIED);
- compaction: `thresholdRatio` = compaction point / W and `retainTokens` = a quarter of it. Its
  default retention (16% of W, ~104K) at or above the threshold rejects the whole plugin at load,
  with no error: no compaction and no overflow recovery (VERIFIED: a 20K point did nothing until
  `retainTokens` was set, then compacted at ~20K and kept the conversation);
- the session-log upload (`session-log-deepseek`, the canonical log sent to DeepSeek's API beside
  each request) off.

Gotcha found here: under Bun 1.3.1 a host that opens and closes several pi RPC sessions is
SIGKILLed after a few (the eval died after 2–9 scenarios, every time; no `process.kill` from the
host). Under the pinned Bun 1.4.4 the same runs finish. Ducter ships 1.4.4; run evals with it.

## Antigravity (D416, research/171): OAR 0.124's facts, not run by Ducter

- **Tasks only.** OAR refuses `disallowedTools`, `systemPrompt` and `userConfiguration:
  "exclude"`, so no read-only partner, one-shot or quick web look runs there; it never takes a
  task on web pages (block `no_web`), and the ranking puts it after every other agent
  (`pickOnly`).
- **The command line.** `agy` ≥ 1.5.0, stable only (`ANTIGRAVITY.minVersion`, OAR's floor),
  found at `OAR_ANTIGRAVITY_BIN`, else on PATH, else `~/.local/bin/agy`. The desktop app carries
  none. Verified range in the registry: OAR's own, 1.5.0–1.5.20 (OAR 0.141.2 pins 1.5.20 in CI
  on Linux, macOS and Windows; D739).
- **Session.** Instructions appended (`appendSystemPrompt`), again on every resume; Ducter's MCP
  over its stdio bridge (no env or headers in an entry); steer and pictures; effort per model
  from its list (`thought_level`); no window or compaction knob (agy compacts by itself; 1M on
  a Gemini account); resume in the same folder only (`ResumeCwdError`).
- **Install / update / sign-in.** Google's manifest per platform, its sha512, the binary to
  `~/.local/bin/agy`; `agy update`; `agy acp --login` with a pasted code; `agy models` for the
  status, its answer only (D594: no token file read, checked or watched; no answer is not
  signed in).
- **Like the others, not direct-only (D771, research/260; was D594).** Google's terms and FAQ
  (2026-12) permit the unmodified agy from another harness, headless `agy -p` included, and its
  extension mechanisms. Its tasks wait (a check, an event or a time), loops, routines, Keeps and
  helpers can run on it, and a usage limit waits for the reset like any agent's. The brief appended
  to its instructions, Mem's bundle and Ducter's MCP are the "supported customization and extension
  mechanisms" the FAQ names. Kimi Code and OpenCode stay direct-only (D600).
- **Quota (D771).** `agy models` first (signed out, `/usage` would start agy's own login and
  wait), then `agy -p /usage --output-format json`, Ducter's own reader
  (`packages/runner/src/agy-usage.ts`): `command.data.groups[].buckets[]` (`window` `5h`/`weekly`,
  `remaining_fraction`, `reset_time`) as windows labelled `{bucket} ({group})`. Not OAR's
  `accountUsage`, which decodes the email from agy's token file. Not read: plan, account, credits;
  never marked `limited` by a read. The reply shape is OAR's observation (agy 1.5.7, 2026-11-12),
  not Google's text; any other reply reads as unavailable.
- **Tool schemas (D479, research/207).** agy hands Ducter's MCP tools to Gemini as
  `FunctionDeclaration.parameters`, an OpenAPI subset; a schema outside it fails the whole request
  (hel 2026-11-22, 1.5.14: `wait_for`'s array without `items`, every task at its first call). A
  model named by its label ("Gemini 4 Neon") is read as the agent's id from its own list when a
  task opens (OAR accepts only catalog ids). The verified range is still OAR's; an agy past 1.5.20
  shows "Ducter hasn't verified this version", which only holds back the night-time update.

## Cursor, Devin CLI, Kimi Code and OpenCode (D600, private research, 2026-11-26): OAR's facts

The four are tasks only: OAR refuses tool denial and leaving the person's setup out for each, so
none can be the partner, a one-shot or a quick web look, and none takes web-reading work.
Their entries and every fact live in `packages/protocol/src/{harnesses,harness-facts}.ts`.

- **Cursor.** Its own `@cursor/sdk` runs the agent (OAR's `createCursorRuntime`), in subprocess
  mode: the SDK is installed on demand in `<data>/tools/node` and handed over as `sdkModule`, and
  a compiled Ducter re-enters its own binary as the child (`runCursorChild`, OAR 0.137's
  `childProcess`). It has pictures, steer, HTTP MCP, a native clean session and Cursor's sign-in
  link or `CURSOR_API_KEY`. It refuses a system prompt, so the brief rides on the first message;
  in-process would refuse the D102 env overlay, so it is never used. Its OAuth apps cannot sign
  the CLI/SDK in; no such route is offered.
- **Devin CLI.** `devin acp` per session, pictures unverified, no steer, no tool denial, no clean
  setup, a first-message brief, and Ducter's MCP over its stdio bridge (credential-free entries).
  `devin auth login` runs in a terminal there; `WINDSURF_API_KEY` works unvalidated; OAR has no
  sign-out. Its installer is its own script; Ducter doesn't install it.
- **Kimi Code CLI.** `kimi acp` per session, pictures, HTTP MCP, skills (`/skill:<name>`), a
  device-code login, a real sign-out, and `usage_update.size`. No steer, no prompt channel, no
  tool denial, no clean setup. **Direct only:** Kimi's community guidelines keep subscriptions to
  personal interactive use, so no wait, timer, routine or Keep runs it, and Ducter never reads its
  quota. Windows is not offered (OAR verifies Linux and macOS).
- **OpenCode.** `opencode acp` per session, pictures, steer (v1 always; v2 from 2.2.7), a native
  prompt replacement and appended instructions (v2), HTTP MCP, skills (`@<name>`), compaction
  events. No tool denial or clean setup. **Picked, never chosen, and direct only:** one sign-in
  route is a provider's consumer subscription OAuth, and Ducter cannot tell which provider is
  signed in; its card says not to use a Claude subscription sign-in. Ducter can install its npm
  command line; v1 signs in from a terminal, v2's provider facade is not wired yet.

Each is in the probe, `agent-path`'s fingerprint, the setup cards and the pickers. No live task
or sign-in has run on any of them yet; `todo.md` carries the checks.

## Dim (D625, OAR's community runtime): `docs/runtimes/dim.md`

Dim (DimAgent) is a Rust coding agent; its command is `dima` from the npm package `dimcode-alpha`
(the `dim`/`dimcode` commands of the earlier package are a different CLI and are not candidates;
OAR also accepts the nightly's `dim-nightly`/`dimn`). OAR added it as a **community** runtime:
`createDimRuntime` is exported from `@botiverse/oar/community`, not `defaultRuntimes`, and OAR
0.138.0 is the first published release that carries it (it landed in commit c8792876, after
0.137.0). Ducter loads that entry dynamically and feature-detects the export, so this build runs
Dim as a task agent and a build with no export still says **即将支持 / Coming soon**. No `dima` was
run and no home was read: the facts below are OAR's adapter and docs, read-only.

- **One home, one App Server.** State lives in a home (`--home`, default `~/.dimcode-alpha` for
  the alpha). Every client of a home shares one `dimcode-server` daemon started by whichever
  client connects first; OAR starts it with `dima runtime list` before `dima acp`, so it outlives
  the session. Ducter never passes a home unless the person set one (`launchArgs` `--home`,
  `--server`, `--model-config`); otherwise Dim's default is used, and OAR adds nothing to it.
- **The session** is `dima acp` over stdio, one ACP prompt per turn. `Session.id` is Dim's
  session id; resume is ACP `session/resume` in the same cwd (another cwd is refused natively);
  `dispose()` detaches (`detachOnDispose`) so the saved session stays resumable, and `session/close`
  is never sent.
- **Capabilities.** Pictures follow the gateway's advertised prompt capabilities (accepted in
  alpha.29). There is **no steer** and **no task stop**; a prompt while one runs is refused
  (`session_busy`), so OAR holds input for the next turn with a **non-durable queue**
  (`queue.durable: false`). Attribution is **opaque**: the gateway serves the root only, so
  subagent frames never reach Ducter. **Context** comes from Dim's `usage_update` (estimated input
  tokens and the window) after each prompt; there is no window or compaction knob, no compaction
  event, and no structured completion for its `/compact`.
- **Model and effort** exist only on a home whose model comes from the provider catalog: `model`
  through the `model` config option, `effort` through `thought_level` (only for a catalog model
  that declares reasoning). A `--model-config` file has neither, so Ducter leaves both to the file.
  `listModels` is unsupported: no picker list comes from Dim.
- **MCP.** Credential-free stdio and HTTP entries; an entry with `env` or `headers` is refused, so
  Ducter's endpoint goes through its stdio bridge. Dim names each tool `mcp_temporary_<id>`.
- **Full access.** OAR sets `full-access` with `session/set_mode` after open (D16's bypass).
- **Sign-in and auth failures.** OAR has no login, account usage or sign-out for Dim: sign in with
  `dima` itself (`/login`, or `/connect` in the TUI for an API key; a `--model-config` home names
  its provider and an `apiKeyEnv`). A turn its credential stops fails as `auth` with
  `credential: "missing"` or `"rejected"`. Ducter grants Dim no static key (`HARNESS_KEYS.dim` is
  empty). The probe can read that it is installed but not whether it is signed in, so its row is
  ready on presence and a missing or rejected credential surfaces on the first turn.
- **Install.** `npm install -g dimcode-alpha` is the documented install; Ducter does not run it
  yet, so the card gives the line. There is no update check, no session listing, and OAR never
  stops an App Server (`dima daemon stop --home` ends it).

Dim's entry and every fact live in `packages/protocol/src/{harnesses,harness-facts}.ts`; the
runner's loader and `adaptSpec` are in `packages/runner/src/oar.ts`.

## Bub (D996, OAR's community runtime): `docs/runtimes/bub.md`

Bub is a small Python agent runtime built from plugins, with an ACP server from its
`bub-acp-server` plugin (`bub acp`). OAR 0.148.0 exports `createBubRuntime` from
`@botiverse/oar/community`; Ducter loads and feature-detects it the same way as Dim's, so this
build runs Bub as a task agent and a build without the export says **即将支持 / Coming soon**.
OAR verified the adapter against the real `bub acp` with a scripted provider and DeepSeek's API
(2026-11-27); Ducter has not run it live. The facts below are OAR's adapter and docs.

- **Settings are Bub's.** `BUB_HOME` (default `~/.bub`) holds Bub's config, its plugin
  environment and its **tapes** (the append-only histories each session reads and writes). The
  model is `provider:model` (`BUB_MODEL`); keys are `BUB_<PROVIDER>_API_KEY` or `BUB_API_KEY`,
  from the environment, a `.env` in or above the cwd, or Bub's config. Ducter passes the `BUB_*`
  settings it inherited and grants only the named `BUB_*_API_KEY`s from its keys file
  (`HARNESS_KEYS.bub`); it never writes anything into `BUB_HOME`. `launchArgs` are refused.
- **The session** is `bub acp` over stdio, one ACP prompt per turn. Resume is ACP
  `session/resume`, confirmed first against `session/list`: an unlisted id or another cwd is
  refused, because Bub would otherwise open an empty tape. `dispose()` detaches, so the session
  stays listed. **Known gap:** two `bub acp` processes on one `BUB_HOME` each rewrite the session
  index, so a session opened by one can drop from it and its resume is then refused (the tape is
  intact). Ducter runs parallel tasks on one home today; a refused resume starts a new session
  from the task's brief and checkpoints, as for any agent.
- **Capabilities.** Pictures as the server advertises; **no steer**, **no task stop**, a
  **non-durable queue** (OAR holds input for the next turn) and **opaque** attribution. Abort is
  ACP `session/cancel`. Usage is the turn's tokens and `usage_update`'s context.
- **Never the partner.** Tool denial, both prompt channels and leaving the person's setup out are
  refused, and Bub's tools run without permission prompts: a task agent only, its brief in the
  first message, never a one-shot or a quick web look.
- **MCP.** Credential-free stdio and HTTP entries; one with `env` or `headers` is refused, so
  Ducter's endpoint goes through its stdio bridge. Bub names a tool `mcp_<server>_<tool>` behind
  its deferred tool loading.
- **Sign-in.** OAR has no login, usage or model listing for Bub. `bub onboard` sets it up; a
  provider's 401 ends the turn as `auth`. The probe sees that `bub` answers and has its ACP server
  (`bub acp --help`), not whether a key is set, so the row is ready on presence.
- **Install.** Bub's own script, `curl -fsSL https://bub.build/install.sh | bash -s -- --preset acp`
  (uv, `~/.bub/.venv`, a link at `~/.local/bin/bub`, which the probe also looks at). Ducter does not
  run it; the card gives the line. No update check.

## Grok Build, formerly Cursor (D1299): OAR's `runtimes/grok`

On 2026-11-30 Cursor became Grok Build: `grok` 2.x carries Cursor's agent harness. OAR 0.161 drives
it with `grok agent stdio` (ACP). Ducter has never run one; the facts are OAR's code and notes and
Grok's own docs.

- **Three things may be on a computer.** `grok` 2.0.5 or later is Grok Build. `grok` 1.x is what it
  was before; `grok update --channel unified` moves it. A `cursor-agent` whose version is a date is
  Cursor's old command line; `cursor-agent update --channel grok` moves it. The 2.x installer makes
  a `cursor-agent` of its own, so `pickGrok` reads the version, never the name.
- **The session.** Pictures, steer (`_x.ai/interject`, no sign that it was read), HTTP MCP with
  headers on new and resume, no task stop, a volatile queue, nested attribution. The model reaches
  MCP tools through its own `search_tool` and `use_tool`. Resume is by id in the same folder.
- **Instructions** are appended natively on a new session (`_meta.rules`) and stay, also after a
  compaction. A resume that sends them alone is refused, so `adaptSpec` leaves them out.
- **Compaction** when asked for (`/compact`, while idle); its own automatic one isn't reported.
- **Its own turns:** when a background shell or subagent ends, Grok starts a turn; OAR takes it on.
- **Never the partner.** Tool denial and leaving the person's setup out are refused; no one-shot, no
  web look; a web task only after the person's switch (D868).
- **Sign-in.** `grok login --device-auth` prints an accounts.x.ai link with its code in it; nothing
  is pasted back. It opens a browser unless `BROWSER` names a command, so Ducter passes `true`
  (not on Windows). `grok models` is the check. `XAI_API_KEY` works; a saved sign-in wins over it.
- **Install and updates.** Its own script (`https://x.ai/cli/unified/install.sh`; glibc 2.28 or
  later on Linux), by the person. It updates itself; no address for its latest version was found,
  so the card names none.

## Tool schemas, per model family (D479, research/207)

Each agent names the model families it sends Ducter's tools to (`toolSchema` in
`harness-facts.ts`); each family's limits are facts with evidence (`protocol/src/tool-schema.ts`).
Ducter's tools are written inside all of them at once, never translated per agent, and
`packages/partner/test/tool-schemas.test.ts` checks every registered tool, listed or not.

| Agent | Families | Evidence |
|---|---|---|
| Claude Code | anthropic | DOCUMENTED |
| Codex | openai (MCP tools sent non-strict) | VERIFIED, Codex source |
| pi | anthropic, openai, gemini | INFERRED (any provider) |
| DeepSeek Harness | openai | INFERRED |
| Antigravity | gemini | VERIFIED, hel 2026-11-22 |
| Cursor | anthropic, openai, gemini | INFERRED |
| Devin CLI | anthropic, openai, gemini | INFERRED |
| Kimi Code CLI | openai | DOCUMENTED |
| OpenCode | anthropic, openai, gemini | INFERRED |
| Grok Build | openai | INFERRED (xAI's own API shape) |
| Dim | anthropic, openai, gemini | INFERRED (a catalog home can hold managed-vendor and OpenAI-compatible providers) |

| Family | What a schema must be |
|---|---|
| gemini | a type on every node (one name); `items` on every array; named `properties` on every nested object; `enum` only on strings; only the OpenAPI subset's keys (no `oneOf`, `allOf`, `$ref`, `const`, `additionalProperties`); names `^[a-zA-Z_][a-zA-Z0-9_.:-]{0,63}$` |
| openai | an object at the top; `items` on every array; names `^[a-zA-Z0-9_-]{1,64}$` |
| openai-strict | as openai, and every object closed with every property required (no agent uses it today) |
| anthropic | an object at the top, no `anyOf` / `oneOf` / `allOf` there |

A free-form map (a connection action's input, an app's keys, a trigger's config) is JSON text,
read back by `jsonArg`; a value a check matches is text (the check compares values as text).

## Where each copy comes from, and how it updates (D156, 2026-11-10)

`channels` in harness-facts (research/42). The real path of the binary decides `how`; each
channel names where its latest is read and how it updates. Ducter never touches an app's copy.

| Harness | npm | Homebrew cask | Its own installer (mark · update · pinned) | App copy |
|---|---|---|---|---|
| Claude Code | `@anthropic-ai/claude-code` | `claude-code` (follows stable) | `/claude/versions/` · `claude update` · `claude install <v>` (VERIFIED `--help`) | the Claude app's own copy |
| Codex | `@openai/codex` | `codex` | `/packages/standalone/` · `codex update` · `install.sh --release <v>` (DOCUMENTED) | inside the Codex app |
| pi | `@earendil-works/pi-coding-agent` | none | `managed-install.json` · `pi update --self` · none | none (inside Ducter from a checkout) |
| DeepSeek Harness | `@deepseek-ai/dsh` (npm's `latest` is a pre-release) | none | none | none |

## One-shots with no tools (D175 (3), research/48 F8)

`noTools` in harness-facts: the judge and the digest writer set `SessionSpec.noTools`, and the
adapter sends Claude Code `--tools ""` (VERIFIED 2.1.322: 9,679 → 629 input tokens a call) and pi
`--no-tools` (DOCUMENTED); DeepSeek Harness runs a one-shot in a Ducter-owned home whose profile
layer drops every tool row (VERIFIED 0.2.2-rc.1: an empty tool list, 228 input tokens for the
judge's prompt, D177); Codex keeps the named denials (no switch known).

## The Nowledge Mem plugin in tasks (D168, D174, research/48 M3/M4)

`memPlugin` in harness-facts: Mem's host name, the plugin's id, and how one session runs without
it when memory is off. The probe checks pi's flag and that `nmem plugins inspect` still names
each host.

| Harness | Host | Id | Off in one session | Evidence | Context it adds |
|---|---|---|---|---|---|
| Claude Code | `claude-code` | `nowledge-mem@nowledge-community` | `--settings {"enabledPlugins": {id: false}}` | DOCUMENTED | unknown (todo) |
| Codex | `codex-cli` | `nowledge-mem@nowledge-community` | `-c plugins.<id>.enabled=false` (ids in config.toml only) | INFERRED: its hooks script may sit outside the plugin | unknown |
| pi | `pi` | `npm:nowledge-mem-pi` | `--no-extensions` (every user extension; `-e` ones stay) | DOCUMENTED | unknown |
| DeepSeek Harness | `deepseek-harness` | `nowledge-mem` (a profile bundle) | a Ducter-owned `DSH_HOME` for that task | INFERRED: DSH unverified | unknown |

What Ducter itself adds to a task's start on each agent (its instructions and where they ride,
its task tools, the first turn, and D417's Mem context bundle on Antigravity and Cursor at its
32,000-char cap) is measured, not recorded here: `focus-window.md` "What Ducter adds to a task's
start", held by `task-startup-budget.test.ts` (D907, D917).

`bun scripts/probe-harnesses.ts` prints each channel's latest beside the verified range
(`--offline` skips it). On 2026-11-10: Claude Code npm/installer 2.1.321, cask 2.1.311; Codex
0.167.0 everywhere (verified); pi 1.5.0; DeepSeek Harness 0.2.2-rc.1.

## One account per folder (D503, research/219)

Each agent keeps one signed-in account per config folder, and says who it is with no model call
(`account` in `harness-facts.ts`):

| Agent | The folder | Who is signed in | Sessions |
|---|---|---|---|
| Claude Code | `CLAUDE_CONFIG_DIR` (default `~/.claude`; on macOS a keychain item per folder) | `claude auth status --json`: email, org, `authMethod`, plan; no token | `<folder>/projects`: a session resumes only in its folder |
| Codex | `CODEX_HOME` (default `~/.codex`) | `auth.json` `tokens.account_id` (`codex login status` names no account; the app-server's `account/read` gives email and plan) | `$CODEX_HOME/sessions` |

Ducter keeps only a fingerprint of the account (`DeviceHarness.account`), so the same account on
two computers counts as one limit (`design/where.md` §21).
