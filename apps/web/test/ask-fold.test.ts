// D1292 (2): when a question is said short, and where one that is gone to stands.
import { expect, test } from "bun:test";
import { type Again, foldsAsk, goOffered, headFor, mayTurn, mostFor, seatOf, TURNS } from "../src/ask-fold.tsx";
import { lastQuestion, onlyAgrees } from "@ducter/protocol/src/ask-text.ts";
import { askMark } from "../src/ask-guard.ts";
import { TABLES } from "../src/i18n.ts";
import { rendered, withChrome } from "./chrome-probe.ts";
import { startDemo } from "./demo.ts";

test("a question that fits is drawn as it always was; one that takes over is said short", () => {
  const at = { most: mostFor(844), lines: 4, extras: false };
  expect(foldsAsk({ ...at, height: 187 })).toBe(false); // a short one
  expect(foldsAsk({ ...at, height: 320 })).toBe(false); // four lines: nothing would be won by three
  expect(foldsAsk({ ...at, height: 431, lines: 8 })).toBe(true);
  expect(foldsAsk({ ...at, height: 555, lines: 1, extras: true })).toBe(true); // its words are short, what goes out isn't
  expect(foldsAsk({ ...at, height: 200, lines: 1, extras: true })).toBe(false);
  // The same card on a big screen is whole.
  expect(foldsAsk({ most: mostFor(1300), lines: 8, extras: false, height: 431 })).toBe(false);
  expect([568, 640, 844].map((h) => headFor(mostFor(h)))).toEqual([1, 2, 2]);
  // A holder of its own says how much: a tray of 240.
  expect(foldsAsk({ ...at, height: 260, lines: 8, most: 240 })).toBe(true);
});

test("gone to, it stands low with what was said before it above; a tall one leaves a fifth", () => {
  expect(seatOf(700, 290)).toBe(700 - 290 - 16);
  expect(seatOf(400, 390)).toBe(80);
});

test("opened whole it is another card to the answer guard, so a finger can't land on a Go that moved", () => {
  const d = { decisionId: "d", goLabel: "Publish" };
  expect(askMark(d, true)).not.toEqual(askMark(d, false));
  expect(askMark(d, false)).toEqual(askMark(d));
});

test("every kind the row can name is there in both languages", () => {
  for (const l of [TABLES.zh, TABLES.en]) for (const k of ["web", "account", "forwarded", "shared", "chat", "agent"]) expect(l[`ask.rest.from.${k}`]).toBeTruthy();
});

test("what a press does is never cut nor left out: folded, opened or never folded, the card says all its Go does, or there is no Go", () => {
  const long = "Send the 214 letters first, then publish tonight at 11 and lead every old link to the new page";
  for (const action of ["Publish", long, "", "Go"]) for (const label of ["Go", "Hand it to Codex"]) for (const l of [true, false]) for (const shut of [true, false]) for (const cut of [undefined, "short", "ends"] as const) for (const reversible of [true, false]) for (const short of [true, false]) {
    const does = label === "Go" ? (action === "Go" ? "" : action) : label;
    const r = goOffered({ action, label, plain: "Go", long: l, shut, short, reversible, ...(cut && short ? { cut } : {}) });
    if (!short) expect(r.go).toBe(true); // opened, it is always offered
    if (!r.go) continue;
    if (does) expect(r.label === does || r.does === does).toBe(true);
    else expect(!short || cut === undefined || (cut === "short" && reversible)).toBe(true); // all its words are there, or the ones that ask
  }
  const read = (f: string) => require("node:fs").readFileSync(new URL(`../${f}`, import.meta.url), "utf8") as string;
  // The button never cuts it and the line never does.
  expect(/\.dk > \.dk-does \{[^}]*\}/.exec(read("static/app.css"))![0]).not.toMatch(/clamp|ellipsis|overflow: hidden|nowrap/);
  // One place offers a Go, for every card on every surface: it is pressed there, and it never goes by the fold first.
  const views = read("src/views.tsx");
  expect(views.match(/giveAnswer\(d, "go"\)/g)).toHaveLength(1);
  expect(views.match(/useGoOffered\(/g)).toHaveLength(2); // itself, and DecideRow
  expect(/function useGoOffered[\s\S]*?\n\}/.exec(views)![0]).not.toMatch(/!fold\?\.fold/);
});

test("the sentence that asks is shown and never earns a Go: only the line the home read does, for what can be undone", () => {
  const q = "The page is done. Publish now, or tonight at 11? There are letters to send first.";
  expect(lastQuestion(q)).toBe("Publish now, or tonight at 11?");
  const at = { action: "", label: "Go", plain: "Go", long: false, shut: false, short: true, reversible: true };
  expect(goOffered({ ...at, cut: "ends" }).go).toBe(false);
  expect(goOffered({ ...at, cut: "short" }).go).toBe(true);
  // What is found by code is found where the words are drawn, after the cut was named "ends": nothing else may call it "short".
  const src = require("node:fs").readFileSync(new URL("../src/ask-fold.tsx", import.meta.url), "utf8") as string;
  expect(src).toContain('said ? "short" : "ends"');
  expect(src.match(/lastQuestion\(/g)).toHaveLength(1);
});

test("a label that only agrees names nothing", () => {
  for (const l of ["Go", "好", "OK.", "好的！", "Yes", "go ahead", "", undefined]) expect(onlyAgrees(l)).toBe(true);
  for (const l of ["Publish", "上线", "Go live", "好，上线", "Continue the release"]) expect(onlyAgrees(l)).toBe(false);
});

test("a card is measured again a few times in a row at most, until something outside it changes or a second has gone by", () => {
  let was: Again | undefined, n = 0;
  for (; n < 100; n++) {
    const next = mayTurn(was, "1400", 10 + n);
    if (!next) break;
    was = next;
  }
  expect(n).toBe(TURNS);
  expect(mayTurn(was, "1400", 500)).toBeUndefined();
  expect(mayTurn(was, "1000", 500)?.n).toBe(1);
  expect(mayTurn(was, "1400", 2000)?.n).toBe(1);
});

// Said short, a card gives back the width a scrollbar took from it whole. Held to its own width, it was measured again at every
// draw, inside one frame, and the page never answered again. With scrollbars that take their width, as a Mac with a mouse shows them.
/** The conversation in a tall window: there it is the long question itself that makes it scroll. Beside it, the map. */
const PLACES = [[1400, 900, "onhand/full", 1], [1400, 1400, "conv", 0], [1400, 900, "conv", 1], [1400, 900, "task=t_page/full", 0], [390, 900, "onhand", 1], [390, 1400, "conv", 0], [390, 900, "task=t_page", 0]] as const;
for (const kase of ["huge", "goes", "shut"])
  rendered(`a long question (${kase}) settles and the page goes on answering: on the map, in the conversation, in an opened task`, async () => {
    const demo = await startDemo("demo-ask-long.ts", { DEMO_LANG: "zh", DEMO_CASE: kase, DEMO_GIST: "1", DUCTER_SAVED_KEY: "file" }), wrong: string[] = [];
    try {
      for (const [width, height, hash, land] of PLACES)
        await withChrome(async (tab) => {
          const answer = <T>(what: string, x: Promise<T>) => {
            let late: ReturnType<typeof setTimeout>;
            return Promise.race([x, new Promise<never>((_, no) => (late = setTimeout(() => no(new Error(`the page does not answer (${what})`)), 10_000)))]).finally(() => clearTimeout(late));
          };
          // Drawn whole to be measured it has no row for the rest, so each turn takes the row away and puts it back.
          const turns = (what: string) => answer(what, tab.probe<number>(`new Promise((ok) => { let n = 0; const o = new MutationObserver((l) => (n += l.filter((m) => [...m.addedNodes, ...m.removedNodes].some((x) => x.matches?.(".ask-rest"))).length)); o.observe(document.body, { subtree: true, childList: true }); setTimeout(() => (o.disconnect(), ok(n)), 300); })`, { awaitPromise: true })).then((n) => {
            if (n) throw new Error(`it goes on folding (${what})`);
          });
          const press = `(() => { const b = document.querySelector(".ask-rest > .tb"); b?.click(); return !!b; })()`;
          await tab.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
          await tab.send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("ducter.lang","zh");localStorage.setItem("ducter.tasks.land","${land}")` });
          try {
            await answer("opened", tab.open(`${demo.url}/app#${hash}`, `!!document.querySelector(".askq, .decision")`));
            await turns("at rest");
            if (await answer("read it all", tab.probe<boolean>(press))) {
              await Bun.sleep(120);
              await answer("put away", tab.probe(press));
              await Bun.sleep(400);
              await turns("at rest again");
            }
          } catch (e) {
            wrong.push(`#${hash} at ${width}: ${(e as Error).message}`);
          }
        }, { bars: true });
      expect(wrong).toEqual([]);
    } finally {
      demo.stop();
    }
  });
