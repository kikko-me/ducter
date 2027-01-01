import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { ClientFrame, LogEvent, ServerFrame } from "@ducter/protocol";
import { indexOf } from "@ducter/protocol/src/session.ts";
import { AT_END, gapOf } from "../src/follow.ts";
import { clearTaskPlaces, readTaskPlace, resetTaskPlaces, saveTaskPlace, TASK_JUMP_GAP } from "../src/task-place.ts";

// ---- lightweight DOM with layout geometry for TaskView + VTurns scroll tests ----

const TURN_H = 140;
const TURN_GAP = 28;
const VIEWPORT_H = 600;

class Node_ {
  childNodes: Node_[] = [];
  parentNode: Node_ | null = null;
  listeners = new Map<string, ((e: unknown) => void)[]>();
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
  addEventListener(type: string, fn: (e: unknown) => void) {
    const key = type.toLowerCase();
    const list = this.listeners.get(key) ?? [];
    list.push(fn);
    this.listeners.set(key, list);
  }
  removeEventListener(type: string, fn: (e: unknown) => void) {
    const key = type.toLowerCase();
    this.listeners.set(key, (this.listeners.get(key) ?? []).filter((f) => f !== fn));
  }
  dispatchEvent(e: { type: string }) {
    const key = e.type.toLowerCase();
    const ev = { ...e, target: this, currentTarget: this, preventDefault() {}, stopPropagation() {} };
    for (const fn of this.listeners.get(key) ?? []) fn.call(this, ev);
    return true;
  }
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

function toCamel(s: string): string {
  return s.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

class El extends Node_ {
  attrs: Record<string, string> = {};
  style: Record<string, unknown> & { setProperty: (k: string, v: string) => void; removeProperty: (k: string) => void };
  dataset: Record<string, string> = {};
  scrollWidth = 800;
  clientWidth = 800;
  offsetWidth = 800;
  scrollLeft = 0;
  onscroll = null;
  onclick = null;
  private _scrollTop = 0;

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
  get tagName() {
    return this.nodeName;
  }
  get children(): El[] {
    return this.childNodes.filter((c): c is El => c instanceof El);
  }
  get classes(): string[] {
    return (this.attrs.class ?? "").split(/\s+/).filter(Boolean);
  }

  setAttribute(k: string, v: string) {
    const val = String(v);
    this.attrs[k] = val;
    if (k.startsWith("data-")) this.dataset[toCamel(k.slice(5))] = val;
  }
  getAttribute(k: string) {
    return this.attrs[k] ?? null;
  }
  removeAttribute(k: string) {
    delete this.attrs[k];
    if (k.startsWith("data-")) delete this.dataset[toCamel(k.slice(5))];
  }
  hasAttribute(k: string) {
    return k in this.attrs;
  }

  get clientHeight(): number {
    return this.classes.includes("scroll") ? VIEWPORT_H : this.offsetHeight;
  }

  get offsetHeight(): number {
    const sh = this.style.height;
    if (typeof sh === "string" && sh.endsWith("px")) return Math.max(0, Math.round(parseFloat(sh)));
    const cls = this.classes;
    if (cls.includes("task-head")) return 100;
    if (cls.includes("outcome")) return 80;
    if (cls.includes("turn")) return cls.includes("ph") ? 0 : TURN_H;
    if (cls.includes("vturns")) {
      const ch = this.children;
      if (!ch.length) return 0;
      let total = 0;
      for (let i = 0; i < ch.length; i++) {
        total += ch[i]!.offsetHeight;
        if (i > 0) total += TURN_GAP;
      }
      return total;
    }
    if (cls.includes("turns")) {
      return this.children.reduce((sum, c) => sum + (c.classes.includes("vturns") ? c.offsetHeight : c.classes.includes("tx") ? 60 : 40), 0);
    }
    return 0;
  }

  get scrollHeight(): number {
    if (!this.classes.includes("scroll")) return this.offsetHeight;
    let total = 0;
    for (const c of this.children) total += c.offsetHeight;
    return Math.max(VIEWPORT_H, total);
  }

  get scrollTop(): number {
    return this._scrollTop;
  }
  set scrollTop(v: number) {
    if (this.classes.includes("scroll")) {
      const max = Math.max(0, this.scrollHeight - this.clientHeight);
      this._scrollTop = Math.max(0, Math.min(max, Math.round(v)));
    } else {
      this._scrollTop = v;
    }
  }

  scrollTo(opts?: { top?: number } | number) {
    if (typeof opts === "number") this.scrollTop = opts;
    else if (opts && typeof opts.top === "number") this.scrollTop = opts.top;
  }

  private findScrollerAndTop(): { scroller: El | null; contentTop: number } {
    if (this.classes.includes("scroll")) return { scroller: this, contentTop: 0 };
    const p = this.parentNode;
    if (!(p instanceof El)) return { scroller: null, contentTop: 0 };
    const parentPos = p.findScrollerAndTop();
    if (!parentPos.scroller) return { scroller: null, contentTop: 0 };
    let y = parentPos.contentTop;
    const isVTurns = p.classes.includes("vturns");
    const siblings = p.children;
    for (let i = 0; i < siblings.length; i++) {
      const sib = siblings[i]!;
      if (isVTurns && i > 0) y += TURN_GAP;
      if (sib === this) return { scroller: parentPos.scroller, contentTop: y };
      y += sib.offsetHeight;
    }
    return { scroller: parentPos.scroller, contentTop: y };
  }

  getBoundingClientRect() {
    if (this.classes.includes("scroll")) {
      return { x: 0, y: 0, top: 0, left: 0, right: 800, bottom: this.clientHeight, width: 800, height: this.clientHeight };
    }
    const { scroller, contentTop } = this.findScrollerAndTop();
    const h = this.offsetHeight;
    const top = scroller ? contentTop - scroller.scrollTop : 0;
    return { x: 0, y: top, top, left: 0, right: 800, bottom: top + h, width: 800, height: h };
  }

  matches(sel: string): boolean {
    const s = sel.trim();
    if (!s) return false;
    let rest = s;
    const notMatches: string[] = [];
    rest = rest.replace(/:not\(([^)]+)\)/g, (_, inner: string) => {
      notMatches.push(inner);
      return "";
    });
    for (const nm of notMatches) if (this.matches(nm)) return false;
    const attrMatches: [string, string | undefined][] = [];
    rest = rest.replace(/\[([a-z0-9_-]+)(?:="([^"]*)")?\]/gi, (_, name: string, val?: string) => {
      attrMatches.push([name, val]);
      return "";
    });
    for (const [name, val] of attrMatches) {
      if (!(name in this.attrs)) return false;
      if (val !== undefined && this.attrs[name] !== val) return false;
    }
    const tagMatch = /^[a-z0-9_-]+/i.exec(rest);
    if (tagMatch) {
      if (this.localName.toLowerCase() !== tagMatch[0]!.toLowerCase()) return false;
      rest = rest.slice(tagMatch[0]!.length);
    }
    const clsMatches = [...rest.matchAll(/\.([a-z0-9_-]+)/gi)].map((m) => m[1]!);
    for (const cls of clsMatches) {
      if (!this.classes.includes(cls)) return false;
    }
    return true;
  }

  closest(sel: string): El | null {
    for (let x: Node_ | null = this; x; x = x.parentNode) {
      if (x instanceof El && x.matches(sel)) return x;
    }
    return null;
  }

  querySelector(sel: string): El | null {
    return this.querySelectorAll(sel)[0] ?? null;
  }

  querySelectorAll(sel: string): El[] {
    const s = sel.trim();
    if (s.startsWith(":scope >")) {
      const sub = s.slice(":scope >".length).trim();
      return this.children.filter((c) => c.matches(sub));
    }
    return this.all().filter((c) => c.matches(s));
  }

  getContext() {
    return { measureText: () => ({ width: 0 }), font: "" } as never;
  }
  focus() {}
  blur() {}
  scrollIntoView() {}
  animate() {
    return { finished: Promise.resolve(), cancel() {}, onfinish: null };
  }
  get classList() {
    return {
      add: (...cs: string[]) => {
        const cur = new Set(this.classes);
        for (const c of cs) cur.add(c);
        this.attrs.class = [...cur].join(" ");
      },
      remove: (...cs: string[]) => {
        const rem = new Set(cs);
        this.attrs.class = this.classes.filter((c) => !rem.has(c)).join(" ");
      },
      toggle: (c: string) => {
        if (this.classes.includes(c)) this.classList.remove(c);
        else this.classList.add(c);
      },
      contains: (c: string) => this.classes.includes(c),
    };
  }
  all(): El[] {
    const out: El[] = [];
    const go = (n: Node_) => {
      for (const c of n.childNodes) {
        if (c instanceof El) {
          out.push(c);
          go(c);
        }
      }
    };
    go(this);
    return out;
  }
}

const g = globalThis as Record<string, unknown>;
const had = {
  document: g.document,
  matchMedia: g.matchMedia,
  requestAnimationFrame: g.requestAnimationFrame,
  cancelAnimationFrame: g.cancelAnimationFrame,
  ResizeObserver: g.ResizeObserver,
  MutationObserver: g.MutationObserver,
  IntersectionObserver: g.IntersectionObserver,
  addEventListener: g.addEventListener,
  removeEventListener: g.removeEventListener,
  getComputedStyle: g.getComputedStyle,
  scrollTo: g.scrollTo,
  location: g.location,
  history: g.history,
  localStorage: g.localStorage,
};

const mem = new Map<string, string>();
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

let A: Awaited<typeof import("../src/app.ts")>["A"];
let Store: Awaited<typeof import("../src/store.ts")>["Store"];
let strings: Awaited<typeof import("../src/i18n.ts")>["strings"];
let TaskView: Awaited<typeof import("../src/views.tsx")>["TaskView"];
let render: typeof import("preact").render;
let h: typeof import("preact").h;

beforeAll(async () => {
  g.document = doc;
  g.matchMedia = (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  g.requestAnimationFrame = (f: () => void) => setTimeout(f, 0);
  g.cancelAnimationFrame = (id: number) => clearTimeout(id);
  g.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  g.MutationObserver = class {
    observe() {}
    disconnect() {}
  };
  g.IntersectionObserver = g.ResizeObserver;
  g.addEventListener = () => {};
  g.removeEventListener = () => {};
  g.getComputedStyle = () => ({ getPropertyValue: () => "", fontSize: "16px", lineHeight: "24px", paddingTop: "0px", paddingBottom: "0px", rowGap: `${TURN_GAP}px`, display: "flex", visibility: "visible" });
  g.scrollTo = () => {};
  g.location = { hash: "", pathname: "/app", href: "http://127.0.0.1/app", search: "" };
  g.history = { length: 2, state: null, replaceState() {}, pushState() {}, back() {} };
  g.localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
    key: (i: number) => [...mem.keys()][i] ?? null,
    get length() {
      return mem.size;
    },
  };

  ({ A } = await import("../src/app.ts"));
  ({ Store } = await import("../src/store.ts"));
  ({ strings } = await import("../src/i18n.ts"));
  ({ TaskView } = await import("../src/views.tsx"));
  ({ render, h } = await import("preact"));
});

beforeEach(() => {
  mem.clear();
  resetTaskPlaces();
  A.S = new Store();
  A.L = strings("zh");
  A.send = ((_: ClientFrame) => true) as never;
  A.S.welcomed = true;
  A.receive({ t: "welcome", persona: "default", personaName: "Ducter", headSeq: 0 } as ServerFrame);
});

afterAll(() => {
  A.S = new Store();
  A.send = (() => true) as never;
  A.route = { name: "conv" };
  A.sheet = null;
  A.modelsAskedFor = "";
  A.draft = "";
  resetTaskPlaces();
  g.document = had.document;
  g.matchMedia = had.matchMedia;
  g.requestAnimationFrame = had.requestAnimationFrame;
  g.cancelAnimationFrame = had.cancelAnimationFrame;
  g.ResizeObserver = had.ResizeObserver;
  g.MutationObserver = had.MutationObserver;
  g.IntersectionObserver = had.IntersectionObserver;
  g.addEventListener = had.addEventListener;
  g.removeEventListener = had.removeEventListener;
  g.getComputedStyle = had.getComputedStyle;
  g.scrollTo = had.scrollTo;
  g.location = had.location;
  g.history = had.history;
  g.localStorage = had.localStorage;
});

function makeEv(taskId: string, seq: number, kind: string, body: unknown, origin = "task"): LogEvent {
  return {
    seq,
    ts: new Date(Date.parse("2026-11-27T09:00:00Z") + seq * 1000).toISOString(),
    persona: "default",
    stream: `task:${taskId}`,
    origin,
    kind,
    body,
  } as LogEvent;
}

function buildTurnsEvents(taskId: string, turnCount: number, attention: "working" | "done" | "failed"): LogEvent[] {
  const out: LogEvent[] = [
    makeEv(taskId, 1, "task_open", {
      taskId,
      title: `Task ${taskId}`,
      project: "",
      place: { kind: "none" },
      harness: "claude-code",
      brief: "Fix the flaky compaction test.",
    }, "partner"),
    makeEv(taskId, 2, "task_event", { taskId, role: "assistant", text: "Initial reply" }),
  ];
  let seq = 3;
  for (let i = 1; i < turnCount; i++) {
    out.push(makeEv(taskId, seq++, "task_event", { taskId, role: "user", from: "user", text: `Follow-up ${i}` }, "user"));
    out.push(makeEv(taskId, seq++, "task_event", { taskId, role: "assistant", text: `Answer ${i}` }));
  }
  out.push(
    makeEv(
      taskId,
      seq++,
      "task_state",
      {
        taskId,
        attention,
        residency: attention === "working" ? "hot" : "warm",
        ...(attention === "done" ? { summary: "All checks green." } : {}),
      },
      "system",
    ),
  );
  return out;
}

const flush = async () => {
  await new Promise((r) => setTimeout(r, 15));
  await new Promise((r) => setTimeout(r, 5));
};

const findScroller = (root: El) => root.querySelector(".task-page")!;
const findJump = (root: El) => root.querySelector("button.jump");

describe("TaskView scroll positioning and persistence", () => {
  test("first open of a working task lands at bottom and stays pinned as task_index and live events arrive", async () => {
    const id = "w1";
    const allEvs = buildTurnsEvents(id, 14, "working");
    A.receive({ t: "task_history", taskId: id, events: allEvs.slice(-16), more: true } as ServerFrame);
    A.route = { name: "task", id };

    const root = new El("div");
    render(h(TaskView, { id, full: false }), root as never);
    await flush();

    const sc = findScroller(root);
    expect(sc.scrollHeight).toBeGreaterThan(VIEWPORT_H);
    expect(gapOf(sc)).toBe(0);

    // Full session index arrives after initial history: viewport must stay pinned at the end.
    A.receive({ t: "task_index", taskId: id, index: indexOf(allEvs) } as ServerFrame);
    render(h(TaskView, { id, full: false }), root as never);
    await flush();
    expect(gapOf(sc)).toBe(0);

    // Live streaming event arrives while at bottom: still pinned at bottom.
    const nextSeq = allEvs.at(-1)!.seq + 1;
    A.receive({ t: "events", events: [makeEv(id, nextSeq, "task_event", { taskId: id, role: "assistant", text: "Streaming update" })] } as ServerFrame);
    render(h(TaskView, { id, full: false }), root as never);
    await flush();
    expect(gapOf(sc)).toBe(0);

    render(null, root as never);
    await flush();
  });

  test("first open of a finished (done) task lands at bottom instead of scrollTop=0", async () => {
    const id = "d1";
    const evs = buildTurnsEvents(id, 12, "done");
    A.receive({ t: "task_history", taskId: id, events: evs } as ServerFrame);
    A.receive({ t: "task_index", taskId: id, index: indexOf(evs) } as ServerFrame);
    A.route = { name: "task", id };

    const root = new El("div");
    render(h(TaskView, { id, full: false }), root as never);
    await flush();

    const sc = findScroller(root);
    expect(sc.scrollHeight).toBeGreaterThan(VIEWPORT_H);
    expect(gapOf(sc)).toBe(0);

    render(null, root as never);
    await flush();
  });

  test("first open of a failed task lands at bottom too", async () => {
    const id = "f1";
    const evs = buildTurnsEvents(id, 12, "failed");
    A.receive({ t: "task_history", taskId: id, events: evs } as ServerFrame);
    A.receive({ t: "task_index", taskId: id, index: indexOf(evs) } as ServerFrame);
    A.route = { name: "task", id };

    const root = new El("div");
    render(h(TaskView, { id, full: false }), root as never);
    await flush();

    const sc = findScroller(root);
    expect(sc.scrollHeight).toBeGreaterThan(VIEWPORT_H);
    expect(gapOf(sc)).toBe(0);

    render(null, root as never);
    await flush();
  });

  test("scrolling up detaches follow, keeps place during streaming, shows Jump to latest on both working and done tasks, and Jump returns to bottom", async () => {
    for (const att of ["working", "done"] as const) {
      const id = `scroll-${att}`;
      const evs = buildTurnsEvents(id, 14, att);
      A.receive({ t: "task_history", taskId: id, events: evs } as ServerFrame);
      A.receive({ t: "task_index", taskId: id, index: indexOf(evs) } as ServerFrame);
      A.route = { name: "task", id };

      const root = new El("div");
      render(h(TaskView, { id, full: false }), root as never);
      await flush();

      const sc = findScroller(root);
      expect(findJump(root)).toBeNull();

      // Scroll up far past AT_END & TASK_JUMP_GAP
      const targetTop = Math.max(100, sc.scrollHeight - VIEWPORT_H - TASK_JUMP_GAP - 300);
      sc.scrollTop = targetTop;
      sc.dispatchEvent({ type: "scroll" });
      render(h(TaskView, { id, full: false }), root as never);
      await flush();

      // VTurns measures newly revealed upper turns and preserves the anchored turn
      // visually (D320), settling scrollTop after initial measurement.
      const settledTop = sc.scrollTop;
      expect(gapOf(sc)).toBeGreaterThan(TASK_JUMP_GAP);
      const jumpBtn = findJump(root);
      expect(jumpBtn).not.toBeNull();

      // Streaming event while scrolled up must NOT yank viewport back to bottom.
      const nextSeq = evs.at(-1)!.seq + 1;
      A.receive({ t: "events", events: [makeEv(id, nextSeq, "task_event", { taskId: id, role: "assistant", text: "Later chunk" })] } as ServerFrame);
      render(h(TaskView, { id, full: false }), root as never);
      await flush();
      expect(sc.scrollTop).toBe(settledTop);

      // Clicking Jump to latest returns to bottom and hides Jump button.
      jumpBtn!.dispatchEvent({ type: "click" });
      render(h(TaskView, { id, full: false }), root as never);
      await flush();
      expect(gapOf(sc)).toBeLessThanOrEqual(AT_END);
      expect(findJump(root)).toBeNull();
      expect(readTaskPlace(id)?.following).toBe(true);

      render(null, root as never);
      await flush();
    }
  });

  test("unmounting a scrolled-up task saves its turn-anchored place and remounting restores it", async () => {
    const id = "persist1";
    const evs = buildTurnsEvents(id, 14, "done");
    A.receive({ t: "task_history", taskId: id, events: evs } as ServerFrame);
    A.receive({ t: "task_index", taskId: id, index: indexOf(evs) } as ServerFrame);
    A.route = { name: "task", id };

    const root = new El("div");
    render(h(TaskView, { id, full: false }), root as never);
    await flush();

    const sc = findScroller(root);
    sc.scrollTop = 420;
    sc.dispatchEvent({ type: "scroll" });
    await flush();
    // Capture scrollTop after VTurns measures revealed upper turns (D320 anchoring).
    const settledTop = sc.scrollTop;
    expect(gapOf(sc)).toBeGreaterThan(TASK_JUMP_GAP);

    // Unmount (e.g., navigate back to OnHand or switch task) -> persists immediately.
    render(null, root as never);
    await flush();

    const saved = readTaskPlace(id);
    expect(saved).toBeDefined();
    expect(saved!.following).toBe(false);
    expect(saved!.seq).toBeGreaterThan(0);

    // Remount fresh TaskView -> restores at saved turn position instead of 0 or bottom.
    const root2 = new El("div");
    render(h(TaskView, { id, full: false }), root2 as never);
    await flush();

    const sc2 = findScroller(root2);
    expect(Math.abs(sc2.scrollTop - settledTop)).toBeLessThanOrEqual(4);
    expect(gapOf(sc2)).toBeGreaterThan(TASK_JUMP_GAP);
    expect(findJump(root2)).not.toBeNull();

    render(null, root2 as never);
    await flush();
  });

  test("unmounting before historyLoaded does not overwrite a previously saved place", async () => {
    const id = "preload1";
    saveTaskPlace(id, { following: false, seq: 7, offset: 12, top: 450, at: 1000 });
    // Task exists in store with partial events, but historyLoaded is false.
    A.receive({ t: "events", events: [makeEv(id, 1, "task_open", { taskId: id, title: "Pending", project: "", place: { kind: "none" }, harness: "claude-code", brief: "Wait" }, "partner")] } as ServerFrame);
    A.route = { name: "task", id };

    const root = new El("div");
    render(h(TaskView, { id, full: false }), root as never);
    await flush();
    render(null, root as never);
    await flush();

    expect(readTaskPlace(id)).toMatchObject({ following: false, seq: 7, offset: 12, top: 450 });
  });

  test("a disconnect clears places and the unmount right after cannot write one back", async () => {
    const id = "gone1";
    const evs = buildTurnsEvents(id, 14, "done");
    A.receive({ t: "task_history", taskId: id, events: evs } as ServerFrame);
    A.receive({ t: "task_index", taskId: id, index: indexOf(evs) } as ServerFrame);
    A.route = { name: "task", id };

    saveTaskPlace(id, { following: false, seq: 1, offset: 0, top: 420, at: 1000 });
    const root = new El("div");
    render(h(TaskView, { id, full: false }), root as never);
    await flush();
    expect(readTaskPlace(id)).toBeDefined();

    // The home refused the token: main.tsx clears the pairing's device data, then the task
    // view unmounts. The unmount must not put the reading place back (it is the pairing's).
    clearTaskPlaces();
    render(null, root as never);
    await flush();
    expect(readTaskPlace(id)).toBeUndefined();
  });

  test("sending a follow-up message while scrolled up jumps to bottom and saves following=true", async () => {
    const id = "send1";
    const evs = buildTurnsEvents(id, 14, "done");
    A.receive({ t: "task_history", taskId: id, events: evs } as ServerFrame);
    A.receive({ t: "task_index", taskId: id, index: indexOf(evs) } as ServerFrame);
    A.route = { name: "task", id };

    const root = new El("div");
    render(h(TaskView, { id, full: false }), root as never);
    await flush();

    const sc = findScroller(root);
    sc.scrollTop = 300;
    sc.dispatchEvent({ type: "scroll" });
    render(h(TaskView, { id, full: false }), root as never);
    await flush();
    expect(findJump(root)).not.toBeNull();

    // Simulate user sending a follow-up in this task (D585)
    A.S.addSend(id, "Also check the dark theme.", Date.now(), "c1");
    render(h(TaskView, { id, full: false }), root as never);
    await flush();

    expect(gapOf(sc)).toBe(0);
    expect(findJump(root)).toBeNull();
    expect(readTaskPlace(id)?.following).toBe(true);

    render(null, root as never);
    await flush();
  });

  test("switching between two tasks keeps each task's own reading place and phone layout keys TaskView by task id", async () => {
    const evA = buildTurnsEvents("tA", 14, "done");
    const evB = buildTurnsEvents("tB", 14, "done");
    A.receive({ t: "task_history", taskId: "tA", events: evA } as ServerFrame);
    A.receive({ t: "task_index", taskId: "tA", index: indexOf(evA) } as ServerFrame);
    A.receive({ t: "task_history", taskId: "tB", events: evB } as ServerFrame);
    A.receive({ t: "task_index", taskId: "tB", index: indexOf(evB) } as ServerFrame);

    const root = new El("div");
    A.route = { name: "task", id: "tA" };
    render(h(TaskView, { key: "tA", id: "tA", full: false }), root as never);
    await flush();

    const scA = findScroller(root);
    scA.scrollTop = 360;
    scA.dispatchEvent({ type: "scroll" });
    await flush();

    // Switch to task B -> unmounts A (saving A's place) and opens B at its end
    A.route = { name: "task", id: "tB" };
    render(h(TaskView, { key: "tB", id: "tB", full: false }), root as never);
    await flush();

    const scB = findScroller(root);
    expect(gapOf(scB)).toBe(0);
    expect(readTaskPlace("tA")?.following).toBe(false);

    // Switch back to task A -> unmounts B (saving following=true) and restores A's scrolled-up place
    A.route = { name: "task", id: "tA" };
    render(h(TaskView, { key: "tA", id: "tA", full: false }), root as never);
    await flush();

    const scA2 = findScroller(root);
    expect(Math.abs(scA2.scrollTop - 360)).toBeLessThanOrEqual(4);
    expect(readTaskPlace("tB")?.following).toBe(true);

    render(null, root as never);
    await flush();

    const mainSrc = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
    expect(mainSrc).toContain('{r.name === "task" && !over && <TaskView key={r.id} id={r.id} />}');
  });
});
