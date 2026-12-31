// D1262: a fresh session begins with the person's older words, the digests and the last lines, and carries
// them for weeks. What they paste for a job reaches that job as it did (redactSecrets, partner.ts); what
// lives on here carries no key: one bare word or number typed on a card is left out, whatever was asked,
// and the rest is read for keys of any shape (looks-secret.ts). What was stored before is cleaned when read.
import type { Bodies, LogEvent } from "../../protocol/src/index.ts";
import { isConnectCode, redactWith } from "../../protocol/src/redact.ts";

export const SECRET_REMOVED = "[secret removed: the user pasted it in the conversation; use a placeholder and let the user fill it in]";
/** What goes to a task, a colleague or Mem: keys of the known formats go, but a connect code they pasted now. */
export function redactSecrets(text: string, userTexts: readonly string[] = []): string {
  return redactWith(text, (k) => (isConnectCode(k) && userTexts.some((u) => u.includes(k.key)) ? undefined : SECRET_REMOVED), { strict: true });
}
/** What lives on in a start or a digest: keys of no known format go too. */
export const clearKept = (text: string): string => redactWith(text, () => SECRET_REMOVED, { strict: true, looks: true });
/** In place of what they typed: the exact words are in the Log, one look away. */
export const TYPED = "[typed on the card, not repeated here (log_search)]";
const CJK = "\\u3000-\\u30ff\\u3400-\\u9fff\\uac00-\\ud7af\\uff00-\\uffef";
const BARE = new RegExp(`^(?:[^\\s${CJK}]+|[\\d\\s-]*\\d[\\d\\s-]*)$`);
const PIECE = new RegExp(`[^\\s${CJK}"'“”‘’\`<>()\\[\\],;]+`, "g");
/** The last thing in it, after "is" or a colon: "密码是 giraffe". */
const LAST = new RegExp(`((?:[是为:：=]|\\bis|\\bit's)\\s*["'“‘「\`]?)([^\\s${CJK}"'“”‘’\`,;]+?)(["'”’」\`]?[.。!！]?)$`, "i");
/** What says itself what it is: a pull request, a link, a path, a file, an address, a version, a day, a time. */
const SAYS_ITSELF = /^#|^[a-z][a-z0-9+.-]*:\/\/|^[~./]|^[\w.-]+\/[\w./#-]+$|^[\w.+-]+@[\w-]+\.[\w.]+$|^v?\d+(?:\.\d+)+$|^\d{4}-\d\d-\d\d|^\d{1,2}:\d\d$|\.[a-z]{1,5}$/i;
const code = (w: string) => /^\d{4,}$/.test(w) || (w.length >= 6 && ((/\d/.test(w) && /[a-z]/i.test(w)) || /[!@$%^&*=+?]/.test(w)));
/**
 * D1262: what they typed on a card (never a tap), by its own shape: what a card asks comes in endless wordings, a
 * password in one. A bare word or number is not repeated, "main" and "v2" with it: the card is answered, and
 * nothing is lost. In a longer answer the same goes for a piece like a code, and for the one it ends with.
 */
export function clearTyped(text: string): string {
  const t = text.trim();
  if (!t) return text;
  if (BARE.test(t)) return TYPED;
  // Whole keys first, by the finder; its own words are left as they stand.
  return clearKept(t)
    .split(/(\[secret removed[^\]]*\])/)
    .map((p, i) =>
      i % 2
        ? p
        : p
            .replace(LAST, (all, before: string, w: string, after: string) => (SAYS_ITSELF.test(w) ? all : `${before}${TYPED}${after}`))
            .split(TYPED)
            .map((x) => x.replace(PIECE, (w) => ((end) => (!SAYS_ITSELF.test(w.slice(0, w.length - end.length)) && code(w.slice(0, w.length - end.length)) ? TYPED + end : w))(/[.:!?]*$/.exec(w)![0])))
            .join(TYPED),
    )
    .join("");
}
/** A form's answer, a line a field: each field's own words by the same rule. */
export const clearForm = (text: string): string =>
  text.split("\n").map((l) => ((at) => (at < 0 ? clearTyped(l) : l.slice(0, at + 1) + l.slice(at + 1).replace(/\S.*$/, (v) => clearTyped(v))))(l.search(/[:：]/))).join("\n");

const SAID = ["text", "summary", "question", "detail", "reason", "said"] as const;
/** An event as history may hold it: the words in it without their keys. The same object when there were none. */
export function clearEvent(e: LogEvent): LogEvent {
  const body = e.body as unknown as Record<string, unknown>;
  let out: Record<string, unknown> | undefined;
  for (const k of SAID) {
    const v = body[k];
    if (typeof v !== "string") continue;
    const typed = k === "text" && e.kind === "decision_resolved" && e.origin === "user" ? (e.body as Bodies["decision_resolved"]) : undefined;
    const c = typed ? (typed.form ? clearForm(v) : clearTyped(v)) : clearKept(v);
    if (c !== v) (out ??= { ...body })[k] = c;
  }
  // The form's own values say the same again.
  if (e.kind === "decision_resolved" && body.form) delete (out ??= { ...body }).form;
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
