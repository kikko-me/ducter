// D1262: a fresh session begins with the person's older words, the digests and the last lines, and carries
// them for weeks. What they paste for a job reaches that job as it did (redactSecrets, partner.ts); what
// lives on here carries no key: an answer to a card that asked for one is left out by where it came from,
// and the rest is read for keys of any shape (looks-secret.ts). What was stored before is cleaned when read.
import type { Bodies, LogEvent } from "../../protocol/src/index.ts";
import { asksForKey } from "../../protocol/src/looks-secret.ts";
import { isConnectCode, redactWith } from "../../protocol/src/redact.ts";

export const SECRET_REMOVED = "[secret removed: the user pasted it in the conversation; use a placeholder and let the user fill it in]";
/** What goes to a task, a colleague or Mem: keys of the known formats go, but a connect code they pasted now. */
export function redactSecrets(text: string, userTexts: readonly string[] = []): string {
  return redactWith(text, (k) => (isConnectCode(k) && userTexts.some((u) => u.includes(k.key)) ? undefined : SECRET_REMOVED), { strict: true });
}
/** What lives on in a start or a digest: keys of no known format go too. */
export const clearKept = (text: string): string => redactWith(text, () => SECRET_REMOVED, { strict: true, looks: true });
/** What they typed on a card: on one that asked for a key, password or code, the answer is one, whatever it looks like. */
export const clearAnswer = (question: string | undefined, text: string): string => (question && asksForKey(question) ? SECRET_REMOVED : clearKept(text));

const SAID = ["text", "summary", "question", "detail", "reason", "said"] as const;
/** An event as history may hold it: the words in it without their keys. The same object when there were none. */
export function clearEvent(e: LogEvent, question?: (decisionId: string) => string | undefined): LogEvent {
  const body = e.body as unknown as Record<string, unknown>;
  let out: Record<string, unknown> | undefined;
  for (const k of SAID) {
    const v = body[k];
    if (typeof v !== "string") continue;
    const c = k === "text" && e.kind === "decision_resolved" ? clearAnswer(question?.((e.body as Bodies["decision_resolved"]).decisionId), v) : clearKept(v);
    if (c !== v) (out ??= { ...body })[k] = c;
  }
  return out ? ({ ...e, body: out } as unknown as LogEvent) : e;
}

/** Something stored, every string in it without its keys. The same object when there were none. */
export function clearDeep<T>(v: T): T {
  if (typeof v === "string") return clearKept(v) as T;
  if (!v || typeof v !== "object") return v;
  let out: any;
  for (const [k, x] of Object.entries(v)) {
    const y = clearDeep(x);
    if (y !== x) (out ??= Array.isArray(v) ? [...v] : { ...v })[k] = y;
  }
  return out ?? v;
}
