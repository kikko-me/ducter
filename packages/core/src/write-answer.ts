// D1301 (#1054): what the answer to an unsaid write says came of it. Its words are not handed on, so code
// has to say it, and only what it can: `done` needs a new id or a plain yes, `failed` an error and nothing
// that was made, and everything else is `unsure`, which is never told as done and never written again by itself.
import { idsIn } from "./write-reach.ts";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export type WriteAnswer = { came: "done"; ids: string[] } | { came: "failed"; said: unknown } | { came: "unsure"; ids: string[]; /** Some of it went: how many, when it said so, and how many didn't. */ part?: { went?: number; not: number } };

/** A field for an error that holds none: empty, zero, "none", "ok". */
const none = (v: unknown): boolean =>
  v === undefined || v === null || v === false || v === 0 || (typeof v === "string" && /^\s*(0|none|null|nil|undefined|false|ok|okay|success|n\/a)?\s*$/i.test(v)) || (Array.isArray(v) ? v.every(none) : isObj(v) && Object.values(v).every(none));
const ERRORS = /^(errors?|err|exceptions?|error_?code|err_?code|error_?(message|msg)|err_?msg)$/i;
const BAD = /^(error|errored|fail|failed|failure|denied|rejected|refused|unauthorized|forbidden|invalid)$/i;
const no = (v: unknown) => v === false || (typeof v === "string" && /^\s*(false|no)\s*$/i.test(v));
const yes = (v: unknown) => v === true || (typeof v === "string" && /^\s*true\s*$/i.test(v));
const number = (v: unknown): number | undefined => (typeof v === "number" ? v : typeof v === "string" && /^\s*\d+\s*$/.test(v) ? Number(v) : undefined);

/** Whether this object says of itself that it is an error. */
const bad = (o: Obj): boolean =>
  Object.entries(o).some(([k, v]) => ERRORS.test(k) && !none(v)) ||
  no(o.ok) ||
  no(o.success) ||
  [o.object, o.status, o.state, o.type, o.result].some((v) => typeof v === "string" && BAD.test(v.trim())) ||
  [o.status, o.statusCode, o.status_code, o.code].some((v) => (number(v) ?? 0) >= 400);
const good = (o: Obj): boolean => yes(o.ok) || yes(o.success) || (typeof o.status === "string" && /^(ok|success|succeeded|created|added)$/i.test(o.status.trim()));
/** Words alone that begin as an error does. */
const TEXT = /^\W*(error|err\b|fail|exception|forbidden|unauthori[sz]ed|denied|invalid|bad request|rate limit|not (found|allowed|authori[sz]ed|permitted)|cannot|can'?t|could ?n[o']t|unable|[45]\d\d\b)|^.{0,12}(失败|错误|无权|没有权限|被拒绝|拒绝了)/i;

const FAILS = /^(failed|failures|failed_?(count|items|rows)|num_?failed|error_?count)$/i;
const WENT = /^(added|created|inserted|appended|succeeded|successful|success_?count|num_?added)$/i;
const count = (v: unknown): number => (Array.isArray(v) ? v.length : Math.max(0, number(v) ?? 0));

/** `data`: the whole answer; `payload`: what is in its envelope; `refused`: the link itself called it an error. */
export function writeAnswer(data: unknown, payload: unknown, input: unknown, refused: boolean): WriteAnswer {
  // An id that was sent isn't one that was made.
  const sent = JSON.stringify(input ?? null).replace(/-/g, "");
  const ids = idsIn(payload).filter((id) => !sent.includes(JSON.stringify(id.replace(/-/g, ""))) && !sent.includes(`:${id}`));
  const tops = [data, payload, ...(isObj(payload) ? [payload.result, payload.response, payload.data] : [])].filter(isObj);
  let not = 0;
  let listed = 0;
  let broke = 0;
  let went: number | undefined;
  for (const o of new Set(tops))
    for (const [k, v] of Object.entries(o)) {
      if (FAILS.test(k)) not = Math.max(not, count(v));
      else if (WENT.test(k) && typeof v !== "boolean") went = count(v);
      if (Array.isArray(v) && !ERRORS.test(k) && !FAILS.test(k)) (listed += v.length), (broke += v.filter((x) => isObj(x) && bad(x)).length);
    }
  if (Array.isArray(payload)) (listed += payload.length), (broke += payload.filter((x) => isObj(x) && bad(x)).length);
  not = Math.max(not, broke);
  if (not) {
    went ??= broke ? listed - broke : undefined;
    return !went && !ids.length ? { came: "failed", said: payload } : { came: "unsure", ids, part: { ...(went !== undefined ? { went } : {}), not } };
  }
  const wrong = refused || tops.some(bad) || (typeof payload === "string" && TEXT.test(payload));
  if (wrong) return ids.length ? { came: "unsure", ids } : { came: "failed", said: tops.find(bad) ?? payload };
  if (ids.length || (isObj(payload) && good(payload))) return { came: "done", ids };
  return { came: "unsure", ids };
}
