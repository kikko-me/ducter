// D743 (native feel): the author, 2026-11-30: "手机 app 感觉很不 native … ui 文字都能选，有时候还
// 不小心放大恢复不回来了". Three guards:
//  1. No accidental zoom: the viewport caps the scale, the shell takes `touch-action: manipulation`,
//     and a page zoomed anyway goes back to 1 (zoom.ts).
//  2. Chrome is not text, content is: every shared control (controls.tsx, deny by default: a new
//     control fails here until it is put in a list) is unselectable; message, code, document, file,
//     Select text and field words stay selectable. Checked under the real app.css in headless Chrome,
//     with a mouse and with touch (`pointer: coarse`, the phone apps).
//  3. Edges: the page never rubber-bands as a whole, and nothing flashes grey on a tap.
import { describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isZoomed, unzoom, VIEWPORT } from "../src/zoom.ts";
import { rendered, withChrome } from "./chrome-probe.ts";

const web = join(import.meta.dir, "..");
const css = readFileSync(join(web, "static/app.css"), "utf8");
const html = readFileSync(join(web, "static/index.html"), "utf8");
const registry = readFileSync(join(web, "src/controls.tsx"), "utf8");

/** Interactive controls: never selectable, with a mouse or a finger. */
const CHROME = [
  "Btn", "NavBtn", "PlaceSeg", "PlacesMenu", "LinkBtn", "TextLink", "NeedsDoor", "CountDoor", "AddRow", "Toggle", "How", "DangerButton",
  "MoreButton", "DragGrip", "RenameTitle", "CoinButton", "SocketButton", "Chip", "Fold", "StepRow", "ListRow", "BackRow", "Seg", "AppTile", "Pill", "Choice",
  "SelectRow", "GoRow", "MenuRow", "OpenRow", "Switch", "CrumbStep", "OptionRow", "SectionHead", "Tag", "ChipButton", "BackstoryLine", "BackstoryStep",
  "EditRow", "IconBtn", "TrayRow", "WorkHead", "FileChip", "KeyHint", "FactPill", "TaskLink", "TableRow", "SelectionBar", "KeyCaps", "TryBar",
  "TimeCol", "StepNumber", "CountPebble", "CalLeaf", "RailTab", "RowAct", "LookTiles",
  // D966: the sidebar's find opener, part head and row (a row is a link to its task, chrome like ListRow).
  "FindOpener", "SidebarHead", "SidebarPlace", "SidebarRow",
  // Work with a list: a thing on it, a line of what was agreed (the line itself opens to be changed), the count on top.
  "MarkRow", "PageLine", "ListLineRow",
];
/** Quiet words around content (facts, a card's notice, a setup step's state, a plugin card): not selectable on a touch screen,
 *  where a long press must never start a selection; a mouse may still drag across them with the content beside them. */
const CHROME_TOUCH = ["Facts", "Notice", "SetupStep", "PluginCard"];
/** Content: the person reads it and copies it, with a mouse and on a phone. */
const CONTENT = ["Field", "TextBox", "FindField", "NumberField", "CodeToCopy", "AskText", "CodeChip", "GoesOutBox", "ChangeBox"];
/** Drawn marks with no words of their own. */
const ART = ["Chev", "ChoiceMark", "ClockMark", "KindMark", "NewDot"];

describe("no accidental zoom", () => {
  test("the viewport caps the scale and keeps the safe area and the keyboard's resize", () => {
    expect(VIEWPORT).toBe("width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover, interactive-widget=resizes-content");
    expect(html).toContain(`<meta name="viewport" content="${VIEWPORT}" />`);
    // Never user-scalable=no in the page itself: the shells and the cap do it, and zoom.ts uses it only for a moment.
    expect(html).not.toContain("user-scalable");
  });

  test("the app shell takes touch-action: manipulation (no double-tap zoom, no tap delay)", () => {
    expect(css).toMatch(/html,\nbody \{[^}]*touch-action: manipulation;/);
  });

  test("a zoomed page goes back to 1; a page at 1 is left alone", () => {
    const writes: string[] = [];
    const meta = { content: VIEWPORT, setAttribute: (_: string, v: string) => void writes.push(v) };
    expect(isZoomed({ scale: 1 })).toBe(false);
    expect(isZoomed({ scale: 1.005 })).toBe(false);
    expect(isZoomed({ scale: 1.6 })).toBe(true);
    expect(unzoom({ scale: 1 }, meta, (f) => f())).toBe(false);
    expect(writes).toEqual([]);
    expect(unzoom({ scale: 2 }, meta, (f) => f())).toBe(true);
    expect(writes).toEqual([`${VIEWPORT}, user-scalable=no`, VIEWPORT]);
    expect(unzoom({ scale: 2 }, null, (f) => f())).toBe(false);
    expect(unzoom(null, meta, (f) => f())).toBe(false);
  });

  test("the person's text size is the root's size, never a zoom (D452)", () => {
    expect(css).toMatch(/html \{\n  font-size: calc\(100% \* var\(--text-scale, 1\)\);/);
  });
});

describe("edges", () => {
  test("the page never rubber-bands as a whole, and a tap never flashes grey", () => {
    const rule = css.match(/html,\nbody \{[^}]*\}/)?.[0] ?? "";
    expect(rule).toContain("overscroll-behavior: none;");
    expect(rule).toContain("-webkit-tap-highlight-color: transparent;");
  });
});

describe("chrome is not text, content is", () => {
  test("every shared control is in exactly one list (deny by default)", () => {
    const names = [...registry.matchAll(/^export function (\w+)/gm)].map((m) => m[1]!);
    const listed = [...CHROME, ...CHROME_TOUCH, ...CONTENT, ...ART];
    expect(listed.length).toBe(new Set(listed).size);
    expect([...names].sort()).toEqual([...listed].sort());
  });

  rendered("under the real app.css, with a mouse and with touch", async () => {
    const built = await Bun.build({
      entrypoints: [join(import.meta.dir, "native-feel-probe.tsx")],
      target: "browser",
      format: "esm",
      tsconfig: join(web, "tsconfig.json"),
      define: { "process.env.NODE_ENV": '"production"' },
    });
    if (!built.success) throw new AggregateError(built.logs, "the probe didn't build");
    const js = await built.outputs[0]!.text();
    const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="${VIEWPORT}"><style>${css}</style></head><body><div id="app"></div><script type="module" src="probe.js"></script></body></html>`;
    const read = (touch: boolean) => `(() => {
      const sel = (el) => getComputedStyle(el).userSelect || getComputedStyle(el).webkitUserSelect;
      // Every element in a control that holds words of its own (a text node with letters).
      const worded = (root) => [root, ...root.querySelectorAll('*')].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
      const out = { coarse: matchMedia('(pointer: coarse)').matches, missing: [], chrome: [], content: {} };
      for (const name of ${JSON.stringify([...CHROME, ...CHROME_TOUCH])}) {
        const box = document.querySelector('[data-c="' + name + '"]');
        if (!box || !box.firstElementChild) { out.missing.push(name); continue; }
        const touchOnly = ${JSON.stringify(CHROME_TOUCH)}.includes(name);
        if (touchOnly && !${touch}) continue;
        for (const el of worded(box)) if (sel(el) !== 'none') out.chrome.push(name + ' <' + el.tagName.toLowerCase() + ' class="' + el.className + '"> ' + sel(el));
      }
      const pick = {
        Field: '[data-c=Field] input', TextBox: '[data-c=TextBox] textarea, [data-c=TextBox] input', FindField: '[data-c=FindField] input',
        NumberField: '[data-c=NumberField] input', CodeToCopy: '[data-c=CodeToCopy] code', AskText: '[data-c=AskText] .ask-said',
        CodeChip: '[data-c=CodeChip] code', selectWords: '#select-words', fileCode: '#file-code .tx', doc: '#doc p', docHead: '#doc h1',
        transcript: '#transcript p', composer: '#composer', bubble: '#bubble-md p', bubbleCode: '#bubble-code pre', plain: '#plain',
      };
      for (const [k, q] of Object.entries(pick)) { const el = document.querySelector(q); out.content[k] = el ? sel(el) : 'missing'; }
      return out;
    })()`;
    for (const touch of [false, true]) await withChrome(async (tab) => {
      await tab.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: touch });
      if (touch) await tab.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
      writeFileSync(join(tab.dir, "probe.js"), js);
      await tab.show(html, "window.__ready");
      const r = await tab.probe(read(touch));
      const how = touch ? "touch" : "mouse";
      expect(r.coarse, `${how}: pointer: coarse`).toBe(touch);
      expect(r.missing, `${how}: controls the probe didn't draw`).toEqual([]);
      expect(r.chrome, `${how}: selectable chrome`).toEqual([]);
      const c = r.content as Record<string, string>;
      for (const k of ["Field", "TextBox", "FindField", "NumberField", "AskText", "selectWords", "fileCode", "doc", "docHead", "transcript", "composer"])
        expect([how, k, c[k] === "text" || c[k] === "auto" ? "selectable" : c[k]]).toEqual([how, k, "selectable"]);
      // A code to copy is picked whole (D599), a code chip is code.
      expect([how, c.CodeToCopy]).toEqual([how, "all"]);
      expect([how, c.CodeChip === "none" || c.CodeChip === "missing" ? c.CodeChip : "ok"]).toEqual([how, "ok"]);
      // A partner's message: selectable with a mouse (D236's part, #307's Quote); on a touch screen a long press is
      // Ducter's own menu and 选择文字 / Select text gives the words their own sheet (D254), where Quote lives too.
      expect([how, "bubble", c.bubble]).toEqual([how, "bubble", touch ? "none" : "auto"]);
      expect([how, "bubble code", c.bubbleCode]).toEqual([how, "bubble code", touch ? "none" : "auto"]);
      // Plain words of the app's own (an empty state, a heading): deny by default on a touch screen.
      expect([how, "plain", c.plain]).toEqual([how, "plain", touch ? "none" : "auto"]);
    }, { args: ["--allow-file-access-from-files"] });
  });
});
