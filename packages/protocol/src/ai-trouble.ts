// D1224 (#980): why an AI couldn't answer, as facts a person can act on. A failed turn carries
// the provider's HTTP status and its error type; this reads them into one of a few kinds, so the
// partner says what is wrong and the one thing to do, with the provider's own short reason a tap away.
//
// Only structure is read: the error's own type or code, the failure class OAR gives, then the status.
// The provider's sentence is shown, never matched. pi writes a provider's error as
// `401: {"message":…,"type":…}` (OpenAI-shaped APIs, pi 1.5.1 to 1.12.0, run live) or
// `401 {"error":{…}}` (Anthropic's); OAR (0.161.0) reads only the second, so the first arrives here
// as "unknown" with its status still in the reason.
import { redact } from "./redact.ts";
import { KEY_PROVIDER_INFO, type KeyProvider } from "./api-keys.ts";
import { HARNESS_FACTS } from "./harness-facts.ts";

/**
 * auth: the key or sign-in isn't accepted; balance: the account has no money left; model: that
 * model isn't offered (any more, or to this account); refused: it answered no for a reason of its
 * own (403); unreachable: no connection; silent: it took the question and no answer came in time;
 * slow: the computer was too slow to start the agent (D1247), and nothing was asked of any AI.
 */
export type AiTroubleKind = "auth" | "balance" | "model" | "refused" | "unreachable" | "silent" | "slow";

export interface AiTrouble {
  kind: AiTroubleKind;
  /** Whose key it is (pi on a pasted key); absent: the agent's own sign-in. */
  provider?: KeyProvider;
  /** The model asked for, as the provider names it (kind "model" says it). */
  model?: string;
  status?: number;
  /** The provider's own short words, with nothing secret in them. */
  detail?: string;
  /** Kind "silent": how long was waited. */
  minutes?: number;
  /** The model Ducter moved to by itself (kind "model"): said, and nothing left to do. */
  next?: string;
}

/** What a failed turn says about itself: OAR's class, status and reason, or an open that was refused. */
export interface FailedTurn {
  failure?: string;
  status?: number;
  reason?: string;
  /** The agent's own name for it, when it gives one beside its sentence (Claude Code's `error` category). */
  type?: string;
}

/** Error types and codes that say more than their status does (Kimi answers an empty account with a 429). Gemini's are its status and its details' reason. */
const TYPES: Record<string, AiTroubleKind | "busy"> = {
  invalid_authentication_error: "auth",
  incorrect_api_key_error: "auth",
  invalid_api_key: "auth",
  authentication_error: "auth",
  API_KEY_INVALID: "auth",
  UNAUTHENTICATED: "auth",
  exceeded_current_quota_error: "balance",
  insufficient_quota: "balance",
  billing_error: "balance",
  credit_balance_exhausted: "balance",
  resource_not_found_error: "model",
  model_not_found: "model",
  not_found_error: "model",
  NOT_FOUND: "model",
  PERMISSION_DENIED: "refused",
  INVALID_ARGUMENT: "refused",
  engine_overloaded_error: "busy",
  rate_limit_reached_error: "busy",
  rate_limit_exceeded: "busy",
  rate_limit_error: "busy",
  overloaded_error: "busy",
  server_error: "busy",
  server_unavailable: "busy",
  RESOURCE_EXHAUSTED: "busy",
  UNAVAILABLE: "busy",
};
/** OAR's own classes, when it had the status or the type; `silent` is Ducter's (the partner's turn that heard nothing at all), and so is `slow` (a start that ran out of time). */
const CLASSES: Record<string, AiTroubleKind | "busy"> = { auth: "auth", billing: "balance", model_unavailable: "model", rate_limited: "busy", overloaded: "busy", provider: "busy", silent: "silent", slow: "slow" };
/** The status alone, last. A 404 counts only in a provider's own error: a proxy or a wrong address answers it too. */
const STATUS: Record<number, AiTroubleKind | "busy"> = { 401: "auth", 402: "balance", 403: "refused", 404: "model", 429: "busy", 500: "busy", 502: "busy", 503: "busy", 504: "busy", 529: "busy" };
/** No status, because nothing answered: the OpenAI SDK's own fixed head (its APIConnectionError) or a system error code. */
const NO_CONNECTION = /^(?:API Error: )?Connection error\.|\b(?:ENOTFOUND|ECONNREFUSED|ECONNRESET|ENETUNREACH|EHOSTUNREACH|ETIMEDOUT|EAI_AGAIN)\b/;

/** The same SDK's fixed head when the wait for an answer ran out (APIConnectionTimeoutError; pi after 5 minutes). */
const TIMED_OUT = /^Request timed out\./;

const DETAIL_MAX = 240;
/** The rest of a sentence after a word that names a key: up to a full stop that ends one (a dot inside a key doesn't). */
const AFTER_KEY = /(keys?|tokens?|bearer|credentials?|secrets?|passwords?|authorization|密钥|令牌|密码|凭据|凭证)(?![a-z])(?:(?![.!?](?:\s|$)|[。！？]).)+/gi;
/** One word, or words joined as names are ("quota-exceeded", "platform.example.test/billing"): not a value. */
const PLAIN = /^[A-Za-z]?[a-z]{0,18}(?:['’_./-][A-Za-z]?[a-z]{0,18})*$/;
const secretLike = (r: string) => {
  const v = r.replace(/^[("'<[]+|[)"'>\].,;:!?]+$/g, "");
  return /\d/.test(v) || (v.length >= 12 && !PLAIN.test(v));
};
/** The models Ducter names itself, without their provider. */
const MODELS = new Set([...Object.values(HARNESS_FACTS).flatMap((f) => Object.keys(f.models.value)), ...Object.values(KEY_PROVIDER_INFO).flatMap((i) => [i.pi?.model ?? "", ...(i.pi?.then ?? []), ...(i.pi?.was ?? [])])].map((m) => m.split("/").at(-1)!));
/** A run that mixes letters and digits and is no key: a day (and hour), or a model Ducter knows or asked for. */
const kept = (r: string, model?: string) => /^\d{4}-\d\d-\d\d(?:T\d\d)?$/.test(r) || MODELS.has(r) || r === model?.split("/").at(-1) || r === model;
/**
 * What a provider said, for the person and the Log. Less is shown rather than every key's shape known: an
 * address is only its host, and an email, any run of 12 or more that mixes letters and digits, and what looks
 * like a value after "key", "token" or "bearer" in its sentence are left out. Plain words, a day and time, and
 * a model Ducter knows stay. Nothing readable left: undefined.
 */
function shown(s: unknown, model?: string): string | undefined {
  if (typeof s !== "string") return undefined;
  const t = redact(s.replace(/[\u200b-\u200d\u2060\ufeff]/g, "").replace(/\s+/g, " "))
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/(\S+)/gi, (_u, rest: string) => /(?:^|@)((?:[\w-]+\.)+[\w-]+|localhost)(?::\d+)?$/i.exec(rest.split(/[/?#]/)[0]!)?.[1] ?? "…")
    .replace(/\b(bearer)\s+(?!tokens?\b)\S+/gi, "$1 …")
    .replace(AFTER_KEY, (all, word: string) => word + all.slice(word.length).replace(/=\S+/g, "=…").replace(/[!-~]{4,}/g, (r) => (secretLike(r) ? "…" : r)))
    .replace(/\S+@\S+/g, "…")
    .replace(/[a-z]{20,}/gi, "…")
    .replace(/[\w+/=~*\u2022-]{12,}/g, (r) => (/[a-z]/i.test(r) && /\d/.test(r) && !kept(r, model) ? "…" : r))
    .trim();
  if (!/\p{Script=Han}{4}|[a-z]{2,}\W+[a-z]{2,}/iu.test(t)) return undefined;
  return t.length > DETAIL_MAX ? `${t.slice(0, DETAIL_MAX - 1)}…` : t;
}
/** A status in words, when the provider's own can't be shown. */
const STATUS_WORDS: Record<number, string> = { 400: "Bad request", 401: "Unauthorized", 402: "Payment required", 403: "Forbidden", 404: "Not found", 429: "Too many requests", 500: "Server error", 502: "Bad gateway", 503: "Service unavailable", 504: "No answer in time" };

/** An agent's envelope around a provider's error: a status, then its body, `401: {…}` or `401 {…}`. */
const ENVELOPE = /^\s*(?:API Error: (?=\d{3}\b))?(?:(\d{3}):?\s+)?([\s\S]*)$/;
const parsed = (s: string): any => {
  try {
    return s.trimStart().startsWith("{") ? JSON.parse(s) : undefined;
  } catch {
    return undefined;
  }
};

/** A failure's reason short enough to keep, cut inside its JSON and never through it, so its type stays readable. */
export function keepReason(reason: string, max = 800): string {
  if (reason.length <= max) return reason;
  const [, status, rest] = ENVELOPE.exec(reason)!;
  const body = parsed(rest!);
  if (!body) return reason.slice(0, max);
  const cut = JSON.stringify(body, (_k, v) => (typeof v === "string" && v.length > 300 && !parsed(v) ? `${v.slice(0, 299)}…` : v));
  return cut.length > 8 * max ? reason.slice(0, max) : `${status ? `${status}: ` : ""}${cut}`;
}

/** The status, types and sentence out of that envelope. body: the provider itself answered, with an error of its own. */
export function providerError(reason: string | undefined, model?: string): { status?: number; types: string[]; said?: string; body?: true } {
  const [, status, rest] = ENVELOPE.exec(reason ?? "")!;
  let e: any = parsed(rest!);
  // Google's SDK puts the whole answer, as text, in its error's message.
  for (let i = 0; i < 3 && e; i++) {
    const inner = (typeof e.error === "object" && e.error) || (typeof e.message === "string" ? parsed(e.message) : undefined);
    if (!inner) break;
    e = inner;
  }
  const types = [e?.code, e?.type, ...(Array.isArray(e?.details) ? e.details.map((d: any) => d?.reason) : []), e?.status].filter((x): x is string => typeof x === "string");
  const said = shown(e ? e.message : rest!.trimStart().startsWith("{") ? undefined : rest, model); // a body cut short by whoever sent it is no sentence
  return { ...(status ? { status: Number(status) } : {}), types, ...(said ? { said } : {}), ...(types.length || typeof e?.message === "string" ? { body: true as const } : {}) };
}

/** Whose key a pi model runs on ("moonshotai-cn/kimi-k3" is Kimi's). */
export const keyProviderOf = (model: string | undefined): KeyProvider | undefined => {
  const p = model?.includes("/") ? model.split("/")[0] : undefined;
  return p ? Object.values(KEY_PROVIDER_INFO).find((i) => i.pi?.provider === p)?.id : undefined;
};

/**
 * What a failed turn's facts come to. busy: a throttle or an overload, which passes by itself (the
 * hold's own "too busy"). Undefined kind: nothing structured says; `detail` still carries its words.
 */
export function readTrouble(harness: string, f: FailedTurn, model?: string): { kind?: AiTroubleKind | "busy"; trouble?: AiTrouble; detail?: string } {
  const p = providerError(f.reason, model);
  const types = [...(f.type ? [f.type] : []), ...p.types];
  const status = f.status ?? p.status;
  // A proxy or a wrong address answers 404 too, and OAR reads any 404 as a model that is gone.
  const bare = status === 404 && !p.body && !types.some((t) => TYPES[t]);
  const kind =
    types.map((t) => TYPES[t]).find(Boolean) ??
    (bare ? undefined : CLASSES[f.failure ?? ""]) ??
    (status !== undefined ? (bare ? undefined : STATUS[status]) : TIMED_OUT.test(f.reason ?? "") ? "silent" : NO_CONNECTION.test(f.reason ?? "") ? "unreachable" : undefined);
  if (kind === "slow") return { kind, trouble: { kind } }; // no key, no model, no provider had a part in it
  const detail = p.said ?? STATUS_WORDS[status ?? 0];
  if (!kind || kind === "busy") return { ...(kind ? { kind } : {}), ...(detail ? { detail } : {}) };
  const provider = harness === "pi" ? keyProviderOf(model) : undefined;
  return {
    kind,
    ...(detail ? { detail } : {}),
    trouble: {
      kind,
      ...(provider ? { provider } : {}),
      ...(model ? { model: model.split("/").slice(1).join("/") || model } : {}),
      ...(status !== undefined ? { status } : {}),
      ...(detail ? { detail } : {}),
    },
  };
}

/** A Latin name beside Chinese gets its space (D78). */
const spaced = (s: string) => s.replace(/([A-Za-z0-9.])(?=\p{Script=Han})/gu, "$1 ").replace(/(\p{Script=Han})(?=[A-Za-z0-9])/gu, "$1 ");

/**
 * The line under what the partner thinks with, in Settings › Partner, where the fix is at hand: what
 * went wrong, the one thing to do here, and who answers meanwhile. Said by the home, so the web, the
 * phone and the Mac all show the same words. `from`, `to`: the agents' names.
 */
export function troubleHere(t: AiTrouble, from: string, to?: string): { zh: string; en: string } {
  const who = (l: "zh" | "en") => (t.provider ? KEY_PROVIDER_INFO[t.provider].name[l] : from);
  const zh = who("zh");
  const en = who("en");
  const model = t.model ?? "";
  const why: Record<AiTroubleKind, [string, string]> = {
    auth: t.provider ? [`${zh}不认这个 API 密钥。贴一个新的。`, `${en} didn't accept the API key. Paste a new one.`] : [`${zh}的登录失效了。去「你的设备」重新登录一下。`, `${en} is signed out. Sign in again in Your devices.`],
    balance: [`${zh}的账户没有余额了。去充值一下。`, `Your ${en} account is out of credit. Top it up.`],
    model: model ? [`${zh}没有 ${model} 这个模型了。换一个模型。`, `${en} no longer offers ${model}. Pick another model.`] : [`${zh}用不了现在选的模型。换一个模型。`, `${en} can't use the model it's set to. Pick another model.`],
    refused: [`${zh}拒绝了这次请求。换一个 AI 试试。`, `${en} refused the request. Try another AI.`],
    unreachable: [`连不上${zh}。看看运行 Ducter 的电脑能不能上网。`, `Can't reach ${en}. Check that the computer running Ducter is online.`],
    silent: [`${t.minutes ? `等了 ${t.minutes} 分钟，` : ""}没有等到${zh}的回答。`, `No answer came from ${en}${t.minutes ? ` within ${t.minutes} minutes` : ""}.`],
    slow: [`运行 Ducter 的电脑这会儿太慢，${zh}还没启动起来。`, `The computer running Ducter is slow right now, so ${en} hasn't started yet.`],
  };
  const [z, e] = why[t.kind];
  return to ? { zh: spaced(`${z}\n这会儿先用${to}答你。`), en: `${e}\n${to} is answering for now.` } : { zh: spaced(`${z}\n好了就按顺序回你。`), en: `${e}\nMessages are answered in order once it works.` };
}

/** Where the person mends it, one tap from the line: what the partner thinks with (Settings › Partner), or Your devices for an agent's own sign-in. */
export const troubleWay = (t: AiTrouble): "thinks" | "devices" | undefined =>
  t.next ? undefined : t.kind === "auth" ? (t.provider ? "thinks" : "devices") : t.kind === "model" || t.kind === "refused" || t.kind === "silent" ? "thinks" : undefined;

/** Something only the person can mend (a key, a balance, a model); else it may pass by itself. */
export const troubleIsYours = (t: AiTrouble) => t.kind !== "unreachable" && t.kind !== "silent" && t.kind !== "slow";
