// D135: the harness facts registry and the small-window settings built on it.
import { expect, test } from "bun:test";
import { agentShown, taskAgentError, COMPACTS, HARNESSES, HARNESS_IDS, HARNESS_KEYS, PARTNER_NAMED_HARNESS_IDS, directOnly, directOnlyWhy } from "../src/harnesses.ts";
import { CACHE_TTL_FALLBACK_MS, cachePrice, cacheTtlMs,claudeCompactPct, harnessAsksOneHour, HARNESS_FACTS, modelForWindow, parseTokens, resolveWindows, saveBeforeAt, versionStanding, WINDOW_DEFAULTS, windowKnobs } from "../src/harness-facts.ts";

test("D762: the person's words in a seed and the trimmed window are settings", () => {
  expect(resolveWindows(undefined, {}).windows.partner).toMatchObject({ yourWords: 16_000, trimReplies: false });
  expect(resolveWindows({ partner: { yourWords: 8_000, trimReplies: true } }).windows.partner).toMatchObject({ yourWords: 8_000, trimReplies: true });
  expect(resolveWindows(undefined, { DUCTER_PARTNER_YOUR_WORDS: "24k", DUCTER_PARTNER_TRIM_REPLIES: "1" }).windows.partner).toMatchObject({ yourWords: 24_000, trimReplies: true });
  // 0 or off turns the block off; D733's DUCTER_YOUR_WORDS=off still does.
  expect(resolveWindows(undefined, { DUCTER_PARTNER_YOUR_WORDS: "0" }).windows.partner.yourWords).toBe(0);
  expect(resolveWindows({ partner: { yourWords: 0 } }).windows.partner.yourWords).toBe(0);
  expect(resolveWindows(undefined, { DUCTER_YOUR_WORDS: "off" }).windows.partner.yourWords).toBe(0);
  // Out of range is named and not used.
  const bad = resolveWindows({ partner: { yourWords: 500_000 } });
  expect(bad.windows.partner.yourWords).toBe(16_000);
  expect(bad.problems).toHaveLength(1);
  // The env wins over the file either way.
  expect(resolveWindows({ partner: { trimReplies: true } }, { DUCTER_PARTNER_TRIM_REPLIES: "0" }).windows.partner.trimReplies).toBe(false);
});

test("every harness has facts, each with evidence", () => {
  for (const h of HARNESS_IDS) {
    const f = HARNESS_FACTS[h];
    expect(f.harness).toBe(h);
    for (const k of ["models", "windowKnob", "compactAtKnob", "defaultCompactAt", "preCompactHook", "compactionEvents", "contextReport", "toolSearch", "resume", "browser"] as const) {
      expect(["VERIFIED", "DOCUMENTED", "INFERRED"]).toContain(f[k].evidence.kind);
    }
  }
});

test("Claude Code's compaction point: the percentage lands the threshold on the asked number", () => {
  // threshold = min(floor((W - 20K) x pct/100), W - 33K) (2.1.319 binary)
  const pct = claudeCompactPct(200_000, 160_000)!;
  expect(Math.min(Math.floor(180_000 * (pct / 100)), 167_000)).toBe(160_000);
  expect(claudeCompactPct(200_000, 200_000)).toBeUndefined(); // the default point (167K) is lower already
  expect(claudeCompactPct(200_000, 167_000)).toBeUndefined();
});

test("knobs per harness", () => {
  expect(windowKnobs("claude-code", { window: 200_000, compactAt: 160_000 }).env).toMatchObject({ CLAUDE_CODE_DISABLE_1M_CONTEXT: "1", CLAUDE_CODE_AUTO_COMPACT_WINDOW: "200000" });
  expect(windowKnobs("claude-code", { window: 50_000, compactAt: 40_000 }).env.CLAUDE_CODE_AUTO_COMPACT_WINDOW).toBe("100000"); // clamped to its range
  expect(windowKnobs("claude-code", { window: 500_000, compactAt: 400_000 }).env.CLAUDE_CODE_DISABLE_1M_CONTEXT).toBeUndefined();
  expect(windowKnobs("codex", { window: 200_000, compactAt: 160_000 }).args).toEqual(["-c", "model_context_window=200000", "-c", "model_auto_compact_token_limit=160000"]);
  expect(windowKnobs("pi", { window: 200_000, compactAt: 160_000 }).unbounded).toBe(true);
  // D177: DeepSeek Harness compacts at a fraction of the model's 1M window, with a retention below
  // that point (its default 16% at or above it rejects the plugin at load, research/50 §3).
  const ds = windowKnobs("deepseek-harness", { window: 200_000, compactAt: 200_000 }, "deepseek-official/deepseek-flash");
  expect(ds.unbounded).toBeUndefined();
  const row = ds.profile![0] as { id: string; config: { thresholdRatio: number; retainTokens: number } };
  expect(row.id).toBe("compaction-basic");
  expect(Math.floor(1_048_576 * row.config.thresholdRatio)).toBe(200_000);
  expect(row.config.retainTokens).toBeLessThan(200_000);
  expect(row.config.thresholdRatio).toBeGreaterThan(row.config.retainTokens / 1_048_576);
});

test("model ids: aliases as concrete ids, never a 1M variant on a standard window", () => {
  expect(modelForWindow("claude-code", "opus", 200_000)).toBe("claude-opus-5-5");
  expect(modelForWindow("claude-code", "sonnet[1m]", 200_000)).toBe("claude-sonnet-5-5");
  expect(modelForWindow("claude-code", "opus[1m]", 1_000_000)).toBe("claude-opus-5-5[1m]");
  expect(modelForWindow("claude-code", undefined, 200_000)).toBeUndefined();
  expect(modelForWindow("codex", "gpt-6.1-sol", 200_000)).toBe("gpt-6.1-sol");
});

test("settings: defaults, env over the file, out-of-range values named and not used", () => {
  expect(resolveWindows(undefined, {})).toEqual({ windows: { ...WINDOW_DEFAULTS, partner: { ...WINDOW_DEFAULTS.partner, recutAuto: true } }, problems: [] });
  expect(WINDOW_DEFAULTS).toEqual({ partner: { window: 200_000, recutAt: 120_000, compactAt: 200_000, yourWords: 16_000, trimReplies: false }, tasks: { window: 200_000, compactAt: 160_000 } });
  const r = resolveWindows({ tasks: { window: 300_000 } }, { DUCTER_TASK_COMPACT_AT: "200k", DUCTER_PARTNER_RECUT_AT: "100000" });
  expect(r.windows.tasks).toEqual({ window: 300_000, compactAt: 200_000 });
  expect(r.windows.partner).toMatchObject({ recutAt: 100_000 });
  expect(r.windows.partner.recutAuto).toBeUndefined();
  expect(resolveWindows({ tasks: { window: 300_000 } }).windows.tasks.compactAt).toBe(240_000); // 80% when unset
  const bad = resolveWindows({ partner: { window: 2_000_000, recutAt: 5 }, tasks: { compactAt: 250_000 } }, { DUCTER_TASK_WINDOW: "abc" });
  expect(bad.windows).toEqual({ ...WINDOW_DEFAULTS, partner: { ...WINDOW_DEFAULTS.partner, recutAuto: true } }); // a number not used is not set (D1269)
  expect(bad.problems).toHaveLength(4);
  // The partner's cap can't sit at or below the re-cut.
  expect(resolveWindows({ partner: { recutAt: 150_000, compactAt: 140_000 } }).windows.partner.compactAt).toBe(200_000);
  expect(parseTokens("1m")).toBe(1_000_000);
  expect(parseTokens("-5")).toBeUndefined();
  expect(saveBeforeAt(160_000)).toBe(140_000);
});

test("D625/D637: Dim runs as a task agent, and the partner may name it", () => {
  expect(HARNESSES.dim).toMatchObject({ task: true, partner: false, command: "dima" });
  // D1299: Grok Build waits for the D175 eval its name in the partner's tools needs.
  expect([...PARTNER_NAMED_HARNESS_IDS]).toEqual(HARNESS_IDS.filter((h) => h !== "grok"));
  expect(PARTNER_NAMED_HARNESS_IDS).toContain("dim");
});

test("D600: Cursor, Devin CLI, Kimi Code and OpenCode are task agents with every fact checked", () => {
  expect(HARNESS_IDS.slice(-7)).toEqual(["cursor", "devin", "kimi", "opencode", "dim", "bub", "grok"]);
  for (const h of ["cursor", "devin", "kimi", "opencode", "bub", "grok"] as const) {
    expect(HARNESSES[h].task).toBe(true);
    expect(HARNESSES[h].partner).toBe(false);
    const f = HARNESS_FACTS[h];
    expect(f.harness).toBe(h);
    for (const k of ["version", "verified", "models", "windowKnob", "compactAtKnob", "defaultCompactAt", "preCompactHook", "compactionEvents", "contextReport", "toolSearch", "resume", "browser", "nativeCommands", "channels", "noTools", "readOnly", "noWeb", "webLook", "toolSchema", "root", "background"] as const) expect(f[k]).toBeTruthy();
  }
  // The reports' fields, pinned: no build silently changes what the runner sends.
  expect(HARNESSES.cursor).toMatchObject({ badge: "cu", command: "agent", images: true, steer: true, isolation: "native", systemPrompt: "none", taskInstructions: "first-turn", mcp: "http", login: "account", billing: "plan", cheapModel: "composer-2.5", signOut: true, noWebTasks: true });
  expect(HARNESSES.devin).toMatchObject({ badge: "dv", command: "devin", images: false, steer: false, isolation: "none", systemPrompt: "none", taskInstructions: "first-turn", mcp: "stdio-bridge", login: "account", billing: "plan", cheapModel: "swe-1-6-fast", noWebTasks: true });
  expect(HARNESSES.devin.signOut).toBeUndefined();
  expect(HARNESSES.kimi).toMatchObject({ badge: "km", command: "kimi", images: true, steer: false, isolation: "none", systemPrompt: "none", taskInstructions: "first-turn", mcp: "http", login: "account", billing: "plan", directOnly: true, noWebTasks: true, signOut: true });
  expect(HARNESSES.opencode).toMatchObject({ badge: "oc", command: "opencode", images: true, steer: true, draws: false, isolation: "none", systemPrompt: "replace", taskInstructions: "append", mcp: "http", login: "provider-keys", billing: "usage", pickOnly: true, directOnly: true, noWebTasks: true });
  // D600: Kimi and OpenCode, each with its own reason and source; Antigravity left them (D771).
  expect(HARNESS_IDS.filter((h) => directOnly(h))).toEqual(["kimi", "opencode"]);
  for (const h of ["kimi", "opencode"] as const) expect(directOnlyWhy(h)?.source).toMatch(/^https:\/\//);
  // D831 (design/auto.md §10): Kimi's line names the kind Auto in zh; its en stays as designed.
  expect(directOnlyWhy("kimi")?.zh).toContain("排进 Auto");
  expect(directOnlyWhy("kimi")?.zh).not.toContain("看守");
  // D600: Cursor's SDK key, Devin's one env key, Kimi's OAuth (no key), OpenCode's own key only.
  expect(HARNESS_KEYS.cursor).toEqual(["CURSOR_API_KEY"]);
  expect(HARNESS_KEYS.devin).toEqual(["WINDSURF_API_KEY"]);
  expect(HARNESS_KEYS.kimi).toEqual([]);
  expect(HARNESS_KEYS.opencode).toEqual(["OPENCODE_API_KEY"]);
  // Windows is not offered for Kimi (OAR verifies linux and darwin only).
  expect(versionStanding("kimi", "2.3.3")).toBe("verified");
  expect(versionStanding("kimi", "2.6.4")).toBe("newer");
  expect(versionStanding("opencode", "opencode 2.3.0")).toBe("verified");
  expect(versionStanding("opencode", "1.18.30")).toBe("older");
});

test("D1299: Grok Build is a task agent, Cursor through its SDK shows only where it already is", () => {
  expect(HARNESSES.grok).toMatchObject({ name: "Grok Build", command: "grok", partner: false, task: true, isolation: "none", mcp: "http", images: true, steer: true, signOut: true, noWebTasks: true });
  expect(HARNESS_KEYS.grok).toEqual(["XAI_API_KEY"]);
  expect(taskAgentError("grok", {})).toBeUndefined(); // the partner can still open a task on it
  expect(agentShown({ harness: "grok", installed: false })).toBe(true);
  expect(agentShown({ harness: "cursor", installed: false })).toBe(false);
  expect(agentShown({ harness: "cursor", installed: false, version: "1.4.1" })).toBe(true);
  expect(agentShown({ harness: "cursor", installed: true })).toBe(true);
});

test("D625: Dim's facts are read from OAR's community runtime: usage_update, no steer or task stop, opaque, volatile queue", () => {
  const f = HARNESS_FACTS.dim;
  expect(f.harness).toBe("dim");
  expect(f.version.command).toEqual(["dima", "--version"]);
  expect(f.version.pattern.exec("dimcode 0.1.0-alpha.29")?.[1]).toBe("0.1.0-alpha.29");
  expect(f.verified).toEqual({ from: "0.1.0-alpha.29", to: "0.1.0-alpha.29" });
  expect(f.models.value).toEqual({});
  expect(f.windowKnob.value.via).toBe("none");
  expect(f.contextReport.value).toContain("usage_update");
  expect(f.session?.value).toEqual({ steer: false, stopTask: false, queue: "volatile", attribution: "opaque" });
  expect(HARNESSES.dim.steer).toBe(f.session!.value.steer);
  expect(f.compactionEvents.value).toEqual({ started: false, ended: false });
  expect(f.effort?.value.levels).toEqual(["provider-default", "none", "low", "high", "max"]);
  expect(f.channels.value.npm).toBe("dimcode-alpha");
});

test("versions against the verified range", () => {
  expect(versionStanding("claude-code", "2.1.319 (Claude Code)")).toBe("verified");
  expect(versionStanding("claude-code", "2.1.322 (Claude Code)")).toBe("verified"); // re-verified live (D175 (2))
  expect(versionStanding("claude-code", "2.1.323 (Claude Code)")).toBe("newer");
  expect(versionStanding("pi", "1.5.1")).toBe("verified");
  expect(versionStanding("pi", "1.5.2")).toBe("newer");
  expect(versionStanding("codex", "codex-cli 0.160.0")).toBe("older");
  expect(versionStanding("codex", "garbage")).toBe("unknown");
  expect(versionStanding("deepseek-harness", "0.2.2-rc.1")).toBe("verified"); // run live (D177, research/50)
  expect(versionStanding("deepseek-harness", "1.0.0")).toBe("newer");
});

test("D677: the agents a /compact reaches are Claude Code (its own, research/92) and those with OAR's manual compaction fixed", () => {
  const fromFacts = HARNESS_IDS.filter((h) => h === "claude-code" || HARNESS_FACTS[h].nativeCommands.value.fixed.includes("compact"));
  expect([...COMPACTS].sort()).toEqual([...fromFacts].sort());
  expect(COMPACTS).not.toContain("antigravity"); // OAR: advertised but unverified
});

test("D733: cache TTL by harness and sign-in, with the 55-minute fallback", () => {
  expect(cacheTtlMs("claude-code", "apiKey")).toBe(5 * 60_000);
  expect(cacheTtlMs("claude-code", "apiKey", true)).toBe(60 * 60_000);
  expect(cacheTtlMs("claude-code", "subscription")).toBe(60 * 60_000);
  expect(cacheTtlMs("codex", "subscription")).toBe(Number.POSITIVE_INFINITY);
  expect(cacheTtlMs("pi", "subscription")).toBe(CACHE_TTL_FALLBACK_MS);
  expect(cacheTtlMs("claude-code", "unknown")).toBe(CACHE_TTL_FALLBACK_MS);
  expect(harnessAsksOneHour({ ENABLE_PROMPT_CACHING_1H: "1" })).toBe(true);
  expect(harnessAsksOneHour({ CLAUDE_CODE_PROMPT_CACHE_TTL: "1h" })).toBe(true);
  expect(harnessAsksOneHour({ ENABLE_PROMPT_CACHING_1H: "0", CLAUDE_CODE_PROMPT_CACHE_TTL: "5m" })).toBe(false);
  expect(HARNESS_FACTS["claude-code"].cacheTtl!.evidence.kind).toBe("DOCUMENTED");
  expect(HARNESS_FACTS.codex.cacheTtl!.evidence.kind).toBe("INFERRED");
});

test("D766: cache prices relative to base input, by sign-in and model; the plan rows are INFERRED", () => {
  expect(cachePrice("claude-code", "apiKey")).toEqual({ write: 1.25, read: 0.1 });
  expect(cachePrice("claude-code", "apiKey", "haiku", true)).toEqual({ write: 2, read: 0.1 });
  expect(cachePrice("claude-code", "subscription", "opus")).toEqual({ write: 2, read: 0.05 });
  expect(cachePrice("claude-code", "subscription", "claude-sonnet-5-5")).toEqual({ write: 2, read: 0.05 });
  expect(cachePrice("codex", "subscription", "gpt-6.2-astra")).toEqual({ write: 1, read: 0.1 });
  expect(cachePrice("codex", "subscription", "gpt-6.1-sol")).toEqual({ write: 1, read: 0.05 });
  expect(cachePrice("deepseek-harness", "apiKey", "deepseek-flash")).toEqual({ write: 1, read: 0.02 });
  expect(cachePrice("claude-code", "unknown")).toBeUndefined();
  expect(cachePrice("pi", "apiKey")).toBeUndefined();
  for (const h of ["claude-code", "codex"] as const) {
    expect(HARNESS_FACTS[h].cachePrice!.evidence.kind).toBe("DOCUMENTED");
    expect(HARNESS_FACTS[h].cachePricePlan!.evidence.kind).toBe("INFERRED");
  }
});
