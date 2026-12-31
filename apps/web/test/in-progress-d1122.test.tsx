// D1122 (D1028): 进行中 / In progress is first, everywhere, and says where each task stands. The rows,
// their order, words and marks are one shared fixture both clients read (the Mac's
// inprogress_d1122_test.go); and a task opened from Tasks goes back to Tasks (D1122).
import { afterAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { A } from "../src/app.ts";
import { strings } from "../src/i18n.ts";
import { Store } from "../src/store.ts";
import * as o from "../src/onhand.tsx";
import { currentParts, rowWords } from "../src/sidebar.tsx";
import { rowSays } from "../src/row-says.ts";
import { SB_WAY_MAX, sbHeads, sbShown, type SbItem, type SbPart } from "../src/sidebar-model.ts";

const raw = readFileSync(join(import.meta.dir, "../../../packages/protocol/fixtures/in-progress.json"), "utf8");
type Row = { id: string; carrier: string; project: string; mark: string; tone: string; en: string; zh: string };
type Fx = { onHand: never; want: { parts: string[]; rows: Row[]; elsewhere: Record<string, string>; never: string[]; count: number; beside: number; auto: string; head: Record<string, string> } };
/** The fixture with its times stamped: "-N" is N minutes ago. */
const fixture = (): Fx => JSON.parse(raw, (_, v) => (typeof v === "string" && /^-\d+$/.test(v) ? new Date(Date.now() + Number(v) * 60_000).toISOString() : v));

const had = { S: A.S, L: A.L, route: A.route, send: A.send };
function home(lang: "zh" | "en" = "en") {
  A.S = new Store();
  A.L = strings(lang);
  A.send = (() => true) as never;
  A.S.welcomed = true;
  A.route = { name: "conv" };
  const f = fixture();
  A.receive({ t: "on_hand", onHand: f.onHand } as never);
  return f.want;
}
const way = () => currentParts().find((p) => p.key === "inprogress")!;
afterAll(() => Object.assign(A, had));

describe("进行中 / In progress, one fixture on both clients", () => {
  for (const lang of ["en", "zh"] as const)
    test(`its rows, order and words (${lang})`, () => {
      const want = home(lang);
      const keeps = new Map((A.S.onHand?.keeps ?? []).map((k) => [k.id, k.title]));
      // D1234: after the tasks, the Auto at work on a round now.
      expect(way().rows.at(-1)).toMatchObject({ kind: "keep", id: want.auto });
      const rows = way().rows.slice(0, -1).map((r) => {
        const w = rowWords(r);
        return { id: r.id, carrier: r.carrier ? keeps.get(r.carrier) : "", project: rowSays(r.task!, { room: "board" }).facts.find((f) => f.kind === "where")?.words ?? "", words: w.second, tone: w.tone ?? "" };
      });
      // D1152, D1260: a calm row is its title alone here, one whose pull request is in trouble too.
      expect(rows).toEqual(want.rows.map((r) => ({ id: r.id, carrier: r.carrier, project: r.project, words: "", tone: "" })));
      for (const id of ["docs", "refunds"]) expect(rowSays(A.S.tasks.get(id)!, { room: "board" }).sentence).toBe(want.rows.find((r) => r.id === id)![lang]);
      expect(o.headLine("")).toBe({ en: "6 at work, 6 waiting, 1 still going. One thing needs you.", zh: "6 个在做，6 个等结果，1 个还在进行。有一个待你处理。" }[lang]);
      // The overview counts all of it; the sidebar's part counts its own rows (D1245), the pinned and the groups' above it.
      expect([way().n, way().rows.length, o.wayCount("")]).toEqual([want.beside, want.beside, want.count]);
      expect(currentParts().find((p) => p.key === "group:g1")!.n).toBe(2);
    });

  test("it follows what is pinned; a task in it stands nowhere else but in 置顶 or its group", () => {
    const want = home();
    const parts = currentParts();
    expect(parts.map((p) => p.key)).toEqual(want.parts);
    const ids = parts.flatMap((p) => p.rows.filter((r) => r.task).map((r) => r.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const [id, part] of Object.entries(want.elsewhere)) expect([id, parts.find((p) => p.rows.some((r) => r.id === id))?.key]).toEqual([id, part]);
    for (const id of want.never) expect(ids).not.toContain(id);
    expect(o.wayCount("")).toBe(want.count);
  });

  test("D1245: a group is whole, over 进行中 while something in it is on its way; Compact says the same", () => {
    home();
    const p = currentParts().find((x) => x.key === "group:g1")!;
    expect(p.rows.map((r) => r.id)).toEqual(["limits", "csv"]);
    expect(o.waySections(o.onTheWayIn("")).map((x) => [x.key, x.tasks.length])).toEqual([["group:g1", 2], ["way", 10]]);
    const f = fixture() as unknown as { onHand: { tasks: { taskId: string; attention: string; prs?: unknown }[] } };
    for (const x of f.onHand.tasks) if (["csv", "limits"].includes(x.taskId)) (x.attention = "done"), delete x.prs;
    A.receive({ t: "on_hand", onHand: f.onHand } as never);
    const keys = currentParts().map((x) => x.key);
    expect(keys.indexOf("group:g1")).toBeGreaterThan(keys.indexOf("inprogress"));
  });

  test("a step landing never moves a row, and a kept order never applies", () => {
    home();
    const before = way().rows.map((r) => r.id);
    const f = fixture() as unknown as { onHand: { tasks: { taskId: string; updatedAt: string; latest?: { ts: string } }[] } };
    for (const x of f.onHand.tasks) if (["checkout", "search"].includes(x.taskId)) (x.updatedAt = new Date().toISOString()), x.latest && (x.latest.ts = x.updatedAt);
    A.receive({ t: "on_hand", onHand: f.onHand } as never);
    expect(way().rows.map((r) => r.id)).toEqual(before);
  });

  test("a task that finishes goes back to its project, one line again", () => {
    home();
    const f = fixture() as unknown as { onHand: { tasks: { taskId: string; attention: string }[] } };
    f.onHand.tasks.find((x) => x.taskId === "checkout")!.attention = "done";
    A.receive({ t: "on_hand", onHand: f.onHand } as never);
    const p = currentParts().find((x) => x.rows.some((r) => r.id === "checkout"))!;
    expect(p.key).toBe("project:github.com/acme/webshop");
    expect(rowWords(p.rows.find((r) => r.id === "checkout")!).second).toBe("");
  });

  test("past eight, n more; one over is a row; the opened task is never folded; one task alone has no head", () => {
    const row = (n: number) => ({ kind: "task", id: `t${n}`, part: "inprogress", done: false, at: 0 }) as SbItem;
    const part = (n: number): SbPart => ({ key: "inprogress", name: "进行中", rows: Array.from({ length: n }, (_, i) => row(i)) });
    expect(sbShown(part(SB_WAY_MAX + 1), false).folded).toBe(0);
    expect(sbShown(part(12), false)).toMatchObject({ folded: 4 });
    expect(sbShown(part(12), true).folded).toBe(0);
    const s = sbShown(part(12), false, (r) => r.id === "t11");
    expect(s.rows.map((r) => r.id)).toContain("t11");
    expect(s.folded).toBe(3);
    expect(sbHeads([part(1)])).toBe(false);
    expect(sbHeads([part(2)])).toBe(true);
  });

  test("Tasks' last step and the row say the same thing (the list's step was blank)", async () => {
    home();
    const { rowSays } = await import("../src/row-says.ts");
    expect(rowSays(A.S.tasks.get("checkout")!, { room: "list" })).toMatchObject({ sentence: "The payment step is next.", ink: "" });
    expect(rowSays(A.S.tasks.get("refunds")!, { room: "list" })).toMatchObject({ mark: "waiting", ink: "", sentence: "Some checks failed; nobody is on it yet" });
  });
});

describe("a task's menu (D1122)", () => {
  test("no menu offers to open an unnamed next task beside", () => {
    expect(readFileSync(join(import.meta.dir, "../src/task-menu.tsx"), "utf8")).not.toContain("openBeside");
  });
});
