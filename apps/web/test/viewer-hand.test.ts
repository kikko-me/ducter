// D1243: the picture viewer under a real hand, in Chrome: a click zooms in and back, a click beside the picture
// makes it smaller (the fit, then away), a finger pulls to the next picture and past a zoomed picture's
// edge too, and lifting one of two fingers never jumps. It catches what the parts tested alone don't: which
// element a press lands on, and the order the browser sends its events in.
import { expect } from "bun:test";
import { startDemo } from "./demo.ts";
import { rendered, withChrome, type Tab } from "./chrome-probe.ts";

interface Seen { open: boolean; i: number; s: number; x: number; y: number; pull: number }
const LOOK = `(()=>{const v=document.querySelector('.viewer:not(.closing)');if(!v)return{open:false,i:-1,s:0,x:0,y:0,pull:0};
  const t=new DOMMatrix(getComputedStyle(v.querySelector('.v-slide[aria-hidden="false"] img')).transform);
  return{open:true,i:+/\\d+/.exec(v.querySelector('.count').textContent.replace(/\\s/g,''))[0],s:Math.hypot(t.a,t.b),x:t.e,y:t.f,pull:new DOMMatrix(getComputedStyle(v.querySelector('.v-strip')).transform).e}})()`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Look again until it is so, or the time is up: what was seen last. */
async function seen(tab: Tab, ok: (s: Seen) => boolean): Promise<Seen> {
  let s!: Seen;
  for (let n = 0; n < 60; n++) {
    s = await tab.probe<Seen>(LOOK);
    if (ok(s)) return s;
    await sleep(50);
  }
  return s;
}

/** A mouse, said to Chrome: a computer with none (CI's) reads "hover: none", and the arrows are not drawn there. */
const MOUSE = "--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4";

async function withViewer(w: number, h: number, touch: boolean, fn: (tab: Tab) => Promise<void>) {
  const demo = await startDemo("demo-viewer.ts", { DEMO_LANG: "en", DUCTER_MEMORY: "off", DUCTER_SAVED_KEY: "file" });
  try {
    await withChrome(async (tab) => {
      await tab.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: touch });
      if (touch) await tab.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
      await tab.open(`${demo.url}/app`, "document.querySelectorAll('.pics [data-media]').length === 3");
      await tab.probe("document.querySelectorAll('.pics [data-media]')[1].click()");
      await seen(tab, (s) => s.open && s.i === 2);
      await sleep(450); // it has grown out of its tile
      await fn(tab);
    }, touch ? {} : { args: [MOUSE] });
  } finally {
    demo.stop();
  }
}

rendered("a mouse: click to zoom and back, beside the picture to make it smaller, Next past the end stays", () =>
  withViewer(1200, 800, false, async (tab) => {
    const mouse = async (type: string, x: number, y: number) => void (await tab.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 }));
    const click = async (x: number, y: number) => (await mouse("mousePressed", x, y), await mouse("mouseReleased", x, y), await sleep(420));
    await click(600, 300);
    let s = await seen(tab, (s) => s.s > 1.4);
    expect(s.s, "a click zooms in").toBeGreaterThan(1.4);
    expect(s.y, "where it was clicked, above the middle").toBeGreaterThan(0);
    await click(600, 400);
    expect((await seen(tab, (s) => s.s === 1)).s, "and back").toBe(1);
    // The last picture is tall: there is room beside it, zoomed a little too.
    for (let n = 0; n < 3; n++) await click(1200 - 16 - 22, 400);
    s = await seen(tab, (s) => s.i === 3);
    expect({ open: s.open, i: s.i }, "one Next too many").toEqual({ open: true, i: 3 });
    await tab.probe("document.querySelector('.v-tools .icon-btn:nth-last-child(3)').click()"); // Zoom in
    await seen(tab, (s) => s.s > 1.4);
    await sleep(350);
    await click(200, 400);
    s = await seen(tab, (s) => s.s === 1);
    expect({ open: s.open, s: s.s }, "beside the zoomed picture: the fit").toEqual({ open: true, s: 1 });
    await click(200, 400);
    expect((await seen(tab, (s) => !s.open)).open, "beside it at the fit: away").toBe(false);
  }));

rendered("a finger: on to the next and back, past a zoomed edge, a pinch, one finger lifted, down to close", () =>
  withViewer(390, 844, true, async (tab) => {
    const touch = (type: string, ...p: [number, number][]) => tab.send("Input.dispatchTouchEvent", { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) });
    const pull = async (from: [number, number], to: [number, number]) => {
      await touch("touchStart", from);
      for (let n = 1; n <= 8; n++) await touch("touchMove", [from[0] + ((to[0] - from[0]) * n) / 8, from[1] + ((to[1] - from[1]) * n) / 8]);
      await sleep(120); // at rest before it lifts: the distance alone decides
      await touch("touchEnd");
    };
    await pull([330, 400], [130, 400]);
    expect((await seen(tab, (s) => s.i === 3)).i, "left: the next").toBe(3);
    await sleep(350);
    await pull([330, 400], [130, 400]);
    await sleep(350);
    expect((await seen(tab, (s) => s.i === 3 && s.pull === 0)).pull, "the end gives and comes back").toBe(0);
    await pull([60, 400], [260, 400]);
    expect((await seen(tab, (s) => s.i === 2)).i, "right: the one before").toBe(2);
    await sleep(350);
    // Two fingers, then one of them lifted: the picture stays where it is.
    await touch("touchStart", [150, 400], [240, 400]);
    for (let n = 1; n <= 6; n++) await touch("touchMove", [150 - n * 10, 400], [240 + n * 10, 400]);
    await sleep(60);
    const two = await seen(tab, (s) => s.s > 2);
    expect(two.s).toBeGreaterThan(2);
    await touch("touchEnd", [90, 400]);
    await touch("touchMove", [91, 400]);
    await sleep(60);
    const one = await tab.probe<Seen>(LOOK);
    expect(Math.abs(one.x - two.x), "no jump as one finger lifts").toBeLessThan(6);
    await touch("touchEnd");
    await sleep(400);
    expect((await seen(tab, () => true)).s, "zoomed still").toBeGreaterThan(2);
    // Over to its edge, then on past it.
    for (let n = 0; n < 4; n++) await pull([350, 400], [30, 400]), await sleep(350);
    expect((await seen(tab, (s) => s.i === 3)).i, "past the zoomed edge: the next").toBe(3);
    await sleep(350);
    await pull([200, 300], [205, 520]);
    expect((await seen(tab, (s) => !s.open)).open, "down: away").toBe(false);
  }));
