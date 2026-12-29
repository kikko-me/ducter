// Issue #327 (HamsteRider-m): on a phone the conversation feed panned sideways. `.scroll` scrolled y
// and left x visible, which computes to auto; one row wider than the column (a long choice chip, an
// agent's long Go, which a wrapping column tray sized its line to) gave it somewhere to go, and a
// diagonal drag latched the whole feed sideways, clipping the partner's bubbles at the left edge.
// The fix is two layers: the feed hides x (and a stray scrollLeft goes back to 0), and nothing in it
// is wider than its column by construction. This renders the conversation's real markup (as the
// client draws it, from demo-issue327.ts) under the real app.css in headless Chrome at 320, 360,
// 390 and 445, each in a frame of its own width so the phone's media rules apply, and reads the
// feed's scrollWidth and every row's box back. The CSS checks keep the failure readable without Chrome.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { drawn, rendered } from "./chrome-probe.ts";

const cssPath = join(import.meta.dir, "../static/app.css");
const css = readFileSync(cssPath, "utf8");
const src = (f: string) => readFileSync(join(import.meta.dir, "../src", f), "utf8");

/** Every declaration block whose selector list includes `selector` as one of its items. */
function decl(selector: string): string {
  const out: string[] = [];
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const items = m[1]!.split(",").map((s) => s.replace(/\s+/g, " ").trim());
    if (items.includes(selector)) out.push(m[2]!);
  }
  return out.join(";");
}

describe("the conversation feed never pans sideways (#327)", () => {
  test("the feed hides x, never chains a sideways overscroll, and pans only up and down", () => {
    const s = decl(".scroll");
    expect(s).toMatch(/overflow-x:\s*(hidden|clip)/);
    expect(s).toMatch(/overscroll-behavior-x:\s*none/);
    expect(s).toMatch(/touch-action:\s*pan-y/);
    // The swipe-to-reply rows still give way sideways only.
    expect(decl(".scroll > *")).toMatch(/touch-action:\s*pan-y/);
    // A stray scrollLeft (focus, scrollIntoView, a swipe's passing transform) goes back to 0.
    expect(src("views.tsx")).toMatch(/onScroll=\{\(e\) => \(unpan\(/);
  });

  test("a button holding someone's words may take two lines, never past its column", () => {
    const two = decl(".btn.two");
    expect(two).toMatch(/height:\s*auto/);
    expect(two).toMatch(/max-width:\s*100%/);
    expect(two).toMatch(/white-space:\s*normal/);
    const lbl = decl(".btn.two > .lbl");
    expect(lbl).toMatch(/-webkit-line-clamp:\s*2/);
    expect(lbl).toMatch(/overflow-wrap:\s*anywhere/);
    expect(lbl).toMatch(/min-width:\s*0/);
    expect(src("rich.tsx")).toMatch(/sm two rich-chip/);
    expect(src("views.tsx")).toMatch(/<Btn kind=\{d\.deploys \? "secondary" : "primary"\} size=\{size\} two label=/);
  });

  test("the ask's tray is one column on one line, and a reference chip's name shrinks", () => {
    expect(decl(".askq > .tray.dk-card")).toMatch(/flex-wrap:\s*nowrap/);
    expect(decl(".ref-chip .ref-w")).toMatch(/min-width:\s*0/);
  });
});

// ---- the rendered geometry: 320, 360, 390 and 445, the real app.css ----

const WIDTHS = [320, 360, 390, 445] as const;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const URL_LONG = "https://github.com/example/hawdb/actions/runs/12093847561/job/33724519087?pr=578&check_suite_focus=true#step:7:1432";
const PATH = "/Users/ada/projects/hawdb/storage/compaction/leveled_compaction_picker_with_overlap_test.go";
// The longest choice a model may send (RICH_LIMITS.choices.option: 40), in zh: 40 wide characters.
const CHOICE = "清掉缓存后用新的锁文件把整个流水线从头再跑一遍然后把结果和失败的步骤都告诉我好吗";
const CHOICE_EN = "Clear the cache, then rerun the pipeline";
const GO = "Clear the cache and rerun the whole CI pipeline on every branch that failed today";
const OTHER = "Rerun only the failed step on fix/download-button";
const REF = "PR #578 download button fix and the CI cache cleanup for the release branch";
const TITLE = "The download button on our site and the stale lockfile_in_ci_cache_with_a_very_long_name";

const feed = `<main role="log" class="scroll">
<div class="older-wait"></div><div class="spacer"></div><div class="when">today 21:47</div>
<div dir="auto" data-reply="1" class="user"><button type="button" class="ref-chip k-pr"><span class="ref-w">${esc(REF)}</span></button> the failing step is here: ${esc(URL_LONG)}</div>
<div data-reply="2" class="partner has-rich"><div class="bubble"><div dir="auto" class="md"><p>It fails in ${esc(PATH)}, see <a href="${esc(URL_LONG)}">${esc(URL_LONG)}</a>:</p>
<div class="codeblock"><pre><code>error: lockfile had changes, but lockfile is frozen; run \`bun install --no-frozen-lockfile\` in /Users/ada/projects/hawdb ${"x".repeat(120)}</code></pre><button type="button" class="code-copy"><span>Copy</span></button></div></div></div>
<figure class="rich-card rich-table"><figcaption class="rich-title">Three runs</figcaption><div tabindex="0" role="region" class="rich-scroll"><table><thead><tr><th scope="col">Run</th><th scope="col">Branch</th><th scope="col">Took</th><th scope="col">Result</th><th scope="col">Failing step</th><th scope="col">Log</th></tr></thead><tbody>
${[1, 2, 3].map((i) => `<tr><th scope="row">#441${i}</th><td>fix/download-button</td><td>6m 12s</td><td>failed</td><td>bun install --frozen-lockfile</td><td>${esc(URL_LONG)}</td></tr>`).join("")}
</tbody></table></div></figure>
<div role="group" class="rich-choices"><button type="button" class="btn secondary sm two rich-chip"><span class="lbl">${CHOICE}</span></button><button type="button" class="btn secondary sm two rich-chip"><span class="lbl">${CHOICE_EN}</span></button><button type="button" class="btn secondary sm two rich-chip"><span class="lbl">先不管</span></button></div></div>
<div data-reply="3" class="user has-reply"><button type="button" class="imprint from-partner"><span class="who">Duckie</span><span class="q">It fails in ${esc(PATH)}</span></button><span dir="auto" class="words">Clear the cache first ${esc(URL_LONG)}</span></div>
<section class="subjects"><div class="subject-card s-working"><button type="button" class="subject-row"><span aria-hidden="true" class="amark s-working"><span class="pulse"><i></i><i></i><i></i></span></span><span class="subject-text"><span class="subject-head"><span dir="auto" class="subject-title">${esc(TITLE)}</span><span class="subject-state">Working</span></span><span dir="auto" class="subject-line">${esc(URL_LONG)}</span></span></button></div></section>
<div class="partner"><div class="bubble"><div class="md"><p>Done.</p></div></div><div class="qrow"><button class="btn text sm quiet-more"><span class="lbl">Details</span></button></div></div>
<div id="d-d_cache" class="partner askq"><div class="asker peer"><span>terminal-claude (~/dev/hawdb) asks you</span></div><div dir="auto" class="bubble ask-line has-kind"><span class="ask-words"><span class="ask-said">Clear example/hawdb's CI cache and run it again? ${esc(URL_LONG)}</span></span></div>
<div class="tray dk-card"><div class="dk"><div role="group" class="dk-acts"><button class="btn primary sm two"><span class="lbl">${esc(GO)}</span></button><span class="dk-quiet"><button class="btn text sm two"><span class="lbl">${esc(OTHER)}</span></button><button class="btn text sm"><span class="lbl">Reply…</span></button><button class="btn text sm"><span class="lbl">Ask me later</span></button></span></div><div class="dl dk-default"><span class="dk-line">If you don't answer, it keeps waiting.</span></div></div></div></div>
</main>`;

const frame = (w: number) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="file://${cssPath}">` +
  `<style>html,body{margin:0;height:100%}body{display:flex;flex-direction:column}</style></head><body>${feed}</body></html>`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}iframe{display:block;border:0;height:1600px}</style></head><body>` +
  WIDTHS.map((w) => `<iframe data-width="${w}" style="width:${w}px" srcdoc="${esc(frame(w))}"></iframe>`).join("") +
  `<pre id="result"></pre><script>
addEventListener("load", () => {
  const out = [];
  for (const f of document.querySelectorAll("iframe")) {
    const d = f.contentDocument;
    const sc = d && d.querySelector("main.scroll");
    if (!sc) { out.push({ w: f.dataset.width, missing: true }); continue; }
    const box = sc.getBoundingClientRect();
    const bad = [];
    if (sc.scrollWidth > sc.clientWidth) bad.push("scrollWidth " + sc.scrollWidth + " > clientWidth " + sc.clientWidth);
    for (const el of sc.children) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > box.right + 0.5 || r.left < box.left - 0.5)) bad.push("row ." + String(el.className).split(" ").join(".") + " " + r.left.toFixed(1) + ".." + r.right.toFixed(1) + " vs " + box.right.toFixed(1));
    }
    for (const el of sc.querySelectorAll("*")) {
      // A code block and a wide table scroll inside their own box (D567), never the feed.
      if (el.closest("pre, .rich-scroll")) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > box.right + 0.5 || r.left < box.left - 0.5)) bad.push(el.tagName.toLowerCase() + "." + String(el.className).split(" ").join(".") + " " + r.left.toFixed(1) + ".." + r.right.toFixed(1));
    }
    // The inner scrollers keep their own sideways scroll.
    const pre = sc.querySelector(".codeblock pre"), table = sc.querySelector(".rich-scroll");
    const inner = { pre: pre.scrollWidth > pre.clientWidth && getComputedStyle(pre).overflowX, table: table.scrollWidth > table.clientWidth && getComputedStyle(table).overflowX };
    // A pan the issue saw latch: there is nowhere to go.
    sc.scrollLeft = 80;
    out.push({ w: f.dataset.width, overflowX: getComputedStyle(sc).overflowX, left: sc.scrollLeft, inner, bad: bad.slice(0, 8) });
  }
  document.getElementById("result").textContent = JSON.stringify(out);
});
</script></body></html>`;

rendered("the feed fits 320, 360, 390 and 445 and never pans (rendered in Chrome)", async () => {
  const got = await drawn<{ w: string; overflowX: string; left: number; inner: { pre: string | false; table: string | false }; bad: string[] }[]>(html, { width: 500, height: 1600 });
  expect(got.map((g) => g.w)).toEqual(WIDTHS.map(String));
  for (const g of got) {
    expect({ w: g.w, bad: g.bad }).toEqual({ w: g.w, bad: [] });
    expect({ w: g.w, overflowX: g.overflowX, left: g.left }).toEqual({ w: g.w, overflowX: expect.not.stringMatching(/^(auto|scroll|visible)$/), left: 0 });
    expect({ w: g.w, inner: g.inner }).toEqual({ w: g.w, inner: { pre: "auto", table: "auto" } });
  }
});
