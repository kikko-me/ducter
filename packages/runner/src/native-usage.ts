// D288 (research/94): the facts a native frame carries that OAR's events drop: the account's
// limits as a running session says them, Claude Code's own name for an error, and what one call's
// context held (Claude Code and pi; OAR says it at the turn's end alone). Pure: oar.ts taps
// each frame (Session.rawEvents) and hands what it read to the Normalizer before the frame's events.
// A compaction's sizes come on OAR's own event since 0.160.0 (D1255).
import type { HarnessEvent } from "@ducter/protocol/src/internal.ts";

/** What Ducter reads from a native frame that OAR's events leave out. */
export interface NativeUsage {
  /** D1224: Claude Code's own name for the error on its turn's last message. */
  error?: string;
  /** D1255: the whole context the model call behind this message was sent, in tokens. */
  context?: number;
  limits?: NonNullable<HarnessEvent["limits"]>;
}

type Win = NonNullable<HarnessEvent["limits"]>["windows"][number];

const posInt = (v: unknown): number | undefined => {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
};
const rec = (v: unknown): Record<string, any> | undefined => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, any>) : undefined);
const HOUR_MS = 3_600_000;
/** Claude Code's rate-limit kinds (its SDK's `rateLimitType`) as usage windows (OAR's labels for get_usage). */
const CLAUDE_LIMITS: Record<string, { label: string; durationMs: number }> = {
  five_hour: { label: "Current session", durationMs: 5 * HOUR_MS },
  seven_day: { label: "Current week (all models)", durationMs: 168 * HOUR_MS },
  seven_day_opus: { label: "Current week (Opus)", durationMs: 168 * HOUR_MS },
  seven_day_sonnet: { label: "Current week (Sonnet)", durationMs: 168 * HOUR_MS },
};

/** One model call's whole input: what came fresh, from the cache and into it. None on a message no model wrote. */
const sum = (...parts: unknown[]) => posInt(parts.reduce<number>((n, p) => n + (posInt(p) ?? 0), 0));

/**
 *  - Claude Code `assistant` (its main agent's), pi `message_end`: the message's own usage;
 *  - Claude Code `rate_limit_event`: `rate_limit_info.status` "rejected" (no paid overage taking
 *    over) with `resetsAt` (unix s) and `rateLimitType`: that limit refuses requests until then.
 *    Its `utilization` is not read: its scale is not documented;
 *  - Codex `account/rateLimits/updated`: a `rateLimits` bucket shaped as `account/rateLimits/read`
 *    answers it (usedPercent 0..100, windowDurationMins, resetsAt unix s).
 */
export function nativeUsage(type: string, native: unknown): NativeUsage | undefined {
  const n = rec(native);
  if (!n) return undefined;
  if (n.type === "assistant") {
    if (n.parent_tool_use_id) return undefined;
    const u = rec(rec(n.message)?.usage);
    const context = sum(u?.input_tokens, u?.cache_read_input_tokens, u?.cache_creation_input_tokens);
    return typeof n.error === "string" || context ? { ...(typeof n.error === "string" ? { error: n.error } : {}), ...(context ? { context } : {}) } : undefined;
  }
  if (n.type === "message_end") {
    const m = rec(n.message);
    const u = m?.role === "assistant" ? rec(m.usage) : undefined;
    const context = sum(u?.input, u?.cacheRead, u?.cacheWrite);
    return context ? { context } : undefined;
  }
  if (n.type === "rate_limit_event" || type === "rate_limit_event") {
    const i = rec(n.rate_limit_info);
    if (!i) return undefined;
    if (i.status !== "rejected" || i.overageStatus === "allowed" || i.overageStatus === "allowed_warning") return { limits: { windows: [], limited: false } };
    const kind = typeof i.rateLimitType === "string" ? i.rateLimitType : undefined;
    const known = kind ? CLAUDE_LIMITS[kind] : undefined;
    const at = posInt(i.resetsAt);
    const windows: Win[] = known ? [{ id: kind, label: known.label, used: 1, ...(at ? { resetsAt: new Date(at * 1000).toISOString() } : {}), durationMs: known.durationMs }] : [];
    return { limits: { windows, limited: true } };
  }
  if (n.method === "account/rateLimits/updated" || type === "account/rateLimits/updated") {
    const p = rec(n.params) ?? n;
    return codexLimits(rec(p.rateLimits));
  }
  return undefined;
}

/** One Codex rate-limit bucket (its primary and secondary windows) as usage windows. */
export function codexLimits(bucket: Record<string, any> | undefined): NativeUsage | undefined {
  if (!bucket) return undefined;
  const id = typeof bucket.limitId === "string" && bucket.limitId ? bucket.limitId : "codex";
  const name = typeof bucket.limitName === "string" && bucket.limitName ? bucket.limitName : id === "codex" ? "Codex" : id;
  const windows: Win[] = [];
  let limited = bucket.rateLimitReachedType != null;
  for (const k of ["primary", "secondary"] as const) {
    const w = rec(bucket[k]);
    const pct = typeof w?.usedPercent === "number" ? w.usedPercent : undefined;
    if (pct === undefined || pct < 0 || pct > 100) continue;
    const mins = posInt(w!.windowDurationMins);
    const at = posInt(w!.resetsAt);
    windows.push({ id: `${id}:${k}`, label: name, used: Math.round(pct * 100) / 10_000, ...(at ? { resetsAt: new Date(at * 1000).toISOString() } : {}), ...(mins ? { durationMs: mins * 60_000 } : {}) });
    if (pct >= 100) limited = true;
  }
  if (!windows.length) return undefined;
  const plan = typeof bucket.planType === "string" && bucket.planType ? bucket.planType : undefined;
  return { limits: { windows, limited, ...(plan ? { plan } : {}) } };
}
