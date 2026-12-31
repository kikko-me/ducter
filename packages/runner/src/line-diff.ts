// D1293: which lines two texts differ by, worked out here. What a save does with the task's lines hangs on this, and a git
// that fails (a licence not agreed to, a config it can't read) answers with nothing, which reads as "no changes". This one
// starts no program, and what it returns is checked against both texts.

/** Lines a up to b of the one text are lines c up to d of the other, from 0. Between two of them the lines are equal. */
export interface Hunk {
  a: number;
  b: number;
  c: number;
  d: number;
}
/** Differences looked for one by one in a stretch with no line of its own to hold on to; past it, it is one change. */
const MOST = 1_000;

export function lineDiff(was: readonly string[], now: readonly string[]): Hunk[] {
  const ids = new Map<string, number>();
  const id = (l: string) => ids.get(l) ?? (ids.set(l, ids.size), ids.size - 1);
  const A = Int32Array.from(was, id), B = Int32Array.from(now, id);
  const out: Hunk[] = [], todo: Hunk[] = [{ a: 0, b: A.length, c: 0, d: B.length }];
  while (todo.length) {
    let { a, b, c, d } = todo.pop()!;
    while (a < b && c < d && A[a] === B[c]) a++, c++;
    while (a < b && c < d && A[b - 1] === B[d - 1]) b--, d--;
    if (a === b && c === d) continue;
    if (a === b || c === d) {
      out.push({ a, b, c, d });
      continue;
    }
    const same = alone(A, B, a, b, c, d) ?? shortest(A, B, a, b, c, d);
    if (!same.length) {
      out.push({ a, b, c, d });
      continue;
    }
    for (const [x, y] of same) todo.push({ a, b: x, c, d: y }), (a = x + 1), (c = y + 1);
    todo.push({ a, b, c, d });
  }
  const all = settled(A, B, out.sort((x, y) => x.a - y.a || x.c - y.c));
  // Held against both before anybody builds on it.
  let a = 0, c = 0;
  for (const h of [...all, { a: A.length, b: A.length, c: B.length, d: B.length }]) {
    if (h.a - a !== h.c - c || h.a < a || h.b < h.a || h.d < h.c) throw new Error("line diff");
    for (; a < h.a; a++, c++) if (A[a] !== B[c]) throw new Error("line diff");
    (a = h.b), (c = h.d);
  }
  return all;
}

/** The lines that are there once on both sides, in the order of both. */
function alone(A: Int32Array, B: Int32Array, a: number, b: number, c: number, d: number): [number, number][] | undefined {
  const at = new Map<number, { n: number; m: number; x: number; y: number }>();
  for (let i = a; i < b; i++) {
    const e = at.get(A[i]!);
    if (e) e.n++;
    else at.set(A[i]!, { n: 1, m: 0, x: i, y: 0 });
  }
  for (let i = c; i < d; i++) {
    const e = at.get(B[i]!);
    if (e) e.m++, (e.y = i);
  }
  // The longest run that goes up on both sides.
  const ends: { x: number; y: number; from?: unknown }[] = [];
  for (const e of at.values()) {
    if (e.n !== 1 || e.m !== 1) continue;
    let lo = 0, hi = ends.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ends[mid]!.y < e.y) lo = mid + 1;
      else hi = mid;
    }
    ends[lo] = { x: e.x, y: e.y, from: ends[lo - 1] };
  }
  const run: [number, number][] = [];
  for (let e = ends.at(-1) as { x: number; y: number; from?: any } | undefined; e; e = e.from) run.push([e.x, e.y]);
  return run.length ? run.reverse() : undefined;
}

/** The shortest way from one to the other (Myers); empty when it is too long to look for. */
function shortest(A: Int32Array, B: Int32Array, a: number, b: number, c: number, d: number): [number, number][] {
  const n = b - a, m = d - c, most = Math.min(n + m, MOST), v = new Int32Array(2 * most + 3), mid = most + 1, trail: Int32Array[] = [];
  for (let e = 0; e <= most; e++) {
    trail.push(v.slice(mid - e, mid + e + 1));
    for (let k = -e; k <= e; k += 2) {
      let x = k === -e || (k !== e && v[mid + k - 1]! < v[mid + k + 1]!) ? v[mid + k + 1]! : v[mid + k - 1]! + 1;
      while (x < n && x - k < m && x - k >= 0 && A[a + x] === B[c + x - k]) x++;
      v[mid + k] = x;
      if (x < n || x - k < m) continue;
      const same: [number, number][] = [];
      let y = m;
      x = n;
      for (let s = e; s > 0; s--) {
        // What stood before this step: v as step s found it.
        const u = trail[s]!, j = x - y, get = (i: number) => (i < -s || i > s ? 0 : u[i + s]!);
        const p = j === -s || (j !== s && get(j - 1) < get(j + 1)) ? j + 1 : j - 1, px = get(p), py = px - p;
        while (x > px && y > py) same.push([a + --x, c + --y]);
        (x = px), (y = py);
      }
      while (x > 0 && y > 0) same.push([a + --x, c + --y]);
      return same.reverse();
    }
  }
  return [];
}

/** Lines put in or taken out among equal ones could stand at several places: always the last, so that the same change
 *  made by two is at the same place. One that then stands against the next is one with it. */
function settled(A: Int32Array, B: Int32Array, all: Hunk[]): Hunk[] {
  const out: Hunk[] = [];
  for (let h of all.reverse()) {
    const next = out.at(-1);
    for (;;) {
      const end = next ? next.a : A.length;
      if (h.b >= end || (h.a !== h.b && h.c !== h.d)) break;
      if (h.a === h.b ? B[h.c] !== B[h.d] : A[h.a] !== A[h.b]) break;
      h = { a: h.a + 1, b: h.b + 1, c: h.c + 1, d: h.d + 1 };
    }
    if (next && h.b === next.a && h.d === next.c) out[out.length - 1] = { a: h.a, b: next.b, c: h.c, d: next.d };
    else out.push(h);
  }
  return out.reverse();
}
