// The page at-work-d1234.test.ts opens in headless Chrome: the real All tasks, as a phone, a wide board
// or the sidebar beside it draws it, on the made-up board of packages/protocol/fixtures/at-work.json.
import { h, render } from "preact";
import { A } from "../src/app.ts";
import { TasksFull } from "../src/board.tsx";
import { strings } from "../src/i18n.ts";
import { K, KeepPageView } from "../src/keep.tsx";
import { L } from "../src/onhand.tsx";
import { Store } from "../src/store.ts";
import { OnHand } from "../src/views.tsx";
import raw from "../../../packages/protocol/fixtures/at-work.json";
import { stamped } from "./at-work-board.ts";

const cfg = (globalThis as unknown as { __at: { lang: "zh" | "en"; room: "phone" | "full"; compact?: boolean; by?: "project" } }).__at;
const board = () => stamped(raw, cfg.lang).onHand as { tasks: { taskId: string; attention: string; truth?: unknown }[]; truth: Record<string, { taskId?: string }[]>; keeps: { taskIds: string[]; running?: boolean }[] };
const full = cfg.room === "full";
A.S = new Store();
A.L = strings(cfg.lang);
A.send = (() => true) as never;
A.S.welcomed = true;
L.compact = !!cfg.compact;
if (cfg.by) L.by = cfg.by;
A.route = { name: "onhand", ...(full ? { full: true } : {}) } as never;
A.receive({ t: "on_hand", onHand: board() } as never);
document.documentElement.lang = cfg.lang === "zh" ? "zh-CN" : "en";

const root = document.getElementById("app")!;
const draw = () => render(A.route.name === "onhand" ? (full ? h("div", { class: "full" }, h(TasksFull, { width: innerWidth, bench: false, tight: false, book: false })) : h(OnHand, {})) : h("p", {}, "elsewhere"), root);
A.onChange(draw);
draw();

const words = (e: Element | null | undefined) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const seen = (e: Element) => e.getBoundingClientRect().height > 0;
/** What stands under 进行中 / In progress, as drawn: titles and the fold's words. */
const part = (sec: Element | undefined, rows: string, title: string, fold: string) => ({
  titles: [...(sec?.querySelectorAll(rows) ?? [])].filter(seen).map((r) => words(r.querySelector(title))),
  fold: words(sec?.querySelector(fold)),
});
const at = {
  board: () => {
    const name = A.L.t("sidebar.way");
    const secs = [...document.querySelectorAll(".onhand-list .tsec")];
    // Compact stands each group's work under its own name, beside 进行中's (D1245): both are on their way.
    const groups = A.S.onHand!.groups!.map((g) => g.name);
    const under = (n: string) => part(secs.find((s) => words(s.querySelector("h2 .nm")) === n), ".task-row, .gpart, .lrow", ".t, .gtitle", ".fold-line");
    const way = under(name);
    return { head: words(document.querySelector(".oh-say")), ...way, titles: [...(L.by === "state" ? groups.flatMap((g) => under(g).titles) : []), ...way.titles], all: secs.flatMap((s) => [...s.querySelectorAll(".task-row, .gpart, .lrow")].map((r) => words(r.querySelector(".t, .gtitle")))) };
  },
  sidebar: () => {
    const sec = document.querySelector('.sb [data-part="inprogress"]') ?? undefined;
    return { n: words(sec?.querySelector(".sb-n")), ...part(sec, ".sb-row", ".sb-t", ".sb-more-done") };
  },
  /** That task's turn ends and it waits; an Auto's round ends for good. */
  rest: (id: string) => {
    const b = board();
    const x = b.tasks.find((y) => y.taskId === id)!;
    x.attention = "blocked";
    x.truth = { state: "waiting" };
    b.truth.waiting!.push({ taskId: id });
    b.truth.working = b.truth.working!.filter((y) => y.taskId !== id);
    for (const k of b.keeps) if (k.taskIds.includes(id)) k.running = false;
    A.receive({ t: "on_hand", onHand: b } as never);
    A.changed();
  },
  /** Leaves the page (a task opened from it or the conversation) and comes back. */
  away: (to: "conv" | "task") => (A.applyRoute(to === "conv" ? { name: "conv" } : { name: "task", id: "old" }), draw()),
  back: () => (A.applyRoute({ name: "onhand", ...(full ? { full: true } : {}) }), draw()),
  press: (title: string) => ([...document.querySelectorAll<HTMLElement>(".task-row .tr-main, .sb-main")].find((e) => words(e.querySelector(".t, .sb-t")) === title)?.click(), K.open),
  over: () => document.documentElement.scrollWidth - innerWidth,
};
void KeepPageView;
Object.assign(globalThis, { at, ready: () => true });
