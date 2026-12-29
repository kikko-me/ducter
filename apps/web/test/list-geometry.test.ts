// design/one-work.md §13, under the real app.css in headless Chrome at 320 and 390, both languages: the line on top
// of a task's talk keeps its count whole and nothing runs past the edge; past forty things its beads are one bar,
// each part as long as its share; each thing on the list is 44 px to press and shows its whole name; and on a phone
// the box stands above the open list, so speaking stays where it was. A rule elsewhere can break any of them unseen.
import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listWords } from "../src/i18n-list.ts";

const css = readFileSync(join(import.meta.dir, "../static/app.css"), "utf8");
const page = (l: "zh" | "en", w: number) => {
  const t = (k: string, ...a: (string | number)[]) => a.reduce<string>((s, x) => s.replace(/%[sd]/, String(x)), listWords[l][k]!);
  const names = l === "zh" ? ["编辑器工具栏", "搜索", "把旧版的笔记和附件都带过来"] : ["The editor’s toolbar", "Search", "Bring the old notes and their attachments along"];
  const line = (done: number, now: number, total: number) =>
    `<button class="work-bar"><span class="wbar-l"><span class="rmark"></span><span class="wbar-t"><b>${t("pieces.line", done, total - done)}</b><span>${t("pieces.now", names.join(t("list.sep")))}</span></span><span class="wbar-see">${t("pieces.show")}<svg class="chev-g" width="14" height="14"></svg></span></span>${total > 40 ? `<span class="beads whole"><i class="d" style="flex-grow:${done}"></i><i class="w" style="flex-grow:${now}"></i><i style="flex-grow:${total - done - now}"></i></span>` : `<span class="beads">${Array.from({ length: total }, (_, i) => `<i class="${i < done ? "d" : i < done + now ? "w" : ""}"></i>`).join("")}</span>`}</button>`;
  const thing = (n: string, s = "") => `<div class="thing"><button class="thing-row"><span class="rmark"></span><span class="grow"><b>${n}</b>${s ? `<small>${s}</small>` : ""}</span><svg class="chev-g" width="14" height="14"></svg></button></div>`;
  return `<div class="phone" data-id="${l} ${w}" style="width:${w}px;height:640px;position:relative;transform:translate(0);overflow:hidden">${line(10, 3, 28)}${line(20, 10, 80)}<div class="composer-wrap" style="position:absolute;bottom:0;left:0;right:0;height:90px"></div><section class="bench as-sheet by-box"><div class="bench-pages"><div class="bench-page"><div class="work-list"><section><div class="things">${names.map((n) => thing(n)).join("")}${thing(names[0]!, t("pieces.checking"))}</div></section></div></div></div></section></div>`;
};
const chrome = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find(existsSync);

test.skipIf(!chrome)("the line on top, the list and the box keep their room at 320 and 390", () => {
  const dir = mkdtempSync(join(tmpdir(), "ducter-list-"));
  try {
    writeFileSync(join(dir, "p.html"), `<!doctype html><meta charset="utf-8"><style>${css}
html,body{height:auto!important;overflow:visible!important;position:static!important}*{animation:none!important;transition:none!important}</style>${(["zh", "en"] as const).flatMap((l) => [320, 390].map((w) => page(l, w))).join("")}<pre id="result"></pre><script>
const bad=[];for(const p of document.querySelectorAll(".phone")){const id=p.dataset.id,o=p.getBoundingClientRect();
for(const e of p.querySelectorAll(".work-bar *, .thing *")){const r=e.getBoundingClientRect();if(r.width&&(r.right>o.right-15||r.left<o.left+15))bad.push(id+": past the edge: "+e.className+e.textContent.slice(0,30))}
for(const e of p.querySelectorAll(".thing-row,.work-bar")){const r=e.getBoundingClientRect();if(r.height<43.9)bad.push(id+": "+r.height+" px to press")}
for(const e of p.querySelectorAll(".wbar-t b,.thing b")){if(e.scrollWidth>e.clientWidth+1)bad.push(id+": cut "+e.textContent)}
for(const e of p.querySelectorAll(".wbar-t b")){if(e.getBoundingClientRect().height>30)bad.push(id+": the count on two lines")}
const b=[...p.querySelectorAll(".beads.whole i")].map(e=>e.getBoundingClientRect().width);if(Math.abs(b[0]/b[1]-2)>.05||Math.abs(b[2]/b[1]-5)>.1)bad.push(id+": shares "+b);
p.scrollIntoView();const q=p.getBoundingClientRect(),hit=document.elementFromPoint(q.left+q.width/2,q.bottom-45);if(!hit||!hit.closest(".composer-wrap"))bad.push(id+": the list covers the box")}
document.getElementById("result").textContent=JSON.stringify(bad)</script>`);
    const r = spawnSync(chrome!, ["--headless=new", "--use-mock-keychain", "--disable-gpu", "--no-sandbox", "--no-first-run", `--user-data-dir=${join(dir, "chrome")}`, "--window-size=900,1200", "--virtual-time-budget=2000", "--dump-dom", `file://${join(dir, "p.html")}`], { encoding: "utf8", timeout: 60_000 });
    const got = /<pre id="result">([\s\S]*?)<\/pre>/.exec(r.stdout)?.[1];
    expect(got).toBeTruthy();
    expect(JSON.parse(got!)).toEqual([]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 90_000);

test("both languages have the same words", () => {
  expect(Object.keys(listWords.zh)).toEqual(Object.keys(listWords.en));
});
