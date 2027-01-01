// #388: a write card whose write failed on Go and was asked again, corrected, folds away in the
// conversation: the retry card says the last try didn't go through, so the same question never
// stands twice. Drawn by the real view (Preact into a small DOM, the harness of keep-ask-379).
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
const had = { document: g.document, matchMedia: g.matchMedia, requestAnimationFrame: g.requestAnimationFrame, addEventListener: g.addEventListener, removeEventListener: g.removeEventListener, location: g.location, history: g.history, localStorage: g.localStorage };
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

const at = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
const Q = "记一笔午饭 12.5？";
const RETRY = "上一次没成，这次改过了。";
const write = { connection: "Book", action: "add_entry" };
const events = (retry: boolean) => [
  { seq: 1, ts: at(-5), persona: "default", stream: "channel", origin: "user", kind: "user_msg", body: { text: "午饭 12.5" } },
  { seq: 2, ts: at(-5), persona: "default", stream: "channel", origin: "partner", kind: "decision", body: { decisionId: "d1", question: Q, goLabel: "记上", defaultOption: "hold", reversible: false, write } },
  { seq: 3, ts: at(-4), persona: "default", stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d1", option: "go", by: "user", write } },
  { seq: 4, ts: at(-4), persona: "default", stream: "channel", origin: "system", kind: "connection_call", body: { callId: "c1", connectionId: "k1", connection: "Book", action: "add_entry", op: "write", state: "failed", decisionId: "d1", staged: true, error: "validation error" } },
  {
    seq: 5,
    ts: at(-4),
    persona: "default",
    stream: "channel",
    origin: "partner",
    kind: "decision",
    body: { decisionId: "d2", question: (retry ? RETRY : "") + Q, goLabel: "记上", defaultOption: "hold", reversible: false, write, ...(retry ? { retries: "d1" } : {}) },
  },
];

async function draw(retry: boolean, log: unknown[] = events(retry), lang: "zh" | "en" = "zh") {
  const { A } = await import("../src/app.ts");
  const { Store } = await import("../src/store.ts");
  const { strings } = await import("../src/i18n.ts");
  const { Ask, foldedRetry } = await import("../src/views.tsx");
  const { render, h } = await import("preact");
  const S = new Store();
  A.S = S;
  A.L = strings(lang);
  A.base = "http://127.0.0.1/";
  A.send = (() => true) as never;
  A.route = { name: "conv" };
  S.apply({ t: "events", events: log } as never);
  const d1 = S.decisions.get("d1")!;
  const d2 = S.decisions.get("d2")!;
  const conv = new El("div");
  render(h(Ask, { d: d2 }), conv as never);
  await new Promise((r) => setTimeout(r, 10));
  const text = conv.textContent;
  render(null, conv as never);
  return { S, text, folded: [foldedRetry(d1), foldedRetry(d2)] };
}

test("#388: the earlier card folds away when a later card asks it again, corrected; the retry card says why", async () => {
  const { S, text, folded } = await draw(true);
  expect(S.retriedBy.get("d1")).toBe("d2");
  expect(folded).toEqual([true, false]);
  expect(text).toContain(RETRY + Q);
});

test("#388: without a retry both cards stand, as before", async () => {
  const { S, folded } = await draw(false);
  expect(S.retriedBy.size).toBe(0);
  expect(folded).toEqual([false, false]);
});

// D1301 (#1054): a write whose service says nothing of itself: the card says, before the press, what Always
// do this would cover and what isn't known; a run's pause is held and answered in its own words.
test("D1301: Always do this on an undeclared write says its one place and what the service left unsaid; a pause has its own two words", async () => {
  const { answeredWords } = await import("../src/views.tsx");
  const conn = (more: object) => ({ connectionId: "k1", connection: "OOMOL", action: "notion.create_page", unsaid: true, who: "w", ...more });
  const card = (more: object, id = "d2") => [...events(false).slice(0, 4), { seq: 5, ts: at(-4), persona: "default", stream: "channel", origin: "partner", kind: "decision", body: { decisionId: id, question: Q, goLabel: "记上", defaultOption: "hold", reversible: false, write, ...more } }];
  const always = (more: object) => ({ always: { action: "connection_write", where: ["x"], conn: conn(more) } });
  expect((await draw(false, card(always({ at: { ids: ["p"], name: "读书清单" } })))).text).toContain("「以后这类直接做」只管「读书清单」这一处。OOMOL 没说谁能看到，也没说能不能撤回。");
  expect((await draw(false, card(always({ at: { ids: ["p"] } })), "en")).text).toContain("covers only the place this one goes to. OOMOL doesn't say who can see it or whether it can be undone.");
  expect((await draw(false, card(always({})), "en")).text).toContain("covers everywhere in this account.");
  expect((await draw(false, card({ always: { action: "connection_write", where: ["x"], conn: { ...conn({}), unsaid: undefined } } }))).text).not.toContain("没说");
  const pause = { goLabel: "接着写", holdLabel: "先停下", write: { ...write, more: { standing: "s", run: 1, done: 7, upTo: 20 } } };
  const { S, text } = await draw(false, card(pause));
  expect(text).toContain("接着写");
  expect(text).toContain("先停下");
  expect(text).not.toContain("以后这类直接做");
  S.apply({ t: "events", events: [{ seq: 6, ts: at(-3), persona: "default", stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d2", option: "hold", by: "user" } }] } as never);
  expect(answeredWords(S.decisions.get("d2")!)).toContain("先停下");
});
