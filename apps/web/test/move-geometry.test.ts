// D1211: under the real app.css in headless Chrome, at 320 and 390 in both languages: the figure, the
// title and what is first under it stand at the same height in every state, nothing runs past the
// column, no line ends on one character alone, an ordinary address and the code keep one line, and
// everything to press is 44 px. A rule elsewhere in app.css can break any of these unseen.
import { expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { keepClauses } from "../src/format.ts";
import { arriveWords } from "../src/i18n-arrive.ts";
import { drawn, rendered } from "./chrome-probe.ts";

// The app's own fonts, so a line wraps the same on every computer.
const css = readFileSync(join(import.meta.dir, "../static/app.css"), "utf8").replace(/url\("((?:fonts\/)?[\w-]+\.woff2?)"\)/g, (_, f) => `url("file://${join(import.meta.dir, "../static", f)}")`);
const NAMES = { zh: "小雨的 MacBook Pro 16 英寸", en: "Ada's MacBook Air (upstairs)" };

function pages(l: "zh" | "en"): Record<string, string> {
  const NAME = NAMES[l];
  const t = (k: string, ...a: string[]) => keepClauses(a.reduce((s, x) => s.replace("%s", x), arriveWords[l][k]!));
  const btn = (k: string, words: string, more = "") => `<button class="btn ${k} two ${more}"><span class="lbl">${words}</span></button>`;
  const frame = (title: string, body: string, busy = "") =>
    `<main class="mv" ${busy}><div class="mv-col"><div class="mv-face"><span style="display:block;width:112px;height:112px"></span></div><h1 class="mv-title">${title}</h1><div class="mv-body">${body}</div><p class="mv-heard"></p></div></main>`;
  const lead = (w: string) => `<p class="mv-lead">${w}</p>`;
  const acts = (x: string) => `<div class="mv-acts">${x}</div>`;
  const going = (title: string, line: string, stop: boolean) =>
    frame(title, `<div class="mv-bar"><i></i></div><p class="mv-line going"><span class="spin"></span><span>${line}</span></p><p class="mv-small">${t("arr.close")}</p>${acts(`<span class="${stop ? "" : "mv-gone"}">${btn("text", t("arr.stop"))}</span>`)}`);
  const field = (label: string) => `<label class="acct-field chat-field"><span>${label}</span><input placeholder="ABCD-EFGH-JKMN-PQRS"></label>`;
  return {
    connected: going(t("arr.connected"), t("arr.connected.line"), true),
    receiving: going(t("arr.receiving"), t("arr.receiving.line", "1023.9 MB", "12.8 GB"), true),
    received: going(t("arr.received"), t("arr.received.line"), false),
    starting: going(t("arr.starting"), t("arr.starting.line"), false),
    wait: frame(
      t("arr.wait.title"),
      `${lead(t("arr.wait.how"))}<section class="set-card mv-carry"><div class="mv-field"><span class="k">${t("arr.address")}</span><div class="lend-copy check"><span class="lend-cmd"><code>http://192.168.100.200:7777</code></span></div></div><div class="mv-field"><span class="k">${t("arr.code")}</span><div class="mv-code"><div class="otc"><code>MWMW-WMWM-MWMW</code></div></div></div></section><p class="mv-line"><span class="clk"></span><span>${t("arr.waiting")}</span></p>${acts(btn("text", t("arr.line"), "sm"))}`,
    ),
    stuck: frame(t("arr.stuck"), `${lead(t("arr.stuck.how"))}<form class="mv-form">${field(t("arr.stuck.code"))}${btn("primary", t("arr.here"), "lg")}</form>${acts(btn("text", t("arr.stuck.gone")))}`),
    sure: frame(t("arr.sure", NAME), `${lead(t("arr.sure.why"))}${acts(btn("primary", t("arr.sure.yes"), "lg") + btn("text", t("arr.sure.move")))}`),
    leaving: frame(t("mv.moving"), acts(btn("text", t("mv.stay.go", NAME)))),
    long: frame(t("arr.wait.title"), `<section class="set-card mv-carry"><div class="lend-copy check long"><span class="lend-cmd"><code>https://ducter.xiaoyu-and-family.home.example.com</code></span></div></section>`),
    held: frame(t("mv.held"), `${lead(t("mv.held.how", NAME))}${acts(btn("text", t("mv.held.stay", NAME)))}`),
    gone: frame(t("mv.gone"), `${lead(t("mv.gone.how"))}<div class="chat-row"><span class="grow"><b>${t("mv.gone.keep")}</b><small>${t("mv.gone.keep.line")}</small></span></div>${acts(btn("text", t("mv.gone.back", NAME)))}`),
  };
}

const PHONES = ([320, 390, 744] as const).flatMap((w) => (["zh", "en"] as const).flatMap((l) => Object.entries(pages(l)).map(([id, html]) => `<div class="phone" lang="${l}" data-id="${w} ${l} ${id}" style="width:${w}px;height:700px;display:flex;overflow:hidden">${html}</div>`)));
const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}
html,body{height:auto!important;overflow:visible!important;position:static!important}*{animation:none!important;transition:none!important}</style></head><body>${PHONES.join("")}<pre id="result"></pre><script>
document.body.offsetHeight; // asks for the fonts
document.fonts.ready.then(() => {
const bad = [], tops = {};
const lines = (e) => { const r = document.createRange(); r.selectNodeContents(e); const by = {}; for (const q of r.getClientRects()) if (q.width) by[Math.round(q.top)] = (by[Math.round(q.top)] ?? 0) + q.width; return Object.values(by); };
for (const p of document.querySelectorAll(".phone")) {
  const o = p.getBoundingClientRect(), id = p.dataset.id, y = (s) => { const e = p.querySelector(s); return e ? Math.round(e.getBoundingClientRect().top - o.top) : null; };
  tops[id] = [y(".mv-face"), y(".mv-title"), y(".mv-bar"), y(".mv-line.going"), y(".mv-small"), y(".mv-bar") === null ? null : y(".mv-acts")];
  const col = p.querySelector(".mv-col").getBoundingClientRect();
  for (const e of p.querySelectorAll(".mv-col *")) {
    const r = e.getBoundingClientRect();
    if (r.width && (r.right > col.right + 1 || r.left < col.left - 1)) bad.push(id + ": " + e.className + " runs past the column");
    if (e.matches("code, .lbl, h1, p") && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline") bad.push(id + ": cut " + e.textContent);
    if (e.matches(".lend-copy:not(.long) code, .otc code") && lines(e).length > 1) bad.push(id + ": on two lines: " + e.textContent);
    if (e.matches("h1, p:not(.mv-line), .lbl, b, small")) { const l = lines(e); if (l.length > 1 && l.at(-1) < 1.5 * parseFloat(getComputedStyle(e).fontSize)) bad.push(id + ": one character alone: " + e.textContent); }
    if (e.matches(".mv-form input, .mv-form button") && Math.abs(r.width - col.width) > 1) bad.push(id + ": " + Math.round(r.width) + " wide in a column of " + Math.round(col.width));
    if (e.matches("button, input") && r.height < 43.9) bad.push(id + ": " + Math.round(r.height) + " px to press: " + e.textContent);
  }
}
document.getElementById("result").textContent = JSON.stringify({ bad, tops, fonts: [...document.fonts].filter((f) => f.status === "loaded").length });
});
</script></body></html>`;

rendered("the frame stands still from state to state, and everything fits (rendered in Chrome)", async () => {
  const got = await drawn<{ bad: string[]; tops: Record<string, (number | null)[]>; fonts: number }>(html, { width: 500, height: 900 });
  expect(got.fonts).toBe(3);
  expect(Object.keys(got.tops)).toHaveLength(PHONES.length);
  expect(got.bad).toEqual([]);
  // One height for the figure and the title, whatever the state, the language or the width.
  expect(new Set(Object.values(got.tops).map((t) => t.slice(0, 2).join())).size).toBe(1);
  // While it goes, the bar, its line, the note and the stop keep theirs too.
  for (const at of ["390 zh", "390 en"]) {
    const going = Object.entries(got.tops).filter(([id, t]) => id.startsWith(at) && t[2] !== null);
    expect(going).toHaveLength(4);
    expect({ at, rows: new Set(going.map(([, t]) => t.join())).size }).toEqual({ at, rows: 1 });
  }
}, 90_000);
