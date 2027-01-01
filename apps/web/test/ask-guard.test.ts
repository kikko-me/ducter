// D1291 (7): an answer goes to the question that was under the finger, and to no other. In the real client over a real home, by
// real presses, while other questions come and go: on the map, on the list, in the conversation and in the opened task.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AskPlaces, STANDS } from "../src/ask-guard.ts";
import { CHROME, rendered, type Tab, withChrome } from "./chrome-probe.ts";
import { type Demo, startDemo } from "./demo.ts";

const src = join(import.meta.dir, "../src");

test("where another question stood a moment ago nothing is answered yet; its own place, a place of its own and a page the person moved are free", () => {
  const p = new AskPlaces(), at = (id: string, y: number) => ({ id, x: 0, y, r: 100, b: y + 40 });
  p.saw([at("a", 0)], 0);
  expect(p.taken("a", 50, 20, 10)).toBe(false);
  p.saw([at("b", 0), at("a", 50)], 1000); // b came in above a
  expect(p.taken("b", 50, 20, 1100)).toBe(true);
  expect(p.taken("a", 50, 70, 1100)).toBe(false); // nobody's before
  p.saw([at("b", 0), at("a", 50)], 1400); // drawn again, the same
  expect(p.taken("b", 50, 20, 1000 + STANDS)).toBe(false);
  p.saw([at("a", 0)], 2000);
  p.moved();
  expect(p.taken("a", 50, 20, 2010)).toBe(false);
});

test("whatever can answer a question says whose answer it is", () => {
  // Bodies that only stand inside a card that is marked (views.tsx's Ask, DecisionCard and DecisionBody's callers).
  const inside = new Set(["autofill.tsx", "calendar.tsx", "device-signin.tsx", "errand.tsx", "handset.tsx", "move-in.tsx", "partner-draft.tsx", "phone-use.tsx", "phone.tsx", "task-form.tsx"]);
  const bare = readdirSync(src).filter((f) => f.endsWith(".tsx") && !inside.has(f)).filter((f) => {
    const s = readFileSync(join(src, f), "utf8");
    return /\bA\.(decide|decideAlways|decideHeld|pay|giveKey|copyKey)\(|goOnAllDefaults\(\)/.test(s) && !/askMark\(|answers=\{/.test(s);
  });
  expect(bare).toEqual([]);
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const HOOK = `(() => { window.__sent = []; window.__err = []; addEventListener("error", (e) => __err.push(e.message)); const s = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { __sent.push(String(d)); return s.call(this, d); }; })()`;
const until = async (tab: Tab, what: string, js: string) => {
  for (const end = performance.now() + 15_000; performance.now() < end; await sleep(30)) if (await tab.probe<boolean>(`!!(${js})`).catch(() => false)) return;
  throw new Error(`${what}: ${await tab.probe("location.hash + ' ' + document.body.innerText.slice(-900)")}`);
};
const words = "((e) => (e?.innerText ?? '').replace(/[\\u200b\\u2060]/g, '').trim())";
/** Where a button with these words is, on top. */
const spot = (tab: Tab, label: string, within = "document") => tab.probe<{ x: number; y: number } | null>(`(() => { for (const b of ${within}.querySelectorAll("button")) { if (${words}(b) !== ${JSON.stringify(label)}) continue; const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; if (r.width && b.contains(document.elementFromPoint(x, y))) return { x, y }; } return null; })()`);
const steady = async (tab: Tab, label: string) => {
  let was: { x: number; y: number } | null = null;
  for (let i = 0; i < 200; i++, await sleep(60)) {
    const now = await spot(tab, label);
    if (now && was && Math.abs(now.x - was.x) + Math.abs(now.y - was.y) < 1) return now;
    was = now;
    if (!now && i % 10 === 9) await tab.probe(`[...document.querySelectorAll("button")].find((b) => ${words}(b) === ${JSON.stringify(label)})?.scrollIntoView({ block: "center" })`);
  }
  throw new Error(`no "${label}" to press: ${await tab.probe("document.body.innerText.slice(0, 600)")}`);
};
const mouse = (tab: Tab, type: "mousePressed" | "mouseReleased", p: { x: number; y: number }) => tab.send("Input.dispatchMouseEvent", { type, ...p, button: "left", clickCount: 1 });
const click = async (tab: Tab, p: { x: number; y: number }) => (await mouse(tab, "mousePressed", p), await mouse(tab, "mouseReleased", p));
const decides = (tab: Tab) => tab.probe<string[]>(`__sent.filter((s) => /"t":"decide"/.test(s)).map((s) => JSON.parse(s)).map((f) => f.decisionId + ":" + f.option)`);
const says = (tab: Tab, text: string) => until(tab, text, `document.body.innerText.replace(/[\\u200b\\u2060]/g, "").includes(${JSON.stringify(text)})`);
const elsewhere = async (demo: Demo, decisionId: string) => {
  const ws = new WebSocket(`${demo.url.replace("http", "ws")}/ws`);
  await new Promise((ok) => (ws.onopen = ok));
  ws.send(JSON.stringify({ t: "hello", client: "web", locale: "en" }));
  await sleep(150);
  ws.send(JSON.stringify({ t: "decide", decisionId, option: "go" }));
  await sleep(150);
  ws.close();
};
const open = async (o: { w: number; hash: string; land?: boolean; still?: boolean }, fn: (tab: Tab, demo: Demo) => Promise<void>) => {
  const demo = await startDemo("demo-land.ts", { DEMO_LANG: "en", DEMO_PLAY: "1", DUCTER_SAVED_KEY: "file" });
  try {
    await withChrome(async (tab) => {
      await tab.send("Emulation.setDeviceMetricsOverride", { width: o.w, height: o.w < 700 ? 780 : 1000, deviceScaleFactor: 1, mobile: o.w < 700 });
      await tab.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: o.still ? "reduce" : "no-preference" }] });
      await tab.send("Page.addScriptToEvaluateOnNewDocument", { source: `${HOOK};localStorage.setItem("ducter.lang","en");${o.land ? `localStorage.setItem("ducter.tasks.land","1")` : ""}` });
      await tab.open(`${demo.url}/app#${o.hash}`, o.land ? `!!document.querySelector(".land.ready")` : `!!document.querySelector("header.top")`);
      await fn(tab, demo);
      expect(await tab.probe<string[]>("__err")).toEqual([]);
    });
  } finally {
    demo.stop();
  }
};
const FLOOR = { id: "n1", title: "Clear the old data", ask: "Delete all of the old data?", go: "Delete it all", floor: true };
const asks = (tab: Tab) => tab.probe<string>(`document.querySelector(".land-card")?.getAttribute("aria-label")`);

describe.if(!!CHROME)("in the real client", () => {
  for (const [w, still] of [[1400, false], [390, true], [390, false]] as const)
    rendered(`on the map at ${w}${still ? ", nothing moving" : ""}: the question that is up stays; the one after it takes no press for a moment`, () =>
      open({ w, hash: w < 700 ? "onhand" : "onhand/full", land: true, still }, async (tab, demo) => {
        const was = await asks(tab), dinner = /dinner/.test(was), go = dinner ? "Book the table" : "Fetch it on first use", id = dinner ? "q_d9" : "q_d1";
        const at = await steady(tab, go);
        await sleep(STANDS);
        const more = `${words}(document.querySelector(".lc-more"))`;
        const before = await tab.probe<string>(more);
        demo.say(JSON.stringify(FLOOR));
        await until(tab, "one more", `${more} !== ${JSON.stringify(before)}`);
        expect(await asks(tab)).toBe(was);
        // A reply being typed keeps its words and the keyboard when another comes.
        await click(tab, await steady(tab, "Reply…"));
        await until(tab, "the field", `document.activeElement?.matches(".land-card textarea")`);
        await tab.send("Input.insertText", { text: "half a thought" });
        demo.say(JSON.stringify({ ...FLOOR, id: "n2", title: "Empty the bin" }));
        await until(tab, "two more", `/3/.test(${more})`);
        expect(await tab.probe<unknown[]>(`[document.activeElement.value, document.querySelector(".land-card")?.getAttribute("aria-label")]`)).toEqual(["half a thought", was]);
        await click(tab, await steady(tab, "Cancel"));
        // It comes back to where it was; on a phone the tray takes a moment to settle.
        let p = await steady(tab, go);
        for (let i = 0; i < 60 && Math.abs(p.x - at.x) + Math.abs(p.y - at.y) >= 2; i++) await sleep(50), (p = await steady(tab, go));
        expect(Math.abs(p.x - at.x) + Math.abs(p.y - at.y)).toBeLessThan(2);
        // Answered elsewhere: the next one takes its place, and what was aimed at the first answers neither.
        await mouse(tab, "mousePressed", p);
        await elsewhere(demo, id);
        await until(tab, "the next one", `(document.querySelector(".land-card")?.getAttribute("aria-label") ?? "") !== ${JSON.stringify(was)}`);
        await mouse(tab, "mouseReleased", p);
        for (let i = 0; i < 4; i++) await click(tab, p);
        expect(await decides(tab)).toEqual([]);
        // With a hand on it, a phone keeps the next one down to its first line; a press calls it up.
        const raise = await tab.probe<{ x: number; y: number } | null>(`(() => { const r = document.querySelector(".land-raise")?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + 30 } : null; })()`);
        if (raise) await click(tab, raise), await until(tab, "it is up", `!document.querySelector(".land-raise")`), expect(await decides(tab)).toEqual([]);
        await sleep(STANDS + 500);
        const next = await tab.probe<{ x: number; y: number; s: string }>(`(() => { const b = document.querySelector(".land-card .dk-acts button"), r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, s: ${words}(b) }; })()`);
        await click(tab, next);
        await until(tab, `an answer by ${next.s}`, `__sent.some((s) => /"t":"decide"/.test(s))`);
        expect((await decides(tab)).length).toBe(1);
      }));

  rendered("on the list at 390: a new row pushes the others down, and its answer isn't given by the press meant for theirs", () =>
    open({ w: 390, hash: "onhand" }, async (tab, demo) => {
      const at = await steady(tab, "Book the table");
      // Also in the very turn the new row is drawn, before anything of the page's own has run after it.
      await tab.probe(`(() => { const o = new MutationObserver(() => { const b = document.querySelector('[data-answers^="q_n1"] button:last-child, button[data-answers^="q_n1"]'); if (!b) return; o.disconnect(); window.__at = document.elementFromPoint(${at.x}, ${at.y})?.closest("[data-answers]")?.dataset.answers; for (const k of ["pointerdown", "click"]) document.elementFromPoint(${at.x}, ${at.y}).dispatchEvent(new PointerEvent(k, { bubbles: true, cancelable: true, detail: k === "click" ? 1 : 0, clientX: ${at.x}, clientY: ${at.y} })); }); o.observe(document.body, { subtree: true, childList: true }); })()`);
      demo.say(JSON.stringify({ id: "n1", title: "Clear the old data", ask: "Delete all of the old data?", go: "Delete it all" }));
      await says(tab, "Delete it all");
      expect(await tab.probe<string>("window.__at")).toStartWith("q_n1");
      await click(tab, at);
      await sleep(300);
      expect((await decides(tab)).filter((x) => !x.startsWith("q_d9"))).toEqual([]);
      // Aimed at itself, once it has stood a moment, it is answered.
      await sleep(STANDS);
      await click(tab, await steady(tab, "Delete it all"));
      await until(tab, "its answer", `__sent.some((s) => s.includes("q_n1"))`);
    }));

  // Somebody who answers one after another, as fast as the next comes: every press is an answer or is seen not to be one.
  for (const [w, land] of [[390, false], [1400, false], [390, true]] as const)
    rendered(`five in a row at ${w} on the ${land ? "map" : "list"}: no press is lost without a sign`, () =>
      open({ w, hash: w < 700 ? "onhand" : "onhand/full", land }, async (tab, demo) => {
        for (let n = 1; n <= 5; n++) demo.say(JSON.stringify({ id: `n${n}`, title: `Errand ${n}`, ask: `Keep number ${n}?`, go: `Keep ${n}` }));
        await until(tab, "all five", `/[67] /.test(document.body.innerText) && ${land} || document.querySelectorAll('[data-answers^="q_n"]').length >= 5`);
        await sleep(1500);
        const first = `(() => { for (const b of document.querySelectorAll('[data-answers] button.primary, button[data-answers].secondary, [data-answers] .dk-acts button')) { const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; if (r.width && y > 60 && b.contains(document.elementFromPoint(x, y))) return { x, y }; } return null; })()`;
        let refused = 0, presses = 0;
        for (const end = performance.now() + 25_000; performance.now() < end && (await decides(tab)).length < 5; presses++) {
          if (!land) await sleep(100); // on the map as fast as it goes, so that some come too soon
          const p = await tab.probe<{ x: number; y: number } | null>(first);
          if (!p) {
            await tab.probe(`document.querySelector('[data-answers^="q_n"]')?.scrollIntoView({ block: "center" })`);
            continue;
          }
          await tab.probe(`document.querySelectorAll("[data-refused]").forEach((e) => e.removeAttribute("data-refused"))`);
          const was = (await decides(tab)).length;
          await click(tab, p);
          if ((await decides(tab)).length > was) continue;
          refused++;
          const seen = await tab.probe<number>(`document.querySelectorAll("[data-refused]").length`);
          expect({ presses, seen: seen > 0 || (await tab.probe<string>(`document.querySelector(".toasts").textContent`)).includes("count") }).toEqual({ presses, seen: true });
        }
        expect((await decides(tab)).length).toBe(5);
        if (land) expect(refused).toBeGreaterThan(0); // the next one comes to the very same place
      }));

  rendered("in the opened task: the button under the finger turned into another question's", () =>
    open({ w: 1000, hash: "task=d1/full" }, async (tab, demo) => {
      const at = await steady(tab, "Fetch it on first use");
      await mouse(tab, "mousePressed", at);
      demo.say(JSON.stringify({ id: "d1", v: "b", ask: "Delete all of the old data?", go: "Delete it all", floor: true }));
      await says(tab, "Delete it all");
      await mouse(tab, "mouseReleased", at);
      for (let i = 0; i < 3; i++) await click(tab, at);
      await sleep(200);
      expect((await decides(tab)).filter((x) => x.startsWith("q_d1b"))).toEqual([]);
      await sleep(STANDS);
      await click(tab, await steady(tab, "Delete it all"));
      await until(tab, "its answer", `__sent.some((s) => s.includes("q_d1b"))`);
    }));

  rendered("in the conversation at 390: one question settles, another comes to its place, and no press meant for it lands there", () =>
    open({ w: 390, hash: "conv" }, async (tab, demo) => {
      const card = `[...document.querySelectorAll(".dk[data-answers]")].at(-1)`, id = () => tab.probe<string>(`${card}?.dataset.answers.split(" ")[0]`);
      const go = "Fetch it on first use", at = await steady(tab, go), was = await id();
      await mouse(tab, "mousePressed", at);
      await elsewhere(demo, was);
      await until(tab, "another one", `${card} && !${card}.dataset.answers.startsWith(${JSON.stringify(was)})`);
      const now = (await tab.probe<{ x: number; y: number }>(`(() => { const r = ${card}.querySelector("button").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`));
      await mouse(tab, "mouseReleased", at);
      await click(tab, at);
      await click(tab, now); // the same words on the same button, another question: not yet
      expect(await decides(tab)).toEqual([]);
      // The home may ask once more in its own words meanwhile: the one that then stays is answered at once.
      for (let same = 0, last = ""; same < 5; await sleep(300)) same = (await id()) === last ? same + 1 : ((last = await id()), 0);
      await click(tab, await tab.probe<{ x: number; y: number }>(`(() => { const r = ${card}.querySelector("button").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`));
      await until(tab, "its answer", `__sent.some((s) => /"t":"decide"/.test(s))`);
      expect((await decides(tab))[0]).not.toStartWith(was);
    }));

  rendered("the map's pictures can't be had: the list after a moment, with a word why, and the map again once they can", () =>
    open({ w: 390, hash: "conv", land: false }, async (tab, demo) => {
      await tab.send("Network.enable");
      await tab.send("Network.setBlockedURLs", { urls: ["*land/*.webp*"] });
      await tab.probe(`localStorage.setItem("ducter.tasks.land", "1")`);
      await tab.open(`${demo.url}/app?again#onhand`, `!!document.querySelector(".land")`);
      expect(await tab.probe<boolean>(`document.querySelector(".land").inert`)).toBe(true); // nothing nobody sees can be pressed
      await until(tab, "the list", `!document.querySelector(".land") && document.querySelector(".onhand-list")`);
      await says(tab, "map");
      await tab.send("Network.setBlockedURLs", { urls: [] });
      await tab.probe(`(window.dispatchEvent(new Event("online")), 1)`);
      await until(tab, "the map", `document.querySelector(".land.ready") && !document.querySelector(".land").inert`);
    }));
});
