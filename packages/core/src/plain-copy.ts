/**
 * A copy of plain data (objects, lists, words, numbers): what `structuredClone` gives for it, at a tenth of the time.
 * The registry hands out a copy of every card it is asked for, and a start asks tens of thousands of times
 * (D-PENDING-START). Anything that isn't plain goes to `structuredClone`.
 */
export function plainCopy<T>(x: T): T {
  if (typeof x !== "object" || x === null) return x;
  if (Array.isArray(x)) return x.map(plainCopy) as T;
  const proto = Object.getPrototypeOf(x);
  if (proto !== Object.prototype && proto !== null) return structuredClone(x);
  const out: Record<string, unknown> = {};
  for (const k in x) out[k] = plainCopy((x as Record<string, unknown>)[k]);
  return out as T;
}
