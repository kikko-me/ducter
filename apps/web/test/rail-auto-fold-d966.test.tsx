// D966 (a), D1154: the list of tasks holds neither an Auto nor its rounds. The author on 2026-12-10:
// an hourly Auto's 22 finished rounds stood as 22 rows of 今天做完 in the rail (research/308), because
// the board's Auto fold (D511) was switched off there. Drawn by the real list (Preact into a small DOM,
// the harness of keep-ask-379).
import { afterAll, expect, test } from "bun:test";

class Node_ {
  childNodes: Node_[] = [];
  parentNode: Node_ | null = null;
  constructor(public nodeType: number) {}
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }
  get nextSibling(): Node_ | null {
    const p = this.parentNode;
    if (!p) return null;
    return p.childNodes[p.childNodes.indexOf(this) + 1] ?? null;
  }
  get previousSibling(): Node_ | null {
    const p = this.parentNode;
    if (!p) return null;
    return p.childNodes[p.childNodes.indexOf(this) - 1] ?? null;
  }
  appendChild(n: Node_) {
    return this.insertBefore(n, null);
  }
  append(...ns: Node_[]) {
    for (const n of ns) this.appendChild(n);
  }
  insertBefore(n: Node_, ref: Node_ | null) {
    if (n.parentNode) n.parentNode.removeChild(n);
    const i = ref ? this.childNodes.indexOf(ref) : -1;
    if (i < 0) this.childNodes.push(n);
    else this.childNodes.splice(i, 0, n);
    n.parentNode = this;
    return n;
  }
  removeChild(n: Node_) {
    const i = this.childNodes.indexOf(n);
    if (i >= 0) this.childNodes.splice(i, 1);
    n.parentNode = null;
    return n;
  }
  remove() {
    this.parentNode?.removeChild(this);
  }
  contains(n: Node_ | null): boolean {
    for (let x = n; x; x = x.parentNode) if (x === this) return true;
    return false;
  }
  addEventListener() {}
  removeEventListener() {}
  get textContent(): string {
    return this.childNodes.map((c) => c.textContent).join("");
  }
  set textContent(v: string) {
    this.childNodes = [];
    if (v) this.appendChild(new Text_(v));
  }
}
class Text_ extends Node_ {
  constructor(public data: string) {
    super(3);
  }
  override get textContent() {
    return this.data;
  }
  get nodeValue() {
    return this.data;
  }
  set nodeValue(v: string) {
    this.data = v;
  }
}
class El extends Node_ {
  attrs: Record<string, string> = {};
  style: Record<string, unknown> & { setProperty: (k: string, v: string) => void; removeProperty: (k: string) => void };
  dataset: Record<string, string> = {};
  constructor(public localName: string) {
    super(1);
    const st: Record<string, unknown> = {};
    st.setProperty = (k: string, v: string) => void (st[k] = v);
    st.removeProperty = (k: string) => void delete st[k];
    this.style = st as never;
  }
  get nodeName() {
    return this.localName.toUpperCase();
  }
  get children(): El[] {
    return this.childNodes.filter((c): c is El => c instanceof El);
  }
  scrollWidth = 0;
  clientWidth = 0;
  scrollHeight = 0;
  clientHeight = 0;
  offsetWidth = 0;
  offsetHeight = 0;
  scrollTop = 0;
  scrollLeft = 0;
  get tagName() {
    return this.nodeName;
  }
  setAttribute(k: string, v: string) {
    this.attrs[k] = String(v);
  }
  getAttribute(k: string) {
    return this.attrs[k] ?? null;
  }
  removeAttribute(k: string) {
    delete this.attrs[k];
  }
  hasAttribute(k: string) {
    return k in this.attrs;
  }
  getBoundingClientRect() {
    return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
  }
  querySelector() {
    return null;
  }
  querySelectorAll() {
    return [];
  }
  getContext() {
    return { measureText: () => ({ width: 0 }), font: "" } as never;
  }
  focus() {}
  blur() {}
  scrollTo() {}
  scrollIntoView() {}
  animate() {
    return { finished: Promise.resolve(), cancel() {}, onfinish: null };
  }
  closest() {
    return null;
  }
  matches() {
    return false;
  }
  get classList() {
    return { add() {}, remove() {}, toggle() {}, contains: () => false };
  }
  /** Every element under this one, depth first. */
  all(): El[] {
    const out: El[] = [];
    const go = (n: Node_) => {
      for (const c of n.childNodes)
        if (c instanceof El) {
          out.push(c);
          go(c);
        }
    };
    go(this);
    return out;
  }
}
const doc = {
  createElement: (n: string) => new El(n),
  createElementNS: (_: string, n: string) => new El(n),
  createTextNode: (s: string) => new Text_(s),
  documentElement: new El("html"),
  body: new El("body"),
  head: new El("head"),
  addEventListener() {},
  removeEventListener() {},
  activeElement: null,
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementById: () => null,
  visibilityState: "visible",
  hasFocus: () => true,
};
const g = globalThis as Record<string, unknown>;
const had = { innerWidth: g.innerWidth, innerHeight: g.innerHeight, document: g.document, matchMedia: g.matchMedia, requestAnimationFrame: g.requestAnimationFrame, addEventListener: g.addEventListener, removeEventListener: g.removeEventListener, location: g.location, history: g.history, localStorage: g.localStorage };
let viewportWidth = 1180;
const media = (q: string) => {
  const min = /min-width:\s*(\d+)px/.exec(q);
  const max = /max-width:\s*(\d+)px/.exec(q);
  return min ? viewportWidth >= Number(min[1]) : max ? viewportWidth <= Number(max[1]) : false;
};
g.document ??= doc;
g.matchMedia = (q: string) => ({ matches: media(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.requestAnimationFrame ??= (f: () => void) => setTimeout(f, 0);
g.cancelAnimationFrame ??= (h: number) => clearTimeout(h);
g.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
g.IntersectionObserver ??= g.ResizeObserver;
g.addEventListener ??= () => {};
g.removeEventListener ??= () => {};
g.getComputedStyle ??= () => ({ getPropertyValue: () => "", fontSize: "16px", lineHeight: "24px", paddingTop: "0px", paddingBottom: "0px", display: "flex", visibility: "visible" });
g.scrollTo ??= () => {};
g.innerWidth = 1400;
g.innerHeight = 900;
g.location = { hash: "", pathname: "/app", href: "http://127.0.0.1/app", search: "" };
g.history = { length: 2, state: null, replaceState() {}, pushState() {}, back() {} };
const mem = new Map<string, string>();
g.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, String(v)), removeItem: (k: string) => void mem.delete(k), key: (i: number) => [...mem.keys()][i] ?? null, get length() { return mem.size; } };


afterAll(async () => {
  const { A } = await import("../src/app.ts");
  const { Store } = await import("../src/store.ts");
  A.S = new Store();
  A.conn = undefined;
  A.onRepaint = undefined;
  A.route = { name: "conv" };
  mem.clear();
  Object.assign(g, had);
});


const now = new Date().toISOString();
const card = (id: string, title: string, attention: string) => ({ taskId: id, persona: "default", title, project: "", place: { kind: "none" }, harness: "claude-code", attention, residency: "warm", openedAt: now, updatedAt: now });

test("D966 (a): All tasks shows neither an Auto nor its rounds", async () => {
  const { A } = await import("../src/app.ts");
  const { Store } = await import("../src/store.ts");
  const { strings } = await import("../src/i18n.ts");
  A.S = new Store();
  A.L = strings("zh");
  A.send = (() => true) as never;
  A.S.welcomed = true;
  const rounds = Array.from({ length: 22 }, (_, i) => card(`r${i}`, `12 月 10 日 ${String(11 - (i % 12)).padStart(2, "0")}:51 的 nowledge-co 自动 PR 评审 第 ${i} 轮`, "done"));
  A.receive({
    t: "on_hand",
    onHand: {
      tasks: [card("t_rel", "发 Mem 0.10.134：rc 过了就 GA", "blocked"), card("t_conn", "Connect every local AI tool", "working"), ...rounds],
      counts: { needs_you: 0, working: 1, waiting: 1, done_today: 22 },
      waiters: [],
      keeps: [{ id: "kp_rev", title: "nowledge-co 自动 PR 评审", run: "fresh", life: "on", taskIds: rounds.map((r) => r.taskId), items: [], wakes: [], roundsRun: 179, asks: 0, week: 168, since: now }],
    },
  } as never);
  A.route = { name: "task", id: "t_rel", full: true };
  const { OnHandList, L } = await import("../src/onhand.tsx");
  const { render, h } = await import("preact");
  const root = new El("div");
  render(h(OnHandList, { room: "side" }), root as never);
  const text = root.textContent;
  expect(text).not.toContain("nowledge-co 自动 PR"); // D1154: it is the sidebar's one Auto place, never a card here
  expect(text).not.toContain("第 3 轮");
  expect(text).toContain("Connect every local AI tool");
  expect(L.order.some((id) => id.startsWith("r"))).toBe(false); // ⌘⇧] never walks a round
  render(null, root as never);
});

// D988: an Auto's row and card show its round's live state, never its last report alone.
// hel 2026-12-10 (mem-release, 732hkw6y): the card said 正在做 beside the raw Slack title and the row
// 随叫随到 while the run wrote checkpoints and its Mac dropped.
test("an Auto's row and card say what its round is doing now, moving or away", async () => {
  const { A } = await import("../src/app.ts");
  const { Store } = await import("../src/store.ts");
  const { strings } = await import("../src/i18n.ts");
  A.S = new Store();
  A.L = strings("zh");
  A.send = (() => true) as never;
  A.S.welcomed = true;
  const TITLE = "Siwei（wey-gu 本人） 在 #release：发一个 rc 然后 尽快 promote 到 GA";
  const OLD = "0.10.136 的版本升级已合入。";
  const NOW = "M3 恢复后继续；未推 release branch/tag，仍准备 RC。";
  const sheet = (run: Record<string, unknown>) => ({ id: "kp_rel", title: "mem-release", run: "perItem", life: "on", taskIds: ["t_run"], items: [{ taskId: "t_run", title: TITLE, at: "work", run }], wakes: [{ kind: "arrives" }], roundsRun: 3, asks: 0, week: 3, since: now });
  const { KeepRow, KeepSheetCard } = await import("../src/keep.tsx");
  const { render, h } = await import("preact");
  const draw = (el: unknown) => {
    const root = new El("div");
    render(el as never, root as never);
    const text = root.textContent;
    const classes = root.all().map((e) => e.attrs.class ?? "");
    render(null, root as never);
    return { text, classes };
  };
  const moving = sheet({ state: "moving", now: NOW, at: "2026-12-10T15:56:30.940Z" });
  A.receive({ t: "on_hand", onHand: { tasks: [{ ...card("t_run", TITLE, "working"), residency: "hot" }], counts: { needs_you: 0, working: 1, waiting: 0, done_today: 0 }, waiters: [], keeps: [moving] } } as never);
  const row = draw(h(KeepRow, { k: moving as never, on: false }));
  expect(row.text).toContain(NOW);
  expect(row.text).not.toContain("随叫随到");
  expect(row.classes.some((c) => c.startsWith("kp-peb"))).toBe(true);
  // D1122: at work it is a row in 进行中 under the Auto's name, with the run's newest words; the card
  // keeps the count and lists it no second time.
  const { onTheWayIn } = await import("../src/onhand.tsx");
  const { rowSays } = await import("../src/row-says.ts");
  const words = () => rowSays(A.S.tasks.get("t_run")!, { room: "board" }).sentence;
  expect(onTheWayIn("").map((x) => x.id)).toEqual(["t_run"]);
  expect(words()).toBe(NOW);
  const cardM = draw(h(KeepSheetCard, { k: moving as never, stacked: false }));
  expect(cardM.text).toContain("手上 1 个");
  expect(cardM.text).not.toContain(TITLE);
  expect(cardM.text).not.toContain(OLD);

  const away = sheet({ state: "away", computer: "Macbook Pro M3", now: NOW, at: "2026-12-10T15:56:30.940Z" });
  const rowA = draw(h(KeepRow, { k: away as never, on: false }));
  expect(rowA.text).toContain("Macbook Pro M3 没响应");
  expect(rowA.classes.some((c) => c.startsWith("kp-peb"))).toBe(false);
  A.S.onHand!.keeps = [away as never];
  expect(words()).toBe("这一轮没响应");
  const cardA = draw(h(KeepSheetCard, { k: away as never, stacked: false }));
  // D988: its head follows the round away, never 随叫随到 beside a row that says 没响应.
  expect(cardA.text).toContain("这一轮在 Macbook Pro M3 上，它没响应");
  expect(cardA.text).not.toContain("随叫随到");
  // In the sidebar (the phone's Tasks), the short words, and what it last did on its second line.
  const { rowWords } = await import("../src/sidebar.tsx");
  expect(rowWords({ keep: away } as never)).toMatchObject({ right: "这一轮没响应", second: NOW });

  const resting = sheet({ state: "resting", now: "检查 RC 预检所需的子模块是否下载完成", at: "2026-12-10T15:56:31Z" });
  A.S.tasks.clear(); // a piece this device holds no task for is still said on the card
  const cardR = draw(h(KeepSheetCard, { k: resting as never, stacked: false }));
  expect(cardR.text).toContain("在等");
  expect(cardR.text).toContain("检查 RC 预检所需的子模块是否下载完成");
});

// D966: a part's chevron folds it at once. The home's sidebar answers a round trip later (a second or
// more to a far home); before, a click seemed to do nothing and a second one undid the first. The
// home's no puts it back.
test("a sidebar part folds at once, and a refused fold goes back", async () => {
  const { A } = await import("../src/app.ts");
  const { Store } = await import("../src/store.ts");
  const { strings } = await import("../src/i18n.ts");
  A.S = new Store();
  A.L = strings("zh");
  const sent: { t: string; op?: string; section?: string }[] = [];
  A.send = ((f: { t: string }) => (sent.push(f), true)) as never;
  A.S.welcomed = true;
  A.sbFold.clear();
  const onHand = (folded: string[]) => ({ t: "on_hand", onHand: { tasks: [card("t_rel", "发 Mem 0.10.134：rc 过了就 GA", "blocked"), card("t_conn", "Connect every local AI tool", "working")], counts: { needs_you: 0, working: 1, waiting: 1, done_today: 0 }, waiters: [], keeps: [{ id: "kp_rev", title: "nowledge-co 自动 PR 评审", run: "fresh", life: "on", taskIds: [], items: [], wakes: [], roundsRun: 3, asks: 0, week: 168, since: now }], sidebar: { pins: [], order: {}, folded, todos: [] } } });
  A.receive(onHand([]) as never);
  A.route = { name: "task", id: "t_rel", full: true };
  const { Sidebar } = await import("../src/sidebar.tsx");
  const { render, h } = await import("preact");
  const root = new El("div");
  const draw = () => render(h(Sidebar, {}), root as never);
  const chev = () => root.all().find((e) => e.attrs.class === "sb-chev" && (e.attrs["aria-label"] ?? "").includes("进行中"));
  draw();
  expect(root.textContent).toContain("Connect every local AI tool");
  expect(chev()).toBeTruthy();
  (chev() as unknown as { l: Record<string, (e: unknown) => void> }).l.Clickfalse!({});
  draw();
  expect(sent.at(-1)).toMatchObject({ t: "sidebar", op: "fold", section: "inprogress" });
  expect(root.textContent).not.toContain("Connect every local AI tool"); // folded before the home answered
  A.receive(onHand(["inprogress"]) as never);
  draw();
  expect(root.textContent).not.toContain("Connect every local AI tool");
  expect(A.sbFold.size).toBe(0); // the home agrees: nothing held here any more
  (chev() as unknown as { l: Record<string, (e: unknown) => void> }).l.Clickfalse!({});
  draw();
  expect(sent.at(-1)).toMatchObject({ op: "unfold" });
  expect(root.textContent).toContain("Connect every local AI tool");
  A.receive({ t: "sidebar_result", ok: false, error: "That part isn't in the sidebar." } as never);
  draw();
  expect(root.textContent).not.toContain("Connect every local AI tool"); // back as the home has it
  render(null, root as never);
});

// An Auto's page is asked once and waited for (a far home answers a second or more later; an ask
// every 1.5 s, and one on every change of its sheet, piled page after page). Resting on its row asks ahead.
test("an Auto's page is asked once while its answer is on the way", async () => {
  const { A } = await import("../src/app.ts");
  const { Store } = await import("../src/store.ts");
  const { strings } = await import("../src/i18n.ts");
  A.S = new Store();
  A.L = strings("zh");
  const sent: { t: string; id?: string }[] = [];
  A.send = ((f: { t: string }) => (sent.push(f), true)) as never;
  A.S.welcomed = true;
  const sheet = (asks: number, roundsRun: number) => ({ id: "kp_rev", title: "nowledge-co 自动 PR 评审", run: "fresh", life: "on", taskIds: [], items: [], wakes: [], roundsRun, asks, week: 168, since: now });
  const other = { ...sheet(0, 1), id: "kp_rel", title: "Mem release" };
  const onHand = (asks: number, roundsRun: number) => ({ t: "on_hand", onHand: { tasks: [], counts: { needs_you: 0, working: 0, waiting: 0, done_today: 0 }, waiters: [], keeps: [sheet(asks, roundsRun), other] } });
  A.receive(onHand(0, 3) as never);
  const { K, KeepPageView, openKeep, onKeepFrame, prefetchKeep } = await import("../src/keep.tsx");
  K.pages.clear();
  const { render, h } = await import("preact");
  const root = new El("div");
  const asks = (id: string) => sent.filter((f) => f.t === "keep" && f.id === id).length;
  const draw = async () => (render(h(KeepPageView, { room: "full" }), root as never), await new Promise((r) => setTimeout(r, 0)));
  openKeep("kp_rev");
  for (let i = 0; i < 5; i++) await draw();
  expect(asks("kp_rev")).toBe(1);
  K.askedAt = Date.now() - 9000; // unanswered past the wait: asked again, once
  await draw();
  await draw();
  expect(asks("kp_rev")).toBe(2);
  onKeepFrame({ t: "keep_result", id: "kp_rev", keep: { ...sheet(0, 3), said: "Look at the open PRs.", rounds: [], decisions: [] } } as never);
  K.askedAt = 0;
  await draw();
  expect(asks("kp_rev")).toBe(2); // answered: nothing more while nothing changes
  A.receive(onHand(0, 4) as never); // a change the page doesn't follow (its round count)
  await draw();
  expect(asks("kp_rev")).toBe(2);
  A.receive(onHand(1, 4) as never); // it asks something now: the page follows
  await draw();
  await draw();
  expect(asks("kp_rev")).toBe(3);
  prefetchKeep("kp_rel");
  prefetchKeep("kp_rel");
  expect(asks("kp_rel")).toBe(1);
  render(null, root as never);
});

// D1154: a press on any sidebar row opens it, the one open now too; ⌘-click puts it beside the opened one.
test("a press on a sidebar row opens its task; ⌘-click puts it beside", async () => {
  const { A } = await import("../src/app.ts");
  const { Store } = await import("../src/store.ts");
  const { strings } = await import("../src/i18n.ts");
  const was = { send: A.send, beside: A.openBeside };
  A.S = new Store();
  A.L = strings("en");
  A.send = (() => true) as never;
  A.S.welcomed = true;
  A.receive({ t: "on_hand", onHand: { tasks: [card("t_a", "Split checkout into three steps", "working"), card("t_b", "Rate limiting with a token bucket", "working")], counts: { needs_you: 0, working: 2, waiting: 0, done_today: 0 }, waiters: [], keeps: [] } } as never);
  const { Sidebar } = await import("../src/sidebar.tsx");
  const { render, h } = await import("preact");
  const beside: string[] = [];
  A.openBeside = (id) => void beside.push(id);
  const press = (metaKey: boolean) => {
    A.route = { name: "task", id: "t_a", full: true };
    const root = new El("div");
    render(h(Sidebar, {}), root as never);
    const row = root.all().find((e) => (e.attrs["aria-label"] ?? "").startsWith("Rate limiting") && (e.attrs.class ?? "").includes("sb-main"))!;
    (row as unknown as { l: Record<string, (e: unknown) => void> }).l.Clickfalse!({ type: "click", button: 0, metaKey, ctrlKey: false, shiftKey: false, altKey: false, preventDefault() {}, stopPropagation() {} });
    render(null, root as never);
    return (A.route as { id?: string }).id;
  };
  try {
    expect([press(true), beside]).toEqual(["t_a", ["t_b"]]);
    expect([press(false), beside]).toEqual(["t_b", ["t_b"]]);
  } finally {
    Object.assign(A, { send: was.send, openBeside: was.beside });
  }
});

// D1280 (7): what has waited two days or more with no known end stands in sight, the oldest first, three of them;
// one that has waited a day and a half still folds as quiet, and one with a time somebody set is no long wait.
test("long waits stay in sight, the oldest first", async () => {
  const { A } = await import("../src/app.ts");
  const { Store } = await import("../src/store.ts");
  const { strings } = await import("../src/i18n.ts");
  const { OnHandList, L } = await import("../src/onhand.tsx");
  const { render, h } = await import("preact");
  const ago = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();
  const waits: [string, number, object?][] = [["d3", 72], ["d7", 168], ["d5", 120], ["d4", 96], ["d6", 144], ["q1", 36], ["q2", 36], ["q3", 36], ["set", 200, { at: ago(-48), check: undefined, wakes: "task" }]];
  A.S = new Store();
  A.L = strings("en");
  A.send = (() => true) as never;
  A.S.welcomed = true;
  A.receive({
    t: "on_hand",
    onHand: {
      tasks: waits.map(([id, hours]) => ({ ...card(id, `Wait ${id}`, "blocked"), openedAt: ago(hours), updatedAt: ago(hours) })),
      counts: { needs_you: 0, working: 0, waiting: waits.length, done_today: 0 },
      waiters: waits.map(([id, hours, more]) => ({ waiterId: `w_${id}`, taskId: id, state: "armed", reason: "their answer", check: { argv: ["x"] }, armedAt: ago(hours), nextLookAt: ago(-1), ...more })),
    },
  } as never);
  A.route = { name: "onhand" };
  const draw = () => {
    const root = new El("div");
    render(h(OnHandList, { room: "board" }), root as never);
    const text = root.textContent.replace(/[\u200b\u2060]/g, "");
    render(null, root as never);
    return { text, long: L.order.filter((id) => id.startsWith("d")) };
  };
  const shut = draw();
  expect(shut.long).toEqual(["d7", "d6", "d5"]);
  expect(shut.text).toContain("2 more, waiting for over two days");
  L.longOn = true;
  expect(draw().long).toEqual(["d7", "d6", "d5", "d4", "d3"]);
  L.longOn = false;
});
