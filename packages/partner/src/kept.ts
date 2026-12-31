// D1262: what is kept, condensed or sent on of the conversation carries no key. One place for it: the
// partner's briefs and sends, the lines a digest or a fresh session is made of, the person's older words,
// and what was stored before a key's shape was known, cleaned when it is read again.
import type { Bodies, LogEvent } from "../../protocol/src/index.ts";
import { answersKey } from "../../protocol/src/looks-secret.ts";
import { isConnectCode, redactWith } from "../../protocol/src/redact.ts";

export const SECRET_REMOVED = "[secret removed: the user pasted it in the conversation; use a placeholder and let the user fill it in]";
export function redactSecrets(text: string, userTexts: readonly string[] = []): string {
  return redactWith(text, (k) => (isConnectCode(k) && userTexts.some((u) => u.includes(k.key)) ? undefined : SECRET_REMOVED), { strict: true });
}

/** What they typed on a card: on one that asked for a key, the answer is one, whatever its shape. */
export function redactAnswer(question: string | undefined, text: string, userTexts: readonly string[] = []): string {
  const out = redactSecrets(text, userTexts);
  return out === text && question && !/\bnmem_[a-z]{2,4}_/.test(text) && answersKey(question, text) ? SECRET_REMOVED : out;
}

const SAID = ["text", "summary", "question", "detail", "reason", "said"] as const;
/** An event as history may hold it: the words in it without their keys. The same object when there were none. */
export function clearEvent(e: LogEvent, question?: (decisionId: string) => string | undefined): LogEvent {
  const body = e.body as unknown as Record<string, unknown>;
  let out: Record<string, unknown> | undefined;
  for (const k of SAID) {
    const v = body[k];
    if (typeof v !== "string") continue;
    const c = k === "text" && e.kind === "decision_resolved" ? redactAnswer(question?.((e.body as Bodies["decision_resolved"]).decisionId), v) : redactSecrets(v);
    if (c !== v) (out ??= { ...body })[k] = c;
  }
  return out ? ({ ...e, body: out } as unknown as LogEvent) : e;
}

/** Something stored, every string in it without its keys. The same object when there were none. */
export function clearDeep<T>(v: T): T {
  if (typeof v === "string") return redactSecrets(v) as T;
  if (!v || typeof v !== "object") return v;
  let out: any;
  for (const [k, x] of Object.entries(v)) {
    const y = clearDeep(x);
    if (y !== x) (out ??= Array.isArray(v) ? [...v] : { ...v })[k] = y;
  }
  return out ?? v;
}
