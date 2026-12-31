// D662 (private research, 2026-11-27 §3.5): 列表 / List. A 40-task board with real lengths (zh and en titles, a long
// repository name, seven agents, three computers, PRs with CI): the columns, the urgency order, the
// filters and the three built-in views (only while they have rows), PR and CI as their own cells,
// the muted 它说 fallback, the one ask that names the count and what is skipped, the keys hint in
// both languages, and the calm under eight. With Chrome, the real app.css lays a table out at the
// board's widths for 390, 1000, 1180 and 1400 and no fixed cell runs past its track.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { strings } from "../src/i18n.ts";
import { keyWords } from "../src/keys-label.ts";
import { drawn, rendered } from "./chrome-probe.ts";

const css = readFileSync(join(import.meta.dir, "../static/app.css"), "utf8");
const now = Date.now();
const iso = (ms: number) => new Date(now + ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const AGENTS = ["codex", "claude-code", "pi", "antigravity", "opencode", "kimi", "cursor"];
const PROJECTS: [string, string][] = [
  ["github.com/nowledge-co/mem", "mem"],
  ["github.com/nowledge-co/nowledge-labs-website", "nowledge-labs-website"],
  ["github.com/nowledge-co/openclaw-memory-integration-experiments", "openclaw-memory-integration-experiments"],
  ["github.com/wey-gu/ducter", "ducter"],
];
const TITLES = [
  "核对数据迁移设计并补齐统一备份与恢复",
  "The homepage hero image is cut in half on a phone",
  "跟进 #11230：远程访问设置重构，等 hawkingrei 复审",
  "Make every Keep say when it ends, how long it has gone, and end",
  "OpenClaw 记忆插件：把会话摘要接到 Mem 的 thread API",
];
const ATT = ["needs_you", "working", "working", "blocked", "blocked", "done", "done", "done"];

function fixture(n: number) {
  return Array.from({ length: n }, (_, i) => {
    const [key, name] = PROJECTS[i % PROJECTS.length]!;
    const att = ATT[i % ATT.length]!;
    const pr = i % 5 === 0 ? [{ pr: `nowledge-co/mem#${11200 + i}`, url: "", state: "open" as const, at: iso(-MIN), standing: { at: iso(-MIN), title: "t", head: "352a5bf1", checks: { total: 11, passed: 6, failed: [], pending: ["build"] } } }] : undefined;
    return {
      taskId: `t${i}`,
      persona: "default",
      title: `${TITLES[i % TITLES.length]} ${i}`,
      place: i % 3 === 0 ? { kind: "none" } : { kind: "repo", device: ["local", "haswell", "mac"][i % 3], repoPath: `/w/${name}`, branch: `b${i}` },
      harness: AGENTS[i % AGENTS.length],
      attention: att,
      residency: "warm",
      openedAt: iso(-(i + 1) * HOUR),
      updatedAt: iso(-i * MIN),
      projectKey: key,
      projectName: name,
      ...(pr ? { prs: pr } : {}),
      ...(i % 4 === 1 ? { gist: { text: "在连接器设置里换掉旧的 CLI 调用。", reportSeq: 1 } } : {}),
      ...(i === 2 ? { lastReport: { state: "progress", summary: "在跑 lcov 和 e2e，还剩一项检查。", questions: [], evidence: [] }, language: "zh" } : {}),
      ...(att === "working" && i % 8 === 1 ? { truth: { state: "working", since: iso(-7 * HOUR) } } : {}),
    };
  });
}

async function board(n = 40, lang: "zh" | "en" = "zh") {
  const { A } = await import("../src/app.ts");
  const l = await import("../src/onhand-list.tsx");
  const { Store } = await import("../src/store.ts");
  A.S = new Store();
  A.L = strings(lang);
  A.send = () => {};
  A.S.welcomed = true;
  A.receive({ t: "on_hand", onHand: { tasks: fixture(n), counts: { needs_you: 0, working: 0, waiting: 0, done_today: 0 }, waiters: [], missed: [] } } as never);
  return { A, l, tasks: l.listTasks(A.S.tasks.values()) };
}

describe("D662: the list's rows and columns", () => {
  test("forty tasks, one row each, in the marks' own order (D1152)", async () => {
    const { l, tasks } = await board();
    expect(tasks).toHaveLength(40);
    const rows = l.listRows(tasks, {}, "urgency");
    const { signOf } = await import("../src/row-says.ts");
    const order = ["needs", "failed", "stopped", "working", "going", "waiting", "rounds", "new", "done"];
    const ranks = rows.map((x) => order.indexOf(signOf(x)));
    expect(new Set(ranks).size).toBeGreaterThan(2);
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
    // By last change: the newest first.
    const changed = l.listRows(tasks, {}, "changed");
    expect(changed[0]!.id).toBe("t0");
  });

  test("seven agents, three computers, the long repository name; PR and CI are one fact", async () => {
    const { l, tasks } = await board();
    expect(new Set(tasks.map((x) => x.card?.harness)).size).toBe(7);
    const { prFact, rowSays } = await import("../src/row-says.ts");
    expect(prFact(tasks.find((x) => x.id === "t5")!)).toMatchObject({ pr: "#11205", state: "检查 6/11", words: "#11205 检查 6/11" });
    expect(prFact(tasks.find((x) => x.id === "t1")!)).toBeUndefined();
    for (const x of tasks) {
      const s = rowSays(x, { room: "list" });
      expect(s.facts.length).toBeLessThanOrEqual(3);
      for (const f of s.facts) {
        expect(f.words).not.toContain("·");
        expect(f.state ?? "").not.toContain("#");
      }
    }
  });

  test("the sentence is where a task on its way stands; at work with nothing new to say, its last report does (D1260)", async () => {
    const { tasks } = await board();
    const { rowSays } = await import("../src/row-says.ts");
    const says = (id: string) => rowSays(tasks.find((x) => x.id === id)!, { room: "list" });
    expect(says("t1")).toMatchObject({ sentence: "在连接器设置里换掉旧的 CLI 调用。", ink: "" });
    expect(says("t2")).toMatchObject({ mark: "working", sentence: "在跑 lcov 和 e2e，还剩一项检查。", ink: "muted" });
  });

  test("filters: state, project, computer, agent; Find narrows by words", async () => {
    const { l, tasks } = await board();
    expect(l.listRows(tasks, { state: "needs_you" }, "urgency").every((x) => l.truthState(x) === "needs_you")).toBe(true);
    expect(l.listRows(tasks, { project: "github.com/wey-gu/ducter" }, "urgency")).toHaveLength(10);
    expect(l.listRows(tasks, { computer: "haswell" }, "urgency").every((x) => (x.card?.place as { device?: string }).device === "haswell")).toBe(true);
    expect(l.listRows(tasks, { agent: "kimi" }, "urgency").every((x) => x.card?.harness === "kimi")).toBe(true);
    expect(l.listRows(tasks, {}, "urgency", "hero image").length).toBe(8);
  });

  test("the built-in views show only while they have rows", async () => {
    const { l, tasks } = await board();
    const names = l.savedViews(tasks).map((v) => v.builtin);
    expect(names).toEqual(["needs_today", "running_long", "prs_waiting"]);
    // A finished task whose PR is still open waits: PRs waiting keeps it.
    const done = tasks.filter((x) => l.truthState(x) === "done");
    expect(l.savedViews(done).map((v) => v.builtin)).toEqual(["prs_waiting"]);
    const calm = done.filter((x) => !x.card?.prs);
    expect(l.savedViews(calm).map((v) => v.builtin)).toEqual([]);
  });
});

describe("D662: many at once", () => {
  test("the ask names the count and what is skipped, zh and en", async () => {
    const { A, l, tasks } = await board();
    const sel = l.listRows(tasks, {}, "urgency").slice(0, 8);
    const working = sel.filter((x) => l.truthState(x) === "working").length;
    expect(working).toBeGreaterThan(0);
    expect(l.bulkAskWords({ op: "end" }, sel)).toBe(`8 个里 ${working} 个正在做，会做完这一轮再停。`);
    A.L = strings("en");
    expect(l.bulkAskWords({ op: "end" }, sel)).toBe(`Of 8, ${working} are working; they stop when this round ends.`);
    const done = sel.filter((x) => l.truthState(x) !== "working");
    expect(l.bulkAskWords({ op: "end" }, done)).toBe(`End all ${done.length}?`);
    expect(l.bulkAskWords({ op: "move", device: "haswell" }, sel, "haswell")).toBe("Move all 8 to haswell?");
  });

  test("every bulk and key word exists in both languages", () => {
    const zh = strings("zh");
    const en = strings("en");
    for (const k of ["onhand.bulk.end", "onhand.bulk.pause", "onhand.bulk.continue", "onhand.bulk.move", "onhand.bulk.reassign", "onhand.bulk.drop", "onhand.bulk.go", "onhand.keys.walk", "onhand.keys.drop.cap", "onhand.view.save", "onhand.view.needs_today", "onhand.view.running_long", "onhand.view.prs_waiting", "onhand.by.state", "onhand.by.project", "onhand.compact"]) {
      expect(zh.t(k)).not.toBe(k);
      expect(en.t(k)).not.toBe(k);
    }
    // ⌫ is not a glyph a phone draws as text (D211): the key is said in words.
    expect(zh.t("onhand.keys.drop.cap")).toBe(keyWords("⌘ 退格"));
    expect(en.t("onhand.keys.drop.cap")).toBe(keyWords("⌘ Delete"));
  });
});

describe("D1154: how All tasks is arranged, on this device", () => {
  test("under eight tasks nothing asks; from eight, or once a choice is kept, the arrangement is offered", async () => {
    const { l } = await board(6);
    const { L } = await import("../src/onhand.tsx");
    expect(l.arrangeShown()).toBe(false);
    L.by = "project";
    expect(l.arrangeShown()).toBe(true);
    L.by = "state";
    await board(12);
    expect(l.arrangeShown()).toBe(true);
  });

  test("a kept 列表 is Compact, a kept 专注 opens a layout once, and by state is the way it starts", async () => {
    const { l } = await board();
    const was = globalThis.localStorage;
    const m = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } });
    try {
      expect([l.readBy(), l.readCompact(), l.takeKeptFocus()]).toEqual(["state", false, false]);
      m.set("ducter.onhand.mode", "list");
      expect([l.readCompact(), l.takeKeptFocus()]).toEqual([true, false]);
      m.set("ducter.onhand.mode", "focus");
      expect([l.readCompact(), l.takeKeptFocus(), l.takeKeptFocus()]).toEqual([false, true, false]);
      l.setCompact(true);
      expect(l.readCompact()).toBe(true);
      l.setCompact(false);
      expect(m.has("ducter.onhand.mode")).toBe(false);
    } finally {
      Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: was });
    }
  });
});

// ---- the CSS and the rendered geometry ----

function decl(selector: string): string {
  const out: string[] = [];
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const items = m[1]!.split(",").map((s) => s.replace(/\s+/g, " ").trim());
    if (items.includes(selector)) out.push(m[2]!);
  }
  return out.join(";");
}

describe("D662: the table's CSS", () => {
  test("the grid is listShape's, the row 40 tall, the list wide with no peek", async () => {
    const { l, tasks } = await board();
    expect(decl(".otable > .lrow:not(.two)")).toContain("grid-template-columns: var(--list-grid)");
    expect(decl(".otable > .lrow:not(.two)")).toMatch(/height:\s*40px/);
    expect(css).toContain(".board-wrap:has(.compact) .peek-col { display: none; }");
    // D1152: narrower than a line's room, the board's own two-line row.
    expect(l.listShape(tasks, 390)).toMatchObject({ line: false, header: false });
    // D702: the columns earn their place; one row hides project, computer and agent and the header.
    expect(l.listShape([tasks[0]!], 1180)).toMatchObject({ project: false, computer: false, agent: false, header: false });
    expect(l.listShape(tasks, 1400)).toMatchObject({ project: true, computer: true, agent: true, header: true });
    // The grids the geometry test below lays out are the ones the board makes at those widths.
    const shown = l.listShape(tasks, 1060);
    expect(shown.template.split(/ (?![^(]*\))/)).toHaveLength(4 + [shown.project, shown.computer, shown.agent, shown.pr].filter(Boolean).length);
    for (const w of [860, 890, 952, 1060, 1400]) {
      const fixed = [...l.listShape(tasks, w).template.matchAll(/(?:minmax\()?(\d+)px/g)].map((m) => +m[1]!);
      expect(fixed.reduce((a, b) => a + b, 0) + (fixed.length - 1) * 12 + 32).toBeLessThanOrEqual(w);
    }
  });
});

// The board's room at each window (the sidebar and the gutters taken off), as the demo measured it;
// under listShape's line a row is the board's two.
const ROOM: [number, number, string][] = [[390, 358, ""], [500, 358, ""], [1000, 952, "20px minmax(280px, 3fr) minmax(160px, 2fr) 112px 156px 116px"], [1180, 890, "20px minmax(280px, 3fr) minmax(160px, 2fr) 156px 116px"], [1400, 1060, "20px minmax(280px, 3fr) minmax(160px, 2fr) 112px 104px 156px 116px"]];
const LONG = "openclaw-memory-integration-experiments";
const MARK = `<span class="rmark k-working"><span class="peb"></span></span>`;
const CHIP = `<span class="ochip sm"><b>#11230</b><span>检查 11/14</span></span>`;
const line = (i: number, cols: number) =>
  `<div role="row" class="table-row lrow k-working"><span class="c-state">${MARK}</span><span class="c-title"><span class="t">${TITLES[i % TITLES.length]}</span></span><span class="c-step"><span class="tr-say">在处理 thread API 的分页，还剩两项检查。</span></span>${cols > 5 ? `<span class="c-project">${LONG}</span>` : ""}${cols > 6 ? `<span class="c-computer">MacBook Pro M3</span>` : ""}<span class="c-pr">${CHIP}</span><span class="c-age">44 分钟前</span></div>`;
const two = (i: number) =>
  `<div role="row" class="table-row lrow k-working two">${MARK}<span class="tr-tx"><span class="tr-1"><span class="t">${TITLES[i % TITLES.length]}</span><span class="tm">44 分钟前</span></span><span class="tr-2"><span class="tr-say">在处理 thread API 的分页，还剩两项检查。</span><span class="tr-facts">${CHIP}</span></span></span></div>`;
const table = (w: number, room: number, grid: string) =>
  `<div data-w="${w}" style="width:${room}px"><div class="onhand-list-table"><div class="otable${grid ? "" : " two"}" style="--list-grid:${grid}">` +
  Array.from({ length: 5 }, (_, i) => (grid ? line(i, grid.split(/ (?![^(]*\))/).length) : two(i))).join("") +
  `</div><div class="sel-bar" role="toolbar"><b>已选 8 个</b><span class="bulk-ask">8 个里 2 个正在做，会做完这一轮再停。</span><button class="btn secondary sm"><span class="lbl">就这样</span></button><button class="btn text sm"><span class="lbl">先不</span></button></div></div></div>`;

rendered("the list's table fits 390, 500, 1000, 1180 and 1400 (rendered in Chrome)", async () => {
  for (const [w, room, grid] of ROOM) {
    const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>${css}</style></head><body style="margin:0">${table(w, room, grid)}<pre id="result"></pre><script>
{
const bad = [];
const page = document.querySelector("[data-w]");
const box = page.getBoundingClientRect();
for (const el of page.querySelectorAll(".otable, .lrow, .otable-head, .sel-bar")) {
  const r = el.getBoundingClientRect();
  if (r.right > box.right + 1) bad.push(el.className + " runs to " + r.right.toFixed(1) + " past " + box.right.toFixed(1));
  if (el.scrollWidth > el.clientWidth + 1) bad.push(el.className + " scrollWidth " + el.scrollWidth + " > " + el.clientWidth);
}
// The fixed cells say all of what they hold: age, PR and CI are never cut.
for (const el of page.querySelectorAll(".c-age, .c-pr, .tm, .tr-facts")) {
  if (getComputedStyle(el).display === "none") continue;
  if (el.scrollWidth > el.clientWidth + 1) bad.push(el.className + " cut: " + el.textContent);
}
for (const el of page.querySelectorAll(".lrow:not(.two)")) {
  const h = el.getBoundingClientRect().height;
  if (Math.abs(h - 40) > 0.5) bad.push("row " + h + " tall");
}
// D1152: the title is never squeezed; a two-line row is two lines and a thumb tall. On a phone its title may take a second.
for (const el of page.querySelectorAll(".c-title")) if (el.getBoundingClientRect().width < 280) bad.push("title " + el.getBoundingClientRect().width);
for (const el of page.querySelectorAll(".lrow.two")) {
  const h = el.getBoundingClientRect().height;
  if (h < 44 || h > (innerWidth <= 480 ? 96 : 72)) bad.push("two-line row " + h + " tall");
}
document.getElementById("result").textContent = JSON.stringify({ bad });
}
</script></body></html>`;
    const got = await drawn<{ bad: string[] }>(html, { width: w, height: 1200 });
    expect({ w, bad: got.bad }).toEqual({ w, bad: [] });
  }
});
