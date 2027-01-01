// D1297: a task opens over the map, in a panel, and every way back lands where it was. The films and the walk are by hand
// (design/land.md, A task over the map); this keeps the addresses, the levels and the steps of history right.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { A, routeHash, type Route } from "../src/app.ts";
import { panelWidth } from "../src/land/land-task.tsx";
import { taskOf } from "../src/land/land.tsx";
import { depth, hashDepth, kindOf, overLand } from "../src/nav.ts";
import { houseName } from "../src/task-name.tsx";

const over: Route = { name: "task", id: "t/1", land: "over" }, page: Route = { name: "task", id: "t/1", land: "page" };
const g = globalThis as Record<string, any>;
const had = { location: g.location, history: g.history, matchMedia: g.matchMedia, scrollTo: g.scrollTo, document: g.document };
const was = { route: A.route, history: A.history, landUp: A.landUp };
let steps: { hash: string; state: any }[];

beforeEach(() => {
  steps = [{ hash: "#onhand", state: null }];
  g.location = { hash: "#onhand", pathname: "/app" };
  const put = (state: unknown, hash: string) => ({ hash: (g.location.hash = hash.startsWith("#") ? hash : ""), state });
  g.history = {
    get state() { return steps.at(-1)!.state; },
    pushState: (s: unknown, _: string, h: string) => steps.push(put(s, h)),
    replaceState: (s: unknown, _: string, h: string) => (steps[steps.length - 1] = put(s, h)),
    back: () => (steps.pop(), (g.location.hash = steps.at(-1)!.hash), A.fromHash()),
  };
  g.matchMedia = () => ({ matches: true }); // still: nothing waits for a move
  g.scrollTo = () => {};
  g.document = { documentElement: { dataset: {} }, querySelector: () => null, querySelectorAll: () => [] };
  (A as any).history = () => {};
  A.landUp = () => true;
  A.route = { name: "onhand" };
});
afterEach(() => {
  Object.assign(g, had);
  Object.assign(A, was);
});

describe("a task over the map (D1297)", () => {
  test("the house and the panel say the same: its name, and the part that is as it says", () => {
    const S = A.S as any, had = [S.tasks, S.onHand];
    const task = (id: string, state: string) => ({ id, events: [], card: { taskId: id, title: `The whole sentence that asked for ${id}`, attention: state, truth: { state } } });
    const x = { id: "w", main: "w", tasks: ["w", "cut"], name: "Pour the wax", state: "working" } as any;
    try {
      S.tasks = new Map([["w", task("w", "done")], ["cut", task("cut", "working")]]);
      S.onHand = { things: { list: [x] } };
      expect(taskOf(x)).toBe("cut");
      expect(taskOf({ ...x, checking: true })).toBe("w");
      expect(taskOf({ ...x, state: "needs_you", asks: [{ taskId: "w" }] })).toBe("w");
      expect(houseName(S.tasks.get("w"))).toBe("Pour the wax");
      expect(houseName(S.tasks.get("cut"))).toContain("cut");
    } finally {
      [S.tasks, S.onHand] = had;
    }
  });
  test("both addresses say where it stands, and read back", () => {
    expect(routeHash(over)).toBe("#task=t%2F1/map");
    expect(routeHash({ ...page, full: true } as Route)).toBe("#task=t%2F1/full/map-page");
    for (const r of [over, page, { ...over, full: true } as Route, { ...page, full: true } as Route]) {
      A.fromHash(routeHash(r));
      expect(A.route).toEqual(r);
    }
  });

  test("the panel is the map's own level; the whole page is one deeper", () => {
    expect([depth(over), depth(page)]).toEqual([1, 2]);
    expect([hashDepth(routeHash(over)), hashDepth(routeHash(page))]).toEqual([1, 2]);
    expect(overLand(page)).toBe(false);
    expect(kindOf(over, { name: "conv" })).toBe("back");
  });

  test("in, to the whole page, and back one step at a time, with nothing left behind", () => {
    A.go({ name: "task", id: "a" }); // any way in, a row of the list beside it too
    expect(A.route).toEqual({ name: "task", id: "a", land: "over" });
    A.go({ name: "task", id: "b" }); // another one takes its place, not one more step
    expect(steps.map((s) => s.hash)).toEqual(["#onhand", "#task=b/map"]);
    A.overToPage();
    expect(steps.at(-1)!.hash).toBe("#task=b/map-page");
    A.landBack();
    expect(A.route).toEqual({ name: "task", id: "b", land: "over" });
    expect(A.fromPage).toBe(true);
    A.landBack();
    expect(A.route).toEqual({ name: "onhand" });
    expect(steps.length).toBe(1);
  });

  test("come by a link, the way back is the same", () => {
    steps = [{ hash: "#task=b/map-page", state: null }];
    g.location.hash = "#task=b/map-page";
    A.fromHash();
    A.landBack();
    expect(A.route).toEqual({ name: "task", id: "b", land: "over" });
    A.landBack();
    expect(A.route).toEqual({ name: "onhand" });
    expect(steps).toEqual([{ hash: "#onhand", state: null }]);
  });

  test("with the list, a task opens as it always did", () => {
    A.landUp = () => false;
    A.go({ name: "task", id: "a" });
    expect(A.route).toEqual({ name: "task", id: "a" });
  });

  test("the panel keeps a readable measure and leaves the map its half", () => {
    expect([700, 744, 1112, 1400].map(panelWidth)).toEqual([420, 420, 556, 640]);
  });
});
