// D1288 (design/land.md): Tasks as a land where each thing has a spot of its own. The home says who stands where, scene.ts how
// large and at what point of the page, and this draws it: pictures moved and faded by the browser, nothing drawn while nothing
// changes, but smoke and hands where there is work, moved by the browser alone. What a finger, a key and VoiceOver reach is one ordered list of buttons laid over the pictures: each place, then its
// things, each with its words. The pictures themselves say nothing to a reader.
import { flushSync, memo } from "preact/compat";
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "preact/hooks";
import type { ThingView } from "@ducter/protocol";
import { A } from "../app.ts";
import { BackGlyph, Btn, Chev, IconBtn } from "../controls.tsx";
import { spoken, when } from "../format.ts";
import { askMark, pressRefused, STANDS } from "../ask-guard.ts";
import { K, openKeep } from "../keep.tsx";
import { askedOfNoThing, causeWords, narrowedTo } from "../onhand.tsx";
import { openPast } from "../past.tsx";
import { needsStops } from "../sidebar.tsx";
import { attention, type DecisionState } from "../store.ts";
import { ASK_SHARE, askOpened } from "../ask-fold.tsx";
import { EASE, give, MOVE, slide, type Slide } from "../slide.ts";
import { navMove, overLand } from "../nav.ts";
import { rootScale } from "../text-scale.ts";
import { currentMode } from "../theme.ts";
import { Avatar, DecisionBody } from "../views.tsx";
import { BACK, BESIDE, EDGE, LandTask, panelWidth } from "./land-task.tsx";
import { AWAY, BREATH, FX, type Happened, happened, keepSeen, lastSeen, leads, looks, Moments, type Seen, told } from "./moments.ts";
import { cameAt, fileOf, getFile, getPack, hasFile, packNow, softOf, type Env, type Pack } from "./pack.ts";
import { holds, plan as planOf, type Plan, type PlanIn } from "./plan.ts";
import { camFor, heldRows, NARROW_LAND, panned, placeKey, scene, unitOf, type Cam, type Scene, type Sprite } from "./scene.ts";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A thing nobody has named yet is still somebody's to press. */
const nameOf = (x: ThingView) => x.name.trim() || t("land.noname");

/** How a thing stands, in a few words. */
export function thingSays(x: ThingView): string {
  if (x.state === "needs_you") return ((a) => (a?.act ? t("land.st.act", a.act) : t("land.st.needs")))(x.asks?.[0]);
  if (x.state === "working") return x.doing || t(x.checking ? "land.st.checking" : "land.st.working");
  if (x.state === "waiting") {
    const w = x.wait;
    return w?.aside ? t("land.wait.aside") : w?.line ? w.line : w?.what ? t("land.wait.for", w.what) : w?.at ? t("land.wait.at", when(A.L, w.at)) : t("land.wait.some");
  }
  return t(x.state === "stopped" ? (x.left ? "land.st.left" : "land.st.stopped") : x.state === "failed" ? "land.st.failed" : "land.st.done");
}

/** The same in one word, where the whole line has no room. */
const stateWord = (x: ThingView): string => t(x.state === "needs_you" ? "land.st.needs" : x.state === "working" ? (x.checking ? "land.st.checks" : "land.st.working") : x.state === "waiting" ? "land.wait.some" : x.state === "stopped" ? "land.st.stopped" : x.state === "failed" ? "land.st.failed" : "land.st.done");

/** The way from the list to the map and back, in the bar of Tasks. A home that has no land isn't offered it. */
export function LandSwitch({ words }: { words?: boolean }) {
  if (!A.landKnown() || narrowedTo() || K.open) return null;
  const on = landShown();
  const label = t(on ? "land.list" : "land.show");
  const [waits, setWaits] = useState(false);
  const press = async () => {
    // Until its shapes are here the list stays as it is, and the button says that the press was heard.
    const first = () => softOf(currentMode() === "dark" ? "night" : "day");
    if (!on && !(hasFile(first()) && packNow())) {
      setWaits(true);
      await Promise.race([getPack().then(() => getFile(first())), new Promise((r) => setTimeout(r, PATIENCE))]);
      setWaits(false);
      if (!hasFile(first()) || !packNow()) return void A.toast(t("land.lost"));
      if (landShown() || !A.landKnown() || narrowedTo() || K.open || A.route.name !== "onhand") return;
    }
    const again = lost;
    lost = false;
    stays.clear();
    navMove("face", () => (again && A.landOn ? A.changed() : A.showLand(!on)));
  };
  // Where the way to the map is offered, what it opens with is at hand before it is pressed: a small index and one small picture.
  useEffect(() => void soon(() => void Promise.all([getPack(), getFile(softOf(currentMode() === "dark" ? "night" : "day"))])), []);
  if (words) return <Btn kind="text" size="sm" label={label} busy={waits} onClick={press} />;
  return (
    <IconBtn cls="land-switch" label={label} disabled={waits} onClick={press}>
      {waits ? <span class="spin sm" aria-hidden="true" /> : <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        {on ? <path d="M3.5 5h13M3.5 10h13M3.5 15h8" /> : <path d="M2.8 5.4 7.5 3.2l5 2.2 4.7-2.2v11.4l-4.7 2.2-5-2.2-4.7 2.2zM7.5 3.2v11.4M12.5 5.4v11.4" />}
      </svg>}
    </IconBtn>
  );
}

/** Whether Tasks shows as the land now. Narrowed to one project or group, or an Auto's page open, it is the list. */
export const landShown = () => A.landOn && A.landKnown() && !lost && !K.open && !narrowedTo();
let lost = false;

/** Its pictures can't be had now: the list, with a word why, said once. Then it is tried again, quietly, until they are all here. */
const PATIENCE = 8000, AGAIN = 20_000;
let need: readonly string[] = [], toldLost = false, trying: (() => void) | undefined;
/** When there is nothing else to do. */
const soon = (f: () => void) => (typeof requestIdleCallback === "function" ? requestIdleCallback(() => f(), { timeout: 3000 }) : setTimeout(f, 1200));
/** The sheets a set of pieces is drawn from. */
const sheetsFor = (pack: Pack, env: Env, is: (key: string) => boolean) => [...new Set(Object.entries(pack.pieces).flatMap(([k, p]) => (is(k) ? [p[env]?.body, p[env]?.shade] : []).flatMap((e) => (e ? [pack.sheets[e.s]!.f] : []))))];
let warmed = "";
/** Who has the map on finds it whole at the first look, after an update too: what stands on it now is fetched while nothing else goes on. */
export function warmLand() {
  const land = A.S.onHand?.land;
  if (!A.landOn || !land || A.status !== "connected" || typeof document === "undefined" || document.hidden) return;
  const env: Env = currentMode() === "dark" ? "night" : "day", narrow = innerWidth < NARROW_LAND;
  const names = [...land.seats.map((s) => `t/${s.look}`), ...land.garden.map((g) => `t/${g.look}`), ...land.places.flatMap((p) => [`g/${p.ground}/`, `mark/${p.mark}`])];
  const key = `${env}${narrow}${[...new Set(names)].sort()}`;
  if (key === warmed) return;
  warmed = key;
  soon(async () => {
    const pack = await getPack();
    if (!pack) return void (warmed = "");
    await getFile(softOf(env));
    const known = new Set(names), ground = (narrow ? ["phone", "phonemore"] : ["wide", "more"]).flatMap((k) => pack.ground[k]?.[env] ?? []);
    const files = [...ground, ...sheetsFor(pack, env, (k) => !/^(t|g|mark)\//.test(k) || known.has(k) || known.has(k.replace(/-(lit|rest)$/, "")) || names.some((n) => n.endsWith("/") && k.startsWith(n)))];
    // A few at a time: whatever the person does meanwhile comes first.
    const l = files.filter((f) => !hasFile(f));
    await Promise.all([0, 1, 2].map(async () => { for (let f = l.shift(); f; f = l.shift()) await getFile(f); }));
  });
}
function giveUp() {
  if (lost) return;
  lost = true;
  if (!toldLost) A.toast?.(t("land.lost"));
  toldLost = true;
  trying?.();
  const look = () => {
    if (!lost || !A.landOn) return trying?.();
    if (document.hidden || A.status !== "connected") return;
    void getPack().then(async (p) => {
      if (p) await Promise.all(need.map(getFile));
      // Never while something is being typed: the list goes from under nobody's hands.
      if (!p || !lost || !need.every(hasFile) || document.activeElement?.matches("input, textarea, [contenteditable]")) return;
      trying?.();
      lost = false;
      A.changed();
    });
  };
  const every = setInterval(look, AGAIN);
  let up = A.status;
  const off = A.onChange(() => up !== A.status && ((up = A.status), look()));
  addEventListener("online", look);
  document.addEventListener("visibilitychange", look);
  trying = () => {
    trying = undefined;
    clearInterval(every);
    off();
    removeEventListener("online", look);
    document.removeEventListener("visibilitychange", look);
  };
  A.changed();
}

interface Ask {
  /** The thing's id, an Auto's too; "" when it is no thing's: the partner's own. */
  id: string;
  keep?: string;
  key: string;
  name: string;
  ask: string;
  /** Its card, when this device holds it. */
  d?: DecisionState;
  open: () => void;
}
/** How it was laid out when it was last seen, by window: shown so again while it fits. */
const kept = new Map<string, Plan>();
/** Where it was looked at when another page came: a person who comes back finds it as they left it. */
interface Fit { w: number; h: number; rows: number; plan?: Plan; held: ReadonlySet<string> }
const stays = new Map<string, { near?: string; cam: Cam; top: number; left: number; cardH: number; fit?: Fit }>();
const winNow = (room: string) => `${room}/${innerWidth}/${innerHeight}`;
/** Just touched, the page is somebody's: a question that comes then is only the line at the edge. */
const BUSY = 1500;
/** The task a press opens: what asks, else the work itself; once that no longer is as the house says, the part of it that is, so the two agree. */
export const taskOf = (x: ThingView): string | undefined => {
  const asks = x.asks?.find((a) => a.taskId)?.taskId, main = x.main ?? x.tasks[0];
  if (asks || x.checking || !(x.state === "working" || x.state === "waiting")) return asks ?? main;
  const is = (id?: string) => !!id && ((s) => s === x.state || (s === "blocked" && x.state === "waiting"))(((c) => c && attention(c))(A.S.tasks.get(id)));
  return is(main) ? main : x.tasks.find(is) ?? main;
};

/** How long the card takes to come back. */
const COMES = 160;

/** Its size under the page's bar, and how high the bar is: on a phone it lies in the land's own sky. */
function useSize(ref: { current: HTMLElement | null }): [number, number, number] {
  const [size, set] = useState<[number, number, number]>([0, 0, 0]);
  useLayoutEffect(() => {
    const el = ref.current!;
    const bar = el.parentElement?.querySelector<HTMLElement>(":scope > .top");
    const read = () => set((was) => ((sky) => (was[0] === el.clientWidth && was[1] === el.clientHeight - sky ? was : [el.clientWidth, el.clientHeight - sky, sky]))(bar && getComputedStyle(bar).position === "absolute" ? bar.offsetHeight : 0));
    read();
    if (typeof ResizeObserver !== "function") return;
    const o = new ResizeObserver(read);
    o.observe(el);
    if (bar) o.observe(bar);
    return () => o.disconnect();
  }, []);
  return size;
}
/** Day by the light paper, night by the dark one: the sky follows the page. */
function useEnv(): Env {
  const [mode, set] = useState(currentMode);
  useEffect(() => {
    const on = () => set(currentMode());
    const q = matchMedia("(prefers-color-scheme: dark)");
    const o = new MutationObserver(on);
    q.addEventListener("change", on);
    o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => (q.removeEventListener("change", on), o.disconnect());
  }, []);
  return mode === "dark" ? "night" : "day";
}

const css = (n: number) => `${n.toFixed(2)}px`;

/** What moves by itself: the smoke, and who works. */
/** Its own beat: no two chimneys, and no two helpers, keep the same one. */
const beat = (key: string) => ((h) => ({ animationDuration: `${(key.endsWith("/smoke/body") ? 7 : 4.2) + (h % 7) * 0.5}s`, animationDelay: `${-(h % 53) / 7}s` }))([...key].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7));
const alive = (key: string) => (key.endsWith("/smoke/body") ? " puffs" : /\/(hammer|paint|read|carry)\/body$/.test(key) ? " busy" : "");

/** One picture. It is the same element for as long as it stands, so that it can walk. */
const Pic = memo(function Pic({ s, pack, here, sharp, far, fresh, late = false }: { s: Sprite; pack: Pack; /** Its sheet has come. */ here: boolean; sharp: boolean; far: boolean; fresh: boolean; /** And while the page stood here. */ late?: boolean }) {
  const e = sharp && s.e.full ? s.e.full : s.e;
  const sheet = pack.sheets[e.s]!, r = s.w / e.pw;
  return (
    <i
      data-k={s.key}
      class={`p-${s.kind}${s.rest ? " rest" : ""}${alive(s.key)}${far ? " far" : ""}${late ? " late" : fresh ? " in" : ""}`}
      style={{
        left: css(s.x), top: css(s.y), width: css(s.w), height: css(s.h), zIndex: s.z, ...(alive(s.key) ? beat(s.key) : {}),
        ...(here ? { backgroundImage: `url(${fileOf(sheet.f)})`, backgroundSize: `${css(sheet.w * r)} ${css(sheet.h * r)}`, backgroundPosition: `${css(-e.u * r)} ${css(-e.v * r)}` } : {}),
      }}
    />
  );
}, (a, b) => a.pack === b.pack && a.here === b.here && a.sharp === b.sharp && a.far === b.far && a.fresh === b.fresh && a.late === b.late && a.s.e === b.s.e && a.s.x === b.s.x && a.s.y === b.s.y && a.s.w === b.s.w && a.s.rest === b.s.rest && a.s.z === b.s.z);

/** The same out of focus, until its picture has come and lies over it. */
const Soft = memo(function Soft({ s, pack, env, gone }: { s: Sprite; pack: Pack; env: Env; gone: boolean }) {
  const o = pack.soft!, q = pack.sheets[s.e.s]!.q;
  if (!q) return null;
  const r = s.w / s.e.pw;
  return (
    <i
      class={`soft${s.rest ? " rest" : ""}${gone ? " gone" : ""}`}
      style={{
        left: css(s.x), top: css(s.y), width: css(s.w), height: css(s.h), zIndex: s.z, backgroundImage: `url(${fileOf(o[env].f)})`,
        backgroundSize: `${css(o[env].W * o.k * r)} ${css(o[env].H * o.k * r)}`, backgroundPosition: `${css(-(q[0] * o.k + s.e.u) * r)} ${css(-(q[1] * o.k + s.e.v) * r)}`,
      }}
    />
  );
}, (a, b) => a.pack === b.pack && a.env === b.env && a.gone === b.gone && a.s.e === b.s.e && a.s.x === b.s.x && a.s.y === b.s.y && a.s.w === b.s.w && a.s.rest === b.s.rest && a.s.z === b.s.z);
/** How long a picture takes to cover its shape. */
const FOCUS = 700;

/** Tasks as the land. `room`: the whole screen, beside the conversation, or a phone. */
export function LandPage({ room }: { room: "full" | "side" | "phone" }) {
  const box = useRef<HTMLElement>(null), roll = useRef<HTMLDivElement>(null), world = useRef<HTMLDivElement>(null);
  const [w, h, sky] = useSize(box);
  // The sky follows the theme and nothing else. When it turns, the land goes dark first and is drawn anew under it.
  const want = useEnv(), wanted = useRef(want), [env, setEnv] = useState(want), tint = useRef<HTMLDivElement>(null);
  wanted.current = want;
  const plays = useRef<Moments>(), M = (plays.current ??= new Moments());
  const [line, setLine] = useState<{ said: string; on: boolean }>({ said: "", on: false });
  const [pack, setPack] = useState(packNow);
  const [, again] = useReducer((n: number) => n + 1, 0);
  const [kept0] = useState(() => stays.get(winNow(room))), back = useRef(!kept0?.near || A.S.onHand?.land?.places.some((p) => placeKey(p) === kept0.near) ? kept0 : undefined);
  const [near, setNear] = useState(back.current?.near);
  const [cam, setCam] = useState<Cam>(back.current?.cam ?? { x: 0, y: 0, k: 1 });
  const [moving, setMoving] = useState(false);
  const [tip, setTip] = useState<string>();
  const top = useRef(back.current?.top ?? 0);
  const land = A.S.onHand?.land, list = A.S.onHand?.things?.list;

  useEffect(() => {
    if (pack) return;
    let gone = false;
    void getPack().then((p) => {
      if (gone) return;
      if (p) return setPack(p);
      giveUp();
    });
    return () => void (gone = true);
  }, []);
  const looked = useRef(false); // and has been since, though the link went and came back
  // The page is in front of the person: the first time in a day the home tidies the land.
  useEffect(() => {
    let on = false;
    const say = () => {
      const now = !document.hidden && A.status === "connected";
      if (document.hidden) looked.current = false;
      if (now !== on) A.send({ t: "things_look", on: (on = now), ...(now && looked.current ? { again: true as const } : {}) });
      if (now) looked.current = true;
    };
    say();
    document.addEventListener("visibilitychange", say);
    return () => {
      document.removeEventListener("visibilitychange", say);
      if (on) A.send({ t: "things_look", on: false });
    };
  }, [A.status === "connected"]);

  // What needs the person is the home's one answer (truth.ts), here in the order the way to the next takes.
  const stops = needsStops();
  const things = useMemo(() => new Map((list ?? []).map((x) => [x.id, x])), [list]);
  const autos = useMemo(() => new Map((list ?? []).flatMap((x) => (x.auto && (x.state === "needs_you" || x.state === "working") ? [[x.auto, x.state] as const] : []))), [list]);
  const asks: Ask[] = [];
  const autosAsk = new Set<string>();
  for (const x of [...things.values()].filter((x) => x.state === "needs_you")) {
    if (x.auto) autosAsk.add(x.auto);
    // Each question of it, as the count has them.
    for (const a of x.asks?.length ? x.asks : [undefined]) {
      const d = a?.decisionId ? A.S.decisions.get(a.decisionId) : undefined, task = a?.taskId ?? taskOf(x);
      if (d?.pending || d?.resolved) continue; // answered here, though the home has yet to say so
      asks.push({ id: x.id, key: a?.taskId ? `t:${a.taskId}` : a?.decisionId ?? x.id, ...(x.auto ? { keep: x.auto } : {}), name: nameOf(x), ask: d?.question || a?.short || d?.said || (a?.act ? t("land.st.act", a.act) : thingSays(x)), ...(d ? { d } : {}), open: () => open(x, task) });
    }
  }
  for (const a of askedOfNoThing(autosAsk)) ((d) => d?.pending || asks.push({ id: "", ...a, ...(d ? { d } : {}) }))(A.S.decisions.get(a.key));
  const turn = (a: Ask) => ((n) => (n < 0 && a.keep ? stops.findIndex((s) => s.keepId === a.keep) : n))(stops.findIndex((s) => s.key === a.key || (!!s.decisionId && (s.decisionId === a.d?.decisionId || s.decisionId === a.key))));
  const turns = new Map(asks.map((a) => [a, (turn(a) + 1 || Infinity) as number]));
  asks.sort((a, b) => (turns.get(a)! === turns.get(b)! ? 0 : turns.get(a)! - turns.get(b)!));
  // The one that is up stays until it is answered, put off, gone or turned: one that comes meanwhile only raises 还有 n 个, which
  // turns to the next, so each of them is one press away, whatever it stands on.
  const up = useRef<string>(), [, turnTo] = useReducer((n: number) => n + 1, 0);
  const from = asks.findIndex((a) => a.key === up.current);
  if (from > 0) asks.push(...asks.splice(0, from));
  const cause = (A.S.onHand?.truth?.causes ?? []).filter((c) => c.kind !== "limit").sort((a, b) => b.tasks.length - a.tasks.length)[0];

  function open(x: ThingView, task?: string) {
    if (x.auto) return openKeep(x.auto);
    if (task) A.openOver(task);
  }

  const text = Math.min(2, rootScale());
  // The scale and the columns are chosen when the page opens and when the window changes, never while someone looks.
  const rows = land ? 1 + Math.max(0, ...land.seats.map((s) => s.at[1])) : 0;
  const fitted = useRef<Fit | undefined>(kept0?.fit);
  const askIds = asks.map((a) => a.id).join("\n");
  const [cardH, setCardH] = useState(kept0?.cardH ?? 210);
  const tallest = useRef(0), roomH = (tallest.current = Math.max(tallest.current, cardH));
  // Swiped down, near a place, or come while the page is in somebody's hands: the question is a line at the edge.
  const [down, setDown] = useState(false), [upNear, setUpNear] = useState(false);
  const touched = useRef(-BUSY);
  const firstKey = asks[0]?.key;
  const turned = useRef(false), was = useRef<DecisionState>(), since = useRef(-Infinity);
  // "" is none: one that comes to a quiet land comes like any other; only what stood when the page opened is up at once.
  if (land && (firstKey ?? "") !== up.current) {
    // Answered here, the next one comes up; else, with a hand on the page or on a card, it is a line.
    const busy = !was.current?.pending && performance.now() - touched.current < BUSY;
    if (!turned.current && up.current !== undefined) if (down !== (busy && !!firstKey)) setDown(!down);
    up.current = firstKey ?? "";
    since.current = performance.now();
    turned.current = false;
  }
  was.current = asks[0]?.d;
  const hand = () => void (touched.current = performance.now());
  const edgeCard = w < NARROW_LAND;
  const folded = edgeCard && (near ? !upNear : down);
  const now = useMemo(() => {
    if (!pack || !land || !w || !h) return undefined;
    const narrow = w < NARROW_LAND, key = `${w}/${h}/${text}`;
    const i: PlanIn = { land, geo: pack.geo, w, h, narrow, unit: unitOf(w), text, asks: asks.length > 0, cause: !!cause };
    const f = fitted.current, same = f?.w === w && f.h === h;
    let p: Plan | undefined;
    if (same) p = f.plan && planOf(i, f.plan);
    else {
      const best = planOf(i), was = kept.get(key), again = was && best && planOf(i, was);
      p = again && holds(again, i) && best.S < again.S * 1.35 ? again : best;
    }
    fitted.current = { w, h, rows: same ? f.rows : rows, plan: p, held: same ? f.held : heldRows(land) };
    if (p) kept.set(key, p);
    return scene({ land, things, pack, env, w, h, near, asks: asks.map((a) => a.id), autos, cause: !!cause, text, rows: fitted.current.rows, held: fitted.current.held, folded, cardH, roomH, sky, ...(p ? { plan: p } : {}) });
  }, [pack, land, things, autos, env, w, h, near, askIds, !!cause, text, folded, cardH, sky]);
  // ---------- a task over the land (land-task.tsx)
  const over = A.route.name === "task" && overLand(A.route) ? A.route.id : undefined;
  const [held, hold] = useState(over), stood0 = useRef(over);
  if (over && held !== over) hold(over);
  useEffect(() => {
    if (over || !held) return;
    stood0.current = undefined;
    const at = `thing/${houseOf(held)?.id}`;
    const x = setTimeout(() => {
      hold(undefined);
      box.current?.querySelector<HTMLElement>(`[data-spot="${CSS.escape(at)}"]`)?.focus({ preventScroll: true });
    }, still() ? 0 : BACK + (w < BESIDE ? 140 : 0));
    return () => clearTimeout(x);
  }, [over, held]);
  // The question's card and who holds it are the window's: away while a task is open, and back only once its paper is gone and the
  // land stands. Never under a finger on the way, and pressed only when they are there.
  const [asksBack, setAsksBack] = useState<"away" | "comes" | "back" | "there">(over ? "away" : "there"), away = !!over || asksBack === "away";
  if (over && asksBack !== "away") setAsksBack("away");
  useEffect(() => {
    if (over || asksBack === "there" || asksBack === "back") return;
    if (still()) return setAsksBack("back");
    const settles = rose.current ? 2 * MOVE : leans.current.by ? MOVE : w < BESIDE ? BACK + 140 : BACK; // rolled back, glided back, or only the paper
    // The clock says when to look; the land says whether it stands: a busy computer draws the same move later.
    let x: ReturnType<typeof setTimeout>, was = NaN;
    const stands = (tries = 0) => {
      const r = roll.current, lean = r ? parseFloat(getComputedStyle(r).translate) || 0 : 0, top = r?.scrollTop ?? 0;
      if (tries < 60 && (Math.abs(lean) > 0.01 || top !== was)) (was = top), (x = setTimeout(() => stands(tries + 1), 32));
      else setAsksBack("comes");
    };
    // So with the card: it is pressed once it is wholly there, not once it should be.
    const there = (tries = 0) => {
      const c = cardBox.current;
      if (tries < 60 && c && +getComputedStyle(c).opacity < 1) x = setTimeout(() => there(tries + 1), 16);
      else setAsksBack("back");
    };
    x = asksBack === "comes" ? setTimeout(there, COMES) : setTimeout(stands, settles + 8);
    return () => clearTimeout(x);
  }, [over, asksBack]);
  const houseOf = (id: string) => [...things.values()].find((x) => x.main === id || x.tasks.includes(id));
  const beside0 = w >= BESIDE, pw = panelWidth(w);
  const one = over ?? held, house = (one && now?.spots.find((s) => s.kind === "thing" && s.id === houseOf(one)?.id)) || undefined;
  const hx = house && cam.x + (house.x + house.w / 2) * cam.k, hy = house && cam.y + (house.y + house.h / 2) * cam.k - top.current;
  const room1 = w - pw - EDGE;
  // Said once for each house, when it opens: what happens on the land meanwhile moves nothing. One that is in view beside the
  // panel moves nothing either; one that isn't is brought well inside what is left.
  /** How far the land rolled by itself to show a house; on the way out it rolls back, unless somebody rolled it since. */
  const rose = useRef<{ from: number; to: number }>();
  useEffect(() => {
    const r = rose.current;
    if (over || !r) return;
    rose.current = undefined;
    if (roll.current && Math.abs(roll.current.scrollTop - r.to) < 4) roll.current.scrollTo({ top: r.from, behavior: still() ? "instant" : "smooth" });
  }, [over]);
  const leans = useRef({ id: "", w: 0, by: 0 }), by = leans.current;
  if (!held) by.id = "", (by.by = 0);
  else if (over && house && (by.id !== over || by.w !== w)) {
    const half = Math.max(near ? 90 : 80, (house.w * cam.k) / 2); // with its name under it
    const seen = hx! + by.by - half > 8 && hx! + by.by + half < room1 - 8;
    leans.current = { id: over, w, by: !beside0 ? 0 : seen ? by.by : -Math.round(Math.max(0, hx! - room1 * 0.62)) };
    // Opened from the list beside the map, or by its address: the house comes into view up and down too.
    if (beside0 && roll.current && !near && (hy! < 60 || hy! > h - 60)) {
      const y = Math.max(0, Math.min(roll.current.scrollHeight - h, top.current + hy! - h * 0.45));
      rose.current ??= { from: top.current, to: y };
      rose.current.to = y;
      roll.current.scrollTo({ top: y, behavior: stood0.current === over || still() ? "instant" : "smooth" });
    }
  }
  // Come by its address, or back from the whole page: the land stands leaned already.
  const [atOnce, setAtOnce] = useState(!!over);
  useEffect(() => {
    if (!atOnce || !house) return;
    const x = setTimeout(() => setAtOnce(false), 120);
    return () => clearTimeout(x);
  }, [atOnce, !!house]);
  const lean = over && beside0 ? leans.current.by : 0;
  A.landUp = landShown;
  // The place that was open has nothing left: back to the whole land.
  useEffect(() => {
    if (near && land && !land.places.some((p) => placeKey(p) === near)) home();
  }, [land]);
  const words = useRef<HTMLDivElement>(null);
  const left = useRef(0);
  const sized = useRef("");
  useLayoutEffect(() => {
    if (!w || !h) return;
    const was = sized.current;
    sized.current = `${w}/${h}`;
    if (was && was !== sized.current) setNear((n) => (n ? (setCam({ x: 0, y: 0, k: 1 }), undefined) : n));
  }, [w, h]);
  // Come back to, it stands where it was left, before it is seen.
  useLayoutEffect(() => {
    if (!now || !back.current || !roll.current) return;
    roll.current.scrollTop = back.current.top;
    left.current = back.current.left;
    back.current = undefined;
  }, [!!now]);
  const leave = useRef<() => void>();
  leave.current = () => void (A.landOn && stays.set(winNow(room), { near, cam, top: top.current, left: left.current, cardH, fit: fitted.current }));
  useLayoutEffect(() => () => leave.current!(), []);

  // ---------- pictures: drawn once they are all there, and later ones when they come
  const files = useMemo(() => {
    if (!now || !pack) return [];
    const f = new Set(now.tiles.map((x) => x.f));
    for (const s of [...now.sprites, ...now.peek]) f.add(pack.sheets[s.e.s]!.f);
    return [...f];
  }, [now]);
  // What the moments need, and at a turn of the theme the other sky's pictures, both fetched before anything moves.
  const sheetsOf = (keys: readonly string[], e: Env) => [...new Set(keys.flatMap((k) => ((p) => (p ? [p.body, ...(p.shade ? [p.shade] : [])].map((x) => pack!.sheets[x.s]!.f) : []))(pack?.pieces[k]?.[e])))];
  const seen = useRef(false);
  // It stands as soon as its shapes do, out of focus; each picture then comes over its own, what asks first first.
  const soft = pack?.soft?.[env].f;
  const ready = seen.current || (files.length > 0 && ((!!soft && hasFile(soft)) || files.every(hasFile)));
  const upAt = useRef(Infinity);
  if (ready) {
    if (!seen.current) upAt.current = performance.now();
    (seen.current = true), (toldLost = false);
  }
  need = soft ? [soft] : files;
  const lately = (f: string) => cameAt(f) > upAt.current && performance.now() - cameAt(f) < FOCUS;
  const blur = (f: string) => !!soft && hasFile(soft) && (!hasFile(f) || lately(f));
  useEffect(() => {
    if (ready) return;
    const late = setTimeout(giveUp, PATIENCE);
    return () => clearTimeout(late);
  }, [ready]);
  const nowRef = useRef<Scene>();
  nowRef.current = now;
  useEffect(() => {
    if (ready && !still()) for (const f of sheetsOf(FX, env)) void getFile(f);
  }, [ready, env]);
  const other = useRef<(e: Env) => string[]>();
  other.current = (e) => {
    if (!now || !pack || !land) return [];
    const f = fitted.current!, s = scene({ land, things, pack, env: e, w, h, near, asks: asks.map((a) => a.id), autos, cause: !!cause, text, rows: f.rows, held: f.held, folded, cardH, roomH, sky, ...(f.plan ? { plan: f.plan } : {}) });
    return [...new Set([...s.tiles.map((x) => x.f), ...[...s.sprites, ...s.peek].map((x) => pack.sheets[x.e.s]!.f)])];
  };
  useEffect(() => {
    if (want === env) return;
    let gone = false;
    const swap = () => flushSync(() => setEnv(wanted.current)); // as it is by then: a theme can turn back
    if (!ready) return swap();
    void Promise.all(other.current!(want).map(getFile)).then(() => {
      if (gone) return;
      if (still() || document.hidden || !tint.current || !world.current) return swap();
      M.dusk({ night: want === "night", tint: tint.current, world: world.current, swap, then: settled });
    });
    return () => void (gone = true);
  }, [want, env, ready]);
  const sharp = useMemo(() => (near && now && pack ? [...new Set(now.sprites.flatMap((s) => (s.place === near && s.e.full ? [pack.sheets[s.e.full.s]!.f] : [])))] : []), [now, near]);
  useEffect(() => {
    if (!soft || hasFile(soft)) return;
    let gone = false;
    void getFile(soft).then(() => gone || again(0));
    return () => void (gone = true);
  }, [soft]);
  useEffect(() => {
    let gone = false, tick: ReturnType<typeof setTimeout> | undefined, tidy: ReturnType<typeof setTimeout> | undefined, retry: ReturnType<typeof setTimeout> | undefined;
    // Those that come together are drawn together, and once the last has covered its shape the shapes go.
    const came = () => {
      if (gone) return;
      tick ??= setTimeout(() => ((tick = undefined), again(0)), 60);
      clearTimeout(tidy);
      tidy = setTimeout(() => again(0), FOCUS + 80);
    };
    if (!moving && sharp.some((f) => !hasFile(f))) void Promise.all(sharp.map(getFile)).then(() => gone || again(0));
    const wants = () => {
      const l = files.filter((f) => !hasFile(f));
      if (!l.length) return;
      // From what asks first outward: a browser fetches them in the order it was asked.
      const eye = nowRef.current?.sprites.find((s) => s.id && s.id === asks[0]?.id) ?? { x: w / 2, y: h / 3 }, far = new Map<string, number>();
      for (const s of nowRef.current?.sprites ?? []) ((f, d) => d < (far.get(f) ?? Infinity) && far.set(f, d))(pack!.sheets[s.e.s]!.f, Math.hypot(s.x - eye.x, s.y - eye.y));
      l.sort((a, b) => (far.get(a) ?? 0) - (far.get(b) ?? 0));
      void Promise.all(l.map((f) => getFile(f).then(came))).then(() => {
        if (!gone && files.some((f) => !hasFile(f))) retry = setTimeout(wants, AGAIN);
      });
    };
    wants();
    return () => ((gone = true), clearTimeout(tick), clearTimeout(tidy), clearTimeout(retry));
  }, [files, sharp, moving]);
  const crisp = !moving && sharp.length > 0 && sharp.every(hasFile);

  // ---------- what happened: one moment of it, one line for the rest (moments.ts)
  const [front, setFront] = useState(0);
  const knew = useRef<Seen>(), asked = useRef(false), rest = useRef<Happened[]>([]), hush = useRef<ReturnType<typeof setTimeout>>();
  const tell = (l: readonly Happened[], ms: number, away = false) => {
    const said = told(l, t, away);
    if (!said) return;
    clearTimeout(hush.current);
    setLine({ said, on: true });
    hush.current = setTimeout(() => setLine((x) => ({ ...x, on: false })), ms);
  };
  const settled = () => {
    const l = rest.current;
    rest.current = [];
    if (l.length) tell(l, 3600);
  };
  useEffect(() => {
    // What a hand, a wheel or a key does comes first: the land is at once as it should be.
    const stop = (e: Event) => e.isTrusted && M.stop();
    const on = ["pointerdown", "wheel", "keydown"] as const;
    for (const k of on) document.addEventListener(k, stop, { capture: true, passive: true });
    const away = () => {
      if (!document.hidden) return setFront((n) => n + 1);
      M.stop();
      if (knew.current) keepSeen(knew.current);
    };
    document.addEventListener("visibilitychange", away);
    return () => {
      for (const k of on) document.removeEventListener(k, stop, { capture: true });
      document.removeEventListener("visibilitychange", away);
      clearTimeout(hush.current);
      M.stop();
      if (knew.current) keepSeen(knew.current);
    };
  }, []);
  /** What is new since this device last looked. In a window nobody sees nothing plays and nothing is taken as seen: it is told once, on coming back. */
  const news = (): Happened[] => {
    if (!ready || !list || cut || document.hidden) return [];
    const before = knew.current, last = before ? undefined : lastSeen(), l = before || last ? happened(before ?? last!.seen, list) : [];
    knew.current = looks(list);
    if (l.length || !before) keepSeen(knew.current);
    const left = hidden.current || last?.at;
    hidden.current = 0;
    if (!left) return l;
    tell(l, 6000, Date.now() - left > AWAY);
    return [];
  };
  const hidden = useRef(0);
  useEffect(() => {
    const on = () => document.hidden && (hidden.current = Date.now());
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);

  // ---------- what changed walks from where it stood
  const named = useRef<ReturnType<typeof placed>>(new Map());
  const stood = useRef<{ at: Map<string, Sprite>; near?: string; w: number; env: Env }>();
  const fresh = (k: string) => !!stood.current && stood.current.w === w && stood.current.near === near && !stood.current.at.has(k);
  useLayoutEffect(() => {
    if (!now || !ready) return;
    const l = news(), had = asked.current;
    asked.current = asks.length > 0;
    const was = stood.current;
    stood.current = { at: new Map(now.sprites.map((s) => [s.key, s])), near, w, env };
    if (!was || was.w !== w || !world.current) return;
    let slip = 0;
    if (was.near === near && !(near && !now.narrow) && roll.current && roll.current.scrollTop > 40) {
      // A place above grew: what is being looked at stays under the eye.
      const y = roll.current.scrollTop;
      const eye = now.sprites.filter((s) => s.kind === "thing" && (was.at.get(s.key)?.y ?? -1) >= y).sort((a, b) => was.at.get(a.key)!.y - was.at.get(b.key)!.y)[0];
      if (eye) roll.current.scrollTop = y + (slip = eye.y - was.at.get(eye.key)!.y);
    }
    const id = asks[0]?.id, card = cardBox.current, quiet = !near && !M.playing && performance.now() - touched.current > BUSY && performance.now() - M.last > BREATH && !still();
    const lead = l.length ? leads(l, { asked: had, first: id && !folded && card && !still() && was.near === near ? id : undefined, quiet, stands: (x) => was.at.has(`${x}/t/body`) && stood.current!.at.has(`${x}/t/body`) }) : undefined;
    const settles = new Set(l.map((x) => x.id));
    if (l.length && M.playing && !(lead?.kind === "ask" && M.playing !== "ask")) rest.current.push(...l);
    else if (lead) {
      if (M.playing) M.stop();
      const o = { id: lead.id, now, pack: pack!, env, world: world.current, then: settled };
      if (lead.kind === "ask") edgeCard && look("left", true), M.ask({ ...o, was: was.at, card: card!, roll: roll.current!, sky });
      else if (!M.done({ ...o, was: was.at.get(`${lead.id}/t/body`)!, view: [roll.current!.scrollTop, h] })) settles.delete(lead.id);
      tell(l, l.length > 1 ? 3600 : 2600);
    } else if (l.length) tell(l, l.length > 1 ? 3600 : 2600);
    if (still() || M.playing || was.near !== near) return; // while a moment plays, all else settles; near and back have their own
    const walk = (el: HTMLElement, x: number, y: number, k = 1) => (Math.abs(x) > 0.5 || Math.abs(y) > 0.5 || Math.abs(k - 1) > 0.01) && el.animate([{ transformOrigin: "0 0", transform: `translate(${x}px,${y}px) scale(${k})` }, { transformOrigin: "0 0", transform: "none" }], { duration: MOVE, easing: EASE });
    for (const el of world.current.querySelectorAll<HTMLElement>("i[data-k]")) {
      const s = stood.current.at.get(el.dataset.k!), p = was.at.get(el.dataset.k!);
      if (s && p && !(s.id && settles.has(s.id))) walk(el, p.x - s.x, p.y - s.y + slip, p.w / s.w); // what a moment showed is where it belongs, at once
    }
    // Its name goes with it: from where that stood, by the same curve.
    for (const [k, n] of placed(words.current)) {
      const p = named.current.get(k);
      if (!p) n.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: EASE });
      else if (Math.abs(p.x - n.x) > 0.5 || Math.abs(p.y - n.y + slip) > 0.5) n.el.animate([{ translate: `${p.x - n.x}px ${p.y - n.y + slip}px` }, { translate: "0 0" }], { duration: MOVE, easing: EASE });
    }
  }, [now, ready, front]);

  // ---------- near, and back
  const focus = useRef<string>();
  const trip = useRef<Trip>(), aim = useRef<Cam>();
  if (now?.aim) aim.current = now.aim;
  /** Both drawings stand under one camera, the nearer over the further: `c` is how near it is. */
  const arrive = (t: Trip, at: 0 | 1) => {
    if (trip.current !== t) return;
    if ((at === 1) === t.toNear) return endTrip();
    // Turned round: what it left comes back in, in the very same place.
    t.back = true;
    setNear(at ? t.place : undefined);
  };
  const endTrip = () => {
    const t = trip.current;
    trip.current = undefined;
    if (!t) return;
    t.run?.forEach((a) => a.cancel());
    t.ghost.remove();
    inner.current?.removeAttribute("data-trip");
    if (!inner.current) return setMoving(false);
    for (const n of [inner.current, ...fading(t, inner.current).map(([n]) => n)]) n.style.transform = n.style.opacity = "";
    setMoving(false);
  };
  const inner = useRef<HTMLDivElement>(null);
  const setOff = (place: string, toNear: boolean, held?: true) => {
    if (trip.current && trip.current.place !== place) endTrip();
    const was = trip.current, el = inner.current!, c = was ? depth(was) : toNear ? 0 : 1;
    was?.run?.forEach((a) => a.cancel());
    const ghost = document.createElement("div"), copy = el.cloneNode(true) as HTMLElement, from = roll.current!.scrollTop;
    copy.style.cssText += `;position:absolute;left:0;right:0;top:${-from}px;transform:none;opacity:1`;
    copy.removeAttribute("data-trip");
    copy.querySelector(".land-list")?.remove();
    for (const n of copy.querySelectorAll(".late, .in")) n.classList.remove("late", "in"); // it stands there already, and comes no second time
    ghost.className = `land-ghost${toNear ? "" : " over"}`;
    ghost.setAttribute("aria-hidden", "true");
    ghost.append(copy);
    was?.ghost.remove();
    box.current!.append(ghost);
    // Its smoke goes on where it was.
    const beats = (n: HTMLElement) => n.getAnimations({ subtree: true }).filter((a) => a instanceof CSSAnimation && /^land-(puff|busy)$/.test(a.animationName));
    const going = new Map(beats(el).map((a) => [((a.effect as KeyframeEffect).target as HTMLElement).dataset.k, a.startTime]));
    for (const a of beats(copy)) ((t) => t != null && (a.startTime = t))(going.get(((a.effect as KeyframeEffect).target as HTMLElement).dataset.k));
    look(""); // the ground under it is about to go: it comes up again where the land has come to rest
    trip.current = { place, toNear, c, ghost, copy, k: 1, x: 0, y: 0, far: toNear ? from : left.current, near: toNear ? 0 : from, ...(held ? { held } : {}) };
    setMoving(true);
  };
  useLayoutEffect(() => {
    const t = trip.current, el = inner.current;
    if (!t || !el || !roll.current || !now) return;
    if (t.back || (near === t.place) !== t.toNear) {
      roll.current.scrollTop = near ? t.near : t.far;
      return endTrip();
    }
    if (t.set) return;
    const a = aim.current!;
    t.set = true;
    roll.current.scrollTop = t.toNear ? 0 : t.far;
    if (!t.toNear) t.far = roll.current.scrollTop;
    (t.k = a.k), (t.x = a.x), (t.y = a.y + sky - t.near + a.k * (t.far - sky));
    el.dataset.trip = t.toNear ? "near" : "far";
    t.copy.dataset.trip = t.toNear ? "far" : "near";
    if (t.held) pose(t, el, t.c);
    else travel(t, el, t.toNear ? 1 : 0, () => arrive(t, t.toNear ? 1 : 0));
  }, [near, now]);
  // A wide page is gone nearer to by one move of the whole land: its words go with it, each from where its thing was.
  const camWas = useRef<{ cam: Cam; near?: string; copy?: HTMLElement }>({ cam });
  useLayoutEffect(() => {
    const was = camWas.current, el = words.current;
    camWas.current = { cam, near };
    if (was.near === near || !el || now?.narrow || still()) return void was.copy?.remove();
    const here = placed(el), to = (p: { x: number; y: number }, a: Cam, b: Cam) => ({ x: b.x + ((p.x - a.x) / a.k) * b.k, y: b.y + ((p.y - a.y) / a.k) * b.k });
    for (const [k, n] of here) {
      const p = named.current.get(k), from = p ?? to(n, cam, was.cam);
      n.el.animate([{ translate: `${from.x - n.x}px ${from.y - n.y}px` }, { translate: "0 0" }], { duration: MOVE, easing: EASE });
      if (!p) n.el.animate([{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1, offset: 0.7 }, { opacity: 1 }], { duration: MOVE });
    }
    if (!was.copy) return;
    el.after(was.copy);
    for (const [k, n] of placed(was.copy)) {
      if (here.has(k)) { n.el.remove(); continue; }
      const p = to(n, was.cam, cam);
      n.el.animate([{ opacity: 1, translate: "0 0" }, { opacity: 0, offset: 0.45 }, { opacity: 0, translate: `${p.x - n.x}px ${p.y - n.y}px` }], { duration: MOVE, easing: EASE, fill: "forwards" });
    }
    setTimeout(() => was.copy!.remove(), MOVE);
  }, [near, cam]);
  const settle = useCallback((c: Cam) => {
    if (words.current && !still()) camWas.current.copy = words.current.cloneNode(true) as HTMLElement;
    setCam(c);
    setTip(undefined);
    if (still()) return;
    setMoving(true);
  }, []);
  useEffect(() => {
    if (!moving || now?.narrow) return;
    const x = setTimeout(() => setMoving(false), MOVE + 20);
    return () => clearTimeout(x);
  }, [moving, near]);
  useEffect(() => {
    if (near && !moving && !still() && world.current && nowRef.current) M.hello(world.current, nowRef.current.sprites.filter((s) => s.place === near), nowRef.current.S);
  }, [moving, near]);
  useLayoutEffect(() => {
    if (moving || !focus.current) return;
    box.current?.querySelector<HTMLElement>(`[data-spot="${CSS.escape(focus.current)}"]`)?.focus({ preventScroll: true });
    // Gone near by a key: the place's own button went with the whole land, so the first thing there has the keyboard.
    if (near && !box.current?.querySelector(".land-spot:focus")) box.current?.querySelector<HTMLElement>(".land-spot, .land-back")?.focus({ preventScroll: true });
    focus.current = undefined;
  }, [moving, near]);
  const go = (p: string, key?: string, held?: true) => {
    if (!now || (trip.current?.held && !held)) return;
    if (!trip.current) left.current = roll.current?.scrollTop ?? 0;
    focus.current = key;
    setUpNear(false);
    setTip(undefined);
    if (now.narrow) {
      if (still()) roll.current && (roll.current.scrollTop = 0);
      else setOff(p, true, held);
      return setNear(p);
    }
    setNear(p);
    const b = now.boxes.get(p);
    if (b) settle(camFor(b, now.S, w, h, left.current, p.startsWith("auto:")));
  };
  const home = useCallback((held?: true) => {
    if (!near || (trip.current?.held && held !== true)) return;
    focus.current = near;
    const y = left.current;
    if (nowRef.current?.narrow) {
      if (still()) requestAnimationFrame(() => roll.current && (roll.current.scrollTop = y));
      else setOff(near, false, held === true || undefined);
      return setNear(undefined);
    }
    setNear(undefined);
    settle({ x: 0, y: 0, k: 1 });
    requestAnimationFrame(() => roll.current && (roll.current.scrollTop = y));
  }, [near]);
  useEffect(() => {
    if (!near) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || A.sheet || overLand(A.route)) return;
      e.preventDefault();
      e.stopPropagation();
      home();
    };
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
  }, [home]);
  // ---------- what a hand tries on a map: two fingers apart, or two taps on open ground, go near; together, or two taps, back
  const under = (x: number, y: number) => {
    const r = roll.current!.getBoundingClientRect(), px = x - r.left, py = y - r.top - sky + roll.current!.scrollTop;
    return [...(now?.boxes ?? [])].find(([, b]) => px >= b.x - 8 && px <= b.x + b.w + 8 && py >= b.y - 8 && py <= b.y + b.h + 8)?.[0];
  };
  const hands = useRef<{ under: typeof under; go: typeof go; home: typeof home; near?: string; narrow: boolean }>();
  hands.current = { under, go, home, ...(near ? { near } : {}), narrow: !!now?.narrow };
  useEffect(() => {
    const el = roll.current;
    if (!el) return;
    let two: { d: number; x: number; y: number; place?: string; on?: boolean; s: number; v: number; t: number } | undefined;
    const span = (e: TouchEvent) => Math.hypot(e.touches[0]!.clientX - e.touches[1]!.clientX, e.touches[0]!.clientY - e.touches[1]!.clientY);
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      const t = trip.current, x = (e.touches[0]!.clientX + e.touches[1]!.clientX) / 2, y = (e.touches[0]!.clientY + e.touches[1]!.clientY) / 2;
      // One that is on its way is taken in hand where it is.
      if (t?.set && !t.held) (t.c = depth(t)), t.run?.forEach((a) => a.cancel()), (t.run = undefined), (t.held = true), pose(t, inner.current!, t.c);
      const place = hands.current!.near ?? hands.current!.under(x, y);
      two = { d: span(e) || 1, x, y, s: 1, v: 0, t: performance.now(), ...(place ? { place } : {}), ...(t ? { on: true } : {}) };
      el.addEventListener("touchmove", move, { passive: false });
    };
    let base = 0;
    const move = (e: TouchEvent) => {
      if (!two || e.touches.length < 2) return;
      if (e.cancelable) e.preventDefault();
      const s = span(e) / two.d, now = performance.now();
      two.v = two.v * 0.5 + ((s - two.s) / Math.max(8, now - two.t)) * 0.5;
      (two.s = s), (two.t = now);
      const h = hands.current!;
      if (!h.narrow) {
        // The whole land gives a little under the fingers; let go, it goes there or springs back.
        const k = 1 + give(s - 1, 0.6), r = el.getBoundingClientRect(), n = inner.current!;
        n.style.transformOrigin = `${two.x - r.left}px ${two.y - r.top + el.scrollTop}px`;
        n.style.transform = `scale(${k.toFixed(4)})`;
        return;
      }
      if (!two.on) {
        if (!two.place || Math.abs(s - 1) < 0.03 || (h.near ? s > 1 : s < 1)) return;
        two.on = true;
        two.d = span(e);
        flushSync(() => (h.near ? h.home(true) : h.go(two!.place!, undefined, true)));
        base = trip.current?.c ?? 0;
        return;
      }
      const t = trip.current;
      if (!t?.set) return;
      const from = 1 + (t.k - 1) * base, c = (from * s - 1) / (t.k - 1);
      pose(t, inner.current!, c < 0 ? give(c, 0.3) : c > 1 ? 1 + give(c - 1, 0.3) : c);
    };
    const end = (e: TouchEvent) => {
      if (!two || e.touches.length > 1) return;
      const h = hands.current!, { s, v, place, x, y } = two, t = trip.current;
      two = undefined;
      el.removeEventListener("touchmove", move);
      if (!h.narrow) {
        const n = inner.current!, k = n.style.transform;
        n.style.transform = "";
        if (k && !still()) n.animate([{ transform: k }, { transform: "scale(1)" }], { duration: MOVE, easing: EASE });
        if (h.near ? s < 0.88 : s > 1.12) h.near ? h.home() : ((p) => p && h.go(p))(place ?? h.under(x, y));
        return;
      }
      if (!t?.held) return;
      delete t.held;
      const at = Math.abs(v) > 0.0012 ? (v > 0 ? 1 : 0) : t.c > 0.45 ? 1 : 0;
      travel(t, inner.current!, at, () => arrive(t, at));
    };
    el.addEventListener("touchstart", start, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => (el.removeEventListener("touchstart", start), el.removeEventListener("touchmove", move), el.removeEventListener("touchend", end), el.removeEventListener("touchcancel", end));
  }, []);
  const tapped = useRef({ t: -1e9, x: 0, y: 0 });
  const onGround = (e: MouseEvent) => {
    if ((e.target as Element).closest("button, a, .land-card")) return void (tapped.current.t = -1e9);
    const was = tapped.current, t = performance.now();
    tapped.current = { t, x: e.clientX, y: e.clientY };
    if (t - was.t > 340 || Math.hypot(e.clientX - was.x, e.clientY - was.y) > 28) return;
    tapped.current.t = -1e9;
    if (near) return home();
    const p = under(e.clientX, e.clientY);
    if (p) go(p);
  };
  // The thing itself gives under the finger, its name with it, in the frame it is touched.
  const give0 = useRef<HTMLElement[]>([]);
  const press = (e: PointerEvent) => {
    const k = (e.target as Element).closest<HTMLElement>(".land-spot")?.dataset.spot;
    if (!k || !world.current || (e.pointerType === "mouse" && e.button)) return;
    const [kind, ...id] = k.split("/"), of = kind === "thing" || kind === "auto" ? id.join("/") : k, q = CSS.escape(of);
    give0.current = [...world.current.querySelectorAll<HTMLElement>(kind === "thing" ? `[data-k^="${q}/"]:not([data-k^="${q}/pad"])` : kind === "auto" ? `[data-k^="auto/${q}/"]` : `[data-k^="mark/${q}/"]`), ...(words.current?.querySelectorAll<HTMLElement>(`[data-w="${q}"]`) ?? [])];
    for (const n of give0.current) n.classList.add("pressed");
  };
  const release = () => (give0.current.forEach((n) => n.classList.remove("pressed")), (give0.current = []));

  // An open place larger than the window is moved by hand.
  const downAt = useRef([0, 0]);
  const drag = useRef<{ x: number; y: number; id: number }>();
  const pan = (dx: number, dy: number) => near && now && !now.narrow && !moving && setCam((c) => ((b) => (b ? panned(c, b, w, h, left.current, dx, dy) : c))(now.boxes.get(near)));

  // ---------- the words
  const names = new Map((land?.places ?? []).map((p) => [placeKey(p), (p.kind === "auto" && A.S.onHand?.keeps?.find((k) => k.id === p.id)?.title) || p.name]));
  const inPlace = (key: string) => [...things.values()].filter((x) => !x.auto && x.place && placeKey(x.place) === key && x.state !== "done");
  // Only what stands here is counted, in the state it stands in: the things, and the Autos that work.
  const stands = (land?.seats ?? []).flatMap((s) => things.get(s.id) ?? []);
  const counts = {
    working: stands.filter((x) => x.state === "working").length + [...autos.values()].filter((s) => s === "working").length,
    waiting: stands.filter((x) => x.state === "waiting" || (x.state === "stopped" && !x.left)).length,
    failed: stands.filter((x) => x.state === "failed").length,
  };
  const say = asks.length ? A.L.n("land.say.needs", asks.length, asks.length) : list?.length || land?.slope.length ? t("land.say.none") : t("land.say.empty");
  // The link is down: what stands here is the last that was known, and says so in the list's own words.
  const cut = ["back", "restarting", "lost"].includes(A.link()) ? A.summary() : "";
  // On a phone what happened is said in the place of the counts, over no roof; further down the page, on a plate of its own.
  const inHead = line.on && !!now?.narrow && !near && top.current < 60;
  const at = (x: number, y: number) => ({ left: css(cam.x + x * cam.k), top: css(cam.y + y * cam.k) });
  const first = asks[0];
  const pinned = !!now?.card.pinned && !!first && !(near && !edgeCard) && !away; // the opened task asks for itself

  // What asks out of sight is said at the edge, by name; a press goes there.
  type Edges = { up: [Ask, number][]; down: [Ask, number][]; beside: number };
  const edgesAt = (top: number): Edges => {
    const l: Edges = { up: [], down: [], beside: 0 };
    if (!now || near || edgeCard || away) return l;
    const cardSeen = pinned || (now.card.y < top + h - 80 && now.card.y + 200 > top);
    for (const a of asks) {
      if (a === first && cardSeen) continue;
      const s = now.spots.find((s) => (a.keep ? (s.kind === "auto" && s.id === a.keep) || (s.kind === "place" && s.id === `auto:${a.keep}`) : s.kind === "thing" && s.id === a.id));
      if (!s) continue;
      if (s.y + s.h < top + 40) l.up.push([a, s.y]);
      else if (s.y + s.h * 0.6 > top + h) l.down.push([a, s.y]);
    }
    // The words at the edge keep clear of the card: beside it, in the middle of what is left.
    l.beside = !first ? 0 : pinned ? w - now.card.w - 36 : now.card.y < top + h && now.card.y + cardH > top + h - 90 ? now.card.x : 0;
    return l;
  };
  const edges = edgesAt(top.current), beside = edges.beside;
  // Drawn anew only when what the edges say changes: a finger moves the land, and nothing is worked out for it.
  const says = (e: Edges, y: number) => `${e.up.map(([a]) => a.key)}|${e.down.map(([a]) => a.key)}|${e.beside}|${line.on && y < 60}`;
  const scrolled = useRef<(y: number) => void>();
  scrolled.current = (y) => ((was) => ((top.current = y), says(edgesAt(y), y) !== was && again(0)))(says(edges, top.current));

  // The question can be answered on its card: today's own answers, where the list offers them; else only the way to it.
  const cardBox = useRef<HTMLDivElement>(null);
  // At a phone's edge the card is a tray with two places: up, and down to its name and the first line of what it asks.
  const isTray = edgeCard && pinned, tray = useRef<Slide>(), rests = useRef({ n: 0, h: 0 }), foldTo = useRef<(n: number) => void>();
  const judged = useRef<string>();
  const fold = (n: number) => (near ? setUpNear(!n) : setDown(!!n));
  foldTo.current = (n) => ((rests.current.n = n), fold(n)); // a finger let go: it is on its way there already
  useLayoutEffect(() => {
    const el = cardBox.current;
    if (!isTray || !el) return;
    const s = (tray.current = slide(el, { rest: () => [0, el.offsetHeight - firstLine(el)], to: (n) => foldTo.current!(n) }));
    rests.current = { n: folded ? 1 : 0, h: el.offsetHeight };
    s.glide(rests.current.n, { now: true });
    return () => (s.end(), (tray.current = undefined));
  }, [isTray]);
  useLayoutEffect(() => {
    const n = cardBox.current?.offsetHeight, r = rests.current;
    if (n && Math.abs(n - cardH) > 2) setCardH(n);
    if (!tray.current || !n) return;
    // One that would leave the land less than half of what the bar leaves comes down to its first line; the land is what was opened.
    // (Measured at the frame: a long question has been said short by then.)
    if (judged.current !== firstKey && !near) (judged.current = firstKey), requestAnimationFrame(() => h - (cardBox.current?.offsetHeight ?? 0) < h / 2 && !folded && setDown(true));
    firstLine(cardBox.current!);
    const to = folded ? 1 : 0, by = r.h ? n - r.h : 0;
    r.h = n;
    if (folded) cardBox.current!.querySelector(".lc-in")!.scrollTop = 0; // down, it is its first line
    if (r.n !== to) (r.n = to), tray.current.glide(to);
    else if (by) tray.current.glide(to, to ? { now: true } : { by });
  });
  // ---------- the partner over the tray's edge: where the ground is open, at the left or the right; never before a name or what asks
  const peeks = useRef<{ at: "" | "left" | "right"; busy: number[][]; t?: ReturnType<typeof setTimeout> }>({ at: "", busy: [] });
  const hides = (at: "left" | "right") => {
    const l = now!.peek, x0 = Math.min(...l.map((s) => s.x)), x1 = Math.max(...l.map((s) => s.x + s.w)), y0 = Math.min(...l.map((s) => s.y)), el = cardBox.current!;
    const dx = at === "left" ? 0 : now!.card.w - x1 - x0, edge = h - (folded ? firstLine(el) : el.offsetHeight), y = roll.current!.scrollTop, left = now!.card.x + dx;
    return { dx, by: peeks.current.busy.some(([a, b, c, d]) => a! < left + x1 && b! > left + x0 && c! - y < edge && d! - y > edge + y0) };
  };
  const look = (at: "" | "left" | "right", atOnce = false): void => {
    const el = cardBox.current?.querySelector<HTMLElement>(".lp"), p = peeks.current;
    if (!el || (p.at === at && el.classList.contains("up") === !!at)) return;
    if (at && p.at && p.at !== at) return look(""), lookSoon(240); // it goes down here before it comes up there
    p.at = at;
    if (at) el.style.left = css(hides(at).dx);
    if (atOnce) (el.style.transition = "none"), el.classList.toggle("up", !!at), el.offsetTop, (el.style.transition = "");
    else el.classList.toggle("up", !!at);
  };
  const choose = useRef<() => void>();
  choose.current = () => {
    if (away) return look(""); // a task is open (D1297): the card is away, and who holds it
    if (!isTray || !now || !ready || !cardBox.current || !words.current) return;
    if (M.playing || moving) return lookSoon(300);
    const o = words.current.getBoundingClientRect();
    peeks.current.busy = [
      ...[...words.current.querySelectorAll("[data-w]")].map((n) => n.getBoundingClientRect()).map((r) => [r.left - o.left, r.right - o.left, r.top - o.top, r.bottom - o.top]),
      ...now.spots.filter((s) => s.kind === "thing" && things.get(s.id)?.state === "needs_you").map((s) => [s.x, s.x + s.w, s.y, s.y + s.h]),
    ];
    look((["left", "right"] as const).find((at) => !hides(at).by) ?? "");
  };
  const lookSoon = (ms: number): void => void (clearTimeout(peeks.current.t), (peeks.current.t = setTimeout(() => choose.current!(), ms)));
  useEffect(() => (lookSoon(MOVE + 40), () => clearTimeout(peeks.current.t)), [now, folded, ready, moving, isTray]);
  const glanced = useRef<() => void>();
  glanced.current = () => (peeks.current.at && isTray && !M.playing && hides(peeks.current.at).by && look(""), lookSoon(180));
  // Last of all: where every name stands, for whatever moves next.
  useLayoutEffect(() => void (named.current = placed(words.current)));
  const card = first && now && pack && (pinned || (!near && !edgeCard)) && (
    <div ref={cardBox} key={isTray ? "tray" : `${first.key}${pinned}`} class={`land-card${pinned ? " pinned" : ""}${folded ? " folded" : ""}${asksBack === "comes" || asksBack === "back" ? " comes" : ""}`} inert={asksBack === "comes"} style={pinned ? { width: css(now.card.w), ...(isTray ? { left: css(now.card.x) } : {}) } : { left: css(now.card.x), top: css(now.card.y), width: css(now.card.w) }} role="group" aria-label={first.name}>
      {pinned && cardH < h - 110 && (
        <div class="land-peek" aria-hidden="true">
          <div class="lp">
            {now.peek.map((s) => (
              <Pic key={s.key} s={s} pack={pack} here={hasFile(pack.sheets[s.e.s]!.f)} sharp={false} far={false} fresh={false} />
            ))}
          </div>
        </div>
      )}
      {isTray && !folded && <button type="button" class="land-grip" aria-label={t("land.fold")} onClick={() => fold(1)} />}
      {folded && <button type="button" class="land-raise" aria-label={spoken(A.L, t("land.asks", first.name), first.ask)} onClick={() => fold(0)} />}
      {isTray && <i class="lc-dots" aria-hidden="true" hidden>…</i>}
      <div class="lc-in" key={first.key} inert={folded} style={{ maxHeight: css(h < 430 ? h - 60 : h * 0.66) }}>
        <p class="lc-who">
          {first.d ? (
            <button type="button" class="lc-name" onClick={first.open}>
              <span>{first.name}</span>
              <Chev />
            </button>
          ) : (
            <span class="lc-name">{first.name}</span>
          )}
          {asks.length > 1 && (
            <span class="lc-more"><Btn kind="text" size="sm" label={t("land.more", asks.length - 1)} onClick={() => ((turned.current = true), (up.current = asks[1]!.key), (since.current = performance.now()), turnTo(0))} /></span>
          )}
        </p>
        {/* It has only just come: by time, whatever moves. ask-guard.ts sees to one question in another's place. */}
        <div class="lc-body" onClickCapture={(e) => performance.now() - since.current < STANDS && (e.preventDefault(), e.stopPropagation(), pressRefused(e.currentTarget.closest(".land-card")))}>
          <AskBody a={first} most={Math.round(h * ASK_SHARE)} />
        </div>
      </div>
    </div>
  );

  return (
    <main ref={box} class={`land room-${room}${now?.narrow ? " narrow" : ""}${now?.tiny ? " tiny" : ""}${near ? " near" : ""}${!near && (!asks.length || folded) && !now?.empty ? " rests" : ""}${moving ? " moving" : ""}${ready ? " ready" : ""}${over ? " tasked" : ""}${away ? " hushed" : ""}${atOnce ? " placed" : ""}`} style={beside0 ? { "--bar": css(sky), "--lean": `${lean}px`, "--beside": `${pw + EDGE}px`, "--land-w": `${w}px`, "--land-wide": `${Math.ceil(w - room1 * 0.62)}px` } : { "--bar": css(sky) }} data-sky={env} aria-label={t("land.name")} role={held ? "region" : undefined} inert={!ready && !held} onPointerDownCapture={hand} onTouchMove={hand} onInputCapture={hand}>
      {now && pack && <Beyond pack={pack} env={env} />}
      <div
        class="land-roll"
        ref={roll}
        onScroll={(e) => (scrolled.current!(e.currentTarget.scrollTop), isTray && glanced.current!())}
        onWheel={(e) => ((touched.current = performance.now()), near) && pan(-e.deltaX, -e.deltaY)}
        onClick={(e) => {
          if (!over) return onGround(e);
          if (Math.hypot(e.clientX - downAt.current[0]!, e.clientY - downAt.current[1]!) < 6 && !(e.target as Element).closest("button, a")) A.landBack();
        }}
        onPointerDownCapture={(e) => ((downAt.current = [e.clientX, e.clientY]), press(e))}
        onPointerUpCapture={release}
        onPointerCancelCapture={release}
        onPointerLeave={release}
        onPointerDown={(e) => near && !now?.narrow && e.isPrimary && (drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId })}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId || !(e.buttons & 1)) return;
          pan(e.clientX - d.x, e.clientY - d.y);
          drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        }}
        onPointerUp={() => (drag.current = undefined)}
        inert={!ready}
      >
        {now && pack && (
          <div class="land-in" ref={inner} style={{ height: css(now.height + sky) }}>
           <div class="land-face" style={{ top: css(sky), height: css(now.height) }}>
            <div class="land-world" ref={world} aria-hidden="true" style={{ transform: cam.k === 1 ? undefined : `translate(${css(cam.x)},${css(cam.y)}) scale(${cam.k.toFixed(4)})` }}>
              <div class="lay soil" style={{ top: css(-sky), width: css(beside0 ? w + Math.ceil(w - room1 * 0.62) : w), height: css(now.height + sky) }}>
                {now.tiles.map((x, n) => {
                  const g = blur(x.f) ? Object.values(pack.ground).find((g) => g[env] === x.f) : undefined, o = pack.soft;
                  if (!g?.q || !o) return null;
                  const kx = x.w / g.q[2], ky = x.h / g.q[3];
                  return <i key={`soft${n}`} class={`tile soft${hasFile(x.f) ? " gone" : ""}`} style={{ left: css(x.x), top: css(x.y + sky), width: css(x.w), height: css(x.h), backgroundImage: `url(${fileOf(o[env].f)})`, backgroundSize: `${css(o[env].W * kx)} ${css(o[env].H * ky)}`, backgroundPosition: `${css(-g.q[0] * kx)} ${css(-g.q[1] * ky)}` }} />;
                })}
                {now.tiles.map((x, n) => (
                  <i key={`tile${n}`} class={`tile${lately(x.f) && hasFile(x.f) ? " late" : ""}`} style={{ left: css(x.x), top: css(x.y + sky), width: css(x.w), height: css(x.h), ...(hasFile(x.f) ? { backgroundImage: `url(${fileOf(x.f)})` } : {}) }} />
                ))}
                {beside0 && now.tiles.map((x, n) => <i key={`more${n}`} class="tile" style={{ left: css(x.x + x.w - 1), top: css(x.y + sky), width: css(x.w), height: css(x.h), transform: "scaleX(-1)", ...(hasFile(x.f) ? { backgroundImage: `url(${fileOf(x.f)})` } : {}) }} />)}
              </div>
              {(["ground", "shade", "body"] as const).map((l) => (
                <div class="lay" key={l}>
                  {now.sprites.map((s) => ((f) => s.layer === l && !(near && s.place !== near) && blur(f) && <Soft key={`soft/${s.key}`} s={s} pack={pack} env={env} gone={hasFile(f)} />)(pack.sheets[s.e.s]!.f))}
                  {now.sprites.filter((s) => s.layer === l).map((s) => (
                    <Pic key={s.key} s={s} pack={pack} late={((f) => hasFile(f) && lately(f))(pack.sheets[s.e.s]!.f)} here={hasFile(pack.sheets[s.e.s]!.f)} sharp={crisp && s.place === near} far={!!near && s.place !== near} fresh={fresh(s.key)} />
                  ))}
                </div>
              ))}
            </div>
            <Words box={words} open={over && house?.id} yields={!!lean && !!now.autos && now.autos.x + lean < 360} now={now} at={at} k={cam.k} near={near} names={names} things={things} inPlace={inPlace} tip={over && house && !house.named && !house.lone ? `thing/${house.id}` : tip} states={autos} cause={cause && { words: causeWords(cause), n: cause.tasks.length }} />
            <ul
              class="land-list"
              role="list"
              // Meant for the question that stood here a moment ago: it opens nothing under it either.
              onClickCapture={(e) => e.detail > 0 && isTray && performance.now() - since.current < STANDS && e.clientY > (cardBox.current?.parentElement?.getBoundingClientRect().bottom ?? innerHeight) - cardH && (e.stopPropagation(), e.preventDefault())}
            >
              {now.spots.map((s) => {
                const key = `${s.kind}/${s.id}`;
                if (near && (s.kind !== "thing" || s.place !== near)) return null;
                const x = s.kind === "thing" ? things.get(s.id) : undefined;
                const keep = s.kind === "auto" ? A.S.onHand?.keeps?.find((k) => k.id === s.id) : undefined;
                if ((s.kind === "thing" && !x) || (s.kind === "auto" && !keep)) return null;
                if (s.kind === "autos") return <li key={key}><button type="button" data-spot={key} class="land-spot" style={{ ...at(s.x, s.y), width: css(s.w), height: css(s.h) }} aria-label={t("land.autos", land!.slope.length)} onClick={() => openPast("", "ongoing")} /></li>;
                const st = keep && autos.get(keep.id);
                const name = x ? nameOf(x) : (keep?.title ?? names.get(s.id) ?? "");
                const says = x ? thingSays(x) : st ? t(st === "working" ? "land.st.working" : "land.st.needs") : keep ? (keep.nextAt ? t("land.next", when(A.L, keep.nextAt)) : t("land.rest")) : spoken(A.L, ...placeSays(inPlace(s.id)));
                const press = (e: MouseEvent) => {
                  if (keep) return openKeep(keep.id);
                  if (over && x && x === houseOf(over)) return A.landBack();
                  if (over && x) return open(x, taskOf(x));
                  if (over) return A.landBack();
                  if (s.kind === "place") return go(s.id, s.id);
                  // Near, alone on the meadow, or by a key or a reader: straight to it. Else its place first.
                  if (near || s.named || s.lone || s.done || !e.detail) return open(x!, taskOf(x!));
                  go(s.place!, key);
                };
                const tell = () => !near && s.kind !== "place" && !(s.named === "line" && s.room > 200) && setTip(key);
                return (
                  <li key={key} class={x && s.place ? "of-place" : ""}>
                    <button
                      type="button"
                      data-spot={s.kind === "place" ? s.id : key}
                      class="land-spot"
                      style={{ ...at(s.x, s.y), width: css(s.w * cam.k), height: css(s.h * cam.k) }}
                      aria-label={spoken(A.L, s.kind === "place" ? t("land.near", name) : name, says)}
                      aria-current={over && x && house?.id === s.id ? "true" : undefined}
                      onClick={press}
                      onPointerEnter={(e) => e.pointerType === "mouse" && tell()}
                      onPointerLeave={() => setTip(undefined)}
                      onFocus={(e) => e.currentTarget.matches(":focus-visible") && tell()}
                      onBlur={() => setTip(undefined)}
                    />
                  </li>
                );
              })}
            </ul>
            {!pinned && !away && card}
            {/* How things are, in the sky: it goes with the land, and never lies over what is read further down. */}
            {!near && !now.empty && <div class="land-veil" aria-hidden="true" />}
            {!near && !!now.empty && (
              <div class="land-none" style={{ top: css(now.empty) }}>
                <p>{cut || t("onhand.empty", A.S.personaName)}</p>
                <Btn kind="primary" label={t("land.start")} onClick={() => A.openNewTask()} />
              </div>
            )}
            {!near && !now.empty && (
              <header class="land-head">
                <p class="land-say" aria-live="polite">
                  <b role="heading" aria-level={2}>{say}</b>
                  {cut && <span>{cut}</span>}
                  {!cut && inHead && <span class="ls-told" aria-hidden="true">{line.said}</span>}
                  {!cut && !inHead && !!counts.working && <span>{t("land.sub.working", counts.working)}</span>}
                  {!cut && !inHead && !!counts.waiting && <span>{t("land.sub.waiting", counts.waiting)}</span>}
                  {!cut && !inHead && !!counts.failed && <span>{t("land.sub.failed", counts.failed)}</span>}
                </p>
              </header>
            )}
           </div>
          </div>
        )}
      </div>
      <div class="land-mist" aria-hidden="true" />
      <div class={`land-light${near ? " on" : ""}`} aria-hidden="true" />
      <div ref={tint} class={`land-dusk${want === "day" ? " dawn" : ""}`} aria-hidden="true" />
      <p class={`land-told${line.on && ready && !inHead ? " on" : ""}${w < 1060 && w >= NARROW_LAND ? " aside" : ""}`} role="status">{line.on ? line.said : <span aria-hidden="true">{line.said}</span>}</p>
      {near && (
        <header class="land-head">
          <button type="button" class="land-back" onClick={() => home()}>
            <BackGlyph />
            {t("land.back")}
          </button>
          {now?.narrow && <h2 class="sr">{names.get(near)}</h2>}
          {!now?.narrow && (
            <div class="land-at">
              <h2>{names.get(near)}</h2>
              <p>{placeSays(inPlace(near)).map((x) => <span key={x}>{x}</span>)}</p>
            </div>
          )}
        </header>
      )}
      {!ready && (
        <div class="land-wait">
          <Avatar size={96} state="working" />
        </div>
      )}
      {pinned && card}
      {/* Out of the house where it stands now, and back to where it will stand. */}
      {held && w > 0 && <LandTask id={held} sheet={!beside0} from={hx === undefined ? undefined : { x: hx, y: hy! }} leaving={!over} still={stood0.current === held} width={pw} />}
      {(["up", "down"] as const).map((d) => {
        const l = edges[d];
        return l.length ? (
          <button key={d} type="button" class={`land-edge ${d}`} style={beside ? { left: css(beside / 2), maxWidth: css(beside - 24) } : undefined} onClick={() => roll.current?.scrollTo({ top: l[0]![1] - h / 2, behavior: still() ? "auto" : "smooth" })}>
            {t(`land.${d}`, "\n").split("\n").flatMap((x, n) => [...(n ? [<b>{l[0]![0].name}</b>] : []), <span>{x}</span>])}
          </button>
        ) : null;
      })}
    </main>
  );
}

/** The task's own card, whole: what it asks and every way to answer it, a field for a key included. What asks without a question (a step only they can take) has the way to it, as its row in the list. */
export const AskBody = ({ a, most }: { a: Pick<Ask, "d" | "ask" | "name" | "open">; /** How tall a question may stand before it is said short. */ most?: number }) =>
  a.d ? (
    <div class="decision" {...askMark(a.d, askOpened(a.d.decisionId))}><DecisionBody d={a.d} taskId={a.d.taskId} sm {...(most ? { most } : {})} /></div>
  ) : (
    <>
      <p class="lc-ask">{a.ask}</p>
      <Btn kind="primary" size="sm" label={t("land.open")} about={a.name} onClick={a.open} />
    </>
  );

const placeSays = (l: ThingView[]) => {
  const work = l.filter((x) => x.state === "working").length, rest = l.filter((x) => x.state === "waiting" || (x.state === "stopped" && !x.left)).length; // as the home counts them
  const asks = l.filter((x) => x.state === "needs_you").length;
  return [...(asks ? [t("land.sign.asks", asks)] : []), ...(work ? [t("land.sign.working", work)] : []), ...(rest ? [t("land.sign.waiting", rest)] : [])];
};

/** Going near on a phone, and back: the drawing that is left, over or under the one that comes. */
interface Trip extends Cam {
  place: string;
  toNear: boolean;
  /** How near it is now: 0 the whole land, 1 the place. */
  c: number;
  ghost: HTMLElement;
  copy: HTMLElement;
  /** How far each of the two is scrolled. */
  far: number;
  near: number;
  held?: true;
  set?: boolean;
  back?: boolean;
  run?: Animation[];
  to?: number;
}
const soft = (c: number, from: number, to: number) => ((x) => x * x * (3 - 2 * x))(Math.max(0, Math.min(1, (c - from) / (to - from))));
/** The meadow is the further one's all the way: the nearer brings only what stands on it, and is whole before that goes. */
const shows = (c: number) => soft(c, 0.05, 0.2);
/** What fades by itself on the way, and how. Words go first and come last, so that none is there twice or drawn at a size between. */
const fading = (t: Trip, live: HTMLElement): [HTMLElement, (c: number) => string][] => {
  const [far, near] = t.toNear ? [t.copy, live] : [live, t.copy];
  const all = (el: HTMLElement, q: string, f: (c: number) => number) => [...el.querySelectorAll<HTMLElement>(q)].map((n): [HTMLElement, (c: number) => string] => [n, (c) => f(c).toFixed(3)]);
  return [
    ...all(far, ".lay:not(.soil), .land-none", (c) => 1 - soft(c, 0.42, 0.94)),
    ...all(far, ".land-head, .land-words", (c) => 1 - soft(c, 0, 0.12)),
    ...all(near, ".land-words", (c) => soft(c, 0.85, 0.95)),
  ];
};
/** Where each of the two stands at `c`: one camera for both. */
const stance = (t: Trip, c: number, near: boolean): { transform: string; opacity: string } => {
  const K = 1 + (t.k - 1) * c, s = near ? K / t.k : K, o = -(near ? t.near : t.far);
  const x = near ? t.x * c - s * t.x : t.x * c, y = (near ? s * (o - t.y) + t.y * c : K * o + t.y * c) - o;
  return { transform: `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) scale(${s.toFixed(5)})`, opacity: near ? shows(c).toFixed(3) : "1" };
};
const depth = (t: Trip) => (t.run ? t.c + (t.to! - t.c) * (t.run[0]!.effect!.getComputedTiming().progress ?? 1) : t.c);
function pose(t: Trip, live: HTMLElement, c: number) {
  t.c = c;
  Object.assign(live.style, stance(t, c, t.toNear));
  Object.assign(t.copy.style, stance(t, c, !t.toNear));
  for (const [n, f] of fading(t, live)) n.style.opacity = f(c);
}
function travel(t: Trip, live: HTMLElement, to: 0 | 1, then: () => void) {
  t.to = to;
  live.style.transform = live.style.opacity = "";
  const l = Array.from({ length: 13 }, (_, i) => t.c + (to - t.c) * (i / 12));
  const how: KeyframeAnimationOptions = { duration: MOVE, easing: EASE, fill: "both" };
  t.run = [...[live, t.copy].map((el, n) => el.animate(l.map((c) => stance(t, c, (n === 0) === t.toNear)), how)), ...fading(t, live).map(([n, f]) => ((n.style.opacity = ""), n.animate(l.map((c) => ({ opacity: f(c) })), how)))];
  const run = t.run[0];
  run.onfinish = () => t.run?.[0] === run && then();
}
/** Every word that stands on the land, by what it names, and where. */
const placed = (el: HTMLElement | null) => new Map([...(el?.querySelectorAll<HTMLElement>("[data-w]") ?? [])].map((n) => [n.dataset.w!, { el: n, x: n.offsetLeft, y: n.offsetTop }]));
/** How much of the question's card shows when it is down: its name, and the first line of what it asks. */
const firstLine = (card: HTMLElement) => {
  const q = card.querySelector<HTMLElement>(".decision .q, .lc-ask") ?? card.querySelector<HTMLElement>(".lc-who"), top = card.getBoundingClientRect().top;
  const first = (q ? q.getBoundingClientRect().top - top + Number.parseFloat(getComputedStyle(q).lineHeight || "24") : 60) + 1;
  card.style.setProperty("--first", css(first)); // what comes after it is covered while the card is down
  // And where more comes after it, it says so, at a word's end.
  const dots = card.querySelector<HTMLElement>(".lc-dots"), words: [Text, number][] = [];
  if (q && dots) {
    const box = card.getBoundingClientRect(), r = q.getBoundingClientRect(), t = document.createRange(), walk = document.createTreeWalker(q, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) for (let i = 0; i < n.length; i++) words.push([n, i]);
    const said = words.map(([n, i]) => n.data[i]!), at = (k: number) => (t.setStart(...words[k]!), t.setEnd(words[k]![0], words[k]![1] + 1), t.getBoundingClientRect());
    let n = 0, x = r.left;
    while (n < said.length && at(n).top < top + first - 6) n++;
    dots.hidden = n === said.length;
    const ends = (k: number) => /[\s\u200b\p{Script=Han}]/u.test(said[k] ?? " ") || /\p{Script=Han}/u.test(said[k - 1]!);
    if (!dots.hidden) for (let k = n; k > 1; k--) if (!/[\s\u200b\u2060\p{P}]/u.test(said[k - 1]!) && ends(k) && (x = at(k - 1).right) + 20 < r.right) break;
    dots.style.left = css(x - box.left);
    dots.style.width = css(r.right - x + 8); // over what is left of the line
    dots.style.top = css(r.top - top);
    dots.style.font = getComputedStyle(q).font;
  }
  return first + Number.parseFloat(getComputedStyle(card).getPropertyValue("--foot") || "0");
};

/** What lies past both ends, seen when they are pulled: further hills in the mist above, more meadow below. It stands still, so
 *  the land comes away from it. */
const Beyond = memo(function Beyond({ pack, env }: { pack: Pack; env: Env }) {
  const art = (name: string) => ((f) => (f && hasFile(f) ? { backgroundImage: `url(${fileOf(f)})` } : {}))(pack.ground[name]?.[env]);
  return (
    <div class="land-beyond" aria-hidden="true">
      <i class="lb-hills" style={art("phone")} />
      <i class="lb-meadow" style={art("phonemore")} />
    </div>
  );
}, (a, b) => a.pack === b.pack && a.env === b.env && false);

interface WordsIn {
  /** The window's own words stand where the Auto's plate came to lie. */
  yields: boolean;
  /** The thing whose task stands open. */
  open?: string;
  box: { current: HTMLDivElement | null };
  now: Scene;
  at: (x: number, y: number) => { left: string; top: string };
  k: number;
  near?: string;
  names: Map<string, string>;
  things: ReadonlyMap<string, ThingView>;
  inPlace: (key: string) => ThingView[];
  tip?: string;
  states: ReadonlyMap<string, "needs_you" | "working">;
  cause?: { words: string; n: number };
}

/** A name's words, so that a line, and the name itself, ends with a whole one: Chinese has no spaces to say where. */
const pieces = (name: string): string[] => {
  const by = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(A.L.style.intl, { granularity: "word" }) : undefined;
  if (!by) return name.split(/(?<= )/);
  const out: string[] = [];
  // Punctuation stays with the word before it.
  for (const x of by.segment(name)) if (out.length && !x.isWordLike && !/^[（(「“《]/.test(x.segment)) out[out.length - 1] += x.segment; else if (/[（(「“《]$/.test(out.at(-1) ?? "")) out[out.length - 1] += x.segment; else out.push(x.segment);
  // A number keeps its sign.
  for (let n = 0; n + 1 < out.length; n++) if (/^[#@$¥]$/.test(out[n]!) || (/[#@$¥]$/.test(out[n]!) && /^\w/.test(out[n + 1]!) && ((out[n + 1] = out[n]!.slice(-1) + out[n + 1]!), (out[n] = out[n]!.slice(0, -1)), false))) out.splice(n, 2, out[n]! + out[n + 1]!);
  // Two words of one character are most often one of two (选中): kept on one line.
  for (let n = 0; n + 1 < out.length; n++) if (/^\p{Script=Han}$/u.test(out[n]!) && /^\p{Script=Han}$/u.test(out[n + 1]!) && !/[的了在和是把再也都就]/.test(out[n]! + out[n + 1]!)) out.splice(n, 2, out[n]! + out[n + 1]!);
  // Nor does one character stand alone on the last line.
  if (out.length > 1 && /^\p{Script=Han}[^\w\p{Script=Han}]?$/u.test(out.at(-1)!)) out.splice(-2, 2, out.at(-2)! + out.at(-1)!);
  return out;
};
const cuts = new Map<string, string>();
/** Two lines at most, cut at a word's end. */
function cutToFit(el: HTMLElement, name: string) {
  const key = `${el.parentElement!.style.maxWidth}|${getComputedStyle(el).fontSize}|${name}`;
  let said = cuts.get(key);
  if (said === undefined) {
    const p = pieces(name), over = () => el.scrollHeight > el.clientHeight + 2;
    for (let n = p.length; n > 0; n--) {
      el.textContent = said = p.slice(0, n).join("\u200b").trimEnd() + (n < p.length ? "…" : "");
      if (!over()) break;
    }
    if (cuts.size > 500) cuts.clear();
    if (document.fonts?.status !== "loading") cuts.set(key, said ?? name);
  }
  if (said !== undefined && el.textContent !== said) el.textContent = said;
}

/** What is written on the land: at its own size, never scaled. The list over it says the same to a reader. */
function Words({ box: ref, yields, open, now, at, k, near, names, things, inPlace, tip, states, cause }: WordsIn) {
  const autos = A.S.onHand?.keeps ?? [];
  // With every name written out, what stands there says how it is: a place says only which one it is.
  const spelt = now.spots.some((s) => s.named) || (!!near && now.narrow);
  // A sign stands at its landmark and keeps to its own ground; a question that would lie over other words isn't drawn: the sign says it.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const tagged = [...el.querySelectorAll<HTMLElement>(".land-tag.two:not(.tip)")];
    for (const n of tagged) (n.style.width = n.style.marginLeft = ""), n.classList.remove("snug"), n.dataset.room && (n.style.maxWidth = n.dataset.room);
    for (const n of el.querySelectorAll<HTMLElement>(".two [data-cut]")) cutToFit(n, n.dataset.cut!);
    // A place's name is the widest on the land and takes two lines: up to the words that stand beside it.
    const tags = [...el.querySelectorAll(".land-tag:not(.tip)")].map((x) => x.getBoundingClientRect()), edge = el.getBoundingClientRect().left;
    for (const s of el.querySelectorAll<HTMLElement>("[data-mid]")) {
      const [l, m, r0] = [s.dataset.l, s.dataset.mid, s.dataset.r].map(Number) as [number, number, number], name = s.querySelector<HTMLElement>("b[data-name]");
      let r = r0;
      if (name) {
        const y = s.getBoundingClientRect().top;
        for (const x of tags) if (x.left - edge > m && x.top < y + 44 && x.bottom > y) r = Math.min(r, x.left - edge - 6);
        s.style.maxWidth = css(r - l);
        s.style.width = "";
        // A long word is said smaller before it is ever broken in two.
        s.classList.remove("snug");
        name.style.overflowWrap = "normal";
        name.textContent = name.dataset.name!;
        s.classList.toggle("snug", name.scrollWidth > name.clientWidth + 1);
        name.style.overflowWrap = "";
        cutToFit(name, name.dataset.name!);
        const t = document.createRange();
        name.firstChild && t.selectNode(name.firstChild);
        const lines = [...t.getClientRects()].filter((x) => x.width > 1);
        if (lines.length > 1) s.style.width = `calc(${Math.ceil(Math.max(...lines.map((x) => x.right)) - Math.min(...lines.map((x) => x.left)))}px + 22px)`;
      }
      const w = s.offsetWidth;
      s.style.left = css(Math.max(l, Math.min(m - w / 2, r - w)));
    }
    // Beside the page's first words there may be room for Auto's name alone.
    const next = el.querySelector<HTMLElement>("[data-next]"), head = el.closest(".land")?.querySelector(".land-say");
    if (next && head) {
      next.style.display = "";
      const name = next.parentElement!.querySelector("b")!;
      if (name.scrollWidth > name.clientWidth + 1 || next.scrollWidth > next.clientWidth + 1) next.style.display = "none"; // its name first
      const n = next.parentElement!.getBoundingClientRect();
      const words = document.createRange();
      words.selectNodeContents(head);
      if ([...words.getClientRects()].some((x) => x.right + 8 > n.left && x.left < n.right && x.bottom > n.top && x.top < n.bottom)) next.style.display = "none";
    }
    // A line cut short says nothing: then only how it stands.
    for (const n of el.querySelectorAll<HTMLElement>(".lt-s[data-state]:not([data-state=''])")) ((n.textContent = n.dataset.says!), (n.scrollHeight > n.clientHeight + 2 || n.scrollWidth > n.clientWidth + 1) && (n.textContent = n.dataset.state!));
    // Its light is as wide as its words, not as its room.
    const span = (n: HTMLElement) => {
      const l = [...n.children].flatMap((x) => {
        const r = document.createRange();
        x.firstChild && r.selectNode(x.firstChild);
        return [...r.getClientRects()].filter((x) => x.width > 1);
      });
      return l.length ? Math.ceil(Math.max(...l.map((x) => x.right)) - Math.min(...l.map((x) => x.left))) : 0;
    };
    const wide = tagged.map(span);
    tagged.forEach((n, i) => wide[i] && (n.style.width = `calc(${wide[i]}px + 2 * var(--pad))`));
    // What asks is the last thing to be cut: it takes the ground its neighbours leave, then a smaller letter.
    const edges = el.getBoundingClientRect();
    for (const n of tagged) {
      const name = n.querySelector<HTMLElement>("[data-cut]"), cut = () => !!name && name.textContent!.endsWith("…") && name.textContent !== name.dataset.cut;
      if (!n.classList.contains("asks") || !cut()) continue;
      const own = n.getBoundingClientRect(), mid = (own.left + own.right) / 2;
      let [a, b] = [edges.left + 6, edges.right - 6];
      for (const x of el.querySelectorAll(".land-sign, .land-tag:not(.tip)")) {
        const o = x.getBoundingClientRect();
        if (x === n || o.top >= own.bottom + 16 || o.bottom <= own.top) continue; // it may come to have a second line
        if (o.right <= own.left + 1) a = Math.max(a, o.right + 6);
        else if (o.left >= own.right - 1) b = Math.min(b, o.left - 6);
      }
      n.style.width = "";
      n.style.maxWidth = css(Math.max(own.width, Math.min(b - a, 1.6 * Number.parseFloat(n.dataset.room!))));
      cutToFit(name!, name!.dataset.cut!);
      const said = name!.textContent!;
      if (cut()) n.classList.add("snug"), cutToFit(name!, name!.dataset.cut!);
      if (cut() && name!.textContent!.length <= said.length) n.classList.remove("snug"), cutToFit(name!, name!.dataset.cut!); // smaller only where it says more
      n.style.width = `calc(${span(n)}px + 2 * var(--pad))`;
      const w = n.offsetWidth;
      n.style.marginLeft = css(Math.max(a, Math.min(mid - w / 2, b - w)) - (mid - w / 2));
    }
    const words = [...el.querySelectorAll(".land-sign,.land-tag:not(.tip)"), ...(el.parentElement?.querySelectorAll(".land-card") ?? [])].map((x) => x.getBoundingClientRect());
    for (const b of el.querySelectorAll<HTMLElement>(".land-q")) {
      const q = b.getBoundingClientRect();
      b.classList.toggle("off", words.some((x) => x.left < q.right && x.right > q.left && x.top < q.bottom + 2 && x.bottom > q.top - 2));
    }
  });
  const ground = new Map((A.S.onHand?.land?.places ?? []).map((p) => [placeKey(p), p.ground]));
  const tag = (key: string, x: number, y: number, room: number, name: string, says: string, cls = "", state = "", place?: string) => (
    <div key={key} data-w={key} data-of={place} data-ground={place && ground.get(place)} data-room={css(room)} class={`land-tag ${cls}${key === open ? " open" : ""}`} style={{ ...at(x, y), maxWidth: css(room) }}>
      <span class="lt-n" data-cut={name}>{name}</span>
      {says && <span class="lt-s" data-says={says} data-state={state}>{says}</span>}
    </div>
  );
  const of = tip && now.spots.find((s) => `${s.kind}/${s.id}` === tip);
  const about = of && (of.kind === "auto" ? ((a, st) => a && { name: a.title, says: st ? t(st === "working" ? "land.st.working" : "land.st.needs") : a.nextAt ? t("land.next", when(A.L, a.nextAt)) : t("land.rest"), asks: st === "needs_you" })(autos.find((a) => a.id === of.id), states.get(of.id)) : ((x) => x && { name: nameOf(x), says: thingSays(x), asks: x.state === "needs_you" })(things.get(of.id)));
  const next = autos.flatMap((a) => (a.nextAt && a.life === "on" ? [a.nextAt] : [])).sort()[0];
  return (
    <div class="land-words" ref={ref} aria-hidden="true">
      {now.signs.map((s) => {
        if (near && !s.big) return null;
        const l = inPlace(s.place), name = names.get(s.place) ?? "";
        return (
          <div key={s.place} data-w={s.place} class={`land-sign${s.big ? " big" : ""}`} data-l={s.left} data-mid={s.mid} data-r={s.right} style={{ top: css(s.y), maxWidth: css(s.right - s.left) }}>
            <b data-name={name}>{name}</b>
            {s.two && !spelt && !now.narrow && (
              <small>
                {placeSays(l).map((x) => (
                  <span key={x}>{x}</span>
                ))}
              </small>
            )}
          </div>
        );
      })}
      {now.spots.map((s) => {
        const x = s.kind === "thing" && !s.done ? things.get(s.id) : undefined;
        if (!x) return null;
        const cls = x.state === "needs_you" ? "asks" : x.state === "working" ? "works" : x.state === "failed" ? "" : "rests", state = stateWord(x);
        if (near) return s.place === near ? tag(s.id, s.mid, s.foot, s.room * k, nameOf(x), thingSays(x), `two ${cls}`, state, s.place) : null;
        if (s.named) return tag(s.id, s.mid, s.foot, s.room, nameOf(x), s.named === "line" ? thingSays(x) : "", `two ${cls}`, state, s.place);
        return s.lone ? <div key={s.id} data-w={s.id} class={`land-tag ${cls}${s.id === open ? " open" : ""}${s.two ? " two" : ""}`} data-l={s.left} data-mid={s.mid} data-r={s.right} style={{ top: css(s.foot), maxWidth: css(s.room), transform: "none" }}><span class="lt-n" data-cut={s.two ? nameOf(x) : undefined}>{nameOf(x)}</span></div> : null;
      })}
      {!near && now.autos && (
        <div class={`land-sign mid${yields ? " yields" : ""}`} data-w="~auto" style={{ ...at(now.autos.x, now.autos.y), maxWidth: css(now.autos.x - 6) }}>
          <b>Auto</b>
          {now.autos.more && <small>{A.S.onHand?.land?.slope.length}</small>}
          {next && !now.autos.more && now.autos.x > 170 && <small data-next>{t("land.next", when(A.L, next))}</small>}
        </div>
      )}
      {!near && now.cause && cause && tag("cause", now.cause.x, now.cause.y, 240, cause.words, t("land.held", cause.n), "two cause")}
      {!near && now.bubbles.map((b) => (
        <span key={`q/${b.id}`} class="land-q" data-w={`q/${b.id}`} style={{ left: css(b.x - b.size / 2), top: css(b.y - b.size * 1.21 - 3), width: css(b.size), height: css(b.size), fontSize: css(b.size * 0.66) }}>
          <span>{((n) => (n > 1 ? n : "?"))(things.get(b.id)?.asks?.length ?? 1)}</span>
        </span>
      ))}
      {of && about && !near && !(of.id === open && of.lone) && <div class={`land-tag two tip${open && of.id === open ? " open" : ""}${about.asks ? " asks" : ""}`} data-l={6} data-mid={of.mid} data-r={(ref.current?.clientWidth ?? 9999) - 6} style={{ top: css(of.foot) }}><span class="lt-n">{about.name}</span><span class="lt-s">{about.says}</span></div>}
    </div>
  );
}
