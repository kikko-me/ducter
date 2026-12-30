// D1234: what is at work right now is always in sight in 进行中 / In progress, and the numbers are of what is
// drawn. On a made-up board of the shape the author's phone hid it on (packages/protocol/fixtures/at-work.json,
// which the Mac's at_work_d1234_test.go reads too): first as data, then the real page in headless Chrome.
import { afterAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { A } from "../src/app.ts";
import { strings } from "../src/i18n.ts";
import { L, atHandCount, autosAtWork, headLine, isAtWork, onTheWayIn, wayCount, workSeen } from "../src/onhand.tsx";
import { roundsAsOne } from "../src/onhand-list.tsx";
import { currentParts, rowWords } from "../src/sidebar.tsx";
import { roundIds, SB_WAY_MAX, wayFold } from "../src/sidebar-model.ts";
import { Store } from "../src/store.ts";
import raw from "../../../packages/protocol/fixtures/at-work.json";
import { stamped } from "./at-work-board.ts";
import { rendered, withChrome, type Tab } from "./chrome-probe.ts";

const had = { S: A.S, L: A.L, route: A.route, send: A.send };
afterAll(() => (Object.assign(A, had), workSeen.board.clear(), workSeen.sidebar.clear()));
type Card = { taskId: string; title: string; attention: string; projectKey?: string; truth?: unknown; prs?: unknown };
type Keep = { id: string; title: string; run: string; taskIds: string[]; items: { taskId: string; title: string; at: string }[] };
type Board = { tasks: Card[]; keeps: Keep[]; sidebar: { pins: { kind: string; id: string }[] }; truth: { working: { taskId: string }[] }; calls?: unknown[] };
function home(lang: "zh" | "en" = "en", change: (b: Board) => void = () => {}) {
  A.S = new Store();
  A.L = strings(lang);
  A.send = (() => true) as never;
  A.S.welcomed = true;
  A.route = { name: "conv" };
  Object.assign(L, { group: "", find: "", source: "", tfilter: {} });
  const f = stamped(raw, lang) as { onHand: Board; want: { working: string[]; auto: string; never: string[]; count: number; beside: number; head: string } };
  change(f.onHand);
  A.receive({ t: "on_hand", onHand: f.onHand } as never);
  return f.want;
}
const way = () => currentParts().find((p) => p.key === "inprogress")!;

describe("one reading of at work", () => {
  for (const lang of ["en", "zh"] as const)
    test(`the head, the count and the rows agree with the home's truth (${lang})`, () => {
      const want = home(lang);
      const drawn = [...onTheWayIn("").filter(isAtWork).map((x) => x.id), ...autosAtWork("").map((x) => x.task.id)];
      expect(drawn.sort()).toEqual([...want.working].sort());
      expect(drawn.sort()).toEqual(A.S.onHand!.truth!.working.map((x) => x.taskId!).sort());
      expect(headLine("")).toBe(want.head);
      expect([wayCount(""), way().n, way().rows.length]).toEqual([want.count, want.beside, want.beside]);
      expect(atHandCount()).toBe(want.count + 1); // and the one that asks
    });

  test("an Auto at work is one row, the last, under its own name; at rest it is none", () => {
    const want = home();
    const last = way().rows.at(-1)!;
    expect([last.kind, last.id, rowWords(last).title]).toEqual(["keep", want.auto, "Morning link check"]);
    const ids = way().rows.map((r) => r.id);
    expect(ids).not.toContain("round");
    for (const id of want.never) expect(ids).not.toContain(id);
    home("en", (b) => {
      const x = b.tasks.find((y) => y.taskId === "round")!;
      (x.attention = "done"), (x.truth = { state: "done" });
    });
    expect(way().rows.filter((r) => r.kind === "keep")).toEqual([]);
    expect([wayCount(""), headLine("")]).toEqual([want.count - 1, "2 at work, 16 waiting. One thing needs you."]);
  });

  test("its round is said once: pinned, or opened, it has no second row; one that asks is in Needs you", () => {
    home("en", (b) => b.sidebar.pins.push({ kind: "keep", id: "k01" }));
    expect(currentParts().flatMap((p) => p.rows).filter((r) => r.id === "k01")).toHaveLength(1);
    home();
    A.route = { name: "task", id: "round" };
    expect(currentParts().flatMap((p) => p.rows).filter((r) => r.id === "round" || r.id === "k01").map((r) => r.id)).toEqual(["round"]);
    home("en", (b) => {
      const x = b.tasks.find((y) => y.taskId === "round")!;
      (x.attention = "needs_you"), (x.truth = { state: "needs_you", needs: "question" });
    });
    expect(autosAtWork("")).toEqual([]);
  });

  test("a project shows and counts its own; a filter on the board leaves the sidebar whole", () => {
    const want = home("en", (b) => (b.tasks.find((x) => x.taskId === "round")!.projectKey = "github.com/acme/site"));
    expect(autosAtWork("github.com/acme/site").map((x) => x.keep.id)).toEqual(["k01"]);
    expect(autosAtWork("github.com/acme/api")).toEqual([]);
    L.group = "g1";
    expect([wayCount(""), way().n, way().rows.length]).toEqual([2, want.beside, want.beside]);
    L.group = "";
  });

  test("a call under way is at work, as the home says", () => {
    home("en", (b) => (b.calls = [{ callId: "c", state: "talking", name: "Ada" }]));
    expect(headLine("")).toStartWith("4 at work, 16 waiting.");
  });

  test("the compact list: the round at work leads its Auto's one row, even alone", () => {
    home();
    const keeps = A.S.onHand!.keeps!;
    const now = new Map([["round", "k01"]]);
    const t = (id: string) => A.S.tasks.get(id)!;
    expect(roundsAsOne([t("w01"), t("round")], keeps, new Set(), now).map((x) => [x.task.id, x.keep?.title])).toEqual([["w01", undefined], ["round", "Morning link check"]]);
    const two = [{ ...keeps[0]!, taskIds: ["d1", "round"] }];
    t("d1").card!.updatedAt = new Date(Date.now() + 60_000).toISOString();
    expect(roundsAsOne([t("d1"), t("round")], two as never, new Set(), now).map((x) => x.task.id)).toEqual(["round"]);
    expect(roundIds(keeps).has("rest")).toBe(true);
  });
});

test("the fold takes only what waits: a kept row stays at its place, and one left over is no fold", () => {
  const rows = Array.from({ length: 16 }, (_, i) => i);
  const cut = wayFold(rows, false, (n) => n === 10 || n === 14);
  expect(cut).toEqual({ rows: [...rows.slice(0, SB_WAY_MAX), 10, 14], folded: 6 });
  expect(wayFold(rows, false, (n) => n !== 12)).toEqual({ rows, folded: 0 });
  expect(wayFold(rows, true, () => false).folded).toBe(0);
});

// ---------- the page itself ----------

const web = join(import.meta.dir, "..");
let js: Promise<string> | undefined;
const bundle = () =>
  (js ??= Bun.build({ entrypoints: [join(import.meta.dir, "at-work-probe.tsx")], target: "browser", format: "esm", tsconfig: join(web, "tsconfig.json"), define: { "process.env.NODE_ENV": '"production"' } }).then(async (b) => {
    if (!b.success) throw new AggregateError(b.logs, "the probe didn't build");
    return (await b.outputs[0]!.text()).replace(/<\/script/gi, "<\\/script");
  }));
async function page(tab: Tab, width: number, cfg: object) {
  await tab.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 500 });
  await tab.show(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${readFileSync(join(web, "static/app.css"), "utf8")}</style></head><body><div id="app"></div><script>window.__at=${JSON.stringify(cfg)}</script><script type="module">${await bundle()}</script></body></html>`, "ready");
}
type Seen = { head: string; titles: string[]; fold: string; all: string[] };
const WORK = { en: ["Speed up the search page", "Move the 2019 posts to the new layout", "Morning link check"], zh: ["让搜索页快一些", "把 2019 年的文章搬到新版式", "晨间链接检查"] };
/** Drawn plus folded is the head's own two numbers. */
const adds = (s: Seen) => s.titles.length + Number(/\d+/.exec(s.fold)?.[0] ?? 0) === (s.head.match(/\d+/g) ?? []).slice(0, 2).map(Number).reduce((a, b) => a + b, 0);

rendered("every task at work is drawn at 320, 390 and 1400, by state, compact and by project, and the numbers add up", async () => {
  await withChrome(async (tab) => {
    for (const lang of ["en", "zh"] as const)
      for (const [w, room, more] of [[390, "phone", {}], [320, "phone", {}], [1400, "full", {}], [390, "phone", { compact: true }], [1400, "full", { compact: true }], [390, "phone", { by: "project" }], [390, "phone", { by: "project", compact: true }]] as const) {
        const at = `${lang} ${w} ${JSON.stringify(more)}`;
        await page(tab, w, { lang, room, ...more });
        const s = await tab.probe<Seen>("at.board()");
        for (const title of WORK[lang]) expect([at, title, s.all.filter((x) => x === title).length]).toEqual([at, title, 1]);
        expect([at, s.head]).toEqual([at, { en: "3 at work, 16 waiting. One thing needs you.", zh: "3 个在做，16 个等结果。有一个待你处理。" }[lang]]);
        if (!("by" in more)) expect([at, adds(s)]).toEqual([at, true]);
        if (!("by" in more)) expect(s.titles).not.toContain({ en: "Price watch", zh: "价格盯梢" }[lang]);
        expect([at, await tab.probe<number>("at.over()")]).toEqual([at, 0]);
        if (room === "full") {
          const b = await tab.probe<{ n: string; titles: string[]; fold: string }>("at.sidebar()");
          for (const title of WORK[lang]) expect(b.titles).toContain(title);
          expect(b.titles.length + Number(/\d+/.exec(b.fold)![0])).toBe(Number(b.n));
        }
      }
  });
});

rendered("a row that stops working stays, in place, until the page is left; an Auto's row goes with its round and opens the Auto", async () => {
  await withChrome(async (tab) => {
    await page(tab, 390, { lang: "en", room: "phone" });
    const titles = () => tab.probe<Seen>("at.board()").then((s) => s.titles);
    const first = await titles();
    await tab.probe('at.rest("old")');
    expect(await titles()).toEqual(first);
    // Opened a task from here and back: the same visit.
    await tab.probe('(at.away("task"), at.back())');
    expect(await titles()).toEqual(first);
    await tab.probe('(at.away("conv"), at.back())');
    expect(await titles()).toEqual(first.filter((x) => x !== WORK.en[1]));
    await tab.probe('at.rest("round")');
    expect(await titles()).not.toContain(WORK.en[2]);
    await page(tab, 390, { lang: "en", room: "phone" });
    expect(await tab.probe<string>(`at.press(${JSON.stringify(WORK.en[2])})`)).toBe("k01");
  });
});
