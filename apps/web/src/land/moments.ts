// D1288: the land's moments. Each plays once, for something that really happened, over a page that already stands as it should:
// every animation begins at how it looked before and ends at "none", so that it can be stopped at any point and the land is right.
// One at a time: the first question outranks, then one thing that is finished; whatever came with it settles where it belongs
// without moving, and one line counts it. After one the land is quiet for a while. A press, a scroll or a key ends what plays.
import type { ThingState, ThingView } from "@ducter/protocol";
import type { Pack } from "./pack.ts";
import { fileOf, hasFile, type Env } from "./pack.ts";
import type { Scene, Sprite } from "./scene.ts";

export interface Happened { kind: "ask" | "done" | "come"; id: string; name: string }
/** What a device last saw: each thing by its id, and how it stood. No names: they stay with the home. */
export type Seen = Record<string, ThingState>;
export const looks = (list: readonly ThingView[]): Seen => Object.fromEntries(list.map((x) => [x.id, x.state]));

/** What changed between two looks. An Auto is there for its questions alone: its rounds come and go all day. */
export function happened(was: Seen, list: readonly ThingView[]): Happened[] {
  return list.flatMap((x): Happened[] => {
    const before = was[x.id], of = (kind: Happened["kind"]) => [{ kind, id: x.id, name: x.name }];
    if (x.state === before) return [];
    if (x.state === "needs_you") return of("ask");
    if (x.auto) return [];
    if (x.state === "done") return of("done");
    return before === undefined ? of("come") : [];
  });
}

/** One line for all of it: what is finished, what is new, what asks. Questions by themselves are said by their card and the page's title. */
export function told(l: readonly Happened[], t: (key: string, ...a: unknown[]) => string, away = false): string {
  const last = [...new Map(l.map((x) => [x.id, x])).values()], by = (k: Happened["kind"]) => last.filter((x) => x.kind === k);
  const d = by("done"), c = by("come"), a = by("ask");
  if (!away && last.length === a.length) return "";
  const called = (name: string) => name.trim() || t("land.noname");
  const whole = (key: string, n: number) => t(key, n).replaceAll(" ", "\u00a0"); // a number never parts from its words
  const said = [
    ...(d.length ? [d.length === 1 ? t("land.told.done", called(d[0]!.name)) : whole("land.told.dones", d.length)] : []),
    ...(c.length ? [c.length === 1 ? t("land.told.come", called(c[0]!.name)) : whole("land.told.comes", c.length)] : []),
    ...(a.length ? [a.length === 1 ? t("land.told.ask", called(a[0]!.name)) : whole("land.told.asks", a.length)] : []),
  ].join(t("land.told.and"));
  return said && away ? t("land.told.away", said) : said;
}

/** The one that plays: a first question, else one finished, when nobody's hand is on the page and it has been quiet. */
export const leads = (l: readonly Happened[], o: { asked: boolean; first?: string | undefined; quiet: boolean; stands: (id: string) => boolean }): Happened | undefined =>
  (!o.asked && l.find((x) => x.kind === "ask" && x.id === o.first)) || (o.quiet && l.find((x) => x.kind === "done" && o.stands(x.id))) || undefined;

const KEY = "ducter.land.seen";
export const AWAY = 5 * 60_000;
export function lastSeen(): { at: number; seen: Seen } | undefined {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return x && typeof x.at === "number" && x.seen && typeof x.seen === "object" ? x : undefined;
  } catch {
    return undefined;
  }
}
export function keepSeen(seen: Seen) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), seen }));
  } catch { /* no room: then it says nothing the next time */ }
}

// ---------- what moves
export const FX = ["fx/lift0", "fx/lift1", "fx/cheer0", "fx/flower0", "fx/flower1", "fx/flower2"];
export const BREATH = 8000;
type P = [number, number];
const T0 = (x: number, y: number, r = 0, sx = 1, sy = sx) => `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${r.toFixed(2)}deg) scale(${sx.toFixed(3)},${sy.toFixed(3)})`;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);

/** Rounded at its corners, and how far along it a share of the way is, in px from its end. */
function along(way: P[]): { long: number; at: (e: number) => P } {
  let q = way;
  for (let k = 0; k < 2; k++) q = [q[0]!, ...q.slice(1).flatMap((b, n): P[] => ((a) => [[a[0] * 0.78 + b[0] * 0.22, a[1] * 0.78 + b[1] * 0.22], [a[0] * 0.22 + b[0] * 0.78, a[1] * 0.22 + b[1] * 0.78]])(q[n]!)), q.at(-1)!];
  const l = [0];
  for (let n = 1; n < q.length; n++) l.push(l[n - 1]! + Math.hypot(q[n]![0] - q[n - 1]![0], q[n]![1] - q[n - 1]![1]));
  const long = l.at(-1)!, end = q.at(-1)!;
  return {
    long,
    at: (e) => {
      let n = 1;
      while (n < l.length - 1 && l[n]! < e * long) n++;
      const t = (e * long - l[n - 1]!) / Math.max(1e-6, l[n]! - l[n - 1]!), a = q[n - 1]!, b = q[n]!;
      return [a[0] + (b[0] - a[0]) * t - end[0], a[1] + (b[1] - a[1]) * t - end[1]];
    },
  };
}

export class Moments {
  playing: Happened["kind"] | "sky" | undefined;
  /** When the last one ended. */
  last = -1e9;
  #run = new Set<Animation>();
  #soon = new Set<() => void>();

  #act(n: Element | null | undefined, frames: Keyframe[], duration: number, delay = 0, easing = "linear", fill: FillMode = "backwards", temp = false) {
    if (!n) return;
    const a = n.animate(frames, { duration, delay, easing, fill });
    this.#run.add(a);
    a.onfinish = a.oncancel = () => {
      this.#run.delete(a);
      if (temp) n.remove();
    };
  }
  /** What must happen at the end of something that moves: on time, or at once when it is cut short. Once either way. */
  #later(ms: number, fn: () => void) {
    const f = () => this.#soon.delete(f) && fn();
    this.#soon.add(f);
    setTimeout(f, ms);
  }
  stop() {
    for (const a of [...this.#run]) a.finish();
    for (const f of [...this.#soon]) f();
  }
  #begin(kind: NonNullable<Moments["playing"]>, ms: number, then?: () => void) {
    this.playing = kind;
    this.#later(ms, () => {
      this.playing = undefined;
      this.last = performance.now();
      then?.();
    });
  }

  /** A picture that stands only as long as it moves; x, y: its foot. */
  #pic(o: { pack: Pack; env: Env; S: number }, into: HTMLElement, piece: string, x: number, y: number, sc: number, zz: number) {
    const e = o.pack.pieces[piece]?.[o.env]?.body;
    if (!e || !hasFile(o.pack.sheets[e.s]!.f)) return;
    const i = document.createElement("i"), u = o.S * sc, W = e.w * u, sheet = o.pack.sheets[e.s]!, r = W / e.pw;
    i.style.cssText = `left:${x + e.x * u}px;top:${y + e.y * u}px;width:${W}px;height:${e.h * u}px;z-index:${zz};opacity:0;transform-origin:${(-e.x / e.w) * 100}% ${(-e.y / e.h) * 100}%;background:url(${fileOf(sheet.f)}) ${-e.u * r}px ${-e.v * r}px/${sheet.w * r}px ${sheet.h * r}px no-repeat`;
    into.append(i);
    return i;
  }

  /** Finished: the thing gives a hop, its helper takes it up and carries it to the garden, where flowers come up round it. */
  done(o: { id: string; was: Sprite; now: Scene; pack: Pack; env: Env; world: HTMLElement; view: [top: number, h: number]; then: () => void }): boolean {
    const el = (k: string) => o.world.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]`), key = `${o.id}/t/body`;
    const n = el(key), to = o.now.sprites.find((s) => s.key === key), { S } = o.now, { was } = o;
    if (!n || !to) return false;
    const foot: P = [to.x + to.w / 2, to.y + to.h], from: P = [was.x + was.w / 2, was.y + was.h], k = was.w / to.w;
    const dx = was.x - to.x, dy = was.y - to.y, [top, high] = o.view, seen = (y: number) => y > top - 2 * S && y < top + high + 2 * S;
    if (!seen(from[1])) return false; // nobody sees it start
    const path = along(o.now.way(from, foot)), end = seen(foot[1]);
    let stop = 1;
    if (!end) for (let e = 0.02; e < 1; e += 0.02) if (!seen(foot[1] + path.at(e)[1])) { stop = e; break; } // the garden is out of sight: it walks off towards it
    // The pictures' own corner is what is moved, so the way is bent to begin exactly where it stood.
    const [ax, ay] = path.at(0), bend: P = [dx - ax, dy - ay];
    const at = (e: number): P => ((p, f) => [p[0] + bend[0] * f, p[1] + bend[1] * f])(path.at(ease(e) * stop), 1 - Math.min(1, e * 6));
    const hops = Math.max(5, Math.min(18, Math.round((path.long * stop) / (S * 1.75)))), up = S * 0.36, take = 620, T = hops * 168, land = take + T, total = land + 260;
    const walk = (lift: number, x = 0, y = 0) =>
      Array.from({ length: hops * 6 + 1 }, (_, i) => {
        const t = i / (hops * 6), f = (t * hops) % 1, hop = Math.sin(f * Math.PI), soft = f < 0.12 || f > 0.9 ? 0.035 : 0, e = ease(t), s = k + (1 - k) * e, [px, py] = at(t);
        return { offset: t, transform: T0(px + x * (1 - e), py + y * (1 - e) - hop * 9 - lift, i === hops * 6 ? 0 : (Math.floor(t * hops) % 2 ? -4 : 4) * hop, s * (1 + soft), s * (1 - soft * 1.6)) };
      });
    const F = (x: number, y: number, r: number, sx: number, sy: number, ms: number) => ({ transform: T0(x, y, r, sx, sy), offset: ms / total });
    // What is carried goes over the names it passes, not under them.
    const over = document.createElement("div"), borne = n.cloneNode(true) as HTMLElement;
    over.className = "land-over";
    borne.style.zIndex = "210001";
    over.append(borne);
    o.world.after(over);
    this.#later(total + 1900, () => over.remove());
    this.#act(n, [{ opacity: 0 }, { opacity: 0 }], total);
    this.#act(borne, [
      F(dx, dy, 0, k, k, 0), F(dx, dy, 0, k * 1.07, k * 0.9, take * 0.1), F(dx, dy - S * 0.75, -5, k * 0.97, k * 1.06, take * 0.2), F(dx, dy, 0, k * 1.05, k * 0.94, take * 0.33), F(dx, dy, 0, k, k, take * 0.42), F(dx, dy, 0, k, k, take * 0.8),
      ...walk(up).map((f) => ({ ...f, offset: (take + f.offset * T) / total })), F(0, 0, 0, 1.08, 0.9, land + 150), { transform: "none", offset: 1 },
    ], total, 0, "linear", "none", true);
    this.#act(el(`${o.id}/t/shade`), [{ opacity: 0 }, { opacity: 0, offset: 0.8 }, { opacity: 1 }], total);
    const pic = (piece: string, x: number, y: number, sc: number, zz: number) => this.#pic({ ...o, S }, over, piece, x, y, sc, zz);
    const fx = foot[0] - S * 0.05, fy = foot[1] + S * 0.1, small = was.h - to.h * k; // its feet, as it stood
    for (const [n2, piece] of ["fx/lift0", "fx/lift1"].entries())
      this.#act(pic(piece, fx, fy, 0.92, 210000), walk(0, was.w / 2 - to.w / 2, was.h - to.h + small).map((f, j, all) => ({ ...f, opacity: (j === all.length - 1 ? 0 : Math.floor(j / 6) % 2) === n2 ? 1 : 0 })), T, take, "linear", "none", true);
    if (end) {
      this.#act(pic("fx/cheer0", fx + S * 1.05, fy, 0.8, 209990), [{ opacity: 0, transform: T0(-S * 0.9, 0, 0, 0.8) }, { opacity: 1, transform: T0(-S * 0.3, -S * 0.3, 4), offset: 0.14 }, { opacity: 1, transform: T0(0, 0, 0, 1.06, 0.92), offset: 0.28 }, { opacity: 1, transform: T0(0, -S * 0.34, -5), offset: 0.45 }, { opacity: 1, transform: T0(0, 0, 0, 1.06, 0.92), offset: 0.62 }, { opacity: 1, transform: T0(0, 0), offset: 0.82 }, { opacity: 0, transform: T0(S * 0.2, 0) }], 1500, land, "ease-in-out", "none", true);
      for (let i = 0; i < 9; i++) {
        const g = (i / 9) * 6.283 + 0.3, R = S * (1 + (i % 3) * 0.22);
        this.#act(pic(`fx/flower${i % 3}`, foot[0] + Math.cos(g) * R, foot[1] - S * 0.1 + Math.sin(g) * R * 0.55, 2.5 + (i % 2) * 0.5, 209000 + Math.round(Math.sin(g) * 900)), [{ opacity: 0, transform: "translateY(4px) scale(0)" }, { opacity: 1, transform: `translateY(${(-S * 0.22).toFixed(1)}px) scale(1.2)`, offset: 0.14 }, { opacity: 1, transform: "scale(1)", offset: 0.24 }, { opacity: 1, transform: "scale(1)", offset: 0.78 }, { opacity: 0, transform: "scale(.9)" }], 1900, land + 90 + i * 45, "ease-out", "none", true);
      }
    }
    this.#begin("done", end ? land + 1900 : land, o.then);
    return true;
  }

  /** A question: the thing leaps into the partner's hand, the partner gets up, and only then the card opens beside it. At the page's edge the partner comes up with the card. */
  ask(o: { id: string; was: ReadonlyMap<string, Sprite>; now: Scene; pack: Pack; env: Env; world: HTMLElement; card: HTMLElement; roll: HTMLElement; sky: number; then: () => void }) {
    const { S } = o.now, from = o.was.get(`${o.id}/t/body`), el = (k: string) => o.world.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]`);
    const leap = (dx: number, dy: number, k: number, tall: number): Keyframe[] => Array.from({ length: 23 }, (_, i) => ((t, e) => ({ offset: t * 0.84, transformOrigin: "0 0", transform: T0(dx * (1 - e), dy * (1 - e) - Math.sin(t * Math.PI) * tall, Math.sin(t * Math.PI) * 12, k + (1 - k) * e) }))(i / 22, ease(i / 22)));
    const settle = [{ offset: 0.91, transformOrigin: "0 0", transform: T0(0, S * 0.14, 0, 1.05, 0.95) }, { offset: 1, transformOrigin: "0 0", transform: "none" }];
    if (o.now.card.pinned) {
      const t0 = 220, held = o.card.querySelector<HTMLElement>(`.land-peek [data-k="${CSS.escape(`held/${o.id}`)}"]`);
      const r0 = o.was.get("rest/body"), e0 = o.pack.pieces.rest?.[o.env]?.body, u0 = r0 && e0 ? r0.w / e0.w : 0;
      if (r0 && e0) this.#act(this.#pic({ ...o, S }, o.world.lastElementChild as HTMLElement, "rest", r0.x - e0.x * u0, r0.y - e0.y * u0, u0 / S, 200000), [{ opacity: 1, transform: "none" }, { opacity: 1, transform: T0(0, 0, 0, 1.07, 0.9), offset: 0.4 }, { opacity: 1, transform: T0(0, -r0.h * 0.5, 0, 0.96, 1.06), offset: 0.85 }, { opacity: 0, transform: T0(0, -r0.h * 0.6, 0, 0.9) }], 320, 0, "ease-in-out", "none", true);
      for (const a of o.card.getAnimations()) a.cancel(); // its own way in, for a question that was there already
      this.#act(o.card, [{ transform: `translateY(${o.card.offsetHeight + 160}px)` }, { transform: "translateY(-6px)", offset: 0.72 }, { transform: "none" }], 460, t0, "cubic-bezier(.2,.7,.3,1)");
      const peek = o.card.querySelector<HTMLElement>(".land-peek");
      if (held && from && peek) {
        // It flies in the page's own px, over everything: the hand it lands in is on the card.
        const to = o.now.peek.find((s) => s.key === `held/${o.id}`)!, base = peek.getBoundingClientRect(), r = o.roll.getBoundingClientRect(), m = new DOMMatrix(getComputedStyle(o.card).transform);
        const x = base.left - r.left - m.m41 + to.x, y = base.top - r.top - m.m42 + to.y, sy = from.y - o.roll.scrollTop + o.sky;
        if (sy > 40 && sy < o.roll.clientHeight - 40) {
          const fly = held.cloneNode(true) as HTMLElement;
          fly.style.cssText += `;position:absolute;left:${x}px;top:${y}px;z-index:9;pointer-events:none;background-repeat:no-repeat`;
          o.roll.parentElement!.append(fly);
          this.#act(held, [{ opacity: 0 }, { opacity: 0 }], t0 + 200 + 620);
          this.#act(fly, [...leap(from.x - x, sy - y, from.w / to.w, Math.max(40, Math.abs(sy - y) * 0.16)), ...settle], 620, t0 + 200, "linear", "both", true);
        }
      }
      return this.#begin("ask", t0 + 860, o.then);
    }
    const t0 = 420, me = el("me/body"), stood = o.now.sprites.find((s) => s.key === "me/body"), rest = o.was.get("rest/body"), held = el(`held/${o.id}`), hand = o.now.sprites.find((s) => s.key === `held/${o.id}`);
    if (me && stood) {
      const dx = rest ? rest.x + rest.w / 2 - stood.x - stood.w / 2 : 0, dy = rest ? rest.y + rest.h - stood.y - stood.h : 0, k = rest ? Math.min(1, rest.h / stood.h + 0.1) : 1, hop = S * 0.6, origin = { transformOrigin: "50% 100%" };
      this.#act(me, [{ ...origin, transform: T0(dx, dy, 0, k) }, { ...origin, transform: T0(dx, dy, 0, k * 1.06, k * 0.9), offset: 0.3 }, { ...origin, transform: T0(dx * 0.5, dy * 0.5 - hop - Math.abs(dx) * 0.12, -2, (1 + k) / 2), offset: 0.55 }, { ...origin, transform: T0(0, 0, 0, 1.06, 0.92), offset: 0.76 }, { ...origin, transform: T0(0, -S * 0.1, 0, 0.985, 1.02), offset: 0.88 }, { ...origin, transform: "none" }], 900, 0, "ease-in-out");
      this.#act(el("me/shade"), [{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], 900);
    }
    if (held && hand) {
      held.style.zIndex = "210001";
      this.#act(held, from ? [...leap(from.x - hand.x, from.y - hand.y, from.w / hand.w, Math.max(S * 3.2, Math.abs(from.y - hand.y) * 0.18)), ...settle] : [{ opacity: 0 }, { opacity: 1 }], 900, t0 + 80);
      // Until it leaves, it is only at its place.
      this.#act(held, [{ opacity: 0 }, { opacity: 0 }], t0 + 80);
    }
    this.#act(o.card, [{ opacity: 0, transform: "scale(.4)", transformOrigin: "0 30%" }, { opacity: 1, transform: "scale(1.02)", transformOrigin: "0 30%", offset: 0.7 }, { opacity: 1, transform: "none", transformOrigin: "0 30%" }], 380, t0 + 960, "cubic-bezier(.2,.8,.3,1)");
    this.#begin("ask", t0 + 1700, o.then);
  }

  /** The theme turned: the light goes, the pictures change at its deepest, and the windows come on one after another. */
  dusk(o: { night: boolean; tint: HTMLElement; world: HTMLElement; swap: () => void; then: () => void }) {
    this.stop();
    const f = o.night ? 1500 : 900;
    this.#act(o.tint, [{ opacity: 0 }, { opacity: 1 }], f, 0, "ease-in", "both");
    this.#begin("sky", f, () => {
      o.swap(); // drawn at once, still under the tint
      this.#act(o.tint, [{ opacity: 1 }, { opacity: 0 }], 700, 0, "ease-out", "both");
      const by = new Map<string, HTMLElement[]>();
      if (o.night) for (const n of o.world.querySelectorAll<HTMLElement>('[data-k$="/lit/body"],[data-k$="/lit"],[data-k$="/glow"],[data-k$="/lamp/body"]')) ((id) => by.set(id, [...(by.get(id) ?? []), n]))(n.dataset.k!.split("/")[0]!);
      const on = [...by.values()].sort((a, b) => parseFloat(a[0]!.style.left) - parseFloat(b[0]!.style.left)), gap = Math.min(130, 1600 / Math.max(1, on.length));
      on.forEach((l, i) => l.forEach((n) => this.#act(n, [{ opacity: 0 }, { opacity: 1 }], 260, 420 + i * gap, "ease-out")));
      this.#begin("sky", 720 + on.length * gap, o.then);
    });
  }

  /** Near a place, on arriving: who is at work there gives one small hop. Then it is still. */
  hello(world: HTMLElement, place: readonly Sprite[], S: number) {
    place.filter((s) => /\/(hammer|read|paint|carry|ask)\/body$/.test(s.key)).slice(0, 6).forEach((s, i) => {
      const o = { transformOrigin: "50% 100%" };
      this.#act(world.querySelector(`[data-k="${CSS.escape(s.key)}"]`), [{ ...o, transform: "none" }, { ...o, transform: T0(0, 0, 0, 1.06, 0.92), offset: 0.2 }, { ...o, transform: T0(0, -S * 0.16, 0, 0.98, 1.04), offset: 0.5 }, { ...o, transform: T0(0, 0, 0, 1.05, 0.94), offset: 0.8 }, { ...o, transform: "none" }], 460, 180 + i * 130, "ease-in-out", "none");
    });
  }
}
