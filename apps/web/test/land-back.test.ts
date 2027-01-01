// D1297: what stands still while a task over the map closes. In the real client, frame by frame and by order, never by the clock:
// a slow machine draws fewer frames of the same move. An earlier merge moved the title and nothing but a film showed it.
import { expect } from "bun:test";
import { rendered, withChrome } from "./chrome-probe.ts";
import { startDemo } from "./demo.ts";

interface Seen { frames: number; card: boolean; pressable: boolean; wrong: string[] }

const WATCH = `(async () => {
  const q = (s) => document.querySelector(s), frame = () => new Promise(requestAnimationFrame);
  const box = (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); };
  const at = (e) => box(e).split(",").slice(0, 2).join();
  const title = () => q(".land-head b"), press = [...document.querySelectorAll(".land-card .decision button")].map((b) => b.getBoundingClientRect()).filter((r) => r.width && r.bottom < innerHeight).pop();
  const card0 = box(q(".land-card")), title0 = at(title()), wrong = new Set(), x = press && press.x + press.width / 2, y = press && press.y + press.height / 2;
  // On a phone the sheet covers the land, which stands where it was under it.
  const look = () => { if (title() && at(title()) !== title0) wrong.add("the title at " + at(title()) + ", stands at " + title0); };
  [...document.querySelectorAll('.land-spot[data-spot^="thing/"]')].map((e) => [e, e.getBoundingClientRect()]).filter((r) => r[1].y > 80 && r[1].y < innerHeight * .6).sort((a, b) => b[1].x - a[1].x)[0][0].click();
  for (let end = performance.now() + 900; performance.now() < end; await frame()) look();
  if (!q(".land-task")) wrong.add("no panel");
  if (q(".land-card")) wrong.add("the card stands while a task is open");
  q(".lt-bar .icon-btn:last-child").click();
  let frames = 0, card = false, pressable = false;
  for (let end = performance.now() + 6000; performance.now() < end && !pressable; frames++) {
    await frame();
    look();
    const c = q(".land-card");
    if (!c) continue;
    card = true;
    const tr = getComputedStyle(q(".land-roll")).translate;
    if (q(".land-task")) wrong.add("the card while the paper is there");
    if (tr !== "none" && !/^0px/.test(tr)) wrong.add("the card while the land is at " + tr);
    if (box(c) !== card0) wrong.add("the card at " + box(c) + ", stands at " + card0);
    if (x !== undefined && document.elementFromPoint(x, y)?.closest(".land-card button")) {
      pressable = true;
      if (+getComputedStyle(c).opacity < 1) wrong.add("a press reaches its Go at opacity " + getComputedStyle(c).opacity);
    }
  }
  return { frames, card, pressable, wrong: [...wrong] };
})()`;

rendered("a task over the map closes: the title never moves, the question's card comes back in its place once all is still, and no press reaches it before", async () => {
  const demo = await startDemo("demo-land.ts", { DEMO_LANG: "en", DUCTER_SAVED_KEY: "file" });
  try {
    await withChrome(async (tab) => {
      await tab.send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("ducter.lang","en");localStorage.setItem("ducter.tasks.land","1")` });
      for (const [width, height, hash] of [[1400, 900, "onhand/full"], [390, 844, "onhand"]] as const) {
        await tab.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 700 });
        await tab.open("about:blank", "!0");
        await tab.open(`${demo.url}/app#${hash}`, `!!document.querySelector(".land.ready .land-card")`);
        // It has come to rest: the same place over half a second.
        await tab.probe(`(async () => { let was = "", since = performance.now(); for (const end = since + 10000; performance.now() < end && performance.now() - since < 500; await new Promise(requestAnimationFrame)) { const r = document.querySelector(".land-card")?.getBoundingClientRect(), now = r ? [r.y, r.height].map(Math.round).join() : ""; if (now !== was) (was = now), (since = performance.now()); } })()`, { awaitPromise: true });
        await tab.send("Emulation.setCPUThrottlingRate", { rate: 6 }); // a busy computer: there the card once came by the clock, before the land stood
        const seen = await tab.probe<Seen>(WATCH, { awaitPromise: true });
        await tab.send("Emulation.setCPUThrottlingRate", { rate: 1 });
        expect({ width, ...seen, frames: seen.frames > 3 }).toEqual({ width, frames: true, card: true, pressable: true, wrong: [] });
      }
    });
  } finally {
    demo.stop();
  }
});
