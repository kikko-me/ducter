# System: Adapter, Identity, Safety, Storage

> Design note for principles 15–19 · Evidence: `research/03`, `04`, `05`, `07`, `08`, `09`,
> private `10`.

## Adapter over OAR (principle 15)

- The runner is TypeScript on the **latest** OAR, behind Ducter's own narrow `HarnessPort`.
  Each Ducter release locks one verified OAR version and upgrades continuously.
- **The runner ships as one compiled binary** via `bun build --compile` with **Bun pinned to
  1.4.4** (1.3.1 lacks `getSystemErrorMap`). It builds in about 0.5 s, comes out at
  103 MB / 44 MB gzipped, and cross-compiles to Linux from a Mac. Node SEA (official
  nodejs.org binary, `codesign --sign -` on macOS) is the CI fallback, since OAR is tested on
  Node. A live Claude Code turn ran from the binary with no node or bun on PATH [18].
  Ducter-side requirements:
  - a `shell-env-capture` subcommand that must not call `process.exit`, whose output is
    **never logged** because it contains secrets;
  - setting `SHELL` and `USER` when the environment is stripped;
  - pi as a subprocess, or with the captured env copied into the runner's env;
  - Cursor deferred.

  Still untested: Linux and Windows runs, the MCP tool server inside the binary, and OAR's
  suites against the binary.
- **Declared capabilities**: prompt override, history synthesis, fork / fork-at-message,
  read-fold support, mid-run injection, cache telemetry, TTL, **cache scope** (prefix vs.
  thread), and config isolation.
- **The Ducter tool server** goes into every harness. It is small (well under 20 tools) and
  fixed at session start.
  **A task's session never runs without it (D985).** A task asks for it as required
  (`SessionSpec.requireOwnTools`). On Codex, Ducter's server is `required = true` with a 30 s
  start, so a server that didn't come up fails `thread/start` instead of leaving a session blind
  (Codex otherwise starts the thread and only reports the server's startup "failed"; VERIFIED on
  0.175). The runner starts it once more after 5 s; a second refusal is the start's failure
  (`cant.tools`, self-repair.md), never a turn sent to a session without its tools. Agents with no
  way to require a server at their start are listed in `todo.md`.
- **Practices to adopt from Raft:**
  - pure-function recycle decisions;
  - an outbox with sequence numbers for lifecycle frames;
  - a hold-before-send check so the model never acts on stale context;
  - a circuit breaker on repeated identical errors;
  - auth errors go to the user; quota errors back off;
  - known-bad CLI versions are blocked;
  - tests use fake runtimes that fail on forbidden calls, a fake clock, and snapshots of every
    prompt string.

### The user's own harness config: partner isolated, tasks inherit (2026-11-09)

`SessionSpec.isolateUserConfig` maps to OAR `userConfiguration: "exclude"` (Claude Code:
`--setting-sources project,local --strict-mcp-config`, `claudeMdExcludes` for the user's
`~/.claude/**` memory, auto-memory and claude.ai MCP servers off; login and session history
are kept). `--bare` is not usable: it drops OAuth / subscription login.

- **Partner: always isolated.** Its behavior is Ducter's persona and nothing else. Measured
  live: the author's global `~/.claude/CLAUDE.md` ("chat in Chinese") beat "reply in the
  user's language", user plugins' SessionStart hooks injected extra context, and user MCP
  servers pushed Ducter's tools behind ToolSearch, all on the ack's critical path (20 s
  acks). Isolation cut a trivial turn from 12 s to 5 s (lead's experiment). Every harness has
  its own way to the same clean setup (D85, below).
- **Tasks: inherit by default** (runner option `isolateUserConfig`, default false). A task
  works in the user's repo the way the user codes there: their skills, hooks, `CLAUDE.md`
  and MCP servers are deliberate choices, and a power user expects a Ducter task to behave
  like their own Claude Code session, their Nowledge Mem plugin included, running as the
  persona (D168; off in the task only when memory is off in Ducter); a browser place runs clean. The cost (slower start, extra context) is off the
  user's attention path, since the ack comes from the partner. Turn it on for untrusted or
  shared-machine setups.
- **What every task leaves out of the harness's own tools** (D241, re-justified in D282,
  research/92 §3): only what competes with Ducter. Claude Code: plan mode and AskUserQuestion (the
  person's turn is Ducter's report_to_main), Cron ×3 and ScheduleWakeup (D267's `wait_for` time is
  the task's clock), **PushNotification** (a push to the person's terminal and phone, around
  Ducter) and **RemoteTrigger** (scheduled remote agents on the person's claude.ai account, which
  outlive the task). The partner's session gets the same list, and Workflow with Agent (read-only).
  **Agent and Workflow stay** outside browser places (D282): their agents report back to the task,
  which keeps the brief, and the tools that act for the person outside a browser (the phone, the
  person's apps) are Ducter's own, with the Go gate enforced by the tool and written in its
  description.
- **A task lists the person's skills as their own session would** (D282, research/92 §2): D135's
  small window would shrink the listing (Claude Code: names only), so a task sends
  `skillListingBudgetFraction: 0.05` (Claude Code `--settings`) and
  `-c skills.max_context_tokens=5440` (Codex). The brief is appended (Claude Code's appended
  system prompt, Codex's developer instructions), never replacing the harness's own prompt.
- **Slash commands typed in a task** (D282): Claude Code runs them headless (the person's commands
  and skills, `/review`, `/compact`, `/context`), so they go as typed; `/model` and `/effort` are
  Ducter's in-place switch on every agent; Codex's bare `/compact` is OAR's manual compaction. Codex: an ordinary task keeps the person's
  `multi_agent`; its subagents inherit the brief (`developerInstructions`, codex 0.167.2 source)
  unless an agent role of the person's replaces it.
- **Every agent at full strength** (D515, research/222): a task keeps the agent's own background
  work, subagents, browser and computer use, and the person's own plugins, skills, MCP servers,
  hooks and memory. What it leaves out each has a Ducter equivalent or a safety reason (D241,
  D282). Background work keeps the session open, and its end reaches the agent: Claude Code's own
  turn reads it; Codex (whose background terminals take no turn) and an agent not known to take
  one are woken with what ended and its output's tail (`background.ownTurn` in harness-facts). A
  Codex folder task's sandbox keeps the person's MCP servers working
  (`default_tools_approval_mode="approve"` for each server their `config.toml` names). A Codex
  task in the person's Mac apps has one route for them, Ducter's app tools (D235).

- **Task model:** the partner may pass a model per task. If it passes none, `DUCTER_TASK_MODEL`
  applies (Claude Code); if that is unset, the harness's own default applies.

### First-wave harnesses (D85, research/34)

One table (`packages/protocol/src/harnesses.ts`), one adapter (`packages/runner/src/oar.ts`
`adaptSpec`). What differs per harness:

| | Claude Code | Codex | pi | DeepSeek Harness |
|---|---|---|---|---|
| Partner | yes | yes | yes (D177; passed the eval on `deepseek/deepseek-flash`) | yes (D177; passed the eval on `deepseek-official/deepseek-flash`) |
| Clean setup | OAR `userConfiguration: "exclude"` | `-c` overrides: Ducter's own servers as one `mcp_servers={…}` table first, then each user MCP server `enabled=false` by name (D512: never OAR's thread `mcp_servers`, which replaced those entries and brought the person's servers back), `features.{hooks,apps,memories,goals,multi_agent,multi_agent_v2,…}=false`, `notify=[]` (tasks too keep goals and subagents off, D240); partner also drops plugins, images, computer use | pi flags `--no-skills --no-context-files --no-prompt-templates --no-extensions --no-themes` on its RPC process; a task gets its project's own AGENTS.md / CLAUDE.md back, appended after its brief (D241: from its folder up to the repository's top, never pi's global one; pi has no flag for that) | a Ducter-owned `DSH_HOME` + `DSH_AGENTS_HOME` per setup, `<dataDir>/harness/dsh/<hash of its profile layer and AGENTS.md>`, so the same setup resumes in the same home; a task's (memory off, a browser place, D241) is its folder's, `<dataDir>/harness/deepseek-harness-{memory-off,browser}/<hash of its folder>`; its profile layer (`profiles/acp/cordis.patch.yml`) also turns the session-log upload off; the key comes from the env, `keys.env`, or else the person's own DSH credential file, passed as `DEEPSEEK_API_KEY` (the key, never the file) |
| Partner prompt | system prompt | `baseInstructions` | system prompt | the system prompt's whole opener: the profile layer's `system-prompt` row, `includeHarnessIdentity: false` + `personaPrefix` (D177; a prompt with `{{` falls back to `$DSH_HOME/AGENTS.md`, which DSH sends as "workspace instructions" in a user message) |
| Task brief | append | `developerInstructions` | append | first message, `<instructions>…</instructions>` |
| Ducter's MCP | HTTP + bearer | HTTP + bearer (clean setup: a launch `-c`, the bearer in the session's env through `env_http_headers`, D512) | HTTP + bearer | stdio bridge (`mcp-bridge.ts`), target in a 0600 file |
| Read-only partner (principle 6) | write and run built-ins denied by name | `features.shell_tool=false` (no shell at all, D512) over `sandbox_mode="read-only"` | an allowlist `--tools read,grep,find,ls,mcp__*`, plus bash/edit/write excluded (D177) | the profile layer drops every tool row that runs, writes, delegates or plans; `tool-fs` keeps `read`; `DSH_PERMISSION_MODE=read-only` underneath (D177) |
| Window and compaction (D135) | `CLAUDE_CODE_AUTO_COMPACT_WINDOW` + percent | `-c model_context_window` / `model_auto_compact_token_limit` | none per session: Ducter's re-cut at 120K is the bound | in a Ducter-owned home, `compaction-basic.thresholdRatio` = compaction point / the model's 1M window, `retainTokens` a quarter of it (D177) |
| Runs as | `claude` | `codex app-server` | `node <OAR's bundled pi rpc-entry>` (Bun cannot host it), else the user's `pi` | `dsh --profile acp` |
| Signed in | `claude auth status`, or a `CLAUDE_CODE_OAUTH_TOKEN` in `<dataDir>/keys.env` | `codex login status` | a provider key in `~/.pi/agent`, the env or `keys.env` | a DeepSeek key in the env, `<dataDir>/keys.env`, or DSH's credential file |
| Keys it is given (D102) | `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` | `OPENAI_API_KEY`, `CODEX_API_KEY`, the `env_key` its `config.toml` names | its provider keys, not `DEEPSEEK_API_KEY` (pi on DeepSeek signs in with its own `/login`) | `DEEPSEEK_API_KEY` |
| Models offered as the brain | Opus (smart), Sonnet (fast) | its listed models | what pi lists; DeepSeek's `deepseek/deepseek-v4-pro` smart, `deepseek/deepseek-flash` fast | `deepseek-official/deepseek-v4-pro` smart, `deepseek-official/deepseek-flash` fast |

- **The brain** is `Settings.brain = { harness, model? }` (default Claude Code + opus; with
  nothing chosen and Claude Code not signed in on the home, the first signed-in of Codex,
  DeepSeek Harness, pi: `PARTNER_FALLBACK`, D150, D177). The
  partner reads it at each session start; a session id never crosses harnesses (the prompt
  hash covers the harness; Claude Code keeps the prompt-only hash so upgrades still resume).
- **Read before the turn (D446).** When a task on the home already waits for the reset of the
  partner's own agent's account (D297's armed limit wait), the account is read before the partner's
  next turn (`BrainHold.ahead`): used up (or unread, with the task's reset known), the agent is held
  at once with the same line, so no turn fails first; room left, the turn goes as it is.
- **The brain held (D435).** A partner turn that fails on its own agent before saying anything
  (OAR's `quota` or `rate_limited`, read by D297's `limit-hit.ts`, now in `@ducter/protocol`;
  any other failed turn, a stream that ends empty, a session that won't start) holds that agent
  in core (`core/src/brain-hold.ts`, `partner_session` `brain_held` / `brain_back` on the
  `partner` stream, so a restart keeps it) until the reset it named, else the account's used-up
  window, else 10 min (throttle, error) or 1 h (quota). Meanwhile `partnerFallback` (and so
  `brainNow`, the web look) is the next of `PARTNER_FALLBACK` signed in on the home, may be the
  partner, not itself held, not spent by its own account, not ruled out by a never rule with no
  words and no kind of work. The same triggers run again on it at once, from the projection (a
  fresh session). With none, the drain keeps the triggers (handledSeq stays, so a restart finds
  them) and runs them in order when the hold's time comes; a turn on the held agent that goes
  through ends it. The person hears one line by code (`words.ts` held*/wait*) when a time out
  starts and when nobody can answer any more; the eval's own harness (`opts.harness`) is never held.
- **Too slow to start (D1247, #980).** A start that ran out of time (`protocol/src/start-again.ts`,
  `self-repair.md`) is tried again at once, three in all, on the same agent, while the waiting line says
  **还在启动 {agent}… / Still starting {agent}…** (activity `thinking` with the agent as `about`). After
  that the agent is held as above for 2 min, not 10, with trouble `slow`: the computer is slow, never the AI.
  Another agent or model chosen meanwhile is started at once.
- **Before the first reading (D1247).** With no agent chosen, the partner's own is decided by who is signed in on
  the home. Before it starts one, never with a session live, it waits for `core.agentsKnown`: undefined once Claude
  Code is found signed in (or last answered so) or each agent that may be the partner was read (`thinkersNow`),
  whatever else that probe still looks at; once per run, 60 s at most. Closing or a choice ends it, and whether
  anybody here can think is asked again after it.
- **Why it failed (D1224, #980).** `protocol/src/ai-trouble.ts` reads a failed turn's status and error
  type into one `trouble` (auth, balance, model, refused, unreachable, silent), kept on the hold, in the Log
  and on the line said; the sentence is shown behind See why, never matched. The type comes first, then OAR's
  class, then the status. How a turn ended is judged once, in `runTurn` (`Unanswered`), and acted on in
  `heldTurn`; `raw.kind: "alive"` (runner/oar.ts, the partner's session only, at most every 5 s) is what a
  turn still thinking or writing shows, from OAR's events and from raw frames it reads none from (`lifeFrame`).
  An event stream that ends before its turn did is a failed turn (`failure: "gone"`), unless Ducter is stopping (`Partner.stop`, called by `goingAway`): then `inflight` stays in the state for the next start, which keeps it (`cut`) until a turn takes those messages up, so a second kill loses nothing; the lines code said meanwhile are named in it, never taken for the start of an answer. `carriedFrom` tells that next turn what this one did, from the Log (`doneSince`, which reads outward acts through core's `did.ts`, not from a list of tools).
  A turn that did anything, ran out of time or lost its agent runs once more at most (`ranOnce` in state.json, per message or wake); one refused before that is the hold's to retry. A hold stays owed (`brainHold.owed()`, in the Log) until `tellHeld` says it or an answer gets through; the person's first waiting message hears it either way (`toldWaiting`). Anything else meant for the person says it at once when it has to wait (`meant`); a timer is said to be due (`tellDue`, once, `toldWaiting`) and keeps waiting, and the turn it later wakes is told so (`dueNote`). `giveUp` names everything a turn leaves behind, and only then marks it handled. `turn-ends.test.ts` holds the whole table. `brainBy` in settings.json and partners.json says who picked the model. `brainNow.held.say` is the line
  for Settings, written by the home for every client.
- **A free key's day (D449, research/195).** The key check keeps whether a key is on a free tier
  (OpenRouter's `is_free_tier`; a Gemini key always) in `<dataDir>/free-budget.json`
  (`core/src/free-budget.ts`; no key, no words) with the day's count: one request per turn plus
  one per finished tool call (the partner's turns via `CoreApi.freeBudget.spend`, a task's on pi
  from the Log), the cap the provider documents (`FREE_TIERS`) or said, set right by its
  `X-RateLimit-Remaining`. `readFreeLimit` reads the provider's own 429 from a failed turn's words
  whatever OAR called it (OpenRouter's `free-models-per-day` and `X-RateLimit-Reset`, else UTC
  midnight; Gemini's `PerDay` quota at midnight Pacific, its minute at `retryDelay`), so
  `limitHit` gives `source: "provider"` with the true reset and the hold above (and D297's waits)
  never guess an hour; the hold carries `free` so the line names the provider and the paid way.
  On the free key the fresh look skips code results (an outward Go's look stays until the day is
  low), the doc check never bounces (code only), a task's brief asks it to be frugal; the first
  skipped look is said once after the partner's next words. `brainNow.budget` is Settings ›
  Partner's readout, sent only on a free key.
- **Tasks** take the partner's choice, else the top of `fw_candidates` (D89: rules, then the tier
  table) among the accounts `Settings.taskAccounts` leaves on. Its limit-left step needs a
  limit a harness reports; none does yet (D133).
- **One tool-name form:** an MCP tool is `mcp__<server>__<tool>` whatever the harness reports;
  reasoning a model writes into its reply (`…</think>`) is dropped before the Log.
- **Keys for API-key harnesses** live in `<dataDir>/keys.env` (0600, `KEY=value`; D102), never
  in the Log, a setting or a process environment, and go only to the harness the row above
  names (the Devices field is not built). Keys an older install left in `<dataDir>/env` move
  there on start.
- **A harness child's environment is an allowlist** (D102, `packages/runner/src/child-env.ts`),
  never Ducter's own environment inherited whole:
  - the basics: PATH, HOME, user, shell, locale (`LANG`, `LC_*`), terminal, temp folder, time
    zone, `XDG_*`, `GIT_*`, proxies, CA bundles, the SSH agent socket, common toolchain homes;
  - Ducter's non-secret `DUCTER_*` settings;
  - the harness's own non-secret settings: `CLAUDE_*`/`ANTHROPIC_*`, `CODEX_*`/`OPENAI_*`,
    `PI_*`, `DSH_*`;
  - the keys above, from Ducter's environment or `keys.env`; then what the session spec sets.
  - Any other name that looks like a key, token, secret or password is removed, whatever its
    prefix. The probes (installed, signed in, models) run with the same environment.
  - Built as an OAR env overlay (null removes), so OAR's own removals still apply.
  - Claude Code and Codex sign in from their own stored logins (Keychain or
    `~/.claude/.credentials.json`; `CODEX_HOME/auth.json`); the live task test passes on both.
  - A task no longer inherits tokens such as `GITHUB_TOKEN` from the shell Ducter started in.
- **What the person's login shell exports reaches every harness too** (D940,
  `packages/runner/src/login-env.ts`, merged in `child-env.ts` through `oar.ts` `harnessEnv`, the
  one place every session, probe and sign-in passes): a home or worker the Dock or launchd started
  never ran `~/.zshrc`, so an MCP server configured with `bearer_token_env_var` failed to mount.
  - *When:* once at start, not waited on, on the person's own long-lived computers. Not from a
    terminal: `$SHELL -l -i -c` printing `env -0` between two markers made for that read, stdin
    closed, 5 s at most; only what lies between the markers counts. From a terminal: the process
    environment is the shell's, nothing is started. Never on Windows, as root, in a container,
    with `DUCTER_LOGIN_ENV=0`, or under `bun test`. `rereadLoginEnv()` reads again (for
    Settings; no control yet); an update or restart reads afresh. Held in memory only.
  - *What:* what the shell adds or changes, every name, as the person's own terminal gives every
    agent, so a secret-shaped name passes the allowlist here. Left out: `DUCTER_*`, `NMEM_*`,
    `OO_CONFIG_DIR`, the GitHub tokens (D272), every agent's sign-in key (those keep the
    `keys.env` route, so a key in `.zshrc` never moves a signed-in agent onto API billing) and the
    shell's session marks (`PWD`, `SHLVL`, …). PATH: the shell's first, then the app's, D386's
    `tools/prefer` ahead of both. What Ducter sets for the task is applied after and always wins.
    A task started from untrusted content (D780) gets none of the layer's secret-shaped names,
    except one the person's own config of that agent names for an MCP server (D940's open call,
    `mcp-env-names.ts`: Codex's `bearer_token_env_var`, `env_vars`, `env_http_headers`; Claude
    Code's user-scope `${NAME}` references; names only, never a value, never a project's `.mcp.json`).  - *Fails:* a hang, a failure or no markers keeps the app's environment with one log line; the
    log never names a variable or a value, only how many. ACP agents (acp.ts) keep their own
    granted list and are not widened.
- **Ducter's own folder is not a task's** (D944). Every task's brief says its data folder is
  Ducter's, never to be read or changed, the task's own folders in it aside; Claude Code's file
  tools are denied Ducter's private files there (`ducter-boundary.ts`: databases, keys, settings,
  logs, kept sign-ins, the partners' folders), never the whole folder. Codex, pi and the rest have
  no per-session path rule: the brief line holds there.
- **What a task inherits for git and GitHub is decided in one place** (D272,
  `packages/runner/src/task-credentials.ts` `taskCredentials`, applied by `oar.ts` `harnessEnv`):
  - *Today (`home`)*: a task runs as the person, on the computer that does the work. Its git reads
    the person's git config from `$HOME` (or `GIT_CONFIG_GLOBAL`), which, after 在 {computer} 上登录
    GitHub or `ducter git login` (`gh auth setup-git`), names gh as github.com's password helper; gh
    reads its login from its config folder (`GH_CONFIG_DIR`, else `$XDG_CONFIG_HOME/gh`, else
    `~/.config/gh`) or the keyring; ssh keys come through the agent. So the task keeps exactly that
    route: `HOME`, `GH_CONFIG_DIR`, `GH_HOST`, `XDG_CONFIG_HOME`, `GIT_CONFIG_GLOBAL`,
    `SSH_AUTH_SOCK` (only those set), and never a token (`GH_TOKEN`/`GITHUB_TOKEN` stay out).
  - *A sandbox (`sandbox`, not built: a container or a separate user)* has no `$HOME` of the
    person's. It gets the route made explicit, never the whole environment: a token scoped to it,
    handed in by whoever starts the sandbox (never read from Ducter's own environment), as
    `GH_TOKEN`, and git told through `GIT_CONFIG_COUNT/KEY/VALUE` (no file written) to clear other
    helpers for `https://github.com` and ask `gh auth git-credential`. No token: nothing at all.
    Test: `packages/runner/test/task-credentials.test.ts` (the route is carried, unrelated keys
    are not).
- **Signing a computer in to GitHub** (D272, `packages/protocol/src/git-login.ts`, research/87): the
  home, or a worker through its `gitLogin` op, runs `gh auth login --hostname github.com
  --git-protocol https --web` with no terminal (`GH_PROMPT_DISABLED`, `NO_COLOR`, no
  `GH_TOKEN`), reads the one-time code and link from gh's stderr, answers them to the client
  (`git_login_state` code), waits for gh to exit (16 minutes at most), runs `gh auth setup-git
  --hostname github.com`, and reads the account back (`gh auth status --json hosts`, text on an
  older gh). One sign-in per computer at a time. The fallback key goes to `gh auth login
  --with-token` on stdin only. gh stores the login where it always does (keyring, else its
  `hosts.yml`); Ducter keeps nothing and logs nothing. `ducter git login` runs the same module
  on the computer it is typed on.
- **Helpers Ducter runs itself get an allowlist too** (D102, `packages/protocol/src/tool-env.ts`):
  the basics (paths, user, locale, temp folder, proxies, CA bundles, `XDG_*`) plus the helper's own
  settings, and no other secret-shaped name.
  - nmem (memory and Bridge): `NMEM_*`, its own API key included.
  - git in the user's repo (worktrees, merge, push): `GIT_*` settings, the SSH agent, GnuPG.
  - gh (a draft PR): git's, plus `GH_*` and the user's own `GH_TOKEN` / `GITHUB_TOKEN`.
  - The doctor's probes: a harness sees what its session would (the list above), nmem and git
    their own, anything else the basics.
  - A check (D112) has its own, narrower list (`packages/protocol/src/checks-run.ts`).
  - Not yet scoped: the cua-driver spawns of the browser (`packages/runner/src/browser.ts`).
- **The partner's session is read-only** (principle 6, `SessionSpec.readOnly`; per harness in
  `design/conversation.md` "Executors"). Bypass stays (D16): nothing asks, the write and run tools
  are simply not there. On every first-wave harness (D177: pi by an allowlist, DeepSeek Harness
  by its Ducter-owned home's profile layer, both checked live in research/50 §2).
- **Known gaps:** Codex's global `AGENTS.md` and `personality` are not left out (unverified);
  Codex lists the partner's sessions in the user's own history; pi's model list does not test
  its keys; in its owned home DeepSeek Harness sees only the DeepSeek key, not the user's other
  provider routes; pi's clean flags leave the person's global `SYSTEM.md` in (it replaces pi's own
  prompt in a task; no flag turns it off, D241).
- **Browser tasks: a clean setup** (W5-2, D62, D240, D241): only the curated cua-driver tools and no
  user MCP servers, plugins, hooks or CLAUDE.md; the harness's own built-in tools stay, less the
  ones that start a model without the brief (Claude Code's Agent and Workflow; Codex's subagents,
  since a role of the person's would replace the brief). DeepSeek Harness runs in a home of
  Ducter's for the task, with all of DSH's own tools. Their `log_search` / `log_read`
  are scoped to their own task (D62; built in `packages/core/src/tools.ts`). Reaching the user's own Chrome is
  allowed since D126; the harness's own browser tools are in "Screen places" below.
- **An agent that can't be held to this** (`noWebTasks`, D416: Antigravity, Cursor, Devin CLI, Kimi
  Code CLI, OpenCode, Dim) takes no browser place unless the person turned on its **也在网页上做事 / Work
  on web pages too** (`settings.taskAccounts[agent].web`, D868). Then its browser place is
  Ducter's own browser only (D151; never cua-driver, whose tools can't be denied to it, nor the
  person's Chrome), it ranks after the held agents unless the person chose it, and one with no setup
  isolation gets the brief's isolation note (`UNISOLATED_BROWSER_NOTE`); Cursor's own `exclude` leaves
  its setup out.
- **Codex tasks keep Codex's own Computer Use and browser use** (D130): `cua_repl` (a bundled
  plugin) reaches any app, including the user's signed-in Chrome. Under a clean setup a task
  (`keepNativeTools`) keeps plugins on, turns off by id every plugin the user enabled except
  `browser`, `chrome`, `unified-computer-use` and `computer-use` (`@openai-bundled`), and keeps
  the desktop app's `node_repl` server; the partner's clean setup still sets
  `features.plugins=false`, the only switch that removes `cua_repl` (research/38). Plugin ids go
  in bare (`-c plugins.chatcut@chatcut-inc.enabled=false`); a quoted id is not matched. Every
  Codex task outside a browser place gets the Computer Use rules in its brief
  (`codexComputerBrief`) and the tripwire below, armed once it reaches for Chrome.

## The decision port (D969, research/299)

A read where a cheap answer replaces a whole turn goes through one port (`packages/core/src/decide.ts`):
one typed question, its options, and the option that is today's behaviour. The backend answers a pick
and, when it can, a confidence. The port gives today's behaviour back on a timeout (30 s for a model,
3 s for Jev and Gemini), an error, words the backend's own policy refuses, a pick outside the options, a confidence under the floor (0.7 by default) or a
spent daily budget, and never throws. Every read is a `decide_read` in the Log (`looks` stream) without
the message's words.

- **Backends.** The person's cheapest model through the harness (`judgeModel`, `createHarnessAsk`) by
  default. Jev (TypeSafe's `systemone`, `packages/core/src/jev.ts`) is opt-in with the person's own key,
  kept at `<home>/decide/jev.key` (0600); a preview until E3 passes. Gemini (Google's `/v1beta/decisions`,
  `gemini-decision.ts`, model `gemini-decision-2`, D1158) is the same with its own key at
  `<home>/decide/gemini.key`: experimental, never called live yet. Its option ids are narrowed to a safe
  set and mapped back. Set in 伙伴 › 更多 › 小判断 / Partner › More › Quick calls (D1022).
- **What it may decide.** What a message asks or is about: work or not, which Auto, nothing, or (D1022)
  which partner a DM's new conversation is for. Never who wrote it, who was addressed by a name or a
  reply, whose thread or whose yes: those stay rules (§Safety).
- **Users today:** the Auto's door read, a teammate's @ in a group (`channels.md` §20), D1018's thread
  answer, and whom a DM's new conversation is for (`route-read.ts`, `channels.md` §10).

## Waits (principle 16)

Waiters live in a table, multiplexed onto one alarm per Durable Object. Handlers are
idempotent because alarms can fire twice. Predicates are polls, webhooks, or timers.
Semantic predicates run on the cheapest capable model, and only when their observed input
changes.

## Identity and Mem boundary (principle 17)

- **Persona and windows (D141).** A persona is one Mem AI Identity, bound once and kept in
  `persona.json` (`mem {agentId, space?, owned, label?}`): the user's own `NMEM_AGENT_ID` (with
  their `NMEM_SPACE`) when Ducter runs with one, adopted and never edited; else `ducter`,
  adopted if it exists, else enrolled with the partner's name and source app `ducter`, no Space
  of its own. A key that may not enroll (a Cloud team member's) binds the id without a profile:
  Mem records the id on writes either way. Its windows run as that same identity: the session
  spec sets `NMEM_AGENT_ID` (and `NMEM_SPACE` when bound) explicitly, and no other NMEM_*
  reaches them.
- **Nowledge Mem inside tasks (D168, `memory.md` "Mem and tasks").** A task keeps the user's
  Nowledge Mem plugin and runs it as the persona (`NMEM_AGENT_ID`, `NMEM_SPACE`), with
  `NMEM_NO_MAILBOX_NOTICE=1` so the persona's Bridge mailbox stays the partner's. Where the
  plugin isn't installed for that agent there, Ducter's recall and a read-only `memory_search`
  (answered by the home) fill in. A task proposes `remember`; only the partner writes
  memories. With memory off, the plugin is turned off by id in the session.
- **Mem carried to every task (D393, `memory.md` "Mem carried to every task").** Mem is connected
  once, at the home. A task on another computer (or in a sandbox there) gets `NMEM_API_URL` (the
  home's `/mem` relay) and `NMEM_API_KEY` (a per-task key that dies with the task); the relay puts
  on the home's own credential, which never leaves it; only Mem's data paths pass, and the one team
  read `nmem team whoami` (`GET /members/me`, D927); the library is read-only to tasks, except that
  a task opened for an Auto may list, add to and update the one records folder its file names
  (D932). A Claude Code
  task there without the person's own plugin gets Mem's plugin from the home by `--plugin-url`, for
  that session only. An Antigravity task (no per-session plugin) gets Mem's two steps from Ducter
  instead, on its own computer with Mem's nmem: the Context Bundle before its first turn, its thread
  saved after each turn (D417).
- **Nowledge Mem in the user's agents, per computer (D169).** Ducter reads Mem's own local
  check per computer, shows one line per agent in its coin detail, and recommends it once
  where it is missing; it installs only through a task the user starts (Go on the card, or
  装上), following Mem's official setup guide. Never silently (D17).
- **Nowledge Mem on a computer for tasks (D366, re-scoped by D393 to the person's own sessions there).** A worker says where Mem stands there (Mem's own
  `nmem doctor`); on the person's tap Ducter puts Mem's command line in its own tools folder (uv,
  pinned) and signs it in with the person's one-time link through Mem's own `nmem connect`, which
  also connects that computer's Codex and Claude Code. Only when the home has Mem; the link is never
  kept; the home's `NMEM_CLI_PATH` never goes to a task elsewhere.
- **What is identity, and what isn't (D538).** A persona's AI Identity is who the partner is: its
  name, its voice, what it knows about the person. Where the person's work runs is not: a computer's
  memory, cores and load are measured by the computer itself (`where.md` §24), never remembered, and
  the person's word on which computer gets which work ("haswell 内存大，验证的活多放它", "hel 别跑浏览器")
  is a computer rule in Ducter's rule store, shared by every partner. It is never written into an
  identity profile or its L1. While Mem is on it is also mirrored into the person's Space as their own
  preference (label `computer-placement`, `source_app = ducter`, the default partner's identity as the
  writer, one memory per rule, archived when the rule is removed), so their other agents outside
  Ducter know it; `rules.json` stays the source of truth placement reads (`memory.md`, "Computer
  rules in Mem").
- **L1** is built from the identity's stable sections (read without Working Memory) and
  hashed by Ducter. Changes are adopted only at cut points. Working Memory enters as an L4
  delta (D368, built): read-only in the background at most every 30 minutes, given once per
  session and again when it changes, fenced as the person's own notes (data, never instructions),
  never said as read; the morning note ranks its finds by its focus (`memory.md`, "Working
  Memory and past conversations").
- **Writes to Mem.** Ducter writes only its own persona, via compare-and-swap, and user edits
  win. It also writes distilled memories, the person's computer rules while Mem is on (D538), the files
  Ducter made that the person keeps there (D566: Artifacts in a 「Ducter」 folder, by a tap, their
  word or the Settings default; `memory.md` "Files in Nowledge Mem"), and,
  if the user opts in, finished window transcripts. It never mirrors the channel (no transcript of
  the conversation, ever) and never creates Spaces without opt-in. Amended by D822: when the
  person turns on **让你别的 AI 也能找到我们聊过的 / Let your other AI tools find what we talk about**
  (Settings › 记忆, off by default), each closed part's frozen digest (D123) goes as one thread under
  the persona, from then on: a summary they chose, not a mirror. A part with someone else's words in
  it, or anything key-shaped, stays here (`memory.md` "The conversation in Nowledge Mem").
- **Provenance on every Mem write.** It records *who*, *through what*, and *from where*:
  - who: the persona's AI Identity (`agent_id`), set wherever Mem accepts it;
  - through what: `source_app = ducter`;
  - from where: the window ID and the Log pointer, in Mem's source/link metadata where
    supported, never mixed into the memory text.

  So every memory traces back to the exact Log events, and windows are never separate authors.

  *As built (partner memory slice, `packages/partner/src/memory.ts`):* writes go through the
  user's own `nmem` CLI: `nmem m add --stdin --title … --source ducter --source-app ducter
  --source-msg "ducter;persona=<id>;log=<seq>[;task=<id>]"` (nmem keeps the last under
  `metadata.source_message_id`; the CLI has no general metadata flag) `--agent-id <persona's
  identity>` and `--space` only when the binding has one; search passes the same `--space`, and
  the L1 bundle is read with `--agent-id`. Verified live (D141 (6)): the stored record carries
  `metadata.agent_id`, `metadata.source_app = ducter` and `metadata.source_message_id`. Missing
  or unreachable Mem: the tools answer "not available" and the partner carries on.
- **Bridge (DRAFT, `bridge.md`).** Agents Ducter didn't start reach the persona through its Mem
  Agent mailbox, never a harness session. Ducter only reads that inbox and replies to messages
  already in the Log, under a named Agent Context the user approved. It never runs setup, enrolls an
  identity, or picks a Space.
- **Everything else is read-only**: the user's skills, global rules, Working Memory, Spaces.
- **Subscriptions** are used only through the user's own unmodified official binary, for
  themselves. There is no proxying and no impersonation, which is why Ducter is
  self-deployed. Example: pi's Anthropic "stealth" login is out.
- **Skills, plugins, and harness config** are owned and maintained by the user in each
  harness's native place, and windows inherit them by default. Ducter keeps no skill
  registry. One exception (D168): with memory off in Ducter, the user's Nowledge Mem plugin is
  turned off inside a task, so the switch holds.
- **Config isolation.** The main AI isolates harness config where the harness allows it.
  OAR's `userConfiguration: "exclude"` works only on Claude and Cursor.

## Safety (principle 18)

- **No per-call approvals.** Harnesses run with approvals off.
- **Scope what a window holds.** Credentials are issued per environment through a proxy and
  never enter model env, args, or files.
- **Gate the effects.** High-stakes external effects that Ducter mediates (messages, posts,
  calls, spending) are logged as intents before they run. A task's own `git push` and pull
  request are not gated (D132): a task may push its branch and open a PR itself, and what went
  out is recorded where Ducter sees it (the report, the transcript, Sent out), except a task that
  started from untrusted content (D780, below). A user policy decides
  which need approval and defaults to mostly auto-approve. A resumed worker checks the world
  against its intents before repeating anything.
- **Isolation is only as strong as the environment.** A sandbox is strong; the user's Mac is
  not, and Ducter says so. On a server, the account Ducter runs as is the boundary: an ordinary
  user by default, never root unless the person asks (D549).

### A task that started from untrusted content can't push by itself (D780)

A task whose brief carries words that aren't the person's own can hold their private data,
someone else's instructions and a way out at once. Prompt injection is contained, not solved:
the containment is that the way out needs the person.

- **The mark, by code.** The partner's turn knows what it took in: a forwarded message, something
  shared from another app, others' words in a chat thread (`user_msg` forwarded, shared, thread),
  another agent's message (a `bridge_msg` trigger, `bridge_check`, or the agent's request the
  person said go to), a page (a web look) or an account (a connection read). A task opened in that
  turn carries `untrusted: {from}` on its `task_open` (protocol `untrusted.ts`); the registry keeps
  it on every later `task_open` of that task (a retitle, a switch of agent) and across restarts.
  Not counted: the person's own words, a message another partner passed on (still theirs), a
  request from one of their own agents they let start work without asking (D170 X2, a helper), and
  work one of their own tasks handed to their helper, whatever else woke the turn and whether or not
  the call names the message (D1052, D1217). That task's own mark, if it has one, comes along, as it does
  when a task's next step or two tasks' talk wakes the partner (D1237, and for a task opened
  in that turn also its report, a failed mend, the end of its goal, a wait set on it, a call it asked for or an Auto's stuck rounds in it, D1238,
  beside a stranger's words in a chat and what the voice on a call reported; all that waits without a mark, the person's own with it, is one turn, and
  what comes from outside the next, so what is theirs opens unmarked); a
  giver Ducter doesn't know counts as another agent. A hand-off also says whose words it holds when
  they aren't the person's (`outside` on the record and its arrival): a teammate's in a chat, another
  agent's letter asked for again (Take it now), or what the partner's turn had read when it handed the
  work over. A question keeps which agents' messages it was asked about (`askedOf`), so a task opened on
  its Go carries their mark whichever message the call names, and after a restart. Work handed over
  with a mark is never sent into a helper's task that lacks it; it gets its own, and its own turn. The early open (D120) is dropped when the call
  turns out to carry a mark.
- **The gate, in the task's own environment** (`packages/runner/src/push-gate.ts`). A marked
  task's spec carries `DUCTER_UNTRUSTED`; where its harness starts (the home or a worker),
  `harnessEnv` adds `core.hooksPath` through `GIT_CONFIG_COUNT/KEY/VALUE` (no file of the
  person's changed) to Ducter's hooks folder under `<dataDir>/push-gate`, whose pre-push refuses
  and whose other hooks run the repository's own, and puts a `gh` first on `PATH` that refuses
  `pr create|new|merge|ready` (not on Windows). The refusal tells the agent to ask with
  `report_to_main` (step `branch_push` or `pr_open`). Its brief says the same, and lists no
  standing goes; `open_pr` refuses it.
- **A ref through gh is held to the hook's rule (D939 A).** The shim reads `gh api` as gh does
  (`-f/-F/--field/--raw-field`, `-X/--method`, else POST with fields or `--input`, else GET;
  `{owner}/{repo}` filled from the current repository). A POST to `repos/<o>/<r>/git/refs` passes
  only if `<o>/<r> <ref>` matches `DUCTER_PUSH_ALLOW` by the hook's own function (`allowed`, with
  its bans); PATCH or DELETE on `git/refs/...` never. A release that would create its tag (POST
  `releases`, a PATCH with `tag_name`, `gh release create`, `gh release edit --tag`) passes only for
  an allowed `refs/tags/<tag>`; `gh release delete --cleanup-tag` never. The API's other branch
  writes (contents, merges, merge-upstream, a branch rename, update-branch, `gh repo sync`,
  `gh pr update-branch`), the GraphQL mutations that move a ref, and `gh alias set|import` are
  refused; the API's PR merge and GraphQL's PR create get the `pr_open` refusal. On those endpoints anything it
  can't read (`--input`, a `@file` ref, a host other than github.com, a repository it can't name)
  refuses. Every other call, reads and other endpoints, passes as before.
- **A PR for an allowed branch opens without a Go (D939 A).** A PR only asks for review, and an
  Auto is autonomous within what its file allows. So `gh pr create|new` passes when its head
  branch (`--head`/`-H`, `owner:branch` read as that owner's copy, else the current branch) on its
  repository (`-R`/`--repo`, else gh's own: the clone's origin) is `allowed` as `refs/heads/<head>`;
  the same for `gh api` POST `repos/<o>/<r>/pulls` with an allowed `head` (no `--input`). Any
  other head asks with `pr_open` as before. `pr merge`, `pr ready`, the API's merge and every ref
  rewrite or delete stay refused. The marked brief says it in one clause.
- **The card is the floor (D61 GQ5).** The task's step card carries `untrusted` with where it came
  from and says why in one line (glossary). No default, no countdown, no **以后这类直接做 / Always
  do this**, no answer for the person under a kept go (D499, D601, D774), never by voice.
- **On the person's own Go Ducter takes the step**: `pushBranch` (its own branch, never the base,
  never `--force`) or `openPr` as a draft, through Ducter's own git, never the task's gated
  environment; the task hears that it is under way and then what came of it.
- **A `pr_open` Go opens the PR, and says so only from GitHub (D968).** A task with its
  own branch gets `openPr` even when its question also named a clone; only a task with no branch of
  Ducter's goes through its clone. The PR is a draft: the card's Go says **开草稿 PR / Open draft
  PR** whatever the task wrote, and marking it ready stays the person's. One already open for the
  head is the answer. It is logged opened, and the task told so, only with the PR's link read back
  from gh; a push with no link is told as "pushed, but the PR didn't open", with gh's words.
- **Mended before anyone is asked again (D973, research/312).** A Go'd push or PR
  that didn't go out (no PR link, the remote not at the task's commit) is tried once more the same
  way, never from the task's other folder or branch (D1277). Only then does
  the task hear it is Ducter's to mend and what was tried, and the partner sees one `job_status`
  failed line. The person's Go stands for that step and target for 24 h: the task asking again
  (after a commit, say) is taken on it with no new card, once; a second failure is reported
  blocked, never asked again. After a restart the Log says whether it went out (D1272).
- **One Go for a branch's later pushes (D1004).** When the person's own words already handed a
  branch's fixes to the task, its `branch_push` question may carry `later_pushes`. The task judges
  from its repo how it merges (a merge bot that merges once approval is on the PR, a queue), asks
  only where a push merges nothing by itself, and says what a push sets off. Code holds the scope:
  the card adds Ducter's own line (this Go covers this task's later plain pushes to `<branch>`;
  a PR, a comment, `/lgtm` or `/approve`, a merge still ask one at a time), and on the person's
  own Go a later `branch_push` from the same task to the same branch and clone is taken on it with
  no new card. Another branch, another task and `pr_open` ask again.
- **What a Go still covers is read from the Log at each ask (D1272, `go-lasts.ts`),** so an update changes nothing.
  It is for one target: the repository (read by Ducter from git as the task asks, on the card, and held to at
  every push), the folder and branch, and the computer. It is over once the person said or did anything to the task, by
  any door (`said-since.ts`), or stopped or ended it, or took the answer back; once the task was done, dropped or
  set aside; once somebody else's words were handed to it; and once a newer such Go covers another branch. News of
  its own pull request doesn't end it. What can't be read is asked.
- **From the task's own clone** (D939, research/304 row 6). A task with no branch of Ducter's (a
  fresh clone in its scratch folder, as an Auto's repository work always is) names the clone with
  its push question (`repo_dir`, `branch`); on the Go `clone-push.ts` checks the folder, the
  repository's top and git directory are inside the task's scratch folder, its local git config
  runs nothing and sends nowhere else, its origin is GitHub and the branch is plain and never the
  remote's default, then pushes to that GitHub address with no hooks and never `--force` (pr_open:
  a draft PR with `gh --repo --head`). A branch already on GitHub at the clone's commit (the task
  pushed an allowed ref itself) isn't pushed again: the PR is opened for it as it is, and a PR for
  it that is open already is the answer. On a worker the same checks and steps run there (the
  worker's `clonePush` op, against its own scratch folder).
- **One push (D1277).** Every push Ducter makes, on a Go or for a move, is `one-push.ts`
  `sendBranch`: git works out once where the place's origin goes, with every level of settings and
  every rewrite; that is read as host + owner + repository; then the branch goes to that literal
  address from an empty repository of Ducter's that borrows the objects and holds only the settings
  for signing in. No setting of the place chooses a branch, a refspec, a tag or force. Never the base
  or the repository's own branch. The first branch of an empty repository becomes its own, so it goes
  only on a Go whose card said the repository is empty, and only while it still is; the same where
  Ducter can't tell which branch is its own (it names one that isn't there); a pull request
  into one is not asked for at all. The place's pre-push hook runs first, started by Ducter with the
  words git gives one, as the person and without Ducter's keys (`git hook run`, so one kept in
  git's settings runs too where git has those). Who answers for the host is not the place's to say either: how a
  certificate is checked, and the proxy when it is http, come from the person's own settings; a certificate named only by the place is refused, with the
  line that puts it in their own.
- **A Go is for one target, and ends with anything the person does (D1277, `go-stands.ts`).** The
  target is the repository (read by Ducter from git, on the card, with whether it is empty), the
  branch and the folder (its real path, read once as the task asks). Where nothing would go, the
  task hears why and nobody is asked. The Go is over once they said or did anything to the task
  (`said-since.ts`: words by any door, also in the conversation with the task named, a Stop, an end,
  a move, any button that does more than look; one nobody has listed counts, looking and pinning
  don't), or somebody else's words were handed to it. A Go said in words covers one push. Ducter
  asks this again right before each try.
- **What this doesn't do.** It keeps a Go from going somewhere else than its card says. It isn't a
  fence around the task: a task runs as the person, so it can write the person's own git and ssh
  settings (`~/.gitconfig`, `~/.ssh/config`), which count here as theirs, and it can run programs,
  a pre-push hook among them, that send things by themselves.
- **Not a wall.** The agent runs as the person: `git push --no-verify`, its own
  `-c core.hooksPath=`, the real gh by its full path, or curl step around it. The gate stops the ordinary path, makes any
  other a deliberate step around an explicit refusal, and that step shows in the transcript.
  Still ungated (`todo.md`): comments and issues through gh, any network call, ACP agents
  (their own spawn path), to-do sources' and routines' tasks, and untrusted text read in an
  earlier turn that is still in the partner's context.

### A doorbell is a bearer URL, and it can only ring (D620)

A Keep that runs a round may have a doorbell (D620): `POST /doorbell/<token>` from a CI job, a
webhook, a cron on another server or a phone shortcut. It sits before the device gate, like a
picture's bytes, because the caller has no device token. What it can do is one thing: wake that
Keep's next round now. It cannot read, write, decide or reach another Keep.

- **The token is the credential.** 32 random bytes, `db1_` + base64url; only its SHA-256 is kept
  (`<dataDir>/doorbells.json`, 0600), never the Log (a task can read the Log). A page may reveal the
  plaintext once when it is made (or once after a partner made it); Regenerate replaces the hash, so
  the old URL stops at once; Turn off deletes it, and so does the Keep ending.
- **The body is never read.** No `text()`, `json()` or buffer: the request's body does not exist to
  Ducter. At most `X-Ducter-About` (60 printable characters, control and bidi characters gone) is
  kept on the ring's round for the person, shown as the caller's words and marked untrusted; the
  model hears only a static line ("a doorbell rang; look now"), never the label.
- **A wrong token is a 404** with the same status, body and headers as a path that doesn't exist,
  and every stored hash is compared (constant-time) before that answer: the URL cannot be probed by
  timing. A valid token is rate-limited (20 a minute, 429) and coalesced (rings within a minute are
  one round); a round under way absorbs them.
- **No new reach.** The URL is built from the address the home already has (the primary way in the
  reach book), else from where the client reached the home; a home with no From outside gets a URL
  that works on its own network only, and the page says so. Nothing opens a tunnel.
- **D61 holds.** A ring is an untrusted source asking for a wake, never for an effect: the round it
  wakes goes through the same Go cards and the same floor as any other round.

### Who counts as local, and what that allows

- **Local** means: the TCP peer is loopback, the `Host` is loopback, and no proxy header is
  present (auth.ts `isLocalRequest`; full rule under "Server mode" below). It is a property of
  the connection, not of a person. Every process on the machine qualifies: the desktop, the CLI,
  an SSH tunnel's far end, each task's harness and anything it runs (D16 bypass), and every
  other account on the same host.
- **What a local caller can do without a token:** everything a paired device can. That covers
  `/ws` (read the whole conversation and every task, send messages, Go/Hold, merge, open a
  PR, drop), `/api/*` (push settings, decide), and `/devices/online`. Browser pages are held
  back: a local `/ws` upgrade or `/api` POST from a browser must come from this server's own
  origin. `/mcp` still needs its HMAC role token. But a process that can read
  `<dataDir>/mcp.secret` (0600, so the same account) can mint any role token, the partner's
  included.
- **Why that is acceptable on your own Mac:** under D16 a task already runs with your account's
  full power, so local trust adds nothing it couldn't do anyway. The data dir is 0700 and the
  Log, `devices.db`, `mcp.secret`, `push.json`, `channels.json` (the chat apps' tokens, D276), `env` and
  `keys.env` are 0600, so other accounts can't
  read them.
- **Shared hosts (a VPS with other human users, a multi-user Linux box): the caveat.** Other
  accounts can't read your files, but they can connect to `127.0.0.1:7777` and are local: they
  can read and drive your Ducter. Mitigation today: `DUCTER_LOCAL_TRUST=off`, which makes
  every caller show a device token (pair the desktop and the CLI like any other device).
  Limit: with it off, the main's own tasks can't reach `/mcp`, because their config carries only
  the role token. So today it suits a main that places all of its tasks on workers.
  **Decided (D57):** a 0600 local token in the data dir, presented automatically by the CLI,
  the desktop on that machine and the tasks' MCP config. Once it exists, every caller shows a
  token, loopback included, `DUCTER_LOCAL_TRUST` is retired, and an SSH-tunnel client connects
  once with a code like any other device. Until then Ducter is not recommended on a shared
  host.

## Storage and topology (principle 19)

- **Storage port** shaped like an append log: a partition, a gapless commit sequence, cursor
  reads.
  - v1 runs on SQLite: one SQLite Durable Object per persona, or `bun:sqlite` on a Linux box (the runner
    is a Bun binary).
  - Indexes: FTS5 with a CJK tokenizer, plus vectors (`memory.md`).
  - Moving to HawDB is in `design/todo.md`.
- **A slow disk (D1261).** Where a small read is a seek (a NAS's hard disk), the Log keeps up to 64 MB of itself in memory
  (less where there is less memory: `logCacheKb`), so a turn doesn't lean on the system's file cache. A lookup for one
  screen reads newest first and only as far as it takes. Reading the whole file ahead was measured and left out: with
  the cache it saved nothing (`research/343`).
- **What is worked out for Tasks is kept with what it was read from (D1279, `packages/core/src/kept.ts`).** Whoever adds to a sheet
  or an item of Ongoing:
  - *Read the Log as always*: it is noted, and only an event that read would have found makes the view again. Name the stream and the kinds;
    a read of every kind of a stream is made again at each of its agent's steps.
  - *Never ask what time it is.* `past(clock, at)` says whether a moment is over, and the view is made again when it is.
  - *Something in memory* is a `source` (or a `keptMap`) whose owner says when it moves, or a `look`, which is asked at every drawing: small, and never the Log.
    A new function of `tasks`, `routines` and the like fails in the tests until it goes one of these ways.
  - *What a view gives is shared*: copy it before changing it (frozen in tests).
  - A line `[kept] … wasn't as it is when made anew` in Ducter's own log names the view and the input it missed.
- **What a start reads (D1242).** Every part rebuilds its state from the Log when Ducter starts, so what the parts read
  together decides how long an update is felt. Three rules for a part that reads at the start:
  - *Read a kind whole* (`fromSeq: 0, limit: Number.MAX_SAFE_INTEGER`). The first such read holds the kind
    (`packages/core/src/log-start.ts`), and every other part is answered from it until three seconds after Ducter is up. An event handed out
    is shared: never change one (in tests it is frozen). A kind no part read before is added to the test's list, or read later.
  - *Ask for `task_event` with `lines: true`* and the keys you need. It answers with what was said to a task or noted about it, from
    `task_lines` (`packages/core/src/log-lines.ts`), never the agent's own steps, which are nine tenths of the Log. Only the running Ducter (`openLog({ starting: true })`) makes or fills that table. Marks in
    `MARKED_KEYS` still go by their own index; the few that are rare and asked of every task (`LINE_MARKS`) are in `task_lines_marks` (D1273). Nothing is made of a whole Log in one go: not an index either, which holds everything for as long as it takes.
  - *Bounded in reads, not in rows* (D1273). What runs on Ducter's own thread looks at the time every few rows, since one row can be many reads, and a
    program or a folder is always awaited, never run in one go (`Bun.spawnSync`, `readdirSync` over a task's builds). `task_lines_shown` says under
    which schema the lines were last shown to be right. A change of the schema that has nothing to do with them goes through `lines.through`, or the next start checks 5,000 events again.
  - *One task's history* is read when somebody asks for that task, never for every task at the start.
  - *Count what is gone through, not what is found* (D1273). A key looked for in one task's steps goes through all of them. The start test
    runs the same home after twice the use: a part that then goes through more fails by name, unless it is on the test's list of what still
    grows, which only gets shorter. What only the model needs (a round's line) waits until Ducter answers.
  - `packages/cli/test/start-reads.test.ts` starts a whole home on a made-up Log and fails with the name of the part that reads too
    much. `bun scripts/start-lab.ts` makes a Log of any size, starts a home on it and lists its reads by caller, or samples them.
- **Topology**
  - The control plane (Worker + Durable Object, or a Linux box) holds the Log, waiters,
    registry, intents, and the push fan-out.
  - Runners on Macs or Linux boxes dial out only, over one WebSocket.
  - Blobs go to R2 or S3.
- **Enrollment.** A one-line installer served by the user's own Worker. The runner generates
  its key and shows a code and a QR; the user approves it from phone or web.
- **Clients**
  - Desktop: MyGo native UI (Go, GPU-drawn).
  - Web (D58): `apps/web`, a Preact bundle served by the main process at `/app`, phone first,
    with Web Push from `packages/core/src/push.ts`. It shares the desktop's i18n keys and Pebble
    tokens. A MyGo WASM web client is not planned.
  - iPhone (D131): a native SwiftUI shell (`apps/ios`) around the same phone client, with APNs
    and Go / Hold / Reply on a decision's notification; TestFlight public beta
    (`design/release/ios.md`). Expo is not planned. A link out of the page goes to the phone
    (D384): its own app for a universal link (GitHub, Docs), else the default browser, where the
    person is signed in; never a browser sheet inside Ducter, whose cookies are its own. Only this
    Ducter's pages, and frames the page holds (the workbench's preview), stay in the app.
  - **Notifications to the iPhone app (D159, research/45).** APNs takes pushes only under the
    app publisher's key, so a home reaches the public app through the **notification relay**:
    one Vercel Node function next to the website (`apps/site/api/push/[op].ts`,
    `https://ducter.ai/api/push`), holding the APNs key; runbook `design/release/push-relay.md`.
    - *Flow:* the app registers its device token with the relay and gets an opaque handle (the
      token encrypted under the relay's own key; the relay keeps no token list). It sends the
      home the token, the handle and the phone's 32-byte key over the paired API
      (`POST /api/push/subscribe {apns: {token, env, topic, relay, key}}`). The home encrypts
      each notification for the phone (`packages/core/src/push-relay.ts`: AES-256-GCM, AAD
      `ducter-push-v1`, padded to 256-byte steps, collapse id = HMAC of the item) and posts
      `{handle, d, collapse, category}` to the relay; the relay sends Apple a neutral `loc-key`
      alert with `mutable-content: 1` and `d`. The extension `DucterNotify` (shared keychain group
      `<team>.<bundle id>.shared`, `apps/ios/Shared/PushCrypto.swift`) puts the words back.
    - *What the relay learns:* the device token (inside the handle), when a push goes and its
      padded size, whether it is a decision (the category), and the caller's address (kept only as
      a keyed hash in a rate counter). Store: Upstash Redis via REST, revoked handle ids (400 days)
      and counters (1 h / 1 day).
    - *Ways out of a home:* its own APNs key if `apns.json` is set (straight to Apple, encrypted
      the same way; the relay when Apple answers 403), else the relay (`DUCTER_PUSH_RELAY`,
      default `https://ducter.ai/api/push`, `off` to turn it off). Disconnecting a device, turning
      notifications off or connecting the app elsewhere revokes the handle.
    - *Tests:* `apps/site/test/push-relay.test.ts` (fake APNs), `packages/core/test/push-relay.test.ts`
      (fake relay, through core), and one vector both sides open
      (`packages/core/test/fixtures/push-vector.json`, `apps/ios/scripts/check-push-vector.sh`).
  - The client protocol comes first; the two UI codebases share only the protocol, the state
    model, and design tokens.

## Languages (D292, research/99)

Three tags, never one boolean:

| Layer | What | Where it is decided | Carried as |
|---|---|---|---|
| Conversation language | what the person writes in, any language | `detect` / `resolveLanguage` per message, folded from the Log's last 40 user messages (`languageOfTexts`), within the person's languages where the script is shared (D750); the Partner setting wins when fixed, and a language asked for in the chat sets it | the partner's `[language]` line; `Settings.language` = `auto` or a tag |
| The person's languages (D750, issue #340) | the languages they write in | chosen in Settings, else inferred: each app's `hello.locale` (newest 3, in `settings.json`) and what the Log's last 200 user messages say with high confidence (`inferLanguages`); they narrow detection only when chosen or once a message said one (`yourLanguagesFor`) | `Settings.languages` = `{tags, by, heard}`; a patch sends a list, `[]` infers again; `inYourLanguages` for D154's hold-back and the card check |
| Report language | what a task reports, asks and labels in | the partner: the setting, else the turn's, else the conversation's | `task_open.language` (any tag; old `zh`/`en` read), the brief's Language line, `inLanguage` checks |
| Interface locale | the app's own words | each client: system languages through `negotiate`, or the person's first words (D262) | a tag; tables through `fallbackChain`; `hello.locale` |

One implementation: `packages/protocol/src/lang.ts` (TypeScript: core, partner, runner, web) and
`apps/desktop/internal/lang` (Go), both run `packages/protocol/fixtures/lang.json`; the language
table is `packages/protocol/src/languages.json` (tag, own name, English name, `common`, `hasUI`).
Detection is script-first with a stopword score inside Latin, Cyrillic and Arabic; no model and no
dependency. Inside the person's languages (D750), Latin text leaves them only when it gives
another language at least 5 points (a stopword 1, a telling letter 2) and 4 more than any of theirs;
the same bar decides which Latin languages the Log adds to the inferred set. Code-made sentences live in per-language tables read with `words(tables, tag)` and
`fill("…{name}…")`; a language without a table reads English. Adding an interface language is a
table plus `hasUI`, no code. `packages/protocol/test/lang-guard.test.ts` fails on a new inline
zh/en branch.

## Server mode and remote access, first slice (D54, research/29)

**Who and when.** Mostly the heavy developer who wants the partner awake while the Mac sleeps
(Q16). A consumer who has never touched a VPS is not expected to start here; they meet a VPS only
when the partner suggests one, and then the steps below are what they copy and paste.

**Running on a server**
- One static binary per arch (`bun build --compile`, `DUCTER_TARGET=bun-linux-arm64|x64`;
  `scripts/install.sh --linux DIR` makes copyable bundles).
- `ducter up --headless`: never opens a window; a failing doctor is printed (to journald) but
  doesn't block start, so the user can pair a device and sign in an AI afterwards.
- `ducter service install` (or `install.sh --service`): a systemd **user** unit
  (`~/.config/systemd/user/ducter.service`), `Restart=on-failure`, journald logs,
  `EnvironmentFile=-~/.ducter/env` (0600; non-secret settings only). Keys, such as
  `CLAUDE_CODE_OAUTH_TOKEN`, go in `~/.ducter/keys.env` (0600), which the unit never loads
  (D102); `service install` moves any key it finds in `env` there first. It enables linger itself when polkit allows (Ubuntu 24.04: yes, without sudo) and
  prints the `sudo loginctl enable-linger` line when not. Then it pairs the first device.
- **Root (D549, research/225).** Ducter never refuses root, but it doesn't run as root by
  default. The install line run as root on Linux (the bundle's `install.sh`, which the site's
  script and a copied tarball both run; the site's worker line too) makes or picks an ordinary
  user: `SUDO_USER`, else `DUCTER_USER`, else `ducter`. It turns on linger for that user and runs
  the rest as that user, `--service` and the worker's join included. `--as-root` keeps root. Why:
  Claude Code refuses to start as root whenever approvals are off, which is how every agent runs
  (D16). Its documented way is a non-root user, and its override (`IS_SANDBOX`) is undocumented,
  so Ducter never sets it. As root, a task (approvals off) can also change the whole server. A
  home or worker still running as root says so once (`ducter up --headless`, `service install`),
  and `ducter doctor` has a **Runs as** row. Each agent's behaviour under root is a registry fact
  (`HARNESS_FACTS[h].root`). The probe marks an agent that refuses as trouble `root`. It is then
  never offered there: its row reads **Won't run as root**, the chooser blocks it, it can't
  carry the partner, the partner's [devices] line says so, and the OAR port refuses to start it.
- Memory (D524): tasks' children (tsc, a dev server, a browser) run in the unit's cgroup. The
  unit has `OOMPolicy=continue` (a child the kernel stops takes only itself) and `MemoryMax=90%`
  (the unit runs short before the server does); no `MemoryHigh` (without swap it stalls the
  home). A unit an older Ducter wrote gets these at the next start under systemd (after an
  update): only Ducter's own settings change, then `daemon-reload`, never an extra restart;
  doctor's Stays on row says 已更新服务配置. The home's memory watch
  (Linux, every 5 s) raises every process under it to oom_score_adj 500, so a task's child goes
  before the home; when memory is low it logs the biggest processes under the home, sheds its
  caches, and records that and every kill in `<dataDir>/memory-watch.json`, which `ducter doctor`
  reads for its **Server memory (RAM)** row.
- Binds **127.0.0.1 only** unless `--host` / `DUCTER_HOST` says otherwise. A public bind prints
  a warning: no TLS, paired devices only.

**Who is local.** A request is local when the TCP peer is loopback, the `Host` is loopback,
and no proxy header (`Forwarded`, any `X-Forwarded-*`, `X-Real-IP`, `True-Client-IP`,
`X-Client-IP`, `Via`, `CF-Connecting-IP`, `Tailscale-User-Login`) is present. Local callers (the desktop on the same Mac, the CLI, the
harnesses' MCP calls, an SSH tunnel's far end) need no token, as before. `DUCTER_LOCAL_TRUST=off`
turns this off. Caveat: a reverse proxy that sends neither a proxy header nor the public Host
(nginx's default `proxy_set_header Host $proxy_host`) would look local; the only proxy setup
Ducter writes is Caddy's, which adds `X-Forwarded-For`.

**Pairing**
- `ducter pair` mints a code: 8 characters from `ABCDEFGHJKMNPQRSTVWXYZ23456789` (≈ 39 bits),
  shown as `K7QM-4XPA`, valid 10 minutes, single use. It prints the address (`public-url`, else
  the SSH tunnel line built from `SSH_CONNECTION`), the code, a link `<address>/pair#c=<code>`
  (the code rides in the fragment, which browsers never send) and that link as a terminal QR.
  On a TTY it waits and says "<device> 连上了 / is connected".
- `POST /pair {code, name, platform}` → `{token, deviceId, personaName}`. Token:
  `dvc.<10-hex id>.<32 random bytes, base64url>`.
- Storage: `<dataDir>/devices.db` (SQLite, WAL, 0600), shared by the CLI and the running server,
  so pairing and revoking work whether or not the service is up. Only SHA-256 hashes of codes
  and token secrets are kept.
- Limits: 10 wrong codes per caller address per 10 min, then 429; 30 wrong codes in total voids
  every pending code. The address is the TCP peer, or, only when the peer is a proxy on this box
  (loopback), the last `X-Forwarded-For` hop (the one that proxy saw; earlier hops are the
  client's to invent). Device names and platforms lose control characters.
- `ducter devices` lists name, kind (client / worker), platform, last seen, id;
  `ducter devices disconnect <id|unique name>` revokes at once.
- Remote `/ws` needs `Authorization: Bearer <token>` (or `X-Ducter-Device`). With a token the
  browser-origin check is skipped: a header token can't ride along ambiently like a cookie.
  Remote `/mcp` needs `X-Ducter-Device` beside its HMAC role token. Remote `/health` answers
  `{ok:true}` only.

**Reaching it** (D265: a choice; nothing assumes a public IP or open ports)
- *Tailscale (a server in a tailnet, no public port, no domain; research/86):* `ducter tailscale`
  (`packages/cli/src/tailscale.ts`) reads `tailscale status --json` (`Running`,
  `Self.DNSName`, `CertDomains` holding that name, else the admin console's DNS page for MagicDNS
  and HTTPS Certificates), refuses a 443 that serves something else, runs `tailscale serve --bg
  --https=443 http://127.0.0.1:7777` (access denied → `sudo tailscale set --operator=$USER`),
  waits for `https://<machine>.<tailnet>.ts.net/health` (no answer from the machine itself only
  warns), adds its tailnet way to the address book (D293; `public-url` only when it is the first
  way), pairs. `--remove` runs `tailscale serve --https=443 off` only when 443 forwards to this
  Ducter, and takes out only the tailnet way. Served
  requests keep the ts.net Host and add `X-Forwarded-*` and `Tailscale-User-Login`, so they are
  remote (Who is local, above) and need a paired device; the phone must be in the tailnet.
  iPhone and Web Push leave the home outbound (relay, push service), so they still work.
- *Own domain (for everyone with one, and for CN users per Q18):* `ducter domain <name>`
  (`packages/cli/src/domain.ts`; `scripts/caddy-setup.sh <domain>` for source users): checks
  DNS, installs Caddy from its apt repo, adds a site block (`reverse_proxy 127.0.0.1:7777`),
  reloads, waits for `https://<domain>/health`, adds its domain way to the address book (D293).
  Mainland-China servers need an ICP filing for 80/443.
- *Your own Cloudflare tunnel* (D228): `ducter anywhere on`.
- *No domain, Mac only:* `ssh -N -L 7777:127.0.0.1:7777 user@server`, then the address is
  `http://127.0.0.1:7777`; no code is needed, SSH is the authentication.
- *More than one way, and devices that follow (D293).* `ducter tailscale`, `ducter domain` and
  the tunnel each add their own way to `<dataDir>/reach.json` (`core/src/reach-book.ts`) instead
  of writing `public-url`, which stays the primary (the first way added; pairing links lead with
  it; an older client knows only it). `ducter reach` lists (checked from here), adds, removes and
  makes primary. The home's key (`<dataDir>/home-key.pem`, Ed25519, `core/src/home-key.ts`)
  signs `GET /.well-known/ducter-home?n=<nonce>` before the gate; its fingerprint rides in pairing
  links (`#c=<code>&k=<fp>`), the pairing answer and the welcome. The ways, each up/down/unknown
  (the home's own 5-minute check, or a device connected through it now), go to every client and
  worker after the welcome and on change (`{t:"ways"}`). Workers, the CLI, the Mac, iPhone and
  Android apps race the ways they know (nearest first: same network, tailnet, domain, tunnel),
  keep the best that proves it is the home with the pinned key, look again every 30 s and move
  only after two misses (or, up, two answers) in a row (`protocol/src/reach.ts`, mirrored in
  Go, Swift, Kotlin). The web page stays on its origin. How each device came in (`viaOf`: its
  Host against the book, Tailscale serve's and Cloudflare's headers) is on its Devices card, with
  whether anyone in between can read it.
- *What's next:* `ducter pair` on a server with no address (the end of `service install` and of
  the installer too) leads with `ducter tailscale` when the machine is in a tailnet, else lists
  Cloudflare, a domain, Tailscale, then the tunnel.
- *Later (D39):* the Ducter Edge on `workers.dev` for phone/web without a domain. It keeps this
  pairing.

**Desktop.** First run gains a quiet "我的 Ducter 在另一台机器上 / My Ducter is on another
machine" that opens **连接到你的 Ducter / Connect to your Ducter**: address (or the whole link)
and 连接码. The token goes to `<user config>/Ducter/connection.json` (0600, dir 0700); the
Keychain is a later upgrade. `DUCTER_URL` + `DUCTER_TOKEN` still override.

**The link to the home (D520).** A paired Mac shows the connect card again only on the home's
own, signed word that its credential is gone; every other loss keeps the saved connection and the
window as it was.
- *Who and when:* someone whose home is a server (the author's hel behind Caddy). The home
  restarts for an update or after the OOM killer several times a day, the Mac sleeps and changes
  networks. Before D520 a 502 from the proxy while the home restarted read as "revoked" and the
  connect card stayed until the app was quit (2026-11-24 07:30:20 UTC: two `/ws` 502s from
  Caddy during an OOM restart; the device was never revoked).
- *The standing:* when the socket upgrade is refused off this machine (any non-101; Go's
  websocket can't read the status), the app asks `GET /.well-known/ducter-device?n=<nonce>` with
  its bearer token. The home, before its gate, answers `{standing, device, key, fp, sig}`:
  `live`, `revoked` (the right secret of a device disconnected there) or `unknown` (no such
  device, or not its secret: nothing about a device is told without its secret), signed with
  the home key over `ducter-device\n<standing>\n<device>\n<nonce>`. Only `revoked` or `unknown`
  signed by the key pinned at pairing (D293) sends the app to the card; a proxy, a DNS or TLS
  failure, another key, or nothing pinned all mean "keep trying". A home off this machine
  dialled with no credential at all still goes to the card (there is nothing to keep).
- *Retrying:* 250 ms doubling to 5 s, to 15 s after a minute down, each wait ±20% so a home's
  devices don't dial on one beat; after a signed gone, once a minute. At once on wake (D293),
  when the network comes back (a socket from before is dropped), and when the window comes to
  the front while down.
- *What shows:* lost for under 30 s, only the header's line **正在重新连上 {home}… /
  Reconnecting to {home}…** (never the counts flicking back between tries). From 30 s, the line
  **连不上 {home}，正在重试 / Can't reach {home}, retrying** and one notice above the composer:
  **连不上 {home} 上的 Ducter / Can't reach your Ducter on {home}**, "{home} 开着吗？网络通吗？…",
  when it tries next, **立即重试 / Retry now** and a quiet **用连接码连接… / Connect with a code…** (the
  card with **返回 / Back**, for a home whose key changed). A launch before the home answered
  shows the same words in a card (**正在连上 {home} 上的 Ducter / Reaching your Ducter on
  {home}**), never `ducter up`. Signed gone: the card says so in those words (**{home} 上的
  Ducter 已经断开了这台 Mac / Your Ducter on {home} disconnected this Mac**, or for unknown
  **…认不出这台 Mac 了 / …doesn't know this Mac anymore**) with the address already filled in and
  no Back; a welcome clears it. The code's placeholder reads **例如 K7QM-4XPA / e.g.
  K7QM-4XPA** in the reading face, so it never passes for a code already typed.
- *Where:* `packages/core/src/auth.ts` (`standing`), `core.ts` (`STANDING_PATH`),
  `protocol/src/reach.ts`; the Mac's `internal/remote/standing.go`, `internal/client`
  (`Gone`, `GoneError`, `ErrRefused`, `Redial`, `Nudge`) and `views/link.go` (`App.Linked`, the
  one place that decides).
- *The web client, and the iPhone, iPad and Android apps that show it (D532):* the same rule. A
  401 from `/api/me` or a socket closed before its welcome never clears the token: the page asks
  `/api/me` (at most every 5 s), and on a 401 asks the standing (at most every 30 s; Retry now and
  a resume ask at once) and checks it with WebCrypto (`protocol/src/reach-verify-web.ts`, the
  same answers as `reach-verify.ts`) against the fingerprint pinned at pairing (`fp` in the pair
  answer; a record from before pins the first welcome's). Only a verified `revoked` or `unknown`
  clears the token and shows the pair screen in those words ("…已经断开了这台手机 / …disconnected
  this phone"), the address being the page's own. A proof that doesn't verify, or nothing pinned,
  never does. *An old home* (no standing: a 404 or an unsigned 401 there) is taken the old way
  only after 5 such answers, the first and last at least 15 minutes apart with no welcome
  between; a home that has ever answered a standing never is (the page asks once after a welcome
  to learn that). A restart behind a proxy lasts seconds to minutes; a revoke lasts. Retrying is
  the Mac's (500 ms doubling to 5 s, 15 s after a minute, ±20%), at once on `online` (a socket
  silent for 5 s is dropped first), on `visibilitychange` and on `ducterresume`, which the iPhone
  app (`scenePhase` active) and the Android app (`onResume`) send. The header line and, from 30 s,
  the notice above the composer (`Notice`, `controls.tsx`) use the Mac's words; **用连接码连接…**
  opens the pair screen over the app with **返回 / Back**, keeping the token. *Where:*
  `apps/web/src/link.ts` (`judge`, `createLinkWatch`), `conn.ts` (`Connection`), `main.tsx`
  (`gone`, the one place the token is cleared), `views.tsx` (`LinkLost`).
- *Through a drop (D543, `offline.md`):* the web client says nothing for the first 2.5 s of a
  loss (`LINK_QUIET_MS`), then the line above, so a flapping link never flickers. A page showing
  a kept screen never tells the iPhone or Android app `reach: false` (no can't-reach screen over
  something readable). What is sent while down waits in an outbox on the device (IndexedDB) and
  goes after the next welcome with its clientId; a payment, a key, a Go that deletes and Call now
  never wait and ask again. An open socket proves itself on coming back, on `online`, on `focus`
  and on every message written (a ping and 4 s), else it is dialled again. The browser has an app
  shell (`sw.ts`); the apps keep their own cache (D209).
- **Whose paths.** The welcome carries `machine`: sha256 of the main's machine id (macOS
  IOPlatformUUID, Linux `/etc/machine-id`), 32 hex, never the raw id (`core/src/machine.ts`).
  The desktop computes the same hash; only when they match does it run `git diff` on a place's
  worktree or open `file://` evidence. Otherwise those paths are the server's, so it copies them
  instead of opening them. **打开 / Open** on an opened task (D198) follows the same rule, plus
  one more case: a place on this Mac's own worker (its device id in `worker.json`, D187) is
  this Mac's too. An SSH tunnel looks like loopback but names another machine. A main
  that sends no `machine` (older) falls back to "loopback address = this machine".

**Harness logins on the server (research/29).** Doctor offers `claude auth login` (prints a URL,
waits for the pasted code; no browser on the server) and `codex login --device-auth` (enable
device login in ChatGPT first). `CLAUDE_CODE_OAUTH_TOKEN` from `claude setup-token` goes in
`~/.ducter/keys.env` (D102: passed to Claude Code only); doctor shows it as "set, checked on
first use" because `claude auth status` can't tell a bad token from a good one. Relaying these flows into a client (Q17) is next.

**Demo / e2e without an AI login.** `DUCTER_SCRIPTED_MODEL=1` swaps every harness session for
OAR's scripted runtime. Its script still calls Ducter's real MCP tools over HTTP (`task_open`,
`report_to_main`) and every reply says it's a demo.

## From outside: a home with no public address (D228, research/67; built 2026-11-12)

**Who and when.** Anyone whose home has no address from outside: a Mac at home (most people), a
Linux box behind NAT. They meet it when they first want the phone (the onboarding ask
在手机上也能找到我), on the home's card (the chip **从外面连**), or in `ducter pair`. Before: a
dead end; after: one line that says what is needed (a domain on Cloudflare, the account free), one
tap, and a task that does the steps and asks only to sign in and to say go.

**State.** `packages/core/src/anywhere.ts`, behind a `TunnelSys` seam (cloudflared, its process,
its metrics, the network) faked in tests. `Reach.anywhere` is `{how: own|cloudflare, state:
off|setup|starting|on|failed, hostname?, reason?, setup?}`; `setup` lists the eight steps
(`get login name create dns run check use`, each `todo|doing|waiting|done|failed` with a
reason), the sign-in link while it waits (`login: {url, opened, qr}`), the zone and the hostname.
An address set up another way (`DUCTER_PUBLIC_URL`, `public-url` not written by this) is `own`:
shown on, no setup over it. Everything lives in `<dataDir>/anywhere/` (0700): `state.json`
(0600, no secrets), `.cloudflared/cert.pem` (written by cloudflared, 0600), `tunnel.json` (the
tunnel's credentials, 0400), `token.env` (a dashboard token, 0600), `cloudflared.yml`,
`cloudflared.log`.

**The guided setup.** `{t:"anywhere_setup", op:"begin"}` opens one task on the home (the persona,
place none, the first agent signed in there, origin you) with `setupBrief`: run `ducter --port
<port> anywhere step login|create|run --json`, read each answer's `next`, never run cloudflared or
touch Cloudflare another way, never overwrite a record, never read the data folder. Each step is
`{t:"anywhere_setup", op:"step"}` to the home, which runs it and answers
`anywhere_setup_result.step` `{state: done|waiting|failed, waiting: login|go|working, url,
hostname, zone, reason, next}` within ~100 s (the agent asks again while waiting).
- *login*: `ensure` (DUCTER_CLOUDFLARED, Ducter's own `<dataDir>/bin/cloudflared-2026.10.5`, one
  on PATH, else downloaded with both SHA-256s pinned), then `cloudflared tunnel login` with
  `HOME=<dataDir>/anywhere`; the link is read from its output (`dash.cloudflare.com/argotunnel?…`;
  "A browser window should have opened" sets `opened`). Done once `cert.pem` exists; the zone is
  asked of `api.cloudflare.com/client/v4/zones/<zoneID>` with the certificate's own token;
  `ducter.<zone>` is suggested.
- *create*: a hostname under the zone; the first time for a name the home appends a decision of
  the task (`decision.anywhere: {hostname}`, Go **建好它**, default Go, no timer) and sets the
  task needs_you; the answer is forwarded to the task ("Run the create step again now with
  --hostname …"). After Go: `cloudflared tunnel --origincert <cert> create --output json
  --credentials-file <dataDir>/anywhere/tunnel.json ducter-<home>-<4 hex>` (reused when made
  before), then `tunnel route dns <id> <host>`; Cloudflare's answer names the record (`Added CNAME
  … which will route`); "already exists" is `taken`.
- *run*: `cloudflared tunnel --no-autoupdate --config <dataDir>/anywhere/cloudflared.yml
  --metrics 127.0.0.1:<free port> run`, the config naming the tunnel, its credentials, the
  hostname → `http://127.0.0.1:<port>` and a 404 for the rest; detached, or under systemd as the
  transient user unit `ducter-anywhere-<port>`. `/ready`, then public DNS over HTTPS
  (`cloudflare-dns.com`; 25 s without it), then the check: `GET https://<host>/.well-known/ducter-anywhere`
  must answer the home's random check string, and a WebSocket to the same path must send it first
  (core.ts answers both before the gate, nothing else). Then `https://<host>` is added to
  the address book as the tunnel way (D293; the primary only when it is the first way). Up to 3 min, else `unreachable` (connected)
  or `cloudflare` (never connected).

**A dashboard tunnel.** `{t:"ability", ability:"remote", on:true, named:{token, hostname}}`
(`ducter anywhere on --token … --hostname …`): the token goes to `token.env` and reaches
cloudflared as `TUNNEL_TOKEN` (an EnvironmentFile under systemd), never on a command line; the
same run and check.

**Running.** A starting Ducter adopts the tunnel (alive, a cloudflared by `ps`, same port) or
starts it again; every 30 s a lost one is started again; every 5th look, while `/ready`, the
check runs, and three misses restart the process (same address). Off stops it, takes `public-url`
out if this wrote it, and keeps the tunnel (`state: off`; on again needs no setup). Uninstall
stops it.

**Who can get in.** Unchanged (D54/D57): through the tunnel the peer is loopback but the Host is the
person's hostname and `CF-Connecting-IP`/`X-Forwarded-For` are present, so every request is remote
and needs a device token. Cloudflare terminates TLS (said on the card).

**Verified:** unit tests with fakes; the task's flow through the real CLI command with a fake
runner; the Linux VM (`bun run e2e:linux` step 8) with the real cloudflared's download, checksum
and sign-in link, and a dashboard token with a fake cloudflared in its own unit. **Not yet:** a
real Cloudflare account (`design/todo.md`).

## Workers (D54; built and verified in two VMs, research/29)

A worker is a machine that runs tasks for a main process elsewhere (a VPS next to a home Mac
main, or the reverse). Principle: **it dials out, never in.** All task state stays on the main;
the worker only holds the place (disk, checkouts, worktrees) and runs the harness.

- **Join (D83).** One code for every kind of device: `ducter pair`, or the app's 连上手机或另一台
  电脑 / Connect a phone or computer, mints a code with no kind (`pair_codes.kind = "any"`). The
  device says what it joins as when it redeems the code at `/pair`: `role: "worker"` from
  `ducter worker <main address> --code <code> [--name vps-2]`; no role (the web, iOS and desktop
  clients) is an app (`client`). Any other role value is an app. One-time use, the 10-minute
  expiry and the lockouts don't change. A worker gets strictly less than an app (`/worker` and
  `/mcp` only), so letting the code holder choose grants nothing new. `ducter pair` and the
  app's code card print both ways to use the code. `ducter pair --worker` (a code fixed to
  `worker`, for older workers that send no role) and `--join <address>` stay as hidden aliases.
  Then `ducter service install --worker` keeps it running (no listening port on the worker): a
  systemd user unit on Linux, a LaunchAgent `co.nowledge.ducter.worker` on a Mac (D155: RunAtLoad,
  KeepAlive on an unclean exit, `<dataDir>/worker.log`; a worker the main refused exits 0 under
  launchd, `DUCTER_SUPERVISOR=launchd`, so it isn't restarted). It
  keeps the token in `~/.ducter/worker.json` (0600) and holds one outbound WebSocket to
  `<main>/worker`, reconnecting with backoff. A client token can't open `/worker` (403, which
  `ducter worker` reports as "joined as an app" and stops), a worker token can't open `/ws`.
- **Staying up on Windows (D684, #270; research/250).** `ducter service install --worker`
  registers a per-user Scheduled Task (`Ducter\Worker`): a logon trigger for that account,
  `InteractiveToken`, `LeastPrivilege`, no console window (`conhost.exe --headless`), restarted on
  failure, no execution time limit. The action passes `--data-dir`, `--supervisor task` and
  `--log <dataDir>\worker.log` (a task has no environment and no terminal). The XML is UTF-16LE
  with a BOM, which `schtasks /XML` expects. The account is named by its **SID** from
  `whoami /user /fo csv /nh` (never `WORKGROUP\USERNAME`, which maps to no account), falling back
  to `COMPUTERNAME\USERNAME`. If Windows refuses to register it, Ducter detects the refusal
  (never assumes), writes the same command to the per-user Run key with `--keep`, **starts it at
  once** (detached, hidden) and records the supervisor's pid in `<dataDir>/worker.pid`; that parent
  restarts the worker after a non-zero exit with a 10 s backoff. A worker the main refused exits 0
  under either supervisor, so neither loops. `status` reads `schtasks /Query` first, then the Run
  key, where it says whether the recorded worker is running now; `uninstall` ends and deletes both
  and `taskkill /T` the recorded tree.
- **One platform module (D684, #270).** The worker's POSIX assumptions are fixed through
  `packages/protocol/src/os-env.ts`: env names matched case-insensitively (`Path`, `SystemRoot`,
  `USERPROFILE`, `ComSpec`, `PATHEXT`), `;` as the PATH delimiter, `\` paths and `isAbsolute`,
  `~\`, and `core.longpaths=true` handed to every git through `GIT_CONFIG_*`. The allowlists
  (D102) gain Windows' basics rather than loosening; `killTree` uses `taskkill /T /F`, because a
  bare `p.kill()` orphans grandchildren. No login shell is captured on Windows (System32's
  `bash.exe` is WSL's).
- **The Mac app's one tap (D155).** With the app connected to a home elsewhere, **让这台 Mac 也替
  {home} 做事 / Let this Mac do tasks for {home}** (this Mac's card, Settings › 在哪儿运行) asks the
  home for a code over the app's authenticated socket (`pair_code`, as for the CLI in D147),
  redeems it with `role: "worker"` and `computer: <host>`, writes `<dataDir>/worker.json` (0600,
  the file `ducter worker` reads) and loads the LaunchAgent above with the bundled helper
  (`apps/desktop/internal/local/worker.go`). Off: the LaunchAgent is booted out and removed,
  `worker.json` goes, and the app sends `disconnect_device` for the worker. The token never
  enters the plist. Only from a settled Ducter.app (not the disk image). **The worker follows
  the app's updates (D167):** the swap after an app update kickstarts `<bundle>.worker` too
  (also when the app talks to a home elsewhere, where there is no background home agent), and a
  minute after the app starts, a worker whose `updates/alive.json` names an older version than
  the bundled helper is restarted once per version, and a plist naming another helper path is
  written again.
- **One computer, one card (D155).** `/pair` takes `form` (`"cli"` for the command line,
  `"app"`) and `computer` (the host it runs on), kept in `devices.db` (`form`, `computer`
  columns) and sent as `reach.clients[].form/computer` and `devices[].computer`. A CLI paired
  before D155 is known by its name `CLI on <host>`. Clients fold: a CLI into the worker or app
  window on its computer, an app window into a worker on its computer; each folded device keeps
  its own token and its own 断开 (a quiet line in the computer's card). A lone CLI shows as a
  computer named after its host.
- **Name (D84, D310).** A worker is known by its paired name, never by what its hello says. A
  computer names itself one way everywhere (`thisComputer` in `packages/core/src/this-computer.ts`,
  the Go twin `apps/desktop/internal/computer`): the macOS Computer Name ("Wey’s MacBook Pro")
  on a Mac, else the host name without its DNS domain ("Mac.lan" → "Mac", "hel.example.com" →
  "hel"; `computerName` in `packages/protocol/src/computer-name.ts`, one fixture for both
  languages); `--name` or a rename wins and is never rewritten. Two names are one computer when
  `sameComputer` folds them to the same letters and digits ("Wey’s MacBook Pro" ≡
  "Weys-MacBook-Pro.local"): a task placed by another of a worker's names finds it when exactly
  one live worker matches, the app and the command line fold into their computer's card, and a
  rename can't take any of the home's names. The home strips a domain from a name an older
  Ducter pairs with, and once per `devices.db` (`user_version` 1) renames a device paired under
  its host name with a domain, keeping the old name as a former name; clients show such a name
  without the domain too (`shownDeviceName`, `store.ShownDeviceName`). The person can rename it:
  `rename_device` from the app (改名字 on its card) or `ducter devices rename <id|name> <new name>`.
  Renamed names stay unique among live devices and can't be this machine's name or `local`.
  D291: a default name another live device of the same kind already has gets ` 2`, ` 3`… at
  pairing (an app window and a worker on one computer may share their computer's name). Phones
  and windows rename the same way, and so does the home: its name is a display name in
  `<dataDir>/device-name` (the person's, never rewritten), while it still answers to its own
  names and `local`. Former names are kept
  (`former_names` in `devices.db`), so a task placed by the old name still finds its worker; a
  rename from the CLI reaches the running main on its next device sweep (10 s).
- **Hello.** Hostname, OS/arch, Ducter version, and which harnesses are installed and signed in.
  `ducter devices` shows `awake` while the socket is up.
- **Placement.** `Place.device` (or `{kind:"none", device}` for a place-less task) names a
  paired worker; any other name, `local`, or none means this machine, as before.
  - The runner keeps one code path and swaps **PlaceOps** (`runner/src/remote.ts`; D1163, below): plan and
    provision the place, start the harness session, merge, open a PR. For a worker these go
    down the socket as requests (`core/src/workers.ts`: `WorkerLink`), and
    `runner/src/worker-host.ts` runs them on the worker with its own `~/.ducter` and harnesses
    (OAR). Session events stream back up as frames and land in the main's Log like local ones.
  - Steer, send, interrupt, close and merge go back down the same way.
  - The task's MCP config points at the main's loopback `/mcp`; the worker rewrites it to the
    main's address and adds its device token (D1100: to its own local door, which adds it). The main's gate accepts a worker token only on
    `/mcp` (beside the task's HMAC role token) and `/worker`.
  - The worker's cwd is recorded in the task's `session started` event, so a restarted main
    resumes the right session on the right disk.
- **Liveness (D293, D994).** Every socket on the home is pinged every 15 s and cut after
  45 s of silence; a worker pings every 15 s and redials after 45 s without an answer. A ping timer
  late by the home's 45 s or more (the computer slept) redials at once; one late by less (a short
  nap, or the worker too busy to run timers) is not a verdict: it pings, looks again 5 s later and
  says the stall in its log. The Mac app says `{t:"sleep"}` before system sleep and dials again on
  wake; the home marks the worker on that computer asleep with it. Redials wait 1 s doubling to
  30 s, each wait jittered between half and all of it, so a restarted home's workers don't dial in
  one second. A frame may be up to 64 MB (`WS_MAX_FRAME`; Bun's 16 MB default closed the link
  on a worker's largest answers).
- **The worker's own log (D994).** Under a service, every line starts with its ISO time.
  An outage is two lines: when the link went (its close code and reason, or the pinger's verdict,
  and how long it had been up) and when it is back (how long, how many dials). A session start
  logs its steps with their durations (the runtime, the agent's install, the open), sends them
  back with its answer, and the home writes one raw `open` line in the task's Log with its own
  steps and the worker's (also in the home's journal when it took 30 s or more, or failed).
- **A start is given up on the worker first (D1005).** A start there may take the home's own wait
  less 20 s (`startDeadlineMs`); past it the worker answers a slow open (D804's new session carries
  on) and closes the session if it opens later, so no session runs there with no one listening.
- **An orphan close reaches the worker (D994).** The home's close of a session nobody
  listens for (D778, id `orphan:<key>`) is answered; a worker before it dropped any request whose
  id wasn't a number, so that session ran on.
- **Sessions outlive a cut and a home's restart (D1100, `link.md`).** What a session says is numbered
  and kept in the worker's `link.db` until the home's Log has it; a request with an effect is asked
  again under its id; the agents reach `/mcp` through a door on their own computer; a restarted home
  attaches from the number in `session_links`. Both sides say `link: 2`; with an older one, what
  follows here is how it goes.
- **A blip keeps the session (D293).** A worker holds its sessions for 2 minutes after its socket
  drops, keeping what they say; its next hello names the sessions it still has (`held`), the home
  (which held them 2 min 15 s, `away` frames to the runner) reattaches those and ends the rest,
  and what was kept flushes after the welcome. The task reads **正在重新连上 {device}… /
  Reconnecting to {device}…**, then **{device} 连回来了，接着做**; never failed or blocked. A worker
  from before D293 names none, so the old path below applies.
- **A session the task left can't speak for it (D778, built).** A task moved to another agent
  or computer while its old session can't be stopped (its worker is away, so the close never
  arrives) leaves that session running there. Each move is a `switched` step in the task's Log; the
  count is the task's **generation**, and every session's MCP token carries the generation it
  started under (`task:<id>@<n>`, plain `task:<id>` before any move). A call over `/mcp` whose
  token is older than the task's generation is refused on every tool (`report_to_main`,
  `checkpoint`, a wait), and the task's steps say so once per generation (`raw.fenced`); a restart
  counts the generation again from the Log. Its events were already dropped (the runner stops
  listening to the old session key). A worker whose hello names a session no task listens for any
  more is told to close it there, so it never runs on. Checked with the real core and MCP endpoint
  (`packages/core/test/late-report-fence.test.ts`, which fails before the fix: the late report
  landed as the task's) and the real socket (`workers.test.ts`).
- **The worker drops mid-task** (focus-window-states invariant 1, D52) past that grace: the session ends with an
  *offline* frame; the task's residency becomes `offline` at once (silent); after the grace
  (2 min, `DUCTER_OFFLINE_GRACE_MS`) a working task becomes `blocked` with reason
  `device:unreachable:<name>`, which clients show as **在等 · <name> 连不上 / Waiting ·
  Can't reach <name>**. A message to it fails with "<name> is not connected" and the partner
  says so. A **new** task for it waits there instead (D157): `blocked`/`offline` with
  `device:asleep:<name>` (it said it was going to sleep) or `device:unreachable:<name>`, planned
  and started when the worker says hello. When the worker says hello again, the
  runner resumes the native session by id on the worker and tells it to carry on. A worker
  process that loses its socket closes its sessions (nobody to report to); idle tasks just go
  `parked` when it's back. The 2-minute wait before 连不上 counts from the drop (D293).
- **Partner.** When workers exist, each turn carries one context line
  (`[devices] local (Ducter's home) · MacBook (awake, darwin, sleeps when its lid closes, browses
  in the user's own Chrome (their sign-ins), signed in: claude-code, codex)`); without workers
  nothing changes. D157: the partner passes what a task needs (`task_open needs`: browse,
  signedIn and the site, app, long) and core ranks (computer × agent × model) and picks
  (`core/src/candidates.ts`, `design/where.md` §4); `place.device` is a pin only when the user
  named a computer. "在 vps-2 上跑…" works.
- **Browser places on a worker (D157).** The worker builds the place's browser with its own
  browsers (`runner/src/worker-host.ts` op `browser`): the agent's own tools in the user's Chrome
  first (D130), cua-driver's browser, or Ducter's own browser (D151). It sends a description
  (`SidecarWire`); the main rebuilds the parts that read tool events. Ducter's own browser on a
  worker is driven from the main over the worker socket (`core/src/browser/remote.ts`: CDP
  commands down as `cdpSend`, events up as `cdp` frames), so the task's browser tools, the blind
  rule and the sign-in card's live view are the home's code on a `@<device>:<profile>` profile;
  frames reach the window through the worker socket. A worker reports 上网 (`where`) and
  `alwaysOn` in its hello and after a change (`abilities` frame); 上网 on its card is set there
  (op `ability`, installing Ducter's browser there when it's the one).
- **Moving a task (D157, E3).** `runner.moveTask`: a task with no repo moves and carries on there
  from its saved progress; a repo task pushes its branch first (op `push`; uncommitted work stops
  the move) and the target fetches it into a worktree (`ResolvedPlace.fetch`); a folder never
  moves. 我要合电脑了 is one decision (`core/src/closing.ts`).
- **Revocation.** `ducter devices disconnect` (another process) closes live device sockets
  within 10 s (close 4401); a refused worker exits 3 and its unit has
  `RestartPreventExitStatus=3 78` (78: a Ducter older than its conversation, D1300).
- **Not yet:** the A2-W confirm card ("vps-1 想加入 … 好，加上 / 不是我的"); a task waiting for
  its computer across a restart of the home (it is recovered as a parked task, todo).

### What a computer is asked (D1163)

One function for the home and a worker, unless the last column says otherwise. A new operation goes in
`runner/src/place-host.ts`, with its wire in `remote.ts` and `worker-host.ts` and a case in
`place-host.test.ts`, which fails without one.

| Asked | Done by | Home and worker |
|---|---|---|
| plan, provision (clone, copy, branch) | `places.ts` | same; each looks for its own copy of the repository |
| merge, open a PR, push, push a task's clone | `integrate.ts`, `clone-push.ts`, `one-push.ts` | same; a worker's merge, PR and push have 4 minutes in all, inside the home's 5-minute wait |
| branch on origin, branch rules, changes, evidence | `integrate.ts`, `branch-name.ts`, `evidence.ts` | same |
| archive, copy facts, tidy copies and scratch, put copies back | `integrate.ts`, `copy-tidy.ts`, `scratch-tidy.ts` | same |
| a plain folder's copy: prepare, finish, changes, undo, keep | `folder.ts` | same |
| a task that moves: session, unfinished work, files | `carry-host.ts` | same |
| show a file, the workbench, a page's requests | `shown.ts`, `workbench.ts` | same; the home reaches its own pages directly |
| a browser place | `browser.ts` | same; a worker keeps the browser and the home holds a handle |
| a session: start, send, stop, close, change model, stop one job, compact, its own commands | `session-host.ts` | same on a worker and in a home's holder |
| an agent's models, commands and skills in a folder | the harness port | same |
| an agent's usage limits | the harness port | same; kept by agent and computer (D1165) |
| merge a task's PR on GitHub | `protocol/pr-merge.ts` | same; the home's sign-in first, then the task's computer (D1159) |
| checks, projects, folders, clones, new folder, move folder, GitHub sign-in, bring files, a pin | `protocol/src/*`, `bring-files.ts` | same function, called by core for the home; a worker through `core/src/ask-computer.ts` |

Away: the call is thrown as offline. Older: a look answers "can't tell", a change is refused with
`device_old` and Update. Asked and never answered: a change is `device_silent`, never "not done".

## Updating in place (D148, built 2026-11-10)

**Who and when.** The heavy developer with a VPS home and a worker or two, and anyone the
partner once helped onto a server: a new version is out and they want it everywhere, with one
tap, without SSH. A Mac home keeps the app's own updater (D72); this section is everything else.

**Knowing** (`core/src/release.ts`, `protocol/src/version.ts`). The version is
`packages/cli/package.json`'s (the release tag must equal it). `/health` says `version` beside
`build` (local callers only); `/api/me` says it to a paired device too (D200), so the iPhone and
Android apps can tell a home older than themselves and say so natively. A worker's hello says `version` and `how`. The home reads
`api.github.com/repos/wey-gu/ducter/releases/latest`, else the `github.com/…/releases/latest`
redirect (version only), at most every hour (`<dataDir>/updates/latest.json`, D160, was 6 h); a
failure is silent and keeps the last answer; `DUCTER_UPDATE_CHECK=off` never asks; drafts and
pre-releases never count; tests never touch the network (`NODE_ENV=test` without a feed turns it
off). Every `DeviceView` carries `update {current, latest, available, notesBy, security, how,
phase…, checkedAt}`. **What's new (D172)** is `notesBy {zh?, en?}`, read only from the release
body's `<!-- whats-new … -->` block (the CHANGELOG section's; `release.ts whatsNew`): at most two
lines per language, each whole and short (≤ 40 zh, ≤ 80 en; longer is dropped, never cut). **See what changed (D344):** every card that offers an update (web, Mac, the Android app's own) links `ducter.ai/changelog#<version>` and sends `notes_seen`; after an update the partner says one line, once per version (`updated-line.ts`, `<dataDir>/updates/told.json`; the home's own version rising, or an app's hello `version` rising; the notes from the CHANGELOG built in), at the first app hello in the default conversation, and not at all if that version's notes were opened from a card the same day. A card
shows its own language's lines and none when there are none; the English body is never shown as
notes (found on 0.0.7: "Your tasks know which computer to run on / With more than one computer
(say a server and a MacBook that does tasks f…" on a zh card). Tests and the E2E rig only:
`DUCTER_UPDATE_FEED` and `DUCTER_UPDATE_MIRROR` (`<mirror>/download/v<v>/…`) name a feed and a
release mirror on loopback; any other address is ignored.

**Never "latest" without when (D160).** The cards say **已经是最新的 · 3 小时前查过 / Up to date ·
checked 3 h ago** (刚查过 / checked just now under 2 min) with a quiet **检查更新 / Check now**
(`device_update {check:true}`). The answer is read again: when a `devices` request comes (Devices
or Updates and about opened) and it is older than 15 min (`Updates.freshen`); and at once when a
device says it runs a version newer than the latest known (`Updates.sawVersion`: the home itself
at start, every card's `current`, a worker's hello, and the Mac app's `hello.version`), once per
version every 15 min. Found on 0.0.6: an app on 0.0.6 showed its server home "hel" as "0.0.4,
up to date" from a 6 h old answer.

**How a device updates (`how`).** `self`: a compiled Linux `ducter`, or a compiled Windows one
(D690: the zip, the rename-aside swap, and the restart through the Scheduled Task or the Run
key). `app`: a Mac whose ducter is
inside Ducter.app (the app's updater does it; on that Mac the card's button calls
`App.updateThisMac`: restart into a ready copy, else Settings' update card). On that Mac means the
home this window runs, or this Mac's own worker (D155) when the window talks to a home elsewhere
(D172): the app's update when the app is behind; when the app is current and its worker still
says an older version, **这台 Mac 上的 Ducter 已经是 {v}，替 {home} 做事的那部分还在用旧的，重启一下就好**
with **重启它** (the worker's LaunchAgent restarted, D167's fix by hand). Only another Mac on an app older than 0.0.14 (no `asksApp`, so it can't take 更新 from here)
says **{device} 上的 Ducter 版本较早，还不能从这里更新。在那台 Mac 上更新一次，以后在这里点更新就行。**
(D194; never this very Mac, found on 0.0.7). `source`: from a
checkout. `manual`: a worker that sent no `how` (before 0.0.4).

**A Mac from any client (D187).** A Ducter that lives in Ducter.app (a worker whose hello says
`asksApp`, or a Mac home) updates when any client taps 更新: the card carries `fromHere` and
says **{Mac} 上的 Ducter 会下载、核对，等任务停好再重启。** The Ducter there asks the app
through the data folder they share (`core/src/app-update.ts`, `desktop/internal/update/asks.go`):
`updates/app-ask.json` (`{id, to, step: get | restart}`) from this side; `updates/app.json`
(`{pid, current, state, version, progress, reason, canRestart, asked, at}`) from the app, on
every change of its updater and every 15 s, removed as it quits. Get: the app fetches and checks
`to` (D72's checks); the card shows downloading and verifying from the app's progress. Then the
safe point (above), then restart: the app's Restart to update (the putting-in screen, D160),
whose swap restarts that Mac's Ducter; `result.json` was written `{from, to, ok}` before, so the
restarted one is judged by D167's rule, and a reopened app whose swap didn't take (its updater's
`install` failure) makes the still-running Ducter say 没更新成. Refused at once, nothing started:
no `app.json` fresher than 45 s (`app_closed`: the app is closed or the Mac asleep), an app
installed by an administrator (`app_password`: no password prompt on an unattended Mac). The app
already current with its Ducter on the old helper: only the restart (the helper's LaunchAgent).

**The Mac app's own answer agrees with the home's (D187).** The app reads GitHub's API
anonymously, whose 60 an hour are shared by everything on that address; a 403 or 429 is not
"no releases": the app reads the release page's redirect for the version and the tag's download
address for the files. The home's devices frame is a hint (`Updater.Hint`): when this Mac's row
(matched by the worker's device id from `worker.json`, else the computer's name) says a newer
version, the app checks now, once per version every 15 min, and fetches that version by tag if
GitHub can't say; the image must still match the tag's `SHA256SUMS.txt` and this app's team.
Only an answer is a check: a failed read keeps the last "checked" time and is tried again within
the hour (**这次没查成 · GitHub 没应答，一小时内再试。**). `ducter update --check` goes to the
home the CLI follows and lists every computer there.

**The staged update** (`core/src/update.ts`, one path for the home, a worker and the CLI):

| Step | What is checked |
|---|---|
| precheck | `to` is a version; not the same; older only with `--to` (`downgrade`) |
| disk | ≥ 300 MB free in `<dataDir>/updates/<v>/`, and ≥ 3× the download once its size is known |
| download | `SHA256SUMS.txt` (one short request, 30 s), then `ducter-<v>-linux-<arch>.tar.gz` (or, on Windows, `ducter-<v>-windows-x64.zip`), from `github.com/wey-gu/ducter/releases/download/v<v>/`, HTTPS, redirects only to GitHub hosts. The archive has **no whole-request clock** (D699): bytes as they come, and only **no bytes for 2 min** ends an attempt; a stalled or dropped attempt **resumes** with `Range: bytes=<got>-` (a 206 whose `Content-Range` starts where the file stopped, never a bare `Accept-Ranges`; a 200 starts the file over cleanly), up to 4 attempts |
| verify | the SHA-256 of the **file on disk** (never a partial hash carried across a resume) equals the listed sum, else the folder is removed (`checksum`) |
| self-check | unpack (tar; on Windows PowerShell's `Expand-Archive`); `<new> --version` names `<v>`; `<new> doctor --json` in a scratch data folder prints `checks` (`selfcheck`) |
| safe point | no merge, undo or keep running (the runner's critical section; new ones are held with a plain line), ≤ 15 min (`busy`); turns in flight get ≤ 2 min, then the restart's recovery resumes them |
| swap | the running binary hard-linked to `ducter.prev`, the new one renamed over `ducter` (same folder, atomic). On Windows a running `.exe` is locked against write and delete but not against a rename: it is renamed aside to `ducter.prev.exe`, then the new one lands as `ducter.exe` (D690) |
| restart | `systemd-run --user --collect` runs `ducter.prev update --finish <dataDir>/updates/plan.json` in its own unit (so `systemctl --user restart ducter`, which kills the service's cgroup, can't kill it). On Windows the same helper (the previous binary, started hidden by PowerShell `Start-Process`) watches health and asks the supervisor to start the new one (D690) |
| health | within 180 s (D167; the helper's journal says it is still waiting every 15 s): `updates/alive.json` names `<v>` since the restart (a home writes it once it listens, a worker once its main has welcomed it), or the home's `/health` names `<v>`; an answer from another version is kept for the reason. **A worker that isn't welcomed (D1300):** the helper asks its home's own `/health` every 15 s, by each way in `worker.json` and with the home's key. Answered for 180 s without a welcome: the new version is at fault. No answer: the new one runs on and the helper waits, for a day at most, holding nothing: another update takes its place (`plan.json` names another), and keeps `ducter.prev` from before it while nothing is decided. Past the day, or after a reboot, the worker itself looks every 5 min (`decideLater`) and starts a helper from `ducter.prev` again once the home answers |
| rollback | not healthy: `ducter` → `ducter.failed`, `ducter.prev` → `ducter`, restart again; `result.json` says `health`, `rolledBack`, and in `detail` what was seen (no answer, another version answered, the restart failed, no `ducter.prev`) |

Without systemd it swaps and says to restart. Each step is a `device_update` event on the
`devices` stream. **A slow link is not a failure (D699):** while bytes arrive the row reads
在下载 … n%, and a frame (its phase, fraction or 30 s heartbeat) is what keeps the steps above
alive — Update all's 45 min is a limit on *no news*, `ducter update` follows a worker until it says
nothing new for 15 min, and its wait for the helper is the helper's own 180 s health wait plus a
minute. A stall, not a total clock, ends a download; a resume starts at the last byte and the
checksum is still taken over the whole file. **The outcome is judged by what runs (D167).** The
helper writes `result.json` only after the restarted Ducter answered, so the home reads it again
whenever the file changes (every 3 s for 15 min after its start, and on each card's view), and a
worker looks for it for 10 min after it reached its main and sends it up. Against the version it runs
(`judgeResult`): on the target → 回来了; still on the version it started from and not ok →
没更新成; moved on since (an older attempt's file, the update before this one, the installer run
again) → nothing, marked `reported`. The home's card also drops a failure whose device no
longer runs its `from`, and so do both clients (a home older than this rule). A worker that says
hello on its target ends an update the home still shows under way, outcome said or not
(`Updates.reconnected`), so nothing waits on a Ducter update that is over. The card shows
回来了 30 min, a failure 24 h; 没更新成 opens its why, what was seen, and 再试一次 on a tap.
On a server the file is `<dataDir>/updates/result.json` (`~/.ducter` unless the unit sets
`DUCTER_DATA_DIR`).

**Workers.** The home sends `update {to, explicit}` down the worker's socket; the worker answers
at once and reports `{t:"update", phase…}` frames up whichever socket is current
(`cli/src/update.ts` `createWorkerUpdater`); its safe point is the worker host's critical ops
(merge, archive, folder undo/keep) and turning sessions.

**CLI.** `ducter update [--check] [--all] [--json] [--yes] [--to <v>]`. With a Ducter answering
on this machine it goes through it (`device_update` frames, its safe point, its Log); without
one (a worker machine) it runs the staged update itself, restarting the service when
`systemctl --user is-active ducter` says so. Following another computer's update, it waits
until that update says nothing new for 15 min (D699: a slow but alive download keeps it
waiting). `--all`: Update all's plan on the home (below, D224).

**Windows workers (D690, #280).** A compiled `win32` binary is `self`, so it takes part in
the card's 更新, Update all, `ducter update --all` and the night like a Linux worker (D224's
`self`, `app` with `fromHere`). The release's zip is checked and unpacked as above; the swap
renames the running `ducter.exe` aside rather than writing it; and the restart is what keeps the
worker up (D684): the Scheduled Task (`/End` if a command line asked, then `/Run`) or the Run
key's `--keep` parent (it restarts a non-zero exit after 10 s). The worker leaves
`EXIT_UPDATE=75` so a failed restart still comes back; the helper (the previous binary) watches
the new worker's `alive.json`, writes `result.json`, and rolls back to `ducter.prev.exe` when the
new one never answers — and if the helper is taken with the old task instance, the restarted
worker reports the swap itself (`selfReportAfterRestart`). A foreground worker (no supervisor)
only swaps and says to restart Ducter. Settings › 更新和关于 shows why a computer that can't be
updated from here can't, with the one line to run on it (copyable), and the night switch names
the computers it covers (below, `settings.md`).

**At night** (`settings.autoUpdate`, off by default): Update all's plan (below, D224).

**The Mac app's restart (D72, D160).** Restart Now (Settings, or a Mac card's Update) runs off
the main thread: the administrator password if the bundle needs it (cancelled: nothing changes);
then the window shows **正在换上新版本，马上回来 / Putting the new version in, back in a moment**
(the working partner, at least 0.7 s) while `Updater.Begin` checks the staged copy again and starts
the detached swap; then every window is ordered out and the quit runs, with nothing slow left in it.
A copy that fails its check leaves the app open on the update card, which says why. Every quit
flushes the window server right after the windows close (`flushWindows`, `CATransaction flush`):
mygo stops the run loop then, so a closed window used to stay on screen, blank and beach-balling,
through whatever the quit still ran (measured on a scratch bundle: 1.0–1.8 s of the copy's
`codesign`/`spctl` checks; install-on-quit and a child Ducter's 8 s stop had the same freeze). The
first launch after a swap says **已更新到 {v} / Updated to {v}** once (a toast, and the update card's
line until the next check), and skips its stale-LaunchAgent restart (the swap already did it).

**Simulated, not yet run on a real systemd box:** every step above runs in tests with fakes (fake
fetch, a fixture tarball, fake systemctl and `/health`, a fake worker socket); the end-to-end on
Linux waits for the 0.0.4 release.

## Update all (D224, built 2026-11-12)

**Who and when.** Everyone with more than one thing behind: the VPS owner after a release (the
home, two computers, three agents on each), the Mac-home user with Ducter and Claude Code both
saying 有更新, the fresh user who never thought about versions. One tap, and the order is
Ducter's problem, not theirs.

**The plan** (`core/src/update-all.ts`). `offerFrom(devices)` is pure and decides what is in it,
in order, from the devices frame:

| Step | What | Starts when | Never |
|---|---|---|---|
| 1 | the home's Ducter (`self`, or `app` with `fromHere`) | at once | — |
| 2 | each other computer's Ducter, side by side | the home's step is done (a home that failed: skipped `home`) | past a home that didn't update |
| 3 | each AI agent that is behind and updatable (`npm`, `brew`, `installer`) | its computer's Ducter step and the home's are over; no other agent updating on that computer; no task (or partner turn) using it there | while a task uses it (it waits, `busy` = how many) |
| 4 | the apps, by themselves | the plan is over (the phone page, the Android app) or nothing is mid-update (a Mac app that is only a client) | — |

Not in it, said in one line each (`notNow`): a computer that is away (its Ducter and agents), a
Mac app too old to ask (`app_old`), a Ducter from source or too old (`source`, `manual`). Not
offered: a step already under way, a Ducter swapped and waiting for its restart, an agent inside
an app or Ducter, Nowledge Mem's plugin (D169).

**Running it.** `update_all` makes the plan (`by` user, cli, night), logs `update_all started`, and
writes `<dataDir>/updates/update-all.json` before each step starts. Each step is the single
update's own call (`Updates.start(id, {to})`, `AgentUpdates.start(device, h, {to})`) and is judged
from the devices frame on every change and every 3 s: a Ducter on its target is done whatever was
said (D167); its update's `failed` for this target is a failure with its reason and `rolledBack`;
an agent at or past its target is done, `no_update` is done (D172). A started step that says
nothing new for 45 min fails `no_answer` (D699: a Ducter update's phase, fraction or 30 s
heartbeat counts as news, so a slow but alive download never runs out the clock). All steps final:
`finishedAt`, `update_all finished` (or `stopped`)
with done and failed counts. `stop` skips what is queued or waiting; `dismiss` hides a finished
plan (it is otherwise shown 30 min, a day with a failure). D362: a running agent step carries its
update's live part (`step`, `got`, `size`, `since`, `slowMs`; see "Updating the AI agents"), so
its row reads **正在下载（61 / 155 MB）**, **正在装好…** or the elapsed time, and past `slowMs`
**比平常慢，可能是网络慢** with **再等等** and **停止** (`stopItem`: that step is skipped `stopped`,
the rest goes on); an agent's `stopped` outcome is read the same way.

**A computer that restarts under a step (D227).** An agent step also waits while its computer's
Ducter is mid-update outside the plan (a 更新 tapped on its card first): `wait: "ducter"`, **等
{device} 上的 Ducter 更新完**. No restart cuts an updater off: a worker's own Ducter update waits at
its safe point while an agent's updater runs there (`agentsInstalling`, the 15-min critical limit),
an agent's updater waits before it starts while that worker's Ducter update is under way (`held`),
and the home's own restart counts an agent updating on the home as critical. The worker keeps
`<dataDir>/updates/agent-updates.json` (`{pid, items}`) while an updater runs; the Mac app reads it
and holds an `app-ask.json` restart while a live process is named there, and its own last-step
restart for a plan also waits while a step on this Mac is still to do. The worker's hello carries
`boot` (one per process) and `agentUpdates` (what it updates now): a hello from another process
(another boot; before D227, another version) makes `AgentUpdates.reconnected` end each update the
home still thinks runs there and the new process doesn't: on its target, done; else failed
`interrupted`. A plain reconnect judges nothing: frames the worker couldn't send are kept for the
next welcome, and a new process reports once what the file says its predecessor left. In the plan,
an interruption newer than the step's current attempt (or, for a step from disk a restarted home
has no state for, its computer awake on the old version) sends it back to queued with `retried`,
started again at once (**刚才被打断了，正在重新更新到 {v}**); interrupted again, it fails
`interrupted`. A running step whose computer is away reads **等 {device} 重新连上** (`wait:
"reconnect"`). The 45-min `no_answer` stays for a computer that never comes back.

**The home's own restart.** Its step is marked running on disk before `Updates.start`; the helper
restarts it (D148 (5)); the new home reads the file at start and judges its step by the version it
runs and the helper's outcome (`absorb`), then goes on with step 2. A rollback ends the home's step
failed and skips the computers; the agents still run.

**What the clients show** (`DevicesFrame.updateAll {offer, notNow, plan}`). Web
(`apps/web/src/updateall.tsx`, at the top of 你的设备; the Settings list's row says 有 n 项更新) and
Mac (Settings › 更新和关于, first card): before, the count, up to four lines with from → to, the order
line, notNow, what the app does at the end, one button; under way, every step with a drawn mark
(queued ring, waiting with two bars, a turning arc while running, a check when done that pops once,
a mark for failed) and its words (the single update's own step words while running); after, the
title with counts, each why, 再试一次 with a failure, 完成, and 以后自动更新 when the setting is off.
Reduced motion: no turning, no pop. **The page reloads itself** once a plan it saw running is over
and the home now serves newer code (`afterUpdateAll`; it comes back on 你的设备); the Android app
gets `update.check`; the iPhone app updates from the App Store and is not part of it.

**Night** (`settings.autoUpdate`, off by default). Every 10 min: inside quiet hours, else 03:00–05:00
on the home's clock; nothing working and nothing critical; no plan running: `start("night")`, where
Ducter steps are only `self` and agents only to `nightTarget`; a step that failed at night is left
out of night plans for 24 h. `Updates` and `AgentUpdates` keep their own night look for tests only.

**CLI.** `ducter update --all [--check] [--json] [--yes]`: lists the plan in its order (and
notNow), asks once, sends `update_all {by: "cli"}`, prints each step as it changes, reconnects
through the home's restart (the same plan id), and ends with the counts; exit 1 when a step failed.

**Simulated vs verified.** Order, waiting, failures, stop, the night and the restart run in
`core/test/update-all.test.ts` with fake starters, and once through a real `startCore` restarted
on the same data folder; D227's restart under a step runs over real sockets in
`core/test/update-all-restart.test.ts` (two and three worker processes in turn); the CLI against a real core (`cli/test/update.test.ts`); the e2e rig runs
it on the Linux VM (`scripts/e2e/linux.ts`, step 7).

## Opening the phone client fast (D209, research/57)

The phone, iPad and Android apps host the page the home serves; a home can be a server abroad. The
rule: **the first frame never waits on the home.**

- **The last screen, kept** (`apps/web/src/glance.ts`): the channel's newest 400 events, On hand,
  the empty conversation's words and who the device is, in localStorage per device, saved a moment
  after each change and when the page hides (≤ 1.5 MB). The page paints from it, then says hello with
  the cursor it holds; the home replays only what's newer. A replay of 5000 (the most it sends) means
  too old: start over fresh. A 401, or a Log that started over, forgets it.
- **In parallel:** the socket opens and `/api/me` is asked at once; nothing awaits the other.
- **Content-named assets:** the page names `app.js?v=<hash>` and `app.css?v=<hash>`, served
  `immutable`; the page itself is `no-cache` with an ETag. A stale name gets today's file, uncached.
- **Cache-first in the apps:** iOS loads the page with `returnCacheDataElseLoad`, Android with
  `LOAD_CACHE_ELSE_NETWORK` for that load, once this home's page has named its code by content (the
  app remembers it per home); otherwise from the network. Caught up, the page fetches the page again
  and reloads under the stale rule when it names other code (`checkBuild`, with D200's version
  reload). The page posts `reach {ok}` so the app's can't-reach screen still shows for a home that
  never answers; Try again loads from the network.
- **Layout changes** (D184's morph) never wait on a frame inside a view transition: WebKit holds
  frames there until a 4 s timeout.
- **Never blank (D474).** A first open with nothing kept is the one case that asks `/api/me` before
  drawing the app: the partner waits on the page meanwhile (its words after 0.7 s, "slower than
  usual" at 4 s), and after 10 s it says it can't reach the address, with Try again. D262's calm
  ground comes at most once per page (it latches) and its 1.5 s end always draws the page again. A
  throw while opening or drawing shows "couldn't be drawn" with Try again; `index.html` carries its
  own waiting ground (both languages, a Try again link, shown 3 s in) for code that never runs.
  `apps/web/src/boot-wait.tsx`, `apps/web/test/d474.test.ts`.

## Updating the AI agents (D156, draft, built 2026-11-10)

**Who and when.** The same VPS owner, a week later: Codex shipped a new version, a task on the
server still runs the old one, and they don't want to SSH in to run npm. Or a fresh user who
never knew there was a version at all: their card says so quietly, and at night it is taken
care of, but only to versions Ducter has checked.

**Knowing** (`core/src/harness-probe.ts`, `core/src/agents.ts`). Each installed agent that answers
its own `--version` gets `version` and `how`, from where its binary really lives (`agentHow`, the
marks are harness-facts `channels`, research/42):

| `how` | Real path | Latest from | Update | Pins (rolls back) |
|---|---|---|---|---|
| `npm` | `…/lib/node_modules/<pkg>/` | `registry.npmjs.org/<pkg>/latest` | `<prefix>/bin/npm --prefix <prefix> install -g <pkg>@<v>` | yes |
| `brew` | `…/Caskroom/<token>/` | `formulae.brew.sh/api/cask/<token>.json` | `brew upgrade --cask <token>` | no |
| `installer` | Claude Code `…/claude/versions/`; Codex `…/packages/standalone/`; pi: `managed-install.json` above it | the installer's pointer (`downloads.claude.ai/claude-code-releases/latest`, npm for Codex, `pi.dev/api/latest-version`) | newest: `claude update` · `codex update` · `pi update --self`; any other version: `claude install <v>` · `install.sh --release <v>` | Claude Code, Codex yes; pi no |
| `app` | inside `Codex.app`, `Claude.app`, `Application Support/Claude/claude-code/` | none | never (updates with the app) | n/a |
| `ducter` | pi inside Ducter (a checkout) | none | with Ducter | n/a |
| `unknown` | anything else (pnpm, yarn, bun globals) | none | never | n/a |

The home reads each channel once per 6 h (`<dataDir>/updates/agents-latest.json`), silent when
offline, never with `DUCTER_UPDATE_CHECK=off` or in tests without a fetch seam. Workers say
`version` and `how` in their hello; the home reads their channels. Each agent in the devices
frame carries `latest`, `available` (newer and updatable), `standing` (installed vs the verified
range) and `latestVerified`.

**The update** (`updateAgent`, one path for the home, a worker and the CLI): detect the copy
fresh → **safe point**: no task turn on that agent on that device and, on the home, no partner
turn on it (≤ 30 min, `busy`) → hold new task sessions on it on the home (`runner.holdHarness`,
≤ 15 min) → run the plan (D362: a watched download first where the channel allows, see below; the
updater ≤ 10 min after it, ≤ 25 min without) → read the version back. Not answering: put the old version
back where the channel pins (`version`, `rolledBack`). Unchanged: `unchanged` (or `failed` with
the updater's last line). Signed in before and not after: back where it pins (`signed_out`).
Every phase (`waiting`, `updating`, `checking`, `done`, `failed`) is an `agent_update` event on
the `devices` stream; the card shows done 30 min, a failure 24 h. **Judged by what is installed
now (D172, D167's rule for agents, `judgeAgent`):** on the target, done whatever was said; still
on `from`, a failure stands; anywhere else it is superseded and shown no more. Asked for a version
it is already on (a stale view), the update is done with nothing run (`already`), and "nothing
newer" (`no_update`) is never a failure; both clients drop such a failure from an older home too.
Found on 0.0.7: pi at 1.5.1 on the MacBook said 没更新成 · 没有更新的版本, because the worker's
hello was probed once at its start and every reconnect said the old version; now a worker probes
its agents again on every welcome and every 30 min, and answers a request for a version it already
has with `no_update` plus its fresh list.

**While it runs (D362).** Codex from npm is a 13 KB package whose binary is an optional
dependency aliased to `@openai/codex@<v>-<os>-<arch>`: 155 MB for 0.170.0 on darwin-arm64, plus
a 19.5 MB packument, every version (research/131). npm fetches both silently, so the row said
**正在更新到 0.170.0…** for minutes on a slow line (12.5 min measured at ~200 KB/s, past the old
10 min limit). Where harness-facts names the binary's tarball (`channels.npmBlob`), the update
now: (1) after the safe point, with the agent still working, reads the registry npm itself uses
(`npm config get registry`, so a mirror in the person's `.npmrc` is kept), downloads the tarball
with live bytes (`download.ts`: `step: "downloading"`, `got`, `size`; at most one frame a second;
no bytes for 2 min or 30 min in all stops it as `timeout`), while `npm cache add <pkg>@<v>`
caches the metadata beside it; (2) `npm cache add <file>` stores it under its sha512, which is
what the install looks up; (3) holds the agent and runs the same `npm install -g` with
`--prefer-offline --no-audit` (`step: "installing"`, seconds, ≤ 10 min); (4) checks as before.
A source that won't serve the tarball, or an `npm cache add` that fails, falls back to the plain
install (npm downloads it itself). The person's install method is never switched: npm still
installs, into the same prefix. Channels Ducter can't see inside (brew, the agents' own
installers, npm without `npmBlob`) say the elapsed time and get 25 min (`AGENT_UPDATER_MS`); a
run killed at its limit is `timeout`, not `unchanged`. The home keeps how long each agent's last
update took on each device (`<dataDir>/updates/agent-times.json`) and sends `since` (the updater's
start, the home's clock) and `slowMs` (3× that, never under 90 s; 4 min with none known) with the
running update and its Update all step. Past it, the row adds **比平常慢，可能是网络慢** with
**再等等** (hides the line for another stretch, on this client) and **停止**: `update_all {stopItem}`
→ `AgentUpdates.cancel` → the home's AbortController, or `agent_update_stop` down a worker's
socket (an older worker says no and the step runs on). Stopped in the download, nothing was
touched; in the install, it is judged and put back as any failure. Either way the step reads
**已停止** and the plan goes on; the device card shows nothing for it.

**Workers.** `agent_update {harness, to, latest}` down the worker's socket; the worker answers at
once (`no_update` with its fresh `agents` list when it is already there), runs the same update with its host's `turningOn(harness)` as the safe point, sends
`{t:"agent_update", phase…}` frames, then `{t:"agents", harnesses}` so the home sees the new
version.

**Night.** With `settings.autoUpdate` on, the agents update as steps of Update all's night plan
(D224): on an awake device, signed in, nothing on it working, to `nightTarget`: the channel's
latest when it is inside harness-facts' verified range, else (a pinning channel) the newest
verified version not past the latest. Nothing outside the range is installed without a tap.

**CLI.** `ducter update --agents [--check] [--json] [--yes] [--all]` (`cli/src/update-agents.ts`):
through the running Ducter when there is one (`agent_update` frames), else detect, read and run
the updaters in-process.

**Simulated vs verified.** Facts per channel were read on a Mac (research/42, read-only); the
probe script reads every channel live. Every update path runs in tests with a fake registry and
a fake npm/brew/claude (`core/test/agents.test.ts`, `cli/test/update.test.ts`); no real
install was run. D362's cache path was run for real into scratch prefixes and caches (research/131:
`npm cache add` of the tarball, then `npm install -g --offline` in 3 s); its code runs on a fake
download and npm (`core/test/agent-download.test.ts`). Todo: a real npm and native round on a server.

## Hooks v1 must leave open for phone and call (private research, 2026-11-08)

Phone and call tasks are on the roadmap, not in v1. These seams keep them from forcing a
redesign later:

- **Environment port** in the runner, beside `HarnessPort`: worktree, folder, and browser
  now; phone (ADB / WebDriverAgent MCP) and call later. **No place is ever in Ducter's data
  folder (D207):** `planPlace` refuses a folder, repo or worktree that is the data folder or in
  it (`isDucterData`, symlinks resolved; the Ducter folder when it lives there and the old
  `<dataDir>/worktrees` are not data), on every computer, before the task exists; the partner's
  `task_open` refuses it first with a line that points to `{"kind":"none"}`, and a path there in
  the user's words is never taken as the place. A task with no place gets
  `<dataDir>/scratch/<taskId>` from the runner, the one way into the data folder. The folder
  copy (D142) is never kept for such a folder, and Undo never puts its files back. A new task's worktree is
  `<Ducter folder>/worktrees/<repo name>/<branch slug>` (D204: the visible `~/ducter` of that
  computer, `protocol/src/ducter-folder.ts`), `-2`, `-3` when taken (D198; taken compared NFC).
  The slug is the branch's part after `ducter/`. D522: a new task's branch is ASCII,
  `ducter/<number>-<slug>` or `ducter/<slug>`, the slug 3 to 6 lowercase English words (≤ 40
  characters, whole words) written once by the cheapest model of the partner's agent from the title
  and the repository's own branch convention (`runner/src/branch-name.ts`, the worker op
  `branchRules`), else `ducter/<number>` or `ducter/task-<id>`; code checks only the charset, the
  length and uniqueness. A branch someone else named keeps its words in the folder (letters, marks
  and digits of any script, NFC, D201); a task from before keeps its stored branch and
  `<dataDir>/worktrees/<repo>/<slug>` or `<dataDir>/worktrees/<taskId>`. Archive removes only
  worktrees under `<dataDir>/worktrees` or under the `worktrees/` of a folder carrying Ducter's
  marker `.ducter-folder`, and a repo's folder there once it is empty. The Ducter folder's
  `projects/` holds the projects cloned there (D204, `protocol/src/clone.ts`), never removed.
- **Place** as a typed union carrying an `isolation` field (for honest isolation claims,
  principle 18).
- **Per-task MCP sidecars:** each environment can attach its own MCP server to the task's
  harness.
- **Media relay** over the runner's outbound socket, for screen mirroring and live call audio.
- **General intent schema** with a `human_reply` field: tap-to-send, pay, and submit become
  intents. Payments always need a human.
- **Takeover state:** the human takes control of a live environment (phone screen, call),
  then hands it back.
- **Environments hosted on the control plane** (a call needs no runner).

## Screen places: browser and computer use (private research, 2026-11-08); confirmed D47, D48)

- **One family, built on cua:** a *browser* place is a *computer* place running a
  Ducter-owned Chromium profile. Both are driven by **cua-driver** (MIT; MCP over stdio + CLI;
  reads the accessibility tree first; typed Chromium tools). That gives one sidecar, one live
  stream, one takeover model, and one isolation story.
- **Sandboxes:**
  - Linux containers under gVisor (default for browser);
  - macOS VMs under Lume (≤2 per Mac, ~50 GB each);
  - QEMU/Firecracker VMs.

  Checkpoints and forks are available. The in-sandbox daemon **spacesd** (MCP, live H.264/Opus
  video, separate human and agent cursors) is **FSL-1.1-MIT**: fine for self-deployed Ducter,
  but it would block a future hosted offering.
- **Default browser profile:** one persistent profile per persona per device, in a long-lived
  Linux sandbox.
  - Logins happen through takeover, so passwords never reach the model.
  - The profile is an exclusive resource: a second browser task for the same persona waits.
  - A task may also use the user's **own Chrome** (D126), through the harness's own browser
    tools (below).
- **env-gate:** a runner-side MCP proxy in front of spacesd. It:
  - keeps the tool list to about 12;
  - wraps page text as untrusted data;
  - applies a domain policy;
  - turns submit and pay actions into intents (payments always need a human);
  - blocks the agent during takeover.

  Video is relayed over the runner's outbound socket.
- **UI:** an opened task gets a **Screen** tab: live view, plus Take over / Give it back / Pause /
  Snapshot.
- **Fallback backend:** agent-browser (Vercel, Apache-2.0) behind the same `EnvironmentPort`.
- **No validation spike (D47):** integrate cua-driver directly and fix issues as they appear.
- **Credentials (D48):** Ducter keeps logged-in persistent profiles and a credential vault per
  persona, so it can work on the user's accounts over time (e.g. running social accounts).
  Details follow `(private research, 2026-11-08)`.
- **Risks:**
  - cua deprecates fast (Cloud, agent, and computer-server retired in 2026), so pin exact
    versions;
  - VPS datacenter IPs draw CAPTCHAs, so prefer running browser places on a home Mac;
  - prompt injection is contained, not solved;
  - each live sandbox needs about 1–2 GB RAM.

### v1 slice on the host Mac (built 2026-11-09, `packages/runner/src/browser.ts`)

What runs today, before sandboxes and spacesd:

- **Which driver (D126, D130):** the harness's own tools by default, cua-driver as the fallback.
  `DEFAULT_BROWSER_DRIVER = native`; `DUCTER_BROWSER_DRIVER=cua` forces cua-driver. pi and
  DeepSeek Harness always get cua-driver. No sidecar and no Ducter browser on a native path;
  Ducter never closes the user's Chrome (the brief says to close what it opened). The probes
  live in `packages/protocol/src/native-browser.ts`, shared with Your devices and abilities.
  - **Claude Code:** Claude in Chrome (`--chrome`, with the clean setup and its own built-ins
    less Agent and Workflow, D240) when it is connected at task open: a live bridge socket
    `/tmp/claude-mcp-browser-bridge-<user>/<pid>.sock` (Chrome started Claude Code's host), else
    one read-only `list_connected_browsers` call to `claude --claude-in-chrome-mcp` (no model,
    ~2 s, minimal env, cached 30 s). Not connected: cua-driver. If a call still answers "Browser
    extension is not connected", the runner moves that task to cua-driver in place: the old
    session closes, the spec swaps the native brief and flags for cua-driver's, the session
    resumes by id with a turn saying so, and a system line reads "Claude in Chrome isn't
    connected; switched to Ducter's own browser".
  - **Codex, browser tools:** when the desktop app's browser access host reaches Ducter (its env
    carries `BROWSER_USE_ACCESS_PIPE_PATH`, `_EXECUTOR_ID`, `_VERIFYING_IDENTITY` and the pipe
    exists, i.e. Ducter was started under the app), they pass through to Codex (child-env) and
    the brief says `cua.createBrowserTab("iab", …)` (its own profile) or `("chrome", …,
    { sessionName })` for sign-ins, tab-scoped. Ducter never reads these values from another
    process.
  - **Codex, Computer Use:** otherwise. It drives Chrome as an app and types into the front
    window, so the brief says: open a window first from the shell (`open -na "Google Chrome"
    --args --new-window "<url>"`, never ⌘T in the user's window), check the focused window by URL
    or title before every batch of keys, never type into a page it didn't open, close its window
    when done.
  - **Codex's setup:** both run under the clean setup that keeps only the four browser /
    computer-use plugins and `node_repl` (spec `userConfiguration: "exclude"` on Codex); verified,
    only `cua_repl` and `node_repl` carry tools.
  - **The tripwire (code):** Claude in Chrome and Codex's browser tools act by tab id, so they
    can't type into the user's tab. For Codex Computer Use the runner watches each finished
    `cua_repl` call; keys (`typeText`, `pressKey`, … but not ⌘N) before any window-opening step
    trip it once: a system line, and a steer telling the task to stop and open its own window. It
    runs after the call, so it limits damage rather than preventing the first keystroke.
- **Every session start rebuilds the browser (runner `prepareSpec`):** opening, recovery after a
  restart, reopen, resuming a parked task and a switch of who does it all start from the task's
  spec without browser parts (`base`) and add the browser for the harness doing it now
  (`withBrowser`): the brief with its Go and own-window rules, the cua-driver sidecar, and per
  harness the setup that leaves the user's own config out: Claude Code its own built-ins less
  Agent and Workflow (D240), denials and `exclude`; Codex the clean setup that keeps its own browser and Computer Use
  plugins (on either driver); pi its clean flags; DeepSeek Harness a home of Ducter's for the task
  (D241: `userConfiguration: "exclude"` on DSH, its folder's home, the brief in that home's
  AGENTS.md, DSH's own tools all kept). Before this, a recovered or reopened browser task resumed
  with none of it.
- **Driver (cua):** Ducter starts its own cua-driver daemon per data dir on a private socket, via
  LaunchServices so that macOS grants stay with CuaDriver. The daemon gets
  `CUA_DRIVER_BROWSER_PROFILE_ROOT=<dataDir>/browser-profiles`. The task's harness runs
  `cua-driver mcp --socket <it>`. The profile is `isolated_named` `<persona>`. Gate:
  `DUCTER_BROWSER` (0 / 1 / unset = auto).
- **env-gate, first slice (no proxy yet):** a browser task sees 10 cua-driver tools.
  Everything else the driver offers, including `page` and `end_session`, is denied.
  - Claude built-ins: Claude Code's own, less Ducter's denials for every task and **Agent** and
    **Workflow** (D240; an ordinary task keeps both since D282). A subagent gets the parent's MCP tools but not its
    appended brief (measured, research/76), so it would use the browser without the Go,
    untrusted-page and own-window rules. No `--tools` allowlist: one rots as Claude Code
    renames tools. Cost, per request (haiku, research/76): 12.2K tokens of built-ins against
    6.6K for the four this slice first kept and 17.0K in an ordinary task; a cache read after
    the first call.
  - The user's own Claude config is left out (`userConfiguration: exclude`): no user MCP
    servers, plugins, hooks, skills, or CLAUDE.md in a session that reads hostile pages.
  - Live, the same HN lookup went from 332k to 140k input tokens when this slice first cut
    user config, cua-driver tools and built-ins at once (not separable; the built-ins were
    roughly half, research/76 §4).
- **Focus:** a freshly launched Ducter Chrome makes itself frontmost. Ducter hands focus back
  to the user's app (only within 5 s of launch).
- **Clean quit:** cua-driver ends its browsers with SIGKILL, which loses recent cookies. Ducter
  quits the browser itself (CDP `Browser.close`) when a task is done, failed, or dropped.
- **Status line:** when a task navigates to a new site, the runner logs a `task_event`
  `{role:"system", text:"Looking at <host>", raw.browser:{host, url}}`. The client renders
  it in the user's language. A native driver adds `own: true`, and the app says 在你的 Chrome
  里看 {host} / Looking at {host} in your Chrome instead of Ducter's browser.
- **Known limit:** the driver closes an idle browser after 300 s. A task waiting on the user
  loses its window, but sign-ins finished more than ~30 s earlier are kept and the task
  reopens it.

### On a server: Ducter's own browser (D151, research/39; built 2026-11-10, `packages/core/src/browser/`)

A headless Linux server has no desktop for cua-driver and neither harness brings a browser there,
so the main process holds one.

- **Runtime (`chrome.ts`, `host.ts`):** Chrome for Testing Stable (`chrome`, linux64 /
  linux-arm64; macOS builds for tests), installed into `<dataDir>/browser/<version>`,
  recorded in `installed.json`; else `DUCTER_CHROME`, else a non-snap system Chrome or Chromium.
  Started `--headless=new`, DevTools on 127.0.0.1 port 0 (read from `DevToolsActivePort`),
  `--user-data-dir=<dataDir>/browser-profiles/<persona>`, `--password-store=basic`, the plain
  Chrome user agent, `--no-sandbox` only as root. Chrome's stderr goes to
  `<profile>.log`. CDP over Ducter's own small WebSocket client (`ws-client.ts`): Bun 1.3's
  client negotiated permessage-deflate with Chrome and then failed inflating its frames.
  One browser per profile, started on demand, quit with `Browser.close` when no task and no
  live view uses it (at once on release, else after 5 idle minutes, and on shutdown). A Chrome
  from a crashed Ducter still holding the profile is found by its `SingletonLock` pid and quit.
- **Install (`installChrome`):** the CfT JSON index, the zip, `unzip` or `python3 -m zipfile`
  (then chmod), `ldd` for missing libraries, one list (`CHROME_PACKAGES`, and any
  package the zip's `deb.deps` newly names) in apt's names (`t64` when apt has it); installed with apt-get as root,
  else returned as the one `sudo apt-get install …` line. **The sandbox (D172):** Ubuntu 23.10+
  (24.04) stops unprivileged user namespaces with AppArmor
  (`kernel.apparmor_restrict_unprivileged_userns=1`), so a normal user's Chrome dies at start
  ("No usable sandbox!"); found by the E2E rig, never seen on a root home (root runs
  `--no-sandbox`). Then the install says `browser_sandbox` and the one line that writes that profile (`userns,` for
  `<dataDir>/browser/*/chrome-linux*/chrome` only, a glob so Chrome's next version needs nothing)
  and loads it; the card words it as "this system doesn't let Chrome start its security sandbox".
  The sandbox stays on; on a computer Ducter never falls back to `--no-sandbox` for a normal user.
  AppArmor matches a real path, so the line always names the Chrome that failed (D1230).
  Only in its container image, where Docker lets no sandbox start, a fence stands in,
  as an experiment the person turns on themselves (D1228, `box.md`). Then one
  headless start that must answer CDP. Devices drives it (`setAbility web on`), and so does `ducter ability add browser`.
- **Whether it can start, and why not (D1230; `trouble.ts`, `can-start.ts`, `mend.ts`):**
  - *The cause.* A Chrome that ended is told by how it ended (an exit code **or a signal**: `hasEnded`) and by its own
    log: `sandbox`, `libraries`, `image`, `disk` (only when the folder's own disk is out of room), `memory`,
    `profile` (only when a program that runs here holds it), else `unknown` with its last telling line. `unknown` and `memory` are started once more first. One still running with no
    port is a real timeout and has no cause. `BrowserTroubleError.code` and `.trouble` carry the cause over a worker's socket.
    The line to run is never in an error, a tool's answer or `browser_check`: only the person is shown it.
  - *Judged by starting it.* `browser/can-start.json` keeps what the last start proved, under a hash of what it stood on:
    the user, the computer (`machine-id`), the system (release, kernel, the AppArmor switch) and the Chrome's path and version.
    No proof (a home from before this) or another hash: one start on a throwaway profile, in the background. A start a task needed
    that worked counts too; one that failed asks for a bare start at once, and only when that fails as well is it the computer's.
    On a computer where nothing is judged ahead (a Mac), a trouble that was met is looked at like anywhere. The check's Chrome
    ends with Ducter (`check-profile.pid` names one a killed Ducter left, for the next check to end). The folder isn't carried by a move or a backup; a restored copy's proof doesn't match.
  - *Mended.* While it can't start, the switch, the profile's file, the library cache and the disk are read every 15 s; one
    changed, and Chrome is tried (for a minute, since the file is written before it is loaded); without a change, after 10
    minutes, then twice as long each time, 6 hours at most (`againAfter`), a Chrome that never answers too. No restart, no tap.
  - *Who knows.* `setup()` says `trouble`, so 上网 is `unavailable` with its reason (`browser_disk`, `browser_memory`,
    `browser_start` are new), `candidates.ts` places nothing there, `ducter doctor` and `browser check` say it. A worker
    sends its abilities before the task's error leaves it. Where 上网 is on through the person's own Chrome, `own` carries it.
  - *The person* gets one message for each cause (never Chrome's changing words) and computer, with the line to run
    (`browser/told.json`), in each partner's conversation that has a task waiting. With none waiting the card is enough. Another
    computer that can browse is named only when the work is tied to none. A worker older than this doesn't look again by itself
    (`tap`), so its words say to tap Try again.
  - *The line* is quoted for AppArmor, `printf` and the shell. A folder whose name AppArmor would read as a pattern gets words instead.
  - *The task* hears the cause, not the line, and that Ducter holds it: `blocked` with `browser:mend:<computer>`, set again
    when its turn ends (no nudge), `needs_you` in truth. It waits for its own launch: that computer, that profile, with its flags and Exit. That launch
    is what is tried again (when the computer's own trouble is over, when the person taps Try again, else at the growing gap), and
    the task is told to go on, or a refused start (an errand's too) is started again, once for each time it has really started,
    and never while words for it still wait (the person has it in their terminal).
    A launch that fails where a bare one works is on the card as `own.only`. Not told: a task the person stopped, one whose
    question is open (told after the answer), one whose browser answered it. A computer that is removed: `device:unreachable`. Its
    ways on are `mendBrowser` (web `set-land.ts`, Mac `sites.go`), that computer's card at the line, and Put down; never Continue.
- **Tools (`tools.ts`):** `browser_open, _read, _click, _type, _press, _scroll, _do, _back, _tabs,
  _screenshot, _ask_sign_in, _at_checkout` (D436; `_ask_sign_in` takes `step` for any step that is the person's) on Ducter's MCP, `registerWhen` only for tasks the runner attached
  (`DucterBrowserPort.attach` in the sidecar's `ready`, `release` on done). Each task works in
  tabs of its own (pages its tabs open join them). Reads come from an in-page walker
  (`reader.ts`) that numbers what can be acted on and never returns a password or
  one-time-code field's value; typing into those is refused; only http(s) URLs open; reads are
  labelled as the page's own text. Downloads go to the task's scratch folder. A press that pays or places an order (a click, Enter or Space on one, a submit from its form) is refused unless a D191 Pay Go is open for that task on that site (D436, `errand.md`).
- **Fail closed, and say what happened (D748, `page.ts`, `reader.ts`, `tools.ts`, `host.ts`):**
  - *Ducter's world.* Every script Ducter runs on a page (the reader, the checks, the fill) runs in
    an isolated world (`Page.createIsolatedWorld "ducter"`), so the page's scripts can't see it or
    change what it calls (`getBoundingClientRect`, `querySelectorAll`, `elementFromPoint`).
  - *Numbers the page can't forge.* Nothing is written into the page. The reader hands back the
    elements; the home binds each `[n]` to the browser's own `backendNodeId` (`DOM.describeNode`) in
    the task's `TaskBrowser.refs`, with what the element was (tag, type, name, id, role,
    autocomplete, label). Acting resolves the node (`DOM.resolveNode`) and compares: gone, changed,
    or the tab on a new document (`loaderId`) gives "[n] is stale: … browser_read again". A number
    stays with its node across reads of the same page and is never reused in a task (one counter
    across its tabs and pages), so an old number never names a new element.
  - *Before a press.* The element is shown, enabled and the topmost thing at its middle
    (`elementFromPoint`, through open shadow roots and same-origin frames; a label's own control
    counts); else the error names what covers it ("covered by a div ("We use cookies Accept all")
    … close, accept or dismiss it first"). Checked again after the pointer moves and right before
    `mousePressed`, since hovering can lay a cover. A target that isn't ready is tried every 100 ms
    for up to 3 s, given up at once when the page has been quiet for 0.5 s (no DOM change by a
    MutationObserver in Ducter's world, no request finishing); a field must also not be read-only.
  - *Typing read back.* After `Input.insertText` the field's value is read back (5 × 50 ms): as
    typed; "the site reformatted it to …" (same letters and digits); "now says …, check it";
    or an error, "didn't take what was typed" (and Enter is not pressed).
  - *Act and observe.* `browser_click`, `_type`, `_press`, `_scroll` and `_back` answer with what
    happened and a compact read of the viewport (at most 40 lines, 4 KB, with "N more lines on the
    page"): the page went to another URL; a tab the page opened (now current, "tab 2 of 2"); a
    download landed (`Page/Browser.downloadWillBegin`, `Browser.downloadProgress`: name, size,
    path; waited for up to 10 s); a JS dialog and what was done with it. A task's tab is brought to
    the front before it is used (a tab behind another is throttled and its input stalls).
  - *JS dialogs.* The home answers `Page.javascriptDialogOpening` on a task's tab itself, always
    with dismiss: an alert is closed after its text is kept; confirm and prompt get Cancel (OK is
    never given on the person's behalf; the result tells the model it is the user's call to ask
    about); a beforeunload keeps the tab on the page (the result names `new_tab` as the way
    elsewhere). While the person holds the browser (a live view), a dialog is theirs and is
    dismissed only when they hand it back. Not yet: accepting after the person's yes (todo).
  - *Frames and shadow roots.* The reader walks open shadow roots (and slots) and same-origin
    iframes in place; any other frame is read by the same reader in its own document (below).
- **Another site's frame (D1186, `page.ts`, `host.ts`):**
  - *Reaching in.* A page is a tree of documents. Chrome runs another site's frame in a process of its
    own: each tab a task works in, and each such frame, has `Target.setAutoAttach` on (frames only), and
    `RunningBrowser.frames` keeps each one's session and tab. A frame of another origin on the same site
    stays in the page's process and is reached on the page's session by its frame id. Either way
    Ducter's scripts run in a world of their own there, and it has numbers of its own from the task's
    one counter. Up to 12 frames a read, 4 deep, 120 lines each; one under 10 px a side is left out.
  - *What a read says.* Its text stands where the frame stands, between "(a frame from HOST:)" and
    "(end of the frame from HOST)".
  - *Acting.* The hit test passes in the frame, then at that point in every page around it (its
    border, padding and scale counted), so a banner over a frame covers what is in it. The pointer is moved
    first and the press waits until the frame itself has seen it move: a frame just drawn isn't sent
    the pointer yet, and the press would land on the page around it. A frame that left or went to another
    page makes its numbers stale.
  - *Every guard holds inside.* Password, code and card fields are never read or typed; Enter and Space
    look for the focus through frames, and are refused when it is in one Ducter can't look into; a submit
    button in a form that holds a frame counts as paying when a frame on the page asks for a card;
    fills: `autofill.md`; the person's turn blinds frames too; nothing new crosses a worker's relay.
  - *"Are you human" checks* (`humanCheck`: known services, or a `captcha` path) are never read or
    pressed: the read says it is the person's own step. On a server that step is offered in their own
    Chrome first (D1235, `where.md` §22): these checks often refuse a server's browser
    whoever presses them.
  - *Ducter's mark.* A script checks a random mark before it runs, since a world's number can come to
    name another world once its document has gone.
- **Several steps in one call (D1186, `browser_do`):** at most 8 of click, type, select, press,
  scroll and wait_for (words on the page, up to 10 s), each through the same function, with the same
  checks, as its single tool. It stops at the first step that fails or is refused, and once a step
  opens a page or a tab, a dialog or a download; the answer says what each step did, how many were not done, and what
  is on screen. It never takes a script.
- **How well it does** is measured by `packages/core/eval/browser` (15 tasks on made-up pages, a cheap
  model, scored by what the pages' server got): research/330. Run it for any change to these tools.
- **Runner (`browser.ts`):** on Linux (or `DUCTER_BROWSER_DRIVER=ducter`) a browser place's
  sidecar is the `ducter` driver: no stdio MCP, `ducterBrowserBrief`, the clean per-harness
  setup as for other browser places, no Codex Computer Use rules. Not ready: the task can't
  open, with the words to fix it.
- **Live view (`live.ts`):** `live_open {decisionId}` from a pending sign-in card →
  `setLive(profile)` (blind) → a second CDP session on the task's tab →
  `Emulation.setDeviceMetricsOverride` at the viewer's size and ratio (≤ 2) →
  `Page.startScreencast` JPEG q60. CDP frames are acked at once; the client gets the newest
  one only after acking the last (3 s timeout), at most 8 a second. `live_input` maps fractions
  to CSS pixels (`Input.dispatchMouseEvent`, `mouseWheel`, `insertText`, key events), only from
  the socket that opened the view; a second window takes it over. `live_close done` → blind off,
  the site remembered in `<profile>.sites.json`, the card resolved with Go (the forward says the
  user signed in themselves). A dropped socket closes its views. Nothing is logged.
- **Sites (`sites.ts`):** the remembered sites with their cookie counts (`Storage.getCookies`),
  sign-out by `Network.deleteCookies` + `Storage.clearDataForOrigin`, clear all by
  `Storage.clearCookies`.
- **Exit (D840, issue #433):** how this computer's browser leaves it, on its card under 上网 —
  直接 / Direct (the default) or 走代理 / Through a proxy for all sites (`--proxy-server`) or only
  the listed domains (`--proxy-pac-url=data:application/x-ns-proxy-autoconfig;base64,…`, never a
  `file://` PAC: Chrome 157 ignores it), plus `--force-webrtc-ip-handling-policy=
  disable_non_proxied_udp` whenever a proxy is set. The setting is that computer's own
  (`<dataDir>/browser-exit.json`, 0600, atomic, like abilities.json): the home's host reads its own
  (`host.ts`), a worker's own Ducter reads its own in `chromeLaunch` and the home only carries the
  request and the hello's copy back — the home's `DUCTER_CHROME_FLAGS` and Exit never travel down
  (issue #433's `127.0.0.1` bug). A change applies at the next start; while the browser runs the
  card says 下次打开时生效. A proxy password is never in the file, the flags or a log: it lives in
  Passwords & cards (the saved vault's `kind: "proxy"`, under the proxy's `host:port`) and is
  handed only to the computer that runs Chrome, at launch — the home's launch reads it, a worker's
  `chromeLaunch` call carries it once — and answered over CDP (`proxy-auth.ts`):
  `Fetch.enable({handleAuthRequests: true})` only then, every `Fetch.requestPaused` continued, and
  `Fetch.authRequired` answered with `continueWithAuth` only for `authChallenge.source === "Proxy"`
  (a page's own challenge gets `Default`, never the proxy's password; 20 answers at most). A
  socks5 proxy with a user name or password is refused with words that say why (Chrome can't send
  it); so is a password written in the address, an empty list, or more than 50 sites. The Mac's
  own browser (cua-driver starts it, no flags) is later; the person's own Chrome is untouched.
- **Which browser, and the check (D154, `check.ts`):** `host.about(profile)` is
  `{device, name, version, profile}`: the machine as Devices names it, "Chrome for Testing"
  (Ducter's install), "Chrome" (`DUCTER_CHROME`) or "system Chrome", the version CDP's
  `Browser.getVersion` answered at start (else `installed.json`'s). `browser_open`'s result
  starts with it ("Browser: Ducter's own browser on hel (Chrome for Testing 157.0.8103.38,
  profile "ducter"), headless on that machine; not the user's own Chrome"), so a task and the
  partner can say which browser they used. `checkBrowser` starts the persona's profile, opens
  `https://example.com/` in a tab of its own, reads the title, closes the tab, and quits the
  browser when it started it and nothing else holds it; `{ok, reason?, message?, browser, url,
  title, ms}`. Three doors: `browser_check` on the client socket (`ducter browser check
  [--json]`), the partner's `browser_check` tool (registered on Linux or with
  `DUCTER_BROWSER_DRIVER=ducter`; the persona's rule 16 prefers it to a task), and
  **试一下 / Try it** on the 上网 block: `live_open {try: true}` → `live.tryIt`, the same live
  view on example.com in a tab of its own (decisionId `"try"`, no card), blind while open like
  any view, its tab closed with it, nothing answered or remembered. The open frame carries
  `browser` for the view's top line.
- **A view that can't open says so (D172).** Any failure on the way (no browser here, Chrome not
  starting, a tab that can't be attached) answers with `live {state: closed, reason: failed,
  message}` for that decision, never only a generic `error`, and a tab that can't be attached
  never leaves the profile blind. The clients name the computer from the moment they open (the
  home's name until the open frame says which browser), and with no page 40 s after asking say
  **{device} 上的浏览器 40 秒都没有回应，页面没打开。可以再试一次。** with **再试一次**. The Mac's view
  is drawn under the window's own bar (`chrome`, the traffic lights' room kept). Found on 0.0.7:
  the Mac app's frame decoder (`protocol.DecodeServerFrame`) had never listed `live`,
  `live_frame`, `browser_sites`, `browser_check`, `first_screen`, `folder_changes`, `close_result`
  (and, from D166, `connection_reads`), so the Mac app dropped every one of them: 试一下 sat at
  正在打开 example.com…… with "这是  上的浏览器" forever while the phone worked.
  `TestEveryServerFrameDecodes` now reads the core's `ServerFrame` union and fails on any type the
  app would drop; an empty placeholder in drawn copy fails the view tests on both clients
  (`views/main_test.go`, `apps/web/test/guard.ts`).
- **Watching and turns (D190, `live.ts`, `notes.ts`):** `live_open {decisionId: "watch",
  taskId}` attaches a view to the task's current tab without blinding anything or resizing the
  page (`Page.startScreencast` with `maxWidth/Height` from the viewer's page area, so CDP
  downscales); a view follows the task to a new tab on its next step. The browser tools call
  `notes.note(taskId, {kind, host?, label?, key?, x?, y?})` on each step (the element's label from
  `locateExpression`, never a value; keys redacted); watchers get `live_doing`. Whose turn it is is
  per profile (`turns`): `live_turn {mine: true}` sets it to that view (the profile blind,
  `Emulation.setDeviceMetricsOverride` at the viewer's size) and every view on the profile gets
  `live_turn {turn, here}`; input is applied only from the view holding the turn (`go` validated
  with `pageUrl`). Handing back (`mine: false`, close, socket drop) clears the override, unblinds,
  remembers sites whose cookie count grew, and `tell`s (the runner's `send`) the task whose tab it
  was when it tried a tool meanwhile or the URL changed, and any other task that tried ("yours
  again"); finished tasks are not told. Each ack's round trip feeds an average (½ weight): above
  0.7 s the view steps down `TIERS` (q70/55/45 at ¾/35 at ½), below 0.22 s for 20 frames it steps
  up, restarting the screencast. `live_pause` stops the screencast; a still page gets one
  `Page.captureScreenshot` 0.5 s after a (re)start when no frame came. `live.stats(id)` reports
  frames, bytes, ack round trip, capture-to-send lag and quality. `TaskCard.browsing` comes from
  `DucterBrowser.decorate` (the task is attached to a host). The web client measures its page area
  with a ResizeObserver and sends `resize`; on a new socket it reopens the view on screen.
  Autofill's `browser_fill` (D191) refuses in the user's turn like every browser tool.
- **Not built:** Xvfb for sites that refuse headless; session probes, per-site rate limits
  (private research, 2026-11-08 §3). Filling saved sign-ins, cards and details is Autofill (D191, `autofill.md`).

### The Ducter browser's identity (D62)

The problem: the Ducter browser is a second, identical Google Chrome (same Dock icon, same
window chrome), so a user cannot tell it from their own. It uses Ducter's own
DevTools side channel (browser-level chores only, never page content). It is built and on
by default in the slice, so it can be reviewed live:

- **Dock tile:** the clay avatar (`ducter_working`) replaces the Chrome icon on the second
  Dock tile (`Browser.setDockTile`).
- **Parked window:** about 60% of the screen, bottom-right of the available area, behind the
  user's work (`Browser.setWindowBounds`).
- **Status line:** "在 Ducter 的浏览器里看 github.com / Looking at github.com in Ducter's
  browser", with a **Show** action that brings the window forward.

Alternatives considered: minimise the window (hides the agent, and screenshots of a
minimised window may fail), or a Chrome theme colour (needs edits to the profile's
Preferences).

## Connections: the user's OpenConnector or other MCP servers (D96, `connectors.md`)

- **Where they live.** In the control plane on the main (`packages/core/src/connections.ts`).
  - Ducter is an MCP client to the user's OpenConnector (OOMOL Hosted or self-hosted) or to
    any other MCP server.
  - Provider OAuth is OpenConnector's job.
- **The token.** It lives in `<dataDir>/connection-tokens.json` (0600). It never appears in
  harness config, env or args, the Log, or a client frame.
  - The rule for every secret (D102): a 0600 file in the data folder, read by the code that
    uses it. Harness keys are in `keys.env`; the token is in its own file, for the broker only.
- **The gate.** Read vs write comes from the server's own metadata, and unknown counts as a
  write.
  - Reads run and are logged as `connection_call`.
  - A write is a partner-made Go card and runs once after Go.
  - A staged write's Log line keeps a ≤200-character `summary`; the full result
    (`forModel(payloadOf(...))`, clipped at `RESULT_MAX`) is in memory, keyed by decision id and
    the staging partner, for that partner's waking turn only, delivered once and dropped after
    fifteen minutes. A restart loses it, and the wake says the summary (D701, #292).
  - Tasks read only what the partner shared (`connection_share`), never write, and see the
    tools only while a connection exists.

## Credentials and logged-in profiles (D48, private research, 2026-11-08)

The model follows the Muse pattern: the *session* (a persistent profile) is kept separate from
the *secret*. The model never sees passwords, card numbers or one-time codes.

- **Encryption:** the profile root (`CUA_DRIVER_BROWSER_PROFILE_ROOT`) lives on an encrypted
  volume per persona per device. Chromium on Linux encrypts cookies with a fixed key, so the
  volume must do the encryption.
- **Secrets: Autofill (D191, `autofill.md`).** One encrypted store per persona on the home (the
  key in the Mac's keychain or a 0600 key file), filled by reference into Ducter's browser; a
  Pay card before every payment, an OK the first time a sign-in or private detail is used on a
  site; the security code never stored.
- **2FA, 3-D Secure, passkeys:** the owner's, live, in the D151 live view; no TOTP stored.
- **Login health:** checked per site, with re-login prompts. A "Logged-in sites" view per
  profile lets the user sign out of any site.
- **Per-site policy:** draft-first for posting, rate limits with jitter, and a stop after two
  consecutive write errors. A Grok-bot user's X account was frozen after its scheduled retries.
- **Audit:** every fill, every Go and every OK is a line of Autofill's **使用记录 / Where it
  was used** (D191); every write goes through its Go card.
- **Open:** whether the encrypted volume survives a gVisor sandbox restart; filling through
  cua-driver (only Ducter's own browser fills today).

### Files brought between computers (D1021)

A task on one of the person's computers that needs files on another (a skill folder, a hand-over
note, a git bundle) gets a copy on their one Go: **拿文件 / Bring files**. Built 2026-12-14
(`packages/protocol/src/bring-files.ts`, `packages/runner/src/bring-files.ts`,
`packages/core/src/bring-files.ts`).

- **Who judges (principle 21).** The model says which files and where (`bring_files {from,
  paths[], why}`); code checks that `from` is the home or a paired worker other than the task's own,
  that it is connected and new enough, that each path is there and within the limits (50 MB a file
  or packed folder, 5,000 files a folder, 100 MB and 10 paths an ask), and that none is on the
  never-list (`BRING_NEVER`, `BRING_NEVER_NAMES`: keys, sign-ins, the agents' and Ducter's own
  folders, a whole home or disk; a task's own evidence and scratch may go, D1175). Inside a folder those files are left out and links not followed.
- **The card** is made only by code: no default, no countdown, no stand-in (`plainShape` false),
  never answered by words or a thread reply (`threadFloor`), and `decide(go)` refuses it from any
  path but `bring.answer`. A chat app may show its buttons (a copy changes nothing).
- **One Go is for the files (D1175).** The card closes at the tap. What was let go is a record on the
  receiving task's stream (`bring`: coming, here, stopped, with what is here already), tried again every
  20 s for up to 48 hours, over a drop, a sleep or a restart of the home; the task hears once, when all
  of it is there. Asked for again, files the person let go to the byte come with no card.
  **以后这类直接做 / Always do this** keeps `bring_files` for that computer (standing.ts); a task that
  started from someone else's words asks each time.
- **From task to task (D1175).** `pass_on {to, note, paths[]}` gives a note and files straight to another
  task: one of the same project or with the same pull request on record, or one the partner or the person named to it
  (or it to that one). One that finished its round is woken in its own session (D1181); one set aside, dropped or
  failed is out of reach. A refusal says which it is.
  On the same computer, or with words alone, it goes at once; files to another computer go the way above.
  It arrives fenced as that task's words, which change nothing the person asked or allowed. A hand-over is a
  `bring` record first and owed until it is sent, over a restart too, each pair's in the order they were handed over (D1225). It is looked at when it goes: a
  receiver that is over (failed too) gets nothing and the sender hears that once; one the person stopped gets it when they go on with it; files that
  go by a standing permission go only while that stands, the words without them. Past a dozen with nothing made in between they
  are gathered and go each half hour at most (`self-repair.md`); each `bring` record keeps what the sender had to show (`made`: its files, its newest commit), so a restart knows what is new, and the sender is told so; never from a task that started from someone else's words.
- **How it moves.** Every computer answers `files_look` (what each path is) and `files_pack` (one
  item's bytes: the file, or the system's tar of the folder); the home calls its own. On Go the home
  keeps each in the media store as a sent file (D259) and sends the task one message with them,
  which writes them on the task's computer under `media-in/files/<id12>/` and names their paths.
  Nothing on either computer is changed. Not now tells the task to go on without them.
- **The brief** says files on another computer come only this way: never ssh, never a network copy
  of the task's own, never a path, shared folder or host key asked of the person.

### Keys copied between computers (D539, `autofill.md` §9)

A key the person already has on one of their computers (a variable in their shell there, or
Ducter's own `keys.env` there) goes to another of their computers for Ducter's tasks there, on
one Go: **复制密钥 / Copy a key**. Built 2026-11-24 (`packages/protocol/src/key-shelf.ts`,
`key-seal.ts`, `packages/core/src/key-copy.ts`).

**Who judges (principle 21).** The model says which variable a piece of work needs and where it
is: the partner's `key_copy {env, from, to[]}`, or a task's `ask_for_key`, for which Ducter itself
asks the person's other connected computers whether they have that name. Code checks the rest:
the name is a key variable (D233's rule), every computer is the home or a worker paired with it,
`from` really has it (`keys_has`, a yes or no), and only the person's own tap on the card copies.
The card has no default, no countdown, no standing permission (`plainAsk` false), no chat-app
button (`cardPolicy` "never"), is never answered by a message, and `decisions.decide(go)` refuses
it from any path but the copy itself. Nothing a task or a page says can start a copy: the card is
made only by Ducter's code from a tool call, and the value is only ever moved by the Go.

**How it moves.** Every computer has the same ops (worker-host `extraOps`, the home calls its own):

1. `keys_offer` on each target: a fresh X25519 pair for this one copy. The public half goes to
   the home; the private half stays in that process's memory, two minutes at most, used once.
2. `keys_seal` on the source: it reads the value there (its process environment, its
   `keys.env`, else the person's login shell printing that one variable between markers:
   `$SHELL -ilc`, the name checked first) and seals it to the offer: an ephemeral X25519 of its
   own, HKDF-SHA256, AES-256-GCM, with `<copy id>:<variable>` as associated data. Only the box
   leaves.
3. `keys_take` on the target: opens the box with the offer and keeps the value in its shelf.

The home carries the box between the two worker links (or is itself one end); it never holds the
value in clear, in memory or on disk. The seal is end to end between the two Ducter processes,
so it holds over any way a worker reaches the home, a sealed one (TLS, Tailscale) or a plain
socket on a LAN.

**Where the value lives.**

| Where | What |
|---|---|
| the source computer | where it always was (the person's shell or `keys.env`); read once per copy |
| on the wire | the sealed box only, inside the worker link's frames |
| the home | nothing (only ciphertext, in memory, for the seconds a copy takes) |
| the target's shelf | `<dataDir>/kept-keys/keys.enc`, AES-256-GCM, 0600; its lock apart from it: the login keychain on a Mac (service **Ducter Keys**), a 0600 key file on Linux (`protocol/src/lock-key.ts`, the Autofill lock's code) |
| a task on the target | its session's environment, set there at start from the shelf by name (`SessionSpec.keyRefs`; the home sends only names), and for a session already running a 0600 file (`<dataDir>/task-keys/<task>.kept.env`) it sources inside one command; both go when the task ends |
| the person's shell profile | never touched, unless they ask a task to put it there |

**What is logged.** One `key_copy` event per Go (stream `keys`): the variable, its name, from
which computer to which, what didn't go and why, `by: "go"`; one per removal (`removed`, `by:
"user"`). Never a value. The home's Log scrub takes every value kept on the home out of every
event (D233's scrub); a worker replaces every value kept there with `••••••` in a task's events
before they go up, so a command that prints it shows dots on every screen and in every model
call Ducter makes.

**Threat model.**

- *Protected:* the Log, the snapshot, every client frame, chat apps, push, the partner's and the
  judge's model calls, the home's disk and memory, a backup of any data folder alone (the lock is
  apart), an eavesdropper on an unsealed worker link, a replayed or altered box (one-use offer,
  bound associated data, GCM), a task or a page that asks for a copy (only the person's Go copies),
  a copy to a computer that isn't the person's (only paired ones).
- *Not protected, said plainly:* the task's own agent sees what its commands print and keeps it in
  its own transcript (the D233 limit); anyone who can read the target's user files on Linux has
  the shelf and its key file (a keychain on a Mac); a home compromised *at the time of a copy*
  could hand a target's offer of its own and read that one copy (the home is the person's own
  control plane; an attacker there already drives everything); a worker taken over can read what
  its own shelf keeps.
- *Revoking:* Settings, the computer's card, **Ducter 存着的密钥 / Keys Ducter keeps**, 删掉 /
  Remove (asked once): the shelf forgets it and every task file there drops it at once. The key
  itself is the person's: rotating it is theirs, at its issuer.

**Older workers** answer `unknown op`: the tool says that computer runs an older Ducter that
can't keep copied keys yet; the list on its card says to update it.
